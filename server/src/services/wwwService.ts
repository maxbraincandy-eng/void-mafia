import { randomBytes } from 'crypto';
import { isListed, bornPrivate } from './tablePrivacy.js';
import {
  type Who, type Seat, type Table, person, addWatcher, dropWatcher, kickTarget, nudgeTarget,
  lookOf, publicWatchers, watcherCount, viewerFlags, hasSomeoneIn,
} from './tableKit.js';

/*
 * რა? სად? როდის? — a team quiz moderated by its host.
 *
 * WHO IS AT THE TABLE
 * ───────────────────
 * - The host is the moderator: reads the question, sees every answer, judges. On no team.
 * - Participants on a team (`teamId` set): talk it over in their team's private voice room; the captain sends
 *   the team's answer.
 * - Watchers (`spectators`, the shared table kit's): at the table's screen and on its shared voice room, never
 *   heard, never counted, never acting, never shown anything a team would not want the other team to see.
 *
 * There used to be a third kind — a participant with the lobby "spectator" role, kept in `players` with
 * `isSpectator`. Nothing in the app offered it any more, and two kinds of onlooker that differ in what they may
 * do is how one of them ends up hearing a secret. Choosing "spectator" in the lobby now makes you a watcher, and
 * a watcher in the lobby may take a seat on a team.
 *
 * THE KIT
 * ───────
 * WWW keeps its participants as a Record by user id (the client is written against that), and the kit wants a
 * `Table` with a `players` array. `withTable` hands the kit a view of the match — the same player objects in an
 * array, the same watcher list, the same `kicked`/`nudgedAt` — and writes back the two things the kit may
 * replace (the host and the watcher list). Nothing else is copied, so nothing can drift.
 *
 * THE HOST IS THE GAME
 * ────────────────────
 * The host may hand the table only to somebody who can fairly hold it: someone who has not been on a team
 * during this game. That is a watcher (promoted to moderator) at any time, or — in the lobby only, before
 * anybody has seen a question — a team player, who leaves their team for it. The old host becomes a watcher
 * (in the lobby they may then sit on a team). If the host leaves (or is removed by staff, or is gone from the
 * table longer than the grace period) the game ends for everybody, watchers included: nobody else may read the
 * answers, so nobody else may run it.
 */

// ── Types ──────────────────────────────────────────────────────────────────
export type WWWStatus = 'waiting' | 'question' | 'discussion' | 'judging' | 'round_result' | 'finished';

export interface WWWQuestion {
  id: string;
  category: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionText: string;
  correctAnswer: string;
  explanation: string;
}

export interface WWWSettings {
  maxTeams: number;
  maxPlayersPerTeam: number;
  questionsCount: number;
  discussionSeconds: number;
  spectatorsAllowed: boolean;
}

/** A participant: the host, or somebody on a team. A `Seat` so the table kit can work with them. */
export interface WWWPlayer extends Seat {
  teamId: string | null;
  isCaptain: boolean;
}

export interface WWWTeam {
  id: string;
  name: string;
  color: string;
  captainId: string | null;
  playerIds: string[];
}

export interface WWWAnswer {
  teamId: string;
  captainId: string;
  answerText: string;
  submittedAt: number;
  isCorrect?: boolean;
}

export interface WWWChatMsg {
  userId: string;
  nickname: string;
  text: string;
  ts: number;
  /** Isolation channel: 'broadcast' (host → all) | 'team_a' | 'team_b'. */
  channel: string;
}

/** Why a game stopped before its last question. */
export type WWWEndReason = 'host_left' | 'team_empty';

export interface WWWMatch {
  id: string;
  code: string;
  /** პირადი ოთახი (services/tablePrivacy.ts). */
  isPrivate?: boolean;
  allowWatch?: boolean;
  status: WWWStatus;
  hostId: string;
  players: Record<string, WWWPlayer>;
  /** Watching (see the top of this file). */
  spectators: Seat[];
  /** Removed by the host or by staff: they do not get back in. */
  kicked: Set<string>;
  /** When each "wake up" was last sent, by `from>to`. */
  nudgedAt: Map<string, number>;
  settings: WWWSettings;
  teams: WWWTeam[];
  questions: WWWQuestion[];
  currentQuestionIndex: number;
  answers: Record<string, WWWAnswer>; // teamId → answer
  scores: Record<string, number>;     // teamId → score
  timerEndsAt: number | null;
  voiceSessionId: string;
  chat: WWWChatMsg[];
  /** The game stopped for everybody before it was played out. */
  dissolved: boolean;
  endReason: WWWEndReason | null;
  createdAt: number;
}

