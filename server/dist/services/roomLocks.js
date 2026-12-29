export const CHAT_FROZEN = '❄️ ჩატი გაყინულია მოდერაციის მიერ';
export const CHAT_MUTED = '🔇 ამ ოთახში ჩატი გათიშული გაქვს მოდერაციის მიერ';
export const slowText = (left) => `🐢 ნელი რეჟიმი — დაელოდე ${left} წმ`;
const locks = new Map();
export function lockFor(id) {
    let l = locks.get(id);
    if (!l)
        locks.set(id, l = { chat: false, voice: false, slow: 0, mutedChat: new Set(), mutedVoice: new Set(), lastAt: new Map() });
    return l;
}
export const peekLock = (id) => locks.get(id);
export const lockedIds = () => [...locks.keys()];
export const dropLock = (id) => { locks.delete(id); };
export const isIdle = (l) => !l.chat && !l.voice && !l.slow && !l.mutedChat.size && !l.mutedVoice.size;
/** Why this person may not write in this room now (null = they may). Counts the line for slow mode when it passes. */
export function chatRefusal(id, who, now = Date.now()) {
    const l = locks.get(id);
    if (!l)
        return null;
    if (l.chat)
        return CHAT_FROZEN;
    if (l.mutedChat.has(who))
        return CHAT_MUTED;
    if (l.slow) {
        const left = Math.ceil(((l.lastAt.get(who) ?? 0) + l.slow * 1000 - now) / 1000);
        if (left > 0)
            return slowText(left);
        l.lastAt.set(who, now);
    }
    return null;
}
/** A voice room is named after its table: `<id>`, `<game>_<id>`, or `<id>::<team>`. */
export function voiceBlocked(voiceRoom, identity) {
    if (!locks.size)
        return false;
    for (const [id, l] of locks) {
        if (voiceRoom !== id && !voiceRoom.endsWith(`_${id}`) && !voiceRoom.startsWith(`${id}::`))
            continue;
        if (l.voice || (!!identity && l.mutedVoice.has(identity)))
            return true;
    }
    return false;
}
//# sourceMappingURL=roomLocks.js.map