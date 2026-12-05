import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useSettingsStore } from '@/store/settingsStore';
import * as T from './tokoText';
import { createGame, advance, takeEvents, runOf, multOf, LIVES_MAX, LIVES_START, noInput, type Game, type Input, type TokoEvent } from './tokoEngine';
import { layoutFor, makeScene, drawFrame, stepScene, eventFx, headTop, type Layout } from './tokoDraw';
import { TokoAudio } from './tokoAudio';
import { loadSave, storeSave, clearSave, applyRun, grant, type Save, type Run } from './tokoSave';
import { picture } from './tokoPictures';
import { FISH_IDS, JUNK_IDS } from './tokoTypes';

/**
 * თოკო და ქაშაყუნები — the whole game, as one full-screen overlay.
 *
 * A canvas that draws the pond, and a layer of HTML on top for the numbers and for what Toko says. The
 * rules are in tokoEngine.ts, the pictures in tokoDraw.ts, and every word the player reads in tokoText.ts.
 * It is played with one finger anywhere on the screen, or with the space bar.
 */

type Screen = 'title' | 'play' | 'book' | 'help' | 'settings';

interface Result { run: Run; fresh: string[]; best: number; newBest: boolean; total: number }
interface Hud { score: number; lives: number; combo: number; mult: number; phase: string; best: number }
interface Ui { screen: Screen; paused: boolean; result: Result | null }
interface Toast { id: number; text: string; tone: 'info' | 'ach' | 'good' }

const pick = <A,>(list: readonly A[]): A => list[Math.floor(Math.random() * list.length)]!;
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'Enter', 'KeyW']);

const C = {
  ink: '#10243a', panel: 'rgba(8,32,58,0.88)', line: 'rgba(160,220,255,0.28)', mute: 'rgba(225,244,255,0.68)', gold: '#ffd24a', cream: '#f4fbff', sky: '#58c4e4',
  red: '#e0392e', green: '#6fe36f',
};

