/**
 * სენსეის კუჭები — all of it in Georgian.
 *
 * It was asked for plainly: title, menus, buttons, levels, characters, dialogue, achievements and
 * jokes, every one of them in Georgian. The cheapest way to be sure a stray English word has not
 * crept into any of them is to read every string and refuse a Latin letter, so that is the test.
 *
 *   npx tsx --test src/components/sensei/senseiText.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import * as T from './senseiText.js';

/** Every string that can be read on screen. An `id` is how the code names a thing, never something shown. */
function strings(v: unknown, path = '', out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k !== 'id') strings(x, path ? `${path}.${k}` : k, out); }
  return out;
}

const ALL = strings({ ...T });

test('every string the player can read is Georgian: not one Latin letter in any of them', () => {
  assert.ok(ALL.length > 250, `only ${ALL.length} strings were found — the walk is not reaching them`);
  const bad = ALL.filter(([, s]) => /[A-Za-z]/.test(s));
  assert.deepEqual(bad, [], `Latin letters in: ${bad.map(([p, s]) => `${p} = "${s}"`).join(' | ')}`);
});

test('a string that is shown has Georgian letters in it (nothing is just punctuation or a number)', () => {
  const hollow = ALL.filter(([, s]) => s.trim().length > 0 && !/[ა-ჿ]/.test(s) && !/^[\d\s.,:;!?…‹›«»„“”—–-]*$/.test(s));
  assert.deepEqual(hollow, []);
});

test('the title, the currency and the counter are exactly as they were named', () => {
  assert.equal(T.TITLE, 'სენსეის კუჭები');
  assert.equal(T.CURRENCY, 'კუჭები');
  assert.equal(T.COUNTER, 'შეჭმული კუჭები');
});

test('five worlds of three stages, four bosses, and a line for every beat of the story', () => {
  assert.equal(T.WORLDS.length, 5);
  for (const w of T.WORLDS) { assert.equal(w.stages.length, 3); assert.ok(w.name && w.subtitle); for (const s of w.stages) assert.ok(s.name && s.blurb); }
  assert.deepEqual(T.WORLDS.map(w => w.name), ['ხინკლის სოფელი', 'ცომის მთები', 'წმინდა ხინკლის ტაძარი', 'მიწისქვეშა ცომის სამეფო', 'ლეგენდარული ხინკლის ციხესიმაგრე']);
  assert.equal(T.WORLD_INTRO.length, 5);
  assert.deepEqual(Object.keys(T.BOSSES).sort(), ['chef', 'dough', 'guardian', 'naz', 'soup']);
  for (const k of Object.keys(T.BOSSES) as Array<keyof typeof T.BOSSES>) {
    assert.ok(T.BOSS_DIALOGUE[k].intro.length >= 2 && T.BOSS_DIALOGUE[k].outro.length >= 2, `${k} has no speech`);
  }
  assert.ok(T.OPENING.length >= 5 && T.ENDING.length >= 5);
});

test('the opening says in so many words that he is not a master of anything', () => {
  const text = T.OPENING.map(l => l.text).join(' ');
  assert.ok(text.includes('კარატეს მასწავლებელი არ არის'));
  assert.ok(text.includes('ზედმეტსახელია'));
  assert.ok(text.includes('დიზელის ქუდი') && text.includes('კუჭები'));
});

test('Yavela has taken the grandmother\'s place everywhere: she is nowhere, and he is the one Sensei wants to make proud', () => {
  const grandma = ALL.filter(([, s]) => /ბებია|ბებო|ნინო/.test(s));
  assert.deepEqual(grandma, [], `the grandmother is still in: ${grandma.map(([p, s]) => `${p} = "${s}"`).join(' | ')}`);

  assert.equal(T.YAVELA, 'ყაველა');
  assert.equal(T.SHOP_SIGN, 'ყაველას მაღაზია');
  assert.equal(T.WORLDS[0]!.stages[0]!.name, T.SHOP_SIGN, 'the first stage is called what is written on the shop');

  // what he wants is said in the first minute, and paid off at the end
  const opening = T.OPENING.map(l => l.text).join(' ');
  assert.ok(opening.includes('ყაველამ მისით იამაყოს') && opening.includes('ეკლიფსებში შეიყვანოს'), 'the opening does not say what he wants');
  assert.ok(T.OPENING.some(l => l.who === T.YAVELA), 'Yavela does not speak in the opening');
  const ending = T.ENDING.filter(l => l.who === T.YAVELA).map(l => l.text).join(' ');
  assert.ok(ending.includes('ამაყი ვარ') && ending.includes('ეკლიფსებში'), 'the ending does not pay it off');
  assert.ok(T.WORLD_INTRO[0]!.some(l => l.who === T.YAVELA) && T.WORLD_INTRO[4]!.some(l => l.who === T.YAVELA), 'Yavela is not there to open the first world and the last');
  assert.ok(T.CREDITS.some(l => l.includes('ყაველას')), 'the credits do not thank him');

  // everybody who speaks is somebody the game knows
  const known = new Set<string>([T.SENSEI, T.YAVELA, T.UNCLE, T.NARRATOR, T.TOKO_NAME, ...Object.values(T.BOSSES).map(b => b.name)]);
  const speakers = [...T.OPENING, ...T.ALL_WORLD_INTRO.flat(), ...T.ENDING, ...Object.values(T.BOSS_DIALOGUE).flatMap(d => [...d.intro, ...d.outro])].map(l => l.who);
  assert.deepEqual(speakers.filter(w => !known.has(w)), []);
});

test('the cook who throws the tomatoes has a name, and it is written the way it was asked for', () => {
  assert.equal(T.CHEF_NAME, 'მზარეული მაზანა');
});

