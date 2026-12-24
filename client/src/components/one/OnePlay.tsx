import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useOneStore } from '@/store/oneStore';
import type { OneState, OnePlayer } from '@/types/one';
import { S, ROLE } from './oneStrings';
import { oneAudio } from './oneAudio';
import { C, ACCENT, BONE, EMBER, GLOW, Candle, Eyes, Flame, Mist, Orb, RiteButton, Sigil, Silhouette, TimeBar, fl, fmtSecs, ringPos, useLeft } from './oneUi';

/** The length a phase had when it began (the time left the first time this screen saw it): the bar's full width. */
function useTotal(key: string, left: number): number {
  const r = useRef({ key, total: left });
  if (r.current.key !== key) r.current = { key, total: left };
  if (left > r.current.total) r.current.total = left;
  return Math.max(1, r.current.total);
}

export const nmOf = (room: OneState) => (id: string): string => room.players.find(p => p.userId === id)?.nickname ?? '?';
const aliveOf = (room: OneState): OnePlayer[] => room.players.filter(p => p.alive);

/** A person as a token: avatar and name; expelled ones are grey ghosts and wear what was found in them. */
export function Chip({ p, on, mark, onClick, disabled, testId, dim, size = 40 }: { p: OnePlayer; on?: boolean; mark?: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; dim?: boolean; size?: number }) {
  const ghost = !p.alive;
  return (
    <button onClick={onClick} disabled={disabled || !onClick} data-testid={testId} data-alive={p.alive ? '1' : '0'} aria-pressed={on}
      className="relative flex flex-col items-center active:scale-95 transition-transform"
      style={{ width: 80, padding: '8px 4px 6px', borderRadius: 16, opacity: dim || !p.connected ? 0.5 : 1, background: on ? 'rgba(217,43,67,.22)' : 'rgba(234,223,206,.05)', border: `2px solid ${on ? GLOW : 'rgba(234,223,206,.12)'}`, boxShadow: on ? '0 0 18px rgba(255,42,61,.45)' : undefined, transition: 'background .2s, border-color .2s' }}>
      <span style={{ filter: ghost ? 'grayscale(1) brightness(.6)' : undefined, display: 'flex' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} /></span>
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, marginTop: 3, color: ghost ? C.mute : BONE, textDecoration: ghost ? 'line-through' : undefined }}><TableName userId={p.userId} name={p.nickname} /></span>
      {mark && <span className="absolute" style={{ right: 3, top: 2, fontSize: 14 }}>{mark}</span>}
      {ghost && <span className="absolute" style={{ left: 3, top: 2, fontSize: 14 }} data-testid="one-ghost-mark">{p.out?.possessed ? '😈' : '👻'}</span>}
    </button>
  );
}

// ── The private card: "the evil is in you" / "there is no evil in you" ──────────

