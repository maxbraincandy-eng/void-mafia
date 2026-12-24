import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useGspStore } from '@/store/gspStore';
import type { GspState, GspPlayer, GspBoardNight } from '@/types/gsp';
import { S, ROLE } from './gspStrings';
import { gspAudio } from './gspAudio';
import { C, Panel, Btn, Bubble, Village, Sun, TimeBar, fmtSecs, useLeft } from './gspUi';

/** The length a phase had when it began (the time left the first time this screen saw it): the bar's full width. */
function useTotal(key: string, left: number): number {
  const r = useRef({ key, total: left });
  if (r.current.key !== key) r.current = { key, total: left };
  if (left > r.current.total) r.current.total = left;
  return Math.max(1, r.current.total);
}

export const nmOf = (room: GspState) => (id: string): string => room.players.find(p => p.userId === id)?.nickname ?? '?';
/** "ამბობენ, რომ …" + the rumor exactly as it is (a name is never changed: it may be Latin or anything else). */
export const lead = (t: string) => `${S.boardRumorLead} ${t}`;
const white = { color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.45)' } as const;

/** A person as a token: avatar and name; expelled ones are grey ghosts, the silenced wear a 🤐. */
export function Chip({ p, on, mark, onClick, disabled, testId, dim, size = 40, night }: { p: GspPlayer; on?: boolean; mark?: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; dim?: boolean; size?: number; night?: boolean }) {
  const ghost = !p.alive;
  return (
    <button onClick={onClick} disabled={disabled || !onClick} data-testid={testId} data-alive={p.alive ? '1' : '0'} data-silenced={p.silenced ? '1' : '0'} aria-pressed={on}
      className="relative flex flex-col items-center active:scale-95 transition-transform"
      style={{ width: 80, padding: '8px 4px 6px', borderRadius: 16, opacity: dim || !p.connected ? 0.55 : 1, background: on ? '#fff0c2' : night ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.9)', border: `2.5px solid ${on ? C.orange : 'rgba(43,29,14,.14)'}`, boxShadow: on ? '0 0 0 3px rgba(255,159,28,.35)' : '0 2px 0 rgba(43,29,14,.1)', transition: 'background .2s, border-color .2s' }}>
      <span style={{ filter: ghost ? 'grayscale(1) brightness(.8)' : undefined, display: 'flex' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} /></span>
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, marginTop: 3, color: night && !on ? '#fff' : ghost ? C.mute : C.ink, textDecoration: ghost ? 'line-through' : undefined }}><TableName userId={p.userId} name={p.nickname} /></span>
      {mark && <span className="absolute" style={{ right: 3, top: 2, fontSize: 14 }}>{mark}</span>}
      {p.silenced && !ghost && <span className="absolute" style={{ left: 3, top: 2, fontSize: 15 }} data-testid="gsp-silenced-mark" title={S.heardBy}>🤐</span>}
      {ghost && <span className="absolute" style={{ left: 3, top: 2, fontSize: 14 }} data-testid="gsp-ghost-mark">{p.out?.gossiper ? '🗣' : '👻'}</span>}
    </button>
  );
}

// ── The private card: your role ─────────────────────────────────────────────────

