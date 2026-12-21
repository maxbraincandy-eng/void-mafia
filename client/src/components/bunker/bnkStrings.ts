import type { BnkCat, BnkSpecial, BnkPhase, BnkVerdict } from '@/types/bnk';

/**
 * ბუნკერი — EVERY player-facing text of the game's screens, in one file (the server's own sentences — errors, the table log, the AI
 * prompts — are in server/src/services/bnkStrings.ts; client and server are separate packages). Names of players are never
 * declined (a name may be anything), so a sentence puts them in the nominative, after a colon or a dash.
 */

export const S = {
  title: 'ბუნკერი',
  hubSub: 'კატასტროფა მოხდა. ბუნკერში ყველა ვერ ჩაეტევა. დაამტკიცე, რომ შენ გჭირდებიან.',
  keywords: 'ბუნკერი კატასტროფა გადარჩენა ბარათები კენჭისყრა პროფესია ფობია ჯანმრთელობა ჰობი ბარგი ფაქტი მაფია ხმა bunker survival apocalypse vote',
  tagline: 'კატასტროფა მოხდა. ბუნკერი ყველას ვერ დაიტევს. გახსენი ბარათები, დაარწმუნე სხვები და გადარჩი.',
  homeSub: '4–12 მოთამაშე · ხმით · ყურებაც შეიძლება',
  play: '☢️ თამაში ონლაინ',
  playSub: 'ოთახი 4–12 მოთამაშემდე · ბოტებით · ხმით · ყურებაც შეიძლება',
  how: '📖 როგორ ვთამაშობთ',
  rooms: 'ოთახები', roomsWatchSub: 'უყურე და მოუსმინე',
  playCard: 'თამაში', playCardSub: 'შექმენი ოთახი ან შეუერთდი მეგობრებს',
  watchCard: 'ყურება', watchCardSub: 'უყურე და მოუსმინე — შენი ხმა არავის ესმის',
  newRoom: '＋ ახალი ოთახი', newRoomSub: '4-დან 12 მოთამაშემდე · ბოტებით · ხმით',
  join: 'შესვლა', watch: 'ყურება', codeLabel: 'ოთახის კოდი',
  openRooms: 'ღია ოთახები', noOpenRooms: 'ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.',
  watchRooms: 'საყურებელი ოთახები', noWatchRooms: 'ახლა საყურებელი ოთახი არ არის.',
  closed: 'ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.',
  stLobby: 'ლობი', stPlay: '● მიმდინარეობს', stResults: 'შედეგი',
  room: 'ოთახი', roomSub: 'მოიწვიე მეგობრები კოდით', spectating: 'უყურებ და უსმენ', result: 'შედეგი',
  tapCopy: 'დააჭირე — დაკოპირდება', copied: 'დაკოპირდა ✓',
  noVoteRound: 'ამ რაუნდში კენჭისყრა არ არის — ბარათი შეინახე შემდეგი რაუნდისთვის.',
  voiceListen: '🎧 მხოლოდ მოსმენა',
  voiceClosed: '🔇 ხმა დახურულია — საუბარი მხოლოდ განხილვისას და შენს რიგზეა', voiceOther: (n: string) => `🔇 შენი ხმა დახურულია — ახლა ${n}-ს ჯერია`,
  voiceMeTurn: '🎙 შენი ჯერია', voiceFixing: (n: string) => `🎙 ${n}-ს კავშირი აღდგება…`, voiceWarmTap: '🎙 შენი ჯერი მალე დგება — შეეხე აქ, რომ მიკროფონი მზად იყოს', voiceNowSpeaking: (n: string) => `🎙 ახლა ლაპარაკობს: ${n}`,
  hostWaits: 'ჰოსტი დაიწყებს თამაშს…', waitHost: 'ჰოსტს ელოდები…', startBtn: '☢️ თამაშის დაწყება',
  playersCount: (n: number, max: number) => `${n}/${max} · მინიმუმ 4`,
  capLine: (n: number, cap: number) => `${n} მოთამაშე · ბუნკერში ჩაეტევა ${cap}`,
  you: ' · შენ', people: 'მოთამაშეები',
  returnPill: 'თამაშთან დაბრუნება',
  pillLobby: (n: number, max: number) => `ლობი · ${n}/${max}`, pillWatch: '👁 უყურებ', pillResult: 'შედეგი',
  pillRound: (r: number, label: string) => `რაუნდი ${r} · ${label}`,

  // host settings
  settings: '⚙️ პარამეტრები', settingsHost: '⚙️ პარამეტრები (შენ ირჩევ)', settingsGuest: '⚙️ ჰოსტის პარამეტრები',
  setRounds: 'რაუნდები', setAuto: 'ავტომატური', setSpeech: 'სიტყვის დრო', setDisc: 'განხილვა',
  sec: (n: number) => `${n} წმ`, min: (n: number) => `${n} წთ`,
  setSpecial: '⚡ სპეციალური ბარათები', setOn: 'ჩართულია', setOff: 'გამორთულია',
  setHide: '🂠 ბარათები დაფარულია — თავადაც არ იცი, სანამ არ გახსნი', setHideNote: 'თავისი ბარათის ტექსტს მოთამაშე მხოლოდ მაშინ ხედავს, როცა ხსნის (მაშინ ყველა ხედავს). ხმამაღლა ვეღარავინ წაიკითხავს საკუთარ ბარათებს.',
  blindCard: 'დახურულია — ტექსტს გახსნისას ნახავ', blindMark: '🂠 დაფარულია', spSelf: 'ჩემი (ფარულად)',
  setNarrate: '🔊 ხმოვანი ნარაცია', setNarrateNote: 'კატასტროფასა და ეპილოგს ხმამაღლა წაიკითხავს (თუ ტელეფონს ქართული ხმა აქვს).',
  roundsNow: (r: number, plan: number[]) => `${r} რაუნდი · წასვლები: ${plan.join(' · ')}`,
  speechNow: (a: number, b: number) => `პირველ რაუნდში ${a} წმ, შემდეგ ${b} წმ`,

  // phases and the play screen
  phSetup: 'ბუნკერი ემზადება', phIntro: 'კატასტროფა', phReveal: 'ბარათების გახსნა', phSpeech: 'სიტყვა', phDiscussion: 'განხილვა', phVote: 'კენჭისყრა',
  phDefense: 'თავის დაცვა', phRevote: 'განმეორებითი კენჭისყრა', phOutcome: 'შედეგი', phLast: 'ბოლო სიტყვა', phEnding: 'ბუნკერი იკეტება',
  round: (r: number, of: number, extra: number) => (extra > 0 ? `დამატებითი რაუნდი ${extra}` : `რაუნდი ${r}/${of}`),
  seats: (cap: number, alive: number) => `🚪 ${cap} ადგილი · დარჩა ${alive}`,
  leaving: (n: number) => `⛔ ამ რაუნდში მიდის: ${n}`,
  infoBtn: 'ბუნკერი და კატასტროფა', logBtn: 'მოვლენები', peopleBtn: 'მოთამაშეები',
  setupTitle: 'ბუნკერი ემზადება…', setupSub: 'კატასტროფა იწერება, ბარათები ნაწილდება.',
  introReady: 'მზად ვარ', introWait: (n: number, all: number) => `მზადაა: ${n}/${all}`,
  introYears: (y: number) => `${y} წელი ბუნკერში`,
  catastrophe: 'კატასტროფა', outside: 'გარეთ', bunker: 'ბუნკერი', bunkerSize: 'ზომა', supplies: 'მარაგი', facilities: 'ობიექტები', problem: 'პრობლემა',
  revealTitle: 'გახსენი ერთი ბარათი', revealTitle1: 'პროფესია უკვე ღიაა — გახსენი კიდევ ერთი ბარათი',
  revealSub: 'სხვები მხოლოდ გახსნილ ბარათებს ხედავენ.', revealDone: 'ბარათი გახსენი ✓', revealWait: (n: number) => `ელოდები: ${n}`,
  openBtn: 'გახსნა', openAsk: 'გავხსნა ეს ბარათი ყველასთვის?',
  mineTitle: 'ჩემი ბარათები', hidden: 'დაფარულია', open: 'ღიაა ყველასთვის',
  speakerNow: 'ახლა ლაპარაკობს', speakerMe: 'შენი რიგია!', speakerDone: 'დავამთავრე', speakerOf: (i: number, n: number) => `${i}/${n}`,
  defenseNow: 'თავს იცავს', lastNow: 'ბოლო სიტყვა', speechHint: 'მოუყევი ყველას, რატომ უნდა დარჩე ბუნკერში.',
  defenseHint: 'ხმები გაიყო — დაარწმუნე სხვები, რომ შენ გჭირდებიან.', lastHint: 'ბუნკერს ტოვებ. 20 წამი გაქვს, რომ დაემშვიდობო.',
  discTitle: 'ღია განხილვა', discSub: 'ილაპარაკეთ, იკამათეთ, ჰკითხეთ ერთმანეთს.', discReady: 'მზად ვარ კენჭისყრისთვის', discNotReady: 'ჯერ არა', discCount: (n: number, all: number) => `მზადაა: ${n}/${all}`,
  voteTitle: 'ფარული კენჭისყრა', voteSub: 'აირჩიე, ვინ უნდა დატოვოს ბუნკერი. ხმას შეცვლა შეიძლება დროის ამოწურვამდე.',
  voteLeave: (n: number) => (n === 1 ? 'ტოვებს 1 მოთამაშე' : `ტოვებს ${n} მოთამაშე`),
  voteMine: (name: string) => `✓ შენი ხმა მიღებულია: ${name}`, voteNone: 'ხმა ჯერ არ მიგიცია — აირჩიე მოთამაშე ქვემოთ', voted: 'ხმა მისცა', voteMark: 'შენი ხმა',
  voteCount: (n: number, all: number) => `ხმა მისცა: ${n}/${all}`, voteWaiting: (names: string) => `ელოდებიან: ${names}`, voteAll: 'ყველამ მისცა ხმა — ვითვლით…',
  voteSpectate: 'ხმას ფარულად აძლევენ — შედეგს ერთად ვნახავთ.',
  nextUp: (name: string) => `შემდეგი: ${name}`, lastOne: 'ეს ბოლო სიტყვაა',
  revoteTitle: 'განმეორებითი კენჭისყრა', revoteSub: 'არჩევა შეიძლება მხოლოდ თანაბარი ხმების მქონეთა შორის.',
  tieTitle: 'ხმები გაიყო!', tieSub: (slots: number) => (slots === 1 ? 'ერთ ადგილზე თანაბარი ხმები აქვთ:' : `${slots} ადგილზე თანაბარი ხმები აქვთ:`),
  outcomeTitle: 'კენჭისყრის შედეგი', outcomeLeaves: 'ტოვებს ბუნკერს', outcomeNone: 'ამ რაუნდში არავინ ტოვებს ბუნკერს.',
  outcomeCancel: 'კენჭისყრა გაუქმდა — არავინ ტოვებს ბუნკერს.', outcomeCarry: (n: number) => `ხმები ისევ გაიყო. ${n} ადგილი გადადის შემდეგ რაუნდზე.`,
  outcomeRandom: 'ხმები ისევ გაიყო — არჩევანი კენჭისყრით მოხდა.', votesN: (n: number) => `${n} ხმა`,
  carried: (n: number) => `გადმოსული ადგილები: ${n}`,
  outVotes: 'ვინ ვის მისცა ხმა',
  outCards: 'ბარათები, რომლებიც ბუნკერს გარეთ რჩება', outLastWord: 'შემდეგ — ბოლო სიტყვა',
  goOn: 'გაგრძელება', goOnWait: (n: number, all: number) => `ვუცდით დანარჩენებს · ${n}/${all}`, goOnAuto: (s: number) => `ავტომატურად გაგრძელდება ${s} წმ-ში`,
  // short banners at a change of phase
  bnRound: (r: number, of: number, extra: number) => (extra > 0 ? `დამატებითი რაუნდი ${extra}` : `რაუნდი ${r} / ${of}`),
  bnReveal: 'ყველა ხსნის ერთ ბარათს', bnSpeech: 'ყველას რიგ-რიგობით ვუსმენთ', bnDisc: 'ახლა ყველა ერთად ლაპარაკობს', bnVote: 'ფარული კენჭისყრა იწყება', bnRevote: 'კენჭისყრა მეორდება', bnDefense: 'თანაბარი ხმები — თავს იცავენ',
  bnOutcome: 'ხმები დათვლილია', bnLast: 'ბუნკერს ტოვებს — ბოლო სიტყვა', bnEnding: 'ბუნკერის კარი იხურება',
  bunkerFull: 'ბუნკერი სავსეა', writing: 'მთხრობელი ჯერ წერს…',
  setSummary: (rounds: number, a: number, b: number, d: number, special: boolean, hideOwn = false) => `${rounds} რაუნდი · სიტყვა ${a}/${b} წმ · განხილვა ${d >= 60 ? `${Math.round(d / 6) / 10} წთ`.replace('.', ',') : `${d} წმ`} · ⚡ ${special ? 'ჩართულია' : 'გამორთულია'} · 🂠 ${hideOwn ? 'დაფარული ბარათები' : 'ღია ბარათები'}`,
  setChange: 'შეცვლა', setClose: 'დახურვა',
  endingTitle: 'ბუნკერის კარი იხურება…', endingSub: 'მთხრობელი წერს, როგორ წარიმართა ცხოვრება ბუნკერში.', endingSurvivors: 'ბუნკერში შედიან',
  out: '⛔ გაძევებულია', outRound: (r: number) => `გავიდა ${r}-ე რაუნდში`,
  ghostTitle: 'შენ ბუნკერს გარეთ ხარ 👻', ghostSub: 'ხედავ ყველაფერს. ჩატს მხოლოდ გამოთიშულები და მაყურებლები ხედავენ — მოთამაშეები ვერა.',
  tapPlayer: 'დააჭირე მოთამაშეს — ნახე მისი ბარათები',
  noneShown: 'ჯერ არაფერი გაუხსნია', cardsOf: (n: string) => `${n} — ბარათები`, menuBtn: 'მენიუ',
  votedMark: '✓', readyMark: '✓',
  speaking: '🎙', pickedMark: '✓',

  // special card
  spBtn: '⚡ სპეციალური ბარათი', spUsed: 'სპეციალური ბარათი გამოყენებულია', spNone: 'სპეციალური ბარათი არ გაქვს',
  spTitle: 'სპეციალური ბარათი', spUse: 'გამოყენება', spPickTarget: 'აირჩიე მოთამაშე', spPickCat: 'აირჩიე ბარათი', spPickMine: 'შენი ბარათი', spPickTheirs: 'მისი ბარათი',
  spOnce: 'ერთჯერადია — შეგიძლია გამოიყენო განხილვის ნებისმიერ ეტაპზე (კენჭისყრის გარდა).', spNotNow: 'კენჭისყრისას ვერ გამოიყენებ.', spOff: 'სპეციალური ბარათები გამორთულია.',
  spIntel: 'დაზვერვის შედეგები', spIntelRow: (n: string, cat: string, t: string) => `${n} · ${cat}: ${t}`,
  spImmune: '🛡 იმუნიტეტი ამ რაუნდში', spDouble: '✌️ ორმაგი ხმა ამ რაუნდში',
  spConfirm: 'დარწმუნებული ხარ? ბარათი ერთხელ გამოიყენება.',

  // results
  verdictTitle: 'ბუნკერის ბედი', epilogue: 'ეპილოგი', survivorsTitle: 'გადარჩნენ', eliminatedTitle: 'გაძევებულები', allCards: 'ყველა ბარათი',
  aiNote: 'ეპილოგი დაწერა ხელოვნურმა ინტელექტმა', rulesNote: 'ეპილოგი ავტომატურად შედგა თამაშის წესების მიხედვით',
  again: '☢️ კიდევ ერთი თამაში', shareTitle: 'ბუნკერი',
  youSurvived: '🎉 შენ ბუნკერში დარჩი!', youOut: 'შენ ბუნკერს გარეთ დარჩი.',
  catInfo: 'ბუნკერისა და კატასტროფის მონაცემები',
  logTitle: 'მოვლენები', logEmpty: 'ჯერ არაფერი მომხდარა.',
  narrateOn: '🔊', narrateOff: '🔇',
};