/** The card turns over and says what is true of ME — and of nobody else. */
export function PrivateCard({ possessed, role, title, dim, hint }: { possessed: boolean; role: 'exorcist' | 'citizen' | null; title: string; dim?: boolean; hint?: string }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    oneAudio.flip();
    const t = window.setTimeout(() => { setUp(true); if (possessed) oneAudio.possessed(); else oneAudio.clear(); }, 900);
    return () => window.clearTimeout(t);
  }, [possessed]);
  const W = 244, H = typeof window === 'undefined' ? 330 : Math.min(330, Math.max(250, window.innerHeight - 440));
  return (
    <div className="flex flex-col items-center" style={{ gap: 10 }} data-testid="one-private" data-possessed={up ? (possessed ? '1' : '0') : 'back'}>
      <div className="text-center">
        <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: BONE }}>{title}</p>
        <p className="font-mono" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute }}>{hint ?? S.morningHint}</p>
      </div>
      <div style={{ perspective: 900 }}>
        {!up ? (
          <div style={{ width: W, height: H, borderRadius: 22, background: 'linear-gradient(160deg,#2a0a12,#0a0305)', border: `2px solid ${BONE}33`, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'azBreath 1.4s infinite', position: 'relative', overflow: 'hidden' }}>
            <Sigil size={W - 30} spin glow={false} style={{ left: 15, top: (H - W) / 2 + 15 }} />
            <span className="font-display font-black" style={{ fontSize: 46, color: '#7a1d28', position: 'relative' }}>?</span>
          </div>
        ) : possessed ? (
          <div data-testid="one-card-possessed" style={{ width: W, height: H, borderRadius: 22, position: 'relative', overflow: 'hidden', background: 'radial-gradient(circle at 50% 38%, #6a0a18 0, #2a0409 55%, #0a0204 100%)', border: `2px solid ${GLOW}`, boxShadow: '0 0 40px rgba(255,42,61,.6)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 16, animation: 'azFlip .9s both' }}>
            <Eyes size={150} />
            <p className="font-display font-black text-center" style={{ fontSize: 24, lineHeight: 1.2, margin: 0, color: '#ffe3de', animation: 'azGlitch 3s infinite' }}>{S.possessed}</p>
            <p className="font-display text-center" style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: '#f3c1b8' }}>{S.possessedSub}</p>
          </div>
        ) : (
          <div data-testid="one-card-clear" style={{ width: W, height: H, borderRadius: 22, position: 'relative', overflow: 'hidden', background: 'radial-gradient(circle at 50% 40%, #3a2a1a 0, #150d0b 60%, #080505 100%)', border: `2px solid ${EMBER}88`, boxShadow: '0 0 34px rgba(245,199,107,.28)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 16, animation: 'azFlip .9s both' }}>
            <Candle size={50} />
            <p className="font-display font-black text-center" style={{ fontSize: 22, lineHeight: 1.25, margin: 0, color: BONE }}>{S.clear}</p>
            <p className="font-display text-center" style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: C.mute }}>{S.clearSub}</p>
          </div>
        )}
      </div>
      {role === 'exorcist' && (
        <div className="text-center" style={{ maxWidth: 300, padding: '9px 14px', borderRadius: 16, background: 'rgba(245,199,107,.14)', border: `1.5px solid ${EMBER}`, boxShadow: '0 0 22px rgba(245,199,107,.25)', opacity: dim ? 0.7 : 1, animation: 'azPop .5s .2s both' }} data-testid="one-role-line" data-role="exorcist">
          <p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: EMBER }}><Flame size={17} /> {S.youExorcist}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 0', color: BONE, lineHeight: 1.45 }}>{S.youExorcistSub} {S.exorcistNightHint}</p>
        </div>
      )}
      {role === 'citizen' && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }} data-testid="one-role-line" data-role="citizen">{S.youCitizen}</p>}
      {up && possessed && <div aria-hidden className="fixed inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(255,42,61,.7), rgba(120,0,10,.4) 60%, transparent)', animation: 'azFlash 1.1s both', zIndex: 60 }} />}
    </div>
  );
}

/** My private state, as a chip in the corner: a tap shows the card again. */
export function StatusChip({ room, onClick }: { room: OneState; onClick: () => void }) {
  if (!room.me.playing) return null;
  const ghost = !room.me.alive;
  const p = room.me.possessed;
  const col = ghost ? C.mute : p ? GLOW : EMBER;
  return (
    <button onClick={ghost ? undefined : onClick} data-testid="one-status" data-possessed={ghost ? 'ghost' : p ? '1' : '0'} className="font-display font-bold"
      style={{ minHeight: 44, padding: '0 14px', borderRadius: 20, fontSize: 12.5, color: p && !ghost ? '#ffe3de' : BONE, background: ghost ? 'rgba(234,223,206,.06)' : p ? 'rgba(217,43,67,.28)' : 'rgba(245,199,107,.12)', border: `1px solid ${col}`, boxShadow: p && !ghost ? '0 0 14px rgba(255,42,61,.45)' : undefined, animation: p && !ghost ? 'azGlow 2.4s infinite' : undefined }}>
      {ghost ? S.myStatusGhost : p ? S.myStatusPossessed : fl(S.myStatusClear)}
    </button>
  );
}

/** My role, when it is the exorcist: it stays on the screen all game long (the citizen's is plain, and told in the deal). */
export function RoleChip({ room }: { room: OneState }) {
  if (!room.me.playing || room.me.role !== 'exorcist') return null;
  return (
    <span className="font-display font-bold inline-flex items-center" data-testid="one-role-chip" style={{ minHeight: 44, gap: 6, padding: '0 14px', borderRadius: 20, fontSize: 12.5, color: '#241204', background: EMBER, border: `1px solid ${EMBER}` }}><Flame size={14} color="#7a4a0a" />{S.exorcistBadge}</span>
  );
}