export function RoleCard({ role }: { role: 'gossiper' | 'villager' | null }) {
  const [up, setUp] = useState(false);
  useEffect(() => { gspAudio.flip(); const t = window.setTimeout(() => { setUp(true); gspAudio.pop(); }, 800); return () => window.clearTimeout(t); }, []);
  const W = 244, H = typeof window === 'undefined' ? 300 : Math.min(300, Math.max(230, window.innerHeight - 470));
  const g = role === 'gossiper';
  return (
    <div className="flex flex-col items-center" style={{ gap: 10 }} data-testid="gsp-private" data-role={up ? role ?? '' : 'back'}>
      <p className="font-display font-black" style={{ fontSize: 15, margin: 0, ...white }}>{S.dealTitle}</p>
      {!up ? (
        <div style={{ width: W, height: H, borderRadius: 24, background: 'linear-gradient(160deg,#ffd84a,#ff9f1c)', border: '4px solid #fff', boxShadow: '0 8px 0 rgba(0,0,0,.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'gspWobble 1.2s infinite' }}>
          <span className="font-display font-black" style={{ fontSize: 64, color: '#fff', textShadow: '0 3px 0 rgba(0,0,0,.2)' }}>?</span>
        </div>
      ) : (
        <div data-testid={g ? 'gsp-card-gossiper' : 'gsp-card-villager'} style={{ width: W, minHeight: H, borderRadius: 24, padding: '18px 16px', background: g ? 'linear-gradient(160deg,#ffe3e8,#ffb3c4)' : 'linear-gradient(160deg,#e4ffe0,#a8e6a0)', border: `4px solid ${g ? '#ff5d8f' : '#3fae5a'}`, boxShadow: '0 8px 0 rgba(0,0,0,.18)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, animation: 'gspFlip .45s both' }}>
          <span style={{ fontSize: 64, lineHeight: 1, animation: 'gspBounce 1.4s infinite' }}>{g ? '🗣' : '🏡'}</span>
          <p className="font-display font-black text-center" style={{ fontSize: 21, lineHeight: 1.2, margin: 0, color: C.ink }}>{g ? S.youGossiper : S.youVillager}</p>
          <p className="font-display text-center" style={{ fontSize: 12.5, lineHeight: 1.5, margin: 0, color: C.ink }}>{g ? S.youGossiperSub : S.youVillagerSub}</p>
        </div>
      )}
    </div>
  );
}

/** My own state, as a chip: my role (a tap shows the card again) and, when I heard the rumor, the 🤐. */
export function StatusChips({ room, onClick }: { room: GspState; onClick: () => void }) {
  if (!room.me.playing) return null;
  const ghost = !room.me.alive;
  const g = room.me.role === 'gossiper';
  return (
    <>
      <button onClick={ghost ? undefined : onClick} data-testid="gsp-status" data-role={ghost ? 'ghost' : room.me.role ?? ''} className="font-display font-bold"
        style={{ minHeight: 44, padding: '0 14px', borderRadius: 20, fontSize: 12.5, color: ghost ? C.mute : g ? '#7a0f2b' : '#0d4a1f', background: ghost ? '#ece6d6' : g ? '#ffd3de' : '#c9f2c6', border: `2px solid ${ghost ? '#c9bfa6' : g ? '#ff5d8f' : '#3fae5a'}`, boxShadow: '0 2px 0 rgba(0,0,0,.12)' }}>
        {ghost ? S.chipGhost : g ? S.chipGossiper : S.chipVillager}
      </button>
      {room.me.silenced && <span className="font-display font-bold inline-flex items-center" data-testid="gsp-silenced-chip" style={{ minHeight: 44, padding: '0 14px', borderRadius: 20, fontSize: 12.5, color: '#3b2a00', background: '#ffe9a8', border: '2px solid #f0b53a' }}>{S.chipSilenced}</span>}
    </>
  );
}

// ── The deal ────────────────────────────────────────────────────────────────────

export function Deal({ room, stateAt }: { room: GspState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const total = useTotal(`deal:${room.id}`, room.left);
  return (
    <div className="flex flex-col items-center text-center" style={{ gap: 12, padding: '14px 16px 24px' }} data-testid="gsp-deal">
      {room.me.playing ? <RoleCard role={room.me.role} />
        : <><Sun size={90} /><p className="font-mono" style={{ fontSize: 12.5, maxWidth: 280, ...white }}>{S.dealWait}</p></>}
      <div style={{ width: 240 }}><TimeBar left={left} total={total} /></div>
    </div>
  );
}

// ── The night ───────────────────────────────────────────────────────────────────

const fill = (text: string, name: string | null): string => text.replace('{name}', name ?? S.gHole);

function Picker({ room }: { room: GspState }) {
  const n = room.me.night!;
  const { act } = useGspStore.getState();
  const nm = nmOf(room);
  const byId = useMemo(() => new Map(room.players.map(p => [p.userId, p])), [room.players]);
  const lastOpts = useRef('');
  useEffect(() => { const k = n.options.map(o => o.id).join(','); if (lastOpts.current && lastOpts.current !== k) gspAudio.flip(); lastOpts.current = k; }, [n.options]);
  useEffect(() => { if (n.rumor !== null) gspAudio.kazoo(); }, [n.rumor]);
  if (n.targets.length === 0) {
    return <Panel tone="sun" style={{ maxWidth: 420, width: '100%' }}><p className="font-display font-bold text-center" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }} data-testid="gsp-no-targets">{S.gNoTargets}</p></Panel>;
  }
  return (
    <Panel style={{ maxWidth: 420, width: '100%', borderColor: C.orange }}>
      <div data-testid="gsp-picker" className="flex flex-col" style={{ gap: 10 }}>
        <p className="font-display font-black text-center" style={{ margin: 0, fontSize: 15 }}>{S.gTitle}</p>
        <p className="font-display font-bold" style={{ margin: 0, fontSize: 12.5, color: C.mute }}>{S.gStep1}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 6 }} data-testid="gsp-targets">
          {n.targets.map(id => { const p = byId.get(id); return p ? <Chip key={id} p={p} on={n.target === id} mark={n.target === id ? '🎯' : undefined} onClick={() => { void act({ target: id }); }} testId={`gsp-target-${id}`} size={34} /> : null; })}
        </div>
        <p className="font-display font-bold" style={{ margin: 0, fontSize: 12.5, color: C.mute }}>{S.gStep2}</p>
        {!n.target && <p className="font-mono text-center" style={{ margin: 0, fontSize: 12, color: C.mute }}>{S.gPickTarget}</p>}
        <div className="flex flex-col" style={{ gap: 6 }} data-testid="gsp-options" data-count={n.options.length}>
          {n.options.map((o, i) => {
            const on = n.rumor === o.id;
            return (
              <button key={`${o.id}`} disabled={!n.target} onClick={() => { void act({ rumor: o.id }); }} data-testid={`gsp-option-${i}`} data-picked={on ? '1' : '0'} aria-pressed={on}
                className="text-left font-display font-bold active:scale-[0.98] transition-transform" style={{ minHeight: 56, padding: '8px 12px', borderRadius: 14, fontSize: 13.5, lineHeight: 1.4, color: C.ink, background: on ? '#fff0c2' : '#fffdf3', border: `2.5px solid ${on ? C.orange : C.line}`, boxShadow: on ? '0 0 0 3px rgba(255,159,28,.3)' : undefined, opacity: n.target ? 1 : 0.55, animation: `gspRise .3s ${i * 0.06}s both` }}>
                {on && <span aria-hidden>✓ </span>}{fill(o.text, n.target ? nm(n.target) : null)}
              </button>
            );
          })}
        </div>
        <p className="font-mono text-center" style={{ margin: 0, fontSize: 12, color: C.mute }}>{n.rumor !== null ? S.gRumorChosen : S.gTimeout}</p>
      </div>
    </Panel>
  );
}

export function Night({ room, stateAt, canPlay }: { room: GspState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = room.settings.night * 1000;
  useEffect(() => { gspAudio.night(); }, [room.n]);
  // windows light up one by one (decoration only: it is seeded by the room and the night, never by what anybody does)
  useEffect(() => { const ids = [0, 1, 2].map(i => window.setTimeout(() => gspAudio.window(), 900 + i * 1700)); return () => ids.forEach(window.clearTimeout); }, [room.n]);
  const g = !!room.me.night;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="gsp-night" data-gossiper={g ? '1' : '0'}>
      <div className="relative flex flex-col items-center min-h-full" style={{ gap: 10, padding: '6px 16px 64px' }}>
        <div className="flex items-center" style={{ gap: 12, maxWidth: 360 }}>
          <span aria-hidden style={{ fontSize: 40, lineHeight: 1, animation: 'gspBounce 3s infinite' }}>🌙</span>
          <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff', lineHeight: 1.3 }} data-testid="gsp-night-head">{S.nightCaption}</p>
          <span className="font-display font-black" style={{ fontSize: 34, color: '#ffe066', minWidth: 34, textAlign: 'center' }} data-testid="gsp-night-timer">{Math.ceil(left / 1000)}</span>
        </div>
        <div style={{ width: 260 }}><TimeBar left={left} total={total} /></div>
        {!g && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: '#d6d9ff' }}>{S.nightSub}</p>}
        {canPlay && room.me.alive && !g && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: '#d6d9ff', maxWidth: 300 }} data-testid="gsp-night-wait">{S.nightWait}</p>}
        {canPlay && room.me.alive && !g && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: '#aab0ff' }}>{S.nightChatClosed}</p>}
        {canPlay && g && <Picker room={room} />}
        <div className="w-full pointer-events-none" style={{ marginTop: 'auto', paddingTop: 12 }}><Village night seed={room.n} /></div>
      </div>
    </div>
  );
}