export const VERDICT_TEXT: Record<BnkVerdict, { word: string; emoji: string; color: string }> = {
  survived: { word: 'გადარჩნენ', emoji: '🌱', color: '#7ee081' },
  partly: { word: 'ნაწილობრივ გადარჩნენ', emoji: '🌓', color: '#f5b301' },
  failed: { word: 'ვერ გადარჩნენ', emoji: '💀', color: '#ff6b5e' },
};

export const CAT: Record<BnkCat, { name: string; emoji: string; color: string }> = {
  prof: { name: 'პროფესია', emoji: '🧰', color: '#f5b301' },
  bio: { name: 'ბიოლოგია', emoji: '🧬', color: '#7ee081' },
  health: { name: 'ჯანმრთელობა', emoji: '❤️‍🩹', color: '#ff6b7d' },
  hobby: { name: 'ჰობი', emoji: '🎨', color: '#4cc4ff' },
  phobia: { name: 'ფობია', emoji: '😱', color: '#c18bff' },
  bag: { name: 'ბარგი', emoji: '🎒', color: '#ff9f5e' },
  fact: { name: 'ფაქტი', emoji: '💡', color: '#5eead4' },
};
export const CAT_ORDER: BnkCat[] = ['prof', 'bio', 'health', 'hobby', 'phobia', 'bag', 'fact'];

