import type { OneRole, OneStep, OneInfo, OneChron, OneAct } from '@/types/one';

/**
 * ერთი ღამე — EVERY player-facing text of the game's screens, in one file (the server's own sentences — errors, the AI
 * prompt — are in server/src/services/oneStrings.ts; client and server are separate packages). Names of players
 * are never declined (a name may be anything), so a sentence puts them in the nominative, after a colon or a dash.
 */

export const S = {
  title: 'ერთი ღამე',
  tagline: 'მხოლოდ ერთი ღამე. როლები იცვლება სიბნელეში. დილით შეიძლება თავადაც არ იცოდე, ვინ ხარ.',
  hubSub: 'მხოლოდ ერთი ღამე · როლები იცვლება სიბნელეში · 3–10 მოთამაშე, ~10 წუთი',
  keywords: 'ერთი ღამე მაფია ბარათები როლები ჯიბგირი დეტექტივი ინტრიგანი ღამე ნიღბები one night werewolf სწრაფი მაფია',
  homeLine: 'ერთი ღამე, ერთი დღე, ერთი კენჭისყრა. იგებს ბოლო ბარათი, არა პირველი!',
  homeSub: '3–10 მოთამაშე · ხმით · ყურებაც შეიძლება',
  play: '🌙 თამაში ონლაინ',
  playSub: 'ოთახი 3–10 მოთამაშემდე · ხმით · ყურებაც შეიძლება',
  how: '📖 როგორ ვთამაშობთ',
  rooms: 'ოთახები', roomsWatchSub: 'უყურე და მოუსმინე',
  playCard: 'თამაში', playCardSub: 'შექმენი ოთახი ან შეუერთდი მეგობრებს',
  watchCard: 'ყურება', watchCardSub: 'უყურე და მოუსმინე — შენი ხმა არავის ესმის',
  newRoom: '＋ ახალი ოთახი', newRoomSub: '3-დან 10 მოთამაშემდე · ხმით · ყურებაც შეიძლება',
  join: 'შესვლა', watch: 'ყურება', codeLabel: 'ოთახის კოდი',
  openRooms: 'ღია ოთახები', noOpenRooms: 'ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.',
  watchRooms: 'საყურებელი ოთახები', noWatchRooms: 'ახლა საყურებელი ოთახი არ არის.',
  closed: 'ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.',
  stLobby: 'ლობი', stPlay: '● მიმდინარეობს', stResults: 'შედეგი',
  room: 'ოთახი', roomSub: 'მოიწვიე მეგობრები კოდით', spectating: 'უყურებ და უსმენ', result: 'შედეგი',
  tapCopy: 'დააჭირე — დაკოპირდება', copied: 'დაკოპირდა ✓',
  voiceListen: '🎧 მხოლოდ მოსმენა',
  hostWaits: 'ჰოსტი დაიწყებს თამაშს…', waitHost: 'ჰოსტს ელოდები…', startBtn: '🌙 თამაშის დაწყება',
  playersCount: (n: number, max: number) => `${n}/${max} · მინიმუმ 3`,
  you: ' · შენ',
  people: 'მოთამაშეები',
  returnPill: 'თამაშთან დაბრუნება',
  pillLobby: (n: number, max: number) => `ლობი · ${n}/${max}`, pillWatch: '👁 უყურებ', pillNight: '🌙 ღამე', pillDay: '☀️ დღე', pillVote: '🗳 კენჭისყრა', pillResult: 'შედეგი',

  // host settings
  settings: '⚙️ პარამეტრები', settingsHost: '⚙️ პარამეტრები (შენ ირჩევ)', settingsGuest: '⚙️ ჰოსტის პარამეტრები',
  setRoles: 'როლები', setAuto: '⚖️ ავტომატური', setManual: '✋ ხელით',
  setDay: 'დღის განხილვა', setStep: 'ღამის ეტაპი', sec: (n: number) => `${n} წმ`, min: (n: number) => `${n} წთ`,
  setAi: '📜 „ღამის ამბავი" (AI)', setAiOn: 'ჩართულია', setAiOff: 'გამორთულია',
  aiMissing: 'AI-ს ამბავი ამ სერვერზე ჯერ ჩართული არ არის.',
  setNarrate: '🔊 ხმოვანი თხრობა', setNarrateOn: 'ჩართულია', setNarrateOff: 'გამორთულია',
  cards: (have: number, need: number) => `ბარათები: ${have} / ${need}`,
  autoNote: 'ავტომატური ნაკრები ყოველთვის მოიცავს 2 მაფიოზს, დეტექტივს, ჯიბგირს და ინტრიგანს.',
  rolesInGame: 'როლები თამაშში', rolesBtn: '🎴 როლები თამაშში', rolesShort: '🎴 როლები', rolesHint: 'ვის რა აქვს — არ ჩანს. შეეხე როლს აღწერისთვის.',
  inMiddle: 'შუაში 3 ბარათია — არავის ეკუთვნის',
  countOf: (n: number) => `×${n}`,

  // phases
  phDeal: 'ბარათების დარიგება', phNight: 'ღამე', phDay: 'დღე', phVote: 'კენჭისყრა', phReveal: 'გახსნა', phResults: 'შედეგი',
  dealTitle: 'შენი ბარათი', dealSub: (n: number) => `დაიმახსოვრე! ${n} წამში დაიმალება`, dealHidden: 'ბარათი დაიმალა', dealSpec: 'ბარათები ნაწილდება…',
  nightSleep: 'ქალაქს სძინავს…', nightSub: 'თვალები დახუჭე და უსმინე',
  yourTurn: '🌙 შენი ღამეა', youWake: 'გაიღვიძე',
  step: (i: number, n: number) => `ეტაპი ${i} / ${n}`,
  nightNow: 'ღამე', nightStart: '🌙 ღამე დაიწყო', dealBanner: '🎴 ბარათები დარიგდა',
  dayStart: '☀️ დღე დაიწყო', voteStart: (s: number) => `🗳 კენჭისყრა დაიწყო — ${s} წმ`, revealStart: '🗳 ხმები იხსნება', deathStart: '💀 შედეგი',
  dayWarn: (s: number) => `⏳ კენჭისყრამდე ${s} წამია!`, allReady: (s: number) => `✓ ყველა მზადაა — კენჭისყრა იწყება ${s}…`,
  allVoted: 'ყველამ მისცა ხმა — ხმები იხსნება…',
  noVoteFrom: 'ხმა არ მიუცია',
  notVotedYet: 'ჯერ არ უკენჭავთ', noOneWaits: 'ყველა გადაწყვიტა',
  voteSaved: (name: string) => `✓ შენი ხმა: ${name}`, voteNone: 'აირჩიე ერთი მოთამაშე',
  continueBtn: 'გაგრძელება ▶', continueOn: '✓ ველოდები სხვებს', continueN: (a: number, b: number) => `გააგრძელა ${a} / ${b}`, autoIn: (s: number) => `ავტომატურად გაგრძელდება ${s} წმ-ში`,
  deathTitle: 'კენჭისყრის შედეგი', deathLeft: 'მიმდინარე',
  nightWho: (who: string) => `ღამე: ${who}…`,
  daySub: 'ილაპარაკეთ, შეადარეთ, იცრუეთ — ბარათებს არავინ უყურებს',
  readyBtn: '🗳 მზად ვარ კენჭისყრისთვის', readyOn: '✓ მზად ვარ — ველოდები სხვებს', readyN: (a: number, b: number) => `მზად არის ${a} / ${b}`,
  notesBtn: '📓 რა ვიცი', notesTitle: 'შენი ჩანაწერები', notesNone: 'ჯერ არაფერი',
  voteTitle: 'ვინ უნდა მოკვდეს?', voteSub: 'ფარული ხმა — სხვა მოთამაშეზე. ორი ხმა მაინც სჭირდება.',
  voted: '✓ ხმა მიცემულია', change: 'შეგიძლია შეცვალო', votedN: (a: number, b: number) => `ხმა მისცა ${a} / ${b}`,
  voteSpec: 'მოთამაშეები ფარულად იღებენ გადაწყვეტილებას…',
  revealTitle: 'ხმები იხსნება…',
  noDeaths: 'არავინ მოკვდა — არავის ჰქონია ორი ხმა',
  died: 'მოკვდა', diedHunter: (name: string) => `🏹 მონადირემ თან წაიყვანა: ${name}`,
  votes: (n: number) => `${n} ხმა`,
  sleepWait: 'მძინარეები ელოდებიან…',
  actNotYet: 'ეს ეტაპი სხვას ეკუთვნის. თვალები დახუჭული გქონდეს.',

  // actions
  actLone: 'შენ ერთადერთი მაფიოზი ხარ. ერთ შუა ბარათს შეგიძლია შეხედო:',
  actDetective: 'შეხედე ერთი მოთამაშის ბარათს ან ორ შუა ბარათს:',
  actDetPlayer: '👤 მოთამაშე', actDetMid: '🂠 ორი შუა ბარათი', actDetMidPick: 'აირჩიე ორი შუა ბარათი', actConfirm: 'დადასტურება',
  actPickpocket: 'აირჩიე, ვისი ბარათი გინდა წაიღო. შენ მას დაინახავ და მისი გუნდის წევრი გახდები:',
  actIntriguer: 'აირჩიე ორი სხვა მოთამაშე — მათი ბარათები გაიცვლება. არც ერთს არ ნახავ:',
  actIntrigPicked: (n: number) => `არჩეულია ${n} / 2`,
  actDrunk: 'აირჩიე შუა ბარათი — შენი ბარათი მასთან გაიცვლება. ახალს ვერ ნახავ:',
  actDone: 'შესრულებულია ✓', actDoneWait: 'ეტაპი დასრულდება დროზე — არ იჩქარო',
  midCard: (i: number) => `შუა ბარათი №${i + 1}`,
  timeoutNote: 'თუ დრო გავა, არჩევანი შემთხვევით შესრულდება.',

  // results
  winTown: 'ქალაქი იმარჯვებს', winMafia: 'მაფია იმარჯვებს', winJester: 'ჯამბაზი იმარჯვებს', winInformant: 'ინფორმატორი მარტო იმარჯვებს', winNobody: 'არავინ იმარჯვებს',
  youWon: 'შენ მოიგე! 🎉', youLost: 'ამჯერად არა 😔',
  start: 'დასაწყისი', final: 'ბოლო ბარათი', middle: 'შუა ბარათები',
  deadMark: '💀', winMark: '🏆',
  chronTitle: '📜 ღამის ქრონიკა', chronPlay: '▶ თავიდან', chronPause: '⏸', chronNext: '⏭', chronPrev: '⏮', chronStart: 'ღამე იწყება — ბარათები ასე იყო განაწილებული',
  chronEnd: 'დილა გათენდა…', chronNothing: 'ამ ღამეს არაფერი მომხდარა',
  storyTitle: '🌙 ღამის ამბავი', storyPending: 'მთხრობელი წერს ამბავს…', storyAi: 'დაწერა AI-მ',
  again: '🌙 კიდევ ერთი ღამე', shareTitle: 'ერთი ღამე · voidmafia.online',
  resultsFoot: 'ყველა ლობიში დაბრუნდება 3 წუთში — ჯერ ქრონიკა ნახე',
  by: (n: string) => `ჰოსტი: ${n}`,
} as const;

