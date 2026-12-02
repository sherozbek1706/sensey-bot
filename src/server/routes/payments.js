const express = require('express');
const router = express.Router();
const repo = require('../../db/repository');
const catalogService = require('../../services/catalogService');
const config = require('../../config');
const mirpayService = require('../../services/mirpayService');
const { applyMirpayStatus } = require('../../services/mirpayDeposit');

/**
 * MirPay.uz avtomatik webhook / callback (v2 va v3 formatlarini qo'llab-quvvatlaydi)
 * URL: https://sensey.suxrobavtotest.uz/api/payments/mirpay
 */
router.get('/mirpay', (req, res) => {
  res.json({ ok: true, service: 'mirpay-webhook', configured: mirpayService.isConfigured() });
});

router.post('/mirpay', async (req, res) => {
  try {
    const rawBody = typeof req.rawBody === 'string'
      ? req.rawBody
      : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

    // 1. MirPay v3 JSON Webhook (MirPay-Signature header)
    const v3Sig = req.get('MirPay-Signature');
    if (v3Sig) {
      const check = mirpayService.verifyV3Webhook({ rawBody, signatureHeader: v3Sig });
      if (!check.ok) {
        console.warn('[MirPay v3 Webhook] Imzo rad etildi:', check.reason);
        return res.status(400).send(check.reason || 'bad signature');
      }

      const event = typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(rawBody);
      if (event.type === 'webhook.test') {
        return res.status(200).send('ok');
      }

      const payment = event?.data?.object;
      if (!payment || !payment.id) {
        return res.status(200).send('ok');
      }

      const tx = (await repo.getTransactionByExternalId(payment.id))
        || (payment.order_id ? await repo.getTransaction(Number(payment.order_id)) : null);

      if (!tx) {
        console.warn('[MirPay v3 Webhook] Tranzaksiya topilmadi:', payment.id);
        return res.status(200).send('ok');
      }

      let status = 'pending';
      if (event.type === 'payment.succeeded' || payment.status === 'succeeded') status = 'succeeded';
      else if (['payment.failed', 'payment.canceled', 'payment.expired'].includes(event.type)) status = 'canceled';

      await applyMirpayStatus({
        bot: req.bot,
        tx,
        payid: String(payment.id),
        status,
        confirmedAmount: Number(payment.amount) || 0,
        receiptUrl: payment.receipt_url || null,
        source: 'mirpay_v3_webhook'
      });

      return res.status(200).send('ok');
    }

    // 2. MirPay v2 Callback (application/x-www-form-urlencoded + X-MirPay-Signature)
    const v2Sig = req.get('X-MirPay-Signature') || '';
    const v2Ts = req.get('X-MirPay-Timestamp') || '';
    const v2KassaId = req.get('X-MirPay-Kassa-Id') || '';

    const check = mirpayService.verifyV2Callback({
      rawBody,
      timestamp: v2Ts,
      signature: v2Sig
    });

    if (!check.ok) {
      console.warn('[MirPay v2 Callback] Imzo rad etildi:', check.reason);
      if (check.reason === 'stale_timestamp') {
        return res.status(408).send('stale');
      }
      return res.status(403).send('bad signature');
    }

    if (v2KassaId && config.mirpay.kassaId && Number(v2KassaId) !== Number(config.mirpay.kassaId)) {
      console.warn('[MirPay v2 Callback] Kassa ID mos emas:', v2KassaId);
      return res.status(403).send('wrong kassa');
    }

    const data = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0
      ? req.body
      : Object.fromEntries(new URLSearchParams(rawBody));

    const payid = String(data.payid || '').trim();
    if (!payid) {
      return res.status(400).send('missing payid');
    }

    const tx = await repo.getTransactionByExternalId(payid);
    if (!tx) {
      console.warn('[MirPay v2 Callback] Tranzaksiya bazada topilmadi:', payid);
      return res.status(200).send('ok');
    }

    const normalized = mirpayService.normalizeStatus(data.status);
    await applyMirpayStatus({
      bot: req.bot,
      tx,
      payid,
      status: normalized,
      confirmedAmount: Number(data.summa) || 0,
      receiptUrl: data.chek || null,
      source: 'mirpay_v2_callback'
    });

    return res.status(200).send('ok');
  } catch (err) {
    console.error('[MirPay Webhook Error]:', err);
    return res.status(500).send('error');
  }
});

/**
 * Click to'lov tizimi integratsiyasi
 * (Prepare va Complete bosqichlari)
 */
router.post('/click/prepare', async (req, res) => {
  const { click_trans_id, service_id, click_paydoc_id, merchant_trans_id, amount, action, error, sign_time, sign_string } = req.body;

  console.log('[Click Prepare]', req.body);
  const userId = Number(merchant_trans_id);

  if (!userId) {
    return res.json({ error: -5, error_note: 'Foydalanuvchi topilmadi' });
  }

  // To'lovni kutish holatida yozib qo'yish
  const tx = await repo.createPendingDeposit(userId, Number(amount), 'click', `Click trans: ${click_trans_id}`);

  return res.json({
    click_trans_id,
    merchant_trans_id,
    merchant_prepare_id: tx.id,
    error: 0,
    error_note: 'Success'
  });
});

router.post('/click/complete', async (req, res) => {
  const { click_trans_id, merchant_prepare_id, error } = req.body;
  console.log('[Click Complete]', req.body);

  if (error < 0) {
    return res.json({ error: -9, error_note: 'Tranzaksiya bekor qilingan' });
  }

  try {
    const updatedTx = await repo.confirmDeposit(Number(merchant_prepare_id));

    // Foydalanuvchiga Telegram orqali xabar yuborish
    if (req.bot) {
      try {
        await req.bot.telegram.sendMessage(
          updatedTx.user_id,
          `⚡️ <b>Click orqali hisobingiz to'ldirildi!</b>\n\n` +
          `Qo'shilgan summa: <b>+${catalogService.formatUzs(updatedTx.amount_uzs)}</b>\n\n` +
          `<i>Xaridlar uchun «🛍 Katalog & Obunalar» bo'limiga o'tishingiz mumkin.</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return res.json({
      click_trans_id,
      merchant_trans_id: updatedTx.user_id,
      merchant_confirm_id: updatedTx.id,
      error: 0,
      error_note: 'Success'
    });
  } catch (err) {
    console.error('[Click Complete Error]', err);
    return res.json({ error: -8, error_note: err.message });
  }
});

/**
 * Payme JSON-RPC integratsiyasi skeleti
 */
router.post('/payme', async (req, res) => {
  const { method, params } = req.body;
  console.log('[Payme Request]', method, params);

  // Payme standart JSON-RPC usullari (CheckPerformTransaction, CreateTransaction, PerformTransaction)
  // Bu yerda o'z Payme Merchant kalitlaringiz bilan to'liq avtomatlashtiriladi
  res.json({
    jsonrpc: '2.0',
    result: { status: 'acknowledged' },
    id: req.body.id
  });
});

module.exports = router;
