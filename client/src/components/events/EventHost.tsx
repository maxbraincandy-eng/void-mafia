/**
 * The meetup this phone is in, mounted once at the top of the app: it holds the sound (so looking at another tab does not cut it),
 * and shows either the room or the small bar that brings it back.
 */
import { lazyRetry } from '@/lib/chunk';
import { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuthStore } from '@/store/authStore';
import { useEventStore } from '@/store/eventStore';
import { useLivekitState } from '@/hooks/useLivekitVoice';
import { joinLiveKitVoice, leaveLiveKitVoice, getLiveKitState } from '@/services/livekitVoice';
import { localCamera, stopCamera } from '@/services/eventVideo';
import { setScreenAwake } from '@/lib/screenAwake';
import { IconButton } from '@/components/ui/kit';
import { useEventText } from './strings';
import './events.css';

const EventRoom = lazyRetry(() => import('./EventRoom').then(m => ({ default: m.EventRoom })));
// one event's sheet: from the list, the banner, a notification, a link — or by itself when the lecture just ended
const EventSheet = lazyRetry(() => import('./EventSheet').then(m => ({ default: m.EventSheet })));

export const voiceRoomName = (eventId: string): string => `evt_${eventId}`;

/** Inside a tap, for somebody about to speak: the phone asks for the microphone now, so that it opens by itself later. */
export async function warmMic(wanted: boolean): Promise<void> {
  if (!wanted) return;
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); } catch { /* the «tap to open the mic» button remains */ }
}

export function EventHost() {
  const t = useEventText();
  const myId = useAuthStore(s => s.profile?.id ?? '');
  const roomId = useEventStore(s => s.roomId);
  const state = useEventStore(s => s.state);
  const minimized = useEventStore(s => s.minimized);
  const notice = useEventStore(s => s.notice);
  const focusId = useEventStore(s => s.focusId);
  const voice = useLivekitState();
  const me = state?.stage.find(m => m.id === myId) ?? null;
  const canSpeak = !!me && !me.muted;
  const ready = !!state && !!roomId && !!myId;
  const [again, setAgain] = useState(0);
  const tries = useRef(0);

  // Into the voice room, and in again whenever the right to speak changes (the server took the old line away).
  useEffect(() => {
    if (!ready || !roomId) return;
    let off = false;
    void (async () => {
      await leaveLiveKitVoice({ switching: true });
      if (off) return;
      await joinLiveKitVoice(myId, voiceRoomName(roomId), { alive: canSpeak }).catch(() => {});
    })();
    return () => { off = true; };
  }, [ready, roomId, canSpeak, myId, again]);
  // …and out of it with the event. (A game that took the voice over is left alone.)
  useEffect(() => {
    if (!roomId) return;
    setScreenAwake('event', true);
    return () => {
      setScreenAwake('event', false);
      stopCamera(false);
      if (getLiveKitState().room === voiceRoomName(roomId)) void leaveLiveKitVoice();
    };
  }, [roomId]);
  // The line fell, or a screen that closed took the voice with it: join again, a few times, patiently.
  const lost = ready && voice.status === 'disconnected' && (voice.room === null || voice.room === voiceRoomName(roomId!));
  useEffect(() => {
    if (!lost) { if (voice.status === 'connected') tries.current = 0; return; }
    if (tries.current >= 6) return;
    const id = setTimeout(() => { tries.current++; setAgain(n => n + 1); }, 2500 + tries.current * 1500);
    return () => clearTimeout(id);
  }, [lost, voice.status, again]);
  // Tell the room whether my microphone is open (the little mic on my face).
  const open = canSpeak && voice.micEnabled && !voice.forceMuted;
  useEffect(() => { if (ready && me && me.micOn !== open) void useEventStore.getState().act('ev:mic', { on: open }); }, [ready, open, me?.micOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // The server no longer shows my camera (moved off the stage, or the line was lost): switch it off here too.
  const serverCam = !!me?.camOn;
  const hadCam = useRef(false);
  useEffect(() => { if (hadCam.current && !serverCam && localCamera()) stopCamera(false); hadCam.current = serverCam; }, [serverCam]);
  // a notice outside the room (removed, blocked) goes away by itself
  useEffect(() => { if (!notice) return; const id = setTimeout(() => useEventStore.getState().say(null), 4000); return () => clearTimeout(id); }, [notice]);

  const toast = notice ? <div className="ev-toast" role="status" data-testid="ev-toast">{notice}</div> : null;
  const sheet = focusId ? <Suspense fallback={null}><EventSheet key={focusId} id={focusId} onClose={() => useEventStore.getState().focus(null)} /></Suspense> : null;
  if (!roomId || !state) return <>{sheet}{toast && createPortal(toast, document.body)}</>;
  const host = state.stage.find(m => m.id === state.hostId);
  return <>{sheet}{createPortal(
    <>
      {!minimized && <Suspense fallback={null}><EventRoom /></Suspense>}
      {minimized && (
        <div className="ev-pill" data-testid="ev-pill">
          <button type="button" onClick={() => useEventStore.getState().setMinimized(false)} data-testid="ev-pill-open">
            <b className="ev-one">{state.title}</b>
            <small><span style={{ color: '#ff2d55' }}>● {t.live}</span><span className="ev-one">{host?.name ?? ''}</span></small>
          </button>
          {canSpeak && <IconButton icon={voice.micEnabled ? 'mic' : 'micOff'} label={voice.micEnabled ? t.micOff : t.micOn} variant={voice.micEnabled ? 'tonal' : 'soft'} onClick={voice.toggleMic} />}
          {voice.audioBlocked && <IconButton icon="volume" label={t.hear} variant="tonal" onClick={voice.unlockAudio} />}
          <IconButton icon="close" label={t.leave} variant="soft" onClick={() => useEventStore.getState().leave()} data-testid="ev-pill-leave" />
        </div>
      )}
      {toast}
    </>, document.body)}</>;
}
