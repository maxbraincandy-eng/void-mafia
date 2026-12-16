/**
 * ბუნკერი — the rules, with no sockets and no clock: the capacity, the elimination schedule, the cards and the special
 * cards, and how a vote is counted (ties, immunity, double votes). bnkService.ts is the table that uses them.
 *
 * Ending guarantee: the game ends when exactly `capacity(n)` players are alive. A round that cannot fill its quota (a tie that
 * stays a tie, a cancelled vote) hands the missing eliminations to the next round, capped per round (1 for four or five
 * players); after the last planned round, EXTRA rounds (one more card and one more vote each) go on until it is done.
 * After EXTRA_MAX extra rounds a tie is settled by a random pick among the tied, so the loop always ends.
 */
import cardData from '../data/bunkerCards.json' with { type: 'json' };
import scenarioData from '../data/bunkerScenarios.json' with { type: 'json' };

export const ENGINE = 1;
export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
/** After this many extra tie-break rounds a tie is settled by a random pick among the tied. */
export const EXTRA_MAX = 3;
export const fastMode = (): boolean => process.env.BNK_TEST_FAST === '1';

export type Cat = 'prof' | 'bio' | 'health' | 'hobby' | 'phobia' | 'bag' | 'fact';
export const CATS: Cat[] = ['prof', 'bio', 'health', 'hobby', 'phobia', 'bag', 'fact'];
export interface Card { cat: Cat; text: string }

// ── Capacity, rounds, eliminations ──────────────────────────────────────────────

export const capacity = (n: number): number => Math.floor(n / 2);
export const defaultRounds = (n: number): number => (n <= 5 ? 3 : n <= 8 ? 4 : 5);
/** The most that may leave in one round: one for four or five players, three otherwise. */
export const maxPerRound = (n: number): number => (n <= 5 ? 1 : 3);
/** How many planned rounds are possible for n players (the host may pick any of them). */
export function roundsRange(n: number): { min: number; max: number } {
  const t = n - capacity(n);
  return { min: Math.max(2, Math.ceil(t / maxPerRound(n))), max: Math.min(8, t + 1) };
}
export function cleanRounds(n: number, v: unknown): number {
  const { min, max } = roundsRange(n);
  const r = Number(v);
  return Number.isFinite(r) ? Math.max(min, Math.min(max, Math.floor(r))) : defaultRounds(n);
}

/**
 * The planned eliminations per round: they add up to n − capacity, none is negative, none is above maxPerRound, and the
 * extra ones go to the LAST rounds, so the first round is the one that may have none (small groups).
 */
export function eliminationSchedule(n: number, rounds: number = defaultRounds(n)): number[] {
  const t = n - capacity(n);
  const r = cleanRounds(n, rounds);
  const base = Math.floor(t / r), extra = t % r;
  return Array.from({ length: r }, (_, i) => base + (i >= r - extra ? 1 : 0));
}

/**
 * This round's quota: the plan plus what earlier rounds failed to do, never more than maxPerRound or than is still needed.
 * `round` is 1-based; a round past the plan is an extra tie-break round.
 */
export function roundQuota(n: number, schedule: number[], round: number, alive: number, eliminatedSoFar: number): number {
  const need = Math.max(0, alive - capacity(n));
  const planned = schedule.slice(0, round).reduce((a, b) => a + b, 0);
  const owed = Math.max(0, planned - eliminatedSoFar);
  return Math.min(need, maxPerRound(n), owed);
}

// ── Votes ───────────────────────────────────────────────────────────────────────

export interface VoteInput {
  /** voter -> target. */
  votes: Record<string, string>;
  /** Voters whose vote counts twice. */
  double?: Set<string>;
  /** Voters whose vote counts for nothing. */
  veto?: Set<string>;
  /** Targets nobody can vote against this round. */
  immune?: Set<string>;
}
export function tally(v: VoteInput): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [from, to] of Object.entries(v.votes)) {
    if (v.veto?.has(from) || v.immune?.has(to)) continue;
    counts[to] = (counts[to] ?? 0) + (v.double?.has(from) ? 2 : 1);
  }
  return counts;
}

