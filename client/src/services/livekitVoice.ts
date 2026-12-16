/**
 * livekitVoice — reusable LiveKit voice client (module-level singleton).
 *
 * One LiveKit Room at a time. The session lives outside React so it survives
 * component remounts (Lobby → Game transitions), mirroring webrtcService.
 *
 * Flow:
 *   1. fetch a token from the backend (GET /livekit/token)
 *   2. connect with livekit-client using { token, url } from the response
 *   3. remote audio tracks auto-attach to hidden <audio> elements
 *
 * NAT traversal (mobile data ↔ WiFi) is handled by the LiveKit server's
 * ICE/TURN — no app-side TURN config needed.
 */
// livekit-client is ~1 MB: it is loaded the first time a voice room is joined, not with the app (see loadLk).
import type * as LK from 'livekit-client';
type Room = LK.Room; type ConnectionState = LK.ConnectionState;
type RemoteTrack = LK.RemoteTrack; type RemoteTrackPublication = LK.RemoteTrackPublication; type RemoteParticipant = LK.RemoteParticipant;
let RoomCls!: typeof LK.Room, RoomEvent!: typeof LK.RoomEvent, Track!: typeof LK.Track, ConnectionState!: typeof LK.ConnectionState, VideoQuality!: typeof LK.VideoQuality;
let roomOptionsFor!: typeof import('@/lib/livekitRoomOptions').roomOptionsFor;
let lkLoad: Promise<void> | null = null;
function loadLk(): Promise<void> {
  return lkLoad ??= Promise.all([import('livekit-client'), import('@/lib/livekitRoomOptions')]).then(([m, o]) => {
    RoomCls = m.Room; RoomEvent = m.RoomEvent; Track = m.Track; ConnectionState = m.ConnectionState; VideoQuality = m.VideoQuality;
    roomOptionsFor = o.roomOptionsFor;
  }).catch(e => { lkLoad = null; throw e; });
}
import { emitWithAck } from '@/lib/socket';
import { tNow } from '@/store/langStore';
import { voiceHeadcount } from '@/lib/voiceCount';
import type { VoiceLink } from '@/lib/cfSfuHelpers';
import { applyVoiceMask, resetVoiceMask, type VoiceMaskPreset } from '@/lib/voiceMask';
import { prepareCapture, prepareAmbient, setCaptureLive } from '@/lib/voiceCapture';
import { setNativeVoiceActive } from '@/lib/nativeVoice';
import type { Disguise } from '@/lib/voiceDisguise';
import { p2pSetListenMuted, p2pSetListenOnly, p2pSetMaskTag, p2pJoin, p2pLeave, p2pSetMic, p2pStartAudio, p2pActive, p2pApplyMask, p2pSetCamera } from '@/services/p2pVoice';
import { cfSetListenMuted, cfSetListenOnly, cfJoin, cfLeave, cfActive, cfSetMic, cfStartAudio, cfApplyMask, cfSetMaskTag, cfReportFallback, CfFallbackError } from '@/services/cfSfuVoice';

/** Either kind of phone-side voice (p2p mesh or Cloudflare SFU) is running: the two answer to the same calls below. */
const meshOn = (): boolean => p2pActive() || cfActive();
const mSetMic = (on: boolean): Promise<boolean> => (cfActive() ? cfSetMic(on) : p2pSetMic(on));
const mStartAudio = (): Promise<boolean> => (cfActive() ? cfStartAudio() : p2pStartAudio());
const mApplyMask = (preset: VoiceMaskPreset | null): Promise<void> => (cfActive() ? cfApplyMask(preset) : p2pApplyMask(preset));


const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';

export type LiveKitStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface LiveKitVoiceState {
  status: LiveKitStatus;
  room: string | null;
  /** User wants their mic on (subject to `dead` lock below). */
  micEnabled: boolean;
  /** Server forced listen-only (dead player) — mic cannot be turned on. */
  dead: boolean;
  /** Phase rule forced the mic off (e.g. not your speaking turn). */
  forceMuted: boolean;
  /** Human-readable reason for the phase force-mute. */
  forceMuteReason: string | null;
  /** Local camera is publishing. */
  cameraOn: boolean;
  participants: number;
  /** Browser blocked remote audio autoplay (mobile) — needs a tap to unlock. */
  audioBlocked: boolean;
  /**
   * How the voice line is doing, for the little dot in the voice bar (only the Cloudflare/p2p paths report anything but 'ok'):
   * 'reconnecting' = it is mending itself, 'p2p' = the SFU was given up and the room goes phone to phone, 'failed' = joining did not work (retry button).
   */
  link: VoiceLink;
  /** Bumped on any video / active-speaker change so React re-reads the getters. */
  rev: number;
  error: string | null;
}

const INITIAL: LiveKitVoiceState = {
  status: 'disconnected', room: null, micEnabled: false, dead: false, forceMuted: false, forceMuteReason: null, cameraOn: false, participants: 0, audioBlocked: false, link: 'ok', rev: 0, error: null,
};

