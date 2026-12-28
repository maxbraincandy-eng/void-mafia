import type { Puzzle } from './decodeService.js';
export declare const PICTURE_MAX: number;
export interface EditorPuzzle extends Puzzle {
    enabled: boolean;
    builtin: boolean;
}
export declare function ensureSchema(): Promise<void>;
export declare function allPuzzles(): Promise<EditorPuzzle[]>;
export declare const playablePuzzles: () => Promise<Puzzle[]>;
export declare function seenBy(userIds: string[]): Promise<Map<string, number>>;
export declare function markSeen(userIds: string[], puzzleId: string): Promise<void>;
export declare function readPicture(token: string): Promise<{
    type: string;
    bytes: Buffer;
} | null>;
/** A phone photo, already made small by the app. The type is read from the bytes, not from what the sender says. */
export declare function decodePicture(dataUrl: unknown): {
    mime: string;
    bytes: Buffer;
} | string;
export declare function uploadPicture(dataUrl: unknown): Promise<{
    token: string;
} | string>;
export declare function savePuzzle(input: unknown): Promise<{
    id: string;
} | string>;
export declare function setEnabled(id: string, on: boolean): Promise<void>;
/** A built-in one stays as a marker, so that it is not written in again. */
export declare function deletePuzzle(id: string): Promise<void>;
//# sourceMappingURL=decodeStore.d.ts.map