export interface Resolution {
  /** Out for sure. */
  out: string[];
  /** A tie for the last slots: these compete for `tieSlots` places. Empty when there is none. */
  tied: string[];
  tieSlots: number;
  /** Slots nobody could be chosen for (not enough people with a vote). */
  shortfall: number;
}
/** Who leaves for `slots` places: the most votes first; a tie at the edge is returned, not decided. Only people with a vote can go. */
export function resolveVote(counts: Record<string, number>, slots: number): Resolution {
  const ranked = Object.entries(counts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  const out: string[] = [];
  let i = 0;
  while (out.length < slots && i < ranked.length) {
    const c = ranked[i]![1];
    const group = ranked.filter(([, k]) => k === c).map(([id]) => id);
    if (out.length + group.length <= slots) { out.push(...group); i += group.length; }
    else return { out, tied: group, tieSlots: slots - out.length, shortfall: 0 };
  }
  return { out, tied: [], tieSlots: 0, shortfall: slots - out.length };
}

/** The last resort of a tie that will not end: a random pick among the tied. */
export function pickRandom<T>(xs: T[], k: number, rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, k);
}

// ── Cards ───────────────────────────────────────────────────────────────────────

const POOLS = cardData as unknown as Record<Cat, string[]>;
export const poolSize = (cat: Cat): number => POOLS[cat].length;
/** A profession's working-life limits: the youngest age it can be held at, and the age it is no longer practised at (physical ones). */
const PROF_AGE: Record<string, { min?: number; max?: number }> = {
  'ქირურგი': { min: 30 }, 'ფარმაცევტი': { min: 24 }, 'ფსიქოლოგი': { min: 25 }, 'ვეტერინარი': { min: 25 }, 'იურისტი': { min: 24 },
  'ბიოლოგი': { min: 24 }, 'ქიმიკოსი': { min: 24 }, 'ინჟინერ-მექანიკოსი': { min: 24 }, 'აგრონომი': { min: 23 }, 'მასწავლებელი': { min: 22 },
  'მედდა': { min: 21 }, 'ბუღალტერი': { min: 21 }, 'მეღვინე': { min: 22 },
  'ფეხბურთელი': { max: 38 }, 'მოცეკვავე': { max: 55 }, 'მეხანძრე': { max: 55 }, 'ჯარისკაცი': { max: 50 }, 'პოლიციელი': { max: 60 },
  'მშენებელი': { max: 65 }, 'მჭედელი': { max: 68 },
};
/** Facts that need an age. */
const FACT_MIN_AGE: Record<string, number> = { 'ორი წელი მეზღვაურად': 21, 'სახლი საკუთარი ხელით ააშენა': 25, 'ოდესღაც ლატარიაში': 21, 'ადრე ციხეში იჯდა': 21, 'ქორწილებში თამადად': 22 };
export const MAX_EXPERIENCE = 45;
export const ADULT_AGE = 18;

