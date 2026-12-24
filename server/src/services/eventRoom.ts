/**
 * A live meetup's room: who is on the stage, who listens, whose hand is up — and therefore who may speak, see and control.
 *
 * Pure and in memory (no database, no sockets), so every rule is one function that a test can call. eventSocket.ts is the only writer;
 * the voice lines (p2pVoice / cfSfuVoice, through routes/livekitRoutes.gameVoiceRights) ask `eventVoiceRights` here.
 */

export const EVENT_LIMITS = {
  /** listeners in one live room on the Cloudflare SFU (not load-tested beyond the message fan-out) */
  sfuAudience: 150,
  /** everybody in one live room when voice is phone to phone: each speaker's phone sends its voice to every listener */
  p2pTotal: 12,
  /** on the microphone at once, host and co-host included */
  stageMax: 6,
  camerasMax: 2,
  /** how many may watch one camera when the picture goes phone to phone */
  p2pVideoViewers: 6,
  slides: 20,
  slideChars: 680_000,
  coverChars: 400_000,
  /** a lost connection keeps its seat (and rights) this long */
  memberGraceMs: 45_000,
  /** a live event with neither host nor co-host online ends after this */
  hostGraceMs: 10 * 60_000,
  chatKeep: 100,
} as const;

export const EVENT_FIELDS = ['medicine', 'law', 'tech', 'psychology', 'business', 'art', 'science', 'philosophy', 'cinema', 'other'] as const;
export type EventField = typeof EVENT_FIELDS[number];
export const EVENT_REACTIONS = ['👏', '❤️', '🔥', '💡'] as const;

export type EventRole = 'host' | 'cohost' | 'speaker' | 'listener';

export interface EventPerson { id: string; name: string; avatar: string; avatarUrl: string | null }

export interface LiveMember extends EventPerson {
  sockets: Set<string>;
  offlineAt: number | null;
  handAt: number | null;
  /** an invited guest on the microphone (host and co-host are on the stage without it) */
  stage: boolean;
  /** muted by the host: the server takes the microphone away */
  muted: boolean;
  /** the phone says its microphone is open (a picture of it only; rights are above) */
  micOn: boolean;
  camAllowed: boolean;
  camOn: boolean;
  staff: boolean;
  joinedAt: number;
}

export interface EventChatMsg { id: string; userId: string; name: string; avatar: string; avatarUrl: string | null; text: string; at: number }

export interface LiveRoom {
  id: string;
  hostId: string;
  cohostId: string | null;
  /** seats for listeners the host asked for (0: none asked, the transport's limit) */
  capacity: number;
  members: Map<string, LiveMember>;
  chat: EventChatMsg[];
  hostGoneAt: number | null;
  peak: number;
}

export type Rule = { ok: true } | { ok: false; error: string };
const yes: Rule = { ok: true };
const no = (error: string): Rule => ({ ok: false, error });

const rooms = new Map<string, LiveRoom>();

export const voiceRoomOf = (eventId: string): string => `evt_${eventId}`;
export const eventIdOfVoiceRoom = (room: string): string | null => (room.startsWith('evt_') ? room.slice(4) : null);

export function getLiveRoom(eventId: string): LiveRoom | null { return rooms.get(eventId) ?? null; }
export function liveRooms(): LiveRoom[] { return [...rooms.values()]; }
export function openLiveRoom(init: { id: string; hostId: string; cohostId?: string | null; capacity?: number }, now = Date.now()): LiveRoom {
  let r = rooms.get(init.id);
  if (!r) {
    r = { id: init.id, hostId: init.hostId, cohostId: init.cohostId ?? null, capacity: init.capacity ?? 0, members: new Map(), chat: [], hostGoneAt: now, peak: 0 };
    rooms.set(init.id, r);
  }
  return r;
}
export function closeLiveRoom(eventId: string): void { rooms.delete(eventId); }
export function _resetLiveRooms(): void { rooms.clear(); }

export function roleOf(r: LiveRoom, id: string): EventRole {
  if (id === r.hostId) return 'host';
  if (id === r.cohostId) return 'cohost';
  return r.members.get(id)?.stage ? 'speaker' : 'listener';
}
/** host and co-host run the lecture: slides, questions, hands, stage. */
export function canControl(r: LiveRoom, id: string): boolean { return id === r.hostId || id === r.cohostId; }
/** …and staff may also look after the room: remove, ban, delete messages, end. */
export function canModerate(r: LiveRoom, id: string, staff = false): boolean { return canControl(r, id) || staff; }
export function canSpeak(r: LiveRoom, id: string): boolean {
  const m = r.members.get(id);
  return !!m && !m.muted && roleOf(r, id) !== 'listener';
}

export const audienceCount = (r: LiveRoom): number => [...r.members.values()].filter(m => m.offlineAt === null && roleOf(r, m.id) === 'listener').length;

