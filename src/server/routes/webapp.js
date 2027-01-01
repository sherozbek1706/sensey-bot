const express = require('express');
const router = express.Router();
const repo = require('../../db/repository');
const catalogService = require('../../services/catalogService');
const smmService = require('../../services/smmService');
const resellerApi = require('../../services/resellerApi');
const seenSmsApi = require('../../services/seenSmsApi');
const fragmentService = require('../../services/fragmentService');
const mirpayService = require('../../services/mirpayService');
const { createMirpayDeposit, checkAndSyncMirpayDeposit } = require('../../services/mirpayDeposit');
const { notifySalesChannel, notifyAdminNewUser } = require('../../services/channelNotifier');
const referralService = require('../../services/referralService');
const { wheelService } = require('../../services/wheelService');
const { resolveWebAppUser } = require('../middlewares/telegramAuth');
const keyboards = require('../../bot/keyboards');
const config = require('../../config');

let cachedBotUsername = process.env.BOT_USERNAME || '';
async function getBotUsername(bot) {
  if (cachedBotUsername) return cachedBotUsername;
  if (bot?.botInfo?.username) {
    cachedBotUsername = bot.botInfo.username;
    return cachedBotUsername;
  }
  if (bot?.telegram?.getMe) {
    try {
      const me = await bot.telegram.getMe();
      if (me?.username) {
        cachedBotUsername = me.username;
        return cachedBotUsername;
      }
    } catch (e) {}
  }
  return 'senseyboybot';
}

// Telegram WebView keshlab qolmasligi uchun har doim yangi ma'lumot qaytarish
router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

router.use('/million', require('./million'));
router.use('/quiz', require('./quiz')(getBotUsername));
router.use('/gifts', require('./gifts'));

/**
 * Platformani aniqlash yordamchisi
 */
function detectPlatform(category, name) {
  const text = `${category} ${name}`.toLowerCase();
  if (text.includes('telegram') || text.includes('tg') || text.includes('stars')) return 'telegram';
  if (text.includes('instagram') || text.includes('ig')) return 'instagram';
  if (text.includes('youtube') || text.includes('yt')) return 'youtube';
  if (text.includes('tiktok') || text.includes('tt')) return 'tiktok';
  return 'other';
}

/**
 * 1. Foydalanuvchi ma'lumotlari va boshlang'ich konfiguratsiya
 */