/** The morning card over the day, for a few seconds (or until tapped). */
export function Morning({ room, onClose }: { room: OneState; onClose: () => void }) {
  useEffect(() => { const t = window.setTimeout(onClose, 9000); return () => window.clearTimeout(t); }, [onClose]);
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 30, background: 'rgba(4,1,3,.97)', animation: 'azFade .4s both' }} onClick={onClose} data-testid="one-morning">
      <div className="flex flex-col items-center" style={{ gap: 14 }}>
        <PrivateCard possessed={!!room.me.possessed} role={room.me.role} title={`${S.morningTitle} · ${S.dayN(room.n)}`} hint={`${S.morningHint} · ${S.cardTap}`} />
      </div>
    </div>
  );
}

// ── The deal ────────────────────────────────────────────────────────────────────

export function Deal({ room, stateAt }: { room: OneState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const total = useTotal(`deal:${room.id}`, room.left);
  const mine = room.me.playing;
  return (
    <div className="flex flex-col items-center text-center" style={{ gap: 12, padding: '14px 16px 24px' }} data-testid="one-deal">
      {mine ? <PrivateCard possessed={!!room.me.possessed} role={room.me.role} title={S.dealTitle} />
        : <><Eyes size={110} /><p className="font-mono" style={{ fontSize: 12.5, color: C.mute, maxWidth: 280 }}>{S.dealWait}</p></>}
      <div style={{ width: 240 }}><TimeBar left={left} total={total} /></div>
    </div>
  );
}

// ── The night ───────────────────────────────────────────────────────────────────

/** A path of silhouettes for the decoration only: seeded by the room and the night, never by the real moves. */
function seededPath(seed: string, n: number, hops: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const out: number[] = [];
  let cur = Math.floor(rnd() * n);
  for (let i = 0; i < hops; i++) { out.push(cur); let nx = Math.floor(rnd() * n); if (n > 1 && nx === cur) nx = (nx + 1 + Math.floor(rnd() * (n - 1))) % n; cur = nx; }
  return out;
}

export function Night({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = room.settings.night * 1000;
  const elapsed = Math.max(0, total - left);
  const stageB = elapsed >= room.exWindow;
  const al = aliveOf(room);
  const n = Math.max(1, al.length);
  const HOP = 700;
  const path = useMemo(() => seededPath(`${room.id}:${room.n}`, n, Math.ceil(total / HOP) + 1), [room.id, room.n, n, total]);
  const hop = Math.min(path.length - 1, Math.floor(Math.max(0, elapsed - room.exWindow) / HOP));
  const orbAt = !stageB ? { x: 50, y: 50 } : left < 700 ? { x: 50, y: 50 } : ringPos(path[hop]!, n);
  const act = room.me.act;
  const { act: send } = useOneStore.getState();
  const nm = nmOf(room);
  const SIZE = typeof window === 'undefined' ? 268 : Math.min(268, Math.max(190, window.innerHeight - 390));
  useEffect(() => { if (stageB) oneAudio.whisper(); }, [stageB, room.n]);
  // the orb's hops: a whoosh, a glass ping (its pitch follows the hop) and a thump where it lands — decoration only, like the orb
  useEffect(() => { if (stageB && left >= 700) oneAudio.hop(hop); }, [hop, stageB]); // eslint-disable-line react-hooks/exhaustive-deps
  // the exorcist step is on the screen for everybody (whether or not he is alive): a candle lit, the same for all
  useEffect(() => {
    if (!room.settings.exorcist) return;
    const t = window.setTimeout(() => oneAudio.exorcistStep(), 1300);
    return () => window.clearTimeout(t);
  }, [room.n, room.settings.exorcist]);
  // only the exorcist hears this: the shield chime of his own choice
  useEffect(() => { if (act?.target) oneAudio.protect(); }, [act?.target]);
  const others = al.filter(p => p.userId !== room.myUserId);
  const caption = stageB ? S.nightMoveStep : room.settings.exorcist ? S.nightExStep : S.nightSub;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-night" data-stage={stageB ? 'move' : 'ritual'}>
      <Mist strong />
      <div className="relative flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 110px' }}>
        <p className="font-display font-black text-center" style={{ fontSize: 20, margin: '2px 0 0', color: '#ffd9d3', lineHeight: 1.3, animation: 'azGlitch 4s infinite', maxWidth: 330 }} data-testid="one-night-head">{S.nightCaption}</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: stageB ? '#ff8d96' : EMBER, minHeight: 18 }} key={caption} data-testid="one-night-sub"><span style={{ animation: 'azRise .5s both', display: 'inline-block' }}>{caption}</span></p>
        <div className="relative" style={{ width: SIZE, height: SIZE, marginTop: 4 }} data-testid="one-ritual">
          <Sigil size={SIZE} glow={stageB} />
          {al.map((p, i) => {
            const pos = ringPos(i, n);
            const lit = stageB && path[hop] === i && left >= 700;
            return <span key={p.userId} data-testid="one-sil" style={{ position: 'absolute', left: `${pos.x}%`, top: `${pos.y}%`, margin: '-19px 0 0 -19px', transition: 'filter .4s', opacity: 0.95 }}><Silhouette size={38} lit={lit} /></span>;
          })}
          <Orb at={orbAt} fade={left < 700} />
          <span className="absolute font-display font-black" style={{ left: 0, right: 0, top: '44%', textAlign: 'center', fontSize: 28, color: stageB ? '#ff6b79' : '#5a1620', transition: 'color .6s', textShadow: stageB ? `0 0 14px ${GLOW}` : 'none', pointerEvents: 'none' }}>{Math.ceil(left / 1000)}</span>
        </div>
        <div style={{ width: 230 }}><TimeBar left={left} total={total} hot={stageB} /></div>
        {canPlay && room.me.alive && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }} data-testid="one-night-chat-note">{S.nightChatClosed}</p>}
        {canPlay && act && (
          <div className="w-full flex flex-col" style={{ gap: 8, maxWidth: 420, padding: 12, borderRadius: 20, background: 'rgba(14,6,9,.88)', border: `1.5px solid ${EMBER}99`, boxShadow: '0 0 28px rgba(245,199,107,.2)' }} data-testid="one-exorcist">
            {act.open ? (<>
              <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, color: EMBER, lineHeight: 1.4 }}>{fl(S.exYouTurn)}<br /><span style={{ color: BONE, fontWeight: 600 }}>{S.exPrompt}</span></p>
              <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
                {others.map(p => <Chip key={p.userId} p={p} on={act.target === p.userId} mark={act.target === p.userId ? <Flame size={14} /> : undefined} onClick={() => { void send({ target: p.userId }); }} testId={`one-protect-${p.userId}`} size={36} />)}
              </div>
              <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{act.target ? fl(`${S.exChosen(nm(act.target))} · ${S.exWait}`) : `${S.exSelf} ${S.exTimeout}`}</p>
            </>) : (
              <p className="font-display font-bold text-center" style={{ fontSize: 13, margin: 0, color: C.mute }} data-testid="one-ex-closed">{S.exClosed}{act.target ? <> · {fl(S.exChosen(nm(act.target)))}</> : ''}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── The day ─────────────────────────────────────────────────────────────────────

const noteKey = (room: OneState) => `one-notes:${room.code}`;
export function NotesBody({ room }: { room: OneState }) {
  const [text, setText] = useState(() => { try { return localStorage.getItem(noteKey(room)) ?? ''; } catch { return ''; } });
  const save = (v: string) => { setText(v); try { localStorage.setItem(noteKey(room), v); } catch { /* a convenience */ } };
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="one-notes">
      <div>
        <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: 2, color: C.mute, margin: '0 0 6px' }}>{S.notesOwn}</p>
        <div className="flex flex-col" style={{ gap: 4 }}>
          {room.me.log.length === 0 ? <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{S.notesNone}</p>
            : room.me.log.map(l => <p key={l.n} className="font-display font-bold" style={{ fontSize: 12.5, margin: 0, padding: '6px 10px', borderRadius: 10, color: l.possessed ? '#ffc9c9' : BONE, background: l.possessed ? 'rgba(217,43,67,.2)' : 'rgba(234,223,206,.06)' }}>{S.logLine(l.n, l.possessed)}</p>)}
        </div>
      </div>
      <div>
        <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: 2, color: C.mute, margin: '0 0 6px' }}>{S.notesFree}</p>
        <textarea value={text} onChange={e => save(e.target.value)} placeholder={S.notesPlaceholder} rows={5} maxLength={1200} data-testid="one-notes-text"
          className="w-full font-display outline-none" style={{ fontSize: 14, color: BONE, background: 'rgba(234,223,206,.06)', border: `1px solid ${C.line}`, borderRadius: 12, padding: 10, resize: 'none' }} />
      </div>
    </div>
  );
}

