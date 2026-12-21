import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket } from '@/lib/socket';
import { TableName } from '@/components/ui/tableUi';
import { PrivacyChip } from '@/components/ui/TablePrivacy';
import { ReactionLayer, ReactionButton } from '@/components/ui/TableFx';
import { fx, useTurnFx, useCountdownFx } from '@/lib/gameFx';
import { bindTableChat, loadTableChat, muteAtTable, sayAtTable, terminateTable, toLobbyTable, useTableChat } from '@/store/tableChat';

/**
 * What every table game has at its edge, the same way: 💬 the table's talk (players and watchers), ⛔ the host ending
 * a game that is going on (after a yes / no), and, once a game is over, "ლობიში დაბრუნება" for everybody — the room
 * and the seats stay, nobody makes a new room. Fixed to the bottom corners and sized small, so it covers no game control.
 */
export interface DockProps {
  /** The game's event prefix (`guess`, `lies`, `cn`, …). */
  prefix: string;
  matchId: string;
  meId: string;
  hostId: string;
  /** The host or staff: may silence somebody. */
  canModerate: boolean;
  /** A game is going on (not the lobby, not the results). */
  playing: boolean;
  /** The game is over and the results are on the screen. */
  over: boolean;
  /** Chat is the game's own (already has one). */
  noChat?: boolean;
  /** The table's talk is on the screen but this person may not write in it (the server refuses their lines too). */
  readOnly?: boolean;
  /** No 😊 reactions for this person right now (the server refuses them too). */
  noReact?: boolean;
  /** The chat box's own placeholder (a channel that is not "everybody": the ghosts'). */
  chatHint?: string;
  /** The accent colour of the game. */
  accent?: string;
  /** It is this player's move (not a watcher): a soft chime when it turns true. */
  myTurn?: boolean;
  /** Seconds left on the clock the player is waiting on: the last five tick. */
  secsLeft?: number;
  /**
   * OPT-IN "top" placement. When a game gives an element of its top action bar here, the 😊 and 💬 buttons (and ⛔ end game,
   * unless `endSlot` is given) are drawn INTO it instead of floating over the table's bottom corners, the chat opens as a panel
   * under the bar, and the lines of the table's talk appear under the bar too. Nothing is then fixed over the game's inputs.
   * Without it the dock is exactly what it always was.
   */
  slot?: HTMLElement | null;
  /** With `slot`: where the host's ⛔ end-game icon goes (next to the leave button). */
  endSlot?: HTMLElement | null;
  /** With `slot`: the height of the game's top bar in px (below the safe area) — where the panels start. */
  topOffset?: number;
  /** When the game ends: did this player win (true), lose (false); undefined/null: say nothing (watchers). */
  won?: boolean | null;
}

const PANEL = 'rgba(14,12,26,0.96)';
const all0 = (l: Array<{ n: number; u: string }> | undefined) => (l && l.length ? l[l.length - 1] : undefined);

