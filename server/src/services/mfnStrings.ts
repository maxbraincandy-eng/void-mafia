/** მაფიის ღამე — the texts the server itself sends (refusals and notices). Everything on the screens lives in the client's mfnStrings.ts. */
import type { RoleId } from './mfnCore.js';

export const ROLE_NAME: Record<RoleId, string> = {
  citizen: 'მოქალაქე', mafia: 'მაფია', don: 'დონი', police: 'პოლიცია', doctor: 'ექიმი', spy: 'ჯაშუში',
  serial: 'სერიული მკვლელი', bulletproof: 'ტყვიაგაუმტარი', cult: 'სექტის ლიდერი', cultist: 'სექტანტი', lady: 'ლედი',
};

export const E = {
  stale: 'აპლიკაცია ძველია — განაახლე გვერდი.',
  noRoom: 'ოთახი ვერ მოიძებნა.',
  cannotJoin: 'ოთახში ვერ შეხვედი.',
  hostOnlySettings: 'პარამეტრებს მხოლოდ ჰოსტი ცვლის.',
  hostOnlyStart: 'თამაშს მხოლოდ ჰოსტი იწყებს.',
  started: 'თამაში უკვე დაიწყო.',
  lobbyOnly: 'ეს მხოლოდ ლობიშია შესაძლებელი.',
  notNow: 'ახლა ეს შეუძლებელია.',
  notYourTurn: 'ახლა შენი ჯერი არ არის.',
  badAction: 'არასწორი არჩევანი.',
  badVote: 'ამ ადამიანზე ხმას ვერ მისცემ.',
  noAgain: 'ახლა ვერ დაიწყება.',
  closed: 'ოთახი დაიხურა.',
  noBot: 'ბოტი ვერ მოიძებნა.',
  offline: 'ყველა მოთამაშე უნდა იყოს დაკავშირებული.',
  silenced: 'ლედიმ გაგაჩუმა — დღეს ხმას ვერ ამოიღებ.',
  silencedReact: 'გაჩუმებული ხარ.',
  minPlayers: (n: number) => `დასაწყებად საჭიროა მინიმუმ ${n} მოთამაშე.`,
  roleMin: (role: RoleId, n: number) => `${ROLE_NAME[role]}: მინიმუმ ${n} მოთამაშე სჭირდება.`,
  tooMany: 'არჩეული როლები მოთამაშეებზე მეტია — ამოიღე რამდენიმე.',
  tooManyMafia: 'მაფია მაგიდის ნახევარზე მეტი გამოდის — ამოიღე ჯაშუში ან შეამცირე მაფია.',
  hostEnded: 'ჰოსტმა თამაში დაასრულა — ყველა ლობიში ბრუნდება.',
};