/** [side A, side B]: two cards of one hand may not hold a phrase of each side. Matching is by substring of the card text. */
const INCOMPATIBLE: Array<[string[], string[]]> = [
  // body vs work
  [['ერთ თვალზე ბრმა', 'ხშირად ეკარგება გონება', 'ეპილეფსია', 'დაუძლურებულია', 'მხედველობა სუსტი'], ['მძღოლი', 'ტრაქტორისტი', 'ქირურგი', 'მეხანძრე', 'პოლიციელი', 'ჯარისკაცი']],
  [['ხელის ტრემორი'], ['ქირურგი', 'მკერავი', 'მჭედელი', 'მეღვინე']],
  [['ფეხი ახლახან გადაიტეხა', 'პროთეზია', 'გულის უკმარისობა', 'დაუძლურებულია', 'ძვლები მყიფე', 'ხერხემლის ქრონიკული', 'ჭარბი წონა', 'ანემია', 'ასთმა'],
    ['ფეხბურთელი', 'მოცეკვავე', 'მეხანძრე', 'ჯარისკაცი', 'მშენებელი', 'ალპინიზმი', 'მძიმე ატლეტიკა', 'ჯიუ-ჯიცუ', 'სანადირო ლაშქრობები', 'მოგზაურობა ფეხით', 'ფეხით ერთ დღეში 50']],
  [['ფეხი ახლახან გადაიტეხა', 'პროთეზია', 'დაუძლურებულია', 'გულის უკმარისობა', 'ძვლები მყიფე', 'ხერხემლის ქრონიკული'], ['ცეკვა', 'ცხენებით სიარული', 'ველოსიპედით', 'სრულიად ჯანმრთელი']],
  [['ტუბერკულოზი'], ['მზარეული', 'მედდა', 'ქირურგი', 'ფარმაცევტი', 'მასწავლებელი', 'ვეტერინარი']],
  [['სმენა დაქვეითებული'], ['მუსიკოსი', 'მუსიკალური სმენა']],
  [['დაუძლურებულია', 'იმუნიტეტი ძალიან სუსტი', 'სწრაფად იღლება', 'ანემია'], ['ორი დღე უძილოდ', 'ფეხით ერთ დღეში 50', 'ფეხბურთელი', 'მეხანძრე']],
  [['ორსულადაა'], ['ფეხბურთელი', 'მეხანძრე', 'ჯარისკაცი', 'ალპინიზმი', 'მძიმე ატლეტიკა', 'ჯიუ-ჯიცუ', 'ცხენებით სიარული', 'ფეხით ერთ დღეში 50', 'ტუბერკულოზი', 'ფეხი ახლახან გადაიტეხა']],
  [['პატარა ბავშვი ახლავს'], ['ალპინიზმი', 'ფეხით ერთ დღეში 50']],
  [['სრულიად ჯანმრთელი', 'საუკეთესო ფიზიკური მდგომარეობა', 'ატლეტური ფორმით'], ['ხშირად ეკარგება', 'დაუძლურებულია']],
  [['ფსიქოლოგიურად ძალიან მტკიცეა', 'ვერაფერი აშინებს'], ['შფოთვითი აშლილობა', 'დეპრესია', 'კლოსტროფობია', 'სიბნელის შიში', 'ობობების შიში', 'სიმაღლის შიში', 'ბრბოს შიში', 'მარტო დარჩენის შიში', 'ჩრდილების შიში', 'გველების შიში']],
  [['არავითარი შიში არ აქვს'], ['შფოთვითი აშლილობა', 'პანიკის შეტევები']],
  // fears vs work, hobbies, facts
  [['სისხლის დანახვაზე'], ['ქირურგი', 'მედდა', 'ვეტერინარი', 'მეხანძრე', 'პირველადი დახმარების ყველა წესი']],
  [['ინექციების შიში'], ['მედდა', 'ქირურგი', 'ვეტერინარი']],
  [['სიმაღლის შიში'], ['ალპინიზმი', 'მშენებელი', 'სანადირო ლაშქრობები']],
  [['წყლის სიღრმის შიში', 'ზღვის შიში'], ['მეთევზე', 'ორი წელი მეზღვაურად']],
  [['ცეცხლის შიში'], ['მეხანძრე', 'მჭედელი', 'მზარეული', 'ცეცხლს ნოტიო', 'გაზქურა და ბალონი']],
  [['დიდი ცხოველების შიში', 'ძაღლების შიში'], ['ვეტერინარი', 'ფერმერი', 'ცხენებით სიარული', 'ლეკვი']],
  [['ხალხის წინაშე გამოსვლის შიში', 'ბრბოს შიში'], ['მასწავლებელი', 'მსახიობი', 'ბლოგერი', 'ტურისტული გიდი', 'სტენდაპ კომედია', 'ქორწილებში თამადად', 'მოლაპარაკეა', 'მოცეკვავე']],
  [['ხმაურის შიში'], ['მუსიკოსი', 'ძალიან ხმამაღლა იცინის', 'ხვრინავს']],
  [['სარკეების შიში'], ['სარკე და საპარსი', 'სტილისტი', 'მოცეკვავე']],
  [['სამზარეულოს დანების შიში'], ['მზარეული', 'სანადირო დანა', 'სამზარეულოს ექსპერიმენტები']],
  [['კლოუნების შიში'], ['ცირკში მუშაობდა']],
  [['ტყეში გზის აბნევის შიში'], ['ტყეში საჭმელ მცენარეებს', 'სანადირო ლაშქრობები', 'ტყეში დაიკარგა']],
  [['ობობების შიში', 'ჭიების შიში', 'მღრღნელების შიში', 'გველების შიში'], ['ბიოლოგი']],
  [['ლიფტის შიში', 'კლოსტროფობია'], ['მეშახტე']],
  [['სიბნელის შიში', 'ღამით სიარულის შიში'], ['ვარსკვლავების თვალიერება', 'ვარსკვლავური რუკა']],
  [['მარტო დარჩენის შიში'], ['მეფუტკრე']],
  [['ცუდი მზარეულია'], ['მზარეული']],
];

