const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const fragmentService = require('./fragmentService');
const keyboards = require('../bot/keyboards');

/**
 * Oddiy baraban sovrinlari (14 ta sektor, jami vazn = 10 000).
 * Katta sovrinlar (10k–20k so'm / 50–100 Stars) juda kam tushadi.
 * Eslatma: Stars sovrinlarining so'mdagi qiymati foydalanuvchiga KO'RSATILMAYDI.
 */
const REGULAR_PRIZES = [
  { key: 'uzs_20000', label: "20 000 so'm", shortLabel: "20 000", type: 'money', amountUzs: 20000, starsQty: 0, weight: 3, color: '#b45309', tier: 'legendary' },
  { key: 'uzs_300', label: "300 so'm", shortLabel: "300", type: 'money', amountUzs: 300, starsQty: 0, weight: 4550, color: '#18181b', tier: 'common' },
  { key: 'stars_5', label: '5 ⭐️', shortLabel: '5 ⭐️', type: 'stars', amountUzs: 1000, starsQty: 5, weight: 750, color: '#27272a', tier: 'uncommon' },
  { key: 'uzs_500', label: "500 so'm", shortLabel: "500", type: 'money', amountUzs: 500, starsQty: 0, weight: 2750, color: '#18181b', tier: 'common' },
  { key: 'uzs_10000', label: "10 000 so'm", shortLabel: "10 000", type: 'money', amountUzs: 10000, starsQty: 0, weight: 12, color: '#27272a', tier: 'epic' },
  { key: 'respin', label: 'Qayta aylantirish', shortLabel: '🔄 Yana', type: 'respin', amountUzs: 0, starsQty: 0, weight: 650, color: '#18181b', tier: 'special' },
  { key: 'uzs_1000', label: "1 000 so'm", shortLabel: "1 000", type: 'money', amountUzs: 1000, starsQty: 0, weight: 750, color: '#27272a', tier: 'uncommon' },
  { key: 'stars_100', label: '100 ⭐️', shortLabel: '100 ⭐️', type: 'stars', amountUzs: 0, starsQty: 100, weight: 3, color: '#b45309', tier: 'legendary' },
  { key: 'uzs_2000', label: "2 000 so'm", shortLabel: "2 000", type: 'money', amountUzs: 2000, starsQty: 0, weight: 220, color: '#18181b', tier: 'rare' },
  { key: 'stars_10', label: '10 ⭐️', shortLabel: '10 ⭐️', type: 'stars', amountUzs: 2000, starsQty: 10, weight: 50, color: '#27272a', tier: 'rare' },
  { key: 'uzs_5000', label: "5 000 so'm", shortLabel: "5 000", type: 'money', amountUzs: 5000, starsQty: 0, weight: 15, color: '#18181b', tier: 'epic' },
  { key: 'uzs_3000', label: "3 000 so'm", shortLabel: "3 000", type: 'money', amountUzs: 3000, starsQty: 0, weight: 95, color: '#27272a', tier: 'rare' },
  { key: 'stars_50', label: '50 ⭐️', shortLabel: '50 ⭐️', type: 'stars', amountUzs: 0, starsQty: 50, weight: 12, color: '#18181b', tier: 'epic' },
  { key: 'big_wheel', label: 'Katta baraban', shortLabel: '👑 Katta', type: 'big_wheel', amountUzs: 0, starsQty: 0, weight: 140, color: '#b45309', tier: 'jackpot' }
];

/**
 * Katta baraban sovrinlari (7 ta sektor, jami vazn = 10 000).
 * Katta sovrinlar (10k–20k so'm / 60–110 Stars) juda kam tushadi.
 */
