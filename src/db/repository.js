const db = require('./index');

class Repository {
  /**
   * Foydalanuvchini olish yoki yangi ro'yxatdan o'tkazish
   */
  async getOrCreateUser(telegramId, username = '', firstName = '') {
    const id = Number(telegramId);
    const uname = String(username || '');
    const fname = String(firstName || '');

    const ins = await db.query(
      `INSERT INTO users (telegram_id, username, first_name, balance_uzs)
       VALUES ($1, $2, $3, 0)
       ON CONFLICT (telegram_id) DO NOTHING
       RETURNING *`,
      [id, uname, fname]
    );

    if (ins.rows.length > 0) {
      const created = ins.rows[0];
      created.isNew = true;
      return created;
    }

    const existingRes = await db.query('SELECT * FROM users WHERE telegram_id = $1', [id]);
    let user = existingRes.rows[0];

    if (user && ((uname && user.username !== uname) || (fname && user.first_name !== fname))) {
      const upd = await db.query(
        'UPDATE users SET username = $1, first_name = $2 WHERE telegram_id = $3 RETURNING *',
        [uname || user.username, fname || user.first_name, id]
      );
      user = upd.rows[0];
    }

    return user;
  }

  /**
   * Foydalanuvchini olish
   */
  async getUser(telegramId) {
    const res = await db.query('SELECT * FROM users WHERE telegram_id = $1', [Number(telegramId)]);
    return res.rows[0] || null;
  }

  /**
   * Barcha foydalanuvchi ID lari (Broadcast uchun)
   */
  async getAllUserIds() {
    const res = await db.query('SELECT telegram_id FROM users');
    return res.rows.map(r => r.telegram_id);
  }

  /**
   * Balansni atomik o'zgartirish (qo'shish yoki ayirish)
   */
  async adjustUserBalance(telegramId, amountUzs, type, paymentMethod = 'internal', details = '') {
    const uid = Number(telegramId);
    const delta = Math.round(Number(amountUzs));

    return db.withTransaction(async (client) => {
      const cur = await client.query('SELECT * FROM users WHERE telegram_id = $1 FOR UPDATE', [uid]);
      if (cur.rows.length === 0) throw new Error('Foydalanuvchi topilmadi');

      const newBalance = Number(cur.rows[0].balance_uzs) + delta;
      if (newBalance < 0) {
        throw new Error('Balans yetarli emas');
      }

      const upd = await client.query(
        'UPDATE users SET balance_uzs = balance_uzs + $1 WHERE telegram_id = $2 RETURNING *',
        [delta, uid]
      );

      await client.query(
        `INSERT INTO transactions (user_id, amount_uzs, type, payment_method, status, details)
         VALUES ($1, $2, $3, $4, 'completed', $5)`,
        [uid, Math.abs(delta), type, paymentMethod, details]
      );

      return upd.rows[0];
    });
  }

  /**
   * Yangi AI/Raqamli buyurtma yaratish
   */
  async createOrderRecord({ orderCode, userId, serviceId, serviceName, quantity, totalUzs, costUsd, deliveredProducts, resellerOrderId }) {
    const res = await db.query(
      `INSERT INTO orders (order_code, user_id, service_id, service_name, quantity, total_uzs, cost_usd, status, delivered_products, reseller_order_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'delivered', $8, $9)
       RETURNING *`,
      [
        orderCode,
        Number(userId),
        String(serviceId),
        serviceName,
        Number(quantity) || 1,
        Math.round(Number(totalUzs)),
        Number(costUsd) || 0,
        JSON.stringify(deliveredProducts || []),
        resellerOrderId ? String(resellerOrderId) : null
      ]
    );
    return res.rows[0];
  }

