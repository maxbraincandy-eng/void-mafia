export { TimeBar, useLeft } from '../gallery/galUi';

/** «ბეჭედი»'s colours: deep plum, old gold, a ruby. */
export const ACCENT = '#f0b849';
export const RUBY = '#ff5d7a';
export const GREEN = '#4ade80';
export const INK = '#fff4e2';
export const MUTE = 'rgba(255,236,206,.7)';
export const LINE = 'rgba(240,184,73,.24)';
export const PANEL = 'rgba(34,18,34,.84)';
export const PAGE_BG = 'radial-gradient(760px 460px at 85% -8%, rgba(240,184,73,.2), transparent 60%), radial-gradient(760px 560px at -10% 45%, rgba(150,30,80,.34), transparent 62%), #0d0712';
export const PREFIX_LINE = 'გადაეცი ბეჭედი იმას, ვინც …';
export const RING_LINE = 'წრეში ბეჭედი დადის. ვისაც უჭირავს, კითხვის მიხედვით ირჩევს, ვის გადასცეს. მიმღები თავს ხმით იცავს.';

export const CATS = [
  { id: 'fun', label: '😂 მხიარული' }, { id: 'mafia', label: '🕵️ მაფია' }, { id: 'character', label: '🎭 ხასიათი' }, { id: 'habits', label: '☕ ჩვევები' },
  { id: 'future', label: '🔮 მომავალი' }, { id: 'spicy', label: '🌶 მწვავე' }, { id: 'nice', label: '💛 კომპლიმენტები' },
] as const;

/** The ring itself: a gold band and one stone. */
export function RingMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden style={{ display: 'block' }}>
      <ellipse cx="16" cy="20" rx="10" ry="9.5" fill="none" stroke="#8a5a12" strokeWidth="5.5" />
      <ellipse cx="16" cy="20" rx="10" ry="9.5" fill="none" stroke="#f7c95c" strokeWidth="3.4" />
      <path d="M9.6 15.2c2-3 5-4.4 8.4-4" fill="none" stroke="#fff3c4" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M11.5 7.5 14 3.5h4l2.500 4-4.500 5.500z" fill="#ff4d74" stroke="#ffd1da" strokeWidth=".9" strokeLinejoin="round" />
      <path d="M11.5 7.5h9M14 3.5l-.3 4 2.3 5 2.300-5-.3-4" fill="none" stroke="#ffd1da" strokeWidth=".7" opacity=".85" />
    </svg>
  );
}

/** The tile: the ring in the middle of a circle of people, one of them lit. */
export function RingIcon({ size = 40 }: { size?: number }) {
  const seats = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; return [24 + 17 * Math.cos(a), 24 + 17 * Math.sin(a)] as const; });
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="1.5" y="1.5" width="45" height="45" rx="13" fill="#1d0c22" stroke="#6b3a1c" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="17" fill="none" stroke="#f0b849" strokeWidth=".8" strokeDasharray="2 3" opacity=".55" />
      {seats.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 1 ? 4 : 2.8} fill={i === 1 ? '#ff5d7a' : '#6d3f68'} stroke={i === 1 ? '#ffe3a3' : 'none'} strokeWidth="1" />)}
      <ellipse cx="24" cy="27" rx="7.500" ry="7" fill="none" stroke="#f7c95c" strokeWidth="3" />
      <path d="M20.500 18.500 22.400 15.500h3.200l1.900 3-3.500 4z" fill="#ff4d74" stroke="#ffd1da" strokeWidth=".7" strokeLinejoin="round" />
    </svg>
  );
}
