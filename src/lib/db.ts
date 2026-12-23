import "server-only";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { setRegion } from "./format";

// Single SQLite file under DATA_DIR (mount /data in Docker / Unraid appdata).
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

// A "Mark bought" tapped again because the page hadn't caught up yet saved a second purchase.
// Drop those repeats: same buyer and wish, saved within five minutes of an earlier purchase that
// already covered the wish, and not touched since (no stage, tracking, hiding spot or thank-you).
export const DROP_REPEAT_PURCHASES = `
  DELETE FROM purchases WHERE id IN (
    SELECT p2.id FROM purchases p2
    JOIN purchases p1 ON p1.item_id = p2.item_id AND p1.buyer_user_id = p2.buyer_user_id AND p1.id < p2.id
    JOIN items i ON i.id = p2.item_id
    WHERE p1.status != 'rejected' AND p2.status != 'rejected'
      AND p2.created_at - p1.created_at BETWEEN 0 AND 300
      AND p2.stage = 'bought' AND p2.tracking = '' AND p2.hiding_spot = ''
      AND NOT EXISTS (SELECT 1 FROM thanks t WHERE t.purchase_id = p2.id)
      AND (SELECT COALESCE(SUM(p0.quantity), 0) FROM purchases p0
           WHERE p0.item_id = p2.item_id AND p0.id < p2.id AND p0.status != 'rejected') >= MAX(1, i.quantity)
  );
`;

