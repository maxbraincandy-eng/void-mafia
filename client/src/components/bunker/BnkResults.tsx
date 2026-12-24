import { useEffect, useMemo, useState } from 'react';
import { GameResults } from '@/components/ui/GameResults';
import { TableName } from '@/components/ui/tableUi';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { sfx } from '@/components/auction/aucSound';
import type { BnkState, BnkPlayer } from '@/types/bnk';
import { S, VERDICT_TEXT, CAT, CAT_ORDER } from './bnkStrings';
import { C, ACCENT, GREEN, RED, CardChip, HazardBar } from './bnkUi';

function Person({ p, fin, open, onToggle, mine }: { p: BnkPlayer; fin: NonNullable<BnkState['final']>; open: boolean; onToggle: () => void; mine: boolean }) {
  const survived = fin.survivors.includes(p.userId);
  const cards = fin.cards[p.userId] ?? [];
  const line = fin.epilogue.lines[p.userId];
  const out = fin.eliminated.find(e => e.id === p.userId);
  const tone = survived ? GREEN : RED;
  return (
    <div style={{ borderRadius: 16, background: mine ? 'rgba(245,179,1,.12)' : 'rgba(255,255,255,.06)', border: `1.5px solid ${tone}66`, opacity: survived ? 1 : 0.9 }} data-testid="bnk-final-row" data-survived={survived ? '1' : '0'}>
      <button onClick={onToggle} className="flex items-center w-full text-left" style={{ gap: 10, padding: '8px 10px' }} aria-expanded={open}>
        <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={36} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} /> <span style={{ color: tone }}>{survived ? '🚪' : '⛔'}</span></p>
          <p className="font-mono truncate" style={{ fontSize: 12, margin: 0, color: C.mute }}>{cards[0]?.text.split(' · ')[0]}{out ? ` · ${S.outRound(out.round)}` : ''}</p>
        </div>
        <span className="font-mono" style={{ color: C.mute, fontSize: 14 }}>{open ? '▾' : '▸'}</span>
      </button>
      {line && !survived && <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.5, margin: '0 12px 8px', color: '#ffd9d4', fontStyle: 'italic' }} data-testid="bnk-final-line">{line}</p>}
      {open && (
        <div className="flex flex-col" style={{ gap: 5, padding: '0 10px 10px' }}>
          {CAT_ORDER.map(cat => { const c = cards.find(x => x.cat === cat); return c ? (
            <div key={cat} className="flex items-start" style={{ gap: 8 }}><span style={{ fontSize: 15 }}>{CAT[cat].emoji}</span><p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.4, margin: 0, color: '#fff' }}><b style={{ color: CAT[cat].color }}>{CAT[cat].name}:</b> {c.text}</p></div>
          ) : null; })}
        </div>
      )}
    </div>
  );
}

export function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: BnkState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  const [open, setOpen] = useState<string | null>(null);
  const iLive = !!fin && fin.survivors.includes(meId);
  useEffect(() => { if (fin && !spectator && room.me.playing) { if (iLive) sfx.fanfare(); else sfx.unsold(); } }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (fin ? room.players.filter(p => fin.cards[p.userId]).map(p => {
    const survived = fin.survivors.includes(p.userId);
    return { userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: survived ? 1 : 2, score: null, extra: `${survived ? '🚪' : '⛔'} ${fin.cards[p.userId]![0]!.text.split(' · ')[0]}` };
  }) : []), [room.players, fin]);
  if (!fin) return null;
  const v = VERDICT_TEXT[fin.epilogue.verdict];
  // The epilogue is told sentence by sentence; the cards of everybody come after it.
  const sentences = fin.epilogue.text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const step = Math.min(0.7, 6 / Math.max(1, sentences.length));
  const boardAt = 1.6 + sentences.length * step + 0.4;
  const survivors = room.players.filter(p => fin.survivors.includes(p.userId));
  const gone = fin.eliminated.map(e => room.players.find(p => p.userId === e.id)).filter(Boolean) as BnkPlayer[];
  return (
    <div className="flex flex-col" style={{ gap: 12 }} data-testid="bnk-results">
      <div className="text-center" style={{ borderRadius: 20, overflow: 'hidden', background: `linear-gradient(160deg, ${v.color}22, rgba(12,15,11,.95))`, border: `1.5px solid ${v.color}99`, animation: 'bnkPop .7s .15s both' }}>
        <HazardBar h={6} />
        <div style={{ padding: '12px 12px 14px' }}>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute, letterSpacing: 2 }}>{S.verdictTitle.toUpperCase()}</p>
          <p style={{ fontSize: 38, margin: '2px 0 0' }}>{v.emoji}</p>
          <p className="font-display font-black" style={{ fontSize: 24, margin: 0, color: v.color }} data-testid="bnk-verdict">{fin.epilogue.verdictWord}</p>
          {room.me.playing && !spectator && <p className="font-display font-bold" style={{ fontSize: 14, margin: '6px 0 0', color: iLive ? GREEN : RED }} data-testid="bnk-isurvived">{iLive ? S.youSurvived : S.youOut}</p>}
        </div>
      </div>
      <div style={{ padding: '12px 14px', borderRadius: 18, background: 'rgba(255,255,255,.06)', border: `1px solid ${ACCENT}55`, animation: 'bnkRise .6s 1s both' }} data-testid="bnk-epilogue">
        <p className="font-display font-black" style={{ fontSize: 14, margin: '0 0 6px', color: ACCENT }}>📜 {S.epilogue} · {fin.scenario.title}</p>
        <p className="font-display" style={{ fontSize: 13.5, lineHeight: 1.65, margin: 0, color: '#fff' }}>{sentences.map((t, i) => <span key={i} style={{ animation: `bnkType .6s ${1.6 + i * step}s both`, display: 'inline' }}>{t}{' '}</span>)}</p>
        <p className="font-mono" style={{ fontSize: 12, margin: '8px 0 0', color: C.mute }}>{fin.epilogue.source === 'ai' ? S.aiNote : S.rulesNote}</p>
      </div>
      <GameResults title={S.title} accent={ACCENT} rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle} more={null} noPodium returnSecs={60}>
        <div className="flex flex-col" style={{ gap: 8, animation: `bnkRise .7s ${boardAt}s both` }} data-testid="bnk-cards-board">
          <p className="font-display font-black" style={{ fontSize: 13.5, margin: '2px 2px 0', color: GREEN }}>🚪 {S.survivorsTitle} · {survivors.length}</p>
          {survivors.map(p => <Person key={p.userId} p={p} fin={fin} open={open === p.userId} onToggle={() => setOpen(open === p.userId ? null : p.userId)} mine={p.userId === meId} />)}
          {gone.length > 0 && <p className="font-display font-black" style={{ fontSize: 13.5, margin: '8px 2px 0', color: RED }}>⛔ {S.eliminatedTitle} · {gone.length}</p>}
          {gone.map(p => <Person key={p.userId} p={p} fin={fin} open={open === p.userId} onToggle={() => setOpen(open === p.userId ? null : p.userId)} mine={p.userId === meId} />)}
        </div>
      </GameResults>
    </div>
  );
}
export { CardChip };