// ── Module-level singleton ─────────────────────────────────────────────
let room: Room | null = null;
// Whether OUR microphone is currently open, so the audio session is not pulled
// out from under it by a voice post being played somewhere else in the app.
let micLive = false;
let state: LiveKitVoiceState = { ...INITIAL };
let currentRoomId: string | null = null;
let joinSeq = 0; // guards against races between rapid join/leave
const listeners = new Set<(s: LiveKitVoiceState) => void>();
const audioEls = new Map<string, HTMLAudioElement>();
/** A game closed this room's voice (the Azazel game outside the day): every received sound is muted, whoever publishes — see setRoomListenMuted. */
let roomListenMuted = false;
/**
 * Mute (or unmute) EVERYTHING received in the current voice room, on every transport (LiveKit, Cloudflare SFU, phone to phone, the relay).
 * The server cannot take back a track that is already published, so this is what makes a modified client that keeps publishing unheard by
 * honest ones. Module-level: it survives a re-join, and a game must set it back to false when it ends.
 */
export function setRoomListenMuted(muted: boolean): void {
  roomListenMuted = muted;
  applyListen();
  p2pSetListenMuted(muted); cfSetListenMuted(muted);
}
/** A turn-based game (Bunker): only this identity is heard, whatever it publishes — everyone else's sound is muted on this phone (null = everybody). */
let listenOnly: string | null = null;
const identityOfKey = (k: string): string => k.slice(0, k.lastIndexOf(':'));
function applyListen(): void {
  audioEls.forEach((el, k) => { el.muted = roomListenMuted || (listenOnly !== null && identityOfKey(k) !== listenOnly); });
}
export function setRoomListenOnly(identity: string | null): void {
  listenOnly = identity;
  applyListen();
  p2pSetListenOnly(identity); cfSetListenOnly(identity);
}
export const isRoomListenMuted = (): boolean => roomListenMuted;
// Remote camera video, keyed by participant identity (== player id).
let remoteVideo = new Map<string, MediaStream>();
let localVideoStream: MediaStream | null = null;
let speakingIdentities = new Set<string>();
/**
 * The simulcast layer we last asked each publisher for, so a reflow that
 * changes nothing costs no signalling. Cleared with the rest of the media when
 * the room changes — otherwise the next room's first layout would skip every
 * subscription it believes it has already set.
 */
const lastQuality = new Map<string, string>();

/** Remote camera streams keyed by participant identity (player id). */
export function getLiveKitRemoteVideo(): Map<string, MediaStream> { return remoteVideo; }
export function getLiveKitLocalVideo(): MediaStream | null { return localVideoStream; }
export function getLiveKitSpeaking(): Set<string> { return speakingIdentities; }
/** Who is wearing a voice mask right now (identity → preset key). Only the fact and the preset; read after `rev` changes. */
const remoteMasks = new Map<string, string>();
export function getLiveKitMasks(): Map<string, string> { return remoteMasks; }
function setRemoteMask(identity: string, tag: string | null | undefined): void {
  if ((remoteMasks.get(identity) ?? null) === (tag || null)) return;
  if (tag) remoteMasks.set(identity, tag); else remoteMasks.delete(identity);
  bumpRev();
}
/** Tell the room whether I wear a mask (a LiveKit participant attribute; phone to phone, a small message to each phone). */
function publishMaskTag(): void {
  const tag = desired() ?? '';
  if (room) { try { void room.localParticipant.setAttributes({ mask: tag }).catch(() => {}); } catch { /* the badge is a nicety */ } }
  if (p2pActive()) p2pSetMaskTag(tag);
  if (cfActive()) cfSetMaskTag(tag);
}

function patch(p: Partial<LiveKitVoiceState>) {
  state = { ...state, ...p };
  listeners.forEach(l => l(state));
}

export function getLiveKitState(): LiveKitVoiceState { return state; }

export function subscribeLiveKit(l: (s: LiveKitVoiceState) => void): () => void {
  listeners.add(l); l(state);
  return () => listeners.delete(l);
}

function mapStatus(cs: ConnectionState): LiveKitStatus {
  switch (cs) {
    case ConnectionState.Connecting:   return 'connecting';
    case ConnectionState.Connected:    return 'connected';
    case ConnectionState.Reconnecting: return 'reconnecting';
    default:                           return 'disconnected';
  }
}

function attachTrack(track: RemoteTrack, p: RemoteParticipant, sid: string) {
  if (track.kind === Track.Kind.Audio) {
    const el = track.attach() as HTMLAudioElement;
    el.autoplay = true;
    (el as any).playsInline = true;
    el.style.display = 'none';
    document.body.appendChild(el);
    el.muted = roomListenMuted || (listenOnly !== null && p.identity !== listenOnly);
    audioEls.set(p.identity + ':' + sid, el);
  } else if (track.kind === Track.Kind.Video) {
    // Expose remote camera as a MediaStream for the UI's <video> tiles.
    remoteVideo.set(p.identity, new MediaStream([track.mediaStreamTrack]));
    bumpRev();
  }
}

