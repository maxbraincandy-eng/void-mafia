/**
 * ნდობა თუ ღალატი — the rules, and nothing else: who meets whom, what is in the pot, and what each pair takes home.
 *
 * Every round the room is paired off (an odd one out rests, in turn). Each pair has a pot. They talk, and then each
 * chooses in secret: 🤝 split or 🗡 steal.
 *   both split  → each takes half the pot
 *   one steals  → the thief takes the whole pot, the trusting one nothing
 *   both steal  → nobody takes anything
 * The pot grows from round to round, and the last round is worth double. Most points at the end wins.
 *
 * THE RULES ARE PURE: no clock, no socket, no database.
 */

export const ENGINE = 1;
export type Choice = 'split' | 'steal';

export interface TrustSettings {
  /** How many rounds. */
  rounds: 5 | 7 | 10;
  /** Seconds to talk before the choice. */
  talk: 20 | 30 | 45;
  /** Whether everybody's record of trust (how often they split) is shown during the game. */
  reputation: boolean;
}
export const DEFAULT_SETTINGS: TrustSettings = { rounds: 7, talk: 30, reputation: true };

const pick = <T>(v: unknown, allowed: readonly T[], d: T): T => (allowed as readonly unknown[]).includes(v) ? v as T : d;
export function cleanSettings(input: unknown, base: TrustSettings = DEFAULT_SETTINGS): TrustSettings {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(i, k);
  return {
    rounds: pick(has('rounds') ? i.rounds : base.rounds, [5, 7, 10] as const, base.rounds),
    talk: pick(has('talk') ? i.talk : base.talk, [20, 30, 45] as const, base.talk),
    reputation: has('reputation') ? i.reputation === true : base.reputation,
  };
}

/** The pot of a round (1-based): 4, 6, 8, … and the last round is worth double. */
export function potOf(round: number, rounds: number): number {
  const base = 2 + 2 * round;
  return round === rounds ? base * 2 : base;
}

/** What a pair takes home. */
export function payoff(a: Choice, b: Choice, pot: number): [number, number] {
  if (a === 'split' && b === 'split') return [pot / 2, pot / 2];
  if (a === 'steal' && b === 'split') return [pot, 0];
  if (a === 'split' && b === 'steal') return [0, pot];
  return [0, 0];
}

/**
 * The pairs of every round, by the circle method: in n−1 rounds (n even) everybody meets everybody once; then it goes
 * round again. With an odd number a "rest" seat is added, and whoever meets it rests that round.
 */
export function schedule(players: string[], rounds: number): Array<{ pairs: Array<[string, string]>; rest: string | null }> {
  const REST = '\u0000rest';
  const ring = players.length % 2 ? [...players, REST] : [...players];
  const n = ring.length;
  const out: Array<{ pairs: Array<[string, string]>; rest: string | null }> = [];
  if (n < 2) return Array.from({ length: rounds }, () => ({ pairs: [], rest: players[0] ?? null }));
  let arr = [...ring];
  for (let r = 0; r < rounds; r++) {
    const pairs: Array<[string, string]> = [];
    let rest: string | null = null;
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i]!, b = arr[n - 1 - i]!;
      if (a === REST) rest = b; else if (b === REST) rest = a; else pairs.push([a, b]);
    }
    out.push({ pairs, rest });
    arr = [arr[0]!, arr[n - 1]!, ...arr.slice(1, n - 1)];
  }
  return out;
}

export interface Tally { points: number; splits: number; steals: number; betrayed: number; betrayals: number; rests: number }
export const emptyTally = (): Tally => ({ points: 0, splits: 0, steals: 0, betrayed: 0, betrayals: 0, rests: 0 });

/** One pair's round, added to both tallies. Returns what each took. */
export function settle(ta: Tally, tb: Tally, a: Choice, b: Choice, pot: number): [number, number] {
  const [pa, pb] = payoff(a, b, pot);
  ta.points += pa; tb.points += pb;
  for (const [t, mine, theirs] of [[ta, a, b], [tb, b, a]] as const) {
    if (mine === 'split') t.splits++; else t.steals++;
    if (mine === 'split' && theirs === 'steal') t.betrayed++;
    if (mine === 'steal' && theirs === 'split') t.betrayals++;
  }
  return [pa, pb];
}

/** How often someone has trusted (split), as a whole percentage; null before their first choice. */
export function trustRate(t: Tally): number | null {
  const n = t.splits + t.steals;
  return n ? Math.round((t.splits / n) * 100) : null;
}

/** The final places: most points first; on a tie, more trust first; still a tie, the same place. */
export function ranking(tallies: Record<string, Tally>): Array<{ id: string; place: number }> {
  const ids = Object.keys(tallies);
  const key = (id: string) => [tallies[id]!.points, trustRate(tallies[id]!) ?? 0] as const;
  ids.sort((a, b) => key(b)[0] - key(a)[0] || key(b)[1] - key(a)[1]);
  const out: Array<{ id: string; place: number }> = [];
  ids.forEach((id, i) => {
    const prev = out[i - 1];
    const same = prev && key(prev.id)[0] === key(id)[0] && key(prev.id)[1] === key(id)[1];
    out.push({ id, place: same ? prev!.place : i + 1 });
  });
  return out;
}

// ── Bots ────────────────────────────────────────────────────────────────────────

/** How a bot plays: believes in people, answers in kind, or takes. */
export type Persona = 'trusting' | 'tit' | 'treacherous';
export const PERSONAS: readonly Persona[] = ['trusting', 'tit', 'treacherous'];

/**
 * A bot's choice. It sees only the round number and what its LAST partner did to it (null before the first round) —
 * never the choice its partner is making now.
 */
export function botChoice(persona: Persona, round: number, rounds: number, lastTheirs: Choice | null, rnd: () => number): Choice {
  const last = round >= rounds;
  switch (persona) {
    case 'trusting': return rnd() < (last ? 0.3 : 0.08) ? 'steal' : 'split';
    case 'tit': return lastTheirs === 'steal' ? (rnd() < 0.85 ? 'steal' : 'split') : (last && rnd() < 0.3 ? 'steal' : 'split');
    case 'treacherous': return rnd() < (round === 1 ? 0.5 : 0.85) ? 'steal' : 'split';
  }
}
