/**
 * "Tap to switch the microphone on" — shown when the microphone SHOULD be on (the player's turn began, or he has just joined) but the phone would not open it
 * without a tap (iPhones, after a reload or while the game had the line locked). Without it the speaker talked to nobody for his whole turn and saw nothing.
 *
 *  - MicTapButton: the big pulsing button itself (the voice bar shows it; tapping is a gesture: setLiveKitMic(true));
 *  - GlobalMicTapPrompt: mounted once in App.tsx, for every game that has its own little mic strip (Bunker, Azazel, Gossip Village…) — it hides itself
 *    while a voice bar is on screen, which shows the same button, so there is never a second one. See lib/micTurn.ts.
 */
import { useSilenced } from '@/store/ownerStore';
import { useEffect, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { getLiveKitState, subscribeLiveKit, setLiveKitMic } from '@/services/livekitVoice';

export const MIC_TAP_TURN = '🎙 შენი ჯერია — დააჭირე მიკროფონის ჩასართავად';
export const MIC_TAP_JOIN = '🎙 დააჭირე მიკროფონის ჩასართავად';

export function MicTapButton({ why, onTap, style }: { why: 'turn' | 'join' | null; onTap?: () => void; style?: React.CSSProperties }) {
  if (useSilenced()) return null;
  return (
    <motion.button
      type="button"
      data-testid="mic-tap"
      data-why={why ?? ''}
      onClick={() => { void setLiveKitMic(true); onTap?.(); }}
      animate={{ scale: [1, 1.05, 1], boxShadow: ['0 0 0 0 rgba(255,200,0,0.55)', '0 0 0 14px rgba(255,200,0,0)', '0 0 0 0 rgba(255,200,0,0)'] }}
      transition={{ duration: 1.3, repeat: Infinity, ease: 'easeOut' }}
      style={{
        fontFamily: 'inherit', fontSize: 15, fontWeight: 800, lineHeight: 1.25, padding: '14px 18px', minHeight: 52, borderRadius: 16, cursor: 'pointer',
        border: '2px solid #ffc800', background: 'rgba(255,200,0,0.22)', color: '#fff', textAlign: 'center', width: '100%',
        ...style,
      }}
    >
      {why === 'turn' ? MIC_TAP_TURN : MIC_TAP_JOIN}
    </motion.button>
  );
}

// ── is a voice bar on screen? (it shows this button itself) ──
const bars = new Set<symbol>();
const barSubs = new Set<() => void>();
const tell = () => barSubs.forEach(f => f());
/** Called by a mounted voice bar; the returned function takes it away again. */
export function registerVoiceBar(): () => void {
  const k = Symbol('bar'); bars.add(k); tell();
  return () => { bars.delete(k); tell(); };
}
export function useRegisterVoiceBar(): void { useEffect(() => registerVoiceBar(), []); }
const subscribeBars = (f: () => void) => { barSubs.add(f); return () => { barSubs.delete(f); }; };

/** 'turn' | 'join' while the microphone waits for a tap and the line is up for a speaker, else ''. */
const snapshot = (): string => {
  const s = getLiveKitState();
  return s.micNeedsTap && s.status === 'connected' && !s.dead && !s.forceMuted ? (s.micTapWhy ?? 'join') : '';
};
const subscribeVoice = (f: () => void) => subscribeLiveKit(() => f());

export function GlobalMicTapPrompt() {
  const why = useSyncExternalStore(subscribeVoice, snapshot, () => '');
  const barShown = useSyncExternalStore(subscribeBars, () => bars.size > 0, () => false);
  if (!why || barShown) return null;
  return (
    <div data-testid="mic-tap-global" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)', zIndex: 9000, maxWidth: 420, margin: '0 auto', pointerEvents: 'auto' }}>
      <MicTapButton why={why as 'turn' | 'join'} />
    </div>
  );
}
