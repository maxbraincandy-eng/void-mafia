/**
 * ვინ თქვა? — the way in, on the shared table entry (components/ui/tableEntry). The game keeps its match in the component
 * (`ws:state` / the acks), so this file is the adapter plus a ~40-line store facade over the existing `ws:list`, `ws:create`
 * and `ws:join` events. Every ack goes to the game through `wsBridge.apply`, exactly as its own buttons did.
 * No `ws:spectate` / `ws:watch_list` on the server: `canWatch: false`.
 */
import { create } from 'zustand';
import { socket } from '@/lib/socket';
import { withPrivacy } from '@/lib/tablePrivacy';
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import type { BaseRoom, WatchRoom } from '@/components/ui/tableEntry';

interface WsListItem { id: string; code: string; hostName: string; players: number; maxPlayers: number; status: string }

/** The game registers how it takes a server answer (it puts the state on screen); the facade calls it for create / join. */
export const wsBridge: { apply: ((res: any) => boolean) | null } = { apply: null };

const toRoom = (r: WsListItem): BaseRoom => ({ id: r.id, code: r.code, hostName: r.hostName, playerCount: r.players, maxPlayers: r.maxPlayers, status: r.status });
let listening = false;

interface WsEntryStore {
  matchList: BaseRoom[]; watchList: WatchRoom[]; error: string | null; isLoading: boolean;
  fetchList: () => Promise<void>; fetchWatchList: () => Promise<void>;
  createMatch: (nickname: string) => Promise<void>; joinMatch: (code: string, nickname: string) => Promise<void>;
  spectateMatch: () => Promise<boolean>; clearError: () => void;
}

export const useWsEntryStore = create<WsEntryStore>((set) => {
  const answer = (res: any): void => {
    const ok = wsBridge.apply ? wsBridge.apply(res) : !!res?.ok;
    set({ isLoading: false, error: ok ? null : (res?.error ?? 'ვერ მოხერხდა.') });
  };
  return {
    matchList: [], watchList: [], error: null, isLoading: false,
    fetchList: () => new Promise<void>(done => {
      if (!listening) { listening = true; (socket as any).on('ws:list_update', (l: WsListItem[]) => set({ matchList: l.map(toRoom) })); }
      (socket as any).emit('ws:list', (res: any) => { if (res?.ok) set({ matchList: (res.data as WsListItem[]).map(toRoom) }); done(); });
    }),
    fetchWatchList: async () => { /* no watching */ },
    createMatch: nickname => new Promise<void>(done => { set({ isLoading: true, error: null }); (socket as any).emit('ws:create', withPrivacy('ws:create', { nickname }), (r: any) => { answer(r); done(); }); }),
    joinMatch: (code, nickname) => new Promise<void>(done => { set({ isLoading: true, error: null }); (socket as any).emit('ws:join', { code, nickname }, (r: any) => { answer(r); done(); }); }),
    spectateMatch: async () => false,
    clearError: () => set({ error: null }),
  };
});

export const whoSaidAdapter: TableEntryAdapter<BaseRoom, WatchRoom> = {
  prefix: 'ws', name: 'ვინ თქვა?', accent: '#a855f7', accent2: '#6d28d9',
  store: useWsEntryStore as unknown as TableEntryAdapter<BaseRoom, WatchRoom>['store'],
  canWatch: false, codeLength: 5, filters: ['waiting'],
  accept: r => r.status === 'waiting',
  roomChips: () => [],
  createFields: [],
};

export function WhoSaidEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={whoSaidAdapter} onDone={onDone} onRecord={onRecord} />;
}
