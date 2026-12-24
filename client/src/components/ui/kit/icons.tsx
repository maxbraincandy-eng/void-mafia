import type { SVGProps } from 'react';

/**
 * Line-icon set for the UI kit: 24px grid, 1.75 stroke, round caps — use these instead of emoji for UI
 * (emoji stay fine as game ART or as content a player typed). Colour is `currentColor`.
 * Add an icon by adding a path string below; keep it inside the 24x24 box with ~2px padding.
 */
const P = {
  back: 'M15 5l-7 7 7 7',
  menu: 'M4 7h16M4 12h16M4 17h16',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  stop: 'M7 7h10v10H7z',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevronRight: 'M9 5l7 7-7 7',
  chevronDown: 'M5 9l7 7 7-7',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  share: 'M12 15V3m0 0L8 7m4-4l4 4M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.6 2.4 3.8 5.4 3.8 9s-1.2 6.6-3.8 9c-2.6-2.4-3.8-5.4-3.8-9S9.4 5.4 12 3z',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14.5a6.5 6.5 0 013.5 5.5',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0',
  userPlus: 'M10 12a4 4 0 100-8 4 4 0 000 8zM3 20a7 7 0 0114 0M19 8v6M16 11h6',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  bot: 'M5 9h14v10H5zM12 9V5M12 5h.01M9 13.5h.01M15 13.5h.01M3 13v3M21 13v3',
  crown: 'M4 18h16M4 18L3 8l5 4 4-7 4 7 5-4-1 10',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.6 7.6 0 000-2l2-1.5-2-3.4-2.3 1a7.7 7.7 0 00-1.7-1L15 3.5h-4L10.6 6a7.7 7.7 0 00-1.7 1l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 000 2l-2 1.5 2 3.4 2.3-1c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.3 1 2-3.4z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  mic: 'M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3zM6 11a6 6 0 0012 0M12 17v4',
  micOff: 'M4 4l16 16M9 9v3a3 3 0 004.6 2.5M15 10V6a3 3 0 00-5.7-1.3M6 11a6 6 0 009.5 4.9M12 17v4',
  chat: 'M4 5h16v11H9l-5 4z',
  send: 'M4 12l16-8-6 16-3-6.5z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  refresh: 'M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.5h.01',
  alert: 'M12 4l10 17H2zM12 10v5M12 18h.01',
  trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 20h8',
  play: 'M7 4.5l12 7.5-12 7.5z',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  ban: 'M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8',
  flag: 'M5 21V4M5 5h12l-2 4 2 4H5',
  dice: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  gamepad: 'M7 8h10a4 4 0 014 4v2a3 3 0 01-5.2 2L14 14h-4l-1.8 2A3 3 0 013 14v-2a4 4 0 014-4zM8 10.5v3M6.5 12h3M16 11.5h.01M18 13h.01',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  volume: 'M4 9.5h4l5-4.5v14l-5-4.5H4zM16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11',
  vibrate: 'M8.5 4h7v16h-7zM5 9v6M2 11v2M19 9v6M22 11v2',
  music: 'M9 18V5l11-2v13M9 18a3 2.6 0 11-6 0 3 2.6 0 016 0zM20 16a3 2.6 0 11-6 0 3 2.6 0 016 0z',
  shield: 'M12 3l8 3v5.5c0 4.6-3.3 8-8 9.5-4.7-1.5-8-4.9-8-9.5V6z',
  shieldCheck: 'M12 3l8 3v5.5c0 4.6-3.3 8-8 9.5-4.7-1.5-8-4.9-8-9.5V6zM8.5 11.8l2.5 2.5 4.5-4.8',
  coin: 'M12 21a9 9 0 100-18 9 9 0 000 18zM14.8 9.2c-.6-.9-1.6-1.4-2.8-1.4-1.6 0-2.8.9-2.8 2.1 0 2.9 5.8 1.4 5.8 4.3 0 1.2-1.3 2.1-3 2.1-1.300 0-2.4-.5-3-1.4M12 6v1.800M12 16.300V18',
  bag: 'M5 8h14l-1 12H6zM9 10V7a3 3 0 016 0v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4',
  ticket: 'M3 7h18v3.500a1.500 1.500 0 000 3V17H3v-3.500a1.500 1.500 0 000-3zM14 7v2M14 11v2M14 15v2',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.500-4-6-4-5.500-1.500C7 7 12 7 12 7zm0 0c1.500-4 6-4 5.500-1.500C17 7 12 7 12 7z',
  wind: 'M3 8h9.500a2.500 2.500 0 10-2.500-2.500M3 12h15a2.500 2.500 0 11-2.500 2.500M3 16h6.500',
  textSize: 'M3 7V5h11v2M8.500 5v14M6.500 19h4M13 13v-1.500h8V13M17 11.500V19M15.500 19h3',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  wifiOff: 'M3 3l18 18M8.5 8.5A11 11 0 003 12M16 12.5A8 8 0 0012 11M7 15.5a7 7 0 013-1.8M12 19h.01',
} as const;

export type IconName = keyof typeof P;
export const ICON_NAMES = Object.keys(P) as IconName[];

export function Icon({ name, size = 24, weight = 1.75, ...rest }: { name: IconName; size?: number; weight?: number } & Omit<SVGProps<SVGSVGElement>, 'name' | 'stroke'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" {...rest}>
      <path d={P[name]} />
    </svg>
  );
}
