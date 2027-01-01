const keyboards = require('../keyboards');
const config = require('../../config');
const referralService = require('../../services/referralService');
const { notifyAdminNewUser } = require('../../services/channelNotifier');

function registerStartHandlers(bot) {
  // /start komandasi
  bot.start(async (ctx) => {
    try {
      const startPayload = ctx.startPayload || ctx.message?.text || '';
      const regResult = await referralService.registerUserWithReferral({
        telegramId: ctx.from.id,
        username: ctx.from.username || '',
        firstName: ctx.from.first_name || '',
        startPayload,
        bot
      });

      if (regResult.isNew) {
        notifyAdminNewUser(bot, regResult.user);
      }

      if (await keyboards.openQuiz(ctx, startPayload)) return;
      const isAdmin = ctx.from.id === config.adminId;

      const welcomeText = `👋 <b>Assalomu alaykum, ${ctx.from.first_name}!</b>\n\n` +
        `🚀 <b>SENSEY BOY</b> — Telegram Stars, Premium, SMM Nakrutka va AI raqamli obunalar yagona zamonaviy <b>Mini App (Web Ilova)</b> ichida!\n\n` +
        `✨ <b>Ilova orqali:</b>\n` +
        `• ⭐️ <b>Telegram Stars & Premium:</b> <i>Eng arzon narxda va avto-yetkazish</i>\n` +
        `• 🎁 <b>Telegram Gifts</b> — o‘zingizga yoki do‘stingizga sovg‘a yuboring\n` +
        `• 🚀 <b>1 600+ SMM xizmatlar:</b> <i>Telegram, Instagram, YouTube, TikTok</i>\n` +
        `• 🤖 <b>AI & Obunalar:</b> <i>ChatGPT Plus, Duolingo Super, Adobe Express, CapCut Pro</i>\n` +
        `• 💳 <b>Hisobni to'ldirish va buyurtmalar tarixi</b>\n\n` +
        `👇 Do'konni ochish uchun pastdagi tugmani bosing:`;

      // Eski pastki tugmalarni tozalash (admin uchun Admin Boshqaruv qoladi)
      await ctx.replyWithHTML(welcomeText, keyboards.mainMenu(isAdmin));

      const webAppKb = keyboards.webAppMenu(ctx.from);
      if (webAppKb) {
        await ctx.replyWithHTML(`📱 <b>SENSEY BOY Mini App:</b>`, webAppKb);
      }
    } catch (error) {
      console.error('[StartHandler] xatolik:', error);
      await ctx.reply('Tizimda xatolik yuz berdi. Iltimos, qayta urinib ko\'ring.');
    }
  });

  // Qo'llanma & Yordam
  bot.hears('ℹ️ Qo\'llanma & Yordam', async (ctx) => {
    const helpText = `ℹ️ <b>Qo'llanma va Yordam</b>\n\n` +
      `1️⃣ <b>Qanday qilib obuna sotib olaman?</b>\n` +
      `Avval balansingizni to'ldiring, so'ngra «🛍 Katalog & Obunalar» bo'limidan kerakli mahsulotni tanlang va «Sotib olish» tugmasini bosing.\n\n` +
      `2️⃣ <b>Qanchada yetkazib beriladi?</b>\n` +
      `Xarid qilingan zahoti bot sizga rasmiy promo-havola yoki kirish ma'lumotlarini taqdim etadi.\n\n` +
      `3️⃣ <b>Kafolat bormi?</b>\n` +
      `Barcha mahsulotlar rasmiy va sinovdan o'tgan. Agar aktivatsiyada savol bo'lsa, adminga murojaat qiling.\n\n` +
      `👨‍💻 <b>Admin / Qo'llab-quvvatlash:</b> @admin`;

    await ctx.replyWithHTML(helpText);
  });

  // Bosh menyuga qaytish callback
  bot.action('back_to_main', async (ctx) => {
    await ctx.answerCbQuery();
    const isAdmin = ctx.from.id === config.adminId;
    await ctx.reply('Asosiy menyu:', keyboards.mainMenu(isAdmin));
  });
}

module.exports = registerStartHandlers;
