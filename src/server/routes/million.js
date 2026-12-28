const router = require('express').Router();
const { randomInt } = require('node:crypto');
const db = require('../../db');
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

router.post('/start', route(async (req, res, user) => {
  const seed = randomInt(2 ** 32);
  const name = (user.firstName.trim() || user.username || '❄').slice(0, 36);
  const { rows } = await db.query(`
    INSERT INTO million_players (user_id, display_name, seed, started_at)
    VALUES ($1, $2, $3, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      display_name = EXCLUDED.display_name, seed = EXCLUDED.seed, started_at = NOW()
    RETURNING best
  `, [user.userId, name, seed]);
  res.json({ seed, best: rows[0].best });
}));

router.post('/finish', route(async (req, res, user) => {
  const { seed, moves } = req.body || {};
  if (!Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32) return res.sendStatus(400);
  const peak = rules.replay(seed, moves);
  if (!peak) return res.sendStatus(400);
  // Consume this run once, preserving the earliest time for a tied record.
  const { rows } = await db.query(`
    UPDATE million_players SET
      best = GREATEST(best, $3),
      achieved_at = CASE WHEN best < $3 THEN NOW() ELSE achieved_at END,
      seed = NULL, started_at = NULL
    WHERE user_id = $1 AND seed = $2
      AND started_at >= NOW() - INTERVAL '24 hours'
      AND started_at <= NOW() - ($4::int * INTERVAL '1 millisecond')
    RETURNING best
  `, [user.userId, seed, peak, moves.length * 150]);
  if (!rows.length) return res.sendStatus(409);
  res.json({ best: rows[0].best });
}));

module.exports = router;