test('there are many ways to die and a joke for each', () => {
  for (const k of Object.keys(T.DEATHS) as Array<keyof typeof T.DEATHS>) assert.ok(T.DEATHS[k].length >= 2, `${k}: too few`);
  assert.ok(T.DEATHS.any.length >= 6);
  const all = Object.values(T.DEATHS).flat();
  assert.equal(new Set(all).size, all.length, 'the same joke twice');
});

test('achievements and abilities are well formed', () => {
  assert.equal(new Set(T.ACHIEVEMENTS.map(a => a.id)).size, T.ACHIEVEMENTS.length);
  assert.ok(T.ACHIEVEMENTS.length >= 15);
  assert.deepEqual(T.ABILITIES.map(a => a.id), ['double', 'glide', 'dash', 'spin']);
  assert.ok(T.ABILITIES.every((a, i, all) => i === 0 || a.at > all[i - 1]!.at), 'abilities are not in the order they unlock');
});

test('every boss says, as the fight begins, that the door stays shut until it has fallen — and the shut door says it again', () => {
  for (const k of Object.keys(T.BOSSES) as Array<keyof typeof T.BOSSES>) {
    const last = T.BOSS_DIALOGUE[k].intro[T.BOSS_DIALOGUE[k].intro.length - 1]!;
    assert.equal(last.who, T.NARRATOR, `${k}: the last line of the introduction is not the narrator's`);
    assert.ok(last.text.includes('კარი არ გაიღება') && last.text.includes('თავზე'), `${k}: it does not say what to do`);
    assert.ok(T.DOOR_SHUT[k].includes('კარი დაკეტილია'), `${k}: the shut door says nothing about itself`);
  }
  assert.ok(T.DOOR_SHUT.any.length > 5);
  assert.ok(T.UI.doorShut && T.UI.doorShutHint && T.UI.doorOpen && T.UI.bossHint);
  assert.ok(T.HELP.some(l => l.includes('კარი დაკეტილია')), 'the help does not mention the shut door');
});

test('the bright worlds: seven worlds in all, a line to open each, jokes for the dying, and a boss who shouts what she is', () => {
  assert.equal(T.ALL_WORLDS.length, 7);
  assert.deepEqual(T.ALL_WORLDS.slice(0, 5), T.WORLDS);
  for (const w of T.BONUS_WORLDS) { assert.equal(w.stages.length, 3); assert.ok(w.name && w.subtitle); for (const s of w.stages) assert.ok(s.name && s.blurb); }
  assert.equal(T.ALL_WORLD_INTRO.length, 7);
  assert.equal(T.TOKO_NAME, 'თოკო');
  assert.equal(T.BOSSES.naz.name, 'ნაზი');
  assert.equal(T.BOSSES.naz.hpLabel, 'ნაზი');
  assert.ok(T.NAZ_WOLF.startsWith('ნაზი') && T.NAZ_WOLF.includes('ვოლკი'));
  // she is a goth, and says so loudly, as the fight begins and as she turns
  const shouts = T.BOSS_DIALOGUE.naz.intro.filter(l => l.shout);
  assert.ok(shouts.length >= 1 && shouts.every(l => l.who === T.BOSSES.naz.name && l.text.includes('გოუთი ვარ!!!')));
  assert.equal(T.SHOUTS.naz.length, 2);
  assert.ok(T.SHOUTS.naz.every(s => s.includes('მე გოუთი ვარ!!!')));
  assert.ok(T.SHOUTS.naz[1]!.includes('უუუ'), 'the second one is a howl');
  assert.ok(T.BOSS_DIALOGUE.naz.intro.some(l => l.who === T.SENSEI) && T.BOSS_DIALOGUE.naz.outro.length >= 3);
  assert.ok(T.BOSS_DIALOGUE.naz.outro.some(l => l.who === T.TOKO_NAME), 'Toko should be there at the end');
  // the wolf
  assert.ok(T.BOSS_DIALOGUE.naz.outro.some(l => l.text.includes('ვოლკი')));
  const a = T.ACHIEVEMENTS.find(x => x.id === 'wolf')!;
  assert.equal(a.name, 'მგლის მძებნელი');
  assert.ok(T.ACHIEVEMENTS.some(x => x.id === 'bonus'));
});

test('the bright worlds joke about dying in their own way, each joke only once', () => {
  for (const k of Object.keys(T.FUN_DEATHS) as Array<keyof typeof T.FUN_DEATHS>) assert.ok(T.FUN_DEATHS[k].length >= 2, `${k}: too few`);
  assert.ok(T.FUN_DEATHS.any.length >= 4);
  assert.deepEqual(Object.keys(T.FUN_DEATHS).sort(), Object.keys(T.DEATHS).sort(), 'a way to die with no joke for the bright worlds');
  const all = [...Object.values(T.FUN_DEATHS).flat(), ...Object.values(T.DEATHS).flat()];
  assert.equal(new Set(all).size, all.length, 'the same joke twice');
});

test('the friends by the way say who they are, and what they say is a joke', () => {
  assert.ok(T.NPC_LINES.mazana.every(l => l.startsWith('მაზანა:')));
  assert.ok(T.NPC_LINES.toko.every(l => l.startsWith('თოკო:')));
  assert.ok(T.NPC_LINES.toko.some(l => l.includes('ქაშაყ')), 'Toko must mention a herring');
  assert.ok(T.NPC_LINES.mazana.some(l => l.includes('პომიდორ')), 'Mazana must mention a tomato');
  for (const k of ['levelSelect', 'finished', 'replay', 'bonusWorld', 'bonusLocked', 'needPrevious', 'replayNote'] as const) assert.ok(T.UI[k].length > 3, k);
  assert.equal(T.UI.levelSelect, 'დონეების არჩევა');
});
