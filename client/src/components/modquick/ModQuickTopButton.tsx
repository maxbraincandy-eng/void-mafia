import { useAuthStore } from '@/store/authStore';
import { useModQuickStore } from '@/store/modQuickStore';

const RED = '#ff4d6d';
/** Shield for page headers (community, games): same panel, always shown to moderators. 44px to the finger. */
export function ModQuickTopButton({ size = 32 }: { size?: number }) {
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const { counts, openPanel } = useModQuickStore();
  if (!isMod) return null;
  const n = counts?.openReports ?? 0;
  return (
    <button type="button" onClick={() => openPanel()} aria-label="მოდერატორის სწრაფი პანელი" title="სწრაფი პანელი" data-testid="modq-top"
      style={{ position: 'relative', width: 44, height: 44, margin: (size - 44) / 2, padding: 0, border: 0, background: 'none', flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ width: size, height: size, borderRadius: '50%', fontSize: 14, border: '1px solid rgba(255,77,109,0.5)', background: 'rgba(255,77,109,0.12)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🛡</span>
      {n > 0 && <span style={{ position: 'absolute', top: 1, right: 1, minWidth: 16, height: 16, padding: '0 4px', boxSizing: 'border-box', borderRadius: 8, background: RED, color: '#fff', fontSize: 10, fontWeight: 800, lineHeight: '16px' }}>{n > 99 ? '99+' : n}</span>}
    </button>
  );
}