export interface RoleMeta { name: string; plural: string; emoji: string; team: 'town' | 'mafia' | 'jester'; color: string; short: string; long: string }
const TOWN = '#5eead4', MAFIA = '#fb7185', JESTER = '#fbbf24';

export const ROLE: Record<OneRole, RoleMeta> = {
  mafia: { name: 'მაფიოზი', plural: 'მაფიოზები', emoji: '🎩', team: 'mafia', color: MAFIA, short: 'ღამით ხედავს მეორე მაფიოზს',
    long: 'ღამით მაფიოზები ერთმანეთს ხედავენ. თუ მოთამაშეებში მხოლოდ ერთი მაფიოზია, მას შეუძლია ერთ შუა ბარათს შეხედოს. იგებს, თუ ბოლოს მაფიოზი არავინ მოკვდა.' },
  informant: { name: 'ინფორმატორი', plural: 'ინფორმატორი', emoji: '🐀', team: 'mafia', color: MAFIA, short: 'იცნობს მაფიოზებს, მათთვის უცნობია',
    long: 'ღამით ხედავს, ვინ არის მაფიოზი. მაფიოზებმა მისი არსებობა არ იციან. იგებს მაფიასთან ერთად; თუ მაფიოზი მოთამაშეებში არ არის, მარტო იგებს, როცა სხვა ვინმე მოკვდება.' },
  brother: { name: 'ძმა', plural: 'ძმები', emoji: '👬', team: 'town', color: TOWN, short: 'ღამით ხედავს მეორე ძმას',
    long: 'ძმები ღამით ერთმანეთს ცნობენ და ერთმანეთს ენდობიან. ქალაქის მხარეზე არიან.' },
  detective: { name: 'დეტექტივი', plural: 'დეტექტივი', emoji: '🕵️', team: 'town', color: TOWN, short: 'ერთი ბარათის ან ორი შუა ბარათის ნახვა',
    long: 'ღამით ერთი მოთამაშის ბარათს ათვალიერებს ან ორ შუა ბარათს უყურებს. ქალაქის მხარეზეა.' },
  pickpocket: { name: 'ჯიბგირი', plural: 'ჯიბგირი', emoji: '🧤', team: 'town', color: TOWN, short: 'სხვის ბარათს იპარავს და ხედავს',
    long: 'ღამით თავის ბარათს სხვა მოთამაშის ბარათთან ცვლის და ახალს ხედავს. ახალი ბარათის გუნდში გადადის, მაგრამ მისი ღამის მოქმედებას აღარ ასრულებს.' },
  intriguer: { name: 'ინტრიგანი', plural: 'ინტრიგანი', emoji: '🎭', team: 'town', color: TOWN, short: 'ორი სხვის ბარათს ცვლის, არ უყურებს',
    long: 'ღამით ორი სხვა მოთამაშის ბარათს ცვლის ერთმანეთში, ვერც ერთს ვერ ხედავს. ქალაქის მხარეზეა.' },
  drunk: { name: 'ლოთი', plural: 'ლოთი', emoji: '🍷', team: 'town', color: TOWN, short: 'თავის ბარათს შუასთან ცვლის, ვერ ხედავს',
    long: 'ღამით თავის ბარათს შუა ბარათთან ცვლის და ახალს ვერ ხედავს. დილით თავადაც არ იცის, ვინ არის.' },
  insomniac: { name: 'უძილო', plural: 'უძილო', emoji: '👁️', team: 'town', color: TOWN, short: 'ღამის ბოლოს ბარათს ამოწმებს',
    long: 'ღამის ბოლოს საკუთარ ბარათს უყურებს და იგებს, შეიცვალა თუ არა. ქალაქის მხარეზეა.' },
  hunter: { name: 'მონადირე', plural: 'მონადირე', emoji: '🏹', team: 'town', color: TOWN, short: 'მოკვდება და თან გაიყოლებს',
    long: 'თუ კენჭისყრით მოკვდა, მას ისიც მიჰყვება, ვისაც თვითონ მისცა ხმა. ქალაქის მხარეზეა. ღამით არაფერს აკეთებს.' },
  jester: { name: 'ჯამბაზი', plural: 'ჯამბაზი', emoji: '🤡', team: 'jester', color: JESTER, short: 'იგებს, თუ ის მოკვდება',
    long: 'არც ქალაქის მხარეზეა, არც მაფიის. იგებს მხოლოდ მაშინ, თუ კენჭისყრით დაიღუპა; მაშინ მაფია წაგებულია.' },
  citizen: { name: 'მოქალაქე', plural: 'მოქალაქეები', emoji: '🏠', team: 'town', color: TOWN, short: 'ღამით არაფერს აკეთებს',
    long: 'ღამით არაფერს აკეთებს და მშვიდად სძინავს. ქალაქის მხარეზეა: იგებს, თუ ერთი მაფიოზი მაინც მოკვდა.' },
};
export const TEAM_LABEL = { town: 'ქალაქი', mafia: 'მაფია', jester: 'ჯამბაზი' } as const;
export const ROLE_ORDER: OneRole[] = ['mafia', 'informant', 'brother', 'detective', 'pickpocket', 'intriguer', 'drunk', 'insomniac', 'hunter', 'jester', 'citizen'];
export const MAX_COPIES: Record<OneRole, number> = { mafia: 2, informant: 1, brother: 2, detective: 1, pickpocket: 1, intriguer: 1, drunk: 1, insomniac: 1, hunter: 1, jester: 1, citizen: 3 };

