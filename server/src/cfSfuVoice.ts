/**
 * Voice through Cloudflare's Realtime SFU: every phone sends ONE audio track up and pulls the others' tracks down, instead
 * of the p2p mesh where each phone encodes and decodes N-1 streams (that overheats phones in a big room).
 *
 * This file is the proxy and the bookkeeping. The Cloudflare app secret stays on the server (services/cfSfuService.ts);
 * the phones send their SDP here and we forward it. No audio passes through this server.
 *
 * It is only registered to answer when voiceMode() === 'cfsfu' (VOICE_MODE=cfsfu and CF_SFU_APP_ID / CF_SFU_APP_SECRET
 * set); otherwise every event answers `{ ok:false, fallback:true }` and the phones use p2p (p2pVoice.ts) as before.
 * The rules of who may speak/listen are the same as p2pVoice.ts (gameVoiceRights, private rooms, member cap, stealth).
 *
 * Events (client → server, all with an ack):
 *   cf:join {room, identity, publish}      → {ok, sid, publish, hidden, peers:[{sid,identity,publish}], published:[{identity,sessionId,trackName}]}
 *   cf:push {sdp, mid}                     → {ok, sessionId, trackName, sdp}   (publishers only: SDP offer in, answer out)
 *   cf:pull {tracks:[{sessionId,trackName}]} → {ok, sdp|null, requiresImmediateRenegotiation, tracks:[{mid,sessionId,trackName,errorCode?}]}
 *   cf:renegotiate {sdp}                   → {ok}   (the phone's answer to the SFU's offer from cf:pull)
 *   cf:unpull {tracks:[{sessionId,trackName}]} → {ok}
 *   cf:mask {tag}   (the 🎭 badge; relayed to the room as cf:mask {room,sid,identity,tag})
 *   cf:leave
 * cf:pushed {}   (the publisher's media path is up: only now are the others told to pull it; a timer announces anyway)
 * join's `published` entries also carry the publisher's sid; phones compare sids, never identities (two phones may share one).
 * Server → room: cf:peer {room,sid,identity,publish,joined}, cf:published {room,sid,identity,sessionId,trackName}, cf:left {room,sid,identity}.
 * A hidden member (an owner/admin watching unseen) is never announced and never appears in `peers`.
 */
import type { Server, Socket } from 'socket.io';
import { gameVoiceRights, isPrivateRoom, voiceMode } from './routes/livekitRoutes.js';
import { getRoom } from './services/roomService.js';
import { factionVoiceRoom } from './services/voiceService.js';
import { isInvisible, isWatchHidden } from './lib/stealth.js';
import { cfCreateSession, cfPushTrack, cfPullTracks, cfRenegotiate, cfCloseTracks, CfSfuError } from './services/cfSfuService.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

interface Member {
  identity: string; publish: boolean; hidden: boolean; pid: string;
  pullSession: string;
  pushSession?: string; pushMid?: string;
  /** the others have been told (cf:published) to pull this member's track */
  announced?: boolean; announceTimer?: ReturnType<typeof setTimeout>;
  /** pulls and unpulls of one member run one after the other (Cloudflare: one SDP exchange at a time per session) */
  q: Promise<unknown>;
  /** `${sessionId}/${trackName}` → mid on our pull session */
  pulled: Map<string, string>;
  /** 🎭 the voice-mask preset name the member wears ('' none): only the preset, never who is behind it */
  mask?: string;
}

const rooms = new Map<string, Map<string, Member>>();
const roomOf = new Map<string, string>();
const SAFE = /^[A-Za-z0-9_.:\-]{1,128}$/;
const MAX_IN_ROOM = 30;
const TRACK = 'mic';
const MAX_SDP = 40_000;
const ANNOUNCE_AFTER_MS = 6000;

function isHiddenWatcher(pid: string | undefined, publish: boolean): boolean {
  return !publish && !!pid && (isInvisible(pid) || isWatchHidden(pid));
}
const sdpOk = (v: unknown): v is string => typeof v === 'string' && v.length > 20 && v.length <= MAX_SDP && v.startsWith('v=');
const log = (what: string, e: unknown) => console.warn(`[cfsfu] ${what}:`, e instanceof CfSfuError ? `${e.status} ${e.code ?? ''} ${e.message}` : 'failed');

function visibleOthers(members: Map<string, Member>, except: string): string[] {
  return [...members.entries()].filter(([sid, m]) => sid !== except && !m.hidden).map(([sid]) => sid);
}

function leave(io: AnyServer, sid: string): void {
  const room = roomOf.get(sid);
  if (!room) return;
  roomOf.delete(sid);
  const members = rooms.get(room);
  const me = members?.get(sid);
  if (!members || !me) return;
  members.delete(sid);
  if (me.announceTimer) clearTimeout(me.announceTimer);
  if (members.size === 0) rooms.delete(room);
  // best effort: free the tracks at Cloudflare (the sessions die with the phone's connection anyway)
  if (me.pushSession && me.pushMid) void cfCloseTracks(me.pushSession, [me.pushMid]).catch(e => log('close push', e));
  if (me.pulled.size) void cfCloseTracks(me.pullSession, [...me.pulled.values()]).catch(e => log('close pull', e));
  if (!me.hidden) for (const other of members.keys()) {
    io.to(other).emit('cf:peer', { room, sid, identity: me.identity, joined: false });
    if (me.pushSession && me.announced) io.to(other).emit('cf:left', { room, sid, identity: me.identity });
  }
}

