import { prepRole, type PrepRole } from '../../lib/bnkTurnVoice';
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

/**
 * The sound to let through on the receiving side: everything (`only: null`), nothing (`muted`), or exactly a SET of identities. `team` = the ids of the
 * mafia team as THIS viewer knows them (his mates; a Mafia/Don adds nobody else), so at night 0 of Don mode a Mafia hears exactly the Mafia team and the
 * Spy exactly the killers; everybody else hears nothing (and the server relay does not even send them the packets: mfnMayHear).
 */
export const listenRule = (mode: VoiceMode, role?: string | null, team: readonly string[] = []): { muted: boolean; only: string[] | null } =>
  mode.kind === 'team' ? (role === 'mafia' || role === 'don' || role === 'spy' ? { muted: false, only: [...team] } : { muted: true, only: null })
    : mode.kind === 'none' ? { muted: true, only: null } : mode.kind === 'one' ? { muted: false, only: [mode.id] } : { muted: false, only: null };

/**
 * What this phone must prepare for (pure, tested): his own personal turn / defence / last word is on ('now'), he speaks after the current one ('next'), or —
 * Don mode's night 0, the mafia's planning by voice — every living Mafia / Don prepares during the deal ('next') and when the night opens ('now').
 * The rules of the preparation itself are the Bunker's (lib/bnkTurnVoice.ts).
 */
export function mfnPrepRole(room: (Pick<MfnState, 'status' | 'phase' | 'turn' | 'nextSpeaker' | 'night'> & { settings: { roles: string[] }; me: Pick<MfnState['me'], 'playing' | 'alive' | 'role'> }) | null, meId: string, spectator: boolean): PrepRole | null {
  if (!room || room.status !== 'play' || spectator || !room.me.playing) return null;
  const killer = room.me.alive && (room.me.role === 'mafia' || room.me.role === 'don');
  const donGame = room.settings.roles.includes('don');
  if (donGame && killer && room.phase === 'deal') return 'next';
  const mode = voiceMode(room);
  if (mode.kind === 'team') return killer ? 'now' : null;
  return prepRole({ me: meId, speakerId: mode.kind === 'one' ? mode.id : null, nextId: room.nextSpeaker ?? null, playing: room.me.playing, spectator });
}