function detachTrack(track: RemoteTrack, p: RemoteParticipant, sid: string) {
  if (track.kind === Track.Kind.Audio) {
    const el = audioEls.get(p.identity + ':' + sid);
    if (el) { el.remove(); audioEls.delete(p.identity + ':' + sid); }
  } else if (track.kind === Track.Kind.Video) {
    remoteVideo.delete(p.identity);
    bumpRev();
  }
}

function clearMedia() {
  audioEls.forEach(el => el.remove());
  audioEls.clear();
  remoteVideo = new Map();
  lastQuality.clear();
  localVideoStream = null;
  speakingIdentities = new Set();
}

let _rev = 0;
function bumpRev() { patch({ rev: ++_rev }); }

/** Not LiveKit's numParticipants (it counts me even when I only listen): remote participants + me if my token may publish. */
function lkHeadcount(r: Room): number {
  const remotes = [...r.remoteParticipants.values()];
  return voiceHeadcount(remotes.map(() => ({})), r.localParticipant?.permissions?.canPublish !== false);
}

function wireRoom(r: Room) {
  r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    attachTrack(track, p, pub.trackSid);
  });
  r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    detachTrack(track, p, pub.trackSid);
  });
  r.on(RoomEvent.ConnectionStateChanged, (cs: ConnectionState) => {
    patch({ status: mapStatus(cs) });
  });
  const updateCount = () => patch({ participants: lkHeadcount(r) });
  r.on(RoomEvent.ParticipantConnected, updateCount);
  r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
    remoteVideo.delete(p.identity);
    setRemoteMask(p.identity, null);
    updateCount();
  });
  r.on(RoomEvent.ParticipantPermissionsChanged, updateCount);
  r.on(RoomEvent.ParticipantAttributesChanged, (_c: Record<string, string>, p: any) => {
    if (p && !p.isLocal) setRemoteMask(p.identity, p.attributes?.mask);
  });
  r.on(RoomEvent.Disconnected, () => { /* status handled by ConnectionStateChanged */ });
  // Mobile browsers (esp. iOS) block remote-audio autoplay until a user gesture.
  r.on(RoomEvent.AudioPlaybackStatusChanged, () => {
    patch({ audioBlocked: !r.canPlaybackAudio });
  });
  // Speaking rings.
  r.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    speakingIdentities = new Set(speakers.map(s => s.identity));
    bumpRev();
  });
  // Camera off in LiveKit MUTES the publication (no unsubscribe), which would
  // leave a frozen/black <video> — drop/restore the remote stream on mute state.
  r.on(RoomEvent.TrackMuted, (pub: any, participant: any) => {
    if (pub?.kind !== Track.Kind.Video) return;
    if (participant?.isLocal) { localVideoStream = null; bumpRev(); return; }
    if (participant?.identity) { remoteVideo.delete(participant.identity); bumpRev(); }
  });
  r.on(RoomEvent.TrackUnmuted, (pub: any, participant: any) => {
    if (pub?.kind !== Track.Kind.Video) return;
    const mst = pub?.track?.mediaStreamTrack;
    if (!mst) return;
    if (participant?.isLocal) { localVideoStream = new MediaStream([mst]); bumpRev(); return; }
    if (participant?.identity) { remoteVideo.set(participant.identity, new MediaStream([mst])); bumpRev(); }
  });
  // Event-driven local self-view: the moment our camera track publishes, expose
  // it as a stream (more reliable than capturing it right after setCameraEnabled).
  r.on(RoomEvent.LocalTrackPublished, (pub: any) => {
    if (pub?.kind === Track.Kind.Video && pub?.track?.mediaStreamTrack) {
      localVideoStream = new MediaStream([pub.track.mediaStreamTrack]);
      patch({ cameraOn: true, rev: ++_rev });
    }
    // Voice Mask perk. Hooked on publish rather than on join because the mic
    // track appears at several different moments — initial join, the iOS
    // gesture retry, and every unmute that republishes — and the mask has to
    // survive all of them.
    if (pub?.kind === Track.Kind.Audio && desired()) {
      void applyVoiceMask(r, desired());
    }
  });
  r.on(RoomEvent.LocalTrackUnpublished, (pub: any) => {
    if (pub?.kind === Track.Kind.Video) { localVideoStream = null; patch({ cameraOn: false, rev: ++_rev }); }
  });
}

// ── Voice Mask / Disguise ──────────────────────────────────────────────
// The wish is kept here rather than in the component tree: the mask must be
// re-applied by LocalTrackPublished long after whatever UI set it has unmounted.
//
// TWO wishes, not one. The coin-shop pitch mask is a cosmetic; the verified
// disguise is the thing standing between a player and being recognised. If they
// shared a slot, the perk push that runs on every reconnect would quietly strip
// a disguise mid-game — so the disguise simply wins while it is on, and the
// perk comes back by itself the moment it is switched off.
let perkMask: VoiceMaskPreset | null = null;
let disguiseMask: Disguise | null = null;
/**
 * WHICH room the disguise was chosen for.
 *
 * A disguise belongs to the table you put it on, not to you. Carrying it into
 * the next room — or into a private call — was the surprise: a player picks a
 * voice for one mafia game and then rings a friend in it. So the wish is bound
 * to a room id and dropped the moment a DIFFERENT room is joined; your normal
 * voice is what every new conversation starts with.
 *
 * Null while the choice is made outside any room (the lobby strip, before the
 * game connects) — that first room adopts it rather than throwing it away.
 */
