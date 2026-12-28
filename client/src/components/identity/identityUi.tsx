export { TimeBar, useLeft } from '../gallery/galUi';

/** IDENTITY's colours: near-black, deep blue, emerald. */
export const ACCENT = '#34d399';
export const BLUE = '#3b6cff';
export const RED = '#ff6b81';
export const INK = '#e8f0ff';
export const MUTE = 'rgba(214,226,255,.68)';
export const LINE = 'rgba(110,150,255,.22)';
export const PANEL = 'rgba(14,20,44,.82)';
export const PAGE_BG = 'radial-gradient(800px 480px at 90% -10%, rgba(16,185,129,.22), transparent 60%), radial-gradient(760px 560px at -10% 30%, rgba(37,68,190,.35), transparent 62%), #05070f';
export const SECRET_LINE = 'შენი ვინაობა სხვებმა იციან, შენ კი ჯერ არა. დასვი კითხვები, შეაგროვე მინიშნებები და აღმოაჩინე, ვინ ხარ.';
export const TEAMS = [
  { name: 'ზურმუხტი', color: '#34d399', bg: 'rgba(52,211,153,.08)', border: 'rgba(52,211,153,.3)' },
  { name: 'საფირონი', color: '#6d9bff', bg: 'rgba(96,135,255,.1)', border: 'rgba(96,135,255,.34)' },
];

/** The mark: a face in shadow, scanned, with a question where the features would be. */
export function IdentityIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="3" y="3" width="42" height="42" rx="12" fill="#0a1024" stroke="#2c4bb8" strokeWidth="1.5" />
      <path d="M24 9c-7.2 0-11.5 5.2-11.5 12.2 0 5.400 2.6 9 5.300 11.300V37c-3.8 1.200-6.600 3-8 5h28.400c-1.4-2-4.200-3.800-8-5v-4.5c2.7-2.3 5.300-5.900 5.300-11.300C35.500 14.200 31.2 9 24 9z" fill="#17285e" />
      <path d="M20.2 19.400c.3-2.400 2-3.900 4.300-3.900 2.4 0 4.100 1.500 4.100 3.700 0 3.300-4.100 3.300-4.100 6.600" fill="none" stroke="#34d399" strokeWidth="2.800" strokeLinecap="round" />
      <circle cx="24.400" cy="30.600" r="1.800" fill="#34d399" />
      <path d="M7 14V9a2 2 0 0 1 2-2h5M34 7h5a2 2 0 0 1 2 2v5M41 34v5a2 2 0 0 1-2 2M9 41a2 2 0 0 1-2-2v-5" fill="none" stroke="#34d399" strokeWidth="1.600" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}

/** A name of the list: a letter in a ring. `null` is the one the viewer may not know. */
export function NameFace({ name, size = 36 }: { name: string | null; size?: number }) {
  const hue = name ? [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) % 360, 7) : 0;
  return (
    <span aria-hidden className="font-display font-black inline-flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, borderRadius: '50%', fontSize: size * 0.44, color: name ? '#fff' : ACCENT,
        background: name ? `linear-gradient(140deg, hsl(${hue} 55% 38%), hsl(${(hue + 50) % 360} 60% 22%))` : '#0a1024',
        border: name ? '1px solid rgba(255,255,255,.25)' : `1px dashed ${ACCENT}` }}>
      {name ? [...name][0]!.toUpperCase() : '?'}
    </span>
  );
}
