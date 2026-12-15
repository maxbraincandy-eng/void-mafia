import { useAuthStore } from '@/store/authStore';
import { useModQuickStore } from '@/store/modQuickStore';

const RED = '#ff4d6d';
/** Shield for page headers (community, games): same panel, always shown to moderators. */
export function ModQuickTopButton({ size = 32 }: { size?: number }) {
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const { counts, openPanel } = useModQuickStore();
  if (!isMod) return null;
  const n = counts?.openReports ?? 0;
  return (
    <button onClick={() => openPanel()} aria-label="მოდერატორის სწრაფი პანელი" title="სწრაფი პანელი" data-testid="modq-top"
      style={{ position: 'relative', width: size, height: size, borderRadius: '50%', fontSize: 14, border: '1px solid rgba(255,77,109,0.5)', background: 'rgba(255,77,109,0.12)', color: '#fff', cursor: 'pointer', flexShrink: 0 }}>
      🛡
      {n > 0 && <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16, padding: '0 4px', boxSizing: 'border-box', borderRadius: 8, background: RED, color: '#fff', fontSize: 10, fontWeight: 800, lineHeight: '16px' }}>{n > 99 ? '99+' : n}</span>}
    </button>
  );
}
