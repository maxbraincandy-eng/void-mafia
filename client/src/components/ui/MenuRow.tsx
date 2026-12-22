import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/kit';

/** One row of the room menu (also used by the privacy row): icon · title + one line · optional right side. 56 px tall at least. */
export function MenuRow({ icon, title, hint, onClick, danger, disabled, bg, line, testId, right }: {
  icon: IconName; title: ReactNode; hint?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean; bg?: string; line?: string; testId?: string; right?: ReactNode;
}) {
  const ink = danger ? '#ff8ca3' : '#fff';
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={disabled} data-testid={testId}
      className="w-full flex items-center text-left active:scale-[0.98] transition-transform disabled:opacity-45"
      style={{ minHeight: 56, gap: 12, padding: '8px 14px', borderRadius: 14, color: ink, cursor: 'pointer', background: bg ?? (danger ? 'rgba(255,45,85,0.1)' : 'rgba(255,255,255,0.05)'), border: `1px solid ${line ?? (danger ? 'rgba(255,93,108,0.45)' : 'rgba(255,255,255,0.12)')}` }}>
      <span className="flex items-center justify-center flex-shrink-0" style={{ width: 36, height: 36, borderRadius: 18, background: danger ? 'rgba(255,93,108,0.16)' : 'rgba(255,255,255,0.09)' }}><Icon name={icon} size={19} /></span>
      <span className="flex-1" style={{ minWidth: 0 }}>
        <span className="font-display font-bold block" style={{ fontSize: 15, lineHeight: 1.25 }}>{title}</span>
        {hint && <span className="font-mono block" style={{ fontSize: 11.5, lineHeight: 1.4, marginTop: 2, color: danger ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.62)' }}>{hint}</span>}
      </span>
      {right}
    </button>
  );
}