/** Is this a screen with fingers on it? */
function isTouch(): boolean {
  try { return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch { return false; }
}

/**
 * Holding a button down is not a long press on a word. A phone does not know that: with a thumb kept on
 * the screen for a moment, iOS decides something is being selected and offers to copy it or look it up.
 * So, for as long as the game is open, nothing in the page can be selected, no menu of copy-and-look-up
 * can open, and a selection that somehow starts is cleared at once.
 */
function useNoSelect(): void {
  useEffect(() => {
    const stop = (e: Event) => { e.preventDefault(); };
    const clear = () => { const sel = window.getSelection?.(); if (sel && sel.rangeCount > 0 && !sel.isCollapsed) sel.removeAllRanges(); };
    document.addEventListener('selectstart', stop);
    document.addEventListener('contextmenu', stop);
    document.addEventListener('selectionchange', clear);
    const body = document.body.style;
    const before = { select: body.getPropertyValue('user-select'), webkit: body.getPropertyValue('-webkit-user-select'), callout: body.getPropertyValue('-webkit-touch-callout') };
    body.setProperty('user-select', 'none'); body.setProperty('-webkit-user-select', 'none'); body.setProperty('-webkit-touch-callout', 'none');
    return () => {
      document.removeEventListener('selectstart', stop);
      document.removeEventListener('contextmenu', stop);
      document.removeEventListener('selectionchange', clear);
      for (const [name, v] of [['user-select', before.select], ['-webkit-user-select', before.webkit], ['-webkit-touch-callout', before.callout]] as const) {
        if (v) body.setProperty(name, v); else body.removeProperty(name);
      }
    };
  }, []);
}

const EMPTY_HUD: Hud = { score: 0, lives: LIVES_START, combo: 0, mult: 1, phase: 'idle', best: 0 };

// ── The game ───────────────────────────────────────────────────────────────────

export function TokoGame({ onClose }: { onClose: () => void }) {
  useFullscreenOverlay();
  useNoSelect();
  const sfxSetting = useSettingsStore(s => s.sfxEnabled);
  const musicSetting = useSettingsStore(s => s.musicEnabled);
  const volume = useSettingsStore(s => s.sfxVolume);

  const saveRef = useRef<Save>(loadSave());
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const edit = useCallback((fn: (s: Save) => void) => { fn(saveRef.current); storeSave(saveRef.current); bump(); }, []);
  const save = saveRef.current;

  const [ui, setUi] = useState<Ui>({ screen: 'title', paused: false, result: null });
  const uiRef = useRef(ui);
  const patch = useCallback((p: Partial<Ui>) => { uiRef.current = { ...uiRef.current, ...p }; setUi(uiRef.current); }, []);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const touch = useMemo(isTouch, []);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const audio = useRef<TokoAudio>(null as unknown as TokoAudio);
  if (!audio.current) audio.current = new TokoAudio();

  /** Everything the loop needs that React does not need to see change. */
  const L = useRef({
    g: createGame(), acc: { v: 0 }, sc: makeScene(7), t: 0, input: noInput() as Input, layout: null as Layout | null, tip: { x: 0, y: 0 },
    say: { text: '', born: 0, until: 0 }, queue: [] as Array<{ text: string; ms: number }>, talkAt: 0, talkIdx: 0, hudSig: '', hudAt: 0, toastId: 1, overAt: -1, playing: false, firstCast: true,
  }).current;

  // ── Sound follows the app's switch until he picks one of his own ──
  const soundOn = save.sound ?? sfxSetting;
  const musicOn = save.music ?? musicSetting;
  useEffect(() => { audio.current.sfxOn = soundOn; audio.current.setVolume(volume / 100); }, [soundOn, volume]);
  useEffect(() => { audio.current.setMusic(musicOn); }, [musicOn]);
  useEffect(() => () => { audio.current.dispose(); }, []);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = L.toastId++;
    setToasts(list => [...list.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts(list => list.filter(t => t.id !== id)), tone === 'info' ? 1500 : 2800);
  }, [L]);

  /** What Toko says: now, or after what he is saying. */
  const say = useCallback((text: string, ms = 2600, now = true) => {
    if (now || !L.say.text || L.t >= L.say.until) L.say = { text, born: L.t, until: L.t + ms / 1000 };
    else L.queue.push({ text, ms });
  }, [L]);

  /** Anything newly earned goes in the book and on the screen. */
  const award = useCallback((g: Game) => {
    const fresh = grant(saveRef.current, { caught: g.caught, junk: g.junk, bestCombo: g.bestCombo, combo: g.combo, perfects: g.perfects, score: g.score });
    if (fresh.length) {
      storeSave(saveRef.current);
      for (const id of fresh) { const a = T.ACHIEVEMENTS.find(x => x.id === id); if (a) toast(`★ ${a.name}`, 'ach'); }
      bump();
    }
    return fresh;
  }, [toast]);

  // A handle for tests in the browser, in development only: a production build does not contain it.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__toko = { L, patch, save: () => saveRef.current, start: () => startDay() };
    return () => { delete w.__toko; };
  });

  // ── Starting, finishing ──
  const startDay = useCallback(() => {
    L.g = createGame(); L.acc.v = 0; L.input = noInput(); L.say = { text: '', born: 0, until: 0 }; L.queue = []; L.talkAt = L.t + 6; L.talkIdx = 0; L.overAt = -1; L.firstCast = true;
    L.sc.fx = []; L.sc.leaps = [];
    setHud({ ...EMPTY_HUD, best: saveRef.current.best });
    patch({ screen: 'play', paused: false, result: null });
  }, [L, patch]);

  const finishDay = useCallback((g: Game) => {
    const run = runOf(g);
    const before = saveRef.current.best;
    edit(s => { applyRun(s, run); });
    const fresh = award(g);
    patch({ result: { run, fresh, best: Math.max(before, g.score), newBest: g.score > before && g.score > 0, total: g.n } });
  }, [edit, award, patch]);

  const toTitle = useCallback(() => {
    L.g = createGame(); L.input = noInput(); L.say = { text: '', born: 0, until: 0 }; L.queue = [];
    patch({ screen: 'title', paused: false, result: null });
  }, [L, patch]);

  const goBack = useCallback(() => {
    const s = uiRef.current;
    if (s.screen === 'title') onClose();
    else if (s.screen === 'play') { if (!s.result) patch({ paused: !s.paused }); }
    else patch({ screen: 'title' });
  }, [onClose, patch]);

  // ── What the game says happened ──
  const onEvents = useCallback((g: Game, evs: TokoEvent[]) => {
    const a = audio.current;
    const lay = L.layout;
    for (const e of evs) {
      a.play(e);
      if (lay) eventFx(L.sc.fx, lay, g, e, Math.random, L.tip);
      switch (e.type) {
        case 'cast':
          if (L.firstCast) { L.firstCast = false; say(T.TALK[0]!, 2800); L.talkIdx = 1; L.talkAt = L.t + 6; }
          break;
        case 'early': say(pick(T.EARLY), 2200); toast(T.UI.early); break;
        case 'catch':
          say(T.CATCH, 3000);
          say(e.fish === 'golden' ? T.GOLD : T.FRIENDS, 2600, false);
          if (e.perfect) toast(T.UI.perfect, 'good');
          award(g);
          if (!saveRef.current.seenHelp) edit(s => { s.seenHelp = true; });
          break;
        case 'junk': say(T.JUNK_LINES[e.junk], 3000); award(g); break;
        case 'escape': say(pick(T.ESCAPE), 2400); toast(T.UI.escaped); break;
        case 'friends': break;
        case 'comboUp': toast(`${T.UI.combo} ×${e.mult}`, 'good'); break;
        case 'life': toast(T.UI.lifeUp, 'good'); break;
        case 'over': L.overAt = L.t + 1.0; say(pick(T.OVER), 4000); break;
        default: break;
      }
    }
  }, [L, say, toast, award, edit]);

  // ── Keys ──
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      audio.current.unlock();
      const s = uiRef.current;
      if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) goBack(); return; }
      if (s.screen !== 'play') return;
      if (e.code === 'KeyP') { if (!e.repeat && !s.result) patch({ paused: !s.paused }); return; }
      if (GAME_KEYS.has(e.code)) { e.preventDefault(); if (!e.repeat) L.input.press = true; L.input.hold = true; }
    };
    const up = (e: KeyboardEvent) => { if (GAME_KEYS.has(e.code)) L.input.hold = false; };
    const blur = () => { L.input.hold = false; if (uiRef.current.screen === 'play' && !uiRef.current.paused && !uiRef.current.result) patch({ paused: true }); };
    const vis = () => { if (document.hidden) blur(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── The finger ──
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    audio.current.unlock();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    if (uiRef.current.screen === 'play' && !uiRef.current.paused && !uiRef.current.result) { L.input.press = true; L.input.hold = true; }
  };
  const onUp = () => { L.input.hold = false; };

  // ── The loop ──
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const cv = canvasRef.current, root = rootRef.current;
      if (!cv || !root) return;
      const rect = root.getBoundingClientRect();
      const vw = Math.round(rect.width), vh = Math.round(rect.height);
      if (vw < 10 || vh < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); cv.style.width = `${vw}px`; cv.style.height = `${vh}px`; }
      const c = cv.getContext('2d');
      if (!c) return;
      L.t += dt;
      const s = uiRef.current;
      const g = L.g;
      const inPlay = s.screen === 'play';
      const lay = layoutFor(vw, vh, { title: !inPlay });
      L.layout = lay;

      if (inPlay && !s.paused) {
        const input = { press: L.input.press, hold: L.input.hold };
        L.input.press = false;
        advance(g, dt, input, L.acc);
        const evs = takeEvents(g);
        if (evs.length) onEvents(g, evs);
        if (g.over && L.overAt > 0 && L.t >= L.overAt && !uiRef.current.result) { L.overAt = -1; finishDay(g); }
        // while he fights, the reel clicks
        if (g.phase === 'fight' && g.fight && input.hold) audio.current.reel(g.fight.tension, L.t);
      }
      // what Toko says: it comes out letter by letter, then is gone, and the next one comes
      const sp = L.say;
      let bubbleText = '';
      // while he is answering a bite or fighting a fish he says nothing: the mark over his head is what matters
      const busy = inPlay && (g.phase === 'bite' || g.phase === 'fight');
      if (sp.text && !busy) {
        if (L.t >= sp.until) { if (L.queue.length) { const q = L.queue.shift()!; L.say = { text: q.text, born: L.t, until: L.t + q.ms / 1000 }; } else L.say = { text: '', born: 0, until: 0 }; }
        else bubbleText = sp.text.slice(0, Math.max(1, Math.floor((L.t - sp.born) * 42)));
      }
      // he talks to the fish while he waits
      if (inPlay && !s.paused && !bubbleText && !L.say.text && (g.phase === 'wait' || g.phase === 'idle') && g.casts > 0 && L.t >= L.talkAt) {
        say(T.TALK[L.talkIdx % T.TALK.length]!, 3200);
        L.talkIdx += 1;
        L.talkAt = L.t + 4.4 + Math.random() * 2.4;
      }
      L.sc.talking = !!bubbleText && bubbleText.length < sp.text.length + 1 && L.t < L.say.until;
      stepScene(L.sc, lay, g, s.paused ? 0 : dt, !inPlay);
      const out = drawFrame(c, lay, g, L.sc, font, dpr);
      L.tip = out.tip;

      // the words over his head
      const bub = bubbleRef.current;
      if (bub) {
        if (bubbleText && (inPlay || s.screen === 'title')) {
          const ht = headTop(lay);
          bub.style.display = 'block';
          if (bub.firstChild) (bub.firstChild as HTMLElement).textContent = bubbleText;
          const half = Math.min(150, vw * 0.4);
          const x = Math.max(half + 8, Math.min(vw - half - 8, ht.x + 80));
          bub.style.maxWidth = `${half * 2}px`;
          bub.style.transform = `translate(${x}px, ${Math.max(70, ht.y - 6)}px) translate(-50%, -100%)`;
          const tail = bub.lastChild as HTMLElement | null;
          if (tail) tail.style.left = `${Math.max(14, Math.min(half * 2 - 24, ht.x + 6 - (x - half)))}px`;
        } else bub.style.display = 'none';
      }
      // the numbers, ten times a second
      if (now - L.hudAt > 100) {
        L.hudAt = now;
        const h: Hud = { score: g.score, lives: g.lives, combo: g.combo, mult: multOf(g.combo), phase: g.phase, best: saveRef.current.best };
        const sig = `${h.score}|${h.lives}|${h.combo}|${h.phase}`;
        if (sig !== L.hudSig) { L.hudSig = sig; setHud(h); }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── The pieces on the screen ──
  const playing = ui.screen === 'play';
  const root: CSSProperties = { background: '#0c2c4a', color: C.cream, touchAction: 'manipulation' };
  const hint = playing && !ui.paused && !ui.result
    ? (hud.phase === 'idle' ? T.UI.tapCast : hud.phase === 'wait' ? T.UI.wait : hud.phase === 'bite' ? T.UI.now : hud.phase === 'fight' ? T.UI.hold : '')
    : '';

  return createPortal(
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={T.TITLE} className="toko-root fixed inset-0 z-[730] select-none overflow-hidden" style={root}
      onPointerDown={() => audio.current.unlock()} onTouchEnd={() => audio.current.unlock()}>
      <canvas ref={canvasRef} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp}
        style={{ position: 'absolute', left: 0, top: 0, display: 'block', touchAction: 'none' }} />

      {/* what Toko says */}
      <div ref={bubbleRef} aria-live="polite" style={{
        position: 'absolute', left: 0, top: 0, display: 'none', pointerEvents: 'none', padding: '8px 13px', borderRadius: 16, background: '#fffdf4', color: '#25324a',
        border: '2.5px solid #1f2a3a', fontWeight: 800, fontSize: 15, lineHeight: 1.3, textAlign: 'center', boxShadow: '0 4px 0 rgba(0,0,0,0.3)', zIndex: 6,
      }}>
        <span />
        <i style={{ position: 'absolute', bottom: -9, left: 24, width: 14, height: 14, background: '#fffdf4', borderRight: '2.5px solid #1f2a3a', borderBottom: '2.5px solid #1f2a3a', transform: 'rotate(45deg)' }} />
      </div>

      {playing && <HudView hud={hud} soundOn={soundOn} onPause={() => { if (!ui.result) patch({ paused: true }); }} onSound={() => edit(s => { s.sound = !soundOn; })} />}

      {/* toasts */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: playing ? '47%' : 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, pointerEvents: 'none', zIndex: 8, padding: '0 12px' }}>
        {toasts.map(t => (
          <div key={t.id} style={{ maxWidth: 320, padding: '6px 14px', borderRadius: 14, background: t.tone === 'ach' ? 'linear-gradient(180deg,#ffe58a,#f2b43a)' : t.tone === 'good' ? 'linear-gradient(180deg,#a8f09a,#4fb04a)' : 'rgba(8,32,58,0.92)', color: t.tone === 'info' ? C.cream : '#10243a', border: '2px solid #1f2a3a', boxShadow: '0 4px 0 rgba(0,0,0,0.3)', textAlign: 'center', fontWeight: 900, fontSize: 13.5, animation: 'tokoPop .25s ease-out' }}>
            {t.text}
          </div>
        ))}
      </div>

      {hint && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 'max(14px, env(safe-area-inset-bottom))', textAlign: 'center', pointerEvents: 'none', zIndex: 5 }}>
          <span style={{ display: 'inline-block', padding: '7px 16px', borderRadius: 999, background: hud.phase === 'bite' ? 'rgba(224,57,46,0.92)' : 'rgba(8,32,58,0.78)', color: '#fff', fontSize: hud.phase === 'bite' ? 18 : 13.5, fontWeight: 900, border: `1px solid ${C.line}` }}>
            {hint}{!touch && hud.phase === 'idle' ? '' : ''}
          </span>
        </div>
      )}

      {/* the screens */}
      {ui.screen === 'title' && (
        <TitleScreen best={save.best} total={save.total} onPlay={startDay} onBook={() => patch({ screen: 'book' })} onHelp={() => patch({ screen: 'help' })} onSettings={() => patch({ screen: 'settings' })} onClose={onClose} />
      )}
      {ui.screen === 'book' && <BookScreen save={save} onBack={() => patch({ screen: 'title' })} />}
      {ui.screen === 'help' && <HelpScreen onBack={() => patch({ screen: 'title' })} />}
      {ui.screen === 'settings' && (
        <SettingsScreen sound={soundOn} music={musicOn} onSound={() => edit(s => { s.sound = !soundOn; })} onMusic={() => edit(s => { s.music = !musicOn; })}
          onReset={() => { saveRef.current = clearSave(); bump(); }} onBack={() => patch({ screen: 'title' })} />
      )}
      {playing && ui.paused && !ui.result && (
        <PauseView sound={soundOn} music={musicOn} onSound={() => edit(s => { s.sound = !soundOn; })} onMusic={() => edit(s => { s.music = !musicOn; })}
          onResume={() => patch({ paused: false })} onRestart={startDay} onMenu={toTitle} />
      )}
      {playing && ui.result && <ResultView r={ui.result} onAgain={startDay} onBook={() => { toTitle(); patch({ screen: 'book' }); }} onMenu={toTitle} />}

      <style>{'@keyframes tokoPop{from{transform:translateY(-8px) scale(.94);opacity:0}to{transform:none;opacity:1}}@keyframes tokoBlink{50%{opacity:.4}}.toko-root,.toko-root *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}'}</style>
    </div>,
    document.body,
  );
}

