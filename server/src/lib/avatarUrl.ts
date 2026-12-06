import { createHash } from 'crypto';

/**
 * A profile photo is kept as one long `data:image/jpeg;base64,…` string, and a table that put that string in its
 * state sent every player's photo to every player again on every move — tens of kilobytes a face, a few hundred
 * for a full table, for each tap of a button. A table sends this instead: a short address the browser asks for
 * once and then keeps (see routes/avatarRoutes.ts).
 *
 * `v` is a fingerprint of the picture, so a new photo is a new address and an old one never has to be forgotten.
 * What is not a stored photo (a link to somebody else's picture, or nothing) is passed through as it is.
 */
export function lightAvatar(playerId: string | null | undefined, avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;
  // Only what the route would serve is given an address; anything else (another format, a link) goes as it always did.
  if (!playerId || !SERVABLE.test(avatarUrl)) return avatarUrl;
  return `/api/avatar/${encodeURIComponent(playerId)}?v=${avatarVersion(avatarUrl)}`;
}

const SERVABLE = /^data:image\/(?:jpeg|png|webp|gif);base64,/;

/** A short fingerprint of a stored picture. */
export function avatarVersion(dataUrl: string): string {
  return createHash('md5').update(dataUrl).digest('hex').slice(0, 10);
}

/** What the browser needs to show a stored picture, or null when it is not a picture we are willing to serve. */
export function decodeAvatar(dataUrl: string | null | undefined): { type: string; bytes: Buffer } | null {
  // Raster formats only: a stored SVG could carry script, and nothing here needs one.
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl ?? '');
  if (!m) return null;
  const bytes = Buffer.from(m[2]!, 'base64');
  return bytes.length ? { type: m[1]!, bytes } : null;
}
