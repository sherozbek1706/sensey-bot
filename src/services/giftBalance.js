const { setTimeout: wait } = require('node:timers/promises');
const db = require('../db');
const config = require('../config');
const fragment = require('./fragmentService');
const accounts = require('./giftSender');
const smmService = require('./smmService');
const { notifySalesChannel } = require('./channelNotifier');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function estimateStarsCostUzs(stars, topupInfo) {
  const qty = Number(stars) || 0;
  if (config.fragment.starsBuy50Uzs > 0) {
    return Math.round(qty * config.fragment.starsBuy50Uzs / 50);
  }
  if (topupInfo && topupInfo.spentUzs > 0 && topupInfo.quantity > 0) {
    return Math.round(topupInfo.spentUzs * qty / topupInfo.quantity);
  }
  const usdToUzs = Number(config.currency.usdToUzsRate) || 13000;
  return Math.round(qty * 0.015 * usdToUzs);
}

function sendAdminMessage(tg, text) {
  if (!tg || !config.adminId) return Promise.resolve();
  return tg.callApi('sendMessage', {
    chat_id: config.adminId,
    text,
    parse_mode: 'HTML'
  }, { signal: AbortSignal.timeout(8000) }).catch(err => {
    console.warn('[Gift balance admin notify]', err.message || err.code);
  });
}

function fail(code) {
  throw Object.assign(new Error(code), { giftError: code });
}

async function basePrice() {
  if (config.giftBase50Uzs || config.fragment.starsSell50Uzs) {
    return config.giftBase50Uzs || config.fragment.starsSell50Uzs;
  }
  const rate = config.fragment.tonToUzsRate ? (await fragment.getAllPackages()).tonRate : undefined;
  return fragment.calculateStarsPackagePricing(50, rate).retailPrice;
}

function priceUzs(stars, base) {
  const total = Math.round(stars * base / 50) + config.giftExtraFeeUzs;
  if (!(base > 0 && total > 0 && total <= 2147483647 && Number.isSafeInteger(total))) fail('unavailable');
  return total;
}

async function ledger(client, buyer, amount, type, id, label) {
  await client.query(`
    INSERT INTO transactions (user_id, amount_uzs, type, payment_method, external_id, details)
    VALUES ($1,$2,$3,'internal',$4,$5)
  `, [buyer, amount, type, 'gift:' + id, 'Telegram Gift → ' + label + ' (#' + id + ')']);
}

async function purchase(user, body, catalog) {
  const { requestId: id, price, recipient, giftId, lang } = body;
  if (!config.giftBalanceCheckout) fail('unavailable');
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) fail('retry');
  const buyer = user.userId;
  const previous = await db.query('SELECT buyer_id FROM gift_orders WHERE id=$1 AND price_uzs IS NOT NULL', [id]);
  if (previous.rows[0]?.buyer_id === buyer) return id;
  const item = catalog.find(g => g.id === giftId);
  if (!item || priceUzs(item.cost, await basePrice()) !== price) fail('changed');
  const { rows: [account] } = await db.query('SELECT balance_uzs FROM users WHERE telegram_id=$1 AND is_blocked=0', [buyer]);
  if (!account) fail('unavailable');
  if (account.balance_uzs < price) fail('insufficient');
  const sender = await accounts.getSender();
  const to = await sender.resolve(recipient);
  if (body.self && to.id !== buyer) fail('recipient');
  await db.withTransaction(async client => {
    const order = await client.query(`
      INSERT INTO gift_orders(id,buyer_id,recipient_id,recipient_label,gift_id,emoji,gift_text,star_cost,price,price_uzs,language)
      VALUES ($1,$2,$3,$4,$5,$6,'',$7,$7,$8,$9) ON CONFLICT DO NOTHING
    `, [id, buyer, to.id, to.label, item.id, item.emoji, item.cost, price, ['ru','en'].includes(lang) ? lang : 'uz']);
    if (!order.rowCount) {
      const duplicate = await client.query('SELECT 1 FROM gift_orders WHERE id=$1 AND buyer_id=$2 AND price_uzs IS NOT NULL', [id,buyer]);
      if (!duplicate.rowCount) fail('retry');
      return;
    }
    const debit = await client.query(`
      UPDATE users SET balance_uzs = balance_uzs - $1
      WHERE telegram_id=$2 AND is_blocked=0 AND balance_uzs >= $1
    `, [price,buyer]);
    if (!debit.rowCount) fail('insufficient');
    await ledger(client, buyer, price, 'purchase', id, to.label);
    await client.query(`
      INSERT INTO gift_payments(charge_id, order_id, payload, payer_id, amount, status, currency)
      VALUES ($1,$2,$1,$3,$4,'paid','UZS')
    `, ['gift:' + id, id, buyer, price]);
  });
  return id;
}

