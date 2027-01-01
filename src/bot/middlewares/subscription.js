const { Markup } = require('telegraf');
const config = require('../../config');
const keyboards = require('../keyboards');
const repo = require('../../db/repository');
const referralService = require('../../services/referralService');
const { notifyAdminNewUser } = require('../../services/channelNotifier');

/**
 * Foydalanuvchining kanalga a'zo ekanligini tekshirish
 */
async function isSubscribed(bot, channelId, userId) {
  if (!channelId) return true;

  try {
    const member = await bot.telegram.getChatMember(channelId, userId);
    return ['creator', 'administrator', 'member', 'restricted'].includes(member.status);
  } catch (error) {
    const msg = error.message || '';
    // Agar foydalanuvchi kanalda bo'lmasa, Telegram shunday xatolar qaytaradi
    if (msg.includes('PARTICIPANT_ID_INVALID') || msg.includes('USER_NOT_PARTICIPANT') || msg.includes('user not found')) {
      return false;
    }
    console.warn(`[SubCheck] Tekshirishda xatolik (${channelId}):`, error.message);
    return true;
  }
}

/**
 * Obuna bo'lishni so'rovchi klaviatura va xabar
 */
async function getSubscriptionPrompt(quiz = '') {
  const channelUsername = config.salesChannelId.replace('@', '');
  const channelUrl = `https://t.me/${channelUsername}`;
  const igUrl = config.instagramProfileUrl || config.wheel?.instagramUrl || '';
  const igEnabled = (await repo.getSetting('require_instagram_sub', 'true')) !== 'false';

  const rows = [
    [Markup.button.url('📢 Telegram kanalga a\'zo bo\'lish', channelUrl)]
  ];
  if (igEnabled && igUrl) {
    rows.push([Markup.button.url('📸 Instagram sahifaga obuna bo\'lish', igUrl)]);
  }
  rows.push([Markup.button.callback('✅ Tasdiqlash (Tekshirish)', quiz ? 'check_subscription:' + quiz : 'check_subscription')]);

  const kb = Markup.inlineKeyboard(rows);

  const text = (igEnabled && igUrl)
    ? `⚠️ <b>Botdan foydalanish uchun kanalimiz va Instagram sahifamizga obuna bo'ling!</b>\n\n` +
      `Kanalimizda har kungi jonli sotuvlar, chegirmalar va 100 000 so'mlik aksiyalar e'lon qilib boriladi.\n\n` +
      `👇 Ikkalasiga ham obuna bo'lgach, pastdagi <b>«✅ Tasdiqlash (Tekshirish)»</b> tugmasini bosing:`
    : `⚠️ <b>Botdan foydalanish uchun kanalimizga a'zo bo'ling!</b>\n\n` +
      `Kanalimizda har kungi jonli sotuvlar, chegirmalar va yangi aksiyalar e'lon qilib boriladi.\n\n` +
      `👇 Kanalga a'zo bo'lib, pastdagi <b>«✅ Tasdiqlash (Tekshirish)»</b> tugmasini bosing:`;

  return { text, kb };
}

/**
 * Telegraf Majburiy Obuna Middleware
 */
function subscriptionMiddleware(bot) {
  return async (ctx, next) => {
    // Faqat shaxsiy (private) chatdagi xabarlar uchun
    if (!ctx.chat || ctx.chat.type !== 'private') {
      return next();
    }

    // Kanal belgilanmagan bo'lsa yoki admin bo'lsa tekshirmaymiz
    if (!config.salesChannelId || ctx.from.id === config.adminId) {
      return next();
    }

    // Obunani tekshirish callback tugmasining o'zini o'tkazib yuboramiz
    if (/^check_subscription(?::quiz_[a-f0-9]{32})?$/.test(ctx.callbackQuery?.data)) {
      return next();
    }

    const subscribed = await isSubscribed(bot, config.salesChannelId, ctx.from.id);

    if (subscribed) {
      return next();
    }

    // Agar a'zo bo'lmagan bo'lsa — agar /start ref_... bilan kirgan bo'lsa saqlab qolamiz
    const incomingText = ctx.message?.text || '';
    const refId = referralService.parseReferralCode(incomingText);
    if (refId && ctx.from?.id && refId !== ctx.from.id) {
      await referralService.savePendingReferral(ctx.from.id, refId).catch(() => {});
    }

    const quiz = /^\/start(?:@\w+)?\s+(quiz_[a-f0-9]{32})$/.exec(incomingText)?.[1];
    const { text, kb } = await getSubscriptionPrompt(quiz);

    if (ctx.callbackQuery) {
      await ctx.answerCbQuery('⚠️ Iltimos, avval kanalimizga a\'zo bo\'ling!', { show_alert: true });
      return ctx.replyWithHTML(text, kb);
    } else {
      return ctx.replyWithHTML(text, kb);
    }
  };
}

/**
 * Obunani tekshirish tugmasi bosilganda
 */
function registerSubscriptionHandler(bot) {
  bot.action(/^check_subscription(?::(quiz_[a-f0-9]{32}))?$/, async (ctx) => {
    const subscribed = await isSubscribed(bot, config.salesChannelId, ctx.from.id);

    if (!subscribed) {
      return ctx.answerCbQuery(
        '❌ Siz hali kanalga a\'zo bo\'lmadingiz!\nIltimos, avval kanalga kiring va «A\'zo bo\'lish» (Join) tugmasini bosing.',
        { show_alert: true }
      );
    }

    await ctx.answerCbQuery('✅ Rahmat! Obunangiz tasdiqlandi.');

    // Eski so'rov xabarini o'chirish
    try {
      await ctx.deleteMessage();
    } catch (e) {}

    // Foydalanuvchini ro'yxatdan o'tkazish va referral (agar mavjud bo'lsa) bog'lash
    const regResult = await referralService.registerUserWithReferral({
      telegramId: ctx.from.id,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      startPayload: ctx.match[1] || '',
      bot
    });
    if (regResult.isNew) {
      notifyAdminNewUser(bot, regResult.user);
    }
    if (await keyboards.openQuiz(ctx, ctx.match[1])) return;
    const isAdmin = ctx.from.id === config.adminId;

    const welcomeText = `👋 <b>Assalomu alaykum, ${ctx.from.first_name}!</b>\n\n` +
      `🚀 <b>SENSEY BOY</b> — Telegram Stars, Premium, SMM Nakrutka va AI raqamli obunalar endi yagona zamonaviy <b>Mini App (Web Ilova)</b> ichida!\n\n` +
      `👇 Do'konni ochish uchun pastdagi tugmani bosing:`;

    await ctx.replyWithHTML(welcomeText, keyboards.mainMenu(isAdmin));

    const webAppKb = keyboards.webAppMenu(ctx.from);
    if (webAppKb) {
      await ctx.replyWithHTML(`📱 <b>SENSEY BOY Mini App:</b>`, webAppKb);
    }
  });
}

module.exports = {
  isSubscribed,
  subscriptionMiddleware,
  registerSubscriptionHandler
};
