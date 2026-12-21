/**
 * UI kit tokens (Phase 1 polish). Builds ON TOP of `design/tokens.ts` (`T`): colours, surfaces, radius,
 * spacing, type, motion all still come from there and so follow the 3 themes. This file adds only what a
 * reusable control needs and `T` did not have: touch sizes, z-layers, type ROLES, motion helpers, and the
 * pure helpers (accent tinting, stepper maths, keyboard navigation, Georgian-friendly error text).
 *
 * CSS counterpart: `styles/kit.css` (classes `vmk-*`, variables `--ui-*` on `.vmk` / `.vm-ui`).
 * Rule of thumb: tokens in TS for inline arithmetic, classes in CSS for hover/active/focus states.
 */
import { T } from '../design/tokens';

export { T };

export const UI = {
  /** Minimum interactive size (px). Visually smaller controls enlarge their hit area to this. */
  touch: 44,
  /** Control heights per size. `sm` is 36 visually, 44 to the finger (see .vmk-hit in kit.css). */
  control: { sm: 36, md: 44, lg: 52 },
  /** Layers. Anything the kit opens sits above the game UI and below the system toasts. */
  z: { sticky: 20, sheet: 800, modal: 810, toast: 900 },
  /** Type roles — use these instead of picking px ad hoc. [size, weight, tracking(em)] */
  type: {
    display: [T.font.display, T.weight.heavy, 0],
    title: [T.font.title, T.weight.heavy, 0],
    heading: [T.font.subhead, T.weight.bold, 0],
    body: [T.font.body + 1, T.weight.normal, 0],
    label: [T.font.small + 1, T.weight.bold, 0],
    caption: [T.font.small, T.weight.normal, 0],
    overline: [T.font.caption, T.weight.bold, 0.08],
  },
  /** Durations in ms, mirroring T.motion (seconds) for CSS/timeouts. */
  ms: { fast: 120, base: 240, slow: 420 },
} as const;

/** `#rgb` / `#rrggbb` + alpha (0..1) → `#rrggbbaa`. Non-hex input (var(), rgb()) is returned unchanged. */
export function tint(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0');
  return `#${h}${a}`;
}

/** Value after pressing − (dir -1) or + (dir 1), kept inside [min, max] and snapped to the step grid. */
export function stepValue(value: number, dir: 1 | -1, min: number, max: number, step = 1): number {
  const base = Number.isFinite(value) ? value : min;
  const snapped = Math.round((base - min) / step) * step + min;
  const next = snapped + dir * step;
  return Math.min(max, Math.max(min, +next.toFixed(6)));
}

/** Arrow-key navigation inside a radio-like group of `len` items. Returns the new index, or null for other keys. */
export function groupNav(len: number, index: number, key: string, rtl = false): number | null {
  if (len <= 0) return null;
  const fwd = rtl ? 'ArrowLeft' : 'ArrowRight', back = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === fwd || key === 'ArrowDown') return (index + 1) % len;
  if (key === back || key === 'ArrowUp') return (index - 1 + len) % len;
  if (key === 'Home') return 0;
  if (key === 'End') return len - 1;
  return null;
}

/** Clamp 0..100 for progress bars; NaN → 0. */
export function clampPct(v: number): number {
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
}

/**
 * A short, NON-technical Georgian sentence for whatever went wrong. Raw `Error.message`s ("Failed to fetch",
 * "socket timeout", "HTTP 500") must never reach a player; unknown text that is already Georgian is shown as is
 * (the server's own messages are Georgian), anything else gets the generic line.
 */
export function friendlyError(err: unknown): string {
  const raw = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
  if (/[\u10A0-\u10FF]/.test(raw)) return raw;
  if (/network|fetch|offline|ECONN|socket|disconnect/i.test(raw)) return 'კავშირი გაწყდა — შეამოწმე ინტერნეტი და სცადე თავიდან.';
  if (/timeout|timed out/i.test(raw)) return 'ძალიან დიდხანს გრძელდება — სცადე თავიდან.';
  if (/\b(401|403)\b|forbidden|unauthori/i.test(raw)) return 'ამ მოქმედების უფლება არ გაქვს.';
  if (/\b404\b|not found/i.test(raw)) return 'ეს ოთახი ან გვერდი აღარ არსებობს.';
  return 'რაღაც არ გამოვიდა — სცადე თავიდან.';
}
