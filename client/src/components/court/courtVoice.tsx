/**
 * The client half of "in a speech only the speaker is heard" (the server half: courtVoiceNow, which the p2p relay asks for every packet):
 * whoever has not the floor is muted on this phone, and my own mic is force-muted until it is my turn (then restored to what I had).
 * The line itself is never re-joined.
 */
import { useEffect, useRef } from 'react';
import { setLiveKitForceMuted, setRoomListenOnlySet } from '@/services/livekitVoice';
import { micWasOn } from '@/lib/micTurn';
import { VoiceReconnectButton } from '@/components/game/VoiceReconnectButton';
import { MicTapButton, useRegisterVoiceBar } from '@/components/game/MicTapButton';
import type { useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import type { CourtState } from '@/types/court';
import { floorOf } from './courtFloor';
import { S } from './courtStrings';
import { C } from './courtUi';

type Voice = ReturnType<typeof useLivekitRoomVoice>;

export function useCourtVoiceGate(room: CourtState | null, meId: string, v: Voice, spectator: boolean): { mayTalk: boolean } {
  const floor = floorOf(room);
  const key = floor ? floor.join(',') : '*';
  const mayTalk = !!room && !spectator && (floor === null || floor.includes(meId));
  useEffect(() => { setRoomListenOnlySet(floor); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setRoomListenOnlySet(null); }, []);
  const lockedByUs = useRef(false);
  const wasOn = useRef(true);
  useEffect(() => {
    if (!v.connected || spectator || !room?.me.playing) return;
    if (!mayTalk) {
      if (!lockedByUs.current) { wasOn.current = micWasOn(v); lockedByUs.current = true; }
      if (!v.forceMuted) void setLiveKitForceMuted(true, S.voiceClosed).catch(() => {});
    } else if (lockedByUs.current) {
      lockedByUs.current = false;
      void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current && !v.dead }).catch(() => {});
    }
  }, [mayTalk, v.connected, v.forceMuted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (lockedByUs.current) { lockedByUs.current = false; void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current }).catch(() => {}); } }, []);
  return { mayTalk };
}

/** The voice in one 44 px line, with the game's sound switch. The "tap for the microphone" button sits here, in the flow, so it covers nothing. */
export function VoiceStrip({ voice, closed, turn, sound, onSound }: { voice: Voice; closed: boolean; /** I have the floor in a speech */ turn: boolean; sound: boolean; onSound: () => void }) {
  useRegisterVoiceBar();
  const live = voice.status === 'connected';
  const listen = voice.dead;
  const label = listen ? S.voiceListen : voice.forceMuted ? S.voiceMuted : voice.micEnabled ? S.voiceMicOn : S.voiceMicOff;
  return (
    <div style={{ margin: '0 12px 6px', flexShrink: 0 }}>
      <div className="flex items-center" data-testid="court-voice" data-closed={closed ? '1' : '0'} style={{ gap: 4, minHeight: 44, padding: '0 2px 0 10px', borderRadius: 14, background: 'rgba(0,0,0,.35)', border: `1px solid ${C.line}`, color: C.ink }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: live ? '#3ddc7a' : '#f5c542', flexShrink: 0 }} />
        <span className="font-mono flex-1 truncate" style={{ fontSize: 12 }}>🎧 {live ? voice.participants : S.voiceConnecting}</span>
        {voice.audioBlocked && live && <button onClick={voice.unlockAudio} style={{ minHeight: 44, padding: '0 6px', fontSize: 12, color: C.goldHi }}>{S.voiceSound}</button>}
        {live && <VoiceReconnectButton compact retry={voice.retry} testId="court-voice-reconnect" />}
        <button onClick={onSound} data-testid="court-sound" aria-label={S.soundBtn} aria-pressed={sound} style={{ width: 44, height: 44, fontSize: 16, flexShrink: 0 }}>{sound ? '🔔' : '🔕'}</button>
        <button onClick={voice.toggleMic} disabled={!live || listen || voice.forceMuted} data-testid="court-voice-mic" aria-pressed={voice.micEnabled} className="font-mono"
          style={{ minHeight: 44, minWidth: 100, padding: '0 8px', borderRadius: 12, fontSize: 12, color: C.ink, border: `1px solid ${voice.micEnabled ? '#3ddc7a' : C.line}`, background: voice.micEnabled ? 'rgba(61,220,122,.22)' : 'transparent', opacity: !live || listen || voice.forceMuted ? 0.6 : 1 }}>{label}</button>
      </div>
      {voice.micNeedsTap && live && !listen && !voice.forceMuted && <div style={{ marginTop: 6 }}><MicTapButton why={turn ? 'turn' : 'join'} onTap={voice.unlockAudio} style={{ minHeight: 44, padding: '8px 12px', fontSize: 13 }} /></div>}
    </div>
  );
}
