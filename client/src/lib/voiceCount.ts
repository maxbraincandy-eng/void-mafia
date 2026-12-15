/**
 * The number shown in the voice bar ("ხმა ჩართულია · N"): the people who are really in the room for the others —
 * every remote participant who is not hidden, plus yourself only when you can speak.
 *
 * A listen-only watcher is not counted (he is not a voice in the room), and an owner/admin watching unseen is not
 * counted by anybody else (lib/stealth.ts on the server). LiveKit's own `numParticipants` includes the local
 * participant and, for old tokens, hidden ones — so it is never shown as it is.
 */
export function voiceHeadcount(remotes: ReadonlyArray<{ hidden?: boolean }>, localCanPublish: boolean): number {
  let n = localCanPublish ? 1 : 0;
  for (const r of remotes) if (!r.hidden) n++;
  return n;
}
