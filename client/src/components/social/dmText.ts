/**
 * What the messages screen says and how it reads time: pure helpers (no React, no store), so they can be tested.
 * Times are written by hand, not through Intl: the phone's locale is often English and «Dec 12 / 01:57 PM» leaked in.
 */

import { nameKey } from '../../utils/nameKey.ts';
import { isGifUrl } from '../../lib/gifUrl';
export type DmLang = 'ka' | 'en' | 'ru';

const MONTHS: Record<DmLang, string[]> = {
  ka: ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
};
const SHORT: Record<DmLang, string[]> = {
  ka: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
};
const WEEKDAYS: Record<DmLang, string[]> = {
  ka: ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
};

export const DM_TEXT = {
  ka: {
    now: 'ახლა', justNow: 'ახლახან', min: (n: number) => `${n} წთ`, hour: (n: number) => `${n} სთ`, day: (n: number) => `${n} დღე`,
    minAgo: (n: number) => `${n} წთ წინ`, hourAgo: (n: number) => `${n} სთ წინ`, dayAgo: (n: number) => `${n} დღის წინ`,
    today: 'დღეს', yesterday: 'გუშინ',
    search: 'ძებნა', clear: 'გასუფთავება', all: 'ყველა', unread: 'წაუკითხავი', noMatches: 'ვერაფერი მოიძებნა', noUnread: 'წაუკითხავი მესიჯი არ გაქვს', showAll: 'ყველას ნახვა',
    loadFailed: 'მესიჯები ვერ ჩაიტვირთა', retry: 'ხელახლა ცდა', back: 'უკან', close: 'დახურვა', profile: (n: string) => `${n} — პროფილი`,
    copy: 'კოპირება', copied: 'დაკოპირდა', reply: 'პასუხი', send: 'გაგზავნა', cancel: 'გაუქმება', play: 'მოსმენა', pause: 'პაუზა', speed: 'სიჩქარე',
    voice: 'ხმოვანი მესიჯი', photo: 'ფოტო', gif: 'GIF', viewOnce: 'ერთჯერადი ფოტო', sticker: 'სტიკერი', invite: 'მოწვევა თამაშში', story: 'პასუხი სთორიზე',
    changed: 'შეცვლილი', read: 'წაკითხულია', sent: 'გაგზავნილია', micFailed: 'მიკროფონი მიუწვდომელია',
  },
  en: {
    now: 'now', justNow: 'just now', min: (n: number) => `${n}m`, hour: (n: number) => `${n}h`, day: (n: number) => `${n}d`,
    minAgo: (n: number) => `${n}m ago`, hourAgo: (n: number) => `${n}h ago`, dayAgo: (n: number) => `${n}d ago`,
    today: 'Today', yesterday: 'Yesterday',
    search: 'Search', clear: 'Clear', all: 'All', unread: 'Unread', noMatches: 'Nothing found', noUnread: 'No unread messages', showAll: 'Show all',
    loadFailed: 'Could not load messages', retry: 'Try again', back: 'Back', close: 'Close', profile: (n: string) => `${n} — profile`,
    copy: 'Copy', copied: 'Copied', reply: 'Reply', send: 'Send', cancel: 'Cancel', play: 'Play', pause: 'Pause', speed: 'Speed',
    voice: 'Voice message', photo: 'Photo', gif: 'GIF', viewOnce: 'View-once photo', sticker: 'Sticker', invite: 'Game invite', story: 'Story reply',
    changed: 'Changed', read: 'Read', sent: 'Sent', micFailed: 'Microphone unavailable',
  },
  ru: {
    now: 'сейчас', justNow: 'только что', min: (n: number) => `${n} мин`, hour: (n: number) => `${n} ч`, day: (n: number) => `${n} дн`,
    minAgo: (n: number) => `${n} мин назад`, hourAgo: (n: number) => `${n} ч назад`, dayAgo: (n: number) => `${n} дн назад`,
    today: 'Сегодня', yesterday: 'Вчера',
    search: 'Поиск', clear: 'Очистить', all: 'Все', unread: 'Непрочитанные', noMatches: 'Ничего не найдено', noUnread: 'Нет непрочитанных', showAll: 'Показать все',
    loadFailed: 'Не удалось загрузить', retry: 'Повторить', back: 'Назад', close: 'Закрыть', profile: (n: string) => `${n} — профиль`,
    copy: 'Копировать', copied: 'Скопировано', reply: 'Ответить', send: 'Отправить', cancel: 'Отмена', play: 'Слушать', pause: 'Пауза', speed: 'Скорость',
    voice: 'Голосовое сообщение', photo: 'Фото', gif: 'GIF', viewOnce: 'Одноразовое фото', sticker: 'Стикер', invite: 'Приглашение в игру', story: 'Ответ на историю',
    changed: 'Изменён', read: 'Прочитано', sent: 'Отправлено', micFailed: 'Микрофон недоступен',
  },
} as const;

/** Whole calendar days from `ts` to `now` (0 = same day), in the phone's own time zone. */
export function daysAgo(ts: number, now = Date.now()): number {
  const day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.round((day(now) - day(ts)) / 86_400_000);
}

