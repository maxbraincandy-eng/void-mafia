/** How many of these profile ids are admins/owners (guests, bots and unknown ids never count; each id once). */
export function countAdmins(ids: ReadonlyArray<string | null | undefined>, levelOf: (id: string) => string | null | undefined): number {
  const seen = new Set<string>();
  for (const id of ids) if (id && levelOf(id)) seen.add(id);
  return seen.size;
}
