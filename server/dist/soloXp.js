import { ok, err } from './types/index.js';
import { startRun, closeRun, awardRun } from './services/gameXp.js';
export function registerSoloXpHandlers(socket) {
    const me = () => socket.data.profileId ?? null;
    socket.on('solo:start', (data, cb) => {
        if (typeof cb !== 'function')
            return;
        const uid = me();
        // Nobody signed in: no run, and finishing is then a no-op on the phone. (A guest account earns XP like anybody, never level coins.)
        cb(ok({ runId: uid ? startRun(uid, String(data?.game ?? '')) : null }));
    });
    socket.on('solo:finish', async (data, cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        try {
            const uid = me();
            const run = uid ? closeRun(uid, String(data?.runId ?? ''), data?.won === true) : null;
            reply(ok({ xp: run ? await awardRun(run) : 0 }));
        }
        catch (e) {
            reply(err(e?.message ?? 'error'));
        }
    });
}
//# sourceMappingURL=soloXp.js.map