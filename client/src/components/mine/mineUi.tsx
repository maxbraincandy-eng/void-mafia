export { useLeft } from '../gallery/galUi';

/** «ნაღმი»'s colours: gunmetal, a lit fuse, a red alarm. */
export const ACCENT = '#ff8a3d';
export const RED = '#ff4d5e';
export const GREEN = '#4ade80';
export const INK = '#fff3e8';
export const MUTE = 'rgba(255,232,214,.72)';
export const LINE = 'rgba(255,138,61,.26)';
export const PANEL = 'rgba(30,22,26,.88)';
export const PAGE_BG = 'radial-gradient(760px 460px at 85% -8%, rgba(255,120,40,.22), transparent 60%), radial-gradient(760px 560px at -10% 55%, rgba(150,30,30,.34), transparent 62%), #0e0a0d';
export const MINE_LINE = 'ყუთებს რიგრიგობით ხსნით. ზოგში ნაღმია. ვინც აფეთქდება, ოთახის «სასჯელს» ასრულებს.';

export const CATS = [
  { id: 'voice', label: '🎤 ხმა' }, { id: 'act', label: '🎭 თამაში' }, { id: 'truth', label: '🫢 სიმართლე' }, { id: 'nice', label: '💛 კომპლიმენტი' }, { id: 'silly', label: '🤪 სისულელე' },
] as const;

export const SPECIALS = [
  { id: 'shield', icon: '🛡️', name: 'ფარი', text: 'ერთ ნაღმს შთანთქავს' },
  { id: 'skip', icon: '⏭️', name: 'გამოტოვება', text: 'შემდეგი სვლას ტოვებს' },
  { id: 'reverse', icon: '🔄', name: 'უკუსვლა', text: 'რიგი ტრიალდება' },
  { id: 'double', icon: '✌️', name: 'ორმაგი', text: 'შემდეგი ორს ხსნის' },
  { id: 'radar', icon: '📡', name: 'რადარი', text: 'ერთი რიგის ნაღმებს მხოლოდ შენ ხედავ' },
  { id: 'pass', icon: '👉', name: 'გადაულოცე', text: 'ირჩევ, ვინ გახსნის შემდეგ' },
] as const;
export const GLYPH: Record<string, string> = { empty: '✓', bomb: '💥', ...Object.fromEntries(SPECIALS.map(s => [s.id, s.icon])) };

/** A round bomb with its fuse lit. */
export function Bomb({ size = 40, spark = true }: { size?: number; spark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden style={{ display: 'block' }}>
      <circle cx="18" cy="24" r="12.500" fill="#1b1a22" stroke="#6d6a7c" strokeWidth="1.600" />
      <path d="M10.500 21.500a8.500 8.500 0 0 1 6-6" fill="none" stroke="#b9b6c9" strokeWidth="2.200" strokeLinecap="round" />
      <rect x="22" y="9.500" width="8" height="6" rx="1.400" transform="rotate(42 26 12.500)" fill="#4a4757" stroke="#8d89a0" strokeWidth="1" />
      <path d="M28.500 10.500c1.500-3.500 4-4.500 6-3" fill="none" stroke="#e8c48a" strokeWidth="1.800" strokeLinecap="round" />
      {spark && <path d="m35 2.500 1 3.200 3.200-.4-2.400 2.200 1.800 2.600-3-1.200-1.800 2.700.1-3.300-3.200-.9 3.100-1.100z" fill="#ffd24a" stroke="#ff6b2c" strokeWidth=".8" strokeLinejoin="round" />}
    </svg>
  );
}

/** The tile: nine closed boxes, one of them already glowing with what is inside. */
export function MineIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="1.500" y="1.500" width="45" height="45" rx="13" fill="#1c1015" stroke="#7a3318" strokeWidth="1.500" />
      {Array.from({ length: 9 }, (_, i) => i === 4 ? null : (
        <g key={i} transform={`translate(${6.5 + (i % 3) * 12.2} ${6.5 + Math.floor(i / 3) * 12.2})`}>
          <rect width="10.600" height="10.600" rx="3" fill="#4a2b25" stroke="#a55a2e" strokeWidth=".8" />
          <rect x="1.600" y="1.500" width="7.400" height="2.200" rx="1.100" fill="#7d4730" />
        </g>
      ))}
      <circle cx="24" cy="24" r="10.500" fill="#ff5a2c" opacity=".28" />
      <circle cx="22.800" cy="26" r="7.400" fill="#201d28" stroke="#c9c4da" strokeWidth="1.200" />
      <path d="M18.800 24.500a4.500 4.500 0 0 1 3.200-3.200" fill="none" stroke="#e8e5f5" strokeWidth="1.300" strokeLinecap="round" />
      <path d="M27.500 20.500c1-3 3-4.500 5.200-3.500" fill="none" stroke="#f1cf94" strokeWidth="1.500" strokeLinecap="round" />
      <path d="m34 12.500 1 2.800 2.800-.3-2.100 1.900 1.500 2.300-2.600-1-1.600 2.300.1-2.900-2.800-.8 2.700-1z" fill="#ffd24a" />
    </svg>
  );
}

/** The fuse: burns down from the right with a spark at its end. */
export function Fuse({ left, total, hot }: { left: number; total: number; hot?: boolean }) {
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div aria-hidden style={{ position: 'relative', height: 14, margin: '0 8px 0 0' }} data-testid="mine-fuse">
      <div style={{ position: 'absolute', left: 0, right: 0, top: 5, height: 4, borderRadius: 2, background: 'rgba(255,255,255,.13)' }} />
      <div style={{ position: 'absolute', left: 0, top: 5, height: 4, borderRadius: 2, width: `${f * 100}%`, background: hot ? RED : 'linear-gradient(90deg,#8a5a34,#e8c48a)', transition: 'width .25s linear' }} />
      <span style={{ position: 'absolute', left: `${f * 100}%`, top: -3, transform: 'translateX(-50%)', fontSize: 14, lineHeight: '18px', transition: 'left .25s linear' }}>✨</span>
    </div>
  );
}
