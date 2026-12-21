import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAliasStore } from '@/store/aliasStore';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { TableName } from '@/components/ui/tableUi';
import type { AliasPublicState, VorMark, VorView } from '@/types/alias';
import { CrownIcon } from './icons';
import { fmtDelta, fmtPts, type TeamLook } from './vorFormat';
import { PlayerAvatar } from './PlayerAvatar';

/**
 * ვოროვსკოი ალიასი — the screens of the thieves'-slang variant of Alias. The table, the teams, the voice, the
 * host's powers and the dock are Alias's own (AliasGame.tsx); this is what differs: the look, the lobby's settings
 * and word import, the card (word for everyone, meaning for the explainer), and the host's review of a round.
 */

export const VOR = {
  ink: '#0c0709', panel: '#160a0d', line: 'rgba(233,223,198,0.14)',
  red: '#c0272d', redHi: '#e5484d', gold: '#d9a441', bone: '#eadfc6', boneDim: 'rgba(234,223,198,0.62)',
  ok: '#7fe0a0', half: '#f0c24b', skip: '#ff8a8f',
} as const;

/** What a team looks like on this table: its own name (the host's) and a colour. */
export function vorTeams(names: [string, string]): TeamLook[] {
  return [
    { name: names[0], gen: names[0], erg: names[0], color: VOR.gold, bg: 'rgba(217,164,65,0.10)', border: 'rgba(217,164,65,0.5)' },
    { name: names[1], gen: names[1], erg: names[1], color: VOR.redHi, bg: 'rgba(229,72,77,0.10)', border: 'rgba(229,72,77,0.5)' },
  ];
}

const MARK_SIGN: Record<VorMark, string> = { ok: '✓', half: '½', skip: '✗' };
const MARK_COLOR: Record<VorMark, string> = { ok: VOR.ok, half: VOR.half, skip: VOR.skip };

/**
 * The thieves' star — "ქურდული ზვეზდაჩკა": an eight-pointed star in a ring, in dark red, black and bone.
 * Drawn, not pictured, so it is sharp at 16 px and at 120.
 */
export function VorStar({ size = 40, glow = false }: { size?: number; glow?: boolean }) {
  const pts: string[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (Math.PI / 8) * k - Math.PI / 2, r = k % 2 === 0 ? 25 : 10.5;
    pts.push(`${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}`);
  }
  const ticks = Array.from({ length: 8 }, (_, k) => { const a = (Math.PI / 4) * k - Math.PI / 8 - Math.PI / 2; return [32 + 28.4 * Math.cos(a), 32 + 28.4 * Math.sin(a)] as const; });
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ flexShrink: 0, filter: glow ? 'drop-shadow(0 0 10px rgba(192,39,45,0.55))' : undefined }}>
      <circle cx="32" cy="32" r="30.5" fill="#12080a" stroke="#8f1d24" strokeWidth="2.6" />
      <circle cx="32" cy="32" r="26.6" fill="none" stroke="rgba(234,223,198,0.35)" strokeWidth="0.8" />
      {ticks.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.15" fill="#c0272d" />)}
      <polygon points={pts.join(' ')} fill="#eadfc6" stroke="#5c1015" strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="7.2" fill="#8f1d24" />
      <circle cx="32" cy="32" r="2.6" fill="#eadfc6" />
    </svg>
  );
}

/** The big countdown of a turn; its last five seconds beep, and the end has a sound of its own. */
export const VorClock = memo(function VorClock({ endsAt }: { endsAt: number }) {
  const secs = useSecondsLeft(endsAt);
  const prev = useRef(secs);
  useEffect(() => {
    if (secs > 0 && secs <= 5 && secs !== prev.current) { SFX.tick(true); haptic('tap'); }
    if (secs === 0 && prev.current > 0) { SFX.speechTimeUp(); haptic('heavy'); }
    prev.current = secs;
  }, [secs]);
  const low = secs <= 10;
  return (
    <span className="font-display font-black tabular-nums" aria-label={`${secs} წამი`} style={{ fontSize: 32, lineHeight: 1, color: low ? VOR.redHi : VOR.bone, textShadow: low ? '0 0 18px rgba(229,72,77,0.45)' : undefined }}>
      {secs}<span style={{ fontSize: 15, marginLeft: 3, opacity: 0.7 }}>წმ</span>
    </span>
  );
});

