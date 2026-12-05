/**
 * დაასწარი სკიტლსებს — the rules, with no screen in them.
 *
 * A seat in the Mafia lobby is about to open and Skittles always gets there first. The player has
 * to take it before he does — and not a moment before it opens. Everything that decides the game
 * lives here so it can be driven with a fake clock in a test: how long the wait is, when a false
 * alarm goes off, who got the seat, how fast Skittles becomes, and what is on each part of the
 * screen. The component only draws a `View` and forwards taps.
 *
 * THE ROUND
 *   wait → (sometimes a false alarm) → go → [the player taps]  → you took the seat, he gets faster
 *                                         → [he is quicker]    → he took it, a life is gone
 *   A tap in `wait` or during the false alarm is a life lost as well: the seat was not open yet.
 *   Three lives. Skittles starts at 720 ms and loses 38 ms for every seat taken, down to 230.
 */

export type Phase = 'idle' | 'wait' | 'fake' | 'go' | 'res' | 'over';
export type Mood = '' | 'shock' | 'win';
/** What the one empty chair in the room looks like. */
export type SlotState = 'wait' | 'open' | 'sk' | 'you';
/** The colour of the big button: grey while waiting, purple when it starts a game. */
export type Tone = '' | 'go' | 'fake' | 'bad' | 'ok' | 'start';

export const LIVES = 3;
export const START_SPEED = 720;
export const MIN_SPEED = 230;
export const SPEED_STEP = 38;
/** How long the outcome stays on screen before the next round (or the end). */
export const PAUSE_MS = 1700;
/** A false alarm is shown this long. */
export const FAKE_MS = 750;

export interface Scene {
  title: string;
  /** While nothing has happened yet. */
  waiting: string;
  /** The moment the seat opens. */
  go: string;
  /** What the button says when it does. */
  button: string;
  /** What the open chair is called: "ადგილი!", "ნაჭერი!"... */
  slot: string;
}

export const SCENES: Scene[] = [
  { title: 'მაფიის ლობი', waiting: 'ოთახი სავსეა. ელოდები, ვინმე გავა თუ არა...', go: 'ერთი გავიდა! 1 მოთამაშე აკლიათ — შედი!', button: 'შესვლა!', slot: 'ადგილი' },
  { title: 'ახალი რაუნდი', waiting: 'ჰოსტი ამბობს: „ერთი მოთამაშე მჭირდება...“', go: 'ჰოსტი: „ვინ შემოდის?!“', button: 'მე ვარ!', slot: 'ადგილი' },
  { title: 'მაფიის როლი', waiting: 'ჰოსტი ფიქრობს, ვის მისცეს მაფიის როლი...', go: 'ჰოსტი: „ვისაც უნდა მაფიობა — ახლა!“', button: 'მე მინდა!', slot: 'როლი' },
  { title: 'სიტყვის რიგი', waiting: 'დღის ფაზაა. ყველა ერთდროულად ლაპარაკობს...', go: 'მიკროფონი გათავისუფლდა!', button: 'ვლაპარაკობ!', slot: 'მიკრო' },
  { title: 'ხაჭაპური', waiting: 'თამაშის მერე სუფრაზე ერთი ნაჭერი რჩება...', go: 'ბოლო ნაჭერი! ახლა!', button: 'ავიღე!', slot: 'ნაჭერი' },
  { title: 'მარშრუტკა', waiting: 'თამაშზე მიდიხარ. მარშრუტკა გაჩერებას უახლოვდება...', go: 'ერთი ადგილი თავისუფალია!', button: 'დავჯექი!', slot: 'სკამი' },
];

