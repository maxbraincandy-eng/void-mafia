import { useEffect, useState } from 'react';
import { useGspStore } from '@/store/gspStore';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { Shell } from '@/components/toko/derbyUi';
import type { GspWatchItem } from '@/types/gsp';
import { S } from './gspStrings';
import { C, Panel, Btn, SmallLabel, GspIcon } from './gspUi';
import { PrivateToggle } from '@/components/ui/TablePrivacy';

const STATUS: Record<GspWatchItem['status'], { text: string; color: string }> = {
  lobby: { text: S.stLobby, color: C.mute }, play: { text: S.stPlay, color: C.red }, results: { text: S.stResults, color: C.green },
};
const goBtn = { height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: '#3a2000', background: 'linear-gradient(180deg,#ffd84a,#ff9f1c)', border: '2px solid #c77700' };

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateMatch, busy, error, clearError, closed, clearClosed } = useGspStore();
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>('choose');
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    if (mode === 'play') { void fetchList(); const iv = setInterval(() => { void fetchList(); }, 5000); return () => clearInterval(iv); }
    if (mode === 'watch') { void fetchWatchList(); const iv = setInterval(() => { void fetchWatchList(); }, 4000); return () => clearInterval(iv); }
    return undefined;
  }, [mode, fetchList, fetchWatchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  const watch = (c: string) => { if (c.trim()) void spectateMatch(c.trim().toUpperCase(), nickname); };
  const codeBox = (go: (c: string) => void, label: string) => (
    <div className="flex" style={{ gap: 8 }}>
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') go(code); }}
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label={S.codeLabel} data-testid="gsp-code"
        className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: C.cream, border: `2px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
      <button onClick={() => go(code)} disabled={!code.trim() || busy} data-testid="gsp-code-go" className="font-display font-bold disabled:opacity-40" style={{ ...goBtn, height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14 }}>{label}</button>
    </div>
  );
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };
  return (
    <Shell title={S.rooms} sub={mode === 'watch' ? S.roomsWatchSub : S.homeSub} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {closed && <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 12.5, color: '#7a4a00', margin: 0, padding: '8px 10px', borderRadius: 12, background: '#ffe9b0', border: '1px solid #f0b53a' }}>{S.closed}</p>}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} data-testid="gsp-mode-play" className="w-full text-center active:scale-[0.98] transition-transform" style={{ padding: '22px 12px', borderRadius: 22, background: 'linear-gradient(180deg,#ffd84a,#ff9f1c)', color: '#3a2000', border: '2px solid #c77700', boxShadow: '0 5px 0 #c77700' }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><GspIcon size={40} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>{S.playCard}</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, opacity: 0.8 }}>{S.playCardSub}</span>
              </button>
              <button onClick={() => setMode('watch')} data-testid="gsp-mode-watch" className="w-full text-center active:scale-[0.98] transition-transform" style={{ padding: '22px 12px', borderRadius: 22, background: C.cream, border: '2px solid rgba(43,29,14,.2)', boxShadow: '0 5px 0 rgba(43,29,14,.15)', color: C.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={C.orange} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>{S.watchCard}</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: C.mute }}>{S.watchCardSub}</span>
              </button>
            </div>
          )}
          {mode === 'play' && (<>
            <PrivateToggle />
            <Btn onClick={() => { void createRoom(nickname); }} disabled={busy} sub={S.newRoomSub} testId="gsp-new-room" style={{ width: '100%', minHeight: 56 }}>{S.newRoom}</Btn>
            {codeBox(join, S.join)}
            {error && <p className="font-mono" style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }} onClick={clearError}>{error}</p>}
            <div>
              <SmallLabel>{S.openRooms}</SmallLabel>
              {list.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: '#fff', padding: '18px 0', textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{S.noOpenRooms}</p>
                : list.map(m => (
                  <Panel key={m.id} style={{ marginBottom: 8 }}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.hostName}</p>
                        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{m.code} · {m.playerCount}/{m.maxPlayers}{m.status !== 'lobby' && <span style={{ color: '#7fe0a0' }}> · ● მიმდინარეობს</span>}</p>
                      </div>
                      <button onClick={() => join(m.code)} disabled={busy} className="font-display font-bold" style={goBtn}>{S.join}</button>
                    </div>
                  </Panel>
                ))}
            </div>
          </>)}
          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8 }}><EyeIcon size={18} color="#fff" /><p className="font-mono" style={{ fontSize: 12, color: '#fff', margin: 0, textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{S.watchCardSub}</p></div>
            {codeBox(watch, S.watch)}
            {error && <p className="font-mono" style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }} onClick={clearError}>{error}</p>}
            <div>
              <SmallLabel>{S.watchRooms}</SmallLabel>
              {watchList.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: '#fff', padding: '18px 0', textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{S.noWatchRooms}</p>
                : watchList.map(m => {
                  const st = STATUS[m.status];
                  return (
                    <Panel key={m.id} style={{ marginBottom: 8 }}>
                      <div className="flex items-center" style={{ gap: 10 }}>
                        <div className="flex-1 min-w-0">
                          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.hostName}</p>
                          <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 2 }}>
                            <span className="font-mono" style={{ fontSize: 11, color: C.mute, letterSpacing: 2 }}>{m.code}</span>
                            <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{m.playerCount}/{m.maxPlayers}</span>
                            <span className="font-mono" style={{ fontSize: 11, color: st.color }}>{st.text}</span>
                            {m.spectatorCount > 0 && <span className="inline-flex items-center font-mono" style={{ gap: 3, fontSize: 11, color: C.mute }}><EyeIcon size={11} color={C.mute} />{m.spectatorCount}</span>}
                          </div>
                        </div>
                        <button onClick={() => watch(m.code)} disabled={busy} className="font-display font-bold" style={goBtn}>{S.watch}</button>
                      </div>
                    </Panel>
                  );
                })}
            </div>
          </>)}
        </div>
      </div>
    </Shell>
  );
}
