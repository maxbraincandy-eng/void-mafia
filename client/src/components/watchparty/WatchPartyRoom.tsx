import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '@/store/authStore';
import { useWatchPartyStore } from '@/store/watchPartyStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { getLiveKitSpeaking } from '@/services/livekitVoice';
import { haptic } from '@/lib/haptics';
import { SyncedPlayer } from './SyncedPlayer';
import type { WpSource } from '@/types/watchParty';
import { MicTapButton, useRegisterVoiceBar } from '@/components/game/MicTapButton';
import { Button, IconButton, Icon, Input, Toast } from '@/components/ui/kit';
import { friendlyError } from '@/styles/uiTokens';

const ACCENT = '#ff5d5d';
const AV = ['#7c5cff', '#3f8cff', '#2fb8a0', '#e0803c', '#d84f7a', '#5cbe6a', '#c78cff', '#4aa0d8'];
function tint(id: string): string { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return AV[Math.abs(h) % AV.length]; }
function initials(name: string): string { return (name || '?').trim().slice(0, 2).toUpperCase(); }

const PROVIDER_ICON: Record<string, string> = { youtube: '▶️', video: '🎞️', vimeo: '🎬', twitch: '🟣', tiktok: '🎵', embed: '🌐' };

export function WatchPartyRoom({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const myId = profile?.id ?? 'me';
  const { match, receivedAt, leaveMatch, setSource, clearSource, play, pause, seek, setRate, queueAdd, queueRemove, queueNext, transferHost, sendChat, requestSync, error, clearError } = useWatchPartyStore();

  const { enabled: lkEnabled } = useLiveKitGate();
  const voice = useLivekitRoomVoice({ roomId: match ? `watchparty_${match.id}` : '', identity: myId, active: lkEnabled && !!match });

  useRegisterVoiceBar(); // this room shows the "tap to switch the mic on" button itself
  const [tab, setTab] = useState<'chat' | 'people'>('chat');
  const [linkInput, setLinkInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Re-sync from the server shortly after mount (covers late join / reconnect).
  useEffect(() => { const t = setTimeout(() => requestSync(), 800); return () => clearTimeout(t); }, [requestSync]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ block: 'end' }); }, [match?.chat.length]);
  useEffect(() => { if (error) { const t = setTimeout(clearError, 3500); return () => clearTimeout(t); } }, [error, clearError]);
  // Auto-cancel a pending "confirm host transfer" if the host doesn't confirm.
  useEffect(() => { if (menuFor) { const t = setTimeout(() => setMenuFor(null), 4000); return () => clearTimeout(t); } }, [menuFor]);

  if (!match) return null;
  const isHost = match.you.isHost;
  const speaking = getLiveKitSpeaking();

  const playNow = () => {
    const url = linkInput.trim();
    if (!url) return;
    setSource(url); // server replaces the current source immediately
    setLinkInput('');
    haptic('tap');
  };
  const addToQueue = () => {
    const url = linkInput.trim();
    if (!url) return;
    queueAdd(url);
    setLinkInput('');
    haptic('tap');
  };

  const leave = () => { leaveMatch(); onClose(); };

  const copyCode = () => { try { navigator.clipboard?.writeText(match.code); haptic('tap'); } catch { /* ignore */ } };

  const sendMsg = () => { const t = chatInput.trim(); if (!t) return; sendChat(t); setChatInput(''); };

  const Sidebar = (
    <div className="flex flex-col h-full min-h-0">
      {/* tabs */}
      <div className="flex gap-1 p-2 flex-shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
        {(['chat', 'people'] as const).map(tk => (
          <button key={tk} onClick={() => setTab(tk)}
            className="flex-1 min-h-[44px] rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all inline-flex items-center justify-center gap-1.5"
            aria-pressed={tab === tk}
            style={tab === tk ? { background: `${ACCENT}22`, color: ACCENT, border: `1px solid ${ACCENT}44` } : { color: 'rgba(255,255,255,0.6)' }}>
            <Icon name={tk === 'chat' ? 'chat' : 'users'} size={16} />{tk === 'chat' ? 'ჩატი' : match.members.length}
          </button>
        ))}
      </div>

      {tab === 'people' ? (
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {isHost && match.members.length > 1 && (
            <p className="font-mono text-[11px] text-white/55 text-center pb-1">გვირგვინით ჰოსტობა გადაეცი — ის მართავს დაკვრას და რთავს ვიდეოს</p>
          )}
          {match.members.map(mem => {
            const isSpeaking = speaking.has(mem.userId);
            const canPromote = isHost && !mem.isHost && mem.userId !== myId;
            const confirming = menuFor === mem.userId;
            return (
              <div key={mem.userId} className="w-full flex items-center gap-2.5 p-2 rounded-xl min-h-[52px]"
                style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${isSpeaking ? '#39d98a66' : 'rgba(255,255,255,0.06)'}` }}>
                <div className="w-8 h-8 rounded-full flex items-center justify-center font-display font-bold text-[12px] text-white flex-shrink-0"
                  style={{ background: tint(mem.userId), boxShadow: isSpeaking ? '0 0 0 2px #39d98a' : 'none' }}>
                  {mem.avatar && mem.avatar.length <= 2 ? mem.avatar : initials(mem.name)}
                </div>
                <span className="flex-1 font-display text-[13px] text-white/85 truncate">{mem.name}{mem.userId === myId ? ' (შენ)' : ''}</span>
                {mem.isHost && <span className="font-mono text-[11px] uppercase px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: `${ACCENT}22`, color: ACCENT }}>ჰოსტი</span>}
                {isSpeaking && <Icon name="mic" size={16} style={{ color: '#39d98a', flexShrink: 0 }} />}
                {canPromote && (
                  confirming ? (
                    <Button size="sm" accent={ACCENT} onClick={() => { transferHost(mem.userId); setMenuFor(null); haptic('tap'); }}>დაადასტურე</Button>
                  ) : (
                    <IconButton icon="crown" label="ჰოსტობა გადაეცი" variant="soft" onClick={() => setMenuFor(mem.userId)} />
                  )
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {match.chat.length === 0 && <p className="text-center font-mono text-[12px] text-white/60 py-4">ჯერ შეტყობინებები არაა — დაწერე პირველი.</p>}
            {match.chat.map(msg => (
              <div key={msg.id} className="flex flex-col">
                <span className="font-mono text-[11px]" style={{ color: tint(msg.userId) }}>{msg.name}</span>
                <span className="font-display text-[13px] text-white/85 break-words leading-snug">{msg.text}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="flex-shrink-0 p-2 flex gap-1.5 items-center" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="flex-1 min-w-0"><Input value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMsg()}
              placeholder="დაწერე…" maxLength={500} aria-label="შეტყობინება" accent={ACCENT} /></div>
            <IconButton icon="send" label="გაგზავნა" variant="tonal" accent={ACCENT} onClick={sendMsg} disabled={!chatInput.trim()} />
          </div>
        </>
      )}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[200] flex flex-col" style={{ background: '#08080c' }}>
      {/* Header */}
      <div className="flex-shrink-0 flex items-center gap-2 px-3 min-h-[56px] py-1" style={{ background: 'rgba(0,0,0,0.5)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <Icon name="play" size={20} style={{ color: ACCENT, flexShrink: 0 }} />
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold text-[14px] text-white truncate leading-tight">{match.title}</p>
          <button onClick={copyCode} className="vmk-hit whitespace-nowrap font-mono text-[11px] text-white/60 tracking-wider hover:text-white/80 inline-flex items-center gap-1" aria-label="კოდის კოპირება">კოდი: {match.code} <Icon name="copy" size={12} /></button>
        </div>
        {voice.audioBlocked && <Button size="sm" variant="tonal" icon="mic" onClick={voice.unlockAudio}>ხმა</Button>}
        <IconButton icon="mic" label={voice.micEnabled ? 'მიკროფონი ჩართულია' : 'მიკროფონი გამორთულია'} variant={voice.micEnabled ? 'tonal' : 'soft'} accent="#39d98a"
          style={voice.micEnabled ? undefined : { opacity: .75 }} onClick={() => { voice.toggleMic(); haptic('tap'); }} />
        <Button size="sm" variant="danger" icon="logout" onClick={leave} data-testid="wp-leave">გასვლა</Button>
      </div>

      {voice.micNeedsTap && voice.connected && !voice.dead && !voice.forceMuted && (
        <div className="flex-shrink-0 px-3 py-2"><MicTapButton why={voice.micTapWhy} onTap={voice.unlockAudio} style={{ minHeight: 44, padding: '10px 14px', fontSize: 14 }} /></div>
      )}

      {error && <div className="flex-shrink-0 px-3 py-1"><Toast inline tone="danger">{friendlyError(error)}</Toast></div>}

      {/* Body */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Player + host source bar */}
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          <div className="flex-1 min-h-0" style={{ background: '#000' }}>
            <SyncedPlayer
              source={match.source}
              playing={match.playing}
              positionSec={match.positionSec}
              receivedAt={receivedAt}
              rate={match.rate}
              isHost={isHost}
              onPlay={pos => play(pos)}
              onPause={pos => pause(pos)}
              onSeek={pos => seek(pos)}
              onRate={r => setRate(r)}
            />
          </div>

          {/* Host: now-playing + link input + queue */}
          {isHost && (
            <div className="flex-shrink-0 p-2 space-y-2" style={{ background: 'rgba(0,0,0,0.4)', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
              {match.source && (
                <div className="flex items-center gap-2 px-1">
                  <span className="text-[13px]">{PROVIDER_ICON[match.source.provider] ?? '🎞️'}</span>
                  <span className="flex-1 font-mono text-[12px] text-white/65 truncate">ახლა: {match.source.title}</span>
                  <Button size="sm" variant="danger" icon="trash" onClick={() => { clearSource(); haptic('tap'); }}>წაშლა</Button>
                </div>
              )}
              <div className="flex gap-1.5 items-start">
                <div className="flex-1 min-w-0"><Input value={linkInput} onChange={e => setLinkInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && playNow()}
                  placeholder="ჩააგდე ლინკი — YouTube, Vimeo, Twitch…" aria-label="ვიდეოს ლინკი" icon="link" accent={ACCENT} /></div>
                <Button accent={ACCENT} onClick={playNow}>{match.source ? 'ახლა' : 'ჩართვა'}</Button>
                {match.source && <Button variant="secondary" icon="plus" onClick={addToQueue}>რიგში</Button>}
              </div>
              {match.queue.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={queueNext}>შემდეგი</Button>
                  <div className="flex-1 flex gap-1.5 overflow-x-auto">
                    {match.queue.map((q, i) => <QueueChip key={i} src={q} onRemove={() => queueRemove(i)} />)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar (desktop) / bottom sheet (mobile) */}
        <div className="hidden md:flex flex-col flex-shrink-0" style={{ width: 340, background: 'rgba(255,255,255,0.02)', borderLeft: '1px solid rgba(255,255,255,0.08)' }}>
          {Sidebar}
        </div>
        <div className="md:hidden flex flex-col flex-shrink-0" style={{ height: '38%', background: 'rgba(255,255,255,0.02)', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          {Sidebar}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function QueueChip({ src, onRemove }: { src: WpSource; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-1 pl-2 pr-0.5 rounded-lg flex-shrink-0" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
      <span className="text-[11px]">{PROVIDER_ICON[src.provider] ?? '🎞️'}</span>
      <span className="font-mono text-[11px] text-white/70 max-w-[120px] truncate">{src.title}</span>
      <IconButton icon="close" label="რიგიდან მოხსნა" size="sm" onClick={onRemove} />
    </div>
  );
}
