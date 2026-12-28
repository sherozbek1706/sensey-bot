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

// Serialize starts, finishes and penalties per Telegram account across all devices.
function rankedAction(action) {
  return route(async (req, res, user) => {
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
      if (player.remaining > 0) {
        return { status: 429, reason: player.block_reason, remainingMs: Math.ceil(player.remaining) };
      }

      if (action === 'start') {
        const seed = randomInt(2 ** 32);
        await client.query(`
          UPDATE million_players SET display_name = $2, seed = $3, started_at = clock_timestamp(),
            blocked_until = NULL, block_reason = NULL WHERE user_id = $1
        `, [user.userId, name, seed]);
        return { seed, best: player.best };
      }

      const { seed, taps } = req.body || {};
      if (!Number.isInteger(seed)) return { status: 400 };
      if (player.seed !== seed || player.elapsed > 86400000) return { status: 409 };
      const trail = rules.audit(taps);
      if (!trail) return { status: 400 };
      // Check the server clock too, even if the device reports slower taps.
      const impossiblePace = trail.moves?.length >= 8 && player.elapsed < trail.moves.length * 220;
      if (trail.reason || impossiblePace) {
        const reason = trail.reason || 'rapid';
        await client.query(`
          UPDATE million_players SET seed = NULL, started_at = NULL,
            blocked_until = clock_timestamp() + $2::int * INTERVAL '1 millisecond',
            block_reason = $3 WHERE user_id = $1
        `, [user.userId, rules.blockMs, reason]);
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

module.exports = router;
