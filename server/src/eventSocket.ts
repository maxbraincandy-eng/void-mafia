/**
 * Live meetups over sockets: the list and the form, the live room (stage, hands, chat, questions, slides, reactions), the reminders.
 *
 * Its own file, with what it needs from the rest of the app handed in, so the tests run the same handlers production runs.
 * The rules are in services/eventRoom.ts, the database in services/eventService.ts, the camera in eventVideo.ts.
 */
import type { Server, Socket } from 'socket.io';
import * as db from './services/eventService.js';
import {
  EVENT_LIMITS, EVENT_REACTIONS, voiceRoomOf, getLiveRoom, openLiveRoom, closeLiveRoom, enterRoom, leaveRoom, dropSocket,
  sweepRoom, hostGoneTooLong, raiseHand, handQueue, acceptHand, declineHand, toAudience, setMuted, setCohost, mayRemove, allowCamera,
  setCamera, roleOf, canControl, canModerate, mayGoP2P, type LiveRoom, type LiveMember, type Rule,
} from './services/eventRoom.js';
import { registerDemoteGuard } from './voiceRoomMode.js';
import { NY_PARTY, ensureNewYearParty, autoStartParty, isOpenPartyNight } from './services/newYearParty.js';
import { registerEventVideo, camsOf, closeCams, closeCam, dropViewer, pruneCams } from './eventVideo.js';
import { generateId } from './utils/helpers.js';

// a full room is never moved to phone-to-phone: it could not carry it
registerDemoteGuard(mayGoP2P);

type AnyServer = Pick<Server, 'emit' | 'to' | 'socketsLeave'>;
type AnySocket = Pick<Socket, 'join' | 'leave' | 'on' | 'emit' | 'id' | 'connected'> & { data: any };

export interface EventDeps {
  ok: (data: unknown) => unknown;
  err: (message: string) => unknown;
  /** the in-app notification (row + socket) and the web push */
  notify: (userId: string, type: string, title: string, body: string, link: string) => Promise<void>;
  followerIds: (userId: string) => Promise<string[]>;
  /** a feed ban or a mute: why this account may not write or speak, or null */
  silencedBecause: (userId: string) => Promise<string | null>;
  blockedText: (userId: string, text: string) => boolean;
  report: (r: { reporterId: string; reportedId: string; reason: string; details: string; evidence: Array<{ at: number; name: string; text: string; isTarget: boolean }> }) => Promise<void>;
  /** take an account out of a voice room, on every transport */
  evictVoice: (voiceRoom: string, identity: string) => void;
  videoMode: () => 'sfu' | 'p2p';
  /** is this voice room going phone to phone (then far fewer people fit) */
  voiceP2P: (voiceRoom: string) => boolean;
  /** the owner watching unseen: not listed, not counted */
  unseen: (userId: string) => boolean;
}

const REPORT_REASONS = ['offensive_language', 'voice_abuse', 'spamming', 'harassment', 'hate_speech', 'inappropriate_chat', 'toxic_behavior', 'other'];
const AUDIENCE_SHOWN = 48;
const chan = (id: string): string => `event:${id}`;

const person = (m: { id: string; name: string; avatar: string; avatarUrl: string | null }) => ({ id: m.id, name: m.name, avatar: m.avatar, avatarUrl: m.avatarUrl });

/** What the database knows about a live event that the room in memory does not (title, slides…), kept for the snapshot. */
interface Meta { title: string; startedAt: number | null; durationMin: number; pinned: string; slides: db.EventSlide[]; slide: number }
const metas = new Map<string, Meta>();
async function loadMeta(row: db.EventRow): Promise<Meta> {
  const m: Meta = { title: row.title, startedAt: row.started_at, durationMin: row.duration_min, pinned: row.pinned, slide: row.slide_index, slides: await db.listSlides(row.id) };
  metas.set(row.id, m);
  return m;
}

