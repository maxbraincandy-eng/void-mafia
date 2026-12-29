/**
 * livekitRoutes — token + status endpoints for LiveKit voice.
 *
 *   GET /livekit/status              → { ok, enabled }
 *   GET /livekit/token?identity=&room=[&canPublish=]
 *                                    → { ok, token, url }
 *
 * Mounted in index.ts as: app.use('/livekit', createLiveKitRouter())
 */
import { Router } from 'express';
import { createAccessToken, isLiveKitEnabled } from '../services/livekitService.js';
import { voiceMode } from '../services/voiceModeConfig.js';
import { voiceOverview } from '../voiceRoomMode.js';
import { aliasVoiceRights } from '../services/aliasService.js';
import { senseiVoiceRights } from '../services/senseiCoopService.js';
import { yavelaVoiceRights } from '../services/yavelaService.js';
import { liesVoiceRights } from '../services/liesService.js';
import { drawVoiceRights } from '../services/drawService.js';
import { codenamesVoiceRights } from '../services/codenamesService.js';
import { spyfallVoiceRights } from '../services/spyfallService.js';
import { wwwVoiceRights } from '../services/wwwService.js';
import { tokoVoiceRights } from '../services/tokoService.js';
import { iceVoiceRights } from '../services/iceService.js';
import { bxVoiceRights } from '../services/bxService.js';
import { galVoiceRights } from '../services/galService.js';
import { telVoiceRights } from '../services/telService.js';
import { aucVoiceRights } from '../services/aucService.js';
import { trustVoiceRights } from '../services/trustService.js';
import { identityVoiceRights } from '../services/identityService.js';
import { decodeVoiceRights } from '../services/decodeService.js';
import { ringVoiceRights } from '../services/ringService.js';
import { mineVoiceRights } from '../services/mineService.js';
import { oneVoiceRights } from '../services/oneService.js';
import { gspVoiceRights } from '../services/gspService.js';
import { courtVoiceRights } from '../services/courtService.js';
import { agVoiceRights } from '../services/agService.js';
import { mfnVoiceRights } from '../services/mfnService.js';
import { bnkVoiceRights } from '../services/bnkService.js';
import { lkVoiceRights } from '../services/lkService.js';
import { guessVoiceRights } from '../services/guessService.js';
import { eventVoiceRights } from '../services/eventRoom.js';
import { isUnseen, isSilenced } from '../lib/stealth.js';
import { voiceBlocked } from '../services/roomLocks.js';
import { getRoom } from '../services/roomService.js';
/**
 * Who may be heard in a game's own voice room, for the games that decide it themselves: the players,
 * and nobody who is only watching. Null for a room that belongs to none of them, so every other game
 * keeps getting what it always got.
 */
export function gameVoiceRights(room, identity) {
    return aliasVoiceRights(room, identity) ?? senseiVoiceRights(room, identity) ?? yavelaVoiceRights(room, identity)
        ?? liesVoiceRights(room, identity) ?? drawVoiceRights(room, identity) ?? codenamesVoiceRights(room, identity)
        ?? spyfallVoiceRights(room, identity) ?? wwwVoiceRights(room, identity) ?? tokoVoiceRights(room, identity) ?? iceVoiceRights(room, identity)
        ?? bxVoiceRights(room, identity) ?? galVoiceRights(room, identity) ?? telVoiceRights(room, identity) ?? aucVoiceRights(room, identity) ?? trustVoiceRights(room, identity) ?? identityVoiceRights(room, identity) ?? decodeVoiceRights(room, identity) ?? ringVoiceRights(room, identity) ?? mineVoiceRights(room, identity) ?? oneVoiceRights(room, identity) ?? gspVoiceRights(room, identity) ?? courtVoiceRights(room, identity) ?? agVoiceRights(room, identity) ?? mfnVoiceRights(room, identity) ?? bnkVoiceRights(room, identity) ?? lkVoiceRights(room, identity) ?? guessVoiceRights(room, identity) ?? eventVoiceRights(room, identity);
}
/**
 * How the voice travels. LiveKit only when it is asked for (VOICE_MODE=livekit) and configured; otherwise the phones
 * talk to each other directly (p2pVoice.ts), which costs nothing. The LiveKit Cloud project ran out of minutes, so
 * phone to phone is the default until a server of our own takes its place. (Defined in services/voiceModeConfig.ts; kept
 * exported from here because it always was.)
 */