// ── The morning: the village board ──────────────────────────────────────────────

/** One night's board: the rumors in bubbles ("ამბობენ, რომ …"), and who is silent now. `animate`: the bubbles pop and type; else they are plain. */
export function BoardCard({ night, room, animate, compact }: { night: GspBoardNight; room: GspState; animate?: boolean; compact?: boolean }) {
  const nm = nmOf(room);
  return (
    <div className="flex flex-col" style={{ gap: compact ? 6 : 14 }} data-testid="gsp-board-night" data-n={night.n}>
      {night.rumors.length === 0 && <Panel tone="sun"><p className="font-display font-bold text-center" style={{ margin: 0, fontSize: 13.5 }} data-testid="gsp-board-quiet">{S.boardQuiet}</p></Panel>}
      {night.rumors.map((r, i) => animate
        ? <Bubble key={i} text={lead(r.text)} delay={500 + i * 3700} onPop={() => { gspAudio.pop(); gspAudio.kazoo(); }} onTick={() => gspAudio.type()} testId={`gsp-rumor-${i}`} />
        : <div key={i} className="font-display font-bold" data-testid={`gsp-rumor-${i}`} style={{ background: '#fffdf2', border: '2px solid #ffb703', borderRadius: 16, padding: '8px 12px', fontSize: 13.5, lineHeight: 1.45, color: C.ink }}>💬 {lead(r.text)}</div>)}
      {night.silenced.length > 0 && (
        <div data-testid="gsp-silenced-list" style={{ animation: animate ? `gspRise .5s ${0.7 + night.rumors.length * 3.7}s both` : undefined, background: '#fff3c4', border: '2px solid #f0b53a', borderRadius: 14, padding: '8px 12px' }}>
          <p className="font-display font-bold" style={{ margin: 0, fontSize: 13, color: '#5a3b00', lineHeight: 1.5 }}>{S.heardBy}: {night.silenced.map(nm).join(', ')}</p>
        </div>
      )}
    </div>
  );
}

