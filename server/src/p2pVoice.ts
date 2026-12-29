/**
 * Voice without a voice server: the phones send their audio to each other directly (WebRTC, peer to peer), and this
 * file only introduces them — who is in which voice room, and the handshake messages between two of them. No audio
 * ever passes through here, so it costs nothing.
 *
 * It stands in for LiveKit while the LiveKit project has no minutes left (see routes/livekitRoutes.ts, `voiceMode`).
 * The rules of who may speak are the same as LiveKit's tokens: a game decides for its own room (gameVoiceRights), a
 * room private to part of a table (a colon in its name) is opened only to whom the caller says it is for.
 *
 * Peer to peer is fine for a table of a few people and becomes heavy past ten or so speakers (every phone sends its
 * voice to every other); that is the price of free.
 */
import type { Server, Socket } from 'socket.io';
import { gameVoiceRights, isPrivateRoom } from './routes/livekitRoutes.js';
import { voiceBlocked } from './services/roomLocks.js';
import { bnkVoiceNow, bnkNoteAudio } from './services/bnkService.js';
import { courtVoiceNow } from './services/courtService.js';
import { mfnVoiceNow, mfnNoteAudio, mfnMayHear } from './services/mfnService.js';
import { getRoom } from './services/roomService.js';
import { factionVoiceRoom } from './services/voiceService.js';
import { isUnseen, isSilenced } from './lib/stealth.js';
import { voiceMode } from './services/voiceModeConfig.js';
import { EVENT_LIMITS } from './services/eventRoom.js';
import { roomMode, demoteRoom, noteJoinAttempt, registerVoiceMemberSource } from './voiceRoomMode.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

/** `hidden`: an owner/admin watching unseen — the others' headcount must not include them (lib/stealth.ts). `pid` is the account, which stealth keys on. */
interface Member { identity: string; publish: boolean; hidden?: boolean; pid?: string }

/** A listener who is the owner/admin in stealth is not counted among the others in the room. */
function isHiddenWatcher(pid: string | undefined, publish: boolean): boolean {
  return !publish && isUnseen(pid);
}

/**
 * `mod:set_watch_hidden` can come after the phone has already joined the voice room (the choice is asked when somebody sits
 * down to watch): tell the others about the change now, so the headcount does not wait for the next join.
 */
export function refreshP2PHidden(io: AnyServer, pid: string): void {
  for (const [room, members] of rooms) {
    for (const [sid, m] of members) {
      if (m.pid !== pid) continue;
      if (m.publish && isSilenced(pid)) { m.publish = false; m.hidden = undefined; }   // the microphone is taken away
      const hidden = isHiddenWatcher(pid, m.publish);
      if (!!m.hidden === hidden) continue;
      m.hidden = hidden;
      for (const other of members.keys()) if (other !== sid) io.to(other).emit('p2p:peer', { room, sid, identity: m.identity, publish: m.publish, hidden, joined: true });
    }
  }
}

/** room → socket id → who is there. A socket is in one voice room at a time. */
const rooms = new Map<string, Map<string, Member>>();
const roomOf = new Map<string, string>();

/** Who is in a room phone-to-phone (for voiceRoomMode.ts: which rooms are empty, whom to tell when a room moves). */
export function p2pRoomMembers(room: string): Array<{ sid: string; publish: boolean; hidden: boolean; who: string }> {
  return [...(rooms.get(room)?.entries() ?? [])].map(([sid, m]) => ({ sid, publish: m.publish, hidden: !!m.hidden, who: m.pid ?? m.identity }));
}
registerVoiceMemberSource('p2p', { rooms: () => [...rooms.keys()], members: p2pRoomMembers });

const SAFE = /^[A-Za-z0-9_.:\-]{1,128}$/;
const MAX_IN_ROOM = 30;

function leave(io: AnyServer, sid: string): void {
  const room = roomOf.get(sid);
  if (!room) return;
  roomOf.delete(sid);
  const members = rooms.get(room);
  if (!members) return;
  members.delete(sid);
  if (members.size === 0) rooms.delete(room);
  for (const other of members.keys()) io.to(other).emit('p2p:peer', { room, sid, joined: false });
}