export function Day({ room, stateAt, canPlay, onNotes }: { room: OneState; stateAt: number; canPlay: boolean; onNotes: () => void }) {
  const left = useLeft(room.left, stateAt);
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const nReady = here.filter(p => p.ready).length;
  const { ready } = useOneStore.getState();
  const voteIn = room.voteIn === null ? null : Math.max(0, room.voteIn - (Date.now() - stateAt));
  const warn = voteIn === null && left > 0 && left <= 10_000;
  const me = room.me;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-day">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        {voteIn !== null ? (
          <p className="font-display font-black text-center" style={{ fontSize: 16, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#fff3ea', background: 'linear-gradient(135deg,#c1243a,#6e0f1d)', animation: 'azPop .4s both' }} role="status" data-testid="one-all-ready">{S.allReady(Math.ceil(voteIn / 1000))}</p>
        ) : warn ? (
          <p className="font-display font-black text-center" style={{ fontSize: 15, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#fff3ea', background: 'rgba(217,43,67,.5)', animation: 'azShake .5s both' }} role="status" data-testid="one-day-warn">{S.dayWarn(Math.ceil(left / 1000))}</p>
        ) : null}
        <p className="font-display font-black" style={{ fontSize: 40, margin: 0, color: BONE, lineHeight: 1 }} data-testid="one-day-timer">{fmtSecs(left)}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={room.settings.day * 1000} hot={left < 20_000} /></div>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 330, lineHeight: 1.5 }}>{S.daySub}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }} data-testid="one-grid">
          {room.players.map(p => <Chip key={p.userId} p={p} mark={p.alive && p.ready ? '✓' : undefined} dim={p.left} testId={`one-chip-${p.userId}`} />)}
        </div>
        {canPlay && me.alive && (
          <div className="flex flex-col items-center w-full" style={{ gap: 8, maxWidth: 360 }}>
            <RiteButton tone="ghost" onClick={onNotes} testId="one-notes-btn" style={{ width: '100%' }}>{S.notesBtn}</RiteButton>
            <RiteButton tone={me.ready ? 'ghost' : 'main'} onClick={() => { void ready(!me.ready); }} testId="one-ready" style={{ width: '100%' }}>{me.ready ? S.readyOn : S.readyBtn}</RiteButton>
            <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.readyN(nReady, here.length)}</p>
          </div>
        )}
        {canPlay && !me.alive && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }} data-testid="one-ghost-note">{S.voteGhost}</p>}
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>💬 ↘</p>
      </div>
    </div>
  );
}

