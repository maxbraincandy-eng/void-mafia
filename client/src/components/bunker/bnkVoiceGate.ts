import { useEffect, useRef } from 'react';
import { setLiveKitForceMuted, setRoomListenMuted, setRoomListenOnly } from '@/services/livekitVoice';
import { micWasOn } from '@/lib/micTurn';
import type { BnkState } from '@/types/bnk';
import { S } from './bnkStrings';
import { voiceMode, mayPublish, listenRule } from './bnkVoiceMode';

interface Voice { connected: boolean; micEnabled: boolean; micNeedsTap?: boolean; forceMuted: boolean; dead: boolean }

/**
 * The client half of "only the speaker is heard in a one-person turn" (the server half: bnkVoiceNow, which the p2p relay asks for every packet):
 *  1. RECEIVING: whatever is not the speaker is muted on this phone, on every transport (LiveKit, the SFU, phone to phone, the relay) — so a
 *     modified client that keeps publishing is not heard by honest ones. In the phases nobody speaks in, everything is muted;
 *  2. SENDING: my own mic is force-muted whenever it is not my turn, and at the start of my turn it is restored to what I had before the lock
 *     (a mic I had switched off stays off). It follows `room.speaker` — so end_turn, a timeout and a skipped (absent) speaker are all covered.
 * The microphone line itself is made once and is never re-joined: a token cannot follow the turn.
 */
export function useBnkVoiceGate(room: BnkState | null, meId: string, v: Voice, spectator: boolean): { mayTalk: boolean } {
  const mode = voiceMode(room);
  const modeKey = mode.kind === 'one' ? `one:${mode.id}` : mode.kind;
  const mayTalk = !!room && !spectator && mayPublish(mode, room, meId, room.me.playing, room.me.alive);
  const speakerName = mode.kind === 'one' ? room?.players.find(p => p.userId === mode.id)?.nickname ?? '' : '';

  // 1. receiving
  useEffect(() => {
    const r = listenRule(mode);
    setRoomListenMuted(r.muted);
    setRoomListenOnly(r.only);
  }, [modeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setRoomListenMuted(false); setRoomListenOnly(null); }, []);

  // 2. sending
  const lockedByUs = useRef(false);
  const wasOn = useRef(true);
  useEffect(() => {
    if (!v.connected || spectator || !room || !room.me.playing) return;
    if (!mayTalk) {
      if (!lockedByUs.current) { wasOn.current = micWasOn(v); lockedByUs.current = true; }
      const reason = mode.kind === 'one' ? S.voiceOther(speakerName) : S.voiceClosed;
      if (!v.forceMuted || mode.kind === 'one') void setLiveKitForceMuted(true, reason).catch(() => {});
    } else if (lockedByUs.current) {
      lockedByUs.current = false;
      void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current && !v.dead }).catch(() => {});
    }
  }, [mayTalk, modeKey, v.connected, v.forceMuted]); // eslint-disable-line react-hooks/exhaustive-deps

  // the game is over (or this screen goes away): hand the microphone back to its owner
  useEffect(() => () => { if (lockedByUs.current) { lockedByUs.current = false; void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current }).catch(() => {}); } }, []);

  return { mayTalk };
}
