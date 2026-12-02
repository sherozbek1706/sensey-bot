/**
 * Referral va Bonus tizimi jadvallarini (referrals, bonus_transactions, pending_referrals, users.referred_by)
 * PostgreSQL bazasiga xavfsiz qo'shish (idempotent) migratsiya skripti.
 */
const db = require('../src/db');

async function main() {
  await db.initDatabase();
  const checkRes = await db.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('referrals', 'bonus_transactions', 'pending_referrals')
    ORDER BY table_name
  `);
  console.log('✅ Referral migratsiyasi muvaffaqiyatli yakunlandi! Jadvallar:', checkRes.rows.map(r => r.table_name).join(', '));
  await db.pool.end();
}

main().catch((err) => {
  console.error('❌ Referral migratsiya xatosi:', err);
  process.exit(1);
});
