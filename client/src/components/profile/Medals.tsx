import { useState } from 'react';
import { medals, type MedalInput } from './logic';

/** Medals from real numbers: earned ones lit, the rest show how far there is to go. */
export function Medals({ input }: { input: MedalInput }) {
  const list = medals(input);
  const [picked, setPicked] = useState<string | null>(null);
  const sel = list.find(m => m.id === picked);
  return (
    <section className="pf-card" data-testid="pf-medals">
      <div className="pf-h"><span className="pf-t">მედლები</span><span className="pf-s">{list.filter(m => m.earned).length} / {list.length}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {list.map(m => (
          <button key={m.id} type="button" className="pf-press" aria-pressed={picked === m.id} onClick={() => setPicked(p => (p === m.id ? null : m.id))} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '4px 0' }}>
            <span aria-hidden style={{ width: 52, height: 52, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, border: `2px solid ${m.earned ? m.color : 'var(--vm-hairline-strong, rgba(255,255,255,.14))'}`, background: m.earned ? `radial-gradient(circle at 50% 30%, ${m.color}55, ${m.color}11)` : 'transparent', boxShadow: m.earned ? `0 0 14px ${m.color}44` : 'none' }}>
              <span style={{ filter: m.earned ? 'none' : 'grayscale(1)', opacity: m.earned ? 1 : 0.45 }}>{m.emoji}</span>
            </span>
            <span className="pf-s" style={{ fontSize: 10.5, textAlign: 'center', lineHeight: 1.25, color: m.earned ? 'var(--vm-text, #fff)' : undefined, overflowWrap: 'anywhere' }}>{m.earned ? m.name : `${m.have}/${m.need}`}</span>
          </button>
        ))}
      </div>
      {sel && <p role="status" className="pf-s" style={{ textAlign: 'center', marginTop: 8 }}><b style={{ color: 'var(--vm-text, #fff)' }}>{sel.name}</b> — {sel.how}{sel.earned ? ' ✓' : ` (${sel.have}/${sel.need})`}</p>}
    </section>
  );
}