// ── The vote ────────────────────────────────────────────────────────────────────

export function Vote({ room, stateAt, meId, canPlay, onNotes }: { room: OneState; stateAt: number; meId: string; canPlay: boolean; onNotes: () => void }) {
  const left = useLeft(room.left, stateAt);
  const { vote } = useOneStore.getState();
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = here.filter(p => p.voted).length;
  const waiting = here.filter(p => !p.voted);
  const runoff = room.candidates.length > 0;
  const total = useTotal(`vote:${room.id}:${room.n}:${runoff}`, room.left);
  const allIn = here.length > 0 && waiting.length === 0;
  const nm = nmOf(room);
  const can = canPlay && room.me.alive;
  // a vote cast (anybody's) or changed (mine): a soft stone click
  const voteKey = `${n}:${room.me.vote ?? ''}`, lastVoteKey = useRef(voteKey);
  useEffect(() => { if (voteKey !== lastVoteKey.current) { lastVoteKey.current = voteKey; oneAudio.voteClick(); } }, [voteKey]);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-vote" data-runoff={runoff ? '1' : '0'}>
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: GLOW, textShadow: `0 0 14px ${GLOW}88` }}>{runoff ? `⚖️ ${S.runoffTitle}` : `🗳 ${S.voteTitle}`}</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 330 }}>{can ? (runoff ? S.runoffSub : S.voteSub) : canPlay ? S.voteGhost : S.voteSpec}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={total} hot={left < 10_000} /></div>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{fmtSecs(left)} · {S.votedN(n, here.length)}</p>
        {allIn && <p className="font-display font-black text-center" style={{ fontSize: 14, margin: 0, color: EMBER, animation: 'azPop .4s both' }} role="status" data-testid="one-all-voted">{S.allVoted}</p>}
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
          {room.players.map(p => {
            const self = p.userId === meId;
            const ok = can && !self && p.alive && (!runoff || room.candidates.includes(p.userId));
            return <Chip key={p.userId} p={p} on={room.me.vote === p.userId} mark={room.me.vote === p.userId ? '🗳' : p.voted ? '✓' : undefined} dim={p.left || (runoff && p.alive && !room.candidates.includes(p.userId))}
              onClick={ok ? () => { void vote(p.userId); } : undefined} testId={`one-vote-${p.userId}`} />;
          })}
        </div>
        {can && (
          <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, padding: '7px 12px', borderRadius: 12, color: room.me.vote ? '#2a1204' : BONE, background: room.me.vote ? EMBER : 'rgba(234,223,206,.1)' }} role="status" data-testid="one-my-vote">
            {room.me.vote ? <>{S.voteSaved(nm(room.me.vote))} <span style={{ fontWeight: 600, opacity: 0.8 }}>· {S.change}</span></> : S.voteNone}
          </p>
        )}
        {can && <RiteButton tone="ghost" onClick={onNotes} testId="one-vote-notes" style={{ minHeight: 44, fontSize: 13 }}>{S.notesBtn}</RiteButton>}
        {waiting.length > 0 && n > 0 && (
          <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 330 }} data-testid="one-not-voted">{S.notVotedYet}: {waiting.map(p => p.nickname).join(', ')}</p>
        )}
      </div>
    </div>
  );
}