export interface EnterOpts { socketId: string; staff?: boolean; p2p?: boolean; now?: number }
/** Come in (or back). Capacity counts listeners; host, co-host and staff are never turned away by the event's own capacity. */
export function enterRoom(r: LiveRoom, p: EventPerson, o: EnterOpts): Rule {
  const now = o.now ?? Date.now();
  const have = r.members.get(p.id);
  if (have) {
    have.sockets.add(o.socketId); have.offlineAt = null; have.staff = !!o.staff;
    have.name = p.name; have.avatar = p.avatar; have.avatarUrl = p.avatarUrl;
  } else {
    const runs = p.id === r.hostId || p.id === r.cohostId;
    if (!runs) {
      if (o.p2p && r.members.size >= EVENT_LIMITS.p2pTotal) return no(`ოთახი სავსეა: პირდაპირი კავშირით ერთდროულად ${EVENT_LIMITS.p2pTotal} კაცი ეტევა.`);
      const cap = Math.min(r.capacity > 0 ? r.capacity : EVENT_LIMITS.sfuAudience, EVENT_LIMITS.sfuAudience);
      if (!o.staff && audienceCount(r) >= cap) return no('ოთახი სავსეა.');
    }
    r.members.set(p.id, { ...p, sockets: new Set([o.socketId]), offlineAt: null, handAt: null, stage: false, muted: false, micOn: false, camAllowed: false, camOn: false, staff: !!o.staff, joinedAt: now });
  }
  if (canControl(r, p.id)) r.hostGoneAt = null;
  r.peak = Math.max(r.peak, audienceCount(r));
  return yes;
}

const anyControllerOnline = (r: LiveRoom): boolean => [...r.members.values()].some(m => m.offlineAt === null && canControl(r, m.id));
function noteHost(r: LiveRoom, now: number): void { if (anyControllerOnline(r)) r.hostGoneAt = null; else r.hostGoneAt ??= now; }

/** A connection dropped: the seat stays for the grace time. */
export function dropSocket(r: LiveRoom, id: string, socketId: string, now = Date.now()): void {
  const m = r.members.get(id);
  if (!m) return;
  m.sockets.delete(socketId);
  if (m.sockets.size === 0) { m.offlineAt = now; m.micOn = false; m.camOn = false; }
  noteHost(r, now);
}
export function leaveRoom(r: LiveRoom, id: string, now = Date.now()): boolean {
  const had = r.members.delete(id);
  noteHost(r, now);
  return had;
}
/** Seats of connections that did not come back. */
export function sweepRoom(r: LiveRoom, now = Date.now()): string[] {
  const gone = [...r.members.values()].filter(m => m.offlineAt !== null && now - m.offlineAt >= EVENT_LIMITS.memberGraceMs).map(m => m.id);
  for (const id of gone) r.members.delete(id);
  noteHost(r, now);
  return gone;
}
export const hostGoneTooLong = (r: LiveRoom, now = Date.now()): boolean => r.hostGoneAt !== null && now - r.hostGoneAt >= EVENT_LIMITS.hostGraceMs;

// ── hands and the stage ──
export function raiseHand(r: LiveRoom, id: string, up: boolean, now = Date.now()): Rule {
  const m = r.members.get(id);
  if (!m) return no('ოთახში არ ხარ.');
  if (roleOf(r, id) !== 'listener') return no('უკვე სცენაზე ხარ.');
  m.handAt = up ? (m.handAt ?? now) : null;
  return yes;
}
export const handQueue = (r: LiveRoom): LiveMember[] => [...r.members.values()].filter(m => m.handAt !== null).sort((a, b) => a.handAt! - b.handAt!);
export const stageCount = (r: LiveRoom): number => [...r.members.values()].filter(m => roleOf(r, m.id) !== 'listener').length;

