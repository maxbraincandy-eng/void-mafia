import { useEffect, useRef, useSyncExternalStore } from 'react';
import { socket } from '@/lib/socket';
import { getLiveKitState, subscribeLiveKit, prepareToSpeak, wakeVoice, speakerPackets, clearWarmTap } from '@/services/livekitVoice';
import { PREP_IDLE, prepStep, prepRole, prepKey, mayRebuild, flowVerdict, mayReport, mayJudge, type Prep, type PrepRole } from '@/lib/bnkTurnVoice';
import type { BnkState } from '@/types/bnk';
import { voiceMode } from './bnkVoiceMode';

interface Voice { connected: boolean }

/**
 * The client half of "every personal turn carries the speaker's voice" (the server half: bnkVoiceHealth.ts; the rules: lib/bnkTurnVoice.ts):
 *  1. PREPARE — the NEXT speaker's phone makes its voice line ready during the previous turn (sound unlocked, live microphone, connections verified and
 *     rebuilt if broken; an iPhone that needs a finger asks for it NOW, not at his turn), and again the moment his turn starts and whenever the page comes
 *     back to the foreground. It tells the server (`bnk:voice_ready`) — diagnostics only, the turn never waits for it;
 *  2. WATCH — at the start of somebody's turn every listener counts the speaker's packets for ~2.5 s; if nothing arrives he tells the server
 *     (`bnk:voice_stall`, rate limited), which tells the speaker's phone to rebuild its line (`bnk:voice_rebuild`) and, if that fails, the table;
 *  3. FOREGROUND — a page that returns unlocks the sound and looks at its lines at once, for everybody; the current and the next speaker prepare again.
 * The microphone gate itself (mute / unmute at the turn) stays in bnkVoiceGate.ts: after a turn the line is only muted, never torn down.
 */
export function useBnkTurnVoice(room: BnkState | null, meId: string, lk: Voice, spectator: boolean): { warmTap: boolean } {
  const warmTap = useSyncExternalStore(subscribeLiveKit, () => getLiveKitState().micWarmTap, () => false);
  const mode = voiceMode(room);
  const speakerId = mode.kind === 'one' ? mode.id : null;
  const role: PrepRole | null = room && room.status === 'play' ? prepRole({ me: meId, speakerId, nextId: room.nextSpeaker ?? null, playing: room.me.playing, spectator }) : null;
  const key = role && room ? prepKey(role, room.phase, room.round, room.speaker?.index ?? 0) : null;
  const matchId = room?.id ?? '';
  const live = useRef({ key, role, matchId, connected: lk.connected });
  live.current = { key, role, matchId, connected: lk.connected };
  const prep = useRef<Prep>(PREP_IDLE);

  const tell = (ok: boolean, why: string) => { try { socket.emit('bnk:voice_ready' as any, { matchId: live.current.matchId, ok, why }, () => {}); } catch { /* offline */ } };

  /** One preparation for the key that is current: look, rebuild a broken line (a few times), ask for a tap, tell the server. */
  const run = async (again: boolean): Promise<void> => {
    const k = live.current.key;
    if (!k) return;
    prep.current = prepStep(prep.current, { t: 'start', key: k, force: again });
    if (prep.current.phase !== 'checking') return;
    let force = false;
    for (;;) {
      const turn = live.current.role === 'now';
      const r = await prepareToSpeak({ force, turn });
      if (live.current.key !== k) return;   // the turn moved on while it worked
      if (r === 'ready') { prep.current = prepStep(prep.current, { t: 'ok' }); tell(true, 'ready'); return; }
      if (r === 'needs_tap') { prep.current = prepStep(prep.current, { t: 'tap' }); tell(false, 'tap'); return; }
      if (r === 'skip') { prep.current = prepStep(prep.current, { t: 'fail' }); return; }
      if (!mayRebuild(prep.current)) { prep.current = prepStep(prep.current, { t: 'fail' }); tell(false, 'failed'); return; }
      prep.current = prepStep(prep.current, { t: 'rebuild' });
      force = true;
      prep.current = { ...prep.current, phase: 'checking' };
    }
  };

  // 1. prepare: when I become the next speaker, and again when it is my turn (a new key each)
  useEffect(() => {
    if (!key) { prep.current = PREP_IDLE; clearWarmTap(); return; }
    void run(false);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2. the server (or a listener's complaint through it) asks this phone to make its line again
  useEffect(() => {
    const onRebuild = (m: { id?: string }) => {
      if (m?.id !== live.current.matchId || live.current.role !== 'now') return;
      prep.current = { ...PREP_IDLE, key: live.current.key ?? '' };
      void prepareToSpeak({ force: true, turn: true }).then(r => tell(r === 'ready', r === 'ready' ? 'rebuilt' : r));
    };
    socket.on('bnk:voice_rebuild' as any, onRebuild);
    return () => { socket.off('bnk:voice_rebuild' as any, onRebuild); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. back in the foreground: unlock and look at the lines at once; the current and the next speaker prepare again
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const back = () => {
      if (document.visibilityState !== 'visible' || !live.current.matchId) return;
      wakeVoice();
      if (live.current.key) void run(true);
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 4. listeners: is the speaker's sound arriving?
  const turnId = room && speakerId ? `${room.phase}:${room.round}:${room.speaker?.index ?? 0}:${speakerId}` : null;
  useEffect(() => {
    if (!turnId || !speakerId || speakerId === meId || spectator || !room?.me.playing) return;
    const mid = room.id;
    const t0 = Date.now();
    let base: number | null = null, sent = 0, last = 0, busy = false, stop = false;
    const tick = async () => {
      if (stop || busy) return;
      busy = true;
      try {
        const n = await speakerPackets(speakerId);
        const now = Date.now();
        if (stop || n === null) return;
        if (base === null) base = n;
        const v = flowVerdict(base, n, t0, now);
        if (v === 'flowing') { stop = true; return; }
        if (v === 'stalled' && mayJudge({ visible: document.visibilityState === 'visible', connected: live.current.connected, listening: true }) && mayReport(last, sent, now)) {
          sent++; last = now;
          try { socket.emit('bnk:voice_stall' as any, { matchId: mid }, () => {}); } catch { /* offline */ }
        }
        if (sent >= 2 || now - t0 > 9000) stop = true;
      } finally { busy = false; }
    };
    const id = setInterval(() => { void tick(); if (stop) clearInterval(id); }, 500);
    void tick();
    return () => { stop = true; clearInterval(id); };
  }, [turnId]); // eslint-disable-line react-hooks/exhaustive-deps

  return { warmTap };
}
