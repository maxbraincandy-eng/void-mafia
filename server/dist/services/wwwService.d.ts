import { type Who, type Seat, type Table, publicWatchers } from './tableKit.js';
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
    answers: Record<string, WWWAnswer>;
    scores: Record<string, number>;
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
/** First team to this many points wins. */
export declare const WWW_WIN_SCORE = 10;
/** How long the host may be gone (a phone that lost signal) before the game ends for everybody. */
export declare const HOST_GRACE_MS = 90000;
/** The kit's `Table` over a WWW match, with the match it stands for (the socket adapter's type). */
export type WWWTable = Table<WWWPlayer> & {
    match: WWWMatch;
};
/**
 * The kit's view of a match: the same player objects in an array, the same watcher list and the same
 * `kicked`/`nudgedAt`. A fresh view each time — never stored — so it cannot go stale.
 */
export declare function tableView(m: WWWMatch): WWWTable;
export declare function isWatching(m: WWWMatch, userId: string): boolean;
/** May this viewer see the channel a chat message was sent on? The host every one; a team its own; all the broadcasts. */
export declare function seesChat(m: WWWMatch, viewerId: string, msg: Pick<WWWChatMsg, 'channel'>): boolean;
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
export declare function toPublic(m: WWWMatch, viewerId?: string): WWWMatchPublic;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts?: Partial<WWWSettings>, who?: Who): WWWMatch;
export declare function getMatch(id: string): WWWMatch | null;
export declare function getMatchByCode(code: string): WWWMatch | null;
export declare function getMatchIdForUser(userId: string): string | null;
/** The table someone is at, as a participant or a watcher. */
export declare function tableOf(userId: string): WWWMatch | null;
/** The hub's list: tables still going, with somebody still at them. */
export declare function listMatches(): WWWListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): WWWWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: WWWMatch;
    isNew: boolean;
} | null;
/**
 * Sit down to watch — in the lobby or mid-game, never at a game that is over or at a table that does not allow
 * it. A participant who asks to watch their own table is simply back at it.
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: Who): {
    match: WWWMatch;
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): WWWMatch | null;
export declare function leaveMatch(matchId: string, userId: string): WWWMatch | null;
/**
 * Remove someone from the table: the host may, and so may staff at the table. A removed host ends the game
 * like a host who walks out; a removed captain's armband passes on. They do not get back in.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: WWWMatch | null;
    target: Seat;
} | null;
/**
 * May the host hand the table to this person? Only to somebody who can fairly hold it — who has not been on a
 * team in this game: somebody watching, at any time; a team player only in the lobby, before any question.
 */
export declare function canTakeHost(m: WWWMatch, userId: string): boolean;
/** The host hands the table over (see canTakeHost). The old host is then watching; in the lobby they may sit on a team. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): WWWMatch | null;
/** "Wake up": between participants — the host included; a watcher neither pokes nor is poked. */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: WWWPlayer;
} | 'cooldown' | null;
export declare function assignCaptain(matchId: string, hostId: string, teamId: string, newCaptainId: string): WWWMatch | null;
/**
 * The lobby: a participant picks Team A or Team B, or to watch instead (they become a watcher), and somebody
 * watching may take a seat on a team. The host stays the moderator.
 */
export declare function setRole(matchId: string, userId: string, role: 'team_a' | 'team_b' | 'spectator'): WWWMatch | null;
/** Host picks the game length in the lobby: 10 or 15 questions. */
export declare function setQuestionCount(matchId: string, hostId: string, count: number): WWWMatch | null;
export declare function startMatch(matchId: string, hostId: string): WWWMatch | null;
/** After a game (or ended by the host): the same table, the same teams, back in the lobby with the score gone. */
export declare function rematch(matchId: string, byUserId: string): WWWMatch | null;
export declare function advanceToDiscussion(matchId: string, hostId: string): WWWMatch | null;
export declare function submitAnswer(matchId: string, userId: string, answerText: string): WWWMatch | null;
export declare function judgeAnswer(matchId: string, hostId: string, teamId: string, isCorrect: boolean): WWWMatch | null;
export declare function autoAdvanceToJudging(matchId: string): WWWMatch | null;
export declare function nextQuestion(matchId: string, hostId: string): WWWMatch | null;
/**
 * A chat line from a participant: the host (and only the host) broadcasts to everyone; a team member's line stays
 * in their team's channel. A watcher does not write. The name is the table's, not whatever the client says.
 */
export declare function sendChat(matchId: string, userId: string, text: string): {
    match: WWWMatch;
    msg: WWWChatMsg;
} | null;
/** Back after a drop or a reload: the participant or watcher is re-pointed at their new socket. */
export declare function resumeForUser(userId: string, socketId: string): WWWMatch | null;
/**
 * A socket went away.
 *
 * - A watcher is simply gone (a reload sits them down again from the client).
 * - A team player in the lobby is taken off the table (a reload walks them back in).
 * - Anybody else is marked away and keeps their place: a host — whose leaving would end the game — gets
 *   HOST_GRACE_MS to come back (the socket layer keeps that clock: `hostDropped`).
 */
export declare function disconnectSocket(socketId: string): {
    matchId: string;
    hostDropped: boolean;
} | null;
/** The host's grace is up: if they are still away, the game ends for everybody. The match if it ended now. */
export declare function endIfHostGone(matchId: string): WWWMatch | null;
/** The voice room: the table's shared one, or — during the private discussion — a team's own. */
export declare const wwwVoiceRoom: (matchId: string, teamId?: string | null) => string;
/**
 * Who may be HEARD in a WWW voice room, decided from who is at the table, never from the asker:
 * - `www_<id>` (the shared room): the participants — the host and the team players. Watchers listen.
 * - `www_<id>_<team>` (a team's discussion): that team's players only — to speak and to listen. The other team,
 *   the host, a watcher or a stranger gets no token at all (`canListen: false`): what a team says to itself is
 *   not for the others to hear, and the room's name is in everybody's state.
 * Null for a room that is not WWW's, so the token route leaves every other game alone.
 */
export declare function wwwVoiceRights(room: string, identity: string): {
    canPublish: boolean;
    canListen?: boolean;
} | null;
/** Tests only: forget every table. */
export declare function _resetForTests(): void;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => WWWMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=wwwService.d.ts.map