/** 24-hour clock: «13:57». */
export function clock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function shortDate(ts: number, lang: DmLang, now: number): string {
  const d = new Date(ts);
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${SHORT[lang][d.getMonth()]}${year}`;
}

/** The time at the end of a conversation row. */
export function listTime(ts: number, lang: DmLang, now = Date.now()): string {
  const L = DM_TEXT[lang];
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return L.now;
  if (s < 3600) return L.min(Math.floor(s / 60));
  const days = daysAgo(ts, now);
  if (days <= 0) return L.hour(Math.floor(s / 3600));
  if (days === 1) return L.yesterday;
  if (days < 7) return L.day(days);
  return shortDate(ts, lang, now);
}

/** «…ბოლოს ნანახი 5 წთ წინ». */
export function seenAgo(ts: number, lang: DmLang, now = Date.now()): string {
  const L = DM_TEXT[lang];
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return L.justNow;
  if (s < 3600) return L.minAgo(Math.floor(s / 60));
  if (s < 86_400) return L.hourAgo(Math.floor(s / 3600));
  const days = Math.floor(s / 86_400);
  return days < 30 ? L.dayAgo(days) : shortDate(ts, lang, now);
}

/** Voidgram's «16 საათის წინ»: the same steps as `seenAgo`, spelled out. */
const AGO: Record<DmLang, { min: (n: number) => string; hour: (n: number) => string; day: (n: number) => string }> = {
  ka: { min: n => `${n} წუთის წინ`, hour: n => `${n} საათის წინ`, day: n => `${n} დღის წინ` },
  en: { min: n => `${n} min ago`, hour: n => `${n} h ago`, day: n => `${n} d ago` },
  ru: { min: n => `${n} мин назад`, hour: n => `${n} ч назад`, day: n => `${n} дн назад` },
};
export function agoLong(ts: number, lang: DmLang, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return DM_TEXT[lang].justNow;
  if (s < 3600) return AGO[lang].min(Math.floor(s / 60));
  if (s < 86_400) return AGO[lang].hour(Math.floor(s / 3600));
  const days = Math.floor(s / 86_400);
  return days < 30 ? AGO[lang].day(days) : shortDate(ts, lang, now);
}

/** A moment that is still to come (an event): «27 დეკემბერი, 20:00». */
export function dateTime(ts: number, lang: DmLang, now = Date.now()): string {
  const d = new Date(ts);
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[lang][d.getMonth()]}${year}, ${clock(ts)}`;
}

/** The separator between days inside a chat. */
export function dayLabel(ts: number, lang: DmLang, now = Date.now()): string {
  const L = DM_TEXT[lang];
  const days = daysAgo(ts, now);
  if (days <= 0) return L.today;
  if (days === 1) return L.yesterday;
  const d = new Date(ts);
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : `, ${d.getFullYear()}`;
  const date = `${d.getDate()} ${MONTHS[lang][d.getMonth()]}${year}`;
  return days < 7 ? `${WEEKDAYS[lang][d.getDay()]}, ${date}` : date;
}

export type PreviewKind = 'text' | 'voice' | 'photo' | 'gif' | 'viewOnce' | 'call' | 'videoCall' | 'sticker' | 'invite' | 'story';

/**
 * A conversation's last line → what kind of thing it was, and what to say about it. The line comes either from the
 * server (fixed strings, some of them English) or from this client's own live update, so both are recognised.
 */
export function classifyPreview(raw: string, lang: DmLang): { kind: PreviewKind; text: string; missed?: boolean } {
  const L = DM_TEXT[lang];
  const s = raw.trim();
  if (s.startsWith('data:audio') || /^(🎙|🎭) (Voice message|ხმოვანი მესიჯი|Голосовое( сообщение)?)$/u.test(s)) return { kind: 'voice', text: L.voice };
  if (s.startsWith('📸story:') || s.startsWith('📸 სთორის პასუხი') || /^📸 (Story reply|Ответ на историю)/u.test(s)) {
    const rest = s.startsWith('📸story:') ? '' : s.split(': ').slice(1).join(': ');
    return { kind: 'story', text: rest ? `${L.story}: ${rest}` : L.story };
  }
  if (/^📸 (ერთჯერადი ფოტო|One-time photo|Одноразовое фото)$/u.test(s)) return { kind: 'viewOnce', text: L.viewOnce };
  if (s === '✨ GIF' || s.startsWith('data:image/gif') || isGifUrl(s)) return { kind: 'gif', text: L.gif };
  if (s.startsWith('data:image') || /^🖼 (სურათი|Image|Photo|Фото|Изображение)$/u.test(s)) return { kind: 'photo', text: L.photo };
  if (/^(📞|📹) /u.test(s)) {
    const missed = /გამოტოვ|Missed|Пропущ/iu.test(s);
    return { kind: s.startsWith('📹') ? 'videoCall' : 'call', text: s.replace(/^(📞|📹) /u, ''), missed };
  }
  if (/^\S+ (სტიკერი|Sticker|Стикер)$/u.test(s) && !/^[\p{L}\p{N}]/u.test(s)) return { kind: 'sticker', text: L.sticker };
  if (/^🎮 (მოწვევა თამაშში|Game invite|Приглашение в игру)$/u.test(s)) return { kind: 'invite', text: L.invite };
  return { kind: 'text', text: s };
}

export interface DmRowLike { otherUsername: string; lastMessage: string | null; lastMessageAt: number | null; createdAt: number; unread: boolean }

/** The list as shown: newest first, narrowed by the «unread» filter and by what is typed (name or last line). */
export function filterConversations<C extends DmRowLike>(all: C[], query: string, unreadOnly: boolean, isUnread: (c: C) => boolean, lang: DmLang): C[] {
  const q = query.trim().toLocaleLowerCase();
  const name = nameKey(query);
  return all
    .filter(c => !unreadOnly || isUnread(c))
    .filter(c => !q || (!!name && nameKey(c.otherUsername).includes(name))
      || (!!c.lastMessage && classifyPreview(c.lastMessage, lang).text.toLocaleLowerCase().includes(q)))
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt) - (a.lastMessageAt ?? a.createdAt));
}
