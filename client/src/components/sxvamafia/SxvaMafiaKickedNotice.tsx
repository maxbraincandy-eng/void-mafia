import { createPortal } from 'react-dom';
import { useSxvaMafiaStore } from '@/store/sxvaMafiaStore';
const RED = '#ff3b47';

/**
 * "The host removed you."
 *
 * Mounted next to the game rather than inside it: being removed closes the
 * table, so a notice rendered within it would unmount in the same tick and the
 * player would be left staring at the lobby wondering what happened.
 */
export function SxvaMafiaKickedNotice() {
  const kicked = useSxvaMafiaStore(s => s.kicked);
  const clearKicked = useSxvaMafiaStore(s => s.clearKicked);
  if (!kicked) return null;
  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(0,0,0,0.72)', zIndex: 3020 }}>
      <div className="w-full max-w-xs rounded-3xl p-6 text-center"
        style={{ background: 'rgba(14,8,18,0.99)', border: `1px solid ${RED}44` }}>
        <p className="text-4xl mb-3">🚫</p>
        <p className="font-display font-bold text-white text-[15px]">ჰოსტმა გაგრიცხა თამაშიდან</p>
        <p className="font-mono text-[11px] text-white/45 mt-2">ამ ოთახში დაბრუნება ვეღარ მოხერხდება.</p>
        <button onClick={clearKicked}
          className="mt-5 w-full py-3 rounded-2xl font-display font-bold text-white text-[14px]"
          style={{ background: RED }}>
          გასაგებია
        </button>
      </div>
    </div>,
    document.body,
  );
}
