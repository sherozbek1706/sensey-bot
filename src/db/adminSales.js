const db = require('./index');

// Only paid sales in UZS. Deposits, gift top-ups and the Stars used to send a gift are not sales.
async function getAdminSales() {
  const { rows } = await db.query(`
    WITH sales AS (
      SELECT created_at, 'ai' AS kind, total_uzs AS amount, 0 AS stars, 0 AS profit
      FROM orders WHERE lower(status) IN ('delivered', 'completed', 'paid')
      UNION ALL
      SELECT created_at,
        CASE service_id WHEN 88888 THEN 'stars' WHEN 99999 THEN 'premium' ELSE 'smm' END,
        total_uzs, CASE WHEN service_id = 88888 THEN quantity ELSE 0 END, profit_uzs
      FROM smm_orders
      WHERE lower(status) IN ('completed', 'delivered', 'paid', 'in progress', 'processing', 'partial')
      UNION ALL
      SELECT created_at, 'gifts', amount, 0, 0
      FROM gift_payments WHERE status = 'sent' AND currency = 'UZS'
    ), daily AS (
      SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS day, kind,
        COUNT(*) AS count, SUM(amount) AS turnover, SUM(stars) AS stars, SUM(profit) AS profit
      FROM sales GROUP BY 1, 2
    )
    SELECT to_char(clock.today, 'YYYY-MM-DD') AS today, to_char(day, 'YYYY-MM-DD') AS date,
      clock.today - day AS age, kind, count, turnover, stars, profit
    FROM (SELECT (NOW() AT TIME ZONE 'Asia/Tashkent')::date AS today) clock
    LEFT JOIN daily ON day <= clock.today
    ORDER BY day
  `);

  const empty = () => ({ count: 0, turnoverUzs: 0, starsQty: 0, starsUzs: 0 });
  const total = empty(), today = empty(), week = empty(), month = empty();
  const categories = {};
  for (const kind of ['stars', 'premium', 'smm', 'ai', 'gifts']) {
    categories[kind] = { count: 0, turnoverUzs: 0, profitUzs: 0 };
  }
  const daily = [];
  for (const row of rows) {
    if (!row.date) continue;
    if (daily.at(-1)?.date !== row.date) daily.push({ date: row.date, ...empty() });
    const category = categories[row.kind];
    category.count += row.count;
    category.turnoverUzs += row.turnover || 0;
    category.profitUzs += row.profit || 0;
    const buckets = [daily.at(-1), total];
    if (row.age === 0) buckets.push(today);
    if (row.age < 7) buckets.push(week);
    if (row.age < 30) buckets.push(month);
    for (const bucket of buckets) {
      bucket.count += row.count;
      bucket.turnoverUzs += row.turnover || 0;
      bucket.starsQty += row.stars || 0;
      if (row.kind === 'stars') bucket.starsUzs += row.turnover || 0;
    }
  }
  return {
    asOf: rows[0].today, daily, today, week, month,
    totalUzs: total.turnoverUzs, totalOrders: total.count, totalStars: total.starsQty,
    ...categories
  };
}

module.exports = { getAdminSales };
