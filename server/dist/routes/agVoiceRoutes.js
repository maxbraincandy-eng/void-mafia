import { Router } from 'express';
import { clipVersions, readClip } from '../services/agClips.js';
/**
 * GET /api/ag-voice            — which phrases have the owner's recording: { clips: { id: version } }
 * GET /api/ag-voice/:id?v=…    — the recording. The version is part of the address, so it is kept for good. Byte ranges are
 * answered (Safari asks for audio in pieces). Writing goes over the socket, owner only (ag.ts).
 */
export function createAgVoiceRouter(deps = { list: clipVersions, read: readClip }) {
    const router = Router();
    router.get('/', async (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        try {
            res.json({ clips: await deps.list() });
        }
        catch {
            res.status(503).json({ clips: {} });
        }
    });
    router.get('/:id', async (req, res) => {
        try {
            const clip = await deps.read(String(req.params.id ?? ''));
            if (!clip) {
                res.status(404).end();
                return;
            }
            const size = clip.bytes.length;
            res.setHeader('Content-Type', clip.mime);
            res.setHeader('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
            const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
            if (!m || (!m[1] && !m[2])) {
                res.setHeader('Content-Length', String(size));
                res.end(clip.bytes);
                return;
            }
            const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
            const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
            if (start > end || start >= size) {
                res.status(416).setHeader('Content-Range', `bytes */${size}`);
                res.end();
                return;
            }
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
            res.setHeader('Content-Length', String(end - start + 1));
            res.end(clip.bytes.subarray(start, end + 1));
        }
        catch {
            res.status(503).end();
        }
    });
    return router;
}
//# sourceMappingURL=agVoiceRoutes.js.map