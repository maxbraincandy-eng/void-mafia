/**
 * Gifts v3, against a real PostgreSQL.
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/gifts.db.test.ts
 *
 * Money, sealed boxes and the one-time migration are exactly the places a mock would let a bug through.
 */
import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the gift tests';
if (url) process.env.DATABASE_URL = url;

type Db = typeof import('./db.js');
type G = typeof import('./services/giftService.js');
let db: Db;
let g: G;
let coins: typeof import('./services/coinService.js');
let community: typeof import('./services/communityService.js');

const A = 'gf_alice';
const B = 'gf_bob';
const C = 'gf_carol';
const ADMIN = 'gf_admin';
const SKULL = 'gift_skull'; // 50 coins, seeded
const CROWN = 'gift_crown'; // 500

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  await db.initializeDatabase();
  g = await import('./services/giftService.js');
  coins = await import('./services/coinService.js');
  community = await import('./services/communityService.js');
});
after(async () => { if (!url) return; await clean(); await db.sql.end({ timeout: 1 }); });

async function clean(): Promise<void> {
  await db.sql`DELETE FROM user_gifts WHERE from_user LIKE 'gf\\_%' OR to_user LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM player_gifts WHERE sender_id LIKE 'gf\\_%' OR recipient_id LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM hidden_gifts WHERE recipient_id LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM coin_transactions WHERE player_id LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM community_notifications WHERE player_id LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM friendships WHERE from_id LIKE 'gf\\_%'`;
  await db.sql`DELETE FROM players WHERE id LIKE 'gf\\_%'`;
}

beforeEach(async () => {
  if (!url) return;
  await clean();
  g._resetGiftLimiter();
  // public_id is set because initializeDatabase (re-run by the migration test) backfills any player without one.
  let n = 0;
  for (const [id, name, c] of [[A, 'Alice', 1000], [B, 'Bob', 0], [C, 'Carol', 0], [ADMIN, 'Admin', 0]] as const) {
    await db.sql`INSERT INTO players (id, username, avatar, coins, public_id, joined_at, last_seen_at) VALUES (${id}, ${name}, '🎩', ${c}, ${9_000_000 + n++}, ${Date.now()}, ${Date.now()})`;
  }
});

const balance = async (id: string) => Number((await db.sql`SELECT coins FROM players WHERE id = ${id}` as any[])[0].coins);

test('sending charges the price once, writes the ledger row and leaves a sealed box', { skip }, async () => {
  const r = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL, message: '  hi   there ' });
  assert.equal(r.newBalance, 950);
  assert.equal(await balance(A), 950);
  assert.equal(await balance(B), 0, 'the recipient is not paid, the gift is the product');
  assert.equal(r.gift.openedAt, null);
  assert.equal(r.gift.message, 'hi there');
  assert.equal(r.recipientUnread, 1);
  const tx = await db.sql`SELECT * FROM coin_transactions WHERE player_id = ${A} AND type = 'gift_sent'` as any[];
  assert.equal(tx.length, 1);
  assert.equal(Number(tx[0].amount), -50);
  assert.equal(Number(tx[0].balance_before), 1000);
  assert.equal(Number(tx[0].balance_after), 950);
});

test('a failed send takes nothing: too poor, unknown gift, unknown recipient', { skip }, async () => {
  await assert.rejects(g.sendUserGift({ senderId: B, recipientId: A, giftId: SKULL }), /ქოინ/);
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: B, giftId: 'nope' }), /ვერ მოიძებნა/);
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: 'gf_ghost', giftId: SKULL }), /მიმღები/);
  assert.equal(await balance(A), 1000);
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE from_user = ${A}` as any[])[0]).c, 0);
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM coin_transactions WHERE player_id = ${A}` as any[])[0]).c, 0);
});

