import { Ring, useOwnerRing } from '@/components/ui/OwnerRing';
import { isGifUrl } from '@/lib/gifUrl';
import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { socket, emitWithAck } from '@/lib/socket';
import { startVoiceCapture, recorderOptions, preparePlayback, type VoiceCapture } from '@/lib/voiceCapture';
import { MicLevel } from '@/components/ui/MicLevel';
import { VoiceFxPicker } from '@/components/ui/VoiceFxPicker';
import { masterVoice } from '@/lib/voiceMaster';
import { useMyLimits } from '@/store/vipStore';
import { copyText } from '@/lib/clipboard';
import { FX_LABEL, type RenderedVoice, type VoiceFx } from '@/lib/voiceFx';
import { useSocialStore } from '@/store/socialStore';
import { useAuthStore } from '@/store/authStore';
import { useGameStore } from '@/store/gameStore';
import { useCallStore } from '@/store/callStore';
import { GifPicker } from '@/components/community/GifPicker';
import type { DmConversation, DirectMessage, Res } from '@/types/index';
import { useT, useLangStore } from '@/store/langStore';
import { useSettingsStore } from '@/store/settingsStore';
import { Icon } from '@/components/ui/kit/icons';
import { PlayerName } from '@/components/ui/PlayerName';
import { friendlyError } from '@/styles/uiTokens';
import { DM_TEXT, classifyPreview, clock, dayLabel, filterConversations, listTime, seenAgo, type DmLang } from './dmText';
import { ScheduleSheet, ScheduledInChat, ScheduledTop, ScheduledMark } from './Scheduled';
import { useScheduledDm } from '@/store/scheduledDmStore';
import '@/styles/kit.css';
import './dm.css';

type TFn = ReturnType<typeof useT>;

/** A minute. Long enough to actually say something. */
/** The free ceiling. A verified account records longer — see vipStore. */
const MAX_VOICE_SECONDS = 60;
const GROUP_WINDOW_MS = 4 * 60 * 1000; // messages within 4min from same sender stack together

// Quick-reaction set (mirrors the server's DM_REACTION_EMOJIS whitelist)
const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👍', '😮', '😢'] as const;

// Void-themed sticker pack (keys mirror the server whitelist)
const DM_STICKERS: { key: string; emoji: string; label: string }[] = [
  { key: 'don',     emoji: '🎩', label: 'დონი' },
  { key: 'gun',     emoji: '🔫', label: 'ქილი' },
  { key: 'night',   emoji: '🌃', label: 'ღამე' },
  { key: 'eye',     emoji: '👁️', label: 'შერიფი' },
  { key: 'skull',   emoji: '💀', label: 'GG' },
  { key: 'joker',   emoji: '🃏', label: 'ჯოკერი' },
  { key: 'rose',    emoji: '🌹', label: 'ვარდი' },
  { key: 'whiskey', emoji: '🥃', label: 'ვისკი' },
  { key: 'smoke',   emoji: '🚬', label: 'ბოსი' },
  { key: 'shades',  emoji: '🕶️', label: 'მაგარი' },
  { key: 'chess',   emoji: '♟️', label: 'სვლა' },
  { key: 'heart',   emoji: '🖤', label: 'void' },
];
const stickerByKey = (k: string) => DM_STICKERS.find(s => s.key === k);

// Translated sticker label (falls back to the const label for non-Georgian keys: GG / void)
function stickerLabel(key: string, t: TFn): string {
  switch (key) {
    case 'don':     return t.dmPanel.stickerDon;
    case 'gun':     return t.dmPanel.stickerGun;
    case 'night':   return t.dmPanel.stickerNight;
    case 'eye':     return t.dmPanel.stickerEye;
    case 'joker':   return t.dmPanel.stickerJoker;
    case 'rose':    return t.dmPanel.stickerRose;
    case 'whiskey': return t.dmPanel.stickerWhiskey;
    case 'smoke':   return t.dmPanel.stickerSmoke;
    case 'shades':  return t.dmPanel.stickerShades;
    case 'chess':   return t.dmPanel.stickerChess;
    default:        return stickerByKey(key)?.label ?? '';
  }
}

function parseStoryReply(text: string): { thumb: string; reply: string } | null {
  if (!text.startsWith('📸story:')) return null;
  const nl = text.indexOf('\n');
  if (nl === -1) return null;
  const thumb = text.slice('📸story:'.length, nl);
  if (!thumb.startsWith('data:image/')) return null;
  return { thumb, reply: text.slice(nl + 1) };
}

function formatDuration(s: number) {
  const sec = Math.floor(s);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

// ── Voice Recorder Hook ──────────────────────────────────────────────
// Uses tap-to-start + explicit Send/Cancel instead of hold-to-record
// (hold events are unreliable on mobile — pointerLeave fires mid-touch)

/**
 * Records, then hands the clip back for review.
 *
 * It used to send the moment you pressed the button. Choosing a voice needs a
 * step between recording and sending — and a moment to hear what you actually
 * said is worth having on its own.
 */
function useVoiceRecorder(onReady: (blob: Blob, duration: number) => void, maxSeconds = MAX_VOICE_SECONDS, onFail?: () => void) {
  const mediaRef   = useRef<MediaRecorder | null>(null);
  const captureRef = useRef<VoiceCapture | null>(null);
  const chunksRef  = useRef<Blob[]>([]);
  const startRef   = useRef<number>(0);
  const timerRef   = useRef<ReturnType<typeof setInterval> | null>(null);
  // Sync assignment during render so onstop always calls the freshest callback
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const captureLevel = useRef<(() => number | null) | null>(null);

  const stopMedia = useCallback((doSend: boolean) => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    const mr = mediaRef.current;
    mediaRef.current = null;
    setRecording(false);
    setSeconds(0);
    if (!mr || mr.state === 'inactive') return;

    const dur = (Date.now() - startRef.current) / 1000;

    mr.onstop = () => {
      captureRef.current?.stop();
      captureRef.current = null;
      if (!doSend || dur < 0.5) return; // too short or cancelled
      onReadyRef.current(new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' }), dur);
    };
    mr.stop();
  }, []);

  const finish = useCallback(() => stopMedia(true),  [stopMedia]);
  const cancel = useCallback(() => stopMedia(false), [stopMedia]);

  const start = useCallback(async () => {
    if (mediaRef.current) return; // already recording
    try {
      // Shared capture: telephony processing off, level shaped, 96 kbps.
      // See lib/voiceCapture for the measurements behind those choices.
      const capture = await startVoiceCapture();
      captureRef.current = capture;
      captureLevel.current = capture.level;
      const mr = new MediaRecorder(capture.stream, recorderOptions(capture));
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = null;
      mr.start(200);
      mediaRef.current = mr;
      startRef.current = Date.now();
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        const s = (Date.now() - startRef.current) / 1000;
        setSeconds(s);
        if (s >= maxSeconds) stopMedia(true);
      }, 200);
    } catch { onFail?.(); }
  }, [stopMedia, maxSeconds]);

  useEffect(() => () => { stopMedia(false); }, [stopMedia]);

  return { recording, seconds, start, finish, cancel, level: () => captureLevel.current?.() ?? null };
}

// ── Image helpers ────────────────────────────────────────────────────

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