/** False alarms: somebody almost leaves. */
export const FAKE = [
  'ვიღაცამ გასვლა დააპირა... არა, დარჩა.',
  'ინტერნეტი გაეთიშა... არა, დაბრუნდა.',
  'ჰოსტი წერს... ჯერ არაფერი.',
  '„მე გავდივარ“ — „ხუმრობ?“ — „კი, ვხუმრობ.“',
];
/** What he says while he waits. */
export const READY = [
  'მე მზად ვარ. შენ?',
  'თითი უკვე ღილაკზე მიდევს.',
  'ახლაც მე შევალ, ნახავ.',
  'შენ ჯერ ფიქრობ, მე უკვე შიგნით ვარ.',
];
/** When he takes the seat. */
export const TAUNT = [
  'ბოდიში, ძმაო, ადგილი ჩემია.',
  'მე ყოველთვის ვასწრებ. ესეა ცხოვრება.',
  'შენ ჯერ ფიქრობდი, მე უკვე შიგნით ვიყავი.',
  'მაფია ვარ თუ მშვიდობიანი — მაინც მე შევედი.',
  'შემდეგ ჯერზე... არა, შემდეგ ჯერზეც მე.',
  'ვაიმე, ისევ მე? აბა რა.',
];
/** When the player beats him. */
export const LOSE = [
  'რა?! როგორ?! ...ლაგი მქონდა.',
  'ეს არ ითვლება, ტელეფონი გამეთიშა.',
  'კარგი, ამჯერად შენ. ნახავ მერე.',
  'ჰოსტი! ეს ჩემი ადგილი იყო!',
  'ხელი გამიცურდა, ფიცი.',
];
/** Pressed before the seat was open. */
export const EARLY = [
  'ნაადრევად! ადგილი ჯერ არ იყო თავისუფალი.',
  'ჯერ ადრე იყო — სკიტლსი უკვე შიგნითაა.',
];

/** The nine people already in the room: initial and colour. The tenth chair is the one that opens. */
export const PEOPLE: ReadonlyArray<readonly [string, string]> = [
  ['ნ', '#ff8fa3'], ['ლ', '#ffd166'], ['ა', '#90e0ef'], ['გ', '#cdb4db'], ['მ', '#b9fbc0'],
  ['დ', '#ffc6a5'], ['ს', '#a0c4ff'], ['თ', '#fdffb6'], ['ე', '#ffadad'],
];

/** How fast Skittles is after the player has taken a seat. */
export function nextSpeed(speed: number): number { return Math.max(MIN_SPEED, speed - SPEED_STEP); }

/** The title earned by a score. */
export function rankOf(score: number): string {
  return score >= 12 ? 'სკიტლსის კოშმარი' : score >= 7 ? 'სწრაფი ხელი' : score >= 3 ? 'ლობის ბინადარი' : 'სკიტლსის მსხვერპლი';
}

/** The text that goes out when somebody shares their result. */
export function shareText(score: number): string {
  return `სკიტლსს ${score}-ჯერ დავასწარი! წოდება: ${rankOf(score)}. შენ შეძლებ?\nvoidmafia.one`;
}

/**
 * How long the wait is, and whether a false alarm interrupts it. The first round never has one —
 * a game that lies to you before you have seen it tell the truth is only confusing.
 */
export function planWait(rng: () => number, score: number): { goAfter: number; fakeAt: number | null } {
  const base = 1300 + rng() * 3000;
  if (score > 0 && rng() < 0.4) return { goAfter: base + 1000, fakeAt: base * 0.5 };
  return { goAfter: base, fakeAt: null };
}

// ── The screen, as data ───────────────────────────────────────────────────────

export interface View {
  phase: Phase;
  sceneTitle: string;
  sceneText: string;
  slot: { state: SlotState; label: string; caption: string };
  /** "10/10" until the seat opens, then "9/10". */
  count: string;
  bubble: string;
  mood: Mood;
  /** Bumped every time the mood is set, so the same mood can play again. */
  moodTick: number;
  button: { tone: Tone; text: string };
  result: string;
  score: number;
  best: number;
  lives: number;
  speed: number;
  over: { title: string; rank: string; text: string } | null;
}

const SLOT: Record<SlotState, (scene: Scene) => { label: string; caption: string }> = {
  wait: () => ({ label: '?', caption: 'დაკავებული' }),
  open: s => ({ label: '+', caption: `${s.slot}!` }),
  sk: () => ({ label: 'სკ', caption: 'სკიტლსი' }),
  you: () => ({ label: 'შენ', caption: 'შენ!' }),
};

