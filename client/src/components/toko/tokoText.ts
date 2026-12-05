/**
 * თოკო და ქაშაყუნები — everything the player can read, all of it in Georgian.
 *
 * Toko is tall and thin, has a red pimple on his forehead, loves fishing, catches the little
 * herrings — the ქაშაყუნები — and talks to them the whole time. What he says is here word for word as it
 * was asked for (TALK, CATCH, FRIENDS), and so is the one thing he must say to every fish he lands.
 * The rest — the fish's names, the jokes about rubbish on the hook, the menus — is written in the same
 * voice. A test reads every string and refuses a Latin letter, so no English gets in.
 */

import type { FishId, JunkId } from './tokoTypes.js';

export const TITLE = 'თოკო და ქაშაყუნები';
export const SUBTITLE = 'თევზაობა ხევისპარკში';
/** The sign over the dock. */
export const PARK = 'ხევისპარკი';

// ── What Toko says ──────────────────────────────────────────────────────────────

/** What he says to the fish while he waits, one after the other. */
export const TALK: string[] = [
  'სად მიდიხართ ქაშაყუნებო?',
  'მოდით ჩემო ქაშაყუნებო უნდა დაგიჭიროთ..',
  'როგორ ხართ ქაშაპუნებო?',
  'გინდათ თემქის ხევის პარკში წაგიყვანოთ ქაშაპუნებო?',
  'ხევისპარკი ყველაზე მაგარი ადგილია როცა გინდა გამოდი',
];

/** What he says to every fish he catches. */
export const CATCH = 'შენ დეგენიავე ქათქათა მონავნარე ქაშაპუნა';

/** What he asks the one he is holding. */
export const FRIENDS = 'მეგობრები სად არიან ქაშაპუნა?';

/** In the same voice, for when things go otherwise. */
export const ESCAPE: string[] = [
  'სად მიდიხარ ქაშაყუნა?',
  'გაიქცა... ქაშაყუნებო, მოდით უკან!',
  'არაუშავს, მეგობრები ისევ არიან.',
];
export const EARLY: string[] = ['ჯერ ადრეა ქაშაყუნებო!', 'მოიცადე, მოიცადე... არ გაიქცეთ!'];
export const GOLD = 'ოქროს ქაშაყუნა!!! ქაშაყუნებო, ეს ხომ ოცნებაა!';
export const JUNK_LINES: Record<JunkId, string> = {
  shoe: 'ეს ქაშაყუნა არ არის... ეს ფეხსაცმელია!',
  bottle: 'ბოთლი?! ქაშაყუნებო, ეს თქვენი მეგობარია?',
  branch: 'ეს ტოტია. ქაშაყუნა ტოტად გადაიქცა.',
};
export const OVER: string[] = ['დღე დამთავრდა. ხევისპარკი ხვალაც იქნება.', 'ქაშაყუნებო, ხვალაც მოვალ.'];

// ── The fish ────────────────────────────────────────────────────────────────────

export interface Named { name: string; blurb: string }

export const FISH: Record<FishId, Named> = {
  small: { name: 'პატარა ქაშაყუნა', blurb: 'ჯერ ცურვა ისწავლოს, მერე დაიჭერ.' },
  common: { name: 'ქაშაყუნა', blurb: 'ჩვეულებრივია, მაგრამ თოკოსთვის ყველა განსაკუთრებულია.' },
  shiny: { name: 'ქათქათა ქაშაყუნა', blurb: 'ისე ბრწყინავს, რომ თვალი გტკივა.' },
  stingy: { name: 'ძუნწი ქაშაყუნა', blurb: 'ანკესს არ უშვებს. ყოველ მილიმეტრს იბრძვის.' },
  sleepy: { name: 'მძინარე ქაშაყუნა', blurb: 'ეძინა, ჭიამ გააღვიძა. ახლა გაბრაზებულია.' },
  old: { name: 'ბაბუა ქაშაყუნა', blurb: 'ყველაფერი უნახავს. თოკოც კი.' },
  golden: { name: 'ოქროს ქაშაყუნა', blurb: 'ძალიან იშვიათია და ერთ სიცოცხლეს ამატებს.' },
};

export const JUNK: Record<JunkId, Named> = {
  shoe: { name: 'ძველი ფეხსაცმელი', blurb: 'ქაშაყუნა არ არის, მაგრამ ფეხსაცმელიც კარგია.' },
  bottle: { name: 'ცარიელი ბოთლი', blurb: 'ბოთლი ბოთლია, ქაშაყუნა ქაშაყუნა.' },
  branch: { name: 'ტოტი', blurb: 'ტოტიც თევზია, თუ თოკო ამბობს.' },
};

// ── The screens ─────────────────────────────────────────────────────────────────

