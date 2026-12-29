import { useSilenced } from '@/store/ownerStore';
import { useEffect, useRef, useState } from 'react';
import { Icon, Modal, Button } from '@/components/ui/kit';
import { createPortal } from 'react-dom';
import { socket } from '@/lib/socket';
import { TableName } from '@/components/ui/tableUi';
import { useRoomChrome, useSlotBottom } from '@/store/roomChrome';
import { ReactionLayer, ReactionButton } from '@/components/ui/TableFx';
import { fx, useTurnFx, useCountdownFx } from '@/lib/gameFx';
import { ChatDrawer, ChatBadge, useUnread, type DrawerLine } from '@/components/chat/ChatDrawer';
import { useChatFloat } from '@/components/chat/chatFloat';
import { bindTableChat, loadTableChat, muteAtTable, sayAtTable, terminateTable, toLobbyTable, useTableChat } from '@/store/tableChat';

/**
 * What every table game has at its edge, the same way: 😊 reactions and 💬 the table's talk (players and watchers), drawn into
 * the game's top bar (the `<DockSlot />` beside its menu button) so nothing floats over the game; the host's "end the game"
 * (after a yes / no) and "ლობიში დაბრუნება" live in the room menu (`ExitMenu`), which this dock feeds through `roomChrome`.
 * A screen with no slot falls back to small buttons at the bottom corners.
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
  /** The game draws the table's lines itself, in its own flow: no floating feed over the screen. */
  noFeed?: boolean;
  /** The accent colour of the game. */
  accent?: string;
  /** It is this player's move (not a watcher): a soft chime when it turns true. */
  myTurn?: boolean;
  /** Seconds left on the clock the player is waiting on: the last five tick. */
  secsLeft?: number;
  /**
   * Where the 😊 and 💬 buttons are drawn. By default the `<DockSlot />` on screen (see RoomDoor) — the chat opens as a panel
   * under the bar and the lines of the table's talk appear under it too; a game may give its own element instead. With
   * neither, the buttons sit at the bottom corners.
   */
  slot?: HTMLElement | null;
  /** Deprecated, ignored: ending the game is a row of the room menu now. */
  endSlot?: HTMLElement | null;
  /** With `slot`: the height of the game's top bar in px (below the safe area) — where the panels start. */
  topOffset?: number;
  /** When the game ends: did this player win (true), lose (false); undefined/null: say nothing (watchers). */
  won?: boolean | null;
}

const PANEL = 'rgba(14,12,26,0.96)';
const all0 = (l: Array<{ n: number; u: string }> | undefined) => (l && l.length ? l[l.length - 1] : undefined);

