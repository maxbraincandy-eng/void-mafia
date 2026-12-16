/**
 * აზაზელი — EVERY player-facing text of the game's screens, in one file (the server's own sentences — errors, the AI
 * prompt — are in server/src/services/oneStrings.ts; client and server are separate packages). Names of players
 * are never declined (a name may be anything), so a sentence puts them in the nominative, after a colon or a dash.
 */

export const S = {
  title: 'აზაზელი',
  tagline: 'ბოროტება ერთ-ერთ თქვენგანშია. ყოველ ღამე ის ახალ სხეულს ირჩევს. იპოვე და გამოდევნე.',
  hubSub: 'ბოროტება ერთ-ერთშია · ყოველ ღამე სხეულს იცვლის · 4–12 მოთამაშე',
  keywords: 'აზაზელი ეგზორცისტი დემონი ბოროტება შეპყრობილი რიტუალი ღამე საიდუმლო ჯგუფური თამაში მისტიკა ჰორორი',
  homeSub: '4–12 მოთამაშე · ხმით · ყურებაც შეიძლება',
  play: 'თამაში ონლაინ',
  playSub: 'ოთახი 4–12 მოთამაშემდე · ხმით · ყურებაც შეიძლება',
  how: '📖 როგორ ვთამაშობთ',
  rooms: 'ოთახები', roomsWatchSub: 'უყურე და მოუსმინე',
  playCard: 'თამაში', playCardSub: 'შექმენი ოთახი ან შეუერთდი მეგობრებს',
  watchCard: 'ყურება', watchCardSub: 'უყურე და მოუსმინე — შენი ხმა არავის ესმის',
  newRoom: '＋ ახალი ოთახი', newRoomSub: '4-დან 12 მოთამაშემდე · ხმით · ყურებაც შეიძლება',
  join: 'შესვლა', watch: 'ყურება', codeLabel: 'ოთახის კოდი',
  openRooms: 'ღია ოთახები', noOpenRooms: 'ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.',
  watchRooms: 'საყურებელი ოთახები', noWatchRooms: 'ახლა საყურებელი ოთახი არ არის.',
  closed: 'ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.',
  stLobby: 'ლობი', stPlay: '● მიმდინარეობს', stResults: 'შედეგი',
  room: 'ოთახი', roomSub: 'მოიწვიე მეგობრები კოდით', spectating: 'უყურებ და უსმენ', result: 'შედეგი',
  tapCopy: 'დააჭირე — დაკოპირდება', copied: 'დაკოპირდა ✓',
  voiceListen: '🎧 მხოლოდ მოსმენა',
  voiceClosed: '🔇 ხმა დახურულია კენჭისყრისას', voiceClosedNight: '🔇 ღამით ხმა დახურულია',
  musicBtn: 'მუსიკა / ფონი', soundBtn: 'ხმა',
  setAnyVoice: '🗣 ნებისმიერი ხმა (ამ მოწყობილობაზე)', setAnyVoiceNote: 'თუ ქართული ხმა არ არის, რუსული ან ინგლისური წაიკითხავს.', noGeoVoice: 'ამ მოწყობილობას ქართული ხმა არ აქვს',
  descentTitle: 'ბნელი ეშვება…',
  hostWaits: 'ჰოსტი დაიწყებს თამაშს…', waitHost: 'ჰოსტს ელოდები…', startBtn: '🕯 რიტუალის დაწყება',
  playersCount: (n: number, max: number) => (n < 4 ? `${n}/${max} · მინიმუმ 4` : `${n}/${max}`),
  you: ' · შენ',
  people: 'მოთამაშეები',
  returnPill: 'თამაშთან დაბრუნება',
  pillLobby: (n: number, max: number) => `ლობი · ${n}/${max}`, pillWatch: '👁 უყურებ', pillNight: '🌙 ღამე', pillDay: '☀️ დღე', pillVote: '🗳 კენჭისყრა', pillResult: '🏆 შედეგი',

  // host settings
  settingsHost: '⚙️ პარამეტრები (შენ ირჩევ)', settingsGuest: '⚙️ ჰოსტის პარამეტრები',
  setAzazels: 'აზაზელების რაოდენობა', setTwoNote: 'ორი აზაზელი მხოლოდ 7 ან მეტ მოთამაშეზეა.',
  setExorcist: '🕯 ეგზორცისტი', setExorcistOn: 'ჩართული', setExorcistOff: 'გამორთული',
  exorcistWhat: 'ყოველ ღამე ერთ ადამიანს იცავს — იმ ღამით აზაზელი მასში ვერ გადავა. ვინ არის, საიდუმლოა (ბოტიც შეიძლება იყოს).',
  exorcistWhatOff: 'ეგზორცისტის გარეშე ბოროტებას ვერავინ აჩერებს — თამაში უფრო მკაცრია.',
  exorcistSmall: '4 მოთამაშეზეც მუშაობს: 1 აზაზელი, 1 ეგზორცისტი, 2 მოქალაქე.',
  setGroup: 'პარამეტრები', setGroupOpen: 'დახურვა', setGroupEdit: 'შეცვლა', setGroupView: 'ნახვა',
  setSummary: (az: number, daySecs: number, night: number, extra: string) => `აზაზელი ×${az} · დღე ${daySecs % 60 === 0 ? `${daySecs / 60} წთ` : `${daySecs} წმ`} · ღამე ${night} წმ${extra}`,
  rolesBadgeIn: 'თამაშშია', rolesBadgeOut: 'არ არის',
  roleBarTitle: 'როლები ამ თამაშში',
  setDay: 'დღის განხილვა', setNight: 'ღამის ხანგრძლივობა', sec: (n: number) => `${n} წმ`, min: (n: number) => `${n} წთ`,
  setAi: '📜 ბნელი ამბავი ბოლოს (AI)', setAiOn: 'ჩართულია', setAiOff: 'გამორთულია',
  aiMissing: 'AI გასაღები ჯერ არ არის დაყენებული.',
  setNarrate: '🔊 ხმოვანი თხრობა', setNarrateOn: 'ჩართულია', setNarrateOff: 'გამორთულია',
  inTheGame: 'თამაშში იქნებიან',
  rolesInGame: 'როლები თამაშში', rolesShort: '🎭 როლები', rolesHint: 'აქ ჩანს, რომელი როლებია თამაშში — ვინ ვინ არის, საიდუმლოა.',
  countOf: (n: number) => `×${n}`,
  exorcistIn: 'ეგზორცისტი თამაშშია', exorcistOut: 'ეგზორცისტი თამაშში არ არის',

  // phases
  phDeal: 'რიტუალი იწყება', phNight: 'ღამე', phDay: 'დღე', phVote: 'კენჭისყრა', phRunoff: 'მეორე ტური', phReveal: 'ხმები', phExpel: 'გამოძევება',
  nightN: (n: number) => `ღამე ${n}`, dayN: (n: number) => `დღე ${n}`,
  nightStart: '🌙 ღამე ჩამოწვა…', dayStart: '☀️ გათენდა', voteStart: (s: number) => `🗳 კენჭისყრა — ${s} წმ`, runoffStart: '⚖️ მეორე ტური', revealStart: '🗳 ხმები იხსნება', expelStart: '⛧ გამოძევება',
  alive: (a: number, n: number) => `ცოცხალი ${a}/${n}`,
  dayWarn: (s: number) => `⏳ კენჭისყრამდე ${s} წამია!`, allReady: (s: number) => `✓ ყველა მზადაა — კენჭისყრა იწყება ${s} წამში`,
  allVoted: 'ყველამ მისცა ხმა — ხმები იხსნება…',
  noVoteFrom: 'ხმა არ მიუცია',
  notVotedYet: 'ჯერ არ უკენჭავთ',
  continueBtn: 'გაგრძელება ▶', continueOn: '✓ ველოდები სხვებს', continueN: (a: number, b: number) => `გააგრძელა ${a} / ${b}`, autoIn: (s: number) => `თავისით გაგრძელდება ${s} წამში`,

  // the deal and the morning: the private message about oneself
  dealTitle: 'რიტუალი იწყება', dealWait: 'სანთლები ინთება… თითოეულს მხოლოდ საკუთარი თავის შესახებ ეუბნებიან.',
  morningTitle: 'დილა', morningHint: 'ეს მხოლოდ შენ იცი',
  possessed: 'აზაზელმა აგირჩია', possessedSub: 'ბოროტება შენშია. დაიმალე, იცრუე და გადარჩი.',
  clear: 'შენში ბოროტება არ არის', clearSub: 'ახლა სუფთა ხარ. იპოვე, ვინ არის შეპყრობილი, სანამ აზაზელი ახალ სხეულს ეძებს.',
  youExorcist: 'შენ ხარ ეგზორცისტი', youExorcistSub: 'ყოველ ღამე ერთ ადამიანს იცავ. საკუთარ თავს ვერა.',
  youCitizen: 'შენ მოქალაქე ხარ',
  yourRole: 'შენი როლი', exorcistBadge: 'ეგზორცისტი', citizenBadge: 'მოქალაქე', exorcistNightHint: 'ღამით გამოჩნდება სანთლის არჩევანი — ვის იცავ.',
  ghostChatHint: 'მოჩვენებათა ჩატი — ცოცხლებს არ ესმით',
  ghostBannerGhost: 'გამოგდევნეს — უყურებ და უსმენ. შენი ჩატი ცალკეა (ცოცხლები ვერ ხედავენ), ხმით მხოლოდ უსმენ.',
  ghostBannerWatch: 'უყურებ და უსმენ. შენი ჩატი ცალკეა — ცოცხლები მას ვერ ხედავენ, ხმით არავის ესმი.',
  nightChatClosed: '💬 ღამით ჩატი დახურულია', chatEveryone: 'დაწერე ყველასთვის…',
  voiceTitle: 'ხმა', voiceMore: 'მეტი', voiceLess: 'ნაკლები', voiceSound: 'ჩართე ხმა', voiceMicOn: '🎙 ჩართულია', voiceMicOff: '🎙 გამორთულია', voiceMuted: '🔒 გაჩუმებული', voiceConnecting: 'უკავშირდება…',
  cardTap: 'დააჭირე — დახურვა',
  eyesOn: 'ბოროტება შენშია',
  ghostBanner: 'გამოგდევნეს — უყურებ და უსმენ',
  myStatus: 'ჩემი მდგომარეობა', myStatusPossessed: '😈 ბოროტება შენშია', myStatusClear: '🕯 ბოროტება არ არის შენში', myStatusGhost: '👻 გამოდევნილი ხარ',
  logLine: (n: number, p: boolean) => `${n === 0 ? 'რიტუალის დასაწყისი' : `ღამე ${n}`} — ${p ? 'ბოროტება შენში იყო' : 'ბოროტება შენში არ იყო'}`,

  // the night
  nightCaption: 'ღამე ჩამოწვა… ბოროტება ეძებს ახალ სხეულს…',
  nightExStep: 'ეგზორცისტი სანთელს ანთებს და ვიღაცას იცავს…',
  nightMoveStep: 'სული ტოვებს სხეულს და სხვას ეძებს…',
  nightSub: 'თვალები დახუჭე — ბნელში ვიღაც იცვლის სახლს',
  exPrompt: 'ვის იცავ ამ ღამეს? მასში აზაზელი ვერ შევა.', exSelf: 'საკუთარ თავს ვერ დაიცავ.',
  exChosen: (name: string) => `🕯 იცავ: ${name}`, exWait: 'არჩევანის შეცვლა შეგიძლია, სანამ სანთელი არ ჩაქრება',
  exClosed: 'რიტუალის დრო გავიდა', exTimeout: 'თუ არ აირჩევ, სანთელი შემთხვევით ვინმეს დაიცავს.',
  exYouTurn: '🕯 შენი სანთელია',

  // the day
  daySub: 'ილაპარაკეთ ჩატში ან ხმით. ვინ იქცევა უცნაურად? ვინ ცდილობს არ გამოჩნდეს?',
  readyBtn: '🗳 მზად ვარ კენჭისყრისთვის', readyOn: '✓ მზად ვარ — ველოდები სხვებს', readyN: (a: number, b: number) => `მზადაა ${a} / ${b}`,
  notesBtn: '📓 ჩანაწერები', notesTitle: 'ჩემი ჩანაწერები', notesNone: 'ჯერ არაფერი', notesPlaceholder: 'ვინ რა თქვა, ვის რა ეპარება… (მხოლოდ შენ ხედავ)',
  notesOwn: 'რა გითხრეს ბოროტებაზე', notesFree: 'ჩემი ფიქრები',

  // the vote
  voteTitle: 'ვინ გამოვდევნოთ?', voteSub: 'ფარული ხმა — სხვა მოთამაშეზე. გამოდევნის ორი ხმა მაინც სჭირდება.',
  runoffTitle: 'მეორე ტური', runoffSub: 'ხმები გაიყო. აირჩიე ერთ-ერთი ფრედ დარჩენილთაგან.',
  voted: '✓ ხმა მიცემულია', change: 'შეგიძლია შეცვალო', votedN: (a: number, b: number) => `ხმა მისცა ${a} / ${b}`,
  voteSaved: (name: string) => `✓ შენი ხმა: ${name}`, voteNone: 'აირჩიე ერთი მოთამაშე',
  voteSpec: 'მოთამაშეები ფარულად იღებენ გადაწყვეტილებას…', voteGhost: 'გამოდევნილი ხარ — ხმას ვეღარ აძლევ, მაგრამ უყურებ.',
  revealTitle: 'ხმები', revealRunoff: 'მეორე ტურის ხმები',
  tieNote: 'ფრეა! მეორე ტურში მხოლოდ ისინი რჩებიან, ვისაც ყველაზე მეტი ხმა აქვთ.', noMajority: 'ორ ხმას ვერავინ აგროვებს — არავინ გამოიდევნება.',
  votes: (n: number) => `${n} ხმა`,

  // the expulsion
  expelTitle: 'გამოძევება',
  expelPossessed: 'ბოროტება გამოდევნილია!', expelPossessedSub: 'ამ სხეულში აზაზელი იყო — ახლა ის განადგურებულია.',
  expelClean: 'უდანაშაულო იყო', expelCleanSub: 'მასში ბოროტება არ ყოფილა. ის ჯერ კიდევ თქვენშია…',
  expelNone: 'არავინ გამოიდევნა', expelNoneSub: 'ბოროტება სიბნელეში იცინის. დაეშვება ახალი ღამე.',
  expelWho: (name: string) => `${name} გამოდევნილია`,
  overCitizens: 'ბოლო აზაზელიც განადგურდა. ხალხი გადარჩა!', overAzazel: 'ბოროტებას ახლა ხალხზე მეტი სხეული უპყრია…',
  youWon: 'შენ მოიგე! 🎉', youLost: 'ამჯერად არა 😔',

  // the results
  winCitizens: 'ხალხი იმარჯვებს — ბოროტება გამოდევნილია', winAzazel: 'აზაზელი იმარჯვებს',
  deadMark: '👻', winMark: '🏆',
  journeyTitle: '🕯 ბოროტების გზა',
  journeyStart: 'რიტუალის დასაწყისი — აზაზელმა პირველი სხეული აირჩია.', journeyEnd: 'ბოლო',
  journeyDemon: (i: number, total: number) => (total > 1 ? `აზაზელი ${['I', 'II'][i] ?? i + 1}` : 'აზაზელი'),
  journeyNight: (n: number) => `ღამე ${n}`,
  journeyStayed: 'ვერსად წავიდა — დარჩა', journeyMoved: (from: string, to: string) => `${from} → ${to}`,
  journeyProt: (name: string) => `🕯 ეგზორცისტმა დაიცვა: ${name}`, journeyProtAuto: (name: string) => `🕯 სანთელმა შემთხვევით დაიცვა: ${name}`, journeyNoProt: 'არავინ იყო დაცული',
  journeyDestroyed: (d: number) => `განადგურდა დღე ${d}-ზე`, journeyAlive: 'ბოლომდე გადარჩა',
  journeyPlay: '▶ თავიდან', journeyPause: '⏸',
  rolesBoard: 'ვინ ვინ იყო', rolesBoardHint: '😈 ×N — რამდენ ღამეს იყო მასში ბოროტება', hostedBy: (n: number) => `😈 ×${n}`, neverHosted: '—',
  wasPossessed: 'გამოდევნეს — ბოროტება იყო მასში', wasInnocent: 'გამოდევნეს — უდანაშაულო იყო',
  roleExorcist: 'ეგზორცისტი', roleCitizen: 'მოქალაქე',
  votesTitle: '🗳 ხმები დღეების მიხედვით', dayOf: (n: number) => `დღე ${n}`, expelledOn: (name: string, p: boolean) => `${name} — ${p ? 'ბოროტება იყო მასში' : 'უდანაშაულო იყო'}`, noExpel: 'არავინ გამოიდევნა', runoffLabel: 'მეორე ტური',
  storyTitle: '🕯 ბნელი ამბავი', storyPending: 'ამბავი იწერება…', storyAi: 'დაწერა AI-მ', storyRead: '🔊 მოისმინე', storyStop: '⏹ გაჩერება',
  again: '🕯 ახალი რიტუალი', shareTitle: 'აზაზელი · voidmafia.online',
  resultsFoot: 'ყველა ლობიში დაბრუნდება 3 წუთში — ჯერ გზა ნახე',
  by: (n: string) => `ჰოსტი: ${n}`,
} as const;

