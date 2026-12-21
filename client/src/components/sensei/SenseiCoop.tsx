import { useEffect, useState } from 'react';
import { TableName } from '@/components/ui/tableUi';
import type { CSSProperties, ReactNode } from 'react';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { useGameDock } from '@/store/gameDockStore';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import type { LivekitVoice } from '@/hooks/useLivekitVoice';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { DoorButton, ExitMenu, SENSEI_TONE } from '@/components/ui/RoomDoor';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import type { CoopRoomView, CoopRole, CoopWatchItem } from '@/types/senseiCoop';
import * as T from './senseiText';
import { levelAt, LEVEL_COUNT } from './senseiLevels';
import type { Tally } from './senseiCoop';
import { formatTime } from './senseiSave';
import { C, Btn, Panel, Chip, Pic, Bar } from './senseiUi';
import { PrivateToggle } from '@/components/ui/TablePrivacy';

/**
 * სენსეის კუჭები, ორნი — the screens around a level played by two: finding a room, waiting in one
 * (choosing who is who and which level, and hearing each other), and the result of it.
 */

const roleName = (r: CoopRole) => (r === 'sensei' ? T.SENSEI : T.YAVELA);
const roleJob = (r: CoopRole) => (r === 'sensei' ? T.COOP.senseiJob : T.COOP.yavelaJob);
const rolePic = (r: CoopRole) => (r === 'sensei' ? 'face' : 'yface') as 'face' | 'yface';
const levelName = (index: number) => { const { world, stage } = levelAt(index); return `${world}-${stage} · ${T.WORLDS[world - 1]!.stages[stage - 1]!.name}`; };

/** `door` makes the top-left button the door of a room (it asks where you are going) instead of a plain "back". */
function Scrim({ children, onBack, title, sub, door, right }: { children: ReactNode; onBack: () => void; title: string; sub?: string; door?: boolean; right?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 15, background: 'rgba(24,8,5,0.9)', overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '14px 14px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          {door ? <DoorButton onClick={onBack} style={{ flexShrink: 0 }} /> : <Btn tone="quiet" onClick={onBack} label={T.UI.back}>‹ {T.UI.back}</Btn>}
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.gold, lineHeight: 1.15 }}>{title}</h2>
            {sub && <div style={{ fontSize: 12, color: C.mute, marginTop: 2 }}>{sub}</div>}
          </div>
          {right}
        </div>
        {children}
      </div>
    </div>
  );
}

