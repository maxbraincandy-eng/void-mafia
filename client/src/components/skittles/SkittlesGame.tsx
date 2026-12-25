import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useSoloRun } from '@/lib/soloRun';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { Icon } from '@/components/ui/kit';
import { SkittlesFigure } from './SkittlesArt';
import {
  SkittlesEngine, PEOPLE, LIVES, initialView, shareText,
  type Env, type GameEvent, type SlotState, type Tone, type View,
} from './skittlesLogic';

/**
 * დაასწარი სკიტლსებს — a seat in the Mafia lobby is about to open, and Skittles always gets there
 * first. This time the player has to.
 *
 * The rules are in skittlesLogic.ts and are tested there; this file draws the `View` it hands out
 * and forwards taps. Everything is sized in pixels, not in the app's text classes: the app's
 * "large text" mode stretches those, and a reaction game whose button has been pushed off the
 * bottom of the screen by a bigger font is not one anybody can win. The button is pinned to the
 * bottom of the screen for the same reason — it is the one thing that must always be under a thumb.
 */

const INK = '#fbf6ff', MUTE = '#b9a8cf', PANEL2 = '#2e1a4a';
const RED = '#ff4d5e', ORANGE = '#ff9f1c', YELLOW = '#ffd93d', GREEN = '#3ddc84', PURPLE = '#9b5de5', YOU = '#4cc9f0';

const BEST_KEY = 'vm-skittles-best';
function loadBest(): number { try { return Math.max(0, Math.floor(Number(localStorage.getItem(BEST_KEY)) || 0)); } catch { return 0; } }
function saveBest(n: number): void { try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* private mode: the best lasts until the page closes */ } }

function browserEnv(): Env {
  return {
    rng: Math.random,
    clock: {
      now: () => performance.now(),
      after: (ms, fn) => { const h = window.setTimeout(fn, ms); return () => window.clearTimeout(h); },
    },
    loadBest,
    saveBest,
  };
}

/** The sounds are the app's own soft ones; none of them is the cue to react — that stays visual. */
function feel(e: GameEvent): void {
  switch (e) {
    case 'start':   SFX.click(); break;
    case 'won':     SFX.join(); haptic('success'); break;
    case 'grabbed': SFX.splat(); haptic('heavy'); break;
    case 'early':   SFX.error(); haptic('error'); break;
    case 'over':    SFX.gameOver(); break;
    default: break;
  }
}

const TONE: Record<Tone, { bg: string; ink: string; shadow: string }> = {
  '':   { bg: '#3a2552', ink: MUTE, shadow: '#24163a' },
  start: { bg: PURPLE, ink: '#fff', shadow: '#5b2ea6' },
  go:   { bg: GREEN, ink: '#06210f', shadow: '#1f8a50' },
  fake: { bg: ORANGE, ink: '#2a1300', shadow: '#a3600c' },
  bad:  { bg: RED, ink: '#2b0007', shadow: '#9e2433' },
  ok:   { bg: YOU, ink: '#04202b', shadow: '#2a7c96' },
};

const CSS = `
.sk-hop{animation:sk-hop .5s ease}
@keyframes sk-hop{30%{transform:translateY(-14px)}60%{transform:translateY(0)}}
.sk-slip{animation:sk-slip .25s ease forwards}
@keyframes sk-slip{from{transform:none}to{transform:translateY(9px) rotate(-6deg)}}
.sk-open{animation:sk-glow .6s infinite alternate}
@keyframes sk-glow{to{box-shadow:0 0 18px ${GREEN}}}
.sk-fig{height:clamp(80px,16vh,170px);height:clamp(80px,16dvh,170px);width:auto}
@media (max-height:700px){.sk-fig{height:clamp(60px,13vh,170px);height:clamp(60px,13dvh,170px)}.sk-head{display:none!important}.sk-bubble{min-height:40px!important;padding-top:6px!important;padding-bottom:6px!important}}
.sk-big{transition:transform .06s,background .1s}
.sk-big:active{transform:translateY(5px)!important;box-shadow:0 3px 0 var(--sh)!important}
.sk-big:focus-visible,.sk-btn:focus-visible{outline:3px solid ${YELLOW};outline-offset:3px}
@media (prefers-reduced-motion:reduce){.sk-hop,.sk-open{animation:none}.sk-slip{animation:none;transform:translateY(9px) rotate(-6deg)}}
`;

/** The one empty chair, and what is in it. */
function slotLook(state: SlotState): { bg: string; ink: string; border: string; scale: number } {
  switch (state) {
    case 'open': return { bg: 'transparent', ink: GREEN, border: `3px dashed ${GREEN}`, scale: 1 };
    case 'sk':   return { bg: `conic-gradient(${RED},${ORANGE},${YELLOW},${GREEN},${PURPLE},${RED})`, ink: '#1b0f2b', border: 'none', scale: 1.12 };
    case 'you':  return { bg: YOU, ink: '#1b0f2b', border: 'none', scale: 1.12 };
    default:     return { bg: '#4a3566', ink: MUTE, border: 'none', scale: 1 };
  }
}

