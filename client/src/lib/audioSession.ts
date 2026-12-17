/**
 * Keeps voice alive and audible while a voice room is open.
 *
 *  - iOS Safari: audioSession 'play-and-record' makes sound ignore the ringer
 *    (silent) switch, like a call. Without it a listener-only phone on
 *    vibrate hears nothing.
 *  - Media Session metadata/handlers + a looping silent <audio>: the OS treats
 *    the page as a playing media/call session, which delays suspension.
 *  - Screen Wake Lock while visible. Everything is best-effort and no-ops
 *    where unsupported. Browsers may still suspend a page in the background.
 */
const GAME_NAME = 'Void Mafia';

let active = false;
let silent: HTMLAudioElement | null = null;
let wakeLock: { release(): Promise<void> } | null = null;
let listening = false;

export function hasAudioSession(nav: any = typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  const s = nav?.audioSession;
  return !!s && typeof s === 'object';
}

/** Session type wanted for a state. null = leave alone. Pure. */
export function wantedSessionType(voiceActive: boolean): 'play-and-record' | null {
  return voiceActive ? 'play-and-record' : null;
}

export function isVoiceSessionActive(): boolean { return active; }

/** Test hook. */
export function _resetAudioSession(): void { active = false; }

function applySession(): void {
  try {
    const t = wantedSessionType(active);
    const s = (navigator as any).audioSession;
    if (t && s && s.type !== t) s.type = t;
  } catch { /* not settable here */ }
}

/** ~0.5 s of 8 kHz silent 8-bit mono WAV as a data URI. */
function silentUri(): string {
  const n = 4000, b = new Uint8Array(44 + n).fill(128);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  const d = new DataView(b.buffer);
  w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true);
  w(36, 'data'); d.setUint32(40, n, true);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]!);
  return 'data:audio/wav;base64,' + btoa(s);
}

function startSilent(): void {
  try {
    if (!silent) {
      const el = document.createElement('audio');
      el.loop = true; el.src = silentUri(); el.volume = 0.01;
      (el as any).playsInline = true; el.setAttribute('playsinline', '');
      el.style.display = 'none';
      document.body.appendChild(el);
      silent = el;
    }
    if (silent.paused) void silent.play().catch(() => {});
  } catch { /* ignore */ }
}

function stopSilent(): void {
  try { silent?.pause(); silent?.remove(); } catch { /* ignore */ }
  silent = null;
}

function setMedia(on: boolean): void {
  try {
    const ms = (navigator as any).mediaSession;
    if (!ms) return;
    if (on) {
      if (typeof MediaMetadata !== 'undefined') ms.metadata = new MediaMetadata({ title: 'ხმოვანი ჩატი', artist: GAME_NAME });
      ms.playbackState = 'playing';
      for (const a of ['play', 'pause', 'stop']) {
        // Keep the session: pressing pause on the lock screen must not kill voice.
        try { ms.setActionHandler(a, () => { startSilent(); applySession(); }); } catch { /* unsupported action */ }
      }
    } else {
      ms.playbackState = 'none'; ms.metadata = null;
      for (const a of ['play', 'pause', 'stop']) { try { ms.setActionHandler(a, null); } catch { /* */ } }
    }
  } catch { /* ignore */ }
}

async function takeWakeLock(): Promise<void> {
  try {
    if (!active || wakeLock || document.visibilityState !== 'visible') return;
    const wl = (navigator as any).wakeLock;
    if (!wl?.request) return;
    const l = await wl.request('screen');
    wakeLock = l;
    l.addEventListener?.('release', () => { if (wakeLock === l) wakeLock = null; });
  } catch { /* denied / unsupported */ }
}

function releaseWakeLock(): void {
  const l = wakeLock; wakeLock = null;
  try { void l?.release().catch(() => {}); } catch { /* ignore */ }
}

/** Back on screen (or any resume): re-assert session, silent loop, wake lock. */
export function resumeVoiceSession(): void {
  if (!active) return;
  applySession(); startSilent();
  if (document.visibilityState === 'visible') void takeWakeLock();
}

function onVis(): void {
  if (document.visibilityState === 'visible') resumeVoiceSession();
  else releaseWakeLock(); // the browser drops it on hide anyway; mic and peers are left running
}

/** Call when a voice room opens (true) or closes (false). Safe to call repeatedly. */
export function setVoiceSessionActive(on: boolean): void {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return;
  if (on === active) { if (on) resumeVoiceSession(); return; }
  active = on;
  try {
    if (on) {
      applySession(); startSilent(); setMedia(true);
      if (!listening) { listening = true; document.addEventListener('visibilitychange', onVis); window.addEventListener('pageshow', onVis); }
      void takeWakeLock();
    } else {
      stopSilent(); setMedia(false); releaseWakeLock();
      if (listening) { listening = false; document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pageshow', onVis); }
    }
  } catch { /* best effort */ }
}
