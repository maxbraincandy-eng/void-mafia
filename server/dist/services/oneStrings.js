/**
 * აზაზელი — every player-facing sentence the SERVER can say (errors, notices, the AI prompt), in one place.
 * The client's own texts are in client/src/components/one/oneStrings.ts (the server and the client are separate
 * packages, so the game has exactly these two string files and no Georgian anywhere else).
 */
export const E = {
    noRoom: 'ოთახი ვერ ვიპოვე.',
    cannotJoin: 'ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.',
    hostOnlySettings: 'პარამეტრებს მხოლოდ ჰოსტი ცვლის.',
    started: 'თამაში უკვე დაიწყო.',
    hostOnlyStart: 'ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.',
    minPlayers: (n) => `მინიმუმ ${n} მოთამაშე უნდა იყოს — მოიწვიე მეგობარი.`,
    offline: 'ყველა მოთამაშე ხაზზე არ არის.',
    twoAzazels: (n) => `ორი აზაზელი მხოლოდ ${n} ან მეტ მოთამაშეზეა — ახლა ერთი აირჩიე.`,
    notNow: 'ახლა ვერ შეასრულებ.',
    notExorcist: 'ეს ნაბიჯი შენი არ არის.',
    tooLate: 'რიტუალის დრო გავიდა.',
    badAction: 'არასწორი არჩევანი.',
    badVote: 'ამ მოთამაშეს ხმას ვერ მისცემ.',
    noAgain: 'ახალი რიტუალი ვერ დაიწყება.',
    closed: 'ოთახი დაიხურა.',
    stale: 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.',
    noBot: 'ბოტი ვერ ვიპოვე.',
};
/** What the bots say now and then in the day: short, generic, never about who is what. */
export const BOT_LINES = [
    'ჰმ… ცივა აქ.', 'ვინმეს ისიც ხომ არ ჩაესმა, ღამე?', 'ვერ გამიგია, ვის ვენდო…', 'ჯერ ვუსმენ.', 'რაღაც არ მომწონს ეს სიჩუმე 👀',
    'სანთელი ჩაქრა, თუ მომეჩვენა?', 'მოდი, ყველამ თავისი თქვას.', 'ვიღაც ძალიან მშვიდადაა…', 'მიყურებს ვიღაც, ვგრძნობ.',
];
/** The AI story: what the model is asked, in Georgian. The reply must be strict JSON: {"story": "..."} */
export const AI = {
    system: 'შენ ხარ ბნელი მთხრობელი სამაგიდო თამაშისთვის „აზაზელი". მიიღებ თამაშის ისტორიას JSON-ად: ბოროტი სული ყოველ ღამე ახალ სხეულში გადადიოდა, ეგზორცისტი ზოგჯერ ვიღაცას იცავდა, დღისით კი ხალხი ერთ-ერთს აძევებდა. დაწერე მოკლე, შემზარავი, მაგრამ არც ისე სისხლიანი ამბავი ქართულად, 4-დან 6 წინადადებამდე, ამ თამაშის მოვლენების მიხედვით. ამბავში გამოიყენე მოთამაშეების სახელები უცვლელად, არაფერი გამოიგონო სიმართლის საწინააღმდეგოდ და არავის შეურაცხყოფა მიაყენო. პასუხი დააბრუნე მხოლოდ ერთი JSON ობიექტის სახით: {"story": "ტექსტი"}. სხვა არაფერი დაწერო.',
    userIntro: 'თამაშის მონაცემები:',
};
//# sourceMappingURL=oneStrings.js.map