router.get('/init', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: false });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) {
      return res.status(400).json({ error: 'Telegram user_id aniqlanmadi. Ilovani Telegram bot orqali oching.' });
    }
    const username = authUser.username || req.query.username || '';
    const firstName = authUser.firstName || req.query.first_name || 'Foydalanuvchi';
    const startPayload = String(req.query.start_param || authUser.startParam || '');

    const regResult = await referralService.registerUserWithReferral({
      telegramId: userId,
      username,
      firstName,
      startPayload,
      bot: req.bot
    });
    const user = regResult.user;
    if (regResult.isNew && req.bot) {
      notifyAdminNewUser(req.bot, user);
    }

    res.json({
      success: true,
      user: {
        telegramId: user.telegram_id,
        username: user.username,
        firstName: user.first_name || firstName,
        balanceUzs: user.balance_uzs,
        isAdmin: user.telegram_id === config.adminId
      },
      referral: {
        referralCreated: regResult.referralCreated,
        signupBonusPaid: regResult.signupBonusPaid
      },
      paymentCard: {
        number: config.paymentCard.number,
        holder: config.paymentCard.holder
      },
      mirpayEnabled: mirpayService.isConfigured(),
      mirpayMissingReason: mirpayService.getMissingReason(),
      salesChannel: config.salesChannelId
    });
  } catch (err) {
    console.error('[WebApp Init Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

/**
 * 2. AI & Raqamli obunalar katalogi
 */
router.get('/catalog', async (req, res) => {
  try {
    const force = req.query.refresh === 'true';
    const products = await catalogService.getCatalog(force);
    res.json({ success: true, products });
  } catch (err) {
    console.error('[WebApp Catalog Error]:', err);
    res.status(500).json({ error: 'Katalogni yuklashda xatolik: ' + err.message });
  }
});

/**
 * 3. SMM & Nakrutka xizmatlari ro'yxati
 */
router.get('/smm/services', async (req, res) => {
  try {
    const force = req.query.refresh === 'true';
    const allServices = await smmService.getAllServices(force);
    const enriched = allServices.map(s => ({
      ...s,
      platform: detectPlatform(s.category, s.name)
    }));

    res.json({
      success: true,
      total: enriched.length,
      services: enriched
    });
  } catch (err) {
    console.error('[WebApp SMM Services Error]:', err);
    res.status(500).json({ error: 'SMM xizmatlarni yuklashda xatolik: ' + err.message });
  }
});

/**
 * 4. Foydalanuvchi buyurtmalari tarixi (AI + SMM)
 */
router.get('/orders', async (req, res) => {
  try {
    const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname);
    const userId = Number(req.query.user_id) || (isLocal ? config.adminId : 0);
    if (!userId) {
      return res.json({ success: true, aiOrders: [], smmOrders: [] });
    }
    let [aiOrders, smmOrders] = await Promise.all([
      repo.getUserOrders(userId, 30),
      repo.getUserSmmOrders(userId, 30)
    ]);

    // Agar admin bo'lsa, do'kondagi barcha buyurtmalarni ham ko'ra olsin
    if (userId === config.adminId) {
      [aiOrders, smmOrders] = await Promise.all([
        repo.getAllOrders(30),
        repo.getAllSmmOrders(30)
      ]);
    }

    res.json({
      success: true,
      aiOrders,
      smmOrders
    });
  } catch (err) {
    console.error('[WebApp Orders Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 5. AI obuna xarid qilish
 */
router.post('/buy/ai', async (req, res) => {
  try {
    const { userId, username, firstName, serviceId } = req.body;
    const telegramId = Number(userId);
    if (!telegramId || !serviceId) {
      return res.status(400).json({ error: 'Ma\'lumotlar to\'liq emas' });
    }

    const product = await catalogService.getProductById(serviceId);
    if (!product || !product.inStock) {
      return res.status(400).json({ error: 'Ushbu mahsulot hozirda omborda qolmagan.' });
    }

    const user = await repo.getOrCreateUser(telegramId, username || '', firstName || '');
    if (user.balance_uzs < product.retailPriceUzs) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${catalogService.formatUzs(product.retailPriceUzs)}, Mavjud: ${catalogService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    const orderCode = `ORD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Balansdan yechish
    await repo.adjustUserBalance(
      telegramId,
      -product.retailPriceUzs,
      'purchase',
      'internal',
      `WebApp Xarid: ${product.name} (#${orderCode})`
    );

    // 2. Reseller API orqali buyurtma berish
    let resellerResult;
    try {
      resellerResult = await resellerApi.createOrder({
        serviceId: product.serviceId,
        quantity: 1,
        externalOrderId: orderCode
      });
    } catch (apiError) {
      // Avtomatik refund
      await repo.adjustUserBalance(
        telegramId,
        product.retailPriceUzs,
        'refund',
        'internal',
        `Avtomatik qaytarildi (#${orderCode}) - Xato: ${apiError.message}`
      );
      return res.status(502).json({
        error: `Provayder xatoligi sababli xarid bajarilmadi. Mablag'ingiz hisobingizga qaytarildi. (${apiError.message})`
      });
    }

    const deliveredItems = resellerResult.products || [];
    const costUsd = resellerResult.total_cost || product.wholesaleUsd;

    await repo.createOrderRecord({
      orderCode,
      userId: telegramId,
      serviceId: product.serviceId,
      serviceName: product.name,
      quantity: 1,
      totalUzs: product.retailPriceUzs,
      costUsd,
      deliveredProducts: deliveredItems,
      resellerOrderId: resellerResult.order_id || ''
    });

    const updatedUser = await repo.getUser(telegramId);

    // 3. Telegram orqali xaridorga va adminga xabar yuborish
    if (req.bot) {
      try {
        let deliveryText = `🎉 <b>WebApp orqali xaridingiz muvaffaqiyatli yakunlandi!</b>\n\n` +
          `📦 <b>Mahsulot:</b> ${product.name}\n` +
          `🔢 <b>Buyurtma kodi:</b> <code>${orderCode}</code>\n` +
          `💰 <b>Narxi:</b> ${catalogService.formatUzs(product.retailPriceUzs)}\n\n` +
          `🔑 <b>Litsenziya / Havola:</b>\n`;
        deliveredItems.forEach(item => {
          deliveryText += `<code>${item}</code>\n`;
        });
        await req.bot.telegram.sendMessage(telegramId, deliveryText, { parse_mode: 'HTML' });
      } catch (e) {}

      try {
        const profitUzs = product.retailPriceUzs - (costUsd * config.currency.usdToUzsRate);
        await req.bot.telegram.sendMessage(
          config.adminId,
          `💰 <b>WebApp orqali yangi AI xarid!</b>\n\n` +
          `👤 Xaridor: ${firstName || telegramId} (@${username || 'yoq'})\n` +
          `📦 Mahsulot: ${product.name}\n` +
          `💵 Narx: ${catalogService.formatUzs(product.retailPriceUzs)}\n` +
          `🚀 <b>Sof foyda:</b> ~${catalogService.formatUzs(profitUzs)}`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

      notifySalesChannel(req.bot, {
        type: 'ai',
        orderCode,
        serviceName: product.name,
        totalUzs: product.retailPriceUzs,
        customerName: firstName || username || 'Mijoz'
      });
    }

    res.json({
      success: true,
      orderCode,
      productName: product.name,
      deliveredProducts: deliveredItems,
      newBalance: updatedUser.balance_uzs
    });
  } catch (err) {
    console.error('[WebApp Buy AI Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 6. SMM Nakrutka buyurtma berish
 */
router.post('/buy/smm', async (req, res) => {
  try {
    const { userId, username, firstName, serviceId, link, quantity } = req.body;
    const telegramId = Number(userId);
    const qty = Number(quantity);

    if (!telegramId || !serviceId || !link || !qty) {
      return res.status(400).json({ error: 'Barcha maydonlarni to\'ldiring' });
    }

    const service = await smmService.getServiceById(serviceId);
    if (!service) {
      return res.status(404).json({ error: 'Xizmat topilmadi' });
    }

    if (qty < service.min || qty > service.max) {
      return res.status(400).json({
        error: `Miqdor ${service.min} va ${service.max.toLocaleString()} orasida bo'lishi kerak`
      });
    }

    const pricing = smmService.calculatePrice(service, qty);
    const user = await repo.getOrCreateUser(telegramId, username || '', firstName || '');

    if (user.balance_uzs < pricing.retailTotal) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${smmService.formatUzs(pricing.retailTotal)}, Mavjud: ${smmService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    const orderCode = `SMM-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Balansdan yechish
    await repo.adjustUserBalance(
      telegramId,
      -pricing.retailTotal,
      'purchase',
      'internal',
      `WebApp SMM: ${service.name} (#${orderCode})`
    );

    // 2. SeenSMS API orqali yuborish
    let apiResponse;
    try {
      apiResponse = await seenSmsApi.createOrder({
        service: service.serviceId,
        link: link.trim(),
        quantity: qty
      });
    } catch (apiError) {
      await repo.adjustUserBalance(
        telegramId,
        pricing.retailTotal,
        'refund',
        'internal',
        `Avtomatik qaytarildi (#${orderCode}) - Xato: ${apiError.message}`
      );
      return res.status(502).json({
        error: `Buyurtmada xatolik: ${apiError.message}. Mablag' balansingizga qaytarildi.`
      });
    }

    const seensmsOrderId = apiResponse.order;

    await repo.createSmmOrderRecord({
      orderCode,
      userId: telegramId,
      seensmsOrderId,
      serviceId: service.serviceId,
      serviceName: service.name,
      targetLink: link.trim(),
      quantity: qty,
      totalUzs: pricing.retailTotal,
      costUzs: pricing.wholesaleCost,
      profitUzs: pricing.profit
    });

    const updatedUser = await repo.getUser(telegramId);

    if (req.bot) {
      try {
        await req.bot.telegram.sendMessage(
          telegramId,
          `🎉 <b>WebApp orqali SMM buyurtmangiz qabul qilindi!</b>\n\n` +
          `🔢 <b>Buyurtma kodi:</b> <code>${orderCode}</code>\n` +
          `🆔 <b>SeenSMS ID:</b> <code>${seensmsOrderId}</code>\n` +
          `📦 <b>Xizmat:</b> ${service.name}\n` +
          `🔗 <b>Havola:</b> <code>${link}</code>\n` +
          `🔢 <b>Miqdor:</b> ${qty.toLocaleString()} dona\n` +
          `💰 <b>To'landi:</b> ${smmService.formatUzs(pricing.retailTotal)}`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

      try {
        await req.bot.telegram.sendMessage(
          config.adminId,
          `🚀 <b>WebApp orqali yangi SMM buyurtma!</b>\n\n` +
          `👤 Mijoz: ${firstName || telegramId} (@${username || 'yoq'})\n` +
          `📦 Xizmat: ${service.name}\n` +
          `🔢 Miqdor: ${qty.toLocaleString()} ta\n` +
          `🔗 Havola: ${link}\n` +
          `💵 Narx: ${smmService.formatUzs(pricing.retailTotal)}\n` +
          `💰 <b>Sof foyda: +${smmService.formatUzs(pricing.profit)}</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

      notifySalesChannel(req.bot, {
        type: 'smm',
        orderCode,
        serviceName: service.name,
        quantity: qty,
        totalUzs: pricing.retailTotal,
        customerName: firstName || username || 'Mijoz'
      });
    }

    res.json({
      success: true,
      orderCode,
      seensmsOrderId,
      newBalance: updatedUser.balance_uzs
    });
  } catch (err) {
    console.error('[WebApp Buy SMM Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 7. Hisobni to'ldirish so'rovi va skrinshot (chek) yuklash
 */
router.post('/deposit', async (req, res) => {
  try {
    const { userId, username, firstName, amount, receiptBase64 } = req.body;
    const telegramId = Number(userId);
    const depositAmount = Number(amount);

    if (!telegramId || isNaN(depositAmount) || depositAmount < 5000) {
      return res.status(400).json({ error: 'Minimal to\'ldirish summasi 5 000 so\'m' });
    }

    if (!receiptBase64) {
      return res.status(400).json({ error: 'Iltimos, to\'lov cheki skrinshotini yuklang' });
    }

    await repo.getOrCreateUser(telegramId, username || '', firstName || '');

    const tx = await repo.createPendingDeposit(
      telegramId,
      depositAmount,
      'card_webapp',
      `WebApp orqali so'ralgan summa: ${depositAmount} so'm`
    );

    if (req.bot) {
      const adminCaption = `📥 <b>WebApp orqali yangi to'lov cheki! (#TX${tx.id})</b>\n\n` +
        `👤 <b>Foydalanuvchi:</b> ${firstName || 'Mijoz'} (@${username || 'yoq'})\n` +
        `🆔 <b>Telegram ID:</b> <code>${telegramId}</code>\n` +
        `💰 <b>So'ralgan summa:</b> <b>${catalogService.formatUzs(depositAmount)}</b>\n\n` +
        `👇 <i>To'lovni tekshirib, quyidagi tugmalar orqali tasdiqlang yoki rad eting:</i>`;

      const kb = keyboards.adminDepositAction(tx.id);
      const base64Data = receiptBase64.replace(/^data:image\/\w+;base64,/, '');
      const imgBuffer = Buffer.from(base64Data, 'base64');

      await req.bot.telegram.sendPhoto(
        config.adminId,
        { source: imgBuffer },
        {
          caption: adminCaption,
          parse_mode: 'HTML',
          ...kb
        }
      );
    }

    res.json({
      success: true,
      txId: tx.id,
      message: 'To\'lov cheki adminga yuborildi! 1–5 daqiqa ichida tasdiqlanadi.'
    });
  } catch (err) {
    console.error('[WebApp Deposit Error]:', err);
    res.status(500).json({ error: 'Chekni yuborishda xatolik: ' + err.message });
  }
});

/**
 * 7b. MirPay orqali avtomatik to'lov yaratish
 */
router.post('/deposit/mirpay', async (req, res) => {
  try {
    const { userId, username, firstName, amount } = req.body;
    const result = await createMirpayDeposit({
      userId,
      username,
      firstName,
      amountUzs: amount
    });

    res.json({
      success: true,
      ...result
    });
  } catch (err) {
    console.error('[WebApp MirPay Create Error]:', err);
    res.status(400).json({ error: err.message });
  }
});

/**
 * 7c. MirPay to'lov holatini tekshirish va balansni sinxronlash (payid orqali)
 */
router.get('/deposit/mirpay/:payid/status', async (req, res) => {
  try {
    const payid = String(req.params.payid || '').trim();
    const result = await checkAndSyncMirpayDeposit({ bot: req.bot, payid });
    if (!result) {
      return res.status(404).json({ error: 'To\'lov topilmadi' });
    }
    res.json({
      success: true,
      payid,
      status: result.status,
      credited: result.credited,
      balanceUzs: result.balanceUzs,
      amountUzs: result.tx?.amount_uzs || 0
    });
  } catch (err) {
    console.error('[WebApp MirPay Status Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 7d. Tranzaksiya ID bo'yicha to'lov holatini tekshirish (?payment=mirpay&tx=123 qaytganda)
 */
router.get('/deposit/tx/:txId/status', async (req, res) => {
  try {
    const txId = Number(req.params.txId);
    const tx = await repo.getTransaction(txId);
    if (!tx) {
      return res.status(404).json({ error: 'Tranzaksiya topilmadi' });
    }
    if (tx.payment_method === 'mirpay' && tx.external_id && tx.status === 'pending') {
      const synced = await checkAndSyncMirpayDeposit({ bot: req.bot, payid: tx.external_id });
      if (synced) {
        return res.json({
          success: true,
          txId: tx.id,
          payid: tx.external_id,
          status: synced.status,
          credited: synced.credited,
          balanceUzs: synced.balanceUzs,
          amountUzs: synced.tx?.amount_uzs || tx.amount_uzs
        });
      }
    }
    const u = await repo.getUser(tx.user_id);
    return res.json({
      success: true,
      txId: tx.id,
      payid: tx.external_id || null,
      status: tx.status,
      credited: false,
      balanceUzs: u?.balance_uzs || 0,
      amountUzs: tx.amount_uzs
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * 8. Telegram Stars va Premium paketlari hamda narxlari (Fragment.com orqali)
 */
router.get('/stars/packages', async (req, res) => {
  try {
    const force = req.query.refresh === 'true';
    const pkgData = await fragmentService.getAllPackages(force);

    res.json({
      success: true,
      tonRate: pkgData.tonRate,
      usdToUzsRate: pkgData.usdToUzsRate,
      starsBase50: fragmentService.getStarsSaleBase50(),
      starsFixedSale: Boolean(config.fragment.starsSell50Uzs),
      starsFee: config.fragment.starsSell50Uzs ? 0 : config.fragment.starsExtraFeeUzs,
      customTonRate: config.fragment.tonToUzsRate,
      starsMultiplier: pkgData.starsMultiplier,
      premiumMultiplier: pkgData.premiumMultiplier,
      minCustomStars: pkgData.minCustomStars,
      maxCustomStars: pkgData.maxCustomStars,
      retailPerStarUzs: pkgData.retailPerStarUzs,
      stars: pkgData.stars.map(({ quantity, retailPrice }) => ({ quantity, retailPrice })),
      premium: pkgData.premium
    });
  } catch (err) {
    console.error('[WebApp Stars Packages Error]:', err);
    res.status(500).json({ error: 'Stars narxlarini yuklashda xatolik: ' + err.message });
  }
});

/**
 * 9. Qabul qiluvchi Telegram @username ni tekshirish (Fragment.com avatar va ism)
 */
router.get('/stars/check-user', async (req, res) => {
  try {
    const rawUser = String(req.query.username || '').trim();
    const username = rawUser
      .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
      .replace(/^(t\.me|telegram\.me)\//i, '')
      .split(/[/?#\s]/)[0]
      .replace(/^@+/, '')
      .trim();
    const type = req.query.type === 'premium' ? 'premium' : 'stars';
    const months = Number(req.query.months || 3);

    if (!username || username.length < 3) {
      return res.status(400).json({ found: false, error: 'Username kamida 3 ta belgidan iborat bo\'lishi kerak' });
    }

    const info = await fragmentService.checkTelegramUser(username, type, months);
    res.json(info);
  } catch (err) {
    res.json({ found: false, error: err.message });
  }
});

/**
 * 10. Telegram Stars yoki Premium xarid qilish (Fragment.com + TON hamyon orqali)
 */
router.post('/buy/stars', async (req, res) => {
  try {
    const { userId, username, firstName, targetUsername, type, quantity, months } = req.body;
    const telegramId = Number(userId);
    const cleanTarget = String(targetUsername || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
      .replace(/^(t\.me|telegram\.me)\//i, '')
      .split(/[/?#\s]/)[0]
      .replace(/^@+/, '')
      .trim();
    const isPremium = type === 'premium';

    if (!telegramId || !cleanTarget) {
      return res.status(400).json({ error: 'Qabul qiluvchi Telegram @username ni kiriting' });
    }

    const pkgData = await fragmentService.getAllPackages(false);
    let wholesaleCost = 0;
    let retailTotal = 0;
    let priceTon = 0;
    let priceUsd = 0;
    let itemTitle = '';
    let unitQty = 1;

    if (isPremium) {
      const m = Number(months);
      const pkg = (pkgData.premium || []).find(p => Number(p.months) === m);
      if (!pkg) {
        return res.status(400).json({ error: 'Premium muddati noto\'g\'ri tanlandi (3, 6 yoki 12 oy)' });
      }
      wholesaleCost = pkg.wholesalePrice;
      retailTotal = pkg.retailPrice;
      priceTon = pkg.priceTon;
      priceUsd = pkg.priceUsd;
      itemTitle = `💎 Telegram Premium (${pkg.months} oy)`;
      unitQty = pkg.months;
    } else {
      const qty = parseInt(quantity, 10);
      const minStars = pkgData.minCustomStars || 50;
      const maxStars = pkgData.maxCustomStars || 1000000;
      if (isNaN(qty) || qty < minStars || qty > maxStars) {
        return res.status(400).json({
          error: `Stars miqdori kamida ${minStars} va ko'pi bilan ${maxStars.toLocaleString()} oralig'ida bo'lishi kerak`
        });
      }
      const calc = fragmentService.calculateStarsPackagePricing(qty, pkgData.tonRate);
      wholesaleCost = calc.wholesalePrice;
      retailTotal = calc.retailPrice;
      priceTon = calc.priceTon;
      priceUsd = calc.priceUsd;
      itemTitle = `⭐️ Telegram Stars (${qty.toLocaleString()} ⭐️)`;
      unitQty = qty;
    }

    const profit = retailTotal - wholesaleCost;
    const user = await repo.getOrCreateUser(telegramId, username || '', firstName || '');

    if (user.balance_uzs < retailTotal) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${smmService.formatUzs(retailTotal)}, Mavjud: ${smmService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    // 0. Direct rejimda admin TON hamyoni yetishini oldindan tekshirish
    const tonRate = Number(pkgData.tonRate || 0.94);
    const gasReserveTon = 0.015;
    if (config.fragment.mode === 'direct') {
      const walletInfo = await fragmentService.getWalletInfo().catch(() => null);
      if (walletInfo && Number.isFinite(Number(walletInfo.balanceTon))) {
        const availableTon = Number(walletInfo.balanceTon);
        const neededTon = Number((Number(priceTon) + gasReserveTon).toFixed(4));
        if (availableTon < neededTon) {
          const maxStarsAvailable = tonRate > 0
            ? Math.max(0, Math.floor(((availableTon - gasReserveTon) * tonRate) / 0.015))
            : 0;
          const shortfallTon = Math.max(0, neededTon - availableTon).toFixed(3);

          if (req.bot) {
            try {
              await req.bot.telegram.sendMessage(
                config.adminId,
                `🚨 <b>DIQQAT! TON hamyonda mablag' yetarli emas!</b>\n\n` +
                `👤 <b>Xaridor:</b> ${firstName || telegramId} (@${username || 'yoq'}) • ID: <code>${telegramId}</code>\n` +
                `🎯 <b>Qabul qiluvchi:</b> @${cleanTarget}\n` +
                `📦 <b>So'ralgan paket:</b> ${itemTitle} (~${neededTon} TON)\n` +
                `👛 <b>Hamyonda bor:</b> <code>${availableTon.toFixed(4)} TON</code> (~${maxStarsAvailable.toLocaleString()} ⭐️ ga yetadi)\n` +
                `📉 <b>Yetishmayapti:</b> ~<code>${shortfallTon} TON</code>\n\n` +
                `💡 <i>Xaridor puli yechilmadi, adminga xabar yuborilgani haqida oyna ko'rsatildi.</i>`,
                { parse_mode: 'HTML' }
              );
            } catch (e) {}
          }

          return res.status(409).json({
            error: `Hozirda hamyonda faqat ~${maxStarsAvailable.toLocaleString()} ⭐️ ga yetarli zaxira mavjud. Adminga avtomatik xabar yuborildi!`,
            code: 'ADMIN_WALLET_LOW',
            maxStarsAvailable,
            availableTon,
            neededTon
          });
        }
      }
    }

    const orderCode = `STR-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Foydalanuvchi balansidan yechish
    await repo.adjustUserBalance(
      telegramId,
      -retailTotal,
      'purchase',
      'internal',
      `${itemTitle} -> @${cleanTarget} (#${orderCode})`
    );

    // 2. Fragment.com (TON hamyon) orqali Stars yoki Premium yuborish
    let apiRes;
    try {
      if (isPremium) {
        apiRes = await fragmentService.buyPremium({ username: cleanTarget, months: unitQty });
      } else {
        apiRes = await fragmentService.buyStars({ username: cleanTarget, quantity: unitQty });
      }
    } catch (apiError) {
      console.error('[Fragment Buy Error]:', apiError.message);
      // Avtomatik refund
      await repo.adjustUserBalance(
        telegramId,
        retailTotal,
        'refund',
        'internal',
        `Avtomatik qaytarildi (#${orderCode}) - Xato: ${apiError.message}`
      );

      // Adminga ogohlantirish yuborish (masalan TON hamyonda balans kam qolgan bo'lsa)
      if (req.bot) {
        try {
          await req.bot.telegram.sendMessage(
            config.adminId,
            `⚠️ <b>DIQQAT! Fragment.com xaridida xatolik yuz berdi:</b>\n\n` +
            `👤 Xaridor: ${firstName || telegramId} (@${username || 'yoq'})\n` +
            `🎯 Qabul qiluvchi: @${cleanTarget}\n` +
            `📦 Paket: ${itemTitle} (~${priceTon} TON)\n` +
            `❌ Sabab: <code>${apiError.message}</code>\n\n` +
            `<i>Foydalanuvchining ${smmService.formatUzs(retailTotal)} mablag'i balansiga avtomatik qaytarildi.</i>`,
            { parse_mode: 'HTML' }
          );
        } catch (e) {}
      }

      const isUserNotFound = /topilmadi|username|recipient/i.test(String(apiError.message));
      const isWalletShort = /yetarli emas|insufficient|balance/i.test(String(apiError.message));
      const clientErrMsg = isUserNotFound
        ? `Kiritilgan @${cleanTarget} foydalanuvchisi topilmadi. Mablag'ingiz hisobingizga to'liq qaytarildi.`
        : isWalletShort
          ? `Hozirda texnik zaxira to'ldirilmoqda. Adminga xabar yuborildi, mablag'ingiz hisobingizda saqlanib qoldi.`
          : `Tizimda vaqtinchalik yuklama. Mablag'ingiz balansingizga to'liq qaytarildi, birozdan so'ng qayta urinib ko'ring.`;

      return res.status(isWalletShort ? 409 : 502).json({
        error: clientErrMsg,
        ...(isWalletShort ? { code: 'ADMIN_WALLET_LOW', maxStarsAvailable: 0 } : {})
      });
    }

    const fragmentOrderId = apiRes.id || apiRes.refCode || 0;

    // 3. Buyurtmani bazaga saqlash
    const savedOrder = await repo.createSmmOrderRecord({
      orderCode,
      userId: telegramId,
      seensmsOrderId: fragmentOrderId,
      serviceId: isPremium ? 99999 : 88888,
      serviceName: itemTitle,
      targetLink: `@${cleanTarget}`,
      quantity: unitQty,
      totalUzs: retailTotal,
      costUzs: wholesaleCost,
      profitUzs: profit
    });

    try {
      await repo.markSmmOrderCompleted(orderCode);
    } catch (e) {}

    // Referral: Taklif qilingan do'stning birinchi muvaffaqiyatli Stars xaridi uchun +500 so'm bonus
    let referralBonusOutcome = { awarded: false };
    if (!isPremium) {
      try {
        referralBonusOutcome = await referralService.awardFirstStarsPurchaseBonus({
          buyerUserId: telegramId,
          orderCode,
          bot: req.bot
        });
      } catch (bonusErr) {
        console.error('[WebApp Stars Referral Bonus Error]:', bonusErr);
      }
    }

    const updatedUser = await repo.getUser(telegramId);

    // 4. Xaridorga, adminga va sotuvlar kanaliga xabar
    if (req.bot) {
      try {
        await req.bot.telegram.sendMessage(
          telegramId,
          `🎉 <b>${itemTitle} muvaffaqiyatli yuborildi!</b>\n\n` +
          `👤 <b>Qabul qiluvchi:</b> @${cleanTarget}\n` +
          `🔢 <b>Buyurtma kodi:</b> <code>${orderCode}</code>\n` +
          `💰 <b>To'landi:</b> ${smmService.formatUzs(retailTotal)}\n\n` +
          `⚡️ <i>@${cleanTarget} hisobiga avtomatik tushirildi!</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

      try {
        await req.bot.telegram.sendMessage(
          config.adminId,
          `⭐️ <b>Fragment.com orqali yangi Stars / Premium xaridi!</b>\n\n` +
          `👤 Xaridor: ${firstName || telegramId} (@${username || 'yoq'})\n` +
          `🎯 Qabul qiluvchi: @${cleanTarget}\n` +
          `📦 Paket: ${itemTitle}\n` +
          `💎 Fragment yechildi: <code>${apiRes.costTon || priceTon} TON</code> ($${priceUsd})\n` +
          (apiRes.refCode ? `🔗 Fragment Ref: <code>Ref#${apiRes.refCode}</code>\n` : '') +
          `💵 Sotildi: ${smmService.formatUzs(retailTotal)}\n` +
          `📉 Tannarxi: ${smmService.formatUzs(wholesaleCost)}\n` +
          `💰 <b>Sof foyda: +${smmService.formatUzs(profit)}</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

      notifySalesChannel(req.bot, {
        type: 'stars',
        orderCode,
        serviceName: itemTitle,
        quantity: unitQty,
        totalUzs: retailTotal,
        customerName: firstName || username || 'Mijoz'
      });
    }

    res.json({
      success: true,
      orderCode,
      fragmentRef: apiRes.refCode || fragmentOrderId,
      savedOrder,
      newBalance: updatedUser.balance_uzs,
      referralBonusAwarded: Boolean(referralBonusOutcome?.awarded)
    });
  } catch (err) {
    console.error('[WebApp Buy Stars Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * 10B. Bonus & Referral tizimi (Foydalanuvchi endpointlari)
 */
router.get('/bonus/me', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) {
      return res.status(401).json({ error: 'Telegram user_id aniqlanmadi' });
    }

    const botUsername = await getBotUsername(req.bot);
    const summary = await referralService.getUserReferralSummary(userId, botUsername);
    res.json({ success: true, ...summary });
  } catch (err) {
    console.error('[WebApp Bonus Me Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.post('/referral/register', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? Number(req.body?.userId || 0) : 0);
    if (!userId) {
      return res.status(401).json({ error: 'Telegram foydalanuvchisi aniqlanmadi' });
    }

    const startPayload = String(req.body?.startParam || authUser.startParam || '');
    const username = authUser.username || req.body?.username || '';
    const firstName = authUser.firstName || req.body?.firstName || '';

    const regResult = await referralService.registerUserWithReferral({
      telegramId: userId,
      username,
      firstName,
      startPayload,
      bot: req.bot
    });

    res.json({
      success: true,
      isNew: regResult.isNew,
      referralCreated: regResult.referralCreated,
      signupBonusPaid: regResult.signupBonusPaid
    });
  } catch (err) {
    console.error('[WebApp Referral Register Error]:', err);
    res.status(err.status || 400).json({ error: err.message });
  }
});

/**
 * 11. Admin Dashboard (Faqat ADMIN_ID uchun)
 */
function isAdminUser(userId) {
  return Number(userId) > 0 && Number(userId) === Number(config.adminId);
}

function requireAdmin(req) {
  const authUser = resolveWebAppUser(req, { requireVerified: true });
  const userId = authUser.userId || (authUser.isLocal ? Number(req.query.user_id || req.body?.adminId || config.adminId) : 0);
  if (!isAdminUser(userId)) {
    const err = new Error('Ruxsat yo\'q (Faqat Admin)');
    err.status = 403;
    throw err;
  }
  return userId;
}

router.get('/admin/dashboard', async (req, res) => {
  try {
    requireAdmin(req);

    const [dashData, tonWallet, pkgData, mirpayBal, aiHubBal, seenBal] = await Promise.all([
      repo.getAdminDashboardData(),
      fragmentService.getWalletInfo().catch(err => ({ error: err.message })),
      fragmentService.getAllPackages(false).catch(() => ({ tonRate: 0.94, usdToUzsRate: config.currency.usdToUzsRate })),
      mirpayService.getBalance().catch(err => ({ error: err.message })),
      resellerApi.getBalance().catch(err => ({ error: err.message })),
      seenSmsApi.getBalance().catch(err => ({ error: err.message }))
    ]);

    const {
      stats,
      todayAgg,
      weekAgg,
      monthAgg,
      starsAgg,
      aiOnlyAgg,
      smmOnlyAgg,
      depSummary,
      deposits,
      users: allUsers,
      recentOrders
    } = dashData;

    const usdRate = Number(pkgData?.usdToUzsRate || config.currency.usdToUzsRate || 12300);
    const tonRateUsd = Number(pkgData?.tonRate || 0.94);

    const tonNum = Number(tonWallet?.balanceTon || 0);
    const tonUzs = Math.round(tonNum * tonRateUsd * usdRate);

    const aiUsd = Number(aiHubBal?.balance ?? aiHubBal?.user?.balance ?? 0);
    const aiUzs = Math.round(aiUsd * usdRate);

    const seenVal = Number(seenBal?.balance || 0);
    const seenCur = String(seenBal?.currency || 'UZS').toUpperCase();
    const seenUzs = seenCur === 'USD' ? Math.round(seenVal * usdRate) : Math.round(seenVal);

    res.json({
      success: true,
      stats,
      rates: { usdToUzsRate: usdRate, tonRateUsd },
      revenue: {
        today: todayAgg,
        week: weekAgg,
        month: monthAgg,
        totalUzs: (stats.totalTurnoverUzs || 0) + (stats.smm?.turnoverUzs || 0),
        totalOrders: (stats.totalOrders || 0) + (stats.smm?.totalOrders || 0),
        stars: { count: starsAgg?.count || 0, turnoverUzs: starsAgg?.turnover || 0, profitUzs: starsAgg?.profit || 0 },
        ai: { count: aiOnlyAgg?.count || 0, turnoverUzs: aiOnlyAgg?.turnover || 0 },
        smm: {
          count: smmOnlyAgg?.count || 0,
          turnoverUzs: smmOnlyAgg?.turnover || 0,
          profitUzs: smmOnlyAgg?.profit || 0
        },
        deposits: {
          confirmedCount: depSummary?.confirmedCount || 0,
          confirmedUzs: depSummary?.confirmedUzs || 0,
          pendingCount: depSummary?.pendingCount || 0,
          rejectedCount: depSummary?.rejectedCount || 0
        }
      },
      balances: {
        ton: tonWallet?.error ? tonWallet : {
          balanceTon: tonNum,
          balanceUzs: tonUzs,
          tonRateUsd,
          walletVersion: String(tonWallet?.walletVersion || ''),
          address: String(tonWallet?.address || '')
        },
        mirpay: mirpayBal?.error ? mirpayBal : {
          available: Number(mirpayBal?.available || 0),
          balanceUzs: Number(mirpayBal?.available || 0),
          currency: 'UZS'
        },
        aivault: aiHubBal?.error ? aiHubBal : {
          balanceUsd: aiUsd,
          balanceUzs: aiUzs,
          currency: 'USD'
        },
        seensms: seenBal?.error ? seenBal : {
          balance: seenVal,
          balanceUzs: seenUzs,
          currency: seenCur
        }
      },
      deposits,
      users: allUsers,
      recentOrders: {
        ai: (recentOrders?.ai || []).map(o => {
          const costUzs = Math.round(Number(o.cost_usd || 0) * usdRate);
          return {
            ...o,
            cost_uzs: costUzs,
            profit_uzs: Number(o.total_uzs || 0) - costUzs
          };
        }),
        smm: recentOrders?.smm || []
      }
    });
  } catch (err) {
    console.error('[WebApp Admin Dashboard Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/admin/referrals', async (req, res) => {
  try {
    requireAdmin(req);
    const { q = '', filter = 'all', page = '1', limit = '20' } = req.query;
    const data = await referralService.getAdminReferralOverview({
      q: String(q || ''),
      filter: String(filter || 'all'),
      page: Number(page) || 1,
      limit: Number(limit) || 20
    });
    res.json({ success: true, ...data });
  } catch (err) {
    console.error('[WebApp Admin Referrals Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/admin/referrals/:referrerId', async (req, res) => {
  try {
    requireAdmin(req);
    const referrerId = Number(req.params.referrerId);
    if (!referrerId) {
      return res.status(400).json({ error: 'Referrer ID noto\'g\'ri' });
    }
    const detail = await referralService.getAdminReferrerDetail(referrerId);
    if (!detail) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
    }
    res.json({ success: true, ...detail });
  } catch (err) {
    console.error('[WebApp Admin Referrer Detail Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

/**
 * Admin: Qo'lda kiritilgan xarajatlar / balans to'ldirishlar (Gram/TON, SeenSMS, AIVault, Boshqa)
 */
router.get('/admin/expenses', async (req, res) => {
  try {
    requireAdmin(req);
    const category = String(req.query.category || 'all');
    const period = String(req.query.period || 'all');

    const [pkgData, tonWallet, seenBal, aiBal] = await Promise.all([
      fragmentService.getAllPackages(false).catch(() => ({ tonRate: 0.94, usdToUzsRate: config.currency.usdToUzsRate })),
      fragmentService.getWalletInfo().catch(() => null),
      seenSmsApi.getBalance().catch(() => null),
      resellerApi.getBalance().catch(() => null)
    ]);

    const usdRate = Number(pkgData?.usdToUzsRate || config.currency.usdToUzsRate || 13000);
    const tonRateUsd = Number(pkgData?.tonRate || 0.94);

    const data = await repo.getAdminExpenses({ category, period, usdToUzsRate: usdRate });

    const tonBalNum = Number(tonWallet?.balanceTon || 0);
    const tonBalUzs = Math.round(tonBalNum * tonRateUsd * usdRate);

    const seenVal = Number(seenBal?.balance || 0);
    const seenCur = String(seenBal?.currency || 'UZS').toUpperCase();
    const seenBalUzs = seenCur === 'USD' ? Math.round(seenVal * usdRate) : Math.round(seenVal);

    const aiUsd = Number(aiBal?.balance ?? aiBal?.user?.balance ?? 0);
    const aiBalUzs = Math.round(aiUsd * usdRate);

    res.json({
      success: true,
      ...data,
      liveBalances: {
        usdToUzsRate: usdRate,
        tonRateUsd,
        fragment: { balanceTon: tonBalNum, balanceUzs: tonBalUzs },
        seensms: { balanceUzs: seenBalUzs },
        aivault: { balanceUsd: aiUsd, balanceUzs: aiBalUzs },
        totalRemainingUzs: tonBalUzs + seenBalUzs + aiBalUzs
      }
    });
  } catch (err) {
    console.error('[WebApp Admin Expenses List Error]:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/admin/expenses/provider/:provider', async (req, res) => {
  try {
    requireAdmin(req);
    const provider = String(req.params.provider || '').trim();
    const period = String(req.query.period || 'all');
    const pkgData = await fragmentService.getAllPackages(false).catch(() => ({ usdToUzsRate: config.currency.usdToUzsRate }));
    const usdRate = Number(pkgData?.usdToUzsRate || config.currency.usdToUzsRate || 13000);

    const detail = await repo.getAdminProviderTransactions({
      provider,
      period,
      usdToUzsRate: usdRate
    });
    res.json({ success: true, provider, period, ...detail });
  } catch (err) {
    console.error('[WebApp Admin Provider Detail Error]:', err);
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/expenses', async (req, res) => {
  try {
    const adminId = requireAdmin(req);
    const { category, amountUzs, note, spentAt } = req.body;
    const item = await repo.addAdminExpense({
      category,
      amountUzs,
      note,
      spentAt,
      createdBy: adminId
    });
    res.json({ success: true, item });
  } catch (err) {
    console.error('[WebApp Admin Expense Add Error]:', err);
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.delete('/admin/expenses/:id', async (req, res) => {
  try {
    requireAdmin(req);
    const deleted = await repo.deleteAdminExpense(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Yozuv topilmadi' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[WebApp Admin Expense Delete Error]:', err);
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/deposit/confirm', async (req, res) => {
  try {
    requireAdmin(req);
    const { txId } = req.body;
    const outcome = await repo.confirmDepositIdempotent(Number(txId), null, 'WebApp Admin tasdiqladi');
    if (!outcome.tx) {
      return res.status(404).json({ error: 'Tranzaksiya topilmadi' });
    }

    if (outcome.credited && req.bot) {
      const updatedUser = await repo.getUser(outcome.tx.user_id);
      try {
        await req.bot.telegram.sendMessage(
          outcome.tx.user_id,
          `✅ <b>Hisobingiz to'ldirildi!</b>\n\n` +
          `💰 Qo'shilgan summa: <b>+${catalogService.formatUzs(outcome.tx.amount_uzs)}</b>\n` +
          `💳 Joriy balansingiz: <b>${catalogService.formatUzs(updatedUser?.balance_uzs || 0)}</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    res.json({ success: true, tx: outcome.tx });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/deposit/reject', async (req, res) => {
  try {
    requireAdmin(req);
    const { txId, reason, notifyUser } = req.body;
    const shouldNotify = notifyUser !== false;
    const reasonText = String(reason || (shouldNotify ? 'Admin tomonidan rad etildi' : 'Dublikat / xabarsiz rad etildi')).trim();
    const result = await repo.rejectDepositIdempotent(Number(txId), reasonText);

    if (result.rejected && req.bot && shouldNotify) {
      const adminUname = config.adminUsername || 'senseyboy_admin';
      const safeReason = reasonText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      try {
        await req.bot.telegram.sendMessage(
          result.tx.user_id,
          `❌ <b>To'lov so'rovingiz rad etildi (#TX${result.tx.id})</b>\n\n` +
          `📝 <b>Sababi:</b> <i>${safeReason}</i>\n\n` +
          `💬 <i>Savol yoki e'tiroz bo'lsa, adminimiz bilan bog'lanishingiz mumkin: @${adminUname}</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    res.json({ success: true, tx: result.tx, notified: Boolean(result.rejected && req.bot && shouldNotify) });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/user/balance', async (req, res) => {
  try {
    requireAdmin(req);
    const { targetUserId, amountDelta } = req.body;
    const uid = Number(targetUserId);
    const delta = Math.round(Number(amountDelta));
    if (!uid || !Number.isFinite(delta) || delta === 0) {
      return res.status(400).json({ error: 'User ID va summa noto\'g\'ri' });
    }

    const existing = await repo.getUser(uid);
    if (!existing) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
    }

    const updated = await repo.adjustUserBalance(
      uid,
      delta,
      delta > 0 ? 'deposit' : 'withdraw',
      `Admin Dashboard orqali (${delta > 0 ? '+' : ''}${delta} so'm)`
    );

    if (req.bot) {
      try {
        await req.bot.telegram.sendMessage(
          uid,
          delta > 0
            ? `💰 <b>Hisobingizga +${catalogService.formatUzs(delta)} qo'shildi!</b>\n💳 Joriy balans: <b>${catalogService.formatUzs(updated.balance_uzs)}</b>`
            : `💳 <b>Hisobingizdan ${catalogService.formatUzs(Math.abs(delta))} yechildi.</b>\n💳 Joriy balans: <b>${catalogService.formatUzs(updated.balance_uzs)}</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    res.json({ success: true, user: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ============================================================================
// 🎡 OMAD BARABANI (100 000 SO'M SOVRIN AKSIYASI) API YO'NALISHLARI
// ============================================================================

// Omad barabani vaqtincha yopiq. Eski yutuqlar va admin tekshiruvi ochiq qoladi.
// Qayta yoqishda bu blokni va index.html dagi banner izohini olib tashlang.
router.post(['/wheel/submit-story', '/wheel/spin'], (_req, res) => {
  res.status(403).json({ error: 'Omad barabani vaqtincha yopiq.' });
});

router.get('/wheel/state', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) return res.status(400).json({ error: 'user_id talab qilinadi' });

    const state = await wheelService.getUserState(userId);
    res.json({ success: true, ...state });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/wheel/submit-story', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) return res.status(400).json({ error: 'user_id talab qilinadi' });

    const { storyUrl } = req.body;
    const submission = await wheelService.submitStory({
      userId,
      storyUrl,
      bot: req.bot
    });
    const state = await wheelService.getUserState(userId);
    res.json({ success: true, submission, ...state });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/wheel/spin', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) return res.status(400).json({ error: 'user_id talab qilinadi' });

    const wheelType = req.body?.wheelType === 'big' ? 'big' : 'regular';
    const adminTestMode = Boolean(req.body?.adminTestMode);
    const result = await wheelService.spinWheel({
      userId,
      wheelType,
      adminTestMode,
      bot: req.bot
    });
    const state = await wheelService.getUserState(userId);
    res.json({
      success: true,
      testMode: Boolean(result.testMode),
      spin: result.spin,
      prize: result.prize,
      prizeIndex: result.prizeIndex,
      ...state
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/wheel/claim-stars', async (req, res) => {
  try {
    const authUser = resolveWebAppUser(req, { requireVerified: true });
    const userId = authUser.userId || (authUser.isLocal ? config.adminId : 0);
    if (!userId) return res.status(400).json({ error: 'user_id talab qilinadi' });

    const { spinId, targetUsername } = req.body;
    const claimRes = await wheelService.claimStarsPrize({
      userId,
      spinId,
      targetUsername,
      bot: req.bot
    });
    const state = await wheelService.getUserState(userId);
    res.json({
      success: true,
      deliveredAuto: claimRes.deliveredAuto,
      message: claimRes.message,
      spin: claimRes.spin,
      ...state
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.get('/admin/wheel/overview', async (req, res) => {
  try {
    requireAdmin(req);
    const [data, igSetting] = await Promise.all([
      wheelService.getAdminOverview(),
      repo.getSetting('require_instagram_sub', 'true')
    ]);
    res.json({
      success: true,
      requireInstagramSub: igSetting !== 'false',
      ...data
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/settings/instagram-sub', async (req, res) => {
  try {
    requireAdmin(req);
    const enabled = Boolean(req.body?.enabled);
    await repo.setSetting('require_instagram_sub', enabled ? 'true' : 'false');
    res.json({ success: true, requireInstagramSub: enabled });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/wheel/story/approve', async (req, res) => {
  try {
    requireAdmin(req);
    const { submissionId } = req.body;
    const outcome = await wheelService.approveStorySubmission({ submissionId, bot: req.bot });
    res.json({ success: true, ...outcome });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/wheel/story/reject', async (req, res) => {
  try {
    requireAdmin(req);
    const { submissionId, reasonCode, notifyUser } = req.body;
    const outcome = await wheelService.rejectStorySubmission({
      submissionId,
      reasonCode,
      notifyUser: notifyUser !== false,
      bot: req.bot
    });
    res.json({ success: true, ...outcome });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/admin/wheel/prize/deliver', async (req, res) => {
  try {
    requireAdmin(req);
    const { spinId } = req.body;
    const outcome = await wheelService.markStarsPrizeDelivered({ spinId, bot: req.bot });
    res.json({ success: true, ...outcome });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

module.exports = router;