/** Georgian runs wide: the longer the longest unbroken piece, the smaller the word (inline, so "large text" cannot push it out). */
const wordSize = (word: string | null): number => {
  const longest = Math.max(1, ...(word ?? '').split(/[ -]/).map(p => p.length));
  return Math.max(24, Math.min(40, Math.floor(280 / (longest * 0.78))));
};

/** The word, for the whole table. */
function WordCard({ word, accent, children }: { word: string | null; accent: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl text-center" style={{ background: `linear-gradient(180deg, ${VOR.panel}, #0f0709)`, border: `1.5px solid ${accent}88`, boxShadow: `0 8px 30px rgba(0,0,0,0.45), inset 0 0 40px ${accent}14`, padding: '14px 14px 12px' }}>
      <p className="font-mono" style={{ fontSize: 10.5, letterSpacing: '0.22em', color: VOR.boneDim, marginBottom: 4 }}>სიტყვა</p>
      <p data-testid="vor-word" className="font-display font-black break-words" style={{ fontSize: wordSize(word), lineHeight: 1.12, color: VOR.bone, margin: 0 }}>{word ?? '…'}</p>
      {children}
    </div>
  );
}

/** The explainer's buttons stay on screen, above the table's dock, however long the voice bar above is. */
const STICKY: React.CSSProperties = { position: 'sticky', bottom: 66, zIndex: 5, paddingTop: 10, background: `linear-gradient(to bottom, transparent, ${VOR.ink} 14px)` };

/** While a turn runs the scores take one slim line, so the card and the buttons have the room. */
export function VorScoreStrip({ teams, scores, activeTeam, endsAt }: { teams: TeamLook[]; scores: [number, number]; activeTeam: number; endsAt: number }) {
  const box = (t: 0 | 1) => (
        <div key={t} className="flex-1 min-w-0 flex flex-col items-center justify-center" style={{ height: 52, padding: '0 6px', borderRadius: 12, background: teams[t]!.bg, border: `1px solid ${activeTeam === t ? teams[t]!.color : 'transparent'}` }}>
          <span className="font-mono truncate max-w-full" style={{ fontSize: 11, color: teams[t]!.color, lineHeight: 1.1 }}>{teams[t]!.name}</span>
          <span className="font-display font-black" style={{ fontSize: 20, color: teams[t]!.color }}>{fmtPts(scores[t]!)}</span>
        </div>
  );
  return (
    <div className="flex items-center" style={{ gap: 6 }} data-testid="vor-strip">
      {box(0)}
      <div className="flex-shrink-0 text-center" style={{ minWidth: 70 }}><VorClock endsAt={endsAt} /></div>
      {box(1)}
    </div>
  );
}

