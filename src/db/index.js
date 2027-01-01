const { Pool, types } = require('pg');
const config = require('../config');

// BIGINT (OID 20) va NUMERIC/DECIMAL (OID 1700) qiymatlarni JS Number sifatida qaytarish
types.setTypeParser(20, val => (val === null ? null : Number(val)));
types.setTypeParser(1700, val => (val === null ? null : Number(val)));

if (!config.databaseUrl) {
  console.warn('⚠️ DATABASE_URL .env da kiritilmagan! Standart localhost PostgreSQL ishlatiladi.');
}

const connectionString = config.databaseUrl || 'postgresql://postgresql:123123@localhost:5432/sensey_bot_db';

const pool = new Pool({
  connectionString,
  ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('error', (err) => {
  console.error('[PostgreSQL Pool Error]:', err.message);
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {}
    throw err;
  } finally {
    client.release();
  }
}

let initialized = false;

async function initDatabase() {
  if (initialized) return;

  await query(`
    CREATE TABLE IF NOT EXISTS users (
      telegram_id BIGINT PRIMARY KEY,
      username TEXT DEFAULT '',
      first_name TEXT DEFAULT '',
      balance_uzs BIGINT DEFAULT 0,
      is_blocked INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_code TEXT UNIQUE,
      user_id BIGINT REFERENCES users(telegram_id),
      service_id TEXT,
      service_name TEXT,
      quantity INTEGER DEFAULT 1,
      total_uzs BIGINT DEFAULT 0,
      cost_usd DOUBLE PRECISION DEFAULT 0,
      status TEXT DEFAULT 'delivered',
      delivered_products TEXT,
      reseller_order_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      user_id BIGINT REFERENCES users(telegram_id),
      amount_uzs BIGINT DEFAULT 0,
      type TEXT,
      payment_method TEXT,
      status TEXT DEFAULT 'completed',
      external_id TEXT,
      details TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_external_id ON transactions(external_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_user_status ON transactions(user_id, status);

    CREATE TABLE IF NOT EXISTS smm_orders (
      id SERIAL PRIMARY KEY,
      order_code TEXT UNIQUE,
      user_id BIGINT REFERENCES users(telegram_id),
      seensms_order_id BIGINT,
      service_id INTEGER,
      service_name TEXT,
      target_link TEXT,
      quantity INTEGER,
      total_uzs BIGINT DEFAULT 0,
      cost_uzs BIGINT DEFAULT 0,
      profit_uzs BIGINT DEFAULT 0,
      status TEXT DEFAULT 'Pending',
      start_count TEXT,
      remains TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by BIGINT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS joined_via_quiz BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE INDEX IF NOT EXISTS users_quiz_signups ON users (created_at) WHERE joined_via_quiz;

    CREATE TABLE IF NOT EXISTS pending_referrals (
      referred_id BIGINT PRIMARY KEY,
      referrer_id BIGINT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id SERIAL PRIMARY KEY,
      referrer_id BIGINT NOT NULL REFERENCES users(telegram_id),
      referred_id BIGINT NOT NULL UNIQUE REFERENCES users(telegram_id),
      status TEXT NOT NULL DEFAULT 'registered',
      signup_bonus_status TEXT NOT NULL DEFAULT 'pending',
      signup_bonus_tx_id BIGINT,
      stars_bonus_status TEXT NOT NULL DEFAULT 'pending',
      stars_order_code TEXT,
      stars_bonus_tx_id BIGINT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      stars_completed_at TIMESTAMPTZ,
      CONSTRAINT chk_no_self_referral CHECK (referrer_id <> referred_id)
    );

    CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);
    CREATE INDEX IF NOT EXISTS idx_referrals_stars_status ON referrals(stars_bonus_status);

    CREATE TABLE IF NOT EXISTS bonus_transactions (
      id SERIAL PRIMARY KEY,
      unique_key TEXT NOT NULL UNIQUE,
      user_id BIGINT NOT NULL REFERENCES users(telegram_id),
      referred_id BIGINT REFERENCES users(telegram_id),
      referral_id INTEGER REFERENCES referrals(id),
      bonus_type TEXT NOT NULL,
      amount_uzs BIGINT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_bonus_tx_user_id ON bonus_transactions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bonus_tx_referral_id ON bonus_transactions(referral_id);

    CREATE TABLE IF NOT EXISTS admin_expenses (
      id SERIAL PRIMARY KEY,
      category TEXT NOT NULL,
      amount_uzs BIGINT NOT NULL,
      note TEXT DEFAULT '',
      spent_at TIMESTAMPTZ DEFAULT NOW(),
      created_by BIGINT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_admin_expenses_spent_at ON admin_expenses(spent_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_expenses_category ON admin_expenses(category);

    ALTER TABLE users ADD COLUMN IF NOT EXISTS wheel_tickets INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS big_wheel_tickets INTEGER DEFAULT 0;

    CREATE TABLE IF NOT EXISTS wheel_story_submissions (
      id SERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(telegram_id),
      story_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      tickets_awarded INTEGER DEFAULT 0,
      admin_note TEXT DEFAULT '',
      review_deadline_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes'),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      reviewed_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_wheel_story_user ON wheel_story_submissions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_wheel_story_status ON wheel_story_submissions(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS wheel_spins (
      id SERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(telegram_id),
      wheel_type TEXT NOT NULL DEFAULT 'regular',
      prize_key TEXT NOT NULL,
      prize_label TEXT NOT NULL,
      prize_type TEXT NOT NULL,
      amount_uzs BIGINT DEFAULT 0,
      stars_qty INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      target_username TEXT DEFAULT '',
      tx_ref TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      claimed_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_wheel_spins_user ON wheel_spins(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_wheel_spins_status ON wheel_spins(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS million_players (
      user_id BIGINT PRIMARY KEY,
      display_name TEXT NOT NULL,
      best INTEGER NOT NULL DEFAULT 0,
      achieved_at TIMESTAMPTZ,
      seed BIGINT,
      started_at TIMESTAMPTZ
    );
    ALTER TABLE million_players ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ;
    ALTER TABLE million_players ADD COLUMN IF NOT EXISTS block_reason TEXT;
    CREATE INDEX IF NOT EXISTS idx_million_rank
      ON million_players(best DESC, achieved_at, user_id) WHERE best > 0;

    CREATE TABLE IF NOT EXISTS million_blocks (
      user_id BIGINT NOT NULL REFERENCES million_players(user_id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      blocked_until TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (user_id, blocked_until)
    );
    ALTER TABLE million_blocks ADD COLUMN IF NOT EXISTS unblocked_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_million_blocks_time ON million_blocks(blocked_until DESC);
    INSERT INTO million_blocks(user_id, reason, blocked_until)
      SELECT user_id, block_reason, blocked_until FROM million_players
      WHERE block_reason IS NOT NULL AND blocked_until IS NOT NULL
      ON CONFLICT DO NOTHING;

    CREATE TABLE IF NOT EXISTS friend_quizzes (
      id TEXT PRIMARY KEY,
      creator_id BIGINT NOT NULL,
      creator_name TEXT NOT NULL,
      category TEXT NOT NULL,
      lang TEXT NOT NULL,
      questions JSONB NOT NULL,
      answers TEXT NOT NULL CHECK (answers ~ '^[01]{10}$'),
      message TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS quiz_creator ON friend_quizzes (creator_id, created_at DESC);
    -- Keep creation counts when a quiz and its private answers are deleted.
    CREATE TABLE IF NOT EXISTS friend_quiz_creations (
      quiz_id TEXT PRIMARY KEY,
      creator_id BIGINT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );
    INSERT INTO friend_quiz_creations (quiz_id, creator_id, created_at)
      SELECT id, creator_id, created_at FROM friend_quizzes
      ON CONFLICT DO NOTHING;
    CREATE TABLE IF NOT EXISTS friend_results (
      quiz_id TEXT REFERENCES friend_quizzes(id) ON DELETE CASCADE,
      player_id BIGINT NOT NULL,
      player_name TEXT NOT NULL,
      guesses TEXT NOT NULL CHECK (guesses ~ '^[01-]{10}$'),
      score SMALLINT NOT NULL CHECK (score BETWEEN 0 AND 10),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (quiz_id, player_id)
    );
    CREATE INDEX IF NOT EXISTS quiz_ranking ON friend_results (quiz_id, score DESC, created_at);

    CREATE TABLE IF NOT EXISTS gift_orders (
      id UUID PRIMARY KEY,
      buyer_id BIGINT NOT NULL,
      recipient_id BIGINT NOT NULL,
      recipient_label TEXT NOT NULL,
      gift_id TEXT NOT NULL,
      emoji TEXT NOT NULL,
      gift_text TEXT NOT NULL,
      language TEXT NOT NULL,
      star_cost INTEGER NOT NULL CHECK (star_cost > 0),
      price INTEGER NOT NULL CHECK (price >= star_cost),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      checkout_id TEXT UNIQUE
    );
    CREATE INDEX IF NOT EXISTS gift_orders_buyer ON gift_orders(buyer_id, created_at DESC);
    ALTER TABLE gift_orders ADD COLUMN IF NOT EXISTS price_uzs BIGINT CHECK (price_uzs > 0);

    CREATE TABLE IF NOT EXISTS gift_payments (
      charge_id TEXT PRIMARY KEY,
      order_id UUID UNIQUE REFERENCES gift_orders(id),
      payload TEXT NOT NULL,
      payer_id BIGINT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN
        ('paid', 'sending', 'sent', 'refund_due', 'refunding', 'refunded', 'review')),
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS gift_payments_pending ON gift_payments(status, updated_at)
      WHERE status IN ('paid','sending','refund_due','refunding');
    ALTER TABLE gift_payments ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'XTR'
      CHECK (currency IN ('XTR','UZS'));

    CREATE TABLE IF NOT EXISTS gift_topups (
      order_id UUID PRIMARY KEY REFERENCES gift_orders(id),
      sender_id BIGINT NOT NULL,
      stars_before INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity >= 50),
      amount_nano BIGINT NOT NULL,
      reference TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      confirmed_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS gift_topups_pending ON gift_topups(sender_id)
      WHERE confirmed_at IS NULL;

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    INSERT INTO app_settings (key, value) VALUES ('quiz_tracking_since', NOW()::text)
      ON CONFLICT DO NOTHING;
  `);

  // Lift any still-active game penalty when an account becomes the admin.
  await query(`
    WITH released AS (
      UPDATE million_players SET blocked_until = NULL, block_reason = NULL
      WHERE user_id = $1 AND blocked_until > NOW()
      RETURNING user_id
    )
    UPDATE million_blocks SET unblocked_at = NOW()
    WHERE user_id IN (SELECT user_id FROM released)
      AND blocked_until > NOW() AND unblocked_at IS NULL
  `, [config.adminId]);

  initialized = true;
  console.log('✓ Ma\'lumotlar bazasi (PostgreSQL) ishga tushirildi!');
}

module.exports = {
  pool,
  query,
  withTransaction,
  initDatabase
};