test('two sends racing for the last coins: exactly one wins, the balance never goes negative', { skip }, async () => {
  await db.sql`UPDATE players SET coins = 60 WHERE id = ${A}`;
  const res = await Promise.allSettled([
    g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL }),
    g.sendUserGift({ senderId: A, recipientId: C, giftId: SKULL }),
  ]);
  assert.equal(res.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(await balance(A), 10);
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE from_user = ${A}` as any[])[0]).c, 1);
});

test('rules: not to yourself, not to a bot, not to someone who blocked you, 20 a minute', { skip }, async () => {
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: A, giftId: SKULL }), /საკუთარ/);
  await assert.rejects(g.sendUserGift({ senderId: null, recipientId: B, giftId: SKULL }), /ანგარიში/);
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: 'bot_1', giftId: SKULL }), /ვერ გაუგზავნი/);
  await db.sql`INSERT INTO friendships (id, from_id, to_id, status, created_at) VALUES ('gf_f1', ${B}, ${A}, 'blocked', ${Date.now()})`;
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL }), /ვერ გაუგზავნი/);
  // the block is one-way: Bob can still send to Alice
  await db.sql`UPDATE players SET coins = 500 WHERE id = ${B}`;
  await g.sendUserGift({ senderId: B, recipientId: A, giftId: SKULL });

  await db.sql`UPDATE players SET coins = 100000 WHERE id = ${A}`;
  g._resetGiftLimiter(); // the refused attempts above counted too
  const t = Date.now();
  for (let i = 0; i < 20; i++) await g.sendUserGift({ senderId: A, recipientId: C, giftId: SKULL, now: t + i });
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: C, giftId: SKULL, now: t + 30 }), /სწრაფად/);
});

test('a slur in the message is refused and costs nothing', { skip }, async () => {
  await assert.rejects(g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL, message: 'ძაღლიშვილი' }), /ფილტრ/);
  assert.equal(await balance(A), 1000);
});

test('sealed gifts are in the inbox and the unread count, and nowhere public', { skip }, async () => {
  await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL });
  await g.sendUserGift({ senderId: A, recipientId: B, giftId: CROWN });
  assert.equal(await g.getUnreadGiftCount(B), 2);
  assert.equal((await g.getInbox(B)).length, 2);
  assert.deepEqual((await g.getGiftsOf(B, C)).gifts, []);
  assert.equal((await g.getGiftsOf(B, C)).total, 0, 'not in the counts');
  assert.deepEqual((await g.getGiftsOf(B, B)).gifts, [], 'not even on their own display');
  assert.deepEqual(await g.getCollection(B), []);
  assert.equal(await g.getUnreadGiftCount(A), 0, 'the sender has nothing waiting');
});

test('opening sets opened_at once and is idempotent; only the recipient can open', { skip }, async () => {
  const { gift } = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL });
  await assert.rejects(g.openGift(C, gift.id), /ვერ მოიძებნა/);
  await assert.rejects(g.openGift(A, gift.id), /ვერ მოიძებნა/, 'the sender cannot open it for them');
  const first = await g.openGift(B, gift.id, 5000);
  assert.equal(first.firstOpen, true);
  assert.equal(first.gift.openedAt, 5000);
  assert.equal(first.unread, 0);
  const second = await g.openGift(B, gift.id, 9999);
  assert.equal(second.firstOpen, false);
  assert.equal(second.gift.openedAt, 5000, 'the time of the first opening stays');
  assert.equal((await g.getCollection(B)).length, 1);
  assert.equal((await g.getGiftsOf(B, C)).gifts.length, 1);
  assert.equal((await g.getGiftsOf(B, C)).total, 1);
});

test('open all opens every box, oldest first', { skip }, async () => {
  const t = Date.now();
  const one = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL, now: t });
  const two = await g.sendUserGift({ senderId: A, recipientId: B, giftId: CROWN, now: t + 10 });
  const r = await g.openAllGifts(B);
  assert.deepEqual(r.gifts.map(x => x.id), [one.gift.id, two.gift.id]);
  assert.equal(r.unread, 0);
  assert.deepEqual((await g.openAllGifts(B)).gifts, [], 'a second call has nothing left to open');
});

test('hiding: gone from others, still on the owner view and in the collection; sealed cannot be toggled', { skip }, async () => {
  const { gift } = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL });
  await assert.rejects(g.setGiftHidden(B, gift.id, true), /ვერ მოიძებნა/, 'sealed: nothing to hide');
  await g.openGift(B, gift.id);
  await g.setGiftHidden(B, gift.id, true);
  assert.equal((await g.getGiftsOf(B, C)).gifts.length, 0);
  assert.equal((await g.getGiftsOf(B, null)).gifts.length, 0);
  assert.equal((await g.getGiftsOf(B, C)).total, 0);
  const own = await g.getGiftsOf(B, B);
  assert.equal(own.gifts.length, 1);
  assert.equal(own.gifts[0].hidden, true);
  assert.equal((await g.getCollection(B))[0].hidden, true);
  await assert.rejects(g.setGiftHidden(C, gift.id, false), /ვერ მოიძებნა/, "not somebody else's");
  await g.setGiftHidden(B, gift.id, false);
  assert.equal((await g.getGiftsOf(B, C)).gifts.length, 1);
});

test('an anonymous sender is masked for everyone but the recipient and admins', { skip }, async () => {
  const { gift } = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL, anonymous: true });
  assert.equal(gift.senderName, 'Alice', 'the recipient sees who it is from');
  assert.equal(gift.anonymous, true);
  await g.openGift(B, gift.id);
  const asStranger = (await g.getGiftsOf(B, C)).gifts[0];
  assert.equal(asStranger.senderId, null);
  assert.equal(asStranger.senderName, 'ანონიმური');
  assert.equal(JSON.stringify(asStranger).includes('Alice'), false);
  assert.equal(JSON.stringify(asStranger).includes(A), false, 'the id does not leak either');
  assert.equal((await g.getGiftsOf(B, null)).gifts[0].senderId, null);
  assert.equal((await g.getGiftsOf(B, B)).gifts[0].senderName, 'Alice');
  assert.equal((await g.getGiftsOf(B, ADMIN, true)).gifts[0].senderName, 'Alice');
  const lb = await g.giftLeaderboard();
  assert.equal(lb.topGifters.some((x: any) => x.profileId === A), false, 'anonymous spending is not credited to a name');
});

test('a send writes the recipient a gift notification (the red dot)', { skip }, async () => {
  assert.equal(await community.getUnreadNotificationCount(B), 0);
  const r = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL, message: 'ჰეი' });
  assert.equal(r.notification?.type, 'gift');
  assert.ok(r.notification!.title.includes('Alice'));
  assert.equal(r.notification!.body, '');
  assert.equal(await community.getUnreadNotificationCount(B), 1);
  await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL });
  assert.equal(await community.getUnreadNotificationCount(B), 2);
});

test('an owner refund takes the gift back out of the inbox and the display', { skip }, async () => {
  const { gift } = await g.sendUserGift({ senderId: A, recipientId: B, giftId: SKULL });
  const [tx] = await db.sql`SELECT id FROM coin_transactions WHERE player_id = ${A} AND type = 'gift_sent'` as any[];
  await coins.refundGift(tx.id, ADMIN);
  assert.equal(await balance(A), 1000);
  assert.equal(await g.getUnreadGiftCount(B), 0);
  await assert.rejects(g.openGift(B, gift.id), /ვერ მოიძებნა/);
});

test('migration: v2 gifts become opened, visible gifts; runs once and is safe to repeat', { skip }, async () => {
  const t = 1_700_000_000_000;
  await db.sql`INSERT INTO player_gifts (id, recipient_id, sender_id, gift_id, message, transaction_id, created_at, sender_name, coin_cost)
               VALUES ('gf_old1', ${B}, ${A}, ${SKULL}, 'ძველი', 'tx1', ${t}, 'Alice', 50),
                      ('gf_old2', ${B}, ${A}, ${CROWN}, '', 'tx2', ${t + 1}, 'Alice', 500)`;
  await db.sql`INSERT INTO hidden_gifts (recipient_id, gift_id, hidden_at) VALUES (${B}, ${CROWN}, ${t})`;
  await db.sql`DELETE FROM app_settings WHERE key = 'gifts_v3_migrated'`;

  await db.initializeDatabase();
  const rows = await db.sql`SELECT * FROM user_gifts WHERE to_user = ${B} ORDER BY created_at` as any[];
  assert.equal(rows.length, 2);
  assert.equal(Number(rows[0].opened_at), t, 'opened_at = created_at');
  assert.equal(rows[0].hidden, false, 'a gift nobody hid stays visible');
  assert.equal(rows[0].message, 'ძველი');
  assert.equal(rows[0].anonymous, false);
  assert.equal(rows[1].hidden, true, 'what the player had already hidden stays hidden (still in their collection)');
  assert.equal((await g.getCollection(B)).length, 2);
  assert.equal(await g.getUnreadGiftCount(B), 0, 'nothing old shows up as a sealed box');
  assert.equal((await g.getGiftsOf(B, C)).gifts.length, 1);

  // Boot again: nothing doubles, and a gift the owner removed since is not brought back.
  await db.sql`DELETE FROM user_gifts WHERE id = 'gf_old1'`;
  await db.initializeDatabase();
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE to_user = ${B}` as any[])[0]).c, 1);
  // Even with the flag gone a repeat run does not duplicate (ON CONFLICT on the shared id).
  await db.sql`DELETE FROM app_settings WHERE key = 'gifts_v3_migrated'`;
  await db.initializeDatabase();
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE to_user = ${B}` as any[])[0]).c, 2);
  await db.initializeDatabase();
  assert.equal(((await db.sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE to_user = ${B}` as any[])[0]).c, 2);
});