export function snapshot(r: LiveRoom, deps: Pick<EventDeps, 'videoMode' | 'voiceP2P' | 'unseen'>) {
  const meta = metas.get(r.id);
  const stage = [...r.members.values()].filter(m => roleOf(r, m.id) !== 'listener')
    .sort((a, b) => rank(r, a) - rank(r, b) || a.joinedAt - b.joinedAt)
    .map(m => ({ ...person(m), role: roleOf(r, m.id), muted: m.muted, micOn: m.micOn, camOn: m.camOn, camAllowed: m.camAllowed, online: m.offlineAt === null }));
  const listeners = [...r.members.values()].filter(m => roleOf(r, m.id) === 'listener' && m.offlineAt === null && !deps.unseen(m.id));
  return {
    id: r.id, title: meta?.title ?? '', startedAt: meta?.startedAt ?? null, durationMin: meta?.durationMin ?? 60,
    hostId: r.hostId, cohostId: r.cohostId, stage,
    hands: handQueue(r).map(person),
    audience: listeners.slice(0, AUDIENCE_SHOWN).map(person), audienceCount: listeners.length,
    slides: meta?.slides ?? [], slide: Math.min(meta?.slide ?? 0, Math.max(0, (meta?.slides.length ?? 1) - 1)), pinned: meta?.pinned ?? '',
    cams: camsOf(r.id), video: deps.videoMode(), p2pVoice: deps.voiceP2P(voiceRoomOf(r.id)), peak: r.peak,
  };
}
const rank = (r: LiveRoom, m: LiveMember): number => (m.id === r.hostId ? 0 : m.id === r.cohostId ? 1 : 2);

// One snapshot per room per 200 ms, however many things happened in it (a full room joining is one message, not a hundred).
const pending = new Map<string, ReturnType<typeof setTimeout>>();
function push(io: AnyServer, deps: EventDeps, id: string): void {
  if (pending.has(id)) return;
  pending.set(id, setTimeout(() => {
    pending.delete(id);
    const r = getLiveRoom(id);
    if (r) io.to(chan(id)).emit('ev:state', snapshot(r, deps));
  }, 200));
}

async function pushQuestions(io: AnyServer, id: string): Promise<void> {
  io.to(chan(id)).emit('ev:questions', { id, list: await db.listQuestions(id) });
}

/** The end, whoever says it (the speaker, staff, or the clock). Once. */
export async function finishEvent(io: AnyServer, deps: EventDeps, id: string): Promise<boolean> {
  if (!(await db.endEvent(id))) return false;
  const r = getLiveRoom(id);
  io.to(chan(id)).emit('ev:ended', { id });
  if (r) for (const userId of r.members.keys()) deps.evictVoice(voiceRoomOf(id), userId);
  closeCams(id);
  closeLiveRoom(id);
  metas.delete(id);
  io.socketsLeave(chan(id));
  io.emit('ev:changed', { id });
  return true;
}

const TZ = 'Asia/Tbilisi';
const MONTHS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
/** A notification is one text for every phone: the time is Tbilisi's, and says so. */
function whenText(at: number): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map(x => [x.type, x.value]));
  return `${p.day} ${MONTHS[Number(p.month) - 1]}, ${p.hour}:${p.minute} (თბილისის დროით)`;
}

/** The people who said they will come, told once (the claim is in the database). */
async function sendReminder(deps: EventDeps, r: db.Reminder, except?: string): Promise<void> {
  const title = r.kind === 'soon' ? '⏰ 15 წუთში იწყება' : '🔴 ივენთი იწყება';
  for (const userId of await db.participantIds(r.id)) {
    if (userId === except) continue;
    await deps.notify(userId, r.kind === 'soon' ? 'event_reminder' : 'event_live', title, r.title, `event:${r.id}`).catch(() => {});
  }
}

/** Reminders, seats of the lost, speakers who did not come back, lectures left running. */
export async function runEventTick(io: AnyServer, deps: EventDeps, now = Date.now()): Promise<void> {
  const due = await db.claimReminders(now);
  for (const r of due) await sendReminder(deps, r);
  if (due.length) io.emit('ev:changed', { id: due[0]!.id });
  for (const row of await db.liveEventRows()) {
    let room = getLiveRoom(row.id);
    if (!room) { room = openLiveRoom({ id: row.id, hostId: row.created_by, cohostId: row.cohost_id, capacity: row.capacity }, now); await loadMeta(row); }
    const gone = sweepRoom(room, now);
    for (const userId of gone) { dropViewer(room.id, userId); deps.evictVoice(voiceRoomOf(room.id), userId); }
    if (gone.length) { pruneCams(room); push(io, deps, room.id); }
    // the New Year night waits for its host and closes at 02:00
    const over = row.id === NY_PARTY.id ? now >= NY_PARTY.closesAt : false;
    if (over || (hostGoneTooLong(room, now) && !isOpenPartyNight(row.id, now)) || (row.started_at !== null && now - row.started_at >= db.EVENT_TIMES.maxLiveMs)) await finishEvent(io, deps, row.id);
  }
}
/** The official New Year night: written once, and on air at its time. */
export async function runNewYearParty(io: AnyServer, now = Date.now()): Promise<void> {
  const made = await ensureNewYearParty(now);
  const began = made === 'exists' || made === 'created' ? await autoStartParty(now) : false;
  if (made === 'created' || began) io.emit('ev:changed', { id: NY_PARTY.id });
}
export function startEventScheduler(io: AnyServer, deps: EventDeps, everyMs = 20_000): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await runNewYearParty(io).catch(e => console.warn('[events] new year party:', e?.message)); await runEventTick(io, deps); } catch (e: any) { console.warn('[events] tick failed:', e?.message); } finally { busy = false; }
  };
  void tick();
  const t = setInterval(tick, everyMs);
  t.unref?.();
  return () => clearInterval(t);
}

