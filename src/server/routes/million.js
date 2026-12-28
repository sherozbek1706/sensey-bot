const router = require('express').Router();
const { randomInt } = require('node:crypto');
const db = require('../../db');
const config = require('../../config');
const { resolveWebAppUser } = require('../middlewares/telegramAuth');
const rules = require('../../../public/million-rules');

function route(handler) {
  return async (req, res) => {
    try {
      // Guests can read the board. Only signed Telegram profiles can play ranked.
      const user = req.get('X-Telegram-Init-Data')
        ? resolveWebAppUser(req, { requireVerified: true }) : null;
      if (req.method !== 'GET' && !user?.verified) return res.sendStatus(401);
      await handler(req, res, user);
    } catch (error) {
      if (!error.status) console.error('[Million]', error.message);
      res.sendStatus(error.status || 500);
    }
  };
}

router.get('/leaderboard', route(async (req, res, user) => {
  const { rows } = await db.query(`
    WITH ranked AS (
      SELECT ROW_NUMBER() OVER (ORDER BY best DESC, achieved_at, user_id) AS rank,
             display_name AS name, best AS score, user_id = $1 AS me
      FROM million_players WHERE best > 0
    )
    SELECT rank, name, score, me FROM ranked WHERE rank <= 100 OR me ORDER BY rank
  `, [user?.userId || 0]);
  res.json({ top: rows.slice(0, 100), mine: rows.find(row => row.me) || null });
}));

function isGameAdmin(user) {
  return Boolean(user?.verified && user.userId === config.adminId);
}

// Serialize starts, finishes and penalties per Telegram account across all devices.
function rankedAction(action) {
  return route(async (req, res, user) => {
    const spamExempt = isGameAdmin(user);
    const result = await db.withTransaction(async client => {
      const name = (user.firstName.trim() || user.username || '❄').slice(0, 36);
      if (action === 'start') {
        await client.query(`
          INSERT INTO million_players (user_id, display_name) VALUES ($1, $2)
          ON CONFLICT (user_id) DO NOTHING
        `, [user.userId, name]);
      }
      const { rows: [player] } = await client.query(`
        SELECT best, seed, block_reason,
          EXTRACT(EPOCH FROM (blocked_until - clock_timestamp())) * 1000 AS remaining,
          EXTRACT(EPOCH FROM (clock_timestamp() - started_at)) * 1000 AS elapsed
        FROM million_players WHERE user_id = $1 FOR UPDATE
      `, [user.userId]);
      if (!player) return { status: 409 };
      if (!spamExempt && player.remaining > 0) {
        return { status: 429, reason: player.block_reason, remainingMs: Math.ceil(player.remaining) };
      }

      if (action === 'start') {
        const seed = randomInt(2 ** 32);
        await client.query(`
          UPDATE million_players SET display_name = $2, seed = $3, started_at = clock_timestamp(),
            blocked_until = NULL, block_reason = NULL WHERE user_id = $1
        `, [user.userId, name, seed]);
        return { seed, best: player.best, spamExempt };
      }

      const { seed, taps } = req.body || {};
      if (!Number.isInteger(seed)) return { status: 400 };
      if (player.seed !== seed || player.elapsed > 86400000) return { status: 409 };
      const trail = rules.audit(taps, { checkSpam: !spamExempt });
      if (!trail) return { status: 400 };
      // Check the server clock too, even if the device reports slower taps.
      const impossiblePace = trail.moves?.length >= 8 && player.elapsed < trail.moves.length * 220;
      if (!spamExempt && (trail.reason || impossiblePace)) {
        const reason = trail.reason || 'rapid';
        await client.query(`
          UPDATE million_players SET seed = NULL, started_at = NULL,
            blocked_until = clock_timestamp() + $2::int * INTERVAL '1 millisecond',
            block_reason = $3 WHERE user_id = $1
        `, [user.userId, rules.blockMs, reason]);
        await client.query(`
          INSERT INTO million_blocks(user_id, reason, blocked_until)
          SELECT user_id, block_reason, blocked_until FROM million_players WHERE user_id = $1
        `, [user.userId]);
        return { status: 429, remainingMs: rules.blockMs, reason };
      }

      if (trail.elapsed > player.elapsed + 50) return { status: 400 };
      const peak = rules.replay(seed, trail.moves);
      if (!peak) return { status: 400 };
      await client.query(`
        UPDATE million_players SET best = GREATEST(best, $2),
          achieved_at = CASE WHEN best < $2 THEN clock_timestamp() ELSE achieved_at END,
          seed = NULL, started_at = NULL WHERE user_id = $1
      `, [user.userId, peak]);
      return { best: Math.max(player.best, peak) };
    });
    res.status(result.status || 200).json(result);
  });
}

router.post('/start', rankedAction('start'));
router.post('/finish', rankedAction('finish'));

