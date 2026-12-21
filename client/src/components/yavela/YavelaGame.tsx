import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useGameDock } from '@/store/gameDockStore';
import type { YMine, YCounts } from '@/types/yavela';
import { Rain, rankOf, RANKS } from './yavelaSchedule';
import { YavelaArena, type ArenaResult } from './YavelaArena';
import { OnlineHome, RoomScreen } from './YavelaRoom';
import { BoardScreen } from './YavelaBoard';
import { LINES, pick } from './yavelaLines';
import { useSpeech, lineFor, SpeechOverlay } from './yavelaSpeech';
import { Bubble, BigButton, Figure, Haul, RankStar, Shell, Svg, C } from './yavelaUi';
import { starSvg } from './yavelaArt';

/**
 * ყაველას თავგადასავალი — the whole game, as one full-screen overlay.
 *
 * Medals and cups fall; "საფრთხე" and "დანებებული შავი" fall with them; he has three lives and a
 * finger to be moved by, and no clock: the rain goes on, a little quicker all the time, until the
 * third life is gone. Alone, or in a room of up to eight on their own phones playing the very same
 * rain, with voice. Whoever holds more cups and medals is more Yavela, and whoever once scored most
 * in a single run holds the TOP score.
 */

type Screen = 'menu' | 'solo' | 'online' | 'board';

/** A clock that stops while the screen is hidden — nobody loses a life to a game they cannot see. */
function soloClock(countdownMs: number) {
  let started = performance.now();
  let hiddenAt: number | null = null;
  return {
    now: () => (hiddenAt ?? performance.now()) - started - countdownMs,
    hide: () => { if (hiddenAt === null) hiddenAt = performance.now(); },
    show: () => { if (hiddenAt !== null) { started += performance.now() - hiddenAt; hiddenAt = null; } },
  };
}

// ── The menu ────────────────────────────────────────────────────────────────────

function Totals({ me, wide }: { me: YMine; wide?: boolean }) {
  const t = me.all;
  const r = rankOf(t.rounds);
  const base = RANKS[r.index]!.min;
  const pct = r.next ? Math.min(100, Math.max(0, Math.round(((t.rounds - base) / (r.next.at - base)) * 100))) : 100;
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: wide ? 14 : 12 }}>
      <div className="flex items-center justify-between" style={{ gap: 8 }}>
        <Haul counts={{ bronze: t.bronze, silver: t.silver, gold: t.gold, cup: t.cups }} size={24} />
        <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{t.rounds} ხელი{t.best > 0 ? ` · TOP ${t.best}` : ''}</span>
      </div>
      <div className="flex items-center" style={{ gap: 8, marginTop: 10 }}>
        <RankStar rounds={t.rounds} size={26} name />
        <div className="flex-1 rounded-full overflow-hidden" style={{ height: 6, background: 'rgba(255,255,255,0.1)' }} aria-hidden>
          <div style={{ width: `${pct}%`, height: '100%', background: r.color }} />
        </div>
        <span className="font-mono" style={{ fontSize: 11.5, color: C.mute, whiteSpace: 'nowrap' }}>
          {r.next ? `${r.next.name}-მდე ${r.next.at - t.rounds}` : 'მაქსიმუმი'}
        </span>
      </div>
    </div>
  );
}

