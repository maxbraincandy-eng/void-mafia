/**
 * The owner's stealth, at every table that lists who is watching.
 *
 * Mod Control → Stealth (Invisible / Ghost) hid the owner from the online count and from friends — and from no
 * table at all: a game that listed or counted its watchers listed and counted them. Each of these games has its
 * own list and its own count, so each is checked on its own, the same way: a watcher the others may see is shown
 * and counted; the owner watching in stealth is neither — and still has the table's screen like any watcher;
 * and when stealth goes off they are shown again.
 *
 *   npx tsx --test src/services/stealthWatchers.test.ts
 */

import { test, after } from 'node:test';
import { strict as assert } from 'assert';

import { setInvisible, setGhost, _resetStealthForTests } from '../lib/stealth.js';
import * as alias from './aliasService.js';
import * as lies from './liesService.js';
import * as draw from './drawService.js';
import * as codenames from './codenamesService.js';
import * as spyfall from './spyfallService.js';
import * as www from './wwwService.js';
import * as yavela from './yavelaService.js';
import * as sensei from './senseiCoopService.js';

after(() => _resetStealthForTests());

interface Adapter {
  name: string;
  /** A table with a host who is there. Returns what the other calls need. */
  make(tag: string): any;
  /** Sit `who` down to watch. */
  watch(t: any, who: string): any;
  /** What the viewer is sent: the people shown as watching, and whether the viewer is told they are one. */
  view(t: any, viewer: string): { watching: string[]; amSpectator?: boolean };
  /** The hub's list of tables that can be watched: how many watchers this table is said to have. */
  counted(t: any): number;
}

const ids = (list: Array<{ userId: string }>) => list.map(w => w.userId).sort();

const ADAPTERS: Adapter[] = [
  {
    name: 'ალიასი',
    make: tag => alias.createMatch(`${tag}_host`, `${tag}_sh`, 'Host', {}),
    watch: (m, who) => alias.spectateMatch(m.id, who, `s_${who}`, who),
    view: (m, v) => { const s = alias.getSafeState(m, v); return { watching: ids(s.spectators), amSpectator: s.amSpectator }; },
    counted: m => alias.listWatchable().find(i => i.id === m.id)?.spectatorCount ?? -1,
  },
  ...([['ტყუილების ოსტატი', lies], ['დახაზე', draw], ['Codenames', codenames], ['ჯაშუში', spyfall]] as const).map(([name, svc]): Adapter => ({
    name,
    make: (tag: string) => (svc as any).createMatch(`${tag}_host`, `${tag}_sh`, 'Host', {}),
    watch: (m: any, who: string) => (svc as any).spectateMatch(m.id, who, `s_${who}`, who),
    view: (m: any, v: string) => { const s = (svc as any).getSafeState(m, v); return { watching: ids(s.spectators), amSpectator: s.amSpectator }; },
    counted: (m: any) => (svc as any).listWatchable().find((i: any) => i.id === m.id)?.spectatorCount ?? -1,
  })),
  {
    name: 'რა? სად? როდის?',
    make: tag => www.createMatch(`${tag}_host`, `${tag}_sh`, 'Host', {}),
    watch: (m, who) => www.spectateMatch(m.id, who, `s_${who}`, who),
    view: (m, v) => { const s = www.toPublic(m, v); return { watching: ids(s.spectators), amSpectator: s.amSpectator }; },
    counted: m => www.listWatchable().find(i => i.id === m.id)?.spectatorCount ?? -1,
  },
  {
    name: 'ყაველას თავგადასავალი',
    make: tag => yavela.createMatch(`${tag}_host`, `${tag}_sh`, 'Host'),
    watch: (m, who) => yavela.spectateMatch(m.code, who, `s_${who}`, who),
    view: m => ({ watching: ids(yavela.publicView(m).spectators) }),
    counted: m => yavela.listWatchable().find(i => i.id === m.id)?.spectatorCount ?? -1,
  },
  {
    name: 'სენსეის კუჭები',
    make: tag => sensei.createRoom(`${tag}_host`, `${tag}_sh`, 'Host'),
    watch: (r, who) => sensei.spectateRoom(r.code, who, `s_${who}`, who),
    view: r => ({ watching: ids(sensei.publicView(r).spectators) }),
    counted: r => sensei.listWatchable().find(i => i.id === r.id)?.spectatorCount ?? -1,
  },
];

for (const g of ADAPTERS) {
  test(`${g.name}: the owner watching in stealth is not listed and not counted — and has the screen like any watcher`, () => {
    _resetStealthForTests();
    const tag = `st${ADAPTERS.indexOf(g)}`;
    const t = g.make(tag);
    const ann = `${tag}_ann`, owner = `${tag}_owner`, host = `${tag}_host`;
    assert.ok(g.watch(t, ann), 'a watcher was not let in');
    assert.ok(g.watch(t, owner), 'the owner was not let in');

    // Nobody in stealth yet: both are shown, both counted.
    assert.deepEqual(g.view(t, host).watching, [ann, owner].sort(), 'a watcher was missing from the list');
    assert.equal(g.counted(t), 2);

    // The owner switches Invisible on.
    setInvisible(owner, true);
    assert.deepEqual(g.view(t, host).watching, [ann], 'the owner is listed to a player');
    assert.deepEqual(g.view(t, ann).watching, [ann], 'the owner is listed to another watcher');
    assert.equal(g.counted(t), 1, 'the owner is counted in the hub\'s list');
    const mine = g.view(t, owner);
    assert.deepEqual(mine.watching, [ann], 'the owner was shown themselves (or lost the table\'s screen)');
    if (mine.amSpectator !== undefined) assert.equal(mine.amSpectator, true, 'the owner was no longer a watcher at the table');

    // Off again: shown again.
    setInvisible(owner, false);
    assert.deepEqual(g.view(t, host).watching, [ann, owner].sort());
    assert.equal(g.counted(t), 2);

    // Ghost Mode (which forces Invisible on) hides in the same way.
    setGhost(owner, true);
    assert.deepEqual(g.view(t, host).watching, [ann], 'ghost mode did not hide the owner');
    assert.equal(g.counted(t), 1);
  });
}
