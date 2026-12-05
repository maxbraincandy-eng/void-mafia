import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import type { LivekitVoice } from '@/hooks/useLivekitVoice';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { CoopRoomView, CoopRole } from '@/types/senseiCoop';
import * as T from './senseiText';
import { levelAt, LEVEL_COUNT } from './senseiLevels';
import type { Tally } from './senseiCoop';
import { formatTime } from './senseiSave';
import { C, Btn, Panel, Chip, Pic } from './senseiUi';

/**
 * სენსეის კუჭები, ორნი — the screens around a level played by two: finding a room, waiting in one
 * (choosing who is who and which level, and hearing each other), and the result of it.
 */

const roleName = (r: CoopRole) => (r === 'sensei' ? T.SENSEI : T.YAVELA);
const roleJob = (r: CoopRole) => (r === 'sensei' ? T.COOP.senseiJob : T.COOP.yavelaJob);
const rolePic = (r: CoopRole) => (r === 'sensei' ? 'face' : 'yface') as 'face' | 'yface';
const levelName = (index: number) => { const { world, stage } = levelAt(index); return `${world}-${stage} · ${T.WORLDS[world - 1]!.stages[stage - 1]!.name}`; };

function Scrim({ children, onBack, title, sub }: { children: ReactNode; onBack: () => void; title: string; sub?: string }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 15, background: 'rgba(24,8,5,0.9)', overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '14px 14px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Btn tone="quiet" onClick={onBack} label={T.UI.back}>‹ {T.UI.back}</Btn>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.gold, lineHeight: 1.15 }}>{title}</h2>
            {sub && <div style={{ fontSize: 12, color: C.mute, marginTop: 2 }}>{sub}</div>}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function Veil({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, zIndex: 16, background: 'rgba(14,5,3,0.7)', display: 'flex', padding: 16, overflowY: 'auto', touchAction: 'pan-y' }}><div style={{ margin: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}>{children}</div></div>;
}

// ── Finding a room ──────────────────────────────────────────────────────────────

export function CoopHome({ nickname, level, onBack }: { nickname: string; level: number; onBack: () => void }) {
  const { list, fetchList, createRoom, joinRoom, busy, error, clearError } = useSenseiCoopStore();
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    void fetchList();
    const iv = setInterval(() => { void fetchList(); }, 5000);
    return () => clearInterval(iv);
  }, [fetchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  return (
    <Scrim title={T.COOP.homeTitle} sub={T.COOP.homeSub} onBack={onBack}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Pic kind="pair" size={150} /></div>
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
        <Btn big disabled={busy} onClick={() => { void createRoom(nickname, level); }}>{T.COOP.create}</Btn>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') join(code); }}
            placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label="კოდი"
            style={{ flex: 1, minWidth: 0, height: 48, padding: '0 14px', borderRadius: 14, fontSize: 18, letterSpacing: 5, fontFamily: 'monospace', textAlign: 'center', color: C.ink, background: 'rgba(255,236,200,0.08)', border: `1px solid ${C.line}`, outline: 'none' }}
          />
          <Btn tone="quiet" disabled={!code.trim() || busy} onClick={() => join(code)}>{T.COOP.enter}</Btn>
        </div>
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
      </div>
    </Scrim>
  );
}

// ── Waiting in a room ───────────────────────────────────────────────────────────

export function CoopLobby({ room, meId, unlocked, lk, voiceOn, onLeave }: {
  room: CoopRoomView; meId: string; unlocked: number; lk: LivekitVoice; voiceOn: boolean; onLeave: () => void;
}) {
  const { config, start, busy, error, clearError } = useSenseiCoopStore();
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === meId;
  const ready = room.players.length === 2 && room.players.every(p => p.connected);
  const hostMax = Math.min(LEVEL_COUNT - 1, unlocked);
  const seats: Array<CoopRoomView['players'][number] | null> = [room.players[0] ?? null, room.players[1] ?? null];
  /** One level, or a whole world (three) at a time; never past what the host has opened. */
  const stepLevel = (d: number) => { const n = Math.max(0, Math.min(hostMax, room.level + d)); if (n !== room.level) void config({ level: n }); };
  return (
    <Scrim title={T.COOP.roomTitle} sub={T.COOP.roomSub} onBack={onLeave}>
      {voiceOn && <div style={{ marginBottom: 12 }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel={T.COOP.listenOnly} /></div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <button type="button" aria-label={room.code} onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ } }}
          style={{ alignSelf: 'center', background: 'none', border: 'none', color: C.gold, fontFamily: 'monospace', fontWeight: 800, fontSize: 36, letterSpacing: 9, cursor: 'pointer', padding: '2px 6px' }}>{room.code}</button>
        <div style={{ textAlign: 'center', fontSize: 11.5, color: C.mute, marginTop: -8 }}>{copied ? T.COOP.copied : T.COOP.tapToCopy}</div>

        {seats.map((p, i) => (
          p ? (
            <div key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 16, background: p.userId === meId ? 'rgba(255,201,74,0.12)' : C.panel, border: `1px solid ${p.userId === meId ? 'rgba(255,201,74,0.5)' : C.line}`, opacity: p.connected ? 1 : 0.5 }}>
              <Pic kind={rolePic(p.role)} size={54} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={24} />
                  <span style={{ fontWeight: 900, fontSize: 15.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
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
        {isHost
          ? <Btn big disabled={!ready || busy} onClick={() => { void start(); }}>{ready ? T.COOP.start : T.COOP.needTwo}</Btn>
          : <div style={{ textAlign: 'center', fontSize: 13.5, color: C.mute }}>{T.COOP.waitHost}</div>}
        <Btn tone="quiet" onClick={onLeave}>{T.COOP.leave}</Btn>
      </div>
    </Scrim>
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

export function CoopDone({ r, role, partnerRole, isHost, onNext, onLobby }: { r: CoopResult; role: CoopRole; partnerRole: CoopRole; isHost: boolean; onNext: () => void; onLobby: () => void }) {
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
          <Column role={role} name={r.myName} t={r.mine} me />
          <Column role={partnerRole} name={r.theirName} t={r.theirs} me={false} />
        </div>
        {r.fresh.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {r.fresh.map(id => { const a = T.ACHIEVEMENTS.find(x => x.id === id); return a ? <Chip key={id}>★ {a.name}</Chip> : null; })}
          </div>
        )}
        {isHost
          ? (<>{!r.last && <Btn big onClick={onNext}>{T.COOP.nextLevel}</Btn>}<Btn tone={r.last ? 'main' : 'quiet'} onClick={onLobby}>{T.COOP.toLobby}</Btn></>)
          : <div style={{ textAlign: 'center', fontSize: 13.5, color: C.mute, padding: '4px 0' }}>{T.COOP.waitHostNext}</div>}
      </Panel>
    </Veil>
  );
}

// ── Pause ───────────────────────────────────────────────────────────────────────

export function CoopPause({ sound, music, onSound, onMusic, onResume, onLeave }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onResume: () => void; onLeave: () => void }) {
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
        <Btn tone="danger" onClick={onLeave}>{T.COOP.leave}</Btn>
      </Panel>
    </Veil>
  );
}
