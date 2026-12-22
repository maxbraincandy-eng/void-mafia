/**
 * სენსეის კუჭები, ორნი — the way into a room of two, on the shared table entry (components/ui/tableEntry). The adapter:
 * its accent, its store (room-family, mirrored by roomEntryStore) and what its list item carries (the level). `sensei:create`
 * takes only the level the host is on; the host moves it in the lobby, so the create screen is the private switch.
 */
import { TableEntry, type EntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import type { CoopListItem, CoopWatchItem } from '@/types/senseiCoop';
import { levelAt } from './senseiLevels';
import * as T from './senseiText';
import { C } from './senseiUi';

type Room = CoopListItem & { status: string; isPrivate?: boolean };
type Watch = CoopWatchItem & { isPrivate?: boolean };

/** The level the host is on, told by the screen that mounts the entry (the server takes it at `sensei:create`). */
let hostLevel = 0;

export const levelName = (index: number): string => { const { world, stage } = levelAt(index); return `${world}-${stage} · ${T.WORLDS[world - 1]!.stages[stage - 1]!.name}`; };

const useSenseiEntry = roomEntryStore<ReturnType<typeof useSenseiCoopStore.getState>, Room, Watch>(useSenseiCoopStore, {
  listStatus: 'lobby',
  create: (s, nick) => s.createRoom(nick, hostLevel),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateRoom(code, nick),
});

export const senseiAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'sensei', name: 'სენსეის კუჭები (ორნი)', accent: C.gold, accent2: '#e0842a',
  store: useSenseiEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'playing' },
  roomChips: r => [{ icon: 'target', label: levelName(r.level) }],
  createFields: [],
  texts: { playText: 'სენსეი და ყაველა ერთ დონეზე — შეუერთდი ოთახს ან შექმენი ახალი, ხმით.' },
};

/** The entry itself; the frame around it (the Scrim with its back button) is the game's. */
export function SenseiEntry({ level, host }: { level: number; host?: EntryHost }) {
  hostLevel = level;
  return <TableEntry host={host} adapter={senseiAdapter} onDone={() => {}} onRecord={() => {}} />;
}
