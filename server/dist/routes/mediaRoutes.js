import { Router } from 'express';
import { sql } from '../db.js';
import { decodeMedia, mediaVersion, postImages } from '../lib/mediaUrl.js';
/**
 * GET /api/media/post/:id/:slot?v=…   a public post's picture (slot i0…i5) or recording (slot a)
 * GET /api/media/story/:id?v=…        a story's picture
 *
 * What the feed used to carry inside its answer, as the thing itself: with the right type, kept by the browser for good
 * (the fingerprint is part of the address), and — for a recording — answering a range, which iPhones insist on before
 * they will play a sound at all. Only what the feed shows anyone is served: a public post that is not hidden or
 * deleted, and a story that has not expired. Nothing in a picture can run (type is fixed, nosniff, a sandboxing policy).
 */
const MAX_ENTRIES = 200;
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_ONE = 2 * 1024 * 1024;
const cache = new Map();
let cacheBytes = 0;
const cacheGet = (k) => { const h = cache.get(k); if (h) {
    cache.delete(k);
    cache.set(k, h);
} return h; };
function cacheSet(k, v) {
    if (v.bytes.length > MAX_ONE)
        return;
    const before = cache.get(k);
    if (before)
        cacheBytes -= before.bytes.length;
    cache.set(k, v);
    cacheBytes += v.bytes.length;
    while (cache.size > MAX_ENTRIES || cacheBytes > MAX_BYTES) {
        const o = cache.keys().next().value;
        if (o === undefined)
            break;
        cacheBytes -= cache.get(o).bytes.length;
        cache.delete(o);
    }
}
const db = {
    async post(id) { const [r] = await sql `SELECT image_url, image_urls, audio_url, visibility, hidden, deleted_at FROM community_posts WHERE id = ${id}`; return r ?? null; },
    async event(id, slot) { const { eventMedia } = await import('../services/eventService.js'); return eventMedia(id, slot); },
    async story(id) { const [r] = await sql `SELECT image_url, expires_at FROM community_stories WHERE id = ${id}`; return r ? { image_url: r.image_url, expires_at: Number(r.expires_at) } : null; },
};
export function createMediaRouter(source = db) {
    const router = Router();
    const send = (req, res, img, keep) => {
        res.setHeader('Content-Type', img.type);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', keep ? 'public, max-age=31536000, immutable' : 'public, max-age=60');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
        if (range && (range[1] || range[2])) {
            const size = img.bytes.length;
            let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
            let end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
            if (start >= size || start > end) {
                res.status(416).setHeader('Content-Range', `bytes */${size}`);
                res.end();
                return;
            }
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
            res.setHeader('Content-Length', String(end - start + 1));
            res.end(img.bytes.subarray(start, end + 1));
            return;
        }
        res.setHeader('Content-Length', String(img.bytes.length));
        res.end(img.bytes);
    };
    const serve = async (req, res, key, load) => {
        try {
            const asked = typeof req.query.v === 'string' ? req.query.v : '';
            if (asked) {
                const hit = cacheGet(`${key}:${asked}`);
                if (hit) {
                    send(req, res, hit, true);
                    return;
                }
            }
            const stored = await load();
            const img = decodeMedia(stored);
            if (!stored || !img) {
                res.status(404).end();
                return;
            }
            const current = mediaVersion(stored);
            cacheSet(`${key}:${current}`, img);
            send(req, res, img, asked === current);
        }
        catch (e) {
            console.error('[media]', e?.message);
            res.status(500).end();
        }
    };
    router.get('/post/:id/:slot', async (req, res) => {
        const id = String(req.params.id ?? ''), slot = String(req.params.slot ?? '');
        if (!id || id.length > 80 || !/^(a|i[0-5])$/.test(slot)) {
            res.status(404).end();
            return;
        }
        await serve(req, res, `p:${id}:${slot}`, async () => {
            const p = await source.post(id);
            if (!p || p.hidden || p.deleted_at || (p.visibility ?? 'public') !== 'public')
                return null;
            if (slot === 'a')
                return p.audio_url;
            return postImages(p.image_urls, p.image_url)[Number(slot.slice(1))] ?? null;
        });
    });
    router.get('/story/:id', async (req, res) => {
        const id = String(req.params.id ?? '');
        if (!id || id.length > 80) {
            res.status(404).end();
            return;
        }
        await serve(req, res, `s:${id}`, async () => {
            const s = await source.story(id);
            return s && s.expires_at > Date.now() ? s.image_url : null;
        });
    });
    router.get('/event/:id/:slot', async (req, res) => {
        const id = String(req.params.id ?? ''), slot = String(req.params.slot ?? '');
        if (!id || id.length > 80 || !/^[A-Za-z0-9-]{1,80}$/.test(slot)) {
            res.status(404).end();
            return;
        }
        await serve(req, res, `e:${id}:${slot}`, async () => (await source.event?.(id, slot)) ?? null);
    });
    return router;
}
//# sourceMappingURL=mediaRoutes.js.map