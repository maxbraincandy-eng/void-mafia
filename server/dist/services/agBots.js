/**
 * 🤖 The owner's test company: a bot in every role, playing through the same actions a person's buttons call, each after a short
 * human-like pause. It runs beside `advance` (ag.ts calls both), so a bot can never hold the table up: every phase still has its clock.
 */
import * as G from './agService.js';
import { SHOUTS, REPLIES, BOT_PITCH, BOT_EXCUSE, BOT_SHAIRI, BOT_TOAST, BOT_SOUND, BOT_CHALLENGE, BOT_REPORT } from './agPhrases.js';
import { isTableBot } from './tableBots.js';
let rnd = Math.random;
export function _setBotRng(fn) { rnd = fn ?? Math.random; }
const pick = (a) => a[Math.floor(rnd() * a.length)];
/** Units of work a second, by the kind of work (a middling pair of thumbs). */
const PACE = { milk: 2.6, hoe: 2.3, grape: 2.1 };
const lastWork = new WeakMap();
export function botsAct(m, now) {
    const g = m.game;
    if (m.status !== 'play' || !g || !g.bots)
        return false;
    const T = G.timingOf();
    const bots = g.order.filter(id => isTableBot(id) && m.players.some(p => p.userId === id && !p.left));
    if (!bots.length)
        return false;
    let did = false;
    const mark = (r) => { if (r.ok)
        did = true; };
    /** True the first time `key` is due: its moment is picked when first asked and kept until the phase changes. */
    const when = (key, min, max) => {
        if (g.botDone.has(key))
            return false;
        const at = g.botAt.get(key);
        if (at === undefined) {
            g.botAt.set(key, now + Math.floor((min + rnd() * (max - min)) * T.botPace));
            return false;
        }
        if (now < at)
            return false;
        g.botDone.add(key);
        return true;
    };
    const lords = bots.filter(id => g.estates.some(e => e.lord === id));
    const peasants = bots.filter(id => g.estates.some(e => e.peasants.includes(id)));
    const estate = (id) => G.estateOf(g, id);
    const bubble = (id, text, clip) => { G.botSay(m, id, text, clip); did = true; };
    // A shouted-at bot answers.
    for (const id of bots) {
        const s = g.people[id].shout;
        if (s && !s.replied && when(`re:${s.n}`, 900, 2600))
            mark(G.reply(m.id, id, pick(REPLIES).id, now));
    }
    // Secret tasks are "done" now and then.
    for (const id of bots)
        if (g.people[id].task && !g.people[id].task.claimed && (m.phase === 'work' || m.phase === 'report') && when(`task:${id}`, 3000, 9000) && rnd() < 0.5)
            mark(G.claimTask(m.id, id));
    switch (m.phase) {
        case 'roles':
        case 'season':
            for (const id of bots)
                if (!g.cont.has(id) && when(`ok:${id}`, 1000, 3000))
                    mark(G.ready(m.id, id));
            break;
        case 'pitch':
        case 'bid': {
            const a = g.auction, lot = a.queue[a.at];
            if (isTableBot(lot) && m.phase === 'pitch' && when('pitch', 500, 1200))
                bubble(lot, pick(BOT_PITCH));
            for (const id of lords) {
                const e = estate(id);
                if (a.bidder === e.id || a.passed.has(e.id) || !G.hasRoom(g, e) || !when(`bid:${id}:${a.bid}`, 900, 3000))
                    continue;
                // What this peasant is worth to this bot: the same all through the lot.
                const worth = 8 + ((a.at * 13 + e.id * 7 + g.uid.charCodeAt(a.at % 16)) % 32);
                const next = a.bid + (rnd() < 0.3 ? 15 : 5);
                if (next <= Math.min(worth, e.gold))
                    mark(G.bid(m.id, id, next, now));
                else
                    mark(G.pass(m.id, id));
            }
            break;
        }
        case 'assign':
            for (const id of lords)
                if (!estate(id).assigned && estate(id).peasants.length && when(`f:${id}`, 1200, 4000))
                    mark(G.foreman(m.id, id, pick(estate(id).peasants)));
            break;
        case 'work': {
            const dt = Math.min(1000, now - (lastWork.get(g) ?? now));
            for (const id of peasants) {
                G.botWork(m, id, PACE[G.workOf(g.season)] * (0.7 + rnd() * 0.6) * dt / 1000, now);
                const w = g.people[id].work;
                if (w?.trick?.kind === 'goat' && when(`goat:${id}:${w.trick.until}`, 1500, 3000)) {
                    w.trick = null;
                    did = true;
                }
            }
            for (const id of lords) {
                const e = estate(id);
                const sleeper = e.peasants.find(p => g.people[p].work?.dozing != null);
                if (sleeper && when(`wake:${sleeper}:${g.people[sleeper].work.dozing}`, 1500, 4500))
                    mark(G.shout(m.id, id, sleeper, pick(SHOUTS).id, now));
                // And one shout a season for good measure, at a real person if he has one: that is what is being tried.
                if (!sleeper && e.peasants.length && when(`hail:${id}`, T.work * 0.25 / T.botPace, T.work * 0.45 / T.botPace)) {
                    const people = e.peasants.filter(p => !isTableBot(p));
                    mark(G.shout(m.id, id, pick(people.length ? people : e.peasants), pick(SHOUTS).id, now));
                }
                const rivals = g.estates.filter(x => x !== e).flatMap(x => x.peasants);
                if (rivals.length && when(`trick:${id}`, T.work * 0.2 / T.botPace, T.work * 0.7 / T.botPace))
                    mark(G.trick(m.id, id, pick(rivals), pick(['wasps', 'goat', 'fog']), now));
                if (rivals.length && when(`whim:${id}`, T.work * 0.4 / T.botPace, T.work * 0.9 / T.botPace) && rnd() < 0.25)
                    mark(G.violation(m.id, id, pick(rivals), now));
            }
            break;
        }
        case 'event': {
            const ev = g.event, t = now - ev.startAt;
            for (const id of bots) {
                const hit = () => mark(G.eventTap(m.id, id, { t, cell: G.foxAt(ev.seed, t) }, now));
                if (ev.kind === 'king') {
                    if (t >= ev.arriveAt && ev.last[id] === undefined && when(`bow:${id}`, 400, 2200) && rnd() < 0.9)
                        hit();
                }
                else if (ev.kind === 'fox') {
                    const k = Math.floor(t / G.FOX_MS);
                    if (when(`fox:${id}:${k}`, 300, 800) && rnd() < 0.55)
                        hit();
                }
                // Buckets and covers: the next one a moment after the last.
                else {
                    const n = ev.mine[id] ?? 0;
                    if (when(`hit:${id}:${n}`, 300, 600))
                        hit();
                }
            }
            break;
        }
        case 'share':
            for (const id of peasants)
                if (g.people[id].work && g.people[id].share === null && when(`sh:${id}`, 1200, 5000))
                    mark(G.share(m.id, id, rnd() < 0.45 ? 0 : rnd() < 0.6 ? 1 : 2));
            break;
        case 'report': {
            for (const id of peasants) {
                if (when(`rep:${id}`, 1500, 9000)) {
                    const d = g.people[id];
                    // Says a number; not always the true one.
                    if (d.work)
                        bubble(id, BOT_REPORT(Math.round(d.work.units * (rnd() < 0.4 ? 0.7 : 1))));
                    if (d.sack >= 5 && rnd() < 0.3)
                        mark(G.bribe(m.id, id, 5));
                }
            }
            for (const id of lords) {
                const e = estate(id);
                for (const [who, b] of Object.entries(e.bribes))
                    if (b.status === 'offer' && when(`br:${who}`, 2000, 4000))
                        mark(G.bribeAnswer(m.id, id, who, rnd() < 0.5));
                if (!e.search && !e.trusted && when(`search:${id}`, 8000, 14000)) {
                    const open = e.peasants.filter(p => e.bribes[p]?.status !== 'yes' && m.players.some(q => q.userId === p && !q.left));
                    mark(open.length && rnd() < 0.65 ? G.search(m.id, id, pick(open)) : G.trust(m.id, id));
                }
            }
            break;
        }
        case 'penalty': {
            const p = g.penalties[g.penAt];
            if (!p)
                break;
            if (p.peasant && isTableBot(p.peasant)) {
                if (p.chosen === null && when('pick', 1500, 3500))
                    mark(G.pickChallenge(m.id, p.peasant, pick(p.options)));
                if (p.chosen !== null && when('done', 9000, 12000))
                    mark(G.challengeDone(m.id, p.peasant, now));
            }
            if (isTableBot(p.lord) && p.chosen !== null) {
                if (when('perform', 1200, 2500))
                    bubble(p.lord, pick(BOT_CHALLENGE));
                if (when('over', 10000, 13000))
                    mark(G.challengeDone(m.id, p.lord, now));
            }
            break;
        }
        case 'revolt':
            for (const id of peasants)
                if (g.revolt[id] === undefined && when(`rv:${id}`, 1200, 5000))
                    G.revoltVote(m.id, id, rnd() < 0.65).ok && (did = true);
            break;
        case 'swap':
            for (const e of g.estates.filter(x => x.swapped)) {
                const mob = e.peasants.filter(id => isTableBot(id));
                const p = g.penalties.find(q => q.kind === 'revolt' && q.estate === e.id);
                const people = e.peasants.some(id => !isTableBot(id));
                if (mob.length && p?.chosen === null && when(`sp:${e.id}`, people ? 6000 : 2000, people ? 7000 : 4000))
                    mark(G.pickChallenge(m.id, mob[0], pick(p.options)));
                for (const id of mob)
                    if (when(`ss:${id}`, 3000, 20000))
                        mark(G.shout(m.id, id, e.lord, pick(SHOUTS).id, now));
                if (isTableBot(e.lord) && when(`sl:${e.id}`, 5000, 8000))
                    bubble(e.lord, pick(BOT_CHALLENGE));
                if (mob.length && !people && !g.swapDone.has(e.id) && when(`sd:${e.id}`, 14000, 18000))
                    mark(G.challengeDone(m.id, mob[0], now));
            }
            break;
        case 'speak': {
            const s = g.stage, who = s.speakers[s.at];
            if (!isTableBot(who))
                break;
            if (when('line', 700, 1500)) {
                if (s.type === 'animal')
                    bubble(who, BOT_SOUND[s.animal] ?? '…', s.animal === 'ძროხა' ? 'sfx_cow' : s.animal === 'თხა' ? 'sfx_goat' : undefined);
                else
                    bubble(who, s.type === 'toast' ? BOT_TOAST(s.words) : s.type === 'excuse' ? pick(BOT_EXCUSE) : pick(BOT_SHAIRI));
            }
            if (when('enough', 6000, 7500))
                mark(G.speakDone(m.id, who, now));
            break;
        }
        case 'vote': {
            const s = g.stage;
            for (const id of bots) {
                const can = s.speakers.filter(p => G.mayVoteFor(m, id, p));
                if (!can.length || s.votes[id] !== undefined || !when(`v:${id}`, 1200, 5000))
                    continue;
                const choice = s.type === 'shairoba' ? pick(can) : s.type === 'animal' ? (rnd() < 0.65 ? s.animal : pick(s.options)) : rnd() < 0.7 ? 'yes' : 'no';
                mark(G.stageVote(m.id, id, choice));
            }
            break;
        }
        case 'seal':
            for (const id of lords)
                if (g.seals[id] === undefined && when(`seal:${id}`, 2500, 5000)) {
                    const c = G.sealable(m, id);
                    mark(G.seal(m.id, id, c.length ? pick(c) : null, now));
                }
            break;
        case 'thanks': {
            const who = g.thanks[g.thanksAt];
            if (!isTableBot(who))
                break;
            if (when('ty', 1500, 2500))
                mark(G.thank(m.id, who));
            if (when('tyd', 6500, 8000))
                mark(G.thanksDone(m.id, who, now));
            break;
        }
        default: break;
    }
    lastWork.set(g, now);
    return did;
}
//# sourceMappingURL=agBots.js.map