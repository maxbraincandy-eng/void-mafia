/**
 * ჭორიანი სოფელი — EVERY player-facing text of the game's screens, in one file (the server's own sentences — errors, the rumor
 * templates, the AI prompt — are in server/src/services/gspStrings.ts; client and server are separate packages). Names of players are
 * never declined (a name may be anything), so a sentence puts them in the nominative, after a colon or a dash.
 */

export const S = {
  title: 'ჭორიანი სოფელი',
  tagline: 'ყოველ ღამე ვიღაც სოფელში ჭორს ავრცელებს. ვინც გაიგებს, ისინი მეორე დღეს გაჩუმდებიან. იპოვე ჭორიკანა!',
  hubSub: 'ყოველ ღამე ვიღაც სოფელში ჭორს ავრცელებს. ვინც გაიგებს, ისინი მეორე დღეს გაჩუმდებიან. იპოვე ჭორიკანა!',
  keywords: 'ჭორიანი სოფელი ჭორი ჭორიკანა სოფელი გაჩუმება ხმა ჯგუფური თამაში მხიარული ეჭვი კენჭისყრა აზაზელი მაფია gossip rumor village',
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
  // voice
  voiceTitle: 'ხმა', voiceConnecting: 'ვუერთდებით…', voiceListen: '🎧 მხოლოდ მოსმენა', voiceMuted: '🔇 დახშულია', voiceMicOn: '🎙 ჩართულია', voiceMicOff: '🎙 გამორთული',
  voiceSound: '🔊 ხმა', voiceMore: 'მეტი', voiceLess: 'ნაკლები',
  voiceClosed: '🔇 ხმა მხოლოდ დღის განხილვისას არის ჩართული', voiceClosedNight: '🤫 ღამით სოფელი სძინავს — ხმა გამორთულია',
  voiceSilenced: '🤐 ჭორი გაიგე — დღეს ხმა და ჩატი გაჩერებულია',
  musicBtn: 'ხმა', soundBtn: 'ხმა',
  // lobby
  people: 'მოთამაშეები', you: ' (შენ)', playersCount: (n: number, max: number) => `${n}/${max}`,
  roleBarTitle: 'როლები ამ თამაშში', rolesInGame: 'როლები თამაშში', rolesHint: 'ვინ რა როლშია — არავინ იცის, მხოლოდ შენ იცი შენი.',
  rolesShort: 'როლები',
  countOf: (n: number) => `×${n}`, yourRole: 'შენი როლი',
  setGossipers: 'ჭორიკანები', setTwoNote: 'ორი ჭორიკანა მხოლოდ 7 ან მეტ მოთამაშეზეა.',
  setDay: 'დღე (განხილვა)', setNight: 'ღამე', setAi: '🎙 მთხრობელის შეჯამება', setAiOn: 'ჩართული', setAiOff: 'გამორთული',
  aiMissing: 'AI გასაღები სერვერზე არ არის — შეჯამება არ გამოჩნდება.',
  setGroup: 'პარამეტრები', setGroupEdit: 'ჰოსტი ცვლის', setGroupView: 'ჰოსტი ცვლის',
  setSummary: (g: number, day: number, night: number, extra: string) => `${g === 1 ? '1 ჭორიკანა' : '2 ჭორიკანა'} · დღე ${day / 60} წთ · ღამე ${night} წმ${extra}`,
  min: (n: number) => `${n} წთ`, sec: (n: number) => `${n} წმ`,
  privacy: '🙈 არ მინდა ჩემზე ჭორები', privacyOn: 'ჩემზე ჭორებს არ გაავრცელებენ', privacyOff: 'ჩემზეც შეიძლება ჭორი გავრცელდეს',
  privacyNote: 'ვინც ჩართავს, ჭორიკანას მისი სახელი არჩევანში არ ექნება. თამაშში მონაწილეობას ეს არ ცვლის.',
  privacyIcon: 'ჩემზე ჭორები არ მინდა',
  startBtn: '🏡 თამაშის დაწყება', waitHost: 'ველოდებით ჰოსტს…', hostWaits: 'ჰოსტი დაიწყებს თამაშს.',
  // phases
  phDeal: 'როლების დარიგება', nightN: (n: number) => `ღამე ${n}`, morningN: (n: number) => `დილა ${n}`, dayN: (n: number) => `დღე ${n}`, phVote: 'კენჭისყრა', phRunoff: 'მეორე ტური', phReveal: 'ხმები', phExpel: 'გაძევება',
  nightStart: '🌙 სოფელს ძინავს…', morningStart: '🔔 დილა! დაფაზე ახალი ამბავია', dayStart: '☀️ განიხილეთ და იპოვეთ ჭორიკანა!', voteStart: (s: number) => `🗳 კენჭისყრა — ${s} წმ`, runoffStart: '⚖️ მეორე ტური — კენჭი მხოლოდ ტოლებს', revealStart: '🥁 ვის რა ხმა მისცეს?', expelStart: '🚪 სოფელმა გადაწყვიტა',
  alive: (a: number, n: number) => `${a}/${n} სოფელში`,
  // deal
  dealTitle: 'შენი როლი', dealWait: 'ამ ღამეს როლები ნაწილდება…',
  youGossiper: 'შენ ხარ ჭორიკანა! 🗣', youGossiperSub: 'ყოველ ღამე აარჩიე ვის შესახებ და რომელი ჭორი გავრცელდეს. ვინც გაიგებს, მეორე დღეს გაჩუმდება. ვერავინ გაგიგებს — სიმართლე არავის უთქვამს.',
  youVillager: 'შენ ხარ სოფლის მცხოვრები 🏡', youVillagerSub: 'დაუკვირდი ჭორებს და ისიც — ვინ ცდილობს ვინმეს გაჩუმებას. იპოვე ჭორიკანა და გამოიყვანე სოფლიდან!',
  roleGossiper: 'ჭორიკანა', roleVillager: 'მცხოვრები',
  roleLongGossiper: 'ღამით ირჩევს ვისზე და რომელ სასაცილო ჭორს გაავრცელებს. ჭორის გამგონეები მეორე დღეს ჩუმად არიან. ჭორიკანები ერთმანეთს არ იცნობენ.',
  roleLongVillager: 'დღისით ეძებს ჭორიკანას: ვინ ირჩევს ასეთ ჭორებს, ვინ ცდილობს ვინმეს გაჩუმებას. ხმას აძლევს ეჭვმიტანილს.',
  chipGossiper: '🗣 შენ ჭორიკანა ხარ', chipVillager: '🏡 მცხოვრები', chipSilenced: '🤐 ჩუმად ხარ', chipGhost: '👻 გაძევებული',
  // night
  nightCaption: 'სოფელს ძინავს… მაგრამ ვიღაც ჭორს ავრცელებს 🤫', nightSub: 'ღამე იწურება. დილით დაფაზე ახალი ამბავი გამოჩნდება.',
  nightChatClosed: 'ღამით ჩატი დახურულია — სოფელი სძინავს.',
  nightWait: 'ახლა მხოლოდ ისმის ჩურჩული… დილას იხილავ, რა მოხდა.',
  gTitle: '🗣 შენი ჭორი', gStep1: '1. ვისზე გავავრცელოთ?', gStep2: '2. რომელი ჭორი?', gPickTarget: 'ჯერ აირჩიე ვის შესახებ — მერე გამოჩნდება 4 ჭორი.',
  gChosen: (n: string) => `✓ ${n}`, gRumorChosen: '✓ ჭორი არჩეულია — შეგიძლია შეცვალო', gTimeout: 'თუ არ აირჩევ, დრო რომ გავა, სოფელი შემთხვევით აირჩევს.',
  gHole: '…', gNoTargets: 'ამ ღამეს ჭორს ვერავის გაუვრცელებ — ყველამ უარი თქვა ჭორებზე 🙈. დილას სოფელი მშვიდად იქნება.',
  gOptionsFor: (n: string) => `ჭორები: ${n}`,
  // morning / board
  boardTitle: '📋 სოფლის დაფა', boardRumorLead: 'ამბობენ, რომ', boardQuiet: 'ამ ღამეს სოფელი მშვიდად იყო — ჭორი არავის გაუვრცელებია.',
  heardBy: '🤐 ჩუმად არიან', heardNone: 'ამ დღეს ყველას შეუძლია ლაპარაკი',
  youHeard: '🤐 ჭორი შენც გაიგე! დღეს ვერ ილაპარაკებ და ვერ დაწერ — მაგრამ ხედავ, უსმენ და კენჭს უყრი.', youHeardShort: 'ჩუმად ხარ — ჭორი გაიგე',
  silencedNote: 'ჩუმად ხარ დღეს: ჩატი, ხმა და რეაქციები გამორთულია. შეგიძლია ისმინო, წაიკითხო და ხმა მისცე.',
  silencedChat: 'ჭორი გაიგე — დღეს ჩუმად ხარ',
  boardOlder: 'წინა დღეების ჭორები', boardNight: (n: number) => `ღამე ${n}`,
  morningHint: 'ამბობენ… ვინ იცის, ვინ ამბობს 🤭',
  // day
  daySub: 'ილაპარაკეთ და გაარკვიეთ: ვინ ირჩევს ასეთ ჭორებს? ვინ ცდილობს ვინმეს გაჩუმებას?',
  readyBtn: '🗳 მზად ვარ კენჭისყრისთვის', readyOn: '✓ მზად ვარ — დააჭირე გასაუქმებლად', readyN: (n: number, t: number) => `${n}/${t} მზადაა`,
  allReady: (s: number) => `ყველა მზადაა — კენჭისყრა ${s} წმ-ში`, dayWarn: (s: number) => `⏳ კენჭისყრამდე ${s} წმ`,
  notesBtn: '📝 ჩემი ჩანაწერები', notesTitle: 'ჩემი ჩანაწერები', notesBoard: 'ჭორები დაფიდან', notesFree: 'ჩემი ეჭვები', notesPlaceholder: 'ვინ რა თქვა, ვინ ჩუმდება, ვინ ეჭვიანობს…', notesNone: 'ჯერ ჭორი არ გავრცელებულა.',
  chatArrow: '💬 ↘',
  // vote
  voteTitle: 'კენჭისყრა', runoffTitle: 'მეორე ტური',
  voteSub: 'ფარულად აირჩიე ვინ გააძევო სოფლიდან. ხმა შეგიძლია შეცვალო, სანამ დრო არ გავა.', runoffSub: 'ხმა ტოლებს შორის — აირჩიე ერთი.',
  voteGhost: 'გაძევებული ხარ — ხედავ, მაგრამ ხმას ვეღარ აძლევ.', voteSpec: 'ყურებ — ხმას მხოლოდ სოფელი აძლევს.',
  votedN: (n: number, t: number) => `${n}/${t} ხმა მიეცა`, allVoted: '✓ ყველამ მისცა ხმა', voteSaved: (n: string) => `ხმა: ${n}`, change: 'შეგიძლია შეცვალო', voteNone: 'ჯერ ხმა არ მიგიცია — დააჭირე მოთამაშეს', notVotedYet: 'ჯერ არ მიუციათ',
  // reveal / expel
  revealTitle: 'ვინ ვის მისცა ხმა', revealRunoff: 'მეორე ტურის ხმები', noVoteFrom: 'ხმა არ მიუციათ', votes: (n: number) => `${n} ხმა`,
  tieNote: 'ხმები გაიყო — მეორე ტურია!', noMajority: 'ვერავინ აიღო 2 ხმა — ამჯერად არავინ გააძევეს.',
  continueBtn: '▶ გაგრძელება', continueOn: '✓ მზად ვარ', continueN: (n: number, t: number) => `${n}/${t}`, autoIn: (s: number) => `თვითონ გაგრძელდება ${s} წმ-ში`,
  expelTitle: 'სოფლიდან გააძევეს', expelNone: 'ამჯერად არავინ გაუძევებიათ', expelGossiper: 'ჭორიკანა იყო! 🗣🎉', expelInnocent: 'უდანაშაულო 😢', expelSub: 'უდანაშაულოს ხმა — ახლა მხოლოდ უყურებს და უსმენს.',
  expelWinV: 'სოფელმა გაიმარჯვა! ყველა ჭორიკანა იპოვეს 🎉', expelWinG: 'ჭორიკანებმა გაიმარჯვეს — სოფელი მათი ჭორების ხელშია 🗣',
  // ghost / spectator
  ghostBannerGhost: '👻 გაძევებული ხარ: ხედავ ყველაფერს, წერ მხოლოდ მოჩვენებების ჩატში და ცოცხლები ვერ გისმენენ.', ghostBannerWatch: '👁 უყურებ: ჩატში მხოლოდ მაყურებლები და გაძევებულები წერენ.', ghostChatHint: 'მოჩვენებების ჩატი…',
  pillLobby: (n: number, m: number) => `ლობი ${n}/${m}`, pillResult: 'შედეგი', pillWatch: 'უყურებ', pillDay: '☀️', pillVote: '🗳 კენჭისყრა', pillNight: '🌙 ღამე', returnPill: 'თამაშში დაბრუნება',
  // results
  winVillagers: '🎉 სოფელმა გაიმარჯვა!', winGossipers: '🗣 ჭორიკანებმა გაიმარჯვეს!', youWon: 'შენ გაიმარჯვე! 🏆', youLost: 'ამჯერად არა — სცადე ახალი ღამე!',
  rolesBoard: 'ვინ ვინ იყო', rolesBoardHint: 'ბოლოს ყველაფერი ცხადია.', deadMark: '🚪', winMark: '🏆',
  chronTitle: '📜 ჭორების ქრონიკა', chronNight: (n: number) => `ღამე ${n}`, chronBy: 'ჭორიკანა', chronHeard: 'გაიგეს', chronNone: 'ამ ღამეს ჭორი არ გავრცელებულა.', chronPlay: '▶ თავიდან', chronPause: '⏸', chronAll: 'ყველა', chronNext: 'შემდეგი',
  votesTitle: 'ხმები დღეების მიხედვით', dayOf: (n: number) => `დღე ${n}`, expelledOn: (n: string, g: boolean) => `${n} — ${g ? 'ჭორიკანა იყო' : 'უდანაშაულო'}`, noExpel: 'არავინ გაუძევებიათ', runoffLabel: 'მეორე ტური',
  recapTitle: '🎙 მთხრობელის შეჯამება', recapPending: 'მთხრობელი წერს…', recapAi: 'დაწერა AI მთხრობელმა — შეიძლება რამე შეეშალოს.',
  again: '🌙 ახალი ღამე', shareTitle: 'ჭორიანი სოფელი',
  resultsFoot: 'ჭორები სასაცილოა და არავის ეხება სერიოზულად 🙂',
  // guide
  guideRoles: 'როლები',
};

