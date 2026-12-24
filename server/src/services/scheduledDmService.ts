/**
 * «⏰ დაგეგმვა»: a private message (words or voice) written now and delivered later.
 *
 * Until its time it lives only here — the recipient has no row, no conversation and no badge. Delivery is one transaction per
 * message: the row is locked, the direct message is written under an id made from the row's own, and the row is marked sent.
 * A crash in the middle leaves it pending; a second runner skips a locked row; so it arrives exactly once, and what fell due
 * while the server was down goes out at the next tick.
 *
 * `now` is a parameter for the tests only.
 */
import { sql } from '../db.js';
import { generateId } from '../utils/helpers.js';
import { getActiveBan, getActiveMute } from './playerService.js';
import { getActiveCommunityBan } from './communityService.js';
import { isBot } from './testBots.js';
import type { DirectMessage } from './dmService.js';

export const SCHEDULE_LIMITS = {
  /** waiting messages per sender (a greeting to 20 friends is 20 of them) */
  pending: 60,
  recipients: 20,
  minAheadMs: 30_000,
  maxAheadMs: 366 * 86_400_000,
  textMax: 500,
  /** how long a failed one stays in the sender's list */
  failedShownMs: 7 * 86_400_000,
  /** one tick's work */
  batch: 500,
} as const;

/** 1 January, 00:00 in Tbilisi: a message set for that minute arrives as a New Year greeting. */
export const NEWYEAR_SEND_AT = Date.parse('2027-01-01T00:00:00+04:00');
export const scheduledKind = (sendAt: number): 'newyear' | 'later' => (sendAt >= NEWYEAR_SEND_AT && sendAt < NEWYEAR_SEND_AT + 60_000 ? 'newyear' : 'later');

const isAccount = (id: string): boolean => !!id && !id.startsWith('guest_') && !isBot(id);

/** Why this account may not write now, or null. Asked when scheduling and again when sending. */
export async function mayNotWrite(userId: string): Promise<string | null> {
  if (await getActiveBan(userId)) return 'ანგარიში დაბლოკილია.';
  if (await getActiveMute(userId)) return 'დადუმებული ხარ.';
  if (await getActiveCommunityBan(userId)) return 'შეტყობინებების გაგზავნა შეზღუდული გაქვს.';
  return null;
}

export interface SchedulePerson { id: string; username: string; avatar: string; avatarUrl: string | null }

/** Who a greeting can go to together: friends and the people this account follows. */
export async function schedulePeople(userId: string): Promise<SchedulePerson[]> {
  const rows = await sql`
    SELECT p.id, p.username, p.avatar, p.avatar_url FROM players p
    WHERE p.id <> ${userId} AND p.id NOT LIKE 'guest\\_%' AND p.id NOT LIKE 'bot\\_%' AND (
      p.id IN (SELECT following_id FROM follows WHERE follower_id = ${userId})
      OR p.id IN (SELECT CASE WHEN from_id = ${userId} THEN to_id ELSE from_id END FROM friendships WHERE (from_id = ${userId} OR to_id = ${userId}) AND status = 'accepted')
    )
    ORDER BY LOWER(p.username) LIMIT 300` as any[];
  return rows.map(r => ({ id: r.id, username: r.username, avatar: r.avatar, avatarUrl: r.avatar_url ?? null }));
}

function checkTime(v: unknown, now: number): number {
  const at = Math.round(Number(v));
  if (!Number.isFinite(at)) throw new Error('აირჩიე თარიღი და საათი.');
  if (at < now + SCHEDULE_LIMITS.minAheadMs) throw new Error('ეს დრო უკვე გავიდა — აირჩიე მომავალი დრო.');
  if (at > now + SCHEDULE_LIMITS.maxAheadMs) throw new Error('მაქსიმუმ ერთი წლით ადრე.');
  return at;
}
function checkText(v: unknown): string {
  const t = String(v ?? '').replace(/\u0000/g, '').trim();
  if (!t) throw new Error('ჯერ ტექსტი დაწერე.');
  if (t.length > SCHEDULE_LIMITS.textMax) throw new Error('ტექსტი ძალიან გრძელია.');
  // the app's own markers, which a normal message gets only from a button
  if (t.startsWith('data:') || t.startsWith('📸story:')) throw new Error('ეს ტექსტი ვერ დაიგეგმება.');
  return t;
}

