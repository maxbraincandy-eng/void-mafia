import type { MfnState } from '@/types/mfn';

/**
 * Who may be heard at this moment. Mirrors the server's mfnCanPublish: the lobby and the results everybody; the general discussion the living
 * (who are not silenced); a personal turn or a last word ONLY that speaker; the deal, the night, the morning, the vote and the verdict nobody.
 */
export type VoiceMode = { kind: 'all' } | { kind: 'one'; id: string } | { kind: 'team' } | { kind: 'none' };

export function voiceMode(room: Pick<MfnState, 'status' | 'phase' | 'turn'> & { night?: number; settings?: { roles: string[] } } | null): VoiceMode {
  if (!room || room.status !== 'play') return { kind: 'all' };
  if (room.phase === 'discuss') return { kind: 'all' };
  if (room.phase === 'night' && room.night === 0 && room.settings?.roles.includes('don')) return { kind: 'team' };   // Don mode: the mafia plans by voice
  if ((room.phase === 'turn' || room.phase === 'last' || room.phase === 'defend') && room.turn) return { kind: 'one', id: room.turn.speaker };
  return { kind: 'none' };
}

/** May this phone's microphone be open now? `alive` = still in the game; `silenced` = the Lady's pick (never in a discussion or a turn of his own). */
export function mayPublish(mode: VoiceMode, room: Pick<MfnState, 'status'> | null, meId: string, playing: boolean, alive: boolean, silenced: boolean, role?: string | null): boolean {
  if (!playing) return false;
  if (mode.kind === 'team') return alive && (role === 'mafia' || role === 'don');   // the Spy hears them, cannot talk
  if (mode.kind === 'none') return false;
  if (mode.kind === 'one') return mode.id === meId && !silenced;
  if (!room || room.status !== 'play') return true;
  return alive && !silenced;
}

/** The sound to let through on the receiving side: everything, nothing, or one identity. */
export const listenRule = (mode: VoiceMode, role?: string | null): { muted: boolean; only: string | null } =>
  mode.kind === 'team' ? { muted: !(role === 'mafia' || role === 'don' || role === 'spy'), only: null } : mode.kind === 'none' ? { muted: true, only: null } : mode.kind === 'one' ? { muted: false, only: mode.id } : { muted: false, only: null };
