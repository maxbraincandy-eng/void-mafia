/** How many of these profile ids are admins — the green names. Owners are not counted, nor guests, bots, senior moderators or unknown ids; each id once. */
export function countAdmins(ids: ReadonlyArray<string | null | undefined>, levelOf: (id: string) => string | null | undefined): number {
  const seen = new Set<string>();
  for (const id of ids) { const l = id ? levelOf(id) : null; if (id && l === 'admin') seen.add(id); }
  return seen.size;
}
