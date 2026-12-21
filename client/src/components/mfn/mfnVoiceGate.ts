import { useEffect, useRef } from 'react';
import { setLiveKitForceMuted, setRoomListenMuted, setRoomListenOnlySet } from '@/services/livekitVoice';
import { micWasOn } from '@/lib/micTurn';
import type { MfnState } from '@/types/mfn';
import { S } from './mfnStrings';
import { voiceMode, mayPublish, listenRule } from './mfnVoiceMode';

interface Voice { connected: boolean; micEnabled: boolean; micNeedsTap?: boolean; forceMuted: boolean; dead: boolean }

/**
 * The client half of "only the speaker is heard in a personal turn, the living in the discussion, nobody in the night / vote" (the server half:
 * mfnCanPublish, which the p2p relay asks for every packet):
 *  1. RECEIVING: whatever must not be heard is muted on this phone, on every transport — so a modified client that keeps publishing is not heard by honest ones;
 *  2. SENDING: my own mic is force-muted whenever it is not allowed (not my turn, dead, silenced, a watcher) and restored to what I had when it opens again.
 * The line itself is made once and never re-joined: a token cannot follow the turn.
 */
export function useMfnVoiceGate(room: MfnState | null, meId: string, v: Voice, spectator: boolean): { mayTalk: boolean; reason: string | null } {
  const mode = voiceMode(room);
  const modeKey = mode.kind === 'one' ? `one:${mode.id}` : mode.kind;
  const playing = !!room && room.me.playing && !spectator;
  const mayTalk = !!room && playing && mayPublish(mode, room, meId, room.me.playing, room.me.alive, room.me.silenced, room.me.role);
  const speakerName = mode.kind === 'one' ? room?.players.find(p => p.userId === mode.id)?.nickname ?? '' : '';
  const reason = !room || room.status !== 'play' || !playing ? null
    : room.me.silenced && room.phase === 'discuss' ? S.voiceSilenced
    : mode.kind === 'one' ? (mayTalk ? S.voiceMeTurn : S.voiceOther(speakerName)) : mode.kind === 'team' ? (mayTalk ? S.night0DonPlan : S.voiceClosed) : mode.kind === 'none' ? S.voiceClosed : !room.me.alive ? S.voiceListen : null;

  const teamIds = (room?.me.mates ?? []).filter(x => x.role === 'mafia' || x.role === 'don').map(x => x.userId).sort().join(',');
  useEffect(() => {
    const r = listenRule(mode, room?.me.role, teamIds ? teamIds.split(',') : []);
    setRoomListenMuted(r.muted);
    setRoomListenOnlySet(r.only);
  }, [modeKey, room?.me.role, teamIds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setRoomListenMuted(false); setRoomListenOnlySet(null); }, []);

  const lockedByUs = useRef(false);
  const wasOn = useRef(true);
  useEffect(() => {
    if (!v.connected || spectator || !room || !room.me.playing) return;
    if (!mayTalk) {
      if (!lockedByUs.current) { wasOn.current = micWasOn(v); lockedByUs.current = true; }
      if (!v.forceMuted || mode.kind === 'one') void setLiveKitForceMuted(true, reason ?? S.voiceClosed).catch(() => {});
    } else if (lockedByUs.current) {
      lockedByUs.current = false;
      void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current && !v.dead }).catch(() => {});
    }
  }, [mayTalk, modeKey, v.connected, v.forceMuted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (lockedByUs.current) { lockedByUs.current = false; void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current }).catch(() => {}); } }, []);
  return { mayTalk, reason };
}
