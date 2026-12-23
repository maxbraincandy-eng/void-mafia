import { Router } from 'express';
import { clipVersions, readClip } from '../services/agClips.js';
/**
 * GET /api/ag-voice            — which phrases have the owner's recording: { clips: { id: version } }
 * GET /api/ag-voice/:id?v=…    — the recording. The version is part of the address, so it is kept for good. Byte ranges are
 * answered (Safari asks for audio in pieces). Writing goes over the socket, owner only (ag.ts).
 */
export declare function createAgVoiceRouter(deps?: {
    list: typeof clipVersions;
    read: typeof readClip;
}): Router;
//# sourceMappingURL=agVoiceRoutes.d.ts.map