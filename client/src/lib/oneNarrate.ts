/**
 * აზაზელი — the optional spoken narration ("ღამე ჩამოწვა…"). The browser's own speechSynthesis:
 *  - the voice: ka-GE first, then any `ka`; a Russian or English voice ONLY if this phone's owner switched "ნებისმიერი ხმა" on,
 *    otherwise nothing is said (one quiet notice: "ამ მოწყობილობას ქართული ხმა არ აქვს") — the same words are on the screen anyway;
 *  - voices load a moment after the page (Chrome fires `voiceschanged`), so they are awaited and re-read;
 *  - iOS speaks only after a gesture: `armNarrationUnlock()` speaks one silent word on the first tap;
 *  - lines wait for each other (a queue: never two voices over each other) and a phase change cancels what is left;
 *  - slow and low, for the creepy tone (rate ~0.85, pitch ~0.8).
 * The pure parts (pickVoice, NarrationQueue) are tested in oneNarrate.test.ts; actual speech cannot be heard headlessly.
 */

export interface VoiceLike { lang: string; name?: string; localService?: boolean }
export type VoiceKind = 'ka' | 'ru' | 'en';
export interface VoiceChoice<V extends VoiceLike> { voice: V; kind: VoiceKind }

const norm = (l: string | undefined): string => (l ?? '').toLowerCase().replace('_', '-');
/** Best first within a tier: an installed (local) voice beats a network one, which may be slow to start. */
const best = <V extends VoiceLike>(list: V[]): V | undefined => list.find(v => v.localService) ?? list[0];

/**
 * The voice to speak with. ka-GE, then any ka; then — only when `anyVoice` — a Russian one, then an English one; else null.
 * (Russian before English: Georgian names and words are read much closer by a Slavic voice.)
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], anyVoice: boolean): VoiceChoice<V> | null {
  const by = (pred: (l: string) => boolean): V[] => voices.filter(v => pred(norm(v.lang)));
  const exact = best(by(l => l === 'ka-ge')); if (exact) return { voice: exact, kind: 'ka' };
  const ka = best(by(l => l === 'ka' || l.startsWith('ka-'))); if (ka) return { voice: ka, kind: 'ka' };
  if (!anyVoice) return null;
  const ru = best(by(l => l === 'ru' || l.startsWith('ru-'))); if (ru) return { voice: ru, kind: 'ru' };
  const en = best(by(l => l === 'en' || l.startsWith('en-'))); if (en) return { voice: en, kind: 'en' };
  return null;
}

/**
 * Lines spoken one after another. `speak(text, done)` must call `done` when the line ends (or fails); `stop` cancels the
 * line being spoken. A slow phone must never fall minutes behind the game, so only the last `max` waiting lines are kept.
 */
export class NarrationQueue {
  private waiting: string[] = [];
  private busy = false;
  private gen = 0;
  constructor(private speak: (text: string, done: () => void) => void, private stop: () => void, private max = 3) {}
  /** Add a line after the ones already waiting. */
  push(text: string): void {
    const t = text.trim();
    if (!t) return;
    this.waiting.push(t);
    while (this.waiting.length > this.max) this.waiting.shift();
    this.pump();
  }
  /** Drop everything (a phase changed): what is being said is cut off, what waits is forgotten. */
  clear(): void {
    this.gen++;
    this.waiting = [];
    if (this.busy) { this.busy = false; try { this.stop(); } catch { /* nothing to stop */ } }
  }
  /** Cut off everything and say these, in this order. */
  replace(lines: string[]): void { this.clear(); lines.forEach(l => this.push(l)); }
  get pending(): number { return this.waiting.length + (this.busy ? 1 : 0); }
  private pump(): void {
    if (this.busy) return;
    const next = this.waiting.shift();
    if (next === undefined) return;
    this.busy = true;
    const mine = this.gen;
    let finished = false;
    const done = () => { if (finished || mine !== this.gen) return; finished = true; this.busy = false; this.pump(); };
    try { this.speak(next, done); } catch { done(); }
  }
}

// ── The browser side ────────────────────────────────────────────────────────────

const ANY_KEY = 'one-narrate-any';
const PREF_KEY = 'one-narrate-pref';
let anyVoice = false;
try { anyVoice = typeof localStorage !== 'undefined' && localStorage.getItem(ANY_KEY) === '1'; } catch { /* a convenience */ }