export const ROLE = {
  azazel: {
    name: 'აზაზელი', color: '#ff3b3b', emoji: '😈',
    short: 'ბოროტი სული — ყოველ ღამე ახალ სხეულშია',
    long: 'ბოროტი სული, რომელიც ერთ ადამიანში ცხოვრობს. ყოველ ღამე ტოვებს მასპინძელს და სხვა ცოცხალ ადამიანში გადადის — ეგზორცისტის დაცულში ვერ შედის. არავის კლავს: ხალხს მხოლოდ დღის კენჭისყრა აძევებს. მის მასპინძელს ეუბნებიან: „ბოროტება შენშია" — ის კი ცდილობს, არ გამოაჩინონ. აზაზელი იგებს, როცა შეპყრობილი მოთამაშეები ცოცხალ დანარჩენებზე ნაკლები აღარ არიან.',
  },
  exorcist: {
    name: 'ეგზორცისტი', color: '#f5c76b', emoji: '🕯',
    short: 'ყოველ ღამე ერთ ადამიანს იცავს',
    long: 'ყოველ ღამე ირჩევს ერთ სხვა ცოცხალ მოთამაშეს — იმ ღამით აზაზელი მასში ვერ გადავა. საკუთარ თავს ვერ იცავს. თუ არ აირჩია, სანთელი შემთხვევით დაიცავს ვინმეს. ვინ არის ეგზორცისტი, საიდუმლოა — თვითონაც კი შეიძლება შეპყრობილი გახდეს.',
  },
  citizen: {
    name: 'მოქალაქე', color: '#e8dccb', emoji: '🏠',
    short: 'მხოლოდ საკუთარი თავის შესახებ იცის',
    long: 'ყოველ დილით იგებს მხოლოდ ერთს: შეპყრობილია თუ არა თვითონ. სხვებზე არაფერი იცის. დღისით ეძებს ბოროტებას, ღამით კი მშვიდად სძინავს. იგებს, როცა ყველა აზაზელი გამოდევნილია.',
  },
} as const;
export type RoleKey = keyof typeof ROLE;

