/**
 * ერთი ღამე — every player-facing sentence the SERVER can say (errors, notices, the AI prompt), in one place.
 * The client's own texts are in client/src/components/one/oneStrings.ts (the server and the client are separate
 * packages, so the game has exactly these two string files and no Georgian anywhere else).
 */
import type { Role } from './oneCore.js';

export const ROLE_NAME: Record<Role, string> = {
  mafia: 'მაფიოზი', informant: 'ინფორმატორი', brother: 'ძმა', detective: 'დეტექტივი', pickpocket: 'ჯიბგირი', intriguer: 'ინტრიგანი',
  drunk: 'ლოთი', insomniac: 'უძილო', hunter: 'მონადირე', jester: 'ჯამბაზი', citizen: 'მოქალაქე',
};

export const E = {
  noRoom: 'ოთახი ვერ ვიპოვე.',
  cannotJoin: 'ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.',
  hostOnlySettings: 'პარამეტრებს მხოლოდ ჰოსტი ცვლის.',
  started: 'თამაში უკვე დაიწყო.',
  hostOnlyStart: 'ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.',
  minPlayers: (n: number) => `მინიმუმ ${n} მოთამაშე უნდა იყოს — მოიწვიე მეგობარი.`,
  offline: 'ყველა მოთამაშე ხაზზე არ არის.',
  cardsCount: (have: number, need: number) => `ბარათები უნდა იყოს ${need}, ახლა არის ${have}.`,
  needMafia: 'მინიმუმ ერთი მაფიოზი უნდა იყოს.',
  brotherPair: 'ძმები მხოლოდ წყვილად შედიან.',
  tooMany: (name: string, max: number) => `${name}: მაქსიმუმ ${max}.`,
  notNow: 'ახლა ვერ შეასრულებ.',
  notYourStep: 'ეს ღამის ეტაპი შენი არ არის.',
  alreadyDone: 'უკვე შეასრულე.',
  badAction: 'არასწორი არჩევანი.',
  badVote: 'ამ მოთამაშეს ხმას ვერ მისცემ.',
  noAgain: 'ახალი ღამე ვერ დაიწყება.',
  closed: 'ოთახი დაიხურა.',
  stale: 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.',
};

/** The AI story: what the model is asked, in Georgian. The reply must be strict JSON: {"story": "..."} */
export const AI = {
  system: 'შენ ხარ მხიარული მთხრობელი სამაგიდო თამაშისთვის „ერთი ღამე". მიიღებ თამაშის შედეგს JSON-ად. დაწერე მოკლე, სასაცილო ამბავი ქართულად, 4-დან 6 წინადადებამდე, ამ ღამის მოვლენების მიხედვით. ამბავში გამოიყენე მოთამაშეების სახელები უცვლელად, არაფერი გამოიგონო სიმართლის საწინააღმდეგოდ და არავის შეურაცხყოფა მიაყენო. პასუხი დააბრუნე მხოლოდ ერთი JSON ობიექტის სახით: {"story": "ტექსტი"}. სხვა არაფერი დაწერო.',
  userIntro: 'თამაშის მონაცემები:',
};
