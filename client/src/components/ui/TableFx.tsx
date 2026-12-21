import { useEffect, useRef, useState } from 'react';
import { socket } from '@/lib/socket';
import { emitWithAck } from '@/lib/socket';
import { TableName } from '@/components/ui/tableUi';
import { useFxSettings } from '@/store/fxSettings';

/** 😊 Reactions at a table: a row of six to send, and the layer where they float for everybody. */
export const REACTIONS = ['👏', '🔥', '😮', '😂', '❤️', '🎉'] as const;
interface Float { k: number; u: string; e: string; name: string; x: number }
let seq = 0;

/** The floating emoji: no layout, no touches, below the modals. */
export function ReactionLayer({ prefix, matchId }: { prefix: string; matchId: string }) {
  const [items, setItems] = useState<Float[]>([]);
  useEffect(() => {
    const h = (d: { id?: string; u?: string; e?: string; name?: string }) => {
      if (d?.id !== matchId || !d.e) return;
      const f: Float = { k: ++seq, u: String(d.u ?? ''), e: d.e, name: String(d.name ?? ''), x: 12 + Math.random() * 70 };
      setItems(s => [...s.slice(-11), f]);
      window.setTimeout(() => setItems(s => s.filter(i => i.k !== f.k)), 2600);
    };
    (socket as any).on(`${prefix}:reaction`, h);
    return () => { (socket as any).off(`${prefix}:reaction`, h); };
  }, [prefix, matchId]);
  if (!items.length) return null;
  return (
    <div className="fixed inset-0 overflow-hidden" style={{ pointerEvents: 'none', zIndex: 740 }} aria-hidden data-testid="reaction-layer">
      <style>{'@keyframes rxUp{0%{transform:translateY(0) scale(.6);opacity:0}12%{opacity:1;transform:translateY(-30px) scale(1.15)}100%{transform:translateY(-52vh) scale(1);opacity:0}}'}</style>
      {items.map(i => (
        <div key={i.k} className="absolute flex flex-col items-center" style={{ left: `${i.x}%`, bottom: 90, animation: 'rxUp 2.5s ease-out forwards' }} data-testid="reaction-float">
          <span style={{ fontSize: 34, lineHeight: 1 }}>{i.e}</span>
          <span className="font-mono text-white" style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 9, background: 'rgba(14,12,26,.8)', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><TableName userId={i.u} name={i.name} /></span>
        </div>
      ))}
    </div>
  );
}

/** 😊 A small button; opens a row of six emojis above itself. Hidden (unseen) watchers get a refusal from the server and nothing floats. */
export function ReactionButton({ prefix, matchId, accent, dir = 'up', size = 40, top }: {
  prefix: string; matchId: string; accent: string;
  /** 'down' (opt-in, for a button in a top bar): the row opens as a fixed strip at `top` instead of above the button. */
  dir?: 'up' | 'down'; size?: number; top?: string;
}) {
  const [open, setOpen] = useState(false);
  const gap = useRef(0);
  const send = (e: string) => {
    if (Date.now() - gap.current < 800) return;
    gap.current = Date.now();
    setOpen(false);
    void emitWithAck<any, any>(`${prefix}:react`, { matchId, e }).catch(() => {});
  };
  const PANEL = 'rgba(14,12,26,0.96)';
  return (
    <span className="relative" style={{ pointerEvents: 'auto' }}>
      {open && dir === 'down' && <span className="fixed inset-0" style={{ zIndex: 746 }} onClick={() => setOpen(false)} aria-hidden />}
      {open && (
        <span className={dir === 'down' ? 'fixed flex items-center' : 'absolute flex items-center'}
          style={dir === 'down'
            ? { top, left: '50%', transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 12px)', zIndex: 747, gap: 0, padding: '4px 6px', borderRadius: 22, background: PANEL, border: `1.5px solid ${accent}80`, boxShadow: '0 6px 18px rgba(0,0,0,.5)' }
            : { bottom: 46, right: 0, gap: 2, padding: '4px 6px', borderRadius: 22, background: PANEL, border: `1.5px solid ${accent}80`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }} data-testid="react-row">
          {REACTIONS.map(e => <button key={e} onClick={() => send(e)} aria-label={`რეაქცია ${e}`} data-testid="react-emoji" className="active:scale-90 transition-transform" style={{ width: dir === 'down' ? 34 : 38, height: 38, fontSize: dir === 'down' ? 20 : 22 }}>{e}</button>)}
          <span style={{ width: 1, height: 24, background: 'rgba(255,255,255,.18)', margin: '0 3px' }} />
          <FxToggles accent={accent} />
        </span>
      )}
      <button onClick={() => setOpen(o => !o)} aria-label="რეაქცია" data-testid="react-open" style={dir === 'down'
        ? { width: size, height: size, borderRadius: size / 2, fontSize: 16, lineHeight: 1, background: open ? `${accent}26` : 'rgba(255,255,255,0.05)', border: `1px solid ${open ? accent : 'rgba(255,255,255,0.2)'}` }
        : { width: 40, height: 40, borderRadius: 20, fontSize: 18, background: PANEL, border: `1.5px solid ${accent}80`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }}>😊</button>
    </span>
  );
}

/** 🔊 / 📳 switches. */
export function FxToggles({ accent }: { accent: string }) {
  const { sound, vibration, set } = useFxSettings();
  const b = (on: boolean): React.CSSProperties => ({ width: 34, height: 34, borderRadius: 17, fontSize: 15, background: 'rgba(14,12,26,0.96)', border: `1.5px solid ${on ? accent + '80' : 'rgba(255,255,255,.18)'}`, opacity: on ? 1 : 0.55, pointerEvents: 'auto' });
  return (
    <span className="flex items-center" style={{ gap: 4 }}>
      <button onClick={() => set({ sound: !sound })} aria-label={sound ? 'ხმის გამორთვა' : 'ხმის ჩართვა'} aria-pressed={sound} data-testid="fx-sound" style={b(sound)}>{sound ? '🔊' : '🔇'}</button>
      <button onClick={() => set({ vibration: !vibration })} aria-label={vibration ? 'ვიბრაციის გამორთვა' : 'ვიბრაციის ჩართვა'} aria-pressed={vibration} data-testid="fx-vibe" style={b(vibration)}>📳</button>
    </span>
  );
}
