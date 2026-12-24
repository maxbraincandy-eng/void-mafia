/**
 * Live meetups in the database: the events, who said they will come, who came, the questions, the slides, the ratings.
 * The live room's rules are in eventRoom.ts; the sockets are in eventSocket.ts.
 */
import { createHash } from 'crypto';
import { sql } from '../db.js';
import { generateId } from '../utils/helpers.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import { mediaVersion } from '../lib/mediaUrl.js';
import { EVENT_LIMITS, EVENT_FIELDS } from './eventRoom.js';
import { NY_PARTY } from './newYearParty.js';
export const EVENT_TIMES = {
    /** an event that was not started stays «upcoming» this long after its time */
    startGraceMs: 2 * 3600000,
    soonReminderMs: 15 * 60000,
    /** «it is starting» is not sent later than this after the time (a server that was down stays quiet) */
    startReminderWindowMs: 15 * 60000,
    summaryAheadMs: 24 * 3600000,
    maxAheadMs: 180 * 86400000,
    /** a live event is closed after this however busy it is */
    maxLiveMs: 6 * 3600000,
};
const MAX_UPCOMING_PER_USER = 5;
const MAX_OPEN_QUESTIONS_PER_USER = 5;
const MAX_QUESTIONS = 200;
const IMAGE_HEAD = /^data:image\/(jpeg|png|webp);base64,/;
/** A picture somebody uploads: the declared type must be what the bytes are (no SVG, nothing that can run). */
export function checkImage(data, maxChars) {
    if (typeof data !== 'string')
        throw new Error('სურათი არასწორია.');
    if (data.length > maxChars)
        throw new Error('სურათი ძალიან დიდია.');
    const m = IMAGE_HEAD.exec(data);
    if (!m)
        throw new Error('მხოლოდ JPG, PNG ან WEBP.');
    const b = Buffer.from(data.slice(m[0].length, m[0].length + 24), 'base64');
    const real = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpeg'
        : b.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
            : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
    if (real !== m[1])
        throw new Error('სურათი დაზიანებულია.');
    return data;
}
const coverUrl = (id, cover) => (!cover || cover.startsWith('p:') ? cover : `/api/media/event/${encodeURIComponent(id)}/cover?v=${mediaVersion(cover)}`);
const clip = (v, n) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n);
const categoryOfField = (f) => (f === 'cinema' ? 'movie_night' : f === 'philosophy' ? 'philosophy_night' : 'live_discussion');
export async function getEventRow(id) {
    const [r] = await sql `SELECT id, title, status, created_by, cohost_id, capacity, event_at, started_at, ended_at, duration_min, pinned, slide_index FROM community_events WHERE id = ${String(id ?? '')}`;
    return r ? { ...r, event_at: Number(r.event_at), started_at: r.started_at == null ? null : Number(r.started_at), ended_at: r.ended_at == null ? null : Number(r.ended_at), capacity: Number(r.capacity), duration_min: Number(r.duration_min), slide_index: Number(r.slide_index) } : null;
}
const need = async (id) => { const e = await getEventRow(id); if (!e)
    throw new Error('ივენთი ვერ მოიძებნა.'); return e; };
