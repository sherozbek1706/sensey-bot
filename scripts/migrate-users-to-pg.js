/**
 * SQLite (`data/sensey_bot.sqlite` yoki `data/initial_snapshot.json`) dan
 * FAQAT foydalanuvchilar (`users`) va ularning balanslarini (`balance_uzs`)
 * PostgreSQL bazasiga ko'chirish skripti.
 * Eski buyurtmalar va tranzaksiyalar ko'chirilmaydi (toza boshlash uchun).
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');

function loadUsersFromSqliteOrSnapshot() {
  const dataDir = process.env.DATA_DIR || path.join(__dirname, '../data');
  const sqlitePath = path.join(dataDir, 'sensey_bot.sqlite');
  const snapshotPath = path.join(__dirname, '../data/initial_snapshot.json');

  if (fs.existsSync(sqlitePath)) {
    let sqlite;
    try {
      const BetterSqlite3 = require('better-sqlite3');
      sqlite = new BetterSqlite3(sqlitePath, { readonly: true });
    } catch (e) {
      const { DatabaseSync } = require('node:sqlite');
      sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
    }
    const rows = sqlite.prepare('SELECT telegram_id, username, first_name, balance_uzs, is_blocked, created_at FROM users').all();
    if (typeof sqlite.close === 'function') sqlite.close();
    console.log(`📂 SQLite dan ${rows.length} ta foydalanuvchi o'qildi (${sqlitePath})`);
    return rows;
  }

  if (fs.existsSync(snapshotPath)) {
    const snap = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const rows = Array.isArray(snap.users) ? snap.users : [];
    console.log(`📂 Snapshot dan ${rows.length} ta foydalanuvchi o'qildi (${snapshotPath})`);
    return rows;
  }

  throw new Error('SQLite bazasi ham, initial_snapshot.json ham topilmadi!');
}

async function main() {
  await db.initDatabase();
  const users = loadUsersFromSqliteOrSnapshot();

  let migrated = 0;
  let totalBalance = 0;

  await db.withTransaction(async (client) => {
    for (const u of users) {
      const uid = Number(u.telegram_id);
      if (!uid) continue;
      const bal = Math.max(0, Math.round(Number(u.balance_uzs) || 0));
      const blocked = Number(u.is_blocked) || 0;
      const createdAt = u.created_at ? new Date(u.created_at) : new Date();

      await client.query(
        `INSERT INTO users (telegram_id, username, first_name, balance_uzs, is_blocked, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (telegram_id) DO UPDATE SET
           username = COALESCE(NULLIF(EXCLUDED.username, ''), users.username),
           first_name = COALESCE(NULLIF(EXCLUDED.first_name, ''), users.first_name),
           balance_uzs = EXCLUDED.balance_uzs,
           is_blocked = EXCLUDED.is_blocked`,
        [uid, String(u.username || ''), String(u.first_name || ''), bal, blocked, isNaN(createdAt.getTime()) ? new Date() : createdAt]
      );
      migrated++;
      totalBalance += bal;
    }
  });

  console.log(`✅ PostgreSQL ga ${migrated} ta foydalanuvchi muvaffaqiyatli ko'chirildi!`);
  console.log(`💰 Jami ko'chirilgan foydalanuvchilar balansi: ${new Intl.NumberFormat('uz-UZ').format(totalBalance)} so'm`);
  await db.pool.end();
}

main().catch((err) => {
  console.error('❌ Migratsiya xatosi:', err);
  process.exit(1);
});
