import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { nowLine } from './agNow';
import { PHASE, HOWTO } from './agStrings';
import type { AgState, AgPhase } from '../../types/ag';

const room = (phase: AgPhase, role: 'lord' | 'peasant' | null): AgState => ({
  phase, myUserId: 'me', work: 'milk', players: [], estates: [{ id: 0, lord: role === 'lord' ? 'me' : 'l', peasants: role === 'peasant' ? ['me'] : ['p'], room: true, foreman: null, swapped: phase === 'swap' }],
  auction: { lot: 'p' }, penalty: null, stage: { speakers: ['p'], speaker: 'p', canVoteFor: role ? ['p'] : [], myVote: null }, event: { kind: 'fox', bowed: false }, thanks: { who: 'p', lords: ['l'] },
  me: { playing: !!role, role, estate: role ? 0 : null, ready: false, share: null, work: null, bribes: [], searched: null, trusted: false, sealed: null, revolt: null },
}) as unknown as AgState;

test('every phase tells every side what to do, in one short line', () => {
  for (const phase of Object.keys(PHASE) as AgPhase[]) for (const role of ['lord', 'peasant', null] as const) {
    const line = nowLine(room(phase, role));
    assert.ok(line.length > 4 && line.length <= 70, `${phase}/${role}: ${line}`);
  }
  for (const h of Object.values(HOWTO)) assert.ok(h.lines.length >= 3 && h.lines.length <= 4);
});

test('the lot is told to speak, the voter to vote, the thanked one to thank', () => {
  const lot = room('pitch', 'peasant'); (lot.auction as any).lot = 'me';
  assert.match(nowLine(lot), /ილაპარაკე/);
  assert.match(nowLine(room('vote', 'lord')), /მიეცი ხმა/);
  const t = room('thanks', 'peasant'); (t.thanks as any).who = 'me';
  assert.match(nowLine(t), /მადლობა, ბატონო/);
});
