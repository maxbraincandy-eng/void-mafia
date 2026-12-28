/**
 * მაფიის ღამე — the rules, with no table and no sockets: roles, settings, dealing, the night, the tally and who wins.
 *
 * INTERPRETATIONS of the brief where it could be read two ways (they are also in the report):
 *  1. Seats are numbered 1..n in the order people sit at the start of the game; the numbers never change and never move on.
 *  2. Mafia count = one per 4 players (4→1, 8→2, 12→3, at least 1), lowered by "max mafias" (0 = auto). The Don takes one of those places
 *     (he is not extra); the Spy is extra. The mafia team (Mafia + Don + Spy) must stay under half of the table.
 *  3. Night 0 is the meeting night: nobody acts, mafia/Don/Spy learn each other, the cult leader learns nothing yet. Nights 1.. have a fixed
 *     length whatever the roles are, and nobody can end them early (so the clock never tells who acts).
 *  4. Mafia and the Don SEE their team-mates' kill choices during the night (a marker, never the roles' other actions): without it the
 *     "mafia must agree" rule could not be played. With "agree" ON every living Mafia/Don must have chosen the SAME person, else the shot misses;
 *     with it OFF the Don's choice decides (when he is alive and has chosen), otherwise the most chosen (ties at random). The Don's check is
 *     private to him. Nothing chosen = no shot.
 *  5. Resolution order: heal, mafia shot, serial-killer shot (each attack on a healed person is stopped; otherwise a Bulletproof with an unused
 *     vest loses the vest and lives, otherwise he dies); the Lady's silence; checks (made against the roles as they were when the night began,
 *     the dead still get their result); the cult conversion (void if its leader or the target died this night).
 *     Actions made by a player killed in the same night still count, except the cult leader's (his death wipes the cult).
 *  6. The Doctor may heal himself, but not the person (himself included) he healed the night before.
 *  7. Police: a check says "mafia" for Mafia and Don; "not mafia" for everybody else, the Spy included; the Serial Killer and the Cult Leader
 *     show as "mafia" only once no Mafia/Don is alive. A converted cultist is "not mafia".
 *  8. Cult: the leader's pick at night n joins the cult at the START of night n+1 (the player is told then). Mafia team, the Serial Killer,
 *     the leader and cultists cannot be converted (the pick is simply wasted). If the leader dies, in any way, every cultist dies with him.
 *  9. Lady: her pick is silenced for the whole next day (no talk, no chat, no nominations, no voice; he still votes and may be voted for).
 * 10. Win (checked after every death, the first that holds): nobody alive = draw; Cult when its leader lives and everybody alive is cult;
 *     Mafia when the mafia team (Mafia, Don, Spy) alive is at least all the others alive; Serial Killer when he lives and at most one other
 *     lives (so SK + 1 Mafia is a Mafia win by parity, SK + 1 anybody else is his); Citizens when no mafia-team member, Serial Killer or Cult
 *     Leader lives.
 * 11. Voting: each living player votes for one nominee (not himself) or abstains; most votes is jailed; a tie goes ONCE to a re-vote among
 *     the tied, a tie again goes by the room's rule (people: a yes/no vote on jailing ALL tied; nobody; random). No votes = nobody.
 * 13. DON MODE (the Don card is in the role set; the owner's rules, interpretation to be confirmed — every number is a host setting):
 *     - "agree" is forced ON and "no nominations on day 1" forced OFF. Night 0 is a 60 s planning night: only Mafia + Don talk (the Spy sees them, cannot speak).
 *     - Nights 1..: every living Mafia / Don MUST pick a victim and they do NOT see each other's picks (blind); picks that are not identical = the shot misses.
 *       The Don's second menu checks one player for the Police; the Police checking the Don sees "mafia".
 *     - Every living player may nominate in his own turn, from day 1 on.
 *     - The vote: one clear leader is jailed as usual. A tie at the top (2+ nominees) goes to the CLOSER (the living player who spoke last that day): within 15 s
 *       he splits the tied down to TWO (the server picks two at random if he does not). Each of the two then defends himself (30 s + 30 s), and everybody alive
 *       answers ONE yes/no: "expel both?". "Yes" needs at least ceil(alive / 2) (or the host's fixed number): then both are out and each speaks a 60 s last word;
 *       otherwise both stay and the game goes straight to the night. If exactly two are tied the split step is skipped. No re-vote, no tie rule of the room.
 * 12. A player who walks out of a running game leaves the table: he is out at once ("left"), and the win is checked.
 */
