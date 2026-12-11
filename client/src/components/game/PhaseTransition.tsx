import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phase } from '@/types/index';
import { isMafiaHalloween } from '@/lib/halloween';
import { useT } from '@/store/langStore';

interface Props {
  phase: Phase | null;
  onDone: () => void;
  /** Halloween: the werewolf's night gets its own entrance. */
  fullMoon?: boolean;
  /** Host turned the common debate off: the day opens with the speech circle. */
  skipDebate?: boolean;
  /** Name of whoever speaks first when skipDebate is on. */
  firstSpeaker?: string | null;
}

interface PhaseConfig {
  icon: string;
  label: string;
  sub?: string;
  color: string;
  /** Georgian runs far wider than Latin caps: less tracking, sized to the screen. */
  tight?: boolean;
  /** Light phases (dawn) rise from the bottom; dark ones fall from the top. */
  rise?: boolean;
}

type Fx = Record<string, string>;

function buildConfig(phase: Phase, fx: Fx, skipDebate: boolean, firstSpeaker?: string | null): PhaseConfig | null {
  switch (phase) {
    case 'night':       return { icon: '🌙', label: fx.night!,  sub: fx.nightSub,  color: '#9b6bff', tight: true };
    case 'day':         return { icon: '☀️', label: fx.day!,    sub: fx.daySub,    color: '#35e0ff', tight: true, rise: true };
    case 'speech':
      return skipDebate
        ? { icon: '🎤', label: fx.circle!, sub: firstSpeaker ? `${fx.circleFirst} ${firstSpeaker}` : fx.speechSub, color: '#2dffa0', tight: true, rise: true }
        : { icon: '🎤', label: fx.speech!, sub: fx.speechSub, color: '#2dffa0', tight: true, rise: true };
    case 'voting':      return { icon: '⚖️', label: fx.voting!, sub: fx.votingSub, color: '#ff4d6d', tight: true };
    case 'role_reveal': return { icon: '🃏', label: fx.roles!,  sub: fx.rolesSub,  color: '#b27bff', tight: true };
    default:            return null;
  }
}

/** Halloween's night and dawn, in season (lib/halloween). */
const HALLOWEEN_CONFIG: Partial<Record<Phase, PhaseConfig>> = {
  night: { icon: '🦇', label: 'ჰელოუინის ღამე', color: '#ff6a1f', tight: true },
  day:   { icon: '🎃', label: 'გათენდა', color: '#ffb066', tight: true },
};

const FULL_MOON: PhaseConfig = { icon: '🐺', label: 'სავსე მთვარე', color: '#ffd27a', tight: true };

export function PhaseTransition({ phase, onDone, fullMoon, skipDebate = false, firstSpeaker }: Props) {
  const t = useT();
  const fx = (t.game as unknown as { phaseFx: Fx }).phaseFx;
  useEffect(() => {
    if (!phase) return;
    // total visible time: 0.3s in + 1.5s hold + 0.4s out
    const timer = setTimeout(onDone, 2200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const halloween = isMafiaHalloween()
    ? (phase === 'night' && fullMoon ? FULL_MOON : phase ? HALLOWEEN_CONFIG[phase] : undefined)
    : undefined;
  const base = phase ? buildConfig(phase, fx, skipDebate, firstSpeaker) : null;
  const config = phase ? (halloween ? { ...halloween, sub: base?.sub } : base) : null;

  const sparks = Array.from({ length: 14 }, (_, k) => k);
  return (
    <AnimatePresence>
      {phase && config && (
        <motion.div
          key={phase}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-hidden"
          style={{ backgroundColor: 'rgba(0,0,8,0.98)' }}
        >
          {/* Colour wash that sweeps the way the light moves: up for morning, down for night */}
          <motion.div
            initial={{ y: config.rise ? '40%' : '-40%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
            style={{
              position: 'absolute', inset: 0, pointerEvents: 'none',
              background: `radial-gradient(ellipse at 50% ${config.rise ? '70%' : '30%'}, ${config.color}30 0%, transparent 62%)`,
            }}
          />
          {/* Slow turning rays */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 24, ease: 'linear' }}
            style={{
              position: 'absolute', width: '140vmax', height: '140vmax', pointerEvents: 'none', opacity: 0.16,
              background: `repeating-conic-gradient(from 0deg, ${config.color}55 0deg 6deg, transparent 6deg 24deg)`,
              WebkitMaskImage: 'radial-gradient(circle, #000 0%, transparent 55%)',
              maskImage: 'radial-gradient(circle, #000 0%, transparent 55%)',
            }}
          />
          {/* Sparks drifting toward the light */}
          {sparks.map(k => (
            <motion.span
              key={k}
              initial={{ opacity: 0, y: config.rise ? 40 : -40 }}
              animate={{ opacity: [0, 0.9, 0], y: config.rise ? -140 : 140 }}
              transition={{ duration: 1.6 + (k % 4) * 0.25, delay: 0.1 + (k % 7) * 0.12, ease: 'easeOut' }}
              style={{
                position: 'absolute', left: `${6 + (k * 6.7) % 88}%`, top: `${30 + (k * 13) % 40}%`,
                width: 4 + (k % 3) * 2, height: 4 + (k % 3) * 2, borderRadius: 9999,
                background: config.color, boxShadow: `0 0 12px ${config.color}`, pointerEvents: 'none',
              }}
            />
          ))}

          <div className="relative flex flex-col items-center gap-5 px-4">
            <div className="relative flex items-center justify-center">
              <motion.div
                animate={{ scale: [1, 1.7, 1], opacity: [0.3, 0.65, 0.3] }}
                transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
                className="absolute rounded-full"
                style={{ width: '8rem', height: '8rem', background: `radial-gradient(circle, ${config.color}60, transparent 70%)`, filter: 'blur(12px)' }}
              />
              <motion.div
                initial={{ scale: 0.3, rotate: config.rise ? 40 : -40, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 160, damping: 13 }}
                className="relative z-10 text-[6rem] leading-none select-none"
                style={{ filter: `drop-shadow(0 0 24px ${config.color})` }}
              >
                {config.icon}
              </motion.div>
            </div>

            <motion.p
              initial={{ opacity: 0, y: 14, letterSpacing: '0.02em' }}
              animate={{ opacity: 1, y: 0, letterSpacing: '0.06em' }}
              transition={{ delay: 0.2, duration: 0.5, ease: 'easeOut' }}
              className="font-display font-bold text-center"
              style={{
                fontSize: 'clamp(26px, 8vw, 44px)',
                color: config.color,
                textShadow: `0 0 20px ${config.color}, 0 0 40px ${config.color}80`,
              }}
            >
              {config.label}
            </motion.p>

            {config.sub && (
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 0.8, y: 0 }}
                transition={{ delay: 0.5, duration: 0.5 }}
                className="font-mono text-center text-white/80"
                style={{ fontSize: 'clamp(13px, 3.6vw, 17px)', maxWidth: '24rem' }}
              >
                {config.sub}
              </motion.p>
            )}

            {/* How long is left of the pause */}
            <div className="mt-2 h-[3px] w-40 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.9, ease: 'linear' }}
                style={{ height: '100%', background: config.color, boxShadow: `0 0 10px ${config.color}` }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