/** What the screen shows before anything has been tapped. */
export function initialView(best: number): View {
  const scene = SCENES[0]!;
  return {
    phase: 'idle',
    sceneTitle: 'მაფიის ლობი',
    sceneText: 'მაფიაში ერთი ადგილი თავისუფლდება — და სკიტლსი ყოველთვის პირველი შედის. ამჯერად შენ უნდა მოასწრო.',
    slot: { state: 'wait', ...SLOT.wait(scene) },
    count: '10/10',
    bubble: 'შენ? ჩემზე სწრაფად? ხა.',
    mood: '', moodTick: 0,
    button: { tone: 'start', text: 'დაწყება' },
    result: '',
    score: 0, best, lives: LIVES, speed: START_SPEED,
    over: null,
  };
}

// ── The game ──────────────────────────────────────────────────────────────────

export interface Clock {
  /** Milliseconds, from any fixed starting point. */
  now(): number;
  /** Run `fn` after `ms`; the returned function cancels it. */
  after(ms: number, fn: () => void): () => void;
}

export interface Env {
  rng(): number;
  clock: Clock;
  /** The best score on this device. */
  loadBest(): number;
  saveBest(score: number): void;
}

/** Things that happened, for sound and vibration — the engine does not know about either. */
export type GameEvent = 'start' | 'open' | 'fake' | 'won' | 'grabbed' | 'early' | 'over';

export class SkittlesEngine {
  private v: View;
  private scene: Scene = SCENES[0]!;
  private cancels: Array<() => void> = [];
  private openedAt = 0;
  /** What to do when the screen comes back after being hidden mid-game. */
  private parked: 'round' | 'next' | null = null;
  private disposed = false;

  constructor(
    private readonly env: Env,
    private readonly onChange: (view: View) => void,
    private readonly onEvent: (event: GameEvent) => void = () => {},
  ) {
    this.v = initialView(env.loadBest());
  }

  get view(): View { return this.v; }

  /** The one button: starts the game, takes the seat — or jumps the gun. */
  tap(): void {
    if (this.disposed || this.parked) return;
    const phase = this.v.phase;
    if (phase === 'idle' || phase === 'over') { this.start(); return; }
    if (phase === 'wait' || phase === 'fake') { this.early(); return; }
    if (phase === 'go') this.take();
  }

  /** The screen was hidden. Nobody loses a life to a game they cannot see. */
  suspend(): void {
    if (this.disposed || this.parked) return;
    const phase = this.v.phase;
    if (phase === 'wait' || phase === 'fake' || phase === 'go') { this.clear(); this.parked = 'round'; }
    else if (phase === 'res') { this.clear(); this.parked = 'next'; }
  }

  /** The screen is back: the interrupted round starts over, or the pause carries on. */
  resume(): void {
    if (this.disposed || !this.parked) return;
    const how = this.parked;
    this.parked = null;
    if (how === 'next') this.afterOutcome(); else this.round();
  }

  dispose(): void { this.disposed = true; this.clear(); }

  // ── internals ───────────────────────────────────────────────────────────────