/** GIFs pass through untouched (resizing kills animation); photos resize to ≤1000px JPEG. */
async function prepareDmImage(file: File, t: TFn): Promise<string> {
  const raw = await readFileAsDataURL(file);
  if (file.type === 'image/gif') {
    if (raw.length <= 940_000) return raw;
    throw new Error(t.dmPanel.gifTooLarge);
  }
  const img = await loadImage(raw);
  const MAX = 1000;
  const scale = Math.min(1, MAX / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
  let q = 0.82;
  let out = canvas.toDataURL('image/jpeg', q);
  while (out.length > 900_000 && q > 0.4) {
    q -= 0.12;
    out = canvas.toDataURL('image/jpeg', q);
  }
  if (out.length > 940_000) throw new Error(t.dmPanel.imageTooLarge);
  return out;
}
type Presence = { status: string; lastSeenAt: number | null };
/** Green: online. Cyan: at a table. Nothing for anyone who is away — or hides (the server answers «offline» for them). */
function presenceTone(p: Presence | null | undefined): 'online' | 'game' | undefined {
  if (!p) return undefined;
  if (p.status === 'in_game' || p.status === 'spectating') return 'game';
  if (p.status === 'online' || p.status === 'in_lounge') return 'online';
  return undefined;
}
function presenceLabel(p: Presence | null, t: TFn, lang: DmLang): string | null {
  if (!p) return null;
  if (p.status === 'in_game' || p.status === 'spectating') return t.dmPanel.presInGame;
  if (p.status === 'online' || p.status === 'in_lounge') return t.dmPanel.presOnline;
  if (!p.lastSeenAt) return t.dmPanel.presOffline;
  return t.dmPanel.presLastSeen.replace('{t}', seenAgo(p.lastSeenAt, lang));
}
/** The server's own words are technical (and English): a Georgian screen says it in Georgian. */
const errText = (raw: unknown, lang: DmLang) => lang === 'ka' ? friendlyError(raw) : String((raw as Error)?.message ?? raw);

function previewOf(msg: DirectMessage, t: TFn): string {
  const body = msg.text ?? '';
  if (msg.type === 'voice' || body.startsWith('data:audio')) return t.dmPanel.voiceMessage;
  if (msg.type === 'call') {
    const [kind, status] = body.split(':');
    const icon = kind === 'video' ? '📹' : '📞';
    return status === 'completed'
      ? `${icon} ${kind === 'video' ? t.dmPanel.callVideo : t.dmPanel.callAudio}`
      : `${icon} ${t.dmPanel.callMissed}`;
  }
  if (msg.type === 'sticker') return `${stickerByKey(body)?.emoji ?? '🎭'} ${t.dmPanel.sticker}`;
  if (msg.type === 'invite') return t.dmPanel.gameInvitePreview;
  if (msg.viewOnce) return t.dmPanel.viewOncePhoto;
  if (body.startsWith('📸story:')) { const sr = parseStoryReply(body); return sr ? `${t.dmPanel.storyReply}: ${sr.reply.slice(0, 40)}` : t.dmPanel.storyReply; }
  if (body.startsWith('data:image/gif') || isGifUrl(body)) return '✨ GIF';
  if (msg.type === 'image' || body.startsWith('data:image')) return t.dmPanel.image;
  return body;
}

// ── Voice Message Bubble ─────────────────────────────────────────────

const VOICE_RATES = [1, 1.5, 2] as const;

function VoiceMessageBubble({ msg, isMe }: { msg: DirectMessage; isMe: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [rate, setRate] = useState<number>(1);
  const audioRef   = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const cycleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = VOICE_RATES[(VOICE_RATES.indexOf(rate as any) + 1) % VOICE_RATES.length]!;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  useEffect(() => () => {
    audioRef.current?.pause();
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
  }, []);

  const toggle = useCallback(async () => {
    // iOS keeps the session in play-and-record after the microphone has been
    // used, which sends playback to the earpiece. Put it back on the speaker.
    preparePlayback();
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    if (!audioRef.current) {
      setLoading(true);
      let src = msg.text;
      // Convert data URL → blob URL: better seek support and memory on mobile
      if (src.startsWith('data:')) {
        try {
          const resp = await fetch(src);
          const blob = await resp.blob();
          src = URL.createObjectURL(blob);
          blobUrlRef.current = src;
        } catch { /* keep original data URL */ }
      }
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = src;
      audio.ontimeupdate = () => {
        if (audio.duration) setProgress(audio.currentTime / audio.duration);
      };
      audio.onended = () => { setPlaying(false); setProgress(0); };
      audio.onerror = () => { setPlaying(false); setLoading(false); };
      audio.playbackRate = rate;
      audioRef.current = audio;
      setLoading(false);
    }
    try {
      await audioRef.current.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  }, [playing, msg.text]);

  const dur = msg.audioDuration ?? 0;
  const L = DM_TEXT[useLangStore(s => s.lang)];

  return (
    <div className="dm-voice" data-testid="dm-voice" data-playing={playing || undefined}>
      <button type="button" className="dm-play" onClick={e => { e.stopPropagation(); void toggle(); }} disabled={loading}
        aria-label={playing ? L.pause : L.play}>
        {loading ? <span className="vmk-spin" /> : <Glyph name={playing ? 'pause' : 'play'} size={18} />}
      </button>
      <div className="dm-voice-body">
        <div className="dm-wave" aria-hidden>
          {Array.from({ length: 24 }).map((_, i) => {
            const h = 20 + Math.sin(i * 1.3) * 50 + Math.cos(i * 2.1) * 30;
            return <i key={i} data-on={progress > 0 && i / 24 <= progress ? '' : undefined} style={{ height: `${Math.max(18, h)}%` }} />;
          })}
        </div>
        <div className="dm-voice-foot">
          <span>
            {formatDuration(dur)}
            {/* Said out loud, on the message itself: a changed voice that hides
                the fact is a way to pretend to be someone else. */}
            {msg.audioFx && <> · 🎭 {FX_LABEL[msg.audioFx as VoiceFx] ?? L.changed}</>}
          </span>
          <button type="button" className="dm-rate" onClick={cycleRate} aria-label={`${L.speed} ${rate}×`}>{rate}×</button>
        </div>
      </div>
    </div>
  );
}

// Swipeable row: swipe left to reveal delete button
function SwipeableRow({
  children,
  onDelete,
}: {
  children: React.ReactNode;
  onDelete: () => void;
}) {
  const t = useT();
  const [swipeX, setSwipeX] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const startX = useRef(0);
  const DELETE_THRESHOLD = 84;

  const onTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX;
    setConfirming(false);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const delta = startX.current - e.touches[0].clientX;
    setSwipeX(Math.max(0, Math.min(delta, DELETE_THRESHOLD)));
  };
  const onTouchEnd = () => {
    if (swipeX >= DELETE_THRESHOLD) {
      setConfirming(true);
      setSwipeX(DELETE_THRESHOLD);
    } else {
      setSwipeX(0);
    }
  };
  const cancel = () => { setSwipeX(0); setConfirming(false); };

  return (
    <div className="dm-swipe">
      {/* Delete action revealed behind (hidden until swiped) */}
      <div className="dm-swipe-behind" style={{ zIndex: confirming ? 10 : 0 }}>
        {confirming ? (
          <>
            <button type="button" data-bad data-testid="dm-delete-yes"
              onPointerDown={e => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
            >
              {t.dmPanel.delete}
            </button>
            <button type="button"
              onPointerDown={e => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); cancel(); }}
            >
              {t.dmPanel.no}
            </button>
          </>
        ) : (
          <Icon name="trash" size={22} />
        )}
      </div>
      {/* Sliding content — opaque so the delete layer never bleeds through */}
      <div
        className="dm-swipe-front"
        style={{
          transform: `translateX(-${swipeX}px)`,
          transition: swipeX === 0 || confirming ? 'transform 0.2s ease' : 'none',
          pointerEvents: confirming ? 'none' : 'auto',
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}

/** The few line icons the kit does not have. */
const GLYPHS = {
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z',
  video: 'M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 14.5s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01',
  reply: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v4',
  play: 'M7 4.5v15l12-7.5-12-7.5Z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  check: 'M4 12.5 9 17.5 20 6.5',
  checks: 'M2 12.5 7 17.5 17 7M11.5 16.5l1 1L22 7',
} as const;
function Glyph({ name, size = 18, weight = 2 }: { name: keyof typeof GLYPHS; size?: number; weight?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** A conversation's last line, with the icon of what it was. */
function Preview({ line, lang }: { line: string; lang: DmLang }) {
  const p = classifyPreview(line, lang);
  return (
    <p className="dm-preview" data-kind={p.kind} data-missed={p.missed || undefined} style={{ margin: 0 }}>
      {p.kind === 'voice' && <Icon name="mic" size={15} weight={2} />}
      {(p.kind === 'photo' || p.kind === 'story' || p.kind === 'gif') && <Icon name="image" size={15} weight={2} />}
      {p.kind === 'viewOnce' && <Icon name="eye" size={15} weight={2} />}
      {p.kind === 'call' && <Glyph name="phone" size={14} />}
      {p.kind === 'videoCall' && <Glyph name="video" size={15} />}
      {p.kind === 'sticker' && <Glyph name="smile" size={15} />}
      {p.kind === 'invite' && <Icon name="gamepad" size={16} weight={2} />}
      <span>{p.text}</span>
    </p>
  );
}

function Face({ url, emoji, size, tone, ring, pid }: { pid?: string | null; url?: string | null; emoji: string; size?: 'xs' | 'lg' | 'xl'; tone?: 'online' | 'game'; ring?: boolean }) {
  const owner = useOwnerRing(pid, url);
  return (
    <span className="dm-ava" data-size={size} data-ring={ring || undefined}>
      <span>{url ? <img src={url} alt="" /> : emoji}</span>
      {owner && <Ring colour={owner} />}
      {tone && <i data-tone={tone} data-testid="dm-online-dot" />}
    </span>
  );
}

export function DmPanel() {
  const t = useT();
  const { dmPanelOpen, activeDmUserId, closeDm, setUnreadDmCount, openProfile } = useSocialStore();
  const myProfileId = useAuthStore(s => s.profile?.id);
  const lang = useLangStore(s => s.lang) as DmLang;
  const L = DM_TEXT[lang];
  const lessMotion = useSettingsStore(s => s.reduceAnimations);
  const still = !!useReducedMotion() || lessMotion;

  const [conversations, setConversations] = useState<DmConversation[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Map<string, number>>(new Map());
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeUsername, setActiveUsername] = useState('');
  const [activeAvatar, setActiveAvatar] = useState('');
  const [activeAvatarUrl, setActiveAvatarUrl] = useState<string | null>(null);
  const [activeOtherProfileId, setActiveOtherProfileId] = useState<string | null>(null);
  const [peerPresence, setPeerPresence] = useState<Presence | null>(null);
  const [listPresence, setListPresence] = useState<Record<string, Presence>>({});
  const [query, setQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pickerBelow, setPickerBelow] = useState(false);
  const [startTry, setStartTry] = useState(0);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [convError, setConvError] = useState<string | null>(null);
  const [msgError, setMsgError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [viewImage, setViewImage] = useState<string | null>(null);
  const [otherTyping, setOtherTyping] = useState(false);
  const [replyTo, setReplyTo] = useState<DirectMessage | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAttach, setShowAttach] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [viewOnceOpen, setViewOnceOpen] = useState<DirectMessage | null>(null);
  const viewOnceArmed = useRef(false); // next picked photo is view-once
  const typingHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);
  const lastTapRef = useRef<{ id: string; t: number } | null>(null);
  const gestureRef = useRef<{ id: string; x: number; y: number; long: ReturnType<typeof setTimeout> | null; swiped: boolean } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** «⏰ დაგეგმვა» */
  const [scheduling, setScheduling] = useState(false);
  // Android keyboard: the primary fix is `interactive-widget=resizes-content`
  // in the viewport meta (layout viewport shrinks with the keyboard). This
  // visual-viewport fallback only kicks in on old browsers where the layout
  // viewport does NOT shrink; it pins the panel to the visible rect.
  const [vvBox, setVvBox] = useState<{ top: number; height: number } | null>(null);
  // Current game room code — powers the "invite to game" card.
  const myRoomCode = useGameStore(s => s.room?.code ?? null);

  // Non-memoized: closes over the current activeConvId on every render.
  // The hook stores this in a ref (onSendRef.current = onSend, sync) so
  // mr.onstop always calls the freshest version.
  const handleVoiceSend = async (dataUrl: string, duration: number, fx: string | null = null) => {
    if (!activeConvId) return;
    setSending(true);
    setVoiceError(null);
    try {
      const res = await emitWithAck<
        { conversationId: string; audioData: string; duration: number; fx: string | null },
        Res<DirectMessage>
      >('dm:voice', { conversationId: activeConvId, audioData: dataUrl, duration, fx });
      if (res.ok) {
        setMessages(prev => [...prev, res.data]);
        setConversations(prev => prev.map(c =>
          c.id === activeConvId ? { ...c, lastMessage: t.dmPanel.voiceMessage, lastMessageAt: res.data.createdAt } : c
        ));
      } else {
        setVoiceError(errText(res.error ?? t.dmPanel.sendFailed, lang));
      }
    } catch (e: any) {
      setVoiceError(errText(e, lang));
    }
    finally { setSending(false); }
  };

  // Seconds and bytes move together with the tier: recording three times as
  // long against the old byte ceiling would capture the clip and then refuse it.
  const myLimits = useMyLimits();
  const dmVoiceCap = Math.max(6_800_000, myLimits.voiceBytes - 200_000);

  /* The clip waiting to be sent, and whichever voice is currently chosen. */
  const [pendingVoice, setPendingVoice] = useState<{ blob: Blob; duration: number } | null>(null);
  const [voicePick, setVoicePick] = useState<RenderedVoice | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);

  const { recording, seconds, start: startRecording, finish: finishRecording, cancel: cancelRecording, level: micLevel } =
    useVoiceRecorder((blob, duration) => {
      // Show it immediately, then replace it with the levelled version — the
      // measurement takes a moment and the person should not wait on it.
      setPendingVoice({ blob, duration });
      setVoicePick(null);
      void masterVoice(blob, dmVoiceCap)
        .then(m => { if (m.changed) setPendingVoice({ blob: m.blob, duration }); })
        .catch(() => { /* the original is already usable */ });
    }, myLimits.voiceSeconds);

  const discardVoice = () => { setPendingVoice(null); setVoicePick(null); };
  // One object URL per clip: making it on every render restarted the player mid-listen.
  const pendingUrl = useMemo(() => pendingVoice ? URL.createObjectURL(pendingVoice.blob) : null, [pendingVoice]);
  useEffect(() => () => { if (pendingUrl) URL.revokeObjectURL(pendingUrl); }, [pendingUrl]);
  /** What was being written or recorded belongs to the chat it was started in, never to the next one. */
  const resetComposer = () => {
    cancelRecording(); discardVoice(); setText(''); setVoiceError(null); setReplyTo(null);
    setPickerFor(null); setShowAttach(false); setShowStickers(false); setShowGifPicker(false); setViewOnceOpen(null); setScheduling(false);
  };

  const sendPendingVoice = async () => {
    if (!pendingVoice || voiceBusy) return;
    setVoiceBusy(true);
    try {
      if (voicePick) {
        await handleVoiceSend(voicePick.dataUrl, pendingVoice.duration, voicePick.fx);
      } else {
        // Untouched: the original recording goes as it was captured.
        const url = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error('read failed'));
          fr.readAsDataURL(pendingVoice.blob);
        });
        await handleVoiceSend(url, pendingVoice.duration, null);
      }
      discardVoice();
    } catch { setVoiceError(t.dmPanel.sendFailed); }
    finally { setVoiceBusy(false); }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    const viewOnce = viewOnceArmed.current;
    viewOnceArmed.current = false;
    if (!f || !activeConvId) return;
    setSending(true);
    setVoiceError(null);
    try {
      const imageData = await prepareDmImage(f, t);
      const res = await emitWithAck<{ conversationId: string; imageData: string; viewOnce: boolean }, Res<DirectMessage>>(
        'dm:image', { conversationId: activeConvId, imageData, viewOnce }
      );
      if (res.ok) {
        // Sender never re-opens a view-once photo — mask it locally right away.
        const mine = viewOnce ? { ...res.data, text: '' } : res.data;
        setMessages(prev => [...prev, mine]);
        setConversations(prev => prev.map(c =>
          c.id === activeConvId ? { ...c, lastMessage: previewOf(res.data, t), lastMessageAt: res.data.createdAt } : c
        ));
      } else {
        setVoiceError(errText(res.error ?? t.dmPanel.sendFailed, lang));
      }
    } catch (err2: any) {
      setVoiceError(err2?.message && /[\u10A0-\u10FF]/.test(err2.message) ? err2.message : err2?.message ? errText(err2, lang) : t.dmPanel.sendFailed);
    } finally { setSending(false); }
  };

  // ── Reactions ─────────────────────────────────────────────────────
  const sendReaction = (messageId: string, emoji: string) => {
    setPickerFor(null);
    if (!myProfileId) return;
    setMessages(prev => prev.map(m => {
      if (m.id !== messageId) return m;
      const r = { ...(m.reactions ?? {}) };
      if (r[myProfileId] === emoji) delete r[myProfileId]; else r[myProfileId] = emoji;
      return { ...m, reactions: r };
    }));
    navigator.vibrate?.(30);
    emitWithAck('dm:react', { messageId, emoji }).catch(() => {});
  };

  // Double-tap a bubble → ❤️ (Instagram style)
  const handleBubbleTap = (msg: DirectMessage) => {
    const now = Date.now();
    const last = lastTapRef.current;
    lastTapRef.current = { id: msg.id, t: now };
    if (last && last.id === msg.id && now - last.t < 320) {
      sendReaction(msg.id, '❤️');
      lastTapRef.current = null;
    }
  };

  // ── Stickers / invites ────────────────────────────────────────────
  const sendSpecial = async (type: 'sticker' | 'invite', payload: string) => {
    if (!activeConvId || sending) return;
    setShowStickers(false);
    setShowAttach(false);
    setSending(true);
    try {
      const res = await emitWithAck<{ conversationId: string; text: string; type: string }, Res<DirectMessage>>(
        'dm:send', { conversationId: activeConvId, text: payload, type }
      );
      if (res.ok) {
        setMessages(prev => [...prev, res.data]);
        setConversations(prev => prev.map(c =>
          c.id === activeConvId ? { ...c, lastMessage: previewOf(res.data, t), lastMessageAt: res.data.createdAt } : c
        ));
      } else {
        setVoiceError(errText(res.error ?? t.dmPanel.sendFailed, lang));   // silence read as «nothing happened»
      }
    } catch (e) { setVoiceError(errText(e, lang)); }
    finally { setSending(false); }
  };

  // ── Tenor GIF send (CDN url via dm:image) ─────────────────────────
  const sendGifUrl = async (url: string) => {
    if (!activeConvId) return;
    setShowGifPicker(false);
    setShowAttach(false);
    setSending(true);
    try {
      const res = await emitWithAck<{ conversationId: string; imageData: string; viewOnce: boolean }, Res<DirectMessage>>(
        'dm:image', { conversationId: activeConvId, imageData: url, viewOnce: false }
      );
      if (res.ok) {
        setMessages(prev => [...prev, res.data]);
        setConversations(prev => prev.map(c =>
          c.id === activeConvId ? { ...c, lastMessage: '✨ GIF', lastMessageAt: res.data.createdAt } : c
        ));
      }
    } catch { /* ignore */ }
    finally { setSending(false); }
  };

  // ── View-once open (burn on view) ─────────────────────────────────
  const openViewOnce = (msg: DirectMessage) => {
    if (!msg.text) return;
    setViewOnceOpen(msg);
    emitWithAck('dm:viewonce_open', { messageId: msg.id }).catch(() => {});
  };
  const closeViewOnce = () => {
    if (viewOnceOpen) {
      const id = viewOnceOpen.id;
      setMessages(prev => prev.map(m => m.id === id ? { ...m, text: '', viewedAt: Date.now() } : m));
    }
    setViewOnceOpen(null);
  };

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await emitWithAck<void, Res<number>>('dm:unread_count');
      if (res.ok) setUnreadDmCount(res.data);
    } catch {}
  }, [setUnreadDmCount]);

  const loadConversations = useCallback(async () => {
    setLoadingConvs(true);
    setConvError(null);
    try {
      const res = await emitWithAck<void, Res<DmConversation[]>>('dm:list');
      if (res.ok) {
        setConversations(res.data ?? []);
      } else {
        setConvError(errText(res.error ?? L.loadFailed, lang));
      }
    } catch (e: any) {
      setConvError(errText(e, lang));
    } finally {
      setLoadingConvs(false);
    }
  }, []);

  const openConversation = useCallback(async (convId: string, username: string, avatar: string, profileId?: string | null, avatarUrl?: string | null) => {
    setActiveConvId(convId);
    setActiveUsername(username);
    setActiveAvatar(avatar);
    setActiveAvatarUrl(avatarUrl ?? null);
    setActiveOtherProfileId(profileId ?? null);
    setOtherTyping(false);
    setUnreadCounts(prev => { const m = new Map(prev); m.delete(convId); return m; });
    setMsgError(null);
    setLoadingMsgs(true);
    try {
      const res = await emitWithAck<{ conversationId: string }, Res<DirectMessage[]>>('dm:messages', { conversationId: convId });
      if (res.ok) {
        setMessages(res.data ?? []);
      } else {
        setMsgError(errText(res.error ?? L.loadFailed, lang));
      }
    } catch (e: any) {
      setMsgError(errText(e, lang));
    } finally {
      setLoadingMsgs(false);
    }
    try {
      await emitWithAck('dm:mark_read', { conversationId: convId });
      await refreshUnreadCount();
    } catch {}
    setConversations(prev => prev.map(c => c.id === convId ? { ...c, unread: false } : c));
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [refreshUnreadCount]);

  // Start DM with specific user
  useEffect(() => {
    if (!activeDmUserId || !dmPanelOpen) return;
    (async () => {
      try {
        const res = await emitWithAck<
          { profileId: string },
          Res<{ id: string; otherUsername: string; otherAvatar: string; messages: DirectMessage[] }>
        >('dm:start', { profileId: activeDmUserId });
        if (res.ok) {
          resetComposer();
          setActiveConvId(res.data.id);
          setActiveUsername(res.data.otherUsername);
          setActiveAvatar(res.data.otherAvatar);
          setActiveAvatarUrl((res.data as any).otherAvatarUrl ?? null);
          setActiveOtherProfileId(activeDmUserId);
          setMessages(res.data.messages ?? []);
          setMsgError(null);
          try {
            await emitWithAck('dm:mark_read', { conversationId: res.data.id });
            await refreshUnreadCount();
            await loadConversations();
          } catch {}
        } else {
          setMsgError(errText(res.error ?? L.loadFailed, lang));
        }
      } catch (e: any) {
        setMsgError(errText(e, lang));
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDmUserId, dmPanelOpen, startTry]);

  // Load conversation list when panel opens to list view
  useEffect(() => {
    if (dmPanelOpen && !activeDmUserId) {
      setActiveConvId(null);
      setMessages([]);
      loadConversations();
      refreshUnreadCount();
    }
    if (!dmPanelOpen) {
      setActiveConvId(null);
      setMessages([]);
      setConvError(null);
      setMsgError(null);
      setViewImage(null);
      setUnreadCounts(new Map());
      resetComposer();   // closing the panel also lets go of the microphone
      setQuery(''); setUnreadOnly(false);
    }
  }, [dmPanelOpen, activeDmUserId, loadConversations, refreshUnreadCount]);

  // Real-time messages while panel is open
  useEffect(() => {
    if (!dmPanelOpen) return;
    const handler = ({ conversationId: convId, message }: { conversationId: string; message: DirectMessage }) => {
      if (convId === activeConvId) {
        setOtherTyping(false);
        setMessages(prev => [...prev, message]);
        // In this order: counting before the read mark had landed left the badge at 1.
        emitWithAck('dm:mark_read', { conversationId: convId }).then(refreshUnreadCount).catch(() => {});
      } else {
        setConversations(prev => {
          const exists = prev.some(c => c.id === convId);
          if (exists) {
            return prev.map(c => c.id === convId
              ? { ...c, unread: true, lastMessage: previewOf(message, t), lastMessageAt: message.createdAt }
              : c);
          }
          loadConversations();
          return prev;
        });
        setUnreadCounts(prev => new Map(prev).set(convId, (prev.get(convId) ?? 0) + 1));
      }
    };
    socket.on('dm:new_message', handler);
    return () => { socket.off('dm:new_message', handler); };
  }, [dmPanelOpen, activeConvId, refreshUnreadCount, loadConversations, t]);

  // my waiting messages; one that goes out while its chat is open becomes an ordinary message there
  useEffect(() => { if (dmPanelOpen) void useScheduledDm.getState().load(); }, [dmPanelOpen, myProfileId]);
  useEffect(() => {
    if (!dmPanelOpen) return;
    const handler = ({ conversationId: convId, message }: { conversationId: string; message: DirectMessage }) => {
      if (convId === activeConvId) setMessages(prev => prev.some(m => m.id === message.id) ? prev : [...prev, message]);
      setConversations(prev => prev.map(c => c.id === convId ? { ...c, lastMessage: previewOf(message, t), lastMessageAt: message.createdAt } : c));
    };
    socket.on('dm:schedule_sent' as any, handler);
    return () => { socket.off('dm:schedule_sent' as any, handler); };
  }, [dmPanelOpen, activeConvId, t]);

  // Silent call-log echo (no toast, no unread) — for the caller and, on a
  // completed call, both participants who were already in it.
  useEffect(() => {
    if (!dmPanelOpen) return;
    const handler = ({ conversationId: convId, message }: { conversationId: string; message: DirectMessage }) => {
      if (convId === activeConvId) {
        setMessages(prev => prev.some(m => m.id === message.id) ? prev : [...prev, message]);
      }
      setConversations(prev => prev.map(c => c.id === convId
        ? { ...c, lastMessage: previewOf(message, t), lastMessageAt: message.createdAt }
        : c));
    };
    socket.on('dm:call_logged', handler);
    return () => { socket.off('dm:call_logged', handler); };
  }, [dmPanelOpen, activeConvId, t]);

  // Peer presence (online / in-game / last-seen) for the conversation header.
  useEffect(() => {
    if (!dmPanelOpen || !activeOtherProfileId) { setPeerPresence(null); return; }
    let alive = true;
    const fetchPresence = () => {
      emitWithAck<{ profileId: string }, Res<{ status: string; lastSeenAt: number | null }>>(
        'presence:get', { profileId: activeOtherProfileId },
      ).then(res => { if (alive && res.ok) setPeerPresence(res.data); }).catch(() => {});
    };
    fetchPresence();
    const id = window.setInterval(fetchPresence, 20000);
    return () => { alive = false; clearInterval(id); };
  }, [dmPanelOpen, activeOtherProfileId]);

  // Online dots for the top of the list (presence:get already answers «offline» for anyone who hides).
  const dotIds = conversations.slice(0, 20).map(c => c.otherUserId).join(',');
  useEffect(() => {
    if (!dmPanelOpen || activeConvId || !dotIds) return;
    let alive = true;
    const pull = () => dotIds.split(',').forEach(profileId => {
      emitWithAck<{ profileId: string }, Res<Presence>>('presence:get', { profileId })
        .then(res => { if (alive && res.ok) setListPresence(p => ({ ...p, [profileId]: res.data })); }).catch(() => {});
    });
    pull();
    const id = window.setInterval(pull, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [dmPanelOpen, activeConvId, dotIds]);

  // The store must not toast a message from the person whose chat is on screen — however that chat was opened.
  useEffect(() => {
    useSocialStore.setState({ viewingDmUserId: dmPanelOpen && activeConvId ? activeOtherProfileId : null });
  }, [dmPanelOpen, activeConvId, activeOtherProfileId]);

  // Typing indicator (peer → me)
  useEffect(() => {
    if (!dmPanelOpen) return;
    const onTyping = ({ conversationId: convId }: { conversationId: string; fromUserId: string }) => {
      if (convId !== activeConvId) return;
      setOtherTyping(true);
      if (typingHideRef.current) clearTimeout(typingHideRef.current);
      typingHideRef.current = setTimeout(() => setOtherTyping(false), 3000);
    };
    (socket as any).on('dm:typing', onTyping);
    return () => {
      (socket as any).off('dm:typing', onTyping);
      if (typingHideRef.current) clearTimeout(typingHideRef.current);
    };
  }, [dmPanelOpen, activeConvId]);

  // Live seen-receipts (peer read my messages → ✓✓)
  useEffect(() => {
    if (!dmPanelOpen) return;
    const onRead = ({ conversationId: convId }: { conversationId: string; readerId: string }) => {
      if (convId !== activeConvId) return;
      setMessages(prev => prev.map(m =>
        m.senderId === myProfileId && !m.readAt ? { ...m, readAt: Date.now() } : m
      ));
    };
    (socket as any).on('dm:read', onRead);
    return () => { (socket as any).off('dm:read', onRead); };
  }, [dmPanelOpen, activeConvId, myProfileId]);

  // Live reaction updates (both sides)
  useEffect(() => {
    if (!dmPanelOpen) return;
    const onReaction = ({ conversationId: convId, messageId, reactorId, emoji }: { conversationId: string; messageId: string; reactorId: string; emoji: string | null }) => {
      if (convId !== activeConvId) return;
      setMessages(prev => prev.map(m => {
        if (m.id !== messageId) return m;
        const r = { ...(m.reactions ?? {}) };
        if (emoji === null) delete r[reactorId]; else r[reactorId] = emoji;
        return { ...m, reactions: r };
      }));
    };
    (socket as any).on('dm:reaction', onReaction);
    return () => { (socket as any).off('dm:reaction', onReaction); };
  }, [dmPanelOpen, activeConvId]);

  // Track the visual viewport while the panel is open (legacy-Android fallback).
  useEffect(() => {
    if (!dmPanelOpen) { setVvBox(null); return; }
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      // With interactive-widget=resizes-content the layout viewport shrinks
      // together with the visual one → diff ≈ 0 and this stays inert. Only
      // legacy browsers (layout ≠ visual) trip the 120px threshold.
      const shrunk = window.innerHeight - vv.height > 120;
      setVvBox(shrunk ? { top: Math.round(vv.offsetTop), height: Math.round(vv.height) } : null);
    };
    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', onResize);
    onResize();
    return () => {
      vv.removeEventListener('resize', onResize);
      vv.removeEventListener('scroll', onResize);
      setVvBox(null);
    };
  }, [dmPanelOpen]);

  // Scroll to bottom on new messages / typing bubble / keyboard open.
  // Instant jump + delayed retries: images/GIFs finish layout late and would
  // otherwise leave the view stuck mid-conversation.
  useEffect(() => {
    const jump = () => bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    jump();
    const t1 = setTimeout(jump, 150);
    const t2 = setTimeout(jump, 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [messages, otherTyping, vvBox]);

  const notifyTyping = () => {
    if (!activeConvId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    (socket as any).emit('dm:typing', { conversationId: activeConvId });
  };

  const handleSend = async () => {
    if (!text.trim() || !activeConvId || sending) return;
    setSending(true);
    const t = text.trim();
    const rTo = replyTo?.id ?? null;
    setText('');
    setReplyTo(null);
    try {
      const res = await emitWithAck<{ conversationId: string; text: string; replyToId: string | null }, Res<DirectMessage>>(
        'dm:send', { conversationId: activeConvId, text: t, replyToId: rTo }
      );
      if (res.ok) {
        setMessages(prev => [...prev, res.data]);
        setConversations(prev => prev.map(c =>
          c.id === activeConvId ? { ...c, lastMessage: t, lastMessageAt: res.data.createdAt } : c
        ));
      } else {
        setText(t);
      }
    } catch {
      setText(t);
    } finally {
      setSending(false);
    }
    inputRef.current?.focus();
  };

  const handleBack = () => {
    resetComposer();
    setActiveConvId(null);
    setMessages([]);
    setMsgError(null);
    setOtherTyping(false);
    // Opened on one person (toast, profile): forget that, or the same person could not be opened again.
    // The list effect then loads the list itself.
    if (activeDmUserId) useSocialStore.setState({ activeDmUserId: null });
    else loadConversations();
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await emitWithAck('dm:delete', { conversationId: convId });
    } catch {}
    setConversations(prev => prev.filter(c => c.id !== convId));
    setUnreadCounts(prev => { const m = new Map(prev); m.delete(convId); return m; });
    await refreshUnreadCount();
  };

  const openPicker = (id: string, el: Element) => {
    // Near the top of the chat the menu opens downwards, or the header would cut it off.
    const top = el.closest('.dm-scroll')?.getBoundingClientRect().top ?? 0;
    setPickerBelow(el.getBoundingClientRect().top - top < 130);
    setPickerFor(id);
  };
  const startCall = (wantVideo: boolean) => {
    if (!activeConvId || !activeOtherProfileId) return;
    useCallStore.getState().startOutgoing({
      peer: {
        profileId: activeOtherProfileId,
        username: activeUsername,
        avatar: activeAvatar || '👤',
        avatarUrl: activeAvatarUrl ?? null,
      },
      conversationId: activeConvId,
      video: wantVideo,
    });
  };
  const isUnread = (c: DmConversation) => c.unread || (unreadCounts.get(c.id) ?? 0) > 0;
  const unreadTotal = conversations.filter(isUnread).length;
  const shown = filterConversations(conversations, query, unreadOnly, isUnread, lang);
  const opening = !!activeDmUserId && !activeConvId;
  const typingNow = !!activeConvId && otherTyping;
  const statusText = typingNow ? t.dmPanel.typing : (presenceLabel(peerPresence, t, lang) ?? t.dmPanel.viewProfile);
  const statusTone = typingNow ? 'online' : presenceTone(peerPresence);
  const move = still ? { duration: 0 } : undefined;
  const pop = { initial: still ? false as const : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: still ? 0 : 8 }, transition: move };

  const listSkeleton = (
    <div aria-busy="true" data-testid="dm-loading">
      {[0, 1, 2, 3, 4].map(i => <div key={i} className="dm-skel"><i /><span><b /><b /></span></div>)}
    </div>
  );
  const errorState = (message: string, retry: () => void) => (
    <div className="dm-state" role="alert" data-testid="dm-error">
      <span className="ring"><Icon name="wifiOff" size={32} /></span>
      <b>{L.loadFailed}</b>
      <small>{message}</small>
      <button type="button" className="dm-pill" onClick={retry}><Icon name="refresh" size={18} weight={2} />{L.retry}</button>
    </div>
  );

  return createPortal(
    <AnimatePresence>
      {dmPanelOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={move}
          className="dm-scrim"
          onClick={closeDm}
        >
          <motion.div
            initial={{ x: still ? 0 : '100%' }}
            animate={{ x: 0 }}
            exit={{ x: still ? 0 : '100%' }}
            transition={move ?? { type: 'spring', stiffness: 300, damping: 30 }}
            className="vmk dm safe-top-only"
            data-testid="dm-panel"
            data-still={still || undefined}
            role="dialog"
            aria-modal="true"
            aria-label={t.dmPanel.messagesTitle}
            style={
              // Legacy-Android fallback: pin the panel to the visible rect
              // (top offset + height) so the input sits above the keyboard.
              vvBox ? { top: vvBox.top, height: vvBox.height, bottom: 'auto' } : undefined
            }
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <header className="dm-head" data-chat={activeConvId ? '' : undefined}>
              {activeConvId ? (
                <>
                  <button type="button" className="dm-icon" onClick={handleBack} aria-label={L.back} data-testid="dm-back">
                    <Icon name="back" size={24} weight={2.2} />
                  </button>
                  <button
                    type="button"
                    className="dm-peer"
                    onClick={() => activeOtherProfileId && openProfile(activeOtherProfileId)}
                    aria-label={L.profile(activeUsername)}
                    data-testid="dm-peer"
                  >
                    <Face pid={activeOtherProfileId} url={activeAvatarUrl} emoji={activeAvatar || '👤'} tone={presenceTone(peerPresence)} />
                    <span className="dm-peer-text">
                      <span className="dm-name dm-peer-name"><PlayerName profileId={activeOtherProfileId} name={activeUsername} /></span>
                      <span className="dm-status" data-tone={statusTone} data-testid="dm-status">{statusText}</span>
                    </span>
                  </button>
                  {activeOtherProfileId && (
                    <>
                      <button type="button" className="dm-icon" data-v="tone" onClick={() => startCall(false)} aria-label={t.dmPanel.callAudio} title={t.dmPanel.callAudio} data-testid="dm-call-audio">
                        <Glyph name="phone" size={20} />
                      </button>
                      <button type="button" className="dm-icon" data-v="tone" onClick={() => startCall(true)} aria-label={t.dmPanel.callVideo} title={t.dmPanel.callVideo} data-testid="dm-call-video">
                        <Glyph name="video" size={21} />
                      </button>
                    </>
                  )}
                </>
              ) : (
                <h2 className="dm-title">
                  <span>{t.dmPanel.messagesTitle}</span>
                  {unreadTotal > 0 && <span className="dm-count">{unreadTotal}</span>}
                </h2>
              )}
              <button type="button" className="dm-icon" data-v={activeConvId ? undefined : 'soft'} onClick={closeDm} aria-label={L.close} data-testid="dm-close">
                <Icon name="close" size={20} weight={2} />
              </button>
            </header>

            {/* Conversation list */}
            {!activeConvId ? (
              <>
                {!opening && conversations.length > 0 && (
                  <div className="dm-tools">
                    <div className="dm-search">
                      <Icon name="search" size={19} weight={2} />
                      <input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={L.search}
                        aria-label={L.search}
                        enterKeyHint="search"
                        data-testid="dm-search"
                      />
                      {query && (
                        <button type="button" className="dm-icon" onClick={() => setQuery('')} aria-label={L.clear}>
                          <Icon name="close" size={18} weight={2} />
                        </button>
                      )}
                    </div>
                    <div className="dm-filters">
                      <button type="button" className="dm-filter" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)} data-testid="dm-filter-all">{L.all}</button>
                      <button type="button" className="dm-filter" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)} data-testid="dm-filter-unread">
                        {L.unread}{unreadTotal > 0 && <span className="dm-count">{unreadTotal}</span>}
                      </button>
                    </div>
                  </div>
                )}
                <ScheduledTop />
                <div className="dm-scroll dm-list" data-testid="dm-list">
                  {opening ? (
                    msgError ? errorState(msgError, () => { setMsgError(null); setStartTry(n => n + 1); }) : listSkeleton
                  ) : loadingConvs && conversations.length === 0 ? listSkeleton
                  : convError && conversations.length === 0 ? errorState(convError, () => void loadConversations())
                  : conversations.length === 0 ? (
                    <div className="dm-state" data-testid="dm-empty">
                      <span className="ring"><Icon name="chat" size={34} /></span>
                      <b>{t.dmPanel.noMessages}</b>
                      <small>{t.dmPanel.noMessagesHint}</small>
                    </div>
                  ) : shown.length === 0 ? (
                    <div className="dm-state" data-testid="dm-nomatch">
                      <span className="ring"><Icon name={query ? 'search' : 'check'} size={32} /></span>
                      <b>{query ? L.noMatches : L.noUnread}</b>
                      <button type="button" className="dm-pill" onClick={() => { setQuery(''); setUnreadOnly(false); }}>{L.showAll}</button>
                    </div>
                  ) : shown.map(conv => {
                    const count = unreadCounts.get(conv.id) ?? 0;
                    const hasUnread = isUnread(conv);
                    return (
                      <SwipeableRow
                        key={conv.id}
                        onDelete={() => handleDeleteConversation(conv.id)}
                      >
                        <div className="dm-row" data-unread={hasUnread || undefined} data-testid="dm-row">
                          <button
                            type="button"
                            className="dm-row-ava"
                            onClick={() => openProfile(conv.otherUserId)}
                            aria-label={L.profile(conv.otherUsername)}
                          >
                            <Face pid={conv.otherUserId} url={conv.otherAvatarUrl} emoji={conv.otherAvatar} size="lg" ring={hasUnread} tone={presenceTone(listPresence[conv.otherUserId])} />
                          </button>
                          <button
                            type="button"
                            className="dm-row-main"
                            data-testid="dm-row-open"
                            onClick={() => openConversation(conv.id, conv.otherUsername, conv.otherAvatar, conv.otherUserId, conv.otherAvatarUrl)}
                          >
                            <div className="dm-line">
                              <span className="dm-name dm-row-name"><PlayerName profileId={conv.otherUserId} name={conv.otherUsername} /></span>
                              {conv.lastMessageAt && <span className="dm-row-time">{listTime(conv.lastMessageAt, lang)}</span>}
                            </div>
                            <div className="dm-line">
                              {conv.lastMessage
                                ? <Preview line={conv.lastMessage} lang={lang} />
                                : <p className="dm-preview" style={{ margin: 0 }}><span>{t.dmPanel.writeFirst}</span></p>}
                              {count > 0 ? (
                                <span className="dm-count" data-testid="dm-unread">{count > 99 ? '99+' : count}</span>
                              ) : hasUnread ? (
                                <span className="dm-dot" data-testid="dm-unread" />
                              ) : null}
                            </div>
                          </button>
                        </div>
                      </SwipeableRow>
                    );
                  })}
                </div>
              </>
            ) : (
              /* Chat view */
              <>
                <div className="dm-scroll dm-msgs" data-testid="dm-msgs" onClick={() => { setPickerFor(null); setShowAttach(false); }}>
                  {loadingMsgs ? (
                    <div aria-busy="true" data-testid="dm-loading">
                      {[58, 40, 66, 34, 52].map((w, i) => <div key={i} className="dm-skel-bubble" style={{ width: `${w}%`, marginLeft: i % 2 ? 'auto' : 0 }} />)}
                    </div>
                  ) : msgError ? (
                    errorState(msgError, () => void openConversation(activeConvId, activeUsername, activeAvatar, activeOtherProfileId, activeAvatarUrl))
                  ) : messages.length === 0 ? (
                    <div className="dm-state">
                      <Face pid={activeOtherProfileId} url={activeAvatarUrl} emoji={activeAvatar} size="xl" />
                      <span className="dm-name" style={{ fontSize: 18, fontWeight: 800 }}><PlayerName profileId={activeOtherProfileId} name={activeUsername} /></span>
                      <small>{t.dmPanel.writeFirst}</small>
                    </div>
                  ) : (
                    messages.map((msg, i) => {
                      const isMe = msg.senderId === myProfileId;
                      const prev = messages[i - 1];
                      const next = messages[i + 1];
                      const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
                      const groupEnd = !next
                        || next.senderId !== msg.senderId
                        || next.createdAt - msg.createdAt >= GROUP_WINDOW_MS
                        || new Date(next.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
                      const groupStart = newDay || !prev
                        || prev.senderId !== msg.senderId
                        || msg.createdAt - prev.createdAt >= GROUP_WINDOW_MS;
                      const isImage = msg.type === 'image' || msg.text.startsWith('data:image');
                      const quoted = msg.replyToId ? messages.find(m => m.id === msg.replyToId) : null;
                      const rxList = msg.reactions ? Object.values(msg.reactions) : [];
                      const rxCounts = rxList.reduce<Record<string, number>>((a, e) => { a[e] = (a[e] ?? 0) + 1; return a; }, {});
                      const hasRx = rxList.length > 0;
                      // The sender's copy is blank from the start: only the other side's opening makes it «seen» for them.
                      const burned = msg.viewOnce && (isMe ? !!msg.viewedAt : !msg.text);
                      const story = parseStoryReply(msg.text);
                      const canCopy = msg.type !== 'voice' && msg.type !== 'image' && msg.type !== 'call' && msg.type !== 'sticker' && !!msg.text && !msg.text.startsWith('data:');
                      return (
                        <div key={msg.id}>
                          {newDay && <div className="dm-day"><span>{dayLabel(msg.createdAt, lang)}</span></div>}
                          {msg.scheduled && <ScheduledMark kind={msg.scheduled} me={isMe} />}
                          <div className="dm-msg" data-testid="dm-msg" data-type={msg.type ?? 'text'}
                            data-me={isMe || undefined} data-start={groupStart || undefined} data-end={groupEnd || undefined} data-rx={hasRx || undefined}>
                            {/* Peer avatar — once per group, bottom-aligned (Messenger style) */}
                            {!isMe && (
                              <div className="dm-gutter">
                                {groupEnd && <Face pid={activeOtherProfileId} url={activeAvatarUrl} emoji={activeAvatar} size="xs" />}
                              </div>
                            )}
                            {/* Bubble wrapper — double-tap ❤️, long-press picker, swipe-right reply */}
                            <div
                              className="dm-bwrap"
                              data-testid="dm-bubble"
                              onClick={e => { e.stopPropagation(); handleBubbleTap(msg); }}
                              onContextMenu={e => { e.preventDefault(); openPicker(msg.id, e.currentTarget); }}
                              onTouchStart={e => {
                                const t = e.touches[0];
                                const el = e.currentTarget;
                                gestureRef.current = {
                                  id: msg.id, x: t.clientX, y: t.clientY, swiped: false,
                                  long: setTimeout(() => { openPicker(msg.id, el); navigator.vibrate?.(40); }, 450),
                                };
                              }}
                              onTouchMove={e => {
                                const g = gestureRef.current;
                                if (!g || g.id !== msg.id) return;
                                const t = e.touches[0];
                                const dx = t.clientX - g.x, dy = t.clientY - g.y;
                                if ((Math.abs(dx) > 10 || Math.abs(dy) > 10) && g.long) { clearTimeout(g.long); g.long = null; }
                                if (!g.swiped && dx > 56 && Math.abs(dy) < 40) {
                                  g.swiped = true;
                                  setReplyTo(msg);
                                  navigator.vibrate?.(30);
                                }
                              }}
                              onTouchEnd={() => {
                                const g = gestureRef.current;
                                if (g?.long) clearTimeout(g.long);
                                gestureRef.current = null;
                              }}
                            >
                              {/* Reactions + actions popover */}
                              <AnimatePresence>
                                {pickerFor === msg.id && (
                                  <motion.div {...pop} className="dm-menu" data-below={pickerBelow || undefined} data-testid="dm-menu"
                                    onClick={e => e.stopPropagation()}>
                                    <div>
                                      {REACTION_EMOJIS.map(em => (
                                        <button type="button" key={em} onClick={() => sendReaction(msg.id, em)}
                                          aria-pressed={!!myProfileId && msg.reactions?.[myProfileId] === em}>
                                          {em}
                                        </button>
                                      ))}
                                    </div>
                                    <div>
                                      <button type="button" data-testid="dm-menu-reply"
                                        onClick={() => { setReplyTo(msg); setPickerFor(null); inputRef.current?.focus(); }}>
                                        <Glyph name="reply" />{L.reply}
                                      </button>
                                      {/* The same long-press that reacts can also
                                          copy — that is what people reach for. */}
                                      {canCopy && (
                                        <button type="button" data-testid="dm-menu-copy"
                                          onClick={async () => {
                                            const ok = await copyText(msg.text);
                                            setPickerFor(null);
                                            setCopiedId(ok ? msg.id : null);
                                            setTimeout(() => setCopiedId(null), 1800);
                                          }}>
                                          <Icon name="copy" size={17} weight={2} />{L.copy}
                                        </button>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                                {copiedId === msg.id && (
                                  <motion.div {...pop} className="dm-toast">{L.copied}</motion.div>
                                )}
                              </AnimatePresence>

                              {msg.type === 'voice' ? (
                                <VoiceMessageBubble msg={msg} isMe={isMe} />
                              ) : msg.type === 'call' ? (() => {
                                const [kind, status] = (msg.text || 'audio:completed').split(':');
                                const secs = msg.audioDuration ?? 0;
                                const missedIn = status !== 'completed' && !isMe;
                                const label = status === 'completed' ? formatDuration(secs)
                                  : status === 'declined' ? (isMe ? t.dmPanel.callDeclined : t.dmPanel.callMissed)
                                  : (isMe ? t.dmPanel.callNoAnswer : t.dmPanel.callMissed);
                                return (
                                  <div className="dm-card" data-missed={missedIn || undefined}>
                                    <span className="dm-card-ic"><Glyph name={kind === 'video' ? 'video' : 'phone'} size={17} /></span>
                                    <span>
                                      <b style={{ display: 'block' }}>{kind === 'video' ? t.dmPanel.callVideo : t.dmPanel.callAudio}</b>
                                      <small>{isMe ? '↗' : '↙'} {label}</small>
                                    </span>
                                  </div>
                                );
                              })() : msg.type === 'sticker' ? (
                                <div className="dm-sticker">
                                  <span>{stickerByKey(msg.text)?.emoji ?? '🎭'}</span>
                                  <span>{stickerLabel(msg.text, t)}</span>
                                </div>
                              ) : msg.type === 'invite' ? (
                                <div className="dm-invite">
                                  <div>
                                    <span className="dm-card-ic"><Icon name="gamepad" size={20} /></span>
                                    <span>
                                      <b>{t.dmPanel.gameInvite}</b>
                                      <small>{t.dmPanel.room} · {msg.text}</small>
                                    </span>
                                  </div>
                                  <button type="button" data-testid="dm-join"
                                    onClick={e => { e.stopPropagation(); window.location.href = '/join/' + msg.text; }}>
                                    {t.dmPanel.joinGame}
                                  </button>
                                </div>
                              ) : msg.viewOnce ? (
                                <button
                                  type="button"
                                  className="dm-card"
                                  data-once={burned ? 'burned' : isMe ? 'mine' : 'open'}
                                  disabled={!!burned || isMe}
                                  onClick={e => { e.stopPropagation(); openViewOnce(msg); }}
                                >
                                  <span className="dm-card-ic"><Icon name={burned ? 'check' : 'eye'} size={18} weight={2} /></span>
                                  {burned ? t.dmPanel.viewed : isMe ? t.dmPanel.viewOnce : t.dmPanel.viewOnceOpen}
                                </button>
                              ) : isImage ? (
                                <button
                                  type="button"
                                  className="dm-photo"
                                  data-testid="dm-photo"
                                  onClick={e => { e.stopPropagation(); handleBubbleTap(msg); setViewImage(msg.text); }}
                                >
                                  <img src={msg.text} alt={L.photo} loading="lazy" />
                                </button>
                              ) : (
                                <div className="dm-bubble">
                                  {/* Quoted reply preview */}
                                  {msg.replyToId && (
                                    <span className="dm-quote">{quoted ? previewOf(quoted, t) : '…'}</span>
                                  )}
                                  {story ? (
                                    <>
                                      <span className="dm-story"><img src={story.thumb} alt="" />{t.dmPanel.storyReply}</span>
                                      {story.reply}
                                    </>
                                  ) : msg.text}
                                </div>
                              )}

                              {/* Reaction chips */}
                              {hasRx && (
                                <div className="dm-rx" data-testid="dm-rx">
                                  {Object.entries(rxCounts).map(([em, n]) => (
                                    <span key={em}>{em}{n > 1 && <b>{n}</b>}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                          {groupEnd && (
                            <p className="dm-meta">
                              <time>{clock(msg.createdAt)}</time>
                              {isMe && (
                                <span className="dm-ticks" data-testid="dm-ticks" data-read={msg.readAt ? '' : undefined} role="img" aria-label={msg.readAt ? L.read : L.sent}>
                                  <Glyph name={msg.readAt ? 'checks' : 'check'} size={16} weight={2.4} />
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                  {/* Typing indicator bubble */}
                  <AnimatePresence>
                    {otherTyping && (
                      <motion.div {...pop} className="dm-typing" data-testid="dm-typing">
                        <Face pid={activeOtherProfileId} url={activeAvatarUrl} emoji={activeAvatar} size="xs" />
                        <div><i /><i /><i /></div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <ScheduledInChat receiverId={activeOtherProfileId} />
                  <div ref={bottomRef} />
                </div>

                {/* Input bar */}
                <div className="dm-composer">
                  {/* Hidden image/GIF picker */}
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImagePick} data-testid="dm-file" />

                  {/* Send error */}
                  <AnimatePresence>
                    {voiceError && (
                      <motion.p {...pop} className="dm-error" role="alert">⚠ {voiceError}</motion.p>
                    )}
                  </AnimatePresence>

                  {/* Reply-to bar */}
                  <AnimatePresence>
                    {replyTo && (
                      <motion.div {...pop} className="dm-reply" data-testid="dm-replybar">
                        <div>
                          <p>{t.dmPanel.reply} · {replyTo.senderId === myProfileId ? t.dmPanel.you : activeUsername}</p>
                          <p>{previewOf(replyTo, t)}</p>
                        </div>
                        <button type="button" className="dm-icon" onClick={() => setReplyTo(null)} aria-label={L.cancel}>
                          <Icon name="close" size={18} weight={2} />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Attach popover: photo / GIF / view-once / game invite */}
                  <AnimatePresence>
                    {showAttach && (
                      <motion.div {...pop} className="dm-sheet" data-testid="dm-attach-sheet">
                        <button type="button" onClick={() => { viewOnceArmed.current = false; setShowAttach(false); fileRef.current?.click(); }} data-testid="dm-attach-photo">
                          <span><Icon name="image" size={20} /></span>
                          <b>{t.dmPanel.photoOrGif}</b>
                        </button>
                        <button type="button" onClick={() => { setShowAttach(false); setShowGifPicker(true); }} data-testid="dm-attach-gif">
                          <span style={{ fontSize: 11, fontWeight: 900 }}>GIF</span>
                          <span><b>GIF (Tenor)</b><small>{t.dmPanel.searchAndSend}</small></span>
                        </button>
                        <button type="button" onClick={() => { viewOnceArmed.current = true; setShowAttach(false); fileRef.current?.click(); }} data-testid="dm-attach-once">
                          <span><Icon name="eye" size={20} /></span>
                          <span><b>{t.dmPanel.viewOnce}</b><small>{t.dmPanel.disappearsAfterView}</small></span>
                        </button>
                        {myRoomCode && (
                          <button type="button" onClick={() => sendSpecial('invite', myRoomCode)} data-testid="dm-attach-invite">
                            <span><Icon name="gamepad" size={20} /></span>
                            <span><b>{t.dmPanel.inviteToGame}</b><small>{t.dmPanel.room} · {myRoomCode}</small></span>
                          </button>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Sticker sheet */}
                  <AnimatePresence>
                    {showStickers && (
                      <motion.div {...pop} className="dm-sheet dm-stickers" data-testid="dm-sticker-sheet">
                        {DM_STICKERS.map(s => (
                          <button type="button" key={s.key} onClick={() => sendSpecial('sticker', s.key)} data-testid={`dm-sticker-${s.key}`}>
                            <span>{s.emoji}</span>
                            <span>{stickerLabel(s.key, t)}</span>
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* write now, it arrives later */}
                  {activeOtherProfileId && !recording && !myProfileId?.startsWith('guest_') && (
                    <div className="sdm-openrow">
                      <button type="button" className="sdm-open" onClick={() => { setShowAttach(false); setShowStickers(false); setScheduling(true); }} data-testid="dm-schedule-open">⏰ დაგეგმვა</button>
                    </div>
                  )}
                  {scheduling && activeOtherProfileId && (
                    <ScheduleSheet
                      peer={{ id: activeOtherProfileId, username: activeUsername, avatar: activeAvatar, avatarUrl: activeAvatarUrl }}
                      text={text}
                      voice={pendingVoice ? {
                        duration: pendingVoice.duration,
                        fx: voicePick?.fx ?? null,
                        dataUrl: () => voicePick ? Promise.resolve(voicePick.dataUrl) : new Promise<string>((resolve, reject) => {
                          const fr = new FileReader();
                          fr.onload = () => resolve(String(fr.result));
                          fr.onerror = () => reject(new Error('read failed'));
                          fr.readAsDataURL(pendingVoice.blob);
                        }),
                      } : null}
                      onClose={() => setScheduling(false)}
                      onScheduled={() => { setText(''); discardVoice(); }}
                    />
                  )}

                  {pendingVoice ? (
                    /* ── Review: hear it, pick a voice, then send ── */
                    <div className="dm-review" data-testid="dm-review">
                      <VoiceFxPicker
                        source={pendingVoice.blob}
                        maxChars={dmVoiceCap}
                        onPick={setVoicePick}
                      />
                      <div className="dm-bar">
                        <button type="button" className="dm-round" data-v="bad" onClick={discardVoice} aria-label={t.dmPanel.delete} title={t.dmPanel.delete} data-testid="dm-voice-discard">
                          <Icon name="trash" size={20} weight={2} />
                        </button>
                        <audio
                          key={voicePick?.dataUrl ?? 'original'}
                          src={voicePick?.dataUrl ?? pendingUrl ?? undefined}
                          controls
                        />
                        <button type="button" className="dm-round" data-v="send" onClick={() => void sendPendingVoice()} disabled={voiceBusy} aria-label={L.send} data-testid="dm-voice-send">
                          {voiceBusy ? <span className="vmk-spin" /> : <Icon name="send" size={20} weight={2} />}
                        </button>
                      </div>
                    </div>
                  ) : recording ? (
                    /* ── Recording bar: stop or cancel ── */
                    <div className="dm-bar" data-testid="dm-recording">
                      <button type="button" className="dm-round" onClick={cancelRecording} aria-label={L.cancel} data-testid="dm-rec-cancel">
                        <Icon name="close" size={20} weight={2.2} />
                      </button>
                      <div className="dm-rec">
                        <i />
                        {/* The real input, not an animation on a timer. */}
                        <MicLevel level={micLevel} bars={24} color="#ff6f8a" dim="rgba(255,111,138,0.25)" height={22} />
                        <span style={{ marginLeft: 'auto' }}>{formatDuration(seconds)}</span>
                      </div>
                      {/* Stop — the clip then waits for review */}
                      <button type="button" className="dm-round" data-v="send" onClick={finishRecording} aria-label={L.send} data-testid="dm-rec-done">
                        <Icon name="send" size={20} weight={2} />
                      </button>
                    </div>
                  ) : (
                    /* ── Normal text input bar ── */
                    <div className="dm-bar">
                      <button
                        type="button"
                        className="dm-round"
                        onClick={() => { setShowAttach(v => !v); setShowStickers(false); }}
                        disabled={sending}
                        aria-label={t.dmPanel.attach}
                        title={t.dmPanel.attach}
                        aria-expanded={showAttach}
                        data-testid="dm-attach"
                      >
                        <Icon name={showAttach ? 'close' : 'plus'} size={22} weight={2.2} />
                      </button>

                      <div className="dm-input">
                        <input
                          ref={inputRef}
                          value={text}
                          onChange={e => { setText(e.target.value); notifyTyping(); }}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
                          }}
                          placeholder={t.dmPanel.messagePlaceholder}
                          maxLength={500}
                          style={{ colorScheme: 'dark' }}
                          data-testid="dm-input"
                        />
                        <button
                          type="button"
                          onClick={() => { setShowStickers(v => !v); setShowAttach(false); }}
                          disabled={sending}
                          aria-label={t.dmPanel.stickersTitle}
                          title={t.dmPanel.stickersTitle}
                          aria-expanded={showStickers}
                          data-testid="dm-stickers"
                        >
                          <Glyph name="smile" size={23} />
                        </button>
                      </div>

                      {/* Mic (no text) or Send (has text) */}
                      {text.trim() ? (
                        <button type="button" key="send" className="dm-round" data-v="send" onClick={handleSend} disabled={sending} aria-label={L.send} data-testid="dm-send">
                          <Icon name="send" size={20} weight={2} />
                        </button>
                      ) : (
                        <button type="button" className="dm-round" onClick={() => { setVoiceError(null); void startRecording(); }} disabled={sending}
                          aria-label={t.dmPanel.voiceMessageTitle} title={t.dmPanel.voiceMessageTitle} data-testid="dm-mic">
                          <Icon name="mic" size={21} weight={2} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Fullscreen image viewer */}
            <AnimatePresence>
              {viewImage && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={move}
                  className="dm-viewer"
                  data-testid="dm-viewer"
                  onClick={() => setViewImage(null)}
                >
                  <div>
                    <button type="button" className="dm-icon" onClick={() => setViewImage(null)} aria-label={L.close}>
                      <Icon name="close" size={20} weight={2} />
                    </button>
                  </div>
                  <img src={viewImage} alt="" onClick={e => e.stopPropagation()} />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Tenor GIF picker */}
            <AnimatePresence>
              {showGifPicker && <GifPicker onSelect={sendGifUrl} onClose={() => setShowGifPicker(false)} zIndex={880} />}
            </AnimatePresence>

            {/* View-once fullscreen — closing burns the photo */}
            <AnimatePresence>
              {viewOnceOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={move}
                  className="dm-viewer"
                  data-testid="dm-viewonce"
                  onClick={closeViewOnce}
                >
                  <div>
                    <span>{t.dmPanel.viewOnceHint}</span>
                    <button type="button" className="dm-icon" onClick={closeViewOnce} aria-label={L.close}>
                      <Icon name="close" size={20} weight={2} />
                    </button>
                  </div>
                  <img src={viewOnceOpen.text} alt="" onClick={e => e.stopPropagation()} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
