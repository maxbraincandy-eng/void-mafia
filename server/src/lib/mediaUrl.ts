import { createHash } from 'crypto';

/**
 * A post's picture, a voice post's sound and a story's picture are kept in the database as one long `data:…;base64,…`
 * string each — up to 680 KB a picture, 9 MB a recording — and the feed sent them inside its answer: twenty posts were
 * megabytes, and the screen stayed empty until all of it had come down a phone's connection. The feed sends this
 * instead: a short address (the same idea as profile photos, lib/avatarUrl.ts) that the page fetches by itself, in
 * parallel, once — the answer is the words, at once, and the pictures arrive as they come.
 *
 * `v` fingerprints the content, so a changed picture is a new address and an old one may be kept for good.
 * Whatever is not a stored picture or sound (a link, nothing) — and anything of a post that is not public — goes as it
 * always did.
 */
const IMAGE = /^data:image\/(?:jpeg|png|webp|gif);base64,/;
const AUDIO = /^data:audio\/(?:webm|ogg|mp4|mpeg|mp3|wav|aac|x-m4a|m4a)(?:;[a-z0-9=._+-]+)*;base64,/i;

/** A cheap fingerprint: the length and the two ends (hashing nine megabytes on every feed would cost more than it saves). */
export function mediaVersion(dataUrl: string): string {
  return dataUrl.length.toString(36) + createHash('md5').update(dataUrl.slice(0, 3000)).update(dataUrl.slice(-3000)).digest('hex').slice(0, 8);
}

export interface Servable { servable: boolean }

/** `slot`: "i0".."i5" for a post's pictures, "a" for its recording. */
export function lightPostMedia(postId: string, slot: string, value: string | null | undefined, servable: boolean): string | null {
  if (!value) return null;
  if (!servable || !postId || postId.length > 80) return value;
  if (slot === 'a' ? !AUDIO.test(value) : !IMAGE.test(value)) return value;
  return `/api/media/post/${encodeURIComponent(postId)}/${slot}?v=${mediaVersion(value)}`;
}

export function lightStoryImage(storyId: string, value: string | null | undefined): string | null {
  if (!value) return null;
  if (!storyId || storyId.length > 80 || !IMAGE.test(value)) return value;
  return `/api/media/story/${encodeURIComponent(storyId)}?v=${mediaVersion(value)}`;
}

/** What a browser needs to show a stored picture or play a stored sound, or null when it is not one we serve. */
export function decodeMedia(dataUrl: string | null | undefined): { type: string; bytes: Buffer } | null {
  if (!dataUrl) return null;
  const head = dataUrl.slice(0, 120);
  const sep = head.indexOf(';base64,');
  if (sep < 0) return null;
  const type = head.slice(5, sep).split(';')[0]!.toLowerCase();
  if (!(IMAGE.test(dataUrl) || AUDIO.test(dataUrl))) return null;
  const bytes = Buffer.from(dataUrl.slice(sep + 8), 'base64');
  return bytes.length ? { type, bytes } : null;
}

/** A post's pictures, as the feed lists them: the "image_urls" array when there is one, else the single column. */
export function postImages(imageUrls: unknown, single: string | null): string[] {
  if (typeof imageUrls === 'string' && imageUrls) {
    try { const a = JSON.parse(imageUrls); if (Array.isArray(a)) return a.filter(x => typeof x === 'string' && x); } catch { /* the single column */ }
  }
  return single ? [single] : [];
}