// ── The little parts ───────────────────────────────────────────────────────────

function Pic({ kind, size, h, style }: { kind: Parameters<typeof picture>[0]; size: number; h?: number; style?: CSSProperties }) {
  const src = useMemo(() => picture(kind, size, h), [kind, size, h]);
  return <img src={src} width={size} height={h ?? size} alt="" draggable={false} style={{ display: 'block', flexShrink: 0, ...style }} />;
}

function Btn({ children, onClick, tone = 'main', big, disabled, style, label }: { children: ReactNode; onClick?: () => void; tone?: 'main' | 'quiet' | 'danger'; big?: boolean; disabled?: boolean; style?: CSSProperties; label?: string }) {
  const bg = tone === 'main' ? 'linear-gradient(180deg,#ffe27a,#f2b02a)' : tone === 'danger' ? 'linear-gradient(180deg,#f27a6a,#cc3c2c)' : 'rgba(210,240,255,0.14)';
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
      style={{ minHeight: big ? 54 : 44, padding: big ? '0 26px' : '0 18px', borderRadius: 999, border: tone === 'quiet' ? `1px solid ${C.line}` : '2px solid #1f2a3a', background: bg, color: tone === 'main' ? '#3a2410' : C.cream, fontWeight: 800, fontSize: big ? 18 : 15, lineHeight: 1.2, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1, boxShadow: tone === 'quiet' ? 'none' : '0 4px 0 rgba(0,0,0,0.3)', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation', ...style }}>
      {children}
    </button>
  );
}

function Panel({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 20, padding: 16, boxShadow: '0 8px 24px rgba(0,0,0,0.4)', ...style }}>{children}</div>;
}