function MenuScreen({ onSolo, onOnline, onBoard, onClose }: { onSolo: () => void; onOnline: () => void; onBoard: () => void; onClose: () => void }) {
  const me = useYavelaStore(s => s.me);
  // His lines take turns, the two that were asked for first.
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setAt(i => (i + 1) % LINES.menu.length), 4800);
    return () => clearInterval(t);
  }, []);
  const line = LINES.menu[at]!;
  return (
    <Shell title="ყაველას თავგადასავალი" sub="მედლები · თასები · ვინ უფრო ყაველა" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
          <div className="flex flex-col items-center" style={{ gap: 10, paddingTop: 6 }}>
            <Bubble style={{ maxWidth: 320, minHeight: 62, display: 'grid', placeItems: 'center' }}>{line}</Bubble>
            <Figure height={190} />
            <div className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-black" style={{ fontSize: 18, letterSpacing: 5, color: C.ink }}>- YaVeLa -</span>
            </div>
            <div className="flex items-center" style={{ gap: 6, marginTop: -4 }}>
              <Svg svg={starSvg('#3d8bff', 22)} />
              <span className="font-display font-bold" style={{ fontSize: 14, color: C.blue }}>Consigliere</span>
            </div>
          </div>

          {me?.stats
            ? <Totals me={me.stats} wide />
            : me && !me.saved && (
              <p className="text-center font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>
                ანგარიშით შესულს მედლები და თასები შეუნახება — სტუმრად მხოლოდ ითამაშებ.
              </p>
            )}

          <BigButton tone="gold" onClick={onSolo}>▶ მარტო თამაში</BigButton>
          <BigButton tone="blue" onClick={onOnline}>👥 ონლაინი — შეჯიბრი ერთად</BigButton>
          <BigButton tone="ghost" onClick={onBoard}>🏆 ვინ უფრო ყაველა?</BigButton>
          <p className="text-center font-mono" style={{ fontSize: 12, color: C.mute, margin: '2px 0 0', lineHeight: 1.5 }}>
            თითი გადაასრიალე ეკრანზე და ყაველა გაგყვება. მედლებს და თასებს აიღე — „საფრთხეს“ და „დანებებულ შავს“ აარიდე თავი.
            დრო არ არის: თამაში მთავრდება, როცა სამივე სიცოცხლე დაგეხარჯება, და წვიმა თანდათან ჩქარდება.
          </p>
        </div>
      </div>
    </Shell>
  );
}

// ── Alone ───────────────────────────────────────────────────────────────────────

interface SoloOutcome { counts: YCounts; hits: number; ms: number; points: number; saved: boolean; counted: boolean; stats: YMine | null; before: number; bestBefore: number }

