const router = require('express').Router();
const axios = require('axios');
const gifts = require('../../services/giftService');
const balance = require('../../services/giftBalance');
const config = require('../../config');
const webAuth = require('../middlewares/giftWebAuth');
const db = require('../../db');
const { resolveWebAppUser } = require('../middlewares/telegramAuth');

function route(handler) {
  return async (req, res) => {
    try {
      const bearer = req.get('Authorization')?.match(/^Bearer (.+)$/);
      // A signed Mini App session identifies the buyer directly, even if a browser token exists.
      const user = req.get('X-Telegram-Init-Data') || !bearer || !config.giftBalanceCheckout
        ? resolveWebAppUser(req, { requireVerified: true })
        : await webAuth.verify(bearer[1]).catch(() => null);
      if (!user?.verified) return res.status(401).json({ error: 'auth' });
      await handler(req, res, user);
    } catch (error) {
      if ([401, 403].includes(error.status)) return res.status(error.status).json({ error: 'auth' });
      if (error.giftError) return res.status(400).json({ error: error.giftError });
      console.error('[Gifts]', error.code || error.response?.error_code || 'unavailable');
      res.status(503).json({ error: 'unavailable' });
    }
  };
}

router.get('/login', (req, res) => {
  res.json({ clientId: config.giftBalanceCheckout ? webAuth.clientId() : null });
});

router.get('/balance', route(async (req, res, user) => {
  const { rows: [buyer] } = await db.query('SELECT balance_uzs FROM users WHERE telegram_id=$1 AND is_blocked=0', [user.userId]);
  res.json({ balanceUzs: buyer?.balance_uzs || 0, username: user.username || '' });
}));

router.get('/', route(async (req, res) => {
  if (!req.bot || config.disableBotPolling) return res.status(503).json({ error: 'unavailable' });
  const items = await gifts.catalog(req.bot.telegram, req.query.refresh === '1');
  const base = config.giftBalanceCheckout ? await balance.basePrice() : null;
  res.json(items.map(({ id, emoji, thumbnail, animation, price, cost }) => ({
    id, emoji, preview: !!thumbnail, animated: !!animation, price,
    ...(base !== null && { currency: 'UZS', price: balance.priceUzs(cost, base), stars: cost })
  })));
}));

// Only proxy stickers from Telegram's own catalog. Never expose the bot token or arbitrary file IDs.
const images = new Map();
router.get('/:id/:media(preview|animation)', async (req, res) => {
  const tg = req.bot?.telegram;
  if (!tg || config.disableBotPolling) return res.sendStatus(404);
  try {
    const item = (await gifts.catalog(tg)).find(g => g.id === req.params.id);
    const animated = req.params.media === 'animation';
    const fileId = animated ? item?.animation : item?.thumbnail;
    if (!fileId) return res.sendStatus(404);
    if (!images.has(fileId)) {
      if (images.size >= 64) images.delete(images.keys().next().value);
      const download = tg.getFileLink(fileId).then(url => axios.get(url.href, {
        responseType: 'arraybuffer', maxContentLength: 512000, timeout: 6000, maxRedirects: 0
      })).then(result => result.data).catch(error => {
        images.delete(fileId);
        throw error;
      });
      images.set(fileId, download);
    }
    const data = await images.get(fileId);
    // TGS is gzip-compressed Lottie JSON. The browser can decompress it natively.
    if (animated && data[0] === 0x1f && data[1] === 0x8b) res.set('Content-Encoding', 'gzip');
    res.set('Cache-Control', 'public, max-age=3600').type(animated ? 'application/json' : 'image/webp').send(data);
  } catch {
    res.sendStatus(404);
  }
});

router.post('/invoice', route(async (req, res, user) => {
  if (!req.bot || config.disableBotPolling || config.giftBalanceCheckout) return res.status(503).json({ error: 'unavailable' });
  res.json(await gifts.invoice(req.bot.telegram, user, req.body));
}));

router.post('/purchase', route(async (req, res, user) => {
  if (!req.bot || config.disableBotPolling || !config.giftBalanceCheckout) return res.status(503).json({ error: 'unavailable' });
  const tg = req.bot.telegram;
  const id = await balance.purchase(user, req.body, await gifts.catalog(tg, true));
  void balance.drain(tg);
  const { rows: [buyer] } = await db.query('SELECT balance_uzs FROM users WHERE telegram_id=$1', [user.userId]);
  res.json({ id, balanceUzs: buyer.balance_uzs });
}));

router.get('/orders', route(async (req, res, user) => {
  const { rows } = await db.query(`
    SELECT o.id, o.emoji, o.recipient_label AS recipient, p.amount AS price, p.currency, p.status, p.created_at
    FROM gift_payments p JOIN gift_orders o ON o.id = p.order_id
    WHERE o.buyer_id = $1 ORDER BY p.created_at DESC LIMIT 20
  `, [user.userId]);
  res.json(rows);
}));

module.exports = router;
