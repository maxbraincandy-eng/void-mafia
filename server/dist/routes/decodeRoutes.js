import { Router } from 'express';
/**
 * GET /api/decode/img/:token — one picture of a «გაშიფრე» puzzle. The name is 128 random bits and is sent to a screen only
 * once the picture is open there (services/decodeService.ts, stateFor), so nothing can be fetched ahead by guessing.
 * A picture never changes under its name, so it is kept for good.
 */
const MAX_ENTRIES = 300;
const cache = new Map();
async function readStored(token) { return (await import('../services/decodeStore.js')).readPicture(token); }
export function createDecodeRouter(read = readStored) {
    const router = Router();
    router.get('/img/:token', async (req, res) => {
        const token = String(req.params.token ?? '');
        if (!/^[a-f0-9]{32}$/.test(token)) {
            res.status(404).end();
            return;
        }
        try {
            let img = cache.get(token) ?? null;
            if (!img) {
                img = await read(token);
                if (!img) {
                    res.status(404).set('Cache-Control', 'no-store').end();
                    return;
                }
                cache.set(token, img);
                if (cache.size > MAX_ENTRIES)
                    cache.delete(cache.keys().next().value);
            }
            res.setHeader('Content-Type', img.type);
            res.setHeader('Content-Length', String(img.bytes.length));
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
            res.end(img.bytes);
        }
        catch (e) {
            console.error('[decode]', e?.message);
            res.status(500).end();
        }
    });
    return router;
}
//# sourceMappingURL=decodeRoutes.js.map