export interface ScheduleInput {
  to?: unknown;
  /** the chat the sheet was opened in: allowed even if not followed */
  chatWith?: unknown;
  type?: unknown;
  text?: unknown;
  audioData?: unknown;
  duration?: unknown;
  fx?: unknown;
  sendAt?: unknown;
}
export interface VoiceRules { maxChars: number; maxSeconds: number; fx: (claimed: string) => string | null }

export async function createScheduled(senderId: string, d: ScheduleInput, voice: VoiceRules, now = Date.now()): Promise<{ count: number; sendAt: number; names: string[] }> {
  if (!isAccount(senderId)) throw new Error('დაგეგმვა მხოლოდ რეგისტრირებული ანგარიშისთვისაა.');
  const why = await mayNotWrite(senderId);
  if (why) throw new Error(why);
  const sendAt = checkTime(d.sendAt, now);
  const to = [...new Set((Array.isArray(d.to) ? d.to : []).map(String))].filter(id => id && id !== senderId);
  if (!to.length) throw new Error('აირჩიე, ვის გაეგზავნოს.');
  if (to.length > SCHEDULE_LIMITS.recipients) throw new Error(`ერთდროულად მაქსიმუმ ${SCHEDULE_LIMITS.recipients} ადამიანს.`);

  const known = new Set((await schedulePeople(senderId)).map(p => p.id));
  const chatWith = typeof d.chatWith === 'string' ? d.chatWith : '';
  if (chatWith && to.includes(chatWith) && !known.has(chatWith)) {
    const [p1, p2] = [senderId, chatWith].sort();
    const [conv] = await sql`SELECT 1 FROM conversations WHERE participant1 = ${p1!} AND participant2 = ${p2!}` as any[];
    if (conv) known.add(chatWith);
  }
  if (to.some(id => !known.has(id))) throw new Error('მხოლოდ მათ, ვისაც მიჰყვები ან ვისთანაც მეგობრობ.');
  const found = await sql`SELECT id, username FROM players WHERE id IN ${sql(to)}` as any[];
  if (found.length !== to.length) throw new Error('ადრესატი ვერ მოიძებნა.');

  const type = d.type === 'voice' ? 'voice' : 'text';
  let body: string, duration: number | null = null, fx: string | null = null, clip: string | null = null;
  if (type === 'voice') {
    const data = String(d.audioData ?? '');
    if (!data.startsWith('data:audio')) throw new Error('ხმოვანი ვერ ჩაიწერა — სცადე თავიდან.');
    if (data.length > voice.maxChars) throw new Error('ხმოვანი ძალიან დიდია.');
    duration = Math.max(0, Math.min(voice.maxSeconds, Number(d.duration) || 0));
    fx = voice.fx(String(d.fx ?? ''));
    clip = generateId();
    body = clip;
  } else body = checkText(d.text);

  await sql.begin(async (tx: any) => {
    // one sender's requests in turn, so the limit cannot be stepped over by asking twice at once
    await tx`SELECT id FROM players WHERE id = ${senderId} FOR UPDATE`;
    const [n] = await tx`SELECT COUNT(*) AS c FROM scheduled_dms WHERE sender_id = ${senderId} AND status = 'pending'`;
    if (Number(n.c) + to.length > SCHEDULE_LIMITS.pending) throw new Error(`დაგეგმილი ძალიან ბევრია (მაქს. ${SCHEDULE_LIMITS.pending}). ჯერ ზოგი წაშალე.`);
    // the clip is kept once, however many it goes to
    if (clip) await tx`INSERT INTO scheduled_dm_clips (id, data) VALUES (${clip}, ${String(d.audioData)})`;
    for (const receiverId of to) {
      await tx`INSERT INTO scheduled_dms (id, sender_id, receiver_id, type, body, audio_duration, audio_fx, send_at, created_at)
        VALUES (${generateId()}, ${senderId}, ${receiverId}, ${type}, ${body}, ${duration}, ${fx}, ${sendAt}, ${now})`;
    }
  });
  const name = new Map(found.map(r => [r.id, r.username]));
  return { count: to.length, sendAt, names: to.map(id => name.get(id) as string) };
}

