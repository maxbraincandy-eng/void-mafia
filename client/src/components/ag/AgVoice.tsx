/** The table's voice in one 44 px line (players talk, watchers listen), with the game's sound switch. */
import { VoiceReconnectButton } from '@/components/game/VoiceReconnectButton';
import { MicTapButton, useRegisterVoiceBar } from '@/components/game/MicTapButton';
import type { useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { S } from './agStrings';
import { C } from './agUi';

type Voice = ReturnType<typeof useLivekitRoomVoice>;

export function VoiceStrip({ voice, sound, onSound }: { voice: Voice; sound: boolean; onSound: () => void }) {
  useRegisterVoiceBar();
  const live = voice.status === 'connected';
  const listen = voice.dead;
  const label = listen ? S.voiceListen : voice.forceMuted ? S.voiceMuted : voice.micEnabled ? S.voiceMicOn : S.voiceMicOff;
  return (
    <div style={{ margin: '0 12px 6px', flexShrink: 0 }}>
      <div className="flex items-center" data-testid="ag-voice" style={{ gap: 4, minHeight: 46, padding: '0 2px 0 10px', borderRadius: 14, background: 'rgba(0,0,0,.35)', border: `1px solid ${C.line}`, color: C.ink }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: live ? '#3ddc7a' : '#f5c542', flexShrink: 0 }} />
        <span className="font-mono flex-1 truncate" style={{ fontSize: 12 }}>🎧 {live ? voice.participants : S.voiceConnecting}</span>
        {voice.audioBlocked && live && <button onClick={voice.unlockAudio} style={{ minHeight: 44, padding: '0 6px', fontSize: 12, color: C.gold }}>{S.voiceSound}</button>}
        {live && <VoiceReconnectButton compact retry={voice.retry} testId="ag-voice-reconnect" />}
        <button onClick={onSound} data-testid="ag-sound" aria-label={S.soundBtn} aria-pressed={sound} style={{ width: 44, height: 44, fontSize: 16, flexShrink: 0 }}>{sound ? '🔔' : '🔕'}</button>
        <button onClick={voice.toggleMic} disabled={!live || listen || voice.forceMuted} data-testid="ag-voice-mic" aria-pressed={voice.micEnabled} className="font-mono"
          style={{ minHeight: 44, minWidth: 100, padding: '0 8px', borderRadius: 12, fontSize: 12, color: C.ink, border: `1px solid ${voice.micEnabled ? '#3ddc7a' : C.line}`, background: voice.micEnabled ? 'rgba(61,220,122,.22)' : 'transparent', opacity: !live || listen || voice.forceMuted ? 0.6 : 1 }}>{label}</button>
      </div>
      {voice.micNeedsTap && live && !listen && !voice.forceMuted && <div style={{ marginTop: 6 }}><MicTapButton why="join" onTap={voice.unlockAudio} style={{ minHeight: 44, padding: '8px 12px', fontSize: 13 }} /></div>}
    </div>
  );
}