  private clear(): void { this.cancels.forEach(c => c()); this.cancels = []; }
  private later(ms: number, fn: () => void): void { this.cancels.push(this.env.clock.after(ms, () => { if (!this.disposed) fn(); })); }
  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.env.rng() * list.length)]!; }

  private set(patch: Partial<View>): void {
    this.v = { ...this.v, ...patch };
    this.onChange(this.v);
  }
  private setSlot(state: SlotState): Pick<View, 'slot' | 'count'> {
    return { slot: { state, ...SLOT[state](this.scene) }, count: state === 'open' ? '9/10' : '10/10' };
  }
  private setMood(mood: Mood): Pick<View, 'mood' | 'moodTick'> { return { mood, moodTick: this.v.moodTick + 1 }; }

  private start(): void {
    this.clear();
    this.parked = null;
    this.onEvent('start');
    this.v = { ...this.v, score: 0, lives: LIVES, speed: START_SPEED, over: null, result: '' };
    this.round();
  }

  private round(): void {
    this.scene = this.pick(SCENES);
    const plan = planWait(() => this.env.rng(), this.v.score);
    this.set({
      phase: 'wait', sceneTitle: this.scene.title, sceneText: this.scene.waiting,
      button: { tone: '', text: 'მოიცადე...' }, bubble: this.pick(READY), result: '', over: null,
      ...this.setSlot('wait'), ...this.setMood(''),
    });
    if (plan.fakeAt !== null) {
      this.later(plan.fakeAt, () => {
        this.onEvent('fake');
        this.set({ phase: 'fake', sceneText: this.pick(FAKE), button: { tone: 'fake', text: 'ჯერ არა...' } });
        this.later(FAKE_MS, () => {
          if (this.v.phase === 'fake') this.set({ phase: 'wait', sceneText: this.scene.waiting, button: { tone: '', text: 'მოიცადე...' } });
        });
      });
    }
    this.later(plan.goAfter, () => this.open());
  }

  /** The seat opens. Skittles reaches for it. */
  private open(): void {
    this.openedAt = this.env.clock.now();
    this.onEvent('open');
    this.set({ phase: 'go', sceneText: this.scene.go, button: { tone: 'go', text: this.scene.button }, ...this.setSlot('open') });
    this.later(this.v.speed, () => this.grabbed());
  }

  private grabbed(): void {
    if (this.v.phase !== 'go') return;
    this.onEvent('grabbed');
    this.lose({
      bubble: this.pick(TAUNT), button: { tone: 'bad', text: 'დაგასწრო...' },
      result: `სკიტლსი შევიდა ${this.v.speed} მწ-ში. შენ ვერ მოასწარი.`,
    });
  }

  private early(): void {
    this.clear();
    this.onEvent('early');
    this.lose({ bubble: 'ხა-ხა! ადრე დააჭირე.', button: { tone: 'bad', text: 'ნაადრევად!' }, result: this.pick(EARLY) });
  }

  /** A life gone, and Skittles in the chair. */
  private lose(patch: Pick<View, 'bubble' | 'button' | 'result'>): void {
    this.set({ phase: 'res', lives: this.v.lives - 1, ...patch, ...this.setSlot('sk'), ...this.setMood('win') });
    this.afterOutcome();
  }

  /** The player got there first. */
  private take(): void {
    this.clear();
    const ms = Math.round(this.env.clock.now() - this.openedAt);
    const score = this.v.score + 1;
    const best = Math.max(this.v.best, score);
    if (best > this.v.best) this.env.saveBest(best);
    // The result line reports the speed he had this round; the next round he is quicker.
    const speed = this.v.speed;
    this.onEvent('won');
    this.set({
      phase: 'res', score, best, speed: nextSpeed(speed), bubble: this.pick(LOSE), button: { tone: 'ok', text: 'დაასწარი!' },
      result: `შენ: ${ms} მწ · სკიტლსი: ${speed} მწ`,
      ...this.setSlot('you'), ...this.setMood('shock'),
    });
    this.afterOutcome();
  }

  private afterOutcome(): void {
    this.later(PAUSE_MS, () => { if (this.v.lives <= 0) this.over(); else this.round(); });
  }

  private over(): void {
    const score = this.v.score;
    this.onEvent('over');
    this.set({
      phase: 'over', button: { tone: 'start', text: 'თავიდან' },
      over: {
        title: score ? `სკიტლსს ${score}-ჯერ დაასწარი` : 'სკიტლსმა ყველაფერი დაგასწრო',
        rank: `წოდება: ${rankOf(score)}`,
        text: score >= 7 ? 'სკიტლსი ამბობს, რომ ლაგი ჰქონდა. ნუ დაუჯერებ.' : 'სკიტლსი უკვე შემდეგ ლობში ზის და შენ გელოდება.',
      },
    });
  }
}