function Scrim({ children, onBack, title }: { children: ReactNode; onBack: () => void; title: string }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 15, background: 'rgba(6,24,44,0.9)', overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '14px 14px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Btn tone="quiet" onClick={onBack} label={T.UI.back}>‹ {T.UI.back}</Btn>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.gold }}>{title}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

function Veil({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, zIndex: 16, background: 'rgba(6,24,44,0.66)', display: 'flex', padding: 16, overflowY: 'auto', touchAction: 'pan-y' }}><div style={{ margin: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}>{children}</div></div>;
}

function RoundBtn({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} onPointerDown={e => e.stopPropagation()}
      style={{ width: 40, height: 40, borderRadius: 999, border: `1px solid ${C.line}`, background: 'rgba(8,32,58,0.82)', color: C.cream, fontWeight: 900, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' }}>
      {children}
    </button>
  );
}

// ── On top of the game ─────────────────────────────────────────────────────────

function HudView({ hud, soundOn, onPause, onSound }: { hud: Hud; soundOn: boolean; onPause: () => void; onSound: () => void }) {
  const slots = Math.max(LIVES_START, hud.lives);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: 'calc(env(safe-area-inset-top, 0px) + 10px) 12px 0', pointerEvents: 'none', zIndex: 5 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ padding: '4px 16px 5px', borderRadius: 18, background: 'rgba(8,32,58,0.82)', border: `1px solid ${C.line}` }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: C.mute }}>{T.UI.score}</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: C.gold, lineHeight: 1.05 }} aria-live="off">{hud.score}</div>
          </div>
          {hud.best > 0 && <div style={{ fontSize: 11, fontWeight: 800, color: C.mute, paddingLeft: 6 }}>{T.UI.best}: {Math.max(hud.best, hud.score)}</div>}
        </div>
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
          {hud.combo >= 2 && (
            <div style={{ padding: '4px 12px', borderRadius: 999, background: 'rgba(8,32,58,0.82)', border: `1px solid ${C.line}`, fontSize: 12.5, fontWeight: 900, color: hud.mult > 1 ? C.gold : C.cream }}>
              {T.UI.combo} {hud.combo}{hud.mult > 1 ? ` · ×${hud.mult}` : ''}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, pointerEvents: 'auto' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <RoundBtn label={T.UI.sound} onClick={onSound}>{soundOn ? '♪' : '×'}</RoundBtn>
            <RoundBtn label={T.UI.pause} onClick={onPause}>❚❚</RoundBtn>
          </div>
          <div style={{ display: 'flex', gap: 2, padding: '3px 8px', borderRadius: 999, background: 'rgba(8,32,58,0.72)', border: `1px solid ${C.line}` }} aria-label={`${T.UI.lives}: ${hud.lives}`}>
            {Array.from({ length: slots }, (_, i) => <Pic key={i} kind={i < hud.lives ? 'life' : 'lifeOff'} size={30} h={20} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── The screens ────────────────────────────────────────────────────────────────

function TitleScreen({ best, total, onPlay, onBook, onHelp, onSettings, onClose }: { best: number; total: number; onPlay: () => void; onBook: () => void; onHelp: () => void; onSettings: () => void; onClose: () => void }) {
  const stroke: CSSProperties = { WebkitTextStroke: '3px #1f2a3a', paintOrder: 'stroke fill' as CSSProperties['paintOrder'] };
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 'calc(env(safe-area-inset-top, 0px) + 3vh) 14px 14px', pointerEvents: 'none' }}>
      <div style={{ textAlign: 'center', marginTop: 8 }}>
        <div style={{ fontSize: 'clamp(34px, 9vw, 52px)', fontWeight: 900, lineHeight: 1.08, color: '#fff7dc', textShadow: '0 4px 0 #1f2a3a, 0 8px 18px rgba(0,0,0,0.4)', ...stroke }}>{T.TITLE}</div>
        <div style={{ marginTop: 8, fontSize: 'clamp(13px, 3.6vw, 18px)', fontWeight: 800, color: '#ffe9a0', textShadow: '0 2px 0 #1f2a3a, 0 0 8px rgba(0,0,0,0.5)' }}>{T.SUBTITLE}</div>
        {(best > 0 || total > 0) && (
          <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '3px 14px', borderRadius: 999, background: 'rgba(8,32,58,0.78)', border: `1px solid ${C.line}`, fontSize: 12.5, fontWeight: 800, color: C.gold }}>
            {T.UI.best}: {best} · {T.UI.total}: {total}
          </div>
        )}
      </div>
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 'min(100%, 340px)', pointerEvents: 'auto', marginBottom: 'max(8px, env(safe-area-inset-bottom))' }}>
        <Btn big onClick={onPlay}>{T.UI.play}</Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Btn tone="quiet" onClick={onBook}>{T.UI.book}</Btn>
          <Btn tone="quiet" onClick={onHelp}>{T.UI.help}</Btn>
        </div>
        <Btn tone="quiet" onClick={onSettings}>{T.UI.settings}</Btn>
      </div>
      <button type="button" aria-label={T.UI.close} onClick={onClose} style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 10px)', right: 12, width: 40, height: 40, borderRadius: 999, border: `1px solid ${C.line}`, background: 'rgba(8,32,58,0.82)', color: C.cream, fontSize: 18, fontWeight: 900, cursor: 'pointer', pointerEvents: 'auto' }}>✕</button>
    </div>
  );
}