function Seats({ v }: { v: View }) {
  const look = slotLook(v.slot.state);
  const avatar = (bg: string, ink: string, extra: CSSProperties = {}) => ({
    width: '100%', maxWidth: 40, aspectRatio: '1', borderRadius: '50%', display: 'grid', placeItems: 'center',
    fontWeight: 800, fontSize: 16, background: bg, color: ink, transition: 'transform .2s', ...extra,
  }) as CSSProperties;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8, background: PANEL2, borderRadius: 16, padding: 10 }}
      role="img" aria-label={`ლობი ${v.count}`}>
      {PEOPLE.map(([ch, c]) => (
        <div key={ch} style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
          <div style={avatar(c, '#1b0f2b')}>{ch}</div>
        </div>
      ))}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
        <div className={v.slot.state === 'open' ? 'sk-open' : undefined}
          style={avatar(look.bg, look.ink, { border: look.border, transform: `scale(${look.scale})`, fontSize: v.slot.label.length > 2 ? 12 : 16 })}>
          {v.slot.label}
        </div>
        <span style={{ fontSize: 11.5, color: MUTE, lineHeight: 1.2, whiteSpace: 'nowrap' }}>{v.slot.caption}</span>
      </div>
    </div>
  );
}

export function SkittlesGame({ onClose }: { onClose: () => void }) {
  useFullscreenOverlay();
  const [v, setV] = useState<View>(() => initialView(loadBest()));
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const engine = useRef<SkittlesEngine | null>(null);
  const fine = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches;

  useEffect(() => {
    const e = new SkittlesEngine(browserEnv(), setV, feel);
    engine.current = e;
    setV(e.view);
    // A game that cannot be seen is not played: nobody loses a life to a screen that is hidden.
    const onVis = () => (document.hidden ? e.suspend() : e.resume());
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); e.dispose(); engine.current = null; };
  }, []);

  // A keyboard plays too: Space is the button (the game-over screen has buttons of its own).
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code === 'Escape') { onClose(); return; }
      if (ev.code !== 'Space' || ev.repeat) return;
      const e = engine.current;
      // The end screen has buttons of its own; leave Space to them.
      if (!e || e.view.phase === 'over') return;
      ev.preventDefault();
      e.tap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tap = () => engine.current?.tap();
  const tone = TONE[v.button.tone];
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(v.score)); setCopied('yes'); }
    catch { setCopied('failed'); }
  };
  // Starting over clears the "copied" note along with the old result.
  const again = () => { setCopied('no'); tap(); };

  const idle = v.phase === 'idle';
  // XP: a game from the first tap to the third life; ten seats or more is the win.
  useSoloRun('skittles', !idle && v.phase !== 'over', v.phase === 'over' ? v.score >= 10 : null);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="დაასწარი სკიტლსებს"
      className="fixed inset-0 z-[730] flex flex-col select-none"
      style={{ background: 'radial-gradient(900px 480px at 80% -10%, #3b1d5e 0, transparent 60%), #170c26', color: INK }}>
      <style>{CSS}</style>

      {/* The candy stripe */}
      <div className="flex flex-shrink-0" style={{ height: 4 }} aria-hidden>
        {[RED, ORANGE, YELLOW, GREEN, PURPLE].map(c => <i key={c} style={{ flex: 1, background: c }} />)}
      </div>

      <div className="flex items-center gap-2.5 px-3 flex-shrink-0" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)', paddingBottom: 6 }}>
        <button onClick={onClose} aria-label="დახურვა" className="flex items-center justify-center flex-shrink-0 rounded-full"
          style={{ width: 44, height: 44, color: 'rgba(255,255,255,0.85)', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)' }}><Icon name="close" size={20} /></button>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 17, lineHeight: 1.2 }}>დაასწარი სკიტლსებს!</p>
          <p className="font-mono truncate" style={{ fontSize: 12, color: MUTE }}>ერთი ადგილი თავისუფლდება</p>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 520, minHeight: '100%', padding: '0 16px', gap: 10 }}>

            {/* Score, best, lives */}
            <div className="flex items-center justify-between" style={{ fontSize: 13, color: MUTE, fontWeight: 600 }}>
              <span>ქულა: <b style={{ color: INK, fontSize: 17 }}>{v.score}</b></span>
              <span>რეკორდი: <b style={{ color: INK, fontSize: 17 }}>{v.best}</b></span>
              <span aria-label={`სიცოცხლე: ${Math.max(v.lives, 0)}`} style={{ color: RED, fontSize: 19, letterSpacing: 2 }}>
                {'♥'.repeat(Math.max(v.lives, 0))}{'♡'.repeat(LIVES - Math.max(v.lives, 0))}
              </span>
            </div>

            {/* Him */}
            <div className="flex flex-col items-center justify-center" style={{ flex: '1 1 0', gap: 8 }}>
              <div className="sk-bubble relative flex-shrink-0 w-full text-center"
                style={{ background: INK, color: '#1b0f2b', borderRadius: 18, padding: '10px 14px', fontWeight: 600, fontSize: 14, lineHeight: 1.35, minHeight: 50, display: 'grid', placeItems: 'center' }}>
                {v.bubble}
                <span aria-hidden style={{ position: 'absolute', bottom: -9, left: '50%', marginLeft: -9, borderStyle: 'solid', borderWidth: '9px 9px 0', borderColor: `${INK} transparent transparent` }} />
              </div>
              <div className="w-full flex items-center justify-center">
                <SkittlesFigure mood={v.mood} tick={v.moodTick} className="sk-fig" />
              </div>
              <div className="flex-shrink-0 flex items-center gap-2">
                <span className="font-display font-black" style={{ fontSize: 17 }}>სკიტლსი</span>
                <span className="font-mono" style={{ fontSize: 12, color: MUTE }}>⚡ {v.speed} მწ</span>
              </div>
            </div>

            {/* The room */}
            <div className="flex-shrink-0 flex flex-col" style={{ gap: 8, paddingBottom: 4 }}>
              <div className="sk-head flex items-baseline justify-between gap-2">
                <h2 className="font-display font-extrabold truncate" style={{ fontSize: 15, margin: 0 }}>{v.sceneTitle}</h2>
                <span className="font-display font-black whitespace-nowrap" style={{ fontSize: 16, color: YELLOW }}>{v.count}</span>
              </div>
              <Seats v={v} />
              <div style={{ background: '#120a1c', borderRadius: 14, padding: '9px 12px', minHeight: 58, fontWeight: 600, fontSize: 14, lineHeight: 1.4, display: 'flex', alignItems: 'center' }}>
                {v.sceneText}
              </div>
              {/* Two lines kept free once the game is on: his longest line wraps, and the room must not jump when it does. */}
              <p aria-live="polite" className="text-center flex items-center justify-center" style={{ minHeight: idle ? 0 : 38, margin: 0, fontWeight: 800, fontSize: 13.5, lineHeight: 1.4, color: YELLOW }}>{v.result}</p>
            </div>
          </div>
        </div>

        {/* The button: always under the thumb. */}
        <div className="flex-shrink-0 mx-auto w-full" style={{ maxWidth: 520, padding: '6px 16px', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)' }}>
          <button className="sk-big w-full font-display" autoFocus
            onPointerDown={e => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); tap(); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); tap(); } }}
            style={{
              '--sh': tone.shadow, height: 'clamp(84px, 13vh, 116px)', border: 0, borderRadius: 22, fontWeight: 900,
              fontSize: 'clamp(22px, 6.4vw, 30px)', background: tone.bg, color: tone.ink, boxShadow: `0 8px 0 ${tone.shadow}`,
              touchAction: 'manipulation', userSelect: 'none', cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
            } as CSSProperties}>
            {v.button.text}
          </button>
          <p className="text-center" style={{ fontSize: 12, lineHeight: 1.4, color: MUTE, margin: '8px 0 0' }}>
            {idle
              ? <>დააჭირე მხოლოდ მაშინ, როცა ღილაკი გამწვანდება. ნაადრევი დაჭერა = ♥ მინუს. ნარინჯისფერი ტყუილია.{fine ? ' კლავიატურაზე — Space.' : ''}</>
              : <>ნარინჯისფერი ტყუილია · ნაადრევი დაჭერა = ♥ მინუს</>}
          </p>
        </div>

        {v.over && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center"
            style={{ background: 'rgba(23,12,38,0.96)', padding: 24, gap: 12 }}>
            <h2 className="font-display font-black" style={{ margin: 0, fontSize: 'clamp(26px, 8vw, 40px)', lineHeight: 1.1 }}>{v.over.title}</h2>
            <div className="font-display font-extrabold" style={{ fontSize: 19, color: YELLOW }}>{v.over.rank}</div>
            <p style={{ margin: 0, color: MUTE, maxWidth: '34ch', fontSize: 15, lineHeight: 1.45 }}>
              {copied === 'failed' ? shareText(v.score) : v.over.text}
            </p>
            <div className="flex flex-wrap justify-center" style={{ gap: 10, marginTop: 4 }}>
              <button className="sk-btn font-display" onClick={again}
                style={{ minHeight: 48, padding: '0 24px', borderRadius: 14, border: 0, fontWeight: 800, fontSize: 16, background: GREEN, color: '#06210f' }}>თავიდან</button>
              <button className="sk-btn font-display" onClick={copy}
                style={{ minHeight: 48, padding: '0 22px', borderRadius: 14, border: 0, fontWeight: 800, fontSize: 15, background: '#3a2552', color: INK }}>
                {copied === 'yes' ? 'დაკოპირდა' : 'ტექსტის კოპირება'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