/** What the explainer sees: the word, the meaning (hideable), and the three buttons. */
export function VorExplainer({ vor, color }: { vor: VorView; color: string }) {
  const [hidden, setHidden] = useState(false);
  const mark = (k: VorMark) => { void useAliasStore.getState().vorMark(k); if (k === 'ok') { SFX.voteConfirm(); haptic('success'); } else haptic('tap'); };
  const pen = vor.skipPenalty === 1;
  return (
    <div className="text-center">
      <WordCard word={vor.word} accent={color}>
        <div style={{ height: 1, background: VOR.line, margin: '10px 6px 8px' }} />
        <div className="flex items-center justify-between" style={{ marginBottom: 4, gap: 8 }}>
          <p className="font-mono text-left" style={{ fontSize: 10.5, letterSpacing: '0.16em', color: VOR.gold, lineHeight: 1.3 }}>მნიშვნელობა · მხოლოდ შენ</p>
          <button onClick={() => setHidden(h => !h)} data-testid="vor-hide" aria-label={hidden ? 'მნიშვნელობის ჩვენება' : 'მნიშვნელობის დამალვა'}
            className="font-mono active:scale-95 transition-transform flex-shrink-0" style={{ fontSize: 12, height: 40, padding: '0 10px', borderRadius: 10, color: VOR.bone, border: `1px solid ${VOR.line}`, background: 'rgba(255,255,255,0.04)', whiteSpace: 'nowrap' }}>
            {hidden ? '👁 ჩვენება' : '🙈 დამალვა'}
          </button>
        </div>
        <p data-testid="vor-meaning" className="font-display font-bold" style={{ fontSize: 19, lineHeight: 1.3, color: hidden ? 'rgba(234,223,198,0.25)' : VOR.gold, margin: 0, minHeight: 50, letterSpacing: hidden ? '0.3em' : undefined }}>
          {hidden ? '• • • • • •' : vor.meaning ?? '…'}
        </p>
      </WordCard>
      <p className="font-mono" style={{ fontSize: 11.5, color: VOR.boneDim, margin: '8px 4px 4px', lineHeight: 1.35 }}>ახსენი მნიშვნელობა. გუნდმა გამოიცნო — დააჭირე „სწორია“. მნიშვნელობის სიტყვები არ თქვა!</p>
      <p className="font-mono" style={{ fontSize: 12, color: 'rgba(234,223,198,0.4)', margin: '0 0 6px' }}>✓ {vor.progress.ok} · ✗ {vor.progress.skip}</p>
      <div style={STICKY}>
        <div className="flex gap-2.5">
          <button onClick={() => mark('ok')} data-testid="vor-ok" className="font-display font-black active:scale-[0.98] transition-transform"
            style={{ flex: 1.35, height: 62, borderRadius: 18, fontSize: 18, color: '#0b1a10', background: 'linear-gradient(135deg,#8be8ab,#4fc77d)', boxShadow: '0 6px 20px rgba(79,199,125,0.25)' }}>
            ✓ სწორია <span style={{ opacity: 0.7 }}>+1</span>
          </button>
          <button onClick={() => mark('skip')} data-testid="vor-skip" className="flex-1 font-display font-bold active:scale-[0.98] transition-transform"
            style={{ height: 62, borderRadius: 18, fontSize: 15, lineHeight: 1.2, color: VOR.skip, background: 'rgba(229,72,77,0.10)', border: '1.5px solid rgba(229,72,77,0.5)' }}>
            → გამოტოვება{pen ? ' −1' : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What everybody else sees while a turn runs: the word, and who is explaining. */
export function VorGuesser({ vor, teamColor, describerName, myTeamPlays, spectator }: { vor: VorView; teamColor: string; describerName: string; myTeamPlays: boolean; spectator: boolean }) {
  return (
    <div className="text-center">
      <WordCard word={vor.word} accent={teamColor} />
      <p className="font-mono" style={{ fontSize: 13, color: VOR.boneDim, margin: '12px 0 4px' }}>ხსნის: <b style={{ color: teamColor }}>{describerName}</b></p>
      {spectator
        ? <p className="font-display font-bold" style={{ fontSize: 17, color: VOR.bone, margin: 0 }}>🎧 უსმენ — გამოიცან მნიშვნელობა გონებაში</p>
        : myTeamPlays
          ? <p className="font-display font-bold" style={{ fontSize: 18, color: VOR.bone, margin: 0 }}>🎯 რას ნიშნავს? თქვი ხმამაღლა ან ჩატში</p>
          : <p className="font-mono" style={{ fontSize: 13, color: 'rgba(234,223,198,0.4)', margin: 0 }}>დაელოდე შენს რიგს…</p>}
      <p className="font-mono" style={{ fontSize: 12, color: 'rgba(234,223,198,0.4)', marginTop: 10 }}>✓ {vor.progress.ok} · ✗ {vor.progress.skip}</p>
    </div>
  );
}

/**
 * After the clock: every word of the round with what became of it and what it means. The host taps a word to
 * change its status (✓ → ½ → ✗) and then confirms; everybody else reads — this is where the table learns.
 */
export function VorReview({ match, teams }: { match: AliasPublicState; teams: TeamLook[] }) {
  const rv = match.vor!.review!;
  const isHost = match.hostId === match.myUserId;
  const t = teams[rv.team];
  const [busy, setBusy] = useState(false);
  const { vorFlip, vorConfirm } = useAliasStore.getState();
  const hostGone = !match.players.find(p => p.userId === match.hostId)?.connected;
  const canConfirm = isHost || (hostGone && match.players.some(p => p.userId === match.myUserId && p.connected));
  const penalty = match.vor!.skipPenalty;
  return (
    <div data-testid="vor-review">
      <div className="text-center" style={{ marginBottom: 12 }}>
        <p className="font-mono" style={{ fontSize: 10.5, letterSpacing: '0.22em', color: VOR.boneDim }}>რაუნდის შედეგი</p>
        <p className="font-display font-black" style={{ fontSize: 20, color: t.color, margin: '2px 0 0' }}>{t.name}</p>
        <p className="font-mono" style={{ fontSize: 12, color: VOR.boneDim, marginTop: 2 }}>ხსნიდა: {rv.describerName}</p>
        <p data-testid="vor-delta" className="font-display font-black" style={{ fontSize: 30, color: rv.delta < 0 ? VOR.skip : VOR.bone, marginTop: 6 }}>{fmtDelta(rv.delta)} <span style={{ fontSize: 13, opacity: 0.6, fontWeight: 600 }}>ქულა</span></p>
      </div>

      {rv.cards.length === 0 ? (
        <p className="text-center font-mono" style={{ fontSize: 13, color: 'rgba(234,223,198,0.45)', padding: '18px 0' }}>ამ რაუნდში სიტყვა არ დასრულებულა</p>
      ) : (
        <div className="flex flex-col" style={{ gap: 7 }}>
          {rv.cards.map((c, i) => {
            const body = (
              <>
                <span aria-hidden className="font-display font-black flex items-center justify-center flex-shrink-0" style={{ width: 44, height: 44, borderRadius: 12, fontSize: 20, color: MARK_COLOR[c.status], background: `${MARK_COLOR[c.status]}1c`, border: `1.5px solid ${MARK_COLOR[c.status]}77` }}>{MARK_SIGN[c.status]}</span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block font-display font-bold break-words" style={{ fontSize: 16, color: VOR.bone, lineHeight: 1.2 }}>{c.word}</span>
                  <span className="block font-mono break-words" style={{ fontSize: 12.5, color: VOR.gold, lineHeight: 1.35, marginTop: 2 }}>{c.meaning}</span>
                </span>
                {c.status === 'skip' && penalty === 1 && <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: VOR.skip }}>−1</span>}
                {c.status === 'half' && <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: VOR.half }}>+½</span>}
                {c.status === 'ok' && <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: VOR.ok }}>+1</span>}
              </>
            );
            const box: React.CSSProperties = { gap: 10, padding: '8px 10px', borderRadius: 14, background: 'rgba(255,255,255,0.035)', border: `1px solid ${VOR.line}`, minHeight: 56 };
            return isHost
              ? <button key={i} onClick={() => { void vorFlip(i); haptic('tap'); }} data-testid="vor-row" data-status={c.status} aria-label={`${c.word}: ${MARK_SIGN[c.status]}`} className="flex items-center w-full active:scale-[0.99] transition-transform" style={box}>{body}</button>
              : <div key={i} data-testid="vor-row" data-status={c.status} className="flex items-center" style={box}>{body}</div>;
          })}
        </div>
      )}

      {isHost && <p className="text-center font-mono" style={{ fontSize: 11.5, color: 'rgba(234,223,198,0.45)', margin: '10px 0 0' }}>შეეხე სიტყვას სტატუსის შესაცვლელად: ✓ → ½ → ✗ (½ — ნახევარი ქულა)</p>}
      <div style={{ ...STICKY, marginTop: 8 }}>
        {canConfirm ? (
          <button disabled={busy} onClick={() => { setBusy(true); void vorConfirm().finally(() => setBusy(false)); haptic('success'); }} data-testid="vor-confirm"
            className="w-full font-display font-black active:scale-[0.98] transition-transform disabled:opacity-50"
            style={{ minHeight: 56, borderRadius: 16, fontSize: 15, lineHeight: 1.25, padding: '8px 12px', color: '#fff', background: `linear-gradient(135deg, ${VOR.red}, #7d1419)`, border: `1.5px solid ${VOR.redHi}88`, boxShadow: '0 6px 22px rgba(192,39,45,0.3)' }}>
            ქულების დადასტურება და შემდეგი რაუნდი ▶
          </button>
        ) : (
          <p className="text-center font-mono" style={{ fontSize: 13, color: VOR.boneDim, padding: '10px 0' }}>ჰოსტი ამოწმებს და ადასტურებს ქულებს…</p>
        )}
      </div>
    </div>
  );
}