export const ROLE = {
  gossiper: { name: S.roleGossiper, emoji: '🗣', color: '#e5384f', short: 'ავრცელებს ჭორს და ჩუმდება', long: S.roleLongGossiper },
  villager: { name: S.roleVillager, emoji: '🏡', color: '#2e9e4f', short: 'ეძებს ჭორიკანას', long: S.roleLongVillager },
} as const;
export type RoleKey = keyof typeof ROLE;

export const GUIDE = {
  title: 'ჭორიანი სოფელი',
  cards: [
    { icon: '🗣', text: 'სოფელში 1–2 ჭორიკანაა, დანარჩენები — მცხოვრებნი. ჭორიკანები ერთმანეთს არ იცნობენ. შენი როლი მხოლოდ შენ იცი.' },
    { icon: '🌙', text: 'ღამით ჭორიკანა ირჩევს ერთ ადამიანს და 4 მზა, სასაცილო ჭორიდან ერთს (მაგ. „… ღამით მაცივარს ესაუბრება“). ჭორს ვინმე არ წერს — მხოლოდ ირჩევს.' },
    { icon: '📋', text: 'დილით ჭორი ანონიმურად გამოჩნდება სოფლის დაფაზე: „ამბობენ, რომ…“. ჭორს რამდენიმე შემთხვევითი მცხოვრები გაიგებს.' },
    { icon: '🤐', text: 'ვინც ჭორი გაიგო, მთელი დღე ჩუმადაა: ვერ წერს, ვერ ლაპარაკობს და რეაქციებსაც ვერ აგზავნის. მაგრამ ხედავს, უსმენს და ხმას აძლევს.' },
    { icon: '🗳', text: 'დღისით ილაპარაკეთ: ვინ ირჩევს ასეთ ჭორებს, ვინ ცდილობს ვინმეს გაჩუმებას? მერე ფარული კენჭისყრა — მინიმუმ 2 ხმა გააძევებს. გაძევებულზე მხოლოდ ისაა ცნობილი: ჭორიკანა იყო თუ არა.' },
    { icon: '🏆', text: 'სოფელი იგებს, როცა ყველა ჭორიკანა გაძევებულია. ჭორიკანები იგებენ, როცა მათი რიცხვი ცოცხალ მცხოვრებთა რიცხვს გაუტოლდება.' },
    { icon: '🙈', text: 'ლობიში შეგიძლია ჩართო „არ მინდა ჩემზე ჭორები“ — მაშინ ჭორიკანას შენი სახელი არჩევანში არ ექნება.' },
  ],
};
