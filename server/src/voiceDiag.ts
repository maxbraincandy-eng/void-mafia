/**
 * Voice diagnostics: what really happens when phones try to talk to each other.
 *
 * Every phone in a voice room sends, now and then, a small report: what kind of network it is on, its phone and browser
 * (only the kind), and for each other phone in the room how the line stands — up or failed, whether sound really arrives
 * on it, whether it goes through our server instead, and what kind of address each end used (host, srflx, relay). The
 * server pairs the two ends' network kinds and keeps a row for each pair when its state changes. No names, no ids, no
 * addresses — only kinds — so it can be looked at freely: it answers "do phones on mobile data and phones on Wi-Fi
 * connect to each other, and where does it fail?"
 *
 * Read by an admin in the admin panel (socket `voice:diag`), or with a key (GET /livekit/diag?key=…, see the routes).
 */
import type { Server, Socket } from 'socket.io';
import { sql } from './db.js';
import { isOwner } from './services/testBots.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

export interface PairReport { sid: string; state: string; direct: boolean; relayIn: boolean; lc: string | null; rc: string | null; theyHear: boolean | null }
export interface VoiceReport {
  room: string;
  /** "wifi", "cellular", "ethernet", "4g"…, or "unknown" (Safari does not tell). */
  net: string;
  os: string;
  browser: string;
  ctx: string;
  mic: boolean;
  relay: { sent: number; received: number; lost: number };
  pairs: PairReport[];
}

const KIND = (s: unknown, max = 24): string => String(s ?? 'unknown').toLowerCase().replace(/[^a-z0-9._ -]/g, '').slice(0, max) || 'unknown';

