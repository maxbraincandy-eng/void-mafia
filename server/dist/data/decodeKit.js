/** «გაშიფრე»: what a built-in puzzle is, the questions, and the shared backgrounds and placing helper of the drawings. */
import { pic, rect, circ, oval, path, group, stars } from './decodeArt.js';
export const Q = {
    director: 'დაასახელეთ დაშიფრული რეჟისორი', film: 'დაასახელეთ დაშიფრული ქართული ფილმი', hero: 'დაასახელეთ დაშიფრული მითის გმირი',
    person: 'დაასახელეთ დაშიფრული ისტორიული პიროვნება', scientist: 'დაასახელეთ დაშიფრული მეცნიერი', city: 'დაასახელეთ დაშიფრული ქალაქი',
    region: 'დაასახელეთ საქართველოს დაშიფრული კუთხე', painter: 'დაასახელეთ დაშიფრული მხატვარი', work: 'დაასახელეთ დაშიფრული ნაწარმოები',
    character: 'დაასახელეთ დაშიფრული ლიტერატურული გმირი', super: 'დაასახელეთ დაშიფრული სუპერგმირი',
    movie: 'დაასახელეთ დაშიფრული ფილმი', actor: 'დაასახელეთ დაშიფრული მსახიობი', country: 'დაასახელეთ დაშიფრული ქვეყანა',
    place: 'დაასახელეთ დაშიფრული ადგილი', gtown: 'საქართველოს რომელი ქალაქია დაშიფრული?', gplace: 'საქართველოს რომელი ადგილია დაშიფრული?',
    gthing: 'რა ქართული რამ არის დაშიფრული?', inventor: 'დაასახელეთ დაშიფრული გამომგონებელი', event: 'დაასახელეთ დაშიფრული ისტორიული მოვლენა',
    myth: 'დაასახელეთ დაშიფრული მითის გმირი ან არსება', god: 'დაასახელეთ დაშიფრული ღმერთი', tale: 'დაასახელეთ დაშიფრული ზღაპრის გმირი',
    composer: 'დაასახელეთ დაშიფრული კომპოზიტორი', sport: 'დაასახელეთ დაშიფრული სპორტის სახეობა', animal: 'დაასახელეთ დაშიფრული ცხოველი', thing: 'რა საგანია დაშიფრული?',
};
export const make = (id, category, question, answer, variants, explanation, clues) => ({ id: `b-${id}`, category, question, answer, variants, explanation, svgs: clues.map(c => c[0]), notes: clues.map(c => c[1]) });
/** A drawing from the library (made around 0,0) put at a place and size. */
export const at = (x, y, s, ...body) => group(`translate(${x} ${y}) scale(${s})`, ...body);
const floor = (y, fill) => path(`M0 ${y}Q50 ${y - 7} 100 ${y}T200 ${y - 3}V200H0Z`, fill);
/** Backgrounds: each takes what stands on it. */
export const sky = (...b) => pic('#7fc2ee', '#d9f0fb', ...b);
export const meadow = (...b) => pic('#8fd0f4', '#e6f6d8', floor(164, '#6fae4a'), ...b);
export const night = (...b) => pic('#0b1030', '#2a2f55', stars(34, 120), ...b);
export const dusk = (...b) => pic('#d9664a', '#f6c277', ...b);
export const desert = (...b) => pic('#f2a64b', '#ffe2a0', floor(158, '#e2b566'), ...b);
export const snow = (...b) => pic('#6f86a8', '#cfdcec', floor(160, '#eef3f8'), ...b);
export const sea = (...b) => pic('#86c6ea', '#e2f3fb', rect(0, 138, 200, 62, '#1f6390'), path('M14 156q10 -6 20 0t20 0M130 170q10 -6 20 0t20 0M70 188q10 -6 20 0t20 0', 'none', 'stroke="#8fd0f0" stroke-width="2.5"'), ...b);
export const room = (wall, ...b) => pic(wall, '#2a1d18', rect(0, 162, 200, 38, '#5c4030'), ...b);
export const plain = (top, bottom, ...b) => pic(top, bottom, ...b);
export const shade = (y = 172, rx = 60) => oval(100, y, rx, 8, '#000', 'opacity=".22"');
export const spot = (fill, r = 78) => circ(100, 100, r, fill, 'opacity=".16"');
//# sourceMappingURL=decodeKit.js.map