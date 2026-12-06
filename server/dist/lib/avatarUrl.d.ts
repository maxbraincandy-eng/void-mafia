/**
 * A profile photo is kept as one long `data:image/jpeg;base64,…` string, and a table that put that string in its
 * state sent every player's photo to every player again on every move — tens of kilobytes a face, a few hundred
 * for a full table, for each tap of a button. A table sends this instead: a short address the browser asks for
 * once and then keeps (see routes/avatarRoutes.ts).
 *
 * `v` is a fingerprint of the picture, so a new photo is a new address and an old one never has to be forgotten.
 * What is not a stored photo (a link to somebody else's picture, or nothing) is passed through as it is.
 */
export declare function lightAvatar(playerId: string | null | undefined, avatarUrl: string | null | undefined): string | null;
/** A short fingerprint of a stored picture. */
export declare function avatarVersion(dataUrl: string): string;
/** What the browser needs to show a stored picture, or null when it is not a picture we are willing to serve. */
export declare function decodeAvatar(dataUrl: string | null | undefined): {
    type: string;
    bytes: Buffer;
} | null;
//# sourceMappingURL=avatarUrl.d.ts.map