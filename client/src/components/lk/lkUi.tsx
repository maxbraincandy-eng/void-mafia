export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colours: a green baize and a warm wooden frame, on a dark room. */
export const ACCENT = '#3ddc84';
export const GOLD = '#ffd24a';
export const RED = '#ff5d6c';
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -10%, #1c7a4a 0, transparent 55%), radial-gradient(700px 420px at 0% 110%, #6d2a8c 0, transparent 55%), #0f1520';

/** Every animation of the table, once (the board, the dice, the shouts, the confetti). */
export const LK_CSS = `
@keyframes lkPulse{0%,100%{transform:scale(1);opacity:.95}50%{transform:scale(1.28);opacity:.35}}
@keyframes lkHop{0%{transform:translateY(0) scale(1)}45%{transform:translateY(-.16px) scale(1.14)}100%{transform:translateY(0) scale(1)}}
@keyframes lkGlow{0%,100%{box-shadow:0 0 0 0 var(--lk-glow,#fff8),0 6px 14px rgba(0,0,0,.45)}50%{box-shadow:0 0 0 9px transparent,0 6px 14px rgba(0,0,0,.45)}}
@keyframes lkShout{0%{opacity:0;transform:translate(-50%,8px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-46px) scale(1)}}
@keyframes lkBurst{0%{opacity:.95;transform:scale(.2)}100%{opacity:0;transform:scale(1)}}
@keyframes lkConfetti{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--rot))}}
@keyframes lkSix{0%{opacity:0;transform:translate(-50%,-50%) scale(.3) rotate(-12deg)}25%{opacity:1;transform:translate(-50%,-50%) scale(1.25) rotate(4deg)}70%{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(0)}100%{opacity:0;transform:translate(-50%,-70%) scale(1.1)}}
@keyframes lkBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes lkPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.06);opacity:1}100%{transform:scale(1)}}
@keyframes lkYourTurn{0%,100%{opacity:1}50%{opacity:.55}}
.lk-blink{animation:lkBlink 1.1s ease-in-out infinite}
@keyframes lkBlink{0%,100%{opacity:.95}50%{opacity:.2}}
.lk-pulse{transform-box:fill-box;transform-origin:center;animation:lkPulse 1s ease-in-out infinite}
.lk-hop{transform-box:fill-box;transform-origin:center;animation:lkHop .14s ease-out}
`;

/** The mark of ლუდო on the hub's tile: a four-colour cross board in a wooden frame, with a die. */
export function LkIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect x="3" y="3" width="42" height="42" rx="9" fill="#a06a35" stroke="#4b2d12" strokeWidth="2" />
      <rect x="6.500" y="6.500" width="35" height="35" rx="5" fill="#fffdf4" />
      <rect x="6.500" y="6.500" width="14" height="14" rx="3" fill="#20ad54" />
      <rect x="27.500" y="6.500" width="14" height="14" rx="3" fill="#f7c21b" />
      <rect x="6.500" y="27.500" width="14" height="14" rx="3" fill="#e8362f" />
      <rect x="27.500" y="27.500" width="14" height="14" rx="3" fill="#2c76dc" />
      <path d="M20.500 20.500h7v7h-7z" fill="#fffdf4" />
      <path d="M20.500 20.500L24 24l-3.500 3.500zM27.500 20.500L24 24l3.500 3.500z" fill="#20ad54" />
      <path d="M20.500 20.500L24 24l3.500-3.500z" fill="#f7c21b" /><path d="M20.500 27.500L24 24l3.500 3.500z" fill="#e8362f" />
      <path d="M27.500 20.500L24 24l3.500 3.500z" fill="#2c76dc" />
      {[[11, 11], [16, 16]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.200" fill="#fff" stroke="#0d5a2a" strokeWidth=".8" />)}
      <rect x="29" y="29" width="13" height="13" rx="3" fill="#fff" stroke="#222" strokeWidth="1.400" transform="rotate(12 35.500 35.500)" />
      {[[32.500, 32.500], [38, 38], [35.200, 35.200]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.300" fill="#222" transform="rotate(12 35.500 35.500)" />)}
    </svg>
  );
}