/** The eye and how many are looking: shown to everybody in the room, the players above all. Tap for who. */
export function WatchersChip({ room }: { room: CoopRoomView }) {
  const [open, setOpen] = useState(false);
  if (room.spectators.length === 0) return null;
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={`${T.COOP.watchers}: ${room.spectators.length}`}
        style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 10px', borderRadius: 999, background: 'rgba(255,201,74,0.12)', border: `1px solid ${C.line}`, color: C.ink, cursor: 'pointer' }}>
        <EyeIcon size={15} color={C.gold} />
        <span style={{ fontSize: 12.5, fontWeight: 800 }}>{room.spectators.length}</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', right: 0, top: 38, zIndex: 30, width: 220, maxHeight: 240, overflowY: 'auto', borderRadius: 14, padding: 8, background: '#2a1410', border: `1px solid ${C.line}`, boxShadow: C.shadow }}>
          <div style={{ fontSize: 10.5, color: C.mute, margin: '2px 4px 6px', lineHeight: 1.3 }}>{T.COOP.watchersHint}</div>
          {room.spectators.map(w => (
            <div key={w.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={22} />
              <span style={{ fontSize: 12.5, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><TableName userId={w.userId} name={w.nickname} /></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Veil({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, zIndex: 16, background: 'rgba(14,5,3,0.7)', display: 'flex', padding: 16, overflowY: 'auto', touchAction: 'pan-y' }}><div style={{ margin: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}>{children}</div></div>;
}

// ── Finding a room ──────────────────────────────────────────────────────────────

export function CoopHome({ nickname, level, onBack }: { nickname: string; level: number; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateRoom, busy, error, clearError, notice, clearNotice } = useSenseiCoopStore();
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>('choose');
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    if (mode === 'play') {
      void fetchList();
      const iv = setInterval(() => { void fetchList(); }, 5000);
      return () => clearInterval(iv);
    }
    if (mode === 'watch') {
      void fetchWatchList();
      const iv = setInterval(() => { void fetchWatchList(); }, 4000);
      return () => clearInterval(iv);
    }
    return undefined;
  }, [mode, fetchList, fetchWatchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  const watch = (c: string) => { if (c.trim()) void spectateRoom(c.trim().toUpperCase(), nickname); };
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };
  const codeBox = (go: (c: string) => void, label: string) => (
    <div style={{ display: 'flex', gap: 8 }}>
      <input
        value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') go(code); }}
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label="კოდი"
        style={{ flex: 1, minWidth: 0, height: 48, padding: '0 14px', borderRadius: 14, fontSize: 18, letterSpacing: 5, fontFamily: 'monospace', textAlign: 'center', color: C.ink, background: 'rgba(255,236,200,0.08)', border: `1px solid ${C.line}`, outline: 'none' }}
      />
      <Btn tone="quiet" disabled={!code.trim() || busy} onClick={() => go(code)}>{label}</Btn>
    </div>
  );
  return (
    <Scrim title={mode === 'watch' ? T.COOP.watchTitle : T.COOP.homeTitle} sub={mode === 'watch' ? T.COOP.watchChoiceSub : T.COOP.homeSub} onBack={goBack}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {notice === 'closed' && (
          <div role="alert" onClick={clearNotice} style={{ fontSize: 12.5, color: C.gold, textAlign: 'center', cursor: 'pointer', padding: '8px 10px', borderRadius: 12, background: 'rgba(255,201,74,0.1)', border: `1px solid ${C.line}` }}>{T.COOP.watchClosed}</div>
        )}
        <div style={{ display: 'flex', justifyContent: 'center' }}><Pic kind="pair" size={mode === 'choose' ? 150 : 110} /></div>

        {mode === 'choose' && (<>
          <button type="button" onClick={() => setMode('play')}
            style={{ padding: '18px 12px', borderRadius: 20, border: '2px solid #2a1a14', background: 'linear-gradient(180deg,#ffd45c,#f2a31f)', color: '#3a1d0a', cursor: 'pointer', boxShadow: '0 4px 0 rgba(0,0,0,0.35)' }}>
            <span style={{ display: 'block', fontSize: 28, lineHeight: 1, marginBottom: 4 }}>🎮</span>
            <span style={{ display: 'block', fontSize: 18, fontWeight: 900 }}>{T.COOP.playChoice}</span>
            <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginTop: 2, opacity: 0.8 }}>{T.COOP.playChoiceSub}</span>
          </button>
          <button type="button" onClick={() => setMode('watch')}
            style={{ padding: '18px 12px', borderRadius: 20, border: `1px solid ${C.gold}88`, background: C.panel2, color: C.ink, cursor: 'pointer' }}>
            <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}><EyeIcon size={28} color={C.gold} /></span>
            <span style={{ display: 'block', fontSize: 18, fontWeight: 900 }}>{T.COOP.watchChoice}</span>
            <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginTop: 2, color: C.mute }}>{T.COOP.watchChoiceSub}</span>
          </button>
        </>)}

        {mode === 'play' && (<>
          <Panel style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Pic kind="kuchi" size={30} />
              <div style={{ fontSize: 13.5, lineHeight: 1.35 }}><b style={{ color: C.gold }}>{T.SENSEI}</b> — {T.COOP.senseiJob}</div>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Pic kind="medal" size={30} />
              <div style={{ fontSize: 13.5, lineHeight: 1.35 }}><b style={{ color: '#8ec5ff' }}>{T.YAVELA}</b> — {T.COOP.yavelaJob}</div>
            </div>
          </Panel>
          <PrivateToggle />
          <Btn big disabled={busy} onClick={() => { void createRoom(nickname, level); }}>{T.COOP.create}</Btn>
          {codeBox(join, T.COOP.enter)}
          {error && <div role="alert" style={{ fontSize: 12.5, color: '#ff8a7a', cursor: 'pointer' }} onClick={clearError}>{error}</div>}
          <div>
            <div style={{ fontSize: 11, letterSpacing: 1.5, color: C.mute, margin: '6px 0 8px', fontWeight: 800 }}>{T.COOP.open}</div>
            {list.length === 0
              ? <div style={{ fontSize: 13, color: C.mute, textAlign: 'center', padding: '14px 0' }}>{T.COOP.noRooms}</div>
              : list.map(m => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginBottom: 8, borderRadius: 14, background: C.panel, border: `1px solid ${C.line}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.hostName}</div>
                    <div style={{ fontSize: 11.5, color: C.mute }}>{levelName(m.level)} · {m.playerCount}/{m.maxPlayers}</div>
                  </div>
                  <Btn tone="quiet" disabled={busy} onClick={() => join(m.code)}>{T.COOP.enter}</Btn>
                </div>
              ))}
          </div>
        </>)}

        {mode === 'watch' && (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: C.mute }}><EyeIcon size={18} color={C.gold} />{T.COOP.watching}</div>
          {codeBox(watch, T.COOP.watchEnter)}
          {error && <div role="alert" style={{ fontSize: 12.5, color: '#ff8a7a', cursor: 'pointer' }} onClick={clearError}>{error}</div>}
          <div>
            <div style={{ fontSize: 11, letterSpacing: 1.5, color: C.mute, margin: '6px 0 8px', fontWeight: 800 }}>{T.COOP.watchOpen}</div>
            {watchList.length === 0
              ? <div style={{ fontSize: 13, color: C.mute, textAlign: 'center', padding: '14px 0' }}>{T.COOP.watchNone}</div>
              : watchList.map(m => <WatchRow key={m.id} item={m} busy={busy} onWatch={() => watch(m.code)} />)}
          </div>
        </>)}
      </div>
    </Scrim>
  );
}

function WatchRow({ item, busy, onWatch }: { item: CoopWatchItem; busy: boolean; onWatch: () => void }) {
  const live = item.status === 'playing';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginBottom: 8, borderRadius: 14, background: C.panel, border: `1px solid ${C.line}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.names.join(' · ') || item.hostName}</div>
        <div style={{ fontSize: 11.5, color: C.mute, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontFamily: 'monospace', letterSpacing: 2 }}>{item.code}</span>
          <span>{levelName(item.level)}</span>
          <span style={{ color: live ? '#9be08a' : C.mute }}>{live ? T.COOP.watchLive : T.COOP.watchLobby}</span>
          {item.spectatorCount > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><EyeIcon size={11} color={C.mute} />{item.spectatorCount}</span>}
        </div>
      </div>
      <Btn tone="quiet" disabled={busy} onClick={onWatch}>{T.COOP.watchEnter}</Btn>
    </div>
  );
}

// ── Waiting in a room ───────────────────────────────────────────────────────────

export function CoopLobby({ room, meId, unlocked, lk, voiceOn, watching, onDoor }: {
  room: CoopRoomView; meId: string; unlocked: number; lk: LivekitVoice; voiceOn: boolean; watching: boolean; onDoor: () => void;
}) {
  const { config, start, busy, error, clearError } = useSenseiCoopStore();
  const [copied, setCopied] = useState(false);
  const isHost = !watching && room.hostId === meId;
  const ready = room.players.length === 2 && room.players.every(p => p.connected);
  const hostMax = Math.min(LEVEL_COUNT - 1, unlocked);
  const seats: Array<CoopRoomView['players'][number] | null> = [room.players[0] ?? null, room.players[1] ?? null];
  /** One level, or a whole world (three) at a time; never past what the host has opened. */
  const stepLevel = (d: number) => { const n = Math.max(0, Math.min(hostMax, room.level + d)); if (n !== room.level) void config({ level: n }); };
  return (
    <>
      <Scrim title={T.COOP.roomTitle} sub={watching ? T.COOP.watchSub : T.COOP.roomSub} onBack={onDoor} door right={<WatchersChip room={room} />}>
        {voiceOn && <div style={{ marginBottom: 12 }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel={T.COOP.listenOnly} /></div>}
        {watching && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, padding: '8px 12px', borderRadius: 12, background: 'rgba(255,201,74,0.1)', border: `1px solid ${C.line}`, fontSize: 12.5, color: C.mute }}>
            <EyeIcon size={16} color={C.gold} />{T.COOP.watching}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button type="button" aria-label={room.code} onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ } }}
            style={{ alignSelf: 'center', background: 'none', border: 'none', color: C.gold, fontFamily: 'monospace', fontWeight: 800, fontSize: 36, letterSpacing: 9, cursor: 'pointer', padding: '2px 6px' }}>{room.code}</button>
          <div style={{ textAlign: 'center', fontSize: 11.5, color: C.mute, marginTop: -8 }}>{copied ? T.COOP.copied : T.COOP.tapToCopy}</div>
          {/* Whoever is online comes first, in green; the code goes with the invitation. Nothing to invite to when the seat is taken, and a watcher has no code to give. */}
          {!watching && room.players.length < 2 && <div style={{ display: 'flex', justifyContent: 'center' }}><GameInviteButton game="sensei" code={room.code} /></div>}

          {seats.map((p, i) => (
            p ? (
              <div key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 16, background: p.userId === meId ? 'rgba(255,201,74,0.12)' : C.panel, border: `1px solid ${p.userId === meId ? 'rgba(255,201,74,0.5)' : C.line}`, opacity: p.connected ? 1 : 0.5 }}>
                <Pic kind={rolePic(p.role)} size={54} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={24} />
                    <span style={{ fontWeight: 900, fontSize: 15.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><TableName userId={p.userId} name={p.nickname} /></span>
                    {p.userId === room.hostId && <CrownIcon size={15} />}
                    {p.userId === meId && <span style={{ fontSize: 10.5, color: C.gold, fontWeight: 800 }}>{T.COOP.you}</span>}
                  </div>
                  <div style={{ fontSize: 12.5, marginTop: 3, color: p.role === 'sensei' ? C.gold : '#8ec5ff', fontWeight: 800 }}>{roleName(p.role)} <span style={{ color: C.mute, fontWeight: 600 }}>· {roleJob(p.role)}</span></div>
                </div>
              </div>
            ) : (
              <div key={`empty${i}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 74, borderRadius: 16, border: `1px dashed ${C.line}`, color: C.mute, fontSize: 13.5 }}>{T.COOP.waiting}</div>
            )
          ))}

          {isHost && room.players.length === 2 && (
            <Btn tone="quiet" disabled={busy} onClick={() => { void config({ swap: true }); }}>{T.COOP.swap}</Btn>
          )}

          <Panel style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {isHost && <Btn tone="quiet" disabled={room.level <= 0} onClick={() => stepLevel(-3)} label="‹‹" style={{ padding: '0 11px' }}>‹‹</Btn>}
            {isHost && <Btn tone="quiet" disabled={room.level <= 0} onClick={() => stepLevel(-1)} label="‹" style={{ padding: '0 13px' }}>‹</Btn>}
            <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: C.mute, fontWeight: 800 }}>{T.COOP.level}</div>
              <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.25 }}>{levelName(room.level)}</div>
            </div>
            {isHost && <Btn tone="quiet" disabled={room.level >= hostMax} onClick={() => stepLevel(1)} label="›" style={{ padding: '0 13px' }}>›</Btn>}
            {isHost && <Btn tone="quiet" disabled={room.level >= hostMax} onClick={() => stepLevel(3)} label="››" style={{ padding: '0 11px' }}>››</Btn>}
          </Panel>

          {error && <div role="alert" style={{ fontSize: 12.5, color: '#ff8a7a', textAlign: 'center', cursor: 'pointer' }} onClick={clearError}>{error}</div>}
          {watching
            ? <div style={{ textAlign: 'center', fontSize: 13.5, color: C.mute }}>{T.COOP.watchWaitHost}</div>
            : isHost
              ? <Btn big disabled={!ready || busy} onClick={() => { void start(); }}>{ready ? T.COOP.start : T.COOP.needTwo}</Btn>
              : <div style={{ textAlign: 'center', fontSize: 13.5, color: C.mute }}>{T.COOP.waitHost}</div>}
          {/* leaving is chosen in the door's question, where staying in the room is the other answer */}
          <Btn tone="quiet" onClick={onDoor}>{T.COOP.leave}</Btn>
        </div>
      </Scrim>
    </>
  );
}

/** Back, from the top-left corner, does not mean leaving: stay in the room (the voice goes on), or really go. */
export function RoomExit({ watching, onClose, onLeave }: { watching: boolean; onClose: () => void; onLeave: () => void }) {
  return (
    <ExitMenu tone={SENSEI_TONE} watching={watching} onClose={onClose} onLeave={onLeave}
      onStay={() => { onClose(); useGameDock.getState().setMinimized(true); }} />
  );
}

// ── The result ──────────────────────────────────────────────────────────────────

export interface CoopResult {
  index: number;
  mine: Tally;
  theirs: Tally | null;
  myName: string;
  theirName: string;
  last: boolean;
  fresh: string[];
}

function Column({ role, name, t, me }: { role: CoopRole; name: string; t: Tally | null; me: boolean }) {
  const stat = (label: string, value: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '5px 0', borderBottom: `1px solid ${C.line}`, fontSize: 12.5, fontWeight: 700 }}>
      <span style={{ color: C.mute }}>{label}</span><span style={{ fontWeight: 900 }}>{value}</span>
    </div>
  );
  return (
    <div style={{ flex: 1, minWidth: 0, padding: '10px 10px 6px', borderRadius: 14, background: me ? 'rgba(255,201,74,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${me ? 'rgba(255,201,74,0.5)' : C.line}` }}>
      <div style={{ textAlign: 'center' }}>
        <Pic kind={rolePic(role)} size={58} style={{ margin: '0 auto' }} />
        <div style={{ fontWeight: 900, fontSize: 13.5, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
        <div style={{ fontSize: 11, fontWeight: 800, color: role === 'sensei' ? C.gold : '#8ec5ff' }}>{roleName(role)}</div>
      </div>
      <div style={{ marginTop: 6 }}>
        {t ? (<>
          {stat(role === 'sensei' ? T.COUNTER : T.COOP.counter, String(t.items))}
          {stat(T.UI.secrets, String(t.secrets))}
          {stat(T.UI.deaths, String(t.deaths))}
          {stat(role === 'sensei' ? T.UI.cap : T.COOP.star, t.capKept ? '✓' : '✗')}
        </>) : <div style={{ fontSize: 12, color: C.mute, textAlign: 'center', padding: '10px 0' }}>…</div>}
      </div>
    </div>
  );
}

export function CoopDone({ r, role, partnerRole, isHost, watching = false, onNext, onLobby, onDoor }: { r: CoopResult; role: CoopRole; partnerRole: CoopRole; isHost: boolean; watching?: boolean; onNext: () => void; onLobby: () => void; onDoor?: () => void }) {
  const time = Math.max(r.mine.time, r.theirs?.time ?? 0);
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 440px)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ textAlign: 'center' }}>
          <Pic kind="pair" size={96} style={{ margin: '0 auto' }} />
          <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{T.COOP.bothDone}</div>
          <div style={{ fontSize: 13, color: C.mute }}>{levelName(r.index)} · {formatTime(time)}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Column role={role} name={r.myName} t={r.mine} me={!watching} />
          <Column role={partnerRole} name={r.theirName} t={r.theirs} me={false} />
        </div>
        {r.fresh.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {r.fresh.map(id => { const a = T.ACHIEVEMENTS.find(x => x.id === id); return a ? <Chip key={id}>★ {a.name}</Chip> : null; })}
          </div>
        )}
        {isHost && !watching
          ? (<>{!r.last && <Btn big onClick={onNext}>{T.COOP.nextLevel}</Btn>}<Btn tone={r.last ? 'main' : 'quiet'} onClick={onLobby}>{T.COOP.toLobby}</Btn></>)
          : <div style={{ textAlign: 'center', fontSize: 13.5, color: C.mute, padding: '4px 0' }}>{T.COOP.waitHostNext}</div>}
        {/* waiting for the host is the time to look at the rest of the app: the room is kept, and so is the voice */}
        {onDoor && <Btn tone="quiet" onClick={onDoor}>{T.COOP.doorMain}</Btn>}
      </Panel>
    </Veil>
  );
}

// ── Pause ───────────────────────────────────────────────────────────────────────

export function CoopPause({ sound, music, onSound, onMusic, onResume, onDoor, onLeave }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onResume: () => void; onDoor: () => void; onLeave: () => void }) {
  const two: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 380px)', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'center' }}>
        <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{T.UI.pause}</div>
        <div style={{ fontSize: 12.5, color: C.mute, lineHeight: 1.4 }}>{T.COOP.help}</div>
        <Btn big onClick={onResume}>{T.UI.resume}</Btn>
        <div style={two}>
          <Btn tone="quiet" onClick={onSound}>{T.UI.sound}: {sound ? T.UI.on : T.UI.off}</Btn>
          <Btn tone="quiet" onClick={onMusic}>{T.UI.music}: {music ? T.UI.on : T.UI.off}</Btn>
        </div>
        <Btn tone="quiet" onClick={onDoor}>{T.COOP.doorMain}</Btn>
        <Btn tone="danger" onClick={onLeave}>{T.COOP.leave}</Btn>
      </Panel>
    </Veil>
  );
}

