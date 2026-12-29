/** The profile page's pure parts: what is written and counted, with no screen involved. */

/** Games of the all-games ranking (ids as in server/src/services/kingStats.ts). */
export const GAME_META: Record<string, { name: string; emoji: string; color: string }> = {
  lk:    { name: 'ლუდო კინგი',       emoji: '🎲', color: '#ffb020' },
  decode: { name: 'გაშიფრე', emoji: '🧩', color: '#ffb347' },
  ring: { name: 'ბეჭედი', emoji: '💍', color: '#f0b849' },
  mine: { name: 'ნაღმი', emoji: '💣', color: '#ff8a3d' },
  identity: { name: 'ვინ ვარ მე?', emoji: '🪪', color: '#34d399' },
  trust: { name: 'ნდობა',            emoji: '🤝', color: '#4fd1a5' },
  one:   { name: 'აზაზელი',          emoji: '😈', color: '#ff5d6c' },
  gsp:   { name: 'ჭორიანი სოფელი',   emoji: '🗣️', color: '#c9a227' },
  mfn:   { name: 'მაფიის ღამე',      emoji: '🌙', color: '#8b7cff' },
  bnk:   { name: 'ბუნკერი',          emoji: '☢️', color: '#9acd32' },
  auc:   { name: 'აუქციონი',         emoji: '💰', color: '#ffcc33' },
  gal:   { name: 'გალერეა',          emoji: '🖼️', color: '#ff8fc7' },
  tel:   { name: 'ტელეფონი',         emoji: '📞', color: '#38bdf8' },
  guess: { name: 'გამოიცანი',        emoji: '🕵️', color: '#a78bfa' },
  bx:    { name: 'ბალისტიქსი',       emoji: '⚽', color: '#34d399' },
  vor:   { name: 'ვოროვსკოი',        emoji: '🃏', color: '#e879f9' },
  court: { name: 'სასამართლო',       emoji: '⚖️', color: '#d4b06a' },
  ag:    { name: 'არისტოკრატები',     emoji: '🌾', color: '#f2c96d' },
  uno:       { name: 'UNO',              emoji: '🃠', color: '#e3243b' },
  alias:     { name: 'ალიასი',           emoji: '🗣', color: '#4d9fff' },
  lies:      { name: 'ტყუილები',         emoji: '🎭', color: '#a855f7' },
  draw:      { name: 'დახაზე',           emoji: '🎨', color: '#ff8c26' },
  codenames: { name: 'Codenames',        emoji: '🔤', color: '#25c8f2' },
  spyfall:   { name: 'ჯაშუში',           emoji: '🔍', color: '#ff5d6c' },
  www:       { name: 'რა? სად? როდის?',  emoji: '🦉', color: '#f59e0b' },
  whosaid:   { name: 'ვინ თქვა?',        emoji: '🎙', color: '#c084fc' },
  blackout:  { name: 'ბლექაუთი',         emoji: '🔦', color: '#ffd34d' },
  ice:       { name: 'ყინულის ბიძგი',    emoji: '🧊', color: '#7dd3fc' },
  toko:      { name: 'თოკო',             emoji: '🎣', color: '#2dd4bf' },
  yavela:    { name: 'ყაველა',           emoji: '🏵️', color: '#fbbf24' },
  sxvamafia: { name: 'მაფია ჰოსტით',     emoji: '🎤', color: '#f43f5e' },
  checkers:  { name: 'დამკა',         emoji: '♟', color: '#5ee6c0' },
  joker:     { name: 'ჯოკერი',           emoji: '🃏', color: '#c084fc' },
  ludo:      { name: 'ლუდო',             emoji: '🎯', color: '#ffcc33' },
  mafia:     { name: 'მაფია',            emoji: '🎩', color: '#ff4d5e' },
};
export const gameMeta = (id: string) => GAME_META[id] ?? { name: id, emoji: '🎮', color: '#8b8b9e' };

/** Games by points, best first. `hidden` are games that are not shown anywhere for now. */
export function topGames(byGame: Record<string, number> | undefined, hidden: readonly string[] = []): Array<{ id: string; points: number }> {
  return Object.entries(byGame ?? {})
    .filter(([id, p]) => p > 0 && !hidden.includes(id))
    .map(([id, points]) => ({ id, points }))
    .sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
}