export interface ScheduledItem {
  id: string; receiverId: string; receiverName: string; receiverAvatar: string; receiverAvatarUrl: string | null;
  type: 'text' | 'voice';
  /** empty for a voice message */
  text: string;
  duration: number; sendAt: number; status: 'pending' | 'failed'; reason: string;
}

/** The sender's own waiting messages (and the ones that could not be sent lately). Nobody else is ever given these. */
export async function listScheduled(senderId: string, now = Date.now()): Promise<ScheduledItem[]> {
  const rows = await sql`
    SELECT s.id, s.receiver_id, s.type, s.body, s.audio_duration, s.send_at, s.status, s.fail_reason, p.username, p.avatar, p.avatar_url
    FROM scheduled_dms s LEFT JOIN players p ON p.id = s.receiver_id
    WHERE s.sender_id = ${senderId} AND (s.status = 'pending' OR (s.status = 'failed' AND s.done_at > ${now - SCHEDULE_LIMITS.failedShownMs}))
    ORDER BY s.send_at, s.created_at, s.id` as any[];
  return rows.map(r => ({
    id: r.id, receiverId: r.receiver_id, receiverName: r.username ?? '—', receiverAvatar: r.avatar ?? '', receiverAvatarUrl: r.avatar_url ?? null,
    type: r.type === 'voice' ? 'voice' : 'text', text: r.type === 'voice' ? '' : r.body,
    duration: Number(r.audio_duration ?? 0), sendAt: Number(r.send_at), status: r.status === 'failed' ? 'failed' : 'pending', reason: r.fail_reason ?? '',
  }));
}

const GONE = 'ეს შეტყობინება უკვე გაიგზავნა ან წაიშალა.';

/** New words and/or a new time, only while it still waits. */
export async function updateScheduled(senderId: string, id: unknown, d: { text?: unknown; sendAt?: unknown }, now = Date.now()): Promise<void> {
  const sid = String(id ?? '');
  const text = d.text === undefined ? null : checkText(d.text);
  const at = d.sendAt === undefined ? null : checkTime(d.sendAt, now);
  const done = await sql`
    UPDATE scheduled_dms SET
      body = CASE WHEN type = 'text' AND ${text}::text IS NOT NULL THEN ${text}::text ELSE body END,
      send_at = COALESCE(${at}::bigint, send_at)
    WHERE id = ${sid} AND sender_id = ${senderId} AND status = 'pending' AND send_at > ${now} RETURNING id` as any[];
  if (!done.length) throw new Error(GONE);
}

/** A clip nothing waits for any more is thrown away. */
const dropClip = (tx: any, clip: string) => tx`
  DELETE FROM scheduled_dm_clips WHERE id = ${clip} AND NOT EXISTS (SELECT 1 FROM scheduled_dms WHERE body = ${clip} AND type = 'voice' AND status = 'pending')`;

export async function cancelScheduled(senderId: string, id: unknown): Promise<void> {
  const sid = String(id ?? '');
  await sql.begin(async (tx: any) => {
    const [gone] = await tx`DELETE FROM scheduled_dms WHERE id = ${sid} AND sender_id = ${senderId} AND status <> 'sent' RETURNING type, body`;
    if (!gone) throw new Error(GONE);
    if (gone.type === 'voice') await dropClip(tx, gone.body);
  });
}

export interface Delivered { scheduledId: string; senderId: string; receiverId: string; conversationId: string; message: DirectMessage }
export interface Failed { scheduledId: string; senderId: string; receiverId: string; reason: string }