// The sender wallet is shared. Record the exact TON request before broadcast and never
// broadcast it a second time while waiting for the Stars to arrive.
async function fund(client, sender, me, row, tg) {
  let balance = await sender.balance();
  const { rows: [pending] } = await client.query(
    'SELECT * FROM gift_topups WHERE sender_id=$1 AND confirmed_at IS NULL', [me.id]);
  let target = pending && pending.stars_before + pending.quantity;
  let topupInfo = null;
  if (!pending && balance >= row.star_cost) return null;
  if (!pending) {
    if (config.fragment.mode !== 'direct') fail('reserve');
    const quantity = Math.max(50, row.star_cost - balance);
    target = balance + quantity;
    let broadcastNano = '0';
    let broadcastRef = '';
    const buyRes = await fragment.buyStars({
      username: me.username, quantity, showSender: false,
      beforeBroadcast: async ({ amountNano, reqId, refCode }) => {
        const latest = await sender.identify();
        if (latest.id !== me.id || latest.username !== me.username) fail('sender');
        broadcastNano = amountNano || '0';
        broadcastRef = refCode || reqId || '';
        await client.query(`
          INSERT INTO gift_topups(order_id,sender_id,stars_before,quantity,amount_nano,reference)
          VALUES($1,$2,$3,$4,$5,$6)
        `, [row.order_id, me.id, balance, quantity, amountNano, reqId]);
      }
    });
    const amountTon = buyRes?.costTon || (Number(broadcastNano) / 1e9).toFixed(4);
    const tonNum = Number(amountTon) || 0;
    const tonRateUzs = Number(config.fragment.tonToUzsRate) || 0;
    const spentUzs = tonRateUzs > 0
      ? Math.round(tonNum * tonRateUzs)
      : estimateStarsCostUzs(quantity, null);
    const refCode = buyRes?.refCode || broadcastRef;
    topupInfo = { quantity, amountTon, spentUzs, refCode };
    const shortId = String(row.order_id || '').slice(0, 8);
    await sendAdminMessage(
      tg,
      `⚡️ <b>Gifts uchun avtomatik Stars sotib olindi!</b>\n\n` +
      `🎯 Sender akkaunt: @${escapeHtml(me.username || me.id)}\n` +
      `⭐️ Miqdor: <b>+${quantity.toLocaleString()} ta Stars</b>\n` +
      `💎 Sarflandi: <code>${escapeHtml(amountTon)} TON</code> (~${smmService.formatUzs(spentUzs)})\n` +
      (refCode ? `🔗 Ref: <code>${escapeHtml(refCode)}</code>\n` : '') +
      `🎁 Buyurtma: ${escapeHtml(row.emoji || '🎁')} → ${escapeHtml(row.recipient_label)} [<code>#${escapeHtml(shortId)}</code>]\n` +
      `💰 Sender balansi: ${balance} ⭐️ → kutilmoqda: ${target} ⭐️`
    );
  }
  for (let attempt = 0; attempt < 16 && balance < target; attempt++) {
    if (attempt) await wait(2500);
    balance = await sender.balance();
  }
  if (balance < target) fail('reserve');
  await client.query('UPDATE gift_topups SET confirmed_at=NOW() WHERE sender_id=$1 AND confirmed_at IS NULL', [me.id]);
  if (balance < row.star_cost) return (await fund(client, sender, me, row, tg)) || topupInfo;
  return topupInfo;
}

async function refund(row, reason) {
  await db.withTransaction(async client => {
    const changed = await client.query(`
      UPDATE gift_payments SET status='refunded', reason=$2, updated_at=NOW()
      WHERE charge_id=$1 AND currency='UZS' AND status IN ('paid','sending')
    `, [row.charge_id, reason]);
    if (!changed.rowCount) return;
    await client.query('UPDATE users SET balance_uzs=balance_uzs+$1 WHERE telegram_id=$2', [row.amount,row.payer_id]);
    await ledger(client,row.payer_id,row.amount,'refund',row.order_id,row.recipient_label);
  });
}