function SoloScreen({ onMenu }: { onMenu: () => void }) {
  const { soloStart, soloFinish, me } = useYavelaStore();
  const [run, setRun] = useState<{ runId: string; seed: number; clock: ReturnType<typeof soloClock> } | null>(null);
  const [out, setOut] = useState<SoloOutcome | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { line, say } = useSpeech();
  const before = useRef(0);
  before.current = me?.stats?.all.rounds ?? 0;
  const bestBefore = useRef(0);
  bestBefore.current = me?.stats?.all.best ?? 0;

  useEffect(() => {
    let cancelled = false;
    setRun(null); setOut(null); setFailed(false);
    soloStart().then(r => {
      if (cancelled) return;
      if (!r) { setFailed(true); return; }
      setRun({ runId: r.runId, seed: r.seed, clock: soloClock(3000) });
    });
    return () => { cancelled = true; };
  }, [attempt, soloStart]);

  // A hidden screen stops the clock.
  useEffect(() => {
    if (!run) return;
    const onVis = () => (document.hidden ? run.clock.hide() : run.clock.show());
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [run]);

  const rain = useMemo(() => (run ? new Rain(run.seed) : null), [run]);

  const over = useCallback(async (r: ArenaResult) => {
    if (!run) return;
    SFX.gameOver();
    const res = await soloFinish(run.runId, { counts: r.counts, hits: r.hits, ms: r.ms });
    const stats = res?.stats ?? null;
    if (stats) useYavelaStore.setState({ me: { saved: true, stats } });
    setOut({
      counts: res?.claim.counts ?? r.counts, hits: res?.claim.hits ?? r.hits, ms: res?.claim.ms ?? r.ms,
      points: res?.points ?? r.score, saved: !!res?.saved, counted: !!res?.counted, stats, before: before.current, bestBefore: bestBefore.current,
    });
  }, [run, soloFinish]);

  if (failed) {
    return (
      <Shell title="მარტო" onClose={onMenu} back>
        <div className="flex-1 flex flex-col items-center justify-center" style={{ gap: 14, padding: 24 }}>
          <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>სერვერთან ვერ დავკავშირდით.</p>
          <div style={{ width: 220 }}><BigButton tone="blue" onClick={() => setAttempt(a => a + 1)}>თავიდან</BigButton></div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="მარტო" sub="თითი გადაასრიალე" onClose={onMenu} back>
      {!run || !rain ? (
        <div className="flex-1 flex items-center justify-center"><Figure height={120} /></div>
      ) : (
        <div className="relative flex-1 min-h-0">
          <YavelaArena key={run.runId} rain={rain} clock={run.clock.now}
            onProgress={() => {}} onOver={r => { void over(r); }}
            onEvent={ev => { const l = lineFor(ev); if (l) say(l.text, { force: l.force }); }}>
            <SpeechOverlay line={line} />
          </YavelaArena>
          {out && <SoloDone out={out} onAgain={() => setAttempt(a => a + 1)} onMenu={onMenu} />}
        </div>
      )}
    </Shell>
  );
}

function SoloDone({ out, onAgain, onMenu }: { out: SoloOutcome; onAgain: () => void; onMenu: () => void }) {
  const after = out.stats?.all.rounds ?? 0;
  const r = rankOf(after);
  const climbed = out.saved && out.counted && rankOf(out.before).index < r.index;
  const line = useMemo(() => (out.points >= 40 ? 'კარგია, კარგია... თასი ჯერ ჩემია.' : pick(LINES.lost)), [out.points]);
  // A new TOP score: more than anything he had scored in a single run before, and the run counted.
  const record = out.saved && out.counted && out.points > 0 && out.points > out.bestBefore;
  const top = Math.max(out.stats?.all.best ?? 0, out.bestBefore, record ? out.points : 0);
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center" style={{ background: 'rgba(8,11,26,0.93)', padding: 20, gap: 12 }}>
      <Bubble style={{ maxWidth: 300 }}>{line}</Bubble>
      <Figure mood={out.points >= 20 ? 'cheer' : 'idle'} height={130} />
      <p className="font-display font-black" style={{ fontSize: 34, margin: 0, color: C.gold }}>{out.points} <span style={{ fontSize: 14, color: C.mute }}>ქულა</span></p>
      <Haul counts={out.counts} size={30} />
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>სამივე სიცოცხლე დაიხარჯა</p>
      {out.saved && (
        record
          ? <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: C.gold }}>🏆 ახალი TOP ქულა!</p>
          : top > 0 && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>TOP ქულა: <b style={{ color: C.gold }}>{top}</b></p>
      )}
      {out.saved ? (
        <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: '8px 12px' }}>
          <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, color: out.counted ? C.green : C.mute }}>
            {out.counted ? 'ხელი ჩაგეთვალა ✓' : 'ძალიან მალე დასრულდა — ხელი არ ჩაგეთვალა'}
          </p>
          <div className="flex items-center justify-center" style={{ gap: 6, marginTop: 4 }}>
            <RankStar rounds={after} size={20} name />
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{r.next ? `· ${r.next.name}-მდე ${r.next.at - after}` : ''}</span>
          </div>
          {climbed && <p className="font-display font-bold" style={{ fontSize: 13, margin: '6px 0 0', color: r.color }}>ახალი რანგი: {r.name}!</p>}
        </div>
      ) : (
        <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 280 }}>სტუმრად მედლები არ ინახება. ანგარიშით შედი და ხელებიც ჩაგეთვლება.</p>
      )}
      <div className="flex flex-col" style={{ gap: 8, width: 240, marginTop: 4 }}>
        <BigButton tone="gold" onClick={onAgain}>კიდევ ერთხელ</BigButton>
        <BigButton tone="ghost" onClick={onMenu}>მენიუ</BigButton>
      </div>
    </div>
  );
}