import { privateRoomsAllowed } from './tablePrivacy.js';

export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 16;

export type RoleId = 'citizen' | 'mafia' | 'don' | 'police' | 'doctor' | 'spy' | 'serial' | 'bulletproof' | 'cult' | 'cultist' | 'lady';
export type Team = 'citizens' | 'mafia' | 'serial' | 'cult';
export type Winner = 'citizens' | 'mafia' | 'serial' | 'cult' | 'draw';

export interface RoleDef { id: RoleId; team: Team; min: number; /** The host may add / remove it on the roles screen. */ pick: boolean }
/**
 * THE ROLE REGISTRY. A new role is added in four places and nowhere else: (1) the `RoleId` union and this table (team, minimum table size, `pick` = on the roles
 * screen), (2) `ROLE_ORDER` for the order it is listed in, (3) what it DOES at night: `actionsOf` / `validTargets` / `resolveNight` below (a role with no night
 * action needs nothing there), (4) its name, card and help in the client (mfnStrings.ts, mfnArt.tsx) and `ROLE_NAME` in mfnStrings.ts of the server.
 * The dealing, the win check (`judge`, by team), the settings and the bots read this table, so they need no change for a role that acts like a citizen.
 */
export const ROLES: Record<RoleId, RoleDef> = {
  citizen: { id: 'citizen', team: 'citizens', min: 4, pick: false },
  mafia: { id: 'mafia', team: 'mafia', min: 4, pick: false },
  don: { id: 'don', team: 'mafia', min: 10, pick: true },
  police: { id: 'police', team: 'citizens', min: 5, pick: true },
  doctor: { id: 'doctor', team: 'citizens', min: 4, pick: true },
  spy: { id: 'spy', team: 'mafia', min: 5, pick: true },
  serial: { id: 'serial', team: 'serial', min: 6, pick: true },
  bulletproof: { id: 'bulletproof', team: 'citizens', min: 4, pick: true },
  cult: { id: 'cult', team: 'cult', min: 12, pick: true },
  cultist: { id: 'cultist', team: 'cult', min: 99, pick: false },
  lady: { id: 'lady', team: 'citizens', min: 6, pick: true },
};
/** The order roles are listed in (roles screen, strips, chips). `cultist` is never listed: it is what a converted player becomes. */
export const ROLE_ORDER: RoleId[] = ['citizen', 'mafia', 'don', 'police', 'doctor', 'spy', 'serial', 'bulletproof', 'cult', 'lady'];
export const PICKABLE: RoleId[] = ROLE_ORDER.filter(r => ROLES[r].pick);
export const isRoleId = (v: unknown): v is RoleId => typeof v === 'string' && v in ROLES;

/** Tests and the browser harness use very short phases (the real game never goes below the options below). */
export const fastMode = (): boolean => process.env.MFN_TEST_FAST === '1';

export type TieRule = 'people' | 'none' | 'random';
/** How the bots think ("ბოტების ქცევა"): easy = random; normal = the classic rules of thumb; strong = simple deductions (police checks, police claims, teamwork). */
export type BotLevel = 'easy' | 'normal' | 'strong';
export const BOT_LEVELS: BotLevel[] = ['easy', 'normal', 'strong'];
export interface MfnSettings {
  name: string; maxPlayers: number; isPrivate: boolean;
  /** The special roles in play (never `citizen` / `mafia` / `cultist`). */
  roles: RoleId[];
  /** 0 = automatic (one per 4 players), else the most Mafia the table may have. */
  maxMafia: number;
  revealRoles: boolean; noNomDay1: boolean; consensus: boolean; rotate: boolean;
  /** Seconds of free general discussion before the personal turns (0 = none). */
  discussion: number;
  spectators: boolean; lastWordKilled: boolean; lastWordJailed: boolean; tie: TieRule;
  turnSecs: number; nightSecs: number;
  /** Don mode: each of the two defends this long; the expelled pair's last word; the "yes" needed (0 = ceil(alive / 2)). */
  donDefendSecs: number; donLastSecs: number; donThreshold: number;
  botLevel: BotLevel;
}
export const DISCUSSION_OPTIONS = [0, 30, 60, 90, 120];
export const TURN_OPTIONS = [30, 45, 60, 90];
export const NIGHT_OPTIONS = [30, 45, 60];
export const DEFAULT_SETTINGS: MfnSettings = {
  name: '', maxPlayers: 12, isPrivate: false, roles: ['doctor'], maxMafia: 0, revealRoles: true, noNomDay1: false, consensus: true, rotate: true,
  discussion: 0, spectators: true, lastWordKilled: true, lastWordJailed: true, tie: 'people', turnSecs: 45, nightSecs: 45, donDefendSecs: 30, donLastSecs: 60, donThreshold: 0, botLevel: 'normal',
};
export const DON_DEFEND_OPTIONS = [15, 30, 45, 60];
export const DON_LAST_OPTIONS = [30, 60, 90];

