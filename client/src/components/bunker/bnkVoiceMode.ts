import type { BnkState } from '@/types/bnk';

/**
 * Who may be heard at this moment. Mirrors the server's bnkCanPublish: in the lobby and the results everybody; in the open discussion the
 * players still in the game; in a one-person turn (speech, defense, last word) ONLY that speaker; in every other phase nobody.
 */
export type VoiceMode = { kind: 'all' } | { kind: 'one'; id: string } | { kind: 'none' };

export function voiceMode(room: Pick<BnkState, 'status' | 'phase' | 'speaker'> | null): VoiceMode {
  if (!room || room.status !== 'play') return { kind: 'all' };
  if (room.phase === 'discussion') return { kind: 'all' };
  if ((room.phase === 'speech' || room.phase === 'defense' || room.phase === 'last') && room.speaker) return { kind: 'one', id: room.speaker.id };
  return { kind: 'none' };
}

/** May this phone's microphone be open now? `alive` = still at the table (the expelled only speak their last word). */
export function mayPublish(mode: VoiceMode, room: Pick<BnkState, 'status'> | null, meId: string, playing: boolean, alive: boolean): boolean {
  if (!playing) return false;
  if (mode.kind === 'none') return false;
  if (mode.kind === 'one') return mode.id === meId;
  return !room || room.status !== 'play' || alive;
}

/** The sound to let through on the receiving side: everything, nothing, or one identity. */
export const listenRule = (mode: VoiceMode): { muted: boolean; only: string | null } =>
  mode.kind === 'none' ? { muted: true, only: null } : mode.kind === 'one' ? { muted: false, only: mode.id } : { muted: false, only: null };
