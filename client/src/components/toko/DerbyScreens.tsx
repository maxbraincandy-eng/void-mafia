import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useTokoStore, myId } from '@/store/tokoStore';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import type { TkBoardRow, TkScope, TkSoloDone, TkSoloMode, TkSoloRun } from '@/types/toko';
import { TokoIcon } from './TokoIcon';
import { DerbyArena } from './DerbyArena';
import { ghostFrom, type Ghost } from './derbyStage';
import { botRound, BOT_LEVELS, BOT_NAMES, type BotLevel } from './derbyBot';
import { ROUND_MS, KINDS, type Cast } from './derbyCore';
import { BigButton, C, Card, Label, Shell, SoundSwitches, fmt, type DerbySound } from './derbyUi';

/**
 * ბადის დერბი — everything that is not a room: the front page, a round alone (on the day's lake, or any), the boards and
 * the way to challenge somebody from them, and how it is played.
 */

export interface SoloConfig { mode: TkSoloMode; bot: BotLevel | null; target?: string; targetName?: string; kind?: 'best' | 'day' }

const GHOST_COLOR: Record<BotLevel, string> = { rookie: '#9dffc0', amateur: '#ffe08a', pro: '#ffb38a', perfect: '#ff9ad5' };
/** What the chips on the front page call them (the whole name is in the round itself). */
const BOT_SHORT: Record<BotLevel, string> = { rookie: 'ახალბედა', amateur: 'მოყვარული', pro: 'ოსტატი', perfect: 'დედოფალი' };
const LS_BOT = 'vm_toko_bot';
function readBot(): BotLevel | null { try { const v = localStorage.getItem(LS_BOT); return (BOT_LEVELS as string[]).includes(v ?? '') ? (v as BotLevel) : null; } catch { return null; } }
function writeBot(b: BotLevel | null): void { try { if (b) localStorage.setItem(LS_BOT, b); else localStorage.removeItem(LS_BOT); } catch { /* private window */ } }

// ── The front page ──────────────────────────────────────────────────────────────

/** The lake behind the menu: somebody good plays a round on it, over and over, so that the first thing seen is the game. */
function Attract() {
  const [loop, setLoop] = useState(0);
  const t0 = useRef(performance.now());
  useEffect(() => { const t = setInterval(() => { t0.current = performance.now(); setLoop(n => n + 1); }, 58_000); return () => clearInterval(t); }, []);
  const seed = 8800 + loop * 17;
  const casts = useMemo(() => botRound(seed, 'pro').casts, [seed]);
  const clock = useCallback(() => 5000 + (performance.now() - t0.current), []);
  return (
    <div className="absolute inset-0 flex flex-col" style={{ opacity: 0.95 }} aria-hidden>
      <DerbyArena key={loop} seed={seed} clock={clock} audio={null} role="demo" autoCasts={casts} />
    </div>
  );
}