/** Each special card: its name, a short description and what it needs (a player, one of my cards, one of their cards). */
export const SPECIAL: Record<BnkSpecial, { name: string; emoji: string; desc: string; target?: boolean; cat?: 'mine' | 'theirs' }> = {
  swap_card: { name: 'ბარათის შეცვლა', emoji: '🔄', desc: 'შენი ერთი დაფარული ბარათი შეიცვლება ახალი, შემთხვევითით.', cat: 'mine' },
  force_reveal: { name: 'იძულებითი გახსნა', emoji: '🔦', desc: 'აირჩიე მოთამაშე და ბარათის სახეობა — მას ახლავე უნდა გახსნას.', target: true, cat: 'theirs' },
  random_reveal: { name: 'შემთხვევითი გახსნა', emoji: '🎲', desc: 'არჩეული მოთამაშე გახსნის თავის შემთხვევით ერთ დაფარულ ბარათს.', target: true },
  immunity: { name: 'იმუნიტეტი', emoji: '🛡', desc: 'ამ რაუნდში შენს წინააღმდეგ მიცემული ხმები არ ჩაითვლება.' },
  swap_health: { name: 'ჯანმრთელობის გაცვლა', emoji: '🩺', desc: 'შენი და არჩეული მოთამაშის გახსნილი ჯანმრთელობის ბარათები ადგილს გაცვლიან.', target: true },
  double_vote: { name: 'ორმაგი ხმა', emoji: '✌️', desc: 'ამ რაუნდში შენი ხმა ორად ჩაითვლება.' },
  cancel_vote: { name: 'კენჭისყრის გაუქმება', emoji: '🚫', desc: 'ამ რაუნდის კენჭისყრა გაუქმდება და არავინ გავა. ადგილი შემდეგ რაუნდზე გადავა.' },
  veto: { name: 'ვეტო', emoji: '🤐', desc: 'არჩეული მოთამაშის ხმა ამ რაუნდში არ ჩაითვლება.', target: true },
  peek: { name: 'დაზვერვა', emoji: '🔍', desc: 'ფარულად ნახე ერთი მოთამაშის დაფარული ბარათი. სხვები არ გაიგებენ, რა ნახე.', target: true, cat: 'theirs' },
  fresh_start: { name: 'ახალი ცხოვრება', emoji: '✨', desc: 'შენი ყველა დაფარული ბარათი ახლით, შემთხვევითით შეიცვლება.' },
  exchange: { name: 'ბარათების გაცვლა', emoji: '🤝', desc: 'შენი დაფარული ბარათი ადგილს გაცვლის არჩეული მოთამაშის იმავე სახეობის დაფარულ ბარათთან.', target: true, cat: 'mine' },
};