export { voiceMode };
import { createHash } from 'crypto';
import { summary as voiceSummary } from '../voiceDiag.js';
import { clientReports } from '../clientReport.js';
const DIAG_KEY_SHA256 = '974f3721a977821bc3edd340ec17b26bfa23905bba67ec7ec36f20e5f2f236ba';
/** The built-in key stops working after this (a key in VOICE_DIAG_KEY_SHA256 does not). */
const DIAG_KEY_UNTIL = Date.parse('2027-01-15T00:00:00Z');
let iceCache = null;
/** What the last attempt to get relay credentials did — kinds only, never the key (read through GET /livekit/diag). */
export const turnState = { configured: false, ok: null, httpStatus: null, note: '' };
/** STUN, and a relay server if one is configured (see GET /livekit/ice). */
export async function voiceIceServers() {
    // a good answer is kept half an hour, a failed one only a minute (so fixing the settings takes effect at once)
    if (iceCache && Date.now() - iceCache.at < (turnState.configured && turnState.ok === false ? 60000 : 30 * 60000))
        return iceCache.servers;
    const servers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
    const urls = (process.env.VOICE_TURN_URLS ?? '').split(',').map(s => s.trim()).filter(Boolean);
    if (urls.length && process.env.VOICE_TURN_USER && process.env.VOICE_TURN_PASS) {
        servers.push({ urls, username: process.env.VOICE_TURN_USER, credential: process.env.VOICE_TURN_PASS });
    }
    // pasted values often carry a space, a newline or quotes around them — none of which belongs to the key
    const clean = (v) => (v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
    const id = clean(process.env.CF_TURN_KEY_ID), token = clean(process.env.CF_TURN_API_TOKEN);
    turnState.configured = Boolean(id && token) || urls.length > 0;
    if (id && token) {
        try {
            const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate`, {
                method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }),
            });
            const j = await r.json();
            turnState.httpStatus = r.status;
            if (r.ok && j.iceServers) {
                servers.push(...(Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers]));
                turnState.ok = true;
                turnState.note = 'credentials made';
            }
            else {
                turnState.ok = false;
                turnState.note = r.ok ? 'answer had no iceServers' : `Cloudflare refused (HTTP ${r.status})`;
                console.warn('[voice] Cloudflare TURN:', turnState.note);
            }
        }
        catch (e) {
            turnState.ok = false;
            turnState.note = 'request failed: ' + String(e?.message ?? e).slice(0, 80);
            console.warn('[voice] Cloudflare TURN credentials failed:', e?.message);
        }
    }
    iceCache = { at: Date.now(), servers };
    return servers;
}
// LiveKit identities/room names must be safe, bounded strings.
const SAFE = /^[A-Za-z0-9_.:\-]{1,128}$/;
/**
 * A room only some of a match's players may enter.
 *
 * Marked by a colon in the name rather than by a list kept somewhere else: the
 * check has to be true for every private room that will ever exist, including
 * ones added after this file was last read, and a naming rule is the only kind
 * of check that cannot be forgotten when the next one is written.
 */
export function isPrivateRoom(room) { return room.includes(':'); }
export function createLiveKitRouter() {
    const router = Router();
    // ── GET /livekit/status ───────────────────────────────────────────────
    router.get('/status', (req, res) => {
        // Voice is always on: through LiveKit when it is chosen (VOICE_MODE=livekit) and configured, or else phone to phone.
        // 'cfsfu' is told only to clients that ask for it (?v=2): an older cached build would take any unknown mode for LiveKit.
        const m = voiceMode();
        res.json({ ok: true, enabled: true, mode: m === 'cfsfu' && req.query.v !== '2' ? 'p2p' : m });
    });
    // ── GET /livekit/ice ──────────────────────────────────────────────────
    // The relay servers phone-to-phone voice may use when two phones cannot reach each other directly. None are needed
    // (the sound then goes through this server, see client services/p2pRelay.ts); one can be added without a release:
    //   VOICE_TURN_URLS="turns:turn.example.com:443?transport=tcp,turn:turn.example.com:3478"  VOICE_TURN_USER  VOICE_TURN_PASS
    //   or Cloudflare's: CF_TURN_KEY_ID + CF_TURN_API_TOKEN (credentials made here, for a day at a time).
    router.get('/ice', async (_req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json({ ok: true, iceServers: await voiceIceServers() });
    });
    // ── GET /livekit/diag?key=…&hours= ────────────────────────────────────
    // What phones' voice lines really do (see voiceDiag.ts): kinds only, no names or addresses. For the people looking after
    // the game: the key is kept by them; here is only its hash.
    router.get('/diag', async (req, res) => {
        const key = String(req.query.key ?? '');
        const ok = key.length > 0 && key.length < 200 && createHash('sha256').update(key).digest('hex') === (process.env.VOICE_DIAG_KEY_SHA256 ?? DIAG_KEY_SHA256);
        if (!ok || Date.now() > DIAG_KEY_UNTIL && !process.env.VOICE_DIAG_KEY_SHA256) {
            res.status(404).end();
            return;
        }
        // `voiceRooms`: which voice rooms are on which transport right now, why, and how the Cloudflare API is doing (voiceRoomMode.ts) — kinds and counts only
        try {
            await voiceIceServers();
            res.set('Cache-Control', 'no-store').json({ ok: true, turn: { ...turnState, keyIdSet: Boolean(process.env.CF_TURN_KEY_ID), tokenSet: Boolean(process.env.CF_TURN_API_TOKEN) }, voiceRooms: voiceOverview(), clientReports: await clientReports(Math.min(24 * 14, Math.max(1, Number(req.query.hours) || 24))), ...(await voiceSummary(Math.min(24 * 14, Math.max(1, Number(req.query.hours) || 24)))) });
        }
        catch (e) {
            res.status(500).json({ ok: false, error: e?.message });
        }
    });
    // ── GET /livekit/token ────────────────────────────────────────────────
    router.get('/token', async (req, res) => {
        if (!isLiveKitEnabled()) {
            res.status(503).json({ ok: false, error: 'Voice chat is offline (LiveKit not configured).' });
            return;
        }
        const identity = String(req.query.identity ?? '');
        const room = String(req.query.room ?? '');
        if (!SAFE.test(identity)) {
            res.status(400).json({ ok: false, error: 'Invalid identity.' });
            return;
        }
        if (!SAFE.test(room)) {
            res.status(400).json({ ok: false, error: 'Invalid room.' });
            return;
        }
        /*
         * Private rooms are not mintable here.
         *
         * This endpoint takes a room name and an identity from the query string and
         * hands back a token — no session, no membership check, nothing. That is
         * survivable for the table's own room, which everybody in the match is in
         * anyway, and fatal for a room whose entire purpose is that some of them are
         * NOT in it: the mafia's channel would be one fetch away for any player who
         * knew the match id.
         *
         * Tokens for those come from the socket, which already knows who is asking
         * and what role they hold. See `xm:voice_token` in sxvaMafia.ts.
         */
        // a meetup's stage is a person's right, and this route cannot tell who is asking: its token comes from the socket (voice:livekit_token)
        if (isPrivateRoom(room) || room.startsWith('evt_')) {
            res.status(403).json({ ok: false, error: 'This room is not open.' });
            return;
        }
        // canPublish defaults to true; pass canPublish=0/false for dead/listen-only.
        const cp = String(req.query.canPublish ?? '').toLowerCase();
        let canPublish = !(cp === '0' || cp === 'false' || cp === 'no');
        // The owner unseen (lib/stealth.ts) gets a listening token only. A classic mafia room names people by their seat id.
        const account = getRoom(room)?.players.get(identity)?.profileId ?? identity;
        const silenced = isSilenced(account);
        if (silenced)
            canPublish = false;
        // An Alias table, a Sensei room or a Yavela room decides for itself who may be heard in its room: its
        // players. A spectator, or a stranger with the id, gets a token that can only listen — whatever the
        // query says.
        const game = gameVoiceRights(room, identity);
        // A room that is private to part of a table (a team's own discussion) is not open to anyone else, even to listen.
        if (game?.canListen === false) {
            res.status(403).json({ ok: false, error: 'This room is not open.' });
            return;
        }
        try {
            // A listener who is the owner in stealth is not shown to the others in the room either (lib/stealth.ts).
            const { token, url } = await createAccessToken(identity, room, silenced ? { subscribeOnly: true, hidden: true }
                : voiceBlocked(room, identity) ? { subscribeOnly: true }
                    : game ? { subscribeOnly: !game.canPublish, hidden: !game.canPublish && isUnseen(identity) } : { canPublish });
            res.json({ ok: true, token, url });
        }
        catch (e) {
            console.error('[LiveKit] token error:', e?.message);
            res.status(500).json({ ok: false, error: 'Failed to issue voice token.' });
        }
    });
    return router;
}
//# sourceMappingURL=livekitRoutes.js.map