  /**
   * Foydalanuvchining oxirgi buyurtmalari
   */
  async getUserOrders(userId, limit = 10) {
    const res = await db.query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [Number(userId), Number(limit)]
    );
    return res.rows;
  }

  async getAllOrders(limit = 30) {
    const res = await db.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT $1', [Number(limit)]);
    return res.rows;
  }

  async getOrderByCode(orderCode) {
    const res = await db.query('SELECT * FROM orders WHERE order_code = $1', [orderCode]);
    return res.rows[0] || null;
  }

  /**
   * Kutilayotgan depozit tranzaksiyasi yaratish
   */
  async createPendingDeposit(userId, amountUzs, paymentMethod, details = '', externalId = null) {
    const res = await db.query(
      `INSERT INTO transactions (user_id, amount_uzs, type, payment_method, status, external_id, details)
       VALUES ($1, $2, 'deposit', $3, 'pending', $4, $5)
       RETURNING *`,
      [Number(userId), Math.round(Number(amountUzs)), paymentMethod, externalId, details]
    );
    return res.rows[0];
  }

  async setTransactionExternalId(txId, externalId, details = null) {
    const res = details !== null
      ? await db.query(
          'UPDATE transactions SET external_id = $1, details = $2 WHERE id = $3 RETURNING *',
          [externalId, details, Number(txId)]
        )
      : await db.query(
          'UPDATE transactions SET external_id = $1 WHERE id = $2 RETURNING *',
          [externalId, Number(txId)]
        );
    return res.rows[0] || null;
  }

  async getTransactionByExternalId(externalId) {
    const res = await db.query(
      'SELECT * FROM transactions WHERE external_id = $1 ORDER BY id DESC LIMIT 1',
      [String(externalId)]
    );
    return res.rows[0] || null;
  }

  /**
   * Idempotent depozit tasdiqlash
   */
  async confirmDepositIdempotent(txId, confirmedAmountUzs = null, extraDetails = null) {
    const id = Number(txId);
    return db.withTransaction(async (client) => {
      const exRes = await client.query('SELECT * FROM transactions WHERE id = $1 FOR UPDATE', [id]);
      const existing = exRes.rows[0];
      if (!existing) throw new Error('Tranzaksiya topilmadi');

      if (existing.status === 'completed') {
        return { tx: existing, alreadyCompleted: true, credited: false };
      }

      if (existing.status !== 'pending') {
        throw new Error(`Tranzaksiya holati tasdiqlash uchun yaroqsiz: ${existing.status}`);
      }

      const creditAmount = confirmedAmountUzs && Number(confirmedAmountUzs) > 0
        ? Math.round(Number(confirmedAmountUzs))
        : Number(existing.amount_uzs);

      const newDetails = extraDetails
        ? `${existing.details ? existing.details + ' | ' : ''}${extraDetails}`
        : existing.details;

      const updTx = await client.query(
        `UPDATE transactions
         SET status = 'completed', amount_uzs = $1, details = $2
         WHERE id = $3 AND status = 'pending'
         RETURNING *`,
        [creditAmount, newDetails, id]
      );

      if (updTx.rows.length !== 1) {
        const latest = await client.query('SELECT * FROM transactions WHERE id = $1', [id]);
        return {
          tx: latest.rows[0],
          alreadyCompleted: latest.rows[0]?.status === 'completed',
          credited: false
        };
      }

      await client.query(
        'UPDATE users SET balance_uzs = balance_uzs + $1 WHERE telegram_id = $2',
        [creditAmount, existing.user_id]
      );

      return { tx: updTx.rows[0], alreadyCompleted: false, credited: true };
    });
  }

  /**
   * Idempotent depozit rad etish
   */
  async rejectDepositIdempotent(txId, reason = '') {
    const id = Number(txId);
    const curRes = await db.query('SELECT * FROM transactions WHERE id = $1', [id]);
    const tx = curRes.rows[0];
    if (!tx) throw new Error('Tranzaksiya topilmadi');
    if (tx.status === 'completed') return { tx, ignored: true };
    if (tx.status !== 'pending') return { tx, alreadyRejected: true };

    const upd = await db.query(
      `UPDATE transactions SET status = 'rejected', details = $1 WHERE id = $2 AND status = 'pending' RETURNING *`,
      [reason || tx.details, id]
    );
    if (upd.rows.length === 1) {
      return { tx: upd.rows[0], rejected: true };
    }
    const latest = await db.query('SELECT * FROM transactions WHERE id = $1', [id]);
    return { tx: latest.rows[0], rejected: false };
  }

  async confirmDeposit(txId) {
    const res = await this.confirmDepositIdempotent(txId);
    if (res.alreadyCompleted) throw new Error('Kutilayotgan tranzaksiya topilmadi');
    return res.tx;
  }

  async rejectDeposit(txId, reason = '') {
    const res = await this.rejectDepositIdempotent(txId, reason);
    if (!res.rejected && !res.alreadyRejected) throw new Error('Kutilayotgan tranzaksiya topilmadi');
    return res.tx;
  }

  async getTransaction(txId) {
    const res = await db.query('SELECT * FROM transactions WHERE id = $1', [Number(txId)]);
    return res.rows[0] || null;
  }

  /**
   * Yangi SMM / Stars buyurtma yozish
   */
  async createSmmOrderRecord({ orderCode, userId, seensmsOrderId, serviceId, serviceName, targetLink, quantity, totalUzs, costUzs, profitUzs }) {
    const res = await db.query(
      `INSERT INTO smm_orders (order_code, user_id, seensms_order_id, service_id, service_name, target_link, quantity, total_uzs, cost_uzs, profit_uzs, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'In progress')
       RETURNING *`,
      [
        orderCode,
        Number(userId),
        Number(seensmsOrderId) || 0,
        Number(serviceId),
        serviceName,
        targetLink,
        Number(quantity) || 1,
        Math.round(Number(totalUzs)),
        Math.round(Number(costUzs) || 0),
        Math.round(Number(profitUzs) || 0)
      ]
    );
    return res.rows[0];
  }

  async markSmmOrderCompleted(orderCode) {
    await db.query("UPDATE smm_orders SET status = 'Completed' WHERE order_code = $1", [orderCode]);
  }

  async getUserSmmOrders(userId, limit = 10) {
    const res = await db.query(
      'SELECT * FROM smm_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [Number(userId), Number(limit)]
    );
    return res.rows;
  }

  async getAllSmmOrders(limit = 30) {
    const res = await db.query('SELECT * FROM smm_orders ORDER BY created_at DESC LIMIT $1', [Number(limit)]);
    return res.rows;
  }

  async updateSmmOrderStatus(seensmsOrderId, status, startCount = null, remains = null) {
    return db.query(
      `UPDATE smm_orders
       SET status = $1, start_count = COALESCE($2, start_count), remains = COALESCE($3, remains)
       WHERE seensms_order_id = $4`,
      [status, startCount, remains, Number(seensmsOrderId)]
    );
  }

  /**
   * Bugungi jami buyurtmalar soni (Toshkent vaqti bilan — kanal xabari uchun)
   */
  async getTodayTotalOrdersCount() {
    const tzNow = "(NOW() AT TIME ZONE 'Asia/Tashkent')::date";
    const [oRes, sRes, gRes] = await Promise.all([
      db.query(`SELECT COUNT(*)::int AS c FROM orders WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = ${tzNow}`),
      db.query(`SELECT COUNT(*)::int AS c FROM smm_orders WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = ${tzNow}`),
      db.query(`SELECT COUNT(*)::int AS c FROM gift_payments WHERE status = 'sent' AND (created_at AT TIME ZONE 'Asia/Tashkent')::date = ${tzNow}`).catch(() => ({ rows: [{ c: 0 }] }))
    ]);
    return (oRes.rows[0]?.c || 0) + (sRes.rows[0]?.c || 0) + (gRes.rows[0]?.c || 0);
  }

  /**
   * Admin uchun umumiy statistika
   */
  async getBotStats() {
    const [uRes, oRes, todayRes, smmRes] = await Promise.all([
      db.query('SELECT COUNT(*)::int AS count FROM users'),
      db.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover, COALESCE(SUM(cost_usd), 0) AS cost_usd FROM orders'),
      db.query("SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover FROM orders WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = (NOW() AT TIME ZONE 'Asia/Tashkent')::date"),
      db.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover, COALESCE(SUM(cost_uzs), 0) AS cost_uzs, COALESCE(SUM(profit_uzs), 0) AS profit_uzs FROM smm_orders')
    ]);

    const totalOrders = oRes.rows[0];
    const todayOrders = todayRes.rows[0];
    const smmStats = smmRes.rows[0];

    return {
      totalUsers: uRes.rows[0].count,
      totalOrders: totalOrders.count,
      totalTurnoverUzs: totalOrders.turnover,
      totalCostUsd: totalOrders.cost_usd,
      todayOrders: todayOrders.count,
      todayTurnoverUzs: todayOrders.turnover,
      smm: {
        totalOrders: smmStats.count,
        turnoverUzs: smmStats.turnover,
        costUzs: smmStats.cost_uzs,
        profitUzs: smmStats.profit_uzs
      }
    };
  }

  /**
   * Admin Dashboard uchun to'liq modulli ma'lumotlar
   */
  async getAdminDashboardData() {
    const tzNow = "(NOW() AT TIME ZONE 'Asia/Tashkent')";
    const periodQuery = async (sqlCondition) => {
      const [o, sm] = await Promise.all([
        db.query(`SELECT COUNT(*)::int AS c, COALESCE(SUM(total_uzs), 0) AS s FROM orders WHERE ${sqlCondition}`),
        db.query(`SELECT COUNT(*)::int AS c, COALESCE(SUM(total_uzs), 0) AS s FROM smm_orders WHERE ${sqlCondition}`)
      ]);
      return {
        count: (o.rows[0]?.c || 0) + (sm.rows[0]?.c || 0),
        turnoverUzs: Number(o.rows[0]?.s || 0) + Number(sm.rows[0]?.s || 0)
      };
    };

    const [
      stats,
      todayAgg,
      weekAgg,
      monthAgg,
      starsAggRes,
      aiOnlyAggRes,
      smmOnlyAggRes,
      depSummaryRes,
      depositsRes,
      usersRes,
      recentAiRes,
      recentSmmRes
    ] = await Promise.all([
      this.getBotStats(),
      periodQuery(`(created_at AT TIME ZONE 'Asia/Tashkent')::date = ${tzNow}::date`),
      periodQuery(`created_at >= NOW() - INTERVAL '7 days'`),
      periodQuery(`created_at >= NOW() - INTERVAL '30 days'`),
      db.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover, COALESCE(SUM(profit_uzs), 0) AS profit FROM smm_orders WHERE service_id IN (88888, 99999)'),
      db.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover FROM orders'),
      db.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(total_uzs), 0) AS turnover, COALESCE(SUM(profit_uzs), 0) AS profit FROM smm_orders WHERE service_id NOT IN (88888, 99999)'),
      db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0)::int AS "confirmedCount",
          COALESCE(SUM(CASE WHEN status = 'completed' THEN amount_uzs ELSE 0 END), 0) AS "confirmedUzs",
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0)::int AS "pendingCount",
          COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0)::int AS "rejectedCount"
        FROM transactions WHERE type = 'deposit'
      `),
      db.query(`
        SELECT t.id, t.user_id, t.amount_uzs, t.payment_method, t.status, t.details, t.created_at,
               u.first_name, u.username
        FROM transactions t
        LEFT JOIN users u ON u.telegram_id = t.user_id
        WHERE t.type = 'deposit'
        ORDER BY t.id DESC
        LIMIT 60
      `),
      db.query(`
        SELECT
          u.telegram_id,
          u.username,
          u.first_name,
          u.balance_uzs,
          u.created_at,
          CASE WHEN u.created_at >= NOW() - INTERVAL '24 hours' THEN 1 ELSE 0 END AS is_new,
          COALESCE(o.cnt, 0) + COALESCE(s.cnt, 0) AS orders_count,
          COALESCE(o.spent, 0) + COALESCE(s.spent, 0) AS total_spent_uzs
        FROM users u
        LEFT JOIN (
          SELECT user_id, COUNT(*)::int AS cnt, COALESCE(SUM(total_uzs), 0) AS spent FROM orders GROUP BY user_id
        ) o ON o.user_id = u.telegram_id
        LEFT JOIN (
          SELECT user_id, COUNT(*)::int AS cnt, COALESCE(SUM(total_uzs), 0) AS spent FROM smm_orders GROUP BY user_id
        ) s ON s.user_id = u.telegram_id
        ORDER BY u.created_at DESC
      `),
      db.query(`
        SELECT o.id, o.order_code, o.user_id, o.service_id, o.service_name, o.quantity, o.total_uzs, o.cost_usd, o.status, o.created_at,
               u.first_name, u.username
        FROM orders o
        LEFT JOIN users u ON u.telegram_id = o.user_id
        ORDER BY o.created_at DESC
        LIMIT 300
      `),
      db.query(`
        SELECT s.id, s.order_code, s.user_id, s.service_id, s.seensms_order_id, s.service_name, s.quantity, s.total_uzs, s.cost_uzs, s.profit_uzs, s.status, s.created_at,
               u.first_name, u.username
        FROM smm_orders s
        LEFT JOIN users u ON u.telegram_id = s.user_id
        ORDER BY s.created_at DESC
        LIMIT 300
      `)
    ]);

    return {
      stats,
      todayAgg,
      weekAgg,
      monthAgg,
      starsAgg: starsAggRes.rows[0],
      aiOnlyAgg: aiOnlyAggRes.rows[0],
      smmOnlyAgg: smmOnlyAggRes.rows[0],
      depSummary: depSummaryRes.rows[0],
      deposits: depositsRes.rows,
      users: usersRes.rows,
      recentOrders: {
        ai: recentAiRes.rows,
        smm: recentSmmRes.rows
      }
    };
  }

  /**
   * Admin: Qo'lda kiritilgan xarajat / balans to'ldirish yozuvini qo'shish
   */
  async addAdminExpense({ category, amountUzs, note = '', spentAt = null, createdBy = null }) {
    const allowed = new Set(['fragment', 'seensms', 'aivault', 'other']);
    const cleanCat = allowed.has(category) ? category : 'other';
    const amount = Math.round(Number(amountUzs));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Summa 0 dan katta bo\'lishi kerak');
    }
    const cleanNote = String(note || '').trim().slice(0, 300);
    const spentDate = spentAt ? new Date(spentAt) : new Date();
    const validSpentAt = isNaN(spentDate.getTime()) ? new Date() : spentDate;

    const { rows } = await db.query(
      `INSERT INTO admin_expenses (category, amount_uzs, note, spent_at, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [cleanCat, amount, cleanNote, validSpentAt, createdBy ? Number(createdBy) : null]
    );
    return rows[0];
  }

  /**
   * Admin: Qo'lda kiritilgan xarajatlar ro'yxati va yo'nalishlar bo'yicha savdo/foyda taqqoslash
   */
  async getAdminExpenses({ category = 'all', period = 'all', limit = 150, usdToUzsRate = 13000 } = {}) {
    function buildPeriodClause(colName) {
      if (period === 'today') {
        return `(${colName} AT TIME ZONE 'Asia/Tashkent')::date = (NOW() AT TIME ZONE 'Asia/Tashkent')::date`;
      }
      if (period === 'week') {
        return `${colName} >= NOW() - INTERVAL '7 days'`;
      }
      if (period === 'month') {
        return `${colName} >= NOW() - INTERVAL '30 days'`;
      }
      return '';
    }

    const expPeriodClause = buildPeriodClause('spent_at');
    const periodSql = expPeriodClause ? `WHERE ${expPeriodClause}` : '';

    const smmPeriodClause = buildPeriodClause('created_at');
    const smmPeriodSql = smmPeriodClause ? `AND ${smmPeriodClause}` : '';

    const aiPeriodClause = buildPeriodClause('created_at');
    const aiPeriodSql = aiPeriodClause ? `WHERE ${aiPeriodClause}` : '';

    const allowed = new Set(['fragment', 'seensms', 'aivault', 'other']);
    const itemConditions = expPeriodClause ? [expPeriodClause] : [];
    const params = [];
    if (allowed.has(category)) {
      params.push(category);
      itemConditions.push(`category = $${params.length}`);
    }
    const itemWhereSql = itemConditions.length > 0 ? `WHERE ${itemConditions.join(' AND ')}` : '';
    params.push(Math.min(300, Math.max(10, Number(limit) || 150)));

    const [aggRes, itemsRes, fragSalesRes, seenSalesRes, aiSalesRes] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int AS count,
          COALESCE(SUM(amount_uzs), 0) AS total_uzs,
          COALESCE(SUM(amount_uzs) FILTER (WHERE category = 'fragment'), 0) AS fragment_uzs,
          COALESCE(SUM(amount_uzs) FILTER (WHERE category = 'seensms'), 0) AS seensms_uzs,
          COALESCE(SUM(amount_uzs) FILTER (WHERE category = 'aivault'), 0) AS aivault_uzs,
          COALESCE(SUM(amount_uzs) FILTER (WHERE category = 'other'), 0) AS other_uzs
        FROM admin_expenses
        ${periodSql}
      `),
      db.query(`
        SELECT id, category, amount_uzs, note, spent_at, created_at
        FROM admin_expenses
        ${itemWhereSql}
        ORDER BY spent_at DESC, id DESC
        LIMIT $${params.length}
      `, params),
      db.query(`
        SELECT
          COUNT(*)::int AS orders_count,
          COALESCE(SUM(quantity) FILTER (WHERE service_id = 88888), 0)::bigint AS stars_qty,
          COUNT(*) FILTER (WHERE service_id = 99999)::int AS premium_count,
          COALESCE(SUM(total_uzs), 0) AS revenue_uzs,
          COALESCE(SUM(cost_uzs), 0) AS cost_uzs,
          COALESCE(SUM(profit_uzs), 0) AS profit_uzs
        FROM smm_orders
        WHERE service_id IN (88888, 99999)
          AND COALESCE(status, '') NOT IN ('Cancelled', 'Canceled', 'Refunded')
          ${smmPeriodSql}
      `),
      db.query(`
        SELECT
          COUNT(*)::int AS orders_count,
          COALESCE(SUM(total_uzs), 0) AS revenue_uzs,
          COALESCE(SUM(cost_uzs), 0) AS cost_uzs,
          COALESCE(SUM(profit_uzs), 0) AS profit_uzs
        FROM smm_orders
        WHERE (service_id IS NULL OR service_id NOT IN (88888, 99999))
          AND COALESCE(status, '') NOT IN ('Cancelled', 'Canceled', 'Refunded')
          ${smmPeriodSql}
      `),
      db.query(`
        SELECT
          COUNT(*)::int AS orders_count,
          COALESCE(SUM(total_uzs), 0) AS revenue_uzs,
          COALESCE(SUM(cost_usd), 0) AS cost_usd
        FROM orders
        ${aiPeriodSql}
      `)
    ]);

    const s = aggRes.rows[0] || {};
    const frag = fragSalesRes.rows[0] || {};
    const seen = seenSalesRes.rows[0] || {};
    const ai = aiSalesRes.rows[0] || {};

    const investedFragment = Number(s.fragment_uzs || 0);
    const investedSeen = Number(s.seensms_uzs || 0);
    const investedAi = Number(s.aivault_uzs || 0);
    const investedOther = Number(s.other_uzs || 0);
    const totalInvested = Number(s.total_uzs || 0);

    const fragRev = Number(frag.revenue_uzs || 0);
    const fragCost = Number(frag.cost_uzs || 0);
    const fragMargin = Number(frag.profit_uzs || 0);

    const seenRev = Number(seen.revenue_uzs || 0);
    const seenCost = Number(seen.cost_uzs || 0);
    const seenMargin = Number(seen.profit_uzs || 0);

    const aiRev = Number(ai.revenue_uzs || 0);
    const aiCostUzs = Math.round(Number(ai.cost_usd || 0) * Number(usdToUzsRate || 13000));
    const aiMargin = aiRev - aiCostUzs;

    const totalRevenue = fragRev + seenRev + aiRev;
    const totalOrderProfit = fragMargin + seenMargin + aiMargin;

    return {
      summary: {
        count: s.count || 0,
        totalUzs: totalInvested,
        totalRevenueUzs: totalRevenue,
        totalOrderProfitUzs: totalOrderProfit,
        netCashDiffUzs: totalRevenue - totalInvested,
        byCategory: {
          fragment: investedFragment,
          seensms: investedSeen,
          aivault: investedAi,
          other: investedOther
        }
      },
      providers: {
        fragment: {
          investedUzs: investedFragment,
          revenueUzs: fragRev,
          costUzs: fragCost,
          orderProfitUzs: fragMargin,
          netCashDiffUzs: fragRev - investedFragment,
          ordersCount: frag.orders_count || 0,
          starsQty: Number(frag.stars_qty || 0),
          premiumCount: frag.premium_count || 0
        },
        seensms: {
          investedUzs: investedSeen,
          revenueUzs: seenRev,
          costUzs: seenCost,
          orderProfitUzs: seenMargin,
          netCashDiffUzs: seenRev - investedSeen,
          ordersCount: seen.orders_count || 0
        },
        aivault: {
          investedUzs: investedAi,
          revenueUzs: aiRev,
          costUzs: aiCostUzs,
          orderProfitUzs: aiMargin,
          netCashDiffUzs: aiRev - investedAi,
          ordersCount: ai.orders_count || 0
        }
      },
      items: itemsRes.rows
    };
  }

  /**
   * Admin: Tanlangan yo'nalish (fragment, seensms, aivault) bo'yicha barcha kiritilgan pullar va sotilgan tranzaksiyalar
   */
  async getAdminProviderTransactions({ provider, period = 'all', usdToUzsRate = 13000, limit = 150 } = {}) {
    if (!['fragment', 'seensms', 'aivault'].includes(provider)) {
      throw new Error('Noto\'g\'ri yo\'nalish');
    }

    function buildPeriodClause(colName) {
      if (period === 'today') {
        return `(${colName} AT TIME ZONE 'Asia/Tashkent')::date = (NOW() AT TIME ZONE 'Asia/Tashkent')::date`;
      }
      if (period === 'week') return `${colName} >= NOW() - INTERVAL '7 days'`;
      if (period === 'month') return `${colName} >= NOW() - INTERVAL '30 days'`;
      return '';
    }

    const expPeriod = buildPeriodClause('spent_at');
    const ordPeriod = buildPeriodClause('o.created_at');
    const smmPeriod = buildPeriodClause('s.created_at');
    const rowLimit = Math.min(300, Math.max(10, Number(limit) || 150));

    const expensesQuery = db.query(`
      SELECT id, category, amount_uzs, note, spent_at, created_at
      FROM admin_expenses
      WHERE category = $1 ${expPeriod ? 'AND ' + expPeriod : ''}
      ORDER BY spent_at DESC, id DESC
      LIMIT $2
    `, [provider, rowLimit]);

    let ordersQuery;
    if (provider === 'fragment') {
      ordersQuery = db.query(`
        SELECT s.id, s.order_code, s.service_id, s.service_name, s.target_link, s.quantity,
               s.total_uzs, s.cost_uzs, s.profit_uzs, s.status, s.created_at,
               u.first_name, u.username, u.telegram_id AS user_id
        FROM smm_orders s
        LEFT JOIN users u ON u.telegram_id = s.user_id
        WHERE s.service_id IN (88888, 99999)
          AND COALESCE(s.status, '') NOT IN ('Cancelled', 'Canceled', 'Refunded')
          ${smmPeriod ? 'AND ' + smmPeriod : ''}
        ORDER BY s.created_at DESC
        LIMIT $1
      `, [rowLimit]);
    } else if (provider === 'seensms') {
      ordersQuery = db.query(`
        SELECT s.id, s.order_code, s.service_id, s.service_name, s.target_link, s.quantity,
               s.total_uzs, s.cost_uzs, s.profit_uzs, s.status, s.created_at,
               u.first_name, u.username, u.telegram_id AS user_id
        FROM smm_orders s
        LEFT JOIN users u ON u.telegram_id = s.user_id
        WHERE (s.service_id IS NULL OR s.service_id NOT IN (88888, 99999))
          AND COALESCE(s.status, '') NOT IN ('Cancelled', 'Canceled', 'Refunded')
          ${smmPeriod ? 'AND ' + smmPeriod : ''}
        ORDER BY s.created_at DESC
        LIMIT $1
      `, [rowLimit]);
    } else {
      ordersQuery = db.query(`
        SELECT o.id, o.order_code, o.service_id, o.service_name, o.quantity,
               o.total_uzs, o.cost_usd, o.status, o.created_at,
               u.first_name, u.username, u.telegram_id AS user_id
        FROM orders o
        LEFT JOIN users u ON u.telegram_id = o.user_id
        ${ordPeriod ? 'WHERE ' + ordPeriod : ''}
        ORDER BY o.created_at DESC
        LIMIT $1
      `, [rowLimit]);
    }

    const [expRes, ordRes] = await Promise.all([expensesQuery, ordersQuery]);
    const orders = ordRes.rows.map(o => {
      if (provider === 'aivault') {
        const costUzs = Math.round(Number(o.cost_usd || 0) * Number(usdToUzsRate || 13000));
        return {
          ...o,
          cost_uzs: costUzs,
          profit_uzs: Number(o.total_uzs || 0) - costUzs
        };
      }
      return o;
    });

    return {
      expenses: expRes.rows,
      orders
    };
  }

  /**
   * Admin: Xarajat yozuvini o'chirish
   */
  async deleteAdminExpense(id) {
    const expId = Number(id);
    if (!expId) throw new Error('Noto\'g\'ri ID');
    const { rows } = await db.query(
      'DELETE FROM admin_expenses WHERE id = $1 RETURNING id',
      [expId]
    );
    return rows.length > 0;
  }

  /**
   * Umumiy ilova sozlamasini o'qish
   */
  async getSetting(key, defaultValue = '') {
    const { rows } = await db.query(
      'SELECT value FROM app_settings WHERE key = $1',
      [String(key)]
    );
    return rows.length > 0 ? rows[0].value : defaultValue;
  }

  /**
   * Umumiy ilova sozlamasini saqlash
   */
  async setSetting(key, value) {
    await db.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [String(key), String(value)]
    );
    return String(value);
  }
}

module.exports = new Repository();