test('admins can still make and edit gift types', { skip }, async () => {
  const IMG = 'data:image/png;base64,iVBORw0KGgo=';
  const made = await coins.createGift(ADMIN, { name: 'ტესტი', imageUrl: IMG, rarity: 'rare', stars: 3, price: 7 });
  try {
    const updated = await coins.updateGift(made.id, { price: 9, active: true });
    assert.equal(updated.price, 9);
    const r = await g.sendUserGift({ senderId: A, recipientId: B, giftId: made.id });
    assert.equal(r.giftId, made.id);
    assert.equal(r.gift.giftName, '', 'sealed: the box does not say what it holds');
    assert.equal(r.newBalance, 991);
    const opened = await g.openGift(B, r.gift.id);
    assert.equal(opened.gift.giftName, 'ტესტი');
    assert.equal(opened.gift.giftImageUrl, IMG);
    await coins.updateGift(made.id, { active: false });
    await assert.rejects(g.sendUserGift({ senderId: A, recipientId: B, giftId: made.id }), /მიუწვდომელია|ვერ მოიძებნა/);
  } finally {
    await db.sql`DELETE FROM user_gifts WHERE gift_id = ${made.id}`;
    await db.sql`DELETE FROM gift_catalog WHERE id = ${made.id}`;
  }
});

