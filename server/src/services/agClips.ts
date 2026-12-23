/**
 * The owner's own recordings for «არისტოკრატები და გლეხები»: one clip per phrase or effect id, kept in the database.
 * Without a clip the phones synthesize the sound themselves, so this table may be empty.
 */
import { sql } from '../db.js';
import { SHOUTS, REPLIES, SFX, type Phrase } from './agPhrases.js';

/** Five seconds of AAC is well under 100 KB and of 22 kHz mono WAV about 220 KB. */
export const CLIP_MAX_BYTES = 300 * 1024;
export const CLIP_MIN_BYTES = 200;

export const CLIP_GROUPS: ReadonlyArray<{ group: 'shout' | 'reply' | 'sfx'; items: readonly Phrase[] }> = [
  { group: 'shout', items: SHOUTS }, { group: 'reply', items: REPLIES }, { group: 'sfx', items: SFX },
];
const IDS = new Set(CLIP_GROUPS.flatMap(g => g.items.map(x => x.id)));
export const isClipId = (id: unknown): id is string => typeof id === 'string' && IDS.has(id);

/** Only containers that both iPhone and Android play, told by their own first bytes and never by what the sender claims. */
export function sniffAudio(b: Buffer): 'audio/mp4' | 'audio/wav' | 'audio/mpeg' | null {
  if (b.length < 12) return null;
  if (b.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2)) return 'audio/mpeg';
  return null;
}

let ready: Promise<void> | null = null;
export function ensureClipSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS ag_voice_clips (phrase_id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL, version BIGINT NOT NULL, updated_by TEXT NOT NULL)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

/** phrase id → version (part of the clip's address, so an old one is never served from a cache). */
export async function clipVersions(): Promise<Record<string, number>> {
  await ensureClipSchema();
  const rows = await sql`SELECT phrase_id, version FROM ag_voice_clips` as any[];
  return Object.fromEntries(rows.filter(r => IDS.has(String(r.phrase_id))).map(r => [String(r.phrase_id), Number(r.version)]));
}

export async function readClip(id: string): Promise<{ mime: string; bytes: Buffer } | null> {
  if (!isClipId(id)) return null;
  await ensureClipSchema();
  const [r] = await sql`SELECT mime, data FROM ag_voice_clips WHERE phrase_id = ${id}` as any[];
  return r ? { mime: String(r.mime), bytes: Buffer.from(r.data) } : null;
}

export class ClipError extends Error {}

/** The caller has already checked that `by` is the owner. */
export async function saveClip(id: unknown, data: unknown, by: string, now: number = Date.now()): Promise<number> {
  if (!isClipId(id)) throw new ClipError('ასეთი ფრაზა არ არის.');
  const bytes = Buffer.isBuffer(data) ? data : data instanceof Uint8Array ? Buffer.from(data) : data instanceof ArrayBuffer ? Buffer.from(new Uint8Array(data)) : null;
  if (!bytes || bytes.length < CLIP_MIN_BYTES) throw new ClipError('ჩანაწერი ცარიელია.');
  if (bytes.length > CLIP_MAX_BYTES) throw new ClipError('ჩანაწერი ძალიან დიდია (მაქს. 5 წამი).');
  const mime = sniffAudio(bytes);
  if (!mime) throw new ClipError('აუდიოს ფორმატი არ არის მხარდაჭერილი.');
  await ensureClipSchema();
  await sql`INSERT INTO ag_voice_clips (phrase_id, mime, data, version, updated_by) VALUES (${id}, ${mime}, ${bytes}, ${now}, ${by})
    ON CONFLICT (phrase_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, version = EXCLUDED.version, updated_by = EXCLUDED.updated_by`;
  return now;
}

export async function deleteClip(id: unknown): Promise<void> {
  if (!isClipId(id)) throw new ClipError('ასეთი ფრაზა არ არის.');
  await ensureClipSchema();
  await sql`DELETE FROM ag_voice_clips WHERE phrase_id = ${id}`;
}
