/**
 * The owner's stealth (Mod Control → Stealth) lives in the server's memory, so every restart — every release — puts
 * it back to off without telling anybody, and the next game the owner sits down to watch would show them. So the
 * switches the owner last set are kept on this device (here), and put back as soon as the app is signed in again
 * (see hooks/useStealthRestore.ts).
 */
const KEY = 'vm_stealth';
export interface StealthPref { invisible: boolean; ghost: boolean }

export function rememberStealth(pref: StealthPref): void {
  try { localStorage.setItem(KEY, JSON.stringify({ invisible: !!pref.invisible, ghost: !!pref.ghost })); } catch { /* private window: nothing to remember it in */ }
}
export function rememberedStealth(): StealthPref | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return v && typeof v === 'object' ? { invisible: !!v.invisible, ghost: !!v.ghost } : null; } catch { return null; }
}

/** What to switch on, given what was set last and what the server has now (nothing when the server is already as set). */
export function stealthToRestore(want: StealthPref | null, have: StealthPref): 'ghost' | 'invisible' | null {
  if (!want) return null;
  if (want.ghost && !have.ghost) return 'ghost';          // ghost implies invisible
  if (want.invisible && !have.invisible) return 'invisible';
  return null;
}
