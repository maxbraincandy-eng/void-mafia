/**
 * Admins and the owner are asked, every time they sit down to watch a table, whether the others may see them there.
 * The screen that asks is mounted once in the app (components/ui/WatchChoice.tsx) and registers itself here; socket.ts
 * holds the "watch" request until it has been answered.
 */
type Asker = () => Promise<void>;
let asker: Asker | null = null;
export function setWatchChoiceAsker(fn: Asker | null): void { asker = fn; }
let settled = false;
export function askWatchChoice(): Promise<void> { return asker && !settled ? asker() : Promise.resolve(); }
/** Nothing to choose (the owner entering a private room is always unseen): run `fn` without the question. */
export async function withoutWatchChoice<T>(fn: () => Promise<T>): Promise<T> {
  settled = true;
  try { return await fn(); } finally { settled = false; }
}
