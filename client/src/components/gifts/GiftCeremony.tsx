import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fx } from '@/lib/gameFx';
import { useGiftStore } from '@/store/giftStore';
import { giftDate, isAnonymousToOthers, senderLabel } from '@/lib/giftLogic';
import type { UserGift } from '@/types/index';
import { GiftArt, GiftBox, MiniAvatar } from './GiftArt';
import { prefersReducedMotion, themeOf } from './giftTheme';

type Stage = 'closed' | 'shake' | 'opening' | 'revealed';

interface Particle { dx: number; dy: number; rot: number; size: number; delay: number; dur: number; color: string; shape: 'dot' | 'bar' | 'diamond' }

/** Deterministic scatter for one gift (so a re-render does not re-roll the confetti). */
function makeParticles(seed: number, colors: string[], n: number): Particle[] {
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const dist = 70 + rnd() * 110;
    return {
      dx: Math.round(Math.cos(a) * dist), dy: Math.round(Math.sin(a) * dist * 0.9 - 40),
      rot: Math.round((rnd() - 0.5) * 540), size: 5 + Math.round(rnd() * 6),
      delay: Math.round(rnd() * 120) / 1000, dur: 0.9 + rnd() * 0.7,
      color: colors[i % colors.length], shape: (['dot', 'bar', 'diamond'] as const)[i % 3],
    };
  });
}

/**
 * The opening: a sealed box (ribbon, glow) → tap → it rattles, the lid pops, light and confetti burst, the gift
 * rises and settles with its name, who it is from and their message. A queue plays one box after another.
 * Transforms and opacity only; with "reduce motion" the box simply gives way to the gift.
 */
export function GiftCeremony() {
  const queue = useGiftStore(s => s.ceremony);
  const end = useGiftStore(s => s.endCeremony);
  if (!queue || queue.length === 0) return null;
  return createPortal(<Stage queue={queue} onEnd={end} />, document.body);
}

