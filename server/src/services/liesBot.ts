/**
 * ტყუილების ოსტატი — the bot's head. It is given the prompt and the category (what any player reads) and, to pick, the
 * shuffled options as a player sees them (text and "is it mine" only). It never gets the truth: the lie comes from a
 * small bank, and the guess is a random option that is not its own.
 */
const GENERAL = ['ორი', 'ათი', '12', '100', 'ასი წელი', 'ნახევარი', 'ყველაფერი', 'არცერთი', 'სამი', '7', '50', 'ათასი', 'ოთხი'];
const BY_CATEGORY: Record<string, string[]> = {
  'ცხოველები': ['თევზი', 'ბალახი', 'ორი წელი', 'ხორცი', 'ღამით'],
  'კოსმოსი': ['მილიონი', '365', 'ორი დღე', 'მარსი', 'ერთი საათი'],
  'გეოგრაფია': ['საფრანგეთი', 'იაპონია', 'ნილოსი', 'ალპები', 'ბრაზილია'],
  'ისტორია': ['1492', 'რომი', '1800', 'ბერძნები', 'მეფე'],
  'საკვები': ['შაქარი', 'მარილი', 'ყველი', 'ბრინჯი', 'ხორბალი'],
  'ტექნოლოგია': ['1990', 'ამერიკა', 'ბატარეა', 'ორი ბიტი', 'გუგლი'],
  'ადამიანი': ['206', 'ძვალი', 'სისხლი', '20 წელი', 'გული'],
};

/** A lie that has not been used yet at this table this round (the others' bluffs are not visible to it, so only its own tries). */
export function botBluff(category: string | null, tried: string[], rnd: () => number): string {
  const bank = [...(BY_CATEGORY[category ?? ''] ?? []), ...GENERAL].filter(t => !tried.includes(t));
  const pool = bank.length ? bank : GENERAL;
  return pool[Math.floor(rnd() * pool.length)]!;
}

/** A random option that is not its own lie. Null when there is none. */
export function botGuess(options: Array<{ id: string; mine: boolean }>, rnd: () => number): string | null {
  const free = options.filter(o => !o.mine);
  return free.length ? free[Math.floor(rnd() * free.length)]!.id : null;
}
