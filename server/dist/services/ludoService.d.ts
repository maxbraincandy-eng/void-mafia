/**
 * Ludo game service — 2-4 players (Red, Blue, Green, Yellow), 4 pieces each.
 * Turn flow: roll dice → pick piece to move → capture → win check.
 * Rolling 6 grants an extra roll (up to 3 consecutive 6s before forfeit).
 */
export type LudoColor = 'red' | 'blue' | 'green' | 'yellow';
export declare const PLAYER_ORDER: LudoColor[];
export declare const COLOR_OFFSETS: Record<LudoColor, number>;
export declare const WIN_POS = 57;
export declare const SAFE_ABS: Set<number>;
export declare const TRACK_CELLS: [number, number][];
export declare const RED_HOME_CELLS: [number, number][];
export declare const BLUE_HOME_CELLS: [number, number][];
export declare const GREEN_HOME_CELLS: [number, number][];
export declare const YELLOW_HOME_CELLS: [number, number][];
export declare const RED_YARD_CELLS: [number, number][];
export declare const BLUE_YARD_CELLS: [number, number][];
export declare const GREEN_YARD_CELLS: [number, number][];
export declare const YELLOW_YARD_CELLS: [number, number][];
export declare const CENTER_CELL: [number, number];
export interface LudoPiece {
    id: number;
    pos: number;
}
export interface LudoSide {
    name: string;
    profileId: string | null;
    socketId: string;
    pieces: LudoPiece[];
}
export interface LudoChatMsg {
    id: string;
    name: string;
    text: string;
    t: number;
}
export interface LudoMatch {
    id: string;
    code: string;
    status: 'waiting' | 'active' | 'finished';
    maxPlayers: 2 | 3 | 4;
    players: {
        red: LudoSide | null;
        blue: LudoSide | null;
        green: LudoSide | null;
        yellow: LudoSide | null;
    };
    playerOrder: LudoColor[];
    currentTurn: LudoColor;
    diceRoll: number | null;
    diceRolled: boolean;
    movablePieceIds: number[];
    consecutiveSixes: number;
    winnerColor: LudoColor | null;
    chat: LudoChatMsg[];
    spectatorSocketIds: string[];
    createdAt: number;
    /** When the dice started rolling, and the moves made since: a game given up at once pays no XP. */
    startedAt?: number;
    moves?: number;
}
export declare function createMatch(player: {
    socketId: string;
    name: string;
    profileId: string | null;
}, maxPlayers?: 2 | 3 | 4): LudoMatch;
export declare function getMatch(id: string): LudoMatch | null;
export declare function getMatchByCode(code: string): LudoMatch | null;
export declare function getMatchForSocket(socketId: string): LudoMatch | null;
export declare function getOpenMatches(): LudoMatch[];
export declare function joinMatch(matchId: string, player: {
    socketId: string;
    name: string;
    profileId: string | null;
}): {
    role: LudoColor | 'spectator';
    match: LudoMatch;
};
export declare function startMatch(matchId: string, socketId: string): LudoMatch;
export interface RollResult {
    roll: number;
    movablePieceIds: number[];
    autoEnded: boolean;
}
export declare function doRoll(matchId: string, socketId: string): RollResult;
export interface MoveResult {
    captured: boolean;
    capturedColor: LudoColor | null;
    capturedPieceId: number | null;
    reached: boolean;
    turnEnded: boolean;
    winnerColor: LudoColor | null;
}
export declare function doMove(matchId: string, socketId: string, pieceId: number): MoveResult;
export declare function doResign(matchId: string, socketId: string): LudoColor;
export declare function doRematch(matchId: string, socketId: string): LudoMatch;
export declare function doLeave(socketId: string): {
    match: LudoMatch | null;
    wasPlayer: boolean;
};
export declare function addChat(matchId: string, socketId: string, text: string): LudoChatMsg;
export declare function cleanupSocket(socketId: string): LudoMatch | null;
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=ludoService.d.ts.map