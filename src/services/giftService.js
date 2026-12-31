const { randomUUID } = require('node:crypto');
const db = require('../db');
const config = require('../config');
const balance = require('./giftBalance');

const catalogCache = new WeakMap();
const call = (tg, method, data = {}, timeout = 6000) =>
  tg.callApi(method, data, { signal: AbortSignal.timeout(timeout) });

function fail(code) {
  throw Object.assign(new Error(code), { giftError: code });
}

function regularGifts(gifts) {
  return gifts.filter(g => !g.is_premium && g.total_count == null && g.remaining_count == null
    && g.personal_total_count == null && g.personal_remaining_count == null
    && typeof g.id === 'string' && g.id && Number.isSafeInteger(g.star_count) && g.star_count > 0)
    .map(g => ({
      id: g.id, emoji: g.sticker?.emoji || '🎁', thumbnail: g.sticker?.thumbnail?.file_id,
      animation: g.sticker?.is_animated ? g.sticker.file_id : null,
      cost: g.star_count, price: g.star_count + config.giftExtraStars
    })).sort((a, b) => a.price - b.price);
}

async function catalog(tg, fresh = false) {
  const cached = catalogCache.get(tg);
  if (cached && (cached.loading || (!fresh && cached.expires > Date.now()))) return cached.items;
  const entry = { loading: true };
  entry.items = call(tg, 'getAvailableGifts').then(({ gifts }) => {
    entry.loading = false;
    entry.expires = Date.now() + 60000;
    return regularGifts(gifts);
  }).catch(error => {
    catalogCache.delete(tg);
    throw error;
  });
  catalogCache.set(tg, entry);
  return entry.items;
}

async function checkGift(tg, id, price) {
  const [items, balance] = await Promise.all([catalog(tg, true), call(tg, 'getMyStarBalance')]);
  const gift = items.find(g => g.id === id);
  if (!gift || gift.price !== price) fail('changed');
  if (!(balance.amount >= gift.cost)) fail('reserve');
  return gift;
}

async function resolveRecipient(tg, input) {
  const handle = typeof input === 'string' ? input.trim().replace(/^@/, '').toLowerCase() : '';
  if (!/^[a-z][a-z\d_]{0,31}$/.test(handle)) fail('recipient');
  const { rows } = await db.query(
    'SELECT telegram_id FROM users WHERE is_blocked = 0 AND LOWER(username) = $1 LIMIT 2',
    [handle]
  );
  if (rows.length !== 1) fail('recipient');
  const id = rows[0].telegram_id;
  const chat = await call(tg, 'getChat', { chat_id: id }).catch(() => null);
  if (chat?.type !== 'private' || chat.id !== id || chat.username?.toLowerCase() !== handle) {
    fail('recipient');
  }
  return { id, label: '@' + chat.username };
}

const invoiceText = {
  uz: 'Sovg‘ani bot yuboradi. Uni Starsga almashtirib bo‘lmaydi.',
  ru: 'Бот отправит подарок. Обменять его на Stars нельзя.',
  en: 'The bot sends this gift. It cannot be converted to Stars.'
};

async function invoice(tg, user, { giftId, price, recipient, text = '', lang, self }) {
  const language = ['ru', 'en'].includes(lang) ? lang : 'uz';
  if (typeof text !== 'string' || text.length > 128 || text.includes('\0')) fail('message');
  const { rows: [buyer] } = await db.query('SELECT is_blocked FROM users WHERE telegram_id = $1', [user.userId]);
  if (!buyer || buyer.is_blocked) fail('unavailable');
  const gift = await checkGift(tg, giftId, price);
  const to = await resolveRecipient(tg, recipient);
  if (self && to.id !== user.userId) fail('recipient');
  const id = randomUUID();
  await db.query(`
    INSERT INTO gift_orders (id, buyer_id, recipient_id, recipient_label, gift_id, emoji, gift_text, star_cost, price, language)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
  `, [id, user.userId, to.id, to.label, gift.id, gift.emoji, text.trim(), gift.cost, gift.price, language]);
  const title = `${gift.emoji} → ${to.label}`;
  const link = await call(tg, 'createInvoiceLink', {
    title, description: invoiceText[language],
    payload: 'gift:' + id, provider_token: '', currency: 'XTR',
    prices: [{ label: title, amount: gift.price }]
  });
  return { id, link };
}

function orderId(payload) {
  return /^gift:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(payload) ? payload.slice(5) : null;
}

async function approve(tg, query) {
  const id = orderId(query.invoice_payload);
  if (config.giftBalanceCheckout || !id || query.currency !== 'XTR') return false;
  const { rows: [order] } = await db.query(`
    SELECT o.* FROM gift_orders o JOIN users u ON u.telegram_id = o.buyer_id
    WHERE o.id = $1 AND o.buyer_id = $2 AND o.price = $3 AND u.is_blocked = 0 AND o.price_uzs IS NULL
      AND o.created_at > NOW() - INTERVAL '15 minutes' AND o.checkout_id IS NULL
  `, [id, query.from.id, query.total_amount]);
  if (!order) return false;
  const gift = await checkGift(tg, order.gift_id, order.price);
  if (gift.cost !== order.star_cost) return false;
  const result = await db.query('UPDATE gift_orders SET checkout_id = $2 WHERE id = $1 AND checkout_id IS NULL',
    [id, query.id]);
  return result.rowCount === 1;
}

