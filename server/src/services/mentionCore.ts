/** Pure @mention parsing. Token format: @[Display Name](profileId). Mirrored in client/src/utils/mentions.ts. */
export const MENTION_TOKEN_RE = /@\[([^\]]{1,40})\]\(([^)\s]{1,64})\)/g;
export const LEGACY_MENTION_RE = /@([a-zA-Z0-9_.Ⴀ-ჿ-]{2,24})/g;
export const MAX_MENTIONS = 8;

/** Replace tokens with `@Name` for plain-text contexts. */
export function mentionsToPlain(text: string): string {
  return (text ?? '').replace(MENTION_TOKEN_RE, '@$1');
}

export function extractMentionIds(text: string): string[] {
  const ids = [...(text ?? '').matchAll(MENTION_TOKEN_RE)].map(m => m[2]!);
  return [...new Set(ids)].slice(0, MAX_MENTIONS);
}

/** Legacy plain `@name` (tokens are stripped first so their names are not re-read). */
export function extractLegacyNames(text: string): string[] {
  const stripped = (text ?? '').replace(MENTION_TOKEN_RE, ' ');
  const names = [...stripped.matchAll(LEGACY_MENTION_RE)].map(m => m[1]!.toLowerCase());
  return [...new Set(names)].slice(0, MAX_MENTIONS);
}

export function sanitizeMentionName(name: string): string {
  return name.replace(/[\][()\r\n]/g, '').trim().slice(0, 40);
}