/** The owner/admin switched stealth on or off after joining: the others hear them arrive or leave (never "hidden"). */
export function refreshCfHidden(io: AnyServer, pid: string): void {
  for (const [room, members] of rooms) {
    for (const [sid, m] of members) {
      if (m.pid !== pid) continue;
      const hidden = isHiddenWatcher(pid, m.publish);
      if (m.hidden === hidden) continue;
      m.hidden = hidden;
      for (const other of visibleOthers(members, sid)) {
        io.to(other).emit('cf:peer', { room, sid, identity: m.identity, publish: m.publish, joined: !hidden });
      }
    }
  }
}

export interface CfOptions { privateRoomFor?: (socket: AnySocket) => string | null }
function factionRoomOf(socket: AnySocket): string | null {
  const roomId = socket.data?.roomId as string | undefined, playerId = socket.data?.playerId as string | undefined;
  const room = roomId ? getRoom(roomId) : undefined;
  return room && playerId ? factionVoiceRoom(room, playerId) : null;
}

export function registerCfSfuVoice(io: AnyServer, socket: AnySocket, opts: CfOptions = { privateRoomFor: factionRoomOf }): void {
  const off = { ok: false, error: 'sfu off', fallback: true };
  const mine = () => { const room = roomOf.get(socket.id); const me = room ? rooms.get(room)?.get(socket.id) : undefined; return room && me ? { room, me, members: rooms.get(room)! } : null; };

  socket.on('cf:join', async (data: { room?: unknown; identity?: unknown; publish?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const room = String(data?.room ?? ''), identity = String(data?.identity ?? '');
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
    if ((rooms.get(room)?.size ?? 0) >= MAX_IN_ROOM) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    let pullSession: string;
    try { pullSession = await cfCreateSession(); }
    catch (e) { log('create session', e); return reply({ ok: false, error: 'sfu error', fallback: true }); }
    if (!socket.connected && socket.connected !== undefined) return;   // gone while we waited
    const members = rooms.get(room) ?? new Map<string, Member>();
    if (members.size >= MAX_IN_ROOM) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    leave(io, socket.id);   // a second join racing this one
    const pid = typeof socket.data?.profileId === 'string' ? socket.data.profileId as string : identity;
    const hidden = isHiddenWatcher(pid, publish);
    const peers = [...members.entries()].filter(([, m]) => !m.hidden).map(([sid, m]) => ({ sid, identity: m.identity, publish: m.publish, mask: m.mask ?? '' }));
    const published = [...members.entries()].filter(([, m]) => !m.hidden && m.pushMid && m.announced).map(([sid, m]) => ({ identity: m.identity, sid, sessionId: m.pushSession!, trackName: TRACK }));
    members.set(socket.id, { identity, publish, hidden, pid, pullSession, pulled: new Map(), q: Promise.resolve() });
    rooms.set(room, members);
    roomOf.set(socket.id, room);
    if (!hidden) for (const other of visibleOthers(members, socket.id)) io.to(other).emit('cf:peer', { room, sid: socket.id, identity, publish, joined: true });
    reply({ ok: true, sid: socket.id, publish, hidden, peers, published });
  });

  /** Tell the others to pull this member's track (once). */
  const announce = () => {
    const ctx = mine();
    if (!ctx || ctx.me.announced || !ctx.me.pushMid || !ctx.me.pushSession) return;
    const { room, me, members } = ctx;
    if (me.announceTimer) clearTimeout(me.announceTimer);
    me.announced = true;
    for (const other of visibleOthers(members, socket.id)) io.to(other).emit('cf:published', { room, sid: socket.id, identity: me.identity, sessionId: me.pushSession, trackName: TRACK });
  };
  socket.on('cf:pushed', announce);

  socket.on('cf:push', async (data: { sdp?: unknown; mid?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    const { room, me, members } = ctx;
    if (!me.publish || me.hidden) return reply({ ok: false, error: 'listen only' });
    if (me.pushSession) return reply({ ok: false, error: 'already publishing' });
    const mid = String(data?.mid ?? '');
    if (!sdpOk(data?.sdp) || !/^[A-Za-z0-9_\-]{1,16}$/.test(mid)) return reply({ ok: false, error: 'bad offer' });
    try {
      me.pushSession = '';   // claim the slot while Cloudflare answers (a double tap must not publish twice)
      const sessionId = await cfCreateSession();
      me.pushSession = sessionId;
      const j = await cfPushTrack(sessionId, data.sdp as string, mid, TRACK);
      me.pushMid = mid;
      if (roomOf.get(socket.id) !== room) { void cfCloseTracks(sessionId, [mid]).catch(() => {}); return reply({ ok: false, error: 'left' }); }
      me.announceTimer = setTimeout(announce, ANNOUNCE_AFTER_MS);   // normally the phone says cf:pushed first
      me.announceTimer.unref?.();
      reply({ ok: true, sessionId, trackName: TRACK, sdp: j.sessionDescription!.sdp });
    } catch (e) {
      me.pushSession = undefined; me.pushMid = undefined; me.announced = false;
      log('push', e);
      reply({ ok: false, error: 'sfu error', fallback: true });
    }
  });

  socket.on('cf:pull', async (data: { tracks?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    const { me, members } = ctx;
    return void await (me.q = me.q.catch(() => {}).then(() => doPull(me, members, data, reply)));
  });
  const doPull = async (me: Member, members: Map<string, Member>, data: { tracks?: unknown }, reply: (r: unknown) => void) => {
    // only what is really published in this room right now (and not our own, and not a hidden member's)
    const live = new Set([...members.entries()].filter(([sid, m]) => sid !== socket.id && !m.hidden && m.pushSession && m.pushMid).map(([, m]) => `${m.pushSession}/${TRACK}`));
    const want = (Array.isArray(data?.tracks) ? data!.tracks as any[] : []).slice(0, MAX_IN_ROOM)
      .map(t => ({ sessionId: String(t?.sessionId ?? ''), trackName: String(t?.trackName ?? '') }))
      .filter(t => live.has(`${t.sessionId}/${t.trackName}`) && !me.pulled.has(`${t.sessionId}/${t.trackName}`));
    if (!want.length) return reply({ ok: true, sdp: null, requiresImmediateRenegotiation: false, tracks: [] });
    try {
      const j = await cfPullTracks(me.pullSession, want);
      const rt = j.tracks ?? [];
      const bad = rt.filter(t => t.errorCode).map(t => t.errorCode).join(',');
      console.warn(`[cfsfu] pull: asked ${want.length}, got ${rt.length} track(s), sdp ${j.sessionDescription?.sdp ? 'yes' : 'no'}, immediate ${j.requiresImmediateRenegotiation === true}${bad ? ', errors ' + bad : ''}`);
      const tracks = rt.map((t, i) => {
        // every track is called "mic": match on the publisher's session id, else on position
        const w = (t.sessionId ? want.find(x => x.sessionId === t.sessionId && x.trackName === t.trackName) : undefined) ?? (rt.length === want.length ? want[i] : want.find(x => x.trackName === t.trackName));
        if (w && t.mid && !t.errorCode) me.pulled.set(`${w.sessionId}/${w.trackName}`, t.mid);
        return { mid: t.mid ?? null, sessionId: w?.sessionId ?? t.sessionId ?? null, trackName: t.trackName ?? w?.trackName ?? null, ...(t.errorCode ? { errorCode: t.errorCode } : {}) };
      });
      reply({ ok: true, sdp: j.sessionDescription?.sdp ?? null, requiresImmediateRenegotiation: j.requiresImmediateRenegotiation === true, tracks });
    } catch (e) { log('pull', e); reply({ ok: false, error: 'sfu error', fallback: true }); }
  };

  socket.on('cf:renegotiate', async (data: { sdp?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx || !sdpOk(data?.sdp)) return reply({ ok: false, error: 'bad answer' });
    try { await cfRenegotiate(ctx.me.pullSession, data!.sdp as string); reply({ ok: true }); }
    catch (e) { log('renegotiate', e); reply({ ok: false, error: 'sfu error', fallback: true }); }
  });

  socket.on('cf:unpull', async (data: { tracks?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const ctx = mine();
    if (!ctx) return reply({ ok: true });
    ctx.me.q = ctx.me.q.catch(() => {}).then(async () => {
    const mids: string[] = [];
    for (const t of (Array.isArray(data?.tracks) ? data!.tracks as any[] : []).slice(0, MAX_IN_ROOM)) {
      const key = `${String(t?.sessionId ?? '')}/${String(t?.trackName ?? '')}`;
      const mid = ctx.me.pulled.get(key);
      if (mid) { mids.push(mid); ctx.me.pulled.delete(key); }
    }
    try { await cfCloseTracks(ctx.me.pullSession, mids); } catch (e) { log('unpull', e); }
    });
    reply({ ok: true });
  });

  /** The voice-mask badge: told to the others in the room (a hidden member tells nobody). */
  socket.on('cf:mask', (data: { tag?: unknown }) => {
    const ctx = mine();
    if (!ctx) return;
    const tag = typeof data?.tag === 'string' ? data.tag.slice(0, 24) : '';
    ctx.me.mask = tag;
    if (!ctx.me.hidden) for (const other of visibleOthers(ctx.members, socket.id)) io.to(other).emit('cf:mask', { room: ctx.room, sid: socket.id, identity: ctx.me.identity, tag });
  });

  socket.on('cf:leave', () => leave(io, socket.id));
  socket.on('disconnect', () => leave(io, socket.id));
}

/** For tests. */
export function _cfRooms(): Map<string, Map<string, Member>> { return rooms; }
