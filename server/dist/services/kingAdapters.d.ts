import type { IceMatch } from './iceService.js';
import type { TkMatch } from './tokoService.js';
import type { YMatch } from './yavelaService.js';
import type { WWWMatch } from './wwwService.js';
import type { XmMatch } from './sxvaMafiaService.js';
export declare const KING_ADAPTERS: {
    ice: {
        game: string;
        playing: (m: IceMatch) => boolean;
        idle: (m: IceMatch) => boolean;
        over: (m: IceMatch) => boolean;
        completed: (m: IceMatch) => boolean;
        seats: (m: IceMatch) => {
            userId: string;
            won: boolean;
            score: number;
            bot: boolean;
            present: boolean;
        }[];
    };
    toko: {
        game: string;
        minMs: number;
        playing: (m: TkMatch) => boolean;
        idle: (m: TkMatch) => boolean;
        over: (m: TkMatch) => boolean;
        completed: (m: TkMatch) => boolean;
        seats: (m: TkMatch) => {
            userId: string;
            won: boolean;
            score: number;
            present: boolean;
        }[];
    };
    yavela: {
        game: string;
        minMs: number;
        playing: (m: YMatch) => boolean;
        idle: (m: YMatch) => boolean;
        over: (m: YMatch) => boolean;
        completed: (m: YMatch) => boolean;
        seats: (m: YMatch) => {
            userId: string;
            won: boolean;
            score: number;
            present: boolean;
        }[];
    };
    www: {
        game: string;
        team: true;
        playing: (m: WWWMatch) => boolean;
        completed: (m: WWWMatch) => boolean;
        seats: (m: WWWMatch) => {
            userId: string;
            won: boolean;
            present: boolean;
        }[];
    };
    sxvamafia: {
        game: string;
        team: true;
        playing: (m: XmMatch) => boolean;
        idle: (m: XmMatch) => boolean;
        over: (m: XmMatch) => boolean;
        completed: (m: XmMatch) => boolean;
        seats: (m: XmMatch) => {
            userId: string;
            won: boolean;
            present: boolean;
            bot: boolean;
        }[];
    };
};
//# sourceMappingURL=kingAdapters.d.ts.map