import type { GiftRarity } from '@/types/index';

/** One look per rarity, shared by the box, the art tile, the market and the display. */
export interface RarityTheme { main: string; soft: string; glow: string; border: string; label: string; box: [string, string]; confetti: string[] }

export const RARITY: Record<GiftRarity, RarityTheme> = {
  common:    { main: '#cfc8e6', soft: 'rgba(207,200,230,0.10)', glow: 'rgba(207,200,230,0.28)', border: 'rgba(207,200,230,0.20)', label: 'ჩვეულებრივი', box: ['#6d5fa8', '#3d3470'], confetti: ['#cfc8e6', '#8f86c4', '#ffffff'] },
  uncommon:  { main: '#3fe0ff', soft: 'rgba(63,224,255,0.10)',  glow: 'rgba(63,224,255,0.38)',  border: 'rgba(63,224,255,0.32)',  label: 'იშვიათი',      box: ['#1fa5c4', '#0f5a78'], confetti: ['#3fe0ff', '#8ff0ff', '#ffffff'] },
  rare:      { main: '#b46bff', soft: 'rgba(180,107,255,0.12)', glow: 'rgba(180,107,255,0.45)', border: 'rgba(180,107,255,0.40)', label: 'ძვირფასი',     box: ['#8a3df0', '#4a1d9c'], confetti: ['#b46bff', '#e1c4ff', '#6ee7ff'] },
  epic:      { main: '#ff4fd0', soft: 'rgba(255,79,208,0.12)',  glow: 'rgba(255,79,208,0.50)',  border: 'rgba(255,79,208,0.45)',  label: 'ეპიკური',      box: ['#e02aa8', '#7a1060'], confetti: ['#ff4fd0', '#ffb3ec', '#ffd36e'] },
  legendary: { main: '#ffc83a', soft: 'rgba(255,200,58,0.13)',  glow: 'rgba(255,200,58,0.60)',  border: 'rgba(255,200,58,0.55)',  label: 'ლეგენდარული',  box: ['#e8a312', '#8a5200'], confetti: ['#ffc83a', '#fff1b0', '#ff7a45', '#ffffff'] },
};

export const themeOf = (r: string): RarityTheme => RARITY[(r as GiftRarity)] ?? RARITY.common;

export const prefersReducedMotion = (): boolean => {
  try { return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