const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);
const pickNum = (v: unknown, opts: number[], fb: number): number => {
  const n = Number(v);
  if (opts.includes(n)) return n;
  return fastMode() && Number.isFinite(n) && n >= 1 && n <= 600 ? Math.floor(n) : fb;
};

/** The room's settings after a host's patch: unknown or out-of-range values are ignored, never trusted. */
export function cleanSettings(input: unknown, cur: MfnSettings): MfnSettings {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const next: MfnSettings = { ...cur, roles: [...cur.roles] };
  if (typeof p.name === 'string') { const n = p.name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28); if (n) next.name = n; }
  if (p.maxPlayers !== undefined) { const n = Math.floor(Number(p.maxPlayers)); if (Number.isFinite(n)) next.maxPlayers = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, n)); }
  if (p.maxMafia !== undefined) { const n = Math.floor(Number(p.maxMafia)); if (Number.isFinite(n)) next.maxMafia = Math.max(0, Math.min(5, n)); }
  if (Array.isArray(p.roles)) next.roles = PICKABLE.filter(r => (p.roles as unknown[]).includes(r));
  next.isPrivate = privateRoomsAllowed() && bool(p.isPrivate, next.isPrivate);
  next.revealRoles = bool(p.revealRoles, next.revealRoles);
  next.noNomDay1 = bool(p.noNomDay1, next.noNomDay1);
  next.consensus = bool(p.consensus, next.consensus);
  next.rotate = bool(p.rotate, next.rotate);
  next.spectators = bool(p.spectators, next.spectators);
  next.lastWordKilled = bool(p.lastWordKilled, next.lastWordKilled);
  next.lastWordJailed = bool(p.lastWordJailed, next.lastWordJailed);
  if (p.discussion !== undefined) next.discussion = pickNum(p.discussion, DISCUSSION_OPTIONS, cur.discussion);
  if (p.turnSecs !== undefined) next.turnSecs = pickNum(p.turnSecs, TURN_OPTIONS, cur.turnSecs);
  if (p.nightSecs !== undefined) next.nightSecs = pickNum(p.nightSecs, NIGHT_OPTIONS, cur.nightSecs);
  if (p.donDefendSecs !== undefined) next.donDefendSecs = pickNum(p.donDefendSecs, DON_DEFEND_OPTIONS, cur.donDefendSecs);
  if (p.donLastSecs !== undefined) next.donLastSecs = pickNum(p.donLastSecs, DON_LAST_OPTIONS, cur.donLastSecs);
  if (p.donThreshold !== undefined) { const n = Math.floor(Number(p.donThreshold)); if (Number.isFinite(n)) next.donThreshold = Math.max(0, Math.min(16, n)); }
  if (next.roles.includes('don')) { next.consensus = true; next.noNomDay1 = false; }
  if (typeof p.botLevel === 'string' && (BOT_LEVELS as string[]).includes(p.botLevel)) next.botLevel = p.botLevel as BotLevel;
  if (p.tie === 'people' || p.tie === 'none' || p.tie === 'random') next.tie = p.tie;
  return next;
}

// ── Dealing ─────────────────────────────────────────────────────────────────────

/** The Don card is in play. */
export const donMode = (s: Pick<MfnSettings, 'roles'>): boolean => s.roles.includes('don');
/** The "yes" votes needed to expel the pair in Don mode. */
export const donNeeded = (s: Pick<MfnSettings, 'donThreshold'>, alive: number): number => (s.donThreshold > 0 ? s.donThreshold : Math.ceil(alive / 2));
export const isMafiaTeam = (r: RoleId): boolean => ROLES[r].team === 'mafia';
/** Mafia and the Don: the ones who shoot. */
export const isKiller = (r: RoleId): boolean => r === 'mafia' || r === 'don';

