/**
 * ბადის დერბი — the players that are not people.
 *
 * A bot plays a whole round at once: it looks at the lake the way the rules see it, throws where its style
 * says, and hands back the list of throws it made. That list is just what a phone would have reported, so it
 * is played back as a ghost (practice, a seat nobody took) and the tests use it to know what a round is worth
 * to a careless player, to a good one and to one who never errs — before a real person ever plays.
 *
 * The bot is not allowed to be cleverer than the rules: it cannot throw before its arm is ready, cannot see
 * a fish that has not come yet, and is as slow to decide as its style says.
 */

import {
  W, H, ROUND_MS, FLIGHT_MS, NET_R, KINDS, MULTI_BONUS, Run, buildSchedule, posOf, bubbleAt, multOf, goldenHour, rng,
  type Cast, type Swimmer,
} from './derbyCore';

export interface BotStyle {
  /** How far ahead of the net's flight the bot looks: FLIGHT_MS aims where the fish WILL be, 0 where it is now. */
  lead: number;
  /** How far off the aim may be, in units (each axis is somewhere within ± half of this). */
  noise: number;
  /** The beat between "the arm is ready" and "the net goes", in ms [least, most]. */
  think: [number, number];
  /** The chance a throw goes somewhere for no reason at all. */
  mistake: number;
  /** The chance the bot remembers the rubbish when it picks a place. */
  junkCare: number;
  /** Whether the bot looks for the place where one net takes the most, rather than the best single fish. */
  cluster: boolean;
  /** Whether the bot goes for the bubbles. */
  bubbles: boolean;
  /** Whether the bot holds a throw rather than break its combo on an empty net. */
  patient: boolean;
}

export const BOT_STYLES = {
  /** Taps about. */
  blind:   { lead: 0,         noise: 0,  think: [120, 280], mistake: 1,    junkCare: 0,    cluster: false, bubbles: false, patient: false },
  /** Learning: aims where the fish is, is slow, takes what comes first, often wrong. */
  rookie:  { lead: 0,         noise: 100, think: [560, 1200], mistake: 0.5, junkCare: 0.1, cluster: false, bubbles: false, patient: false },
  /** A person who plays now and then. */
  amateur: { lead: 100,       noise: 62, think: [260, 560], mistake: 0.22, junkCare: 0.55,  cluster: false, bubbles: true,  patient: false },
  /** A person who plays a lot: leads the fish, sees the school, minds the combo. */
  pro:     { lead: 200,       noise: 32, think: [80, 220],  mistake: 0.04, junkCare: 0.95, cluster: true,  bubbles: true,  patient: true },
  /** Sees everything, never errs. The ceiling. */
  perfect: { lead: FLIGHT_MS, noise: 0,  think: [0, 30],    mistake: 0,    junkCare: 1,    cluster: true,  bubbles: true,  patient: true },
} satisfies Record<string, BotStyle>;
/** The four a person can race; `blind` (random taps) exists only to measure against. */
export type BotLevel = Exclude<keyof typeof BOT_STYLES, 'blind'>;
export const BOT_LEVELS: BotLevel[] = ['rookie', 'amateur', 'pro', 'perfect'];

/** What the bot would call a net worth, for a net whose centre is (x, y) at time `at` (when it will close). */
function worth(run: Run, st: BotStyle, R: () => number, x: number, y: number, at: number, r: number): number {
  const sch = run.schedule;
  const mult = multOf(run.combo), hour = goldenHour(at) ? 2 : 1;
  const care = R() < st.junkCare;
  let v = 0, good = 0, rubbish = false;
  for (const s of sch.swimmers) {
    if (s.t0 > at) break;
    if (run.gone.has(s.id)) continue;
    const p = posOf(s, at); if (!p) continue;
    if ((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) > r * r) continue;
    const d = KINDS[s.kind];
    if (s.kind === 'catfish') { v += run.wounded.has(s.id) ? 400 * mult * hour : 40; good++; continue; }
    if (d.good) { v += d.pts * mult * hour; good++; if (!st.cluster) break; }
    else if (care) { v += d.pts * hour - (s.kind === 'puffer' ? 120 : 0) - run.combo * 6; rubbish = true; }
  }
  if (good > 1 && st.cluster) v += (good - 1) * MULTI_BONUS * mult * hour;
  if (st.bubbles) {
    for (const b of sch.bubbles) {
      if (b.t0 > at) break;
      if (run.gone.has(b.id)) continue;
      const p = bubbleAt(b, at); if (!p) continue;
      if ((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) <= (r + 14) * (r + 14)) v += b.kind === 'firework' ? 220 : 110;
    }
  }
  if (good === 0 && v <= 0 && !rubbish) v = -run.combo * 8;                // an empty net breaks the combo
  return v;
}

