const config = require('../config');
const repo = require('../db/repository');
const catalogService = require('./catalogService');
const mirpayService = require('./mirpayService');

function buildReturnUrls(txId, userId) {
  const base = (config.webappUrl || '').trim().replace(/\/+$/, '');
  if (!base || !base.startsWith('https://')) {
    return { returnUrl: null, cancelUrl: null };
  }
  const uidPart = userId ? `&uid=${encodeURIComponent(userId)}` : '';
  return {
    returnUrl: `${base}/app?payment=mirpay&tx=${txId}${uidPart}`,
    cancelUrl: `${base}/app?payment=cancel&tx=${txId}${uidPart}`
  };
}

/**
 * Yangi MirPay depozit tranzaksiyasi va to'lov havolasi yaratish
 */
async function createMirpayDeposit({ userId, username = '', firstName = '', amountUzs }) {
  const telegramId = Number(userId);
  const amount = Math.round(Number(amountUzs));

  if (!telegramId) {
    throw new Error('Foydalanuvchi ID aniqlanmadi');
  }
  if (!Number.isFinite(amount) || amount < 1000 || amount > 100_000_000) {
    throw new Error('To\'lov summasi 1 000 so\'mdan 100 000 000 so\'mgacha bo\'lishi kerak');
  }

  if (!mirpayService.isConfigured()) {
    throw new Error(mirpayService.getMissingReason() || 'MirPay hozircha faollashtirilmagan');
  }

  await repo.getOrCreateUser(telegramId, username, firstName);

  const tx = await repo.createPendingDeposit(
    telegramId,
    amount,
    'mirpay',
    `MirPay invoice kutilmoqda (${amount} so'm)`
  );

  const { returnUrl, cancelUrl } = buildReturnUrls(tx.id, telegramId);

  try {
    const payment = await mirpayService.createPayment({
      amountUzs: amount,
      txId: tx.id,
      userId: telegramId,
      description: `SENSEY BOY balans to'ldirish #${tx.id}`,
      returnUrl,
      cancelUrl
    });

    await repo.setTransactionExternalId(
      tx.id,
      payment.payid,
      `MirPay ${payment.version} | payid: ${payment.payid}`
    );

    return {
      txId: tx.id,
      payid: payment.payid,
      checkoutUrl: payment.checkoutUrl,
      amount: payment.amount
    };
  } catch (err) {
    try {
      await repo.rejectDepositIdempotent(tx.id, `MirPay xatosi: ${err.message}`);
    } catch (e) {}
    throw err;
  }
}

/**
 * MirPay statusini bazadagi tranzaksiyaga idempotent qo'llash va Telegram xabarnoma yuborish
 */
async function applyMirpayStatus({ bot, tx, payid, status, confirmedAmount = 0, receiptUrl = null, source = 'mirpay' }) {
  if (!tx) return null;

  if (status === 'succeeded') {
    const extra = receiptUrl ? `${source} chek: ${receiptUrl}` : `${source} tasdiqlandi`;
    const outcome = await repo.confirmDepositIdempotent(tx.id, confirmedAmount, extra);
    const updatedUser = await repo.getUser(tx.user_id);

    if (outcome.credited && bot) {
      const creditedAmount = outcome.tx.amount_uzs;
      const chekLine = receiptUrl ? `\n🧾 <a href="${receiptUrl}">To'lov cheki</a>` : '';
      try {
        await bot.telegram.sendMessage(
          tx.user_id,
          `✅ <b>MirPay orqali hisobingiz avtomatik to'ldirildi!</b>\n\n` +
          `💰 Qo'shilgan summa: <b>+${catalogService.formatUzs(creditedAmount)}</b>\n` +
          `💳 Joriy balans: <b>${catalogService.formatUzs(updatedUser?.balance_uzs || creditedAmount)}</b>` +
          chekLine +
          `\n\n<i>Endi Mini App orqali xarid qilishingiz mumkin!</i>`,
          { parse_mode: 'HTML', disable_web_page_preview: true }
        );
      } catch (e) {}

      if (config.adminId && Number(tx.user_id) !== Number(config.adminId)) {
        try {
          await bot.telegram.sendMessage(
            config.adminId,
            `💸 <b>MirPay avtomatik to'lov (#TX${tx.id})</b>\n\n` +
            `👤 User ID: <code>${tx.user_id}</code> (@${updatedUser?.username || 'yoq'})\n` +
            `💰 Summa: <b>+${catalogService.formatUzs(creditedAmount)}</b>\n` +
            `🆔 PayID: <code>${payid}</code>`,
            { parse_mode: 'HTML' }
          );
        } catch (e) {}
      }
    }

    return {
      status: 'completed',
      credited: outcome.credited,
      tx: outcome.tx,
      balanceUzs: updatedUser?.balance_uzs || 0
    };
  }

  if (status === 'canceled' || status === 'failed') {
    const res = await repo.rejectDepositIdempotent(tx.id, `MirPay status: ${status} (${source})`);
    const updatedUser = await repo.getUser(tx.user_id);
    return {
      status: res.tx?.status === 'completed' ? 'completed' : 'rejected',
      credited: false,
      tx: res.tx,
      balanceUzs: updatedUser?.balance_uzs || 0
    };
  }

  const updatedUser = await repo.getUser(tx.user_id);
  return {
    status: tx.status === 'completed' ? 'completed' : tx.status === 'rejected' ? 'rejected' : 'pending',
    credited: false,
    tx,
    balanceUzs: updatedUser?.balance_uzs || 0
  };
}

/**
 * payid bo'yicha MirPay API dan joriy holatni tekshirib bazani sinxronlash
 */
async function checkAndSyncMirpayDeposit({ bot, payid }) {
  const tx = await repo.getTransactionByExternalId(payid);
  if (!tx) return null;

  if (tx.status === 'completed') {
    const u = await repo.getUser(tx.user_id);
    return {
      status: 'completed',
      credited: false,
      tx,
      balanceUzs: u?.balance_uzs || 0
    };
  }

  if (tx.status === 'rejected') {
    const u = await repo.getUser(tx.user_id);
    return {
      status: 'rejected',
      credited: false,
      tx,
      balanceUzs: u?.balance_uzs || 0
    };
  }

  const remote = await mirpayService.getPaymentStatus(payid);
  return applyMirpayStatus({
    bot,
    tx,
    payid: remote.payid,
    status: remote.status,
    confirmedAmount: remote.amount,
    receiptUrl: remote.receiptUrl,
    source: 'mirpay_poll'
  });
}

module.exports = {
  createMirpayDeposit,
  applyMirpayStatus,
  checkAndSyncMirpayDeposit
};