const BIG_PRIZES = [
  { key: 'big_stars_110', label: '110 ⭐️', shortLabel: '110 ⭐️', type: 'stars', amountUzs: 0, starsQty: 110, weight: 30, color: '#b45309', tier: 'legendary' },
  { key: 'big_uzs_3000', label: "3 000 so'm", shortLabel: "3 000", type: 'money', amountUzs: 3000, starsQty: 0, weight: 6700, color: '#18181b', tier: 'common' },
  { key: 'big_stars_20', label: '20 ⭐️', shortLabel: '20 ⭐️', type: 'stars', amountUzs: 4000, starsQty: 20, weight: 2500, color: '#2e1065', tier: 'uncommon' },
  { key: 'big_uzs_20000', label: "20 000 so'm", shortLabel: "20 000", type: 'money', amountUzs: 20000, starsQty: 0, weight: 40, color: '#b45309', tier: 'legendary' },
  { key: 'big_uzs_5000', label: "5 000 so'm", shortLabel: "5 000", type: 'money', amountUzs: 5000, starsQty: 0, weight: 300, color: '#18181b', tier: 'rare' },
  { key: 'big_stars_60', label: '60 ⭐️', shortLabel: '60 ⭐️', type: 'stars', amountUzs: 0, starsQty: 60, weight: 180, color: '#3b0764', tier: 'epic' },
  { key: 'big_uzs_10000', label: "10 000 so'm", shortLabel: "10 000", type: 'money', amountUzs: 10000, starsQty: 0, weight: 250, color: '#27272a', tier: 'epic' }
];

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function cleanUsername(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^(t\.me|telegram\.me)\//i, '')
    .split(/[/?#\s]/)[0]
    .replace(/^@+/, '')
    .trim();
}

function validateInstagramStoryUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return { valid: false, error: 'Instagram story havolasini kiriting' };
  const normalized = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!['instagram.com', 'instagr.am', 'm.instagram.com'].includes(host)) {
      return { valid: false, error: 'Faqat instagram.com story havolasini kiriting (masalan: https://instagram.com/stories/...)' };
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      return { valid: false, error: 'To\'liq Instagram story havolasini kiriting' };
    }
    return { valid: true, url: parsed.toString() };
  } catch (e) {
    return { valid: false, error: 'Noto\'g\'ri havola formati. Instagram story havolasini nusxalab qo\'ying' };
  }
}

function pickWeightedPrize(prizes) {
  const totalWeight = prizes.reduce((acc, p) => acc + p.weight, 0);
  const roll = crypto.randomInt(0, totalWeight);
  let cursor = 0;
  for (let i = 0; i < prizes.length; i++) {
    cursor += prizes[i].weight;
    if (roll < cursor) {
      return { prize: prizes[i], index: i };
    }
  }
  return { prize: prizes[prizes.length - 1], index: prizes.length - 1 };
}

function toPublicPrize(p, index) {
  return {
    index,
    key: p.key,
    label: p.label,
    shortLabel: p.shortLabel,
    type: p.type,
    amountUzs: p.type === 'money' ? p.amountUzs : 0,
    starsQty: p.type === 'stars' ? p.starsQty : 0,
    color: p.color,
    tier: p.tier
  };
}

function getPublicConfig() {
  return {
    prizePoolUzs: config.wheel.prizePoolUzs,
    instagramUrl: config.wheel.instagramUrl,
    ticketsPerStory: config.wheel.ticketsPerStory,
    reviewMinutes: config.wheel.reviewMinutes,
    maxStoryClaims: config.wheel.maxStoryClaims,
    adminUsername: config.adminUsername || 'senseyboy_admin',
    regularPrizes: REGULAR_PRIZES.map(toPublicPrize),
    bigPrizes: BIG_PRIZES.map(toPublicPrize)
  };
}

class WheelService {
  /**
   * Foydalanuvchi uchun baraban holati, chiptalar, oxirgi story va yutuqlar
   */
  async getUserState(userId) {
    const uid = Number(userId);
    const [userRes, subRes, approvedCountRes, spinsRes, spentRes] = await Promise.all([
      db.query(
        'SELECT telegram_id, username, first_name, balance_uzs, COALESCE(wheel_tickets, 0)::int AS wheel_tickets, COALESCE(big_wheel_tickets, 0)::int AS big_wheel_tickets FROM users WHERE telegram_id = $1',
        [uid]
      ),
      db.query(
        'SELECT * FROM wheel_story_submissions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
        [uid]
      ),
      db.query(
        "SELECT COUNT(*)::int AS cnt FROM wheel_story_submissions WHERE user_id = $1 AND status = 'approved'",
        [uid]
      ),
      db.query(
        'SELECT * FROM wheel_spins WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
        [uid]
      ),
      db.query(
        "SELECT COALESCE(SUM(amount_uzs), 0)::bigint AS money_won, COALESCE(SUM(stars_qty), 0)::int AS stars_won FROM wheel_spins WHERE status IN ('completed', 'delivered', 'pending_claim', 'pending_manual')"
      )
    ]);

    const user = userRes.rows[0] || {
      telegram_id: uid,
      username: '',
      first_name: 'Mijoz',
      balance_uzs: 0,
      wheel_tickets: 0,
      big_wheel_tickets: 0
    };
    const latestSubmission = subRes.rows[0] || null;
    const approvedClaims = approvedCountRes.rows[0]?.cnt || 0;
    const maxClaims = config.wheel.maxStoryClaims;
    const canSubmitStory =
      (!latestSubmission || latestSubmission.status !== 'pending') &&
      (maxClaims <= 0 || approvedClaims < maxClaims);

    return {
      config: getPublicConfig(),
      tickets: Number(user.wheel_tickets || 0),
      bigTickets: Number(user.big_wheel_tickets || 0),
      balanceUzs: Number(user.balance_uzs || 0),
      approvedClaims,
      maxStoryClaims: maxClaims,
      canSubmitStory,
      latestSubmission,
      winnings: spinsRes.rows,
      stats: {
        totalMoneyWonUzs: Number(spentRes.rows[0]?.money_won || 0),
        totalStarsWon: Number(spentRes.rows[0]?.stars_won || 0)
      }
    };
  }

