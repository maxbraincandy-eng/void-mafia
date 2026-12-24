/**
 * A meetup's camera. The voice stays where it is (cfSfuVoice / p2pVoice): the picture has lines of its own, so turning a camera on never
 * moves or drops the sound.
 *
 *   sfu  (Cloudflare configured): the speaker pushes ONE video track, each viewer pulls it — the speaker's phone uploads once.
 *   p2p  (no SFU): the speaker's phone sends a copy to each viewer, so at most EVENT_LIMITS.p2pVideoViewers may watch.
 *
 * Who may publish is eventRoom.setCamera's answer, asked here on every push and every handshake; a viewer can only pull or answer.
 */
import type { Socket } from 'socket.io';
import { getLiveRoom, mayUseCamera, EVENT_LIMITS, type LiveRoom } from './services/eventRoom.js';
import { cfCreateSession, cfPushTrack, cfPullTracks, cfRenegotiate, cfCloseTracks, type CfTracksResponse } from './services/cfSfuService.js';

type AnySocket = Pick<Socket, 'id' | 'on'> & { data: any };
interface Cam { socketId: string; ready: boolean; sessionId?: string; mid?: string; viewers: Set<string> }

/** event → publisher's account → their camera */
const cams = new Map<string, Map<string, Cam>>();
/** socket → pull sessions made for it (only these may be answered), with what was pulled */
const pulls = new Map<string, Map<string, string>>();

const sdpOk = (v: unknown): v is string => typeof v === 'string' && v.length > 20 && v.length <= 40_000 && v.startsWith('v=');
const fail = (e: unknown): string => { console.warn('[event video]', (e as Error)?.message ?? 'failed'); return 'ვიდეო ვერ ჩაირთო.'; };

export function camsOf(eventId: string): Array<{ userId: string; ready: boolean }> {
  return [...(cams.get(eventId)?.entries() ?? [])].map(([userId, c]) => ({ userId, ready: c.ready }));
}
export function closeCam(eventId: string, userId: string): void {
  const c = cams.get(eventId)?.get(userId);
  if (!c) return;
  cams.get(eventId)!.delete(userId);
  if (c.sessionId && c.mid) void cfCloseTracks(c.sessionId, [c.mid]).catch(() => { /* dies with the phone's connection anyway */ });
}
export function closeCams(eventId: string): void { for (const u of [...(cams.get(eventId)?.keys() ?? [])]) closeCam(eventId, u); cams.delete(eventId); }
export function dropViewer(eventId: string, userId: string): void { for (const c of cams.get(eventId)?.values() ?? []) c.viewers.delete(userId); }
/** After a rule changed: cameras of people who may not have one any more are closed. */
export function pruneCams(r: LiveRoom): void {
  for (const [userId] of [...(cams.get(r.id)?.entries() ?? [])]) if (!mayUseCamera(r, userId) || !r.members.get(userId)?.camOn) closeCam(r.id, userId);
}
export function _resetEventVideo(): void { cams.clear(); pulls.clear(); }

export interface VideoCtx {
  ok: (data: unknown) => unknown;
  err: (message: string) => unknown;
  videoMode: () => 'sfu' | 'p2p';
  /** tell the room that a camera came or went */
  changed: (eventId: string) => void;
  /** send to every connection of an account that is in the event */
  toUser: (eventId: string, userId: string, event: string, payload: unknown) => void;
}

