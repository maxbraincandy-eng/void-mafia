/**
 * «ახალი წლის ღამე»: one official meetup in the live events, 31 December 23:30 Tbilisi, hosted by the owner.
 *
 * It is written once (a fixed id), goes live by itself at its time — so people get in even if the owner is late — and stays
 * open until 02:00 with or without a speaker. The owner may still edit or cancel it before; a cancelled one stays cancelled.
 *
 * `now` is a parameter for the tests only.
 */
import { sql } from '../db.js';

export const NY_PARTY = {
  id: 'ny_party_2027',
  title: 'ახალი წლის ღამე 🎆',
  description: '31 დეკემბერს, 23:30-ზე შემოდი! ხელი აიწიე და სადღეგრძელო თქვი. 00:00-ზე ფეიერვერკი ერთად.',
  createFrom: Date.parse('2026-12-11T00:00:00+04:00'),
  startsAt: Date.parse('2026-12-31T23:30:00+04:00'),
  midnight: Date.parse('2027-01-01T00:00:00+04:00'),
  closesAt: Date.parse('2027-01-01T02:00:00+04:00'),
  /** how long before the night the banner already tells about it */
  announceMs: 8 * 86_400_000,
} as const;

/** While this is true the party is not ended for having no speaker. */
export const isOpenPartyNight = (eventId: string, now = Date.now()): boolean => eventId === NY_PARTY.id && now < NY_PARTY.closesAt;

/** Write the party down, once. Nothing to do out of season, and with no owner account it waits. */
export async function ensureNewYearParty(now = Date.now()): Promise<'created' | 'exists' | 'no_owner' | 'out_of_season'> {
  if (now < NY_PARTY.createFrom || now >= NY_PARTY.closesAt) return 'out_of_season';
  const [have] = await sql`SELECT 1 FROM community_events WHERE id = ${NY_PARTY.id}` as any[];
  if (have) return 'exists';
  const [owner] = await sql`SELECT id FROM players WHERE moderator_level = 'owner' AND id NOT LIKE 'guest\\_%' ORDER BY joined_at, id LIMIT 1` as any[];
  if (!owner) return 'no_owner';
  const made = await sql`
    INSERT INTO community_events (id, title, description, category, event_at, created_by, created_at, field, speaker_title, duration_min, cover, capacity)
    VALUES (${NY_PARTY.id}, ${NY_PARTY.title}, ${NY_PARTY.description}, 'other', ${NY_PARTY.startsAt}, ${owner.id}, ${now}, '', '',
            ${Math.round((NY_PARTY.closesAt - NY_PARTY.startsAt) / 60_000)}, 'p:nebula', 0)
    ON CONFLICT (id) DO NOTHING RETURNING id` as any[];
  if (!made.length) return 'exists';
  await sql`INSERT INTO community_event_participants (event_id, player_id, joined_at) VALUES (${NY_PARTY.id}, ${owner.id}, ${now}) ON CONFLICT DO NOTHING`;
  return 'created';
}

/** At its time the party goes on air by itself. True once: when this call did it. */
export async function autoStartParty(now = Date.now()): Promise<boolean> {
  if (now >= NY_PARTY.closesAt || now < NY_PARTY.createFrom) return false;
  const done = await sql`
    UPDATE community_events SET status = 'live', started_at = ${now}
    WHERE id = ${NY_PARTY.id} AND status = 'scheduled' AND event_at <= ${now} RETURNING id` as any[];
  return done.length > 0;
}
