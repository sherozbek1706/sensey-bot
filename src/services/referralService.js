const db = require('../db');
const catalogService = require('./catalogService');

const SIGNUP_BONUS_UZS = 600;
const FIRST_STARS_BONUS_UZS = 400;
const MAX_PAID_REFERRALS = 12;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatFriendDisplayName(userRow) {
  if (!userRow) return 'Foydalanuvchi';
  if (userRow.username) return `@${userRow.username}`;
  if (userRow.first_name && String(userRow.first_name).trim()) {
    return String(userRow.first_name).trim();
  }
  return 'Foydalanuvchi';
}

/**
 * `/start ref_123456` yoki `startapp=ref_123456` dan referrer ID ni ajratish
 */
function parseReferralCode(rawPayload) {
  if (!rawPayload) return null;
  const text = String(rawPayload).trim();
  const match = text.match(/(?:^|\s|=)ref_(\d{4,20})(?:\s|&|$)/i);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

class ReferralService {
  getRewardsConfig() {
    return {
      signupUzs: SIGNUP_BONUS_UZS,
      firstStarsUzs: FIRST_STARS_BONUS_UZS,
      maxPaidReferrals: MAX_PAID_REFERRALS
    };
  }

  /**
   * Agar foydalanuvchi kanal obunasi tufayli to'xtatilsa, start referral kodini saqlab qolish
   */
  async savePendingReferral(referredId, referrerId) {
    const uid = Number(referredId);
    const refId = Number(referrerId);
    if (!uid || !refId || uid === refId) return false;

    const existingUser = await db.query('SELECT telegram_id FROM users WHERE telegram_id = $1', [uid]);
    if (existingUser.rows.length > 0) return false;

    const referrerUser = await db.query('SELECT telegram_id FROM users WHERE telegram_id = $1', [refId]);
    if (referrerUser.rows.length === 0) return false;

    await db.query(
      `INSERT INTO pending_referrals (referred_id, referrer_id)
       VALUES ($1, $2)
       ON CONFLICT (referred_id) DO NOTHING`,
      [uid, refId]
    );
    return true;
  }

  /**
   * Yangi foydalanuvchini ro'yxatdan o'tkazish va (faqat birinchi marta bo'lsa)
   * referral + 600 so'm bonusni atomik hisoblash
   */
  async registerUserWithReferral({ telegramId, username = '', firstName = '', startPayload = '', referralPayload = startPayload, bot = null }) {
    const uid = Number(telegramId);
    const uname = String(username || '').trim();
    const fname = String(firstName || '').trim();
    const parsedRef = parseReferralCode(referralPayload);
    // Only a Telegram bot update or signed Mini App start parameter can establish the source.
    const quizId = /^quiz_([a-f0-9]{32})$/.exec(startPayload)?.[1] || null;

    const txResult = await db.withTransaction(async (client) => {
      const existingRes = await client.query('SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE', [uid]);
      if (existingRes.rows.length > 0) {
        let user = existingRes.rows[0];
        if ((uname && user.username !== uname) || (fname && user.first_name !== fname)) {
          const upd = await client.query(
            'UPDATE users SET username = $1, first_name = $2 WHERE telegram_id = $3 RETURNING *',
            [uname || user.username, fname || user.first_name, uid]
          );
          user = upd.rows[0];
        }
        await client.query('DELETE FROM pending_referrals WHERE referred_id = $1', [uid]);
        return {
          user,
          isNew: false,
          referralCreated: false,
          signupBonusPaid: false,
          referrerId: null
        };
      }

      let candidateReferrerId = parsedRef;
      if (!candidateReferrerId) {
        const pend = await client.query('SELECT referrer_id FROM pending_referrals WHERE referred_id = $1', [uid]);
        if (pend.rows.length > 0) candidateReferrerId = Number(pend.rows[0].referrer_id);
      }
      await client.query('DELETE FROM pending_referrals WHERE referred_id = $1', [uid]);

      let validReferrerId = null;
      if (candidateReferrerId && candidateReferrerId !== uid) {
        const refUserRes = await client.query('SELECT telegram_id FROM users WHERE telegram_id = $1 FOR UPDATE', [candidateReferrerId]);
        if (refUserRes.rows.length > 0) {
          validReferrerId = candidateReferrerId;
        }
      }

      const insUser = await client.query(
        `INSERT INTO users (telegram_id, username, first_name, balance_uzs, referred_by, joined_via_quiz)
         VALUES ($1, $2, $3, 0, $4,
           EXISTS (SELECT 1 FROM friend_quizzes WHERE id = $5 AND creator_id <> $1))
         ON CONFLICT (telegram_id) DO NOTHING
         RETURNING *`,
        [uid, uname, fname, validReferrerId, quizId]
      );
      if (!insUser.rowCount) {
        const { rows: [user] } = await client.query('SELECT * FROM users WHERE telegram_id = $1', [uid]);
        return { user, isNew: false, referralCreated: false, signupBonusPaid: false, referrerId: null };
      }
      const user = insUser.rows[0];
      user.isNew = true;

      if (!validReferrerId) {
        return {
          user,
          isNew: true,
          referralCreated: false,
          signupBonusPaid: false,
          referrerId: null
        };
      }

      const refIns = await client.query(
        `INSERT INTO referrals (referrer_id, referred_id, status, signup_bonus_status)
         VALUES ($1, $2, 'registered', 'pending')
         ON CONFLICT (referred_id) DO NOTHING
         RETURNING *`,
        [validReferrerId, uid]
      );

      if (refIns.rows.length === 0) {
        return {
          user,
          isNew: true,
          referralCreated: false,
          signupBonusPaid: false,
          referrerId: null
        };
      }

      const referral = refIns.rows[0];
      const paidCntRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM referrals WHERE referrer_id = $1 AND signup_bonus_status = 'paid'`,
        [validReferrerId]
      );
      const isUnderPaidCap = (paidCntRes.rows[0]?.cnt || 0) < MAX_PAID_REFERRALS;

      if (!isUnderPaidCap) {
        await client.query(
          `UPDATE referrals SET signup_bonus_status = 'limit_reached', stars_bonus_status = 'limit_reached' WHERE id = $1`,
          [referral.id]
        );
        return {
          user,
          isNew: true,
          referralCreated: true,
          signupBonusPaid: false,
          limitReached: true,
          referrerId: validReferrerId,
          referral,
          bonusTx: null
        };
      }

      const uniqueKey = `ref_signup_${uid}`;
      const bonusIns = await client.query(
        `INSERT INTO bonus_transactions (unique_key, user_id, referred_id, referral_id, bonus_type, amount_uzs, reason, status)
         VALUES ($1, $2, $3, $4, 'referral_signup', $5, $6, 'completed')
         ON CONFLICT (unique_key) DO NOTHING
         RETURNING *`,
        [
          uniqueKey,
          validReferrerId,
          uid,
          referral.id,
          SIGNUP_BONUS_UZS,
          `Do'st taklif qilgani uchun (+${SIGNUP_BONUS_UZS} so'm)`
        ]
      );

      let signupBonusPaid = false;
      let bonusTx = null;
      if (bonusIns.rows.length === 1) {
        bonusTx = bonusIns.rows[0];
        await client.query(
          'UPDATE users SET balance_uzs = balance_uzs + $1 WHERE telegram_id = $2',
          [SIGNUP_BONUS_UZS, validReferrerId]
        );
        await client.query(
          `UPDATE referrals SET signup_bonus_status = 'paid', signup_bonus_tx_id = $1 WHERE id = $2`,
          [bonusTx.id, referral.id]
        );
        signupBonusPaid = true;
      }

      return {
        user,
        isNew: true,
        referralCreated: true,
        signupBonusPaid,
        referrerId: validReferrerId,
        referral,
        bonusTx
      };
    });

    // Taklif qilgan foydalanuvchiga Telegram orqali xabar
    if (txResult.signupBonusPaid && bot && txResult.referrerId) {
      const friendLabel = escapeHtml(uname ? `@${uname}` : (fname || 'Yangi foydalanuvchi'));
      try {
        await bot.telegram.sendMessage(
          txResult.referrerId,
          `🎁 <b>Yangi do'st taklif qildingiz!</b>\n\n` +
          `👤 <b>Do'stingiz:</b> ${friendLabel}\n` +
          `💰 <b>Bonus:</b> <b>+${catalogService.formatUzs(SIGNUP_BONUS_UZS)}</b> hisobingizga qo'shildi!\n\n` +
          `<i>Do'stingiz birinchi marta Telegram Stars sotib olsa, yana +${catalogService.formatUzs(FIRST_STARS_BONUS_UZS)} bonus olasiz.</i>`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return txResult;
  }

  /**
   * Taklif qilingan do'st birinchi marta muvaffaqiyatli Stars sotib olganda +400 so'm bonus berish
   */
  async awardFirstStarsPurchaseBonus({ buyerUserId, orderCode, bot = null }) {
    const uid = Number(buyerUserId);
    if (!uid || !orderCode) return { awarded: false, reason: 'invalid_params' };

    const txResult = await db.withTransaction(async (client) => {
      // 1. Stars buyurtmasi bazada rostdan ham Completed ekanligini tekshirish
      const ordRes = await client.query(
        `SELECT id, service_id, status, total_uzs
         FROM smm_orders
         WHERE order_code = $1 AND user_id = $2 AND service_id = 88888 AND status = 'Completed'`,
        [orderCode, uid]
      );
      if (ordRes.rows.length === 0) {
        return { awarded: false, reason: 'order_not_completed_stars' };
      }

      // 2. Referral yozuvini lock qilish
      const refRes = await client.query(
        'SELECT * FROM referrals WHERE referred_id = $1 FOR UPDATE',
        [uid]
      );
      if (refRes.rows.length === 0) {
        return { awarded: false, reason: 'no_referral' };
      }

      const referral = refRes.rows[0];
      if (referral.stars_bonus_status !== 'pending' || referral.signup_bonus_status === 'limit_reached') {
        return { awarded: false, reason: 'already_processed' };
      }

      const uniqueKey = `ref_stars_${uid}`;
      const bonusIns = await client.query(
        `INSERT INTO bonus_transactions (unique_key, user_id, referred_id, referral_id, bonus_type, amount_uzs, reason, status)
         VALUES ($1, $2, $3, $4, 'referral_first_stars', $5, $6, 'completed')
         ON CONFLICT (unique_key) DO NOTHING
         RETURNING *`,
        [
          uniqueKey,
          referral.referrer_id,
          uid,
          referral.id,
          FIRST_STARS_BONUS_UZS,
          `Taklif qilingan do'stning birinchi Stars xaridi uchun (+${FIRST_STARS_BONUS_UZS} so'm)`
        ]
      );

      if (bonusIns.rows.length !== 1) {
        return { awarded: false, reason: 'duplicate_bonus_blocked' };
      }

      const bonusTx = bonusIns.rows[0];
      await client.query(
        'UPDATE users SET balance_uzs = balance_uzs + $1 WHERE telegram_id = $2',
        [FIRST_STARS_BONUS_UZS, referral.referrer_id]
      );

      await client.query(
        `UPDATE referrals
         SET status = 'stars_completed',
             stars_bonus_status = 'paid',
             stars_order_code = $1,
             stars_bonus_tx_id = $2,
             stars_completed_at = NOW()
         WHERE id = $3`,
        [orderCode, bonusTx.id, referral.id]
      );

      const friendRes = await client.query('SELECT username, first_name FROM users WHERE telegram_id = $1', [uid]);

      return {
        awarded: true,
        referrerId: referral.referrer_id,
        referredId: uid,
        friend: friendRes.rows[0] || null,
        bonusTx
      };
    });

    if (txResult.awarded && bot && txResult.referrerId) {
      const friendLabel = escapeHtml(formatFriendDisplayName(txResult.friend));
      try {
        await bot.telegram.sendMessage(
          txResult.referrerId,
          `⭐️ <b>Do'stingiz Stars sotib oldi!</b>\n\n` +
          `👤 <b>Do'stingiz:</b> ${friendLabel}\n` +
          `💰 <b>Bonus:</b> <b>+${catalogService.formatUzs(FIRST_STARS_BONUS_UZS)}</b> hisobingizga qo'shildi!`,
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return txResult;
  }

  /**
   * Agar Stars buyurtmasi bekor qilinsa/refund bo'lsa, 400 so'mlik bonusni qaytarish
   */
  async reverseFirstStarsBonus({ buyerUserId, orderCode, reason = 'Buyurtma bekor qilindi' }) {
    const uid = Number(buyerUserId);
    if (!uid || !orderCode) return { reversed: false };

    return db.withTransaction(async (client) => {
      const refRes = await client.query(
        'SELECT * FROM referrals WHERE referred_id = $1 AND stars_order_code = $2 FOR UPDATE',
        [uid, orderCode]
      );
      if (refRes.rows.length === 0) return { reversed: false };
      const referral = refRes.rows[0];
      if (referral.stars_bonus_status !== 'paid' || !referral.stars_bonus_tx_id) {
        return { reversed: false };
      }

      const bRes = await client.query(
        "UPDATE bonus_transactions SET status = 'reversed', reason = reason || $1 WHERE id = $2 AND status = 'completed' RETURNING *",
        [` | Bekor qilindi: ${reason}`, referral.stars_bonus_tx_id]
      );
      if (bRes.rows.length !== 1) return { reversed: false };

      await client.query(
        'UPDATE users SET balance_uzs = GREATEST(0, balance_uzs - $1) WHERE telegram_id = $2',
        [Number(bRes.rows[0].amount_uzs), referral.referrer_id]
      );
      await client.query(
        "UPDATE referrals SET status = 'registered', stars_bonus_status = 'reversed' WHERE id = $1",
        [referral.id]
      );
      return { reversed: true, referralId: referral.id };
    });
  }

  /**
   * Foydalanuvchi uchun Bonus / Referral sahifasi ma'lumotlari
   */
  async getUserReferralSummary(userId, botUsername = 'senseyboybot') {
    const uid = Number(userId);
    const cleanBotUser = String(botUsername || 'senseyboybot').replace(/^@/, '');

    const [userRes, aggRes, friendsRes, txRes] = await Promise.all([
      db.query('SELECT telegram_id, username, first_name, balance_uzs FROM users WHERE telegram_id = $1', [uid]),
      db.query(`
        SELECT
          COUNT(DISTINCT r.id)::int AS invited_count,
          COALESCE(SUM(CASE WHEN b.bonus_type = 'referral_signup' AND b.status = 'completed' THEN b.amount_uzs ELSE 0 END), 0) AS signup_bonus_uzs,
          COALESCE(SUM(CASE WHEN b.bonus_type = 'referral_first_stars' AND b.status = 'completed' THEN b.amount_uzs ELSE 0 END), 0) AS stars_bonus_uzs,
          COALESCE(SUM(CASE WHEN b.status = 'completed' THEN b.amount_uzs ELSE 0 END), 0) AS total_bonus_uzs
        FROM users u
        LEFT JOIN referrals r ON r.referrer_id = u.telegram_id
        LEFT JOIN bonus_transactions b ON b.user_id = u.telegram_id
        WHERE u.telegram_id = $1
      `, [uid]),
      db.query(`
        SELECT
          r.id,
          r.status,
          r.signup_bonus_status,
          r.stars_bonus_status,
          r.created_at,
          r.stars_completed_at,
          u.username,
          u.first_name
        FROM referrals r
        JOIN users u ON u.telegram_id = r.referred_id
        WHERE r.referrer_id = $1
        ORDER BY r.created_at DESC
        LIMIT 100
      `, [uid]),
      db.query(`
        SELECT id, bonus_type, amount_uzs, reason, referral_id, status, created_at
        FROM bonus_transactions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50
      `, [uid])
    ]);

    const user = userRes.rows[0] || null;
    // JOIN tufayli ikkilangan yozuvlardan saqlanish uchun to'g'ridan-to'g'ri alohida agregatsiya
    const [refCountRes, paidCountRes, bonusSumRes] = await Promise.all([
      db.query('SELECT COUNT(*)::int AS cnt FROM referrals WHERE referrer_id = $1', [uid]),
      db.query("SELECT COUNT(*)::int AS cnt FROM referrals WHERE referrer_id = $1 AND signup_bonus_status = 'paid'", [uid]),
      db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN bonus_type = 'referral_signup' AND status = 'completed' THEN amount_uzs ELSE 0 END), 0) AS signup_uzs,
          COALESCE(SUM(CASE WHEN bonus_type = 'referral_first_stars' AND status = 'completed' THEN amount_uzs ELSE 0 END), 0) AS stars_uzs,
          COALESCE(SUM(CASE WHEN status = 'completed' THEN amount_uzs ELSE 0 END), 0) AS total_uzs
        FROM bonus_transactions
        WHERE user_id = $1
      `, [uid])
    ]);

    const bSum = bonusSumRes.rows[0] || {};
    const paidReferralsCount = paidCountRes.rows[0]?.cnt || 0;
    const referralLink = `https://t.me/${cleanBotUser}?start=ref_${uid}`;

    const invitedFriends = friendsRes.rows.map(f => ({
      id: f.id,
      displayName: formatFriendDisplayName(f),
      joinedAt: f.created_at,
      starsBought: f.stars_bonus_status === 'paid',
      signupBonusStatus: f.signup_bonus_status,
      starsBonusStatus: f.stars_bonus_status,
      earnedUzs: (f.signup_bonus_status === 'paid' ? SIGNUP_BONUS_UZS : 0)
        + (f.stars_bonus_status === 'paid' ? FIRST_STARS_BONUS_UZS : 0)
    }));

    return {
      userId: uid,
      referralLink,
      rewards: this.getRewardsConfig(),
      stats: {
        invitedCount: refCountRes.rows[0]?.cnt || 0,
        paidReferralsCount,
        maxPaidReferrals: MAX_PAID_REFERRALS,
        limitReached: paidReferralsCount >= MAX_PAID_REFERRALS,
        signupBonusTotalUzs: Number(bSum.signup_uzs || 0),
        starsBonusTotalUzs: Number(bSum.stars_uzs || 0),
        totalBonusUzs: Number(bSum.total_uzs || 0),
        currentBalanceUzs: Number(user?.balance_uzs || 0)
      },
      invitedFriends,
      bonusTransactions: txRes.rows
    };
  }

  /**
   * Admin Dashboard: Referral / Bonus bo'limi (qidiruv, filter, pagination bilan)
   */
  async getAdminReferralOverview({ q = '', filter = 'all', page = 1, limit = 20 } = {}) {
    const cleanQ = String(q || '').trim();
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(5, Number(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const summaryRes = await db.query(`
      SELECT
        (SELECT COUNT(*)::int FROM referrals) AS total_referred_users,
        (SELECT COUNT(*)::int FROM referrals WHERE stars_bonus_status = 'paid') AS total_stars_buyers,
        (SELECT COUNT(*)::int FROM bonus_transactions WHERE bonus_type = 'referral_signup' AND status = 'completed') AS signup_bonus_count,
        (SELECT COALESCE(SUM(amount_uzs), 0) FROM bonus_transactions WHERE bonus_type = 'referral_signup' AND status = 'completed') AS signup_bonus_uzs,
        (SELECT COUNT(*)::int FROM bonus_transactions WHERE bonus_type = 'referral_first_stars' AND status = 'completed') AS stars_bonus_count,
        (SELECT COALESCE(SUM(amount_uzs), 0) FROM bonus_transactions WHERE bonus_type = 'referral_first_stars' AND status = 'completed') AS stars_bonus_uzs,
        (SELECT COALESCE(SUM(amount_uzs), 0) FROM bonus_transactions WHERE status = 'completed') AS total_bonus_paid_uzs
    `);

    const s = summaryRes.rows[0] || {};

    const whereParts = ['1=1'];
    const params = [];
    if (cleanQ) {
      params.push(`%${cleanQ.toLowerCase()}%`);
      whereParts.push(`(CAST(u.telegram_id AS TEXT) LIKE $${params.length} OR LOWER(COALESCE(u.username, '')) LIKE $${params.length} OR LOWER(COALESCE(u.first_name, '')) LIKE $${params.length})`);
    }
    if (filter === 'with_stars' || filter === 'stars_buyers') {
      whereParts.push(`COALESCE(rs.stars_buyers_count, 0) > 0`);
    } else if (filter === 'has_bonus') {
      whereParts.push(`COALESCE(bs.total_bonus_uzs, 0) > 0`);
    }

    const whereSql = whereParts.join(' AND ');
    const orderSql = filter === 'top'
      ? 'ORDER BY invited_count DESC, total_bonus_uzs DESC'
      : 'ORDER BY total_bonus_uzs DESC, invited_count DESC';

    const baseCte = `
      WITH ref_stats AS (
        SELECT
          referrer_id,
          COUNT(*)::int AS invited_count,
          COUNT(*) FILTER (WHERE stars_bonus_status = 'paid')::int AS stars_buyers_count
        FROM referrals
        GROUP BY referrer_id
      ),
      bonus_stats AS (
        SELECT
          user_id,
          COUNT(*) FILTER (WHERE bonus_type = 'referral_signup' AND status = 'completed')::int AS signup_bonus_count,
          COUNT(*) FILTER (WHERE bonus_type = 'referral_first_stars' AND status = 'completed')::int AS stars_bonus_count,
          COALESCE(SUM(amount_uzs) FILTER (WHERE status = 'completed'), 0) AS total_bonus_uzs
        FROM bonus_transactions
        GROUP BY user_id
      )
    `;

    const countQuery = `
      ${baseCte}
      SELECT COUNT(*)::int AS total
      FROM ref_stats rs
      JOIN users u ON u.telegram_id = rs.referrer_id
      LEFT JOIN bonus_stats bs ON bs.user_id = rs.referrer_id
      WHERE ${whereSql}
    `;

    const dataParams = [...params, limitNum, offset];
    const listQuery = `
      ${baseCte}
      SELECT
        u.telegram_id,
        u.username,
        u.first_name,
        u.balance_uzs,
        rs.invited_count,
        rs.stars_buyers_count,
        COALESCE(bs.signup_bonus_count, 0) AS signup_bonus_count,
        COALESCE(bs.stars_bonus_count, 0) AS stars_bonus_count,
        COALESCE(bs.total_bonus_uzs, 0) AS total_bonus_uzs
      FROM ref_stats rs
      JOIN users u ON u.telegram_id = rs.referrer_id
      LEFT JOIN bonus_stats bs ON bs.user_id = rs.referrer_id
      WHERE ${whereSql}
      ${orderSql}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const [countRes, listRes] = await Promise.all([
      db.query(countQuery, params),
      db.query(listQuery, dataParams)
    ]);

    const total = countRes.rows[0]?.total || 0;

    return {
      summary: {
        totalReferredUsers: s.total_referred_users || 0,
        totalSignupBonusesCount: s.signup_bonus_count || 0,
        totalSignupBonusesUzs: Number(s.signup_bonus_uzs || 0),
        totalStarsBonusesCount: s.stars_bonus_count || 0,
        totalStarsBonusesUzs: Number(s.stars_bonus_uzs || 0),
        totalStarsBuyers: s.total_stars_buyers || 0,
        totalBonusPaidUzs: Number(s.total_bonus_paid_uzs || 0)
      },
      referrers: listRes.rows,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    };
  }

  /**
   * Admin Dashboard: Bitta referrer ning barcha do'stlari va bonus tranzaksiyalari
   */
  async getAdminReferrerDetail(referrerId) {
    const rid = Number(referrerId);
    const [refRes, friendsRes, bonusRes] = await Promise.all([
      db.query('SELECT telegram_id, username, first_name, balance_uzs, created_at FROM users WHERE telegram_id = $1', [rid]),
      db.query(`
        SELECT
          r.id AS referral_id,
          r.referred_id,
          r.status,
          r.signup_bonus_status,
          r.stars_bonus_status,
          r.stars_order_code,
          r.created_at,
          r.stars_completed_at,
          u.username,
          u.first_name,
          u.balance_uzs
        FROM referrals r
        JOIN users u ON u.telegram_id = r.referred_id
        WHERE r.referrer_id = $1
        ORDER BY r.created_at DESC
      `, [rid]),
      db.query(`
        SELECT b.*, u.username AS referred_username, u.first_name AS referred_first_name
        FROM bonus_transactions b
        LEFT JOIN users u ON u.telegram_id = b.referred_id
        WHERE b.user_id = $1
        ORDER BY b.created_at DESC
        LIMIT 100
      `, [rid])
    ]);

    if (refRes.rows.length === 0) return null;

    return {
      referrer: refRes.rows[0],
      friends: friendsRes.rows,
      bonusTransactions: bonusRes.rows
    };
  }
}

module.exports = new ReferralService();
module.exports.parseReferralCode = parseReferralCode;
module.exports.SIGNUP_BONUS_UZS = SIGNUP_BONUS_UZS;
module.exports.FIRST_STARS_BONUS_UZS = FIRST_STARS_BONUS_UZS;
