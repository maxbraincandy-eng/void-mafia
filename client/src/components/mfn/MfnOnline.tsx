import { useEffect, useState } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { useMfnStore } from '@/store/mfnStore';
import type { MfnListItem } from '@/types/mfn';
import { S } from './mfnStrings';
import { C, Frame, Panel, Btn, Chip, Sheet, Toggle, Stepper, SmallLabel } from './mfnUi';

const statusChip = (m: MfnListItem) => (
  m.status === 'lobby' ? <Chip color={C.green}>{S.stLobby}</Chip> : m.status === 'play' ? <Chip color={C.red}>● {S.stPlay(m.day)}</Chip> : <Chip color={C.gold}>{S.stResults}</Chip>
);

/** The sheet of one room: the players with their numbers, and what you can do (watch / play, or wait for a seat when the game is on). */
function RoomSheet({ m, nickname, onClose }: { m: MfnListItem; nickname: string; onClose: () => void }) {
  const { joinRoom, spectateMatch, busy } = useMfnStore();
  const running = m.status !== 'lobby';
  return (
    <Sheet title={m.name} onClose={onClose} testId="mfn-room-sheet">
      <div className="flex flex-wrap items-center" style={{ gap: 6, marginBottom: 10 }}>
        {statusChip(m)}<Chip>{S.playersN(m.playerCount)}/{m.maxPlayers}</Chip>{m.bots > 0 && <Chip>🤖 {m.bots}</Chip>}
        {m.spectatorCount > 0 && <Chip><EyeIcon size={11} color={C.mute} /> {m.spectatorCount}</Chip>}
      </div>
      <SmallLabel>{S.sheetPlayers}</SmallLabel>
      <div className="flex flex-col" style={{ gap: 5, marginBottom: 14 }}>
        {m.players.map(p => (
          <div key={p.no} className="flex items-center" style={{ gap: 10, padding: '5px 8px', borderRadius: 12, background: C.panel, opacity: p.alive ? 1 : 0.5 }}>
            <span className="font-mono font-bold" style={{ width: 24, textAlign: 'center', fontSize: 13, color: C.gold }}>{p.no}</span>
            <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={28} />
            <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14 }}>{p.nickname}</span>
            {!p.alive && <span style={{ fontSize: 14 }}>👻</span>}
          </div>
        ))}
      </div>
      <div className="flex" style={{ gap: 8 }}>
        <Btn tone="ghost" small disabled={busy || !m.canWatch} onClick={() => { void spectateMatch(m.code, nickname); }} testId="mfn-sheet-watch" sub={m.canWatch ? undefined : S.noWatch}>👁 {S.watch}</Btn>
        <Btn small disabled={busy || !m.canPlay} onClick={() => { void joinRoom(m.code, nickname); }} testId="mfn-sheet-play" sub={running && m.canPlay ? S.waitSeat : !m.canPlay ? S.roomFull : undefined}>{S.playBtn}</Btn>
      </div>
    </Sheet>
  );
}

