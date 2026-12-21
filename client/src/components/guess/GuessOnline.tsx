import { useEffect, useState } from 'react';
import { useGuessStore } from '@/store/guessStore';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import type { GuessWatchItem } from '@/types/guess';
import { C, GuessIcon } from './guessUi';
import { PrivateToggle } from '@/components/ui/TablePrivacy';

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateMatch, busy, error, clearError, closed, clearClosed } = useGuessStore();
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
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label="შესვლა კოდით" data-testid="guess-code"
        className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
      <button onClick={() => go(code)} disabled={!code.trim() || busy} data-testid="guess-code-go" className="font-display font-bold disabled:opacity-40"
        style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>{label}</button>
    </div>
  );
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };

  return (
    <Shell title="ოთახები" sub={mode === 'watch' ? 'უყურე და მოუსმინე' : '4–12 მოთამაშე · ორი გუნდი · ხმით'} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {closed && (
            <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 12.5, color: C.gold, margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} data-testid="guess-mode-play" className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: 'linear-gradient(135deg,#34e0cf,#2ea8d8)', color: '#022a35', boxShadow: '0 8px 22px rgba(0,0,0,0.25)' }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><GuessIcon size={36} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>თამაში</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, opacity: 0.8 }}>შექმენი ოთახი ან შეუერთდი მეგობრებს</span>
              </button>
              <button onClick={() => setMode('watch')} data-testid="guess-mode-watch" className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: C.panel, border: `1px solid ${C.line}`, color: C.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={C.aqua} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>ყურება</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: C.mute }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</span>
              </button>
            </div>
          )}
          {mode === 'play' && (<>
            <PrivateToggle />
            <BigButton tone="sun" onClick={() => { void createRoom(nickname); }} disabled={busy} sub="4-დან 12 მოთამაშემდე · ორი გუნდი · ყურებაც შეიძლება">＋ ახალი ოთახი</BigButton>
            {codeBox(join, 'შესვლა')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <Label>ღია ოთახები</Label>
              {list.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '18px 0' }}>ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.</p>
                : list.map(m => (
                  <Card key={m.id} style={{ marginBottom: 8 }}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.hostName}</p>
                        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{m.code} · {m.playerCount}/{m.maxPlayers} · {m.status === 'play' ? 'მიმდინარეობს' : 'ლობი'}</p>
                      </div>
                      <button onClick={() => join(m.code)} disabled={busy} className="font-display font-bold"
                        style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>შესვლა</button>
                    </div>
                  </Card>
                ))}
            </div>
          </>)}
          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8 }}>
              <EyeIcon size={18} color={C.aqua} />
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</p>
            </div>
            {codeBox(watch, 'ყურება')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <Label>საყურებელი ოთახები</Label>
              {watchList.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '18px 0' }}>ახლა საყურებელი ოთახი არ არის.</p>
                : watchList.map(m => <WatchRow key={m.id} item={m} busy={busy} onWatch={() => watch(m.code)} />)}
            </div>
          </>)}
        </div>
      </div>
    </Shell>
  );
}

const STATUS_LABEL: Record<GuessWatchItem['status'], { text: string; color: string }> = {
  lobby: { text: 'ლობი', color: C.mute }, play: { text: '● მიმდინარეობს', color: C.green }, results: { text: 'შედეგი', color: C.gold },
};

function WatchRow({ item, busy, onWatch }: { item: GuessWatchItem; busy: boolean; onWatch: () => void }) {
  const st = STATUS_LABEL[item.status];
  return (
    <Card style={{ marginBottom: 8 }}>
      <div className="flex items-center" style={{ gap: 10 }}>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{item.hostName}</p>
          <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 2 }}>
            <span className="font-mono" style={{ fontSize: 11, color: C.mute, letterSpacing: 2 }}>{item.code}</span>
            <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{item.playerCount}/{item.maxPlayers}</span>
            <span className="font-mono" style={{ fontSize: 11, color: st.color }}>{st.text}</span>
            {item.spectatorCount > 0 && <span className="inline-flex items-center font-mono" style={{ gap: 3, fontSize: 11, color: C.mute }}><EyeIcon size={11} color={C.mute} />{item.spectatorCount}</span>}
          </div>
        </div>
        <button onClick={onWatch} disabled={busy} className="font-display font-bold"
          style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>ყურება</button>
      </div>
    </Card>
  );
}