test('a new gift needs a picture (png/jpg/webp); a picture cannot be removed; legacy emoji gifts still edit', { skip }, async () => {
  const IMG = 'data:image/webp;base64,UklGRg==';
  await assert.rejects(coins.createGift(ADMIN, { name: 'x', rarity: 'rare', stars: 3, price: 7 }), /სურათი/);
  await assert.rejects(coins.createGift(ADMIN, { name: 'x', imageUrl: '   ', rarity: 'rare', stars: 3, price: 7 }), /სურათი/);
  await assert.rejects(coins.createGift(ADMIN, { name: 'x', imageUrl: '🎁', rarity: 'rare', stars: 3, price: 7 }), /სურათი/);
  await assert.rejects(coins.createGift(ADMIN, { name: 'x', imageUrl: 'data:text/html;base64,AAAA', rarity: 'rare', stars: 3, price: 7 }), /სურათი/);
  const made = await coins.createGift(ADMIN, { name: 'სურათიანი', imageUrl: IMG, rarity: 'common', stars: 1, price: 5 });
  try {
    assert.equal(made.imageUrl, IMG);
    await assert.rejects(coins.updateGift(made.id, { imageUrl: '' }), /სურათი/, 'cannot strip the picture');
    assert.equal((await coins.updateGift(made.id, { price: 6 })).imageUrl, IMG, 'other edits keep it');
    // the seeded emoji-only gift is still editable and still shows
    const legacy = await coins.updateGift(SKULL, { active: true });
    assert.equal(legacy.id, SKULL);
  } finally {
    await db.sql`DELETE FROM gift_catalog WHERE id = ${made.id}`;
  }
});

test('the gift notification (row, push) never says which gift; anonymous names nobody', { skip }, async () => {
  const named = await g.sendUserGift({ senderId: A, recipientId: B, giftId: CROWN, message: 'ჰეი' });
  const n = named.notification!;
  assert.equal(n.title, 'შენ მიიღე საჩუქარი 🎁 — Alice');
  assert.equal(n.body, '', 'no gift name in the body');
  const blob = JSON.stringify([n, named.gift]);
  const [crown] = await db.sql`SELECT name, image_url FROM gift_catalog WHERE id = ${CROWN}` as any[];
  assert.equal(blob.includes(CROWN), false, 'no gift id in the notification or the sealed box');
  assert.equal(blob.includes(crown.name), false, 'no gift name');
  assert.equal(named.gift.giftRarity, 'common', 'rarity is neutral while sealed');
  assert.equal(named.gift.giftImageUrl, '');
  // the stored row (and what the bell list reads) says the same
  const listed = (await community.listNotifications(B)).find(x => x.id === n.id)!;
  assert.equal(listed.body, '');
  // an older row that still carries a gift name is read back blank
  await db.sql`UPDATE community_notifications SET body = 'Void Bird' WHERE id = ${n.id}`;
  assert.equal((await community.listNotifications(B)).find(x => x.id === n.id)!.body, '');
  // anonymous: nobody is named, no actor avatar
  g._resetGiftLimiter();
  const anon = await g.sendUserGift({ senderId: A, recipientId: C, giftId: SKULL, anonymous: true });
  assert.equal(anon.notification!.title, 'ვიღაცამ გამოგიგზავნა საჩუქარი 🎁');
  assert.equal(anon.notification!.actorId, null);
  assert.equal(JSON.stringify(anon.notification).includes('Alice'), false);
  // the inbox the recipient pulls is sealed too
  const inbox = await g.getInbox(B);
  assert.equal(inbox[0].giftName, '');
  assert.equal(inbox[0].giftId, '');
});

