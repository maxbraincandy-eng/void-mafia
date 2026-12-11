import { useState } from 'react';
import { useT } from '@/store/langStore';

const ICONS: Record<string, string> = {
  citizen: '🏙', mafia: '🔫', don: '♛', sheriff: '🔍', doctor: '💉', maniac: '🌀', jester: '🃏',
  vampire: '🧛', werewolf: '🐺', santa: '🎅', bodyguard: '🛡', spy: '🕵️', escort: '💃',
  vigilante: '⚖️', cult_leader: '🕯️', veteran: '🎖️', tracker: '👁', arsonist: '🔥', mayor: '👑',
  yakuza: '⚔️', shogun: '🥷',
};
const ORDER = ['mafia', 'don', 'yakuza', 'shogun', 'sheriff', 'doctor', 'bodyguard', 'spy', 'escort', 'vigilante',
  'tracker', 'veteran', 'mayor', 'maniac', 'vampire', 'werewolf', 'santa', 'arsonist', 'jester', 'cult_leader', 'citizen'];

/** Which roles are in this room — always visible, tap to fold. */
export function RolesStrip({ counts, title }: { counts?: Record<string, number>; title?: string }) {
  const t = useT();
  const [open, setOpen] = useState(true);
  const entries = Object.entries(counts ?? {}).filter(([, c]) => c > 0)
    .sort(([a], [b]) => (ORDER.indexOf(a) + 100) % 100 - (ORDER.indexOf(b) + 100) % 100);
  if (entries.length === 0) return null;
  const names = t.game.roles as Record<string, string>;
  return (
    <div data-testid="roles-strip" className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between text-[12px] font-mono tracking-widest uppercase text-white/45">
        <span>🎭 {title ?? 'როლები ოთახში'}</span><span>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {entries.map(([role, n]) => (
            <span key={role} className="text-[12px] font-mono px-2 py-0.5 rounded-lg border border-white/10 bg-white/[0.04] text-white/75">
              {ICONS[role] ?? '•'} {names[role] ?? role.replace(/_/g, ' ')}{n > 1 ? ` ×${n}` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
