import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BottomSheet } from '@/components/ui/kit/Overlay';
import { Icon } from '@/components/ui/kit/icons';
import { useChatFloat } from './chatFloat';

/**
 * 💬 The chat of a game, the same everywhere: a button with how many are unread, a drawer that slides up with the
 * whole history of the room, and — while it is closed — the new lines floating for a few seconds (switchable off).
 */
export interface DrawerLine {
  key: string | number; name: ReactNode; text: string;
  mine?: boolean; color?: string; tag?: ReactNode; action?: ReactNode;
}

/** Lines that came since the drawer was last open (one's own are not counted). */
export function useUnread(lines: DrawerLine[], open: boolean): number {
  const [seen, setSeen] = useState<string | number | null>(null);
  const last = lines.length ? lines[lines.length - 1].key : null;
  useEffect(() => { if (open) setSeen(last); }, [open, last]);
  if (open) return 0;
  const from = seen === null ? -1 : lines.findIndex(l => l.key === seen);
  return lines.slice(from + 1).filter(l => !l.mine).length;
}

export function ChatBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return <span data-testid="chat-unread" className="absolute min-w-[17px] h-[17px] px-1 rounded-full font-mono text-[10px] text-white flex items-center justify-center pointer-events-none" style={{ top: -4, right: -4, background: '#ff5d6c', border: '1.5px solid #0a0a18' }}>{n > 9 ? '9+' : n}</span>;
}

/** The new lines over a game while the drawer is closed. Never takes a tap; gone after ten seconds. */
export function ChatFloat({ lines, open, style }: { lines: DrawerLine[]; open: boolean; style: CSSProperties }) {
  const on = useChatFloat(s => s.on);
  const born = useRef<Map<string | number, number> | null>(null);
  const [, tick] = useState(0);
  const now = Date.now();
  // What was there when we came does not float; only what arrives afterwards.
  if (born.current === null) born.current = new Map(lines.map(l => [l.key, 0]));
  for (const l of lines) if (!born.current.has(l.key)) born.current.set(l.key, now);
  const recent = lines.filter(l => now - (born.current!.get(l.key) ?? 0) < 10000).slice(-3);
  useEffect(() => {
    if (!recent.length) return;
    const t = window.setTimeout(() => tick(n => n + 1), 1000);
    return () => window.clearTimeout(t);
  });
  if (!on || open || !recent.length) return null;
  return (
    <div className="fixed pointer-events-none flex flex-col items-start" style={{ gap: 4, zIndex: 745, ...style }} data-testid="chat-float">
      {recent.map(l => (
        <div key={l.key} className="flex items-baseline" style={{ gap: 6, maxWidth: '100%', padding: '4px 10px', borderRadius: 14, fontSize: 12.5, background: 'rgba(14,12,26,0.96)', border: '1px solid rgba(165,139,255,.45)' }}>
          <span className="font-display font-bold flex-shrink-0 text-white/90">{l.name}:</span>
          <span className="font-mono text-white" style={{ wordBreak: 'break-word', minWidth: 0 }}>{l.text}</span>
        </div>
      ))}
    </div>
  );
}

interface DrawerProps {
  open: boolean; onClose: () => void; lines: DrawerLine[];
  /** Null / nothing when it went; else why it did not (shown above the input). */
  onSend: (text: string) => Promise<string | null | void> | void;
  /** Set for somebody who only reads: shown instead of the input. */
  readOnlyNote?: string;
  placeholder?: string; accent?: string; title?: string; emptyText?: string;
  /** A row above the input (voice controls, quick reactions). */
  extra?: ReactNode; maxLength?: number;
}

