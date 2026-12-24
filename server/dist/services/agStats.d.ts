import type { AgRecord } from './agService.js';
export declare function ensureAgStats(): Promise<void>;
export declare function recordAgStats(rec: AgRecord): Promise<void>;
export interface AgRank {
    userId: string;
    name: string;
    avatar: string;
    avatarUrl: string | null;
    value: number;
    of: number;
}
export interface AgRankings {
    lords: AgRank[];
    sly: AgRank[];
    sleepy: AgRank[];
}
export declare function agRankings(limit?: number): Promise<AgRankings>;
//# sourceMappingURL=agStats.d.ts.map