export function HomeScreen({ sound, onSolo, onRooms, onBoard, onHow, onClose }: {
  sound: DerbySound; onSolo: (c: SoloConfig) => void; onRooms: () => void; onBoard: () => void; onHow: () => void; onClose: () => void;
}) {
  const me = useTokoStore(s => s.me);
  const beaten = useTokoStore(s => s.beaten);
  const { clearBeaten } = useTokoStore.getState();
  const [bot, setBot] = useState<BotLevel | null>(readBot);
  const pick = (b: BotLevel | null) => { setBot(b); writeBot(b); };
  const st = me?.stats;
  return (
    <Shell title="თოკო და ქაშაყუნები" sub="ბადის დერბი" onClose={onClose} right={<SoundSwitches s={sound} />}>
      <div className="relative flex-1 min-h-0">
        <Attract />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(4,24,58,0.55) 0%, rgba(4,24,58,0.15) 28%, rgba(4,24,58,0.72) 60%, rgba(4,24,58,0.96) 100%)' }} />
        <div className="absolute inset-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '6px 16px 18px', gap: 12, minHeight: '100%' }}>
            <div className="flex flex-col items-center text-center" style={{ paddingTop: 6 }}>
              <TokoIcon size={56} />
              <h1 className="font-display font-black" style={{ fontSize: 28, lineHeight: 1.05, margin: '4px 0 0', color: '#fff', textShadow: '0 3px 0 #1f2a3a, 0 0 18px rgba(0,0,0,0.5), -2px 0 0 #1f2a3a, 2px 0 0 #1f2a3a' }}>თოკო და<br />ქაშაყუნები</h1>
              <p className="font-display font-black" style={{ fontSize: 16, letterSpacing: 5, margin: '4px 0 0', color: C.gold, textShadow: '0 2px 0 #1f2a3a' }}>ბადის დერბი</p>
              <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: '#e6f4ff', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>75 წამი · ერთი ტბა ყველასთვის</p>
            </div>
            <div style={{ flex: 1, minHeight: 8 }} />

            {beaten && (
              <Card tone="gold">
                <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0 }}>⚔️ {beaten.by}-მა გაგიტეხა {beaten.kind === 'day' ? 'დღევანდელი ' : ''}რეკორდი</p>
                <p className="font-mono" style={{ fontSize: 12, margin: '2px 0 8px', color: C.mute }}>{fmt(beaten.score)} &gt; {fmt(beaten.theirs)}</p>
                <div className="flex" style={{ gap: 8 }}>
                  <button className="flex-1 font-display font-bold" onClick={() => { const b = beaten; clearBeaten(); onSolo({ mode: 'ghost', bot: null, target: b.byId, targetName: b.by, kind: b.kind }); }}
                    style={{ minHeight: 44, borderRadius: 12, fontSize: 13.5, color: '#3a2000', background: 'linear-gradient(135deg,#ffd24a,#ff9f1c)' }}>დაუბრუნე ⚔️</button>
                  <button className="font-mono" onClick={clearBeaten} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, fontSize: 13, color: C.mute, border: `1px solid ${C.line}` }}>მერე</button>
                </div>
              </Card>
            )}

            {st ? (
              <Card>
                <div className="flex items-center justify-between" style={{ gap: 8 }}>
                  <Stat label="რეკორდი" value={st.best ? fmt(st.best.score) : '—'} />
                  <Stat label="დღეს" value={st.today ? `#${st.today.rank}` : '—'} sub={st.today ? fmt(st.today.score) : undefined} />
                  <Stat label="გამარჯვება" value={String(st.all.wins)} />
                  <Stat label="რაუნდი" value={String(st.all.rounds)} />
                </div>
              </Card>
            ) : me && !me.saved ? (
              <p className="text-center font-mono" style={{ fontSize: 12, color: '#e6f4ff', margin: 0, textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>ანგარიშით შესულს რეკორდი და გამარჯვებები შეუნახება — სტუმრად მხოლოდ ითამაშებ.</p>
            ) : null}

            <div>
              <p className="font-mono uppercase text-center" style={{ fontSize: 11.5, letterSpacing: 2, color: '#d8eeff', margin: '0 0 6px', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>ვის ეჯიბრები</p>
              <div className="flex flex-wrap justify-center" style={{ gap: 6 }}>
                <Chip on={bot === null} onClick={() => pick(null)}>მარტო</Chip>
                {BOT_LEVELS.map(b => <Chip key={b} on={bot === b} onClick={() => pick(b)}>👻 {BOT_SHORT[b]}</Chip>)}
              </div>
            </div>

            <BigButton tone="sun" onClick={() => { sound.unlock(); onSolo({ mode: 'daily', bot }); }} sub="დღევანდელი ტბა — დღეს ყველა ერთსა და იმავეს თამაშობს">▶ ითამაშე</BigButton>
            <BigButton tone="aqua" onClick={() => { sound.unlock(); onRooms(); }} sub="მეგობრებთან ერთად, ერთდროულად · ხმით · დუელი">👥 ოთახები</BigButton>
            <div className="flex" style={{ gap: 10 }}>
              <div className="flex-1"><BigButton small tone="ghost" onClick={onBoard}>🏆 დაფა</BigButton></div>
              <div className="flex-1"><BigButton small tone="ghost" onClick={() => { sound.unlock(); onSolo({ mode: 'free', bot }); }}>🎲 თავისუფალი</BigButton></div>
            </div>
            <button onClick={onHow} className="font-mono text-center" style={{ fontSize: 13, color: '#e6f4ff', minHeight: 44, padding: 6, textDecoration: 'underline', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>როგორ ვითამაშოთ?</button>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex-1 text-center min-w-0">
      <p className="font-display font-black truncate" style={{ fontSize: 17, margin: 0, color: C.gold, lineHeight: 1.1 }}>{value}</p>
      <p className="font-mono truncate" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>{label}{sub ? ` · ${sub}` : ''}</p>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className="font-display font-bold active:scale-95 transition-transform vmk-hit"
      style={{ height: 36, padding: '0 14px', borderRadius: 999, fontSize: 12.5, color: on ? '#022a35' : C.ink, background: on ? 'linear-gradient(135deg,#34e0cf,#2ea8d8)' : 'rgba(6,28,70,0.7)', border: `1px solid ${on ? 'rgba(255,255,255,0.5)' : C.line}` }}>
      {children}
    </button>
  );
}

// ── A round alone ───────────────────────────────────────────────────────────────

interface Outcome { done: TkSoloDone | null; /** The server could not be reached with the round: what is shown is the phone's own count, and it is not kept. */ failed?: boolean; casts: Cast[]; local: { score: number; fish: number; golden: number; bestCombo: number; junk: number }; run: TkSoloRun }

export function SoloScreen({ config, sound, onMenu, onBoard, onDuel }: { config: SoloConfig; sound: DerbySound; onMenu: () => void; onBoard: () => void; onDuel: () => void }) {
  const { soloStart, soloFinish, fetchMe } = useTokoStore.getState();
  const [run, setRun] = useState<TkSoloRun | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [out, setOut] = useState<Outcome | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const before = useRef(useTokoStore.getState().me?.stats);

  useEffect(() => {
    let cancelled = false;
    setRun(null); setOut(null); setFailed(null);
    void soloStart(config.mode, { target: config.target, kind: config.kind }).then(r => {
      if (cancelled) return;
      if (!r) { setFailed(useTokoStore.getState().error ?? 'სერვერთან ვერ დავკავშირდით.'); useTokoStore.getState().clearError(); return; }
      setRun(r);
    });
    return () => { cancelled = true; };
  }, [attempt, config.mode, config.target, config.kind, soloStart]);

  // Whom the round is run against: somebody's record (their throws played again on this lake), or a bot of the chosen level.
  const ghosts = useMemo<Ghost[]>(() => {
    if (!run) return [];
    if (run.ghost) return [ghostFrom(run.seed, run.ghost.userId, `👻 ${run.ghost.username}`, '#ffb38a', run.ghost.casts.map(c => ({ t: c[0], x: c[1], y: c[2] })))];
    if (config.bot) return [ghostFrom(run.seed, 'bot', `👻 ${BOT_NAMES[config.bot]}`, GHOST_COLOR[config.bot], botRound(run.seed, config.bot).casts)];
    return [];
  }, [run, config.bot]);

  const offset = run ? run.serverNow - Date.now() : 0;
  const clock = useCallback(() => Date.now() + offset - (run?.startAt ?? 0), [offset, run?.startAt]);

  const over = useCallback(async (r: { casts: Cast[]; tally: import('./derbyCore').Tally }) => {
    if (!run) return;
    const t = r.tally;
    const local = { score: t.score, fish: Object.values(t.caught).reduce((s, n) => s + (n ?? 0), 0), golden: t.caught.golden ?? 0, bestCombo: t.bestCombo, junk: Object.values(t.junk).reduce((s, n) => s + (n ?? 0), 0) };
    setOut({ done: null, casts: r.casts, local, run });
    const res = await soloFinish(run.runId, r.casts);
    const done = res && res !== 'early' ? res : null;
    if (done?.stats) useTokoStore.setState({ me: { saved: true, stats: done.stats } });
    else void fetchMe();
    setOut({ done, failed: !done, casts: r.casts, local, run });
  }, [run, soloFinish, fetchMe]);

  const title = config.mode === 'ghost' ? `⚔️ ${config.targetName ?? 'გამოწვევა'}` : config.mode === 'daily' ? 'დღევანდელი ტბა' : 'თავისუფალი ტბა';
  if (failed) {
    return (
      <Shell title={title} onClose={onMenu} back>
        <div className="flex-1 flex flex-col items-center justify-center" style={{ gap: 14, padding: 24 }}>
          <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{failed}</p>
          <div style={{ width: 220 }}><BigButton tone="aqua" onClick={() => setAttempt(a => a + 1)}>თავიდან</BigButton></div>
        </div>
      </Shell>
    );
  }
  return (
    <>
      <Shell title={title} sub={run?.ghost ? `მისი რეკორდი ${fmt(run.ghost.score)}` : config.bot ? `ეჯიბრები: ${BOT_NAMES[config.bot]}` : 'თითი ეხე წყალს — ბადე იქ დაიკეტება'} onClose={() => (out ? onMenu() : setConfirm(true))} back right={<SoundSwitches s={sound} />}>
        {!run ? (
          <div className="flex-1 flex items-center justify-center"><TokoIcon size={96} /></div>
        ) : (
          <DerbyArena key={run.runId} seed={run.seed} clock={clock} audio={sound.audio} ghosts={ghosts} onEnd={r => { void over(r); }} />
        )}
      </Shell>
      {out && run && <SoloDone out={out} config={config} before={before.current} onAgain={() => { before.current = useTokoStore.getState().me?.stats; setAttempt(a => a + 1); }} onMenu={onMenu} onBoard={onBoard} onDuel={onDuel}
        onChallenge={() => setAttempt(a => a + 1)} />}
      {confirm && (
        <div className="absolute inset-0 z-20 flex items-center justify-center" style={{ background: 'rgba(3,14,40,0.86)', padding: 24 }} onClick={() => setConfirm(false)}>
          <div className="flex flex-col w-full" style={{ maxWidth: 300, gap: 10, background: '#0a2a58', border: `1px solid ${C.line}`, borderRadius: 20, padding: 16 }} onClick={e => e.stopPropagation()}>
            <p className="font-display font-bold text-center" style={{ fontSize: 15, margin: 0 }}>გახვალ რაუნდიდან?</p>
            <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ქულები არ ჩაიწერება.</p>
            <BigButton tone="ghost" onClick={onMenu}>გასვლა</BigButton>
            <BigButton tone="aqua" onClick={() => setConfirm(false)}>დარჩენა</BigButton>
          </div>
        </div>
      )}
    </>
  );
}

function SoloDone({ out, config, before, onAgain, onMenu, onBoard, onDuel }: {
  out: Outcome; config: SoloConfig; before: import('@/types/toko').TkMine | null | undefined; onAgain: () => void; onMenu: () => void; onBoard: () => void; onDuel: () => void; onChallenge: () => void;
}) {
  const d = out.done;
  const score = d?.score ?? out.local.score;
  const ghost = d?.ghost ?? null;
  // A record: better than the best they had — or the first round they ever had kept.
  const record = !!d && d.saved && d.counted && (d.newBest || d.previousBest === 0);
  void before;
  const daily = d?.daily ?? null;
  const rank = daily?.rank ?? null;
  const beat = ghost?.beat;
  const line = beat ? 'გაჯობე! 🎉' : ghost ? 'ამჯერად ვერ გაჯობე — კიდევ ერთხელ?' : score >= 20000 ? 'ოსტატი ხარ! 🔥' : score >= 10000 ? 'ძალიან კარგი ბადეა!' : score >= 4000 ? 'კარგია, ქაშაყუნები კიდევ ბევრია…' : 'ბადე უნდა გაიმართო — კიდევ სცადე!';
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center" style={{ background: 'rgba(3,14,40,0.9)', padding: 20, gap: 10 }}>
      <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: record ? C.gold : beat ? C.green : C.mute }}>{record ? '🏆 ახალი პირადი რეკორდი!' : line}</p>
      {record && <p className="font-display font-bold" style={{ fontSize: 13, margin: 0, color: C.mute }}>{line}</p>}
      <p className="font-display font-black" style={{ fontSize: 54, margin: 0, color: C.gold, lineHeight: 1, textShadow: '0 3px 0 #1f2a3a' }}>{fmt(score)}</p>
      <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>
        {out.local.fish} თევზი{out.local.golden ? ` · ⭐×${out.local.golden}` : ''} · საუკეთესო კომბო {out.local.bestCombo}{out.local.junk ? ` · ნაგავი ${out.local.junk}` : ''}
      </p>
      {ghost && (
        <Card tone={beat ? 'gold' : undefined} style={{ minWidth: 240 }}>
          <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0, color: beat ? C.green : C.red }}>{beat ? 'შენ' : config.targetName ?? 'მოწინააღმდეგე'} · {fmt(beat ? score : ghost.score)}  vs  {fmt(beat ? ghost.score : score)}</p>
        </Card>
      )}
      {d?.saved && daily && (
        <Card style={{ minWidth: 240 }}>
          <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, color: rank === 1 ? C.gold : C.ink }}>დღეს: #{rank} {daily.players > 0 ? `${daily.players}-დან` : ''}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute }}>{daily.improved ? 'დღევანდელი საუკეთესო განახლდა ✓' : `დღევანდელი საუკეთესო: ${fmt(daily.best)}`}</p>
        </Card>
      )}
      {!d && !out.failed && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>ვინახავ…</p>}
      {!d && out.failed && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.red, maxWidth: 280 }}>კავშირი გაწყდა — ეს რაუნდი ვერ ჩაიწერა.</p>}
      {d && !d.saved && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 280 }}>სტუმარს შედეგი არ ინახება. ანგარიშით შედი — რეკორდიც და ლიდერბორდიც შენი იქნება.</p>}
      {d && d.saved && !d.counted && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>ძალიან ცოტა ბადე გადაყარე — რაუნდი არ ჩაითვალა.</p>}
      <div className="flex flex-col" style={{ gap: 8, width: 260, marginTop: 6 }}>
        <BigButton tone="sun" onClick={onAgain}>კიდევ ერთხელ</BigButton>
        <div className="flex" style={{ gap: 8 }}>
          <div className="flex-1"><BigButton small tone="ghost" onClick={onBoard}>🏆 დაფა</BigButton></div>
          <div className="flex-1"><BigButton small tone="ghost" onClick={onDuel}>⚔️ დუელი</BigButton></div>
        </div>
        <button onClick={onMenu} className="font-mono" style={{ fontSize: 13, color: C.mute, minHeight: 44, padding: 6 }}>მენიუ</button>
      </div>
    </div>
  );
}