function BookScreen({ save, onBack }: { save: Save; onBack: () => void }) {
  const got = new Set(save.achievements);
  return (
    <Scrim title={T.UI.book} onBack={onBack}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Panel style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center', padding: 12 }}>
          {[[T.UI.total, save.total], [T.UI.best, save.best], [T.UI.bestCombo, save.bestCombo], [T.UI.sessions, save.sessions]].map(([label, v]) => (
            <div key={String(label)}><div style={{ fontSize: 20, fontWeight: 900, color: C.gold }}>{v}</div><div style={{ fontSize: 10.5, color: C.mute, fontWeight: 700, lineHeight: 1.2 }}>{label}</div></div>
          ))}
        </Panel>
        {FISH_IDS.map(id => {
          const n = save.caught[id];
          return (
            <div key={id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 16, background: n ? 'rgba(210,240,255,0.1)' : 'rgba(255,255,255,0.04)', border: `1px solid ${n ? 'rgba(255,210,74,0.45)' : C.line}` }}>
              <div style={{ filter: n ? 'none' : 'grayscale(1) brightness(0.45)' }}><Pic kind={id} size={76} h={50} /></div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 900, fontSize: 15 }}>{n ? T.FISH[id].name : '???'}</div>
                <div style={{ fontSize: 12.5, color: C.mute, lineHeight: 1.35 }}>{n ? T.FISH[id].blurb : T.UI.unknown}</div>
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: C.gold, minWidth: 34, textAlign: 'right' }}>{n}</div>
            </div>
          );
        })}
        <div style={{ fontSize: 11, letterSpacing: 1, color: C.mute, fontWeight: 800, margin: '6px 2px 0' }}>{T.UI.junk}</div>
        {JUNK_IDS.map(id => {
          const n = save.junk[id];
          return (
            <div key={id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: `1px solid ${C.line}`, opacity: n ? 1 : 0.6 }}>
              <div style={{ filter: n ? 'none' : 'grayscale(1) brightness(0.5)' }}><Pic kind={id} size={44} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{n ? T.JUNK[id].name : '???'}</div>
                <div style={{ fontSize: 12, color: C.mute, lineHeight: 1.3 }}>{n ? T.JUNK[id].blurb : T.UI.unknown}</div>
              </div>
              <div style={{ fontSize: 16, fontWeight: 900, color: C.gold }}>{n}</div>
            </div>
          );
        })}
        <div style={{ fontSize: 11, letterSpacing: 1, color: C.mute, fontWeight: 800, margin: '6px 2px 0' }}>{T.NEW_ACHIEVEMENT} · {got.size}/{T.ACHIEVEMENTS.length}</div>
        {T.ACHIEVEMENTS.map(a => {
          const on = got.has(a.id);
          return (
            <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '9px 12px', borderRadius: 14, background: on ? 'rgba(255,210,74,0.14)' : 'rgba(255,255,255,0.04)', border: `1px solid ${on ? 'rgba(255,210,74,0.5)' : C.line}`, opacity: on ? 1 : 0.62 }}>
              <span style={{ fontSize: 20, width: 28, textAlign: 'center' }}>{on ? '★' : '☆'}</span>
              <div><div style={{ fontWeight: 900, fontSize: 14 }}>{a.name}</div><div style={{ fontSize: 12, color: C.mute, lineHeight: 1.3 }}>{a.desc}</div></div>
            </div>
          );
        })}
      </div>
    </Scrim>
  );
}

