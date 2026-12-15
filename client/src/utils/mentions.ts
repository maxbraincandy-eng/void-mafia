/** @[Display Name](profileId) mention tokens. Mirrors server/src/services/mentionCore.ts. */
export const MENTION_TOKEN_RE = /@\[([^\]]{1,40})\]\(([^)\s]{1,64})\)/g;

export function mentionsToPlain(text: string): string {
  return (text ?? '').replace(MENTION_TOKEN_RE, '@$1');
}

export function sanitizeMentionName(name: string): string {
  return name.replace(/[\][()\r\n]/g, '').trim().slice(0, 40) || '?';
}

export function makeMentionToken(name: string, id: string): string {
  return `@[${sanitizeMentionName(name)}](${id})`;
}
