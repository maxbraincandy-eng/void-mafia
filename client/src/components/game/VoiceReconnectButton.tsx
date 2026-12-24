import '@/styles/kit.css';
import { useEffect, useRef, useState } from 'react';

/**
 * 🔄 "reset the voice connection": leaves the voice room and joins it again from scratch (keeps the player's lock / listen-only state;
 * see retryLiveKitVoice). Always there next to the microphone: a player whose voice froze, or who cannot hear somebody, does not have to
 * wait for the automatic repair. A tap is also a gesture, so a phone that would not open the microphone by itself opens it now.
 * Pressed once it stays disabled for a few seconds, so a nervous double tap cannot tear the line down twice.
 */
export function VoiceReconnectButton({ retry, compact = false, slim = false, testId = 'voice-reconnect' }: { retry?: () => void; compact?: boolean; /** the slim voice bar: still with its word; a very narrow phone drops the arrow, not the word */ slim?: boolean; testId?: string }) {
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!retry) return null;
  const go = () => {
    if (busy) return;
    setBusy(true);
    timer.current = setTimeout(() => setBusy(false), 6000);
    try { retry(); } catch { /* the bar shows the state */ }
  };
  return (
    <button
      type="button" onClick={go} disabled={busy} data-testid={testId} aria-label="ხმის თავიდან დაკავშირება" title="ხმის თავიდან დაკავშირება"
      className={`vmk-hit font-mono active:scale-95 transition-transform${slim ? ' px-1.5 py-0 min-[360px]:px-2' : ''}`}
      style={{
        minHeight: slim ? 36 : 40, minWidth: compact ? 40 : 0, padding: slim ? undefined : compact ? '0 8px' : '0 10px', borderRadius: slim ? 10 : 12, fontSize: compact ? 15 : slim ? 12 : 12.5,
        color: busy ? 'rgba(255,255,255,.45)' : '#9cc9ff', border: '1px solid rgba(120,180,255,.4)', background: busy ? 'rgba(255,255,255,.04)' : 'rgba(77,159,255,.14)',
        whiteSpace: 'nowrap', flexShrink: 0,
      }}
    >
      <span className={slim ? 'hidden min-[360px]:inline min-[360px]:mr-1' : compact ? '' : 'mr-[5px]'}>{busy ? '⏳' : '🔄'}</span>{compact ? '' : <span>{busy ? 'ბრუნდება…' : 'ხელახლა'}</span>}
    </button>
  );
}