function HelpScreen({ onBack }: { onBack: () => void }) {
  return (
    <Scrim title={T.UI.help} onBack={onBack}>
      <Panel>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14.5, lineHeight: 1.45 }}>
          {T.HELP.map(l => <li key={l}>{l}</li>)}
        </ul>
      </Panel>
    </Scrim>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
      style={{ width: 56, height: 32, borderRadius: 999, border: '2px solid #1f2a3a', background: on ? 'linear-gradient(180deg,#a8f09a,#4fb04a)' : 'rgba(255,255,255,0.14)', position: 'relative', cursor: 'pointer', flexShrink: 0 }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 26 : 2, width: 24, height: 24, borderRadius: 999, background: '#f4fbff', border: '2px solid #1f2a3a', transition: 'left 120ms' }} />
    </button>
  );
}

function SettingsScreen({ sound, music, onSound, onMusic, onReset, onBack }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onReset: () => void; onBack: () => void }) {
  const [sure, setSure] = useState(false);
  const row = (label: string, on: boolean, fn: () => void) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '6px 0' }}>
      <div><div style={{ fontWeight: 800, fontSize: 15 }}>{label}</div><div style={{ fontSize: 12, color: C.mute }}>{on ? T.UI.on : T.UI.off}</div></div>
      <Toggle on={on} onClick={fn} label={label} />
    </div>
  );
  return (
    <Scrim title={T.UI.settings} onBack={onBack}>
      <Panel>{row(T.UI.sound, sound, onSound)}<div style={{ height: 1, background: C.line, margin: '6px 0' }} />{row(T.UI.music, music, onMusic)}</Panel>
      <div style={{ height: 14 }} />
      <Panel>
        {!sure ? <Btn tone="danger" onClick={() => setSure(true)}>{T.UI.resetSave}</Btn> : (
          <div>
            <div style={{ fontSize: 14, lineHeight: 1.4, marginBottom: 10 }}>{T.UI.resetSure}</div>
            <div style={{ display: 'flex', gap: 8 }}><Btn tone="danger" onClick={() => { onReset(); setSure(false); }}>{T.UI.yes}</Btn><Btn tone="quiet" onClick={() => setSure(false)}>{T.UI.no}</Btn></div>
          </div>
        )}
      </Panel>
    </Scrim>
  );
}

