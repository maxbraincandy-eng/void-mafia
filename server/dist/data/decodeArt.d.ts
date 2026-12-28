/** «გაშიფრე»: the small drawing kit the built-in pictures are made with. Every picture is 200×200. */
type A = string;
export declare const rect: (x: number, y: number, w: number, h: number, fill: A, rx?: number, extra?: string) => string;
export declare const circ: (cx: number, cy: number, r: number, fill: A, extra?: string) => string;
export declare const oval: (cx: number, cy: number, rx: number, ry: number, fill: A, extra?: string) => string;
export declare const path: (d: A, fill: A, extra?: string) => string;
export declare const stroke: (d: A, color: A, w?: number, extra?: string) => string;
export declare const group: (transform: A, ...body: A[]) => string;
export declare const word: (x: number, y: number, size: number, fill: A, text: A) => string;
export declare const stars: (count: number, maxY?: number, seed?: number) => A;
/** A five-pointed star. */
export declare const star: (cx: number, cy: number, r: number, fill: A) => string;
/** The picture: a sky (or wall) from `top` to `bottom`, and what is drawn on it. */
export declare const pic: (top: A, bottom: A, ...body: A[]) => string;
export {};
//# sourceMappingURL=decodeArt.d.ts.map