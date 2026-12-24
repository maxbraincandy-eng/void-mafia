/** New Year's small arithmetic, kept pure: midnight, the countdown's words, the calendar's dates. */

/** 1 January 2027, 00:00 in Tbilisi: one moment for everybody. */
export const MIDNIGHT = Date.parse('2027-01-01T00:00:00+04:00');
/** Somebody who opens the app this soon after midnight still gets the fireworks. */
export const LATE_MS = 10 * 60_000;
export const PARTY_ID = 'ny_party_2027';

export type MidnightStep = { do: 'wait'; ms: number } | { do: 'show' } | { do: 'nothing' };
export function midnightStep(now: number, seen: boolean): MidnightStep {
  if (seen || now >= MIDNIGHT + LATE_MS) return { do: 'nothing' };
  return now < MIDNIGHT ? { do: 'wait', ms: MIDNIGHT - now } : { do: 'show' };
}

const two = (n: number) => String(n).padStart(2, '0');
/** «2 დღე», «05:12:33», «12:07» — what is left, never below zero. */
export function leftText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 86_400) return `${Math.floor(s / 86_400)} დღე ${two(Math.floor(s / 3600) % 24)} სთ`;
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
  return h ? `${two(h)}:${two(m)}:${two(r)}` : `${two(m)}:${two(r)}`;
}

/** '2026-12-31' → { n: 31, month: 'დეკ' } */
export function dayParts(day: string): { n: number; month: string } {
  return { n: Number(day.slice(8)), month: day.slice(5, 7) === '12' ? 'დეკ' : 'იან' };
}
