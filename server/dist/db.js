import postgres from 'postgres';
import { LEVEL_THRESHOLDS, FIRST_REWARD_LEVEL } from './services/levels.js';
// ── Connection ──────────────────────────────────────────────────────────
// Railway PostgreSQL plugin can inject the URL under several variable names.
// DATABASE_PRIVATE_URL is the internal-network URL (preferred for Railway).
// Some Railway plugin versions inject individual PG* vars instead of a URL.
function buildDatabaseUrl() {
    if (process.env.DATABASE_PRIVATE_URL) {
        console.log('[Database] source = DATABASE_PRIVATE_URL');
        return process.env.DATABASE_PRIVATE_URL;
    }
    if (process.env.DATABASE_URL) {
        console.log('[Database] source = DATABASE_URL');
        return process.env.DATABASE_URL;
    }
    if (process.env.POSTGRES_URL) {
        console.log('[Database] source = POSTGRES_URL');
        return process.env.POSTGRES_URL;
    }
    if (process.env.POSTGRES_PRIVATE_URL) {
        console.log('[Database] source = POSTGRES_PRIVATE_URL');
        return process.env.POSTGRES_PRIVATE_URL;
    }
    if (process.env.RAILWAY_DATABASE_URL) {
        console.log('[Database] source = RAILWAY_DATABASE_URL');
        return process.env.RAILWAY_DATABASE_URL;
    }
    // Build URL from individual PG* vars (Railway newer plugin format)
    const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
    if (PGHOST && PGDATABASE && PGUSER) {
        const pass = PGPASSWORD ? `:${encodeURIComponent(PGPASSWORD)}` : '';
        const port = PGPORT ?? '5432';
        const url = `postgresql://${PGUSER}${pass}@${PGHOST}:${port}/${PGDATABASE}`;
        console.log(`[Database] source = PG* vars (PGHOST=${PGHOST} PGDATABASE=${PGDATABASE})`);
        return url;
    }
    console.error('[Database] FATAL: no database URL env var found — DB calls will fail');
    return undefined;
}
const DATABASE_URL = buildDatabaseUrl();
// With the database's own certificate (DATABASE_SSL_CA) the connection is verified against it. Without one it stays as it
// always was — encrypted, not verified: the hosting's database proxy signs with a certificate of its own, and demanding the
// system's trusted roots ("ssl: true") made every connection fail with "self-signed certificate in certificate chain".
const DATABASE_SSL = process.env.NODE_ENV === 'production'
    ? (process.env.DATABASE_SSL_CA
        ? { ca: process.env.DATABASE_SSL_CA, rejectUnauthorized: true }
        : { rejectUnauthorized: false })
    : undefined;