export function TableDock({ prefix, matchId, meId, hostId, canModerate, playing, over, noChat, readOnly, noReact, chatHint, accent = '#4d9fff', myTurn, secsLeft, won, slot, endSlot, topOffset = 56 }: DockProps) {
  const key = `${prefix}:${matchId}`;
  const lines = useTableChat(s => s.lines[key]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [seen, setSeen] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const isHost = meId === hostId;

  useEffect(() => { if (!noChat) { bindTableChat(prefix); void loadTableChat(prefix, matchId); } }, [prefix, matchId, noChat]);
  useEffect(() => {
    let t: number | undefined;
    const h = (d: { id?: string; text?: string; clear?: string; ms?: number }) => {
      if (d?.id !== matchId) return;
      if (d.clear) { setNotice(null); return; }
      if (d.text) { setNotice(d.text); window.clearTimeout(t); t = window.setTimeout(() => setNotice(null), d.ms ?? 4000); }
    };
    (socket as any).on(`${prefix}:notice`, h);
    return () => { window.clearTimeout(t); (socket as any).off(`${prefix}:notice`, h); };
  }, [prefix, matchId]);
  useEffect(() => { const t = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000); return () => window.clearInterval(t); }, []);
  useTurnFx(!!myTurn && playing);
  useCountdownFx(secsLeft ?? 99, playing && secsLeft !== undefined);
  const wasOver = useRef(over);
  useEffect(() => { if (over && !wasOver.current && typeof won === 'boolean') (won ? fx.win : fx.lose)(); wasOver.current = over; }, [over, won]);
  const lastLine = all0(lines);
  const seenFx = useRef<number | null>(null);
  const born = useRef(Date.now());
  useEffect(() => { // a line from somebody else: a soft click (not for what was there when we came)
    if (seenFx.current !== null && Date.now() - born.current > 2000 && lastLine && lastLine.n !== seenFx.current && lastLine.u !== meId) fx.chat();
    seenFx.current = lastLine?.n ?? 0;
  }, [lastLine?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setSeen(lines?.length ?? 0); }, [open, lines]);
  useEffect(() => { if (!playing) setAsk(false); }, [playing]);

  const all = lines ?? [];
  const unread = open ? 0 : Math.max(0, all.length - seen);
  // A line stays on screen for 10 s and then fades away — nothing piles up and nothing keeps its place (open or not).
  const recent = all.filter(l => now - l.at < 10000).slice(-3);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    const bad = await sayAtTable(prefix, matchId, t);
    setNote(bad);
    if (bad) window.setTimeout(() => setNote(null), 2500);
  };
  const bottom = 'calc(env(safe-area-inset-bottom, 0px) + 10px)';

  // ── "top" placement (opt-in, see DockProps.slot): the buttons live in the game's own top bar ──
  const chip: React.CSSProperties = { position: 'relative', width: 34, height: 34, borderRadius: 17, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#fff', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.2)' };
  const endBtn = isHost && playing ? (
    <button onClick={() => setAsk(true)} aria-label="თამაშის დასრულება" title="თამაშის დასრულება" data-testid="table-terminate" className="active:scale-90 transition-transform"
      style={{ ...chip, color: '#ff8ca3', background: 'rgba(255,93,108,.14)', border: '1px solid rgba(255,93,108,.6)' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="5" y="5" width="14" height="14" rx="3" /></svg>
    </button>
  ) : null;
  const chatBtn = !noChat && !readOnly ? (
    <button onClick={() => setOpen(o => !o)} data-testid="tchat-open" aria-label="ჩატი" aria-expanded={open} className="active:scale-90 transition-transform"
      style={{ ...chip, borderColor: open ? accent : 'rgba(255,255,255,0.2)', background: open ? `${accent}26` : chip.background }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
      {unread > 0 && <span className="absolute min-w-[17px] h-[17px] px-1 rounded-full font-mono text-[10px] text-white flex items-center justify-center" style={{ top: -5, right: -5, background: '#ff5d6c', border: '1.5px solid #0a0a18' }} data-testid="tchat-unread">{unread > 9 ? '9+' : unread}</span>}
    </button>
  ) : null;
  const topUi = slot ? (
    <>
      {createPortal(<><PrivacyChip prefix={prefix} matchId={matchId} meId={meId} hostId={hostId} accent={accent} />{!noReact && <ReactionButton prefix={prefix} matchId={matchId} accent={accent} dir="down" size={34} top={`calc(env(safe-area-inset-top, 0px) + ${topOffset}px)`} />}{chatBtn}{!endSlot && endBtn}</>, slot)}
      {endSlot && createPortal(endBtn, endSlot)}
      {open && !noChat && !readOnly && (
        <div className="fixed flex items-center" style={{ left: 10, right: 10, top: `calc(env(safe-area-inset-top, 0px) + ${topOffset}px)`, gap: 6, zIndex: 746, maxWidth: 460, margin: '0 auto' }} data-testid="tchat-panel">
          <input value={text} onChange={e => setText(e.target.value.slice(0, 200))} onKeyDown={e => { if (e.key === 'Enter') void send(); }} autoFocus placeholder={chatHint ?? 'დაწერე ჩატში…'} maxLength={200} data-testid="tchat-input"
            style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 20, padding: '0 14px', fontSize: 16, color: '#fff', background: PANEL, border: `1.5px solid ${note ? '#ff5d6c' : `${accent}80`}`, outline: 'none', boxShadow: '0 6px 18px rgba(0,0,0,.45)' }} />
          <button onClick={() => { void send(); }} disabled={!text.trim()} data-testid="tchat-send" aria-label="გაგზავნა" className="font-display font-black text-white" style={{ width: 40, height: 40, borderRadius: 20, background: accent, opacity: text.trim() ? 1 : 0.4, flexShrink: 0 }}>➤</button>
          <button onClick={() => setOpen(false)} aria-label="ჩატის დახურვა" data-testid="tchat-close" className="flex items-center justify-center text-white/80" style={{ width: 40, height: 40, borderRadius: 20, background: PANEL, border: '1.5px solid rgba(255,255,255,.2)', flexShrink: 0 }}>✕</button>
        </div>
      )}
    </>
  ) : null;

  return (
    <>
      {notice && <div className="fixed left-1/2 -translate-x-1/2 z-[748] px-3.5 py-2 rounded-full font-mono text-[12px] text-white pointer-events-none" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: PANEL, border: `1px solid ${accent}80` }}>{notice}</div>}

      {!noChat && recent.length > 0 && (
        <div className="fixed pointer-events-none flex flex-col items-start" style={slot !== undefined ? { left: 10, right: 10, top: `calc(env(safe-area-inset-top, 0px) + ${topOffset + (open ? 52 : 6)}px)`, gap: 4, zIndex: 745 } : { left: 10, right: 60, bottom: `calc(env(safe-area-inset-bottom, 0px) + ${open ? 62 : 58}px)`, gap: 4, zIndex: 745 }} data-testid="tchat-feed">
          {recent.map(l => (
            <div key={l.n} className="flex items-center" style={{ gap: 6, maxWidth: '100%', padding: '4px 10px', borderRadius: 14, fontSize: 12.5, background: PANEL, border: `1px solid ${l.watcher ? 'rgba(165,139,255,.5)' : `${accent}59`}`, pointerEvents: canModerate ? 'auto' : 'none', opacity: now - l.at > 8500 ? 0.35 : 1, transition: 'opacity .8s ease' }}>
              <span className="font-display font-bold flex-shrink-0 text-white/90">{l.watcher ? '👁 ' : ''}<TableName userId={l.u} name={l.name} />:</span>
              <span className="font-mono text-white" style={{ wordBreak: 'break-word' }} data-testid="tchat-line">{l.text}</span>
              {canModerate && l.u !== meId && l.u !== hostId && (
                <button onClick={() => { if (window.confirm(`გავაჩუმო ${l.name}?`)) void muteAtTable(prefix, matchId, l.u, true); }} aria-label={`გაჩუმება ${l.name}`} style={{ fontSize: 12, flexShrink: 0 }}>🔇</button>
              )}
            </div>
          ))}
        </div>
      )}

      <ReactionLayer prefix={prefix} matchId={matchId} />
      {slot === undefined && (
      <div className="fixed flex items-center" style={{ left: 10, right: 10, bottom, gap: 6, zIndex: 746, pointerEvents: 'none', justifyContent: open ? 'stretch' : 'space-between' }}>
        {open ? (
          <div className="flex items-center flex-1" style={{ gap: 6, pointerEvents: 'auto', maxWidth: 460, margin: '0 auto', minWidth: 0 }}>
            <input value={text} onChange={e => setText(e.target.value.slice(0, 200))} onKeyDown={e => { if (e.key === 'Enter') void send(); }} autoFocus onBlur={e => { const to = e.relatedTarget as HTMLElement | null; if (!text.trim() && !to?.closest?.('[data-testid^="tchat-"]')) window.setTimeout(() => setOpen(false), 150); }} placeholder={note ?? chatHint ?? 'დაწერე ყველასთვის…'} data-testid="tchat-input" maxLength={200}
              style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 20, padding: '0 14px', fontSize: 14, color: '#fff', background: PANEL, border: `1.5px solid ${note ? '#ff5d6c' : `${accent}80`}`, outline: 'none' }} />
            <button onClick={() => { void send(); }} disabled={!text.trim()} data-testid="tchat-send" aria-label="გაგზავნა" className="font-display font-black text-white" style={{ width: 40, height: 40, borderRadius: 20, background: accent, opacity: text.trim() ? 1 : 0.5 }}>➤</button>
            <button onClick={() => setOpen(false)} aria-label="ჩატის დახურვა" data-testid="tchat-close" className="flex items-center justify-center font-display font-bold text-white" style={{ height: 40, padding: '0 12px', borderRadius: 20, fontSize: 12.5, background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.3)', whiteSpace: 'nowrap' }}>▾ დახურვა</button>
          </div>
        ) : (
          <>
            {isHost && playing ? (
              <button onClick={() => setAsk(true)} aria-label="თამაშის დასრულება" data-testid="table-terminate" className="font-display font-black active:scale-90 transition-transform whitespace-nowrap"
                style={{ pointerEvents: 'auto', height: 34, padding: '0 10px', borderRadius: 17, fontSize: 12, color: '#fff', background: 'rgba(255,93,108,.25)', border: '1px solid rgba(255,93,108,.65)' }}>⛔ დასრულება</button>
            ) : over ? <ReturnButton prefix={prefix} matchId={matchId} accent={accent} /> : <span />}
            <span className="flex items-center" style={{ gap: 4, marginLeft: 'auto', marginRight: noChat || readOnly ? 0 : 4 }}>
              <PrivacyChip prefix={prefix} matchId={matchId} meId={meId} hostId={hostId} accent={accent} size={36} />
              {!noReact && <ReactionButton prefix={prefix} matchId={matchId} accent={accent} />}
            </span>
            {!noChat && !readOnly && (
              <button onClick={() => setOpen(true)} data-testid="tchat-open" aria-label="ჩატი" className="relative" style={{ pointerEvents: 'auto', width: 40, height: 40, borderRadius: 20, fontSize: 18, background: PANEL, border: `1.5px solid ${accent}80`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }}>
                💬
                {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full font-mono text-[11px] text-white flex items-center justify-center" style={{ background: '#ff5d6c' }}>{unread > 9 ? '9+' : unread}</span>}
              </button>
            )}
          </>
        )}
      </div>
      )}

      {topUi}

      {ask && (
        <div className="fixed inset-0 z-[760] flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.75)' }} onClick={() => setAsk(false)}>
          <div className="w-full" style={{ maxWidth: 340, background: 'rgba(14,12,26,0.98)', borderRadius: 18, padding: 18, border: '1px solid rgba(255,93,108,.5)' }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" data-testid="table-terminate-ask">
            <p className="font-display font-black text-white" style={{ fontSize: 17, margin: '0 0 6px' }}>⛔ დავასრულოთ თამაში?</p>
            <p className="font-mono text-white/60" style={{ fontSize: 12.5, margin: '0 0 14px' }}>ყველა ლობიში დაბრუნდება, ქულები განულდება.</p>
            <div className="flex gap-2">
              <button onClick={() => { setAsk(false); void terminateTable(prefix, matchId); }} data-testid="table-terminate-yes" className="font-display font-black flex-1 text-white active:scale-95 transition-transform" style={{ height: 44, borderRadius: 12, background: 'linear-gradient(135deg,#ff5d6c,#ff8a5c)' }}>კი</button>
              <button onClick={() => setAsk(false)} data-testid="table-terminate-no" className="font-display font-bold flex-1 text-white/80 active:scale-95 transition-transform" style={{ height: 44, borderRadius: 12, border: '1.5px solid rgba(255,255,255,.2)' }}>არა</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** "ლობიში დაბრუნება" — everybody at the table may; otherwise the table goes back by itself. */
function ReturnButton({ prefix, matchId, accent }: { prefix: string; matchId: string; accent: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button onClick={() => { setBusy(true); void toLobbyTable(prefix, matchId).finally(() => setBusy(false)); }} disabled={busy} data-testid="table-to-lobby"
      className="font-display font-black active:scale-95 transition-transform whitespace-nowrap text-white"
      style={{ pointerEvents: 'auto', height: 34, padding: '0 12px', borderRadius: 17, fontSize: 12.5, background: `${accent}33`, border: `1px solid ${accent}b3` }}>↩ ლობიში დაბრუნება</button>
  );
}