export const UI = {
  play: 'თევზაობის დაწყება',
  again: 'ხელახლა',
  book: 'ქაშაყუნების წიგნი',
  help: 'როგორ ვითამაშოთ',
  settings: 'პარამეტრები',
  pause: 'პაუზა',
  resume: 'გაგრძელება',
  restart: 'თავიდან დაწყება',
  menu: 'მენიუ',
  close: 'დახურვა',
  back: 'უკან',
  sound: 'ხმა',
  music: 'მუსიკა',
  on: 'ჩართულია',
  off: 'გამორთულია',
  score: 'ქულა',
  best: 'რეკორდი',
  newBest: 'ახალი რეკორდი!',
  lives: 'სიცოცხლე',
  combo: 'კომბო',
  caught: 'დაჭერილი ქაშაყუნები',
  junk: 'ანკესზე ამოვიდა',
  total: 'სულ',
  bestCombo: 'საუკეთესო კომბო',
  perfect: 'იდეალურად!',
  friends: 'მეგობრები მოდიან!',
  lifeUp: 'სიცოცხლე +1',
  escaped: 'გაიქცა!',
  tapCast: 'შეეხე — ანკესის ჩასაგდებად',
  wait: 'მოიცადე…',
  now: 'ახლავე!',
  hold: 'დააჭირე და ქაშაყუნა ზონაში დაიჭირე',
  early: 'ჯერ ადრეა!',
  dayOver: 'დღე დამთავრდა',
  unknown: 'ჯერ არ დაგიჭერია',
  times: 'ჯერ',
  resetSave: 'პროგრესის წაშლა',
  resetSure: 'ნამდვილად წაიშალოს ყველაფერი? ქაშაყუნები ძალიან გაბრაზდებიან.',
  yes: 'დიახ',
  no: 'არა',
  sessions: 'დღე ხევისპარკში',
  newBadge: 'ახალია!',
};

export const HELP: string[] = [
  'შეეხე ეკრანს — თოკო ანკესს ჩააგდებს. შემდეგ მოიცადე: ქაშაყუნები მოდიან.',
  'როცა ტივტივა ჩაიძირება და (!) გაჩნდება, მაშინვე შეეხე. ადრე შეხება ანკესს ამოიღებს, გვიან შეხება კი ქაშაყუნას გააქცევს.',
  'ამოთრევისას დააჭირე და გეჭიროს: მწვანე ზონა ქაშაყუნას უნდა მიჰყვეს. სანამ ზონაშია, ხაზი ივსება; როცა გავა, იცლება.',
  'გაქცეული ქაშაყუნა სიცოცხლეს გართმევს. სამი გაქცეული და დღე მთავრდება. ოქროს ქაშაყუნა ერთს გიბრუნებს.',
  'ზედიზედ დაჭერილი ქაშაყუნები კომბოს ზრდის: ქულაც მეტია და მეგობრებიც უფრო სწრაფად მოდიან.',
  'კლავიატურაზე ინტერვალი ან ზემოთ ისარი — იგივეა, რაც ეკრანზე შეხება.',
];

// ── What he has earned ──────────────────────────────────────────────────────────

export interface AchievementText { id: string; name: string; desc: string }

export const ACHIEVEMENTS: AchievementText[] = [
  { id: 'first', name: 'პირველი ქაშაყუნა', desc: 'დაიჭირე პირველი ქაშაყუნა და უთხარი ის, რაც უნდა უთხრა.' },
  { id: 'ten', name: 'ათი მეგობარი', desc: 'სულ 10 ქაშაყუნა დაიჭირე.' },
  { id: 'hundred', name: 'ხევისპარკის მეთევზე', desc: 'სულ 100 ქაშაყუნა დაიჭირე.' },
  { id: 'golden', name: 'ოქროს ოცნება', desc: 'დაიჭირე ოქროს ქაშაყუნა.' },
  { id: 'combo5', name: 'მეგობრები მოვიდნენ', desc: 'ზედიზედ 5 ქაშაყუნა დაიჭირე.' },
  { id: 'combo10', name: 'მთელი სკოლა', desc: 'ზედიზედ 10 ქაშაყუნა დაიჭირე.' },
  { id: 'perfect', name: 'სუფთა თევზაობა', desc: 'დაიჭირე ქაშაყუნა ისე, რომ ზონიდან თითქმის არ გასულხარ.' },
  { id: 'shoe', name: 'ფეხსაცმლის მოყვარული', desc: 'ანკესზე ძველი ფეხსაცმელი ამოიტანე.' },
  { id: 'score500', name: 'ხევისპარკის ვარსკვლავი', desc: 'ერთ დღეში 500 ქულა დააგროვე.' },
  { id: 'allfish', name: 'ქაშაყუნების წიგნი', desc: 'დაიჭირე ყველა სახეობის ქაშაყუნა.' },
];

export const NEW_ACHIEVEMENT = 'ახალი მიღწევა';