// ── Leaving ─────────────────────────────────────────────────────────────────────

/** He will not let anybody go without being rated. Five stars is the right answer. */
function ExitDialog({ onLeave, onStay }: { onLeave: () => void; onStay: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (picked === null) return;
    const t = setTimeout(onLeave, 1500);
    return () => clearTimeout(t);
  }, [picked, onLeave]);
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(5,7,18,0.86)', padding: 20 }} onClick={onStay}>
      <div className="w-full flex flex-col items-center text-center" style={{ maxWidth: 320, gap: 12, background: '#101634', border: `1px solid ${C.line}`, borderRadius: 22, padding: 18 }} onClick={e => e.stopPropagation()}>
        <Bubble>{picked ? LINES.rated[picked] : LINES.leave}</Bubble>
        <Figure mood={picked && picked >= 4 ? 'cheer' : 'idle'} height={120} />
        <div className="flex" style={{ gap: 6 }} role="group" aria-label="მაგიდის შეფასება">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} onClick={() => { setPicked(n); SFX.click(); }} aria-label={`${n} ვარსკვლავი`} disabled={picked !== null}
              className="active:scale-90 transition-transform flex items-center justify-center" style={{ lineHeight: 0, width: 46, height: 46, opacity: picked !== null && n > picked ? 0.3 : 1 }}>
              <Svg svg={starSvg(picked !== null && n <= picked ? '#ffd24a' : '#5b6aa8', 40)} />
            </button>
          ))}
        </div>
        <div className="flex flex-col w-full" style={{ gap: 8 }}>
          <BigButton tone="ghost" onClick={onLeave}>გასვლა</BigButton>
          <button onClick={onStay} className="font-mono" style={{ fontSize: 13, color: C.mute, minHeight: 44, padding: 6 }}>დარჩენა</button>
        </div>
      </div>
    </div>
  );
}

// ── The game ────────────────────────────────────────────────────────────────────

export function YavelaGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useYavelaStore(s => s.room);
  // Put aside: still in the room and on its voice, but the screen is the app's. The game gives the page
  // back (scrolling, swiping) and draws nothing but the strip across the top, which the room itself draws.
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('menu');
  const [leaving, setLeaving] = useState(false);
  const played = useRef(false);

  // The room is gone while it was put aside (it closed, or this phone was dropped from it): nothing to come back to.
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);

  useEffect(() => { void useYavelaStore.getState().fetchMe(); void useYavelaStore.getState().resume(); }, []);
  // Whatever way this closes, a room is not left behind with somebody's name in it.
  // (Deferred a moment: a development build pretends to unmount and mount every component once, and that is not
  // the game closing — it must not walk somebody out of a room they have just been brought into by an invitation.)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useYavelaStore.getState().leaveRoom(); }, 0); };
  }, []);

  const toMenu = useCallback(() => { setScreen('menu'); void useYavelaStore.getState().fetchMe(); }, []);
  const close = () => { if (played.current) setLeaving(true); else onClose(); };

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={() => { played.current = true; setScreen('online'); }} />;
  else if (screen === 'solo') body = <SoloScreen onMenu={() => { played.current = true; toMenu(); }} />;
  else if (screen === 'online') body = <OnlineHome nickname={profile?.username ?? 'Player'} onBack={toMenu} />;
  else if (screen === 'board') body = <BoardScreen onBack={toMenu} />;
  else body = <MenuScreen onSolo={() => setScreen('solo')} onOnline={() => setScreen('online')} onBoard={() => setScreen('board')} onClose={close} />;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ყაველას თავგადასავალი" className="fixed inset-0 z-[730] select-none"
      style={{ background: 'radial-gradient(900px 520px at 80% -10%, #1f2d6b 0, transparent 60%), #0b1020', color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
      {leaving && <ExitDialog onLeave={onClose} onStay={() => setLeaving(false)} />}
    </div>,
    document.body,
  );
}

