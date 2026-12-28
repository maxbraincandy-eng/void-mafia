export interface Builtin {
    id: string;
    category: string;
    question: string;
    answer: string;
    variants: string[];
    explanation: string;
    notes: string[];
    svgs: string[];
}
export declare const Q: {
    director: string;
    film: string;
    hero: string;
    person: string;
    scientist: string;
    city: string;
    region: string;
    painter: string;
    work: string;
    character: string;
    super: string;
    movie: string;
    actor: string;
    country: string;
    place: string;
    gtown: string;
    gplace: string;
    gthing: string;
    inventor: string;
    event: string;
    myth: string;
    god: string;
    tale: string;
    composer: string;
    sport: string;
    animal: string;
    thing: string;
};
export declare const make: (id: string, category: string, question: string, answer: string, variants: string[], explanation: string, clues: Array<[string, string]>) => Builtin;
/** A drawing from the library (made around 0,0) put at a place and size. */
export declare const at: (x: number, y: number, s: number, ...body: string[]) => string;
/** Backgrounds: each takes what stands on it. */
export declare const sky: (...b: string[]) => string;
export declare const meadow: (...b: string[]) => string;
export declare const night: (...b: string[]) => string;
export declare const dusk: (...b: string[]) => string;
export declare const desert: (...b: string[]) => string;
export declare const snow: (...b: string[]) => string;
export declare const sea: (...b: string[]) => string;
export declare const room: (wall: string, ...b: string[]) => string;
export declare const plain: (top: string, bottom: string, ...b: string[]) => string;
export declare const shade: (y?: number, rx?: number) => string;
export declare const spot: (fill: string, r?: number) => string;
//# sourceMappingURL=decodeKit.d.ts.map