function Stage({ queue, onEnd }: { queue: UserGift[]; onEnd: () => void }) {
  const reduced = useMemo(prefersReducedMotion, []);
  const [i, setI] = useState(0);
  const [stage, setStage] = useState<Stage>('closed');
  const timers = useRef<number[]>([]);
  const gift = queue[i];
  const th = themeOf(gift.giftRarity);
  const last = i >= queue.length - 1;

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  useEffect(() => { setStage('closed'); }, [i]);

  const n = (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4) ? 16 : 28;
  const particles = useMemo(() => makeParticles(gift.createdAt % 1000 + i * 7, th.confetti, n), [gift.id, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const openIt = () => {
    if (stage !== 'closed') return;
    if (reduced) { fx.giftReveal(); setStage('revealed'); return; }
    setStage('shake'); fx.giftShake();
    later(() => { setStage('opening'); fx.giftPop(); }, 620);
    later(() => { fx.giftReveal(); }, 1250);
    later(() => setStage('revealed'), 2100);
  };
  const next = () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    if (last) onEnd(); else setI(x => x + 1);
  };
  const skip = () => { timers.current.forEach(clearTimeout); timers.current = []; onEnd(); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') skip(); if (e.key === 'Enter' || e.key === ' ') { if (stage === 'closed') openIt(); else if (stage === 'revealed') next(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const burst = stage === 'opening' || stage === 'revealed';
  const S = 'min(74vw, 290px)';
  const anonNote = isAnonymousToOthers(gift);

  return (
    <div role="dialog" aria-modal="true" aria-label="საჩუქრის გახსნა" data-testid="gift-ceremony"
      className="fixed inset-0 z-[5200] flex flex-col items-center justify-center px-4"
      style={{
        background: `radial-gradient(ellipse at 50% 38%, ${th.soft.replace(/0\.1\d?\)/, '0.30)')} 0%, rgba(6,3,16,0.96) 58%), #06030f`,
        paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
        animation: 'gc-fade .3s ease both',
      }}>
      {queue.length > 1 && (
        <p className="absolute font-mono text-[12px] tracking-widest text-white/50" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}>
          {i + 1} / {queue.length}
        </p>
      )}

      {/* the stage: a square the box, the light and the gift share */}
      <div className="relative" style={{ width: S, height: S }} onClick={openIt}>
        {stage === 'closed' || stage === 'shake' ? (
          <div className="absolute left-1/2 bottom-[6%]" style={{ transform: 'translateX(-50%)', cursor: stage === 'closed' ? 'pointer' : 'default' }}>
            <GiftBox rarity={gift.giftRarity} size={Math.round(Math.min(window.innerWidth * 0.74, 290) * 0.62)} idle={stage === 'closed'} shaking={stage === 'shake'} halo />
          </div>
        ) : (
          <>
            <div className="absolute left-1/2 bottom-[6%]" style={{ transform: 'translateX(-50%)', opacity: stage === 'revealed' ? 0 : 1, transition: 'opacity .5s ease' }}>
              <GiftBox rarity={gift.giftRarity} size={Math.round(Math.min(window.innerWidth * 0.74, 290) * 0.62)} open />
            </div>
            {burst && !reduced && (
              <>
                <div className="gc-burst" style={{ background: `radial-gradient(circle, #fff 0%, ${th.main} 32%, transparent 70%)`, top: '58%' }} />
                <div className="gc-rays" style={{ top: '52%', background: `repeating-conic-gradient(from 0deg, ${th.main} 0deg 7deg, transparent 7deg 24deg)` }} />
                {particles.map((p, k) => (
                  <span key={k} className="gc-part" style={{
                    top: '56%', width: p.shape === 'bar' ? p.size * 1.8 : p.size, height: p.size, background: p.color,
                    borderRadius: p.shape === 'dot' ? '50%' : p.shape === 'diamond' ? 1 : 2,
                    rotate: p.shape === 'diamond' ? '45deg' : undefined,
                    ['--dx' as any]: `${p.dx}px`, ['--dy' as any]: `${p.dy}px`, ['--rot' as any]: `${p.rot}deg`,
                    ['--dur' as any]: `${p.dur}s`, ['--delay' as any]: `${p.delay}s`,
                    boxShadow: `0 0 6px ${p.color}`,
                  }} />
                ))}
              </>
            )}
            <div className="gc-gift-glow" style={{ top: '38%', width: '78%', height: '78%', background: `radial-gradient(circle, ${th.glow} 0%, transparent 66%)`, opacity: 0, animation: stage === 'revealed' ? 'gc-gift-glow 2.4s ease-in-out infinite' : 'none' }} />
            <div className="gc-gift" style={{ top: '58%' }}>
              <GiftArt gift={gift} size={Math.round(Math.min(window.innerWidth * 0.74, 290) * 0.46)} />
            </div>
          </>
        )}
      </div>

      {/* text under the stage */}
      <div className="w-full max-w-[340px] text-center" style={{ minHeight: 170 }}>
        {stage === 'closed' && (
          <div className="pt-3">
            <p className="font-display font-bold text-white text-lg">გაქვს საჩუქარი 🎁</p>
            <p className="font-mono text-[12px] text-white/50 mt-1">{anonNote ? 'ანონიმურად გამოგიგზავნეს' : `${senderLabel(gift)}-გან`}</p>
            <button onClick={openIt} data-testid="gift-ceremony-open"
              className="mt-4 px-8 h-12 rounded-2xl font-display font-bold text-[15px] text-white active:scale-95 transition-transform gc-hint"
              style={{ background: `linear-gradient(135deg, ${th.box[0]}, ${th.box[1]})`, border: `1px solid ${th.border}`, boxShadow: `0 6px 28px ${th.glow}` }}>
              შეეხე გასახსნელად
            </button>
          </div>
        )}
        {stage === 'shake' && <p className="font-display font-bold text-white/80 text-base pt-6 gc-hint">…</p>}
        {stage === 'opening' && <div style={{ height: 120 }} />}
        {stage === 'revealed' && (
          <div className="pt-2" data-testid="gift-ceremony-revealed">
            <p className="gc-in font-display font-bold text-white text-[22px] leading-tight" style={{ ['--delay' as any]: '0s', textShadow: `0 0 22px ${th.glow}` }}>
              {gift.giftName}
            </p>
            <p className="gc-in font-mono text-[11px] uppercase tracking-[0.18em] mt-1" style={{ ['--delay' as any]: '.08s', color: th.main }}>
              {'★'.repeat(Math.max(1, gift.giftStars))}<span className="opacity-25">{'★'.repeat(Math.max(0, 5 - gift.giftStars))}</span> · {th.label}
            </p>
            <div className="gc-in flex items-center justify-center gap-2 mt-3" style={{ ['--delay' as any]: '.18s' }}>
              <span className="font-mono text-[12px] text-white/45">ვისგან:</span>
              <MiniAvatar pid={gift.senderId} avatar={gift.senderAvatar} avatarUrl={gift.senderAvatarUrl} size={24} />
              <span className="font-display font-bold text-white text-[14px] truncate max-w-[170px]">{senderLabel(gift)}</span>
            </div>
            {anonNote && <p className="gc-in font-mono text-[11px] text-white/40 mt-1" style={{ ['--delay' as any]: '.22s' }}>🕶 სხვებისთვის ანონიმურია</p>}
            {gift.message && (
              <p className="gc-in mt-3 mx-auto px-4 py-2 rounded-2xl text-[14px] text-white/90 leading-snug break-words" style={{ ['--delay' as any]: '.3s', maxWidth: 300, background: th.soft, border: `1px solid ${th.border}` }}>
                „{gift.message}“
              </p>
            )}
            <p className="gc-in font-mono text-[11px] text-white/30 mt-2" style={{ ['--delay' as any]: '.36s' }}>{giftDate(gift.createdAt)}</p>
            <div className="gc-in flex items-center justify-center gap-2 mt-4" style={{ ['--delay' as any]: '.42s' }}>
              <button onClick={next} data-testid="gift-ceremony-next"
                className="px-7 h-11 rounded-2xl font-display font-bold text-[14px] text-white active:scale-95 transition-transform"
                style={{ background: `linear-gradient(135deg, ${th.box[0]}, ${th.box[1]})`, border: `1px solid ${th.border}` }}>
                {last ? 'მშვენიერია ✨' : 'შემდეგი ▸'}
              </button>
              {!last && (
                <button onClick={skip} className="px-4 h-11 rounded-2xl font-mono text-[12px] text-white/50 active:scale-95" style={{ border: '1px solid rgba(255,255,255,0.12)' }}>
                  გამოტოვება
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {stage === 'closed' && (
        <button onClick={skip} className="absolute font-mono text-[12px] text-white/35 px-3 py-2" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 8px)', right: 8 }} aria-label="დახურვა">✕</button>
      )}
    </div>
  );
}
