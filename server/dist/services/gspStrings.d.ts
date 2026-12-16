/**
 * ჭორიანი სოფელი — every player-facing sentence the SERVER can say (errors, the rumor templates, the AI prompt), in one place.
 * The client's own texts are in client/src/components/gsp/gspStrings.ts (the two packages are separate).
 *
 * The rumors: players NEVER write one. The server holds this pool; each night a Gossiper is shown 4 of them (ids + the text with the
 * `{name}` hole), the client fills the chosen target's name in. Every template starts with `{name}` and uses a 3rd-person present /
 * future verb, so any name works without declension ("გიო ღამით მაცივარს ესაუბრება…"). They are goofy and fantastical, and never touch
 * a real-life sensitive subject (the blocklist below is checked by a test).
 */
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    hostOnlySettings: string;
    started: string;
    hostOnlyStart: string;
    minPlayers: (n: number) => string;
    offline: string;
    twoGossipers: (n: number) => string;
    notNow: string;
    notGossiper: string;
    badAction: string;
    badVote: string;
    noAgain: string;
    closed: string;
    stale: string;
    noBot: string;
    silenced: string;
    silencedReact: string;
    lobbyOnly: string;
};
/** What the bots say now and then in the day: short, generic, never about who is what. */
export declare const BOT_LINES: string[];
/** Words no template may contain: real-life sensitive subjects (appearance, body, health, family, sexuality, religion, ethnicity, money, relationships, violence, substances). */
export declare const FORBIDDEN_STEMS: readonly string[];
/** The rumor pool. `{name}` exactly once, at the start; a verb in the 3rd person (present / future), so a name is never declined. */
export declare const TEMPLATES: readonly string[];
/** The AI recap at the end of a game: the model is asked, in Georgian, for strict JSON {"story": "..."}. */
export declare const AI: {
    system: string;
    userIntro: string;
};
//# sourceMappingURL=gspStrings.d.ts.map