/** The host brings somebody up. Only somebody who asked (a raised hand): nobody's microphone is opened unasked. */
export function acceptHand(r: LiveRoom, actor: string, target: string): Rule {
  if (!canControl(r, actor)) return no('მხოლოდ სპიკერს შეუძლია.');
  const m = r.members.get(target);
  if (!m || m.handAt === null) return no('ხელი აღარ აქვს აწეული.');
  if (stageCount(r) >= EVENT_LIMITS.stageMax) return no(`სცენა სავსეა (${EVENT_LIMITS.stageMax}).`);
  m.stage = true; m.handAt = null; m.muted = false;
  return yes;
}
export function declineHand(r: LiveRoom, actor: string, target: string): Rule {
  if (!canControl(r, actor)) return no('მხოლოდ სპიკერს შეუძლია.');
  const m = r.members.get(target);
  if (m) m.handAt = null;
  return yes;
}
/** Back to the audience: the host's decision, or a guest stepping down. */
export function toAudience(r: LiveRoom, actor: string, target: string): Rule {
  if (actor !== target && !canControl(r, actor)) return no('მხოლოდ სპიკერს შეუძლია.');
  const m = r.members.get(target);
  if (!m || roleOf(r, target) !== 'speaker') return no('სცენაზე არ არის.');
  m.stage = false; m.muted = false; m.micOn = false; m.camAllowed = false; m.camOn = false;
  return yes;
}
export function setMuted(r: LiveRoom, actor: string, target: string, muted: boolean): Rule {
  if (!canControl(r, actor)) return no('მხოლოდ სპიკერს შეუძლია.');
  if (target === r.hostId) return no('სპიკერს ვერ დაადუმებ.');
  const m = r.members.get(target);
  if (!m || roleOf(r, target) === 'listener') return no('სცენაზე არ არის.');
  m.muted = muted; if (muted) m.micOn = false;
  return yes;
}
export function setCohost(r: LiveRoom, actor: string, target: string | null): Rule {
  if (actor !== r.hostId) return no('თანამოდერატორს მხოლოდ სპიკერი ნიშნავს.');
  if (target !== null) {
    if (target === r.hostId || !r.members.has(target)) return no('ეს ადამიანი ოთახში არ არის.');
    if (r.members.get(target)!.stage === false && r.cohostId !== target && stageCount(r) >= EVENT_LIMITS.stageMax) return no(`სცენა სავსეა (${EVENT_LIMITS.stageMax}).`);
  }
  const prev = r.cohostId ? r.members.get(r.cohostId) : null;
  if (prev && r.cohostId !== target) { prev.stage = false; prev.muted = false; prev.micOn = false; prev.camOn = false; prev.camAllowed = false; }
  r.cohostId = target;
  const m = target ? r.members.get(target) : null;
  if (m) { m.handAt = null; m.muted = false; m.stage = false; }
  return yes;
}
/** May `actor` remove or ban `target` from this event? Never the host; the co-host only by the host or staff; staff only by staff. */
export function mayRemove(r: LiveRoom, actor: string, actorStaff: boolean, target: string, targetStaff: boolean): Rule {
  if (!canModerate(r, actor, actorStaff)) return no('მხოლოდ მოდერატორს შეუძლია.');
  if (target === actor) return no('საკუთარ თავს ვერ გააძევებ.');
  if (target === r.hostId) return no('სპიკერს ვერ გააძევებ.');
  if (targetStaff && !actorStaff) return no('მოდერაციის წევრს ვერ გააძევებ.');
  if (target === r.cohostId && actor !== r.hostId && !actorStaff) return no('თანამოდერატორს მხოლოდ სპიკერი აძევებს.');
  return yes;
}

// ── the camera ──
export function allowCamera(r: LiveRoom, actor: string, target: string, allowed: boolean): Rule {
  if (!canControl(r, actor)) return no('მხოლოდ სპიკერს შეუძლია.');
  const m = r.members.get(target);
  if (!m || roleOf(r, target) === 'listener') return no('კამერა მხოლოდ სცენაზე მყოფს შეუძლია.');
  m.camAllowed = allowed; if (!allowed && !canControl(r, target)) m.camOn = false;
  return yes;
}
export const mayUseCamera = (r: LiveRoom, id: string): boolean => { const m = r.members.get(id); return !!m && (canControl(r, id) || (m.stage && m.camAllowed)); };
export function setCamera(r: LiveRoom, id: string, on: boolean): Rule {
  const m = r.members.get(id);
  if (!m) return no('ოთახში არ ხარ.');
  if (!on) { m.camOn = false; return yes; }
  if (!mayUseCamera(r, id)) return no('კამერას მხოლოდ სპიკერი ან მისი მოწვეული სტუმარი რთავს.');
  if (!m.camOn && [...r.members.values()].filter(x => x.camOn).length >= EVENT_LIMITS.camerasMax) return no(`ერთდროულად ${EVENT_LIMITS.camerasMax} კამერა მუშაობს.`);
  m.camOn = true;
  return yes;
}

/**
 * The voice line's question (null: not an event's room). Only somebody who is in the live room hears it; only the stage, not muted, is heard.
 * `identity` is the account id — p2p:join / cf:join check that it is the caller's own before asking.
 */
export function eventVoiceRights(room: string, identity: string): { canPublish: boolean; canListen: boolean } | null {
  const id = eventIdOfVoiceRoom(room);
  if (id === null) return null;
  const r = rooms.get(id);
  if (!r || !r.members.has(identity)) return { canPublish: false, canListen: false };
  return { canPublish: canSpeak(r, identity), canListen: true };
}

/** For voiceRoomMode: a meetup with more people than phone-to-phone can carry stays on the SFU whatever one phone says. */
export function mayGoP2P(voiceRoom: string, members: number): boolean {
  const id = eventIdOfVoiceRoom(voiceRoom);
  return id === null || Math.max(members, rooms.get(id)?.members.size ?? 0) <= EVENT_LIMITS.p2pTotal;
}