/** Places in the mafia (Mafia + Don): one per 4 players, at least one, lowered by the host's "max mafias" (0 = auto). */
export function mafiaCount(players: number, maxMafia: number): number {
  const auto = Math.max(1, Math.floor(players / 4));
  return maxMafia > 0 ? Math.max(1, Math.min(auto, maxMafia)) : auto;
}

export type DealIssue =
  | { code: 'few'; need: number }
  | { code: 'min'; role: RoleId; need: number }
  | { code: 'many' }
  | { code: 'half' }
  | null;

/** The roles that would be dealt to `n` players: every selected role once, the Mafia, the rest Citizens. Null counts when it cannot be dealt. */
export function roleCounts(s: Pick<MfnSettings, 'roles' | 'maxMafia'>, n: number): Record<RoleId, number> {
  const c = Object.fromEntries(ROLE_ORDER.map(r => [r, 0])) as Record<RoleId, number>;
  c.cultist = 0;
  const m = mafiaCount(n, s.maxMafia);
  const don = s.roles.includes('don');
  c.don = don ? 1 : 0;
  c.mafia = Math.max(0, m - c.don);
  for (const r of s.roles) if (r !== 'don') c[r] = 1;
  const used = ROLE_ORDER.filter(r => r !== 'citizen').reduce((a, r) => a + c[r], 0);
  c.citizen = Math.max(0, n - used);
  return c;
}

export function dealIssue(s: Pick<MfnSettings, 'roles' | 'maxMafia'>, n: number): DealIssue {
  if (n < MIN_PLAYERS) return { code: 'few', need: MIN_PLAYERS };
  for (const r of ROLE_ORDER) if (s.roles.includes(r) && ROLES[r].min > n) return { code: 'min', role: r, need: ROLES[r].min };
  const c = roleCounts(s, n);
  const used = ROLE_ORDER.filter(r => r !== 'citizen').reduce((a, r) => a + c[r], 0);
  if (used > n) return { code: 'many' };
  const team = c.mafia + c.don + c.spy;
  if (team * 2 >= n) return { code: 'half' };
  return null;
}

export type Rng = () => number;
export function shuffle<T>(a: T[], rng: Rng = Math.random): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}
export const pickOne = <T>(a: T[], rng: Rng = Math.random): T | null => (a.length ? a[Math.floor(rng() * a.length)]! : null);

/** Deals the roles to the seated ids (the order of `ids` is the seat order). Throws when the table cannot be dealt. */
export function dealRoles(ids: string[], s: Pick<MfnSettings, 'roles' | 'maxMafia'>, rng: Rng = Math.random): Record<string, RoleId> {
  const issue = dealIssue(s, ids.length);
  if (issue) throw new Error(`cannot deal: ${issue.code}`);
  const c = roleCounts(s, ids.length);
  const deck: RoleId[] = [];
  for (const r of ROLE_ORDER) for (let i = 0; i < c[r]; i++) deck.push(r);
  shuffle(deck, rng);
  return Object.fromEntries(ids.map((id, i) => [id, deck[i]!]));
}

// ── The day ─────────────────────────────────────────────────────────────────────

/** The first speaker of a day (a seat index): the lowest alive; with rotation the next alive after yesterday's first (wrapping). */
export function firstSpeaker(alive: number[], prevFirst: number | null, rotate: boolean): number | null {
  const a = [...alive].sort((x, y) => x - y);
  if (a.length === 0) return null;
  if (!rotate || prevFirst === null) return a[0]!;
  return a.find(x => x > prevFirst) ?? a[0]!;
}
/** Speaking order: ascending seat numbers starting at `first`, wrapping. */
export function speakingOrder(alive: number[], first: number): number[] {
  const a = [...alive].sort((x, y) => x - y);
  const i = a.findIndex(x => x >= first);
  return i < 0 ? a : [...a.slice(i), ...a.slice(0, i)];
}

export interface Tally { counts: Record<string, number>; max: number; top: string[] }
/** Votes (voter -> candidate; '' / anything else = abstained) among `candidates`: who has the most. No votes = nobody on top. */
export function tally(votes: Record<string, string>, candidates: string[]): Tally {
  const counts: Record<string, number> = Object.fromEntries(candidates.map(c => [c, 0]));
  for (const v of Object.values(votes)) if (v in counts) counts[v]!++;
  const max = Math.max(0, ...Object.values(counts));
  return { counts, max, top: max > 0 ? candidates.filter(c => counts[c] === max) : [] };
}
/** The yes/no vote on jailing all the tied: more yes than no. */
export const peopleDecide = (votes: Record<string, string>): boolean => {
  const v = Object.values(votes);
  return v.filter(x => x === 'yes').length > v.filter(x => x === 'no').length;
};