export const PHASE_LABEL: Record<BnkPhase, string> = {
  setup: S.phSetup, intro: S.phIntro, reveal: S.phReveal, speech: S.phSpeech, discussion: S.phDiscussion, vote: S.phVote,
  defense: S.phDefense, revote: S.phRevote, outcome: S.phOutcome, last: S.phLast, ending: S.phEnding, results: S.result,
};
export const PHASE_EMOJI: Record<BnkPhase, string> = { setup: '⏳', intro: '☢️', reveal: '🃏', speech: '🎙', discussion: '💬', vote: '🗳', defense: '🛡', revote: '🗳', outcome: '⚖️', last: '🕯', ending: '🚪', results: '🏁' };

/** What the voice reads (if the host switched it on and the phone has a Georgian voice): the catastrophe at the start, the epilogue at the end. */
export const NARRATE = {
  intro: (title: string, description: string, outside: string, years: number) => `${title}. ${description} ${outside} ბუნკერში ${years} წელი მოგიწევთ დარჩენა.`,
  epilogue: (verdict: string, text: string) => `ბუნკერის ბედი: ${verdict}. ${text}`,
};

export const GUIDE = {
  title: 'ბუნკერი',
  cards: [
    { icon: '☢️', text: 'კატასტროფა მოხდა. ბუნკერში მოთამაშეების მხოლოდ ნახევარი ჩაეტევა. დანარჩენები უნდა წავიდნენ.' },
    { icon: '🃏', text: 'ყველას აქვს 7 ფარული ბარათი: პროფესია, ბიოლოგია, ჯანმრთელობა, ჰობი, ფობია, ბარგი და ფაქტი. ყოველ რაუნდში ხსნი ერთს. ჰოსტის პარამეტრით (ჩვეულებრივ ჩართულია) შენი დაუხსნელი ბარათების ტექსტს თავადაც ვერ ხედავ — ხედავ მხოლოდ სახეობას და გახსნისას ყველასთან ერთად გაიგებ; ამიტომ ბარათს არჩევ „ბრმად“.' },
    { icon: '🎙', text: 'თითოეულს აქვს დრო, რომ ილაპარაკოს — ამ დროს მხოლოდ მისი ხმა ისმის, დანარჩენების მიკროფონი დახურულია. მერე ყველა ერთად განიხილავს (ხმა ღიაა). დაარწმუნე სხვები, რომ ბუნკერს შენ სჭირდები.' },
    { icon: '🗳', text: 'ფარულად აძლევ ხმას ერთ მოთამაშეს. ვინც მეტ ხმას მიიღებს, ბუნკერს ტოვებს. თანაბარი ხმების დროს მოთამაშეები თავს იცავენ და კენჭისყრა მეორდება.' },
    { icon: '⚡', text: 'ყველას აქვს ერთი სპეციალური ბარათი: იმუნიტეტი, ორმაგი ხმა, ვეტო და სხვა. გამოიყენე გონივრულად — მხოლოდ ერთხელ.' },
    { icon: '📜', text: 'როცა ბუნკერში ზუსტად ნახევარი დარჩება, მთხრობელი გვეტყვის, გადარჩნენ თუ არა. ექიმი, ფერმერი და ახალი თაობა ძალიან მნიშვნელოვანია!' },
  ],
};