export function ChatDrawer({ open, onClose, lines, onSend, readOnlyNote, placeholder, accent = '#a855f7', title = 'ჩატი', emptyText = 'ჯერ არაფერია', extra, maxLength = 200 }: DrawerProps) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const float = useChatFloat();
  const end = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const last = lines.length ? lines[lines.length - 1].key : null;
  const body = () => end.current?.closest('.vmk-ovbody') as HTMLElement | null;
  useLayoutEffect(() => {
    if (!open) { atBottom.current = true; return; }
    const b = body();
    if (!b) return;
    const toEnd = () => { if (atBottom.current) b.scrollTop = b.scrollHeight; };
    const onScroll = () => { atBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 40; };
    toEnd();
    b.addEventListener('scroll', onScroll);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(toEnd) : null; // the keyboard shrinks it
    ro?.observe(b);
    return () => { b.removeEventListener('scroll', onScroll); ro?.disconnect(); };
  }, [open, last]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText(''); setNote(null);
    atBottom.current = true;
    const bad = await onSend(t);
    if (bad) { setNote(bad); setText(cur => cur || t); window.setTimeout(() => setNote(null), 3000); }
  };

  return (
    <BottomSheet open={open} onClose={onClose} accent={accent} title={title} size="chat" testId="chat-drawer"
      footer={<div style={{ width: '100%', minWidth: 0 }}>
        {extra}
        {note && <p role="alert" data-testid="chat-error" className="font-mono text-[12px] text-center" style={{ color: '#ff8a94', margin: '0 0 6px' }}>{note}</p>}
        {readOnlyNote ? <p className="font-mono text-[13px] text-white/65 text-center" style={{ margin: 0 }}>{readOnlyNote}</p> : (
          <div className="flex items-center" style={{ gap: 8 }}>
            <input value={text} onChange={e => setText(e.target.value.slice(0, maxLength))} onKeyDown={e => { if (e.key === 'Enter') void send(); }} enterKeyHint="send" maxLength={maxLength}
              placeholder={placeholder ?? 'დაწერე ჩატში…'} data-testid="tchat-input"
              style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, padding: '0 16px', fontSize: 16, color: '#fff', background: 'rgba(255,255,255,.06)', border: `1.5px solid ${accent}80`, outline: 'none' }} />
            <button type="button" onPointerDown={e => e.preventDefault()} onClick={() => { void send(); }} disabled={!text.trim()} data-testid="tchat-send" aria-label="გაგზავნა" className="flex items-center justify-center text-white"
              style={{ width: 44, height: 44, borderRadius: 22, background: accent, opacity: text.trim() ? 1 : 0.4, flexShrink: 0 }}><Icon name="send" size={20} /></button>
          </div>
        )}
      </div>}>
      <button type="button" role="switch" aria-checked={float.on} onClick={() => float.set(!float.on)} data-testid="chat-float-switch"
        className="flex items-center justify-between" style={{ position: 'sticky', top: -4, zIndex: 1, width: '100%', minHeight: 44, gap: 10, background: 'var(--ui-panel)', borderBottom: '1px solid rgba(255,255,255,.08)' }}>
        <span className="font-mono text-[13px] text-white/75">ამომხტარი მესიჯები</span>
        <span aria-hidden style={{ width: 40, height: 24, borderRadius: 12, flexShrink: 0, position: 'relative', background: float.on ? accent : 'rgba(255,255,255,.18)', transition: 'background .2s' }}>
          <span style={{ position: 'absolute', top: 3, left: float.on ? 19 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left .2s' }} />
        </span>
      </button>
      {lines.length === 0 && <p className="font-mono text-[13px] text-white/55 text-center" style={{ padding: '24px 0' }}>{emptyText}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 8 }}>
        {lines.map(l => (
          <div key={l.key} data-testid="chat-line" style={{ alignSelf: l.mine ? 'flex-end' : 'flex-start', maxWidth: '88%', minWidth: 0, padding: '6px 11px', borderRadius: 14, background: l.mine ? `${accent}30` : 'rgba(255,255,255,.06)' }}>
            <div className="flex items-center font-display font-bold" style={{ gap: 6, fontSize: 12, color: l.color ?? accent }}>{l.tag}{l.name}{l.action}</div>
            <div className="text-white/90" style={{ fontSize: 14, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{l.text}</div>
          </div>
        ))}
      </div>
      <div ref={end} />
    </BottomSheet>
  );
}

/** The drawer and the floating lines together, for a game with its own chat. The button (with its badge) is the game's. */
export function GameChat({ floatStyle, ...p }: DrawerProps & { floatStyle?: CSSProperties }) {
  return (<>
    <ChatFloat lines={p.lines} open={p.open} style={{ left: 10, right: 10, top: 'calc(env(safe-area-inset-top, 0px) + 64px)', ...floatStyle }} />
    <ChatDrawer {...p} />
  </>);
}
