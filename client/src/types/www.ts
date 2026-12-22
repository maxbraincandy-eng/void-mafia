import type { WatchItem } from '@/store/tableExtras';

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

/** A participant: the host (on no team) or a team player. Watchers are in `spectators`, not here. */
export interface WWWPlayer {
  userId: string;
  nickname: string;
  teamId: string | null;
  isCaptain: boolean;
  connected: boolean;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

/** Somebody watching: at the screen and on the shared voice room (listen-only), not at the table. */
export interface WWWWatcher {
  userId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

/** Why a game stopped before its last question: the host left, or a team was left with nobody. */
export type WWWEndReason = 'host_left' | 'team_empty';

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
  /** Isolation channel: 'broadcast' | 'team_a' | 'team_b'. */
  channel?: string;
}

export interface WWWMatchPublic {
  id: string;
  code: string;
  status: WWWStatus;
  hostId: string;
  players: Record<string, WWWPlayer>;
  spectators: WWWWatcher[];
  settings: WWWSettings;
  teams: WWWTeam[];
  /** `correctAnswer`/`explanation` are empty for everybody but the host until the answers are locked in (judging). */
  currentQuestion: WWWQuestion | null;
  currentQuestionIndex: number;
  totalQuestions: number;
  answers: Record<string, WWWAnswer>;
  /** Which teams have sent an answer this round (what they sent is hidden until the reveal). */
  answeredTeams: string[];
  scores: Record<string, number>;
  timerEndsAt: number | null;
  voiceSessionId: string;
  chat: WWWChatMsg[];
  /** The game stopped for everybody before it was played out. */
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
  /** The kit's names for the same facts (shared table entry). */
  hostName: string;
  maxPlayers: number;
  spectatorCount: number;
}

/**
 * A table that can be watched (`www:watch_list`): the kit's `WatchItem` — `hostName`, `maxPlayers`, `status`
 * (`'waiting'` is the lobby, anything else a game in play), `spectatorCount` — and WWW's own list fields.
 */
export interface WWWWatchItem extends WatchItem, Omit<WWWListItem, 'status'> {
  status: WWWStatus;
}
