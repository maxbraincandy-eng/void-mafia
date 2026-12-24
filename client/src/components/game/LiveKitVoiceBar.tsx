import { useSilenced } from '@/store/ownerStore';
import '@/styles/kit.css';
/**
 * LiveKitVoiceBar — minimal mic UI for LiveKit voice.
 *
 * `LiveKitVoiceBar` is the game wrapper (binds useLivekitVoice). The Virtual
 * Space renders `LiveKitVoiceBarView` directly with its own room binding. Both
 * are mounted only when the server reports LiveKit configured, so they never
 * run alongside the legacy WebRTC mesh when LiveKit is off.
 */
import { useLivekitVoice, type LivekitVoice } from '@/hooks/useLivekitVoice';
import { useEffect, useState } from 'react';
import { useT } from '@/store/langStore';
import { p2pSnapshot, type VoiceSnapshot } from '@/services/p2pVoice';
import { getLiveKitMasks, getLiveKitVoiceMask } from '@/services/livekitVoice';
import { useIncognitoStore } from '@/store/incognitoStore';
import { VoiceDisguiseButton } from '@/components/game/VoiceDisguiseButton';
import { DISGUISE_LABEL, type Disguise } from '@/lib/voiceDisguise';
import { VOICE_LABEL } from '@/constants/perks';
import { MicTapButton, useRegisterVoiceBar } from '@/components/game/MicTapButton';
import { VoiceReconnectButton } from '@/components/game/VoiceReconnectButton';

/** A small 🔧 that shows what the voice is doing: the microphone's level, and each line — so "it says on but nobody hears" can be seen. */
function VoiceDebug() {
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<VoiceSnapshot | null>(null);
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setSnap(p2pSnapshot()), 600);
    setSnap(p2pSnapshot());
    return () => clearInterval(t);
  }, [open]);
  if (!p2pSnapshot() && !open) return null;
  return (
    <>
      <button className="vmk-hit" onClick={() => setOpen(o => !o)} aria-label="ხმის დიაგნოსტიკა" data-testid="voice-debug-toggle" style={{ fontSize: 13, minWidth: 28, minHeight: 36, padding: '0 4px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: open ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.05)' }}>🔧</button>
      {open && (
        <div data-testid="voice-debug" style={{ flexBasis: '100%', fontFamily: 'monospace', fontSize: 11.5, lineHeight: 1.6, color: 'rgba(255,255,255,0.8)', padding: '6px 4px 0' }}>
          {!snap ? 'ხმა გამორთულია' : (<>
            <div>🎙 მიკროფონი: {snap.hasMic ? (snap.mic ? 'ჩართულია' : 'გამორთულია') : '❌ ვერ აიღო (ნებართვა?)'} · ხმის სისტემა: {snap.ctx}</div>
            <div style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.12)', margin: '3px 0 5px', overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.round(snap.level * 100)}%`, background: snap.level > 0.05 ? '#22d36b' : '#555', transition: 'width .2s' }} /></div>
            <div style={{ opacity: 0.6 }}>დაილაპარაკე — ზოლი უნდა გაიზარდოს. თუ არ იზრდება, მიკროფონი არ გისმენს.</div>
            {snap.peers.length === 0 && <div>სხვა ტელეფონი ჯერ არ ჩანს</div>}
            {snap.peers.map(p => (
              <div key={p.n}>#{p.n}{p.listener ? ' (უსმენს)' : ''}: {p.direct ? '✅ პირდაპირ' : p.state === 'connected' ? '⚠️ ხაზია, მაგრამ ხმა არ მოდის' : `❌ ${p.state}`} · მას {p.theyHear === null ? '?' : p.theyHear ? 'ჩემი ესმის' : 'ჩემი არ ესმის (სერვერით ვუგზავნი)'}</div>
            ))}
            <div>სერვერით: გაგზავნილი {snap.relay.sent} · მიღებული {snap.relay.received}</div>
          </>)}
        </div>
      )}
    </>
  );
}


/** Game wrapper — binds the Mafia game voice. */
export function LiveKitVoiceBar() {
  return <LiveKitVoiceBarView voice={useLivekitVoice()} />;
}