// ── The boards ──────────────────────────────────────────────────────────────────

const TABS: Array<{ id: TkScope; label: string; sub: string }> = [
  { id: 'day', label: 'დღეს', sub: 'დღევანდელი ტბის საუკეთესო რაუნდი' },
  { id: 'top', label: 'რეკორდები', sub: 'საუკეთესო რაუნდი ოდესმე' },
  { id: 'all', label: 'ჩემპიონები', sub: 'ოთახებში მოგებული რაუნდები' },
];

export function BoardScreen({ onBack, onGhost, onDuel }: { onBack: () => void; onGhost: (row: TkBoardRow, kind: 'best' | 'day') => void; onDuel: (row: TkBoardRow) => void }) {
  const board = useTokoStore(s => s.board);
  const { fetchBoard } = useTokoStore.getState();
  const [scope, setScope] = useState<TkScope>('day');
  const [pick, setPick] = useState<TkBoardRow | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const meId = myId();
  useEffect(() => {
    useTokoStore.setState({ board: null });
    void fetchBoard(scope);
    const t = setInterval(() => { void fetchBoard(scope); }, 20_000);
    return () => clearInterval(t);
  }, [scope, fetchBoard]);
  const tab = TABS.find(t => t.id === scope)!;
  const rows = board?.rows ?? null;
  const all = board ? [...board.rows, ...(board.me ? [board.me] : [])] : [];

  return (
    <Shell title="ლიდერბორდი" sub={tab.sub} onClose={onBack} back>
      <div className="flex-shrink-0 flex" style={{ gap: 6, padding: '2px 12px 8px' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setScope(t.id)} aria-pressed={scope === t.id} className="flex-1 font-display font-bold active:scale-95 transition-transform"
            style={{ minHeight: 44, borderRadius: 12, fontSize: 13, color: scope === t.id ? '#022a35' : C.ink, background: scope === t.id ? 'linear-gradient(135deg,#34e0cf,#2ea8d8)' : 'rgba(255,255,255,0.1)', border: `1px solid ${scope === t.id ? 'rgba(255,255,255,0.5)' : C.line}` }}>{t.label}</button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '0 12px 16px', gap: 7 }}>
          {rows === null && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '28px 0' }}>იტვირთება…</p>}
          {rows && rows.length === 0 && (
            <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '28px 12px', lineHeight: 1.6 }}>
              {scope === 'day' ? 'დღეს ჯერ არავის უთამაშია. იყავი პირველი — დღევანდელი ტბა შენია!' : scope === 'top' ? 'რეკორდები ჯერ არ არის. ითამაშე და პირველი ხარ!' : 'ჯერ არავის მოუგია ოთახში. შექმენი ოთახი და დაიწყე!'}
            </p>
          )}
          {rows && all.map(r => {
            const mine = r.userId === meId;
            const challengeable = scope !== 'all' && !mine;
            return (
              <Card key={`${r.userId}-${r.rank}`} tone={mine ? 'me' : r.rank === 1 ? 'gold' : undefined} style={{ padding: '8px 10px', marginTop: board?.me && r === board.me ? 10 : 0 }}>
                <div className="flex items-center" style={{ gap: 9 }}>
                  <span className="font-display font-black" style={{ fontSize: r.rank <= 3 ? 20 : 15, width: 26, textAlign: 'center', color: r.rank === 1 ? C.gold : C.mute }}>{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</span>
                  <button onClick={() => setProfileId(r.userId)} aria-label={r.username} className="flex-shrink-0"><PlayerAvatar pid={r.userId} name={r.username} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={34} /></button>
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0, color: mine ? C.aqua : C.ink }}>{r.username}{mine ? ' · შენ' : ''}</p>
                    <p className="font-mono truncate" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>
                      {scope === 'all'
                        ? `🥇${r.wins} · 🥈${r.silver} · 🥉${r.bronze} · რეკორდი ${fmt(r.best)}`
                        : scope === 'day' ? 'დღევანდელი საუკეთესო' : r.day ? `ითამაშა ${r.day}` : ''}
                    </p>
                  </div>
                  <span className="font-display font-black" style={{ fontSize: scope === 'all' ? 19 : 18, color: C.gold }}>{scope === 'all' ? r.wins : fmt(r.score)}</span>
                  {challengeable && (
                    <button onClick={() => setPick(r)} aria-label={`გამოწვევა: ${r.username}`} className="active:scale-90 transition-transform font-display font-bold"
                      style={{ minHeight: 44, minWidth: 48, padding: '0 10px', borderRadius: 12, fontSize: 15, background: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', color: '#3a2000', border: '1px solid rgba(255,255,255,0.4)' }}>⚔️</button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
      {pick && (
        <div className="absolute inset-0 z-20 flex items-end justify-center" style={{ background: 'rgba(3,14,40,0.8)' }} onClick={() => setPick(null)}>
          <div className="w-full flex flex-col" style={{ maxWidth: 460, gap: 10, background: '#0a2a58', borderTop: `1px solid ${C.line}`, borderRadius: '22px 22px 0 0', padding: '16px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)' }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <PlayerAvatar pid={pick.userId} name={pick.username} avatar={pick.avatar} avatarUrl={pick.avatarUrl} frame={null} size={44} />
              <div className="flex-1 min-w-0">
                <p className="font-display font-black truncate" style={{ fontSize: 17, margin: 0 }}>⚔️ {pick.username}</p>
                <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{fmt(pick.score)} ქულა</p>
              </div>
            </div>
            <BigButton tone="sun" sub="იგივე ტბა, მისი ნასროლები მოჩვენებად — დაჯექი და გაჯობე" onClick={() => { const r = pick; setPick(null); onGhost(r, scope === 'day' ? 'day' : 'best'); }}>👻 დაეჯიბრე მის რეკორდს</BigButton>
            <BigButton tone="aqua" sub="ორივე ერთდროულად ვთამაშობთ · მოწვევა გაეგზავნება" onClick={() => { const r = pick; setPick(null); onDuel(r); }}>⚔️ ცოცხალი დუელი</BigButton>
            <button onClick={() => setPick(null)} className="font-mono" style={{ fontSize: 13, color: C.mute, minHeight: 44, padding: 6 }}>გაუქმება</button>
          </div>
        </div>
      )}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </Shell>
  );
}

/** A duel with somebody from the board: a room for two, and the invitation goes out with its code. */
export async function challengeToDuel(row: { userId: string }, nickname: string): Promise<'sent' | 'push' | 'failed'> {
  const ok = await useTokoStore.getState().createRoom(nickname, true);
  const room = useTokoStore.getState().room;
  if (!ok || !room) return 'failed';
  try {
    const r = await emitWithAck<any, any>('game:invite', { targetProfileId: row.userId, game: 'toko', code: room.code });
    return r?.ok ? (r.data?.delivered === 'push' ? 'push' : 'sent') : 'failed';
  } catch { return 'failed'; }
}

// ── How it is played ────────────────────────────────────────────────────────────

const FISH_ROWS: Array<{ k: keyof typeof KINDS; name: string; note: string }> = [
  { k: 'sprat', name: 'ქაშაყუნა', note: 'ჯგუფებად დაცურავს — ერთი ბადით რამდენიმეს აიღებ' },
  { k: 'red', name: 'წითელა', note: 'ორ-სამად დაცურავს' },
  { k: 'trout', name: 'კალმახი', note: 'სწრაფია — წინასწარ დაუმიზნე' },
  { k: 'carp', name: 'კობრი', note: 'დიდი და ნელი' },
  { k: 'golden', name: 'ოქროს ქაშაყუნა', note: 'ზიგზაგით გარბის და ძვირი ღირს!' },
  { k: 'catfish', name: 'ლოქო', note: 'ერთი ბადით არ მოდის: 2.6 წამში ორჯერ ეცი' },
  { k: 'boot', name: 'ჩექმა', note: 'ქულას გართმევს და კომბოს გაწყვეტს' },
  { k: 'can', name: 'ქილა', note: 'ესეც ნაგავია' },
  { k: 'duck', name: 'იხვი', note: 'წყლის ზედაპირზე ცურავს — გაუფრთხილდი!' },
  { k: 'puffer', name: 'ბუშტთევზა', note: 'ბადეს 3.5 წამით ამცირებს' },
];

export function HowToScreen({ onBack }: { onBack: () => void }) {
  const steps: Array<[string, string]> = [
    ['👆', 'შეეხე წყალს — ბადე გაფრინდება და 0.25 წამში დაიკეტება იქ, სადაც შეეხე. თევზი იმ დროს წინ გაცურავს, ამიტომ დაუმიზნე იქ, სადაც იქნება.'],
    ['🔥', 'ზედიზედ დაჭერილი თევზი = კომბო. ყოველი 5 თევზი ამრავლებს ქულებს (×2, ×3 … ×5). ცარიელი ბადე ან ნაგავი კომბოს აწყვეტს.'],
    ['🫧', 'ბუშტებს დაეწიე: დიდი ბადე, სწრაფი ხელები, მაგნიტი ან ფეიერვერკი.'],
    ['⭐', 'ბოლო 15 წამი — ოქროს საათია: ყველაფერი ორჯერ მეტი ღირს!'],
    ['👥', 'ოთახში ყველა ერთსა და იმავე ტბას თამაშობს ერთდროულად და ხედავს ერთმანეთის ქულებს. დღევანდელ ტბას კი დღეს ყველა ერთნაირს თამაშობს — ლიდერბორდზე ვინ ვის სჯობს, ერთი ტბის მიხედვითაა.'],
    ['⚔️', 'ლიდერბორდზე ⚔️ შეეხე: დაეჯიბრე მის რეკორდს (მისი ნასროლები მოჩვენებად გაჩვენებს) ან მოიწვიე ცოცხალ დუელში.'],
  ];
  return (
    <Shell title="როგორ ვითამაშოთ" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 20px', gap: 10 }}>
          {steps.map(([icon, text], i) => (
            <Card key={i}>
              <div className="flex items-start" style={{ gap: 12 }}>
                <span style={{ fontSize: 26, lineHeight: 1 }}>{icon}</span>
                <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, margin: 0, color: C.ink }}>{text}</p>
              </div>
            </Card>
          ))}
          <Label>ვინ ცურავს ტბაში</Label>
          {FISH_ROWS.map(f => (
            <div key={f.k} className="flex items-center" style={{ gap: 10, padding: '2px 4px' }}>
              <span className="font-display font-black" style={{ fontSize: 14, width: 54, textAlign: 'right', color: KINDS[f.k].pts >= 0 ? C.gold : C.red }}>{KINDS[f.k].pts > 0 ? `+${KINDS[f.k].pts}` : KINDS[f.k].pts === 0 ? '😵' : KINDS[f.k].pts}</span>
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0 }}>{f.name}</p>
                <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{f.note}</p>
              </div>
            </div>
          ))}
          <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '6px 0 0' }}>ქულები საძირკველია — კომბო და ოქროს საათი ამრავლებს. რაუნდის დრო: {Math.round(ROUND_MS / 1000)} წამი.</p>
        </div>
      </div>
    </Shell>
  );
}
