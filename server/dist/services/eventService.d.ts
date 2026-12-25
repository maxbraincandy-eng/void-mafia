import type { CommunityEvent } from '../types/index.js';
export declare const EVENT_TIMES: {
    /** an event that was not started stays «upcoming» this long after its time */
    readonly startGraceMs: number;
    readonly soonReminderMs: number;
    /** «it is starting» is not sent later than this after the time (a server that was down stays quiet) */
    readonly startReminderWindowMs: number;
    readonly maxAheadMs: number;
    /** a live event is closed after this however busy it is */
    readonly maxLiveMs: number;
};
/** A picture somebody uploads: the declared type must be what the bytes are (no SVG, nothing that can run). */
export declare function checkImage(data: unknown, maxChars: number): string;
export interface EventRow {
    id: string;
    title: string;
    status: CommunityEvent['status'];
    created_by: string;
    cohost_id: string | null;
    capacity: number;
    event_at: number;
    started_at: number | null;
    ended_at: number | null;
    duration_min: number;
    pinned: string;
    slide_index: number;
}
export declare function getEventRow(id: string): Promise<EventRow | null>;
export declare const phaseOf: (status: string, eventAt: number, now?: number) => CommunityEvent["phase"];
export declare function listEvents(viewerId: string | null, now?: number): Promise<CommunityEvent[]>;
export declare function getEvent(id: string, viewerId: string | null): Promise<CommunityEvent>;
export interface EventInput {
    title?: unknown;
    description?: unknown;
    category?: unknown;
    field?: unknown;
    speakerTitle?: unknown;
    eventAt?: unknown;
    durationMin?: unknown;
    cover?: unknown;
    capacity?: unknown;
}
export declare function createEvent(userId: string, data: EventInput, o?: {
    staff?: boolean;
    now?: number;
}): Promise<CommunityEvent>;
export declare function updateEvent(userId: string, id: string, data: EventInput, now?: number): Promise<CommunityEvent>;
export declare function cancelEvent(userId: string, id: string, staff: boolean): Promise<EventRow>;
export declare function isEventBanned(eventId: string, userId: string): Promise<boolean>;
export declare function banFromEvent(eventId: string, userId: string, by: string): Promise<void>;
/** «მოვალ». Capacity is checked inside the insert, so two phones cannot both take the last seat. */
export declare function rsvp(eventId: string, userId: string, going: boolean, now?: number): Promise<CommunityEvent>;
export declare function participantIds(eventId: string): Promise<string[]>;
export declare function startEvent(userId: string, id: string, now?: number): Promise<{
    row: EventRow;
    began: boolean;
}>;
export declare function endEvent(id: string, now?: number): Promise<boolean>;
export declare function liveEventRows(): Promise<EventRow[]>;
export declare const setCohostRow: (id: string, cohostId: string | null) => import("postgres").PendingQuery<import("postgres").Row[]>;
export declare const setPinnedRow: (id: string, text: string) => import("postgres").PendingQuery<import("postgres").Row[]>;
export declare const setSlideIndexRow: (id: string, i: number) => import("postgres").PendingQuery<import("postgres").Row[]>;
export declare function recordAttendance(eventId: string, userId: string, now?: number): Promise<void>;
/** Once, only after the end, only by somebody who was there and did not run it. */
export declare function rateEvent(eventId: string, userId: string, stars: unknown, comment: unknown, now?: number): Promise<void>;
/** For the speaker (and staff): the comments, without names. */
export declare function ratingComments(eventId: string): Promise<Array<{
    stars: number;
    comment: string;
}>>;
export declare function speakerStats(userId: string, viewerId?: string | null): Promise<{
    lectures: number;
    ratingCount: number;
    ratingAvg: number;
    followers: number;
    followedByMe: boolean;
}>;
export interface EventQuestion {
    id: string;
    authorId: string;
    authorName: string;
    text: string;
    at: number;
    votes: number;
    voters: string[];
    answered: boolean;
}
export declare function listQuestions(eventId: string): Promise<EventQuestion[]>;
export declare function addQuestion(eventId: string, userId: string, text: unknown, now?: number): Promise<void>;
export declare function voteQuestion(eventId: string, userId: string, qid: string, up: boolean): Promise<void>;
export declare function answerQuestion(eventId: string, qid: string, answered: boolean): Promise<void>;
export declare function deleteQuestion(eventId: string, userId: string, qid: string, moderator: boolean): Promise<void>;
export interface EventSlide {
    id: string;
    url: string;
}
export declare function listSlides(eventId: string): Promise<EventSlide[]>;
export declare function addSlide(eventId: string, data: unknown): Promise<void>;
export declare const removeSlide: (eventId: string, slideId: string) => import("postgres").PendingQuery<import("postgres").Row[]>;
export interface Reminder {
    id: string;
    title: string;
    kind: 'soon' | 'start';
}
/** Claims (and returns) the reminders that are due: each is handed out once, whoever asks and however often. */
export declare function claimReminders(now?: number): Promise<Reminder[]>;
/** The host pressed «start»: that is the «it is starting» reminder, if the clock has not sent it already. */
export declare function claimStartReminder(id: string, now?: number): Promise<boolean>;
export interface EventSummary {
    live: Array<{
        id: string;
        title: string;
    }>;
    soon: number;
    next: {
        id: string;
        title: string;
        eventAt: number;
    } | null;
}
/** The red badge and banner: every meetup that is scheduled counts, however far ahead; `next` is the nearest one. */
export declare function eventSummary(now?: number): Promise<EventSummary>;
export declare function eventPerson(userId: string): Promise<{
    id: string;
    name: string;
    avatar: string;
    avatarUrl: string | null;
    staff: boolean;
} | null>;
/** For routes/mediaRoutes.ts: a cover or a slide of an event that was not cancelled. */
export declare function eventMedia(eventId: string, slot: string): Promise<string | null>;
//# sourceMappingURL=eventService.d.ts.map