router.get('/block-status', route(async (req, res, user) => {
  if (!user?.verified) return res.sendStatus(401);
  if (isGameAdmin(user)) return res.json({ blocked: false });
  const { rows } = await db.query(`
    SELECT 1 FROM million_players WHERE user_id = $1 AND blocked_until > NOW()
  `, [user.userId]);
  res.json({ blocked: rows.length > 0 });
}));

function adminRoute(handler) {
  return route(async (req, res, user) => {
    if (!isGameAdmin(user)) return res.sendStatus(403);
    await handler(req, res);
  });
}

router.get('/admin', adminRoute(async (req, res) => {
  const { rows: [summary] } = await db.query(`
    SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE best > 0) AS ranked,
      COUNT(*) FILTER (WHERE blocked_until > NOW()) AS blocked,
      COALESCE((SELECT value FROM app_settings WHERE key = 'million_reset'), '') AS reset
    FROM million_players
  `);
  if (req.query.summary === '1') return res.json({ summary });

  const size = 20;
  const page = Math.max(1, Math.min(1000000, parseInt(req.query.page, 10) || 1));
  const search = String(req.query.q || '').trim().replace(/^@/, '').slice(0, 80);
  const filter = String(req.query.filter || 'all');
  const history = filter === 'history';
  const { rows } = await db.query(`
    WITH ranked AS (
      SELECT user_id, display_name, best, achieved_at, blocked_until, block_reason,
        CASE WHEN best > 0 THEN ROW_NUMBER() OVER (ORDER BY best DESC, achieved_at, user_id) END AS rank
      FROM million_players
    ), players AS (
      SELECT p.user_id, p.display_name, u.username, p.best, p.rank, p.achieved_at,
        ${history ? 'b.blocked_until, b.reason, b.unblocked_at' : 'p.blocked_until, p.block_reason AS reason, NULL::timestamptz AS unblocked_at'}
      FROM ranked p LEFT JOIN users u ON u.telegram_id = p.user_id
      ${history ? 'JOIN million_blocks b ON b.user_id = p.user_id' : ''}
      WHERE ($1 = '' OR strpos(lower(p.display_name), lower($1)) > 0
        OR strpos(lower(u.username), lower($1)) > 0 OR strpos(p.user_id::text, $1) > 0)
        AND ($2 <> 'ranked' OR p.best > 0)
        AND ($2 <> 'blocked' OR p.blocked_until > NOW())
    )
    SELECT players.*, COUNT(*) OVER () AS matches,
      EXTRACT(EPOCH FROM blocked_until)::text AS block_id,
      CASE WHEN unblocked_at IS NULL THEN
        GREATEST(0, EXTRACT(EPOCH FROM (blocked_until - NOW())) * 1000)
      ELSE 0 END AS remaining
    FROM players
    ORDER BY ${history || filter === 'blocked' ? 'blocked_until DESC,' : ''} rank NULLS LAST, user_id
    LIMIT $3 OFFSET $4
  `, [search, filter, size, (page - 1) * size]);
  res.json({ summary, page, size, matches: rows[0]?.matches || 0, players: rows });
}));

router.post('/admin/unblock', adminRoute(async (req, res) => {
  const { playerId, blockId } = req.body || {};
  if (!Number.isSafeInteger(playerId) || playerId <= 0 || typeof blockId !== 'string' || !blockId) {
    return res.sendStatus(400);
  }
  // Match the exact block shown in the modal, never a newer penalty.
  const { rowCount } = await db.query(`
    WITH released AS (
      UPDATE million_players SET blocked_until = NULL, block_reason = NULL
      WHERE user_id = $1 AND blocked_until > clock_timestamp()
        AND EXTRACT(EPOCH FROM blocked_until)::text = $2
      RETURNING user_id
    )
    UPDATE million_blocks SET unblocked_at = clock_timestamp()
    WHERE user_id IN (SELECT user_id FROM released)
      AND EXTRACT(EPOCH FROM blocked_until)::text = $2
  `, [playerId, blockId]);
  res.json({ released: rowCount > 0 });
}));

router.post('/admin/reset', adminRoute(async (req, res) => {
  if (req.body?.confirm !== 'reset-ranking' || typeof req.body.reset !== 'string') {
    return res.sendStatus(400);
  }
  // A stale confirmation cannot wipe scores recorded after a previous reset.
  const cleared = await db.withTransaction(async client => {
    await client.query("INSERT INTO app_settings(key,value) VALUES ('million_reset','') ON CONFLICT DO NOTHING");
    const updated = await client.query(`
      UPDATE app_settings SET value = clock_timestamp()::text, updated_at = NOW()
      WHERE key = 'million_reset' AND value = $1
    `, [req.body.reset]);
    if (!updated.rowCount) return null;
    const result = await client.query('UPDATE million_players SET best = 0, achieved_at = NULL WHERE best > 0');
    return result.rowCount;
  });
  if (cleared === null) return res.sendStatus(409);
  res.json({ cleared });
}));

module.exports = router;