  /**
   * Instagram story havolasini yuborish (15:00 timer boshlanadi)
   */
  async submitStory({ userId, storyUrl, bot }) {
    const uid = Number(userId);
    const check = validateInstagramStoryUrl(storyUrl);
    if (!check.valid) {
      const err = new Error(check.error);
      err.status = 400;
      throw err;
    }

    const reviewMins = config.wheel.reviewMinutes || 15;
    const maxClaims = config.wheel.maxStoryClaims;

    const submission = await db.withTransaction(async (client) => {
      const uRes = await client.query(
        'SELECT telegram_id, username, first_name FROM users WHERE telegram_id = $1 FOR UPDATE',
        [uid]
      );
      if (!uRes.rows[0]) {
        const err = new Error('Foydalanuvchi topilmadi');
        err.status = 404;
        throw err;
      }

      const pendingRes = await client.query(
        "SELECT id, review_deadline_at FROM wheel_story_submissions WHERE user_id = $1 AND status = 'pending' LIMIT 1",
        [uid]
      );
      if (pendingRes.rows[0]) {
        const err = new Error('Sizning avvalgi story so\'rovingiz hali ko\'rib chiqilmoqda. Iltimos, admin tasdiqlashini kuting.');
        err.status = 409;
        throw err;
      }

      if (maxClaims > 0) {
        const appRes = await client.query(
          "SELECT COUNT(*)::int AS cnt FROM wheel_story_submissions WHERE user_id = $1 AND status = 'approved'",
          [uid]
        );
        if ((appRes.rows[0]?.cnt || 0) >= maxClaims) {
          const err = new Error(`Siz ushbu aksiya uchun ${config.wheel.ticketsPerStory} ta chiptani avval olgansiz.`);
          err.status = 409;
          throw err;
        }
      }

      const ins = await client.query(
        `INSERT INTO wheel_story_submissions (user_id, story_url, status, review_deadline_at)
         VALUES ($1, $2, 'pending', NOW() + ($3 * INTERVAL '1 minute'))
         RETURNING *`,
        [uid, check.url, reviewMins]
      );

      return { row: ins.rows[0], user: uRes.rows[0] };
    });

    // Adminga darhol Telegram xabar yuborish
    if (bot && config.adminId) {
      const u = submission.user;
      const sub = submission.row;
      const unameStr = u.username ? `@${u.username}` : `ID: ${u.telegram_id}`;
      const msg =
        `🎡 <b>YANGI INSTAGRAM STORY SO'ROVI (#ST${sub.id})</b>\n\n` +
        `👤 <b>Foydalanuvchi:</b> ${escHtml(u.first_name || 'Mijoz')} (${escHtml(unameStr)})\n` +
        `🆔 <b>ID:</b> <code>${u.telegram_id}</code>\n` +
        `🔗 <b>Story havolasi:</b> ${escHtml(sub.story_url)}\n` +
        `🎟 <b>Tasdiqlansa beriladi:</b> +${config.wheel.ticketsPerStory} ta chipta\n` +
        `⏱ <b>Kutish muddati:</b> ${reviewMins} daqiqa\n\n` +
        `👇 <i>Story'ni tekshirib tasdiqlang yoki rad eting:</i>`;

      try {
        await bot.telegram.sendMessage(config.adminId, msg, {
          parse_mode: 'HTML',
          disable_web_page_preview: false,
          ...keyboards.adminWheelStoryAction(sub.id, config.wheel.ticketsPerStory)
        });
      } catch (e) {
        console.error('[Wheel Story Admin Notify Error]:', e.message);
      }
    }

    return submission.row;
  }

