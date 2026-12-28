/**
 * Anonymous notes that a screen broke on somebody's phone: the kind of failure, the tab, the app's version, the error's
 * short text and the kind of phone and browser. No names, ids or addresses are kept. Read with the voice diagnostics key
 * (GET /livekit/diag?key=…, field `clientReports`).
 */
import type { Request, Response } from 'express';
import { sql } from './db.js';

let ready: Promise<void> | null = null;
function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS client_reports (
        id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, kind TEXT NOT NULL, place TEXT NOT NULL, msg TEXT NOT NULL,
        ver TEXT NOT NULL, os TEXT NOT NULL, browser TEXT NOT NULL)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

/** Nobody is signed in here, so the door is narrow: so many a minute from everybody together. */
let minute = 0, count = 0;

export async function takeClientReport(req: Request, res: Response): Promise<void> {
  res.status(204).end();
  const b = (req.body ?? {}) as Record<string, unknown>;
  const kind = String(b.kind);
  if (!['chunk', 'render', 'blank'].includes(kind)) return;
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) { minute = now; count = 0; }
  if (++count > 30) return;
  const ua = String(req.headers['user-agent'] ?? '');
  const os = /iPhone|iPad/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'other';
  const browser = /FBAN|FBAV|Instagram/.test(ua) ? 'inapp' : /CriOS|Chrome/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other';
  const text = (v: unknown, max: number) => String(v ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\S+@\S+/g, '').slice(0, max);
  try {
    await ensureSchema();
    await sql`INSERT INTO client_reports (at, kind, place, msg, ver, os, browser)
      VALUES (${Date.now()}, ${kind}, ${text(b.where, 24)}, ${text(b.msg, 160)}, ${text(b.ver, 24)}, ${os}, ${browser})`;
    await sql`DELETE FROM client_reports WHERE at < ${Date.now() - 14 * 86400_000}`;
  } catch (e: any) { console.warn('[clientReport] not kept:', e?.message); }
}

export async function clientReports(hours: number) {
  await ensureSchema();
  return sql`SELECT at, kind, place, msg, ver, os, browser FROM client_reports WHERE at >= ${Date.now() - hours * 3600_000} ORDER BY at DESC LIMIT 200`;
}