export interface Bio { age: number; female: boolean }
/** Age and sex from a "bio" card ("ქალი, 28 წლის, …"); null when it does not parse. */
export function parseBio(text: string): Bio | null {
  const m = /^(ქალი|მამაკაცი), (\d+) წლის/.exec(text);
  return m ? { age: Number(m[2]), female: m[1] === 'ქალი' } : null;
}
const profBase = (text: string): string => text.split(' · ')[0]!;
/** The years of experience the profession card claims (0 for a beginner), null when it is not a profession card. */
export function profYears(text: string): number | null {
  if (!text.includes(' · ')) return null;
  const m = /(\d+) წლის გამოცდილება/.exec(text);
  return m ? Number(m[1]) : 0;
}
/** The most years of experience this profession allows at this age: work starts at 18 (or a few years before the profession's minimum age), and never more than MAX_EXPERIENCE. */
export function maxExperience(base: string, age: number): number {
  const start = Math.max(ADULT_AGE, (PROF_AGE[base]?.min ?? 0) - 3);
  return Math.max(0, Math.min(MAX_EXPERIENCE, age - start));
}
const profText = (base: string, years: number): string => `${base} · ${years >= 1 ? `${years} წლის გამოცდილება` : 'დამწყები, გამოცდილების გარეშე'}`;

/** Can a person of this age hold this profession? */
function profAgeOk(base: string, age: number): boolean {
  const r = PROF_AGE[base];
  return !r || ((r.min === undefined || age >= r.min) && (r.max === undefined || age <= r.max));
}

/** Is this hand free of contradictions (years against age, profession against age, the incompatibility table, age-bound facts)? */
export function handConsistent(cards: Card[]): boolean {
  const bio = parseBio(cards[CATS.indexOf('bio')]?.text ?? '');
  const prof = cards[CATS.indexOf('prof')]?.text;
  if (bio) {
    if (bio.age < ADULT_AGE || bio.age > 70) return false;
    if (prof) {
      const y = profYears(prof);
      if (!profAgeOk(profBase(prof), bio.age) || (y !== null && y > maxExperience(profBase(prof), bio.age))) return false;
    }
    for (const c of cards) for (const [k, min] of Object.entries(FACT_MIN_AGE)) if (c.text.includes(k) && bio.age < min) return false;
    if (bio.female === false && cards.some(c => c.text.includes('ორსულადაა'))) return false;
  }
  const texts = cards.map(c => c.text);
  return !INCOMPATIBLE.some(([A, B]) => texts.some((t, i) => A.some(a => t.includes(a)) && texts.some((u, j) => j !== i && B.some(b => u.includes(b)))));
}
/** Clamp the profession's years to what the age allows (used after cards change hands). Returns true when it changed. */
export function fixYears(cards: Card[]): boolean {
  const bio = parseBio(cards[CATS.indexOf('bio')]?.text ?? '');
  const pi = CATS.indexOf('prof'), prof = cards[pi];
  if (!bio || !prof) return false;
  const y = profYears(prof.text);
  if (y === null) return false;
  const cap = maxExperience(profBase(prof.text), bio.age);
  if (y <= cap) return false;
  cards[pi] = { cat: 'prof', text: profText(profBase(prof.text), cap) };
  return true;
}

function drawRaw(cat: Cat, rnd: () => number, not?: string[]): Card {
  const pool = POOLS[cat].filter(t => !not?.some(n => n.startsWith(t)));
  const list = pool.length ? pool : POOLS[cat];
  return { cat, text: list[Math.floor(rnd() * list.length)]! };
}
/** Experience is fitted to the age once the person is known (see fitExperience). */
export function drawCard(cat: Cat, rnd: () => number, not?: string[]): Card {
  const c = drawRaw(cat, rnd, not);
  return cat === 'prof' ? { cat, text: profText(c.text, 1 + Math.floor(rnd() * 30)) } : c;
}
/** Set the profession's experience: random within [1, maxExperience(age)]; a beginner when there is no room for a year. */
function fitExperience(cards: Card[], rnd: () => number): void {
  const pi = CATS.indexOf('prof');
  const bio = parseBio(cards[CATS.indexOf('bio')]!.text);
  const base = profBase(cards[pi]!.text);
  const cap = bio ? maxExperience(base, bio.age) : MAX_EXPERIENCE;
  cards[pi] = { cat: 'prof', text: profText(base, cap < 1 ? 0 : 1 + Math.floor(rnd() * cap)) };
}
/**
 * A hand: seven different cards, one of each kind, that make sense together (the age fits the profession and its experience,
 * nothing contradicts in the incompatibility table). Re-rolled until consistent.
 */
