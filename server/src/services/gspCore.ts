/**
 * ჭორიანი სოფელი — the rules, with no table and no sockets: roles, the rumor options, who hears a rumor, the vote and who wins.
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. Roles: Gossiper (x1 or x2; two only from 7 players) and Villagers. Gossipers do NOT know each other.
 *  2. Night, fixed length (host option), the same screen for everybody. Each alive Gossiper chooses a TARGET (an alive player other than
 *     himself who has not switched "🙈 არ მინდა ჩემზე ჭორები" on; another Gossiper is a legal target) and ONE rumor out of exactly 4
 *     options. The options are `OPTIONS` distinct templates drawn from the pool, avoiding those already used this game; they are drawn
 *     again whenever he changes the target. Both choices can be changed until the night ends. Nothing chosen = a random target and a random
 *     one of the 4 (a half-made choice is completed the same way). No valid target at all = no rumor from him that night.
 *  3. Morning: the rumors are posted anonymously on the village board. Each rumor reaches k = max(1, floor(aliveNonGossipers / 3))
 *     random alive non-Gossipers (drawn per rumor, so with two Gossipers the sets may overlap); the union is "silenced" for the day: no
 *     chat, no emoji reactions, no voice (all enforced by the server), but they read, and they vote. The silence lasts until the next
 *     night begins (the vote and the reveal are part of "the day"). A night with no rumor silences nobody.
 *  4. Day: discussion. All alive and present ready -> a 3 s notice -> the vote. Vote: secret and simultaneous for one other alive player;
 *     plurality with at least 2 votes expels; a tie at the top (each with >= 2) -> ONE runoff among the tied; still tied, or nobody with 2
 *     votes -> nobody. The expulsion reveals only "gossiper" or "innocent".
 *  5. Win: Villagers when no Gossiper is alive; Gossipers when alive Gossipers >= alive Villagers (after every expulsion and at the start
 *     of every night). Villagers are checked first. A Villager victory is everybody's but the Gossipers'; a Gossiper victory is the
 *     Gossipers' only (alive or not).
 *  6. Departed and offline players stay as bodies: alive, targets, listeners, expellable; they never hold a phase up.
 */
import { TEMPLATES, FORBIDDEN_STEMS } from './gspStrings.js';

export const ENGINE = 1;

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
export const TWO_GOSSIPER_MIN = 7;
/** How many rumors a Gossiper is offered each night. */
export const OPTIONS = 4;

export type Role = 'gossiper' | 'villager';
export interface GspSettings { gossipers: 1 | 2; day: number; night: number; ai: boolean }
export const DAY_OPTIONS = [120, 180, 300, 480];
export const NIGHT_OPTIONS = [8, 10, 12];
export const DEFAULT_SETTINGS: GspSettings = { gossipers: 1, day: 180, night: 10, ai: false };
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export const fastMode = (): boolean => process.env.GSP_TEST_FAST === '1';

export function cleanSettings(input: unknown, cur: GspSettings): GspSettings {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const next: GspSettings = { ...cur };
  const pickNum = (v: unknown, opts: number[], fb: number): number => {
    const n = Number(v);
    if (opts.includes(n)) return n;
    return fastMode() && Number.isFinite(n) && n >= 1 && n <= 600 ? Math.floor(n) : fb;
  };
  if (p.gossipers === 1 || p.gossipers === 2) next.gossipers = p.gossipers;
  if (p.day !== undefined) next.day = pickNum(p.day, DAY_OPTIONS, cur.day);
  if (p.night !== undefined) next.night = pickNum(p.night, NIGHT_OPTIONS, cur.night);
  if (typeof p.ai === 'boolean') next.ai = p.ai;
  return next;
}

export type SettingsIssue = { code: 'two'; need: number } | null;
export const settingsIssue = (s: GspSettings, players: number): SettingsIssue => (s.gossipers === 2 && players < TWO_GOSSIPER_MIN ? { code: 'two', need: TWO_GOSSIPER_MIN } : null);