/** 12345 → "12 345". */
export const fmt = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
/** "2026-12" → "დეკემბერი 2026". */
export function monthName(seasonKey: string): string {
  const [y, m] = seasonKey.split('-');
  return `${MONTHS[Number(m) - 1] ?? ''} ${y ?? ''}`.trim();
}

export function dateKa(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(new Date(now)) - day(d)) / 86_400_000);
  if (days === 0) return 'დღეს';
  if (days === 1) return 'გუშინ';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** dd.mm.yyyy, never "today": for sentences like "…-დან". */
export function fullDate(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** Time left as HH:MM:SS; never negative. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

export interface MedalInput {
  level: number;
  kingPoints: number; kingGames: number; kingWins: number; gameKinds: number;
  seasonRank: number | null;
  friends: number; gifts: number;
}
export interface Medal { id: string; emoji: string; name: string; how: string; color: string; have: number; need: number; earned: boolean }

/** Medals computed from real numbers only. Earned first, then the ones closest to being earned. */
export function medals(i: MedalInput): Medal[] {
  const m = (id: string, emoji: string, name: string, how: string, color: string, have: number, need: number): Medal =>
    ({ id, emoji, name, how, color, have: Math.min(have, need), need, earned: have >= need });
  const list = [
    m('veteran', '🎖️', 'ვეტერანი', '100 თამაში რეიტინგში', '#c0c8d8', i.kingGames, 100),
    m('winner', '🏆', 'ჩემპიონი', '10 მოგება', '#ffcc33', i.kingWins, 10),
    m('allround', '🧭', 'ოსტატი', '5 სხვადასხვა თამაში', '#4fd1a5', i.gameKinds, 5),
    m('thousand', '💎', 'ათასეული', '1000 ქულა სულ', '#38bdf8', i.kingPoints, 1000),
    m('level', '⚡', 'ათი დონე', 'მიაღწიე მე-10 ლეველს', '#cd7f32', i.level, 10),
    m('friends', '🫂', 'გულღია', '10 მეგობარი', '#c084fc', i.friends, 10),
    m('gifts', '🎁', 'საყვარელი', '10 მიღებული საჩუქარი', '#ff8fc7', i.gifts, 10),
  ];
  if (i.seasonRank != null && i.seasonRank <= 10) {
    list.push(m('top10', '👑', 'ტოპ 10', 'ამ თვის რეიტინგის პირველ ათში', '#ffd24a', 1, 1));
  }
  return list.sort((a, b) => Number(b.earned) - Number(a.earned) || b.have / b.need - a.have / a.need);
}

export const ROLE_KA: Record<string, string> = {
  citizen: 'მოქალაქე', mafia: 'მაფია', sheriff: 'შერიფი', doctor: 'ექიმი', don: 'დონი', maniac: 'მანიაკი', jester: 'ხუმარა',
  bodyguard: 'მცველი', spy: 'ჯაშუში', escort: 'მაცდური', vigilante: 'შურისმაძიებელი', cult_leader: 'კულტის ლიდერი',
  cultist: 'კულტისტი', veteran: 'ვეტერანი', tracker: 'მაძიებელი', arsonist: 'ცეცხლმკიდებელი', mayor: 'მერი', yakuza: 'იაკუძა', shogun: 'შოგუნი',
};
export const TEAM_KA: Record<string, string> = { mafia: 'მაფია', town: 'მოქალაქეები', neutral: 'ნეიტრალური', cult: 'კულტი', yakuza: 'იაკუძა' };
export const TEAM_COLOR: Record<string, string> = { mafia: '#ff4d6d', town: '#34e0a1', neutral: '#facc15', cult: '#c084fc', yakuza: '#38bdf8' };
export const CLAN_ROLE_KA: Record<string, string> = { owner: 'მფლობელი', admin: 'ადმინი', moderator: 'მოდერატორი', member: 'წევრი' };

export const ACHIEVEMENT_KA: Record<string, [string, string]> = {
  first_blood: ['პირველი გამარჯვება', 'მოიგე პირველი თამაში'],
  godfather: ['ნათლია', 'გაიმარჯვე დონად'],
  ghost: ['აჩრდილი', 'გაიმარჯვე ხუმარად'],
  serial_killer: ['სერიული მკვლელი', 'გაიმარჯვე მანიაკად'],
  arsonist_win: ['ცეცხლის ოსტატი', 'გაიმარჯვე ცეცხლმკიდებლად'],
  loyal_guard: ['ერთგული მცველი', 'დაიღუპე მცველად'],
  survivor: ['გადარჩენილი', 'მოიგე და ბოლომდე გადარჩი'],
  night_owl: ['ღამის ბუ', 'ითამაშე 10 თამაში'],
  legend: ['ლეგენდა', 'მოიგე 50 თამაში'],
};

export const RARITY_KA: Record<string, string> = {
  common: 'ჩვეულებრივი', uncommon: 'იშვიათი', rare: 'ძვირფასი', epic: 'ეპიკური', legendary: 'ლეგენდარული', exclusive: 'ექსკლუზიური',
};

/** Georgian names of the cosmetics (ids from constants/cosmetics.ts); anything missing keeps its own name. */
export const ITEM_KA: Record<string, string> = {
  frame_bronze: 'ბრინჯაოს მცველი', frame_silver: 'ვერცხლის ჩრდილი', frame_gold: 'ოქროს მაფია', frame_legendary: 'ვოიდის გვირგვინი',
  frame_cyber_don: 'კიბერ დონი', frame_blood_moon: 'სისხლის მთვარე', frame_cult: 'კულტის რიტუალი', frame_yakuza: 'იაკუძას ჩრდილი',
  frame_neon_sheriff: 'ნეონის შერიფი', frame_halloween_2026: 'ჰელოუინი 2026', frame_newyear_2027: 'ახალი წელი 2027', frame_ny_calendar_2027: 'საახალწლო ღამე',
  title_void_citizen: 'ვოიდის მოქალაქე', title_night_owl: 'ღამის ბუ', title_city_sheriff: 'ქალაქის შერიფი', title_silent_killer: 'ჩუმი მკვლელი',
  title_the_betrayer: 'მოღალატე', title_doctor_death: 'სიკვდილის ექიმი', title_clan_boss: 'კლანის ბოსი', title_shadow_shogun: 'ჩრდილის შოგუნი',
  title_cult_prophet: 'კულტის წინასწარმეტყველი', title_godfather: 'ნათლია',
  skin_classic: 'კლასიკური', skin_neon: 'ნეონის მაფია', skin_golden_don: 'ოქროს დონი', skin_cyber_sheriff: 'კიბერ შერიფი',
  skin_void_doctor: 'ვოიდის ექიმი', skin_cult: 'კულტის რიტუალი', skin_yakuza_noir: 'იაკუძა ნუარი', skin_shogun: 'შოგუნის ჩრდილი',
  wp_void: 'ვოიდის ღამე', wp_neon: 'ნეონის ქალაქი', wp_blood: 'სისხლიანი მზე', wp_cyber: 'კიბერ წვიმა', wp_gold: 'ოქროს ტახტი',
  wp_cult: 'კულტის რიტუალი', wp_yakuza: 'იაკუძას ნეონი',
  bg_void: 'ვოიდი', bg_neon_city: 'ნეონის ქალაქი', bg_blood: 'სისხლის მთვარე', bg_ocean: 'ღრმა ოკეანე', bg_matrix: 'მატრიცა',
  bg_aurora: 'ციალი', bg_gold: 'ოქროს ციებ-ცხელება', bg_crimson: 'ალისფერი მეფე',
  border_flame: 'ალი', border_glitch: 'გლიჩი', border_pulse: 'პულსი', border_void: 'ვოიდი', border_gold: 'ოქრო',
  nc_cyan: 'ნეონის ცისფერი', nc_purple: 'ნეონის იისფერი', nc_pink: 'ნეონის ვარდისფერი', nc_gold: 'ოქროსფერი', nc_white: 'სუფთა თეთრი', nc_void_black: 'ვოიდის შავი',
};
export const itemName = (i: { id: string; name: string }): string => ITEM_KA[i.id] ?? i.name;