export function Morning({ room, stateAt }: { room: GspState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const total = useTotal(`morning:${room.id}:${room.n}`, room.left);
  const night = room.board[room.board.length - 1];
  const shhAt = ((night?.rumors.length ?? 0) * 3.7 + 0.7) * 1000;
  const [shh, setShh] = useState(false);
  useEffect(() => { gspAudio.gong(); }, [room.n]);
  useEffect(() => {
    setShh(false);
    if (!night || night.silenced.length === 0) return;
    const t = window.setTimeout(() => { setShh(true); gspAudio.shh(); }, shhAt);
    return () => window.clearTimeout(t);
  }, [room.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="gsp-morning">
      <div className="relative flex flex-col items-center min-h-full" style={{ gap: 12, padding: '6px 16px 64px' }}>
        <div className="flex items-center" style={{ gap: 10 }}><Sun size={44} /><p className="font-display font-black" style={{ fontSize: 21, margin: 0, ...white }} data-testid="gsp-board-title">{S.boardTitle}</p></div>
        <div className="w-full" style={{ maxWidth: 420 }}>
          {night ? <BoardCard key={`${room.id}:${room.n}`} night={night} room={room} animate /> : null}
        </div>
        {room.me.silenced && shh && <p className="font-display font-black text-center" role="status" data-testid="gsp-you-heard" style={{ margin: 0, padding: '10px 14px', borderRadius: 16, fontSize: 14, lineHeight: 1.5, color: '#3b2a00', background: '#ffe9a8', border: '2px solid #f0b53a', maxWidth: 420, animation: 'gspPop .4s both' }}>{S.youHeard}</p>}
        <div style={{ width: 240 }}><TimeBar left={left} total={total} /></div>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, ...white }}>{S.morningHint}</p>
        <div className="w-full pointer-events-none" style={{ marginTop: 'auto', paddingTop: 8 }}><Village night={false} /></div>
      </div>
    </div>
  );
}

