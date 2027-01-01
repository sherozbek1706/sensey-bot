const config = require('../config');
const db = require('../db');
const repo = require('../db/repository');
const catalogService = require('./catalogService');
const smmService = require('./smmService');

/**
 * Xaridor ismini qisman yashirish ("Sherozbek" -> "She****")
 */
function maskName(name) {
  if (!name) return 'Mijoz';
  const clean = String(name).trim();
  const chars = Array.from(clean);
  if (chars.length <= 2) return chars[0] + '****';
  if (chars.length === 3) return chars.slice(0, 2).join('') + '****';
  return chars.slice(0, 3).join('') + '****';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatItemLine(order) {
  const safeName = escapeHtml(order.serviceName);
  if (order.type === 'stars') {
    if (String(order.serviceName || '').toLowerCase().includes('premium')) {
      return `💎 <b>${safeName}</b>`;
    }
    if (Number(order.quantity) > 1) {
      return `⭐️ <b>${Number(order.quantity).toLocaleString()} ta Telegram Stars</b>`;
    }
    return `⭐️ <b>${safeName}</b>`;
  }
  if (order.type === 'smm') {
    return `🚀 <b>${Number(order.quantity).toLocaleString()} ta — ${safeName}</b>`;
  }
  if (order.type === 'gift') {
    return `🎁 <b>${safeName}</b>`;
  }
  return `🤖 <b>${safeName}</b>`;
}

/**
 * Sotuvlar kanaliga har bir xarid haqida bildirishnoma yuborish
 */
async function notifySalesChannel(bot, order) {
  if (!config.salesChannelId) {
    console.warn('[SalesChannelNotifier] SALES_CHANNEL_ID .env da kiritilmagan!');
    return;
  }
  if (!bot) {
    console.warn('[SalesChannelNotifier] bot instance mavjud emas!');
    return;
  }

  try {
    const todayCount = await repo.getTodayTotalOrdersCount().catch(() => 1);
    const orderNum = todayCount > 0 ? todayCount : 1;
    const maskedUser = escapeHtml(maskName(order.customerName));
    const itemLine = formatItemLine(order);
    const priceStr = smmService.formatUzs(order.totalUzs || 0);

    const text =
      `🔥 <b>Yangi buyurtma</b> — <i>bugungi ${orderNum}-buyurtma</i>\n\n` +
      `${itemLine}\n` +
      `💰 <b>${priceStr}</b>\n` +
      `👤 <b>Xaridor:</b> ${maskedUser}`;

    const directShopUrl = (process.env.MINIAPP_DIRECT_URL || 'https://t.me/senseyboybot?startapp').trim();

    await bot.telegram.sendMessage(config.salesChannelId, text, {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[
          { text: '🛍 Do\'kon', url: directShopUrl }
        ]]
      }
    });
  } catch (err) {
    console.warn(`[SalesChannelNotifier] Xabar yuborishda xatolik (${config.salesChannelId}):`, err.message);
  }
}

/**
 * Yangi foydalanuvchi qo'shilganda adminga Telegram orqali xabar berish
 */
async function notifyAdminNewUser(bot, user) {
  if (!bot || !config.adminId || !user || Number(user.telegram_id) === Number(config.adminId)) return;
  try {
    const safeName = escapeHtml(user.first_name || 'Mijoz');
    const uname = user.username ? `@${escapeHtml(user.username)}` : 'yo\'q';

    let referrerId = Number(user.referred_by || 0);
    if (!referrerId) {
      const refRow = await db.query(
        'SELECT referrer_id FROM referrals WHERE referred_id = $1 LIMIT 1',
        [Number(user.telegram_id)]
      );
      referrerId = Number(refRow.rows[0]?.referrer_id || 0);
    }

    let sourceLine = user.joined_via_quiz
      ? '🐧 <b>Manba:</b> «Meni taniysanmi?» testi'
      : '🚶 <b>Manba:</b> O\'zi qo\'shilgan (taklifsiz)';
    if (referrerId) {
      const refUserRes = await db.query(
        'SELECT telegram_id, username, first_name FROM users WHERE telegram_id = $1',
        [referrerId]
      );
      const refUser = refUserRes.rows[0];
      const refName = escapeHtml(refUser?.first_name || 'Mijoz');
      const refUname = refUser?.username ? ` (@${escapeHtml(refUser.username)})` : '';
      if (!user.joined_via_quiz) sourceLine = '🎁 <b>Manba:</b> Taklif orqali';
      sourceLine += `\n👥 <b>Taklif qilgan:</b> ${refName}${refUname} [<code>${referrerId}</code>]`;
    }

    await bot.telegram.sendMessage(
      config.adminId,
      `🆕 <b>Yangi foydalanuvchi qo'shildi!</b>\n\n` +
      `👤 <b>Ism:</b> ${safeName}\n` +
      `🔗 <b>Username:</b> ${uname}\n` +
      `🆔 <b>ID:</b> <code>${user.telegram_id}</code>\n` +
      `${sourceLine}`,
      { parse_mode: 'HTML' }
    );
  } catch (err) {
    console.warn('[AdminNewUserNotifier] Xatolik:', err.message);
  }
}

module.exports = { notifySalesChannel, notifyAdminNewUser };
