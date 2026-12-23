import { type Phrase } from './agPhrases.js';
/** Five seconds of AAC is well under 100 KB and of 22 kHz mono WAV about 220 KB. */
export declare const CLIP_MAX_BYTES: number;
export declare const CLIP_MIN_BYTES = 200;
export declare const CLIP_GROUPS: ReadonlyArray<{
    group: 'shout' | 'reply' | 'sfx';
    items: readonly Phrase[];
}>;
export declare const isClipId: (id: unknown) => id is string;
/** Only containers that both iPhone and Android play, told by their own first bytes and never by what the sender claims. */
export declare function sniffAudio(b: Buffer): 'audio/mp4' | 'audio/wav' | 'audio/mpeg' | null;
export declare function ensureClipSchema(): Promise<void>;
/** phrase id → version (part of the clip's address, so an old one is never served from a cache). */
export declare function clipVersions(): Promise<Record<string, number>>;
export declare function readClip(id: string): Promise<{
    mime: string;
    bytes: Buffer;
} | null>;
export declare class ClipError extends Error {
}
/** The caller has already checked that `by` is the owner. */
export declare function saveClip(id: unknown, data: unknown, by: string, now?: number): Promise<number>;
export declare function deleteClip(id: unknown): Promise<void>;
//# sourceMappingURL=agClips.d.ts.map