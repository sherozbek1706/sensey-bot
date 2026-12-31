const config = require('../../config');
const gifts = require('../../services/giftService');

module.exports = function registerGifts(bot) {
  const tg = bot.telegram;
  bot.command('terms', ctx => {
    const terms = config.giftBalanceCheckout ? {
      uz: 'Oluvchi va narxni tekshiring. To‘lov so‘mdagi ichki balansingizdan yechiladi. Sovg‘a xizmat akkauntidan yuboriladi. Yuborish rad etilsa, pul balansga qaytadi. Noaniq holatlarni admin tekshiradi.',
      ru: 'Проверьте получателя и цену. Оплата спишется с баланса в сумах. Подарок придёт от сервисного аккаунта. При отказе в отправке оплата вернётся на баланс. Спорные случаи проверит администратор.',
      en: 'Check the recipient and price. Your UZS balance will be charged. A service account sends the gift. Rejected deliveries are refunded to your balance. An admin reviews uncertain deliveries.'
    } : {
      uz: 'To‘lovdan oldin oluvchi va Stars narxini tekshiring. Bot sovg‘ani avtomatik yuboradi. Uni Starsga almashtirib bo‘lmaydi. Telegram yuborishni rad etsa, Stars qaytariladi. Natija noaniq bo‘lsa, admin tekshiradi.',
      ru: 'Перед оплатой проверьте получателя и цену в Stars. Бот отправит подарок автоматически. Обменять его на Stars нельзя. Если Telegram отклонит отправку, Stars вернутся. Спорные случаи проверит администратор.',
      en: 'Check the recipient and price in Stars before paying. The bot sends the gift automatically. It cannot be converted to Stars. If Telegram rejects delivery, your Stars will be refunded. An admin reviews uncertain deliveries.'
    };
    return ctx.reply('🎁 Telegram Gifts\n' + (terms[ctx.from.language_code] || terms.uz) + '\n/paysupport');
  });
  bot.command('paysupport', ctx => ctx.reply(
    `🎁 Gifts · @${config.adminUsername}\nBuyurtma raqamini yuboring / Укажите номер заказа / Include your order ID`
  ));

  bot.on('pre_checkout_query', async (ctx, next) => {
    const query = ctx.preCheckoutQuery;
    if (!query.invoice_payload.startsWith('gift:')) return next();
    const failure = {
      uz: 'Xaridni tasdiqlab bo‘lmadi. Gifts bo‘limini yangilang.',
      ru: 'Не удалось подтвердить покупку. Обновите раздел Gifts.',
      en: 'Unable to confirm this purchase. Please reload Gifts.'
    };
    let ok = false;
    const deadline = AbortSignal.timeout(7500);
    try {
      ok = await Promise.race([
        gifts.approve(tg, query),
        new Promise(resolve => deadline.addEventListener('abort', () => resolve(false), { once: true }))
      ]);
    } catch (error) {
      console.warn('[Gift checkout]', error.giftError || error.code);
    }
    await tg.callApi('answerPreCheckoutQuery', {
      pre_checkout_query_id: query.id, ok,
      ...(!ok && { error_message: failure[query.from.language_code] || failure.uz })
    });
  });

  bot.on('message', async (ctx, next) => {
    const payment = ctx.message.successful_payment;
    if (!payment?.invoice_payload.startsWith('gift:')) return next();
    try {
      await gifts.paid(tg, ctx.from.id, payment);
    } catch (error) {
      // Polling will acknowledge this update. Retry the idempotent charge record on a transient DB failure.
      console.error('[Gift payment]', error.code, payment.invoice_payload);
      await new Promise(resolve => setTimeout(resolve, 1000));
      try {
        await gifts.paid(tg, ctx.from.id, payment);
      } catch (retryError) {
        console.error('[Gift payment retry]', retryError.code, payment.invoice_payload);
        await tg.sendMessage(config.adminId,
          `⚠️ Gifts · To‘lovni tekshiring\n${payment.invoice_payload}\nID ${ctx.from.id} · ${payment.total_amount} ⭐\n${payment.telegram_payment_charge_id}`);
        await ctx.reply('⏳ ' + payment.invoice_payload + '\n/paysupport');
      }
    }
  });
};
