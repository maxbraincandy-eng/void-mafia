/**
 * What a ledger row says. The server writes its descriptions as plain text (much of it in English); this reads them back
 * into a translation key (i18n `wallet.tx`) and its parts. Anything it does not recognise keeps its own words.
 */
export type TxKey =
  | 'daily' | 'dailyMagnet' | 'ownerGrant' | 'ownerDeduct' | 'item' | 'refund' | 'liveSent' | 'liveIncome' | 'profileBonus'
  | 'purchase' | 'giftTo' | 'referralInviter' | 'referralJoined' | 'evolutionChest' | 'evolutionEnergy' | 'logicExam'
  | 'logicAcademy' | 'candy' | 'candySeason' | 'weekly' | 'league' | 'king' | 'levelUp';

export type TxIcon = 'sun' | 'gift' | 'bag' | 'refresh' | 'coin' | 'trophy' | 'crown' | 'userPlus' | 'star' | 'gamepad' | 'shield' | 'mic';

export interface TxText {
  /** null: nothing known — show `raw`. */
  key: TxKey | null;
  icon: TxIcon;
  params: Record<string, string>;
  /** The server's own words, for a row that is not recognised. */
  raw: string;
}

type Lang = 'ka' | 'en' | 'ru';

/** Things sold under an English name by the server: perks, evolution chests and the items the client has no name for. */
const NAMES: Record<string, [ka: string, ru: string]> = {
  'Invisibility': ['უჩინარობა', 'Невидимость'], 'Anonymous': ['ანონიმური ნიღაბი', 'Анонимная маска'],
  'Room Spotlight': ['ოთახის პროჟექტორი', 'Прожектор комнаты'], 'XP Booster': ['XP ბუსტერი', 'Бустер XP'],
  'Entrance': ['შესვლის ანიმაცია', 'Анимация входа'], 'Room Skin': ['ოთახის სკინი', 'Скин комнаты'],
  'Sticker Pack': ['ანიმირებული სტიკერები', 'Анимированные стикеры'], 'Voice Mask': ['ხმის მოდულატორი', 'Модулятор голоса'],
  'Coin Magnet': ['მონეტის მაგნიტი', 'Монетный магнит'], "Detective's Notebook": ['დეტექტივის ბლოკნოტი', 'Блокнот детектива'],
  'Post Boost': ['პოსტის აწევა', 'Продвижение поста'],
  'Common Chest': ['ჩვეულებრივი ყუთი', 'Обычный сундук'], 'Advanced Chest': ['გაუმჯობესებული ყუთი', 'Улучшенный сундук'],
  'Legendary Chest': ['ლეგენდარული ყუთი', 'Легендарный сундук'], 'Evolution Share Chest': ['გაზიარების ყუთი', 'Сундук за репост'],
  'Party Hat': ['საზეიმო ქუდი', 'Праздничный колпак'], 'Halo': ['შარავანდედი', 'Нимб'], 'Tropical Fish': ['ტროპიკული თევზი', 'Тропическая рыбка'],
  'Chick': ['წიწილა', 'Цыплёнок'], 'Bot Companion': ['რობოტი მეგზური', 'Робот-спутник'], 'Star Companion': ['ვარსკვლავი მეგზური', 'Звезда-спутник'],
  'Sedan Avatar': ['მანქანის ავატარი', 'Аватар-машина'], 'Neon Theme': ['ნეონის თემა', 'Неоновая тема'],
  'Cyber Theme': ['კიბერ თემა', 'Кибер-тема'], 'Sunset Theme': ['მზის ჩასვლის თემა', 'Тема «Закат»'],
  'Mono Theme': ['მონოქრომული თემა', 'Монохромная тема'], 'Blood Moon Theme': ['სისხლიანი მთვარის თემა', 'Тема «Кровавая луна»'],
  'Golden Throne Theme': ['ოქროს ტახტის თემა', 'Тема «Золотой трон»'], 'Crown': ['გვირგვინი', 'Корона'],
};

export function goodsName(name: string, lang: Lang): string {
  const n = NAMES[name];
  return lang === 'en' || !n ? name : n[lang === 'ka' ? 0 : 1];
}

interface Row { type: string; description: string; relatedGiftId?: string | null }

