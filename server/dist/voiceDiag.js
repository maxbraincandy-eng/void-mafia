import { sql } from './db.js';
import { isOwner } from './services/testBots.js';
const KIND = (s, max = 24) => String(s ?? 'unknown').toLowerCase().replace(/[^a-z0-9._ -]/g, '').slice(0, max) || 'unknown';
let ready = null;
function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `
        CREATE TABLE IF NOT EXISTS voice_pairs (
          id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, kind TEXT NOT NULL,
          a_net TEXT NOT NULL, a_os TEXT NOT NULL, a_browser TEXT NOT NULL,
          b_net TEXT NOT NULL, b_os TEXT NOT NULL, b_browser TEXT NOT NULL,
          state TEXT NOT NULL, direct BOOLEAN NOT NULL, via_server BOOLEAN NOT NULL,
          a_cand TEXT NOT NULL DEFAULT '', b_cand TEXT NOT NULL DEFAULT ''
        )
      `;
            await sql `CREATE INDEX IF NOT EXISTS idx_voice_pairs_at ON voice_pairs (at DESC)`;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
/** The latest report of each connected phone (by socket id), to pair a phone's view with its partner's. */
const latest = new Map();
/** What was last written for each pair, so only a change is. */
const written = new Map();
function clean(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.pairs))
        return null;
    return {
        room: KIND(String(r.room ?? '').split('_')[0], 16), net: KIND(r.net), os: KIND(r.os, 12), browser: KIND(r.browser, 12), ctx: KIND(r.ctx, 12), mic: !!r.mic,
        relay: { sent: Number(r.relay?.sent) | 0, received: Number(r.relay?.received) | 0, lost: Number(r.relay?.lost) | 0 },
        pairs: r.pairs.slice(0, 30).map((p) => ({
            sid: String(p?.sid ?? '').slice(0, 40), state: KIND(p?.state, 28), direct: !!p?.direct, relayIn: !!p?.relayIn,
            lc: p?.lc ? KIND(p.lc, 8) : null, rc: p?.rc ? KIND(p.rc, 8) : null, theyHear: typeof p?.theyHear === 'boolean' ? p.theyHear : null,
        })),
    };
}
async function record(sid, rep) {
    const now = Date.now();
    for (const p of rep.pairs) {
        const other = latest.get(p.sid)?.rep;
        const pairKey = [sid, p.sid].sort().join('|');
        // the lower socket id writes, so each pair is written once, from its own view
        if (!p.sid.startsWith('cf-') && sid > p.sid)
            continue;
        const key = `${p.state}|${p.direct}|${p.relayIn}|${other ? other.net : '?'}|${p.lc}|${p.rc}`;
        const w = written.get(pairKey);
        if (w && w.key === key && now - w.at < 30 * 60000)
            continue;
        written.set(pairKey, { key, at: now });
        try {
            await ensureSchema();
            await sql `
        INSERT INTO voice_pairs (at, kind, a_net, a_os, a_browser, b_net, b_os, b_browser, state, direct, via_server, a_cand, b_cand)
        VALUES (${now}, ${rep.room}, ${rep.net}, ${rep.os}, ${rep.browser}, ${other?.net ?? 'unknown'}, ${other?.os ?? 'unknown'}, ${other?.browser ?? 'unknown'},
                ${p.state}, ${p.direct}, ${!p.direct && (p.relayIn || rep.relay.received > 0 || (other?.relay.received ?? 0) > 0)}, ${p.lc ?? ''}, ${p.rc ?? ''})
      `;
        }
        catch (e) {
            console.warn('[voiceDiag] could not keep a pair:', e?.message);
        }
    }
}
export async function summary(hours = 24) {
    await ensureSchema();
    const since = Date.now() - hours * 3600000;
    const rows = await sql `SELECT * FROM voice_pairs WHERE at >= ${since} ORDER BY at DESC LIMIT 5000`;
    const group = (key) => {
        const m = new Map();
        for (const r of rows) {
            const k = key(r), g = m.get(k) ?? { total: 0, direct: 0, viaServer: 0, failed: 0 };
            g.total++;
            if (r.direct)
                g.direct++;
            else if (r.via_server)
                g.viaServer++;
            if (!r.direct && !r.via_server)
                g.failed++;
            m.set(k, g);
        }
        return [...m.entries()].map(([k, g]) => ({ k, ...g })).sort((a, b) => b.total - a.total);
    };
    const sortPair = (a, b) => [a, b].sort().join(' ↔ ');
    const cands = new Map();
    for (const r of rows) {
        const k = sortPair(r.a_cand || '—', r.b_cand || '—'), g = cands.get(k) ?? { total: 0, direct: 0 };
        g.total++;
        if (r.direct)
            g.direct++;
        cands.set(k, g);
    }
    return {
        hours, pairs: rows.length,
        byNet: group(r => sortPair(r.a_net, r.b_net)).map(g => ({ nets: g.k, total: g.total, direct: g.direct, viaServer: g.viaServer, failed: g.failed })),
        byOs: group(r => sortPair(r.a_os, r.b_os)).map(g => ({ oses: g.k, total: g.total, direct: g.direct, viaServer: g.viaServer, failed: g.failed })),
        byCandidates: [...cands.entries()].map(([k, g]) => ({ cands: k, ...g })).sort((a, b) => b.total - a.total).slice(0, 12),
        recentFailures: rows.filter(r => !r.direct).slice(0, 20).map(r => ({
            at: Number(r.at), nets: sortPair(r.a_net, r.b_net), oses: sortPair(r.a_os, r.b_os), browsers: sortPair(r.a_browser, r.b_browser), state: String(r.state),
            cands: sortPair(r.a_cand || '—', r.b_cand || '—'),
        })),
        now: {
            phones: latest.size, relaying: [...latest.values()].filter(v => v.rep.pairs.some(p => !p.direct)).length,
            list: [...latest.values()].map(v => ({
                ageSec: Math.round((Date.now() - v.at) / 1000), room: v.rep.room, net: v.rep.net, os: v.rep.os, browser: v.rep.browser, ctx: v.rep.ctx, mic: v.rep.mic, relay: v.rep.relay,
                pairs: v.rep.pairs.map(({ sid: _s, ...p }) => p),
            })),
        },
    };
}
export function registerVoiceDiag(_io, socket) {
    let last = 0;
    socket.on('voice:report', (data) => {
        const now = Date.now();
        // a recovery note (the SFU phone rebuilt something) is rare and worth keeping: a shorter gap than the periodic report's
        const urgent = typeof data?.pairs?.[0]?.sid === 'string' && data.pairs[0].sid === 'cf-recover';
        if (now - last < (urgent ? 800 : 4000))
            return;
        last = now;
        const rep = clean(data);
        if (!rep)
            return;
        latest.set(socket.id, { at: now, rep });
        void record(socket.id, rep);
    });
    socket.on('disconnect', () => { latest.delete(socket.id); });
    socket.on('voice:diag', async (data, cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        if (!(await isOwner(socket.data?.profileId)))
            return reply({ ok: false, error: 'მხოლოდ ოუნერს შეუძლია.' });
        try {
            reply({ ok: true, data: await summary(Math.min(24 * 14, Math.max(1, Number(data?.hours) || 24))) });
        }
        catch (e) {
            reply({ ok: false, error: e?.message ?? 'error' });
        }
    });
}
//# sourceMappingURL=voiceDiag.js.map