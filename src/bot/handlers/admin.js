const { Markup } = require('telegraf');
const keyboards = require('../keyboards');
const repo = require('../../db/repository');
const resellerApi = require('../../services/resellerApi');
const seenSmsApi = require('../../services/seenSmsApi');
const fragmentService = require('../../services/fragmentService');
const smmService = require('../../services/smmService');
const catalogService = require('../../services/catalogService');
const { wheelService } = require('../../services/wheelService');
const config = require('../../config');
const db = require('../../db');

function registerAdminHandlers(bot) {
  // Admin menyusi
  bot.hears('👑 Admin Boshqaruv', async (ctx) => {
    if (ctx.from.id !== config.adminId) {
      return ctx.reply('Kechirasiz, siz admin emassiz.');
    }
    broadcastState.delete(ctx.from.id);

    const text = `👑 <b>Admin boshqaruv paneli:</b>\n\n` +
      `Quyidagi bo'limlardan birini tanlang yoki komandalardan foydalaning:\n` +
      `• <b>📢 Xabar yuborish (Broadcast)</b> — Barcha foydalanuvchilarga matn, rasm, video yuborish\n` +
      `• <code>/addbalance &lt;user_id&gt; &lt;summa&gt;</code> — Foydalanuvchiga balans qo'shish\n` +
      `• <code>/broadcast</code> — Ommaviy xabar yuborish rejimi`;

    await ctx.replyWithHTML(text, keyboards.adminMenu());
  });

  // Bot statistikasi
  bot.action('admin_stats', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery();

    try {
      const stats = await repo.getBotStats();
      const text = `📊 <b>SENSEY BOY umumiy statistikasi:</b>\n\n` +
        `👥 <b>Foydalanuvchilar:</b> ${stats.totalUsers} nafar\n\n` +
        `🤖 <b>AI & Raqamli obunalar:</b>\n` +
        `• Jami buyurtmalar: ${stats.totalOrders} ta\n` +
        `• Tushum: ${catalogService.formatUzs(stats.totalTurnoverUzs)}\n` +
        `• Reseller tannarxi: $${stats.totalCostUsd.toFixed(2)}\n\n` +
        `🚀 <b>SMM & Nakrutka:</b>\n` +
        `• Jami buyurtmalar: ${stats.smm?.totalOrders || 0} ta\n` +
        `• SMM aylanmasi: ${smmService.formatUzs(stats.smm?.turnoverUzs || 0)}\n` +
        `• SeenSMS tannarxi: ${smmService.formatUzs(stats.smm?.costUzs || 0)}\n` +
        `• 💰 <b>Sof foyda: +${smmService.formatUzs(stats.smm?.profitUzs || 0)}</b>\n\n` +
        `📅 <b>Bugungi AI xaridlar:</b> ${stats.todayOrders} ta (${catalogService.formatUzs(stats.todayTurnoverUzs)})`;

      await ctx.replyWithHTML(text);
    } catch (error) {
      console.error('[AdminStats] xatolik:', error);
      await ctx.reply('Statistikani olishda xatolik.');
    }
  });

  // Fragment.com & TON Hamyon holati va narxlar
  async function showFragmentAdminStatus(ctx) {
    if (ctx.from.id !== config.adminId) return;
    try {
      const [pkgData, wallet, session] = await Promise.all([
        fragmentService.getAllPackages(true),
        fragmentService.getWalletInfo(),
        fragmentService.ensureSession(false).catch(() => null)
      ]);

      const starsPct = Math.round((pkgData.starsMultiplier - 1) * 100);
      const premPct = Math.round((pkgData.premiumMultiplier - 1) * 100);
      const maxStarsAffordable = pkgData.tonRate > 0
        ? Math.max(0, Math.floor(((wallet.balanceTon - 0.015) * pkgData.tonRate) / 0.015))
        : 0;

      const sampleQuantities = [50, 100, 200, 500, 1000];
      const sampleStarsLines = sampleQuantities
        .map(q => {
          const p = pkgData.stars.find(s => s.quantity === q) || fragmentService.calculateStarsPackagePricing(q, pkgData.tonRate);
          return `• <b>${q} ⭐️:</b> ${smmService.formatUzs(p.retailPrice)} <i>(tannarx: ${smmService.formatUzs(p.wholesalePrice)}, foyda: +${smmService.formatUzs(p.profit)})</i>`;
        })
        .join('\n');

      const samplePremLines = (pkgData.premium || [])
        .map(p => {
          return `• <b>${p.months} oy:</b> ${smmService.formatUzs(p.retailPrice)} <i>(tannarx: ${smmService.formatUzs(p.wholesalePrice)}, foyda: +${smmService.formatUzs(p.profit)})</i>`;
        })
        .join('\n');

      const text =
        `⭐️ <b>Fragment.com & TON Hamyon holati:</b>\n\n` +
        `👤 <b>Fragment akkaunt:</b> ${session?.accountName ? `✅ ${session.accountName}` : '⚠️ Cookie tekshirilmagan'}\n` +
        `⚙️ <b>Ishlash rejimi:</b> <code>${config.fragment.mode.toUpperCase()}</code>\n` +
        `💎 <b>Fragment TON kursi:</b> <code>1 TON = $${pkgData.tonRate.toFixed(4)}</code>\n` +
        `💵 <b>USD kursi (.env):</b> <code>1 USD = ${smmService.formatUzs(pkgData.usdToUzsRate)}</code>\n\n` +
        `👛 <b>TON Hamyon (${wallet.walletVersion}):</b>\n` +
        `<code>${wallet.address || 'Kiritilmagan'}</code>\n` +
        `💰 <b>TON Balans:</b> <b>${wallet.balanceTon.toFixed(4)} TON</b> (~${maxStarsAffordable} ⭐️ ga yetadi)\n\n` +
        `📈 <b>Foyda sozlamalari (.env):</b>\n` +
        (config.fragment.starsSell50Uzs
          ? `• 50 ⭐️ sotuv: ${smmService.formatUzs(config.fragment.starsSell50Uzs)}\n`
          : `• Stars ustamasi: <code>${starsPct}%</code>\n`) +
        `• 50 ⭐️ tannarx: ${config.fragment.starsBuy50Uzs ? smmService.formatUzs(config.fragment.starsBuy50Uzs) : 'avtomatik'}\n` +
        `• Premium foyda: <code>+${premPct}%</code> (<code>PREMIUM_PROFIT_MULTIPLIER=${config.fragment.premiumProfitMultiplier}</code>)\n\n` +
        `⭐️ <b>Stars narxlari (Mijozga / Tannarx / Foyda):</b>\n${sampleStarsLines}\n\n` +
        `💎 <b>Premium narxlari:</b>\n${samplePremLines}`;

      await ctx.replyWithHTML(text);
    } catch (error) {
      console.error('[AdminFragmentStatus] xatolik:', error);
      await ctx.reply(`Fragment holatini tekshirishda xatolik: ${error.message}`);
    }
  }

  bot.action('admin_fragment_status', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery('Fragment.com tekshirilmoqda...');
    await showFragmentAdminStatus(ctx);
  });

  bot.command('fragment', showFragmentAdminStatus);

  // SeenSMS balansi
  bot.action('admin_seensms_balance', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery();

    try {
      const bal = await seenSmsApi.getBalance();
      const text = `🚀 <b>SeenSMS SMM Panel hisobi:</b>\n\n` +
        `💰 <b>Mavjud balans:</b> <b>${smmService.formatUzs(bal.balance)}</b>\n` +
        `💵 <b>Valyuta:</b> ${bal.currency}\n` +
        `📈 <b>SMM Foyda koeffitsienti:</b> <code>SEENSMS_PROFIT_MULTIPLIER=${config.seenSms.profitMultiplier}</code>\n\n` +
        `<i>Agar balans kamayib qolsa, seensms.uz orqali hisobingizni to'ldirib qo'yishingiz mumkin.</i>`;

      await ctx.replyWithHTML(text);
    } catch (error) {
      console.error('[AdminSeenSms] xatolik:', error);
      await ctx.reply(`SeenSMS hisobini tekshirishda xatolik: ${error.message}`);
    }
  });

  // Reseller balansi
  bot.action('admin_reseller_balance', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery();

    try {
      const me = await resellerApi.getBalance();
      const stats = await resellerApi.getStats();

      const text = `🌐 <b>AIVault Hub Reseller hisobi:</b>\n\n` +
        `💰 <b>Hozirgi hisob:</b> $${me.balance.toFixed(2)} USD\n` +
        `🆔 <b>Reseller Chat ID:</b> <code>${me.chat_id}</code>\n\n` +
        `📊 <b>Reseller API xarajatlari:</b>\n` +
        `• Bugun: $${stats.spending?.today || 0} (${stats.orders?.today || 0} ta buyurtma)\n` +
        `• 7 kun: $${stats.spending?.['7d'] || 0} (${stats.orders?.['7d'] || 0} ta buyurtma)\n` +
        `• Jami davr: $${stats.spending?.all_time || 0} (${stats.orders?.all_time || 0} ta buyurtma)`;

      await ctx.replyWithHTML(text);
    } catch (error) {
      console.error('[AdminReseller] xatolik:', error);
      await ctx.reply(`Reseller hisobini tekshirishda xatolik: ${error.message}`);
    }
  });

  // Omborni yangilash
  bot.action('admin_refresh_stock', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery('Ombor yangilanmoqda...');

    try {
      const products = await catalogService.getCatalog(true);
      await ctx.reply(`✅ Ombor yangilandi! Jami ${products.length} ta mahsulot mavjud.`);
    } catch (error) {
      await ctx.reply(`Xatolik: ${error.message}`);
    }
  });

  // Baza zaxira nusxasini (Backup) Telegramga yuborish
  async function sendDatabaseBackup(ctx) {
    if (ctx.from.id !== config.adminId) return;
    try {
      const [uRes, oRes, sRes, tRes] = await Promise.all([
        db.query('SELECT * FROM users ORDER BY created_at DESC'),
        db.query('SELECT * FROM orders ORDER BY id DESC'),
        db.query('SELECT * FROM smm_orders ORDER BY id DESC'),
        db.query('SELECT * FROM transactions ORDER BY id DESC')
      ]);
      const snap = {
        exportedAt: new Date().toISOString(),
        users: uRes.rows,
        orders: oRes.rows,
        smm_orders: sRes.rows,
        transactions: tRes.rows
      };
      const buf = Buffer.from(JSON.stringify(snap, null, 2), 'utf8');
      const fileName = `sensey_backup_${new Date().toISOString().slice(0, 10)}.json`;
      await ctx.replyWithDocument(
        { source: buf, filename: fileName },
        {
          caption: `💾 <b>Ma'lumotlar bazasi to'liq zaxira nusxasi (Backup)</b>\n\n` +
            `👥 Foydalanuvchilar: ${snap.users.length} ta\n` +
            `🤖 AI Buyurtmalar: ${snap.orders.length} ta\n` +
            `🚀 SMM Buyurtmalar: ${snap.smm_orders.length} ta\n` +
            `💳 Tranzaksiyalar: ${snap.transactions.length} ta`,
          parse_mode: 'HTML'
        }
      );
    } catch (err) {
      await ctx.reply(`Backup xatolik: ${err.message}`);
    }
  }

  bot.action('admin_backup_db', async (ctx) => {
    await ctx.answerCbQuery('Backup tayyorlanmoqda...');
    await sendDatabaseBackup(ctx);
  });

  bot.command('backup', sendDatabaseBackup);

  // Admin: Depozitni tasdiqlash
  bot.action(/^admin_confirm_tx_([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const txId = Number(ctx.match[1]);

    try {
      const tx = await repo.getTransaction(txId);
      if (!tx || tx.status !== 'pending') {
        return ctx.answerCbQuery('Ushbu tranzaksiya allaqachon ko\'rib chiqilgan.', { show_alert: true });
      }

      const updatedTx = await repo.confirmDeposit(txId);
      const user = await repo.getUser(updatedTx.user_id);

      await ctx.answerCbQuery('To\'lov muvaffaqiyatli tasdiqlandi!');

      // Admin xabarini yangilash
      const newCaption = `${ctx.callbackQuery.message.caption || ''}\n\n` +
        `✅ <b>TASDIQLANDI:</b> Foydalanuvchi hisobiga +${catalogService.formatUzs(updatedTx.amount_uzs)} qo'shildi.`;

      try {
        await ctx.editMessageCaption(newCaption, { parse_mode: 'HTML' });
      } catch (e) {
        await ctx.reply(`✅ #TX${txId} to'lovi tasdiqlandi! (+${catalogService.formatUzs(updatedTx.amount_uzs)})`);
      }

      // Foydalanuvchiga xabar yuborish
      try {
        await bot.telegram.sendMessage(
          updatedTx.user_id,
          `🎉 <b>To'lovingiz muvaffaqiyatli tasdiqlandi! (#TX${txId})</b>\n\n` +
          `💰 <b>Qo'shilgan summa:</b> <b>+${catalogService.formatUzs(updatedTx.amount_uzs)}</b>\n` +
          `💳 <b>Joriy balansingiz:</b> <b>${catalogService.formatUzs(user.balance_uzs)}</b>\n\n` +
          `<i>Xaridlar uchun «🚀 SMM & Nakrutka» yoki «🛍 AI & Raqamli Obunalar» bo'limlariga o'tishingiz mumkin!</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}

    } catch (error) {
      console.error('[AdminConfirmTx] xatolik:', error);
      await ctx.reply(`Xatolik: ${error.message}`);
    }
  });

  // Admin: Baraban Instagram story so'rovini tasdiqlash (+2 chipta)
  bot.action(/^wheel_story_approve_([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const subId = Number(ctx.match[1]);
    try {
      const res = await wheelService.approveStorySubmission({ submissionId: subId, bot });
      if (!res.approved) {
        return ctx.answerCbQuery('Bu story so\'rovi allaqachon ko\'rib chiqilgan.', { show_alert: true });
      }
      await ctx.answerCbQuery(`Tasdiqlandi! +${config.wheel.ticketsPerStory} chipta berildi.`);
      const origText = ctx.callbackQuery.message?.text || '';
      try {
        await ctx.editMessageText(
          `${origText}\n\n✅ <b>TASDIQLANDI (+${config.wheel.ticketsPerStory} ta chipta berildi)</b>`,
          { parse_mode: 'HTML', disable_web_page_preview: true }
        );
      } catch (e) {}
    } catch (error) {
      await ctx.answerCbQuery(`Xatolik: ${error.message}`, { show_alert: true });
    }
  });

  // Admin: Baraban Instagram story so'rovini rad etish (xabar bilan yoki xabarsiz)
  bot.action(/^wheel_story_reject_((?:silent|post|check)_)?([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const isSilent = ctx.match[1] === 'silent_';
    const subId = Number(ctx.match[2]);
    try {
      const res = await wheelService.rejectStorySubmission({
        submissionId: subId,
        reasonCode: ctx.match[1] === 'post_' ? 'post' : 'check',
        notifyUser: !isSilent,
        bot
      });
      if (!res.rejected) {
        return ctx.answerCbQuery('Bu story so\'rovi allaqachon ko\'rib chiqilgan.', { show_alert: true });
      }
      await ctx.answerCbQuery(isSilent ? 'Xabarsiz rad etildi.' : res.notified ? 'Rad etildi va xabar yuborildi.' : 'Rad etildi, ammo xabar yetkazilmadi.');
      const origText = ctx.callbackQuery.message?.text || '';
      try {
        await ctx.editMessageText(
          `${origText}\n\n❌ <b>RAD ETILDI</b> — ${res.sub.admin_note}`,
          { parse_mode: 'HTML', disable_web_page_preview: true }
        );
      } catch (e) {}
    } catch (error) {
      await ctx.answerCbQuery(`Xatolik: ${error.message}`, { show_alert: true });
    }
  });

  // Admin: Qo'lda yuboriladigan Baraban Stars sovrinini "Yuborildi" deb belgilash
  bot.action(/^wheel_prize_delivered_([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const spinId = Number(ctx.match[1]);
    try {
      const res = await wheelService.markStarsPrizeDelivered({ spinId, bot });
      if (!res.updated) {
        return ctx.answerCbQuery('Bu sovrin allaqachon yetkazilgan.', { show_alert: true });
      }
      await ctx.answerCbQuery('Stars yetkazildi deb belgilandi!');
      const origText = ctx.callbackQuery.message?.text || '';
      try {
        await ctx.editMessageText(
          `${origText}\n\n✅ <b>YETKAZILDI (Foydalanuvchiga xabar yuborildi)</b>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    } catch (error) {
      await ctx.answerCbQuery(`Xatolik: ${error.message}`, { show_alert: true });
    }
  });

  // Admin: Rad etish sababini tanlash menyusi
  bot.action(/^admin_reject_menu_([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const txId = Number(ctx.match[1]);
    await ctx.answerCbQuery();

    const kb = keyboards.adminRejectReasons(txId);
    try {
      await ctx.editMessageReplyMarkup(kb.reply_markup);
    } catch (e) {}
  });

  // Admin: Rad etishni bekor qilish (orqaga qaytish)
  bot.action(/^admin_rej_cancel_([0-9]+)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const txId = Number(ctx.match[1]);
    await ctx.answerCbQuery();

    const kb = keyboards.adminDepositAction(txId);
    try {
      await ctx.editMessageReplyMarkup(kb.reply_markup);
    } catch (e) {}
  });

  // Admin: Sabab bilan rad etish (yoki xabarsiz rad etish)
  bot.action(/^admin_rej_([0-9]+)_(fake|notreceived|wrongamount|silent)$/, async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const txId = Number(ctx.match[1]);
    const reasonKey = ctx.match[2];
    const isSilent = reasonKey === 'silent';

    const reasons = {
      fake: {
        title: 'Chek soxta / ishonchsiz deb topildi',
        userMsg: 'Siz yuborgan to\'lov chekiga ishonch bildirilmadi yoki chek soxta deb topildi. Iltimos, haqiqiy to\'lov chekini qaytadan yuboring.'
      },
      notreceived: {
        title: 'Mablag\' hisobimizga kelib tushmadi',
        userMsg: 'Mablag\' bank hisobimizga kelib tushmadi. Iltimos, bankingizdan pul yechilganini tekshirib, to\'g\'ri chekni qaytadan yuboring.'
      },
      wrongamount: {
        title: 'Kiritilgan summa to\'langan summaga mos emas',
        userMsg: 'To\'langan summa botda so\'ralgan summa bilan mos kelmadi. Iltimos, to\'g\'ri summani ko\'rsatib qaytadan urinib ko\'ring.'
      },
      silent: {
        title: 'Dublikat / xabarsiz rad etildi',
        userMsg: ''
      }
    };

    const reason = reasons[reasonKey] || {
      title: 'To\'lov tasdiqlanmadi',
      userMsg: 'To\'lov chekida xatolik aniqlandi. Iltimos, qaytadan urinib ko\'ring yoki adminga murojaat qiling.'
    };

    try {
      const tx = await repo.getTransaction(txId);
      if (!tx || tx.status !== 'pending') {
        return ctx.answerCbQuery('Ushbu tranzaksiya allaqachon ko\'rib chiqilgan.', { show_alert: true });
      }

      await repo.rejectDeposit(txId, reason.title);
      await ctx.answerCbQuery(isSilent ? 'To\'lov xabarsiz rad etildi.' : 'To\'lov rad etildi.');

      // Admin xabarini yangilash
      const statusLabel = isSilent ? '❌ <b>RAD ETILDI (xabarsiz):</b>' : '❌ <b>RAD ETILDI:</b>';
      const newCaption = `${ctx.callbackQuery.message.caption || ''}\n\n` +
        `${statusLabel} ${reason.title}`;

      try {
        await ctx.editMessageCaption(newCaption, { parse_mode: 'HTML' });
      } catch (e) {
        await ctx.reply(`❌ #TX${txId} to'lovi rad etildi${isSilent ? ' (xabarsiz)' : ''}. Sababi: ${reason.title}`);
      }

      // Foydalanuvchiga xabar yuborish (faqat xabarsiz rejim bo'lmasa)
      if (!isSilent) {
        const adminUname = config.adminUsername || 'senseyboy_admin';
        try {
          await bot.telegram.sendMessage(
            tx.user_id,
            `❌ <b>Kechirasiz, siz yuborgan to'lov cheki (#TX${txId}) rad etildi.</b>\n\n` +
            `📌 <b>Sababi:</b> <i>${reason.userMsg}</i>\n\n` +
            `💬 <i>Savol yoki e'tiroz bo'lsa, adminimiz bilan bog'lanishingiz mumkin: @${adminUname}</i>`,
            { parse_mode: 'HTML' }
          );
        } catch (e) {}
      }

    } catch (error) {
      console.error('[AdminRejectTx] xatolik:', error);
      await ctx.reply(`Xatolik: ${error.message}`);
    }
  });

  // Balans qo'shish komandasi: /addbalance <id> <summa>
  bot.command('addbalance', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;

    const parts = ctx.message.text.split(' ');
    if (parts.length < 3) {
      return ctx.reply('Noto\'g\'ri format. Namunaviy foydalanish:\n/addbalance 1118457274 50000');
    }

    const targetUserId = Number(parts[1]);
    const amount = Number(parts[2]);

    if (!targetUserId || isNaN(amount)) {
      return ctx.reply('ID yoki summa noto\'g\'ri kiritildi.');
    }

    try {
      const updatedUser = await repo.adjustUserBalance(
        targetUserId,
        amount,
        'admin_adjustment',
        'internal',
        `Admin tomonidan qo'shildi (${ctx.from.id})`
      );

      await ctx.reply(
        `✅ Foydalanuvchiga balans qo'shildi!\n\n` +
        `ID: <code>${targetUserId}</code>\n` +
        `Qo'shilgan summa: ${catalogService.formatUzs(amount)}\n` +
        `Yangi balansi: <b>${catalogService.formatUzs(updatedUser.balance_uzs)}</b>`,
        { parse_mode: 'HTML' }
      );

      // Foydalanuvchiga xabar
      try {
        await bot.telegram.sendMessage(
          targetUserId,
          `💳 <b>Hisobingiz to'ldirildi!</b>\n\n` +
          `Qo'shilgan summa: <b>+${catalogService.formatUzs(amount)}</b>\n` +
          `Joriy balansingiz: <b>${catalogService.formatUzs(updatedUser.balance_uzs)}</b>\n\n` +
          `<i>Xaridlar uchun «🛍 Katalog & Obunalar» bo'limiga o'tishingiz mumkin.</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    } catch (error) {
      await ctx.reply(`Xatolik: ${error.message}`);
    }
  });

  // =========================================================
  // Ommaviy xabar yuborish (Interactive Telegram Broadcast)
  // =========================================================
  const broadcastState = new Map();
  let isBroadcastRunning = false;

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function hasWebAppButtonUrl() {
    return Boolean(config.webappUrl && config.webappUrl.startsWith('https://'));
  }

  function getBroadcastReplyMarkup(includeShopBtn) {
    if (!includeShopBtn || !hasWebAppButtonUrl()) return undefined;
    return {
      inline_keyboard: [
        [{ text: '⭐️ Do\'konni ochish', web_app: { url: config.webappUrl } }]
      ]
    };
  }

  function getBroadcastChannelReplyMarkup(includeShopBtn) {
    if (!includeShopBtn) return undefined;
    const directShopUrl = (process.env.MINIAPP_DIRECT_URL || 'https://t.me/senseyboybot?startapp').trim();
    if (!directShopUrl || !directShopUrl.startsWith('https://')) return undefined;
    return {
      inline_keyboard: [
        [{ text: '⭐️ Do\'konni ochish', url: directShopUrl }]
      ]
    };
  }

  function buildBroadcastConfirmKeyboard(draft) {
    const canAttachBtn = hasWebAppButtonUrl();
    const rows = [];
    if (canAttachBtn) {
      rows.push([
        Markup.button.callback(
          `🛍 Do'kon tugmasi: ${draft.includeShopBtn ? '✅ Yoqilgan' : '❌ O\'chirilgan'}`,
          'admin_broadcast_toggle_btn'
        )
      ]);
    }
    if (config.salesChannelId) {
      rows.push([
        Markup.button.callback(
          `📢 Kanalga (${config.salesChannelId}): ${draft.includeChannel ? '✅ Yoqilgan' : '❌ O\'chirilgan'}`,
          'admin_broadcast_toggle_channel'
        )
      ]);
    }
    rows.push([Markup.button.callback('✅ Tasdiqlash va yuborish', 'admin_broadcast_confirm')]);
    rows.push([
      Markup.button.callback('🔄 Boshqa xabar kiritish', 'admin_broadcast_start'),
      Markup.button.callback('❌ Bekor qilish', 'admin_broadcast_cancel')
    ]);
    return Markup.inlineKeyboard(rows);
  }

  async function sendBroadcastPreview(ctx, draft) {
    const userIds = await repo.getAllUserIds();
    const replyMarkup = getBroadcastReplyMarkup(draft.includeShopBtn);

    await ctx.reply('👁 <b>Xabar ko‘rinishi (Preview):</b>', { parse_mode: 'HTML' });

    if (draft.mode === 'copy') {
      await bot.telegram.copyMessage(ctx.chat.id, draft.chatId, draft.messageId, {
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
      });
    } else {
      await ctx.reply(draft.text, {
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
      });
    }

    const channelLine = config.salesChannelId
      ? `\n📢 Kanal (${config.salesChannelId}): <b>${draft.includeChannel ? '✅ Yuboriladi' : '❌ Yuborilmaydi'}</b>`
      : '';

    await ctx.replyWithHTML(
      `📢 <b>Yuborishga tayyormisiz?</b>\n\n` +
      `👥 Qabul qiluvchilar: <b>${userIds.length} ta</b> foydalanuvchi` +
      channelLine,
      buildBroadcastConfirmKeyboard(draft)
    );
  }

  async function enterBroadcastWaitMode(ctx) {
    if (isBroadcastRunning) {
      return ctx.reply('⏳ Hozir oldingi broadcast yuborilmoqda. Tugashini kuting.');
    }
    broadcastState.set(ctx.from.id, {
      step: 'awaiting_message',
      includeShopBtn: hasWebAppButtonUrl(),
      includeChannel: Boolean(config.salesChannelId)
    });
    await ctx.replyWithHTML(
      `📢 <b>Barcha foydalanuvchilarga xabar yuborish</b>\n\n` +
      `Endi menga yuboriladigan xabarni tashlang:\n` +
      `• Matn (oddiy yoki formatlangan)\n` +
      `• Rasm, video, GIF (izohi bilan)\n` +
      `• Ovozli xabar, hujjat yoki stiker\n\n` +
      `<i>Yuborishdan oldin xabar ko‘rinishini (Preview) ko‘rsataman va tasdiq so‘rayman.</i>`,
      Markup.inlineKeyboard([
        [Markup.button.callback('❌ Bekor qilish', 'admin_broadcast_cancel')]
      ])
    );
  }

  bot.action('admin_broadcast_start', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    await ctx.answerCbQuery();
    await enterBroadcastWaitMode(ctx);
  });

  bot.action('admin_broadcast_cancel', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    broadcastState.delete(ctx.from.id);
    await ctx.answerCbQuery('Bekor qilindi');
    await ctx.editMessageText('❌ Xabar yuborish (Broadcast) bekor qilindi.').catch(async () => {
      await ctx.reply('❌ Xabar yuborish bekor qilindi.');
    });
  });

  bot.action('admin_broadcast_toggle_btn', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const draft = broadcastState.get(ctx.from.id);
    if (!draft || draft.step !== 'confirm') {
      return ctx.answerCbQuery('Avval xabarni yuboring', { show_alert: true });
    }
    draft.includeShopBtn = !draft.includeShopBtn;
    broadcastState.set(ctx.from.id, draft);
    await ctx.answerCbQuery(draft.includeShopBtn ? 'Do\'kon tugmasi yoqildi' : 'Tugma o\'chirildi');
    await ctx.editMessageReplyMarkup(buildBroadcastConfirmKeyboard(draft).reply_markup).catch(() => {});
  });

  bot.action('admin_broadcast_toggle_channel', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const draft = broadcastState.get(ctx.from.id);
    if (!draft || draft.step !== 'confirm') {
      return ctx.answerCbQuery('Avval xabarni yuboring', { show_alert: true });
    }
    draft.includeChannel = !draft.includeChannel;
    broadcastState.set(ctx.from.id, draft);
    await ctx.answerCbQuery(draft.includeChannel ? 'Kanalga yuborish yoqildi' : 'Kanalga yuborish o\'chirildi');
    await ctx.editMessageReplyMarkup(buildBroadcastConfirmKeyboard(draft).reply_markup).catch(() => {});
  });

  bot.action('admin_broadcast_confirm', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;
    const draft = broadcastState.get(ctx.from.id);
    if (!draft || draft.step !== 'confirm') {
      return ctx.answerCbQuery('Yuboriladigan xabar topilmadi', { show_alert: true });
    }
    if (isBroadcastRunning) {
      return ctx.answerCbQuery('⏳ Broadcast allaqachon ketmoqda', { show_alert: true });
    }

    isBroadcastRunning = true;
    broadcastState.delete(ctx.from.id);
    await ctx.answerCbQuery('🚀 Yuborish boshlandi!');

    const startTime = Date.now();
    try {
      const userIds = await repo.getAllUserIds();
      const total = userIds.length;
      const replyMarkup = getBroadcastReplyMarkup(draft.includeShopBtn);

      const statusMsg = await ctx.editMessageText(
        `📤 <b>Xabar yuborilmoqda...</b>\n👥 Jami: <b>${total}</b> ta foydalanuvchi`,
        { parse_mode: 'HTML' }
      ).catch(async () => ctx.replyWithHTML(`📤 <b>Xabar yuborilmoqda...</b>\n👥 Jami: <b>${total}</b> ta`));

      let sentCount = 0;
      let blockedCount = 0;
      let errorCount = 0;

      for (let i = 0; i < total; i++) {
        const uid = userIds[i];
        const sendOne = async () => {
          if (draft.mode === 'copy') {
            return bot.telegram.copyMessage(uid, draft.chatId, draft.messageId, {
              ...(replyMarkup ? { reply_markup: replyMarkup } : {})
            });
          }
          return bot.telegram.sendMessage(uid, draft.text, {
            parse_mode: 'HTML',
            ...(replyMarkup ? { reply_markup: replyMarkup } : {})
          });
        };

        try {
          await sendOne();
          sentCount++;
        } catch (err) {
          const code = err?.response?.error_code;
          const retryAfter = err?.response?.parameters?.retry_after;
          if (code === 429 && retryAfter) {
            await sleep((Number(retryAfter) + 1) * 1000);
            try {
              await sendOne();
              sentCount++;
            } catch (retryErr) {
              if (retryErr?.response?.error_code === 403) blockedCount++;
              else errorCount++;
            }
          } else if (code === 403 || /blocked|deactivated|chat not found/i.test(err?.message || '')) {
            blockedCount++;
          } else {
            errorCount++;
          }
        }

        if ((i + 1) % 25 === 0 && i + 1 < total && statusMsg?.message_id) {
          await bot.telegram.editMessageText(
            ctx.chat.id,
            statusMsg.message_id,
            null,
            `📤 <b>Yuborilmoqda:</b> ${i + 1} / ${total}\n✅ Yetkazildi: ${sentCount} • 🚫 Bloklagan: ${blockedCount}`,
            { parse_mode: 'HTML' }
          ).catch(() => {});
        }

        await sleep(42);
      }

      // Agar kanalga yuborish belgilangan bo'lsa, sotuvlar kanaliga ham yuborish
      let channelReportLine = '';
      if (draft.includeChannel && config.salesChannelId) {
        try {
          const channelMarkup = getBroadcastChannelReplyMarkup(draft.includeShopBtn);
          if (draft.mode === 'copy') {
            await bot.telegram.copyMessage(config.salesChannelId, draft.chatId, draft.messageId, {
              ...(channelMarkup ? { reply_markup: channelMarkup } : {})
            });
          } else {
            await bot.telegram.sendMessage(config.salesChannelId, draft.text, {
              parse_mode: 'HTML',
              ...(channelMarkup ? { reply_markup: channelMarkup } : {})
            });
          }
          channelReportLine = `\n📢 <b>Kanal (${config.salesChannelId}):</b> ✅ Yuborildi`;
        } catch (chErr) {
          channelReportLine = `\n📢 <b>Kanal (${config.salesChannelId}):</b> ❌ Xato (${chErr.message})`;
        }
      }

      const elapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      const reportText =
        `✅ <b>Ommaviy xabar yuborish yakunlandi!</b>\n\n` +
        `👥 <b>Jami foydalanuvchi:</b> ${total} ta\n` +
        `📨 <b>Muvaffaqiyatli yetkazildi:</b> ${sentCount} ta\n` +
        `🚫 <b>Botni bloklagan / o'chirilgan:</b> ${blockedCount} ta\n` +
        (errorCount > 0 ? `⚠️ <b>Boshqa xatolar:</b> ${errorCount} ta\n` : '') +
        `⏱ <b>Sarflangan vaqt:</b> ${elapsedSec} soniya` +
        channelReportLine;

      if (statusMsg?.message_id) {
        await bot.telegram.editMessageText(ctx.chat.id, statusMsg.message_id, null, reportText, { parse_mode: 'HTML' })
          .catch(() => ctx.replyWithHTML(reportText));
      } else {
        await ctx.replyWithHTML(reportText);
      }
    } finally {
      isBroadcastRunning = false;
    }
  });

  bot.command('broadcast', async (ctx) => {
    if (ctx.from.id !== config.adminId) return;

    const messageText = String(ctx.message?.text || '').replace(/^\/broadcast(@\w+)?/i, '').trim();
    if (!messageText) {
      return enterBroadcastWaitMode(ctx);
    }

    const draft = {
      step: 'confirm',
      mode: 'text',
      text: messageText,
      includeShopBtn: hasWebAppButtonUrl(),
      includeChannel: Boolean(config.salesChannelId)
    };
    broadcastState.set(ctx.from.id, draft);
    await sendBroadcastPreview(ctx, draft);
  });

  // Admin broadcast kutilayotgan xabarni ushlab olish (matn, rasm, video, stiker...)
  bot.command('cancel', async (ctx) => {
    if (ctx.from?.id !== config.adminId) return;
    if (broadcastState.has(ctx.from.id)) {
      broadcastState.delete(ctx.from.id);
      return ctx.reply('❌ Xabar yuborish (Broadcast) bekor qilindi.');
    }
  });

  bot.on('message', async (ctx, next) => {
    if (ctx.chat?.type !== 'private' || ctx.from?.id !== config.adminId) {
      return next();
    }
    const state = broadcastState.get(ctx.from.id);
    if (!state || state.step !== 'awaiting_message') {
      return next();
    }

    const txt = ctx.message?.text || '';
    if (txt === '👑 Admin Boshqaruv' || txt.startsWith('/')) {
      broadcastState.delete(ctx.from.id);
      return next();
    }

    const draft = {
      step: 'confirm',
      mode: 'copy',
      chatId: ctx.chat.id,
      messageId: ctx.message.message_id,
      includeShopBtn: Boolean(state.includeShopBtn),
      includeChannel: state.includeChannel !== undefined ? Boolean(state.includeChannel) : Boolean(config.salesChannelId)
    };
    broadcastState.set(ctx.from.id, draft);
    await sendBroadcastPreview(ctx, draft);
  });
}

module.exports = registerAdminHandlers;