/** What is said aloud (and shown) when each role wakes: the same for everybody, whether the role is in the game or not. */
export const NARRATE: Record<OneStep, string> = {
  mafia: 'მაფიოზებო, გაიღვიძეთ. დაინახეთ ერთმანეთი.',
  informant: 'ინფორმატორო, გაიღვიძე. ნახე, ვინ არიან მაფიოზები.',
  brother: 'ძმებო, გაიღვიძეთ და ერთმანეთს გაუღიმეთ.',
  detective: 'დეტექტივო, გაიღვიძე. ვის ბარათს შეხედავ?',
  pickpocket: 'ჯიბგირო, გაიღვიძე. ვის ბარათს მოიპარავ?',
  intriguer: 'ინტრიგანო, გაიღვიძე. რომელ ორ ბარათს გაცვლი?',
  drunk: 'ლოთო, გაიღვიძე. აირჩიე შუა ბარათი.',
  insomniac: 'უძილოვ, გაიღვიძე. შეხედე შენს ბარათს.',
};
export const STEP_HEAD: Record<OneStep, string> = {
  mafia: 'მაფიოზები იღვიძებენ', informant: 'ინფორმატორი იღვიძებს', brother: 'ძმები იღვიძებენ', detective: 'დეტექტივი იღვიძებს',
  pickpocket: 'ჯიბგირი იღვიძებს', intriguer: 'ინტრიგანი იღვიძებს', drunk: 'ლოთი იღვიძებს', insomniac: 'უძილო იღვიძებს',
};
/** The night header: "ღამე: მაფიოზები გაიღვიძეთ…" */
export const STEP_WAKE: Record<OneStep, string> = {
  mafia: 'მაფიოზები გაიღვიძეთ', informant: 'ინფორმატორო, გაიღვიძე', brother: 'ძმებო, გაიღვიძეთ', detective: 'დეტექტივო, გაიღვიძე',
  pickpocket: 'ჯიბგირო, გაიღვიძე', intriguer: 'ინტრიგანო, გაიღვიძე', drunk: 'ლოთო, გაიღვიძე', insomniac: 'უძილოვ, გაიღვიძე',
};
export const NARRATE_NIGHT = 'ქალაქს ჩაეძინა. ყველამ თვალები დახუჭოს.';
export const NARRATE_DAY = 'დილა გათენდა. ქალაქი იღვიძებს. განიხილეთ.';
export const NARRATE_VOTE = 'დრო ამოიწურა. ხმა მიეცით.';