/** Presentational bar — render with any LiveKit voice binding. */
export function LiveKitVoiceBarView({ voice, listenOnlyLabel = '🔇 listen-only' }: { voice: LivekitVoice & { cameraOn?: boolean; toggleCamera?: () => void }; listenOnlyLabel?: string }) {
  const t = useT();
  useRegisterVoiceBar();   // the bar shows the "tap to switch the microphone on" button itself: the app-wide one stays away while it is here
  const STATUS_LABEL: Record<string, string> = {
    disconnected: t.gamePanels.vDisconnected,
    connecting: t.gamePanels.vConnecting,
    connected: t.gamePanels.vConnected,
    reconnecting: t.gamePanels.vReconnecting,
  };
  // The line's health (Cloudflare voice mends itself; see services/cfSfuVoice.ts): green ok, amber mending, blue p2p fallback, red failed.
  const link = voice.link ?? 'ok';
  const dot =
    link === 'failed' ? '#ff5a5a'
    : link === 'reconnecting' ? '#f5c542'
    : link === 'p2p' && voice.status === 'connected' ? '#4aa3ff'
    : voice.status === 'connected' ? '#22d36b'
    : voice.status === 'reconnecting' || voice.status === 'connecting' ? '#f5c542'
    : 'rgba(255,255,255,0.3)';
  const linkLabel = link === 'failed' ? 'ხმა გაწყდა' : link === 'reconnecting' ? 'ხმა ბრუნდება…' : link === 'p2p' && voice.status === 'connected' ? 'პირდაპირი' : null;

  // Re-read on every change of the mask (mine, from the store) and of the others' (voice.rev).
  useIncognitoStore(st => st.voice);
  const silent = useSilenced();   // the owner unseen: listens only
  const myMask = getLiveKitVoiceMask();
  const myMaskLabel = myMask ? (DISGUISE_LABEL[myMask as Disguise] ?? (VOICE_LABEL as Record<string, string>)[myMask] ?? myMask) : null;
  const othersMasked = voice.connected ? getLiveKitMasks().size : 0;
  // All is well: the green dot and the head count say it. Anything else is said in words, which take the room that is left.
  const short = voice.connected && !linkLabel;
  const noMic = !silent && (voice.dead || voice.forceMuted);
  const tail = { flex: '1 1 0', minWidth: 76, textAlign: 'right', lineHeight: 1.2 } as const;

  // One slim row: controls are 36 px tall and `vmk-hit` keeps the finger target at 44.
  return (
    <div data-testid="voice-bar" className="gap-[3px] min-[360px]:gap-1.5 px-1.5 min-[360px]:px-2.5" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', paddingTop: 4, paddingBottom: 4, minHeight: 46, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(155,0,255,0.25)' }}>
      <span data-testid="voice-link-dot" data-link={link} style={{ width: 8, height: 8, borderRadius: '50%', background: dot, flexShrink: 0 }} />
      <span style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 1.2, color: 'rgba(255,255,255,0.7)', ...(short ? { whiteSpace: 'nowrap' } : { flex: '1 1 0', minWidth: 76 }) }}>
        {short
          ? <span title={STATUS_LABEL[voice.status]} aria-label={`${STATUS_LABEL[voice.status] ?? voice.status} · ${voice.participants}`}>🎧 {voice.participants}</span>
          : <>🎧 {linkLabel ?? STATUS_LABEL[voice.status] ?? voice.status}{voice.connected && link !== 'failed' && ` · ${voice.participants}`}</>}
      </span>
      {/* always with its word: a bare 🔄 gets tapped to see what it does, and that restarts the voice */}
      {link !== 'failed' && voice.status !== 'disconnected' && <VoiceReconnectButton slim retry={voice.retry} />}
      {link === 'failed' && voice.retry && (
        <button
          onClick={voice.retry}
          className="vmk-hit" data-testid="voice-retry"
          style={{ fontFamily: 'monospace', fontSize: 12, padding: '0 10px', minHeight: 36, borderRadius: 10, whiteSpace: 'nowrap', border: '1px solid rgba(255,90,90,0.5)', background: 'rgba(255,90,90,0.16)', color: '#ff8a8a' }}
        >
          თავიდან ცდა
        </button>
      )}
      {short && !noMic && <div style={{ flex: 1 }} />}
      {myMaskLabel && voice.connected && (
        <span data-testid="voice-mask-self" style={{ fontFamily: 'monospace', fontSize: 11.5, color: '#c4b5fd', padding: '3px 8px', borderRadius: 10, background: 'rgba(167,139,250,0.16)', border: '1px solid rgba(167,139,250,0.4)' }}>🎭 ხმა შეცვლილია: {myMaskLabel}</span>
      )}
      {othersMasked > 0 && (
        <span data-testid="voice-mask-others" title="ვიღაცის ხმა შეცვლილია" style={{ fontFamily: 'monospace', fontSize: 11.5, color: '#c4b5fd' }}>🎭 {othersMasked}-ს ხმა შეცვლილია</span>
      )}
      {voice.audioBlocked && voice.connected && (
        <button
          className="vmk-hit" onClick={voice.unlockAudio}
          style={{ fontFamily: 'monospace', fontSize: 12, padding: '0 10px', minHeight: 36, borderRadius: 10, whiteSpace: 'nowrap', border: '1px solid rgba(245,197,66,0.5)', background: 'rgba(245,197,66,0.18)', color: '#f5c542' }}
        >
          {t.gamePanels.enableSound}
        </button>
      )}
      {voice.toggleCamera && !silent && (
        <button
          className="vmk-hit" onClick={voice.toggleCamera}
          disabled={!voice.connected}
          title={voice.cameraOn ? t.gamePanels.camOff : t.gamePanels.camOn}
          style={{
            fontFamily: 'monospace', fontSize: 13, padding: '0 8px', minHeight: 36, borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.15)',
            background: voice.cameraOn ? 'rgba(0,229,255,0.18)' : 'rgba(255,255,255,0.05)',
            color: voice.cameraOn ? '#00e5ff' : 'rgba(255,255,255,0.6)',
            opacity: voice.connected ? 1 : 0.4,
          }}
        >
          {voice.cameraOn ? '📹' : '📷'}
        </button>
      )}
      {!silent && !voice.dead && voice.connected && <VoiceDisguiseButton compact slim unlocked />}
      {silent ? null : voice.dead ? (
        <span style={{ ...tail, fontFamily: 'monospace', fontSize: 12, color: '#ff6b6b' }} title={t.gamePanels.deadListenOnly}>{listenOnlyLabel}</span>
      ) : voice.forceMuted ? (
        <span style={{ ...tail, fontFamily: 'monospace', fontSize: 12, color: '#f5c542' }} title={voice.forceMuteReason ?? t.gamePanels.mutedLabel}>🔒 {t.gamePanels.mutedLabel}</span>
      ) : (
        <button
          className="vmk-hit px-1.5 py-0 min-[360px]:px-2" onClick={voice.toggleMic}
          disabled={!voice.connected}
          style={{
            fontFamily: 'monospace', fontSize: 12, minHeight: 36, borderRadius: 10, whiteSpace: 'nowrap',
            border: '1px solid rgba(255,255,255,0.15)',
            background: voice.micEnabled ? 'rgba(34,211,107,0.18)' : 'rgba(255,255,255,0.05)',
            color: voice.micEnabled ? '#22d36b' : 'rgba(255,255,255,0.6)',
            opacity: voice.connected ? 1 : 0.4,
          }}
        >
          {voice.micEnabled ? t.gamePanels.micOnShort : t.gamePanels.micOffShort}
        </button>
      )}
      {voice.error && (
        <span role="alert" style={{ flexBasis: '100%', fontFamily: 'monospace', fontSize: 11, color: '#ff6b6b' }}>{voice.error}</span>
      )}
      {/* The microphone should be on (it is his turn / he has just joined) but the phone wants a tap first: a big pulsing button, never a silent speaker */}
      {!silent && voice.micNeedsTap && voice.connected && !voice.dead && !voice.forceMuted && (
        <div style={{ flexBasis: '100%' }}><MicTapButton why={voice.micTapWhy} onTap={voice.unlockAudio} style={{ minHeight: 44, padding: '8px 12px', fontSize: 14, borderRadius: 12 }} /></div>
      )}
      <VoiceDebug />
    </div>
  );
}