// ── The day ─────────────────────────────────────────────────────────────────────

const noteKey = (room: GspState) => `gsp-notes:${room.code}`;
export function NotesBody({ room }: { room: GspState }) {
  const [text, setText] = useState(() => { try { return localStorage.getItem(noteKey(room)) ?? ''; } catch { return ''; } });
  const save = (v: string) => { setText(v); try { localStorage.setItem(noteKey(room), v); } catch { /* a convenience */ } };
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="gsp-notes">
      <div>
        <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: 1.6, color: C.mute, margin: '0 0 6px' }}>{S.notesBoard}</p>
        <div className="flex flex-col" style={{ gap: 6 }}>
          {room.board.length === 0 ? <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{S.notesNone}</p>
            : room.board.map(b => (
              <div key={b.n}>
                <p className="font-display font-black" style={{ fontSize: 12, margin: '0 0 3px', color: C.orange }}>{S.boardNight(b.n)}</p>
                {b.rumors.length === 0 ? <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{S.boardQuiet}</p>
                  : b.rumors.map((r, i) => <p key={i} className="font-display font-bold" style={{ fontSize: 12.5, margin: '0 0 4px', padding: '6px 10px', borderRadius: 10, background: '#fff3c4' }}>{lead(r.text)}</p>)}
                {b.silenced.length > 0 && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.heardBy}: {b.silenced.map(nmOf(room)).join(', ')}</p>}
              </div>
            ))}
        </div>
      </div>
      <div>
        <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: 1.6, color: C.mute, margin: '0 0 6px' }}>{S.notesFree}</p>
        <textarea value={text} onChange={e => save(e.target.value)} placeholder={S.notesPlaceholder} rows={5} maxLength={1200} data-testid="gsp-notes-text"
          className="w-full font-display outline-none" style={{ fontSize: 14, color: C.ink, background: '#fffdf3', border: `2px solid ${C.line}`, borderRadius: 12, padding: 10, resize: 'none' }} />
      </div>
    </div>
  );
}