export function TableDock({ prefix, matchId, meId, hostId, canModerate, playing, over, noChat, readOnly, noReact, chatHint, noFeed, accent = '#4d9fff', myTurn, secsLeft, won, slot: slotProp, topOffset = 56 }: DockProps) {
  const key = `${prefix}:${matchId}`;
  const lines = useTableChat(s => s.lines[key]);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const silent = useSilenced();   // the owner unseen: reads, but neither writes nor reacts
  if (silent) { readOnly = true; noReact = true; }
  const isHost = meId === hostId;
  const storeSlot = useRoomChrome(s => s.slot);
  const slot = slotProp !== undefined ? slotProp : storeSlot;
  // The first line under the top bar: measured from the slot, so a tall or wrapped header never hides the panels.
  const topPx = useSlotBottom(slot, topOffset);
  useEffect(() => {
    useRoomChrome.getState().setDock({ prefix, matchId, meId, hostId, accent, canEnd: isHost && playing, playing, over, askEnd: () => setAsk(true) });
    return () => { useRoomChrome.getState().setDock(null); };
  }, [prefix, matchId, meId, hostId, accent, isHost, playing, over]);

  useEffect(() => {
    if (noChat) return;
    bindTableChat(prefix); void loadTableChat(prefix, matchId);
    // A dropped phone missed lines: fetch the history again once it has been let back in.
    let t: number | undefined;
    const again = () => { window.clearTimeout(t); t = window.setTimeout(() => { void loadTableChat(prefix, matchId); }, 1500); };
    (socket as any).on('connect', again);
    return () => { window.clearTimeout(t); (socket as any).off('connect', again); };
  }, [prefix, matchId, noChat]);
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
  useEffect(() => { if (!playing) setAsk(false); }, [playing]);

  const all = lines ?? [];
  const drawerLines: DrawerLine[] = all.map(l => ({
    key: l.n, mine: l.u === meId, text: l.text, name: <TableName userId={l.u} name={l.name} />,
    tag: l.watcher ? <Icon name="eye" size={13} /> : undefined,
    action: canModerate && l.u !== meId && l.u !== hostId ? (
      <button onClick={() => { if (window.confirm(`გავაჩუმო ${l.name}?`)) void muteAtTable(prefix, matchId, l.u, true); }} aria-label={`გაჩუმება ${l.name}`} className="vmk vmk-hit" style={{ flexShrink: 0, width: 24, height: 24, display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,.55)' }}><Icon name="micOff" size={15} /></button>
    ) : undefined,
  }));
  const unread = useUnread(drawerLines, open);
  const float = useChatFloat(s => s.on);
  // A line stays on screen for 10 s and then fades away — nothing piles up. Off with the drawer's switch or while it is open.
  const recent = float && !open ? all.filter(l => now - l.at < 10000).slice(-3) : [];
  const bottom = 'calc(env(safe-area-inset-bottom, 0px) + 10px)';

  // ── "top" placement (opt-in, see DockProps.slot): the buttons live in the game's own top bar ──
  const chip: React.CSSProperties = { position: 'relative', width: 40, height: 40, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#fff', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.2)' };
  const chatBtn = !noChat ? (
    <button onClick={() => setOpen(o => !o)} data-testid="tchat-open" aria-label="ჩატი" aria-expanded={open} className="vmk vmk-hit active:scale-90 transition-transform"
      style={{ ...chip, borderColor: open ? accent : 'rgba(255,255,255,0.2)', background: open ? `${accent}26` : chip.background }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
      <ChatBadge n={unread} />
    </button>
  ) : null;
  const topUi = slot ? (
    <>
      {createPortal(<>{!noReact && <ReactionButton prefix={prefix} matchId={matchId} accent={accent} dir="down" size={40} top={`${topPx}px`} />}{chatBtn}</>, slot)}
    </>
  ) : null;

  return (
    <>
      {notice && <div className="fixed left-1/2 -translate-x-1/2 z-[748] px-3.5 py-2 rounded-full font-mono text-[13px] text-white pointer-events-none" style={{ top: slot ? topPx : 'calc(env(safe-area-inset-top, 0px) + 58px)', background: PANEL, border: `1px solid ${accent}80` }}>{notice}</div>}

      {!noChat && !noFeed && recent.length > 0 && (
        <div className="fixed pointer-events-none flex flex-col items-start" style={slot ? { left: 10, right: 10, top: topPx, gap: 4, zIndex: 745 } : { left: 10, right: 60, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 58px)', gap: 4, zIndex: 745 }} data-testid="tchat-feed">
          {recent.map(l => (
            <div key={l.n} className="flex items-center" style={{ gap: 6, maxWidth: '100%', padding: '4px 10px', borderRadius: 14, fontSize: 12.5, background: PANEL, border: `1px solid ${l.watcher ? 'rgba(165,139,255,.5)' : `${accent}59`}`, pointerEvents: canModerate ? 'auto' : 'none', opacity: now - l.at > 8500 ? 0.35 : 1, transition: 'opacity .8s ease' }}>
              <span className="font-display font-bold flex-shrink-0 text-white/90">{l.watcher && <Icon name="eye" size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: -2 }} />}<TableName userId={l.u} name={l.name} />:</span>
              <span className="font-mono text-white" style={{ wordBreak: 'break-word' }} data-testid="tchat-line">{l.text}</span>
              {canModerate && l.u !== meId && l.u !== hostId && (
                <button onClick={() => { if (window.confirm(`გავაჩუმო ${l.name}?`)) void muteAtTable(prefix, matchId, l.u, true); }} aria-label={`გაჩუმება ${l.name}`} className="vmk vmk-hit" style={{ flexShrink: 0, width: 24, height: 24, display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,.7)' }}><Icon name="micOff" size={15} /></button>
              )}
            </div>
          ))}
        </div>
      )}

      <ReactionLayer prefix={prefix} matchId={matchId} />
      {!slot && (
      <div className="fixed flex items-center" style={{ left: 10, right: 10, bottom, gap: 6, zIndex: 746, pointerEvents: 'none', justifyContent: 'space-between' }}>
        {over ? <ReturnButton prefix={prefix} matchId={matchId} accent={accent} /> : <span />}
        <span className="flex items-center" style={{ gap: 4, marginLeft: 'auto', marginRight: noChat ? 0 : 4 }}>
          {!noReact && <ReactionButton prefix={prefix} matchId={matchId} accent={accent} />}
        </span>
        {!noChat && (
          <button onClick={() => setOpen(true)} data-testid="tchat-open" aria-label="ჩატი" className="relative flex items-center justify-center text-white" style={{ pointerEvents: 'auto', width: 44, height: 44, borderRadius: 22, background: PANEL, border: `1.5px solid ${accent}80`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }}>
            <Icon name="chat" size={21} />
            <ChatBadge n={unread} />
          </button>
        )}
      </div>
      )}

      <ChatDrawer open={open && !noChat} onClose={() => setOpen(false)} lines={drawerLines} accent={accent} placeholder={chatHint}
        readOnlyNote={readOnly ? 'მხოლოდ კითხვა შეგიძლია' : undefined} onSend={t => sayAtTable(prefix, matchId, t)} />

      {topUi}

      <Modal open={ask} onClose={() => setAsk(false)} accent="#ff5d6c" testId="table-terminate-ask" title="დავასრულოთ თამაში?"
        footer={<>
          <Button variant="secondary" onClick={() => setAsk(false)} data-testid="table-terminate-no">არა</Button>
          <Button variant="danger" onClick={() => { setAsk(false); void terminateTable(prefix, matchId); }} data-testid="table-terminate-yes">კი</Button>
        </>}>
        <p className="font-mono text-white/70" style={{ fontSize: 13.5, margin: 0 }}>ყველა ლობიში დაბრუნდება, ქულები განულდება.</p>
      </Modal>
    </>
  );
}

/** "ლობიში დაბრუნება" — everybody at the table may; otherwise the table goes back by itself. */
function ReturnButton({ prefix, matchId, accent }: { prefix: string; matchId: string; accent: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button onClick={() => { setBusy(true); void toLobbyTable(prefix, matchId).finally(() => setBusy(false)); }} disabled={busy} data-testid="table-to-lobby"
      className="font-display font-black active:scale-95 transition-transform whitespace-nowrap text-white"
      style={{ pointerEvents: 'auto', height: 40, padding: '0 16px', borderRadius: 20, fontSize: 13, background: `${accent}33`, border: `1px solid ${accent}b3` }}>ლობიში დაბრუნება</button>
  );
}
