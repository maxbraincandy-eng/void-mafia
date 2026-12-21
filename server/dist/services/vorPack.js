/**
 * ვოროვსკოი ალიასი — the word packs: the built-in one, and what a host may bring from outside.
 *
 * Pure. A pack is a list of `{ word, meaning }` cards. What a host pastes is never trusted: it is parsed
 * here, bounded (entries, lengths), stripped of markup and control characters, de-duplicated and run past
 * a modest blocklist of crude insults before it can reach a table. It is kept per room, in memory.
 */
import { VOR_WORDS } from '../data/vorWords.js';
export const VOR_LIMITS = {
    /** Most cards in one import. */
    entries: 2000,
    /** Longest word / meaning, after cleaning. */
    word: 60,
    meaning: 200,
    /** A pack that REPLACES the default must have at least this many cards, or the deck would run dry at once. */
    minReplace: 10,
    /** The pasted text, in characters — 2000 cards at their longest is about 540k. */
    raw: 700000,
    /** The most a room may hold once an import is ADDED to the default. */
    total: 2600,
};
/** The built-in pack as cards. A fresh array each call: a room owns its copy. */
export function defaultVorCards() {
    return VOR_WORDS.map(([word, meaning]) => ({ word, meaning }));
}
/** Markup, entities and control characters out; whitespace collapsed. */
export function cleanText(v) {
    return v
        .replace(/<[^>]*>/g, ' ')
        .replace(/&(?:[a-z]+|#\d+|#x[0-9a-f]+);/gi, ' ')
        .replace(/[<>]/g, '')
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
/**
 * Crude insults, matched at the START of a word (so ordinary words that merely contain the letters pass).
 * Modest on purpose: Georgian and Russian slurs and the commonest obscenities. This is not the pack's
 * vocabulary filter — the slang list is allowed — it only keeps a host from importing plain abuse.
 */
const CRUDE_PREFIXES = [
    // Georgian
    'ბოზ', 'პიდარ', 'პიდორ', 'ყლე', 'ძაღლიშვილ',
    // Russian
    'бляд', 'блят', 'пидор', 'пидар', 'пидрил', 'хуй', 'хуе', 'хуи', 'ебан', 'ебат', 'ебла', 'ебал', 'сука', 'суки', 'сучк', 'мудак', 'мудил', 'гандон', 'шлюх', 'залуп', 'пизд', 'долбоеб', 'уеб',
];
const CRUDE = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${CRUDE_PREFIXES.join('|')})`, 'iu');
export function isCrude(text) { return CRUDE.test(text.normalize('NFKC')); }
/** Parse and check pasted JSON: `[{"word":"…","meaning":"…"}, …]`. All or nothing, with the first problem named. */
export function parseVorImport(raw, mode = 'replace') {
    if (typeof raw !== 'string' || !raw.trim())
        return { ok: false, error: 'ჩასვი JSON სია' };
    if (raw.length > VOR_LIMITS.raw)
        return { ok: false, error: 'ტექსტი ძალიან დიდია' };
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return { ok: false, error: 'არასწორი JSON — შეამოწმე ფორმატი' };
    }
    if (!Array.isArray(data))
        return { ok: false, error: 'JSON უნდა იყოს სია: [{"word":"…","meaning":"…"}]' };
    if (data.length === 0)
        return { ok: false, error: 'სია ცარიელია' };
    if (data.length > VOR_LIMITS.entries)
        return { ok: false, error: `მაქსიმუმ ${VOR_LIMITS.entries} სიტყვა` };
    const seen = new Set();
    const cards = [];
    let duplicates = 0;
    for (let i = 0; i < data.length; i++) {
        const e = data[i];
        const at = `#${i + 1}`;
        if (!e || typeof e !== 'object' || Array.isArray(e))
            return { ok: false, error: `${at}: უნდა იყოს {"word","meaning"}` };
        if (typeof e.word !== 'string' || typeof e.meaning !== 'string')
            return { ok: false, error: `${at}: word და meaning ტექსტი უნდა იყოს` };
        const word = cleanText(e.word), meaning = cleanText(e.meaning);
        if (!word || !meaning)
            return { ok: false, error: `${at}: ცარიელი სიტყვა ან მნიშვნელობა` };
        if (word.length > VOR_LIMITS.word)
            return { ok: false, error: `${at}: სიტყვა ${VOR_LIMITS.word} ასოზე გრძელია` };
        if (meaning.length > VOR_LIMITS.meaning)
            return { ok: false, error: `${at}: მნიშვნელობა ${VOR_LIMITS.meaning} ასოზე გრძელია` };
        if (isCrude(word) || isCrude(meaning))
            return { ok: false, error: `${at}: შეუფერებელი სიტყვა` };
        const key = `${word.toLowerCase()}|${meaning.toLowerCase()}`;
        if (seen.has(key)) {
            duplicates++;
            continue;
        }
        seen.add(key);
        cards.push({ word, meaning });
    }
    if (mode === 'replace' && cards.length < VOR_LIMITS.minReplace)
        return { ok: false, error: `ჩანაცვლებისთვის მინიმუმ ${VOR_LIMITS.minReplace} სიტყვაა საჭირო` };
    return { ok: true, cards, duplicates };
}
/** The whole pool once, as shuffled indices. */
export function shuffledDeck(n, rnd = Math.random) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
//# sourceMappingURL=vorPack.js.map