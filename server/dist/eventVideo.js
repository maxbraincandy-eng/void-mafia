import { getLiveRoom, mayUseCamera, EVENT_LIMITS } from './services/eventRoom.js';
import { cfCreateSession, cfPushTrack, cfPullTracks, cfRenegotiate, cfCloseTracks } from './services/cfSfuService.js';
/** event → publisher's account → their camera */
const cams = new Map();
/** socket → pull sessions made for it (only these may be answered), with what was pulled */
const pulls = new Map();
const sdpOk = (v) => typeof v === 'string' && v.length > 20 && v.length <= 40000 && v.startsWith('v=');
const fail = (e) => { console.warn('[event video]', e?.message ?? 'failed'); return 'ვიდეო ვერ ჩაირთო.'; };
export function camsOf(eventId) {
    return [...(cams.get(eventId)?.entries() ?? [])].map(([userId, c]) => ({ userId, ready: c.ready }));
}
export function closeCam(eventId, userId) {
    const c = cams.get(eventId)?.get(userId);
    if (!c)
        return;
    cams.get(eventId).delete(userId);
    if (c.sessionId && c.mid)
        void cfCloseTracks(c.sessionId, [c.mid]).catch(() => { });
}
export function closeCams(eventId) { for (const u of [...(cams.get(eventId)?.keys() ?? [])])
    closeCam(eventId, u); cams.delete(eventId); }
export function dropViewer(eventId, userId) { for (const c of cams.get(eventId)?.values() ?? [])
    c.viewers.delete(userId); }
/** After a rule changed: cameras of people who may not have one any more are closed. */
export function pruneCams(r) {
    for (const [userId] of [...(cams.get(r.id)?.entries() ?? [])])
        if (!mayUseCamera(r, userId) || !r.members.get(userId)?.camOn)
            closeCam(r.id, userId);
}
export function _resetEventVideo() { cams.clear(); pulls.clear(); }
export function registerEventVideo(socket, ctx) {
    const me = () => String(socket.data?.profileId ?? '');
    /** the live room this connection is in, when the payload names the same one */
    const here = (id) => {
        const r = socket.data?.eventId && socket.data.eventId === id ? getLiveRoom(String(id)) : null;
        return r && r.members.has(me()) ? r : null;
    };
    const on = (event, fn) => {
        socket.on(event, async (data, cb) => {
            const reply = typeof cb === 'function' ? cb : () => { };
            try {
                const r = here(data?.id);
                if (!r)
                    return reply(ctx.err('ოთახში არ ხარ.'));
                reply(ctx.ok((await fn(data, r)) ?? null));
            }
            catch (e) {
                reply(ctx.err(e?.message?.startsWith('!') ? e.message.slice(1) : fail(e)));
            }
        });
    };
    const publisher = (r) => {
        if (!mayUseCamera(r, me()) || !r.members.get(me()).camOn)
            throw new Error('!კამერას მხოლოდ სპიკერი ან მისი მოწვეული სტუმარი რთავს.');
    };
    // p2p: the camera is announced as soon as it is on; viewers then ask for it one by one.
    on('ev:cam_ready', (_d, r) => {
        publisher(r);
        if (ctx.videoMode() !== 'p2p')
            return;
        const m = cams.get(r.id) ?? new Map();
        m.set(me(), { socketId: socket.id, ready: true, viewers: new Set() });
        cams.set(r.id, m);
        ctx.changed(r.id);
    });
    on('ev:cam_signal', (d, r) => {
        if (ctx.videoMode() !== 'p2p')
            throw new Error('!არა.');
        const to = String(d?.to ?? '');
        if (!r.members.has(to))
            throw new Error('!არ არის.');
        const mine = cams.get(r.id)?.get(me()), theirs = cams.get(r.id)?.get(to);
        // publisher ↔ viewer only; a viewer's «want» takes one of the few places
        if (theirs && d?.data?.t === 'want') {
            if (!theirs.viewers.has(me()) && theirs.viewers.size >= EVENT_LIMITS.p2pVideoViewers)
                throw new Error('!ვიდეოს ყურების ადგილები შეივსო — ხმა გესმის.');
            theirs.viewers.add(me());
        }
        else if (!(mine && mine.viewers.has(to)) && !(theirs && theirs.viewers.has(me())))
            throw new Error('!არა.');
        ctx.toUser(r.id, to, 'ev:cam_signal', { id: r.id, from: me(), data: d.data });
    });
    on('ev:cam_push', async (d, r) => {
        publisher(r);
        if (ctx.videoMode() !== 'sfu')
            throw new Error('!არა.');
        if (!sdpOk(d?.sdp) || !/^[A-Za-z0-9_-]{1,16}$/.test(String(d?.mid ?? '')))
            throw new Error('!bad offer');
        const uid = me();
        closeCam(r.id, uid);
        const sessionId = await cfCreateSession();
        const j = await cfPushTrack(sessionId, d.sdp, String(d.mid), 'cam');
        // the right may have been taken away while Cloudflare answered
        if (!getLiveRoom(r.id)?.members.get(uid)?.camOn) {
            void cfCloseTracks(sessionId, [String(d.mid)]).catch(() => { });
            throw new Error('!კამერა გამოირთო.');
        }
        const m = cams.get(r.id) ?? new Map();
        m.set(uid, { socketId: socket.id, ready: false, sessionId, mid: String(d.mid), viewers: new Set() });
        cams.set(r.id, m);
        return { sdp: j.sessionDescription.sdp };
    });
    /** the phone's picture is really flowing: now the others may pull it */
    on('ev:cam_pushed', (_d, r) => { const c = cams.get(r.id)?.get(me()); if (c && !c.ready) {
        c.ready = true;
        ctx.changed(r.id);
    } });
    on('ev:cam_pull', async (d, r) => {
        const c = cams.get(r.id)?.get(String(d?.userId ?? ''));
        if (ctx.videoMode() !== 'sfu' || !c?.ready || !c.sessionId)
            throw new Error('!ვიდეო არ არის.');
        const sessionId = await cfCreateSession();
        const j = await cfPullTracks(sessionId, [{ sessionId: c.sessionId, trackName: 'cam' }]);
        if (!j.sessionDescription?.sdp || j.tracks?.[0]?.errorCode)
            throw new Error('!ვიდეო ჯერ არ არის.');
        const mine = pulls.get(socket.id) ?? new Map();
        mine.set(sessionId, String(j.tracks?.[0]?.mid ?? ''));
        if (mine.size > 6)
            mine.delete(mine.keys().next().value);
        pulls.set(socket.id, mine);
        return { sessionId, sdp: j.sessionDescription.sdp };
    });
    on('ev:cam_answer', async (d) => {
        const sessionId = String(d?.sessionId ?? '');
        if (!pulls.get(socket.id)?.has(sessionId) || !sdpOk(d?.sdp))
            throw new Error('!bad answer');
        await cfRenegotiate(sessionId, d.sdp);
    });
    socket.on('disconnect', () => { pulls.delete(socket.id); });
}
//# sourceMappingURL=eventVideo.js.map