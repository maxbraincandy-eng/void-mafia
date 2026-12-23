/** The Void portrait the server gives to a player with no picture of their own (server/src/services/defaultAvatar.ts). */
export const isDefaultAvatar = (url: string | null | undefined): boolean => !!url && url.startsWith('/avatars/void-');