console.log('[Database] provider = postgresql');
console.log(`[Database] DATABASE_URL exists = ${!!DATABASE_URL}`);
const bigintParser = {
    to: 20,
    from: [20],
    serialize: (x) => String(x),
    parse: (x) => Number(x),
};
// When DATABASE_URL is missing we create a client pointing at an invalid
// host so the module loads without throwing.  initializeDatabase() will
// fail immediately and index.ts will restart the process after 8 s.
// The key thing is the healthcheck at /health stays reachable.
export const sql = postgres(DATABASE_URL ?? 'postgresql://no-db-url-set:5432/void', {
    ssl: DATABASE_SSL,
    max: 20,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => { },
    types: { bigint: bigintParser },
});
// ── Schema ─────────────────────────────────────────────────────────────
const ACHIEVEMENTS = [
    { key: 'first_blood', name: 'First Blood', icon: '🩸', rarity: 'common', description: 'Win your first game' },
    { key: 'godfather', name: 'Godfather', icon: '♛', rarity: 'rare', description: 'Win 5 games as Don' },
    { key: 'town_hero', name: 'Town Hero', icon: '🛡', rarity: 'rare', description: 'Save 3 players in one game as Doctor' },
    { key: 'detective', name: 'Detective', icon: '🔍', rarity: 'common', description: 'Catch a Mafia member as Sheriff' },
    { key: 'survivor', name: 'Survivor', icon: '💪', rarity: 'common', description: 'Survive 10 games' },
    { key: 'executioner', name: 'Executioner', icon: '⚖️', rarity: 'uncommon', description: 'Eliminate 3 players by vote in one game' },
    { key: 'ghost', name: 'Ghost', icon: '👻', rarity: 'uncommon', description: 'Win as Jester (get eliminated by vote)' },
    { key: 'serial_killer', name: 'Serial Killer', icon: '🌀', rarity: 'rare', description: 'Win as Maniac' },
    { key: 'veteran_wars', name: 'War Hero', icon: '🎖️', rarity: 'uncommon', description: 'Kill an attacker as Veteran' },
    { key: 'cult_master', name: 'Cult Master', icon: '🕯️', rarity: 'epic', description: 'Convert 3 players as Cult Leader' },
    { key: 'night_owl', name: 'Night Owl', icon: '🦉', rarity: 'common', description: 'Play 10 games' },
    { key: 'legend', name: 'Legend', icon: '🏆', rarity: 'legendary', description: 'Win 50 games' },
    { key: 'arsonist_win', name: 'Ignition', icon: '🔥', rarity: 'rare', description: 'Win as Arsonist' },
    { key: 'loyal_guard', name: 'Loyal Guard', icon: '🛡', rarity: 'uncommon', description: 'Die protecting a player as Bodyguard' },
    { key: 'comeback', name: 'Comeback', icon: '⚡', rarity: 'uncommon', description: 'Win when only 2 town players remained' },
];
export async function initializeDatabase() {
    console.log('[Database] initializing schema...');
    // Core tables
    await sql `
    CREATE TABLE IF NOT EXISTS players (
      id                      TEXT PRIMARY KEY,
      username                TEXT NOT NULL,
      avatar                  TEXT NOT NULL DEFAULT '',
      email                   TEXT UNIQUE,
      password_hash           TEXT,
      games_played            INTEGER NOT NULL DEFAULT 0,
      wins                    INTEGER NOT NULL DEFAULT 0,
      losses                  INTEGER NOT NULL DEFAULT 0,
      is_moderator            INTEGER NOT NULL DEFAULT 0,
      moderator_level         TEXT,
      moderator_badge_visible INTEGER NOT NULL DEFAULT 0,
      moderator_permissions   TEXT NOT NULL DEFAULT '[]',
      joined_at               BIGINT NOT NULL,
      last_seen_at            BIGINT NOT NULL,
      xp                      INTEGER NOT NULL DEFAULT 0,
      level                   INTEGER NOT NULL DEFAULT 1,
      cosmetics               TEXT NOT NULL DEFAULT '{}',
      friend_code             TEXT NOT NULL DEFAULT '',
      granted_mod_level       TEXT
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS bans (
      id            TEXT PRIMARY KEY,
      player_id     TEXT NOT NULL,
      banned_by     TEXT NOT NULL,
      banned_by_name TEXT NOT NULL,
      reason        TEXT NOT NULL DEFAULT '',
      issued_at     BIGINT NOT NULL,
      expires_at    BIGINT NOT NULL,
      active        INTEGER NOT NULL DEFAULT 1
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS mutes (
      id            TEXT PRIMARY KEY,
      player_id     TEXT NOT NULL,
      muted_by      TEXT NOT NULL,
      muted_by_name TEXT NOT NULL,
      reason        TEXT NOT NULL DEFAULT '',
      issued_at     BIGINT NOT NULL,
      expires_at    BIGINT NOT NULL,
      active        INTEGER NOT NULL DEFAULT 1
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS warnings (
      id            TEXT PRIMARY KEY,
      player_id     TEXT NOT NULL,
      warned_by     TEXT NOT NULL,
      warned_by_name TEXT NOT NULL,
      reason        TEXT NOT NULL DEFAULT '',
      issued_at     BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS reports (
      id              TEXT PRIMARY KEY,
      reporter_id     TEXT NOT NULL,
      reporter_name   TEXT NOT NULL,
      reported_id     TEXT NOT NULL,
      reported_name   TEXT NOT NULL,
      room_id         TEXT,
      reason          TEXT NOT NULL,
      details         TEXT NOT NULL DEFAULT '',
      created_at      BIGINT NOT NULL,
      status          TEXT NOT NULL DEFAULT 'open',
      assigned_mod_id TEXT,
      mod_notes       TEXT NOT NULL DEFAULT ''
    )
  `;
    // A report is only as good as what a moderator can still see when they open
    // it. Room chat lives in memory and dies with the room, so by review time the
    // words being reported are usually gone — evidence is the transcript captured
    // AT report time, frozen with the report.
    await sql `ALTER TABLE reports ADD COLUMN IF NOT EXISTS evidence TEXT NOT NULL DEFAULT '[]'`;
    // Set when the report was raised by the automatic filter rather than a person.
    await sql `ALTER TABLE reports ADD COLUMN IF NOT EXISTS auto_flag TEXT`;
    await sql `ALTER TABLE reports ADD COLUMN IF NOT EXISTS private_room BOOLEAN NOT NULL DEFAULT false`;
    // Verification has two tiers with different meanings, so it cannot be one
    // boolean: 'owner' is derived from moderator_level and is not grantable,
    // while 'vip' is granted by an owner (and later, bought). Only the grantable
    // one is stored here.
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS verified_tier TEXT`;
    // ── profile visitors ───────────────────────────────────────────────
    // One row per (viewer, viewed) pair, updated rather than appended: the
    // interesting question is "who has looked at me and when did they last do
    // it", not "how many times". Storing every view would grow without bound to
    // answer a question nobody asks, and would let one obsessive visitor push
    // everyone else off the list.
    await sql `
    CREATE TABLE IF NOT EXISTS profile_visits (
      profile_id  TEXT NOT NULL,
      viewer_id   TEXT NOT NULL,
      last_at     BIGINT NOT NULL,
      views       INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (profile_id, viewer_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_visits_profile ON profile_visits(profile_id, last_at DESC)`;
    // ── appeals ────────────────────────────────────────────────────────
    // Without a route back, a wrongly banned player simply disappears and the
    // mistake is never discovered. An appeal is also the only signal that tells
    // you which moderators are getting it wrong.
    await sql `
    CREATE TABLE IF NOT EXISTS appeals (
      id           TEXT PRIMARY KEY,
      player_id    TEXT NOT NULL,
      player_name  TEXT NOT NULL,
      kind         TEXT NOT NULL,          -- 'ban' | 'mute'
      body         TEXT NOT NULL DEFAULT '',
      created_at   BIGINT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'open',   -- open | granted | denied
      decided_by   TEXT,
      decided_name TEXT,
      decided_at   BIGINT,
      decision     TEXT NOT NULL DEFAULT ''
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_appeals_status ON appeals(status, created_at DESC)`;
    // One open appeal per player: re-appealing in a loop is not new information.
    await sql `CREATE UNIQUE INDEX IF NOT EXISTS idx_appeals_one_open ON appeals(player_id) WHERE status = 'open'`;
    await sql `
    CREATE TABLE IF NOT EXISTS mod_logs (
      id               TEXT PRIMARY KEY,
      action_type      TEXT NOT NULL,
      moderator_id     TEXT NOT NULL,
      moderator_name   TEXT NOT NULL,
      target_player_id TEXT NOT NULL,
      target_name      TEXT NOT NULL,
      room_id          TEXT,
      reason           TEXT NOT NULL DEFAULT '',
      duration         INTEGER,
      created_at       BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS achievements (
      key         TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL,
      icon        TEXT NOT NULL,
      rarity      TEXT NOT NULL DEFAULT 'common'
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS player_achievements (
      player_id       TEXT NOT NULL,
      achievement_key TEXT NOT NULL,
      earned_at       BIGINT NOT NULL,
      PRIMARY KEY (player_id, achievement_key)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS game_history (
      id           TEXT PRIMARY KEY,
      room_code    TEXT NOT NULL,
      started_at   BIGINT NOT NULL,
      ended_at     BIGINT NOT NULL,
      winner       TEXT,
      day_reached  INTEGER NOT NULL DEFAULT 0,
      player_count INTEGER NOT NULL DEFAULT 0
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS game_players (
      game_id   TEXT NOT NULL,
      player_id TEXT NOT NULL,
      role      TEXT,
      team      TEXT,
      survived  INTEGER NOT NULL DEFAULT 0,
      won       INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (game_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS clans (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL UNIQUE,
      tag         TEXT NOT NULL UNIQUE,
      owner_id    TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      wins        INTEGER NOT NULL DEFAULT 0,
      losses      INTEGER NOT NULL DEFAULT 0,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS clan_members (
      clan_id   TEXT NOT NULL,
      player_id TEXT NOT NULL,
      role      TEXT NOT NULL DEFAULT 'member',
      joined_at BIGINT NOT NULL,
      PRIMARY KEY (clan_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS friendships (
      id         TEXT PRIMARY KEY,
      from_id    TEXT NOT NULL,
      to_id      TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'pending',
      created_at BIGINT NOT NULL,
      UNIQUE(from_id, to_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS daily_completions (
      player_id    TEXT NOT NULL,
      challenge_id TEXT NOT NULL,
      date_key     TEXT NOT NULL,
      completed_at BIGINT NOT NULL,
      PRIMARY KEY (player_id, challenge_id, date_key)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS spectator_predictions (
      id           TEXT PRIMARY KEY,
      room_id      TEXT NOT NULL,
      player_id    TEXT NOT NULL,
      predicted    TEXT NOT NULL,
      created_at   BIGINT NOT NULL,
      correct      INTEGER,
      xp_earned    INTEGER NOT NULL DEFAULT 0,
      UNIQUE(room_id, player_id)
    )
  `;
    // Social features — conversations & direct messages
    await sql `
    CREATE TABLE IF NOT EXISTS conversations (
      id              TEXT PRIMARY KEY,
      participant1    TEXT NOT NULL,
      participant2    TEXT NOT NULL,
      last_message    TEXT,
      last_message_at BIGINT,
      unread_by1      INTEGER NOT NULL DEFAULT 0,
      unread_by2      INTEGER NOT NULL DEFAULT 0,
      created_at      BIGINT NOT NULL,
      UNIQUE(participant1, participant2)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS direct_messages (
      id              TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id       TEXT NOT NULL,
      text            TEXT NOT NULL,
      created_at      BIGINT NOT NULL,
      read_at         BIGINT
    )
  `;
    // Migrations — add columns introduced after initial schema
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS avatar_updated_at BIGINT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS public_id INTEGER`;
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'text'`;
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS audio_duration REAL`;
    // Which voice effect was applied, if any. Stored so the RECEIVER can be told
    // — a voice changer that hides itself is a tool for pretending to be someone
    // else, and this app has real people in it.
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS audio_fx TEXT`;
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS reply_to_id TEXT`;
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS view_once BOOLEAN DEFAULT FALSE`;
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS viewed_at BIGINT`;
    // 'newyear' | 'later' on a message that was scheduled: it arrives marked
    await sql `ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS scheduled TEXT`;
    await sql `
    CREATE TABLE IF NOT EXISTS space_furniture (
      space_id   TEXT PRIMARY KEY,
      items      TEXT NOT NULL DEFAULT '[]',
      updated_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS dm_reactions (
      message_id TEXT NOT NULL,
      reactor_id TEXT NOT NULL,
      emoji      TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (message_id, reactor_id)
    )
  `;
    // Backfill public_id for rows that don't have one yet: after the highest number already given (on a fresh
    // database, earliest player = #1). Numbering from 1 again collided with the unique index and stopped start-up.
    await sql `
    UPDATE players p
    SET public_id = sub.base + sub.rn
    FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY joined_at ASC, id ASC) AS rn,
             (SELECT COALESCE(MAX(public_id), 0) FROM players) AS base
      FROM players WHERE public_id IS NULL
    ) sub
    WHERE p.id = sub.id AND p.public_id IS NULL
  `;
    await sql `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_players_public_id ON players(public_id)
    WHERE public_id IS NOT NULL
  `;
    // OAuth accounts table (safe to add — will no-op if already exists)
    await sql `
    CREATE TABLE IF NOT EXISTS auth_accounts (
      id               TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      provider         TEXT NOT NULL,
      provider_user_id TEXT NOT NULL,
      email            TEXT,
      display_name     TEXT,
      avatar_url       TEXT,
      created_at       BIGINT NOT NULL,
      updated_at       BIGINT NOT NULL,
      UNIQUE(provider, provider_user_id)
    )
  `;
    await sql `
    CREATE INDEX IF NOT EXISTS idx_auth_accounts_user_id ON auth_accounts(user_id)
  `;
    // Ganab Simulator — global "coronation" hall of fame (who reached kanonieri).
    await sql `
    CREATE TABLE IF NOT EXISTS ganab_crowned (
      id         TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL,
      nickname   TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE INDEX IF NOT EXISTS idx_ganab_crowned_created ON ganab_crowned(created_at DESC)
  `;
    // Founding crowned — the first kanonieri, seeded so they always appear.
    // Low created_at keeps them at the end of the (newest-first) roster.
    await sql `
    INSERT INTO ganab_crowned (id, player_id, nickname, created_at)
    VALUES ('crown_seed_kaqtusa', 'seed', 'კაქტუსა', 2000)
    ON CONFLICT (id) DO NOTHING
  `;
    await sql `
    INSERT INTO ganab_crowned (id, player_id, nickname, created_at)
    VALUES ('crown_seed_salius', 'seed', 'სალიუს მალადოი', 1000)
    ON CONFLICT (id) DO NOTHING
  `;
    // Seed achievement definitions
    for (const a of ACHIEVEMENTS) {
        await sql `
      INSERT INTO achievements (key, name, description, icon, rarity)
      VALUES (${a.key}, ${a.name}, ${a.description}, ${a.icon}, ${a.rarity})
      ON CONFLICT (key) DO NOTHING
    `;
    }
    // Mod notes (internal mod-only notes per player)
    await sql `
    CREATE TABLE IF NOT EXISTS mod_notes (
      id          TEXT PRIMARY KEY,
      player_id   TEXT NOT NULL,
      mod_id      TEXT NOT NULL,
      mod_name    TEXT NOT NULL,
      note        TEXT NOT NULL,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS account_frozen INTEGER NOT NULL DEFAULT 0`;
    // ── Economy system ─────────────────────────────────────────────────────
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0`;
    // Virtual Space combat: lifetime knockouts dealt (KO leaderboard).
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS space_knockouts INTEGER NOT NULL DEFAULT 0`;
    await sql `
    CREATE TABLE IF NOT EXISTS coin_transactions (
      id            TEXT PRIMARY KEY,
      player_id     TEXT NOT NULL,
      type          TEXT NOT NULL,
      amount        INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      ref_id        TEXT,
      description   TEXT NOT NULL DEFAULT '',
      granted_by    TEXT,
      created_at    BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS gift_catalog (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon        TEXT NOT NULL DEFAULT '🎁',
      image_url   TEXT NOT NULL DEFAULT '',
      rarity      TEXT NOT NULL DEFAULT 'common',
      stars       INTEGER NOT NULL DEFAULT 1,
      price       INTEGER NOT NULL DEFAULT 100,
      active      INTEGER NOT NULL DEFAULT 1,
      created_by  TEXT NOT NULL DEFAULT 'system',
      created_at  BIGINT NOT NULL,
      updated_at  BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS player_gifts (
      id             TEXT PRIMARY KEY,
      recipient_id   TEXT NOT NULL,
      sender_id      TEXT NOT NULL,
      gift_id        TEXT NOT NULL,
      message        TEXT NOT NULL DEFAULT '',
      transaction_id TEXT NOT NULL,
      created_at     BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS daily_coin_claims (
      player_id     TEXT NOT NULL,
      date_key      TEXT NOT NULL,
      coins_awarded INTEGER NOT NULL,
      claimed_at    BIGINT NOT NULL,
      PRIMARY KEY (player_id, date_key)
    )
  `;
    // In-app purchases (Google Play / Apple / RevenueCat). The UNIQUE constraint
    // on (platform, transaction_id) makes crediting idempotent: a replayed
    // purchase token or a re-delivered store/RevenueCat webhook credits coins
    // exactly once.
    await sql `
    CREATE TABLE IF NOT EXISTS store_purchases (
      id             TEXT PRIMARY KEY,
      player_id      TEXT NOT NULL,
      platform       TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      product_id     TEXT NOT NULL,
      coins          INTEGER NOT NULL,
      raw            TEXT,
      created_at     BIGINT NOT NULL,
      UNIQUE (platform, transaction_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      user_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      endpoint   TEXT NOT NULL UNIQUE,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS app_settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `;
    // «⏰ დაგეგმვა»: private messages that wait for their time (services/scheduledDmService.ts). A voice clip is kept once
    // however many people it goes to.
    await sql `
    CREATE TABLE IF NOT EXISTS scheduled_dms (
      id             TEXT PRIMARY KEY,
      sender_id      TEXT NOT NULL,
      receiver_id    TEXT NOT NULL,
      type           TEXT NOT NULL,
      body           TEXT NOT NULL,
      audio_duration REAL,
      audio_fx       TEXT,
      send_at        BIGINT NOT NULL,
      created_at     BIGINT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'pending',
      done_at        BIGINT,
      fail_reason    TEXT
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_scheduled_dms_due ON scheduled_dms(status, send_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_scheduled_dms_sender ON scheduled_dms(sender_id, status)`;
    await sql `CREATE TABLE IF NOT EXISTS scheduled_dm_clips (id TEXT PRIMARY KEY, data TEXT NOT NULL)`;
    // «საახალწლო კალენდარი»: one row per account and day, so a box is opened once (services/newYearCalendar.ts).
    await sql `
    CREATE TABLE IF NOT EXISTS ny_calendar_claims (
      player_id  TEXT NOT NULL,
      day_key    TEXT NOT NULL,
      coins      INTEGER NOT NULL,
      claimed_at BIGINT NOT NULL,
      PRIMARY KEY (player_id, day_key)
    )
  `;
    // Seed default gift catalog items (ON CONFLICT DO NOTHING — safe to re-run)
    const _seedNow = Date.now();
    const _defaultGifts = [
        { id: 'gift_skull', name: 'Skull', icon: '💀', desc: 'A classic skull for your collection', rarity: 'common', stars: 1, price: 50 },
        { id: 'gift_rose', name: 'Red Rose', icon: '🌹', desc: 'A mysterious red rose', rarity: 'uncommon', stars: 2, price: 100 },
        { id: 'gift_dagger', name: 'Dagger', icon: '🗡️', desc: 'A sharp dagger from the shadows', rarity: 'rare', stars: 3, price: 250 },
        { id: 'gift_crown', name: 'Crown', icon: '👑', desc: 'For royalty only', rarity: 'epic', stars: 4, price: 500 },
        { id: 'gift_godfather', name: 'Godfather Ring', icon: '💍', desc: 'An offer they cannot refuse', rarity: 'legendary', stars: 5, price: 1000 },
    ];
    for (const g of _defaultGifts) {
        await sql `
      INSERT INTO gift_catalog (id, name, description, icon, image_url, rarity, stars, price, active, created_by, created_at, updated_at)
      VALUES (${g.id}, ${g.name}, ${g.desc}, ${g.icon}, ${''},  ${g.rarity}, ${g.stars}, ${g.price}, 1, ${'system'}, ${_seedNow}, ${_seedNow})
      ON CONFLICT (id) DO NOTHING
    `;
    }
    // ── Economy schema evolution (additive) ──────────────────────────────────
    // coin_transactions — add balance_before, public_id, related_user/gift ids
    await sql `ALTER TABLE coin_transactions ADD COLUMN IF NOT EXISTS balance_before INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE coin_transactions ADD COLUMN IF NOT EXISTS public_id INTEGER`;
    await sql `ALTER TABLE coin_transactions ADD COLUMN IF NOT EXISTS related_user_id TEXT`;
    await sql `ALTER TABLE coin_transactions ADD COLUMN IF NOT EXISTS related_gift_id TEXT`;
    await sql `ALTER TABLE coin_transactions ADD COLUMN IF NOT EXISTS refunded_at BIGINT`;
    // player_gifts — add denormalized fields for richer records
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS sender_public_id INTEGER`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS sender_name TEXT`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS receiver_public_id INTEGER`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS receiver_name TEXT`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS gift_key TEXT`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS gift_image_url TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS coin_cost INTEGER NOT NULL DEFAULT 0`;
    // ── Mod v2 schema evolution (additive) ─────────────────────────────────
    await sql `ALTER TABLE warnings ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'other'`;
    // 1 = the player has not yet pressed «გავეცანი». Older rows stay 0.
    await sql `ALTER TABLE warnings ADD COLUMN IF NOT EXISTS needs_ack INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE bans ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'global'`;
    await sql `ALTER TABLE bans ADD COLUMN IF NOT EXISTS target_public_id INTEGER`;
    await sql `ALTER TABLE bans ADD COLUMN IF NOT EXISTS issuer_public_id INTEGER`;
    await sql `ALTER TABLE mod_logs ADD COLUMN IF NOT EXISTS metadata TEXT`;
    await sql `ALTER TABLE mod_logs ADD COLUMN IF NOT EXISTS private_room BOOLEAN NOT NULL DEFAULT false`;
    // ── Gift System V2 (additive) ─────────────────────────────────────────
    await sql `ALTER TABLE gift_catalog ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE gift_catalog ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'symbols'`;
    await sql `ALTER TABLE gift_catalog ADD COLUMN IF NOT EXISTS limited_edition INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE gift_catalog ADD COLUMN IF NOT EXISTS seasonal_tag TEXT`;
    await sql `ALTER TABLE gift_catalog ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0`;
    await sql `
    CREATE TABLE IF NOT EXISTS pinned_gifts (
      player_id TEXT NOT NULL,
      gift_id   TEXT NOT NULL,
      pinned_at BIGINT NOT NULL,
      PRIMARY KEY (player_id, gift_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS hidden_gifts (
      recipient_id TEXT NOT NULL,
      gift_id      TEXT NOT NULL,
      hidden_at    BIGINT NOT NULL,
      PRIMARY KEY (recipient_id, gift_id)
    )
  `;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS gift_rarity TEXT NOT NULL DEFAULT 'common'`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS gift_stars INTEGER NOT NULL DEFAULT 1`;
    await sql `ALTER TABLE player_gifts ADD COLUMN IF NOT EXISTS gift_category TEXT NOT NULL DEFAULT 'symbols'`;
    await sql `CREATE INDEX IF NOT EXISTS idx_player_gifts_sender ON player_gifts(sender_id, created_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_player_gifts_recipient ON player_gifts(recipient_id, created_at)`;
    // ── Gifts v3: sealed boxes (additive) ─────────────────────────────────
    // One table for the whole life of a gift: sent (opened_at NULL = a sealed box in the recipient's inbox),
    // opened (part of their collection), shown or hidden on their public profile. `player_gifts`, `pinned_gifts`
    // and `hidden_gifts` above are the retired v2 tables: kept untouched (nothing deleted) and no longer written.
    await sql `
    CREATE TABLE IF NOT EXISTS user_gifts (
      id             TEXT PRIMARY KEY,
      gift_id        TEXT NOT NULL,
      from_user      TEXT NOT NULL,
      to_user        TEXT NOT NULL,
      message        TEXT NOT NULL DEFAULT '',
      anonymous      BOOLEAN NOT NULL DEFAULT false,
      created_at     BIGINT NOT NULL,
      opened_at      BIGINT,
      hidden         BOOLEAN NOT NULL DEFAULT false,
      coin_cost      INTEGER NOT NULL DEFAULT 0,
      transaction_id TEXT,
      sender_name    TEXT NOT NULL DEFAULT ''
    )
  `;
    // Favourites shown in the header of the owner's profile.
    await sql `ALTER TABLE user_gifts ADD COLUMN IF NOT EXISTS pinned_at BIGINT`;
    await sql `CREATE INDEX IF NOT EXISTS idx_user_gifts_to ON user_gifts(to_user, opened_at, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_user_gifts_from ON user_gifts(from_user, created_at DESC)`;
    // Everything received under v2 becomes an OPENED gift (opened_at = created_at), shown unless the player had
    // hidden that gift type. Runs once (a flag row), so a gift the owner later refunds is not resurrected on the
    // next boot, and ON CONFLICT keeps even a crashed half-run harmless.
    const [giftsMigrated] = await sql `SELECT 1 FROM app_settings WHERE key = 'gifts_v3_migrated'`;
    if (!giftsMigrated) {
        await sql.begin(async (tx) => {
            await tx `
        INSERT INTO user_gifts (id, gift_id, from_user, to_user, message, anonymous, created_at, opened_at, hidden, coin_cost, transaction_id, sender_name)
        SELECT pg.id, pg.gift_id, pg.sender_id, pg.recipient_id, COALESCE(pg.message, ''), false, pg.created_at, pg.created_at,
               EXISTS (SELECT 1 FROM hidden_gifts h WHERE h.recipient_id = pg.recipient_id AND h.gift_id = pg.gift_id),
               COALESCE(pg.coin_cost, 0), pg.transaction_id, COALESCE(pg.sender_name, '')
        FROM player_gifts pg
        ON CONFLICT (id) DO NOTHING
      `;
            await tx `INSERT INTO app_settings (key, value) VALUES ('gifts_v3_migrated', ${String(Date.now())}) ON CONFLICT (key) DO NOTHING`;
        });
    }
    await sql `ALTER TABLE clans ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT ''`;
    // ── Clan Roles V2 (additive) ──────────────────────────────────────────
    await sql `ALTER TABLE clan_members ADD COLUMN IF NOT EXISTS role_assigned_at BIGINT`;
    await sql `ALTER TABLE clan_members ADD COLUMN IF NOT EXISTS role_assigned_by TEXT`;
    // Migrate existing 'officer' roles to 'admin'
    await sql `UPDATE clan_members SET role = 'admin' WHERE role = 'officer'`;
    await sql `
    CREATE TABLE IF NOT EXISTS clan_mod_logs (
      id           TEXT PRIMARY KEY,
      clan_id      TEXT NOT NULL,
      mod_id       TEXT NOT NULL,
      mod_name     TEXT NOT NULL,
      target_id    TEXT NOT NULL,
      target_name  TEXT NOT NULL,
      action       TEXT NOT NULL,
      reason       TEXT NOT NULL DEFAULT '',
      room_id      TEXT,
      created_at   BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_clan_mod_logs_clan ON clan_mod_logs(clan_id, created_at)`;
    // ── Referral system ───────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      referrer_id TEXT NOT NULL REFERENCES players(id),
      referred_id TEXT NOT NULL,
      coins_granted BOOLEAN NOT NULL DEFAULT TRUE,
      created_at BIGINT NOT NULL,
      UNIQUE(referred_id)
    )
  `;
    // ── Ranked ELO system ─────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS player_ratings (
      player_id        TEXT PRIMARY KEY REFERENCES players(id),
      elo              INTEGER NOT NULL DEFAULT 1000,
      peak_elo         INTEGER NOT NULL DEFAULT 1000,
      ranked_wins      INTEGER NOT NULL DEFAULT 0,
      ranked_losses    INTEGER NOT NULL DEFAULT 0,
      placement_games  INTEGER NOT NULL DEFAULT 0,
      is_placed        BOOLEAN NOT NULL DEFAULT FALSE,
      season           INTEGER NOT NULL DEFAULT 1,
      updated_at       BIGINT NOT NULL DEFAULT 0
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS ranked_game_results (
      id          TEXT PRIMARY KEY,
      player_id   TEXT NOT NULL REFERENCES players(id),
      room_id     TEXT NOT NULL,
      elo_before  INTEGER NOT NULL,
      elo_after   INTEGER NOT NULL,
      elo_change  INTEGER NOT NULL,
      won         BOOLEAN NOT NULL,
      team        TEXT NOT NULL,
      role        TEXT NOT NULL,
      season      INTEGER NOT NULL DEFAULT 1,
      created_at  BIGINT NOT NULL
    )
  `;
    // ── Clan Wars ─────────────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS clan_wars (
      id                 TEXT PRIMARY KEY,
      challenger_clan_id TEXT NOT NULL REFERENCES clans(id),
      defender_clan_id   TEXT NOT NULL REFERENCES clans(id),
      status             TEXT NOT NULL DEFAULT 'pending',
      challenger_wins    INT  NOT NULL DEFAULT 0,
      defender_wins      INT  NOT NULL DEFAULT 0,
      started_at         BIGINT,
      ends_at            BIGINT,
      created_at         BIGINT NOT NULL,
      winner_clan_id     TEXT REFERENCES clans(id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS clan_war_games (
      id              TEXT PRIMARY KEY,
      war_id          TEXT NOT NULL REFERENCES clan_wars(id),
      game_id         TEXT NOT NULL,
      winning_clan_id TEXT REFERENCES clans(id),
      played_at       BIGINT NOT NULL
    )
  `;
    // ── M.A.R.S. (Mankind's Automated Reality System) ─────────────────────
    // One subject per player. `code` is assigned on first upload and never
    // changes — it is the player's identity inside the fiction.
    await sql `
    CREATE TABLE IF NOT EXISTS mars_subjects (
      id          TEXT PRIMARY KEY,
      player_id   TEXT NOT NULL UNIQUE,
      code        TEXT NOT NULL UNIQUE,
      designation TEXT NOT NULL,
      manifest    TEXT NOT NULL,
      traits      TEXT NOT NULL DEFAULT '{}',
      integrity   INT  NOT NULL DEFAULT 50,
      sector      TEXT NOT NULL DEFAULT 'AXIOM',
      uploads     INT  NOT NULL DEFAULT 1,
      created_at  BIGINT NOT NULL,
      updated_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_created ON mars_subjects(created_at DESC)`;
    // Portrait is public (it appears in the archive grid); documents are private
    // to the subject. Both are base64 data URLs, size-capped in marsService.
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS portrait TEXT`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS docs TEXT NOT NULL DEFAULT '[]'`;
    // Preservation record. Everything here is private to its subject except
    // sample_status, which shows in the archive as a badge.
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS letter TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS restore_note TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS sample_status TEXT NOT NULL DEFAULT 'none'`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS sample_note TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS kin TEXT NOT NULL DEFAULT ''`;
    // ── Memorials ─────────────────────────────────────────────────────────
    // A record is either 'self' (someone archiving themselves) or 'memorial'
    // (someone archiving a person who has died). A memorial is maintained by a
    // steward — the relative who created it — and is publicly readable, because
    // being visited is the whole point of it.
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'self'`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS person_first TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS person_last TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS born_year INT`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS died_year INT`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS steward_id TEXT`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS steward_name TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS steward_relation TEXT NOT NULL DEFAULT ''`;
    // Alive or deceased, independent of who created the record: a person can
    // archive themselves while living, and a record can later be switched by its
    // owner. Defaults to 'alive' — a new self-record is someone who is here.
    // Account recovery. Stored as a bcrypt hash — a database leak must not hand
    // out accounts. See recoveryService for why this is a code and not an email.
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_hash TEXT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_issued_at BIGINT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_attempts INT NOT NULL DEFAULT 0`;
    // When the last failed attempt happened. The lockout has to be measured from
    // this and not from when the code was issued: a code is valid for a year, so
    // an issue-time window would sit expired for 364 of those days and let an
    // attacker guess without limit.
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_attempt_at BIGINT`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS life_status TEXT NOT NULL DEFAULT 'alive'`;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_life ON mars_subjects(life_status, created_at DESC)`;
    // Existing memorials were all created for people who had died.
    await sql `UPDATE mars_subjects SET life_status = 'deceased' WHERE kind = 'memorial' AND life_status = 'alive'`;
    // Physical sample registry — what it is, who holds it, where.
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS sample_kind TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS sample_custodian TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS sample_taken_at TEXT NOT NULL DEFAULT ''`;
    // A memorial's player_id is the steward's, so it must not collide with their
    // own self-record. Drop the old single-column unique and key on (player, kind).
    await sql `ALTER TABLE mars_subjects DROP CONSTRAINT IF EXISTS mars_subjects_player_id_key`;
    await sql `CREATE UNIQUE INDEX IF NOT EXISTS idx_mars_self_one ON mars_subjects(player_id) WHERE kind = 'self'`;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_kind ON mars_subjects(kind, created_at DESC)`;
    // Memories left on a record by anyone who knew the person.
    await sql `
    CREATE TABLE IF NOT EXISTS mars_memories (
      id          TEXT PRIMARY KEY,
      subject_id  TEXT NOT NULL REFERENCES mars_subjects(id) ON DELETE CASCADE,
      author_id   TEXT NOT NULL,
      author_name TEXT NOT NULL,
      relation    TEXT NOT NULL DEFAULT '',
      text        TEXT NOT NULL,
      photo       TEXT,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_memories_subject ON mars_memories(subject_id, created_at DESC)`;
    /**
     * Photographs and voice recordings attached to a record.
     *
     * A ROW PER ITEM, not a JSON column like `docs`. With a JSON array, adding
     * one photo means sending every photo back up and rewriting the whole blob —
     * on a record with twenty pictures that is a multi-megabyte round trip to add
     * one. A row per item keeps every write the size of the thing being written.
     *
     * The bytes stay out of the socket entirely: the record page gets IDs, and
     * the browser fetches /mars/photo/:id and /mars/voice/:id over HTTP, where
     * caching and range requests already exist.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS mars_media (
      id          TEXT PRIMARY KEY,
      subject_id  TEXT NOT NULL REFERENCES mars_subjects(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL,
      mime        TEXT NOT NULL,
      data        TEXT NOT NULL,
      caption     TEXT NOT NULL DEFAULT '',
      year        INT,
      duration_ms INT NOT NULL DEFAULT 0,
      bytes       INT NOT NULL DEFAULT 0,
      sort        INT NOT NULL DEFAULT 0,
      added_by    TEXT NOT NULL,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_media_subject ON mars_media(subject_id, kind, sort, created_at)`;
    /** A life, as its own events: year, what happened, and a note. */
    await sql `
    CREATE TABLE IF NOT EXISTS mars_events (
      id         TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES mars_subjects(id) ON DELETE CASCADE,
      year       INT NOT NULL,
      month      INT,
      title      TEXT NOT NULL,
      note       TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_events_subject ON mars_events(subject_id, year, month)`;
    // Reports against a record. A memorial goes live immediately — grieving
    // families should not wait in a queue — so the safety net is downstream:
    // anyone can flag one, and repeated "this person is alive" reports hide it
    // automatically pending review, because that is the case that actually hurts.
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false`;
    await sql `ALTER TABLE mars_subjects ADD COLUMN IF NOT EXISTS hidden_reason TEXT NOT NULL DEFAULT ''`;
    await sql `
    CREATE TABLE IF NOT EXISTS mars_reports (
      id            TEXT PRIMARY KEY,
      subject_id    TEXT NOT NULL REFERENCES mars_subjects(id) ON DELETE CASCADE,
      reporter_id   TEXT NOT NULL,
      reporter_name TEXT NOT NULL DEFAULT '',
      reason        TEXT NOT NULL,
      note          TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'open',
      resolved_by   TEXT,
      resolved_at   BIGINT,
      created_at    BIGINT NOT NULL,
      UNIQUE (subject_id, reporter_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_mars_reports_status ON mars_reports(status, created_at DESC)`;
    // ── Clan League (weekly, all-clans competition) ───────────────────────
    // Contributions are stored per player per week; the clan table is always
    // derived from them by SUM, so a player changing clan mid-week needs no
    // backfill — their row simply points at the new clan.
    await sql `
    CREATE TABLE IF NOT EXISTS clan_league_contrib (
      week_start BIGINT NOT NULL,
      player_id  TEXT   NOT NULL,
      clan_id    TEXT   NOT NULL REFERENCES clans(id),
      points     INT    NOT NULL DEFAULT 0,
      games      INT    NOT NULL DEFAULT 0,
      wins       INT    NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (week_start, player_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_clan_league_week_clan ON clan_league_contrib(week_start, clan_id)`;
    // One row per settled week. The PK is what makes settlement idempotent:
    // whoever inserts it first owns the payout.
    await sql `
    CREATE TABLE IF NOT EXISTS clan_league_seasons (
      week_start BIGINT PRIMARY KEY,
      settled_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS clan_league_awards (
      id               TEXT PRIMARY KEY,
      week_start       BIGINT NOT NULL,
      clan_id          TEXT NOT NULL REFERENCES clans(id),
      rank             INT NOT NULL,
      points           INT NOT NULL,
      coins_per_member INT NOT NULL,
      created_at       BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_clan_league_awards_clan ON clan_league_awards(clan_id)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_clan_wars_challenger ON clan_wars(challenger_clan_id, status)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_clan_wars_defender ON clan_wars(defender_clan_id, status)`;
    // ── Game Replays ──────────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS game_replays (
      id           TEXT PRIMARY KEY,
      room_name    TEXT NOT NULL,
      player_count INT NOT NULL DEFAULT 0,
      duration_ms  BIGINT NOT NULL DEFAULT 0,
      started_at   BIGINT NOT NULL,
      ended_at     BIGINT NOT NULL,
      winner       TEXT NOT NULL,
      events       JSONB NOT NULL DEFAULT '[]',
      player_roles JSONB NOT NULL DEFAULT '{}',
      created_at   BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_game_replays_created ON game_replays(created_at DESC)`;
    // ── Spectator Theater ─────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS spectator_suspicion_votes (
      id                  TEXT PRIMARY KEY,
      game_id             TEXT NOT NULL,
      voter_id            TEXT NOT NULL,
      suspected_player_id TEXT NOT NULL,
      created_at          BIGINT NOT NULL,
      UNIQUE(game_id, voter_id)
    )
  `;
    // ── Season System ─────────────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS seasons (
      id         TEXT PRIMARY KEY,
      number     INT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      start_at   BIGINT NOT NULL,
      end_at     BIGINT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'active',
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS season_results (
      id           TEXT PRIMARY KEY,
      season_id    TEXT NOT NULL REFERENCES seasons(id),
      player_id    TEXT NOT NULL REFERENCES players(id),
      final_rank   INT NOT NULL,
      final_elo    INT NOT NULL,
      final_tier   TEXT NOT NULL,
      reward_title TEXT,
      reward_coins INT NOT NULL DEFAULT 0,
      created_at   BIGINT NOT NULL,
      UNIQUE(season_id, player_id)
    )
  `;
    // Seed Season 1 if no seasons exist
    const _now = Date.now();
    await sql `
    INSERT INTO seasons (id, number, name, start_at, end_at, status, created_at)
    VALUES (
      'season_1',
      1,
      'Season 1: Shadow Protocol',
      ${_now},
      ${_now + 90 * 24 * 60 * 60 * 1000},
      'active',
      ${_now}
    )
    ON CONFLICT (number) DO NOTHING
  `;
    // ── Community Hub (additive, fully separate from Mafia game tables) ────
    await sql `
    CREATE TABLE IF NOT EXISTS community_lounges (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      owner_id    TEXT,
      kind        TEXT NOT NULL DEFAULT 'lounge',
      is_live     BOOLEAN NOT NULL DEFAULT false,
      last_topic  TEXT NOT NULL DEFAULT '',
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_lounge_members (
      lounge_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      role      TEXT NOT NULL DEFAULT 'listener',
      joined_at BIGINT NOT NULL,
      PRIMARY KEY (lounge_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS void_news (
      id         TEXT PRIMARY KEY,
      title      TEXT NOT NULL,
      content    TEXT NOT NULL,
      pinned     BOOLEAN NOT NULL DEFAULT false,
      author_id  TEXT,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS max_recommends (
      id         TEXT PRIMARY KEY,
      category   TEXT NOT NULL,
      title      TEXT NOT NULL,
      review     TEXT NOT NULL DEFAULT '',
      image_url  TEXT,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS daily_thoughts (
      id         TEXT PRIMARY KEY,
      content    TEXT NOT NULL,
      pinned     BOOLEAN NOT NULL DEFAULT false,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_posts (
      id             TEXT PRIMARY KEY,
      author_id      TEXT NOT NULL,
      content        TEXT NOT NULL,
      image_url      TEXT,
      likes_count    INT NOT NULL DEFAULT 0,
      comments_count INT NOT NULL DEFAULT 0,
      created_at     BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_posts_created ON community_posts(created_at DESC)`;
    // Ephemeral 24h stories
    await sql `
    CREATE TABLE IF NOT EXISTS community_stories (
      id          TEXT PRIMARY KEY,
      author_id   TEXT NOT NULL,
      image_url   TEXT NOT NULL,
      caption     TEXT NOT NULL DEFAULT '',
      created_at  BIGINT NOT NULL,
      expires_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_stories_expires ON community_stories(expires_at)`;
    await sql `ALTER TABLE community_stories ADD COLUMN IF NOT EXISTS tags TEXT NOT NULL DEFAULT '[]'`;
    await sql `ALTER TABLE community_stories ADD COLUMN IF NOT EXISTS music_video_id TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE community_stories ADD COLUMN IF NOT EXISTS music_title TEXT NOT NULL DEFAULT ''`;
    // Permanent record of story uploads for the weekly leaderboard. Stories
    // themselves are deleted 24h after posting, so the leaderboard can't count
    // them from community_stories. Only an explicit delete (author or mod)
    // removes a row here; expiry does not.
    await sql `
    CREATE TABLE IF NOT EXISTS community_story_log (
      story_id    TEXT PRIMARY KEY,
      author_id   TEXT NOT NULL,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_story_log_created ON community_story_log(created_at)`;
    await sql `
    INSERT INTO community_story_log (story_id, author_id, created_at)
    SELECT id, author_id, created_at FROM community_stories
    ON CONFLICT (story_id) DO NOTHING
  `;
    // Story views (who saw a story) — author can see the viewer list.
    await sql `
    CREATE TABLE IF NOT EXISTS community_story_views (
      story_id  TEXT NOT NULL,
      viewer_id TEXT NOT NULL,
      viewed_at BIGINT NOT NULL,
      PRIMARY KEY (story_id, viewer_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_story_views_story ON community_story_views(story_id)`;
    // Story reactions — one reaction per user per story (composite PK prevents spam).
    await sql `
    CREATE TABLE IF NOT EXISTS community_story_reactions (
      story_id    TEXT NOT NULL,
      reactor_id  TEXT NOT NULL,
      reaction    TEXT NOT NULL,
      created_at  BIGINT NOT NULL,
      PRIMARY KEY (story_id, reactor_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_story_reactions_story ON community_story_reactions(story_id)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_post_likes (
      post_id    TEXT NOT NULL,
      player_id  TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (post_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_post_comments (
      id         TEXT PRIMARY KEY,
      post_id    TEXT NOT NULL,
      author_id  TEXT NOT NULL,
      content    TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_reports (
      id           TEXT PRIMARY KEY,
      post_id      TEXT,
      reporter_id  TEXT NOT NULL,
      reason       TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending',
      created_at   BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_bans (
      id          TEXT PRIMARY KEY,
      player_id   TEXT NOT NULL,
      banned_by   TEXT NOT NULL,
      reason      TEXT NOT NULL DEFAULT '',
      issued_at   BIGINT NOT NULL,
      expires_at  BIGINT NOT NULL,
      active      INTEGER NOT NULL DEFAULT 1
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS follows (
      follower_id  TEXT NOT NULL,
      following_id TEXT NOT NULL,
      created_at   BIGINT NOT NULL,
      PRIMARY KEY (follower_id, following_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_events (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category    TEXT NOT NULL DEFAULT 'discussion',
      event_at    BIGINT NOT NULL,
      created_by  TEXT NOT NULL,
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_participants (
      event_id  TEXT NOT NULL,
      player_id TEXT NOT NULL,
      joined_at BIGINT NOT NULL,
      PRIMARY KEY (event_id, player_id)
    )
  `;
    // Live meetups (lectures): the events above grew a stage. Everything is added with IF NOT EXISTS / a default, so the events made
    // before this keep their rows and read as 'scheduled'.
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS field TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS speaker_title TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS duration_min INTEGER NOT NULL DEFAULT 60`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS cover TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS capacity INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'scheduled'`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS started_at BIGINT`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS ended_at BIGINT`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS cohost_id TEXT`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS pinned TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS slide_index INTEGER NOT NULL DEFAULT 0`;
    // Claimed before a reminder is sent (UPDATE … WHERE … IS NULL), so it goes out once, also across restarts.
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS remind_soon_at BIGINT`;
    await sql `ALTER TABLE community_events ADD COLUMN IF NOT EXISTS remind_start_at BIGINT`;
    await sql `CREATE INDEX IF NOT EXISTS idx_events_status_at ON community_events(status, event_at)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_attendance (
      event_id  TEXT NOT NULL,
      player_id TEXT NOT NULL,
      first_at  BIGINT NOT NULL,
      PRIMARY KEY (event_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_ratings (
      event_id   TEXT NOT NULL,
      player_id  TEXT NOT NULL,
      stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      comment    TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      PRIMARY KEY (event_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_bans (
      event_id   TEXT NOT NULL,
      player_id  TEXT NOT NULL,
      banned_by  TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (event_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_questions (
      id          TEXT PRIMARY KEY,
      event_id    TEXT NOT NULL,
      author_id   TEXT NOT NULL,
      text        TEXT NOT NULL,
      created_at  BIGINT NOT NULL,
      answered_at BIGINT
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_event_questions ON community_event_questions(event_id, created_at)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_question_votes (
      question_id TEXT NOT NULL,
      player_id   TEXT NOT NULL,
      PRIMARY KEY (question_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_event_slides (
      id         TEXT PRIMARY KEY,
      event_id   TEXT NOT NULL,
      position   BIGINT NOT NULL,
      data       TEXT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_event_slides ON community_event_slides(event_id, position)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_notifications (
      id         TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL,
      type       TEXT NOT NULL,
      title      TEXT NOT NULL,
      body       TEXT NOT NULL DEFAULT '',
      link       TEXT,
      read       BOOLEAN NOT NULL DEFAULT false,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_notifications_player ON community_notifications(player_id, read, created_at DESC)`;
    await sql `ALTER TABLE community_notifications ADD COLUMN IF NOT EXISTS actor_id TEXT`;
    await sql `ALTER TABLE community_notifications ADD COLUMN IF NOT EXISTS actor_avatar_url TEXT`;
    await sql `ALTER TABLE community_notifications ADD COLUMN IF NOT EXISTS post_id TEXT`;
    // ── Community Social V2 schema (additive) ────────────────────────────
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS community_bio TEXT NOT NULL DEFAULT ''`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS community_cover_url TEXT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS community_favorite_role TEXT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS community_reputation INTEGER NOT NULL DEFAULT 0`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_badges (
      player_id  TEXT NOT NULL,
      badge      TEXT NOT NULL,
      granted_by TEXT NOT NULL,
      granted_at BIGINT NOT NULL,
      PRIMARY KEY (player_id, badge)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_achievement_showcase (
      player_id       TEXT NOT NULL,
      achievement_key TEXT NOT NULL,
      slot            INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 3),
      updated_at      BIGINT NOT NULL,
      PRIMARY KEY (player_id, slot)
    )
  `;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'text'`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS edited_at BIGINT`;
    // Several images on one post, as a JSON array. `image_url` stays and holds
    // the FIRST of them: every existing render path, notification and profile
    // grid reads that column, and a migration that emptied it would blank the
    // thumbnail on every post already in the table.
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS image_urls TEXT`;
    await sql `ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS parent_id TEXT`;
    await sql `ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS gif_url TEXT`;
    await sql `ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS likes_count INTEGER DEFAULT 0`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_comment_likes (
      comment_id TEXT NOT NULL,
      player_id  TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      PRIMARY KEY (comment_id, player_id)
    )
  `;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS gif_url TEXT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS video_url TEXT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false`;
    // Post Boost perk: epoch ms until which this post floats to the top of the feed.
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS boosted_until BIGINT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS rec_title TEXT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS rec_category TEXT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS hashtags TEXT NOT NULL DEFAULT '[]'`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public'`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS saves_count INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_polls (
      post_id   TEXT PRIMARY KEY,
      question  TEXT NOT NULL,
      options   TEXT NOT NULL,
      ends_at   BIGINT
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_poll_votes (
      post_id   TEXT NOT NULL,
      player_id TEXT NOT NULL,
      option_id TEXT NOT NULL,
      voted_at  BIGINT NOT NULL,
      PRIMARY KEY (post_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_post_saves (
      post_id   TEXT NOT NULL,
      player_id TEXT NOT NULL,
      saved_at  BIGINT NOT NULL,
      PRIMARY KEY (post_id, player_id)
    )
  `;
    await sql `CREATE TABLE IF NOT EXISTS community_post_reactions (
    post_id    TEXT NOT NULL,
    player_id  TEXT NOT NULL,
    emoji      TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (post_id, player_id)
  )`;
    await sql `CREATE TABLE IF NOT EXISTS community_comment_reactions (
    comment_id TEXT NOT NULL,
    player_id  TEXT NOT NULL,
    emoji      TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (comment_id, player_id)
  )`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS audio_url TEXT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS audio_fx TEXT`;
    await sql `CREATE TABLE IF NOT EXISTS community_leaderboard_rewards (
    id         TEXT PRIMARY KEY,
    player_id  TEXT NOT NULL,
    week_start BIGINT NOT NULL,
    rank       INT NOT NULL,
    coins      INT NOT NULL,
    created_at BIGINT NOT NULL
  )`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_post_hashtags (
      post_id TEXT NOT NULL,
      hashtag TEXT NOT NULL,
      PRIMARY KEY (post_id, hashtag)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_post_hashtags_tag ON community_post_hashtags(hashtag, post_id)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_trending_posts (
      post_id    TEXT PRIMARY KEY,
      score      REAL NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_trending_hashtags (
      hashtag    TEXT PRIMARY KEY,
      count      INTEGER NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_privacy_settings (
      player_id             TEXT PRIMARY KEY,
      hide_followers_list   BOOLEAN NOT NULL DEFAULT false,
      allow_friend_requests BOOLEAN NOT NULL DEFAULT true,
      default_post_visibility TEXT NOT NULL DEFAULT 'public'
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_mod_logs (
      id         TEXT PRIMARY KEY,
      action     TEXT NOT NULL,
      mod_id     TEXT NOT NULL,
      target_id  TEXT,
      post_id    TEXT,
      note       TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_community_mod_logs_created ON community_mod_logs(created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_friendships_from_status ON friendships(from_id, status)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_friendships_to_status ON friendships(to_id, status)`;
    // Recent table-mates (friend suggestions, mafia history) look a player up across all games.
    await sql `CREATE INDEX IF NOT EXISTS idx_game_players_player ON game_players(player_id)`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_online_log (
      player_id TEXT PRIMARY KEY,
      last_seen BIGINT NOT NULL
    )
  `;
    // Seed permanent community spaces — "Conversations with Mr. Max" and "Void Radio".
    // These rows are never deleted; kind discriminates them from player-created lounges.
    await sql `
    INSERT INTO community_lounges (id, name, description, owner_id, kind, is_live, last_topic, created_at)
    VALUES ('mr-max-lounge', 'Conversations with Mr. Max', 'Live community voice space hosted by Mr. Max.', NULL, 'max_lounge', false, '', ${Date.now()})
    ON CONFLICT (id) DO NOTHING
  `;
    await sql `
    INSERT INTO community_lounges (id, name, description, owner_id, kind, is_live, last_topic, created_at)
    VALUES ('void-radio', 'Void Radio', 'A permanent, always-online room for community discussion.', NULL, 'void_radio', true, '', ${Date.now()})
    ON CONFLICT (id) DO NOTHING
  `;
    // ── Hermes AI (additive) ──────────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS hermes_conversations (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      title      TEXT NOT NULL DEFAULT '',
      mode       TEXT NOT NULL DEFAULT 'general',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS hermes_messages (
      id              TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES hermes_conversations(id) ON DELETE CASCADE,
      role            TEXT NOT NULL,
      content         TEXT NOT NULL,
      created_at      BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_hermes_conv_user ON hermes_conversations(user_id, updated_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_hermes_msg_conv ON hermes_messages(conversation_id, created_at)`;
    // ── Community Debates (additive) ──────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS community_debates (
      id          TEXT PRIMARY KEY,
      topic       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_by  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      status      TEXT NOT NULL DEFAULT 'open',
      winner_side TEXT,
      created_at  BIGINT NOT NULL,
      ends_at     BIGINT
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_debate_participants (
      id         TEXT PRIMARY KEY,
      debate_id  TEXT NOT NULL REFERENCES community_debates(id) ON DELETE CASCADE,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      side       TEXT NOT NULL,
      joined_at  BIGINT NOT NULL,
      UNIQUE(debate_id, player_id)
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_debate_arguments (
      id         TEXT PRIMARY KEY,
      debate_id  TEXT NOT NULL REFERENCES community_debates(id) ON DELETE CASCADE,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      side       TEXT NOT NULL,
      content    TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_debate_votes (
      id         TEXT PRIMARY KEY,
      debate_id  TEXT NOT NULL REFERENCES community_debates(id) ON DELETE CASCADE,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      side       TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      UNIQUE(debate_id, player_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_debates_status ON community_debates(status, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_debate_args ON community_debate_arguments(debate_id, created_at ASC)`;
    // ── Debate Rooms 2.0 (additive) ─────────────────────────────────────
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS phase TEXT NOT NULL DEFAULT 'waiting'`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS phase_started_at BIGINT`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS phase_duration INT DEFAULT 0`;
    await sql `
    CREATE TABLE IF NOT EXISTS community_debate_raised_hands (
      id TEXT PRIMARY KEY,
      debate_id TEXT NOT NULL REFERENCES community_debates(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      side TEXT NOT NULL,
      raised_at BIGINT NOT NULL,
      UNIQUE(debate_id, player_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_debate_raised_hands ON community_debate_raised_hands(debate_id, raised_at)`;
    // ── Activity Feed (additive) ──────────────────────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS activity_events (
      id          TEXT PRIMARY KEY,
      actor_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      event_type  TEXT NOT NULL,
      target_id   TEXT,
      payload     TEXT NOT NULL DEFAULT '{}',
      created_at  BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_activity_actor ON activity_events(actor_id, created_at DESC)`;
    // ── Secret Profiles / Privacy additive columns ────────────────────────
    await sql `ALTER TABLE community_privacy_settings ADD COLUMN IF NOT EXISTS profile_mode TEXT NOT NULL DEFAULT 'public'`;
    // ── Community Admin & Owner Panel (additive) ──────────────────────────
    await sql `
    CREATE TABLE IF NOT EXISTS community_warnings (
      id         TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL,
      issued_by  TEXT NOT NULL,
      reason     TEXT NOT NULL DEFAULT '',
      issued_at  BIGINT NOT NULL
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_suspensions (
      id           TEXT PRIMARY KEY,
      player_id    TEXT NOT NULL,
      suspended_by TEXT NOT NULL,
      reason       TEXT NOT NULL DEFAULT '',
      issued_at    BIGINT NOT NULL,
      expires_at   BIGINT NOT NULL,
      active       INTEGER NOT NULL DEFAULT 1
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS community_mutes (
      id         TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL,
      muted_by   TEXT NOT NULL,
      reason     TEXT NOT NULL DEFAULT '',
      issued_at  BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      active     INTEGER NOT NULL DEFAULT 1
    )
  `;
    // Soft-delete columns for posts / comments / debates
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS deleted_at BIGINT`;
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS deleted_by TEXT`;
    await sql `ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS deleted_at BIGINT`;
    await sql `ALTER TABLE community_post_comments ADD COLUMN IF NOT EXISTS deleted_by TEXT`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS deleted_at BIGINT`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS deleted_by TEXT`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS locked INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS pinned INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE community_debates ADD COLUMN IF NOT EXISTS featured INTEGER NOT NULL DEFAULT 0`;
    // Extended report columns
    await sql `ALTER TABLE community_reports ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'post'`;
    await sql `ALTER TABLE community_reports ADD COLUMN IF NOT EXISTS comment_id TEXT`;
    await sql `ALTER TABLE community_reports ADD COLUMN IF NOT EXISTS debate_id TEXT`;
    await sql `ALTER TABLE community_reports ADD COLUMN IF NOT EXISTS target_player_id TEXT`;
    // Email auth columns (added after initial schema — needed for email/password registration)
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS email TEXT`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS password_hash TEXT`;
    await sql `CREATE UNIQUE INDEX IF NOT EXISTS idx_players_email ON players(email) WHERE email IS NOT NULL`;
    // Profile control columns
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS profile_locked INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS secret_mode_disabled INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS force_public INTEGER NOT NULL DEFAULT 0`;
    // Anonymous post flag
    await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false`;
    // Pet level-up system
    await sql `
    CREATE TABLE IF NOT EXISTS player_pets (
      player_id TEXT PRIMARY KEY,
      pet_xp    INTEGER NOT NULL DEFAULT 0,
      pet_level INTEGER NOT NULL DEFAULT 1,
      updated_at BIGINT NOT NULL DEFAULT 0
    )
  `;
    // PvP Tournaments
    await sql `
    CREATE TABLE IF NOT EXISTS tournaments (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'open',
      max_players INTEGER NOT NULL DEFAULT 8,
      prize_coins INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      started_at BIGINT,
      ended_at   BIGINT,
      winner_id  TEXT
    )
  `;
    await sql `
    CREATE TABLE IF NOT EXISTS tournament_participants (
      tournament_id TEXT NOT NULL,
      player_id     TEXT NOT NULL,
      seed          INTEGER NOT NULL DEFAULT 0,
      eliminated    BOOLEAN NOT NULL DEFAULT false,
      joined_at     BIGINT NOT NULL,
      PRIMARY KEY (tournament_id, player_id)
    )
  `;
    /*
     * დებილების ტესტი — attempts and the board.
     *
     * Every attempt is kept rather than only the best. The board ranks each
     * player's best, but the history is what lets the next test avoid the
     * questions they just saw — and a game whose whole promise is "you will not
     * get the same twelve twice" needs to remember which twelve those were.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS dumb_attempts (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL,
      correct      INTEGER NOT NULL,
      total        INTEGER NOT NULL,
      duration_ms  BIGINT NOT NULL DEFAULT 0,
      question_ids TEXT NOT NULL DEFAULT '[]',
      created_at   BIGINT NOT NULL
    )
  `;
    /*
     * Which category the run was drawn from, so each one can have its own board.
     * Rows written before categories existed were all mixed draws, which is what
     * the default says — no backfill needed.
     */
    await sql `ALTER TABLE dumb_attempts ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'mixed'`;
    /*
     * The board reads one row per player, ordered by score then time; the history
     * read is per player, newest first. Both now filter by category, so both
     * indexes lead with it — and the pre-category pair is dropped rather than left
     * behind, because CREATE INDEX IF NOT EXISTS would have kept the old
     * definition under the old name and quietly indexed the wrong columns.
     */
    await sql `DROP INDEX IF EXISTS idx_dumb_user`;
    await sql `DROP INDEX IF EXISTS idx_dumb_board`;
    await sql `CREATE INDEX IF NOT EXISTS idx_dumb_user_cat ON dumb_attempts(user_id, category, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_dumb_board_cat ON dumb_attempts(category, user_id, correct DESC, duration_ms ASC)`;
    /*
     * სიტყვა — one row per player per puzzle, and one row of standing per player.
     *
     * The day's guesses live in a single row rather than one row per guess, so
     * "what has this player done today" is a read by primary key — which is what
     * the screen asks on every open, including every open by somebody who has
     * already finished and just wants to see the grid again.
     *
     * The solution is not stored. It is derived from the puzzle number, so there
     * is no table anywhere holding today's answer next to a user id.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS word_days (
      user_id     TEXT NOT NULL,
      puzzle      INTEGER NOT NULL,
      date_key    TEXT NOT NULL,
      guesses     TEXT NOT NULL DEFAULT '[]',
      solved      BOOLEAN NOT NULL DEFAULT FALSE,
      finished    BOOLEAN NOT NULL DEFAULT FALSE,
      started_at  BIGINT NOT NULL,
      finished_at BIGINT,
      PRIMARY KEY (user_id, puzzle)
    )
  `;
    // The board reads one puzzle's finished rows, fewest guesses first.
    await sql `CREATE INDEX IF NOT EXISTS idx_word_board ON word_days(puzzle, solved, finished_at)`;
    /*
     * Standing. `last_solved` is the puzzle number, not a date: the streak rule
     * is "consecutive PUZZLES", and comparing puzzle numbers cannot be thrown
     * off by a time zone the way comparing dates can.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS word_stats (
      user_id     TEXT PRIMARY KEY,
      played      INTEGER NOT NULL DEFAULT 0,
      wins        INTEGER NOT NULL DEFAULT 0,
      streak      INTEGER NOT NULL DEFAULT 0,
      max_streak  INTEGER NOT NULL DEFAULT 0,
      last_solved INTEGER,
      dist        TEXT NOT NULL DEFAULT '[0,0,0,0,0,0]'
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_word_streak ON word_stats(max_streak DESC, streak DESC)`;
    /*
     * ტკბილეული თუ ხრიკი — one row per walk down the street.
     *
     * The walk is stored whole after every door (`state`, JSON), so a reconnect
     * resumes it exactly. `banked` is copied out of it so the season board is a
     * plain SUM; it is 0 until the walk ends at home.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS tot_runs (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL,
      season      INTEGER NOT NULL,
      date_key    TEXT NOT NULL,
      state       TEXT NOT NULL,
      status      TEXT NOT NULL,
      banked      INTEGER NOT NULL DEFAULT 0,
      started_at  BIGINT NOT NULL,
      finished_at BIGINT
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_tot_user_day ON tot_runs(user_id, date_key)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_tot_season ON tot_runs(season, status)`;
    /*
     * What candy was spent on. The wallet is candy carried home minus this; the
     * season board reads tot_runs alone, so spending never costs a place on it.
     * `coins` is set for an exchange, and is what the daily coin cap sums.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS tot_spend (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      season     INTEGER NOT NULL,
      date_key   TEXT NOT NULL,
      kind       TEXT NOT NULL,
      item       TEXT NOT NULL,
      candy      INTEGER NOT NULL,
      coins      INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_tot_spend_user ON tot_spend(user_id, season, date_key)`;
    // One row per paid season prize: the key is what makes paying it twice impossible.
    await sql `
    CREATE TABLE IF NOT EXISTS tot_prizes (
      season   INTEGER NOT NULL,
      rank     INTEGER NOT NULL,
      user_id  TEXT NOT NULL,
      paid_at  BIGINT NOT NULL,
      PRIMARY KEY (season, rank)
    )
  `;
    // VOID IQ — cognitive test attempts + public leaderboard
    await sql `
    CREATE TABLE IF NOT EXISTS iq_attempts (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL,
      iq            INTEGER NOT NULL,
      percentile    INTEGER NOT NULL,
      band          TEXT NOT NULL DEFAULT '',
      raw_score     REAL NOT NULL DEFAULT 0,
      max_score     REAL NOT NULL DEFAULT 0,
      correct       INTEGER NOT NULL DEFAULT 0,
      total         INTEGER NOT NULL DEFAULT 0,
      domain_scores TEXT NOT NULL DEFAULT '{}',
      duration_ms   BIGINT NOT NULL DEFAULT 0,
      verified      BOOLEAN NOT NULL DEFAULT true,
      flags         TEXT NOT NULL DEFAULT '[]',
      is_highest    BOOLEAN NOT NULL DEFAULT false,
      created_at    BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_iq_user ON iq_attempts(user_id, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_iq_board ON iq_attempts(verified, is_highest, iq DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_iq_window ON iq_attempts(verified, created_at, iq DESC)`;
    // Completion gating: only tests where most questions were answered count on the
    // leaderboard. `answered` is null for legacy rows (grandfathered as complete);
    // new attempts store the real count so quits are excluded going forward.
    await sql `ALTER TABLE iq_attempts ADD COLUMN IF NOT EXISTS answered INTEGER`;
    // One-time repair: an earlier build set answered=0 for every legacy iq<=60 row,
    // which wrongly hid legitimate low-scoring finishers (not just quitters).
    // Restore them (answered=0 → NULL = grandfathered complete). Runs once.
    {
        const [done] = await sql `SELECT value FROM app_settings WHERE key = 'iq_answered_revert'`;
        if (!done) {
            await sql `UPDATE iq_attempts SET answered = NULL WHERE answered = 0`;
            await sql `INSERT INTO app_settings (key, value) VALUES ('iq_answered_revert', 'done') ON CONFLICT (key) DO NOTHING`;
        }
    }
    // ბატონი მაქსის თავსატეხი — psychological profile results + trait leaderboard
    await sql `
    CREATE TABLE IF NOT EXISTS max_puzzle_results (
      user_id       TEXT PRIMARY KEY,
      archetype     TEXT NOT NULL,
      archetype_ka  TEXT NOT NULL DEFAULT '',
      independence  INTEGER NOT NULL DEFAULT 0,
      rationality   INTEGER NOT NULL DEFAULT 0,
      conformity    INTEGER NOT NULL DEFAULT 0,
      ambition      INTEGER NOT NULL DEFAULT 0,
      risk          INTEGER NOT NULL DEFAULT 0,
      status_desire INTEGER NOT NULL DEFAULT 0,
      skepticism    INTEGER NOT NULL DEFAULT 0,
      moral_flex    INTEGER NOT NULL DEFAULT 0,
      completions   INTEGER NOT NULL DEFAULT 1,
      created_at    BIGINT NOT NULL,
      updated_at    BIGINT NOT NULL
    )
  `;
    // ── ფორმალური ლოგიკის აკადემია ────────────────────────────────────
    // One row per player: the Logic Rating plus every lifetime counter the
    // profile screen shows, so a stats read is a single primary-key lookup.
    await sql `
    CREATE TABLE IF NOT EXISTS logic_profiles (
      user_id           TEXT PRIMARY KEY,
      rating            INTEGER NOT NULL DEFAULT 1200,
      peak_rating       INTEGER NOT NULL DEFAULT 1200,
      answered          INTEGER NOT NULL DEFAULT 0,
      correct           INTEGER NOT NULL DEFAULT 0,
      total_ms          BIGINT  NOT NULL DEFAULT 0,
      tests             INTEGER NOT NULL DEFAULT 0,
      streak            INTEGER NOT NULL DEFAULT 0,
      best_streak       INTEGER NOT NULL DEFAULT 0,
      daily_streak      INTEGER NOT NULL DEFAULT 0,
      best_daily_streak INTEGER NOT NULL DEFAULT 0,
      last_daily        TEXT,
      hardest           TEXT NOT NULL DEFAULT '',
      xp                INTEGER NOT NULL DEFAULT 0,
      created_at        BIGINT  NOT NULL,
      updated_at        BIGINT  NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_rating ON logic_profiles(rating DESC)`;
    // Which questions a player has already seen, so the picker can avoid
    // repeating them until the bank is exhausted.
    await sql `
    CREATE TABLE IF NOT EXISTS logic_seen (
      user_id     TEXT NOT NULL,
      question_id TEXT NOT NULL,
      seen_at     BIGINT NOT NULL,
      PRIMARY KEY (user_id, question_id)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_seen_user ON logic_seen(user_id, seen_at DESC)`;
    // One row per finished session — the weekly/monthly boards sum over this.
    await sql `
    CREATE TABLE IF NOT EXISTS logic_results (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL,
      mode         TEXT NOT NULL,
      level        TEXT NOT NULL DEFAULT '',
      score        INTEGER NOT NULL DEFAULT 0,
      correct      INTEGER NOT NULL DEFAULT 0,
      total        INTEGER NOT NULL DEFAULT 0,
      rating_delta INTEGER NOT NULL DEFAULT 0,
      duration_ms  BIGINT  NOT NULL DEFAULT 0,
      created_at   BIGINT  NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_results_user ON logic_results(user_id, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_results_window ON logic_results(created_at DESC)`;
    await sql `
    CREATE TABLE IF NOT EXISTS logic_achievements (
      user_id   TEXT NOT NULL,
      code      TEXT NOT NULL,
      earned_at BIGINT NOT NULL,
      PRIMARY KEY (user_id, code)
    )
  `;
    // The exam is a separate, gated event: one sitting a week, scored out of 100,
    // on its own leaderboard. `is_best` marks the row the board ranks, so a worse
    // retake never costs a player their standing.
    await sql `
    CREATE TABLE IF NOT EXISTS logic_exam_attempts (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL,
      score        INTEGER NOT NULL DEFAULT 0,
      correct      INTEGER NOT NULL DEFAULT 0,
      total        INTEGER NOT NULL DEFAULT 0,
      by_level     TEXT NOT NULL DEFAULT '{}',
      duration_ms  BIGINT  NOT NULL DEFAULT 0,
      timed_out    BOOLEAN NOT NULL DEFAULT false,
      is_best      BOOLEAN NOT NULL DEFAULT false,
      created_at   BIGINT  NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_exam_user ON logic_exam_attempts(user_id, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_logic_exam_board ON logic_exam_attempts(is_best, score DESC)`;
    // ── Merge Evolution ───────────────────────────────────────────────
    // One row per player holds the whole organism. Resources and upgrades are
    // JSON because their shape is game-design, not schema — adding a resource
    // tier should not need a migration.
    await sql `
    CREATE TABLE IF NOT EXISTS merge_profiles (
      user_id        TEXT PRIMARY KEY,
      stage          INTEGER NOT NULL DEFAULT 0,
      xp             INTEGER NOT NULL DEFAULT 0,
      energy         INTEGER NOT NULL DEFAULT 40,
      energy_at      BIGINT  NOT NULL DEFAULT 0,
      chest_meter    INTEGER NOT NULL DEFAULT 0,
      resources      TEXT    NOT NULL DEFAULT '{}',
      chests         TEXT    NOT NULL DEFAULT '{}',
      upgrades       TEXT    NOT NULL DEFAULT '{}',
      taps           INTEGER NOT NULL DEFAULT 0,
      merges         INTEGER NOT NULL DEFAULT 0,
      opened         INTEGER NOT NULL DEFAULT 0,
      last_social    TEXT,
      created_at     BIGINT  NOT NULL,
      updated_at     BIGINT  NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_merge_stage ON merge_profiles(stage DESC, xp DESC)`;
    // ── ნუარი — finished adventure runs ────────────────────────────────
    // Every finished run is kept so a profile can show a history, but the
    // leaderboard reads each player's best only (see noirService.leaderboard).
    await sql `
    CREATE TABLE IF NOT EXISTS noir_runs (
      id          BIGSERIAL PRIMARY KEY,
      user_id     TEXT    NOT NULL,
      name        TEXT    NOT NULL DEFAULT '',
      ending_id   TEXT    NOT NULL,
      tone        TEXT    NOT NULL,
      chapter     INTEGER NOT NULL DEFAULT 0,
      scenes_seen INTEGER NOT NULL DEFAULT 0,
      score       INTEGER NOT NULL DEFAULT 0,
      created_at  BIGINT  NOT NULL
    )
  `;
    // The board groups by user and takes a max, so lead with user_id.
    await sql `CREATE INDEX IF NOT EXISTS idx_noir_user_score ON noir_runs(user_id, score DESC)`;
    // A completed test may be converted into a chest upgrade exactly ONCE. Without
    // this ledger a single old IQ attempt would boost every chest forever, which
    // rewards having taken a test rather than keeping at it.
    await sql `
    CREATE TABLE IF NOT EXISTS merge_boosts (
      user_id    TEXT NOT NULL,
      source     TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      used_at    BIGINT NOT NULL,
      PRIMARY KEY (user_id, source, source_ref)
    )
  `;
    // Country is needed for the national board; nullable, set by the player.
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS country TEXT`;
    // The owner's "Offline" status (lib/stealth.ts).
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS appear_offline BOOLEAN NOT NULL DEFAULT FALSE`;
    /*
     * Going live.
     *
     * One row per broadcast, kept after it ends: the end-of-live summary reads
     * from it, and "who was live yesterday" is a question worth being able to
     * answer. `status` is not derived from `ended_at` being null — a session
     * whose host's connection died has no end time and is not still live, and the
     * heartbeat is what tells the difference.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS live_sessions (
      id            TEXT PRIMARY KEY,
      host_id       TEXT NOT NULL,
      title         TEXT NOT NULL DEFAULT '',
      visibility    TEXT NOT NULL DEFAULT 'public',
      game_context  TEXT,
      status        TEXT NOT NULL DEFAULT 'live',
      started_at    BIGINT NOT NULL,
      ended_at      BIGINT,
      last_beat_at  BIGINT NOT NULL,
      peak_viewers  INTEGER NOT NULL DEFAULT 0,
      total_viewers INTEGER NOT NULL DEFAULT 0,
      total_hearts  INTEGER NOT NULL DEFAULT 0
    )
  `;
    // "Is this person live right now" is asked for every avatar on every screen,
    // so it has to be an index hit on the host rather than a scan.
    await sql `CREATE INDEX IF NOT EXISTS idx_live_host_status ON live_sessions(host_id, status)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_live_status_started ON live_sessions(status, started_at DESC)`;
    /*
     * Who watched, and when.
     *
     * Peak concurrency cannot be recovered from a counter — it has to be observed
     * while it is happening — so `peak_viewers` is kept on the session and this
     * table is the record behind the total and the summary.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS live_viewers (
      session_id TEXT NOT NULL,
      user_id    TEXT NOT NULL,
      joined_at  BIGINT NOT NULL,
      left_at    BIGINT,
      PRIMARY KEY (session_id, user_id, joined_at)
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_live_viewers_session ON live_viewers(session_id)`;
    /*
     * Gifts sent during a broadcast.
     *
     * A row per tap, not an aggregate, because the interesting question is "who"
     * — the host wants to thank the person who just sent a crown by name, and a
     * counter cannot answer that. The taps are naturally throttled by costing
     * money: you cannot spam what you have to pay for.
     *
     * Deliberately NOT `player_gifts`. That table is a profile keepsake — rarity,
     * season, pinning, a wall that lasts forever. A live gift is a one-to-ten-coin
     * impulse that is off the screen in two seconds, and two hundred of them from
     * one evening would bury a real gift wall.
     *
     * `coins` is copied in rather than read back from the catalog, because a price
     * that changes next month must not rewrite what somebody paid last month.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS live_gifts (
      id         TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      host_id    TEXT NOT NULL,
      sender_id  TEXT NOT NULL,
      gift_id    TEXT NOT NULL,
      coins      INTEGER NOT NULL,
      created_at BIGINT NOT NULL
    )
  `;
    await sql `CREATE INDEX IF NOT EXISTS idx_live_gifts_session ON live_gifts(session_id)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_live_gifts_sender ON live_gifts(sender_id, created_at DESC)`;
    /*
     * What the broadcast earned, and whether it has been paid.
     *
     * The sender is charged the instant they tap — anything else lets somebody
     * send gifts they cannot afford. The host is paid when the stream ends, which
     * is what the coins are doing on the session in between.
     *
     * `gifts_paid_at` is the idempotency key for that payout. An end arrives from
     * the button, from the reaper and from starting a second broadcast, and any
     * two of them can race; paying twice is the one bug in this feature nobody
     * would report.
     */
    await sql `ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS gift_coins INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS gift_count INTEGER NOT NULL DEFAULT 0`;
    await sql `ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS gifts_paid_at BIGINT`;
    // The moving name an owner picked for themselves ('blue' | 'gold'); NULL = the usual staff green.
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS name_shine TEXT`;
    /*
     * Where every point of XP came from.
     *
     * `players.xp` and `players.level` already existed and were already shared by
     * every game — one pool, one level, one set of cosmetics. What was missing was
     * provenance: `addXP(id, 20)` recorded a number and nothing else, so nobody
     * could say how much of a player's level came from mafia and how much from
     * ludo, and there was no way to audit a backfill or undo a bad award.
     *
     * This is that ledger, and it is append-only. The rollups the profile shows
     * are GROUP BY over it rather than counters kept alongside — a counter and a
     * ledger disagree eventually, and then neither can be trusted.
     *
     * `source` is deliberately not an enum. A game is only one kind of thing that
     * can earn XP; posting, going live and referring a friend are others, and the
     * point of the ledger is that adding one costs a string, not a migration.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS legacy_xp_events (
      id         BIGSERIAL PRIMARY KEY,
      user_id    TEXT NOT NULL,
      source     TEXT NOT NULL,
      amount     INTEGER NOT NULL,
      reason     TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL
    )
  `;
    // The profile's breakdown groups one player's events by source; the timeline
    // reads them newest first. Both start from user_id, so it leads.
    await sql `CREATE INDEX IF NOT EXISTS idx_legacy_xp_user ON legacy_xp_events(user_id, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_legacy_xp_user_source ON legacy_xp_events(user_id, source)`;
    /*
     * One row per (player, source, ref) for anything that must never be counted
     * twice — a backfill above all, which by definition runs over history that is
     * already there. Without it, running the migration twice doubles everybody.
     */
    await sql `
    CREATE TABLE IF NOT EXISTS legacy_xp_grants (
      user_id    TEXT NOT NULL,
      source     TEXT NOT NULL,
      ref        TEXT NOT NULL,
      granted_at BIGINT NOT NULL,
      PRIMARY KEY (user_id, source, ref)
    )
  `;
    /*
     * Level coins (xpCore.ts): `level_reward_paid` is the highest level that is settled. A player who was here before
     * coins existed is marked with the level they already hold — those levels are never paid. Only rows with no mark
     * are touched, so it is written once per player; nobody gets a coin from it.
     */
    await sql `ALTER TABLE players ADD COLUMN IF NOT EXISTS level_reward_paid INTEGER`;
    await sql `
    UPDATE players p
    SET level_reward_paid = GREATEST(${FIRST_REWARD_LEVEL - 1}::int, p.level,
      (SELECT COUNT(*)::int FROM unnest(${[...LEVEL_THRESHOLDS]}::int[]) AS t(x) WHERE p.xp >= t.x))
    WHERE p.level_reward_paid IS NULL
  `;
    // The owner's «დღის სტატისტიკა» and «ქოინების კონტროლი» (ownerStats.ts). One row per player per Tbilisi day they
    // connected, and when that began being written; the indexes keep the two screens' windows cheap.
    await sql `CREATE TABLE IF NOT EXISTS player_days (day TEXT NOT NULL, player_id TEXT NOT NULL, at BIGINT NOT NULL, PRIMARY KEY (day, player_id))`;
    await sql `CREATE TABLE IF NOT EXISTS stats_since (id TEXT PRIMARY KEY, at BIGINT NOT NULL)`;
    await sql `INSERT INTO stats_since (id, at) VALUES ('player_days', ${Date.now()}) ON CONFLICT (id) DO NOTHING`;
    await sql `CREATE INDEX IF NOT EXISTS idx_coin_tx_created ON coin_transactions (created_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_coin_tx_player_created ON coin_transactions (player_id, created_at DESC)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_players_joined ON players (joined_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_game_history_ended ON game_history (ended_at)`;
    await sql `CREATE INDEX IF NOT EXISTS idx_reports_created ON reports (created_at)`;
    // Verify connection
    const [{ cnt }] = await sql `SELECT COUNT(*) as cnt FROM players`;
    console.log(`[Database] connected successfully`);
    console.log(`[Database] schema/migration check passed — ${cnt} players`);
}
//# sourceMappingURL=db.js.map