function PauseView({ sound, music, onSound, onMusic, onResume, onRestart, onMenu }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onResume: () => void; onRestart: () => void; onMenu: () => void }) {
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 380px)', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'center' }}>
        <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{T.UI.pause}</div>
        <Btn big onClick={onResume}>{T.UI.resume}</Btn>
        <Btn tone="quiet" onClick={onRestart}>{T.UI.restart}</Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Btn tone="quiet" onClick={onSound}>{T.UI.sound}: {sound ? T.UI.on : T.UI.off}</Btn>
          <Btn tone="quiet" onClick={onMusic}>{T.UI.music}: {music ? T.UI.on : T.UI.off}</Btn>
        </div>
        <Btn tone="quiet" onClick={onMenu}>{T.UI.menu}</Btn>
      </Panel>
    </Veil>
  );
}

function ResultView({ r, onAgain, onBook, onMenu }: { r: Result; onAgain: () => void; onBook: () => void; onMenu: () => void }) {
  const kinds = FISH_IDS.filter(id => r.run.caught[id]);
  const junk = JUNK_IDS.filter(id => r.run.junk[id]);
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 420px)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ textAlign: 'center' }}>
          <Pic kind="face" size={86} style={{ margin: '0 auto' }} />
          <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{T.UI.dayOver}</div>
          <div style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.05 }}>{r.run.score}</div>
          <div style={{ fontSize: 12.5, color: r.newBest ? C.gold : C.mute, fontWeight: 800 }}>{r.newBest ? `★ ${T.UI.newBest}` : `${T.UI.best}: ${r.best}`}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, fontWeight: 800, padding: '4px 0', borderBottom: `1px solid ${C.line}` }}><span style={{ color: C.mute }}>{T.UI.caught}</span><span>{r.total}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14.5, fontWeight: 800, padding: '4px 0', borderBottom: `1px solid ${C.line}` }}><span style={{ color: C.mute }}>{T.UI.bestCombo}</span><span>{r.run.bestCombo}</span></div>
        </div>
        {(kinds.length > 0 || junk.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {kinds.map(id => <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '2px 8px 2px 2px', borderRadius: 12, background: 'rgba(210,240,255,0.1)', border: `1px solid ${C.line}` }}><Pic kind={id} size={44} h={30} /><b style={{ fontSize: 14 }}>×{r.run.caught[id]}</b></div>)}
            {junk.map(id => <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '2px 8px 2px 2px', borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: `1px solid ${C.line}` }}><Pic kind={id} size={30} /><b style={{ fontSize: 14 }}>×{r.run.junk[id]}</b></div>)}
          </div>
        )}
        {r.fresh.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {r.fresh.map(id => { const a = T.ACHIEVEMENTS.find(x => x.id === id); return a ? <div key={id} style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(255,210,74,0.18)', border: '1px solid rgba(255,210,74,0.55)', color: C.gold, fontSize: 12.5, fontWeight: 800 }}>★ {a.name}</div> : null; })}
          </div>
        )}
        <Btn big onClick={onAgain}>{T.UI.again}</Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}><Btn tone="quiet" onClick={onBook}>{T.UI.book}</Btn><Btn tone="quiet" onClick={onMenu}>{T.UI.menu}</Btn></div>
      </Panel>
    </Veil>
  );
}

export { LIVES_MAX };
