/**
 * «გაშიფრე»: the puzzles, their pictures and who has seen what. The built-in set is written into the table once
 * (and again when its `rev` grows, unless the owner has changed that puzzle), so the owner edits, switches off and
 * deletes all of them the same way. A picture is addressed by a random name that is only ever sent once it is open.
 */
import { randomBytes } from 'crypto';
import { sql } from '../db.js';
import { BUILTIN, BUILTIN_REV } from '../data/decodePuzzles.js';
import { CATEGORIES } from '../data/decodeCategories.js';
import type { Puzzle } from './decodeService.js';

export const PICTURE_MAX = 200 * 1024;
export interface EditorPuzzle extends Puzzle { enabled: boolean; builtin: boolean }

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS decode_puzzles (
      id TEXT PRIMARY KEY, category TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, variants TEXT NOT NULL, explanation TEXT NOT NULL,
      notes TEXT NOT NULL, pictures TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE, deleted BOOLEAN NOT NULL DEFAULT FALSE,
      builtin BOOLEAN NOT NULL DEFAULT FALSE, edited BOOLEAN NOT NULL DEFAULT FALSE, rev INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL)`;
    await sql`CREATE TABLE IF NOT EXISTS decode_pictures (token TEXT PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL, created_at BIGINT NOT NULL)`;
    await sql`CREATE TABLE IF NOT EXISTS decode_seen (player_id TEXT NOT NULL, puzzle_id TEXT NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (player_id, puzzle_id))`;
    await seed();
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const addPicture = async (mime: string, data: Buffer): Promise<string> => {
  const token = randomBytes(16).toString('hex');
  await sql`INSERT INTO decode_pictures (token, mime, data, created_at) VALUES (${token}, ${mime}, ${data}, ${Date.now()})`;
  return token;
};

async function seed(): Promise<void> {
  const have = new Map((await sql`SELECT id, rev, edited, deleted FROM decode_puzzles WHERE builtin`).map(r => [String(r.id), r]));
  for (const p of BUILTIN) {
    const old = have.get(p.id);
    if (old && (old.edited || old.deleted || Number(old.rev) >= BUILTIN_REV)) continue;
    const pictures: string[] = [];
    for (const svg of p.svgs) pictures.push(await addPicture('image/svg+xml', Buffer.from(svg, 'utf8')));
    await sql`INSERT INTO decode_puzzles (id, category, question, answer, variants, explanation, notes, pictures, builtin, rev, created_at)
      VALUES (${p.id}, ${p.category}, ${p.question}, ${p.answer}, ${JSON.stringify(p.variants)}, ${p.explanation}, ${JSON.stringify(p.notes)}, ${JSON.stringify(pictures)}, TRUE, ${BUILTIN_REV}, ${Date.now()})
      ON CONFLICT (id) DO UPDATE SET category = EXCLUDED.category, question = EXCLUDED.question, answer = EXCLUDED.answer, variants = EXCLUDED.variants,
        explanation = EXCLUDED.explanation, notes = EXCLUDED.notes, pictures = EXCLUDED.pictures, rev = EXCLUDED.rev`;
  }
}

const list = (v: unknown): string[] => { try { const a = JSON.parse(String(v)); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
const shape = (r: Record<string, unknown>): EditorPuzzle => ({
  id: String(r.id), category: String(r.category), question: String(r.question), answer: String(r.answer), variants: list(r.variants),
  explanation: String(r.explanation), notes: list(r.notes), pictures: list(r.pictures), enabled: !!r.enabled, builtin: !!r.builtin,
});

export async function allPuzzles(): Promise<EditorPuzzle[]> {
  await ensureSchema();
  return (await sql`SELECT * FROM decode_puzzles WHERE NOT deleted ORDER BY category, created_at, id`).map(shape);
}
export const playablePuzzles = async (): Promise<Puzzle[]> => (await allPuzzles()).filter(p => p.enabled && p.pictures.length === 4);

export async function seenBy(userIds: string[]): Promise<Map<string, number>> {
  await ensureSchema();
  const rows = await sql`SELECT puzzle_id, MAX(at) AS at FROM decode_seen WHERE player_id = ANY(${userIds}) GROUP BY puzzle_id`;
  return new Map(rows.map(r => [String(r.puzzle_id), Number(r.at)]));
}
export async function markSeen(userIds: string[], puzzleId: string): Promise<void> {
  await ensureSchema();
  const at = Date.now();
  for (const id of userIds) await sql`INSERT INTO decode_seen (player_id, puzzle_id, at) VALUES (${id}, ${puzzleId}, ${at}) ON CONFLICT (player_id, puzzle_id) DO UPDATE SET at = EXCLUDED.at`;
}

export async function readPicture(token: string): Promise<{ type: string; bytes: Buffer } | null> {
  await ensureSchema();
  const [r] = await sql`SELECT mime, data FROM decode_pictures WHERE token = ${token}`;
  return r ? { type: String(r.mime), bytes: Buffer.from(r.data as Uint8Array) } : null;
}

// ── The owner's editor ──────────────────────────────────────────────────────────

/** A phone photo, already made small by the app. The type is read from the bytes, not from what the sender says. */
export function decodePicture(dataUrl: unknown): { mime: string; bytes: Buffer } | string {
  const m = typeof dataUrl === 'string' && dataUrl.length < PICTURE_MAX * 2 ? /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl) : null;
  if (!m) return typeof dataUrl === 'string' && dataUrl.length >= PICTURE_MAX * 2 ? 'სურათი 200 KB-ზე დიდია.' : 'ეს სურათი არ არის.';
  const bytes = Buffer.from(m[1]!, 'base64');
  if (bytes.length > PICTURE_MAX) return 'სურათი 200 KB-ზე დიდია.';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', bytes };
  if (bytes.length > 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', bytes };
  return 'მხოლოდ JPEG ან WebP სურათი მიიღება.';
}

export async function uploadPicture(dataUrl: unknown): Promise<{ token: string } | string> {
  const d = decodePicture(dataUrl);
  if (typeof d === 'string') return d;
  await ensureSchema();
  return { token: await addPicture(d.mime, d.bytes) };
}

/** Pictures no puzzle points at (an edit that was never saved, a replaced photo), a day after they came. */
async function dropOrphans(): Promise<void> {
  await sql`DELETE FROM decode_pictures pc WHERE pc.created_at < ${Date.now() - 86_400_000}
    AND NOT EXISTS (SELECT 1 FROM decode_puzzles p WHERE NOT p.deleted AND position(pc.token in p.pictures) > 0)`;
}

const clean = (v: unknown, max: number): string => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export async function savePuzzle(input: unknown): Promise<{ id: string } | string> {
  await ensureSchema();
  const i = (input ?? {}) as Record<string, unknown>;
  const category = String(i.category ?? '');
  if (!CATEGORIES.some(c => c.id === category)) return 'აირჩიე კატეგორია.';
  const question = clean(i.question, 140), answer = clean(i.answer, 60), explanation = clean(i.explanation, 500);
  if (question.length < 5) return 'დაწერე კითხვა.';
  if (answer.length < 2) return 'დაწერე პასუხი.';
  const variants = (Array.isArray(i.variants) ? i.variants : []).map(v => clean(v, 60)).filter(Boolean).slice(0, 20);
  const notes = [0, 1, 2, 3].map(n => clean((Array.isArray(i.notes) ? i.notes : [])[n], 200));
  const pictures = (Array.isArray(i.pictures) ? i.pictures : []).map(String).filter(t => /^[a-f0-9]{32}$/.test(t));
  if (pictures.length !== 4 || new Set(pictures).size !== 4) return 'საჭიროა 4 სხვადასხვა სურათი.';
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM decode_pictures WHERE token = ANY(${pictures})` as any;
  if (Number(n) !== 4) return 'სურათი ვერ მოიძებნა — ატვირთე თავიდან.';
  const enabled = i.enabled !== false;
  let id = typeof i.id === 'string' && i.id ? i.id : '';
  if (id) {
    const done = await sql`UPDATE decode_puzzles SET category = ${category}, question = ${question}, answer = ${answer}, variants = ${JSON.stringify(variants)},
      explanation = ${explanation}, notes = ${JSON.stringify(notes)}, pictures = ${JSON.stringify(pictures)}, enabled = ${enabled}, edited = TRUE
      WHERE id = ${id} AND NOT deleted RETURNING id`;
    if (!done.length) return 'ასეთი თავსატეხი არ არის.';
  } else {
    id = `o-${randomBytes(8).toString('hex')}`;
    await sql`INSERT INTO decode_puzzles (id, category, question, answer, variants, explanation, notes, pictures, enabled, created_at)
      VALUES (${id}, ${category}, ${question}, ${answer}, ${JSON.stringify(variants)}, ${explanation}, ${JSON.stringify(notes)}, ${JSON.stringify(pictures)}, ${enabled}, ${Date.now()})`;
  }
  await dropOrphans();
  return { id };
}

export async function setEnabled(id: string, on: boolean): Promise<void> {
  await ensureSchema();
  await sql`UPDATE decode_puzzles SET enabled = ${on} WHERE id = ${id}`;
}
/** A built-in one stays as a marker, so that it is not written in again. */
export async function deletePuzzle(id: string): Promise<void> {
  await ensureSchema();
  await sql`UPDATE decode_puzzles SET deleted = TRUE WHERE id = ${id}`;
  await sql`DELETE FROM decode_seen WHERE puzzle_id = ${id}`;
  await dropOrphans();
}
