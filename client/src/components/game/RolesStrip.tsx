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
function useEntries(counts?: Record<string, number>) {
  return Object.entries(counts ?? {}).filter(([, c]) => c > 0)
    .sort(([a], [b]) => (ORDER.indexOf(a) + 100) % 100 - (ORDER.indexOf(b) + 100) % 100);
}

/** Header button: one tap shows which roles are in this game. */
export function RolesPill({ counts }: { counts?: Record<string, number> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const entries = useEntries(counts);
  if (entries.length === 0) return null;
  const names = t.game.roles as Record<string, string>;
  return (
    <>
      <button
        type="button"
        data-testid="roles-pill"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neon-purple/30 bg-neon-purple/10 text-xs font-mono text-neon-purple/90 active:scale-95 transition"
      >
        🎭 <span className="hidden sm:inline">როლები</span><span className="font-bold">{entries.reduce((a, [, c]) => a + c, 0)}</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[150]" onClick={() => setOpen(false)} />
          <div
            data-testid="roles-popover"
            className="fixed z-[151] left-3 right-3 sm:left-auto sm:right-6 sm:w-80 rounded-2xl border border-white/12 p-3 shadow-2xl"
            style={{ top: 64, background: 'rgba(8,6,20,0.97)', backdropFilter: 'blur(10px)' }}
          >
            <p className="text-[12px] font-mono tracking-widest uppercase text-white/45 mb-2">🎭 როლები ამ თამაშში</p>
            <div className="flex flex-wrap gap-1.5">
              {entries.map(([role, n]) => (
                <span key={role} className="text-[13px] font-mono px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.05] text-white/80">
                  {ICONS[role] ?? '•'} {names[role] ?? role.replace(/_/g, ' ')}{n > 1 ? ` ×${n}` : ''}
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}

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
