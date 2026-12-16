import { useEffect, useRef, useState } from 'react';
import { setLiveKitForceMuted, setLiveKitMic, setRoomListenMuted } from '@/services/livekitVoice';
import { micWasOn } from '@/lib/micTurn';
import type { OneState } from '@/types/one';
import { S } from './oneStrings';

/** Voices are for the day's discussion, the lobby and the results: the deal, the night, the vote, its reveal and the expulsion are silent. Mirrors the server's voiceOpen. */
export const voiceIsClosed = (room: Pick<OneState, 'status' | 'phase'> | null): boolean => !!room && room.status === 'play' && room.phase !== 'day';

interface Voice { connected: boolean; micEnabled: boolean; micNeedsTap?: boolean; forceMuted: boolean; dead: boolean }

/**
 * The client half of "nobody is heard outside the day" (the server half: oneVoiceRights, and the p2p relay that asks again for every packet):
 *  1. while the phase is closed everything RECEIVED in this room is muted, on every transport — so a modified client that keeps publishing is
 *     not heard by honest ones (the server cannot take back a published track);
 *  2. my own mic is force-muted (the existing force-mute lock), and when the day comes back it is restored to what I had: a mic I had switched
 *     off stays off;
 *  3. a line that was made while the phase was closed carries listen-only rights (the server's token), so when the day opens it is re-made once.
 * Returns `rejoin`: true for a moment while the room must be re-joined (feed it into the `active` flag of the voice hook).
 */
export function useOneVoiceGate(closed: boolean, v: Voice): { rejoin: boolean } {
  const [rejoin, setRejoin] = useState(false);
  const closedNow = useRef(closed);
  const wasOn = useRef(true);            // the mic as it was when the phase closed
  const lockedByUs = useRef(false);
  const joinedClosed = useRef(false);    // the line in use was made while the phase was closed
  const wasConnected = useRef(false);
  const pendingOff = useRef(false);      // I had my mic off, and a re-join is coming that would switch it on again
  const timer = useRef<number | null>(null);
  closedNow.current = closed;

  // 1. nothing received is played while closed (and the flag is cleared when this screen goes away)
  useEffect(() => { setRoomListenMuted(closed); }, [closed]);
  useEffect(() => () => { setRoomListenMuted(false); }, []);

  // remember under which rights this line was made
  useEffect(() => {
    if (v.connected && !wasConnected.current) joinedClosed.current = closedNow.current;
    wasConnected.current = v.connected;
  }, [v.connected]);

  // 2. my mic
  useEffect(() => {
    if (!v.connected) return;
    if (closed) {
      pendingOff.current = false;
      if (!lockedByUs.current) { wasOn.current = micWasOn(v); lockedByUs.current = true; }
      if (!v.forceMuted) void setLiveKitForceMuted(true, S.voiceClosed).catch(() => {});
    } else if (lockedByUs.current) {
      lockedByUs.current = false;
      pendingOff.current = !wasOn.current && joinedClosed.current;
      void setLiveKitForceMuted(false, null, { resumeMic: wasOn.current && !v.dead }).catch(() => {});
    }
  }, [closed, v.connected, v.forceMuted]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. the day is back and my line was made in the silence: make it again with the right to speak
  const prevClosed = useRef(closed);
  useEffect(() => {
    const was = prevClosed.current;
    prevClosed.current = closed;
    if (was && !closed && joinedClosed.current) {
      joinedClosed.current = false;
      setRejoin(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { timer.current = null; setRejoin(false); }, 600);
    }
  }, [closed]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  // ...and a mic I had switched off stays off after that re-join (a join switches the mic on)
  useEffect(() => {
    if (pendingOff.current && !closed && v.connected && v.micEnabled && !rejoin) { pendingOff.current = false; void setLiveKitMic(false).catch(() => {}); }
  }, [closed, v.connected, v.micEnabled, rejoin]);

  return { rejoin };
}
