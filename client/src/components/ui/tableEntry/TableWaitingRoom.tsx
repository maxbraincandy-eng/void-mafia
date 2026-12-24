/**
 * TableWaitingRoom — the lobby of a table, the same in every game: room code (tap to copy), invite, capacity bar, the
 * settings summary, the players (as one list, numbered seats, or side-by-side teams) and the owner-only start.
 * A game passes plain data (its public state mapped to `WaitPlayer`s) and says how many it needs; everything else is here.
 */
import { useState, type ReactNode } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { startBlock, type RoomChip, type StartRule } from './entryLogic';
import { CapacityBar, Chips, EntryThemeProvider, IcCopy, IcSwap, useEntryTheme } from './ui';

export interface WaitPlayer {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  connected: boolean; /** teams layout */ team?: number | null; /** seats layout */ seat?: number; bot?: boolean;
}
export interface WaitTeam { name: string; color: string; bg: string; border: string }

export interface TableWaitingRoomProps<P extends WaitPlayer = WaitPlayer> {
  /** Test-id prefix and the game id the invite button uses (`alias`, `lies`). */
  prefix: string;
  accent: string;
  accent2?: string;
  /** Layout of the players: one list, a list with seat numbers, or side-by-side teams. */
  layout: 'none' | 'seats' | 'teams';
  teams?: WaitTeam[];
  code: string;
  hostId: string;
  myUserId: string;
  maxPlayers: number;
  players: P[];
  /** Settings summary under the capacity bar. */
  chips: RoomChip[];
  /** What the host needs before starting. */
  rule: StartRule;
  amSpectator: boolean;
  isHost: boolean;
  error?: string | null;
  onClearError?: () => void;
  onPick: (p: P) => void;
  onStart: () => void;
  onSwitchTeam?: () => void;
  /** Rules / how-to-play text above the players. */
  intro?: ReactNode;
  /** Host-only extras above the list (the add-bot button). */
  hostExtras?: ReactNode;
  /** A game's own row for a player, in place of the shared one. */
  playerRow?: (p: P) => ReactNode;
  /** Beside a player's row (the remove-bot button). */
  rowExtra?: (p: P) => ReactNode;
  /** Under the capacity bar, before the players (the bot line). */
  belowPlayers?: ReactNode;
  startLabel?: string;
  /** A game that has no voice of its own invite code etc. may hide the invite. */
  hideInvite?: boolean;
}

export function TableWaitingRoom<P extends WaitPlayer>(props: TableWaitingRoomProps<P>) {
  return (
    <EntryThemeProvider value={{ prefix: props.prefix, accent: props.accent, accent2: props.accent2 ?? '#7c3aed' }}>
      <Room {...props} />
    </EntryThemeProvider>
  );
}

