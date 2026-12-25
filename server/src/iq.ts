/**
 * VOID IQ — socket handlers. Test delivery, server-authoritative scoring,
 * leaderboard, personal status, and public profile snapshots.
 * Follows the game-module pattern: registerIQHandlers(io, socket).
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import { assembleTest, totalQuestions } from './services/iqBank.js';
import { scoreTest, type IQAnswer } from './services/iqScoring.js';
import {
  cooldownRemaining, recordAttempt, getLeaderboard, getMyStatus, getPublicProfile,
  isModerator, modRemoveUser, IQ_COOLDOWN_MS, type IQScope,
} from './services/iqService.js';

import { awardRun } from './services/gameXp.js';

const IQ_MIN_MS = 120_000;

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

function userId(socket: AppSocket): string { return socket.data.profileId ?? socket.id; }

const DISCLAIMER =
  'ეს ონლაინ შეფასება იძლევა კოგნიტური შესაძლებლობების სავარაუდო შეფასებას ლოგიკის, ' +
  'პატერნების ამოცნობის, რიცხვითი, სივრცითი და ვერბალური ამოცანების საფუძველზე. ' +
  'ეს არ არის კლინიკური ან პროფესიონალურად ჩატარებული IQ გამოცდა.';

const VALID_SCOPES: IQScope[] = ['all', 'global', 'weekly', 'monthly', 'friends', 'clan'];

export function registerIQHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  /** When the test was handed out: XP needs a real sitting behind it. */
  let startedAt = 0;

  // Begin a test — gated by the retake cooldown (moderators exempt).
  socket.on('iq:start' as any, async (cb: (r: any) => void) => {
    try {
      const id = uid();
      const mod = await isModerator(id);
      const remaining = await cooldownRemaining(id, mod);
      if (remaining > 0) {
        return cb(ok({ available: false, retakeInMs: remaining, cooldownMs: IQ_COOLDOWN_MS, disclaimer: DISCLAIMER }));
      }
      const test = assembleTest();
      startedAt = Date.now();
      cb(ok({ available: true, test, total: test.length, disclaimer: DISCLAIMER }));
    } catch (e: any) { cb(err(e.message)); }
  });

  // Submit answers — scored on the server; the client-claimed score is ignored.
  socket.on('iq:submit' as any, async (data: any, cb: (r: any) => void) => {
    try {
      const id = uid();
      const mod = await isModerator(id);
      const remaining = await cooldownRemaining(id, mod);
      if (remaining > 0) return cb(err('cooldown'));

      const rawAnswers = Array.isArray(data?.answers) ? data.answers : [];
      const answers: IQAnswer[] = rawAnswers.slice(0, 200).map((a: any) => ({
        questionId: String(a?.questionId ?? ''),
        optionId: a?.optionId == null ? null : String(a.optionId),
        timeMs: Math.max(0, Math.min(3_600_000, Number(a?.timeMs ?? 0))),
      }));
      const meta = {
        totalMs: Math.max(0, Math.min(6 * 3_600_000, Number(data?.meta?.totalMs ?? 0))),
        tabBlurs: Math.max(0, Math.min(9999, Number(data?.meta?.tabBlurs ?? 0))),
        startedAt: Number(data?.meta?.startedAt ?? Date.now()),
      };

      const result = scoreTest(answers, meta);
      const { id: attemptId, isHighest, rank } = await recordAttempt(id, result);

      cb(ok({ attemptId, isHighest, rank, disclaimer: DISCLAIMER, ...result }));
      const began = startedAt; startedAt = 0;
      if (began && Date.now() - began >= IQ_MIN_MS && result.answered >= result.total * 0.7) {
        await awardRun({ userId: id, game: 'voidiq', outcome: result.verified ? 'win' : 'played', ref: `iq:${attemptId}` });
      }
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('iq:leaderboard' as any, async (data: any, cb: (r: any) => void) => {
    try {
      const scopeRaw = String(data?.scope ?? 'all') as IQScope;
      const scope: IQScope = VALID_SCOPES.includes(scopeRaw) ? scopeRaw : 'all';
      const rows = await getLeaderboard(scope, uid());
      const me = rows.find(r => r.userId === uid()) ?? null;
      cb(ok({ scope, rows, myRow: me }));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('iq:me' as any, async (cb: (r: any) => void) => {
    try {
      const id = uid();
      const mod = await isModerator(id);
      const status = await getMyStatus(id, mod);
      cb(ok({ ...status, totalQuestions: totalQuestions() }));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('iq:profile' as any, async (data: any, cb: (r: any) => void) => {
    try {
      const targetId = String(data?.userId ?? '');
      if (!targetId) return cb(err('No user'));
      cb(ok(await getPublicProfile(targetId)));
    } catch (e: any) { cb(err(e.message)); }
  });

  // Moderator: remove a player from the IQ leaderboard (deletes their attempts).
  socket.on('iq:mod_remove' as any, async (data: any, cb: (r: any) => void) => {
    try {
      const res = await modRemoveUser(uid(), String(data?.userId ?? ''));
      cb(ok(res));
    } catch (e: any) { cb(err(e.message)); }
  });
}