const synth = (): SpeechSynthesis | null => { try { return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null; } catch { return null; } };
let cached: SpeechSynthesisVoice[] = [];
const listeners = new Set<() => void>();
const readVoices = (): SpeechSynthesisVoice[] => { try { const l = synth()?.getVoices() ?? []; if (l.length) cached = l; } catch { /* none yet */ } return cached; };
if (synth()) { try { synth()!.addEventListener('voiceschanged', () => { readVoices(); listeners.forEach(f => f()); }); } catch { /* old browsers */ } readVoices(); }

/** Called when the list of voices changes (they load late). Returns the unsubscribe. */
export function onVoicesChanged(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** The voices, waiting up to `ms` for a browser that loads them late (resolves with [] when there are none). */
export function whenVoices(ms = 1500): Promise<SpeechSynthesisVoice[]> {
  const now = readVoices();
  if (now.length || !synth()) return Promise.resolve(now);
  return new Promise(res => {
    const off = onVoicesChanged(() => { if (readVoices().length) { off(); clearTimeout(t); res(cached); } });
    const t = setTimeout(() => { off(); res(readVoices()); }, ms);
  });
}

export const getAnyVoice = (): boolean => anyVoice;
export function setAnyVoice(on: boolean): void { anyVoice = on; try { localStorage.setItem(ANY_KEY, on ? '1' : '0'); } catch { /* a convenience */ } listeners.forEach(f => f()); }
/** Did this phone's owner ever choose narration on/off himself? (If not, a Georgian voice switches it on for him.) */
export const narrationChosen = (): boolean => { try { return localStorage.getItem(PREF_KEY) !== null; } catch { return true; } };
export function rememberNarrationChoice(on: boolean): void { try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* a convenience */ } }

/** Whether this device can speak Georgian (a ka voice exists). */
export function hasGeorgianVoice(): boolean { return pickVoice(readVoices(), false) !== null; }
/** Whether anything can be said right now: a Georgian voice, or any voice if the owner allowed it. */
export function canNarrate(): boolean { return pickVoice(readVoices(), anyVoice) !== null; }

let noticeFn: ((text: string) => void) | null = null;
let noticed = false;
export const NO_VOICE_NOTICE = 'ამ მოწყობილობას ქართული ხმა არ აქვს';
/** Where the one-time "no Georgian voice" notice goes (the room shows it as a toast). */
export function setNarrationNotice(fn: ((text: string) => void) | null): void { noticeFn = fn; }

/** iOS (and some Androids) speak only after a gesture: on the first tap say one silent word, and load the voices. */
let armed = false;
export function armNarrationUnlock(): void {
  if (armed || typeof window === 'undefined' || !synth()) return;
  armed = true;
  const un = () => {
    ['pointerdown', 'touchend', 'click', 'keydown'].forEach(e => window.removeEventListener(e, un));
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth()!.speak(u); readVoices(); } catch { /* ignore */ }
  };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(e => window.addEventListener(e, un, { passive: true }));
}

const queue = new NarrationQueue(
  (text, done) => {
    const s = synth();
    const choice = pickVoice(readVoices(), anyVoice);
    if (!s || !choice) { done(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = choice.voice; u.lang = choice.voice.lang || (choice.kind === 'ka' ? 'ka-GE' : choice.kind);
    u.rate = 0.85; u.pitch = 0.8; u.volume = 1;
    let t: ReturnType<typeof setTimeout> | undefined;
    const end = () => { if (t) clearTimeout(t); done(); };
    u.onend = end; u.onerror = end;
    // some engines never fire `end` (a tab that lost audio focus): never stay stuck on one line
    t = setTimeout(end, 4000 + text.length * 150);
    s.speak(u);
  },
  () => { try { synth()?.cancel(); } catch { /* ignore */ } },
);

let epoch = 0;
function noVoice(): void { if (!noticed) { noticed = true; noticeFn?.(NO_VOICE_NOTICE); } }

/** Wait for the voices, then say the line after whatever is being said. Silent (and a one-time notice) when no allowed voice exists. */
export function narrate(text: string): void {
  const mine = epoch;
  void whenVoices().then(() => { if (mine !== epoch) return; if (!canNarrate()) noVoice(); else queue.push(text); });
}
/** A phase changed: cut off the old lines (even those still waiting for the voices) and say these, in order. */
export function narratePhase(lines: string[]): void {
  queue.clear();
  const mine = ++epoch;
  void whenVoices().then(() => { if (mine !== epoch) return; if (!canNarrate()) noVoice(); else lines.forEach(l => queue.push(l)); });
}

export function stopNarration(): void { epoch++; queue.clear(); }