// ── The night ───────────────────────────────────────────────────────────────────

export type ActKind = 'kill' | 'check' | 'heal' | 'convert' | 'silence';
export const ACTIONS: Partial<Record<RoleId, ActKind[]>> = {
  mafia: ['kill'], don: ['kill', 'check'], police: ['check'], doctor: ['heal'], serial: ['kill'], cult: ['convert'], lady: ['silence'],
};
export const actionsOf = (r: RoleId | null | undefined): ActKind[] => (r ? ACTIONS[r] ?? [] : []);
/** The roles a cult leader can convert. */
export const convertible = (r: RoleId): boolean => r === 'citizen' || r === 'police' || r === 'doctor' || r === 'bulletproof' || r === 'lady';

export type NightPick = Partial<Record<ActKind, string | null>>;
export interface NightIn {
  alive: string[];
  roles: Record<string, RoleId>;
  picks: Record<string, NightPick>;
  /** Bulletproof players whose vest is gone. */
  vestUsed: Set<string>;
  /** The doctor's heal of the night before (by doctor id). */
  lastHeal: Record<string, string | null>;
  consensus: boolean;
  /** Killers who are not at the table right now (disconnected): when they have chosen nothing the others' agreement is not held up by them. */
  absent?: string[];
  rng?: Rng;
}
export type CheckResult = 'mafia' | 'clean' | 'police' | 'notpolice';
export interface NightOut {
  /** Who died tonight and of what (public text never says more than "killed"). */
  deaths: Array<{ id: string; cause: 'mafia' | 'serial' }>;
  /** The mafia's agreed victim (null: nobody, or they missed) and whether they missed for lack of agreement. */
  mafiaTarget: string | null; mafiaMiss: boolean;
  saved: string[]; vestSpent: string[];
  checks: Record<string, { target: string; result: CheckResult; kind: 'check' }>;
  silenced: string[];
  /** Cult conversions that will take hold at the start of the next night. */
  convert: string[];
  /** The doctor's valid heal of the night (by doctor id), kept for the "not twice" rule. */
  healed: Record<string, string | null>;
}

const aliveOf = (alive: string[], id: string | null | undefined): id is string => !!id && alive.includes(id);

/** Why a heal is refused (null: fine): the same person twice in a row. Himself is allowed. */
export const healBlocked = (lastHeal: string | null | undefined, target: string): boolean => lastHeal === target;

/** What a Police check shows: Mafia and Don as mafia; the Serial Killer and the Cult Leader only when no Mafia / Don is left; everybody else clean. */
export const policeResult = (target: RoleId, mafiaAlive: boolean): CheckResult => (isKiller(target) || ((target === 'serial' || target === 'cult') && !mafiaAlive) ? 'mafia' : 'clean');
export const donResult = (target: RoleId): CheckResult => (target === 'police' ? 'police' : 'notpolice');

