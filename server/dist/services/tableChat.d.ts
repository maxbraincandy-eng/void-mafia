import { type Table } from './tableKit.js';
export declare const CHAT_MAX = 200;
export declare const CHAT_GAP_MS = 1200;
export declare const CHAT_KEEP = 100;
export interface ChatLine {
    n: number;
    u: string;
    name: string;
    text: string;
    watcher: boolean;
    at: number;
}
/** A line, or why not: 'slow', 'muted', 'hidden' (an unseen watcher), null (not at this table / nothing to say). */
export declare function chatSay(m: Table, userId: string, text: unknown, now?: number): ChatLine | 'slow' | 'muted' | 'hidden' | null;
/** The host or staff silences somebody (or lets them speak again). The host and oneself cannot be silenced. */
export declare function chatMute(m: Table, byUserId: string, targetUserId: string, on: boolean): boolean;
export declare const chatHistory: (m: Table, last?: number) => ChatLine[];
export declare const chatMuted: (m: Table, userId: string) => boolean;
//# sourceMappingURL=tableChat.d.ts.map