import { shuffle } from '../utils/helpers.js';
import { isMafiaHalloween } from './halloween.js';
import { isMafiaNewYear } from './newYear.js';
export function validateRoleDistribution(playerCount, settings) {
    const r = settings.roles;
    const mafiaCount = (r.mafia ?? 0) + (r.don ?? 0);
    const nonMafiaCount = playerCount - mafiaCount;
    if (mafiaCount >= nonMafiaCount) {
        throw new Error(`Invalid role balance: Mafia count (${mafiaCount}) cannot be equal to or greater than non-Mafia count (${nonMafiaCount}).`);
    }
    if ((r.shogun ?? 0) > 0 && (r.yakuza ?? 0) === 0) {
        throw new Error('Invalid setup: Shogun requires at least 1 Yakuza.');
    }
}
/**
 * Halloween's monsters take citizens' seats: one at seven to nine players
 * (vampire or werewolf, by chance), both from ten. Never below seven — a solo
 * killer at a small table ends it before the town has had a day to look.
 */
function withHalloween(deck, count, now, rng = Math.random) {
    if (!isMafiaHalloween(now) || count < 7)
        return deck;
    const monsters = count >= 10 ? ['vampire', 'werewolf'] : [rng() < 0.5 ? 'vampire' : 'werewolf'];
    for (const m of monsters) {
        const i = deck.indexOf('citizen');
        if (i >= 0)
            deck[i] = m;
    }
    return deck;
}
/** 🎅 New Year: Santa Claus takes a citizen's seat from six players up (a gift-giver needs a town to give to). */
function withNewYear(deck, count, now) {
    if (!isMafiaNewYear(now) || count < 6)
        return deck;
    const i = deck.indexOf('citizen');
    if (i >= 0)
        deck[i] = 'santa';
    return deck;
}
export function buildAutoRoleDeck(count, now = Date.now(), rng = Math.random) {
    return withNewYear(withHalloween(buildAutoRoleDeckPlain(count), count, now, rng), count, now);
}
function buildAutoRoleDeckPlain(count) {
    const presets = {
        4: ['mafia', 'sheriff', 'citizen', 'citizen'],
        5: ['mafia', 'sheriff', 'doctor', 'citizen', 'citizen'],
        6: ['mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen'],
        7: ['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen'],
        8: ['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen', 'citizen'],
        9: ['mafia', 'mafia', 'sheriff', 'doctor', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen'],
        10: ['mafia', 'mafia', 'mafia', 'sheriff', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen'],
    };
    if (presets[count])
        return shuffle([...presets[count]]);
    const mafiaCount = Math.max(1, Math.floor(count * 0.28));
    const deck = Array(mafiaCount).fill('mafia');
    deck.push('sheriff');
    if (count >= 6)
        deck.push('doctor');
    while (deck.length < count)
        deck.push('citizen');
    return shuffle(deck);
}
/** Fixed role deck for Don Card mode. Exactly 10 players are required. */
export function buildDonModeRoleDeck(count) {
    if (count === 10) {
        // 1 Don + 2 Mafia + 1 Sheriff + 6 Citizens
        return shuffle(['don', 'mafia', 'mafia', 'sheriff', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen', 'citizen']);
    }
    throw new Error('დონის კარტი მოითხოვს ზუსტად 10 მოთამაშეს');
}
export const ROLES = {
    mafia: {
        key: 'mafia',
        name: 'Mafia',
        team: 'mafia',
        description: 'Member of the criminal underworld. You know your fellow mafia members.',
        ability: 'Each night, choose a player to eliminate.',
        wakeAtNight: true,
        color: 'pink',
        glowColor: '#ff00cc',
    },
    citizen: {
        key: 'citizen',
        name: 'Citizen',
        team: 'town',
        description: 'An ordinary resident fighting for survival. No special ability.',
        ability: 'Vote wisely during the day to eliminate mafia members.',
        wakeAtNight: false,
        color: 'cyan',
        glowColor: '#00f5ff',
    },
    sheriff: {
        key: 'sheriff',
        name: 'Sheriff',
        team: 'town',
        description: 'Law enforcement undercover. You can investigate players each night.',
        ability: 'Each night, investigate one player to learn if they are Mafia.',
        wakeAtNight: true,
        color: 'blue',
        glowColor: '#3b82f6',
    },
    doctor: {
        key: 'doctor',
        name: 'Doctor',
        team: 'town',
        description: 'A medic protecting the innocent. You can save one player each night.',
        ability: 'Each night, protect one player from elimination.',
        wakeAtNight: true,
        color: 'green',
        glowColor: '#00ff88',
    },
    bodyguard: {
        key: 'bodyguard',
        name: 'Bodyguard',
        team: 'town',
        description: 'An elite protector. You shield your target — and die in their place if attacked.',
        ability: 'Each night, guard one player. If mafia attacks them, you die instead.',
        wakeAtNight: true,
        color: 'green',
        glowColor: '#00cc66',
    },
    spy: {
        key: 'spy',
        name: 'Fortune Teller',
        team: 'town',
        description: 'A mystic who senses danger before it strikes. You peer into the night and see the mafia\'s target.',
        ability: 'Each dawn, receive a private vision naming the player mafia tried to kill — even if they were saved.',
        wakeAtNight: false,
        color: 'cyan',
        glowColor: '#00e5ff',
    },
    vigilante: {
        key: 'vigilante',
        name: 'Vigilante',
        team: 'town',
        description: 'A lone crusader who takes justice into their own hands. You can eliminate players at night.',
        ability: 'Each night, choose a player to eliminate. Be careful — you might kill an innocent.',
        wakeAtNight: true,
        color: 'yellow',
        glowColor: '#fbbf24',
    },
    escort: {
        key: 'escort',
        name: 'Escort',
        team: 'town',
        description: 'A charming distraction who prevents players from acting at night.',
        ability: 'Each night, roleblock one player — cancelling their night action.',
        wakeAtNight: true,
        color: 'pink',
        glowColor: '#f472b6',
    },
    don: {
        key: 'don',
        name: 'Don',
        team: 'mafia',
        description: 'Leader of the mafia. You appear innocent to Sheriff investigations.',
        ability: 'Each night, choose a player to eliminate. Appears clean to Sheriff.',
        wakeAtNight: true,
        color: 'pink',
        glowColor: '#ff00cc',
    },
    maniac: {
        key: 'maniac',
        name: 'Maniac',
        team: 'neutral',
        description: 'A lone killer with no allegiance. Win by being the last one standing.',
        ability: 'Each night, eliminate one player. Win alone.',
        wakeAtNight: true,
        color: 'purple',
        glowColor: '#9b00ff',
    },
    jester: {
        key: 'jester',
        name: 'Jester',
        team: 'neutral',
        description: 'A trickster who wants to be eliminated. Win by getting voted out.',
        ability: 'Get the town to vote you out to win the game.',
        wakeAtNight: false,
        color: 'purple',
        glowColor: '#a855f7',
    },
    cult_leader: {
        key: 'cult_leader',
        name: 'Cult Leader',
        team: 'cult',
        description: 'A charismatic manipulator who bends others to their will. Grow your cult and seize control.',
        ability: 'Each night, recruit one player to your cult — they lose their old allegiance and win with you.',
        wakeAtNight: true,
        color: 'purple',
        glowColor: '#c026d3',
    },
    cultist: {
        key: 'cultist',
        name: 'Cultist',
        team: 'cult',
        description: 'You have been drawn into the cult. Your old life is gone — the Cult Leader is your master now.',
        ability: 'Win when the cult outnumbers all other factions.',
        wakeAtNight: false,
        color: 'purple',
        glowColor: '#c026d3',
    },
    veteran: {
        key: 'veteran',
        name: 'Veteran',
        team: 'town',
        description: 'A battle-hardened soldier who trusts no one at night. Your paranoia is your protection.',
        ability: 'Go on alert: target yourself to kill anyone who visits you tonight.',
        wakeAtNight: true,
        color: 'yellow',
        glowColor: '#eab308',
    },
    tracker: {
        key: 'tracker',
        name: 'Tracker',
        team: 'town',
        description: 'A surveillance expert who follows suspects through the night.',
        ability: 'Each night, follow a player to discover who they visited.',
        wakeAtNight: true,
        color: 'blue',
        glowColor: '#60a5fa',
    },
    arsonist: {
        key: 'arsonist',
        name: 'Arsonist',
        team: 'neutral',
        description: 'A pyromaniac preparing the perfect massacre. You act in two stages.',
        ability: 'Target a player to douse them with gasoline. Target yourself to ignite — killing all doused players at once.',
        wakeAtNight: true,
        color: 'yellow',
        glowColor: '#f97316',
    },
    mayor: {
        key: 'mayor',
        name: 'Mayor',
        team: 'town',
        description: 'An elected official with the trust of the people. Your word carries more weight.',
        ability: 'Your vote counts twice during the tribunal.',
        wakeAtNight: false,
        color: 'yellow',
        glowColor: '#fbbf24',
    },
    yakuza: {
        key: 'yakuza',
        name: 'Yakuza',
        team: 'yakuza',
        description: 'Enforcer of the Yakuza clan. You and your Shogun share a silent pact — you kill, they hide.',
        ability: 'Each night, choose one player to eliminate. You know who the Shogun is.',
        wakeAtNight: true,
        color: 'red',
        glowColor: '#ef4444',
    },
    vampire: {
        key: 'vampire',
        name: 'Vampire',
        team: 'neutral',
        description: 'A Halloween night hunter. No night attack can kill you — only the town\'s vote can.',
        ability: 'Each night, bite one player to kill them. Immortal at night. Appears suspicious to the Sheriff.',
        wakeAtNight: true,
        color: 'red',
        glowColor: '#ff2d55',
    },
    santa: {
        key: 'santa',
        name: 'Santa Claus',
        team: 'town',
        description: 'A New Year gift-giver on the town\'s side. Whoever gets your gift is safe for a night — and speaks louder the next day.',
        ability: 'Each night, leave a gift for one player: they cannot be killed that night (a werewolf\'s maul aside) and their vote counts twice the next day. Everyone learns who got a gift. Not the same player two nights in a row; yourself once.',
        wakeAtNight: true,
        color: 'red',
        glowColor: '#ff3b3b',
    },
    werewolf: {
        key: 'werewolf',
        name: 'Werewolf',
        team: 'neutral',
        description: 'Human by day. Under the full moon — every second night — a beast nobody can stop.',
        ability: 'On full-moon nights, maul one player: no doctor or bodyguard can save them. Looks human to the Sheriff except under the full moon.',
        wakeAtNight: true,
        color: 'orange',
        glowColor: '#ffb347',
    },
    shogun: {
        key: 'shogun',
        name: 'Shogun',
        team: 'yakuza',
        description: 'The hidden blade of the Yakuza. You appear innocent — your true allegiance is secret.',
        ability: 'No night kill. You are hidden support. You win with the Yakuza faction.',
        wakeAtNight: false,
        color: 'red',
        glowColor: '#dc2626',
    },
};
export function getRole(key) {
    return ROLES[key];
}
/**
 * Build a shuffled role deck entirely from room settings.
 * Citizens fill any remaining slots.
 */
export function buildRoleDeck(settings, playerCount, now = Date.now()) {
    const r = settings.roles;
    const deck = [];
    const push = (role, count) => {
        for (let i = 0; i < count; i++)
            deck.push(role);
    };
    push('mafia', r.mafia ?? 0);
    push('don', r.don ?? 0);
    push('sheriff', r.sheriff ?? 0);
    push('doctor', r.doctor ?? 0);
    push('bodyguard', r.bodyguard ?? 0);
    push('spy', r.spy ?? 0);
    push('vigilante', r.vigilante ?? 0);
    push('escort', r.escort ?? 0);
    push('maniac', r.maniac ?? 0);
    push('jester', r.jester ?? 0);
    push('cult_leader', r.cult_leader ?? 0);
    push('veteran', r.veteran ?? 0);
    push('tracker', r.tracker ?? 0);
    push('arsonist', r.arsonist ?? 0);
    push('mayor', r.mayor ?? 0);
    push('yakuza', r.yakuza ?? 0);
    push('shogun', r.shogun ?? 0);
    // Seasonal: Santa Claus asked for in February is simply not dealt.
    if (isMafiaNewYear(now))
        push('santa', Math.min(1, r.santa ?? 0));
    // Seasonal: a vampire asked for in November is simply not dealt.
    if (isMafiaHalloween(now)) {
        push('vampire', Math.min(1, r.vampire ?? 0));
        push('werewolf', Math.min(1, r.werewolf ?? 0));
    }
    while (deck.length < playerCount)
        deck.push('citizen');
    return shuffle(deck).slice(0, playerCount);
}
export function getTeam(role) {
    return ROLES[role].team;
}
export function isSuspiciousToSheriff(role) {
    // Yakuza checks suspicious; Shogun checks clean (hidden support)
    // Don appears innocent; cult_leader and arsonist are suspicious
    return role === 'mafia' || role === 'cult_leader' || role === 'arsonist' || role === 'yakuza' || role === 'vampire';
}
//# sourceMappingURL=roleService.js.map