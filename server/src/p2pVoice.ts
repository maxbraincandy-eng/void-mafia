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
import { getRoom } from './services/roomService.js';
import { factionVoiceRoom } from './services/voiceService.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

interface Member { identity: string; publish: boolean }

/** room → socket id → who is there. A socket is in one voice room at a time. */
const rooms = new Map<string, Map<string, Member>>();
const roomOf = new Map<string, string>();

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
  socket.on('p2p:join', (data: { room?: unknown; identity?: unknown; publish?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const room = String(data?.room ?? '');
    const identity = String(data?.identity ?? '');
    if (!SAFE.test(room) || !SAFE.test(identity)) return reply({ ok: false, error: 'bad room' });
    let publish = data?.publish !== false;
    if (isPrivateRoom(room)) {
      if (opts.privateRoomFor?.(socket) !== room) return reply({ ok: false, error: 'This room is not open.' });
    } else {
      const game = gameVoiceRights(room, identity);
      if (game?.canListen === false) return reply({ ok: false, error: 'This room is not open.' });
      if (game) publish = game.canPublish;
    }
    leave(io, socket.id);
    const members = rooms.get(room) ?? new Map<string, Member>();
    if (members.size >= MAX_IN_ROOM) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    const peers = [...members.entries()].map(([sid, m]) => ({ sid, identity: m.identity, publish: m.publish }));
    members.set(socket.id, { identity, publish });
    rooms.set(room, members);
    roomOf.set(socket.id, room);
    for (const other of members.keys()) if (other !== socket.id) io.to(other).emit('p2p:peer', { room, sid: socket.id, identity, publish, joined: true });
    reply({ ok: true, sid: socket.id, publish, peers });
  });

  /** A handshake message (offer, answer, a network candidate) to another phone in the same room. */
  socket.on('p2p:signal', (data: { to?: unknown; data?: unknown }) => {
    const to = String(data?.to ?? '');
    const room = roomOf.get(socket.id);
    if (!room || roomOf.get(to) !== room) return;
    io.to(to).emit('p2p:signal', { from: socket.id, data: data?.data });
  });

  socket.on('p2p:leave', () => leave(io, socket.id));
  socket.on('disconnect', () => leave(io, socket.id));
}

/** For tests. */
export function _p2pRooms(): Map<string, Map<string, Member>> { return rooms; }
