/** Issue a signed bearer credential only after the server has authenticated the player. */
export declare function issueSocketToken(uid: string): Promise<string>;
/** Verify signature, expiry, account version, and optional player binding. */
export declare function verifySocketToken(token: unknown, expectedUid?: string): Promise<string | null>;
export declare function bearerTokenFromHeader(value: string | undefined): string | null;
//# sourceMappingURL=socketAuth.d.ts.map