// A Telegram charge is recorded once. A different charge on a used invoice must be refunded.
async function paid(tg, payer, payment) {
  const { invoice_payload: payload, total_amount: amount, telegram_payment_charge_id: charge } = payment;
  if (payment.currency !== 'XTR' || !charge) return;
  await db.withTransaction(async client => {
    const { rows: [order] } = await client.query(`
      SELECT id FROM gift_orders WHERE id = $1 AND buyer_id = $2 AND price = $3
        AND checkout_id IS NOT NULL AND price_uzs IS NULL FOR UPDATE
    `, [orderId(payload), payer, amount]);
    if (order) {
      const saved = await client.query(`
        INSERT INTO gift_payments (charge_id, order_id, payload, payer_id, amount, status)
        VALUES ($1,$2,$3,$4,$5,'paid') ON CONFLICT DO NOTHING
      `, [charge, order.id, payload, payer, amount]);
      if (saved.rowCount) return;
    }
    await client.query(`
      INSERT INTO gift_payments (charge_id, payload, payer_id, amount, status, reason)
      VALUES ($1,$2,$3,$4,'refund_due','invalid or extra charge') ON CONFLICT DO NOTHING
    `, [charge, payload, payer, amount]);
  });
  await processCharge(tg, charge);
}

async function alertAdmin(tg, row) {
  const text = `⚠️ Gifts — tekshirish kerak\n${row.payload}\nID ${row.payer_id} · ${row.amount} ${row.currency}\n${row.reason}`;
  console.error('[Gifts]', text);
  await call(tg, 'sendMessage', { chat_id: config.adminId, text }).catch(() => {});
}

async function processCharge(tg, charge) {
  // Claim before contacting Telegram. Never replay an ambiguous send after a timeout or restart.
  const { rows: [row] } = await db.query(`
    WITH claimed AS (
      UPDATE gift_payments SET updated_at = NOW(),
        status = CASE WHEN status = 'paid' THEN 'sending' ELSE 'refunding' END
      WHERE charge_id = $1 AND currency='XTR' AND status IN ('paid', 'refund_due') RETURNING *
    )
    SELECT c.*, o.recipient_id, o.gift_id, o.gift_text, o.star_cost, o.language, o.recipient_label, o.emoji
    FROM claimed c LEFT JOIN gift_orders o ON o.id = c.order_id
  `, [charge]);
  if (!row) return;
  const sending = row.status === 'sending';
  let status, reason = row.reason;
  let ready = false;
  try {
    if (sending) {
      const items = await catalog(tg, true);
      if (!items.some(g => g.id === row.gift_id && g.cost === row.star_cost)) fail('changed');
    }
    ready = true;
    const ok = sending
      ? await call(tg, 'sendGift', {
          user_id: row.recipient_id, gift_id: row.gift_id, ...(row.gift_text && { text: row.gift_text })
        }, 20000)
      : await call(tg, 'refundStarPayment', {
          user_id: row.payer_id, telegram_payment_charge_id: charge
        }, 20000);
    if (ok !== true) throw new Error('Unknown response');
    status = sending ? 'sent' : 'refunded';
  } catch (error) {
    const code = error.response?.error_code;
    const rejected = !ready || (code >= 400 && code < 500 && code !== 408);
    status = sending && rejected ? 'refund_due' : 'review';
    reason = row.status + ' / ' + (error.giftError || code || 'unknown');
  }
  const { rows: [saved] } = await db.query(`
    UPDATE gift_payments SET status = $2, reason = $3, updated_at = NOW()
    WHERE charge_id = $1 AND status = $4 RETURNING *
  `, [charge, status, reason, row.status]);
  if (!saved) return;
  if (status === 'refund_due') return processCharge(tg, charge);
  if (status === 'review') await alertAdmin(tg, saved);
  const notice = {
    uz: { sent: '✅ Sovg‘a yuborildi', refunded: '↩️ Stars qaytarildi', review: '⏳ To‘lov tekshirilmoqda' },
    ru: { sent: '✅ Подарок отправлен', refunded: '↩️ Stars возвращены', review: '⏳ Платёж на проверке' },
    en: { sent: '✅ Gift sent', refunded: '↩️ Stars refunded', review: '⏳ Payment under review' }
  }[row.language || 'uz'][status];
  const recipient = row.recipient_label ? `\n${row.emoji} → ${row.recipient_label}` : '';
  await call(tg, 'sendMessage', {
    chat_id: row.payer_id,
    text: `${notice} · ${row.amount} ⭐${recipient}\n${row.payload}\n/paysupport`
  }).catch(() => {});
}

async function recover(tg) {
  const stale = await db.query(`
    UPDATE gift_payments SET reason = status || ' / interrupted', status = 'review', updated_at = NOW()
    WHERE status IN ('sending','refunding') AND updated_at < NOW() - INTERVAL '2 minutes' RETURNING *
  `);
  for (const row of stale.rows) await alertAdmin(tg, row);
  const due = await db.query(`
    SELECT charge_id FROM gift_payments WHERE currency='XTR' AND status IN ('paid','refund_due')
    ORDER BY updated_at LIMIT 20
  `);
  for (const row of due.rows) await processCharge(tg, row.charge_id);
  await db.query(`DELETE FROM gift_orders WHERE price_uzs IS NULL AND checkout_id IS NULL AND created_at < NOW() - INTERVAL '1 day'`);
  await balance.drain(tg);
}

function startRecovery(tg) {
  const run = () => recover(tg).catch(error => console.error('[Gift recovery]', error.code));
  run();
  setInterval(run, 60000).unref();
}

module.exports = { regularGifts, catalog, invoice, approve, paid, recover, startRecovery };
