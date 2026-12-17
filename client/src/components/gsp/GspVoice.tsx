import { useState } from 'react';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { VoiceReconnectButton } from '@/components/game/VoiceReconnectButton';
import type { useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { S } from './gspStrings';
import { C } from './gspUi';

type Voice = ReturnType<typeof useLivekitRoomVoice>;

/** The voice, in one 44 px line: the state, the number in the room and the mic switch; "⋯" opens the full bar. `closed` says why nobody talks now. */
export function VoiceStrip({ voice, closed }: { voice: Voice; closed?: string | null }) {
  const [more, setMore] = useState(false);
  const live = voice.status === 'connected';
  const dot = live ? '#22d36b' : voice.status === 'disconnected' ? 'rgba(0,0,0,.3)' : '#f5c542';
  const listen = voice.dead;
  const mic = listen ? S.voiceListen : voice.forceMuted ? S.voiceMuted : voice.micEnabled ? S.voiceMicOn : S.voiceMicOff;
  const canMic = live && !listen && !voice.forceMuted;
  return (
    <div style={{ padding: '0 12px 6px' }} data-testid="gsp-voice">
      <div className="flex items-center" style={{ gap: 8, minHeight: 44, padding: '2px 6px 2px 12px', borderRadius: 14, background: 'rgba(255,255,255,.85)', border: `1.5px solid ${C.line}`, color: C.ink }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: dot, flexShrink: 0 }} />
        <span className="font-mono flex-1 truncate" style={{ fontSize: 12 }}>🎧 {S.voiceTitle}{live ? ` · ${voice.participants}` : ` · ${S.voiceConnecting}`}</span>
        {voice.audioBlocked && live && <button onClick={voice.unlockAudio} className="font-display font-bold" style={{ minHeight: 36, padding: '0 10px', borderRadius: 12, fontSize: 12, color: '#7a4a00', border: '1px solid rgba(200,120,0,.5)', background: 'rgba(255,200,60,.4)' }}>{S.voiceSound}</button>}
        {live && <VoiceReconnectButton compact retry={voice.retry} testId="gsp-voice-reconnect" />}
        {listen || voice.forceMuted ? <span className="font-mono" style={{ fontSize: 11.5, color: listen ? '#c0263d' : '#a86a00', whiteSpace: 'nowrap' }} data-testid="gsp-voice-state">{mic}</span> : (
          <button onClick={voice.toggleMic} disabled={!canMic} data-testid="gsp-voice-mic" aria-pressed={voice.micEnabled} className="font-mono active:scale-95 transition-transform"
            style={{ minHeight: 40, minWidth: 92, padding: '0 10px', borderRadius: 12, fontSize: 12, color: voice.micEnabled ? '#0b6b2e' : C.ink, border: '1px solid rgba(0,0,0,.18)', background: voice.micEnabled ? 'rgba(34,211,107,.3)' : 'rgba(0,0,0,.05)', opacity: canMic ? 1 : 0.45 }}>{mic}</button>
        )}
        <button onClick={() => setMore(m => !m)} aria-expanded={more} aria-label={more ? S.voiceLess : S.voiceMore} data-testid="gsp-voice-more" style={{ width: 40, height: 40, borderRadius: 12, fontSize: 16, color: C.mute }}>{more ? '▴' : '⋯'}</button>
      </div>
      {closed && <p className="font-mono text-center" role="status" data-testid="gsp-voice-closed" style={{ margin: '6px 0 0', padding: '6px 10px', borderRadius: 12, fontSize: 12, color: '#5a2300', background: '#ffe9b0', border: '1px solid #f0b53a' }}>{closed}</p>}
      {more && <div style={{ marginTop: 6 }}><LiveKitVoiceBarView voice={voice} listenOnlyLabel={S.voiceListen} /></div>}
    </div>
  );
}