const isA = (r: OneRole) => ROLE[r].name + 'ა';
/** "<name> is now <role>" — the role name takes the verb ending (მაფიოზი → მაფიოზია). */
const is = isA;

export function noteText(i: OneInfo, nm: (id: string) => string): { icon: string; text: string; role?: OneRole } {
  switch (i.k) {
    case 'start': return { icon: '🎴', text: 'შენი საწყისი ბარათი', role: i.role };
    case 'mafia': return { icon: '🕴️', text: `მეორე მაფიოზი: ${i.mates.map(nm).join(', ')}` };
    case 'lone': return { icon: '🕴️', text: `${S.midCard(i.idx)}`, role: i.role };
    case 'informant': return { icon: '🐀', text: i.mafia.length ? `მაფიოზები: ${i.mafia.map(nm).join(', ')}` : 'მოთამაშეებს შორის მაფიოზი არ არის — ორივე ბარათი შუაშია' };
    case 'brother': return { icon: '👬', text: i.mates.length ? `შენი ძმა: ${i.mates.map(nm).join(', ')}` : 'შენი ძმა შუა ბარათებშია' };
    case 'det-player': return { icon: '🕵️', text: `${nm(i.id)}:`, role: i.role };
    case 'det-mid': return { icon: '🕵️', text: i.seen.map(s => `${S.midCard(s.idx)}: ${ROLE[s.role].name}`).join(' · ') };
    case 'pick': return { icon: '🧤', text: 'მოიპარე ბარათი — ახლა შენ ხარ:', role: i.role };
    case 'insomnia': return { icon: '👁️', text: i.changed ? 'შენი ბარათი შეიცვალა! ახლა შენ ხარ:' : 'შენი ბარათი არ შეცვლილა. შენ ხარ:', role: i.role };
  }
}

