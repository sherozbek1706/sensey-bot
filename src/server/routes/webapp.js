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
const { notifySalesChannel } = require('../../services/channelNotifier');
const keyboards = require('../../bot/keyboards');
const config = require('../../config');
const db = require('../../db');

// Telegram WebView keshlab qolmasligi uchun har doim yangi ma'lumot qaytarish
router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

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
router.get('/init', (req, res) => {
  try {
    const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname);
    const userId = Number(req.query.user_id) || (isLocal ? config.adminId : 0);
    if (!userId) {
      return res.status(400).json({ error: 'Telegram user_id aniqlanmadi. Ilovani Telegram bot orqali oching.' });
    }
    const username = req.query.username || '';
    const firstName = req.query.first_name || 'Foydalanuvchi';

    const user = repo.getOrCreateUser(userId, username, firstName);

    res.json({
      success: true,
      user: {
        telegramId: user.telegram_id,
        username: user.username,
        firstName: user.first_name || firstName,
        balanceUzs: user.balance_uzs,
        isAdmin: user.telegram_id === config.adminId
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
    res.status(500).json({ error: err.message });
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
router.get('/orders', (req, res) => {
  try {
    const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname);
    const userId = Number(req.query.user_id) || (isLocal ? config.adminId : 0);
    if (!userId) {
      return res.json({ success: true, aiOrders: [], smmOrders: [] });
    }
    let aiOrders = repo.getUserOrders(userId, 30);
    let smmOrders = repo.getUserSmmOrders(userId, 30);

    // Agar admin bo'lsa, do'kondagi barcha buyurtmalarni ham ko'ra olsin
    if (userId === config.adminId) {
      aiOrders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 30').all();
      smmOrders = db.prepare('SELECT * FROM smm_orders ORDER BY created_at DESC LIMIT 30').all();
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

    const user = repo.getOrCreateUser(telegramId, username || '', firstName || '');
    if (user.balance_uzs < product.retailPriceUzs) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${catalogService.formatUzs(product.retailPriceUzs)}, Mavjud: ${catalogService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    const orderCode = `ORD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Balansdan yechish
    repo.adjustUserBalance(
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
      repo.adjustUserBalance(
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

    repo.createOrderRecord({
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

    const updatedUser = repo.getUser(telegramId);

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
    const user = repo.getOrCreateUser(telegramId, username || '', firstName || '');

    if (user.balance_uzs < pricing.retailTotal) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${smmService.formatUzs(pricing.retailTotal)}, Mavjud: ${smmService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    const orderCode = `SMM-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Balansdan yechish
    repo.adjustUserBalance(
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
      repo.adjustUserBalance(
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

    repo.createSmmOrderRecord({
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

    const updatedUser = repo.getUser(telegramId);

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

    repo.getOrCreateUser(telegramId, username || '', firstName || '');

    const tx = repo.createPendingDeposit(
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
    const tx = repo.getTransaction(txId);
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
    const u = repo.getUser(tx.user_id);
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
      starsMultiplier: pkgData.starsMultiplier,
      premiumMultiplier: pkgData.premiumMultiplier,
      minCustomStars: pkgData.minCustomStars,
      maxCustomStars: pkgData.maxCustomStars,
      retailPerStarUzs: pkgData.retailPerStarUzs,
      wholesalePerStarUzs: pkgData.wholesalePerStarUzs,
      stars: pkgData.stars,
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
    const username = String(req.query.username || '').replace(/^@/, '').trim();
    const type = req.query.type === 'premium' ? 'premium' : 'stars';

    if (!username || username.length < 3) {
      return res.status(400).json({ found: false, error: 'Username kamida 3 ta belgidan iborat bo\'lishi kerak' });
    }

    const info = await fragmentService.checkTelegramUser(username, type);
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
    const cleanTarget = String(targetUsername || '').replace(/^@/, '').trim();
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
    const user = repo.getOrCreateUser(telegramId, username || '', firstName || '');

    if (user.balance_uzs < retailTotal) {
      return res.status(400).json({
        error: `Balansingiz yetarli emas! Kerak: ${smmService.formatUzs(retailTotal)}, Mavjud: ${smmService.formatUzs(user.balance_uzs)}`,
        code: 'INSUFFICIENT_BALANCE'
      });
    }

    const orderCode = `STR-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // 1. Foydalanuvchi balansidan yechish
    repo.adjustUserBalance(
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
      repo.adjustUserBalance(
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
      const clientErrMsg = isUserNotFound
        ? `Kiritilgan @${cleanTarget} foydalanuvchisi topilmadi. Mablag'ingiz hisobingizga to'liq qaytarildi.`
        : `Tizimda vaqtinchalik yuklama. Mablag'ingiz balansingizga to'liq qaytarildi, birozdan so'ng qayta urinib ko'ring.`;

      return res.status(502).json({
        error: clientErrMsg
      });
    }

    const fragmentOrderId = apiRes.id || apiRes.refCode || 0;

    // 3. Buyurtmani bazaga saqlash
    const savedOrder = repo.createSmmOrderRecord({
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
      db.prepare("UPDATE smm_orders SET status = 'Completed' WHERE order_code = ?").run(orderCode);
      if (typeof db.saveSnapshot === 'function') db.saveSnapshot();
    } catch (e) {}

    const updatedUser = repo.getUser(telegramId);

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
      newBalance: updatedUser.balance_uzs
    });
  } catch (err) {
    console.error('[WebApp Buy Stars Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