let disguiseRoom: string | null = null;
function desired(): VoiceMaskPreset | null { return disguiseMask ?? perkMask; }

/**
 * Remembered as a PAIR, never as a bare voice.
 *
 * A reload in the middle of a game must not hand the table the real voice back
 * — that is the one moment the whole disguise was for. But the voice alone,
 * remembered forever, is what made it follow players into other rooms. The
 * room it belongs to is therefore part of what is stored, and it is honoured
 * only when that same room is joined again.
 */
const DISGUISE_KEY = 'vm.incognito.voice';
function persistDisguise(): void {
  try {
    if (disguiseMask) localStorage.setItem(DISGUISE_KEY, JSON.stringify({ v: disguiseMask, r: disguiseRoom }));
    else localStorage.removeItem(DISGUISE_KEY);
  } catch { /* private mode */ }
}
(function restoreDisguise() {
  try {
    const raw = localStorage.getItem(DISGUISE_KEY);
    if (!raw) return;
    // Older builds stored the bare preset name and meant it forever. That is
    // the habit being broken, so a leftover one is dropped rather than adopted
    // by whatever room happens to be next.
    if (raw[0] !== '{') { localStorage.removeItem(DISGUISE_KEY); return; }
    const p = JSON.parse(raw);
    if (p?.v) { disguiseMask = p.v as Disguise; disguiseRoom = typeof p.r === 'string' ? p.r : null; }
  } catch { /* unreadable — no disguise is the safe default */ }
})();

// Anything showing the disguise has to hear about a drop it did not ask for.
const disguiseListeners = new Set<(d: Disguise | null) => void>();
export function onDisguiseChange(fn: (d: Disguise | null) => void): () => void {
  disguiseListeners.add(fn);
  return () => disguiseListeners.delete(fn);
}
function announceDisguise(): void { disguiseListeners.forEach(l => l(disguiseMask)); }

/** Set (or clear) the pitch mask on the local mic. Safe before the mic exists. */
export async function setLiveKitVoiceMask(preset: VoiceMaskPreset | null): Promise<void> {
  perkMask = preset;
  await applyVoiceMask(room, desired());
  if (meshOn()) await mApplyMask(desired());
  publishMaskTag();
}

/** Set (or clear) the verified voice disguise. Overrides the perk while on. */
export async function setLiveKitDisguise(preset: Disguise | null): Promise<void> {
  disguiseMask = preset;
  disguiseRoom = preset ? currentRoomId : null;
  persistDisguise();
  await applyVoiceMask(room, desired());
  if (meshOn()) await mApplyMask(desired());
  publishMaskTag();
}

export function getLiveKitDisguise(): Disguise | null { return disguiseMask; }

/** The preset currently wished for — used to re-apply after a reconnect. */
export function getLiveKitVoiceMask(): VoiceMaskPreset | null { return desired(); }

/** Unlock remote audio playback. MUST be called from a user gesture (tap). */
export async function startLiveKitAudio(): Promise<void> {
  if (meshOn()) { const ok = await mStartAudio(); patch({ audioBlocked: !ok }); return; }
  if (!room) return;
  try { await room.startAudio(); patch({ audioBlocked: !room.canPlaybackAudio }); }
  catch { /* still blocked — user can retry */ }
}

// Cache the server's LiveKit-enabled flag so the UI can mount the voice path
// from runtime config alone (just the 3 LIVEKIT_* env vars — no client rebuild).
let _enabledCache: boolean | null = null;
/** How voice travels, as the server says: through LiveKit, or phone to phone (services/p2pVoice.ts). */
let _mode: 'livekit' | 'p2p' | 'cfsfu' = 'livekit';
/** Synchronous cached enabled flag (null until the first probe resolves). */
export function getLiveKitEnabledCached(): boolean | null { return _enabledCache; }
export async function fetchLiveKitEnabled(): Promise<boolean> {
  if (_enabledCache !== null) return _enabledCache;
  try {
    const res = await fetch(`${SERVER_URL}/livekit/status?v=2`);
    const json = await res.json();
    _enabledCache = !!json?.enabled;
    _mode = json?.mode === 'p2p' ? 'p2p' : json?.mode === 'cfsfu' ? 'cfsfu' : 'livekit';
  } catch { _enabledCache = false; }
  return _enabledCache;
}