  /**
   * Admin: Story so'rovini tasdiqlash (+2 chipta) — idempotent
   */
  async approveStorySubmission({ submissionId, bot }) {
    const sid = Number(submissionId);
    const ticketsToAward = config.wheel.ticketsPerStory || 2;

    const outcome = await db.withTransaction(async (client) => {
      const sRes = await client.query(
        'SELECT * FROM wheel_story_submissions WHERE id = $1 FOR UPDATE',
        [sid]
      );
      const sub = sRes.rows[0];
      if (!sub) {
        const err = new Error('Story so\'rovi topilmadi');
        err.status = 404;
        throw err;
      }
      if (sub.status !== 'pending') {
        return { sub, approved: false };
      }

      const updSub = await client.query(
        `UPDATE wheel_story_submissions
         SET status = 'approved', tickets_awarded = $1, reviewed_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [ticketsToAward, sid]
      );

      const updUser = await client.query(
        `UPDATE users
         SET wheel_tickets = COALESCE(wheel_tickets, 0) + $1
         WHERE telegram_id = $2
         RETURNING telegram_id, username, first_name, wheel_tickets, big_wheel_tickets`,
        [ticketsToAward, sub.user_id]
      );

      return { sub: updSub.rows[0], user: updUser.rows[0], approved: true };
    });

    if (outcome.approved && bot) {
      try {
        await bot.telegram.sendMessage(
          outcome.sub.user_id,
          `🎉 <b>Tabriklaymiz! Instagram story'ngiz tasdiqlandi!</b>\n\n` +
          `🎟 Sizga <b>+${ticketsToAward} ta chipta</b> berildi!\n` +
          `🎡 Joriy chiptalaringiz: <b>${outcome.user?.wheel_tickets || ticketsToAward} ta</b>\n\n` +
          `<i>Hoziroq botga kirib Omad Barabanini aylantiring va sovrinlarni yutib oling!</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return outcome;
  }

  /**
   * Admin: Story so'rovini rad etish — idempotent
   */
  async rejectStorySubmission({ submissionId, reasonCode, notifyUser = true, bot }) {
    const sid = Number(submissionId);
    const wrongPost = reasonCode === 'post';
    const cleanReason = !notifyUser ? 'Xabarsiz rad etildi' : wrongPost
      ? 'Aynan aksiya postini Instagram Story’ga joylashingiz kerak'
      : 'Instagram Story’ingizni tekshirib bo‘lmadi';
    const instruction = wrongPost
      ? `<a href="${escHtml(config.wheel.instagramUrl)}">Aksiya postini oching</a> va Story’ga ulashing.`
      : 'Story’ingiz ochiqligini va havola ishlashini tekshiring.';

    const outcome = await db.withTransaction(async (client) => {
      const sRes = await client.query(
        'SELECT * FROM wheel_story_submissions WHERE id = $1 FOR UPDATE',
        [sid]
      );
      const sub = sRes.rows[0];
      if (!sub) {
        const err = new Error('Story so\'rovi topilmadi');
        err.status = 404;
        throw err;
      }
      if (sub.status !== 'pending') {
        return { sub, rejected: false };
      }

      const upd = await client.query(
        `UPDATE wheel_story_submissions
         SET status = 'rejected', admin_note = $1, reviewed_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [cleanReason, sid]
      );

      return { sub: upd.rows[0], rejected: true };
    });

    outcome.notified = false;
    if (outcome.rejected && notifyUser !== false && bot) {
      try {
        await bot.telegram.sendMessage(
          outcome.sub.user_id,
          `❌ <b>Instagram story so'rovingiz rad etildi (#ST${sid})</b>\n\n` +
          `📝 <b>Sababi:</b> <i>${escHtml(cleanReason)}</i>\n\n` +
          `${instruction} Keyin o‘z Story’ingiz havolasini botga qayta yuboring.`,
          { parse_mode: 'HTML' }
        );
        outcome.notified = true;
      } catch (e) {}
    }

    return outcome;
  }