async function deliver(client, tg, row) {
  let submitted = false;
  let reason;
  let topupInfo = null;
  const shortId = String(row.order_id || '').slice(0, 8);
  const buyerName = escapeHtml(row.buyer_name || row.buyer_username || 'Mijoz');
  const buyerUname = row.buyer_username ? `@${escapeHtml(row.buyer_username)}` : 'yo‘q';
  try {
    const sender = await accounts.getSender();
    const me = await sender.identify();
    const to = await sender.resolve(row.recipient_label);
    if (to.id !== row.recipient_id) fail('recipient');
    // Validate both the recipient and the live Telegram invoice before spending any TON.
    const send = await sender.prepare(to, row.gift_id, row.star_cost);
    topupInfo = await fund(client, sender, me, row, tg);
    const claimed = await client.query(`
      UPDATE gift_payments SET status='sending', updated_at=NOW()
      WHERE charge_id=$1 AND status='paid' AND currency='UZS'
    `, [row.charge_id]);
    if (!claimed.rowCount) return;
    submitted = true;
    await send();
  } catch (error) {
    reason = error.giftError || (submitted ? 'delivery' : 'funding');
    const review = submitted && !['BALANCE_TOO_LOW','STARGIFT_USAGE_LIMITED','STARGIFT_SOLD_OUT','PEER_ID_INVALID','STARS_FORM_AMOUNT_MISMATCH','FORM_EXPIRED'].includes(error.text);
    // Ambiguous payment responses go to review. Never resend the gift automatically.
    if (review) {
      await client.query("UPDATE gift_payments SET status='review',reason=$2,updated_at=NOW() WHERE charge_id=$1", [row.charge_id,reason]);
    } else {
      await refund(row, reason);
    }
    await sendAdminMessage(
      tg,
      `⚠️ <b>Telegram Gift ${review ? 'tekshiruvda' : 'qaytarildi'}</b>\n\n` +
      `👤 Xaridor: ${buyerName} (${buyerUname}) [<code>${row.payer_id}</code>]\n` +
      `🎯 Qabul qiluvchi: ${escapeHtml(row.recipient_label)}\n` +
      `🎁 Sovg'a: ${escapeHtml(row.emoji || '🎁')} (${row.star_cost} ⭐️)\n` +
      `💵 Summa: ${smmService.formatUzs(row.amount)}\n` +
      `🔢 Buyurtma: <code>#${escapeHtml(shortId)}</code>\n` +
      `❗️ Sabab: <code>${escapeHtml(reason)}</code>`
    );
    return;
  }
  await client.query("UPDATE gift_payments SET status='sent',updated_at=NOW() WHERE charge_id=$1", [row.charge_id]);

  const estimatedCost = estimateStarsCostUzs(row.star_cost, topupInfo);
  const profit = row.amount - estimatedCost;
  const topupLine = topupInfo
    ? `\n⚡️ Avto-Stars: +${topupInfo.quantity.toLocaleString()} ⭐️ (${escapeHtml(topupInfo.amountTon)} TON)`
    : '';

  await sendAdminMessage(
    tg,
    `🎁 <b>Yangi Telegram Gift yuborildi!</b>\n\n` +
    `👤 Xaridor: ${buyerName} (${buyerUname}) [<code>${row.payer_id}</code>]\n` +
    `🎯 Qabul qiluvchi: ${escapeHtml(row.recipient_label)}\n` +
    `🎁 Sovg'a: ${escapeHtml(row.emoji || '🎁')} (${row.star_cost} ⭐️)\n` +
    `🔢 Buyurtma: <code>#${escapeHtml(shortId)}</code>\n` +
    `💵 To'landi: <b>${smmService.formatUzs(row.amount)}</b>\n` +
    `📉 Tannarxi (taxminiy): ${smmService.formatUzs(estimatedCost)}\n` +
    `💰 <b>Sof foyda: ${profit >= 0 ? '+' : ''}${smmService.formatUzs(profit)}</b>` +
    topupLine
  );

  await notifySalesChannel({ telegram: tg }, {
    type: 'gift',
    orderCode: shortId,
    serviceName: `Telegram Gift ${row.emoji || '🎁'} (${row.star_cost} ⭐️)`,
    quantity: 1,
    totalUzs: row.amount,
    customerName: row.buyer_name || row.buyer_username || 'Mijoz'
  }).catch(() => {});
}

// A session lock serializes wallet funding across processes, without holding a DB transaction over the network.
let running = false;
async function drain(tg) {
  if (running || !config.giftBalanceCheckout) return;
  running = true;
  let client;
  try {
    client = await db.pool.connect();
    const lock = await client.query('SELECT pg_try_advisory_lock(81842501) AS acquired');
    if (!lock.rows[0].acquired) return;
    for (;;) {
      const { rows: [row] } = await client.query(`
        SELECT p.*, o.gift_id, o.emoji, o.star_cost, o.recipient_id, o.recipient_label,
               u.first_name AS buyer_name, u.username AS buyer_username
        FROM gift_payments p
        JOIN gift_orders o ON o.id=p.order_id
        LEFT JOIN users u ON u.telegram_id=o.buyer_id
        WHERE p.currency='UZS' AND p.status='paid'
        ORDER BY p.created_at LIMIT 1
      `);
      if (!row) break;
      await deliver(client, tg, row);
    }
  } catch (error) {
    console.error('[Gift balance]', error.code || 'unavailable');
  } finally {
    if (client) client.release(true);
    running = false;
  }
}

module.exports = { basePrice, priceUzs, purchase, drain };