export function resolveNight(i: NightIn): NightOut {
  const rng = i.rng ?? Math.random;
  const { alive, roles, picks } = i;
  const who = (r: RoleId) => alive.filter(id => roles[id] === r);
  const out: NightOut = { deaths: [], mafiaTarget: null, mafiaMiss: false, saved: [], vestSpent: [], checks: {}, silenced: [], convert: [], healed: {} };

  // heal
  const healed = new Set<string>();
  for (const d of who('doctor')) {
    const t = picks[d]?.heal;
    if (aliveOf(alive, t) && !healBlocked(i.lastHeal[d], t)) { healed.add(t); out.healed[d] = t; } else out.healed[d] = null;
  }

  // the mafia's shot
  const killers = alive.filter(id => isKiller(roles[id]!));
  if (killers.length) {
    const voting = killers.filter(id => !(i.absent?.includes(id) && !aliveOf(alive, picks[id]?.kill)));
    const chosen = voting.map(id => picks[id]?.kill).map(t => (aliveOf(alive, t) ? t : null));
    if (i.consensus) {
      const first = chosen[0];
      if (first && chosen.every(t => t === first)) out.mafiaTarget = first;
      else if (chosen.some(t => !!t)) out.mafiaMiss = true;   // somebody tried and they did not agree (or one chose nothing)
    } else {
      const don = who('don')[0];
      const donPick = don && voting.includes(don) ? chosen[voting.indexOf(don)] : null;
      if (donPick) out.mafiaTarget = donPick;
      else {
        const cnt = new Map<string, number>();
        for (const t of chosen) if (t) cnt.set(t, (cnt.get(t) ?? 0) + 1);
        const best = Math.max(0, ...cnt.values());
        const top = [...cnt].filter(([, n]) => n === best && best > 0).map(([t]) => t);
        out.mafiaTarget = pickOne(top, rng);
      }
    }
  }
  // the serial killer's
  const sk = who('serial')[0];
  const skTarget = sk && aliveOf(alive, picks[sk]?.kill) ? picks[sk]!.kill! : null;

  const dead = new Map<string, 'mafia' | 'serial'>();
  const attack = (t: string | null, cause: 'mafia' | 'serial') => {
    if (!t) return;
    if (healed.has(t)) { if (!out.saved.includes(t)) out.saved.push(t); return; }
    if (roles[t] === 'bulletproof' && !i.vestUsed.has(t) && !out.vestSpent.includes(t)) { out.vestSpent.push(t); return; }
    if (!dead.has(t)) dead.set(t, cause);
  };
  attack(out.mafiaTarget, 'mafia');
  attack(skTarget, 'serial');
  out.deaths = [...dead].map(([id, cause]) => ({ id, cause }));

  // silence
  for (const l of who('lady')) { const t = picks[l]?.silence; if (aliveOf(alive, t) && t !== l && !out.silenced.includes(t)) out.silenced.push(t); }

  // checks (against the night's start)
  const mafiaAlive = alive.some(id => isKiller(roles[id]!));
  for (const p of who('police')) {
    const t = picks[p]?.check;
    if (!aliveOf(alive, t) || t === p) continue;
    out.checks[p] = { target: t, result: policeResult(roles[t]!, mafiaAlive), kind: 'check' };
  }
  for (const d of who('don')) {
    const t = picks[d]?.check;
    if (!aliveOf(alive, t) || t === d) continue;
    out.checks[d] = { target: t, result: donResult(roles[t]!), kind: 'check' };
  }

  // cult conversion (the leader must live through the night, the target too)
  const diedTonight = new Set(out.deaths.map(x => x.id));
  for (const c of who('cult')) {
    const t = picks[c]?.convert;
    if (diedTonight.has(c) || !aliveOf(alive, t) || diedTonight.has(t) || !convertible(roles[t]!)) continue;
    if (!out.convert.includes(t)) out.convert.push(t);
  }
  return out;
}

/** What a player may choose tonight: the people he may pick for this action. */
export function validTargets(kind: ActKind, me: string, role: RoleId, alive: string[], roles: Record<string, RoleId>, lastHeal: string | null): string[] {
  let t = alive.filter(id => id !== me);
  if (kind === 'heal') { t = [...alive]; if (lastHeal) t = t.filter(x => x !== lastHeal); }
  else if (kind === 'kill' && (role === 'mafia' || role === 'don')) t = t.filter(id => !isKiller(roles[id]!));
  else if (kind === 'convert') t = t.filter(id => convertible(roles[id]!));
  else if (kind === 'check' && role === 'don') t = t.filter(id => !isKiller(roles[id]!));
  return t;
}

// ── Winning ─────────────────────────────────────────────────────────────────────

export function judge(alive: Array<{ id: string; role: RoleId }>): Winner | null {
  const n = alive.length;
  if (n === 0) return 'draw';
  const cultLeader = alive.some(a => a.role === 'cult');
  if (cultLeader && alive.every(a => ROLES[a.role].team === 'cult')) return 'cult';
  const m = alive.filter(a => isMafiaTeam(a.role)).length;
  if (m > 0 && m >= n - m) return 'mafia';
  const sk = alive.some(a => a.role === 'serial');
  if (sk && n <= 2) return 'serial';
  if (m === 0 && !sk && !cultLeader) return 'citizens';
  return null;
}

/** Everybody on the winning side (alive or not), for the record. */
export function winningIds(w: Winner, roles: Record<string, RoleId>): string[] {
  if (w === 'draw') return [];
  return Object.keys(roles).filter(id => ROLES[roles[id]!].team === w);
}