// ── Watching a level ────────────────────────────────────────────────────────────

export interface WatchPlayerRow { name: string; items: number; total: number; atDoor: boolean; paused: boolean; gone: boolean }
export interface WatchHudState {
  follow: CoopRole;
  rows: Record<CoopRole, WatchPlayerRow>;
  boss: { name: string; hp: number; max: number } | null;
}

/**
 * On top of a level somebody is only watching: the door, who is who and how each is doing — tap a name to
 * follow the other — and the eye with the number of people looking. There is nothing to press to play.
 */
export function WatchHud({ hud, room, width, soundOn, onFollow, onDoor, onSound }: {
  hud: WatchHudState; room: CoopRoomView; width: number; soundOn: boolean; onFollow: (r: CoopRole) => void; onDoor: () => void; onSound: () => void;
}) {
  const narrow = width < 520;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '10px 12px', pointerEvents: 'none', zIndex: 5 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ pointerEvents: 'auto' }}><DoorButton onClick={onDoor} /></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, pointerEvents: 'auto' }}>
          <WatchersChip room={room} />
          <button type="button" aria-label={T.UI.sound} onClick={onSound}
            style={{ width: 36, height: 36, borderRadius: 999, border: `1px solid ${C.line}`, background: 'rgba(36,16,11,0.82)', color: C.ink, fontWeight: 900, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' }}>{soundOn ? '♪' : '×'}</button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, pointerEvents: 'auto' }}>
        {(['sensei', 'yavela'] as const).map(role => {
          const row = hud.rows[role];
          const on = hud.follow === role;
          const col = role === 'sensei' ? C.gold : '#8ec5ff';
          const status = row.gone ? T.COOP.gone : row.atDoor ? T.COOP.atDoor : row.paused ? T.COOP.paused : '';
          return (
            <button key={role} type="button" onClick={() => onFollow(role)} aria-pressed={on}
              style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7, padding: '4px 10px 4px 5px', borderRadius: 16, textAlign: 'left', cursor: 'pointer', touchAction: 'manipulation', color: C.ink,
                background: on ? 'rgba(36,16,11,0.92)' : 'rgba(36,16,11,0.66)', border: `2px solid ${on ? col : C.line}` }}>
              <Pic kind={rolePic(role)} size={narrow ? 30 : 36} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 12, fontWeight: 900, color: row.gone ? '#ff9a8a' : C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
                <span style={{ display: 'block', fontSize: 11, fontWeight: 800, color: col, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {role === 'sensei' ? '🥟' : '🏅'} {row.items}/{row.total}{status ? ` · ${status}` : ''}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {hud.boss && (
        <div style={{ marginTop: 8, padding: '5px 10px 7px', borderRadius: 14, background: 'rgba(36,16,11,0.86)', border: `1px solid ${C.line}` }}>
          <div style={{ fontSize: 11.5, fontWeight: 900, color: C.gold, textAlign: 'center', marginBottom: 3 }}>{hud.boss.name}</div>
          <Bar value={hud.boss.hp} max={hud.boss.max} color="linear-gradient(90deg,#f06a5a,#ffb04a)" h={10} />
        </div>
      )}
      <div style={{ marginTop: 6, textAlign: 'center' }}>
        <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, color: C.ink, background: 'rgba(36,16,11,0.72)', border: `1px solid ${C.line}` }}>{T.COOP.watching}</span>
      </div>
    </div>
  );
}