const MIGRATIONS: string[] = [
  // 1: core schema
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT,
    oidc_sub TEXT UNIQUE,
    avatar TEXT NOT NULL DEFAULT 'raccoon',
    theme TEXT NOT NULL DEFAULT 'system',
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pending_2fa INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL
  );
  -- A user owns one or more profiles (themselves, plus e.g. kids without accounts).
  CREATE TABLE profiles (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'goose',
    is_primary INTEGER NOT NULL DEFAULT 0,
    birthday TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE families (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE family_members (
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member',
    PRIMARY KEY (family_id, user_id)
  );
  -- Connected families (e.g. grandparents' household) that lists can be shared with.
  CREATE TABLE family_links (
    family_a INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    family_b INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    PRIMARY KEY (family_a, family_b)
  );
  CREATE TABLE lists (
    id INTEGER PRIMARY KEY,
    profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    emoji TEXT NOT NULL DEFAULT '🎁',
    occasion TEXT NOT NULL DEFAULT '',
    event_date TEXT,
    -- private: only owner | family: all of owner's families | custom: chosen families
    visibility TEXT NOT NULL DEFAULT 'family',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE list_families (
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, family_id)
  );
  CREATE TABLE list_hidden_users (
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, user_id)
  );
  -- Whitelisted emails that can edit through a secret link, no account needed.
  CREATE TABLE list_guests (
    id INTEGER PRIMARY KEY,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE,
    token TEXT NOT NULL UNIQUE,
    can_edit INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (list_id, email)
  );
  CREATE TABLE items (
    id INTEGER PRIMARY KEY,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    store TEXT NOT NULL DEFAULT '',
    price_cents INTEGER,
    currency TEXT NOT NULL DEFAULT 'USD',
    image_url TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 2,
    quantity INTEGER NOT NULL DEFAULT 1,
    claimed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    claimed_name TEXT,
    purchased INTEGER NOT NULL DEFAULT 0,
    price_checked_at INTEGER,
    created_by_guest TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE price_history (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    price_cents INTEGER NOT NULL,
    store TEXT NOT NULL DEFAULT '',
    checked_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  -- AI ideas land here for review; nothing is auto-added to a list.
  CREATE TABLE suggestions (
    id INTEGER PRIMARY KEY,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    est_price_cents INTEGER,
    source TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE notifications (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT NOT NULL DEFAULT '',
    read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE INDEX idx_items_list ON items(list_id);
  CREATE INDEX idx_lists_profile ON lists(profile_id);
  CREATE INDEX idx_notifications_user ON notifications(user_id, read);
  `,
  // 2: item details & categories, co-owners, purchases with review, avatar unlocks
  `
  ALTER TABLE items ADD COLUMN category TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN variant TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN color TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN size TEXT NOT NULL DEFAULT '';
  ALTER TABLE suggestions ADD COLUMN store TEXT NOT NULL DEFAULT '';
  ALTER TABLE suggestions ADD COLUMN category TEXT NOT NULL DEFAULT '';
  ALTER TABLE lists ADD COLUMN review_purchases INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN unlocked_avatars TEXT NOT NULL DEFAULT '';
  -- Extra people who can manage a list besides the profile's owner.
  CREATE TABLE list_owners (
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, user_id)
  );
  CREATE TABLE purchases (
    id INTEGER PRIMARY KEY,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    item_title TEXT NOT NULL,
    buyer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    buyer_name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price_cents INTEGER,
    store TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    -- confirmed | pending (waiting for a list manager) | rejected
    status TEXT NOT NULL DEFAULT 'confirmed',
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_purchases_list ON purchases(list_id);
  CREATE INDEX idx_purchases_item ON purchases(item_id);
  -- Carry over items already marked bought.
  INSERT INTO purchases (item_id, list_id, item_title, buyer_user_id, buyer_name, quantity, price_cents, store)
    SELECT id, list_id, title, claimed_by, COALESCE(claimed_name, 'Someone'), quantity, price_cents, store
    FROM items WHERE purchased = 1;
  `,
  // 3: cross-store offers and product details for AI ideas
  `
  CREATE TABLE offers (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    store TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    score REAL NOT NULL DEFAULT 0,
    ai_checked INTEGER NOT NULL DEFAULT 0,
    checked_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_offers_item ON offers(item_id);
  ALTER TABLE items ADD COLUMN offers_checked_at INTEGER;
  ALTER TABLE suggestions ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
  `,
  // 4: a profile you manage can stand for another member (secret idea lists for them)
  `
  ALTER TABLE profiles ADD COLUMN linked_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
  `,
  // 5: what gift-givers (and the AI) should know about a person, plus gift-chat history
  `
  ALTER TABLE profiles ADD COLUMN age INTEGER;
  ALTER TABLE profiles ADD COLUMN likes TEXT NOT NULL DEFAULT '';
  ALTER TABLE profiles ADD COLUMN dislikes TEXT NOT NULL DEFAULT '';
  ALTER TABLE profiles ADD COLUMN sizes TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE profiles ADD COLUMN gift_notes TEXT NOT NULL DEFAULT '';
  CREATE TABLE chat_messages (
    id INTEGER PRIMARY KEY,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_chat_list_user ON chat_messages(list_id, user_id);
  `,
  // 6: group gifts (shoppers chip in toward one wish)
  `
  CREATE TABLE pledges (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (item_id, user_id)
  );
  CREATE INDEX idx_pledges_item ON pledges(item_id);
  `,
  // 7: Secret Santa exchanges
  `
  CREATE TABLE exchanges (
    id INTEGER PRIMARY KEY,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    budget_cents INTEGER,
    exchange_date TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    drawn_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  -- giftee_id is who this person gives to; only they ever see it.
  CREATE TABLE exchange_people (
    exchange_id INTEGER NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    household TEXT NOT NULL DEFAULT '',
    giftee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    done INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (exchange_id, user_id)
  );
  `,
  // 8: thank-you notes after the gifts are opened
  `
  CREATE TABLE thanks (
    id INTEGER PRIMARY KEY,
    purchase_id INTEGER UNIQUE REFERENCES purchases(id) ON DELETE SET NULL,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    from_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    to_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sticker TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  `,
  // 9: must-have gold stars (up to three per list)
  `
  ALTER TABLE items ADD COLUMN must_have INTEGER NOT NULL DEFAULT 0;
  `,
  // 10: badges and the golden rolls they earn
  `
  ALTER TABLE users ADD COLUMN badges TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN bonus_rolls INTEGER NOT NULL DEFAULT 0;
  `,
  // 11: wishes added in kid mode wait for a parent before shoppers see them
  `
  ALTER TABLE items ADD COLUMN needs_approval INTEGER NOT NULL DEFAULT 0;
  `,
  // 12: past gifts: wishes marked received or no longer wanted move to an archive
  `
  ALTER TABLE items ADD COLUMN archived_at INTEGER;
  ALTER TABLE items ADD COLUMN archive_reason TEXT NOT NULL DEFAULT '';
  `,
  // 13: yearly occasions roll their date forward
  `
  ALTER TABLE lists ADD COLUMN yearly INTEGER NOT NULL DEFAULT 0;
  `,
  // 14: non-product wishes (experiences, gift cards, money funds)
  `
  ALTER TABLE items ADD COLUMN kind TEXT NOT NULL DEFAULT 'product';
  `,
  // 15: secret read-only link for printouts and QR codes
  `
  ALTER TABLE lists ADD COLUMN view_token TEXT;
  CREATE UNIQUE INDEX idx_lists_view_token ON lists(view_token);
  `,
  // 16: private calendar feed
  `
  ALTER TABLE users ADD COLUMN calendar_token TEXT;
  CREATE UNIQUE INDEX idx_users_calendar_token ON users(calendar_token);
  `,
  // 17: when sizes were last checked (unknown before now, so start from the profile's age)
  `
  ALTER TABLE profiles ADD COLUMN sizes_updated_at INTEGER;
  UPDATE profiles SET sizes_updated_at = created_at WHERE sizes NOT IN ('', '{}');
  `,
  // 18: week-before event reminders, sent once per list date
  `
  CREATE TABLE reminders_sent (
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    event_date TEXT NOT NULL,
    sent_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (list_id, event_date)
  );
  `,
  // 19: a giver's budgets per person (optionally per occasion), per year
  `
  CREATE TABLE budgets (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    occasion TEXT NOT NULL DEFAULT '',
    year INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    UNIQUE (user_id, profile_id, occasion, year)
  );
  `,
  // 20: price-drop watchlist
  `
  CREATE TABLE price_watches (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    target_cents INTEGER NOT NULL,
    notified_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, item_id)
  );
  CREATE INDEX idx_price_watches_item ON price_watches(item_id);
  `,
  // 21: shipping details on a purchase (buyer and list managers only)
  `
  ALTER TABLE purchases ADD COLUMN tracking TEXT NOT NULL DEFAULT '';
  ALTER TABLE purchases ADD COLUMN carrier TEXT NOT NULL DEFAULT '';
  ALTER TABLE purchases ADD COLUMN expected_at TEXT;
  `,
  // 22: Baxter chat: gift cards and tips stored as data, plus a usage log that outlives
  // "Start over" so the daily limit and cost readout stay honest
  `
  ALTER TABLE chat_messages ADD COLUMN meta TEXT;
  CREATE TABLE chat_usage (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    model TEXT NOT NULL DEFAULT '',
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    web_searches INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_chat_usage_user_time ON chat_usage(user_id, created_at);
  CREATE INDEX idx_chat_usage_time ON chat_usage(created_at);
  `,
  // 23: alerts by email and phone push, and who wants which
  `
  ALTER TABLE users ADD COLUMN alert_email INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN alert_push INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE notifications ADD COLUMN count INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN alert_new_wishes INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE push_subscriptions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_push_user ON push_subscriptions(user_id);
  `,
  // 24: one-time password reset links (by email, or made by an admin)
  `
  CREATE TABLE password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  `,
  // 25: surprise gifts, added by shoppers and hidden from the person the list is for
  `
  ALTER TABLE items ADD COLUMN surprise INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN added_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
  `,
  // 26: anonymous questions about a wish ("which color?"), answered by the list's people
  `
  CREATE TABLE item_questions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    asker_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL DEFAULT '',
    answered_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_item_questions_item ON item_questions(item_id);
  `,
  // 27: when each person last looked at each list, for "new since your last visit"
  `
  CREATE TABLE list_seen (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    seen_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, list_id)
  );
  `,
  // 28: the list owner's own order for their wishes (drag to rank)
  `
  ALTER TABLE items ADD COLUMN rank INTEGER;
  `,
  // 29: API keys so the family's other apps (like Den Duty) can add wishes. Only the hash is kept.
  `
  CREATE TABLE api_tokens (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    last_used_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_api_tokens_user ON api_tokens(user_id);
  `,
  // 30: an admin can say which single sign-on email belongs to someone; it links on their next sign-in.
  `
  ALTER TABLE users ADD COLUMN sso_link_email TEXT COLLATE NOCASE;
  `,
  // 31: shared wishes: one wish that also shows on a sibling's list, so one claim covers both kids
  `
  CREATE TABLE item_shares (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, list_id)
  );
  CREATE INDEX idx_item_shares_list ON item_shares(list_id);
  `,
  // 32: when a wish was claimed, so claims nobody followed up on get a nudge (existing claims start now)
  `
  ALTER TABLE items ADD COLUMN claimed_at INTEGER;
  ALTER TABLE items ADD COLUMN claim_nudged_at INTEGER;
  UPDATE items SET claimed_at = unixepoch() WHERE claimed_by IS NOT NULL;
  `,
  // 33: where to ship gifts, shown only to people shopping for that person
  `
  ALTER TABLE profiles ADD COLUMN ship_address TEXT NOT NULL DEFAULT '';
  `,
  // 34: a giver's private idea jar: gift ideas for someone that only the giver sees
  `
  CREATE TABLE gift_ideas (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    price_cents INTEGER,
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_gift_ideas_user ON gift_ideas(user_id, profile_id);
  `,
  // 35: anonymous notes between a Secret Santa and the person they drew
  `
  CREATE TABLE santa_messages (
    id INTEGER PRIMARY KEY,
    exchange_id INTEGER NOT NULL REFERENCES exchanges(id) ON DELETE CASCADE,
    santa_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    giftee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_santa INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  CREATE INDEX idx_santa_messages_pair ON santa_messages(exchange_id, santa_id, giftee_id);
  `,
  // 36: the buyer's gift tracker: bought, arrived, wrapped, given, and where it's hidden
  `
  ALTER TABLE purchases ADD COLUMN stage TEXT NOT NULL DEFAULT 'bought';
  ALTER TABLE purchases ADD COLUMN hiding_spot TEXT NOT NULL DEFAULT '';
  `,
  // 37: wishes suggested by someone who doesn't manage the list wait for a manager's OK
  `
  ALTER TABLE items ADD COLUMN suggested INTEGER NOT NULL DEFAULT 0;
  `,
  // 38: lookups by person (sign-ins, profiles, families, co-owned lists, claims) and price history by wish
  `
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);
  CREATE INDEX IF NOT EXISTS idx_profiles_linked ON profiles(linked_user_id);
  CREATE INDEX IF NOT EXISTS idx_family_members_user ON family_members(user_id);
  CREATE INDEX IF NOT EXISTS idx_list_owners_user ON list_owners(user_id);
  CREATE INDEX IF NOT EXISTS idx_items_claimed_by ON items(claimed_by);
  CREATE INDEX IF NOT EXISTS idx_price_history_item ON price_history(item_id, checked_at);
  CREATE INDEX IF NOT EXISTS idx_purchases_buyer ON purchases(buyer_user_id);
  `,
  // 39: store photos are copied onto the server; image_source keeps the store's own address
  `
  ALTER TABLE items ADD COLUMN image_source TEXT NOT NULL DEFAULT '';
  ALTER TABLE items ADD COLUMN image_cache_tried_at INTEGER;
  -- A new store picture gets copied soon, even if the old one couldn't be.
  CREATE TRIGGER items_image_changed AFTER UPDATE OF image_url ON items
  WHEN NEW.image_url <> OLD.image_url AND NEW.image_url LIKE 'http%'
  BEGIN UPDATE items SET image_cache_tried_at = NULL WHERE id = NEW.id; END;
  `,
  // 40: purchases saved twice by a second tap on "Mark bought"
  DROP_REPEAT_PURCHASES,
  // 41: several shoppers each getting some of a wish that asks for more than one
  `
  CREATE TABLE claim_shares (
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (item_id, user_id)
  );
  `,
  // 42: what an API key may do. Keys made before this could only add wishes.
  `ALTER TABLE api_tokens ADD COLUMN scopes TEXT NOT NULL DEFAULT 'add';`,
];

function open(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "wishes.db"));
  // synchronous = NORMAL is safe with WAL and skips an fsync on every write, which is what
  // makes saves feel slow on network or FUSE storage (e.g. Unraid's /mnt/user shares).
  db.exec(
    "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;" +
      " PRAGMA cache_size = -16000; PRAGMA temp_store = MEMORY;",
  );
  const version = () => (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  if (version() < MIGRATIONS.length) {
    // IMMEDIATE takes the write lock up front, so concurrent processes migrate one at a time.
    db.exec("BEGIN IMMEDIATE");
    try {
      for (let v = version(); v < MIGRATIONS.length; v++) {
        db.exec(MIGRATIONS[v]);
        db.exec(`PRAGMA user_version = ${v + 1}`);
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  // The household's currency and date style (Settings → Server).
  const reg = db.prepare("SELECT key, value FROM settings WHERE key IN ('currency', 'locale')").all() as { key: string; value: string }[];
  setRegion(Object.fromEntries(reg.map((r) => [r.key, r.value])));
  return db;
}

// Opened lazily (so builds don't touch it) and reused across hot reloads in dev.
const g = globalThis as unknown as { __wishesDb?: DatabaseSync; __wishesStmts?: Map<string, StatementSync> };
function conn(): DatabaseSync {
  return g.__wishesDb ?? (g.__wishesDb = open());
}

// Compiling SQL costs more than running these small queries, so each statement is kept
// and reused. The cache is dropped whenever the connection is.
function stmt(sql: string): StatementSync {
  const db = conn();
  const cache = (g.__wishesStmts ??= new Map());
  let s = cache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    if (cache.size >= 500) cache.clear();
    cache.set(sql, s);
  }
  return s;
}

export function dataDir(): string {
  return DATA_DIR;
}

export function schemaVersion(): number {
  return MIGRATIONS.length;
}

// A consistent copy of the live database in one file (safe while the app is running).
export function vacuumInto(file: string) {
  conn().exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
}

// Let go of the database file so a restore can swap it; the next query opens (and migrates) it again.
export function closeDb() {
  const db = g.__wishesDb;
  g.__wishesDb = undefined;
  g.__wishesStmts = undefined;
  db?.close();
}

type Param = string | number | bigint | null | Uint8Array;

export function get<T>(sql: string, ...params: Param[]): T | undefined {
  return stmt(sql).get(...params) as T | undefined;
}
export function all<T>(sql: string, ...params: Param[]): T[] {
  return stmt(sql).all(...params) as T[];
}
export function run(sql: string, ...params: Param[]) {
  return stmt(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  const db = conn();
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function getSetting(key: string): string | undefined {
  return get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value;
}
export function setSetting(key: string, value: string) {
  run(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}