export function registerEventVideo(socket: AnySocket, ctx: VideoCtx): void {
  const me = () => String(socket.data?.profileId ?? '');
  /** the live room this connection is in, when the payload names the same one */
  const here = (id: unknown): LiveRoom | null => {
    const r = socket.data?.eventId && socket.data.eventId === id ? getLiveRoom(String(id)) : null;
    return r && r.members.has(me()) ? r : null;
  };
  const on = (event: string, fn: (data: any, r: LiveRoom) => Promise<unknown> | unknown) => {
    socket.on(event, async (data: any, cb: any) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      try {
        const r = here(data?.id);
        if (!r) return reply(ctx.err('ოთახში არ ხარ.'));
        reply(ctx.ok((await fn(data, r)) ?? null));
      } catch (e: any) { reply(ctx.err(e?.message?.startsWith('!') ? e.message.slice(1) : fail(e))); }
    });
  };
  const publisher = (r: LiveRoom): void => {
    if (!mayUseCamera(r, me()) || !r.members.get(me())!.camOn) throw new Error('!კამერას მხოლოდ სპიკერი ან მისი მოწვეული სტუმარი რთავს.');
  };

  // p2p: the camera is announced as soon as it is on; viewers then ask for it one by one.
  on('ev:cam_ready', (_d, r) => {
    publisher(r);
    if (ctx.videoMode() !== 'p2p') return;
    const m = cams.get(r.id) ?? new Map<string, Cam>();
    m.set(me(), { socketId: socket.id, ready: true, viewers: new Set() });
    cams.set(r.id, m);
    ctx.changed(r.id);
  });
  on('ev:cam_signal', (d, r) => {
    if (ctx.videoMode() !== 'p2p') throw new Error('!არა.');
    const to = String(d?.to ?? '');
    if (!r.members.has(to)) throw new Error('!არ არის.');
    const mine = cams.get(r.id)?.get(me()), theirs = cams.get(r.id)?.get(to);
    // publisher ↔ viewer only; a viewer's «want» takes one of the few places
    if (theirs && d?.data?.t === 'want') {
      if (!theirs.viewers.has(me()) && theirs.viewers.size >= EVENT_LIMITS.p2pVideoViewers) throw new Error('!ვიდეოს ყურების ადგილები შეივსო — ხმა გესმის.');
      theirs.viewers.add(me());
    } else if (!(mine && mine.viewers.has(to)) && !(theirs && theirs.viewers.has(me()))) throw new Error('!არა.');
    ctx.toUser(r.id, to, 'ev:cam_signal', { id: r.id, from: me(), data: d.data });
  });

  on('ev:cam_push', async (d, r) => {
    publisher(r);
    if (ctx.videoMode() !== 'sfu') throw new Error('!არა.');
    if (!sdpOk(d?.sdp) || !/^[A-Za-z0-9_-]{1,16}$/.test(String(d?.mid ?? ''))) throw new Error('!bad offer');
    const uid = me();
    closeCam(r.id, uid);
    const sessionId = await cfCreateSession();
    const j: CfTracksResponse = await cfPushTrack(sessionId, d.sdp, String(d.mid), 'cam');
    // the right may have been taken away while Cloudflare answered
    if (!getLiveRoom(r.id)?.members.get(uid)?.camOn) { void cfCloseTracks(sessionId, [String(d.mid)]).catch(() => {}); throw new Error('!კამერა გამოირთო.'); }
    const m = cams.get(r.id) ?? new Map<string, Cam>();
    m.set(uid, { socketId: socket.id, ready: false, sessionId, mid: String(d.mid), viewers: new Set() });
    cams.set(r.id, m);
    return { sdp: j.sessionDescription!.sdp };
  });
  /** the phone's picture is really flowing: now the others may pull it */
  on('ev:cam_pushed', (_d, r) => { const c = cams.get(r.id)?.get(me()); if (c && !c.ready) { c.ready = true; ctx.changed(r.id); } });

  on('ev:cam_pull', async (d, r) => {
    const c = cams.get(r.id)?.get(String(d?.userId ?? ''));
    if (ctx.videoMode() !== 'sfu' || !c?.ready || !c.sessionId) throw new Error('!ვიდეო არ არის.');
    const sessionId = await cfCreateSession();
    const j = await cfPullTracks(sessionId, [{ sessionId: c.sessionId, trackName: 'cam' }]);
    if (!j.sessionDescription?.sdp || j.tracks?.[0]?.errorCode) throw new Error('!ვიდეო ჯერ არ არის.');
    const mine = pulls.get(socket.id) ?? new Map<string, string>();
    mine.set(sessionId, String(j.tracks?.[0]?.mid ?? ''));
    if (mine.size > 6) mine.delete(mine.keys().next().value!);
    pulls.set(socket.id, mine);
    return { sessionId, sdp: j.sessionDescription.sdp };
  });
  on('ev:cam_answer', async (d) => {
    const sessionId = String(d?.sessionId ?? '');
    if (!pulls.get(socket.id)?.has(sessionId) || !sdpOk(d?.sdp)) throw new Error('!bad answer');
    await cfRenegotiate(sessionId, d.sdp);
  });
  socket.on('disconnect', () => { pulls.delete(socket.id); });
}