// ── The vote reveal (who voted whom), then the expulsion (what was in him) ─────

/** "გაგრძელება" for everybody, and how long until it goes on by itself. */
function ContinueBar({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { ready } = useOneStore.getState();
  const here = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = here.filter(p => p.ready).length;
  const can = canPlay && room.me.alive;
  return (
    <div className="flex flex-col items-center w-full" style={{ gap: 6, maxWidth: 360, marginTop: 8 }} data-testid="one-continue">
      {can && <RiteButton tone={room.me.ready ? 'ghost' : 'main'} onClick={() => { void ready(!room.me.ready); }} testId="one-continue-btn" style={{ width: '100%' }}>{room.me.ready ? S.continueOn : S.continueBtn}</RiteButton>}
      <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.continueN(n, here.length)} · {S.autoIn(Math.ceil(left / 1000))}</p>
    </div>
  );
}

export function Reveal({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const r = room.reveal;
  const nm = nmOf(room);
  const byTarget = useMemo(() => (r ? Object.entries(r.counts).sort((a, b) => b[1] - a[1]) : []), [r]);
  useEffect(() => { oneAudio.reveal((r?.votes.length ?? 0) * 0.32 + 0.5); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const T1 = r.votes.length * 0.32 + 0.5;
  const max = Math.max(1, ...Object.values(r.counts));
  const top = byTarget[0]?.[1] ?? 0;
  const silent = room.players.filter(p => p.alive && !p.left && !r.votes.some(v => v.from === p.userId));
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-reveal" data-round={r.round}>
      <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ animation: 'azPulse 4s ease-in-out infinite' }} />
      <div className="relative flex flex-col items-center" style={{ gap: 10, padding: '6px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, color: GLOW, textShadow: `0 0 14px ${GLOW}88` }}>🗳 {r.round === 'runoff' ? S.revealRunoff : S.revealTitle}</p>
        <div className="w-full flex flex-col" style={{ gap: 4, maxWidth: 400 }}>
          {r.votes.map((v, i) => (
            <div key={v.from} className="flex items-center font-display font-bold" style={{ gap: 8, fontSize: 13, color: BONE, padding: '4px 10px', borderRadius: 10, background: 'rgba(234,223,206,.06)', animation: `azRise .35s ${i * 0.32}s both` }}>
              <span className="truncate" style={{ flex: 1, textAlign: 'right' }}><TableName userId={v.from} name={nm(v.from)} /></span><span style={{ color: GLOW }}>→</span><span className="truncate" style={{ flex: 1 }}><TableName userId={v.to} name={nm(v.to)} /></span>
            </div>
          ))}
          {silent.length > 0 && <p className="font-mono text-center" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute, animation: `azRise .35s ${r.votes.length * 0.32}s both` }}>{S.noVoteFrom}: {silent.map(p => p.nickname).join(', ')}</p>}
        </div>
        <div className="w-full flex flex-col" style={{ gap: 6, maxWidth: 400, animation: `azRise .5s ${T1}s both` }}>
          {byTarget.map(([id, n]) => (
            <div key={id} className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-bold truncate" style={{ width: 96, fontSize: 12.5, color: BONE }}><TableName userId={id} name={nm(id)} /></span>
              <div style={{ flex: 1, height: 14, borderRadius: 7, background: 'rgba(234,223,206,.08)', overflow: 'hidden' }}><div style={{ width: `${(n / max) * 100}%`, height: '100%', background: n >= 2 ? `linear-gradient(90deg,#7a0f1d,${GLOW})` : '#6b5d57', borderRadius: 7 }} /></div>
              <span className="font-display font-black" style={{ width: 46, fontSize: 13, color: n >= 2 ? GLOW : C.mute }}>{S.votes(n)}</span>
            </div>
          ))}
        </div>
        {(r.tied.length > 1 || top < 2) && (
          <p className="font-display font-bold text-center" style={{ fontSize: 13, margin: 0, maxWidth: 360, color: EMBER, animation: `azRise .5s ${T1 + 0.3}s both` }} data-testid="one-reveal-note">{r.tied.length > 1 ? S.tieNote : S.noMajority}</p>
        )}
        <div style={{ animation: `azRise .5s ${T1 + 0.4}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

export function Expel({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const e = room.expel;
  const nm = nmOf(room);
  const who = e?.id ? room.players.find(p => p.userId === e.id) : null;
  useEffect(() => {
    if (!e) return;
    const t = window.setTimeout(() => { if (e.id) { if (e.possessed) oneAudio.destroyed(); else oneAudio.innocent(); } }, 1500);
    return () => window.clearTimeout(t);
  }, [e?.id, e?.possessed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!e) return null;
  const iWon = e.over && e.winner !== null && (e.winner === 'citizens' ? true : !!room.me.possessed);
  const T2 = 2.2;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-expel" data-possessed={e.id ? (e.possessed ? '1' : '0') : 'none'}>
      {e.id && e.possessed && <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle at 50% 30%, rgba(255,42,61,.35), transparent 65%)', animation: 'azPulse 2.5s ease-in-out infinite' }} />}
      <div className="relative flex flex-col items-center" style={{ gap: 12, padding: '10px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: GLOW }}>⛧ {S.expelTitle}</p>
        {who ? (
          <div className="flex flex-col items-center" style={{ gap: 6, animation: 'azPop .6s .2s both' }} data-testid="one-expelled">
            <div style={{ animation: e.possessed ? 'azShake .6s 1.4s 2' : undefined, filter: 'grayscale(.4)' }}><PlayerAvatar pid={who.userId} name={who.nickname} avatar={who.avatar} avatarUrl={who.avatarUrl} frame={who.frame} size={92} /></div>
            <span className="font-display font-black" style={{ fontSize: 16, color: BONE }}><TableName userId={who.userId} name={who.nickname} /></span>
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{S.expelWho(nm(who.userId))}</span>
          </div>
        ) : <div style={{ animation: 'azPop .6s .2s both' }}><Eyes size={110} /></div>}
        <div className="w-full text-center" style={{ maxWidth: 400, padding: '14px 12px', borderRadius: 20, animation: `azPop .7s 1.4s both`, background: e.id && e.possessed ? 'linear-gradient(160deg, rgba(150,10,28,.7), rgba(30,4,10,.9))' : 'rgba(234,223,206,.07)', border: `1.5px solid ${e.id && e.possessed ? GLOW : C.line}`, boxShadow: e.id && e.possessed ? '0 0 30px rgba(255,42,61,.5)' : undefined }}>
          <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: e.id ? (e.possessed ? '#ffe3de' : BONE) : C.mute, animation: e.id && e.possessed ? 'azGlitch 2.5s infinite' : undefined }} data-testid="one-expel-title">
            {e.id ? (e.possessed ? S.expelPossessed : S.expelClean) : S.expelNone}
          </p>
          <p className="font-display" style={{ fontSize: 13, lineHeight: 1.5, margin: '6px 0 0', color: C.mute }}>{e.id ? (e.possessed ? S.expelPossessedSub : S.expelCleanSub) : S.expelNoneSub}</p>
        </div>
        {e.over && (
          <div className="w-full text-center" style={{ maxWidth: 400, padding: '12px 10px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(245,199,107,.18), rgba(120,10,30,.4))', border: `1.5px solid ${EMBER}88`, animation: `azPop .6s ${T2 + 0.6}s both` }} data-testid="one-over">
            <p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: EMBER }}>🏆 {e.winner === 'citizens' ? S.winCitizens : S.winAzazel}</p>
            <p className="font-display" style={{ fontSize: 12.5, margin: '4px 0 0', color: C.mute }}>{e.winner === 'citizens' ? S.overCitizens : S.overAzazel}</p>
            {canPlay && <p className="font-display font-bold" style={{ fontSize: 13.5, margin: '4px 0 0', color: iWon ? C.green : GLOW }}>{iWon ? S.youWon : S.youLost}</p>}
          </div>
        )}
        <div style={{ animation: `azRise .5s ${(e.over ? T2 + 1 : T2)}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

// ── The dark comes down: everybody is ready to vote (or the day ran out) ───────

/** How long before the end of the day the dark starts to come down. */
export const DESCENT_LEAD_MS = 2500;
/**
 * A dark overlay "descends" (fog, a vignette, a red pulse, a deep toll and a sub-bass drop) for about 2.5 s before the vote:
 * from the moment everybody is ready (the "ყველა მზადაა" notice) or the last 2.5 s of the day, and it lifts a moment after the vote
 * screen is there. Taking a "ready" back during the notice lifts it again. It never blocks a tap.
 */
export function Descent({ room, stateAt }: { room: OneState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const [stage, setStage] = useState<'off' | 'in' | 'out'>('off');
  const t0 = useRef(0);
  const prevPhase = useRef(room.phase);
  const timer = useRef<number | null>(null);
  const clear = () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } };
  const trigger = room.phase === 'day' && (room.voteIn !== null || (left > 0 && left <= DESCENT_LEAD_MS));
  const lift = (after: number) => { clear(); timer.current = window.setTimeout(() => { setStage('out'); timer.current = window.setTimeout(() => { setStage('off'); timer.current = null; }, 800); }, after); };
  useEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = room.phase;
    if (room.phase === 'day') {
      if (trigger && stage !== 'in') { clear(); t0.current = Date.now(); setStage('in'); oneAudio.descent(); }
      else if (!trigger && stage === 'in') lift(0);   // somebody took the "ready" back: the dark goes
    } else if (room.phase === 'vote' && was === 'day') {
      if (stage !== 'in') { clear(); t0.current = Date.now(); setStage('in'); oneAudio.descent(); lift(DESCENT_LEAD_MS); }
      else lift(Math.max(900, DESCENT_LEAD_MS - (Date.now() - t0.current)));
    } else if (stage === 'in' && room.phase !== 'vote') lift(0);
  }, [room.phase, trigger]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => clear, []);
  if (stage === 'off') return null;
  const dark = stage === 'in';
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none" data-testid="one-descent" data-stage={stage} style={{ zIndex: 58, opacity: dark ? 1 : 0, transition: `opacity ${dark ? 1.1 : 0.8}s ease-in` }}>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 42%, rgba(8,2,5,.55) 0%, rgba(3,0,2,.93) 62%, #000 100%)' }} />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 20% 30%, rgba(120,110,120,.30), transparent 55%), radial-gradient(ellipse at 80% 70%, rgba(100,90,110,.26), transparent 55%)', filter: 'blur(14px)', animation: 'azDrift 6s ease-in-out infinite alternate, azFog 1.6s both' }} />
      <div className="absolute inset-0" style={{ animation: 'azRedPulse 1.1s ease-in-out infinite' }} />
      <p className="absolute left-0 right-0 text-center font-display font-black" style={{ top: '42%', margin: 0, fontSize: 24, color: '#ffd9d3', textShadow: `0 0 22px ${GLOW}`, animation: 'azRise .9s .3s both' }}>{S.descentTitle}</p>
    </div>
  );
}

export { ACCENT };