test('recipient suggestions: friends, DMs, co-players and gift recipients, best first; no bots, blocked or self', { skip }, async () => {
  g._resetSuggestionCache();
  const now = Date.now();
  const D = 'gf_dave'; const E = 'gf_erin';
  let n = 50;
  for (const [id, name] of [[D, 'Dave'], [E, 'Erin']] as const) {
    await db.sql`INSERT INTO players (id, username, avatar, coins, public_id, joined_at, last_seen_at) VALUES (${id}, ${name}, '🎩', 0, ${9_000_000 + n++}, ${now}, ${now})`;
  }
  try {
    assert.deepEqual(await g.getGiftSuggestions(A, now), [], 'a newcomer has nobody yet');
    // Bob: accepted friend. Carol: a game together a while ago. Dave: DM yesterday. Erin: DM but blocked.
    await db.sql`INSERT INTO friendships (id, from_id, to_id, status, created_at) VALUES ('gf_f1', ${A}, ${B}, 'accepted', ${now - 2 * 86400000})`;
    await db.sql`INSERT INTO friendships (id, from_id, to_id, status, created_at) VALUES ('gf_f3', ${E}, ${A}, 'blocked', ${now})`;
    await db.sql`INSERT INTO conversations (id, participant1, participant2, last_message_at, created_at) VALUES ('gf_c2', ${A}, ${E}, ${now}, ${now})`;
    await db.sql`INSERT INTO game_history (id, room_code, started_at, ended_at, winner, day_reached, player_count) VALUES ('gf_g1', 'ZZZZ', ${now - 90 * 86400000}, ${now - 90 * 86400000}, 'town', 3, 3)`;
    for (const pid of [A, C, 'bot_x']) await db.sql`INSERT INTO game_players (game_id, player_id) VALUES ('gf_g1', ${pid})`;
    await db.sql`INSERT INTO conversations (id, participant1, participant2, last_message_at, created_at) VALUES ('gf_c1', ${A}, ${D}, ${now - 86400000}, ${now - 86400000})`;
    assert.deepEqual(await g.getGiftSuggestions(A, now + 1000), [], 'cached for a minute');
    g._resetSuggestionCache();
    const list = await g.getGiftSuggestions(A, now);
    const ids = list.map(x => x.id);
    assert.ok(ids.includes(B) && ids.includes(C) && ids.includes(D));
    assert.equal(ids.includes(A), false, 'not yourself');
    assert.equal(ids.some(i => i.startsWith('bot')), false, 'no bots');
    assert.equal(ids.includes(E), false, 'a blocked pair is hidden');
    assert.ok(ids.indexOf(B) < ids.indexOf(C) && ids.indexOf(D) < ids.indexOf(C), 'recent and close beats an old shared game');
    assert.equal(list[0].username.length > 0, true);
    // a gift to Carol moves her up and busts the cache
    g._resetGiftLimiter();
    await g.sendUserGift({ senderId: A, recipientId: C, giftId: SKULL });
    const after = (await g.getGiftSuggestions(A)).map(x => x.id);
    assert.ok(after.indexOf(C) < after.indexOf(D), 'a fresh gift moves its recipient up (and busts the cache)');
  } finally {
    await db.sql`DELETE FROM game_players WHERE game_id = 'gf_g1'`;
    await db.sql`DELETE FROM game_history WHERE id = 'gf_g1'`;
    await db.sql`DELETE FROM conversations WHERE id IN ('gf_c1', 'gf_c2')`;
    await db.sql`DELETE FROM friendships WHERE id LIKE 'gf\\_f%'`;
    await db.sql`DELETE FROM players WHERE id IN (${D}, ${E})`;
  }
});