/** Play a whole round as `level` would, on the lake for `seed`. */
export function botRound(seed: number, level: BotLevel | 'blind', from = 400, until = ROUND_MS - FLIGHT_MS): { run: Run; casts: Cast[] } {
  const st: BotStyle = BOT_STYLES[level];
  const run = new Run(seed);
  const sch = run.schedule;
  const R = rng(((seed * 31) ^ (level.length * 977) ^ level.charCodeAt(0) * 13) | 0);
  const casts: Cast[] = [];
  let t = from;
  while (t < until) {
    t = Math.max(t, run.readyAt());
    if (t >= until) break;
    const closeAt = t + FLIGHT_MS;
    const at = t + st.lead;                                              // where the bot thinks things will be
    const r = run.radiusAt(t);
    let aim: { x: number; y: number; v: number } | null = null;
    if (R() >= st.mistake && level !== 'blind') {
      const tries: Array<{ x: number; y: number }> = [];
      for (const s of sch.swimmers) {
        if (s.t0 > at + 50) break;
        if (run.gone.has(s.id)) continue;
        const p = posOf(s, at); if (!p || p.x < 12 || p.x > W - 12 || p.y < 12 || p.y > H - 12) continue;
        if (!KINDS[s.kind].good && R() < st.junkCare) continue;
        tries.push(p);
      }
      if (st.bubbles) for (const b of sch.bubbles) {
        if (b.t0 > at + 50 || run.gone.has(b.id)) continue;
        const p = bubbleAt(b, at); if (p && p.x > 12 && p.x < W - 12 && p.y < H - 12) tries.push(p);
      }
      // the better a bot is, the more places it weighs; a rookie looks at what is nearest the middle of the screen
      const looks = level === 'rookie' ? 3 : level === 'amateur' ? 8 : 40;
      const picked = tries.length > looks ? tries.sort((a, b) => (st.cluster ? 0 : Math.abs(a.x - 300) - Math.abs(b.x - 300))).slice(0, looks) : tries;
      for (const c of picked) {
        const v = worth(run, st, R, c.x, c.y, at, st.cluster ? r : NET_R);
        if (!aim || v > aim.v) aim = { x: c.x, y: c.y, v };
      }
      if (st.cluster && aim) {                                           // nudge the net toward the middle of what it will take
        let sx = 0, sy = 0, n = 0;
        for (const s of sch.swimmers) {
          if (s.t0 > at) break;
          if (run.gone.has(s.id) || !KINDS[s.kind].good) continue;
          const p = posOf(s, at); if (!p) continue;
          if ((p.x - aim.x) ** 2 + (p.y - aim.y) ** 2 <= (r - 10) * (r - 10)) { sx += p.x; sy += p.y; n++; }
        }
        if (n > 1) aim = { x: sx / n, y: sy / n, v: aim.v };
      }
    }
    let x: number, y: number;
    if (aim && aim.v > 0) { x = aim.x + (R() - 0.5) * st.noise; y = aim.y + (R() - 0.5) * st.noise; }
    else if (st.patient && level !== 'blind') {                          // nothing worth a throw: wait a little, look again
      t += 70;
      continue;
    } else { x = R() * W; y = R() * H; }
    const th = run.throwNet(t, Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y)));
    if (th) casts.push({ t: th.t, x: th.x, y: th.y });
    t += st.think[0] + Math.floor(R() * (st.think[1] - st.think[0] + 1));
  }
  return { run, casts };
}

/** The names a bot is given in a room (so that a ghost does not look like nobody). */
export const BOT_NAMES: Record<BotLevel, string> = {
  rookie: 'ახალბედა ქაშაყი',
  amateur: 'მოყვარული თოკო',
  pro: 'ბადის ოსტატი',
  perfect: 'ზღვის დედოფალი',
};

export type { Swimmer };
