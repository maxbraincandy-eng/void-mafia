/**
 * «გაშიფრე»: is what somebody typed the answer? Georgian and Latin letters are compared in one Latin form, so
 * «ნოლანი» and "nolani" are the same word; a small typo is forgiven by the length of the word, and never one that
 * would turn the guess into another puzzle's answer.
 */
const KA = {
    ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r',
    ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'k', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h',
};
/** One canonical form: lower case (Mtavruli too), Latin letters, digits and single spaces. */
export function canon(text) {
    const low = String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    let out = '';
    for (const ch of low)
        out += KA[ch] ?? ch;
    return out.replace(/ph/g, 'p').replace(/f/g, 'p').replace(/q/g, 'k').replace(/x/g, 'kh').replace(/[^a-z0-9]+/g, ' ').trim();
}
const squash = (s) => canon(s).replace(/ /g, '');
/** Edits between two words; two neighbouring letters swapped count as one. */
export function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 0; j <= b.length; j++)
        d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
    return d[a.length][b.length];
}
export const allowedTypos = (len) => (len <= 4 ? 0 : len <= 8 ? 1 : 2);
const digits = (s) => s.replace(/\D/g, '');
/**
 * `accepted` — the answer and its variants (a surname alone counts only when it is listed there).
 * `others` — the answers and variants of every other puzzle.
 */
export function matches(guess, accepted, others = []) {
    const g = squash(guess);
    if (!g)
        return false;
    const mine = accepted.map(squash).filter(Boolean);
    if (mine.includes(g))
        return true;
    const own = new Set(mine);
    const rest = others.map(squash).filter(o => o && !own.has(o));
    if (rest.includes(g))
        return false;
    let best = Infinity;
    for (const a of mine) {
        if (digits(a) !== digits(g))
            continue;
        const d = distance(g, a);
        if (d <= allowedTypos(a.length) && d < best)
            best = d;
    }
    if (best === Infinity)
        return false;
    return !rest.some(o => distance(g, o) <= best);
}
//# sourceMappingURL=decodeAnswer.js.map