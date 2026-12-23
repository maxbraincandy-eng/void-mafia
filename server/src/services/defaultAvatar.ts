import { sql } from '../db.js';

/**
 * A player who has not uploaded a picture gets one of the Void portraits (client/public/avatars/void-NN.webp).
 * The database does it, so every way an account is made or a photo is removed is covered, and an uploaded picture
 * is never looked at: the trigger only fills an empty `avatar_url`. Which portrait follows from the player's id —
 * spread evenly, and the same one comes back if a photo is uploaded and later removed.
 */
export const DEFAULT_AVATARS = 11;
export const DEFAULT_AVATAR_PREFIX = '/avatars/void-';
export const isDefaultAvatar = (url: string | null | undefined): boolean => !!url && url.startsWith(DEFAULT_AVATAR_PREFIX);

export async function ensureDefaultAvatars(): Promise<number> {
  await sql`
    CREATE OR REPLACE FUNCTION vm_default_avatar() RETURNS trigger AS $$
    BEGIN
      -- never over a picture: an uploaded one (avatar_url), nor an old account's link kept in the text field
      IF (NEW.avatar_url IS NULL OR NEW.avatar_url = '') AND COALESCE(NEW.avatar, '') !~* '^(https?://|data:image/)' THEN
        NEW.avatar_url := '/avatars/void-' || lpad(((('x' || substr(md5(NEW.id), 1, 7))::bit(28)::int % 11) + 1)::text, 2, '0') || '.webp';
      END IF;
      RETURN NEW;
    END
    $$ LANGUAGE plpgsql`;
  await sql`DROP TRIGGER IF EXISTS players_default_avatar ON players`;
  await sql`CREATE TRIGGER players_default_avatar BEFORE INSERT OR UPDATE OF avatar_url ON players FOR EACH ROW EXECUTE FUNCTION vm_default_avatar()`;
  // The accounts that are already there: only the empty ones (the trigger writes the portrait).
  const filled = await sql`UPDATE players SET avatar_url = '' WHERE (avatar_url IS NULL OR avatar_url = '') AND COALESCE(avatar, '') !~* '^(https?://|data:image/)' RETURNING id`;
  return filled.length;
}

/** Every account, for the start-up log: how many show their own picture and how many one of ours. */
export async function avatarCounts(): Promise<{ total: number; own: number; portraits: number }> {
  const [r] = await sql`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE avatar_url IS NOT NULL AND avatar_url <> '' AND avatar_url NOT LIKE '/avatars/void-%')::int AS own,
           COUNT(*) FILTER (WHERE avatar_url LIKE '/avatars/void-%')::int AS portraits
      FROM players` as any[];
  return { total: r.total, own: r.own, portraits: r.portraits };
}
