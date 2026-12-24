/** Times of scheduled messages: always Tbilisi's (UTC+4, no summer time), and in Georgian words. */
import { MIDNIGHT } from '@/components/newyear/logic';

const OFFSET = 4 * 3600_000;
const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];

/** the two fields of the form */
export function tbilisiInputs(ms: number): { date: string; time: string } {
  const s = new Date(ms + OFFSET).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}
/** NaN when a field is empty or half typed */
export function fromTbilisi(date: string, time: string): number {
  return /^\d{4}-\d\d-\d\d$/.test(date) && /^\d\d:\d\d/.test(time) ? Date.parse(`${date}T${time.slice(0, 5)}:00+04:00`) : NaN;
}
/** «1 იანვარი, 00:00», with the year when it is not this one */
export function whenKa(ms: number, now = Date.now()): string {
  const d = new Date(ms + OFFSET), n = new Date(now + OFFSET);
  const year = d.getUTCFullYear() !== n.getUTCFullYear() && ms - now > 60 * 86_400_000 ? ` ${d.getUTCFullYear()}` : '';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year}, ${d.toISOString().slice(11, 16)}`;
}
/** The «at New Year» preset: offered from December until midnight itself. */
export function newYearOffered(now = Date.now()): boolean {
  return now < MIDNIGHT - 60_000 && now >= Date.parse('2026-12-01T00:00:00+04:00');
}