async function fetchToken(identity: string, roomId: string, canPublish: boolean): Promise<{ token: string; url: string }> {
  // A faction's night room (`id::mafia`, `id::yakuza`) is refused by the open
  // route — anyone could name it there. The game socket issues it instead,
  // after checking this player's team, life and phase on the server.
  if (roomId.includes(':')) {
    const res = await emitWithAck<unknown, { ok: boolean; data?: { token: string; url: string; room: string }; error?: string }>(
      'voice:livekit_token', {},
    );
    if (!res?.ok || !res.data?.token || !res.data.url) throw new Error(res?.error || 'Failed to get voice token.');
    if (res.data.room !== roomId) throw new Error('Voice room changed; retrying.');
    return { token: res.data.token, url: res.data.url };
  }
  const qs = new URLSearchParams({ identity, room: roomId, canPublish: canPublish ? '1' : '0' });
  const res = await fetch(`${SERVER_URL}/livekit/token?${qs.toString()}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.ok || !json.token || !json.url) {
    throw new Error(json?.error || 'Failed to get voice token.');
  }
  return { token: json.token, url: json.url };
}

export interface JoinVoiceOpts {
  /** false → join muted & listen-only (player already dead). */
  alive?: boolean;
}

/**
 * Join the LiveKit room for `roomId` as `identity`. Idempotent for the same
 * room; switching rooms leaves the previous one first. livekit-client handles
 * auto-reconnect internally.
 */
let lastJoin: { identity: string; roomId: string; opts: JoinVoiceOpts } | null = null;

/** The red "თავიდან ცდა" button: run the last join again from scratch (keeps the dead / force-muted state). */
export async function retryLiveKitVoice(): Promise<void> {
  const j = lastJoin;
  if (!j) return;
  const { dead, forceMuted, forceMuteReason } = state;
  patch({ link: 'reconnecting', error: null });
  await leaveLiveKitVoice({ switching: true });
  patch({ link: 'reconnecting', dead });
  await joinLiveKitVoice(j.identity, j.roomId, { ...j.opts, alive: !dead });
  if (forceMuted && meshOn()) await setLiveKitForceMuted(true, forceMuteReason);
}

export async function joinLiveKitVoice(identity: string, roomId: string, opts: JoinVoiceOpts = {}): Promise<void> {
  if (currentRoomId === roomId && room && room.state !== ConnectionState.Disconnected) {
    return; // already in this room
  }
  if (currentRoomId === roomId && meshOn()) return;
  lastJoin = { identity, roomId, opts };
  await leaveLiveKitVoice({ switching: true });
  await fetchLiveKitEnabled();
  if (_mode === 'cfsfu') return joinCf(identity, roomId, opts);
  if (_mode === 'p2p') return joinP2P(identity, roomId, opts);

  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId;

  // A disguise does not travel. Chosen with no room open, this first room
  // adopts it; chosen for some other room, it ends here — which is what makes
  // "my own voice" the state every new room and every call starts in.
  if (disguiseMask) {
    if (disguiseRoom === null) disguiseRoom = roomId;
    else if (disguiseRoom !== roomId) { disguiseMask = null; disguiseRoom = null; announceDisguise(); }
    persistDisguise();
  }
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, error: null });

  try {
    const { token, url } = await fetchToken(identity, roomId, alive);
    if (seq !== joinSeq) return; // a newer join/leave superseded us

    await loadLk();
    if (seq !== joinSeq) return;
    const r = new RoomCls(roomOptionsFor(roomId));
    wireRoom(r);
    await r.connect(url, token);
    if (seq !== joinSeq) { r.disconnect(); return; }

    room = r;
    r.remoteParticipants.forEach(p => setRemoteMask(p.identity, p.attributes?.mask));
    publishMaskTag();
    patch({ status: mapStatus(r.state), participants: lkHeadcount(r), audioBlocked: !r.canPlaybackAudio });
    // Android: keep the room running behind other apps. Started here, on
    // screen, because Android will not start it once the app is behind.
    setNativeVoiceActive(true);

    // Alive players publish their mic on by default; dead players stay muted.
    if (alive) {
      try {
        // Safari refuses capture outright while its audio session is in the
        // 'playback' category — which is where playing any voice clip leaves it.
        prepareCapture();
        await r.localParticipant.setMicrophoneEnabled(true);
        setCaptureLive(true);
        micLive = true;
        patch({ micEnabled: true });
      } catch (micErr: any) {
        // iOS blocks getUserMedia outside a user gesture. The ROOM connection
        // succeeded — stay connected in listen mode (no scary raw browser
        // error) and grab the mic automatically on the first tap.
        patch({ micEnabled: false, error: null });
        armLiveKitMicGestureRetry(r);
        void micErr;
      }
    }
  } catch (e: any) {
    if (seq === joinSeq) {
      patch({ status: 'disconnected', error: friendlyLiveKitError(e) });
      currentRoomId = null;
    }
    throw e;
  }
}

function meshHooks() {
  return {
    onState: (p: any) => patch({ ...p, ...(p.error === undefined ? {} : { error: p.error }) } as Partial<LiveKitVoiceState>),
    onSpeaking: (who: Set<string>) => { speakingIdentities = who; bumpRev(); },
    onVideo: (id: string, stream: MediaStream | null) => { if (stream) remoteVideo.set(id, stream); else remoteVideo.delete(id); bumpRev(); },
    onMask: (id: string, tag: string | null) => setRemoteMask(id, tag),
  };
}

let cfIdentity = '';
/**
 * Voice through the Cloudflare SFU (services/cfSfuVoice.ts). Anything wrong when joining (API error, unsupported browser)
 * and this very session goes phone to phone instead — the player only notices nothing. Camera is not carried by the SFU.
 */
async function joinCf(identity: string, roomId: string, opts: JoinVoiceOpts): Promise<void> {
  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId; cfIdentity = identity;
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, error: null });
  try {
    const r = await cfJoin(identity, roomId, alive, { ...meshHooks(), onFallback: why => { void cfToP2P(why); } });
    publishMaskTag();
    if (seq !== joinSeq) return;
    setNativeVoiceActive(true);
    if (r.publish && alive && !state.forceMuted) {
      try { prepareCapture(); await mSetMic(true); setCaptureLive(true); micLive = true; patch({ micEnabled: true }); void mApplyMask(desired()); }
      catch { patch({ micEnabled: false, error: null }); armP2PMicGestureRetry(); }
    }
  } catch (e: any) {
    if (seq !== joinSeq) return;
    if (e instanceof CfFallbackError) {
      console.warn('[voice] Cloudflare SFU unavailable, using p2p:', e.kind);
      await cfLeave(false).catch(() => {});
      currentRoomId = null;
      return joinP2P(identity, roomId, opts);
    }
    patch({ status: 'disconnected', error: friendlyLiveKitError(e), link: 'failed' }); currentRoomId = null;
  }
}

/** The SFU failed in the middle of a session, or a camera is wanted: carry on in the same room the p2p way, keeping mute state. */
async function cfToP2P(why: string): Promise<void> {
  const rid = currentRoomId, id = cfIdentity;
  if (!rid) return;
  const { dead, forceMuted, forceMuteReason } = state;
  cfReportFallback(rid, why.replace(/[^a-z-]/gi, '').slice(0, 12) || 'switch');
  await cfLeave(false).catch(() => {});   // also lets go of the microphone: p2p asks for its own
  await leaveLiveKitVoice({ switching: true });
  await joinP2P(id, rid, { alive: !dead });
  if (state.status === 'disconnected') return;   // joinP2P failed: the bar shows the red retry
  patch({ link: 'p2p' });   // the blue dot: the SFU was given up for this session
  if (forceMuted) await setLiveKitForceMuted(true, forceMuteReason);
}

/** The same join, phone to phone: no token, no LiveKit room — our server only introduces the phones. */
async function joinP2P(identity: string, roomId: string, opts: JoinVoiceOpts): Promise<void> {
  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId;
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, error: null });
  try {
    const r = await p2pJoin(identity, roomId, alive, meshHooks());
    publishMaskTag();
    if (seq !== joinSeq) return;
    setNativeVoiceActive(true);
    if (r.publish && alive && !state.forceMuted) {
      try { prepareCapture(); await mSetMic(true); setCaptureLive(true); micLive = true; patch({ micEnabled: true }); void mApplyMask(desired()); }
      catch { patch({ micEnabled: false, error: null }); armP2PMicGestureRetry(); }
    }
  } catch (e: any) {
    if (seq === joinSeq) { patch({ status: 'disconnected', error: friendlyLiveKitError(e), link: 'failed' }); currentRoomId = null; }
  }
}

function armP2PMicGestureRetry(): void {
  const retry = () => {
    document.removeEventListener('touchend', retry);
    document.removeEventListener('click', retry);
    if (!meshOn() || state.dead || state.forceMuted || state.micEnabled) return;
    prepareCapture();
    mSetMic(true).then(on => patch({ micEnabled: on, error: null })).catch(() => {});
    void mStartAudio().then(ok => patch({ audioBlocked: !ok }));
  };
  document.addEventListener('touchend', retry, { once: true, passive: true });
  document.addEventListener('click', retry, { once: true });
}

/** Map raw browser/LiveKit errors to something a player can act on. */
function friendlyLiveKitError(e: any): string {
  const raw = String(e?.message ?? '');
  // getUserMedia permission denial (a real, user-actionable block).
  if (/not allowed by the user agent|denied permission|NotAllowed|Permission denied/i.test(raw)) {
    return tNow().misc.micBlockedTap;
  }
  if (/NotReadable|in use/i.test(raw)) {
    return tNow().misc.micBusy;
  }
  // Safari's session category. prepareCapture() clears this before every mic
  // grab; if it still shows up, the page has an audio route it will not give
  // back, and a reload is genuinely the fix.
  if (/AudioSession/i.test(raw)) {
    return 'ხმის სესია დაკავებულია — გადატვირთე გვერდი';
  }
  // LiveKit publish-permission / "insufficient permissions" errors are NOT
  // user-actionable and self-heal (fresh token grants publish + reconnect
  // retry). Never show them — they only confuse. Log-only.
  if (/insufficient permission|not allowed to publish|failed to publish|permissions/i.test(raw)) {
    console.warn('[livekit] suppressed publish-permission error:', raw);
    return '';
  }
  return raw || 'Voice connection failed.';
}

/** One-shot: enable the mic on the next user tap (getUserMedia needs a gesture on iOS). */
function armLiveKitMicGestureRetry(r: Room): void {
  const retry = () => {
    document.removeEventListener('touchend', retry);
    document.removeEventListener('click', retry);
    if (room !== r || state.dead || state.forceMuted || state.micEnabled) return;
    prepareCapture();
    r.localParticipant.setMicrophoneEnabled(true)
      .then(() => patch({ micEnabled: true, error: null }))
      .catch(() => { /* the 🎙 button remains as the manual path */ });
  };
  document.addEventListener('touchend', retry, { once: true, passive: true });
  document.addEventListener('click', retry, { once: true });
}

/** Toggle / set the local mic. Ignored while dead or phase-force-muted. */
export async function setLiveKitMic(enabled: boolean): Promise<void> {
  if (meshOn()) {
    if ((state.dead || state.forceMuted) && enabled) return;
    try {
      if (enabled) prepareCapture();
      const on = await mSetMic(enabled);
      if (on !== micLive) { setCaptureLive(on); micLive = on; }
      patch({ micEnabled: on, error: null });
    } catch (e: any) { patch({ micEnabled: false, error: enabled ? friendlyLiveKitError(e) : null }); }
    return;
  }
  if (!room) return;
  if ((state.dead || state.forceMuted) && enabled) return; // locked — cannot un-mute
  try {
    if (enabled) prepareCapture();
    await room.localParticipant.setMicrophoneEnabled(enabled);
    if (enabled !== micLive) { setCaptureLive(enabled); micLive = enabled; }
    patch({ micEnabled: enabled, error: null });
  } catch (e: any) {
    // "insufficient permissions" means this connection is holding a stale token
    // that was issued without publish rights (e.g. joined earlier as a
    // spectator/dead). Reconnect once to fetch a fresh (publish-granted) token,
    // then retry — so the mic self-heals instead of erroring out.
    const raw = String(e?.message ?? '');
    if (enabled && !_micPermRetry && /insufficient permission|permission|not allowed to publish/i.test(raw)) {
      _micPermRetry = true;
      const rid = currentRoomId, id = room.localParticipant.identity, wasDead = state.dead;
      try {
        await leaveLiveKitVoice({ switching: true });
        if (rid) await joinLiveKitVoice(id, rid, { alive: !wasDead });
        await new Promise(r => setTimeout(r, 250));
        if (room) { prepareCapture(); await room.localParticipant.setMicrophoneEnabled(true); patch({ micEnabled: true, error: null }); }
      } catch { patch({ micEnabled: false, error: friendlyLiveKitError(e) }); }
      finally { _micPermRetry = false; }
      return;
    }
    if (enabled) patch({ micEnabled: false, error: friendlyLiveKitError(e) });
    else patch({ micEnabled: false });
  }
}
let _micPermRetry = false;

/**
 * Apply a server phase rule: force-mute (lock mic off) or force-unmute (allow
 * speaking again). Mirrors the Mafia phase voice logic so LiveKit users are
 * only heard when it's their turn. Dead players stay listen-only regardless.
 */
export async function setLiveKitForceMuted(muted: boolean, reason?: string | null, opts: { resumeMic?: boolean } = {}): Promise<void> {
  patch({ forceMuted: muted, forceMuteReason: muted ? (reason ?? null) : null });
  // `resumeMic: false`: the lock is lifted but the mic stays as the player left it (off) — the Azazel game restores what he had.
  const resume = opts.resumeMic !== false;
  if (meshOn()) {
    if (muted) { await mSetMic(false).catch(() => {}); patch({ micEnabled: false }); }
    else if (!state.dead && resume) {
      try { prepareCapture(); const on = await mSetMic(true); patch({ micEnabled: on, error: null }); }
      catch { patch({ micEnabled: false }); armP2PMicGestureRetry(); }
    }
    return;
  }
  if (!room) return;
  if (muted) {
    try { await room.localParticipant.setMicrophoneEnabled(false); } catch { /* already off */ }
    patch({ micEnabled: false });
  } else if (!state.dead && resume) {
    // Turn comes around → go live automatically (matches the game's design).
    try {
      prepareCapture();
      await room.localParticipant.setMicrophoneEnabled(true);
      patch({ micEnabled: true, error: null });
    } catch {
      // No gesture available (iOS) — retry on the next tap instead of erroring.
      patch({ micEnabled: false });
      if (room) armLiveKitMicGestureRetry(room);
    }
  }
}

export async function toggleLiveKitMic(): Promise<void> {
  await setLiveKitMic(!state.micEnabled);
}

/**
 * Enable/disable the local camera (publishes video to the room).
 *
 * `facingMode` re-acquires from the other lens, which is what a flip is: there
 * is no way to turn a published front-camera track around, so the capture is
 * replaced. Calling it while already on is how a host switches mid-broadcast.
 */
export async function setLiveKitCamera(
  enabled: boolean,
  opts?: { facingMode?: 'user' | 'environment' },
): Promise<void> {
  if (cfActive()) {
    if (!enabled) { localVideoStream = null; patch({ cameraOn: false, error: null, rev: ++_rev }); return; }
    await cfToP2P('camera');   // the camera travels on the p2p mesh only
  }
  if (meshOn()) {
    try {
      localVideoStream = await p2pSetCamera(enabled, opts?.facingMode);
      patch({ cameraOn: enabled, error: null, rev: ++_rev });
    } catch (e: any) {
      localVideoStream = null;
      patch({ cameraOn: false, error: friendlyLiveKitError(e), rev: ++_rev });
    }
    return;
  }
  if (!room) return;
  try {
    await room.localParticipant.setCameraEnabled(
      enabled,
      opts?.facingMode ? { facingMode: opts.facingMode } : undefined,
    );
  } catch (e: any) {
    patch({ error: friendlyLiveKitError(e), rev: ++_rev });
    return;
  }
  if (enabled) {
    // Capture the published track for the local self-view. Try the direct
    // publication first, then scan all video publications (API/timing safety);
    // the LocalTrackPublished handler in wireRoom covers any remaining gap.
    const lp: any = room.localParticipant;
    const pub = lp.getTrackPublication?.(Track.Source.Camera) ?? lp.getTrack?.(Track.Source.Camera);
    let track: MediaStreamTrack | undefined = pub?.videoTrack?.mediaStreamTrack ?? pub?.track?.mediaStreamTrack;
    if (!track && lp.videoTrackPublications) {
      for (const p of lp.videoTrackPublications.values()) {
        if (p?.source === Track.Source.Camera && p?.track?.mediaStreamTrack) { track = p.track.mediaStreamTrack; break; }
      }
    }
    if (track) localVideoStream = new MediaStream([track]);
  } else {
    localVideoStream = null;
  }
  patch({ cameraOn: enabled, error: null, rev: ++_rev });
}

/**
 * Ask each publisher for the simulcast layer their tile actually needs.
 *
 * WHY THIS IS CALLED AT ALL
 * ─────────────────────────
 * Adaptive stream would normally do this, sizing each subscription from the
 * `<video>` element the track was attached to. This app never attaches — it
 * hands React a `MediaStream` built from `track.mediaStreamTrack` — so nothing
 * tells LiveKit how big anything is drawn, and a subscriber falls back to the
 * publisher's top layer. Eleven of those at a twelve-seat table is roughly
 * eighteen megabits and ten megapixels a frame, to fill tiles 89 points wide.
 *
 * So the caller, which is the only code that knows the tile size, says what it
 * needs. See videoQuality.ts for the mapping.
 *
 * Already-correct subscriptions are skipped: `setVideoQuality` is a signalling
 * round trip, and this is called from a layout effect that runs whenever the
 * table reflows.
 */
export function setLiveKitVideoQuality(want: Map<string, 'low' | 'medium' | 'high'>): void {
  const r = room;
  if (!r) return;
  const level = { low: VideoQuality.LOW, medium: VideoQuality.MEDIUM, high: VideoQuality.HIGH };
  r.remoteParticipants.forEach((p: RemoteParticipant) => {
    const q = want.get(p.identity);
    if (!q) return;
    const key = `${p.identity}:${q}`;
    if (lastQuality.get(p.identity) === key) return;
    const pub: any = (p as any).getTrackPublication?.(Track.Source.Camera)
      ?? (p as any).getTrack?.(Track.Source.Camera);
    if (!pub?.setVideoQuality) return;
    try {
      pub.setVideoQuality(level[q]);
      lastQuality.set(p.identity, key);
    } catch { /* a publication can go away mid-flight; the next reflow retries */ }
  });
}

export async function toggleLiveKitCamera(): Promise<void> {
  await setLiveKitCamera(!state.cameraOn);
}

/**
 * Mark the local player dead → force-mute and lock the mic (can still hear).
 * Pass false to revert (e.g. revive / next game).
 */
export async function setLiveKitDead(dead: boolean): Promise<void> {
  patch({ dead });
  if (dead && meshOn()) { await mSetMic(false).catch(() => {}); patch({ micEnabled: false }); return; }
  if (dead && room) {
    await room.localParticipant.setMicrophoneEnabled(false);
    patch({ micEnabled: false });
  }
}

/**
 * Leave the current room and clean up all remote audio elements.
 *
 * `switching` is set by a join moving to another room (the mafia's night
 * room and back): the background service and the audio session stay as they
 * are, because the app may be behind other apps at that moment and Android
 * would not let the service start again.
 */
export async function leaveLiveKitVoice(opts: { switching?: boolean } = {}): Promise<void> {
  if (micLive) { setCaptureLive(false); micLive = false; }
  joinSeq++; // cancel any in-flight join
  currentRoomId = null;
  const r = room;
  room = null;
  if (p2pActive()) await p2pLeave().catch(() => {});
  if (cfActive()) await cfLeave().catch(() => {});
  clearMedia();
  // The processor belonged to a track that is about to go away; forget it so
  // the next join attaches a fresh one instead of retuning a dead graph.
  resetVoiceMask();
  if (remoteMasks.size) { remoteMasks.clear(); }
  if (r) { try { await r.disconnect(); } catch { /* ignore */ } }
  // Out of voice altogether: give the other apps their audio back and let
  // Android drop the background service.
  if (!opts.switching) {
    prepareAmbient();
    setNativeVoiceActive(false);
  }
  patch({ ...INITIAL });
}
