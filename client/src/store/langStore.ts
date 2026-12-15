import { create } from 'zustand';
import { TRANSLATIONS, loadLang, Lang, T } from '@/i18n/translations';

interface LangStore {
  lang: Lang;
  /** Bumped when a language finishes loading, so components re-read it. */
  rev: number;
  setLang: (lang: Lang) => void;
}

const KEY = 'void-mafia-lang';

export const useLangStore = create<LangStore>((set) => ({
  lang: (localStorage.getItem(KEY) as Lang | null) ?? 'ka',
  rev: 0,
  setLang: (lang) => {
    localStorage.setItem(KEY, lang);
    // Switch once the language is in; until then the previous one stays (Georgian is always present).
    void loadLang(lang).catch(() => {}).then(() => set(s => ({ lang, rev: s.rev + 1 })));
  },
}));
// A saved English/Russian choice: fetch it right away; Georgian shows for the instant it takes.
{ const l = useLangStore.getState().lang; if (l !== 'ka') void loadLang(l).then(() => useLangStore.setState(s => ({ rev: s.rev + 1 }))).catch(() => {}); }

export function useT(): T {
  const lang = useLangStore(s => s.lang);
  useLangStore(s => s.rev);
  return (TRANSLATIONS[lang] ?? TRANSLATIONS.ka) as unknown as T;
}

/**
 * Non-reactive accessor for code that can't call hooks (stores, engines,
 * toasts, class components, module-level helpers). Reads the CURRENT
 * language at call time — call it inside the function that builds the
 * string, not at module scope.
 */
export function tNow(): T {
  return (TRANSLATIONS[useLangStore.getState().lang] ?? TRANSLATIONS.ka) as unknown as T;
}