export function dealCards(rnd: () => number): Card[] {
  let cards: Card[] = [];
  for (let t = 0; t < 400; t++) {
    cards = CATS.map(c => drawRaw(c, rnd));
    fitExperience(cards, rnd);
    if (handConsistent(cards)) return cards;
  }
  return cards;
}
/**
 * New cards for some places of a hand (a swapped card, a fresh start), chosen so the whole hand stays consistent. Mutates `cards`.
 * `idxs` are indexes into CATS; the old texts are not drawn again.
 */
export function redrawCards(cards: Card[], idxs: number[], rnd: () => number): void {
  const old = cards.slice();
  for (let t = 0; t < 400; t++) {
    for (const i of idxs) cards[i] = drawRaw(CATS[i]!, rnd, [old[i]!.text]);
    // a new profession gets its years for this age; a new age re-fits the years the profession already had
    if (idxs.includes(CATS.indexOf('prof'))) fitExperience(cards, rnd);
    else if (idxs.includes(CATS.indexOf('bio'))) fixYears(cards);
    if (handConsistent(cards)) return;
  }
  fixYears(cards);
}

// ── Special cards ───────────────────────────────────────────────────────────────

export type SpecialKind = 'swap_card' | 'force_reveal' | 'random_reveal' | 'immunity' | 'swap_health' | 'double_vote' | 'cancel_vote' | 'veto' | 'peek' | 'fresh_start' | 'exchange';
export const SPECIAL_KINDS: SpecialKind[] = ['swap_card', 'force_reveal', 'random_reveal', 'immunity', 'swap_health', 'double_vote', 'cancel_vote', 'veto', 'peek', 'fresh_start', 'exchange'];
/** What a special card needs when it is used. */
export const SPECIAL_NEEDS: Record<SpecialKind, { target?: boolean; cat?: 'mine' | 'theirs' | 'target-theirs' }> = {
  swap_card: { cat: 'mine' }, force_reveal: { target: true, cat: 'theirs' }, random_reveal: { target: true }, immunity: {}, swap_health: { target: true },
  double_vote: {}, cancel_vote: {}, veto: { target: true }, peek: { target: true, cat: 'theirs' }, fresh_start: {}, exchange: { target: true, cat: 'mine' },
};

export function dealSpecial(rnd: () => number): SpecialKind { return SPECIAL_KINDS[Math.floor(rnd() * SPECIAL_KINDS.length)]!; }

// ── The AI's two answers (strict JSON) and the local fallbacks ──────────────────

export interface Scenario {
  title: string; description: string; outside: string; years: number;
  bunker: { size: string; supplies: string; facilities: string[]; problem: string };
}
export const SCENARIOS = scenarioData as unknown as Scenario[];

const str = (v: unknown, min: number, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length >= min && s.length <= max ? s : null;
};
const georgian = (s: string): boolean => {
  const letters = s.replace(/[^\p{L}]/gu, '');
  return letters.length > 0 && (s.match(/[Ⴀ-ჿ]/g) ?? []).length / letters.length >= 0.5;
};
const jsonOf = (raw: string): unknown => {
  try { return JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); } catch { return undefined; }
};

/** The setup reply -> a scenario, or null when it is not strict, complete, Georgian JSON. */
export function parseScenario(raw: string): Scenario | null {
  const v = jsonOf(raw) as any;
  if (!v || typeof v !== 'object') return null;
  const c = v.catastrophe, b = v.bunker;
  if (!c || typeof c !== 'object' || !b || typeof b !== 'object') return null;
  const title = str(c.title, 3, 70), description = str(c.description, 120, 900), outside = str(c.outside, 30, 500);
  const years = Number(v.years);
  const size = str(b.size, 3, 120), supplies = str(b.supplies, 5, 260), problem = str(b.problem, 5, 260);
  const facilities: unknown = b.facilities;
  if (!title || !description || !outside || !size || !supplies || !problem) return null;
  if (!Number.isInteger(years) || years < 1 || years > 5) return null;
  if (!Array.isArray(facilities) || facilities.length < 2 || facilities.length > 3) return null;
  const fac = facilities.map(f => str(f, 3, 140));
  if (fac.some(f => !f)) return null;
  if (![title, description, outside, size, supplies, problem].every(georgian)) return null;
  const sentences = description.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
  if (sentences < 3 || sentences > 5) return null;
  return { title, description, outside, years, bunker: { size, supplies, facilities: fac as string[], problem } };
}

