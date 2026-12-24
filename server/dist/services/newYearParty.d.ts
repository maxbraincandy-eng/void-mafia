export declare const NY_PARTY: {
    readonly id: "ny_party_2027";
    readonly title: "ახალი წლის ღამე 🎆";
    readonly description: "31 დეკემბერს, 23:30-ზე შემოდი! ხელი აიწიე და სადღეგრძელო თქვი. 00:00-ზე ფეიერვერკი ერთად.";
    readonly createFrom: number;
    readonly startsAt: number;
    readonly midnight: number;
    readonly closesAt: number;
    /** how long before the night the banner already tells about it */
    readonly announceMs: number;
};
/** While this is true the party is not ended for having no speaker. */
export declare const isOpenPartyNight: (eventId: string, now?: number) => boolean;
/** Write the party down, once. Nothing to do out of season, and with no owner account it waits. */
export declare function ensureNewYearParty(now?: number): Promise<'created' | 'exists' | 'no_owner' | 'out_of_season'>;
/** At its time the party goes on air by itself. True once: when this call did it. */
export declare function autoStartParty(now?: number): Promise<boolean>;
//# sourceMappingURL=newYearParty.d.ts.map