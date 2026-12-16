import { useEffect, useRef, useState } from 'react';
import { setLiveKitForceMuted, setLiveKitMic, setRoomListenMuted } from '@/services/livekitVoice';
import { micWasOn } from '@/lib/micTurn';
import type { GspState } from '@/types/gsp';
import { S } from './gspStrings';

/** Voices are for the day's discussion, the lobby and the results; the deal, the night, the morning, the vote, its reveal and the expulsion are silent. Mirrors the server's voiceOpen. */
export const voiceIsClosed = (room: Pick<GspState, 'status' | 'phase'> | null): boolean => !!room && room.status === 'play' && room.phase !== 'day';

interface Voice { connected: boolean; micEnabled: boolean; micNeedsTap?: boolean; forceMuted: boolean; dead: boolean }

/**
 * The client half of "nobody is heard outside the day, and the ones who heard the rumor are silent" (the server half: gspVoiceRights, and the p2p relay that
 * asks again for every packet):
 *  1. while the PHASE is closed everything RECEIVED in this room is muted, on every transport — so a modified client that keeps publishing is not heard by honest ones;
 *  2. my own mic is force-muted while the phase is closed OR I am silenced (a silenced player still HEARS the day), and when it opens again it is restored to
 *     what I had: a mic I had switched off stays off;
 *  3. a line that was made while I was blocked carries listen-only rights (the server's token), so when I may speak again it is re-made once.
 * Returns `rejoin`: true for a moment while the room must be re-joined (feed it into the `active` flag of the voice hook).
 */
export function useGspVoiceGate(closed: boolean, silenced: boolean, v: Voice): { rejoin: boolean } {
  const [rejoin, setRejoin] = useState(false);
  const blocked = closed || silenced;
  const blockedNow = useRef(blocked);
  const wasOn = useRef(true);
  const lockedByUs = useRef(false);
  const joinedBlocked = useRef(false);
  const wasConnected = useRef(false);
  const pendingOff = useRef(false);
  const timer = useRef<number | null>(null);
  blockedNow.current = blocked;

  useEffect(() => { setRoomListenMuted(closed); }, [closed]);
  useEffect(() => () => { setRoomListenMuted(false); }, []);

  useEffect(() => {
    if (v.connected && !wasConnected.current) joinedBlocked.current = blockedNow.current;
    wasConnected.current = v.connected;
  }, [v.connected]);

  useEffect(() => {
    if (!v.connected) return;
    if (blocked) {
      pendingOff.current = false;
      if (!lockedByUs.current) { wasOn.current = micWasOn(v); lockedByUs.current = true; }
      if (!v.forceMuted) void setLiveKitForceMuted(true, silenced && !closed ? S.voiceSilenced : S.voiceClosed).catch(() => {});
    } else if (lockedByUs.current) {
      lockedByUs.current = false;
      pendingOff.current = !wasOn.current && joinedBlocked.current;
      void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current && !v.dead }).catch(() => {});
    }
  }, [blocked, v.connected, v.forceMuted]); // eslint-disable-line react-hooks/exhaustive-deps

  const prev = useRef(blocked);
  useEffect(() => {
    const was = prev.current;
    prev.current = blocked;
    if (was && !blocked && joinedBlocked.current) {
      joinedBlocked.current = false;
      setRejoin(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { timer.current = null; setRejoin(false); }, 600);
    }
  }, [blocked]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  useEffect(() => {
    if (pendingOff.current && !blocked && v.connected && v.micEnabled && !rejoin) { pendingOff.current = false; void setLiveKitMic(false).catch(() => {}); }
  }, [blocked, v.connected, v.micEnabled, rejoin]);

  return { rejoin };
}
