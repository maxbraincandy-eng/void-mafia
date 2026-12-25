/**
 * დებილების ტესტი — socket handlers.
 *
 * Three events: draw a test, submit it, read the board. Follows the same shape
 * as the other game modules — `registerDumbHandlers(io, socket)` — so it hangs
 * off the connection with everything else.
 *
 * The questions go out WITHOUT their answers and the score is computed here.
 * That is the only thing in this file that matters for the leaderboard to mean
 * anything: a client that could see the answers, or report its own score, would
 * turn the board into a list of who looked.
 */
import { ok, err, } from './types/index.js';
import { drawTest, publicOf, QUESTIONS_PER_TEST, CATEGORIES, asCategory } from './services/dumbBank.js';
import { submitAttempt, getLeaderboard, getStatus, getCategoryBests, } from './services/dumbService.js';
import { awardRun } from './services/gameXp.js';
const DUMB_MIN_MS = 30000;
export function registerDumbHandlers(_io, socket) {
    const uid = () => String(socket.data.profileId ?? socket.id);
    /** When the test on the screen was handed out: XP needs a real run behind it (one award each). */
    let startedAt = 0;
    /**
     * The picker's contents.
     *
     * Sent rather than hardcoded in the client so the counts are the real pool
     * sizes — a screen promising "26 კითხვა" while the bank holds 20 is worse
     * than one that promises nothing.
     */
    socket.on('dumb:categories', async (payload, cb) => {
        const ack = typeof payload === 'function' ? payload : cb;
        if (typeof ack !== 'function')
            return;
        try {
            ack(ok({
                categories: CATEGORIES,
                perTest: QUESTIONS_PER_TEST,
                mine: await getCategoryBests(uid()),
            }));
        }
        catch (e) {
            ack(err(e?.message ?? 'Failed.'));
        }
    });
    /** A fresh twelve from the chosen category, avoiding this player's last run. */
    socket.on('dumb:start', async (payload, cb) => {
        const ack = typeof payload === 'function' ? payload : cb;
        if (typeof ack !== 'function')
            return;
        try {
            const category = asCategory(payload?.category);
            const status = await getStatus(uid(), category);
            const test = drawTest(status.lastQuestionIds, category);
            startedAt = Date.now();
            ack(ok({
                questions: test.map(publicOf),
                total: test.length,
                perTest: QUESTIONS_PER_TEST,
                category,
                bankSize: status.bankSize,
                best: status.best,
                plays: status.plays,
            }));
        }
        catch (e) {
            ack(err(e?.message ?? 'ვერ დაიწყო'));
        }
    });
    /** Scored here. The client's own opinion of its score is never asked for. */
    socket.on('dumb:submit', async (data, cb) => {
        if (typeof cb !== 'function')
            return;
        try {
            const raw = Array.isArray(data?.answers) ? data.answers : [];
            const answers = raw.slice(0, 60).map((a) => ({
                questionId: String(a?.questionId ?? ''),
                optionId: a?.optionId == null ? null : String(a.optionId),
            }));
            const result = await submitAttempt(uid(), answers, Number(data?.durationMs ?? 0));
            const began = startedAt;
            startedAt = 0;
            cb(ok(result));
            const answered = result.breakdown.filter(b => b.chosen !== null).length;
            if (began && Date.now() - began >= DUMB_MIN_MS && answered >= QUESTIONS_PER_TEST * 0.7) {
                await awardRun({ userId: uid(), game: 'dumbtest', outcome: result.correct >= result.total * 0.75 ? 'win' : 'played', ref: `dumb:${result.id}` });
            }
        }
        catch (e) {
            cb(err(e?.message ?? 'ვერ შეფასდა'));
        }
    });
    socket.on('dumb:leaderboard', async (payload, cb) => {
        const ack = typeof payload === 'function' ? payload : cb;
        if (typeof ack !== 'function')
            return;
        try {
            const me = socket.data.profileId ?? null;
            const category = asCategory(payload?.category);
            ack(ok({
                category,
                rows: await getLeaderboard(me, category, Number(payload?.limit ?? 50)),
                me: me ? await getStatus(me, category) : null,
            }));
        }
        catch (e) {
            ack(err(e?.message ?? 'Failed.'));
        }
    });
}
//# sourceMappingURL=dumbTest.js.map