const ROUNDS = [45, 60, 90] as const, TARGETS = [20, 30, 50] as const;

function Chips<T extends number>({ label, values, value, onPick, editable, fmt, testId }: { label: string; values: readonly T[]; value: T; onPick: (v: T) => void; editable: boolean; fmt?: (v: T) => string; testId: string }) {
  return (
    <div className="flex items-center justify-between" style={{ gap: 8 }}>
      <span className="font-mono" style={{ fontSize: 12, color: VOR.boneDim }}>{label}</span>
      <div className="flex" style={{ gap: 6 }}>
        {values.map(v => {
          const on = v === value;
          return (
            <button key={v} disabled={!editable} onClick={() => onPick(v)} data-testid={`${testId}-${v}`} aria-pressed={on}
              className="font-display font-bold active:scale-95 transition-transform"
              style={{ minWidth: 48, height: 40, padding: '0 10px', borderRadius: 12, fontSize: 14, color: on ? '#fff' : VOR.boneDim, background: on ? `linear-gradient(135deg, ${VOR.red}, #7d1419)` : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? VOR.redHi : VOR.line}`, opacity: !editable && !on ? 0.5 : 1 }}>
              {fmt ? fmt(v) : v}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The team's name, which the host may change; it is saved when he leaves the box. */
function TeamNameBox({ name, color, editable, onSave }: { name: string; color: string; editable: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(name);
  useEffect(() => setV(name), [name]);
  if (!editable) return <p className="font-display font-bold text-center truncate" style={{ fontSize: 14, color, marginBottom: 8 }}>{name}</p>;
  const commit = () => { const t = v.trim(); if (t && t !== name) onSave(t); else setV(name); };
  return (
    <input value={v} maxLength={16} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      aria-label="გუნდის სახელი" data-testid="vor-team-name"
      className="w-full text-center font-display font-bold bg-transparent outline-none" style={{ fontSize: 14, color, height: 34, borderRadius: 10, border: `1px dashed ${color}77`, marginBottom: 8 }} />
  );
}

/** The lobby of a ვოროვსკოი table: the star, the code, the teams (with their names), the settings, the word pack. */
export function VorLobby({ match, teams, pickPlayer, spectator }: {
  match: AliasPublicState; teams: TeamLook[]; pickPlayer: (p: AliasPublicState['players'][number]) => void; spectator: boolean;
}) {
  const vor = match.vor!;
  const isHost = match.hostId === match.myUserId;
  const [importing, setImporting] = useState(false);
  const { vorSettings, vorResetWords, switchTeam, startMatch, clearError } = useAliasStore.getState();
  const error = useAliasStore(s => s.error);
  const canStart = [0, 1].every(t => match.players.some(p => p.team === t));
  return (
    <div className="pt-1" data-testid="vor-lobby">
      <div className="flex flex-col items-center" style={{ marginBottom: 12 }}>
        <VorStar size={76} glow />
        <p className="font-display font-black" style={{ fontSize: 22, color: VOR.bone, margin: '8px 0 0', letterSpacing: '0.01em' }}>ვოროვსკოი ალიასი</p>
        <p className="font-mono text-center" style={{ fontSize: 12, color: VOR.boneDim, margin: '2px 12px 0' }}>გამოიცანი ქურდული სიტყვის მნიშვნელობა</p>
      </div>
      <p className="text-center font-mono" style={{ fontSize: 11.5, color: 'rgba(234,223,198,0.4)', marginBottom: 2 }}>გაუზიარე კოდი მეგობრებს</p>
      <button onClick={() => { try { navigator.clipboard?.writeText(match.code); } catch { /* ignore */ } }} data-testid="vor-code"
        className="font-mono font-bold tracking-[0.3em] mx-auto block" style={{ fontSize: 30, color: VOR.gold, marginBottom: 10 }}>{match.code}</button>
      {!spectator && <div className="flex justify-center" style={{ marginBottom: 12 }}><GameInviteButton game="vor" code={match.code} /></div>}

      <div className="flex gap-2" style={{ marginBottom: 12 }}>
        {[0, 1].map(t => (
          <div key={t} className="flex-1 min-w-0 rounded-xl p-2.5" style={{ background: teams[t]!.bg, border: `1px solid ${teams[t]!.border}` }}>
            <TeamNameBox name={vor.teamNames[t]!} color={teams[t]!.color} editable={isHost} onSave={v => { const names: [string, string] = [...vor.teamNames]; names[t] = v; void vorSettings({ teamNames: names }); }} />
            <div className="space-y-1">
              {match.players.filter(p => p.team === t).map(p => (
                <button key={p.userId} onClick={() => pickPlayer(p)} className="w-full flex items-center justify-center gap-2 py-1 rounded-lg active:scale-[0.98] transition-transform">
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} dim={!p.connected} />
                  <span className="font-mono text-[13px] truncate" style={{ color: VOR.bone }}><TableName userId={p.userId} name={p.nickname} /></span>
                  {p.userId === match.hostId && <CrownIcon size={14} />}
                  {p.userId === match.myUserId && <span aria-label="შენ" style={{ width: 6, height: 6, borderRadius: '50%', background: VOR.gold, flexShrink: 0 }} />}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!spectator && (
        <button onClick={() => switchTeam()} className="w-full font-mono" style={{ height: 44, borderRadius: 12, fontSize: 13, color: VOR.boneDim, border: `1px solid ${VOR.line}`, marginBottom: 10 }}>🔄 გუნდის შეცვლა</button>
      )}

      <div className="rounded-2xl" style={{ background: VOR.panel, border: `1px solid ${VOR.line}`, padding: 12, marginBottom: 10 }}>
        <p className="font-mono" style={{ fontSize: 10.5, letterSpacing: '0.22em', color: VOR.gold, marginBottom: 10 }}>{isHost ? 'პარამეტრები' : 'პარამეტრები · ჰოსტი ირჩევს'}</p>
        <div className="flex flex-col" style={{ gap: 10 }}>
          <Chips label="რაუნდი (წმ)" values={ROUNDS} value={match.settings.roundSeconds as 45} onPick={v => void vorSettings({ roundSeconds: v })} editable={isHost} testId="vor-round" />
          <Chips label="მიზანი (ქულა)" values={TARGETS} value={match.settings.targetScore as 20} onPick={v => void vorSettings({ targetScore: v })} editable={isHost} testId="vor-target" />
          <Chips label="გამოტოვების ჯარიმა" values={[0, 1] as const} value={vor.skipPenalty} fmt={v => (v ? '−1' : '0')} onPick={v => void vorSettings({ skipPenalty: v })} editable={isHost} testId="vor-pen" />
        </div>
        <div style={{ height: 1, background: VOR.line, margin: '12px 0 10px' }} />
        <div className="flex items-center justify-between" style={{ gap: 8 }}>
          <span className="font-mono" style={{ fontSize: 12, color: VOR.boneDim }}>სიტყვები: <b style={{ color: VOR.bone }}>{vor.packSize}</b>{vor.imported > 0 && <span style={{ color: VOR.gold }}> · საკუთარი</span>}</span>
          {isHost && (
            <div className="flex" style={{ gap: 6 }}>
              {vor.imported > 0 && <button onClick={() => void vorResetWords()} className="font-mono" style={{ height: 40, padding: '0 10px', fontSize: 12, borderRadius: 12, color: VOR.boneDim, border: `1px solid ${VOR.line}` }}>↺ სტანდარტული</button>}
              <button onClick={() => setImporting(true)} data-testid="vor-import-open" className="font-display font-bold" style={{ height: 40, padding: '0 12px', fontSize: 13, borderRadius: 12, color: VOR.bone, background: 'rgba(217,164,65,0.12)', border: `1px solid ${VOR.gold}88` }}>სიტყვების იმპორტი</button>
            </div>
          )}
        </div>
      </div>
      <p className="text-center font-mono" style={{ fontSize: 12, color: 'rgba(234,223,198,0.35)', marginBottom: 12 }}>{match.players.length}/{match.maxPlayers} მოთამაშე</p>

      {isHost ? (
        <button onClick={() => startMatch()} disabled={!canStart} data-testid="vor-start" className="w-full font-display font-black disabled:opacity-40 active:scale-[0.98] transition-transform"
          style={{ height: 54, borderRadius: 16, fontSize: 16, color: '#fff', background: `linear-gradient(135deg, ${VOR.red}, #7d1419)`, border: `1.5px solid ${VOR.redHi}88`, boxShadow: '0 6px 22px rgba(192,39,45,0.3)' }}>
          თამაშის დაწყება
        </button>
      ) : (
        <p className="text-center font-mono" style={{ fontSize: 13, color: 'rgba(234,223,198,0.45)' }}>{spectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ჰოსტს ელოდები…'}</p>
      )}
      {error && <p className="mt-3 text-center font-mono text-[12px] text-neon-red" onClick={clearError}>{error}</p>}
      {importing && <VorImportModal onClose={() => setImporting(false)} />}
    </div>
  );
}

const SAMPLE = '[\n  {"word": "ხატა", "meaning": "საკანი"},\n  {"word": "ზონა", "meaning": "ციხე"}\n]';

/** The host pastes his own list: JSON, checked by the server, then replacing the default pack or added to it. */
export function VorImportModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'replace' | 'add'>('add');
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'busy' } | { kind: 'err'; msg: string } | { kind: 'done'; msg: string }>({ kind: 'idle' });
  const submit = async () => {
    setState({ kind: 'busy' });
    const r = await useAliasStore.getState().vorImport(text, mode);
    if (r.ok) { setState({ kind: 'done', msg: `დაემატა ${r.added} სიტყვა · სულ ${r.total}${r.duplicates ? ` · გამეორება: ${r.duplicates}` : ''}` }); haptic('success'); window.setTimeout(onClose, 1100); }
    else setState({ kind: 'err', msg: r.error });
  };
  return createPortal(
    <div className="fixed inset-0 z-[900] flex items-end sm:items-center justify-center" style={{ background: 'rgba(5,3,4,0.85)' }} onClick={onClose} data-testid="vor-import">
      <div className="w-full flex flex-col" style={{ maxWidth: 420, maxHeight: '92dvh', background: '#120a0c', border: `1px solid ${VOR.gold}66`, borderRadius: '22px 22px 0 0', padding: '16px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)' }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="სიტყვების იმპორტი">
        <div className="flex items-center" style={{ gap: 10, marginBottom: 8 }}>
          <VorStar size={30} />
          <p className="font-display font-black flex-1" style={{ fontSize: 17, color: VOR.bone, margin: 0 }}>სიტყვების იმპორტი</p>
          <button onClick={onClose} aria-label="დახურვა" style={{ width: 40, height: 40, borderRadius: 20, color: VOR.boneDim, border: `1px solid ${VOR.line}` }}>✕</button>
        </div>
        <p className="font-mono" style={{ fontSize: 12, color: VOR.boneDim, lineHeight: 1.45, marginBottom: 8 }}>ჩასვი JSON სია. მაქსიმუმ 2000 სიტყვა · სიტყვა ≤ 60, მნიშვნელობა ≤ 200 ასო. მხოლოდ ამ ოთახისთვის.</p>
        <textarea value={text} onChange={e => { setText(e.target.value); if (state.kind === 'err') setState({ kind: 'idle' }); }} placeholder={SAMPLE} data-testid="vor-import-text" spellCheck={false}
          className="w-full font-mono outline-none" style={{ minHeight: 150, flex: '1 1 auto', maxHeight: '40dvh', resize: 'none', fontSize: 13, color: VOR.bone, background: 'rgba(0,0,0,0.4)', border: `1px solid ${state.kind === 'err' ? VOR.redHi : VOR.line}`, borderRadius: 12, padding: 10 }} />
        <div className="flex" style={{ gap: 8, margin: '10px 0' }}>
          {(['add', 'replace'] as const).map(k => (
            <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k} data-testid={`vor-mode-${k}`} className="flex-1 font-display font-bold"
              style={{ height: 44, borderRadius: 12, fontSize: 13, color: mode === k ? '#fff' : VOR.boneDim, background: mode === k ? `linear-gradient(135deg, ${VOR.red}, #7d1419)` : 'rgba(255,255,255,0.05)', border: `1px solid ${mode === k ? VOR.redHi : VOR.line}` }}>
              {k === 'add' ? 'დამატება' : 'ჩანაცვლება'}
            </button>
          ))}
        </div>
        <p className="font-mono" style={{ fontSize: 11.5, color: 'rgba(234,223,198,0.45)', marginBottom: 8 }}>{mode === 'add' ? 'სტანდარტულ სიტყვებს დაემატება.' : 'სტანდარტული სია შეიცვლება (მინიმუმ 10 სიტყვა).'}</p>
        {state.kind === 'err' && <p role="alert" data-testid="vor-import-error" className="font-mono" style={{ fontSize: 12.5, color: VOR.skip, marginBottom: 8 }}>{state.msg}</p>}
        {state.kind === 'done' && <p data-testid="vor-import-done" className="font-mono" style={{ fontSize: 12.5, color: VOR.ok, marginBottom: 8 }}>✓ {state.msg}</p>}
        <button onClick={() => void submit()} disabled={!text.trim() || state.kind === 'busy' || state.kind === 'done'} data-testid="vor-import-go" className="w-full font-display font-black disabled:opacity-40"
          style={{ height: 50, borderRadius: 14, fontSize: 15, color: '#1a1206', background: `linear-gradient(135deg, #f0c36a, ${VOR.gold})` }}>
          {state.kind === 'busy' ? '…' : 'იმპორტი'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
