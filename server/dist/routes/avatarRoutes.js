import { Router } from 'express';
import { sql } from '../db.js';
import { avatarVersion, decodeAvatar } from '../lib/avatarUrl.js';
/**
 * GET /api/avatar/:playerId?v=<fingerprint> — a player's profile photo as an image.
 *
 * Photos are stored as data URLs. A table game that carried them in its state sent them again with every move;
 * it carries `/api/avatar/<id>?v=<fingerprint>` instead (lib/avatarUrl.ts), and the browser fetches each picture
 * once. The fingerprint is part of the address, so a picture never changes under the same address and may be
 * kept for good; an address with an old fingerprint still gets the current picture, just not kept for long.
 *
 * Photos are already shown to anyone at a table with the person, so this gives nothing away — but only
 * pictures in a raster format are served, with a policy that would stop anything inside one from running.
 */
const MAX_ENTRIES = 300;
const MAX_BYTES = 24 * 1024 * 1024; // all pictures kept in memory together
const MAX_ONE = 1024 * 1024; // a bigger one is served, not kept
const cache = new Map();
let cacheBytes = 0;
function cacheGet(key) {
    const hit = cache.get(key);
    if (hit) {
        cache.delete(key);
        cache.set(key, hit);
    } // the one used last is the last to go
    return hit;
}
function cacheSet(key, value) {
    if (value.bytes.length > MAX_ONE)
        return;
    const before = cache.get(key);
    if (before)
        cacheBytes -= before.bytes.length;
    cache.set(key, value);
    cacheBytes += value.bytes.length;
    while (cache.size > MAX_ENTRIES || cacheBytes > MAX_BYTES) {
        const oldest = cache.keys().next().value;
        if (oldest === undefined)
            break;
        cacheBytes -= cache.get(oldest).bytes.length;
        cache.delete(oldest);
    }
}
/** The stored photo of a player (a data URL), or null. */
async function readStored(id) {
    const [row] = await sql `SELECT avatar_url FROM players WHERE id = ${id}`;
    return row?.avatar_url ?? null;
}
/** `read` is the database in the app; a test hands in its own. */
export function createAvatarRouter(read = readStored) {
    const router = Router();
    router.get('/:id', async (req, res) => {
        const id = String(req.params.id ?? '');
        const asked = typeof req.query.v === 'string' ? req.query.v : '';
        const send = (img, keep) => {
            res.setHeader('Content-Type', img.type);
            res.setHeader('Content-Length', String(img.bytes.length));
            res.setHeader('Cache-Control', keep ? 'public, max-age=31536000, immutable' : 'public, max-age=60');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
            res.end(img.bytes);
        };
        try {
            if (!id || id.length > 80) {
                res.status(404).end();
                return;
            }
            // An address that has been asked for before is answered without the database.
            if (asked) {
                const hit = cacheGet(`${id}:${asked}`);
                if (hit) {
                    send(hit, true);
                    return;
                }
            }
            const stored = await read(id);
            const img = decodeAvatar(stored);
            if (!stored || !img) {
                res.status(404).end();
                return;
            }
            const current = avatarVersion(stored);
            cacheSet(`${id}:${current}`, img);
            send(img, asked === current);
        }
        catch (e) {
            console.error('[avatar]', e?.message);
            res.status(500).end();
        }
    });
    return router;
}
//# sourceMappingURL=avatarRoutes.js.map