let ready: Promise<void> | null = null;
function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS voice_pairs (
          id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, kind TEXT NOT NULL,
          a_net TEXT NOT NULL, a_os TEXT NOT NULL, a_browser TEXT NOT NULL,
          b_net TEXT NOT NULL, b_os TEXT NOT NULL, b_browser TEXT NOT NULL,
          state TEXT NOT NULL, direct BOOLEAN NOT NULL, via_server BOOLEAN NOT NULL,
          a_cand TEXT NOT NULL DEFAULT '', b_cand TEXT NOT NULL DEFAULT ''
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_voice_pairs_at ON voice_pairs (at DESC)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

/** The latest report of each connected phone (by socket id), to pair a phone's view with its partner's. */
const latest = new Map<string, { at: number; rep: VoiceReport }>();
/** What was last written for each pair, so only a change is. */
const written = new Map<string, { key: string; at: number }>();

function clean(r: any): VoiceReport | null {
  if (!r || typeof r !== 'object' || !Array.isArray(r.pairs)) return null;
  return {
    room: KIND(String(r.room ?? '').split('_')[0], 16), net: KIND(r.net), os: KIND(r.os, 12), browser: KIND(r.browser, 12), ctx: KIND(r.ctx, 12), mic: !!r.mic,
    relay: { sent: Number(r.relay?.sent) | 0, received: Number(r.relay?.received) | 0, lost: Number(r.relay?.lost) | 0 },
    pairs: r.pairs.slice(0, 30).map((p: any) => ({
      sid: String(p?.sid ?? '').slice(0, 40), state: KIND(p?.state, 28), direct: !!p?.direct, relayIn: !!p?.relayIn,
      lc: p?.lc ? KIND(p.lc, 8) : null, rc: p?.rc ? KIND(p.rc, 8) : null, theyHear: typeof p?.theyHear === 'boolean' ? p.theyHear : null,
    })),
  };
}

async function record(sid: string, rep: VoiceReport): Promise<void> {
  const now = Date.now();
  for (const p of rep.pairs) {
    const other = latest.get(p.sid)?.rep;
    const pairKey = [sid, p.sid].sort().join('|');
    // the lower socket id writes, so each pair is written once, from its own view
    if (!p.sid.startsWith('cf-') && sid > p.sid) continue;
    const key = `${p.state}|${p.direct}|${p.relayIn}|${other ? other.net : '?'}|${p.lc}|${p.rc}`;
    const w = written.get(pairKey);
    if (w && w.key === key && now - w.at < 30 * 60_000) continue;
    written.set(pairKey, { key, at: now });
    try {
      await ensureSchema();
      await sql`
        INSERT INTO voice_pairs (at, kind, a_net, a_os, a_browser, b_net, b_os, b_browser, state, direct, via_server, a_cand, b_cand)
        VALUES (${now}, ${rep.room}, ${rep.net}, ${rep.os}, ${rep.browser}, ${other?.net ?? 'unknown'}, ${other?.os ?? 'unknown'}, ${other?.browser ?? 'unknown'},
                ${p.state}, ${p.direct}, ${!p.direct && (p.relayIn || rep.relay.received > 0 || (other?.relay.received ?? 0) > 0)}, ${p.lc ?? ''}, ${p.rc ?? ''})
      `;
    } catch (e: any) { console.warn('[voiceDiag] could not keep a pair:', e?.message); }
  }
}

export interface DiagSummary {
  hours: number;
  pairs: number;
  /** For each combination of the two ends' networks: how many lines, how many direct, how many through the server, how many failed. */
  byNet: Array<{ nets: string; total: number; direct: number; viaServer: number; failed: number }>;
  byOs: Array<{ oses: string; total: number; direct: number; viaServer: number; failed: number }>;
  byCandidates: Array<{ cands: string; total: number; direct: number }>;
  recentFailures: Array<{ at: number; nets: string; oses: string; browsers: string; state: string; cands: string }>;
  now: { phones: number; relaying: number; list: Array<{ ageSec: number; room: string; net: string; os: string; browser: string; ctx: string; mic: boolean; relay: VoiceReport['relay']; pairs: Array<Omit<PairReport, 'sid'>> }> };
}

export async function summary(hours = 24): Promise<DiagSummary> {
  await ensureSchema();
  const since = Date.now() - hours * 3600_000;
  const rows = await sql<Array<Record<string, any>>>`SELECT * FROM voice_pairs WHERE at >= ${since} ORDER BY at DESC LIMIT 5000`;
  const group = <T extends string>(key: (r: Record<string, any>) => T) => {
    const m = new Map<T, { total: number; direct: number; viaServer: number; failed: number }>();
    for (const r of rows) {
      const k = key(r), g = m.get(k) ?? { total: 0, direct: 0, viaServer: 0, failed: 0 };
      g.total++;
      if (r.direct) g.direct++; else if (r.via_server) g.viaServer++;
      if (!r.direct && !r.via_server) g.failed++;
      m.set(k, g);
    }
    return [...m.entries()].map(([k, g]) => ({ k, ...g })).sort((a, b) => b.total - a.total);
  };
  const sortPair = (a: string, b: string) => [a, b].sort().join(' ↔ ');
  const cands = new Map<string, { total: number; direct: number }>();
  for (const r of rows) {
    const k = sortPair(r.a_cand || '—', r.b_cand || '—'), g = cands.get(k) ?? { total: 0, direct: 0 };
    g.total++; if (r.direct) g.direct++;
    cands.set(k, g);
  }
  return {
    hours, pairs: rows.length,
    byNet: group(r => sortPair(r.a_net, r.b_net) as string).map(g => ({ nets: g.k, total: g.total, direct: g.direct, viaServer: g.viaServer, failed: g.failed })),
    byOs: group(r => sortPair(r.a_os, r.b_os) as string).map(g => ({ oses: g.k, total: g.total, direct: g.direct, viaServer: g.viaServer, failed: g.failed })),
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

export function registerVoiceDiag(_io: AnyServer, socket: AnySocket): void {
  let last = 0;
  socket.on('voice:report', (data: unknown) => {
    const now = Date.now();
    // a recovery note (the SFU phone rebuilt something) is rare and worth keeping: a shorter gap than the periodic report's
    const urgent = typeof (data as any)?.pairs?.[0]?.sid === 'string' && (data as any).pairs[0].sid === 'cf-recover';
    if (now - last < (urgent ? 800 : 4000)) return;
    last = now;
    const rep = clean(data);
    if (!rep) return;
    latest.set(socket.id, { at: now, rep });
    void record(socket.id, rep);
  });
  socket.on('disconnect', () => { latest.delete(socket.id); });
  socket.on('voice:diag', async (data: { hours?: unknown }, cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    if (!(await isOwner(socket.data?.profileId))) return reply({ ok: false, error: 'მხოლოდ ოუნერს შეუძლია.' });
    try { reply({ ok: true, data: await summary(Math.min(24 * 14, Math.max(1, Number(data?.hours) || 24))) }); }
    catch (e: any) { reply({ ok: false, error: e?.message ?? 'error' }); }
  });
}