export interface RoleCounts { gossiper: number; villager: number }
export const roleCounts = (s: GspSettings, players: number): RoleCounts => ({ gossiper: s.gossipers, villager: Math.max(0, players - s.gossipers) });

// ── The rumors ──────────────────────────────────────────────────────────────────

export const POOL_SIZE = TEMPLATES.length;
export const templateText = (id: number): string | null => (Number.isInteger(id) && id >= 0 && id < POOL_SIZE ? TEMPLATES[id]! : null);
/** The finished rumor: the template with the target's name in its hole. */
export const renderRumor = (id: number, name: string): string => (templateText(id) ?? '').replace('{name}', () => name);

/** What a template must satisfy: `{name}` exactly once, at the start, and none of the forbidden stems. Returns the problems (empty = fine). */
export function templateIssues(t: string): string[] {
  const out: string[] = [];
  if ((t.match(/\{name\}/g) ?? []).length !== 1) out.push('name-count');
  if (!t.startsWith('{name} ')) out.push('name-position');
  if (/\{|\}/.test(t.replace('{name}', ''))) out.push('stray-brace');
  for (const w of FORBIDDEN_STEMS) if (t.includes(w)) out.push(`forbidden:${w}`);
  if (t.length < 20 || t.length > 160) out.push('length');
  return out;
}

/** `OPTIONS` DISTINCT template ids, drawn at random, avoiding `used` (the ones already offered or posted this game) while enough others are left. */
export function drawOptions(used: Set<number>, rnd: () => number, n: number = OPTIONS, pool: number = POOL_SIZE): number[] {
  const all = Array.from({ length: pool }, (_, i) => i);
  const fresh = all.filter(i => !used.has(i));
  const src = fresh.length >= n ? fresh : all;
  const out: number[] = [];
  const bag = [...src];
  while (out.length < n && bag.length > 0) out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]!);
  return out;
}

/** Who a Gossiper may choose: alive, not himself, not somebody who switched the privacy off the rumors. */
export const validTargets = (gossiper: string, alive: string[], noGossip: ReadonlySet<string>): string[] => alive.filter(a => a !== gossiper && !noGossip.has(a));

export const pickOne = <T>(xs: T[], rnd: () => number): T | null => (xs.length === 0 ? null : xs[Math.floor(rnd() * xs.length)]!);

/** How many people one rumor reaches. */
export const listenerCount = (aliveNonGossipers: number): number => Math.max(1, Math.floor(aliveNonGossipers / 3));

/** `k` distinct random listeners out of the alive non-Gossipers (never a Gossiper; fewer when there are fewer). */
export function pickListeners(candidates: string[], k: number, rnd: () => number): string[] {
  const bag = [...candidates];
  const out: string[] = [];
  while (out.length < k && bag.length > 0) out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]!);
  return out;
}

/** `n` distinct seats. */
export function pickGossipers(seats: string[], n: number, rnd: () => number): string[] { return pickListeners(seats, n, rnd); }

// ── The vote ────────────────────────────────────────────────────────────────────

export interface Round { counts: Record<string, number>; max: number; top: string[]; expelled: string | null; tied: string[] }

/** `votes`: voter -> the one he voted for. The most votes expels, but only with at least 2 and a plurality. */
export function resolveRound(votes: Record<string, string>): Round {
  const counts: Record<string, number> = {};
  for (const t of Object.values(votes)) counts[t] = (counts[t] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  const top = max >= 2 ? Object.keys(counts).filter(k => counts[k] === max) : [];
  return { counts, max, top, expelled: top.length === 1 ? top[0]! : null, tied: top.length > 1 ? top : [] };
}

export type Winner = 'villagers' | 'gossipers';
/** Null while the game goes on. Villagers first: with no Gossiper left nothing else counts. */
export function judge(aliveCount: number, liveGossipers: number): Winner | null {
  if (liveGossipers === 0) return 'villagers';
  return liveGossipers >= aliveCount - liveGossipers ? 'gossipers' : null;
}