export function describeTx(tx: Row): TxText {
  const raw = (tx.description ?? '').trim();
  const out = (key: TxKey | null, icon: TxIcon, params: Record<string, string> = {}): TxText => ({ key, icon, params, raw });
  let m: RegExpMatchArray | null;

  if (raw === 'Daily reward') return out('daily', 'sun');
  if (raw.startsWith('Daily reward (')) return out('dailyMagnet', 'sun');
  if (raw === 'Owner grant') return out('ownerGrant', 'coin');
  if (raw === 'Owner deduction') return out('ownerDeduct', 'coin');
  if ((m = raw.match(/^Purchased cosmetic: (.+)$/))) return out('item', 'bag', { name: m[1]!, itemId: tx.relatedGiftId ?? '' });
  if ((m = raw.match(/^Perk: (.+)$/))) return out('item', 'bag', { name: m[1]! });
  if (raw.startsWith('Refund for tx ')) return out('refund', 'refresh');
  if ((m = raw.match(/^Sent gift: (.+) → (.+)$/))) return out('giftTo', 'gift', { name: m[1]!, to: m[2]! });
  if ((m = raw.match(/^ეთერის საჩუქარი: (.+)$/))) return out('liveSent', 'mic', { name: m[1]! });
  if (raw.startsWith('ეთერის საჩუქრები (')) return out('liveIncome', 'mic');
  if (raw.startsWith('Profile completion bonus')) return out('profileBonus', 'star');
  if (/^Purchase \S+ \S+ \(.*\)$/.test(raw)) return out('purchase', 'coin');
  if (raw.startsWith('Referral bonus — invited')) return out('referralInviter', 'userPlus');
  if (raw.startsWith('Referral bonus — joined')) return out('referralJoined', 'userPlus');
  if (raw === 'Merge Evolution — ენერგიის შევსება') return out('evolutionEnergy', 'gamepad');
  if ((m = raw.match(/^Merge Evolution — (.+)$/))) return out('evolutionChest', 'gamepad', { name: m[1]! });
  if (raw === 'ლოგიკის გამოცდა') return out('logicExam', 'star');
  if (raw === 'ლოგიკის აკადემია') return out('logicAcademy', 'star');
  if (raw === 'ტკბილეული თუ ხრიკი — კანფეტის გადაცვლა') return out('candy', 'star');
  if ((m = raw.match(/^ტკბილეული თუ ხრიკი — სეზონის #(\d+) ადგილი$/))) return out('candySeason', 'trophy', { n: m[1]! });
  if ((m = raw.match(/^Weekly leaderboard #(\d+) reward$/))) return out('weekly', 'trophy', { n: m[1]! });
  if ((m = raw.match(/^Clan League #(\d+) — (.+)$/))) return out('league', 'shield', { n: m[1]!, name: m[2]! });
  if ((m = raw.match(/^King of Games (\S+) #(\d+)$/))) return out('king', 'crown', { season: m[1]!, n: m[2]! });

  if ((m = raw.match(/^ლეველი (\d+) — ჯილდო$/))) return out('levelUp', 'star', { n: m[1]! });

  const icon: TxIcon = tx.type === 'gift_sent' || tx.type === 'gift_received' ? 'gift' : tx.type === 'refund' ? 'refresh' : tx.type === 'daily_reward' ? 'sun' : 'coin';
  return out(null, icon);
}

/** A row nobody has taught us: Georgian words are a fine title; anything else goes under the type's name. */
export const isGeorgian = (s: string): boolean => /[\u10A0-\u10FF]/.test(s);

export type Flow = 'all' | 'in' | 'out';
export const byFlow = <T extends { amount: number }>(list: T[], f: Flow): T[] => (f === 'all' ? list : list.filter(t => (f === 'in' ? t.amount >= 0 : t.amount < 0)));

export function totals(list: { amount: number }[]): { income: number; expense: number } {
  let income = 0, expense = 0;
  for (const t of list) { if (t.amount >= 0) income += t.amount; else expense -= t.amount; }
  return { income, expense };
}

/** Rows in the order given (newest first), cut at each change of day (the viewer's own clock). */
export function byDay<T extends { createdAt: number }>(list: T[]): { day: number; rows: T[] }[] {
  const out: { day: number; rows: T[] }[] = [];
  for (const t of list) {
    const d = new Date(t.createdAt);
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(t); else out.push({ day, rows: [t] });
  }
  return out;
}