  /**
   * Barabanni aylantirish (Oddiy yoki Katta baraban) — 100% atomik
   * Admin uchun: chiptasiz ham aylantirish + adminTestMode (sovg'asiz / sovg'ali) tanlovi
   */
  async spinWheel({ userId, wheelType = 'regular', adminTestMode = false, bot }) {
    const uid = Number(userId);
    const isBig = wheelType === 'big';
    const prizes = isBig ? BIG_PRIZES : REGULAR_PRIZES;
    const isAdmin = uid === Number(config.adminId);
    const isTestSpin = Boolean(isAdmin && adminTestMode);

    if (isTestSpin) {
      const uRes = await db.query(
        'SELECT telegram_id, username, first_name, balance_uzs, COALESCE(wheel_tickets, 0)::int AS wheel_tickets, COALESCE(big_wheel_tickets, 0)::int AS big_wheel_tickets FROM users WHERE telegram_id = $1',
        [uid]
      );
      const user = uRes.rows[0] || {
        telegram_id: uid,
        username: '',
        first_name: 'Admin',
        balance_uzs: 0,
        wheel_tickets: 0,
        big_wheel_tickets: 0
      };
      const { prize, index } = pickWeightedPrize(prizes);
      return {
        testMode: true,
        spin: {
          id: 0,
          user_id: uid,
          wheel_type: isBig ? 'big' : 'regular',
          prize_key: prize.key,
          prize_label: prize.label,
          prize_type: prize.type,
          amount_uzs: prize.amountUzs || 0,
          stars_qty: prize.starsQty || 0,
          status: 'test'
        },
        prize: toPublicPrize(prize, index),
        prizeIndex: index,
        user,
        balanceUzs: Number(user.balance_uzs || 0),
        tickets: Number(user.wheel_tickets || 0),
        bigTickets: Number(user.big_wheel_tickets || 0)
      };
    }

    const result = await db.withTransaction(async (client) => {
      const uRes = await client.query(
        'SELECT telegram_id, username, first_name, balance_uzs, COALESCE(wheel_tickets, 0)::int AS wheel_tickets, COALESCE(big_wheel_tickets, 0)::int AS big_wheel_tickets FROM users WHERE telegram_id = $1 FOR UPDATE',
        [uid]
      );
      const user = uRes.rows[0];
      if (!user) {
        const err = new Error('Foydalanuvchi topilmadi');
        err.status = 404;
        throw err;
      }

      if (!isAdmin) {
        if (isBig) {
          if (user.big_wheel_tickets < 1) {
            const err = new Error('Sizda Katta baraban chiptasi mavjud emas!');
            err.status = 400;
            throw err;
          }
        } else {
          if (user.wheel_tickets < 1) {
            const err = new Error('Sizda chipta qolmagan! Instagram story qo\'yib +2 ta chipta oling.');
            err.status = 400;
            throw err;
          }
        }
      }

      const { prize, index } = pickWeightedPrize(prizes);

      let nextRegular = Math.max(0, Number(user.wheel_tickets || 0) - (isBig ? 0 : 1));
      let nextBig = Math.max(0, Number(user.big_wheel_tickets || 0) - (isBig ? 1 : 0));
      let nextBalance = Number(user.balance_uzs || 0);
      let spinStatus = 'completed';

      if (prize.type === 'money') {
        nextBalance += prize.amountUzs;
        await client.query(
          `INSERT INTO transactions (user_id, amount_uzs, type, payment_method, status, details)
           VALUES ($1, $2, 'wheel_prize', 'wheel', 'completed', $3)`,
          [uid, prize.amountUzs, `${isBig ? 'Katta baraban' : 'Oddiy baraban'} yutug'i: ${prize.label}`]
        );
      } else if (prize.type === 'respin') {
        nextRegular += 1;
      } else if (prize.type === 'big_wheel') {
        nextBig += 1;
      } else if (prize.type === 'stars') {
        // 50 tadan kam Stars (5, 10, 20) Fragment'dan yuborilmasligi uchun pul ekvivalenti (200 so'm / Star) avtomatik balansga tushadi
        if (prize.starsQty < 50 && prize.amountUzs > 0) {
          nextBalance += prize.amountUzs;
          await client.query(
            `INSERT INTO transactions (user_id, amount_uzs, type, payment_method, status, details)
             VALUES ($1, $2, 'wheel_prize', 'wheel', 'completed', $3)`,
            [uid, prize.amountUzs, `${isBig ? 'Katta baraban' : 'Oddiy baraban'} yutug'i: ${prize.label} (${prize.amountUzs} so'm ekvivalenti)`]
          );
          spinStatus = 'completed';
        } else {
          spinStatus = 'pending_claim';
        }
      }

      await client.query(
        `UPDATE users
         SET balance_uzs = $1, wheel_tickets = $2, big_wheel_tickets = $3
         WHERE telegram_id = $4`,
        [nextBalance, nextRegular, nextBig, uid]
      );

      const spinIns = await client.query(
        `INSERT INTO wheel_spins (user_id, wheel_type, prize_key, prize_label, prize_type, amount_uzs, stars_qty, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [uid, isBig ? 'big' : 'regular', prize.key, prize.label, prize.type, prize.amountUzs || 0, prize.starsQty || 0, spinStatus]
      );

      return {
        spin: spinIns.rows[0],
        prize: toPublicPrize(prize, index),
        prizeIndex: index,
        user,
        balanceUzs: nextBalance,
        tickets: nextRegular,
        bigTickets: nextBig
      };
    });

    // Adminga kim nima yutganini darhol yuborish
    if (bot && config.adminId) {
      const u = result.user;
      const unameStr = u.username ? `@${u.username}` : `ID: ${u.telegram_id}`;
      const wheelName = isBig ? '👑 Katta baraban' : '🎡 Oddiy baraban';
      let extraLine = '';
      if (result.prize.type === 'money') {
        extraLine = `✅ <i>Balansga avtomatik tushdi (yangi balans: ${result.balanceUzs.toLocaleString('ru-RU')} so'm)</i>`;
      } else if (result.prize.type === 'stars') {
        if (result.spin.stars_qty < 50 && result.spin.amount_uzs > 0) {
          extraLine = `💰 <i>${result.spin.stars_qty} ⭐️ ekvivalenti (+${Number(result.spin.amount_uzs).toLocaleString('ru-RU')} so'm) balansga avtomatik tushdi!</i>`;
        } else {
          extraLine = `⏳ <i>Foydalanuvchi @username kiritishi kutilmoqda</i>`;
        }
      } else if (result.prize.type === 'respin') {
        extraLine = `🔄 <i>+1 ta qayta aylantirish chiptasi berildi</i>`;
      } else if (result.prize.type === 'big_wheel') {
        extraLine = `👑 <i>Katta baraban ochildi!</i>`;
      }

      const msg =
        `🎰 <b>BARABAN YUTUG'I (#W${result.spin.id})</b>\n\n` +
        `👤 <b>Foydalanuvchi:</b> ${escHtml(u.first_name || 'Mijoz')} (${escHtml(unameStr)})\n` +
        `🆔 <b>ID:</b> <code>${u.telegram_id}</code>\n` +
        `🎯 <b>Baraban:</b> ${wheelName}\n` +
        `🏆 <b>Yutuq:</b> <b>${escHtml(result.prize.label)}</b>\n` +
        `🎟 <b>Qolgan chiptalar:</b> Oddiy: ${result.tickets} | Katta: ${result.bigTickets}\n` +
        extraLine;

      try {
        await bot.telegram.sendMessage(config.adminId, msg, { parse_mode: 'HTML' });
      } catch (e) {
        console.error('[Wheel Win Admin Notify Error]:', e.message);
      }
    }

    return result;
  }

  /**
   * Yutilgan Stars sovrinini @username ga yuborish (50+ Stars: Fragment avto, <50 Stars: admin so'rovi)
   */
  async claimStarsPrize({ userId, spinId, targetUsername, bot }) {
    const uid = Number(userId);
    const sid = Number(spinId);
    const cleanTarget = cleanUsername(targetUsername);
    if (!cleanTarget || cleanTarget.length < 3) {
      const err = new Error('To\'g\'ri Telegram @username kiriting (kamida 3 ta belgi)');
      err.status = 400;
      throw err;
    }

    // 1. Atomik qulflash: faqat pending_claim bo'lsa qabul qilamiz
    const locked = await db.withTransaction(async (client) => {
      const res = await client.query(
        'SELECT * FROM wheel_spins WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [sid, uid]
      );
      const spin = res.rows[0];
      if (!spin) {
        const err = new Error('Yutuq topilmadi');
        err.status = 404;
        throw err;
      }
      if (spin.prize_type !== 'stars') {
        const err = new Error('Bu yutuq Stars emas');
        err.status = 400;
        throw err;
      }
      if (spin.status !== 'pending_claim') {
        const err = new Error('Bu Stars yutug\'i allaqachon rasmiylashtirilgan');
        err.status = 409;
        throw err;
      }

      const upd = await client.query(
        `UPDATE wheel_spins
         SET status = 'processing', target_username = $1
         WHERE id = $2
         RETURNING *`,
        [cleanTarget, sid]
      );
      const uRes = await client.query(
        'SELECT telegram_id, username, first_name FROM users WHERE telegram_id = $1',
        [uid]
      );
      return { spin: upd.rows[0], user: uRes.rows[0] };
    });

    const spin = locked.spin;
    const qty = Number(spin.stars_qty);
    let finalSpin = spin;
    let deliveredAuto = false;
    let fallbackReason = '';

    // 2. Fragment orqali avtomatik yuborish (Fragment minimal 50 ta Stars qabul qiladi)
    if (qty >= 50) {
      try {
        const apiRes = await fragmentService.buyStars({ username: cleanTarget, quantity: qty });
        const ref = apiRes?.refCode || apiRes?.orderId || apiRes?.txHash || 'fragment_auto';
        const upd = await db.query(
          `UPDATE wheel_spins
           SET status = 'delivered', tx_ref = $1, claimed_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [String(ref), sid]
        );
        finalSpin = upd.rows[0];
        deliveredAuto = true;
      } catch (err) {
        console.error(`[Wheel Auto Stars Delivery Fallback #W${sid}]:`, err.message);
        fallbackReason = err.message;
        const upd = await db.query(
          `UPDATE wheel_spins
           SET status = 'pending_manual', tx_ref = $1, claimed_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [`auto_fallback: ${err.message.slice(0, 140)}`, sid]
        );
        finalSpin = upd.rows[0];
      }
    } else {
      // 5, 10, 20 Stars — Fragment minimal 50 ta bo'lgani uchun admin tezda yuboradi
      const upd = await db.query(
        `UPDATE wheel_spins
         SET status = 'pending_manual', tx_ref = 'manual_small_stars', claimed_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [sid]
      );
      finalSpin = upd.rows[0];
    }

    // 3. Adminga (va avtomatik ketgan bo'lsa foydalanuvchiga) xabar yuborish
    if (bot) {
      const u = locked.user || { telegram_id: uid, first_name: 'Mijoz', username: '' };
      const unameStr = u.username ? `@${u.username}` : `ID: ${uid}`;

      if (deliveredAuto) {
        try {
          await bot.telegram.sendMessage(
            uid,
            `⭐️ <b>Baraban yutug'ingiz yuborildi!</b>\n\n` +
            `🎁 <b>Sovrin:</b> ${qty} Telegram Stars\n` +
            `👤 <b>Qabul qiluvchi:</b> @${escHtml(cleanTarget)}\n` +
            `✅ <i>Avtomatik tarzda hisobingizga tushirildi!</i>`,
            { parse_mode: 'HTML' }
          );
        } catch (e) {}

        if (config.adminId) {
          try {
            await bot.telegram.sendMessage(
              config.adminId,
              `✅ <b>BARABAN STARS AVTO-YUBORILDI (#W${sid})</b>\n\n` +
              `👤 <b>Yutgan:</b> ${escHtml(u.first_name || 'Mijoz')} (${escHtml(unameStr)})\n` +
              `⭐️ <b>Miqdor:</b> ${qty} Stars\n` +
              `🎯 <b>Manzil:</b> @${escHtml(cleanTarget)}`,
              { parse_mode: 'HTML' }
            );
          } catch (e) {}
        }
      } else if (config.adminId) {
        const noteLine = fallbackReason
          ? `⚠️ <b>Avto-yuborish xatosi:</b> <i>${escHtml(fallbackReason)}</i>\n`
          : `ℹ️ <i>50 tadan kam Stars bo'lgani uchun admin qo'lda yuborishi kerak</i>\n`;

        try {
          await bot.telegram.sendMessage(
            config.adminId,
            `⭐️ <b>BARABAN STARS YUBORISH SO'ROVI (#W${sid})</b>\n\n` +
            `👤 <b>Yutgan:</b> ${escHtml(u.first_name || 'Mijoz')} (${escHtml(unameStr)})\n` +
            `🆔 <b>ID:</b> <code>${uid}</code>\n` +
            `🎁 <b>Sovrin:</b> <b>${qty} Telegram Stars</b>\n` +
            `🎯 <b>Yuboriladigan manzil:</b> <b>@${escHtml(cleanTarget)}</b>\n` +
            noteLine +
            `\n👇 <i>Yuborganingizdan so'ng tugmani bosing:</i>`,
            {
              parse_mode: 'HTML',
              ...keyboards.adminWheelPrizeAction(sid)
            }
          );
        } catch (e) {}
      }
    }

    return {
      spin: finalSpin,
      deliveredAuto,
      message: deliveredAuto
        ? `✅ ${qty} ⭐️ @${cleanTarget} hisobiga avtomatik yuborildi!`
        : `⏳ ${qty} ⭐️ @${cleanTarget} uchun so'rov adminga yuborildi! Tez orada tushirib beriladi.`
    };
  }

  /**
   * Admin: Qo'lda yuboriladigan Stars yutug'ini "Yuborildi" deb belgilash
   */
  async markStarsPrizeDelivered({ spinId, bot }) {
    const sid = Number(spinId);
    const upd = await db.query(
      `UPDATE wheel_spins
       SET status = 'delivered', claimed_at = COALESCE(claimed_at, NOW())
       WHERE id = $1 AND prize_type = 'stars' AND status IN ('pending_manual', 'pending_claim')
       RETURNING *`,
      [sid]
    );
    const spin = upd.rows[0];
    if (!spin) {
      return { spin: null, updated: false };
    }

    if (bot) {
      try {
        await bot.telegram.sendMessage(
          spin.user_id,
          `⭐️ <b>Baraban yutug'ingiz yuborildi! (#W${spin.id})</b>\n\n` +
          `🎁 <b>Sovrin:</b> ${spin.stars_qty} Telegram Stars\n` +
          `👤 <b>Qabul qiluvchi:</b> @${escHtml(spin.target_username || 'akkauntingiz')}\n` +
          `✅ <i>Admin tomonidan muvaffaqiyatli yetkazib berildi!</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return { spin, updated: true };
  }

  /**
   * Admin paneli uchun barcha story so'rovlari, yutuqlar va statistika
   */
  async getAdminOverview() {
    const [pendingSubs, recentSubs, pendingStars, recentSpins, summary] = await Promise.all([
      db.query(
        `SELECT s.*, u.username, u.first_name
         FROM wheel_story_submissions s
         LEFT JOIN users u ON u.telegram_id = s.user_id
         WHERE s.status = 'pending'
         ORDER BY s.created_at ASC
         LIMIT 50`
      ),
      db.query(
        `SELECT s.*, u.username, u.first_name
         FROM wheel_story_submissions s
         LEFT JOIN users u ON u.telegram_id = s.user_id
         ORDER BY s.created_at DESC
         LIMIT 40`
      ),
      db.query(
        `SELECT w.*, u.username, u.first_name
         FROM wheel_spins w
         LEFT JOIN users u ON u.telegram_id = w.user_id
         WHERE w.prize_type = 'stars' AND w.status = 'pending_manual'
         ORDER BY w.created_at ASC
         LIMIT 50`
      ),
      db.query(
        `SELECT w.*, u.username, u.first_name
         FROM wheel_spins w
         LEFT JOIN users u ON u.telegram_id = w.user_id
         ORDER BY w.created_at DESC
         LIMIT 50`
      ),
      db.query(
        `SELECT
           (SELECT COUNT(*)::int FROM wheel_story_submissions WHERE status = 'pending') AS pending_stories,
           (SELECT COUNT(*)::int FROM wheel_story_submissions WHERE status = 'approved') AS approved_stories,
           (SELECT COUNT(*)::int FROM wheel_spins) AS total_spins,
           (SELECT COALESCE(SUM(amount_uzs), 0)::bigint FROM wheel_spins WHERE prize_type = 'money') AS total_money_uzs,
           (SELECT COALESCE(SUM(stars_qty), 0)::int FROM wheel_spins WHERE prize_type = 'stars') AS total_stars_qty,
           (SELECT COUNT(*)::int FROM wheel_spins WHERE prize_type = 'stars' AND status = 'pending_manual') AS pending_manual_stars`
      )
    ]);

    return {
      summary: summary.rows[0] || {},
      pendingStories: pendingSubs.rows,
      recentStories: recentSubs.rows,
      pendingManualStars: pendingStars.rows,
      recentSpins: recentSpins.rows
    };
  }
}

module.exports = {
  wheelService: new WheelService(),
  REGULAR_PRIZES,
  BIG_PRIZES,
  validateInstagramStoryUrl,
  pickWeightedPrize,
  getPublicConfig
};
