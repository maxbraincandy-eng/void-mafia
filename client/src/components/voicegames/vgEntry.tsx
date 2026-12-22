/**
 * The voice party games (Auction, Bunker, Azazel, Gallery, Gossip, Guess, Ludo-King, Telephone, Trust) on the shared table
 * entry (components/ui/tableEntry). Their stores are the "room family" (`list`, `createRoom() -> boolean`, `busy`), so this
 * file is the ~10-line facade that gives them the `EntryStoreState` shape, plus the small wrappers every one of them uses:
 *   entryStore(useXStore)  -> the store the shared TableEntry reads
 *   VgEntryScreen          -> the "rooms" step inside the game's own full-screen shell (keeps the "room closed" notice)
 *   VgWaiting              -> the lobby (TableWaitingRoom) fed from the game's state
 *   VgSeatBar              -> a watcher's "take a seat" bar (TakeSeatBar) or the plain spectator banner
 * Nothing here is game-specific; each game keeps its own accent, copy, settings and test-ids in its `<game>Entry.tsx`.
 */
import { useState, type ReactNode } from 'react';
import type { StoreApi, UseBoundStore } from 'zustand';
import { TableEntry, TableWaitingRoom, useEntryHost, type EntryStoreHook, type EntryStoreState, type StatusRules, type RoomChip, type TableEntryAdapter, type WaitPlayer } from '@/components/ui/tableEntry';
import { geError } from '@/components/ui/tableEntry/entryLogic';
import { SpectatorBanner, TakeSeatBar, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { seatOffer } from '@/lib/tableSeat';
import { useAuthStore } from '@/store/authStore';
import { VgShell } from './vgUi';

/** The words of the room-family servers: `lobby`, then the game, then `results`. */
export const VG_STATUS: StatusRules = { isLobby: s => s === 'lobby', isLive: s => s !== 'lobby' && s !== 'results' };

interface RoomStore {
  list: any[]; watchList: any[]; busy: boolean; error: string | null; clearError: () => void;
  fetchList: () => unknown; fetchWatchList: () => unknown;
  createRoom: (nick: string) => unknown; joinRoom: (code: string, nick: string) => unknown; spectateMatch: (code: string, nick: string) => unknown;
}

/** A room-family store seen as the shape the shared entry reads (`matchList`, `isLoading`, `createMatch`, ...). */
export function entryStore<R extends { id: string }>(use: UseBoundStore<StoreApi<any>>): EntryStoreHook<any, any> {
  const view = (s: RoomStore): EntryStoreState<any, any> => ({
    matchList: s.list, watchList: s.watchList, error: s.error, isLoading: s.busy, clearError: s.clearError,
    fetchList: async () => { await s.fetchList(); }, fetchWatchList: async () => { await s.fetchWatchList(); },
    createMatch: async nick => { await s.createRoom(nick); }, joinMatch: async (c, n) => { await s.joinRoom(c, n); },
    spectateMatch: async (c, n) => !!(await s.spectateMatch(c, n)),
  });
  const hook = (<T,>(sel: (s: EntryStoreState<any, any>) => T) => use((s: RoomStore) => sel(view(s)))) as EntryStoreHook<any, any>;
  hook.getState = () => view(use.getState());
  return hook;
}

/** The adapter fields every voice game shares (no engine settings: the host chooses them in the lobby). */
export const vgAdapter = <R extends { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string }, W extends R & { spectatorCount: number }>(
  a: Omit<TableEntryAdapter<R, W>, 'store' | 'status' | 'createFields'> & { store: UseBoundStore<StoreApi<any>> },
): TableEntryAdapter<R, W> => ({ status: VG_STATUS, createFields: [], ...a, store: entryStore(a.store) as TableEntryAdapter<R, W>['store'] });

/** The "rooms" step: the shared entry inside the game's shell. `plate` puts it on a dark panel for a light page (Gossip). */
export function VgEntryScreen({ adapter, store, onBack, sub, ink = '#fff', mute, plate }: {
  adapter: TableEntryAdapter<any, any>; store: UseBoundStore<StoreApi<any>>; onBack: () => void; sub: string; ink?: string; mute?: string; plate?: boolean;
}) {
  const closed = store((s: { closed: boolean }) => s.closed);
  const eh = useEntryHost({ title: 'ოთახები', sub }, onBack);
  const entry = <TableEntry host={eh.host} adapter={adapter} onDone={() => { /* the room is in the store: the game switches to it */ }} onRecord={() => { /* no "recent" list for dock games */ }} />;
  return (
    <VgShell title={eh.title} sub={eh.sub} onClose={eh.onBack} back ink={ink} mute={mute}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 24px', gap: 12 }} data-testid={`${adapter.prefix}-rooms`}>
          {closed && <p className="font-mono text-center" role="alert" onClick={() => store.getState().clearClosed()} style={{ fontSize: 13, color: '#ffe9b0', margin: 0, padding: '10px 12px', borderRadius: 12, background: 'rgba(40,28,4,.82)', border: '1px solid rgba(255,210,74,.5)' }}>ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.</p>}
          {plate ? <div style={{ padding: 12, borderRadius: 20, background: 'rgba(16,20,38,.9)', border: '1px solid rgba(255,255,255,.14)' }}>{entry}</div> : entry}
        </div>
      </div>
    </VgShell>
  );
}

/** What the lobby needs of a player; every voice game's seat has these. */
export type VgSeat = WaitPlayer & { bot?: boolean };

/** The lobby of a voice game, on the shared waiting room. The game's own settings go in `settings` (shown to everybody, only the host edits). */
export function VgWaiting<P extends VgSeat>({ prefix, accent, accent2, room, players, chips, minPlayers, settings, intro, startLabel, onStart, onPick, error, clearError, bots, rowExtra, hideInvite, teams, layout = 'seats', onSwitchTeam, minPerTeam = 0, plate }: {
  prefix: string; accent: string; accent2?: string;
  room: { code: string; hostId: string; myUserId: string; maxPlayers: number; amSpectator: boolean };
  players: P[]; chips: RoomChip[]; minPlayers: number; settings?: ReactNode; intro?: ReactNode; startLabel?: string;
  onStart: () => void; onPick: (p: P) => void; error: string | null; clearError: () => void;
  /** Bots the host may seat (Bunker, Azazel, Gossip, Auction): `add` is hidden while the table is full. */
  bots?: { add: () => unknown; remove: (id: string) => unknown };
  rowExtra?: (p: P) => ReactNode; hideInvite?: boolean; /** a dark panel behind it, for a light page (Gossip) */ plate?: boolean;
  layout?: 'none' | 'seats' | 'teams'; minPerTeam?: number; teams?: { name: string; color: string; bg: string; border: string }[]; onSwitchTeam?: () => void;
}) {
  const isHost = room.hostId === room.myUserId;
  const seated = players.map((p, i) => ({ ...p, seat: p.seat ?? i }));
  const room_ = (
    <TableWaitingRoom<P>
      prefix={prefix} accent={accent} accent2={accent2} layout={layout} teams={teams} onSwitchTeam={onSwitchTeam} rule={{ minPlayers, minPerTeam }}
      code={room.code} hostId={room.hostId} myUserId={room.myUserId} maxPlayers={room.maxPlayers} players={seated} chips={chips}
      amSpectator={room.amSpectator} isHost={isHost} error={error ? geError(error) : null} onClearError={clearError} onPick={onPick} onStart={onStart} startLabel={startLabel} hideInvite={hideInvite}
      intro={intro} belowPlayers={<>{settings}{bots && <BotLine players={players} />}</>}
      hostExtras={bots && players.length < room.maxPlayers ? <div className="flex justify-center"><AddBotButton onAdd={() => bots.add() as Promise<boolean>} accent={accent} testId={`${prefix}-add-bot`} /></div> : null}
      rowExtra={p => <>{rowExtra?.(p)}{bots && isHost && !room.amSpectator && p.bot ? <BotRemove onRemove={() => bots.remove(p.userId) as Promise<boolean>} testId={`${prefix}-remove-bot`} /> : null}</>} />
  );
  return plate ? <div style={{ padding: 12, borderRadius: 20, background: 'rgba(16,20,38,.92)', border: '1px solid rgba(255,255,255,.14)' }}>{room_}</div> : room_;
}

/**
 * A watcher at a table: "take a seat" (the table's own join: the lobby seats them, a running game puts them on the waiting
 * list) — or the plain banner when this game cannot seat a watcher right now (`canSeat` false: only the lobby seats).
 */
export function VgSeatBar({ store, accent, room, canSeat = true }: {
  store: UseBoundStore<StoreApi<any>>; accent: string; canSeat?: boolean;
  room: { code: string; status: string; amSpectator: boolean; amWaiting?: boolean; seatsFree?: number };
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nick = useAuthStore(s => s.profile?.username ?? 'Player');
  if (!room.amSpectator) return null;
  const seatStatus = room.status === 'lobby' ? 'waiting' : room.status === 'results' ? 'finished' : 'playing';
  const offer = seatOffer({ amSpectator: true, amWaiting: room.amWaiting, status: seatStatus, seatsFree: room.seatsFree });
  if (!canSeat || offer.kind === 'none') return <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={accent} waiting={!!room.amWaiting} /></div>;
  const take = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    await store.getState().joinRoom(room.code, nick);
    setBusy(false);
    const e = store.getState().error;
    if (e) { setErr(geError(e)); store.getState().clearError(); }
  };
  return <TakeSeatBar offer={offer} accent={accent} busy={busy} error={err} onSeat={() => { void take(); }} />;
}
