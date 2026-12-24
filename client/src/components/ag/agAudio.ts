/**
 * The village's sounds. Everything goes through `playPhrase(id)`: the owner's recording of that id when there is one (kept on
 * the server, fetched once and held as a blob), otherwise a sound synthesized here. Both play through plain <audio> elements,
 * which iOS lets sound after one tap and keeps audible with the ringer switch off (WebAudio it does not), and which leave the
 * table's voice line alone.
 */
import { socket } from '@/lib/socket';

const RATE = 22050;
const KEY = 'ag:sound';
let on = (() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })();
export const soundOn = (): boolean => on;
export function setSound(v: boolean): void { on = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* this visit only */ } }

// ── Synthesized stand-ins ───────────────────────────────────────────────────────

function wavUrl(samples: Float32Array): string {
  const b = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt '); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  str(36, 'data'); b.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i]!)) * 0x7fff, true);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}

/** `f(t)` gives the pitch and loudness at t; the voice is a few harmonics of it. */
function voice(seconds: number, f: (t: number) => [hz: number, vol: number], harmonics: number[] = [1, 0.5, 0.25]): Float32Array {
  const out = new Float32Array(Math.floor(seconds * RATE));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, [hz, vol] = f(t);
    phase += (2 * Math.PI * hz) / RATE;
    let s = 0;
    for (let h = 0; h < harmonics.length; h++) s += harmonics[h]! * Math.sin(phase * (h + 1));
    out[i] = s * vol * Math.min(1, t * 40, (seconds - t) * 25) * 0.55;
  }
  return out;
}

const hash = (s: string): number => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

function synth(id: string): Float32Array {
  if (id === 'sfx_cow') return voice(1.2, t => [t < 0.25 ? 105 + t * 180 : 150 - (t - 0.25) * 55, 0.6 + 0.25 * Math.sin(t * 7)], [0.6, 0.7, 0.55, 0.45, 0.3, 0.15]);
  if (id === 'sfx_goat') return voice(0.9, t => [430 - t * 60 + 25 * Math.sin(t * 2 * Math.PI * 9), 0.35 + 0.4 * Math.abs(Math.sin(t * Math.PI * 9))], [0.7, 0.5, 0.4, 0.25]);
  if (id === 'sfx_wasps') return voice(1.3, t => [205 + 30 * Math.sin(t * 11) + 14 * Math.sin(t * 47), 0.3 + 0.25 * Math.abs(Math.sin(t * 23))], [0.5, 0.45, 0.4, 0.35, 0.3, 0.25]);
  if (id === 'sfx_fox') return voice(1.1, t => [620 + 260 * Math.abs(Math.sin(t * 17)), Math.abs(Math.sin(t * Math.PI * 6)) * 0.6], [0.8, 0.35, 0.2]);
  if (id === 'sfx_king') return voice(1.3, t => [t < 0.22 ? 392 : t < 0.44 ? 392 : t < 0.66 ? 523 : 659, t > 0.18 && t < 0.24 ? 0 : 0.6], [0.8, 0.6, 0.45, 0.3]);
  if (id === 'sfx_alarm') return voice(1.2, t => [t % 0.3 < 0.15 ? 880 : 660, 0.7 * (1 - (t % 0.15) * 4)], [0.8, 0.2, 0.3]);
  // A thud on the wax, then three notes of triumph.
  if (id === 'sfx_seal') return voice(1.5, t => (t < 0.2 ? [95 - t * 200, 1.2] : t < 0.28 ? [0, 0] : [t < 0.5 ? 523 : t < 0.72 ? 659 : 784, 0.65]), [0.9, 0.45, 0.25]);
  if (id === 'sfx_thanks') return voice(0.9, t => [t < 0.25 ? 392 : t < 0.5 ? 523 : 440 + 8 * Math.sin(t * 34), 0.55], [0.8, 0.35, 0.2]);
  const n = hash(id) % 5;
  if (id.startsWith('reply_')) return voice(0.5, t => [[330, 415, 520][Math.min(2, Math.floor(t / 0.16))]! + n * 22, 0.55 * (1 - (t % 0.16) * 4)]);
  // A shout: two calls, the second higher — "hey-YAA".
  return voice(0.75, t => (t < 0.22 ? [300 + n * 24, 0.8] : t < 0.3 ? [0, 0] : [420 + n * 30 + 14 * Math.sin(t * 40), 0.9]), [1, 0.7, 0.5, 0.3]);
}

const made = new Map<string, string>();
const synthUrl = (id: string): string => { let u = made.get(id); if (!u) { u = wavUrl(synth(id)); made.set(id, u); } return u; };

// ── The owner's recordings ──────────────────────────────────────────────────────

const clips = new Map<string, { version: number; url: string }>();
let loading: Promise<void> | null = null;
let stale = true;

/** `again`: ask anew what there is (a save may have happened while this phone was not listening). */
export function loadClips(again = false): Promise<void> {
  if (again) stale = true;
  if (loading) return loading;
  if (!stale) return Promise.resolve();
  stale = false;
  loading = (async () => {
    try {
      const list = ((await (await fetch('/api/ag-voice', { cache: 'no-store' })).json()) as { clips?: Record<string, number> }).clips ?? {};
      for (const [id, c] of clips) if (list[id] !== c.version) { URL.revokeObjectURL(c.url); clips.delete(id); }
      await Promise.all(Object.entries(list).filter(([id]) => !clips.has(id)).map(async ([id, version]) => {
        const r = await fetch(`/api/ag-voice/${id}?v=${version}`);
        if (r.ok) clips.set(id, { version, url: URL.createObjectURL(await r.blob()) });
      }));
    } catch { stale = true; /* the synthesized sounds do */ }
  })().finally(() => { loading = null; });
  return loading;
}
(socket as any).on('ag:clips', () => { stale = true; void loadClips(); });

// ── Playing ─────────────────────────────────────────────────────────────────────

let pool: HTMLAudioElement[] = [];
let next = 0;
/** Called from a tap: the elements made and played (silently) inside it may play on their own afterwards. */
export function unlockAudio(): void {
  if (pool.length || typeof Audio === 'undefined') return;
  const silent = wavUrl(new Float32Array(220));
  pool = Array.from({ length: 4 }, () => {
    const a = new Audio(silent);
    a.setAttribute('playsinline', '');
    void a.play().catch(() => {});
    return a;
  });
}

export function playUrl(url: string, phrase = '', own = false): void {
  if (!pool.length) pool = Array.from({ length: 4 }, () => new Audio());
  const a = pool[next++ % pool.length]!;
  a.dataset.phrase = phrase; a.dataset.own = own ? '1' : '0';
  a.src = url;
  void a.play().catch(() => { /* no tap yet, or no sound: fine */ });
}

/** `force`: the owner listening to it on purpose, whatever the game's sound switch says. */
export function playPhrase(id: string, force = false): void {
  if (!on && !force) return;
  const clip = clips.get(id);
  playUrl(clip?.url ?? synthUrl(id), id, !!clip);
}