/** The chronicle: one step as lines of text (names in the nominative). `after` is the table when the step was over. */
export function chronLines(c: OneChron, nm: (id: string) => string): { icon: string; head: string; lines: string[] } {
  const now = (id: string) => `${nm(id)} ახლა ${is(c.after.seats[id]!)}`;
  switch (c.k) {
    case 'mafia':
      return c.by.length > 1
        ? { icon: '🕴️', head: `მაფიოზები ერთმანეთს ხედავენ: ${c.by.map(nm).join(' და ')}`, lines: [] }
        : { icon: '🕴️', head: `მარტოხელა მაფიოზი ${nm(c.by[0]!)} შუა ბარათს უყურებს`, lines: [`${S.midCard(c.idx ?? 0)}: ${ROLE[c.role ?? 'citizen'].name}`] };
    case 'informant': return { icon: '🐀', head: `ინფორმატორი ${nm(c.by)} მაფიოზებს ეძებს`, lines: [c.saw.length ? `ნახა: ${c.saw.map(nm).join(', ')}` : 'მოთამაშეებში მაფიოზი არ იყო'] };
    case 'brother': return { icon: '👬', head: c.by.length > 1 ? `ძმები ერთმანეთს ცნობენ: ${c.by.map(nm).join(' და ')}` : `ძმა ${nm(c.by[0]!)} მარტოა`, lines: c.by.length > 1 ? [] : ['მეორე ძმა შუა ბარათებშია'] };
    case 'detective':
      return c.player
        ? { icon: '🕵️', head: `დეტექტივი ${nm(c.by)} ათვალიერებს მოთამაშეს: ${nm(c.player)}${c.auto ? ' (შემთხვევით)' : ''}`, lines: [`ბარათი: ${ROLE[c.saw[0]!].name}`] }
        : { icon: '🕵️', head: `დეტექტივი ${nm(c.by)} ორ შუა ბარათს უყურებს${c.auto ? ' (შემთხვევით)' : ''}`, lines: c.saw.map((r, i) => `${S.midCard(c.mid![i]!)}: ${ROLE[r].name}`) };
    case 'pickpocket':
      return { icon: '🧤', head: `ჯიბგირი ${nm(c.by)} ბარათს იპარავს: ${nm(c.target)}${c.auto ? ' (შემთხვევით)' : ''}`, lines: [now(c.by), now(c.target)] };
    case 'intriguer':
      return c.skipped
        ? { icon: '🎭', head: `ინტრიგანი ${nm(c.by)} არაფერს აკეთებს`, lines: [] }
        : { icon: '🎭', head: `ინტრიგანი ${nm(c.by)} ბარათებს ცვლის: ${nm(c.a!)} ⇄ ${nm(c.b!)}`, lines: [now(c.a!), now(c.b!)] };
    case 'drunk':
      return { icon: '🍷', head: `ლოთი ${nm(c.by)} ბარათს ცვლის შუასთან (${S.midCard(c.idx)})${c.auto ? ' (შემთხვევით)' : ''}`, lines: [`${now(c.by)} — თავადაც არ იცის`] };
    case 'insomniac':
      return { icon: '👁️', head: `უძილო ${nm(c.by)} თავის ბარათს ამოწმებს`, lines: [c.changed ? `ბარათი შეცვლილი იყო — ახლა ${ROLE[c.role].name}` : 'ბარათი უცვლელი იყო'] };
  }
}