/** The spoken night (only if the host switched it on and this phone has a Georgian voice). */
export const NARRATE = {
  deal: 'რიტუალი იწყება. ბოროტება ერთ-ერთ თქვენგანშია.',
  night: 'ღამე ჩამოწვა… ბოროტება ეძებს ახალ სხეულს…',
  exorcist: 'ეგზორცისტი სანთელს ანთებს და ვიღაცას იცავს…',
  move: 'სული ტოვებს სხეულს და სხვას ეძებს…',
  morning: 'დილა გათენდა. ყველა თავის ბარათს უყურებს.',
  day: 'ზოგს ბოროტება დაუტოვებია, ზოგს არა. ილაპარაკეთ.',
  storyIntro: 'ბნელი ამბავი.',
  vote: 'დროა გადაწყვიტოთ, ვის გამოვდევნით.',
  expelPossessed: 'ბოროტება გამოდევნილია!',
  expelClean: 'უდანაშაულო იყო. ბოროტება ჯერ კიდევ თქვენშია.',
  expelNone: 'არავინ გამოიდევნა. ბოროტება იცინის.',
  citizens: 'ბოროტება განადგურდა. ხალხი გადარჩა.',
  azazel: 'აზაზელმა გაიმარჯვა.',
};

/** The first-time guide cards ("როგორ ვთამაშობთ"), also shown by the hub's guide. */
export const GUIDE = {
  title: 'აზაზელი',
  cards: [
    { icon: '😈', text: 'ბოროტი სული — აზაზელი — ერთ-ერთ თქვენგანშია. ის არავის კლავს: მხოლოდ ცხოვრობს ვიღაცაში და ყოველ ღამე სხვაში გადადის.' },
    { icon: '🌙', text: 'ყოველ დილით ყველა ფარულად იგებს მხოლოდ საკუთარ თავზე: „ბოროტება შენშია" ან „შენში ბოროტება არ არის". სხვებზე არავინ იცის არაფერი.' },
    { icon: '✨', text: 'ეგზორცისტი (თუ თამაშშია) ყოველ ღამე ერთ ადამიანს იცავს — იმ ღამით აზაზელი მასში ვერ შევა. ვინ არის, საიდუმლოა.' },
    { icon: '🗣', text: 'დღისით ილაპარაკეთ და გაარკვიეთ, ვინ იტყუება. შეპყრობილმა იცრუოს, ხალხმა კი — ამოიცნოს.' },
    { icon: '🗳', text: 'ფარული კენჭისყრა: ვინც მეტ ხმას მიიღებს (მინიმუმ 2), გამოდევნილია. ფრეზე — ერთი მეორე ტური. გამოდევნისას ჩანს მხოლოდ ერთი რამ: ბოროტება იყო მასში თუ არა.' },
    { icon: '🏆', text: 'ხალხი იგებს, როცა ყველა აზაზელი გამოდევნილია. აზაზელი იგებს, როცა შეპყრობილები ცოცხალ დანარჩენებზე ნაკლები აღარ არიან.' },
  ],
};
