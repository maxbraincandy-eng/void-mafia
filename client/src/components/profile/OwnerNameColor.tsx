import { useState } from 'react';
import { BottomSheet } from '@/components/ui/kit';
import '@/components/owner/liveTables.css';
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
  { id: 'yellow', label: 'ყვითელი' },
  { id: 'pink', label: 'ვარდისფერი' },
  { id: 'cyan', label: 'ცისფერი' },
];

/** Owners only (the server refuses anyone else): the look of their own name everywhere. A short row on the profile; the choices open over it. */
export function OwnerNameColor({ profileId, name }: { profileId: string; name: string }) {
  const current = useOwnerShine(profileId);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const chosen = CHOICES.find(c => c.id === current) ?? CHOICES[0]!;
  const painted = (id: OwnerShine | null) => <span style={id ? OWNER_SHINE[id] : { color: STAFF_GREEN }}>{name}</span>;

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
    <>
      <button type="button" className="lt-open" data-testid="pf-owner-color" onClick={() => setOpen(true)}>
        <span aria-hidden>🎨</span>
        <span className="lt-open-text">
          <b>სახელის ფერი</b>
          <small style={{ display: 'flex', gap: 6, minWidth: 0, opacity: 1 }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 800 }}>{painted(current)}</span>
            <span style={{ flexShrink: 0, opacity: .65 }}>· {chosen.label}</span>
          </small>
        </span>
        <span aria-hidden>›</span>
      </button>
      <BottomSheet open={open} onClose={() => { setOpen(false); setError(null); }} title="🎨 სახელის ფერი" testId="pf-color-sheet" layer={5000}>
        <div role="radiogroup" aria-label="სახელის ფერი" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {CHOICES.map(c => (
            <button key={c.id ?? 'green'} type="button" role="radio" aria-checked={current === c.id} data-testid={`pf-shine-${c.id ?? 'green'}`} onClick={() => void pick(c.id)} className="pf-press"
              style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '4px 14px', borderRadius: 12, textAlign: 'left', color: 'inherit',
                background: 'rgba(255,255,255,.04)', border: `1px solid ${current === c.id ? 'var(--vm-accent, #a78bfa)' : 'rgba(255,255,255,.1)'}` }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 800 }}>{painted(c.id)}</span>
              <span style={{ flexShrink: 0, fontSize: 12, opacity: .65 }}>{c.label}</span>
              <span aria-hidden style={{ width: 16, flexShrink: 0, textAlign: 'center', opacity: current === c.id ? 1 : 0 }}>✓</span>
            </button>
          ))}
        </div>
        {error && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12, color: '#ff8ca3' }}>{error}</p>}
      </BottomSheet>
    </>
  );
}
