/**
 * ბუნკერი — the speaker's voice line, client rules (pure; the hook that uses them is components/bunker/bnkTurnVoice.ts).
 *
 * A "baton": the NEXT speaker's phone prepares its line during the previous speaker's last seconds, and again the moment his turn starts and when the
 * page comes back from the background — so that when he starts talking his line has already been looked at. The LISTENERS watch the speaker's packets
 * for the first ~2.5 s of his turn and complain (rate limited) when none arrive; the server then tells his phone to rebuild its line.
 */

export type PrepPhase = 'idle' | 'checking' | 'rebuilding' | 'ready' | 'needs_tap' | 'failed';
export interface Prep { phase: PrepPhase; tries: number; key: string }
export type PrepEvent =
  | { t: 'start'; key: string; force?: boolean }
  | { t: 'rebuild' } | { t: 'ok' } | { t: 'tap' } | { t: 'fail' } | { t: 'reset' };

/** How many times in a row a turn's preparation may find the line broken and rebuild it before it is called failed (the server's rebuild order starts over). */
export const MAX_PREP_TRIES = 3;
export const PREP_IDLE: Prep = { phase: 'idle', tries: 0, key: '' };

/**
 * The readiness state machine of ONE turn's preparation (the key names the turn: who and which).
 *  idle → checking → (ok → ready | tap → needs_tap | rebuild → rebuilding → checking …) ; too many rebuilds → failed.
 * A `start` for a new key forgets the old one; a `start` for the same key is ignored while it is running or ready, unless forced (a page that came back
 * to the foreground looks again). A tap in `needs_tap` is a `start` too (it is the gesture the phone wanted).
 */
export function prepStep(s: Prep, e: PrepEvent): Prep {
  switch (e.t) {
    case 'start':
      if (e.key !== s.key) return { phase: 'checking', tries: 0, key: e.key };
      if (e.force || s.phase === 'idle' || s.phase === 'needs_tap' || s.phase === 'failed') return { phase: 'checking', tries: e.force && s.phase === 'failed' ? 0 : s.tries, key: s.key };
      return s;
    case 'rebuild': return s.phase === 'checking' ? { ...s, phase: 'rebuilding', tries: s.tries + 1 } : s;
    case 'ok': return s.phase === 'checking' || s.phase === 'rebuilding' ? { ...s, phase: 'ready', tries: 0 } : s;
    case 'tap': return s.phase === 'checking' || s.phase === 'rebuilding' ? { ...s, phase: 'needs_tap' } : s;
    case 'fail': return s.phase === 'checking' || s.phase === 'rebuilding' ? { ...s, phase: s.tries >= MAX_PREP_TRIES ? 'failed' : 'idle' } : s;
    case 'reset': return PREP_IDLE;
  }
}
/** May another rebuild be tried in this preparation? */
export const mayRebuild = (s: Prep): boolean => s.tries < MAX_PREP_TRIES;

export type PrepRole = 'now' | 'next';
/** What this phone must prepare for: his turn is on ('now'), or he speaks after the current one ('next'); null for everybody else (and for watchers). */
export function prepRole(o: { me: string; speakerId: string | null; nextId: string | null; playing: boolean; spectator: boolean }): PrepRole | null {
  if (o.spectator || !o.playing || !o.speakerId) return null;
  if (o.speakerId === o.me) return 'now';
  return o.nextId === o.me ? 'next' : null;
}
/** One id per preparation: the turn it is for and the role, so 'next' and 'now' of the same turn are two (the second one is the real thing). */
export const prepKey = (role: PrepRole, phase: string, round: number, index: number): string => `${role}:${phase}:${round}:${index}`;

// ── listeners: is the speaker's sound arriving? ───────────────────────────────

/** The window in which a speaker's first packets must arrive, and how many count as "flowing". */
export const FLOW_WINDOW_MS = 2500;
export const FLOW_MIN_PACKETS = 5;
export type FlowVerdict = 'waiting' | 'flowing' | 'stalled';
/**
 * `baseline` = the speaker's received packet count when the turn started (or when first measured), `current` = now (null: no track yet).
 * Flowing as soon as enough new packets arrived; stalled when the window is over and they did not; else keep waiting.
 */
export function flowVerdict(baseline: number, current: number | null, startedAt: number, now: number): FlowVerdict {
  if (current !== null && current - baseline >= FLOW_MIN_PACKETS) return 'flowing';
  return now - startedAt >= FLOW_WINDOW_MS ? 'stalled' : 'waiting';
}
/** A listener complains at most twice in a turn, at least 3 s apart (the server has its own limits too). */
export const REPORT_GAP_MS = 3000;
export const MAX_REPORTS_PER_TURN = 2;
export const mayReport = (lastAt: number, sent: number, now: number): boolean => sent < MAX_REPORTS_PER_TURN && (lastAt === 0 || now - lastAt >= REPORT_GAP_MS);

/**
 * A listener's own line may be the broken one: the speaker is only reported when this phone is in a fit state to judge (page visible, voice connected,
 * not itself muted for listening) — otherwise "nothing arrived" says nothing about the speaker.
 */
export const mayJudge = (o: { visible: boolean; connected: boolean; listening: boolean }): boolean => o.visible && o.connected && o.listening;