export function registerEventHandlers(io: AnyServer, socket: AnySocket, deps: EventDeps): void {
  const { ok, err } = deps;
  const me = () => String(socket.data?.profileId ?? '');
  const staffNow = async (): Promise<boolean> => !!(await db.eventPerson(me()))?.staff;
  const last = new Map<string, number>();
  const tooFast = (key: string, ms: number): boolean => { const now = Date.now(); if (now - (last.get(key) ?? 0) < ms) return true; last.set(key, now); return false; };

  /** Every handler: signed in (unless said otherwise), errors as words. */
  const on = (event: string, fn: (data: any) => Promise<unknown>, o: { anon?: boolean; noData?: boolean } = {}) => {
    socket.on(event, async (a: any, b: any) => {
      const cb = o.noData && typeof a === 'function' ? a : b;
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        if (!o.anon && !me()) return reply(err('Not authenticated.'));
        reply(ok((await fn(o.noData ? {} : a ?? {})) ?? null));
      } catch (e: any) { reply(err(e?.message ?? 'შეცდომა')); }
    });
  };
  const rule = (x: Rule): void => { if (!x.ok) throw new Error(x.error); };
  /** The live room this connection is in, and it is the one named. */
  const here = (data: any): LiveRoom => {
    const r = socket.data.eventId && socket.data.eventId === data?.id ? getLiveRoom(socket.data.eventId) : null;
    if (!r || !r.members.has(me())) throw new Error('ოთახში არ ხარ.');
    return r;
  };
  const speakable = async (): Promise<void> => { const why = await deps.silencedBecause(me()); if (why) throw new Error(why); };
  const changed = (id: string) => push(io, deps, id);
  /** Rights went down: the voice line lets go (the phone joins again with what it may do now), the camera too. */
  const revoke = (r: LiveRoom, userId: string) => { deps.evictVoice(voiceRoomOf(r.id), userId); pruneCams(r); };

  const leaveCurrent = () => {
    const id = socket.data.eventId as string | undefined;
    if (!id) return;
    socket.data.eventId = null;
    socket.leave(chan(id));
    const r = getLiveRoom(id);
    const m = r?.members.get(me());
    if (!r || !m) return;
    m.sockets.delete(socket.id);
    if (m.sockets.size) return;   // still in on another device
    leaveRoom(r, me());
    closeCam(id, me()); dropViewer(id, me());
    deps.evictVoice(voiceRoomOf(id), me());
    changed(id);
  };

  // ── the list, the form, «მოვალ» ──
  on('ev:summary', () => db.eventSummary(), { anon: true, noData: true });
  on('ev:list', () => db.listEvents(me() || null), { anon: true, noData: true });
  on('ev:get', async d => {
    const event = await db.getEvent(d.id, me() || null);
    const staff = !!me() && await staffNow();
    const mine = staff || (!!me() && event.createdBy === me());
    return { event, staff, speaker: await db.speakerStats(event.createdBy, me() || null), comments: mine ? await db.ratingComments(event.id) : [] };
  }, { anon: true });

  const create = async (d: any) => {
    await speakable();
    if (tooFast('create', 3000)) throw new Error('ცოტა მოიცადე.');
    const event = await db.createEvent(me(), d, { staff: await staffNow() });
    io.emit('ev:changed', { id: event.id });
    void (async () => {
      for (const userId of (await deps.followerIds(me())).slice(0, 3000)) {
        await deps.notify(userId, 'event_new', `🗓 ${event.createdByName}: ახალი ივენთი`, `${event.title} — ${whenText(event.eventAt)}`, `event:${event.id}`).catch(() => {});
      }
    })().catch(() => {});
    return event;
  };
  on('ev:create', create);
  on('ev:update', async d => { await speakable(); const event = await db.updateEvent(me(), d.id, d); io.emit('ev:changed', { id: event.id }); return event; });
  on('ev:cancel', async d => {
    const staff = await staffNow();
    const ids = await db.participantIds(d.id);
    const row = await db.cancelEvent(me(), d.id, staff);
    io.emit('ev:changed', { id: row.id });
    void (async () => { for (const userId of ids) if (userId !== me()) await deps.notify(userId, 'event_cancelled', '✖️ ივენთი გაუქმდა', row.title, `event:${row.id}`).catch(() => {}); })();
  });
  on('ev:rsvp', async d => { const e = await db.rsvp(d.id, me(), d.going !== false); io.emit('ev:changed', { id: e.id }); return e; });

  // The events of before this: builds that are still open on a phone keep working.
  on('community:event_list', async () => (await db.listEvents(me() || null)).filter(e => e.phase !== 'past'), { anon: true, noData: true });
  on('community:event_create', d => create({ ...d, durationMin: 60 }));
  on('community:event_join', async d => { await db.rsvp(d.eventId, me(), true); });
  on('community:event_leave', async d => { await db.rsvp(d.eventId, me(), false); });

  // ── start, come in, go out, end ──
  on('ev:start', async d => {
    await speakable();
    const { row, began } = await db.startEvent(me(), d.id);
    if (!getLiveRoom(row.id)) openLiveRoom({ id: row.id, hostId: row.created_by, cohostId: row.cohost_id, capacity: row.capacity });
    await loadMeta(row);
    if (began) {
      io.emit('ev:changed', { id: row.id });
      if (await db.claimStartReminder(row.id)) void sendReminder(deps, { id: row.id, title: row.title, kind: 'start' }, me()).catch(() => {});
    }
  });
  on('ev:enter', async d => {
    const row = await db.getEventRow(d.id);
    if (!row || row.status !== 'live') throw new Error(row?.status === 'ended' ? 'ივენთი დასრულდა.' : 'ივენთი ჯერ არ დაწყებულა.');
    const p = await db.eventPerson(me());
    if (!p) throw new Error('Player not found.');
    if (!p.staff && await db.isEventBanned(row.id, me())) throw new Error('ამ ივენთზე დაბლოკილი ხარ.');
    if (socket.data.eventId && socket.data.eventId !== row.id) leaveCurrent();
    const meta = metas.get(row.id) ?? await loadMeta(row);
    const r = openLiveRoom({ id: row.id, hostId: row.created_by, cohostId: row.cohost_id, capacity: row.capacity });
    if (socket.connected === false) return null;
    rule(enterRoom(r, p, { socketId: socket.id, staff: p.staff, p2p: deps.voiceP2P(voiceRoomOf(row.id)) }));
    socket.data.eventId = row.id;
    socket.join(chan(row.id));
    // the audience is who came to listen: the people who run it are not counted (and cannot rate)
    if (me() !== row.created_by && me() !== row.cohost_id) await db.recordAttendance(row.id, me());
    changed(row.id);
    return { state: snapshot(r, deps), chat: r.chat, questions: await db.listQuestions(row.id), staff: p.staff, startedAt: meta.startedAt };
  });
  on('ev:leave', async () => { leaveCurrent(); });
  on('ev:end', async d => {
    const row = await db.getEventRow(d.id);
    if (!row) throw new Error('ივენთი ვერ მოიძებნა.');
    if (me() !== row.created_by && me() !== row.cohost_id && !(await staffNow())) throw new Error('დასრულება მხოლოდ სპიკერს შეუძლია.');
    if (!(await finishEvent(io, deps, row.id))) throw new Error('ეს ივენთი არ მიმდინარეობს.');
  });

  // ── hands and the stage ──
  on('ev:hand', async d => { const r = here(d); if (d.up !== false) await speakable(); if (tooFast('hand', 500)) throw new Error('ცოტა მოიცადე.'); rule(raiseHand(r, me(), d.up !== false)); changed(r.id); });
  on('ev:accept', async d => { const r = here(d); rule(acceptHand(r, me(), String(d.userId))); changed(r.id); });
  on('ev:decline', async d => { const r = here(d); rule(declineHand(r, me(), String(d.userId))); changed(r.id); });
  on('ev:to_audience', async d => { const r = here(d), who = String(d.userId ?? me()); rule(toAudience(r, me(), who)); revoke(r, who); changed(r.id); });
  on('ev:mute', async d => { const r = here(d), who = String(d.userId); rule(setMuted(r, me(), who, d.muted !== false)); if (d.muted !== false) revoke(r, who); changed(r.id); });
  on('ev:cohost', async d => {
    const r = here(d), prev = r.cohostId, who = d.userId ? String(d.userId) : null;
    rule(setCohost(r, me(), who));
    await db.setCohostRow(r.id, who);
    if (prev && prev !== who) revoke(r, prev);
    changed(r.id);
  });
  on('ev:remove', async d => {
    const r = here(d), who = String(d.userId);
    const [staff, target] = [await staffNow(), await db.eventPerson(who)];
    if (!target) throw new Error('Player not found.');
    rule(mayRemove(r, me(), staff, who, target.staff));
    const ban = d.ban === true;
    if (ban) await db.banFromEvent(r.id, who, me());
    if (who === r.cohostId) { r.cohostId = null; await db.setCohostRow(r.id, null); }
    const sockets = [...(r.members.get(who)?.sockets ?? [])];
    leaveRoom(r, who);
    closeCam(r.id, who); dropViewer(r.id, who);
    deps.evictVoice(voiceRoomOf(r.id), who);
    for (const sid of sockets) { io.to(sid).emit('ev:removed', { id: r.id, banned: ban }); (io.to(sid) as any).socketsLeave?.(chan(r.id)); }
    changed(r.id);
  });
  on('ev:mic', async d => { const r = here(d), m = r.members.get(me())!; const v = d.on === true && !m.muted && roleOf(r, me()) !== 'listener'; if (m.micOn !== v) { m.micOn = v; changed(r.id); } });
  on('ev:cam_allow', async d => { const r = here(d); rule(allowCamera(r, me(), String(d.userId), d.allowed !== false)); pruneCams(r); changed(r.id); });
  on('ev:cam', async d => { const r = here(d); rule(setCamera(r, me(), d.on === true)); if (d.on !== true) closeCam(r.id, me()); changed(r.id); return { video: deps.videoMode() }; });
  on('ev:audience', async d => { const r = here(d); return [...r.members.values()].filter(m => roleOf(r, m.id) === 'listener' && m.offlineAt === null && !deps.unseen(m.id)).map(person); });

  // ── chat, questions, claps ──
  on('ev:chat', async d => {
    const r = here(d);
    const text = String(d.text ?? '').trim().slice(0, 300);
    if (!text) return null;
    await speakable();
    if (tooFast('chat', 700)) throw new Error('ცოტა ნელა.');
    if (deps.blockedText(me(), text)) throw new Error('შეტყობინება არ გაიგზავნა.');
    const m = r.members.get(me())!;
    const msg = { id: generateId(), userId: me(), name: m.name, avatar: m.avatar, avatarUrl: m.avatarUrl, text, at: Date.now() };
    r.chat.push(msg);
    if (r.chat.length > EVENT_LIMITS.chatKeep) r.chat.shift();
    io.to(chan(r.id)).emit('ev:chat', { id: r.id, msg });
    return null;
  });
  on('ev:chat_delete', async d => {
    const r = here(d), i = r.chat.findIndex(x => x.id === d.msgId);
    if (i < 0) return;
    if (r.chat[i]!.userId !== me() && !canModerate(r, me(), await staffNow())) throw new Error('მხოლოდ მოდერატორს შეუძლია.');
    r.chat.splice(i, 1);
    io.to(chan(r.id)).emit('ev:chat_deleted', { id: r.id, msgId: d.msgId });
  });
  on('ev:ask', async d => { const r = here(d); await speakable(); if (tooFast('ask', 3000)) throw new Error('ცოტა მოიცადე.'); if (deps.blockedText(me(), String(d.text ?? ''))) throw new Error('კითხვა არ გაიგზავნა.'); await db.addQuestion(r.id, me(), d.text); await pushQuestions(io, r.id); });
  on('ev:vote', async d => { const r = here(d); if (tooFast(`vote:${d.questionId}`, 300)) return; await db.voteQuestion(r.id, me(), d.questionId, d.up !== false); await pushQuestions(io, r.id); });
  on('ev:answered', async d => { const r = here(d); if (!canControl(r, me())) throw new Error('მხოლოდ სპიკერს შეუძლია.'); await db.answerQuestion(r.id, d.questionId, d.answered !== false); await pushQuestions(io, r.id); });
  on('ev:question_delete', async d => { const r = here(d); await db.deleteQuestion(r.id, me(), d.questionId, canModerate(r, me(), await staffNow())); await pushQuestions(io, r.id); });
  // claps are dropped, never queued: at most eight a second reach the room
  on('ev:react', async d => {
    const r = here(d);
    if (!(EVENT_REACTIONS as readonly string[]).includes(d.emoji) || tooFast('react', 600)) return;
    const slot = reactSlots.get(r) ?? { at: 0, n: 0 };
    const now = Date.now();
    if (now - slot.at >= 1000) { slot.at = now; slot.n = 0; }
    reactSlots.set(r, slot);
    if (++slot.n > 8) return;
    io.to(chan(r.id)).emit('ev:react', { id: r.id, emoji: d.emoji, userId: me() });
  });
  on('ev:pin', async d => {
    const r = here(d);
    if (!canControl(r, me())) throw new Error('მხოლოდ სპიკერს შეუძლია.');
    const text = String(d.text ?? '').trim().slice(0, 200);
    await db.setPinnedRow(r.id, text);
    const meta = metas.get(r.id); if (meta) meta.pinned = text;
    changed(r.id);
  });

  // ── slides ──
  const controller = (d: any): LiveRoom => { const r = here(d); if (!canControl(r, me())) throw new Error('მხოლოდ სპიკერს შეუძლია.'); return r; };
  const reloadSlides = async (r: LiveRoom) => { const meta = metas.get(r.id); if (meta) meta.slides = await db.listSlides(r.id); changed(r.id); };
  on('ev:slide_add', async d => { const r = controller(d); await db.addSlide(r.id, d.image); await reloadSlides(r); });
  on('ev:slide_remove', async d => { const r = controller(d); await db.removeSlide(r.id, d.slideId); await reloadSlides(r); });
  on('ev:slide', async d => {
    const r = controller(d), meta = metas.get(r.id);
    if (!meta) return;
    meta.slide = Math.max(0, Math.min(meta.slides.length - 1, Math.round(Number(d.index) || 0)));
    await db.setSlideIndexRow(r.id, meta.slide);
    changed(r.id);
  });

  // ── after, and reports ──
  on('ev:rate', async d => { await db.rateEvent(d.id, me(), d.stars, d.comment); io.emit('ev:changed', { id: d.id }); });
  on('ev:report', async d => {
    const row = await db.getEventRow(d.id);
    if (!row) throw new Error('ივენთი ვერ მოიძებნა.');
    const reportedId = String(d.userId || row.created_by);
    if (reportedId === me()) throw new Error('საკუთარ თავს ვერ დაარეპორტებ.');
    if (!(await db.eventPerson(reportedId))) throw new Error('Player not found.');
    if (tooFast(`report:${row.id}:${reportedId}`, 60_000)) throw new Error('უკვე გაგზავნილია.');
    const chat = getLiveRoom(row.id)?.chat.slice(-30) ?? [];
    await deps.report({
      reporterId: me(), reportedId, reason: REPORT_REASONS.includes(d.reason) ? d.reason : 'other',
      details: `ივენთი «${row.title}» (${row.id}). ${String(d.details ?? '').slice(0, 300)}`,
      evidence: chat.map(m => ({ at: m.at, name: m.name, text: m.text, isTarget: m.userId === reportedId })),
    });
  });

  registerEventVideo(socket as any, {
    ok, err, videoMode: deps.videoMode, changed,
    toUser: (id, userId, event, payload) => { for (const sid of getLiveRoom(id)?.members.get(userId)?.sockets ?? []) io.to(sid).emit(event, payload); },
  });

  socket.on('disconnect', () => {
    const id = socket.data.eventId as string | undefined;
    const r = id ? getLiveRoom(id) : null;
    if (!r) return;
    dropSocket(r, me(), socket.id);
    const m = r.members.get(me());
    if (m && m.offlineAt !== null) { closeCam(r.id, me()); dropViewer(r.id, me()); }
    changed(r.id);
  });
}
const reactSlots = new WeakMap<LiveRoom, { at: number; n: number }>();
export function _resetEventSocket(): void { metas.clear(); for (const t of pending.values()) clearTimeout(t); pending.clear(); }
