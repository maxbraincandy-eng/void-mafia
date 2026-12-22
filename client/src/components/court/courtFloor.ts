import type { CourtState } from '@/types/court';

const SPEECH = new Set(['accuse', 'defend', 'witness', 'ask', 'evidence', 'lastword']);
export const isSpeech = (phase: string): boolean => SPEECH.has(phase);
/** Who may be heard now. Mirrors the server's courtCanPublish: null = everybody at the table; in a speech the speakers (in a protest the objector). */
export function floorOf(room: Pick<CourtState, 'status' | 'phase' | 'speakers' | 'objection'> | null): string[] | null {
  if (!room || room.status !== 'play' || !isSpeech(room.phase)) return null;
  return room.objection ? [room.objection.by] : room.speakers;
}