function CreateSheet({ nickname, onClose }: { nickname: string; onClose: () => void }) {
  const { createRoom, busy, error } = useMfnStore();
  const [name, setName] = useState('');
  const [max, setMax] = useState(12);
  const [priv, setPriv] = useState(false);
  return (
    <Sheet title={S.newRoom} onClose={onClose} testId="mfn-create-sheet">
      <div className="flex flex-col" style={{ gap: 14 }}>
        <label className="flex flex-col" style={{ gap: 6 }}>
          <span className="font-display font-bold" style={{ fontSize: 13 }}>{S.roomName}</span>
          <input value={name} onChange={e => setName(e.target.value)} maxLength={28} placeholder={S.roomNamePh} data-testid="mfn-create-name" className="outline-none font-display"
            style={{ height: 46, borderRadius: 14, padding: '0 14px', fontSize: 16, color: C.ink, background: C.panel, border: `1.5px solid ${C.line2}` }} />
        </label>
        <div className="flex items-center" style={{ gap: 10 }}>
          <span className="font-display font-bold flex-1" style={{ fontSize: 13 }}>{S.maxPlayers}</span>
          <Stepper value={max} onChange={setMax} min={4} max={16} testId="mfn-create-max" />
        </div>
        <div className="flex items-center" style={{ gap: 10 }}>
          <div className="flex-1 min-w-0"><p className="font-display font-bold" style={{ fontSize: 13, margin: 0 }}>🔒 {S.privateRoom}</p><p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '2px 0 0', lineHeight: 1.4 }}>{S.privateSub}</p></div>
          <Toggle on={priv} onChange={setPriv} label={S.privateRoom} testId="mfn-create-private" />
        </div>
        {error && <p className="font-mono" role="alert" style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }}>{error}</p>}
        <Btn onClick={() => { void createRoom(nickname, { name: name.trim() || undefined, maxPlayers: max, isPrivate: priv }); }} disabled={busy} testId="mfn-create-go">{S.createRoom}</Btn>
      </div>
    </Sheet>
  );
}

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, joinRoom, busy, error, clearError, closed, clearClosed } = useMfnStore();
  const [code, setCode] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    clearError(); void fetchList();
    const iv = setInterval(() => { void fetchList(); }, 5000);
    return () => clearInterval(iv);
  }, [fetchList, clearError]);
  const sel = list.find(m => m.id === open) ?? null;
  return (
    <Frame title={S.rooms} sub={S.roomsSub} onBack={onBack}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '6px 16px 24px', gap: 12 }}>
          {closed && <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 12.5, color: '#ffe9b0', margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(240,162,54,.18)', border: '1px solid rgba(240,162,54,.5)' }}>{S.closed}</p>}
          <Btn onClick={() => setCreating(true)} testId="mfn-new-room" sub={S.newRoomSub}>＋ {S.newRoom}</Btn>
          <div className="flex" style={{ gap: 8 }}>
            <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter' && code.trim()) void joinRoom(code.trim(), nickname); }} placeholder={S.codePh} maxLength={6} aria-label={S.codeLabel} data-testid="mfn-code"
              className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: C.panel, border: `1.5px solid ${C.line2}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
            <button onClick={() => { if (code.trim()) void joinRoom(code.trim(), nickname); }} disabled={!code.trim() || busy} data-testid="mfn-code-go" className="font-display font-black disabled:opacity-40"
              style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: '#2a1a00', background: 'linear-gradient(180deg,#ffd447,#e8a318)', border: '1.5px solid #a8760a' }}>{S.enter}</button>
          </div>
          {error && !creating && <p className="font-mono" role="alert" onClick={clearError} style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }}>{error}</p>}
          <div>
            <SmallLabel>{S.rooms}</SmallLabel>
            {list.length === 0
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '22px 0' }} data-testid="mfn-no-rooms">{S.noRooms}</p>
              : <div className="flex flex-col" style={{ gap: 8 }}>{list.map(m => (
                <button key={m.id} onClick={() => setOpen(m.id)} data-testid={`mfn-room-${m.code}`} className="flex items-center text-left active:scale-[0.99] transition-transform"
                  style={{ gap: 12, padding: '10px 12px', borderRadius: 16, background: C.panel, border: `1.5px solid ${C.line}`, color: C.ink }}>
                  <PlayerAvatar name={m.hostName} avatar={m.hostAvatar} avatarUrl={m.hostAvatarUrl} frame={m.hostFrame} size={44} />
                  <span className="flex-1 min-w-0">
                    <span className="font-display font-black block truncate" style={{ fontSize: 15 }}>{m.name}</span>
                    <span className="font-mono block truncate" style={{ fontSize: 11.5, color: C.mute, marginTop: 1 }}>{S.hostLabel}: {m.hostName}</span>
                    <span className="flex items-center flex-wrap" style={{ gap: 6, marginTop: 5 }}>{statusChip(m)}<Chip>{S.playersN(m.playerCount)}</Chip>{m.spectatorCount > 0 && <Chip><EyeIcon size={11} color={C.mute} /> {m.spectatorCount}</Chip>}</span>
                  </span>
                  <span aria-hidden style={{ color: C.mute, fontSize: 20 }}>›</span>
                </button>
              ))}</div>}
          </div>
        </div>
      </div>
      {sel && <RoomSheet m={sel} nickname={nickname} onClose={() => setOpen(null)} />}
      {creating && <CreateSheet nickname={nickname} onClose={() => setCreating(false)} />}
    </Frame>
  );
}
