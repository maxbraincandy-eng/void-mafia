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
 *   cf:mic {on}     (relayed to the room as cf:mic {room,sid,identity,on}; join's peers carry `mic` once known)
 *   cf:mask {tag}   (the 🎭 badge; relayed to the room as cf:mask {room,sid,identity,tag})
 *   cf:resetpull {why}                     → {ok}   (the phone rebuilt its pull connection: a new Cloudflare pull session, nothing pulled on it yet)
 *   cf:leave
 * cf:join may carry `cid` (a random id of the phone's page): a join from the same `cid` replaces any older membership of it
 * (the old socket of a phone that changed network is a ghost until its ping times out, and others would pull a dead track).
 * Server → one member: cf:rebuild {room, reason} (a listener found this member's published track gone at Cloudflare: rebuild the push).
 * cf:pushed {}   (the publisher's media path is up: only now are the others told to pull it; a timer announces anyway)
 * join's `published` entries also carry the publisher's sid; phones compare sids, never identities (two phones may share one).
 * Server → room: cf:peer {room,sid,identity,publish,joined}, cf:published {room,sid,identity,sessionId,trackName}, cf:left {room,sid,identity}.
 * A hidden member (an owner/admin watching unseen) is never announced and never appears in `peers`.
 *
 * THE TRANSPORT BELONGS TO THE ROOM (voiceRoomMode.ts): cf:join for a room that is not (any more) on the SFU answers
 * {ok:false, fallback:true, error:'room-p2p', mode, epoch} and the phone joins that room phone-to-phone WITH everybody else. A failure of
 * Cloudflare that the SERVER sees (create session, push) after its retries is counted as trouble of that member — a publisher's moves the
 * whole room — and the reply then already says where the room is now. Replies of cf:join / failures carry `mode` and `epoch`.
 *   cf:trouble {kind}   → {ok, mode, epoch}   a member reports trouble (stalled track, rebuilt connection…): see voiceRoomMode.noteTrouble
 *   cf:join may carry `v: 2` ("I understand voice:mode"); members without it are sent cf:rebuild when their room moves to phone-to-phone,
 *   so an older build rejoins, is told `room-p2p`, and ends up with the others.
 */
import type { Server, Socket } from 'socket.io';
import { gameVoiceRights, isPrivateRoom, voiceMode } from './routes/livekitRoutes.js';
import { getRoom } from './services/roomService.js';
import { factionVoiceRoom } from './services/voiceService.js';
import { isUnseen, isSilenced } from './lib/stealth.js';
import { cfCreateSession, cfPushTrack, cfPullTracks, cfRenegotiate, cfCloseTracks, CfSfuError, cfIsAmbiguous, type CfTracksResponse } from './services/cfSfuService.js';
import { voiceBlocked } from './services/roomLocks.js';
import { roomMode, noteTrouble, noteJoinAttempt, registerVoiceMemberSource, onRoomDemoted, makeLimiter, type RoomModeInfo } from './voiceRoomMode.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

interface Member {
  identity: string; publish: boolean; hidden: boolean; pid: string;
  pullSession: string;
  pushSession?: string; pushMid?: string;
  /** the others have been told (cf:published) to pull this member's track */
  announced?: boolean; announceTimer?: ReturnType<typeof setTimeout>; announcedAt?: number;
  /** the phone's page id (from cf:join): a newer join of the same page replaces this membership */
  cid?: string; lastRebuildAt?: number;
  /** the phone understands `voice:mode` (cf:join said `v: 2`); the others are nudged with cf:rebuild when their room moves to phone-to-phone */
  v2?: boolean;
  /** pulls and unpulls of one member run one after the other (Cloudflare: one SDP exchange at a time per session) */
  q: Promise<unknown>;
  /** `${sessionId}/${trackName}` → mid on our pull session */
  pulled: Map<string, string>;
  /** 🎭 the voice-mask preset name the member wears ('' none): only the preset, never who is behind it */
  mask?: string;
  /** the member's microphone is on (from cf:mic; undefined = never said): listeners judge a silent track only while it is on */
  micOn?: boolean;
}

const rooms = new Map<string, Map<string, Member>>();
const roomOf = new Map<string, string>();
const SAFE = /^[A-Za-z0-9_.:\-]{1,128}$/;
const MAX_IN_ROOM = 30;
/** a meetup: a few speakers and many listeners, who only pull the speakers' tracks (services/eventRoom.EVENT_LIMITS.sfuAudience + the stage) */
const MAX_IN_EVENT = 170;
const capOf = (room: string): number => (room.startsWith('evt_') ? MAX_IN_EVENT : MAX_IN_ROOM);
const TRACK = 'mic';
const MAX_SDP = 40_000;
const ANNOUNCE_AFTER_MS = 6000;
/** a listener's pull error on a track only means "gone" once the publisher has been announced this long; and one poke per member per window */
const REBUILD_AFTER_MS = 10_000;
const REBUILD_EVERY_MS = 20_000;

function isHiddenWatcher(pid: string | undefined, publish: boolean): boolean {
  return !publish && isUnseen(pid);
}
const sdpOk = (v: unknown): v is string => typeof v === 'string' && v.length > 20 && v.length <= MAX_SDP && v.startsWith('v=');
const log = (what: string, e: unknown) => console.warn(`[cfsfu] ${what}:`, e instanceof CfSfuError ? `${e.status} ${e.code ?? ''} ${e.message}` : 'failed');

/** Cloudflare says the pull session itself is gone (expired or closed), not just one track. */
const sessionGone = (e: unknown): boolean => e instanceof CfSfuError && (e.status === 404 || /session/i.test(`${e.code ?? ''} ${e.message}`));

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

/** A phone that joins again (new socket after a network change) replaces what its page had before: the old socket is a ghost until it times out. */
function evictSameClient(io: AnyServer, cid: string, exceptSid: string): void {
  for (const sid of [...roomOf.keys()]) {
    if (sid === exceptSid) continue;
    const room = roomOf.get(sid);
    const m = room ? rooms.get(room)?.get(sid) : undefined;
    if (!m || m.cid !== cid) continue;
    console.warn('[cfsfu] a membership of the same phone page was replaced by a newer join');
    leave(io, sid);
  }
}

/** The owner/admin switched stealth on or off after joining: the others hear them arrive or leave (never "hidden"). */
export function refreshCfHidden(io: AnyServer, pid: string): void {
  for (const [room, members] of rooms) {
    for (const [sid, m] of members) {
      if (m.pid !== pid) continue;
      if (m.publish && isSilenced(pid)) {   // the microphone is taken away: the published track is closed
        m.publish = false;
        if (m.pushSession && m.pushMid) void cfCloseTracks(m.pushSession, [m.pushMid]).catch(e => log('close push', e));
        for (const other of visibleOthers(members, sid)) io.to(other).emit('cf:left', { room, sid, identity: m.identity });
        m.pushSession = undefined; m.pushMid = undefined; m.announced = false;
      }
      const hidden = isHiddenWatcher(pid, m.publish);
      if (m.hidden === hidden) continue;
      m.hidden = hidden;
      for (const other of visibleOthers(members, sid)) {
        io.to(other).emit('cf:peer', { room, sid, identity: m.identity, publish: m.publish, joined: !hidden });
      }
    }
  }
}

/** Who is in a room on the SFU (for voiceRoomMode.ts: which rooms are empty, how many speak, who has trouble). */
export function cfRoomMembers(room: string): Array<{ sid: string; publish: boolean; hidden: boolean; who: string }> {
  return [...(rooms.get(room)?.entries() ?? [])].map(([sid, m]) => ({ sid, publish: m.publish, hidden: m.hidden, who: m.cid ?? m.pid }));
}
registerVoiceMemberSource('cf', { rooms: () => [...rooms.keys()], members: cfRoomMembers });

// A room that moved to phone-to-phone: members of builds that do not know `voice:mode` are told to rebuild; they rejoin, hear `room-p2p`, and follow.
onRoomDemoted((io, room) => {
  for (const [sid, m] of rooms.get(room) ?? []) if (!m.v2) io.to(sid).emit('cf:rebuild', { room, reason: 'room-p2p' });
});

/** What a phone is told when the SFU did not work for it: where the room is now (the whole room may just have been moved). */
function failReply(room: string): Record<string, unknown> {
  const m: RoomModeInfo = roomMode(room);
  return m.mode === 'cfsfu'
    ? { ok: false, error: 'sfu error', fallback: true, mode: m.mode, epoch: m.epoch }
    : { ok: false, error: 'room-p2p', fallback: true, mode: m.mode, epoch: m.epoch };
}
const troubleKindOf = (e: unknown, base: string): string => (e instanceof CfSfuError && e.timedOut ? `${base}-timeout` : `${base}-api`);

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
    const cid = typeof (data as any)?.cid === 'string' && SAFE.test((data as any).cid) ? String((data as any).cid) : undefined;
    // a meetup's voice rights belong to the account: nobody joins under another's name
    if (room.startsWith('evt_') && identity !== socket.data?.profileId) return reply({ ok: false, error: 'This room is not open.' });
    if (isPrivateRoom(room)) {
      if (opts.privateRoomFor?.(socket) !== room) return reply({ ok: false, error: 'This room is not open.' });
    } else {
      const game = gameVoiceRights(room, identity);
      if (game?.canListen === false) return reply({ ok: false, error: 'This room is not open.' });
      if (game) publish = game.canPublish;
    }
    if (isSilenced(socket.data?.profileId) || voiceBlocked(room, identity)) publish = false;   // the owner unseen, or frozen by staff: listens only
    const v2 = Number((data as any)?.v) >= 2;
    noteJoinAttempt(socket.id, room, publish, cid ?? (typeof socket.data?.profileId === 'string' ? socket.data.profileId as string : identity));   // so a phone whose join fails may still ask for the room to be moved (voice:demote); `who` = the key its membership will carry
    leave(io, socket.id);
    // the room's transport is the SERVER's decision: a room that is (now) phone-to-phone is joined that way, by everybody
    const rm = roomMode(room, { create: true });
    if (rm.mode !== 'cfsfu') return reply({ ok: false, error: 'room-p2p', fallback: true, mode: rm.mode, epoch: rm.epoch });
    if (cid) evictSameClient(io, cid, socket.id);
    if ((rooms.get(room)?.size ?? 0) >= capOf(room)) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    let pullSession: string;
    try { pullSession = await cfCreateSession(); }
    catch (e) {
      log('create session', e);
      noteTrouble(io, room, socket.id, troubleKindOf(e, 'join'), publish);   // after its retries: a publisher's failure moves the whole room
      return reply(failReply(room));
    }
    if (!socket.connected && socket.connected !== undefined) return;   // gone while we waited
    const rm2 = roomMode(room);   // the room may have been moved while Cloudflare was answering
    if (rm2.mode !== 'cfsfu') return reply({ ok: false, error: 'room-p2p', fallback: true, mode: rm2.mode, epoch: rm2.epoch });
    const members = rooms.get(room) ?? new Map<string, Member>();
    if (members.size >= capOf(room)) return reply({ ok: false, error: 'ხმოვანი ოთახი სავსეა.' });
    leave(io, socket.id);   // a second join racing this one
    if (cid) evictSameClient(io, cid, socket.id);
    const pid = typeof socket.data?.profileId === 'string' ? socket.data.profileId as string : identity;
    const hidden = isHiddenWatcher(pid, publish);
    const peers = [...members.entries()].filter(([, m]) => !m.hidden).map(([sid, m]) => ({ sid, identity: m.identity, publish: m.publish, mask: m.mask ?? '', ...(m.micOn === undefined ? {} : { mic: m.micOn }) }));
    const published = [...members.entries()].filter(([, m]) => !m.hidden && m.pushMid && m.announced).map(([sid, m]) => ({ identity: m.identity, sid, sessionId: m.pushSession!, trackName: TRACK }));
    members.set(socket.id, { identity, publish, hidden, pid, cid, v2, pullSession, pulled: new Map(), q: Promise.resolve() });
    rooms.set(room, members);
    roomOf.set(socket.id, room);
    if (!hidden) for (const other of visibleOthers(members, socket.id)) io.to(other).emit('cf:peer', { room, sid: socket.id, identity, publish, joined: true });
    reply({ ok: true, sid: socket.id, publish, hidden, peers, published, mode: rm2.mode, epoch: rm2.epoch });
  });

  /** Tell the others to pull this member's track (once). */
  const announce = () => {
    const ctx = mine();
    if (!ctx || ctx.me.announced || !ctx.me.pushMid || !ctx.me.pushSession) return;
    const { room, me, members } = ctx;
    if (me.announceTimer) clearTimeout(me.announceTimer);
    me.announced = true; me.announcedAt = Date.now();
    for (const other of visibleOthers(members, socket.id)) io.to(other).emit('cf:published', { room, sid: socket.id, identity: me.identity, sessionId: me.pushSession, trackName: TRACK });
  };
  socket.on('cf:pushed', announce);

  socket.on('cf:push', async (data: { sdp?: unknown; mid?: unknown }, cb?: (r: unknown) => void) => {
    { const at = mine(); if (at && voiceBlocked(at.room, at.me.identity)) return void (typeof cb === 'function' && cb({ ok: false, error: 'voice locked' })); }
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    const { room, me, members } = ctx;
    if (!me.publish || me.hidden) return reply({ ok: false, error: 'listen only' });
    if (me.pushSession) return reply({ ok: false, error: 'already publishing' });
    const mid = String(data?.mid ?? '');
    if (!sdpOk(data?.sdp) || !/^[A-Za-z0-9_\-]{1,16}$/.test(mid)) return reply({ ok: false, error: 'bad offer' });
    const t0 = Date.now();
    try {
      me.pushSession = '';   // claim the slot while Cloudflare answers (a double tap must not publish twice)
      let sessionId = '';
      let j!: CfTracksResponse;
      for (let tryNo = 0; ; tryNo++) {
        sessionId = await cfCreateSession();
        me.pushSession = sessionId;
        try { j = await cfPushTrack(sessionId, data.sdp as string, mid, TRACK); break; }
        catch (e) {
          // No clear answer (a timeout, a plain 500): the request may have been carried out, so it is not repeated on that session —
          // a FRESH session gets the offer once more (nothing can then be published twice).
          if (tryNo === 0 && cfIsAmbiguous(e) && Date.now() - t0 < 9000 && roomOf.get(socket.id) === room) {
            log('push (again on a fresh session)', e);
            void cfCloseTracks(sessionId, [mid]).catch(() => {});   // best effort: if the first request WAS carried out, do not leave its track behind
            continue;
          }
          throw e;
        }
      }
      me.pushMid = mid;
      if (roomOf.get(socket.id) !== room) { void cfCloseTracks(sessionId, [mid]).catch(() => {}); return reply({ ok: false, error: 'left' }); }
      me.announceTimer = setTimeout(announce, ANNOUNCE_AFTER_MS);   // normally the phone says cf:pushed first
      me.announceTimer.unref?.();
      reply({ ok: true, sessionId, trackName: TRACK, sdp: j.sessionDescription!.sdp });
    } catch (e) {
      me.pushSession = undefined; me.pushMid = undefined; me.announced = false; me.announcedAt = undefined;
      log('push', e);
      noteTrouble(io, room, socket.id, troubleKindOf(e, 'push'), true);   // a publisher that cannot publish: the room moves to phone-to-phone
      reply(failReply(room));
    }
  });

  socket.on('cf:pull', async (data: { tracks?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    const { me, members } = ctx;
    return void await (me.q = me.q.catch(() => {}).then(() => doPull(ctx, me, members, data, reply)));
  });
  const doPull = async (ctx0: { room: string }, me: Member, members: Map<string, Member>, data: { tracks?: unknown }, reply: (r: unknown) => void) => {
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
      // a listener could not get a track whose publisher has been "live" for a while: that publisher's push is probably dead at Cloudflare
      const now = Date.now();
      for (const t of rt) {
        if (!t.errorCode) continue;
        const w = want.find(x => x.trackName === t.trackName && (!t.sessionId || x.sessionId === t.sessionId)) ?? (rt.length === want.length ? want[rt.indexOf(t)] : undefined);
        const pub = w ? [...members.entries()].find(([, m]) => m.pushSession === w.sessionId) : undefined;
        if (!pub) continue;
        const [psid, pm] = pub;
        if (!pm.announced || now - (pm.announcedAt ?? now) < REBUILD_AFTER_MS || now - (pm.lastRebuildAt ?? 0) < REBUILD_EVERY_MS) continue;
        pm.lastRebuildAt = now;
        console.warn('[cfsfu] a listener could not pull a published track: asking the publisher to rebuild its push');
        io.to(psid).emit('cf:rebuild', { room: ctx0.room, reason: 'track-missing' });
        noteTrouble(io, ctx0.room, psid, 'track-missing', pm.publish && !pm.hidden);   // the publisher's push is the one in trouble
      }
      reply({ ok: true, sdp: j.sessionDescription?.sdp ?? null, requiresImmediateRenegotiation: j.requiresImmediateRenegotiation === true, tracks });
    } catch (e) {
      log('pull', e);
      if (!sessionGone(e)) noteTrouble(io, ctx0.room, socket.id, 'pull-api', me.publish && !me.hidden);   // an expired session is the normal self-heal, not trouble
      reply({ ok: false, error: 'sfu error', fallback: true, ...(sessionGone(e) ? { reset: true } : {}) });
    }
  };

  socket.on('cf:renegotiate', async (data: { sdp?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx || !sdpOk(data?.sdp)) return reply({ ok: false, error: 'bad answer' });
    try { await cfRenegotiate(ctx.me.pullSession, data!.sdp as string); reply({ ok: true }); }
    catch (e) {
      log('renegotiate', e);
      if (!sessionGone(e)) noteTrouble(io, ctx.room, socket.id, 'reneg-api', ctx.me.publish && !ctx.me.hidden);
      reply({ ok: false, error: 'sfu error', fallback: true, ...(sessionGone(e) ? { reset: true } : {}) });
    }
  });

  /** A phone reports trouble with the SFU (a track that stopped, a connection it had to rebuild…): counted per room, see voiceRoomMode.noteTrouble. */
  const troubleLimit = makeLimiter(10, 10_000);
  socket.on('cf:trouble', (data: { kind?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    if (!troubleLimit()) return reply({ ok: false, error: 'rate' });
    noteTrouble(io, ctx.room, socket.id, String(data?.kind ?? ''), ctx.me.publish && !ctx.me.hidden);
    const m = roomMode(ctx.room);
    reply({ ok: true, mode: m.mode, epoch: m.epoch });
  });

  /** The phone threw its pull connection away (failed, stalled, or Cloudflare closed the session): a fresh Cloudflare pull session for it. */
  socket.on('cf:resetpull', (data: { why?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (voiceMode() !== 'cfsfu') return reply(off);
    const ctx = mine();
    if (!ctx) return reply({ ok: false, error: 'not in a room' });
    const { room, me } = ctx;
    const why = String(data?.why ?? '').replace(/[^a-z0-9-]/gi, '').slice(0, 16) || 'unknown';
    me.q = me.q.catch(() => {}).then(async () => {
      const old = me.pullSession, mids = [...me.pulled.values()];
      try {
        const sessionId = await cfCreateSession();
        if (roomOf.get(socket.id) !== room || rooms.get(room)?.get(socket.id) !== me) return reply({ ok: false, error: 'left' });
        me.pullSession = sessionId; me.pulled.clear();
        console.warn(`[cfsfu] pull session recreated (${why})`);
        if (mids.length) void cfCloseTracks(old, mids).catch(() => {});   // best effort: the old session is usually dead already
        reply({ ok: true });
      } catch (e) {
        log('recreate pull session', e);
        noteTrouble(io, room, socket.id, 'resetpull-api', me.publish && !me.hidden);
        reply({ ok: false, error: 'sfu error', fallback: true });
      }
    });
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

  /** The microphone switched on/off (a muted track may send nothing: listeners stop judging it silent). Relayed like the mask badge. */
  socket.on('cf:mic', (data: { on?: unknown }) => {
    const ctx = mine();
    if (!ctx) return;
    const on = data?.on === true;
    ctx.me.micOn = on;
    if (!ctx.me.hidden) for (const other of visibleOthers(ctx.members, socket.id)) io.to(other).emit('cf:mic', { room: ctx.room, sid: socket.id, identity: ctx.me.identity, on });
  });

  socket.on('cf:leave', () => leave(io, socket.id));
  socket.on('disconnect', () => leave(io, socket.id));
}

/** Take an account out of a room (its rights there changed); its phone joins again with what it may do now. */
export function cfEvict(io: AnyServer, room: string, identity: string): void {
  for (const [sid, m] of [...(rooms.get(room) ?? [])]) if (m.identity === identity) leave(io, sid);
}

/** For tests. */
export function _cfRooms(): Map<string, Map<string, Member>> { return rooms; }