/** One waiting message: into the chat, or marked as not sendable. Null: not due, taken, or gone. */
async function deliverOne(id: string, now: number): Promise<{ sent: Delivered } | { failed: Failed } | null> {
  return sql.begin(async (tx: any) => {
    const [s] = await tx`SELECT * FROM scheduled_dms WHERE id = ${id} AND status = 'pending' AND send_at <= ${now} FOR UPDATE SKIP LOCKED`;
    if (!s) return null;
    const people = await tx`SELECT id FROM players WHERE id IN ${tx([s.sender_id, s.receiver_id])}`;
    const [clip] = s.type === 'voice' ? await tx`SELECT data FROM scheduled_dm_clips WHERE id = ${s.body}` : [];
    const why = people.length < 2 ? 'ანგარიში აღარ არსებობს.' : s.type === 'voice' && !clip ? 'ხმოვანი დაიკარგა.' : await mayNotWrite(s.sender_id);
    if (why) {
      await tx`UPDATE scheduled_dms SET status = 'failed', done_at = ${now}, fail_reason = ${why} WHERE id = ${id}`;
      if (s.type === 'voice') await dropClip(tx, s.body);
      return { failed: { scheduledId: id, senderId: s.sender_id, receiverId: s.receiver_id, reason: why } };
    }
    const [p1, p2] = [s.sender_id, s.receiver_id].sort();
    let [conv] = await tx`SELECT id, participant1 FROM conversations WHERE participant1 = ${p1} AND participant2 = ${p2}`;
    if (!conv) {
      await tx`INSERT INTO conversations (id, participant1, participant2, created_at) VALUES (${generateId()}, ${p1}, ${p2}, ${now}) ON CONFLICT DO NOTHING`;
      [conv] = await tx`SELECT id, participant1 FROM conversations WHERE participant1 = ${p1} AND participant2 = ${p2}`;
    }
    const kind = scheduledKind(Number(s.send_at));
    const text = s.type === 'voice' ? clip.data : s.body;
    const messageId = `sdm_${id}`;
    await tx`
      INSERT INTO direct_messages (id, conversation_id, sender_id, text, type, audio_duration, audio_fx, scheduled, created_at)
      VALUES (${messageId}, ${conv.id}, ${s.sender_id}, ${text}, ${s.type}, ${s.audio_duration}, ${s.audio_fx}, ${kind}, ${now})
      ON CONFLICT (id) DO NOTHING`;
    const preview = s.type === 'voice' ? (s.audio_fx ? '🎭 Voice message' : '🎙 Voice message') : String(text).slice(0, 200);
    if (conv.participant1 === s.sender_id) await tx`UPDATE conversations SET last_message = ${preview}, last_message_at = ${now}, unread_by2 = 1 WHERE id = ${conv.id}`;
    else await tx`UPDATE conversations SET last_message = ${preview}, last_message_at = ${now}, unread_by1 = 1 WHERE id = ${conv.id}`;
    await tx`UPDATE scheduled_dms SET status = 'sent', done_at = ${now} WHERE id = ${id}`;
    if (s.type === 'voice') await dropClip(tx, s.body);
    return {
      sent: {
        scheduledId: id, senderId: s.sender_id, receiverId: s.receiver_id, conversationId: conv.id,
        message: {
          id: messageId, conversationId: conv.id, senderId: s.sender_id, text, type: s.type,
          audioDuration: s.audio_duration ? Number(s.audio_duration) : undefined, audioFx: s.audio_fx ?? null,
          replyToId: null, scheduled: kind, createdAt: now, readAt: null,
        },
      },
    };
  });
}

/** Everything that is due, oldest first. One message that will not go does not hold the others back. */
export async function deliverDue(
  announce: { sent: (d: Delivered) => Promise<void> | void; failed: (f: Failed) => Promise<void> | void },
  now = Date.now(),
): Promise<number> {
  const due = await sql`SELECT id FROM scheduled_dms WHERE status = 'pending' AND send_at <= ${now} ORDER BY send_at, created_at, id LIMIT ${SCHEDULE_LIMITS.batch}` as any[];
  let n = 0;
  for (const { id } of due) {
    try {
      const r = await deliverOne(id, now);
      if (!r) continue;
      if ('sent' in r) { n++; await announce.sent(r.sent); } else await announce.failed(r.failed);
    } catch (e: any) { console.warn('[scheduled-dm] delivery failed, will try again:', id, e?.message); }
  }
  return n;
}
