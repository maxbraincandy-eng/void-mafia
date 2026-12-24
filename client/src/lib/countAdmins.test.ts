import test from 'node:test';
import assert from 'node:assert/strict';
import { countAdmins } from './countAdmins';

const lv: Record<string, string | null> = { a: 'admin', o: 'owner', p: null };
const f = (id: string) => lv[id];

test('counts admins only: not owners, not plain players', () => assert.equal(countAdmins(['a', 'o', 'p'], f), 1));
test('an owner alone shows no admin at the table', () => assert.equal(countAdmins(['o'], f), 0));
test('ignores guests, bots, unknown ids', () => assert.equal(countAdmins([null, undefined, '', 'x', 'p'], f), 0));
test('an admin seen twice (player list + watcher list) counts once', () => assert.equal(countAdmins(['a', 'a', 'p'], f), 1));
test('empty -> 0', () => assert.equal(countAdmins([], f), 0));