/** A participant as the screens see them: no socket, no staff flag. */
export interface WWWPlayerPublic {
  userId: string;
  nickname: string;
  teamId: string | null;
  isCaptain: boolean;
  connected: boolean;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

export interface WWWMatchPublic {
  id: string;
  code: string;
  status: WWWStatus;
  hostId: string;
  players: Record<string, WWWPlayerPublic>;
  /** Who is watching — shown to everyone. */
  spectators: ReturnType<typeof publicWatchers>;
  settings: WWWSettings;
  teams: WWWTeam[];
  /** `correctAnswer`/`explanation` are empty for everybody but the host until the answers are locked in. */
  currentQuestion: WWWQuestion | null;
  currentQuestionIndex: number;
  totalQuestions: number;
  answers: Record<string, WWWAnswer>;
  /** Which teams have sent an answer this round — that they have is no secret, what they sent is. */
  answeredTeams: string[];
  scores: Record<string, number>;
  timerEndsAt: number | null;
  voiceSessionId: string;
  chat: WWWChatMsg[];
  dissolved: boolean;
  endReason: WWWEndReason | null;
  myUserId: string;
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  /** The viewer may remove people: the host, or staff. */
  canModerate: boolean;
}

export interface WWWListItem {
  id: string;
  code: string;
  status: WWWStatus;
  playerCount: number;
  hostNickname: string;
  questionsCount: number;
  /** The kit's names (shared table entry): the same host, the table's size and its audience. */
  hostName: string;
  maxPlayers: number;
  spectatorCount: number;
}

/** A table that can be watched: the kit's `WatchItem` (hostName, maxPlayers, spectatorCount) and WWW's own. */
export type WWWWatchItem = WWWListItem;

// ── Question Bank (35 Georgian questions) ─────────────────────────────────
const QUESTIONS: WWWQuestion[] = [
  { id:'q01', category:'ფილოსოფია', difficulty:'easy', questionText:'რომელ ფილოსოფოსს ეკუთვნის გამოთქმა \"ვფიქრობ, მაშასადამე ვარსებობ\"?', correctAnswer:'რენე დეკარტი', explanation:'ლათ. \"Cogito, ergo sum\" — XVII ს. ფრანგი ფილოსოფოსი.' },
  { id:'q02', category:'ფილოსოფია', difficulty:'medium', questionText:'\"ნება ძალაა\" — ვის ფილოსოფიაში ცენტრალური ცნებაა?', correctAnswer:'ფრიდრიხ ნიცშე', explanation:'\"Wille zur Macht\" ნიცშეს მთავარი კონცეფციაა.' },
  { id:'q03', category:'ფილოსოფია', difficulty:'medium', questionText:'ვინ დაწერა \"კრიტიკა სუფთა გონებისა\"?', correctAnswer:'იმანუელ კანტი', explanation:'კანტის მთავარი ფილოსოფიური ნაშრომი, 1781 წ.' },
  { id:'q04', category:'ფილოსოფია', difficulty:'hard', questionText:'სოკრატეს სასწავლო მეთოდი, სადაც კითხვებით ეხმარება სტუდენტს ჭეშმარიტების \"გამოჩეკაში\", ეწოდება?', correctAnswer:'მაიევტიკა', explanation:'ბერძ. maieutikē — \"მეანობის ხელოვნება\".' },
  { id:'q05', category:'ფილოსოფია', difficulty:'easy', questionText:'ატომის თეორიის ფუძემდებელი ძველ საბერძნეთში?', correctAnswer:'დემოკრიტე', explanation:'ძვ.წ. V ს. ბერძენი ფილოსოფოსი.' },
  { id:'q06', category:'ისტორია', difficulty:'easy', questionText:'ვინ გახდა კოსმოსში პირველი ადამიანი?', correctAnswer:'იური გაგარინი', explanation:'1961 წლის 12 აპრილი — \"ვოსტოკ 1\"-ით.' },
  { id:'q07', category:'ისტორია', difficulty:'medium', questionText:'ვატერლოოს ბრძოლაში (1815) ვინ განიცადა საბოლოო მარცხი?', correctAnswer:'ნაპოლეონ ბონაპარტი', explanation:'ბრიტანეთ-პრუსიის ალიანსმა დაამარცხა.' },
  { id:'q08', category:'ისტორია', difficulty:'easy', questionText:'პირველი ოლიმპიური თამაშები ძველ საბერძნეთში სად ჩატარდა?', correctAnswer:'ოლიმპია', explanation:'ძვ.წ. 776 წ. — პელოპონესზე.' },
  { id:'q09', category:'ისტორია', difficulty:'hard', questionText:'ბაბილონი ვინ დაიპყრო ძვ.წ. 539 წელს?', correctAnswer:'კვიროს II (სპარსეთი)', explanation:'სპარსეთის მეფემ ბაბილონი სისხლისღვრის გარეშე დაიპყრო.' },
  { id:'q10', category:'ისტორია', difficulty:'medium', questionText:'რომელ წელს დაიწყო პირველი მსოფლიო ომი?', correctAnswer:'1914', explanation:'1914 წლის 28 ივლისი — ომის გამოცხადება.' },
  { id:'q11', category:'მეცნიერება', difficulty:'easy', questionText:'ოქროს ქიმიური სიმბოლო?', correctAnswer:'Au', explanation:'ლათ. Aurum — ატომური ნომერი 79.' },
  { id:'q12', category:'მეცნიერება', difficulty:'easy', questionText:'წყლის ქიმიური ფორმულა?', correctAnswer:'H₂O', explanation:'ორი წყალბადი და ერთი ჟანგბადი.' },
  { id:'q13', category:'მეცნიერება', difficulty:'medium', questionText:'DNA-ს ორმაგი სპირალი ვინ აღმოაჩინა?', correctAnswer:'უოტსონი და კრიკი', explanation:'1953 წელს ჯეიმს უოტსონმა და ფრენსის კრიკმა.' },
  { id:'q14', category:'მეცნიერება', difficulty:'medium', questionText:'სინათლის სიჩქარე ვაკუუმში (მიახ.)?', correctAnswer:'300 000 კმ/წმ', explanation:'ზუსტი: 299,792,458 მ/წმ.' },
  { id:'q15', category:'მეცნიერება', difficulty:'hard', questionText:'ატომური ნომერი 79 — რომელი ელემენტი?', correctAnswer:'ოქრო', explanation:'Au, ატომური მასა 196.97.' },
  { id:'q16', category:'კინო', difficulty:'easy', questionText:'\"ტიტანიკი\" (1997) ვინ გადაიღო?', correctAnswer:'ჯეიმს კემერონი', explanation:'11 ოსკარი, 1,84 მლრდ $ კასაში.' },
  { id:'q17', category:'კინო', difficulty:'medium', questionText:'\"ვარსკვლავური ომები\" (1977) ვინ გადაიღო?', correctAnswer:'ჯორჯ ლუკასი', explanation:'კოსმოსური ეპოსი.' },
  { id:'q18', category:'კინო', difficulty:'medium', questionText:'\"მატრიქსი\" (1999) ვინ გადაიღო?', correctAnswer:'ვაჩოვსკის დები', explanation:'ლანა და ლილი ვაჩოვსკი.' },
  { id:'q19', category:'კინო', difficulty:'hard', questionText:'რომელმა 3 ფილმმა 11 ოსკარი მოიგო?', correctAnswer:'ბენ-ჰური, ტიტანიკი, ბეჭდების მბრძანებელი', explanation:'სამივე ფილმმა 11 ოსკარი მოიგო.' },
  { id:'q20', category:'კინო', difficulty:'easy', questionText:'\"ლომი მეფე\" (1994) — ანიმაციური ფილმი ვის მიერ?', correctAnswer:'Disney', explanation:'ვოლტ დიზნიის კლასიკური ანიმაცია.' },
  { id:'q21', category:'ლიტერატურა', difficulty:'easy', questionText:'\"პატარა უფლისწული\" ვინ დაწერა?', correctAnswer:'ანტუან დე სენტ-ეგზიუპერი', explanation:'1943 წ. ფრანგი ავტორის შედევრი.' },
  { id:'q22', category:'ლიტერატურა', difficulty:'easy', questionText:'\"ომი და მშვიდობა\" ვინ დაწერა?', correctAnswer:'ლევ ტოლსტოი', explanation:'1869 წ. რუსი მწერლის ეპიკური რომანი.' },
  { id:'q23', category:'ლიტერატურა', difficulty:'easy', questionText:'\"ჰამლეტი\" ვინ დაწერა?', correctAnswer:'უილიამ შექსპირი', explanation:'ინგლისელი დრამატურგი, XVI-XVII სს.' },
  { id:'q24', category:'ლიტერატურა', difficulty:'medium', questionText:'\"კარამაზოვის ძმები\" ვინ დაწერა?', correctAnswer:'ფიოდორ დოსტოევსკი', explanation:'1880 წ. ფსიქოლოგიური შედევრი.' },
  { id:'q25', category:'ლიტერატურა', difficulty:'easy', questionText:'\"ვეფხისტყაოსანი\" ვინ დაწერა?', correctAnswer:'შოთა რუსთველი', explanation:'XII ს. ქართული პოეტური შედევრი.' },
  { id:'q26', category:'გეოგრაფია', difficulty:'easy', questionText:'მსოფლიოში ყველაზე დიდი ქვეყანა ფართობით?', correctAnswer:'რუსეთი', explanation:'17+ მლნ კვ.კმ.' },
  { id:'q27', category:'გეოგრაფია', difficulty:'easy', questionText:'ყველაზე მაღალი მთა მსოფლიოში?', correctAnswer:'ევერესტი', explanation:'8,849 მ, ჰიმალაი.' },
  { id:'q28', category:'გეოგრაფია', difficulty:'medium', questionText:'ყველაზე პატარა ქვეყანა მსოფლიოში?', correctAnswer:'ვატიკანი', explanation:'0.44 კვ.კმ, რომის შიგნით.' },
  { id:'q29', category:'გეოგრაფია', difficulty:'medium', questionText:'მსოფლიოს ყველაზე გრძელი მდინარე?', correctAnswer:'ნილოსი', explanation:'6,650 კმ, აფრიკა.' },
  { id:'q30', category:'ლოგიკა', difficulty:'easy', questionText:'თუ ყველა ადამიანი სიკვდილია, სოკრატე ადამიანია — მაშ სოკრატე...?', correctAnswer:'სიკვდილია', explanation:'კლასიკური სილოგიზმი.' },
  { id:'q31', category:'ლოგიკა', difficulty:'medium', questionText:'ნაგვის ყუთი 10 კვირაში ივსება. მე-9 კვირაზე რამდენი სავსეა?', correctAnswer:'ნახევარი', explanation:'თუ ორმაგი ზრდა — 9-ე კვირაზე ნახევარი.' },
  { id:'q32', category:'ლოგიკა', difficulty:'hard', questionText:'3 მეთევზე, თითოეულმა 3 თევზი დაიჭირა. სულ რამდენი?', correctAnswer:'9', explanation:'3 × 3 = 9.' },
  { id:'q33', category:'ზოგადი ცოდნა', difficulty:'easy', questionText:'ჩინეთის დიდი კედლის სიგრძე (დაახ.)?', correctAnswer:'21 000 კმ', explanation:'ყველა განშტოებებით.' },
  { id:'q34', category:'ზოგადი ცოდნა', difficulty:'easy', questionText:'FIFA World Cup რამდენ წელიწადში ერთხელ ჩატარდება?', correctAnswer:'4 წელიწადში', explanation:'1930 წლიდან.' },
  { id:'q35', category:'ზოგადი ცოდნა', difficulty:'medium', questionText:'სად არის ათენის ცნობილი პართენონი?', correctAnswer:'ათენი, საბერძნეთი (აკროპოლისი)', explanation:'ძვ.წ. 438 წ. ათენას საპატივად.' },
  { id:'q36', category:'ისტორია', difficulty:'medium', questionText:'რომელი ქართველი მეფის დროს იყო საქართველოს "ოქროს ხანა"?', correctAnswer:'დავით IV აღმაშენებელი / თამარ მეფე', explanation:'XI-XIII სს. — გაერთიანება და აღმავლობა.' },
  { id:'q37', category:'ისტორია', difficulty:'easy', questionText:'რომელ წელს დაემხო ბერლინის კედელი?', correctAnswer:'1989', explanation:'9 ნოემბერი, 1989.' },
  { id:'q38', category:'ისტორია', difficulty:'medium', questionText:'ვინ იყო ძველი ეგვიპტის ბოლო ფარაონი (დედოფალი)?', correctAnswer:'კლეოპატრა VII', explanation:'ძვ.წ. 30 წ.' },
  { id:'q39', category:'ისტორია', difficulty:'hard', questionText:'რომელ ქალაქში დაიდო "მაგნა კარტა" 1215 წელს?', correctAnswer:'რანიმიდი (ინგლისი)', explanation:'მეფე ჯონმა ხელი მოაწერა.' },
  { id:'q40', category:'მეცნიერება', difficulty:'easy', questionText:'რამდენი პლანეტაა მზის სისტემაში?', correctAnswer:'8', explanation:'პლუტონი 2006 წლიდან ჯუჯა პლანეტაა.' },
  { id:'q41', category:'მეცნიერება', difficulty:'medium', questionText:'ფარდობითობის თეორია ვინ შექმნა?', correctAnswer:'ალბერტ აინშტაინი', explanation:'სპეც. 1905, ზოგადი 1915.' },
  { id:'q42', category:'მეცნიერება', difficulty:'easy', questionText:'ადამიანის სხეულში ყველაზე დიდი ორგანო?', correctAnswer:'კანი', explanation:'ფართობით ~2 კვ.მ.' },
  { id:'q43', category:'მეცნიერება', difficulty:'medium', questionText:'რომელი გაზი შთანთქავს მცენარეს ფოტოსინთეზისას?', correctAnswer:'ნახშირორჟანგი (CO₂)', explanation:'გამოყოფს ჟანგბადს.' },
  { id:'q44', category:'მეცნიერება', difficulty:'hard', questionText:'რომელია ყველაზე მსუბუქი ქიმიური ელემენტი?', correctAnswer:'წყალბადი', explanation:'ატომური ნომერი 1.' },
  { id:'q45', category:'გეოგრაფია', difficulty:'easy', questionText:'საქართველოს დედაქალაქი?', correctAnswer:'თბილისი', explanation:'დაარსდა V საუკუნეში.' },
  { id:'q46', category:'გეოგრაფია', difficulty:'medium', questionText:'რომელი ოკეანე ყველაზე დიდია?', correctAnswer:'წყნარი ოკეანე', explanation:'დედამიწის ~1/3.' },
  { id:'q47', category:'გეოგრაფია', difficulty:'medium', questionText:'რომელი ქვეყანა აქვს ყველაზე მეტ მოსახლეობას?', correctAnswer:'ინდოეთი', explanation:'2023 წლიდან ჩინეთს გაუსწრო.' },
  { id:'q48', category:'გეოგრაფია', difficulty:'hard', questionText:'რომელ კონტინენტზეა უდაბნო სახარა?', correctAnswer:'აფრიკა', explanation:'ყველაზე დიდი ცხელი უდაბნო.' },
  { id:'q49', category:'ლიტერატურა', difficulty:'medium', questionText:'"დანაშაული და სასჯელი" ვინ დაწერა?', correctAnswer:'ფიოდორ დოსტოევსკი', explanation:'1866 წ.' },
  { id:'q50', category:'ლიტერატურა', difficulty:'medium', questionText:'"1984" (ანტიუტოპია) ვინ დაწერა?', correctAnswer:'ჯორჯ ორუელი', explanation:'1949 წ.' },
  { id:'q51', category:'ლიტერატურა', difficulty:'hard', questionText:'ილია ჭავჭავაძის "მგზავრის წერილები" რომელ მდინარეზე იწყება?', correctAnswer:'თერგი', explanation:'დარიალის ხეობა.' },
  { id:'q52', category:'ხელოვნება', difficulty:'easy', questionText:'"მონა ლიზა" ვინ დახატა?', correctAnswer:'ლეონარდო და ვინჩი', explanation:'ლუვრში ინახება.' },
  { id:'q53', category:'ხელოვნება', difficulty:'medium', questionText:'"ვარსკვლავური ღამე" ვის ეკუთვნის?', correctAnswer:'ვინსენტ ვან გოგი', explanation:'1889 წ.' },
  { id:'q54', category:'ხელოვნება', difficulty:'medium', questionText:'ცნობილი ქართველი მხატვარი, "პრიმიტივიზმის" ოსტატი?', correctAnswer:'ნიკო ფიროსმანი', explanation:'XIX-XX სს.' },
  { id:'q55', category:'სპორტი', difficulty:'easy', questionText:'რამდენი მოთამაშეა ფეხბურთის გუნდში მოედანზე?', correctAnswer:'11', explanation:'მეკარის ჩათვლით.' },
  { id:'q56', category:'სპორტი', difficulty:'medium', questionText:'შახმატში რომელი ფიგურა დგას მეფის გვერდით საწყის პოზიციაზე?', correctAnswer:'ლაზიერი (ეზო) / ვეზირი', explanation:'მეფის გვერდით — ვეზირი (დედოფალი).' },
  { id:'q57', category:'მუსიკა', difficulty:'medium', questionText:'"მეცხრე სიმფონია" (ოდა სიხარულს) ვინ შექმნა?', correctAnswer:'ლუდვიგ ვან ბეთჰოვენი', explanation:'1824 წ.' },
  { id:'q58', category:'ლოგიკა', difficulty:'medium', questionText:'რიცხვთა მწკრივი: 2, 4, 8, 16, ... — შემდეგი?', correctAnswer:'32', explanation:'ორზე გამრავლება.' },
  { id:'q59', category:'ლოგიკა', difficulty:'hard', questionText:'ექიმმა 3 აბი მოგცა, ყოველ ნახევარ საათში ერთი. რამდენ ხანში დალევ ყველას?', correctAnswer:'1 საათი', explanation:'0, 30, 60 წუთი.' },
  { id:'q60', category:'ზოგადი ცოდნა', difficulty:'easy', questionText:'ცისარტყელას რამდენი ფერი აქვს?', correctAnswer:'7', explanation:'წითელი-ნარინჯისფერი-ყვითელი-მწვანე-ცისფერი-ლურჯი-იისფერი.' },
  // ── გაფართოებული ბანკი (q61–q120) ──────────────────────────────────────
  { id:'q61', category:'ფილოსოფია', difficulty:'easy', questionText:'ვინ იყო პლატონის მასწავლებელი?', correctAnswer:'სოკრატე', explanation:'ძვ.წ. V ს. ათენელი ფილოსოფოსი.' },
  { id:'q62', category:'ფილოსოფია', difficulty:'medium', questionText:'\"ადამიანი ყველაფრის საზომია\" — ვის ეკუთვნის?', correctAnswer:'პროტაგორა', explanation:'ბერძენი სოფისტი, ძვ.წ. V ს.' },
  { id:'q63', category:'ფილოსოფია', difficulty:'medium', questionText:'\"საზოგადოებრივი ხელშეკრულების\" თეორია ვინ განავითარა?', correctAnswer:'ჟან-ჟაკ რუსო', explanation:'\"Du contrat social\", 1762 წ.' },
  { id:'q64', category:'ფილოსოფია', difficulty:'hard', questionText:'\"არსებობა წინ უსწრებს არსს\" — რომელი ფრანგი ეგზისტენციალისტის დებულებაა?', correctAnswer:'ჟან-პოლ სარტრი', explanation:'XX ს. ეგზისტენციალიზმის მთავარი ფიგურა.' },
  { id:'q65', category:'ფილოსოფია', difficulty:'easy', questionText:'ვინ იყო არისტოტელეს ცნობილი მოსწავლე, რომელიც დიდი მხედართმთავარი გახდა?', correctAnswer:'ალექსანდრე მაკედონელი', explanation:'ძვ.წ. IV ს. მაკედონიის მეფე.' },
  { id:'q66', category:'ისტორია', difficulty:'easy', questionText:'რომელ წელს დასრულდა მეორე მსოფლიო ომი?', correctAnswer:'1945', explanation:'2 სექტემბერი, 1945 — იაპონიის კაპიტულაცია.' },
  { id:'q67', category:'ისტორია', difficulty:'medium', questionText:'ვინ იყო აშშ-ის პირველი პრეზიდენტი?', correctAnswer:'ჯორჯ ვაშინგტონი', explanation:'1789–1797 წწ.' },
  { id:'q68', category:'ისტორია', difficulty:'medium', questionText:'რომელ წელს აღადგინა საქართველომ სახელმწიფო დამოუკიდებლობა (თანამედროვე)?', correctAnswer:'1991', explanation:'9 აპრილი, 1991.' },
  { id:'q69', category:'ისტორია', difficulty:'hard', questionText:'რომაული იმპერია საბოლოოდ დასავლეთ და აღმოსავლეთ ნაწილებად რომელ წელს გაიყო?', correctAnswer:'395', explanation:'იმპერატორ თეოდოსიუს I-ის სიკვდილის შემდეგ.' },
  { id:'q70', category:'ისტორია', difficulty:'easy', questionText:'ვინ მიაღწია ამერიკის კონტინენტს 1492 წელს?', correctAnswer:'ქრისტეფორე კოლუმბი', explanation:'ესპანეთის სახელით ატლანტიკა გადალახა.' },
  { id:'q71', category:'ისტორია', difficulty:'medium', questionText:'რომელი დინასტია მართავდა საფრანგეთს დიდ რევოლუციამდე?', correctAnswer:'ბურბონები', explanation:'ლუი XVI ბოლო მეფე იყო რევოლუციამდე.' },
  { id:'q72', category:'ისტორია', difficulty:'hard', questionText:'ბიზანტიის იმპერიის დედაქალაქი?', correctAnswer:'კონსტანტინოპოლი', explanation:'დღევანდელი სტამბოლი.' },
  { id:'q73', category:'ისტორია', difficulty:'medium', questionText:'ვინ იყო საბჭოთა კავშირის პირველი და უკანასკნელი პრეზიდენტი?', correctAnswer:'მიხეილ გორბაჩოვი', explanation:'1990–1991 წწ.' },
  { id:'q74', category:'მეცნიერება', difficulty:'easy', questionText:'დედამიწის ბუნებრივი თანამგზავრი?', correctAnswer:'მთვარე', explanation:'ერთადერთი ბუნებრივი თანამგზავრი.' },
  { id:'q75', category:'მეცნიერება', difficulty:'medium', questionText:'რომელი პლანეტაა მზესთან ყველაზე ახლოს?', correctAnswer:'მერკური', explanation:'მზის სისტემის ყველაზე პატარა პლანეტა.' },
  { id:'q76', category:'მეცნიერება', difficulty:'easy', questionText:'რამდენი ძვალია ზრდასრული ადამიანის სხეულში?', correctAnswer:'206', explanation:'ახალშობილს ~270 აქვს, ნაწილი ერწყმის.' },
  { id:'q77', category:'მეცნიერება', difficulty:'medium', questionText:'სისხლს წითელ ფერს რომელი ცილა აძლევს?', correctAnswer:'ჰემოგლობინი', explanation:'ჟანგბადს ატარებს, შეიცავს რკინას.' },
  { id:'q78', category:'მეცნიერება', difficulty:'hard', questionText:'ნიუტონის მეორე კანონი ფორმულით?', correctAnswer:'F = ma', explanation:'ძალა = მასა × აჩქარება.' },
  { id:'q79', category:'მეცნიერება', difficulty:'easy', questionText:'რომელი გაზი გვჭირდება სუნთქვისთვის?', correctAnswer:'ჟანგბადი (O₂)', explanation:'ატმოსფეროს ~21%.' },
  { id:'q80', category:'მეცნიერება', difficulty:'hard', questionText:'აბსოლუტური ნული ცელსიუსის შკალაზე?', correctAnswer:'-273.15 °C', explanation:'0 კელვინი.' },
  { id:'q81', category:'მეცნიერება', difficulty:'medium', questionText:'რომელ ორგანელას უწოდებენ უჯრედის \"ენერგოსადგურს\"?', correctAnswer:'მიტოქონდრია', explanation:'ATP-ს გამომუშავება.' },
  { id:'q82', category:'მეცნიერება', difficulty:'easy', questionText:'მზის სისტემის ყველაზე დიდი პლანეტა?', correctAnswer:'იუპიტერი', explanation:'გაზური გიგანტი.' },
  { id:'q83', category:'კინო', difficulty:'easy', questionText:'\"ჯურასიკ პარკი\" (1993) ვინ გადაიღო?', correctAnswer:'სტივენ სპილბერგი', explanation:'რომანის ეკრანიზაცია.' },
  { id:'q84', category:'კინო', difficulty:'medium', questionText:'\"ნათლია\" (The Godfather) ვინ დადგა?', correctAnswer:'ფრენსის ფორდ კოპოლა', explanation:'1972 წ., 3 ოსკარი.' },
  { id:'q85', category:'კინო', difficulty:'medium', questionText:'\"ინტერსტელარი\" და \"ინსეფშენი\" ვინ გადაიღო?', correctAnswer:'კრისტოფერ ნოლანი', explanation:'ბრიტანელი რეჟისორი.' },
  { id:'q86', category:'კინო', difficulty:'hard', questionText:'პირველი სრულმეტრაჟიანი ხმოვანი ფილმი?', correctAnswer:'\"ჯაზის მომღერალი\"', explanation:'The Jazz Singer, 1927 წ.' },
  { id:'q87', category:'კინო', difficulty:'easy', questionText:'Pixar-ის პირველი სრულმეტრაჟიანი ანიმაცია?', correctAnswer:'\"სათამაშოების ისტორია\"', explanation:'Toy Story, 1995 წ.' },
  { id:'q88', category:'ლიტერატურა', difficulty:'easy', questionText:'\"რომეო და ჯულიეტა\" ვინ დაწერა?', correctAnswer:'უილიამ შექსპირი', explanation:'ტრაგედია, ~1595 წ.' },
  { id:'q89', category:'ლიტერატურა', difficulty:'medium', questionText:'\"ოლივერ ტვისტი\" და \"დიდი იმედები\" ვინ დაწერა?', correctAnswer:'ჩარლზ დიკენსი', explanation:'ინგლისელი მწერალი, XIX ს.' },
  { id:'q90', category:'ლიტერატურა', difficulty:'medium', questionText:'\"ას წელი მარტოობისა\" ვინ დაწერა?', correctAnswer:'გაბრიელ გარსია მარკესი', explanation:'კოლუმბიელი, მაგიური რეალიზმი, 1967 წ.' },
  { id:'q91', category:'ლიტერატურა', difficulty:'hard', questionText:'ვაჟა-ფშაველას პოემა, სადაც მთავარი გმირი ქისტ მუცალს ცხედარს პატივს მიაგებს?', correctAnswer:'\"ალუდა ქეთელაური\"', explanation:'1888 წ.' },
  { id:'q92', category:'ლიტერატურა', difficulty:'easy', questionText:'ქართული დამწერლობის სამი სახეობიდან თანამედროვე რომელია?', correctAnswer:'მხედრული', explanation:'ასომთავრული და ნუსხური ისტორიულია.' },
  { id:'q93', category:'ლიტერატურა', difficulty:'medium', questionText:'\"ფაუსტი\" ვინ დაწერა?', correctAnswer:'იოჰან ვოლფგანგ გოეთე', explanation:'გერმანელი, XVIII-XIX სს.' },
  { id:'q94', category:'გეოგრაფია', difficulty:'easy', questionText:'იაპონიის დედაქალაქი?', correctAnswer:'ტოკიო', explanation:'მსოფლიოს ერთ-ერთი უდიდესი აგლომერაცია.' },
  { id:'q95', category:'გეოგრაფია', difficulty:'easy', questionText:'რომელ კონტინენტზეა ეგვიპტე?', correctAnswer:'აფრიკა', explanation:'სინაის ნახევარკუნძული აზიაშია.' },
  { id:'q96', category:'გეოგრაფია', difficulty:'hard', questionText:'მსოფლიოში ყველაზე ღრმა ტბა?', correctAnswer:'ბაიკალი', explanation:'~1,642 მ სიღრმე, რუსეთი.' },
  { id:'q97', category:'გეოგრაფია', difficulty:'medium', questionText:'რომელ ქვეყანას ეკუთვნის კუნძული ბალი?', correctAnswer:'ინდონეზია', explanation:'პოპულარული ტურისტული მიმართულება.' },
  { id:'q98', category:'გეოგრაფია', difficulty:'medium', questionText:'საქართველოს უმაღლესი მწვერვალი?', correctAnswer:'შხარა', explanation:'5,193 მ, კავკასიონი.' },
  { id:'q99', category:'გეოგრაფია', difficulty:'easy', questionText:'რომელი ზღვა ესაზღვრება საქართველოს დასავლეთით?', correctAnswer:'შავი ზღვა', explanation:'ბათუმი, ფოთი, სოხუმი — სანაპირო ქალაქები.' },
  { id:'q100', category:'გეოგრაფია', difficulty:'medium', questionText:'რომელი მდინარე გაივლის თბილისზე?', correctAnswer:'მტკვარი', explanation:'ჩაედინება კასპიის ზღვაში.' },
  { id:'q101', category:'გეოგრაფია', difficulty:'easy', questionText:'აშშ-ის დედაქალაქი?', correctAnswer:'ვაშინგტონი', explanation:'Washington, D.C.' },
  { id:'q102', category:'ლოგიკა', difficulty:'easy', questionText:'თუ დღეს ორშაბათია, 3 დღის შემდეგ რა დღეა?', correctAnswer:'ხუთშაბათი', explanation:'ორშ.→სამშ.→ოთხშ.→ხუთშ.' },
  { id:'q103', category:'ლოგიკა', difficulty:'medium', questionText:'მშობლის შვილი ვარ, მაგრამ ძმა არ ვარ. ვინ ვარ?', correctAnswer:'ქალიშვილი (და)', explanation:'ძმა კი არა — და.' },
  { id:'q104', category:'ლოგიკა', difficulty:'hard', questionText:'მწკრივი: 1, 1, 2, 3, 5, 8, ... — შემდეგი რიცხვი?', correctAnswer:'13', explanation:'ფიბონაჩის მიმდევრობა (8+5=13).' },
  { id:'q105', category:'ლოგიკა', difficulty:'hard', questionText:'5 მანქანა 5 ნაწილს 5 წუთში აწყობს. 100 მანქანა 100 ნაწილს რამდენ წუთში?', correctAnswer:'5 წუთი', explanation:'თითო მანქანა 5 წუთში 1 ნაწილს.' },
  { id:'q106', category:'ლოგიკა', difficulty:'easy', questionText:'რომელი უფრო მძიმეა: 1 კგ ბამბა თუ 1 კგ რკინა?', correctAnswer:'თანაბარი', explanation:'ორივე 1 კგ-ია.' },
  { id:'q107', category:'ზოგადი ცოდნა', difficulty:'easy', questionText:'კვირაში რამდენი დღეა?', correctAnswer:'7', explanation:'ორშაბათიდან კვირამდე.' },
  { id:'q108', category:'ზოგადი ცოდნა', difficulty:'medium', questionText:'რომელ ქვეყანაში წარმოიშვა ჩაი?', correctAnswer:'ჩინეთი', explanation:'ათასწლეულების ისტორია.' },
  { id:'q109', category:'ზოგადი ცოდნა', difficulty:'easy', questionText:'ევროზონის საერთო ვალუტა?', correctAnswer:'ევრო', explanation:'2002 წლიდან მიმოქცევაში.' },
  { id:'q110', category:'ზოგადი ცოდნა', difficulty:'medium', questionText:'\"მონა ლიზა\" რომელ მუზეუმშია დაცული?', correctAnswer:'ლუვრი (პარიზი)', explanation:'საფრანგეთი.' },
  { id:'q111', category:'ზოგადი ცოდნა', difficulty:'hard', questionText:'\"ნაკბეჩი ვაშლი\" რომელი კომპანიის ლოგოა?', correctAnswer:'Apple', explanation:'დააარსა სტივ ჯობსმა 1976 წ.' },
  { id:'q112', category:'ხელოვნება', difficulty:'easy', questionText:'ცნობილი მარმარილოს ქანდაკება \"დავითი\" ვინ შექმნა?', correctAnswer:'მიქელანჯელო', explanation:'1504 წ., ფლორენცია.' },
  { id:'q113', category:'ხელოვნება', difficulty:'medium', questionText:'კუბიზმის ფუძემდებელი, ესპანელი მხატვარი?', correctAnswer:'პაბლო პიკასო', explanation:'\"გერნიკას\" ავტორი.' },
  { id:'q114', category:'ხელოვნება', difficulty:'hard', questionText:'\"ყვირილი\" (The Scream) ვის ეკუთვნის?', correctAnswer:'ედვარდ მუნკი', explanation:'ნორვეგიელი მხატვარი, 1893 წ.' },
  { id:'q115', category:'სპორტი', difficulty:'easy', questionText:'ზაფხულის ოლიმპიური თამაშები რამდენ წელიწადში ერთხელ ტარდება?', correctAnswer:'4', explanation:'თანამედროვე თამაშები 1896 წლიდან.' },
  { id:'q116', category:'სპორტი', difficulty:'medium', questionText:'რამდენი მოთამაშეა საკალათბურთო გუნდში მოედანზე?', correctAnswer:'5', explanation:'თითო გუნდიდან 5.' },
  { id:'q117', category:'სპორტი', difficulty:'medium', questionText:'ტენისში წელიწადში რამდენი \"გრანდ სლემის\" ტურნირია?', correctAnswer:'4', explanation:'Australian Open, Roland Garros, Wimbledon, US Open.' },
  { id:'q118', category:'სპორტი', difficulty:'hard', questionText:'რომელ ქვეყანას აქვს ყველაზე მეტი ფეხბურთის მსოფლიო ჩემპიონობა?', correctAnswer:'ბრაზილია', explanation:'5-გზის ჩემპიონი.' },
  { id:'q119', category:'მუსიკა', difficulty:'easy', questionText:'რამდენი სიმია სტანდარტულ გიტარაზე?', correctAnswer:'6', explanation:'E-A-D-G-B-E.' },
  { id:'q120', category:'მუსიკა', difficulty:'medium', questionText:'\"წელიწადის ოთხი დრო\" (The Four Seasons) ვინ შექმნა?', correctAnswer:'ანტონიო ვივალდი', explanation:'იტალიელი ბაროკოს კომპოზიტორი.' },
  { id:'q121', category:"ისტორია", difficulty:"medium", questionText:"1453 წელს რომელი ქალაქის დაცემამ ბიზანტიის იმპერია დაასრულა?", correctAnswer:"კონსტანტინოპოლი", explanation:"ოსმალებმა ქალაქი მეჰმედ II-ის მეთაურობით აიღეს." },
  { id:'q122', category:"მეცნიერება", difficulty:"medium", questionText:"რომელი პლანეტის ღერძული ბრუნვის პერიოდი მის მზის გარშემო შემოვლის პერიოდზე გრძელია?", correctAnswer:"ვენერა", explanation:"ვენერა საკუთარ ღერძზე დაახლოებით 243 დედამიწის დღეში ბრუნავს, ხოლო მზეს 225 დღეში უვლის." },
  { id:'q123', category:"ლიტერატურა", difficulty:"hard", questionText:"რომელ ნაწარმოებში იღვიძებს გრეგორ ზამზა მწერად გარდაქმნილი?", correctAnswer:"მეტამორფოზა", explanation:"ფრანც კაფკას მოთხრობა 1915 წელს გამოქვეყნდა." },
  { id:'q124', category:"მეცნიერება", difficulty:"hard", questionText:"რომელმა მეცნიერმა ორმაგი ჭრილის ცდით სინათლის ტალღური ბუნება აჩვენა?", correctAnswer:"თომას იუნგი", explanation:"ცდამ ინტერფერენციის ზოლები გამოავლინა." },
  { id:'q125', category:"ისტორია", difficulty:"hard", questionText:"რომელი 1648 წლის ზავი უკავშირდება ოცდაათწლიანი ომის დასრულებას?", correctAnswer:"ვესტფალიის ზავი", explanation:"მან ევროპაში სახელმწიფო სუვერენიტეტის პრინციპის განვითარებას შეუწყო ხელი." },
  { id:'q126', category:"ფილოსოფია", difficulty:"hard", questionText:"რომელი ფილოსოფოსის გამოქვაბულის ალეგორია განასხვავებს ჩრდილებსა და ჭეშმარიტ რეალობას?", correctAnswer:"პლატონი", explanation:"ალეგორია მის დიალოგში „სახელმწიფო“ გვხვდება." },
  { id:'q127', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება შავი ხვრელის საზღვარს, რომლის შიგნიდან სინათლე ვეღარ აღწევს გარეთ?", correctAnswer:"მოვლენათა ჰორიზონტი", explanation:"ეს არის სივრცე-დროის საზღვარი, საიდანაც გაქცევა შეუძლებელია." },
  { id:'q128', category:"ისტორია", difficulty:"medium", questionText:"რომელმა ქართველმა მეფემ მოიგო დიდგორის ბრძოლა 1121 წელს?", correctAnswer:"დავით IV აღმაშენებელი", explanation:"ბრძოლა 1121 წლის 12 აგვისტოს გაიმართა." },
  { id:'q129', category:"ლიტერატურა", difficulty:"medium", questionText:"ვინ დაწერა რომანი დონ კიხოტზე, რომელიც ქარის წისქვილებს ებრძვის?", correctAnswer:"მიგელ დე სერვანტესი", explanation:"„დონ კიხოტი“ ესპანური ლიტერატურის კლასიკაა." },
  { id:'q130', category:"გეოგრაფია", difficulty:"hard", questionText:"რომელი ქვეყანაა მთლიანად სამხრეთ აფრიკის რესპუბლიკით გარშემორტყმული?", correctAnswer:"ლესოთო", explanation:"ლესოთო ანკლავია, რომელიც მთლიანად ერთი სახელმწიფოს შიგნით მდებარეობს." },
  { id:'q131', category:"ისტორია", difficulty:"medium", questionText:"რა ეწოდება 1773 წლის პროტესტს, როცა ბოსტონში ბრიტანული ჩაი ზღვაში გადაყარეს?", correctAnswer:"ბოსტონის ჩაის სმა", explanation:"მოვლენამ ამერიკის რევოლუციისკენ მიმავალი კრიზისი გაამწვავა." },
  { id:'q132', category:"ფილოსოფია", difficulty:"medium", questionText:"ვინ თქვა, რომ ადამიანი თავისუფლებისთვის არის განწირული?", correctAnswer:"ჟან-პოლ სარტრი", explanation:"სარტრის ეგზისტენციალიზმში თავისუფლება პასუხისმგებლობასთანაა დაკავშირებული." },
  { id:'q133', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი ნაწილაკის აღმოჩენა დაადასტურა ჯეიმს ჩედვიკმა 1932 წელს?", correctAnswer:"ნეიტრონი", explanation:"ნეიტრონი ატომის ბირთვში პროტონთან ერთად გვხვდება." },
  { id:'q134', category:"ისტორია", difficulty:"hard", questionText:"რა ეწოდება სავაჭრო მარშრუტების ქსელს, რომელიც ჩინეთს ხმელთაშუა ზღვასთან აკავშირებდა?", correctAnswer:"აბრეშუმის გზა", explanation:"მისით ვრცელდებოდა არა მხოლოდ საქონელი, არამედ იდეები და ტექნოლოგიებიც." },
  { id:'q135', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია მოვლენას, როცა მთვარე მზეს ფარავს?", correctAnswer:"მზის დაბნელება", explanation:"ეს ახალმთვარეობისას ხდება, როცა მზე, მთვარე და დედამიწა თითქმის ერთ ხაზზე დგებიან." },
  { id:'q136', category:"ხელოვნება", difficulty:"hard", questionText:"ვინ დააპროექტა ბარსელონაში საგრადა ფამილიას ტაძარი?", correctAnswer:"ანტონი გაუდი", explanation:"ტაძრის მშენებლობა 1882 წელს დაიწყო და დღემდე გრძელდება." },
  { id:'q137', category:"ისტორია", difficulty:"medium", questionText:"რომელმა რომის იმპერატორმა 313 წლის მილანის შეთანხმებით ქრისტიანთა დევნის შეწყვეტას შეუწყო ხელი?", correctAnswer:"კონსტანტინე დიდი", explanation:"შეთანხმებამ იმპერიაში რელიგიური შემწყნარებლობა გააძლიერა." },
  { id:'q138', category:"მეცნიერება", difficulty:"medium", questionText:"რა ეწოდება სითხის ზედაპირიდან აირად ქცევას დუღილის ტემპერატურის გარეშეც?", correctAnswer:"აორთქლება", explanation:"აორთქლება სითხის ზედაპირიდან სხვადასხვა ტემპერატურაზე მიმდინარეობს." },
  { id:'q139', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი პრინციპი ამბობს, რომ ნაწილაკის მდებარეობისა და იმპულსის ერთდროულად ზუსტად ცოდნა შეუძლებელია?", correctAnswer:"ჰაიზენბერგის განუსაზღვრელობის პრინციპი", explanation:"ვერნერ ჰაიზენბერგმა პრინციპი 1927 წელს ჩამოაყალიბა." },
  { id:'q140', category:"ფილოსოფია", difficulty:"hard", questionText:"ვის ეკუთვნის კატეგორიული იმპერატივი, რომლის მიხედვითაც ქმედების წესი საყოველთაო კანონად უნდა გამოდგეს?", correctAnswer:"იმანუელ კანტი", explanation:"ეს კანტის დეონტოლოგიური ეთიკის საფუძველია." },
  { id:'q141', category:"ისტორია", difficulty:"medium", questionText:"რომელი ციხის აღება გახდა საფრანგეთის რევოლუციის სიმბოლო 1789 წელს?", correctAnswer:"ბასტილია", explanation:"ბასტილია 14 ივლისს აიღეს, რომელიც საფრანგეთის ეროვნულ დღედ იქცა." },
  { id:'q142', category:"მეცნიერება", difficulty:"medium", questionText:"რომელ ძუძუმწოვარს შეუძლია ნამდვილი აქტიური ფრენა?", correctAnswer:"ღამურა", explanation:"მფრინავი ციყვები მხოლოდ ჰაერში სრიალებენ, ღამურები კი ფრთებით დაფრინავენ." },
  { id:'q143', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება ეფექტს, რომელიც ხსნის სასწრაფოს სირენის ტონის ცვლილებას მიახლოებისა და დაშორებისას?", correctAnswer:"დოპლერის ეფექტი", explanation:"წყაროსა და დამკვირვებლის მოძრაობა აღქმულ სიხშირეს ცვლის." },
  { id:'q144', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი ქალაქი მდებარეობს ევროპასა და აზიაში და ბოსფორის სრუტით იყოფა?", correctAnswer:"სტამბოლი", explanation:"ქალაქის ევროპული და აზიური ნაწილები ბოსფორითაა გაყოფილი." },
  { id:'q145', category:"ლიტერატურა", difficulty:"hard", questionText:"ვინ დაწერა „ღვთაებრივი კომედია“, სადაც ავტორი ჯოჯოხეთს, განსაწმენდელსა და სამოთხეს მოგზაურობს?", correctAnswer:"დანტე ალიგიერი", explanation:"ნაწარმოები შუა საუკუნეების იტალიური ლიტერატურის უმნიშვნელოვანესი ძეგლია." },
  { id:'q146', category:"მუსიკა", difficulty:"medium", questionText:"რომელმა კომპოზიტორმა შექმნა „წელიწადის ოთხი დრო“ და მას „წითელ მღვდელს“ უწოდებდნენ?", correctAnswer:"ანტონიო ვივალდი", explanation:"ვივალდი მღვდელი იყო და მოწითალო თმით გამოირჩეოდა." },
  { id:'q147', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება თეთრი სინათლის ფერებად დაშლას პრიზმაში?", correctAnswer:"დისპერსია", explanation:"სხვადასხვა ტალღის სიგრძე განსხვავებულად გარდატყდება." },
  { id:'q148', category:"ისტორია", difficulty:"medium", questionText:"რა სახელი მიიღო თემუჯინმა 1206 წელს მონღოლთა გაერთიანების შემდეგ?", correctAnswer:"ჩინგიზ-ყაენი", explanation:"მისი მმართველობით მონღოლთა იმპერიის გაფართოება დაიწყო." },
  { id:'q149', category:"მეცნიერება", difficulty:"medium", questionText:"რომელ ცხოველს აქვს სამი გული და ლურჯი სისხლი?", correctAnswer:"რვაფეხა", explanation:"ორი გული ლაყუჩებს ამარაგებს, მესამე კი სხეულის დანარჩენ ნაწილს." },
  { id:'q150', category:"ფილოსოფია", difficulty:"medium", questionText:"რომელ ბერძენ ფილოსოფოსს უკავშირდება გამოთქმა, რომ ერთ მდინარეში ორჯერ ვერ შეხვალ?", correctAnswer:"ჰერაკლიტე", explanation:"მისი ფილოსოფიის ცენტრალური იდეა მუდმივი ცვლილებაა." },
  { id:'q151', category:"ხელოვნება", difficulty:"medium", questionText:"რომელი იტალიური ქალაქი გახდა რენესანსის ერთ-ერთი მთავარი ცენტრი მედიჩების მფარველობით?", correctAnswer:"ფლორენცია", explanation:"აქ მოღვაწეობდნენ მიქელანჯელო, ლეონარდო და ბოტიჩელი." },
  { id:'q152', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი კანონი ამბობს, რომ დახურულ სისტემაში ენერგია არ იქმნება და არ ქრება?", correctAnswer:"ენერგიის შენახვის კანონი", explanation:"ენერგია მხოლოდ ერთი ფორმიდან მეორეში გადადის." },
  { id:'q153', category:"ისტორია", difficulty:"medium", questionText:"ვინ იყო პირველი ქალი, რომელმაც დედამიწის ორბიტა მოიარა 1963 წელს?", correctAnswer:"ვალენტინა ტერეშკოვა", explanation:"ის „ვოსტოკ 6“-ით გაფრინდა." },
  { id:'q154', category:"ისტორია", difficulty:"medium", questionText:"რომელ წელს მოეწერა ხელი ინგლისის მეფის ძალაუფლების შემზღუდველ მაგნა კარტას?", correctAnswer:"1215 წელს", explanation:"მეფე ჯონმა დოკუმენტს რანიმიდში მოაწერა ხელი." },
  { id:'q155', category:"ფილოსოფია", difficulty:"medium", questionText:"რომელი სტოიკოსი ასწავლიდა, რომ უნდა განვასხვაოთ ის, რაც ჩვენს კონტროლშია და რაც არა?", correctAnswer:"ეპიქტეტე", explanation:"კონტროლის დიქოტომია სტოიკური პრაქტიკის ძირითადი იდეაა." },
  { id:'q156', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია ატმოსფერულ მოვლენას, რომელიც პოლარულ ცაზე ფერად ნათებას ქმნის?", correctAnswer:"პოლარული ციალი", explanation:"მას მზიდან მოსული დამუხტული ნაწილაკები და დედამიწის მაგნიტური ველი წარმოქმნის." },
  { id:'q157', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება მოვლენას, რომლის გამოც ცა დღისით ლურჯია?", correctAnswer:"რეილის გაბნევა", explanation:"ატმოსფერო მოკლე ტალღის სიგრძის სინათლეს უფრო ძლიერად ფანტავს." },
  { id:'q158', category:"გეოგრაფია", difficulty:"hard", questionText:"რომელი სამხრეთამერიკული უდაბნოა დედამიწის ერთ-ერთი ყველაზე მშრალი ადგილი?", correctAnswer:"ატაკამის უდაბნო", explanation:"ის ჩილეში მდებარეობს და ზოგ რაიონში ნალექი უკიდურესად იშვიათია." },
  { id:'q159', category:"ლიტერატურა", difficulty:"medium", questionText:"ვინ დაწერა ლექსი „ყორანი“, რომლის განმეორებადი სიტყვაა „Nevermore“?", correctAnswer:"ედგარ ალან პო", explanation:"ლექსი 1845 წელს გამოქვეყნდა." },
  { id:'q160', category:"ისტორია", difficulty:"hard", questionText:"ვინ მეთაურობდა სპარტელებს თერმოპილეს ბრძოლაში ძვ. წ. 480 წელს?", correctAnswer:"ლეონიდას I", explanation:"სპარტის მეფე თერმოპილეს ბრძოლაში დაიღუპა." },
  { id:'q161', category:"მეცნიერება", difficulty:"medium", questionText:"რომელი ელემენტია ოთახის ტემპერატურაზე თხევადი მეტალი და ძველ თერმომეტრებში გამოიყენებოდა?", correctAnswer:"ვერცხლისწყალი", explanation:"ვერცხლისწყალი ტოქსიკურია, ამიტომ მისი გამოყენება შეიზღუდა." },
  { id:'q162', category:"კინო", difficulty:"hard", questionText:"ვინ გადაიღო ფილმი „დასაწყისი“, სადაც გმირები სიზმრებში სხვის ქვეცნობიერში შედიან?", correctAnswer:"კრისტოფერ ნოლანი", explanation:"ფილმი 2010 წელს გამოვიდა და სიზმრის შრეებს იკვლევს." },
  { id:'q163', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება სივრცე-დროის გამრუდებით გრავიტაციის ახსნას?", correctAnswer:"ფარდობითობის ზოგადი თეორია", explanation:"აინშტაინის თეორია გრავიტაციას მასა-ენერგიის მიერ სივრცე-დროის გამრუდებად აღწერს." },
  { id:'q164', category:"ხელოვნება", difficulty:"medium", questionText:"ვინ შექმნა ნახატი „ადამის შექმნა“ სიქსტეს კაპელის ჭერზე?", correctAnswer:"მიქელანჯელო", explanation:"ფრესკა დაახლოებით 1511–1512 წლებში შეიქმნა." },
  { id:'q165', category:"მეცნიერება", difficulty:"medium", questionText:"რა არის ქიმიური ფორმულა იმ აირისა, რომელსაც მცენარეები ფოტოსინთეზისას შთანთქავენ?", correctAnswer:"CO₂", explanation:"ნახშირორჟანგი ერთი ნახშირბადისა და ორი ჟანგბადის ატომისგან შედგება." },
  { id:'q166', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი ქალაქი იყო ბიზანტიის იმპერიის დედაქალაქი და დღეს სტამბოლის სახელითაა ცნობილი?", correctAnswer:"კონსტანტინოპოლი", explanation:"ქალაქი ოსმალებმა 1453 წელს დაიპყრეს." },
  { id:'q167', category:"მეცნიერება", difficulty:"hard", questionText:"რომელ კოსმოსურ ტელესკოპს იყენებენ ინფრაწითელ დიაპაზონში ადრეული სამყაროს შესასწავლად, რომელიც 2021 წელს გაუშვეს?", correctAnswer:"ჯეიმს ვების კოსმოსური ტელესკოპი", explanation:"ტელესკოპმა სამეცნიერო დაკვირვებები 2022 წელს დაიწყო." },
  { id:'q168', category:"ისტორია", difficulty:"medium", questionText:"ვინ აღმოაჩინა ტუტანხამონის სამარხი 1922 წელს?", correctAnswer:"ჰოვარდ კარტერი", explanation:"სამარხი მეფეთა ველზე იპოვეს." },
  { id:'q169', category:"ლიტერატურა", difficulty:"medium", questionText:"ვინ დაწერა „მობი დიკი“, რომლის გმირი კაპიტანი აჰაბი თეთრ ვეშაპს დასდევს?", correctAnswer:"ჰერმან მელვილი", explanation:"რომანი 1851 წელს გამოიცა." },
  { id:'q170', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება სინათლის გაბნევას, რომელიც მზის ჩასვლისას ცას წითელ-ნარინჯისფერს ხდის?", correctAnswer:"სინათლის გაბნევა ატმოსფეროში", explanation:"გრძელი ტალღები ატმოსფეროში უფრო შორს აღწევს, როცა მზე ჰორიზონტთანაა." },
  { id:'q171', category:"ისტორია", difficulty:"hard", questionText:"რომელი მეზღვაური დაიღუპა ფილიპინებში, სანამ მისმა ექსპედიციამ დედამიწის პირველი შემოვლა დაასრულა?", correctAnswer:"ფერდინანდ მაგელანი", explanation:"ექსპედიცია ხუან სებასტიან ელკანომ დაასრულა 1522 წელს." },
  { id:'q172', category:"მეცნიერება", difficulty:"medium", questionText:"რომელ პლანეტას აქვს საშუალო სიმკვრივე წყალზე ნაკლები?", correctAnswer:"სატურნი", explanation:"სატურნის საშუალო სიმკვრივე წყლის სიმკვრივეზე დაბალია." },
  { id:'q173', category:"ისტორია", difficulty:"medium", questionText:"რომელმა ფრანგმა ქალმა ითამაშა მნიშვნელოვანი როლი ორლეანის ალყის მოხსნაში ასწლიანი ომისას?", correctAnswer:"ჟანა დარკი", explanation:"1429 წლის გამარჯვებებმა ფრანგთა წინააღმდეგობა გააძლიერა." },
  { id:'q174', category:"მეცნიერება", difficulty:"hard", questionText:"რა ჰქვია პროცესს, როცა აირი პირდაპირ მყარ მდგომარეობაში გადადის?", correctAnswer:"დესუბლიმაცია", explanation:"ეს სუბლიმაციის საპირისპირო პროცესია." },
  { id:'q175', category:"მეცნიერება", difficulty:"medium", questionText:"რომელი ორგანოიდია ცნობილი როგორც უჯრედის ენერგოსადგური?", correctAnswer:"მიტოქონდრია", explanation:"მიტოქონდრიაში უჯრედისთვის საჭირო ATP-ის დიდი ნაწილი წარმოიქმნება." },
  { id:'q176', category:"ისტორია", difficulty:"hard", questionText:"რომელი ძველი ცივილიზაციის დამწერლობას ეწოდება ლურსმული?", correctAnswer:"შუმერული", explanation:"შუმერებმა მესოპოტამიაში თიხის ფირფიტებზე ლურსმული ნიშნები გამოიყენეს." },
  { id:'q177', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი კანონი აღწერს მუდმივ ტემპერატურაზე გაზის წნევისა და მოცულობის უკუპროპორციულობას?", correctAnswer:"ბოილის კანონი", explanation:"რობერტ ბოილის კანონი წნევასა და მოცულობას შორის კავშირს ადგენს." },
  { id:'q178', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია მცენარის მწვანე პიგმენტს, რომელიც სინათლეს შთანთქავს?", correctAnswer:"ქლოროფილი", explanation:"ქლოროფილი ფოტოსინთეზის პროცესში მონაწილეობს." },
  { id:'q179', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი ფიზიკური ეფექტი იწვევს სინათლის სიხშირის ცვლილებას მოძრავ წყაროსა და დამკვირვებელს შორის?", correctAnswer:"დოპლერის ეფექტი", explanation:"ეფექტი ტალღების სიხშირის აღქმას ცვლის." },
  { id:'q180', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი აფრიკული ტბა ესაზღვრება ტანზანიას, უგანდასა და კენიას?", correctAnswer:"ვიქტორიას ტბა", explanation:"ის აფრიკის უდიდესი ტბაა ფართობით." },
  { id:'q181', category:"მუსიკა", difficulty:"hard", questionText:"ვინ შექმნა ოპერა „ჯადოსნური ფლეიტა“ და დაუმთავრებელი რეკვიემი?", correctAnswer:"ვოლფგანგ ამადეუს მოცარტი", explanation:"მოცარტი 1791 წელს გარდაიცვალა, რეკვიემი კი მოწაფეებმა დაასრულეს." },
  { id:'q182', category:"ლიტერატურა", difficulty:"hard", questionText:"ვინ დაწერა დისტოპიური რომანი „1984“, სადაც მოქალაქეებს დიდი ძმა აკვირდება?", correctAnswer:"ჯორჯ ორუელი", explanation:"რომანი 1949 წელს გამოიცა." },
  { id:'q183', category:"კინო", difficulty:"medium", questionText:"ვინ გადაიღო ფილმი „უცხოპლანეტელი“ (E.T.)?", correctAnswer:"სტივენ სპილბერგი", explanation:"ფილმი 1982 წელს გამოვიდა." },
  { id:'q184', category:"ხელოვნება", difficulty:"medium", questionText:"ვინ შექმნა ქანდაკება „მოაზროვნე“?", correctAnswer:"ოგიუსტ როდენი", explanation:"ქანდაკება თავდაპირველად „ჯოჯოხეთის კარიბჭის“ კომპოზიციისთვის შეიქმნა." },
  { id:'q185', category:"ფილოსოფია", difficulty:"hard", questionText:"რომელი ფილოსოფოსის აზრით, სათნოება ოქროს შუალედის პოვნას გულისხმობს?", correctAnswer:"არისტოტელე", explanation:"მის ეთიკაში სათნოება უკიდურესობებს შორის სწორ ზომას ნიშნავს." },
  { id:'q186', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი მდინარე მიედინება ბუდაპეშტში და ქალაქს ბუდასა და პეშტად ყოფს?", correctAnswer:"დუნაი", explanation:"დუნაი ევროპის ერთ-ერთი უმნიშვნელოვანესი მდინარეა." },
  { id:'q187', category:"მეცნიერება", difficulty:"medium", questionText:"რამდენი გული აქვს რვაფეხას?", correctAnswer:"სამი", explanation:"ორი გული სისხლს ლაყუჩებში ტუმბავს, მესამე კი სხეულში." },
  { id:'q188', category:"ისტორია", difficulty:"hard", questionText:"რომელი ძველი ქალაქი იყო ათენური დემოკრატიის განვითარების მთავარი ცენტრი?", correctAnswer:"ათენი", explanation:"მისი მოქალაქეები სახალხო კრებაში მონაწილეობდნენ, თუმცა ქალებსა და მონებს პოლიტიკური უფლებები არ ჰქონდათ." },
  { id:'q189', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი სრუტე აკავშირებს ატლანტის ოკეანეს ხმელთაშუა ზღვასთან?", correctAnswer:"გიბრალტარის სრუტე", explanation:"ის ესპანეთსა და მაროკოს შორის მდებარეობს." },
  { id:'q190', category:"ლიტერატურა", difficulty:"medium", questionText:"ვინ დაწერა „ბრაზის მტევნები“, დიდი დეპრესიის დროინდელ მიგრანტებზე?", correctAnswer:"ჯონ სტაინბეკი", explanation:"რომანი 1939 წელს გამოქვეყნდა." },
  { id:'q191', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია პროცესს, როცა წყლის ორთქლი თხევად წვეთებად იქცევა?", correctAnswer:"კონდენსაცია", explanation:"კონდენსაცია აირის თხევად მდგომარეობაში გადასვლაა." },
  { id:'q192', category:"ისტორია", difficulty:"medium", questionText:"ვინ იყო პირველი ადამიანი კოსმოსში?", correctAnswer:"იური გაგარინი", explanation:"მან დედამიწის ორბიტა 1961 წლის 12 აპრილს მოიარა." },
  { id:'q193', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება ატომის ბირთვში პროტონებისა და ნეიტრონების შემაკავშირებელ ძლიერ ურთიერთქმედებას?", correctAnswer:"ძლიერი ბირთვული ურთიერთქმედება", explanation:"ეს ფუნდამენტური ურთიერთქმედება ბირთვის სტაბილურობას უზრუნველყოფს." },
  { id:'q194', category:"ხელოვნება", difficulty:"medium", questionText:"რომელმა მხატვარმა შექმნა „მეხსიერების მუდმივობა“, სადაც საათები დნება?", correctAnswer:"სალვადორ დალი", explanation:"ნამუშევარი 1931 წელს შეიქმნა და სიურრეალიზმის სიმბოლოდ იქცა." },
  { id:'q195', category:"ფილოსოფია", difficulty:"medium", questionText:"რომელი ფილოსოფიური მიმდინარეობა აფასებს ქმედებას მისი შედეგებით და საერთო კეთილდღეობით?", correctAnswer:"უტილიტარიზმი", explanation:"უტილიტარიზმი მორალურ შეფასებას შედეგებს უკავშირებს." },
  { id:'q196', category:"მეცნიერება", difficulty:"medium", questionText:"რომელ პლანეტაზეა მზის სისტემის უდიდესი ცნობილი ვულკანი, ოლიმპუს მონსი?", correctAnswer:"მარსი", explanation:"ოლიმპუს მონსი მარსზე მდებარეობს." },
  { id:'q197', category:"ისტორია", difficulty:"hard", questionText:"რომელი ძველი ბერძენი ისტორიკოსი მოიხსენიება ხშირად როგორც „ისტორიის მამა“?", correctAnswer:"ჰეროდოტე", explanation:"მისი ნაშრომი ბერძენ-სპარსელთა ომებსაც აღწერს." },
  { id:'q198', category:"ლიტერატურა", difficulty:"medium", questionText:"ვინ დაწერა „ფაუსტი“, სადაც მეცნიერი მეფისტოფელს გარიგებას უდებს?", correctAnswer:"იოჰან ვოლფგანგ გოეთე", explanation:"გოეთე ნაწარმოებზე ათწლეულების განმავლობაში მუშაობდა." },
  { id:'q199', category:"გეოგრაფია", difficulty:"hard", questionText:"რომელი ქვეყნის ტერიტორიის ნაწილს უკავია კუნძულ ბორნეოს სამხრეთი და ცენტრალური ნაწილი?", correctAnswer:"ინდონეზია", explanation:"ინდონეზიურ ნაწილს კალიმანტანი ეწოდება." },
  { id:'q200', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია ცხოველთა სეზონურ გადაადგილებას ერთი რეგიონიდან მეორეში?", correctAnswer:"მიგრაცია", explanation:"მიგრაცია ხშირად საკვების, გამრავლებისა და კლიმატის ცვლილებას უკავშირდება." },
  { id:'q201', category:"ისტორია", difficulty:"medium", questionText:"რომელ წელს დაეცა ბერლინის კედელი?", correctAnswer:"1989 წელს", explanation:"კედლის გახსნა 1989 წლის 9 ნოემბერს მოხდა." },
  { id:'q202', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი მეცნიერი ჩამოაყალიბა ევოლუციის ბუნებრივი გადარჩევის თეორია?", correctAnswer:"ჩარლზ დარვინი", explanation:"მისი წიგნი „სახეობათა წარმოშობის შესახებ“ 1859 წელს გამოიცა." },
  { id:'q203', category:"კინო", difficulty:"hard", questionText:"ვინ გადაიღო „გრანდ ბუდაპეშტის სასტუმრო“?", correctAnswer:"უეს ანდერსონი", explanation:"ფილმი 2014 წელს გამოვიდა და სიმეტრიული კომპოზიციებითაა ცნობილი." },
  { id:'q204', category:"მუსიკა", difficulty:"medium", questionText:"რომელმა კომპოზიტორმა შექმნა „მეცხრე სიმფონია“ და „ოდა სიხარულს“?", correctAnswer:"ლუდვიგ ვან ბეთჰოვენი", explanation:"სიმფონიის პრემიერა 1824 წელს გაიმართა." },
  { id:'q205', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია ცხოველთა უნარს, ბგერის არეკვლით ობიექტები აღმოაჩინონ?", correctAnswer:"ექოლოკაცია", explanation:"ღამურები და დელფინები ამ მეთოდს იყენებენ." },
  { id:'q206', category:"ისტორია", difficulty:"hard", questionText:"რომელი დედოფალი იყო ძველი ეგვიპტის პტოლემეური დინასტიის უკანასკნელი მმართველი?", correctAnswer:"კლეოპატრა VII", explanation:"მისი სიკვდილის შემდეგ ეგვიპტე რომის პროვინციად იქცა." },
  { id:'q207', category:"ლოგიკა", difficulty:"medium", questionText:"სამი ყუთის ყველა ეტიკეტი არასწორია: „ვაშლი“, „ფორთოხალი“, „შერეული“. ერთი ხილის ამოღებით როგორ გაარკვევთ შიგთავსს?", correctAnswer:"ხილი უნდა ამოვიღოთ „შერეული“ წარწერის ყუთიდან", explanation:"რადგან ყველა ეტიკეტი მცდარია, ეს ყუთი შერეული ვერ იქნება; ამოღებული ხილი მის შიგთავსს ადგენს და დანარჩენი ორის გამოცნობასაც შესაძლებელს ხდის." },
  { id:'q208', category:"მეცნიერება", difficulty:"hard", questionText:"რა ეწოდება სინათლის ზემოქმედებით ლითონის ზედაპირიდან ელექტრონების ამოტყორცნას?", correctAnswer:"ფოტოელექტრული ეფექტი", explanation:"აინშტაინმა ეფექტის ახსნა სინათლის კვანტური ბუნების გამოყენებით წარმოადგინა." },
  { id:'q209', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელი ქვეყნის მთავრობის ადგილსამყოფელია ლა-პასი, ხოლო კონსტიტუციური დედაქალაქია სუკრე?", correctAnswer:"ბოლივია", explanation:"ქვეყანაში დედაქალაქის ფუნქციები ორ ქალაქს შორისაა განაწილებული." },
  { id:'q210', category:"ისტორია", difficulty:"medium", questionText:"ვინ იყო აშშ-ის პირველი პრეზიდენტი?", correctAnswer:"ჯორჯ ვაშინგტონი", explanation:"მან პრეზიდენტის თანამდებობა 1789 წელს დაიკავა." },
  { id:'q211', category:"მეცნიერება", difficulty:"medium", questionText:"რომელი ორგანო გამოიმუშავებს ინსულინს?", correctAnswer:"კუჭქვეშა ჯირკვალი", explanation:"ინსულინი სისხლში გლუკოზის დონეს არეგულირებს." },
  { id:'q212', category:"ლიტერატურა", difficulty:"hard", questionText:"ვინ დაწერა „ას წელიწად მარტოობისა“?", correctAnswer:"გაბრიელ გარსია მარკესი", explanation:"რომანი მაგიური რეალიზმის ერთ-ერთი ყველაზე ცნობილი ნიმუშია." },
  { id:'q213', category:"ხელოვნება", difficulty:"medium", questionText:"ვინ დახატა „გერნიკა“, ომის სისასტიკის ამსახველი დიდი ტილო?", correctAnswer:"პაბლო პიკასო", explanation:"ნახატი 1937 წელს ესპანეთის სამოქალაქო ომის კონტექსტში შეიქმნა." },
  { id:'q214', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია დედამიწის გარშემო არსებულ აირთა გარსს?", correctAnswer:"ატმოსფერო", explanation:"ატმოსფერო იცავს პლანეტას და ამინდის მოვლენებს განაპირობებს." },
  { id:'q215', category:"ფილოსოფია", difficulty:"hard", questionText:"ვინ დაწერა „ლევიათანი“, სადაც ძლიერი სუვერენული ძალაუფლება წესრიგის გარანტიად მიიჩნევა?", correctAnswer:"თომას ჰობსი", explanation:"ნაშრომი 1651 წელს გამოიცა." },
  { id:'q216', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია მყარ სხეულს სითხედ გადასვლის პროცესს?", correctAnswer:"დნობა", explanation:"დნობა ხდება მაშინ, როცა ნივთიერება დნობის ტემპერატურას აღწევს." },
  { id:'q217', category:"ისტორია", difficulty:"hard", questionText:"რომელი ცივილიზაციის დედაქალაქი იყო ტენოჩტიტლანი, დღევანდელი მეხიკოს ადგილას?", correctAnswer:"აცტეკების", explanation:"ტენოჩტიტლანი აცტეკების იმპერიის პოლიტიკური და რელიგიური ცენტრი იყო." },
  { id:'q218', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელია მსოფლიოს უდიდესი ჩაკეტილი წყალსატევი?", correctAnswer:"კასპიის ზღვა", explanation:"მიუხედავად სახელისა, ის ოკეანესთან ბუნებრივი სრუტით არ არის დაკავშირებული." },
  { id:'q219', category:"მეცნიერება", difficulty:"hard", questionText:"რა ჰქვია მოვლენას, როცა გაცხელებისას სხეულის მოცულობა იზრდება?", correctAnswer:"თერმული გაფართოება", explanation:"ტემპერატურის მატებისას ნაწილაკების საშუალო დაშორება იზრდება." },
  { id:'q220', category:"ისტორია", difficulty:"medium", questionText:"რომელი ქართველი მმართველის ეპოქას უკავშირდება საქართველოს პოლიტიკური და კულტურული აღმავლობა XII–XIII საუკუნეების მიჯნაზე?", correctAnswer:"თამარ მეფე", explanation:"მისი მმართველობისას საქართველომ დიდ პოლიტიკურ და კულტურულ აღმავლობას მიაღწია." },
  { id:'q221', category:"კინო", difficulty:"medium", questionText:"ვინ გადაიღო „ტიტანიკი“ (1997)?", correctAnswer:"ჯეიმს კემერონი", explanation:"ფილმმა 11 ოსკარი მოიპოვა." },
  { id:'q222', category:"მეცნიერება", difficulty:"hard", questionText:"რომელი ელემენტის ატომური ნომერია 79?", correctAnswer:"ოქრო", explanation:"ოქროს ქიმიური სიმბოლოა Au." },
  { id:'q223', category:"გეოგრაფია", difficulty:"medium", questionText:"რომელია დედამიწის უმაღლესი მწვერვალი ზღვის დონიდან?", correctAnswer:"ევერესტი", explanation:"მისი სიმაღლე დაახლოებით 8 849 მეტრია." },
  { id:'q224', category:"ლოგიკა", difficulty:"hard", questionText:"სამი ადამიანი ამბობს: „ორი მამა და ორი შვილი ვართ“. როგორ შეიძლება ისინი მხოლოდ სამნი იყვნენ?", correctAnswer:"ბაბუა, მამა და შვილი", explanation:"შუა თაობის ადამიანი ერთდროულად შვილია და მამა." },
  { id:'q225', category:"მეცნიერება", difficulty:"medium", questionText:"რა ჰქვია ცხოველებს, რომელთა სხეულის ტემპერატურა ძირითადად გარემოს ტემპერატურაზეა დამოკიდებული?", correctAnswer:"ექტოთერმული", explanation:"ასეთი ცხოველები სხეულის სითბოს ძირითადად გარემოდან იღებენ." },
  { id:'q226', category:"ხელოვნება", difficulty:"hard", questionText:"რომელმა მხატვარმა შექმნა „ყვირილი“?", correctAnswer:"ედვარდ მუნკი", explanation:"ნორვეგიელმა მხატვარმა ნამუშევრის რამდენიმე ვერსია შექმნა." },
];

// ── In-memory state ────────────────────────────────────────────────────────
const matches = new Map<string, WWWMatch>();
/** userId → the match they are at: as a participant, or watching. One table at a time. */
const userMatch = new Map<string, string>();

function code6(): string { return randomBytes(3).toString('hex').toUpperCase(); }

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/** First team to this many points wins. */
export const WWW_WIN_SCORE = 10;
/** How long the host may be gone (a phone that lost signal) before the game ends for everybody. */
export const HOST_GRACE_MS = 90_000;

// ── The table kit's view of a match ────────────────────────────────────────

/** The kit's `Table` over a WWW match, with the match it stands for (the socket adapter's type). */
export type WWWTable = Table<WWWPlayer> & { match: WWWMatch };

/**
 * The kit's view of a match: the same player objects in an array, the same watcher list and the same
 * `kicked`/`nudgedAt`. A fresh view each time — never stored — so it cannot go stale.
 */
export function tableView(m: WWWMatch): WWWTable {
  return { id: m.id, hostId: m.hostId, players: Object.values(m.players), spectators: m.spectators, kicked: m.kicked, nudgedAt: m.nudgedAt, match: m };
}

/** Run a kit call on a match, then keep what the kit may have replaced: the host, and the watcher list. */
function withTable<T>(m: WWWMatch, fn: (t: WWWTable) => T): T {
  const t = tableView(m);
  try { return fn(t); } finally { m.hostId = t.hostId; m.spectators = t.spectators; }
}

export function isWatching(m: WWWMatch, userId: string): boolean { return m.spectators.some(s => s.userId === userId); }

/** May this viewer see the channel a chat message was sent on? The host every one; a team its own; all the broadcasts. */
export function seesChat(m: WWWMatch, viewerId: string, msg: Pick<WWWChatMsg, 'channel'>): boolean {
  return viewerId === m.hostId || msg.channel === 'broadcast' || (m.players[viewerId]?.teamId ?? null) === msg.channel;
}

// ── What a screen is sent ──────────────────────────────────────────────────

const publicPlayer = (p: WWWPlayer): WWWPlayerPublic =>
  ({ userId: p.userId, nickname: p.nickname, teamId: p.teamId, isCaptain: p.isCaptain, connected: p.connected, ...lookOf(p) });

/**
 * One viewer's version of the match — the isolation protocol.
 *
 * - Answers: the host sees every team's as it comes in; a team member only their own team's; a watcher (and
 *   anybody else) none, until the round result is shown.
 * - The correct answer and its explanation: the host has them from the start (they read and judge); everybody
 *   else from the moment the answers are locked in (judging — the screen shows it to the whole table then), never
 *   while a team could still use it.
 * - Chat: the host every channel; a team member the broadcasts and their own team's; a watcher the broadcasts.
 */
export function toPublic(m: WWWMatch, viewerId = ''): WWWMatchPublic {
  const q = m.questions[m.currentQuestionIndex] ?? null;
  const showQuestion = m.status !== 'waiting' && m.status !== 'finished';
  const revealed = m.status === 'round_result' || m.status === 'finished';
  const isHost = viewerId !== '' && viewerId === m.hostId;
  const viewerTeam = m.players[viewerId]?.teamId ?? null;
  let answers = m.answers;
  if (!revealed && !isHost) {
    answers = viewerTeam && m.answers[viewerTeam] ? { [viewerTeam]: m.answers[viewerTeam]! } : {};
  }
  const answerKnown = isHost || m.status === 'judging' || m.status === 'round_result';
  const currentQuestion = !showQuestion || !q ? null : answerKnown ? q : { ...q, correctAnswer: '', explanation: '' };
  const chat = m.chat.filter(c => seesChat(m, viewerId, c)).slice(-60);
  const players: Record<string, WWWPlayerPublic> = {};
  for (const p of Object.values(m.players)) players[p.userId] = publicPlayer(p);
  return {
    id: m.id, code: m.code, status: m.status, hostId: m.hostId,
    players, spectators: publicWatchers(m), settings: m.settings, teams: m.teams,
    currentQuestion,
    currentQuestionIndex: m.currentQuestionIndex,
    totalQuestions: m.questions.length,
    answers, answeredTeams: Object.keys(m.answers), scores: m.scores,
    timerEndsAt: m.timerEndsAt, voiceSessionId: m.voiceSessionId,
    chat, dissolved: m.dissolved, endReason: m.endReason,
    myUserId: viewerId,
    ...viewerFlags(tableView(m), viewerId),
  };
}

const TEAM_COLORS = ['#ff2244', '#0090ff', '#22c55e', '#f59e0b'];
const TEAM_NAMES  = ['გუნდი A', 'გუნდი B', 'გუნდი C', 'გუნდი D'];

export function createMatch(hostId: string, socketId: string, nickname: string, opts: Partial<WWWSettings> = {}, who?: Who): WWWMatch {
  const id = randomBytes(8).toString('hex');
  const settings: WWWSettings = {
    maxTeams: 2, maxPlayersPerTeam: 6,
    questionsCount: opts.questionsCount === 15 ? 15 : 10,
    discussionSeconds: Math.min(120, Math.max(20, Number(opts.discussionSeconds ?? 60) || 60)),
    spectatorsAllowed: opts.spectatorsAllowed !== false,
  };
  const teams: WWWTeam[] = [
    { id: 'team_a', name: TEAM_NAMES[0]!, color: TEAM_COLORS[0]!, captainId: null, playerIds: [] },
    { id: 'team_b', name: TEAM_NAMES[1]!, color: TEAM_COLORS[1]!, captainId: null, playerIds: [] },
  ];
  const scores: Record<string, number> = { team_a: 0, team_b: 0 };
  const m: WWWMatch = {
    id, code: code6(), status: 'waiting', hostId,
    // The creator is the HOST / moderator — on no team. Participants pick Team A or Team B in the lobby.
    players: { [hostId]: { userId: hostId, socketId, nickname, teamId: null, isCaptain: false, connected: true, ...person(who) } },
    spectators: [], kicked: new Set(), ...bornPrivate('www', hostId), nudgedAt: new Map(),
    settings, teams, questions: [],
    currentQuestionIndex: 0, answers: {}, scores,
    timerEndsAt: null, voiceSessionId: randomBytes(6).toString('hex'),
    chat: [], dissolved: false, endReason: null, createdAt: Date.now(),
  };
  matches.set(id, m);
  userMatch.set(hostId, id);
  setTimeout(() => matches.delete(id), 2 * 60 * 60 * 1000).unref?.();
  return m;
}

export function getMatch(id: string): WWWMatch | null { return matches.get(id) ?? null; }
export function getMatchByCode(code: string): WWWMatch | null {
  for (const m of matches.values()) if (m.code === code.toUpperCase() && m.status !== 'finished') return m;
  return null;
}
export function getMatchIdForUser(userId: string): string | null { return userMatch.get(userId) ?? null; }
/** The table someone is at, as a participant or a watcher. */
export function tableOf(userId: string): WWWMatch | null {
  const id = userMatch.get(userId);
  return id ? matches.get(id) ?? null : null;
}

const teamPlayerCount = (m: WWWMatch): number => m.teams.reduce((n, t) => n + t.playerIds.length, 0);
const open = (m: WWWMatch): boolean => m.status !== 'finished' && hasSomeoneIn(Object.values(m.players));

/** The hub's list: tables still going, with somebody still at them. */
export function listMatches(): WWWListItem[] {
  // To play: the tables still in the lobby (a game under way is watched, not joined — see listWatchable).
  return [...matches.values()].filter(m => isListed(m) && open(m) && m.status === 'waiting').map(m => ({
    id: m.id, code: m.code, status: m.status,
    playerCount: teamPlayerCount(m),
    hostNickname: m.players[m.hostId]?.nickname ?? 'Host',
    hostName: m.players[m.hostId]?.nickname ?? 'Host',
    questionsCount: m.settings.questionsCount,
    maxPlayers: m.settings.maxTeams * m.settings.maxPlayersPerTeam,
    spectatorCount: watcherCount(m),
  }));
}

/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export function listWatchable(): WWWWatchItem[] {
  return [...matches.values()].filter(m => isListed(m) && open(m) && m.settings.spectatorsAllowed).map(m => {
    const hostName = m.players[m.hostId]?.nickname ?? 'Host';
    return {
      id: m.id, code: m.code, status: m.status,
      playerCount: teamPlayerCount(m), hostNickname: hostName, hostName,
      questionsCount: m.settings.questionsCount,
      maxPlayers: m.settings.maxTeams * m.settings.maxPlayersPerTeam,
      spectatorCount: watcherCount(m),
    };
  });
}

/** Take somebody off their team (they stay at the table). A captain's armband passes to the next teammate. */
function dropFromTeam(m: WWWMatch, userId: string): void {
  const p = m.players[userId];
  for (const team of m.teams) {
    if (!team.playerIds.includes(userId)) continue;
    team.playerIds = team.playerIds.filter(id => id !== userId);
    if (team.captainId === userId) {
      team.captainId = team.playerIds.find(id => m.players[id]?.connected) ?? team.playerIds[0] ?? null;
      if (team.captainId && m.players[team.captainId]) m.players[team.captainId]!.isCaptain = true;
    }
  }
  if (p) { p.teamId = null; p.isCaptain = false; }
}

/** Put a participant on a team; the first one there wears the armband. */
function putOnTeam(m: WWWMatch, p: WWWPlayer, team: WWWTeam): void {
  p.teamId = team.id;
  p.isCaptain = !team.captainId;
  if (!team.captainId) team.captainId = p.userId;
  team.playerIds.push(p.userId);
}

const hasRoom = (m: WWWMatch, team: WWWTeam): boolean => team.playerIds.length < m.settings.maxPlayersPerTeam;

/** Somebody watching becomes a participant (a team player, or the host): off the watcher list, into `players`. */
function watcherToPlayer(m: WWWMatch, w: Seat): WWWPlayer {
  withTable(m, t => dropWatcher(t, w.userId));
  const p: WWWPlayer = { userId: w.userId, socketId: w.socketId, nickname: w.nickname, connected: w.connected, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, staff: w.staff, teamId: null, isCaptain: false };
  m.players[w.userId] = p;
  return p;
}

/** A participant (not on a team any more) becomes somebody watching. */
function playerToWatcher(m: WWWMatch, p: WWWPlayer): void {
  dropFromTeam(m, p.userId);
  delete m.players[p.userId];
  const { teamId: _t, isCaptain: _c, ...seat } = p;
  m.spectators.push(seat);
}

export function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: WWWMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.kicked.has(userId)) return null;
  const ex = m.players[userId];
  if (ex) {
    ex.socketId = socketId; ex.connected = true;
    userMatch.set(userId, matchId);
    return { match: m, isNew: false };
  }
  if (m.status !== 'waiting') return null;
  // Onto the smaller team that still has room.
  const team = [...m.teams].filter(t => hasRoom(m, t)).sort((a, b) => a.playerIds.length - b.playerIds.length)[0];
  if (!team) return null;
  const watcher = m.spectators.find(s => s.userId === userId);
  const p: WWWPlayer = watcher
    ? watcherToPlayer(m, { ...watcher, socketId, connected: true })
    : { userId, socketId, nickname, teamId: null, isCaptain: false, connected: true, ...person(who) };
  m.players[userId] = p;
  putOnTeam(m, p, team);
  userMatch.set(userId, matchId);
  return { match: m, isNew: true };
}

/**
 * Sit down to watch — in the lobby or mid-game, never at a game that is over or at a table that does not allow
 * it. A participant who asks to watch their own table is simply back at it.
 */
export function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): { match: WWWMatch; isNew: boolean } | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished' || !m.settings.spectatorsAllowed) return null;
  const res = withTable(m, t => addWatcher(t, userId, socketId, nickname, who));
  if (!res) return null;
  userMatch.set(userId, matchId);
  return { match: m, isNew: res.isNew };
}

/** Nobody is left at the table: deleted, or — with somebody still there to be told — closed. */
function closeIfEmpty(m: WWWMatch): WWWMatch | null {
  if (Object.keys(m.players).length > 0) return m;
  if (m.spectators.length === 0) { matches.delete(m.id); return null; }
  if (m.status !== 'finished') endForEverybody(m, 'host_left');
  return m;
}

/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export function leaveSpectator(matchId: string, userId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m) return null;
  withTable(m, t => dropWatcher(t, userId));
  if (userMatch.get(userId) === matchId) userMatch.delete(userId);
  return closeIfEmpty(m);
}

/** The game stops before its last question, for everybody at the table — watchers are told too. */
function endForEverybody(m: WWWMatch, reason: WWWEndReason): void {
  m.status = 'finished';
  m.dissolved = true;
  m.endReason = reason;
  m.timerEndsAt = null;
}

/** Every team still playing has sent its answer: on to judging, without waiting for the clock. */
function maybeCloseDiscussion(m: WWWMatch): void {
  if (m.status !== 'discussion') return;
  const active = m.teams.filter(t => t.playerIds.length > 0);
  if (active.length > 0 && active.every(t => m.answers[t.id])) {
    m.status = 'judging';
    m.timerEndsAt = null;
  }
}

/**
 * A participant leaves the table — by choice, or because they were removed.
 *
 * - The host: the game ends for everybody (see the top of this file) — unless it is already over.
 * - A team player: off the team (a captain's armband passes on) and gone. In the middle of a game a team that
 *   has nobody left cannot play, so the game ends for everybody; otherwise it goes on — and a discussion that
 *   was only waiting for answers that are now all in moves on to judging.
 */
function removePlayer(m: WWWMatch, userId: string): WWWMatch | null {
  if (userMatch.get(userId) === m.id) userMatch.delete(userId);
  const p = m.players[userId];
  if (!p) return m;
  const wasHost = m.hostId === userId;
  dropFromTeam(m, userId);
  delete m.players[userId];
  const playing = m.status !== 'waiting' && m.status !== 'finished';
  if (wasHost && m.status !== 'finished') endForEverybody(m, 'host_left');
  else if (playing && m.teams.some(t => t.playerIds.length === 0)) endForEverybody(m, 'team_empty');
  else maybeCloseDiscussion(m);
  return closeIfEmpty(m);
}

export function leaveMatch(matchId: string, userId: string): WWWMatch | null {
  const m = matches.get(matchId);
  return m ? removePlayer(m, userId) : null;
}

/**
 * Remove someone from the table: the host may, and so may staff at the table. A removed host ends the game
 * like a host who walks out; a removed captain's armband passes on. They do not get back in.
 */
export function kickFromTable(matchId: string, byUserId: string, targetUserId: string): { match: WWWMatch | null; target: Seat } | null {
  const m = matches.get(matchId);
  if (!m) return null;
  const target = withTable(m, t => kickTarget(t, byUserId, targetUserId));
  if (!target) return null;
  const match = m.players[targetUserId] ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId);
  return { match, target };
}

/**
 * May the host hand the table to this person? Only to somebody who can fairly hold it — who has not been on a
 * team in this game: somebody watching, at any time; a team player only in the lobby, before any question.
 */
export function canTakeHost(m: WWWMatch, userId: string): boolean {
  if (m.status === 'finished' || userId === m.hostId) return false;
  if (m.spectators.some(s => s.userId === userId && s.connected)) return true;
  const p = m.players[userId];
  return !!p && p.connected && m.status === 'waiting';
}

/** The host hands the table over (see canTakeHost). The old host is then watching; in the lobby they may sit on a team. */
export function transferHost(matchId: string, byUserId: string, targetUserId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || !canTakeHost(m, targetUserId)) return null;
  const watcher = m.spectators.find(s => s.userId === targetUserId);
  if (watcher) watcherToPlayer(m, watcher);
  else dropFromTeam(m, targetUserId);
  m.hostId = targetUserId;
  const old = m.players[byUserId];
  if (old) {
    if (old.connected) playerToWatcher(m, old);
    else { delete m.players[byUserId]; if (userMatch.get(byUserId) === m.id) userMatch.delete(byUserId); }
  }
  return m;
}

/** "Wake up": between participants — the host included; a watcher neither pokes nor is poked. */
export function nudge(matchId: string, byUserId: string, targetUserId: string, now: number = Date.now()): { from: string; to: WWWPlayer } | 'cooldown' | null {
  const m = matches.get(matchId);
  if (!m) return null;
  return withTable(m, t => nudgeTarget(t, byUserId, targetUserId, now));
}

export function assignCaptain(matchId: string, hostId: string, teamId: string, newCaptainId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId) return null;
  const team = m.teams.find(t => t.id === teamId);
  if (!team || !team.playerIds.includes(newCaptainId)) return null;
  if (team.captainId && m.players[team.captainId]) m.players[team.captainId]!.isCaptain = false;
  team.captainId = newCaptainId;
  if (m.players[newCaptainId]) m.players[newCaptainId]!.isCaptain = true;
  return m;
}

/**
 * The lobby: a participant picks Team A or Team B, or to watch instead (they become a watcher), and somebody
 * watching may take a seat on a team. The host stays the moderator.
 */
export function setRole(matchId: string, userId: string, role: 'team_a' | 'team_b' | 'spectator'): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'waiting' || userId === m.hostId || m.kicked.has(userId)) return null;
  const player = m.players[userId];
  if (role === 'spectator') {
    if (!player) return isWatching(m, userId) ? m : null;
    playerToWatcher(m, player);
    return m;
  }
  const team = m.teams.find(t => t.id === role);
  if (!team) return null;
  if (player?.teamId === role) return m;
  if (!hasRoom(m, team)) return null;
  if (player) { dropFromTeam(m, userId); putOnTeam(m, player, team); return m; }
  const watcher = m.spectators.find(s => s.userId === userId && s.connected);
  if (!watcher) return null;
  putOnTeam(m, watcherToPlayer(m, watcher), team);
  return m;
}

/** Host picks the game length in the lobby: 10 or 15 questions. */
export function setQuestionCount(matchId: string, hostId: string, count: number): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId || m.status !== 'waiting') return null;
  m.settings.questionsCount = count === 15 ? 15 : 10;
  return m;
}

export function startMatch(matchId: string, hostId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId || m.status !== 'waiting') return null;
  // Both teams need at least one player (host is the moderator, not a team).
  if (m.teams.some(t => t.playerIds.length === 0)) return null;
  // Ensure each team has a captain
  for (const team of m.teams) {
    if (team.playerIds.length > 0 && !team.captainId) {
      team.captainId = team.playerIds[0]!;
      if (m.players[team.captainId]) m.players[team.captainId]!.isCaptain = true;
    }
  }
  // Fixed-length game: the host-chosen number of questions (10 or 15), drawn
  // randomly from the (large) pool so rounds rarely repeat.
  const count = m.settings.questionsCount === 15 ? 15 : 10;
  m.questions = shuffle([...QUESTIONS]).slice(0, Math.min(count, QUESTIONS.length));
  m.currentQuestionIndex = 0;
  m.answers = {};
  m.status = 'question';
  return m;
}

/** After a game (or ended by the host): the same table, the same teams, back in the lobby with the score gone. */
export function rematch(matchId: string, byUserId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== byUserId || m.status !== 'finished') return null;
  m.status = 'waiting'; m.questions = []; m.currentQuestionIndex = 0; m.answers = {}; m.timerEndsAt = null;
  m.dissolved = false; m.endReason = null;
  for (const id of Object.keys(m.scores)) m.scores[id] = 0;
  return m;
}

export function advanceToDiscussion(matchId: string, hostId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId || m.status !== 'question') return null;
  m.status = 'discussion';
  m.timerEndsAt = Date.now() + m.settings.discussionSeconds * 1000;
  m.answers = {};
  return m;
}

export function submitAnswer(matchId: string, userId: string, answerText: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'discussion') return null;
  const player = m.players[userId];
  if (!player || !player.isCaptain || !player.teamId) return null;
  m.answers[player.teamId] = {
    teamId: player.teamId, captainId: userId,
    answerText: answerText.trim().slice(0, 200), submittedAt: Date.now(),
  };
  // Auto-advance to judging if all active teams submitted
  maybeCloseDiscussion(m);
  return m;
}

export function judgeAnswer(matchId: string, hostId: string, teamId: string, isCorrect: boolean): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId) return null;
  if (m.status !== 'judging' && m.status !== 'discussion') return null;
  const answer = m.answers[teamId];
  if (!answer) return null;
  // Guard: already judged — do not double-apply
  if (answer.isCorrect !== undefined) return null;
  // Only update this specific team's answer
  answer.isCorrect = isCorrect;
  // Score increment only happens once (guarded above)
  if (isCorrect) m.scores[teamId] = (m.scores[teamId] ?? 0) + 1;
  // Check if all submitted answers are judged — and, mid-discussion, that nobody is still to answer.
  const judged = Object.values(m.answers).filter(a => a.isCorrect !== undefined).length;
  const total = Object.values(m.answers).length;
  const allIn = m.teams.filter(t => t.playerIds.length > 0).every(t => m.answers[t.id]);
  if (judged >= total && total > 0 && (m.status === 'judging' || allIn)) {
    m.status = 'round_result';
    m.timerEndsAt = null;
  }
  return m;
}

export function autoAdvanceToJudging(matchId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status !== 'discussion') return null;
  // Fill missing answers for teams that didn't submit
  for (const team of m.teams) {
    if (team.playerIds.length > 0 && !m.answers[team.id]) {
      m.answers[team.id] = {
        teamId: team.id,
        captainId: team.captainId ?? '',
        answerText: '',
        submittedAt: Date.now(),
        isCorrect: undefined,
      };
    }
  }
  m.status = 'judging';
  m.timerEndsAt = null;
  return m;
}

export function nextQuestion(matchId: string, hostId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.hostId !== hostId || m.status !== 'round_result') return null;
  m.currentQuestionIndex += 1;
  m.answers = {};
  m.timerEndsAt = null;
  m.status = m.currentQuestionIndex >= m.questions.length ? 'finished' : 'question';
  return m;
}

/**
 * A chat line from a participant: the host (and only the host) broadcasts to everyone; a team member's line stays
 * in their team's channel. A watcher does not write. The name is the table's, not whatever the client says.
 */
export function sendChat(matchId: string, userId: string, text: string): { match: WWWMatch; msg: WWWChatMsg } | null {
  const m = matches.get(matchId);
  const player = m?.players[userId];
  const body = text.trim().slice(0, 300);
  if (!m || !player || !body) return null;
  const channel = userId === m.hostId || !player.teamId ? 'broadcast' : player.teamId;
  const msg: WWWChatMsg = { userId, nickname: player.nickname, text: body, ts: Date.now(), channel };
  m.chat.push(msg);
  if (m.chat.length > 200) m.chat = m.chat.slice(-200);
  return { match: m, msg };
}

/** Back after a drop or a reload: the participant or watcher is re-pointed at their new socket. */
export function resumeForUser(userId: string, socketId: string): WWWMatch | null {
  const id = userMatch.get(userId);
  const m = id ? matches.get(id) : null;
  if (!m || m.status === 'finished') { if (id) userMatch.delete(userId); return null; }
  const p = m.players[userId];
  if (p) { p.socketId = socketId; p.connected = true; return m; }
  const s = m.spectators.find(sp => sp.userId === userId);
  if (s) { s.socketId = socketId; s.connected = true; return m; }
  userMatch.delete(userId);
  return null;
}

/**
 * A socket went away.
 *
 * - A watcher is simply gone (a reload sits them down again from the client).
 * - A team player in the lobby is taken off the table (a reload walks them back in).
 * - Anybody else is marked away and keeps their place: a host — whose leaving would end the game — gets
 *   HOST_GRACE_MS to come back (the socket layer keeps that clock: `hostDropped`).
 */
export function disconnectSocket(socketId: string): { matchId: string; hostDropped: boolean } | null {
  for (const m of matches.values()) {
    const w = m.spectators.find(s => s.socketId === socketId);
    if (w) { leaveSpectator(m.id, w.userId); return { matchId: m.id, hostDropped: false }; }
    const p = Object.values(m.players).find(pl => pl.socketId === socketId);
    if (!p) continue;
    if (m.status === 'waiting' && p.userId !== m.hostId) { removePlayer(m, p.userId); return { matchId: m.id, hostDropped: false }; }
    p.connected = false;
    return { matchId: m.id, hostDropped: p.userId === m.hostId && m.status !== 'finished' };
  }
  return null;
}

/** The host's grace is up: if they are still away, the game ends for everybody. The match if it ended now. */
export function endIfHostGone(matchId: string): WWWMatch | null {
  const m = matches.get(matchId);
  if (!m || m.status === 'finished' || m.players[m.hostId]?.connected) return null;
  endForEverybody(m, 'host_left');
  return m;
}

// ── Voice ──────────────────────────────────────────────────────────────────

/** The voice room: the table's shared one, or — during the private discussion — a team's own. */
export const wwwVoiceRoom = (matchId: string, teamId?: string | null): string => teamId ? `www_${matchId}_${teamId}` : `www_${matchId}`;

/**
 * Who may be HEARD in a WWW voice room, decided from who is at the table, never from the asker:
 * - `www_<id>` (the shared room): the participants — the host and the team players. Watchers listen.
 * - `www_<id>_<team>` (a team's discussion): that team's players only — to speak and to listen. The other team,
 *   the host, a watcher or a stranger gets no token at all (`canListen: false`): what a team says to itself is
 *   not for the others to hear, and the room's name is in everybody's state.
 * Null for a room that is not WWW's, so the token route leaves every other game alone.
 */
export function wwwVoiceRights(room: string, identity: string): { canPublish: boolean; canListen?: boolean } | null {
  if (!room.startsWith('www_')) return null;
  const rest = room.slice('www_'.length);
  const cut = rest.indexOf('_');
  const id = cut < 0 ? rest : rest.slice(0, cut);
  const team = cut < 0 ? null : rest.slice(cut + 1);
  const p = matches.get(id)?.players[identity];
  if (team !== null) { const mine = !!p && p.teamId === team; return { canPublish: mine, canListen: mine }; }
  return { canPublish: !!p };
}

/** Tests only: forget every table. */
export function _resetForTests(): void { matches.clear(); userMatch.clear(); }

/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void {
  const m = matches.get(id);
  if (!m) return;
  matches.delete(id);
  for (const p of [...Object.values(m.players), ...m.spectators]) if (userMatch.get(p.userId) === id) userMatch.delete(p.userId);
}