export const ACT_PROMPT: Record<OneAct, string> = { lone: S.actLone, detective: S.actDetective, pickpocket: S.actPickpocket, intriguer: S.actIntriguer, drunk: S.actDrunk };

export const GUIDE = {
  title: 'ერთი ღამე',
  cards: [
    { icon: '🎴', text: 'ყველა ფარულად იღებს ბარათს — როლს. 3 ბარათი შუაში რჩება. 8 წამს უყურებ შენსას, მერე იმალება.' },
    { icon: '🌙', text: 'ღამით როლები რიგრიგობით იღვიძებენ: მაფიოზები, დეტექტივი, ჯიბგირი… ბარათები იცვლება, დილით შეიძლება თავადაც არ იცოდე, ვინ ხარ.' },
    { icon: '☀️', text: 'დღეს ილაპარაკეთ და ჩატში გაარკვიეთ, ვინ ვინ არის. შეგიძლია იცრუო!' },
    { icon: '🗳', text: 'ერთი ფარული კენჭისყრა. ვინც მეტ ხმას მიიღებს (მინიმუმ 2), კვდება.' },
    { icon: '🏆', text: 'იგებს ბოლო ბარათის გუნდი: ქალაქი იგებს, თუ მაფიოზი მოკვდა. ჯამბაზი იგებს, თუ თვითონ მოკვდა.' },
  ],
};