export function Day({ room, stateAt, canPlay, onNotes }: { room: GspState; stateAt: number; canPlay: boolean; onNotes: () => void }) {
  const left = useLeft(room.left, stateAt);
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const nReady = here.filter(p => p.ready).length;
  const { ready } = useGspStore.getState();
  const voteIn = room.voteIn === null ? null : Math.max(0, room.voteIn - (Date.now() - stateAt));
  const warn = voteIn === null && left > 0 && left <= 10_000;
  const me = room.me;
  const night = room.board[room.board.length - 1];
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="gsp-day">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        {voteIn !== null ? (
          <p className="font-display font-black text-center" style={{ fontSize: 16, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#fff', background: 'linear-gradient(135deg,#ff5d8f,#e5384f)', animation: 'gspPop .4s both' }} role="status" data-testid="gsp-all-ready">{S.allReady(Math.ceil(voteIn / 1000))}</p>
        ) : warn ? (
          <p className="font-display font-black text-center" style={{ fontSize: 15, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#fff', background: '#e5384f', animation: 'gspShake .5s both' }} role="status" data-testid="gsp-day-warn">{S.dayWarn(Math.ceil(left / 1000))}</p>
        ) : null}
        <p className="font-display font-black" style={{ fontSize: 40, margin: 0, lineHeight: 1, ...white }} data-testid="gsp-day-timer">{fmtSecs(left)}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={room.settings.day * 1000} hot={left < 20_000} /></div>
        {canPlay && me.alive && me.silenced && (
          <p className="font-display font-bold text-center" role="status" data-testid="gsp-silenced-banner" style={{ margin: 0, padding: '8px 12px', borderRadius: 14, fontSize: 12.5, lineHeight: 1.5, color: '#3b2a00', background: '#ffe9a8', border: '2px solid #f0b53a', maxWidth: 360 }}>🤐 {S.silencedNote}</p>
        )}
        {night && <div className="w-full" style={{ maxWidth: 380 }}><BoardCard night={night} room={room} compact /></div>}
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, maxWidth: 330, lineHeight: 1.5, ...white }}>{S.daySub}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }} data-testid="gsp-grid">
          {room.players.map(p => <Chip key={p.userId} p={p} mark={p.alive && p.ready ? '✓' : undefined} dim={p.left} testId={`gsp-chip-${p.userId}`} />)}
        </div>
        {canPlay && me.alive && (
          <div className="flex flex-col items-center w-full" style={{ gap: 8, maxWidth: 360 }}>
            <Btn tone="ghost" onClick={onNotes} testId="gsp-notes-btn" style={{ width: '100%' }}>{S.notesBtn}</Btn>
            <Btn tone={me.ready ? 'ghost' : 'green'} onClick={() => { void ready(!me.ready); }} testId="gsp-ready" style={{ width: '100%' }}>{me.ready ? S.readyOn : S.readyBtn}</Btn>
            <p className="font-mono" style={{ fontSize: 12, margin: 0, ...white }}>{S.readyN(nReady, here.length)}</p>
          </div>
        )}
        {canPlay && !me.alive && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, ...white }} data-testid="gsp-ghost-note">{S.voteGhost}</p>}
        {!(canPlay && me.alive && me.silenced) && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, ...white }}>{S.chatArrow}</p>}
      </div>
    </div>
  );
}

// ── The vote ────────────────────────────────────────────────────────────────────

export function Vote({ room, stateAt, meId, canPlay, onNotes }: { room: GspState; stateAt: number; meId: string; canPlay: boolean; onNotes: () => void }) {
  const left = useLeft(room.left, stateAt);
  const { vote } = useGspStore.getState();
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = here.filter(p => p.voted).length;
  const waiting = here.filter(p => !p.voted);
  const runoff = room.candidates.length > 0;
  const total = useTotal(`vote:${room.id}:${room.n}:${runoff}`, room.left);
  const allIn = here.length > 0 && waiting.length === 0;
  const nm = nmOf(room);
  const can = canPlay && room.me.alive;
  const voteKey = `${n}:${room.me.vote ?? ''}`, lastVoteKey = useRef(voteKey);
  useEffect(() => { if (voteKey !== lastVoteKey.current) { lastVoteKey.current = voteKey; gspAudio.voteClick(); } }, [voteKey]);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="gsp-vote" data-runoff={runoff ? '1' : '0'}>
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 22, margin: 0, ...white }}>{runoff ? `⚖️ ${S.runoffTitle}` : `🗳 ${S.voteTitle}`}</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, maxWidth: 330, ...white }}>{can ? (runoff ? S.runoffSub : S.voteSub) : canPlay ? S.voteGhost : S.voteSpec}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={total} hot={left < 10_000} /></div>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, ...white }}>{fmtSecs(left)} · {S.votedN(n, here.length)}</p>
        {allIn && <p className="font-display font-black text-center" style={{ fontSize: 14, margin: 0, padding: '4px 12px', borderRadius: 12, background: '#fff3a8', color: C.ink, animation: 'gspPop .4s both' }} role="status" data-testid="gsp-all-voted">{S.allVoted}</p>}
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
          {room.players.map(p => {
            const self = p.userId === meId;
            const ok = can && !self && p.alive && (!runoff || room.candidates.includes(p.userId));
            return <Chip key={p.userId} p={p} on={room.me.vote === p.userId} mark={room.me.vote === p.userId ? '🗳' : p.voted ? '✓' : undefined} dim={p.left || (runoff && p.alive && !room.candidates.includes(p.userId))}
              onClick={ok ? () => { void vote(p.userId); } : undefined} testId={`gsp-vote-${p.userId}`} />;
          })}
        </div>
        {can && (
          <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, padding: '7px 12px', borderRadius: 12, color: C.ink, background: room.me.vote ? '#ffd24a' : 'rgba(255,255,255,.85)' }} role="status" data-testid="gsp-my-vote">
            {room.me.vote ? <>{S.voteSaved(nm(room.me.vote))} <span style={{ fontWeight: 600, opacity: 0.8 }}>· {S.change}</span></> : S.voteNone}
          </p>
        )}
        {can && <Btn tone="ghost" onClick={onNotes} testId="gsp-vote-notes" style={{ minHeight: 44, fontSize: 13 }}>{S.notesBtn}</Btn>}
        {waiting.length > 0 && n > 0 && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, maxWidth: 330, ...white }} data-testid="gsp-not-voted">{S.notVotedYet}: {waiting.map(p => p.nickname).join(', ')}</p>}
      </div>
    </div>
  );
}