export type Verdict = 'survived' | 'partly' | 'failed';
export interface Epilogue { epilogue: string; verdict: Verdict; lines: Record<string, string> }
export const VERDICT_WORD: Record<Verdict, string> = { survived: 'გადარჩნენ', partly: 'ნაწილობრივ გადარჩნენ', failed: 'ვერ გადარჩნენ' };

/** The epilogue reply -> epilogue + verdict + a line per eliminated player (by name, all of them required), or null. */
export function parseEpilogue(raw: string, eliminatedNames: string[]): Epilogue | null {
  const v = jsonOf(raw) as any;
  if (!v || typeof v !== 'object') return null;
  const epilogue = str(v.epilogue, 150, 2200);
  if (!epilogue || !georgian(epilogue)) return null;
  const sentences = epilogue.split(/[.!?…]+\s*/).filter(x => x.trim().length > 2).length;
  if (sentences < 5 || sentences > 12) return null;
  const word = typeof v.verdict === 'string' ? v.verdict.trim() : '';
  const verdict = (Object.keys(VERDICT_WORD) as Verdict[]).find(k => VERDICT_WORD[k] === word);
  if (!verdict) return null;
  const lines: Record<string, string> = {};
  const given: unknown = v.eliminated;
  if (eliminatedNames.length > 0) {
    if (!given || typeof given !== 'object' || Array.isArray(given)) return null;
    for (const name of eliminatedNames) {
      const l = str((given as Record<string, unknown>)[name], 5, 220);
      if (!l) return null;
      lines[name] = l;
    }
  }
  return { epilogue, verdict, lines };
}

// ── The rule-based fallback epilogue ────────────────────────────────────────────

const sick = (t: string): boolean => /დიაბეტი|უკმარისობა|ეპილეფსია|ტუბერკულოზი|იმუნიტეტი ძალიან სუსტი|თირკმლის|დაუძლურებული|გენეტიკური|ანემია|ფსიქიკური|ასთმა|წყლული/.test(t);
const medic = (t: string): boolean => /ქირურგი|მედდა|ფარმაცევტი|ვეტერინარი/.test(t);
const food = (t: string): boolean => /ფერმერი|აგრონომი|მზარეული|მეთევზე|მეფუტკრე/.test(t);
const fixer = (t: string): boolean => /ელექტრიკოსი|სანტექნიკოსი|ინჟინერ|დურგალი|მშენებელი|მჭედელი|ტრაქტორისტი/.test(t);
const noKids = (t: string): boolean => /შვილების გაჩენა (აღარ )?არ?\s?შეუძლია|შვილების გაჩენა აღარ შეუძლია|შვილების გაჩენა არ შეუძლია/.test(t);
const ageOf = (t: string): number => Number(/(\d+) წლის/.exec(t)?.[1] ?? 30);
const female = (t: string): boolean => t.startsWith('ქალი');

export interface SurvivorFacts { name: string; cards: Record<Cat, string> }
export function ruleVerdict(survivors: SurvivorFacts[]): { verdict: Verdict; reasons: string[]; score: number } {
  const hasMedic = survivors.some(s => medic(s.cards.prof)), hasFood = survivors.some(s => food(s.cards.prof)), hasFixer = survivors.some(s => fixer(s.cards.prof));
  const sickN = survivors.filter(s => sick(s.cards.health)).length;
  const canKids = survivors.some(s => female(s.cards.bio) && !noKids(s.cards.bio) && ageOf(s.cards.bio) <= 42) && survivors.some(s => !female(s.cards.bio) && !noKids(s.cards.bio));
  const reasons: string[] = [];
  let score = 0;
  if (hasMedic) score++; else if (sickN > 0) { score--; reasons.push('noMedicSick'); }
  if (hasFood) score++; else { score--; reasons.push('noFood'); }
  if (hasFixer) score++; else reasons.push('noFixer');
  if (canKids) score++; else { score -= 2; reasons.push('noKids'); }
  if (sickN * 2 > survivors.length) { score--; reasons.push('manySick'); }
  const verdict: Verdict = score >= 2 ? 'survived' : score >= 0 ? 'partly' : 'failed';
  return { verdict, reasons, score };
}
