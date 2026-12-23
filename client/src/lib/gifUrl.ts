/** A message that is a link to a GIF on a provider's media host (the server accepts only these: lib/gifCdn.ts). */
export const isGifUrl = (s: string | null | undefined): boolean =>
  !!s && /^https:\/\/([a-z0-9-]+\.)*(klipy\.com|klipy\.co|giphy\.com|tenor\.com)\/\S*$/i.test(s);