export interface P2POptions {
  /** The private room (`<id>::mafia`, …) this socket may enter right now, if any. */
  privateRoomFor?: (socket: AnySocket) => string | null;
}

/** The classic game's night rooms: the mafia's (or the yakuza's), for a living member, at night — as the LiveKit token route decides. */
function factionRoomOf(socket: AnySocket): string | null {
  const roomId = socket.data?.roomId as string | undefined, playerId = socket.data?.playerId as string | undefined;
  const room = roomId ? getRoom(roomId) : undefined;
  return room && playerId ? factionVoiceRoom(room, playerId) : null;
}

export function registerP2PVoice(io: AnyServer, socket: AnySocket, opts: P2POptions = { privateRoomFor: factionRoomOf }): void {
  socket.on('p2p:join', (data: { room?: unknown; identity?: unknown; publish?: unknown; v?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const room = String(data?.room ?? '');
    const identity = String(data?.identity ?? '');
    if (!SAFE.test(room) || !SAFE.test(identity)) return reply({ ok: false, error: 'bad room' });
    let publish = data?.publish !== false;
    const meetup = room.startsWith('evt_');
    // a meetup's voice rights belong to the account: nobody joins under another's name
    if (meetup && identity !== socket.data?.profileId) return reply({ ok: false, error: 'This room is not open.' });
    if (isPrivateRoom(room)) {
      if (opts.privateRoomFor?.(socket) !== room) return reply({ ok: false, error: 'This room is not open.' });
    } else {
      const game = gameVoiceRights(room, identity);
      if (game?.canListen === false) return reply({ ok: false, error: 'This room is not open.' });
      if (game) publish = game.canPublish;
    }
    // The transport of a room is the server's decision (voiceRoomMode.ts), never a phone's: while the Cloudflare SFU is the chosen way,
    // a room that is still on the SFU is NOT joined phone-to-phone by one phone alone — those phones could never hear the others.
    if (isSilenced(socket.data?.profileId) || voiceBlocked(room, identity)) publish = false;   // the owner unseen, or frozen by staff: listens only
    noteJoinAttempt(socket.id, room, publish, typeof socket.data?.profileId === 'string' ? socket.data.profileId as string : identity);
    if (voiceMode() === 'cfsfu') {
      const rm = roomMode(room, { create: true });
      if (rm.mode === 'cfsfu') {
        // a build that knows `redirect` (it says `v: 2`) is sent to the SFU; an older one cannot follow, and the only way not to split the room is to bring everybody to it
        if (Number((data as any)?.v) >= 2) return reply({ ok: false, redirect: 'cfsfu', mode: 'cfsfu', epoch: rm.epoch });
        demoteRoom(io, room, 'legacy-p2p-join');
      }
    }
    leave(io, socket.id);
    const members = rooms.get(room) ?? new Map<string, Member>();
    if (members.size >= (meetup ? EVENT_LIMITS.p2pTotal : MAX_IN_ROOM)) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    // A meetup is a star, not a mesh: a listener connects only to those who speak (two listeners have nothing to send each other).
    const peers = [...members.entries()].filter(([, m]) => !meetup || publish || m.publish).map(([sid, m]) => ({ sid, identity: m.identity, publish: m.publish, hidden: !!m.hidden }));
    const pid = typeof socket.data?.profileId === 'string' ? socket.data.profileId as string : undefined;
    const hidden = isHiddenWatcher(pid ?? identity, publish);
    members.set(socket.id, { identity, publish, hidden, pid: pid ?? identity });
    rooms.set(room, members);
    roomOf.set(socket.id, room);
    for (const [other, m] of members) if (other !== socket.id && (!meetup || publish || m.publish)) io.to(other).emit('p2p:peer', { room, sid: socket.id, identity, publish, hidden, joined: true });
    reply({ ok: true, sid: socket.id, publish, hidden, peers, ...(voiceMode() === 'cfsfu' ? { mode: 'p2p', epoch: roomMode(room).epoch } : {}) });
  });

  /** A handshake message (offer, answer, a network candidate) to another phone in the same room. */
  socket.on('p2p:signal', (data: { to?: unknown; data?: unknown }) => {
    const to = String(data?.to ?? '');
    const room = roomOf.get(socket.id);
    if (!room || roomOf.get(to) !== room) return;
    io.to(to).emit('p2p:signal', { from: socket.id, data: data?.data });
  });

  /**
   * Sound through the server, for the phones that cannot reach each other directly: one small packet (about 320 bytes,
   * 40 ms of speech) to the phones named, if they are in the same room. Dropped, not queued, when the line is busy — an
   * old piece of speech is worth nothing. Only a speaker may send; at most a packet every 20 ms on average.
   */
  let credit = 40, last = Date.now(), rightsAt = 0, rightsOpen = true;
  socket.on('p2p:audio', (data: { to?: unknown; d?: unknown }) => {
    const room = roomOf.get(socket.id);
    const me = room ? rooms.get(room)?.get(socket.id) : undefined;
    if (!room || !me?.publish || voiceBlocked(room, me.identity)) return;
    const now = Date.now();
    // The Azazel, ჭორიანი სოფელი and ბუნკერი games close their voice room in the middle of a session (only the day is spoken): ask again, at most once a second. Other rooms are untouched.
    const mfnRoom = room.startsWith('mfn_'); // Mafia night: the speaker changes every turn, the same way
    const courtRoom = room.startsWith('court_'); // the courtroom: the floor passes from speaker to speaker
    const turnRoom = room.startsWith('bnk_') || mfnRoom; // Bunker: the speaker changes every few seconds, so ask more often
    if ((room.startsWith('one_') || room.startsWith('gsp_') || turnRoom || courtRoom) && now - rightsAt > (turnRoom || courtRoom ? 150 : 1000)) { rightsAt = now; rightsOpen = (courtRoom ? courtVoiceNow(room, me.identity) : mfnRoom ? mfnVoiceNow(room, me.identity) : turnRoom ? bnkVoiceNow(room, me.identity) : gameVoiceRights(room, me.identity))?.canPublish !== false; }
    if (!rightsOpen) return;
    if (turnRoom) (mfnRoom ? mfnNoteAudio : bnkNoteAudio)(room, me.identity, now);   // the speaker of a Bunker / Mafia turn: the server sees his packets when the sound goes through it
    credit = Math.min(40, credit + (now - last) / 20); last = now;
    if (credit < 1) return;
    const d = data?.d;
    const size = Buffer.isBuffer(d) ? d.length : d instanceof ArrayBuffer ? d.byteLength : d instanceof Uint8Array ? d.byteLength : -1;
    if (size < 3 || size > 700 || !Array.isArray(data?.to)) return;
    credit -= 1;
    const members = rooms.get(room)!;
    for (const to of (data!.to as unknown[]).slice(0, MAX_IN_ROOM)) {
      if (typeof to !== 'string' || to === socket.id) continue;
      const rx = members.get(to);
      if (!rx) continue;
      if (mfnRoom && !mfnMayHear(room, rx.identity, me.identity)) continue;   // Mafia night 0 (Don mode): the team's planning goes to the team only, not to everybody in the room
      io.to(to).volatile.emit('p2p:audio', { from: socket.id, d });
    }
  });

  socket.on('p2p:leave', () => leave(io, socket.id));
  socket.on('disconnect', () => leave(io, socket.id));
}

/** Take an account out of a room (its rights there changed); its phone joins again with what it may do now. */
export function p2pEvict(io: AnyServer, room: string, identity: string): void {
  for (const [sid, m] of [...(rooms.get(room) ?? [])]) if (m.identity === identity) leave(io, sid);
}

/** For tests. */
export function _p2pRooms(): Map<string, Map<string, Member>> { return rooms; }
