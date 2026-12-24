import { useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { OWNER_SHINE, STAFF_GREEN, type OwnerShine } from '@/constants/cosmetics';
import { useNameColorStore, useOwnerShine } from '@/store/nameColorStore';

const CHOICES: { id: OwnerShine | null; label: string }[] = [
  { id: null, label: 'მწვანე' },
  { id: 'white', label: 'თეთრი' },
  { id: 'blue', label: 'ლურჯი' },
  { id: 'gold', label: 'ვან გოგის ყვითელი' },
  { id: 'wine', label: 'ბურგუნდისფერი' },
  { id: 'lilac', label: 'იასამნისფერი' },
  { id: 'plum', label: 'მუქი იასამნისფერი' },
];

/** Owners only (the server refuses anyone else): the look of their own name everywhere, chosen with one tap. */
export function OwnerNameColor({ profileId, name }: { profileId: string; name: string }) {
  const current = useOwnerShine(profileId);
  const [error, setError] = useState<string | null>(null);

  const pick = async (id: OwnerShine | null) => {
    const before = current;
    setError(null);
    useNameColorStore.getState().setShine(profileId, id);
    try {
      const r = await emitWithAck<any, any>('owner:name_shine', { shine: id });
      if (!r.ok) throw new Error(r.error);
    } catch {
      useNameColorStore.getState().setShine(profileId, before);
      setError('ვერ შეინახა — სცადე თავიდან.');
    }
  };

  return (
    <section className="pf-card" data-testid="pf-owner-color">
      <p style={{ margin: '0 0 10px', fontWeight: 800, fontSize: 15 }}>👑 სახელის ფერი</p>
      <div role="radiogroup" aria-label="სახელის ფერი" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {CHOICES.map(c => (
          <button key={c.id ?? 'green'} type="button" role="radio" aria-checked={current === c.id} data-testid={`pf-shine-${c.id ?? 'green'}`} onClick={() => void pick(c.id)} className="pf-press"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 52, padding: '8px 14px', borderRadius: 14, textAlign: 'left',
              background: 'rgba(255,255,255,.04)', border: `1px solid ${current === c.id ? 'var(--vm-accent, #a78bfa)' : 'rgba(255,255,255,.1)'}` }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 18, fontWeight: 800 }}>
                <span style={c.id ? OWNER_SHINE[c.id] : { color: STAFF_GREEN }}>{name}</span>
              </span>
              <span style={{ display: 'block', fontSize: 12, opacity: .65 }}>{c.label}</span>
            </span>
            <span aria-hidden style={{ fontSize: 16, opacity: current === c.id ? 1 : 0 }}>✓</span>
          </button>
        ))}
      </div>
      {error && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12, color: '#ff8ca3' }}>{error}</p>}
    </section>
  );
}
