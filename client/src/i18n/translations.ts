/**
 * The three languages live in en.ts / ka.ts / ru.ts and are separate chunks. Georgian (the default) is part of the
 * first bundle so the first paint never waits; English and Russian are fetched when chosen (see store/langStore.ts).
 * `T` is the shape every language must satisfy (it is English's).
 */
import ka from './ka';
import type en from './en';

export type Lang = 'en' | 'ka' | 'ru';
export type T = typeof en;

/** Filled as languages load; always has `ka`. */
export const TRANSLATIONS: Partial<Record<Lang, T>> & { ka: T } = { ka: ka as unknown as T };

const loaders: Record<Lang, () => Promise<{ default: unknown }>> = {
  en: () => import('./en'), ka: async () => ({ default: ka }), ru: () => import('./ru'),
};

export async function loadLang(lang: Lang): Promise<void> {
  if (TRANSLATIONS[lang]) return;
  TRANSLATIONS[lang] = (await loaders[lang]()).default as T;
}