export const phaseOf = (status, eventAt, now = Date.now()) => status === 'live' ? 'live' : status === 'scheduled' && eventAt > now - EVENT_TIMES.startGraceMs ? 'upcoming' : 'past';
async function toEvents(rows, viewerId, now = Date.now()) {
    if (!rows.length)
        return [];
    const ids = rows.map(r => r.id);
    const [going, mine, attended, ratings, myRatings] = await Promise.all([
        sql `SELECT p.event_id, COUNT(*) AS c FROM community_event_participants p JOIN community_events e ON e.id = p.event_id WHERE p.event_id IN ${sql(ids)} AND p.player_id <> e.created_by GROUP BY p.event_id`,
        viewerId ? sql `SELECT event_id FROM community_event_participants WHERE player_id = ${viewerId} AND event_id IN ${sql(ids)}` : [],
        sql `SELECT event_id, COUNT(*) AS c, BOOL_OR(player_id = ${viewerId ?? ''}) AS me FROM community_event_attendance WHERE event_id IN ${sql(ids)} GROUP BY event_id`,
        sql `SELECT event_id, COUNT(*) AS c, AVG(stars) AS a FROM community_event_ratings WHERE event_id IN ${sql(ids)} GROUP BY event_id`,
        viewerId ? sql `SELECT event_id, stars FROM community_event_ratings WHERE player_id = ${viewerId} AND event_id IN ${sql(ids)}` : [],
    ]);
    const by = (list) => new Map(list.map(x => [x.event_id, x]));
    const g = by(going), a = by(attended), rt = by(ratings), my = by(myRatings), m = by(mine);
    return rows.map(r => ({
        id: r.id, title: r.title, description: r.description, category: r.category,
        eventAt: Number(r.event_at), createdBy: r.created_by, createdByName: r.username ?? 'Unknown',
        createdByAvatar: r.avatar ?? '', createdByAvatarUrl: lightAvatar(r.created_by, r.avatar_url ?? null),
        participantCount: Number(g.get(r.id)?.c ?? 0), joinedByMe: m.has(r.id), createdAt: Number(r.created_at),
        field: r.field ?? '', speakerTitle: r.speaker_title ?? '', durationMin: Number(r.duration_min ?? 60), cover: coverUrl(r.id, r.cover ?? ''),
        capacity: Number(r.capacity ?? 0), status: r.status, phase: phaseOf(r.status, Number(r.event_at), now),
        startedAt: r.started_at == null ? null : Number(r.started_at), endedAt: r.ended_at == null ? null : Number(r.ended_at),
        attendance: Number(a.get(r.id)?.c ?? 0), attended: a.get(r.id)?.me === true,
        ratingCount: Number(rt.get(r.id)?.c ?? 0), ratingAvg: rt.has(r.id) ? Math.round(Number(rt.get(r.id).a) * 10) / 10 : 0,
        myRating: my.has(r.id) ? Number(my.get(r.id).stars) : 0,
    }));
}
const SELECT = () => sql `SELECT e.*, p.username, p.avatar, p.avatar_url FROM community_events e JOIN players p ON p.id = e.created_by`;
export async function listEvents(viewerId, now = Date.now()) {
    const rows = await sql `${SELECT()} WHERE e.status = 'live' OR (e.status = 'scheduled' AND e.event_at > ${now - EVENT_TIMES.startGraceMs}) ORDER BY e.event_at ASC LIMIT 100`;
    const past = await sql `${SELECT()} WHERE e.status = 'ended' OR (e.status = 'scheduled' AND e.event_at <= ${now - EVENT_TIMES.startGraceMs}) ORDER BY COALESCE(e.ended_at, e.event_at) DESC LIMIT 30`;
    return toEvents([...rows, ...past], viewerId, now);
}
export async function getEvent(id, viewerId) {
    const rows = await sql `${SELECT()} WHERE e.id = ${String(id ?? '')}`;
    if (!rows.length)
        throw new Error('ივენთი ვერ მოიძებნა.');
    return (await toEvents(rows, viewerId))[0];
}
const CATEGORIES = ['movie_night', 'philosophy_night', 'void_radio', 'live_discussion', 'other'];
function parseInput(d, now) {
    const title = clip(d.title, 120);
    if (!title)
        throw new Error('სათაური აუცილებელია.');
    const eventAt = Math.round(Number(d.eventAt));
    if (!Number.isFinite(eventAt))
        throw new Error('თარიღი არასწორია.');
    if (eventAt > now + EVENT_TIMES.maxAheadMs)
        throw new Error('მაქსიმუმ 6 თვით ადრე.');
    const field = EVENT_FIELDS.includes(String(d.field)) ? String(d.field) : '';
    const category = CATEGORIES.includes(d.category) ? d.category : field ? categoryOfField(field) : 'other';
    const durationMin = Math.min(240, Math.max(15, Math.round(Number(d.durationMin) || 60)));
    const cap = Math.round(Number(d.capacity) || 0);
    const capacity = cap <= 0 ? 0 : Math.min(EVENT_LIMITS.sfuAudience, Math.max(2, cap));
    return { title, description: clip(d.description, 2000), eventAt, field, category, durationMin, capacity, speakerTitle: clip(d.speakerTitle, 80) };
}
/** '' | 'p:<preset>' | a new picture | `undefined` (keep what there is: the phone sends back the address it was given) */
function parseCover(v) {
    if (v === undefined || v === null)
        return undefined;
    const s = String(v);
    if (s === '' || /^p:[a-z]{1,20}$/.test(s))
        return s;
    if (s.startsWith('/api/media/event/'))
        return undefined;
    return checkImage(s, EVENT_LIMITS.coverChars);
}
export async function createEvent(userId, data, o = {}) {
    const now = o.now ?? Date.now();
    const x = parseInput(data, now);
    if (x.eventAt < now - 5 * 60000)
        throw new Error('ეს დრო უკვე გასულია.');
    const cover = parseCover(data.cover) ?? '';
    if (!o.staff) {
        const [n] = await sql `SELECT COUNT(*) AS c FROM community_events WHERE created_by = ${userId} AND status = 'scheduled' AND event_at > ${now}`;
        if (Number(n.c) >= MAX_UPCOMING_PER_USER)
            throw new Error(`ერთდროულად ${MAX_UPCOMING_PER_USER} დაგეგმილი ივენთი შეიძლება.`);
    }
    const id = generateId();
    // made less than 15 minutes ahead: the «soon» reminder would be noise
    const soonAt = x.eventAt - now <= EVENT_TIMES.soonReminderMs ? now : null;
    await sql `
    INSERT INTO community_events (id, title, description, category, event_at, created_by, created_at, field, speaker_title, duration_min, cover, capacity, remind_soon_at)
    VALUES (${id}, ${x.title}, ${x.description}, ${x.category}, ${x.eventAt}, ${userId}, ${now}, ${x.field}, ${x.speakerTitle}, ${x.durationMin}, ${cover}, ${x.capacity}, ${soonAt})
  `;
    await sql `INSERT INTO community_event_participants (event_id, player_id, joined_at) VALUES (${id}, ${userId}, ${now}) ON CONFLICT DO NOTHING`;
    return getEvent(id, userId);
}
export async function updateEvent(userId, id, data, now = Date.now()) {
    const e = await need(id);
    if (e.created_by !== userId)
        throw new Error('მხოლოდ ავტორს შეუძლია.');
    if (e.status !== 'scheduled')
        throw new Error('დაწყებული ივენთი აღარ იცვლება.');
    const x = parseInput(data, now);
    const moved = x.eventAt !== e.event_at;
    if (moved && x.eventAt < now - 5 * 60000)
        throw new Error('ეს დრო უკვე გასულია.');
    const cover = parseCover(data.cover);
    await sql `UPDATE community_events SET title = ${x.title}, description = ${x.description}, category = ${x.category}, event_at = ${x.eventAt},
    field = ${x.field}, speaker_title = ${x.speakerTitle}, duration_min = ${x.durationMin}, capacity = ${x.capacity} WHERE id = ${id}`;
    if (cover !== undefined)
        await sql `UPDATE community_events SET cover = ${cover} WHERE id = ${id}`;
    if (moved)
        await sql `UPDATE community_events SET remind_soon_at = ${x.eventAt - now <= EVENT_TIMES.soonReminderMs ? now : null}, remind_start_at = NULL WHERE id = ${id}`;
    return getEvent(id, userId);
}
export async function cancelEvent(userId, id, staff) {
    const e = await need(id);
    if (e.created_by !== userId && !staff)
        throw new Error('მხოლოდ ავტორს შეუძლია.');
    const done = await sql `UPDATE community_events SET status = 'cancelled' WHERE id = ${id} AND status = 'scheduled' RETURNING id`;
    if (!done.length)
        throw new Error('ეს ივენთი ვეღარ გაუქმდება.');
    return e;
}
export async function isEventBanned(eventId, userId) {
    const [r] = await sql `SELECT 1 FROM community_event_bans WHERE event_id = ${eventId} AND player_id = ${userId}`;
    return !!r;
}
export async function banFromEvent(eventId, userId, by) {
    await sql `INSERT INTO community_event_bans (event_id, player_id, banned_by, created_at) VALUES (${eventId}, ${userId}, ${by}, ${Date.now()}) ON CONFLICT DO NOTHING`;
    await sql `DELETE FROM community_event_participants WHERE event_id = ${eventId} AND player_id = ${userId}`;
}
/** «მოვალ». Capacity is checked inside the insert, so two phones cannot both take the last seat. */
export async function rsvp(eventId, userId, going, now = Date.now()) {
    const e = await need(eventId);
    if (!going) {
        if (userId !== e.created_by)
            await sql `DELETE FROM community_event_participants WHERE event_id = ${eventId} AND player_id = ${userId}`;
        return getEvent(eventId, userId);
    }
    if (phaseOf(e.status, e.event_at, now) === 'past' || e.status === 'cancelled')
        throw new Error('ეს ივენთი უკვე დასრულდა.');
    if (await isEventBanned(eventId, userId))
        throw new Error('ამ ივენთზე დაბლოკილი ხარ.');
    await sql.begin(async (tx) => {
        await tx `SELECT id FROM community_events WHERE id = ${eventId} FOR UPDATE`;
        const [have] = await tx `SELECT 1 FROM community_event_participants WHERE event_id = ${eventId} AND player_id = ${userId}`;
        if (have)
            return;
        if (e.capacity > 0 && userId !== e.created_by) {
            const [n] = await tx `SELECT COUNT(*) AS c FROM community_event_participants WHERE event_id = ${eventId} AND player_id <> ${e.created_by}`;
            if (Number(n.c) >= e.capacity)
                throw new Error('ადგილები შეივსო.');
        }
        await tx `INSERT INTO community_event_participants (event_id, player_id, joined_at) VALUES (${eventId}, ${userId}, ${now}) ON CONFLICT DO NOTHING`;
    });
    return getEvent(eventId, userId);
}
export async function participantIds(eventId) {
    const rows = await sql `SELECT player_id FROM community_event_participants WHERE event_id = ${eventId}`;
    return rows.map(r => r.player_id);
}
export async function startEvent(userId, id, now = Date.now()) {
    const e = await need(id);
    if (userId !== e.created_by)
        throw new Error('დაწყება მხოლოდ სპიკერს შეუძლია.');
    if (e.status === 'live')
        return { row: e, began: false };
    if (e.status !== 'scheduled' || e.event_at < now - 12 * 3600000)
        throw new Error('ეს ივენთი ვეღარ დაიწყება.');
    // a tap days early would spend the only New Year night there is; it goes on air by itself at its time
    if (id === NY_PARTY.id && now < NY_PARTY.startsAt - 3600000)
        throw new Error('31 დეკემბერს 23:30-ზე თვითონ დაიწყება (ერთი საათით ადრეც შეგიძლია).');
    const other = await sql `SELECT id FROM community_events WHERE created_by = ${userId} AND status = 'live' AND id <> ${id}`;
    if (other.length)
        throw new Error('ერთი ეთერი უკვე მიმდინარეობს.');
    const done = await sql `UPDATE community_events SET status = 'live', started_at = ${now} WHERE id = ${id} AND status = 'scheduled' RETURNING id`;
    return { row: { ...e, status: 'live', started_at: now }, began: done.length > 0 };
}
export async function endEvent(id, now = Date.now()) {
    const done = await sql `UPDATE community_events SET status = 'ended', ended_at = ${now} WHERE id = ${id} AND status = 'live' RETURNING id`;
    return done.length > 0;
}
export async function liveEventRows() {
    const rows = await sql `SELECT id FROM community_events WHERE status = 'live'`;
    return (await Promise.all(rows.map(r => getEventRow(r.id)))).filter((x) => !!x);
}
export const setCohostRow = (id, cohostId) => sql `UPDATE community_events SET cohost_id = ${cohostId} WHERE id = ${id}`;
export const setPinnedRow = (id, text) => sql `UPDATE community_events SET pinned = ${text} WHERE id = ${id}`;
export const setSlideIndexRow = (id, i) => sql `UPDATE community_events SET slide_index = ${i} WHERE id = ${id}`;
export async function recordAttendance(eventId, userId, now = Date.now()) {
    await sql `INSERT INTO community_event_attendance (event_id, player_id, first_at) VALUES (${eventId}, ${userId}, ${now}) ON CONFLICT DO NOTHING`;
}
/** Once, only after the end, only by somebody who was there and did not run it. */
export async function rateEvent(eventId, userId, stars, comment, now = Date.now()) {
    const e = await need(eventId);
    if (e.status !== 'ended')
        throw new Error('შეფასება დასრულების შემდეგ.');
    if (userId === e.created_by || userId === e.cohost_id)
        throw new Error('საკუთარ ივენთს ვერ შეაფასებ.');
    const [was] = await sql `SELECT 1 FROM community_event_attendance WHERE event_id = ${eventId} AND player_id = ${userId}`;
    if (!was)
        throw new Error('შეფასება მხოლოდ დამსწრეს შეუძლია.');
    const s = Number(stars);
    if (!Number.isInteger(s) || s < 1 || s > 5)
        throw new Error('1-დან 5-მდე.');
    const done = await sql `INSERT INTO community_event_ratings (event_id, player_id, stars, comment, created_at)
    VALUES (${eventId}, ${userId}, ${s}, ${clip(comment, 400)}, ${now}) ON CONFLICT DO NOTHING RETURNING stars`;
    if (!done.length)
        throw new Error('უკვე შეფასებული გაქვს.');
}
/** For the speaker (and staff): the comments, without names. */
export async function ratingComments(eventId) {
    const rows = await sql `SELECT stars, comment FROM community_event_ratings WHERE event_id = ${eventId} AND comment <> '' ORDER BY created_at DESC LIMIT 50`;
    return rows.map(r => ({ stars: Number(r.stars), comment: r.comment }));
}
export async function speakerStats(userId, viewerId = null) {
    const [[a], [b], [c], f] = await Promise.all([
        sql `SELECT COUNT(*) AS c FROM community_events WHERE created_by = ${userId} AND status = 'ended'`,
        sql `SELECT COUNT(*) AS c, AVG(r.stars) AS a FROM community_event_ratings r JOIN community_events e ON e.id = r.event_id WHERE e.created_by = ${userId}`,
        sql `SELECT COUNT(*) AS c FROM follows WHERE following_id = ${userId}`,
        sql `SELECT 1 FROM follows WHERE follower_id = ${viewerId ?? ''} AND following_id = ${userId}`,
    ]);
    return { followedByMe: f.length > 0, lectures: Number(a.c), ratingCount: Number(b.c), ratingAvg: Number(b.c) ? Math.round(Number(b.a) * 10) / 10 : 0, followers: Number(c.c) };
}
export async function listQuestions(eventId) {
    const rows = await sql `
    SELECT q.id, q.author_id, q.text, q.created_at, q.answered_at, p.username,
           COALESCE(ARRAY_AGG(v.player_id) FILTER (WHERE v.player_id IS NOT NULL), '{}') AS voters
    FROM community_event_questions q JOIN players p ON p.id = q.author_id
    LEFT JOIN community_event_question_votes v ON v.question_id = q.id
    WHERE q.event_id = ${eventId} GROUP BY q.id, p.username`;
    return rows.map(r => ({ id: r.id, authorId: r.author_id, authorName: r.username, text: r.text, at: Number(r.created_at), votes: r.voters.length, voters: r.voters, answered: r.answered_at != null }))
        .sort((a, b) => Number(a.answered) - Number(b.answered) || b.votes - a.votes || a.at - b.at);
}
export async function addQuestion(eventId, userId, text, now = Date.now()) {
    const t = clip(text, 300);
    if (!t)
        throw new Error('კითხვა ცარიელია.');
    const [n] = await sql `SELECT COUNT(*) FILTER (WHERE author_id = ${userId} AND answered_at IS NULL) AS mine, COUNT(*) AS total FROM community_event_questions WHERE event_id = ${eventId}`;
    if (Number(n.mine) >= MAX_OPEN_QUESTIONS_PER_USER)
        throw new Error('ჯერ ძველ კითხვებს დაელოდე პასუხს.');
    if (Number(n.total) >= MAX_QUESTIONS)
        throw new Error('კითხვების ლიმიტი შეივსო.');
    await sql `INSERT INTO community_event_questions (id, event_id, author_id, text, created_at) VALUES (${generateId()}, ${eventId}, ${userId}, ${t}, ${now})`;
}
async function questionOf(eventId, qid) {
    const [q] = await sql `SELECT author_id FROM community_event_questions WHERE id = ${String(qid ?? '')} AND event_id = ${eventId}`;
    if (!q)
        throw new Error('კითხვა ვერ მოიძებნა.');
    return q;
}
export async function voteQuestion(eventId, userId, qid, up) {
    await questionOf(eventId, qid);
    if (up)
        await sql `INSERT INTO community_event_question_votes (question_id, player_id) VALUES (${qid}, ${userId}) ON CONFLICT DO NOTHING`;
    else
        await sql `DELETE FROM community_event_question_votes WHERE question_id = ${qid} AND player_id = ${userId}`;
}
export async function answerQuestion(eventId, qid, answered) {
    await questionOf(eventId, qid);
    await sql `UPDATE community_event_questions SET answered_at = ${answered ? Date.now() : null} WHERE id = ${qid}`;
}
export async function deleteQuestion(eventId, userId, qid, moderator) {
    const q = await questionOf(eventId, qid);
    if (q.author_id !== userId && !moderator)
        throw new Error('მხოლოდ მოდერატორს შეუძლია.');
    await sql `DELETE FROM community_event_question_votes WHERE question_id = ${qid}`;
    await sql `DELETE FROM community_event_questions WHERE id = ${qid}`;
}
export async function listSlides(eventId) {
    // the fingerprint of mediaVersion needs only the two ends and the length
    const rows = await sql `SELECT id, LENGTH(data) AS n, LEFT(data, 3000) AS a, RIGHT(data, 3000) AS z FROM community_event_slides WHERE event_id = ${eventId} ORDER BY position, id`;
    return rows.map(r => ({ id: r.id, url: `/api/media/event/${encodeURIComponent(eventId)}/${r.id}?v=${Number(r.n).toString(36)}${createHash('md5').update(r.a).update(r.z).digest('hex').slice(0, 8)}` }));
}
export async function addSlide(eventId, data) {
    const image = checkImage(data, EVENT_LIMITS.slideChars);
    const [n] = await sql `SELECT COUNT(*) AS c, COALESCE(MAX(position), 0) AS m FROM community_event_slides WHERE event_id = ${eventId}`;
    if (Number(n.c) >= EVENT_LIMITS.slides)
        throw new Error(`მაქსიმუმ ${EVENT_LIMITS.slides} სლაიდი.`);
    await sql `INSERT INTO community_event_slides (id, event_id, position, data) VALUES (${generateId()}, ${eventId}, ${Number(n.m) + 1}, ${image})`;
}
export const removeSlide = (eventId, slideId) => sql `DELETE FROM community_event_slides WHERE event_id = ${eventId} AND id = ${String(slideId ?? '')}`;
/** Claims (and returns) the reminders that are due: each is handed out once, whoever asks and however often. */
export async function claimReminders(now = Date.now()) {
    const soon = await sql `UPDATE community_events SET remind_soon_at = ${now}
    WHERE status = 'scheduled' AND remind_soon_at IS NULL AND event_at > ${now} AND event_at <= ${now + EVENT_TIMES.soonReminderMs} RETURNING id, title`;
    const start = await sql `UPDATE community_events SET remind_start_at = ${now}
    WHERE status IN ('scheduled', 'live') AND remind_start_at IS NULL AND event_at <= ${now} AND event_at > ${now - EVENT_TIMES.startReminderWindowMs} RETURNING id, title`;
    return [...soon.map(r => ({ id: r.id, title: r.title, kind: 'soon' })), ...start.map(r => ({ id: r.id, title: r.title, kind: 'start' }))];
}
/** The host pressed «start»: that is the «it is starting» reminder, if the clock has not sent it already. */
export async function claimStartReminder(id, now = Date.now()) {
    const r = await sql `UPDATE community_events SET remind_start_at = ${now}, remind_soon_at = COALESCE(remind_soon_at, ${now}) WHERE id = ${id} AND remind_start_at IS NULL RETURNING id`;
    return r.length > 0;
}
export async function eventSummary(now = Date.now()) {
    const [live, soon] = await Promise.all([
        sql `SELECT id, title FROM community_events WHERE status = 'live' ORDER BY started_at DESC LIMIT 5`,
        sql `SELECT id, title, event_at, COUNT(*) OVER () AS n FROM community_events
      WHERE status = 'scheduled' AND event_at > ${now - 30 * 60000}
        AND (event_at <= ${now + EVENT_TIMES.summaryAheadMs} OR (id = ${NY_PARTY.id} AND event_at <= ${now + NY_PARTY.announceMs}))
      ORDER BY event_at LIMIT 1`,
    ]);
    const s = soon[0];
    return { live: live.map((r) => ({ id: r.id, title: r.title })), soon: s ? Number(s.n) : 0, next: s ? { id: s.id, title: s.title, eventAt: Number(s.event_at) } : null };
}
export async function eventPerson(userId) {
    const [r] = await sql `SELECT id, username, avatar, avatar_url, moderator_level FROM players WHERE id = ${userId}`;
    return r ? { id: r.id, name: r.username, avatar: r.avatar, avatarUrl: lightAvatar(r.id, r.avatar_url ?? null), staff: !!r.moderator_level } : null;
}
/** For routes/mediaRoutes.ts: a cover or a slide of an event that was not cancelled. */
export async function eventMedia(eventId, slot) {
    if (slot === 'cover') {
        const [r] = await sql `SELECT cover FROM community_events WHERE id = ${eventId} AND status <> 'cancelled'`;
        return r?.cover ?? null;
    }
    const [r] = await sql `SELECT s.data FROM community_event_slides s JOIN community_events e ON e.id = s.event_id WHERE s.id = ${slot} AND s.event_id = ${eventId} AND e.status <> 'cancelled'`;
    return r?.data ?? null;
}
//# sourceMappingURL=eventService.js.map