// ── The vote reveal (who voted whom), then the expulsion ────────────────────────

function ContinueBar({ room, stateAt, canPlay }: { room: GspState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { ready } = useGspStore.getState();
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = here.filter(p => p.ready).length;
  const can = canPlay && room.me.alive;
  return (
    <div className="flex flex-col items-center w-full" style={{ gap: 6, maxWidth: 360, marginTop: 8 }} data-testid="gsp-continue">
      {can && <Btn tone={room.me.ready ? 'ghost' : 'green'} onClick={() => { void ready(!room.me.ready); }} testId="gsp-continue-btn" style={{ width: '100%' }}>{room.me.ready ? S.continueOn : S.continueBtn}</Btn>}
      <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, ...white }}>{S.continueN(n, here.length)} · {S.autoIn(Math.ceil(left / 1000))}</p>
    </div>
  );
}

export function Reveal({ room, stateAt, canPlay }: { room: GspState; stateAt: number; canPlay: boolean }) {
  const r = room.reveal;
  const nm = nmOf(room);
  const byTarget = useMemo(() => (r ? Object.entries(r.counts).sort((a, b) => b[1] - a[1]) : []), [r]);
  useEffect(() => { gspAudio.reveal((r?.votes.length ?? 0) * 0.32 + 0.5); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const T1 = r.votes.length * 0.32 + 0.5;
  const max = Math.max(1, ...Object.values(r.counts));
  const top = byTarget[0]?.[1] ?? 0;
  const silent = room.players.filter(p => p.alive && !p.left && !r.votes.some(v => v.from === p.userId));
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="gsp-reveal" data-round={r.round}>
      <div className="relative flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, ...white }}>🥁 {r.round === 'runoff' ? S.revealRunoff : S.revealTitle}</p>
        <div className="w-full flex flex-col" style={{ gap: 4, maxWidth: 400 }}>
          {r.votes.map((v, i) => (
            <div key={v.from} className="flex items-center font-display font-bold" style={{ gap: 8, fontSize: 13, color: C.ink, padding: '4px 10px', borderRadius: 10, background: 'rgba(255,255,255,.9)', animation: `gspRise .35s ${i * 0.32}s both` }}>
              <span className="truncate" style={{ flex: 1, textAlign: 'right' }}><TableName userId={v.from} name={nm(v.from)} /></span><span style={{ color: C.orange }}>→</span><span className="truncate" style={{ flex: 1 }}><TableName userId={v.to} name={nm(v.to)} /></span>
            </div>
          ))}
          {silent.length > 0 && <p className="font-mono text-center" style={{ fontSize: 12, margin: '2px 0 0', animation: `gspRise .35s ${r.votes.length * 0.32}s both`, ...white }}>{S.noVoteFrom}: {silent.map(p => p.nickname).join(', ')}</p>}
        </div>
        <div className="w-full flex flex-col" style={{ gap: 6, maxWidth: 400, animation: `gspRise .5s ${T1}s both` }}>
          {byTarget.map(([id, n]) => (
            <div key={id} className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-bold truncate" style={{ width: 96, fontSize: 12.5, ...white }}><TableName userId={id} name={nm(id)} /></span>
              <div style={{ flex: 1, height: 14, borderRadius: 7, background: 'rgba(255,255,255,.35)', overflow: 'hidden' }}><div style={{ width: `${(n / max) * 100}%`, height: '100%', background: n >= 2 ? 'linear-gradient(90deg,#ffb703,#ff5d8f)' : '#ffffffaa', borderRadius: 7 }} /></div>
              <span className="font-display font-black" style={{ width: 46, fontSize: 13, ...white }}>{S.votes(n)}</span>
            </div>
          ))}
        </div>
        {(r.tied.length > 1 || top < 2) && (
          <p className="font-display font-bold text-center" style={{ fontSize: 13, margin: 0, maxWidth: 360, padding: '5px 12px', borderRadius: 12, background: '#fff3a8', color: C.ink, animation: `gspRise .5s ${T1 + 0.3}s both` }} data-testid="gsp-reveal-note">{r.tied.length > 1 ? S.tieNote : S.noMajority}</p>
        )}
        <div style={{ animation: `gspRise .5s ${T1 + 0.4}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

export function Expel({ room, stateAt, canPlay }: { room: GspState; stateAt: number; canPlay: boolean }) {
  const e = room.expel;
  const p = e?.id ? room.players.find(x => x.userId === e.id) : null;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => { setShown(true); if (e?.id) { if (e.gossiper) gspAudio.found(); else gspAudio.innocent(); } }, 1800);
    return () => window.clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!e) return null;
  const T2 = 1.9;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="gsp-expel" data-gossiper={e.gossiper === null ? '' : e.gossiper ? '1' : '0'}>
      {shown && e.gossiper && Array.from({ length: 16 }, (_, i) => <span key={i} aria-hidden className="absolute pointer-events-none" style={{ left: `${(i * 37) % 100}%`, top: 0, fontSize: 18, animation: `gspConfetti ${1.6 + (i % 5) * 0.3}s ${(i % 4) * 0.15}s ease-in both` }}>{['🎉', '✨', '🎊', '⭐'][i % 4]}</span>)}
      <div className="relative flex flex-col items-center text-center" style={{ gap: 12, padding: '14px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, ...white }}>🚪 {e.id ? S.expelTitle : S.expelNone}</p>
        {p && (
          <div className="flex flex-col items-center" style={{ gap: 8, animation: 'gspPop .5s both' }}>
            <span style={{ display: 'flex', filter: shown && !e.gossiper ? 'grayscale(.6)' : undefined, transition: 'filter .6s' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={84} /></span>
            <p className="font-display font-black" style={{ fontSize: 22, margin: 0, ...white }}><TableName userId={p.userId} name={p.nickname} /></p>
            {shown
              ? <p className="font-display font-black" data-testid="gsp-verdict" style={{ fontSize: 24, margin: 0, padding: '8px 18px', borderRadius: 18, color: e.gossiper ? '#7a0f2b' : C.ink, background: e.gossiper ? '#ffd3de' : '#fffdf2', border: `3px solid ${e.gossiper ? '#ff5d8f' : '#c9bfa6'}`, animation: 'gspPop .5s both' }}>{e.gossiper ? S.expelGossiper : S.expelInnocent}</p>
              : <p className="font-display font-black" style={{ fontSize: 28, margin: 0, color: '#fff', animation: 'gspTwinkle 0.8s infinite' }}>…</p>}
            {shown && !e.gossiper && <p className="font-mono" style={{ fontSize: 12, margin: 0, maxWidth: 300, ...white }}>{S.expelSub}</p>}
          </div>
        )}
        {e.over && shown && <p className="font-display font-black" style={{ fontSize: 16, margin: 0, padding: '8px 14px', borderRadius: 14, maxWidth: 340, color: C.ink, background: '#fff3a8', animation: `gspRise .5s ${T2}s both` }}>{e.winner === 'villagers' ? S.expelWinV : S.expelWinG}</p>}
        <div style={{ animation: `gspRise .5s ${T2}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

export { ROLE };