function Room<P extends WaitPlayer>(p: TableWaitingRoomProps<P>) {
  const { prefix, accent, grad, card } = useEntryTheme();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    try { void navigator.clipboard?.writeText(p.code); } catch { /* ignore */ }
    setCopied(true); window.setTimeout(() => setCopied(false), 1600);
  };
  const teams = p.layout === 'teams' ? (p.teams ?? []) : [];
  const block = startBlock(p.players, p.rule, teams.length);
  const sorted = p.layout === 'seats' ? [...p.players].sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0)) : p.players;

  const row = (pl: P) => p.playerRow ? <div key={pl.userId}>{p.playerRow(pl)}</div> : (
    <div key={pl.userId} className="flex items-center gap-2">
      <button onClick={() => p.onPick(pl)} className="flex-1 min-w-0 flex items-center gap-2 px-1 min-h-[44px] rounded-xl text-left active:scale-[0.98] transition-transform" style={pl.userId === p.myUserId ? { background: 'rgba(255,255,255,0.07)' } : undefined}>
        {p.layout === 'seats' && <span className="font-mono text-[12px] text-white/60 w-4 text-center flex-shrink-0">{(pl.seat ?? 0) + 1}</span>}
        <PlayerAvatar pid={pl.userId} name={pl.nickname} avatar={pl.avatar} avatarUrl={pl.avatarUrl} frame={pl.frame} size={28} dim={!pl.connected} />
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-[12.5px] text-white/90 truncate"><TableName userId={pl.userId} name={pl.nickname} /></span>
            {pl.userId === p.myUserId && <span className="font-mono text-[12px] px-1.5 rounded-full flex-shrink-0" style={{ color: accent, border: `1px solid ${accent}66` }}>შენ</span>}
            {!pl.connected && <span className="font-mono text-[12px] text-white/55 flex-shrink-0">გასული</span>}
          </span>
          {pl.userId === p.hostId && <span className="flex items-center gap-1 font-mono text-[12px] text-white/65"><CrownIcon size={10} />მფლობელი</span>}
        </span>
      </button>
      {p.rowExtra?.(pl)}
    </div>
  );

  return (
    <div className="pt-1 space-y-3" data-testid={`${prefix}-waiting`}>
      {p.intro}
      <div className="p-4" style={card}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex-1 min-w-0" style={{ minWidth: 150 }}>
            <p className="font-mono text-[12px] text-white/65 uppercase tracking-widest">ოთახის კოდი</p>
            <button onClick={copy} aria-label="კოდის კოპირება" className="flex items-center gap-2 mt-0.5 min-h-[44px] active:scale-95 transition-transform">
              <span className="font-mono font-bold text-[26px] tracking-[0.22em]" style={{ color: accent }} data-testid={`${prefix}-code`}>{p.code}</span>
              <span className="text-white/65"><IcCopy /></span>
            </button>
            <p className="font-mono text-[12px] h-4 mt-0.5" style={{ color: '#7fe0a0', opacity: copied ? 1 : 0, transition: 'opacity 150ms' }} aria-live="polite">დაკოპირდა</p>
          </div>
          {/* the guide's “?” sits 8px to the right of this button: leave it room */}
          {!p.amSpectator && !p.hideInvite && <span style={{ marginRight: 36 }}><GameInviteButton game={p.prefix} code={p.code} /></span>}
        </div>
        <div className="mt-2 flex items-center gap-2.5">
          <div className="flex-1 min-w-0"><CapacityBar now={p.players.length} max={p.maxPlayers} /></div>
          <span className="font-mono text-[12px] text-white/80 font-bold whitespace-nowrap">{p.players.length}/{p.maxPlayers}</span>
        </div>
        {p.chips.length > 0 && <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1"><Chips chips={p.chips} detail /></div>}
      </div>

      {p.isHost && !p.amSpectator && p.hostExtras}
      {p.belowPlayers}

      {p.layout === 'teams' ? (
        <div className="flex gap-2.5">
          {teams.map((L, t) => {
            const list = p.players.filter(x => x.team === t);
            return (
              <section key={t} className="flex-1 min-w-0 rounded-2xl p-2.5" style={{ background: L.bg, border: `1px solid ${L.border}` }} data-testid={`${prefix}-team-${t}`} aria-label={L.name}>
                <div className="flex items-center gap-1.5 px-1 pb-2 mb-1.5" style={{ borderBottom: `1px solid ${L.color}33` }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: L.color, flexShrink: 0 }} />
                  <p className="font-display font-bold text-[13px] flex-1 min-w-0 truncate" style={{ color: L.color }}>{L.name}</p>
                  <span className="font-mono text-[12px] text-white/70">{list.length}</span>
                </div>
                <div className="space-y-0.5">
                  {list.length === 0 && <p className="font-mono text-[12px] text-white/65 text-center py-3">ცარიელია</p>}
                  {list.map(row)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-1.5" data-testid={`${prefix}-players`}>
          {sorted.map(pl => <div key={pl.userId} className="rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>{row(pl)}</div>)}
        </div>
      )}

      {p.layout === 'teams' && !p.amSpectator && p.onSwitchTeam && (
        <button onClick={p.onSwitchTeam} data-testid={`${prefix}-switch-team`} className="w-full h-11 rounded-2xl font-mono text-[13px] text-white/70 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform" style={{ border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.03)' }}>
          <IcSwap />გუნდის შეცვლა
        </button>
      )}

      {p.isHost ? (
        <div>
          <button onClick={p.onStart} disabled={!!block} data-testid={`${prefix}-start`} className="w-full h-12 rounded-2xl font-display font-bold text-[15px] text-white active:scale-[0.98] transition-transform disabled:opacity-40" style={{ background: grad }}>
            {p.startLabel ?? 'თამაშის დაწყება'}
          </button>
          {block && (
            <p className="text-center font-mono text-[12px] text-white/65 mt-2" data-testid={`${prefix}-start-hint`}>
              {block.kind === 'teams' || p.layout === 'teams' ? 'დასაწყებად თითო გუნდში მინიმუმ ერთი მოთამაშე სჭირდება.' : `საჭიროა კიდევ ${block.missing} მოთამაშე`}
            </p>
          )}
        </div>
      ) : (
        <p className="text-center font-mono text-[13px] text-white/65 py-1">{p.amSpectator ? 'მფლობელი დაიწყებს თამაშს…' : 'ელოდები მფლობელს…'}</p>
      )}
      {p.error && <p className="text-center font-mono text-[12px]" style={{ color: '#ff8ca3' }} role="alert" onClick={p.onClearError}>{p.error}</p>}
    </div>
  );
}
