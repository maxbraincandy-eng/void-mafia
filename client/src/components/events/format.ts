/** When a meetup is, in words. Written out here: phones do not all carry Georgian month names. */
export type EvLang = 'ka' | 'en' | 'ru';

const MONTH: Record<EvLang, string[]> = {
  ka: ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
};
const WEEKDAY: Record<EvLang, string[]> = {
  ka: ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
};
const TODAY: Record<EvLang, [string, string]> = { ka: ['დღეს', 'ხვალ'], en: ['Today', 'Tomorrow'], ru: ['Сегодня', 'Завтра'] };

export const clock = (ts: number): string => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayStart = (ts: number): number => new Date(ts).setHours(0, 0, 0, 0);
export const daysAhead = (ts: number, now = Date.now()): number => Math.round((dayStart(ts) - dayStart(now)) / 86_400_000);

/** «დღეს», «ხვალ», or «27 დეკემბერი». */
export function dayWord(ts: number, lang: EvLang, now = Date.now()): string {
  const n = daysAhead(ts, now);
  if (n === 0 || n === 1) return TODAY[lang][n];
  const d = new Date(ts);
  return `${d.getDate()} ${MONTH[lang][d.getMonth()]}`;
}
/** «დღეს 20:00» */
export const whenShort = (ts: number, lang: EvLang, now = Date.now()): string => `${dayWord(ts, lang, now)} ${clock(ts)}`;
/** «ხუთშაბათი, 24 დეკემბერი, 20:00» */
export function whenLong(ts: number, lang: EvLang): string {
  const d = new Date(ts);
  return `${WEEKDAY[lang][d.getDay()]}, ${d.getDate()} ${MONTH[lang][d.getMonth()]}, ${clock(ts)}`;
}
/** How long until then: «25 წუთში», «3 საათში», «2 დღეში»; '' when it has come. */
export function until(ts: number, lang: EvLang, now = Date.now()): string {
  const min = Math.ceil((ts - now) / 60_000);
  if (min <= 0) return '';
  const [n, unit] = min < 60 ? [min, 0] : min < 24 * 60 ? [Math.floor(min / 60), 1] : [Math.floor(min / 1440), 2];
  return lang === 'ka' ? `${n} ${['წუთში', 'საათში', 'დღეში'][unit]}` : lang === 'ru' ? `через ${n} ${['мин', 'ч', 'дн'][unit]}` : `in ${n} ${['min', 'h', 'd'][unit]}`;
}
/** Elapsed time of a lecture: 5:07, 1:02:09. */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
/** Within a day (or already late by under half an hour): the red highlight. */
export const isSoon = (eventAt: number, now = Date.now()): boolean => eventAt - now <= 24 * 3_600_000 && eventAt - now > -2 * 3_600_000;

/** The form's three wheels → a moment (local time). */
export function fromParts(dayOffset: number, hour: number, minute: number, now = Date.now()): number {
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}
