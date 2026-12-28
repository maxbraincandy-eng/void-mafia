/**
 * Private rooms are switched off: with the flag as shipped, nothing can be made private, and nothing is refused.
 *
 *   npx tsx --test src/privateRoomsOff.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { bornPrivate, isClosed, markCreatePrivate, privateRoomsAllowed, setPrivacy, type PrivacyTable } from './services/tablePrivacy.js';
import { cleanSettings as mfnSettings, DEFAULT_SETTINGS as MFN } from './services/mfnCore.js';
import { cleanSettings as aucSettings, PLAIN_SETTINGS } from './services/aucCore.js';
import { createRoom, openUnlessAllowed } from './services/roomService.js';
import { createMatch as createJoker } from './services/jokerService.js';
import { PokerTableService } from './poker/services/tableService.js';

test('the switch is off', () => assert.equal(privateRoomsAllowed(), false));

test('a shared table is born open and the host cannot close it', () => {
  markCreatePrivate('uno', 'u', true);
  assert.deepEqual(bornPrivate('uno', 'u'), {});
  const m: PrivacyTable = { id: 'm', hostId: 'u' };
  assert.equal(setPrivacy(m, 'u', { isPrivate: true, allowWatch: true }), true);
  assert.equal(isClosed(m), false);
  assert.equal(m.wasPrivate, undefined);
});

test('mafia (classic, hosted settings), mfn and joker are made open', () => {
  const room = createRoom('s', 'H', null, { isPrivate: true, password: 'x' });
  assert.equal(isClosed(room), false);
  room.settings.password = 'x';
  openUnlessAllowed(room.settings);
  assert.equal(isClosed(room), false);
  assert.equal(mfnSettings({ isPrivate: true }, { ...MFN, isPrivate: true }).isPrivate, false);
  const joker = createJoker(
    { userId: 'j', socketId: 's', username: 'J' } as never,
    { mode: 'classic', bonusEnabled: true, spectatorsAllowed: true, privateTable: true, khishtiPenalty: 200 },
  );
  assert.equal(isClosed(joker), false);
});

test('a poker table takes neither the flag nor a password', () => {
  const svc = new PokerTableService({ emit: () => {} } as never);
  const t = svc.createTable({ playerId: 'p', name: 'P' } as never, { isPrivate: true, password: 'x' });
  assert.equal(isClosed(t), false);
});

test('the auction vote stays off, whatever was sent or saved', () => {
  assert.equal(aucSettings({ people: true }, PLAIN_SETTINGS).people, false);
  assert.equal(aucSettings({}, { ...PLAIN_SETTINGS, people: true }).people, false);
});
