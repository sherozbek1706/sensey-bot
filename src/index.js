const config = require('./config');
const db = require('./db');
const { createBot } = require('./bot');
const { createApp } = require('./server/app');

async function bootstrap() {
  console.log('---------------------------------------------------------');
  console.log('🚀 Sensey Telegram Shop Bot tizimi ishga tushirilmoqda...');
  console.log('---------------------------------------------------------');

  // 0. PostgreSQL jadvallarini yaratish va ulanishni tekshirish
  await db.initDatabase();

  // 1. Bot nusxasini yaratish
  const bot = createBot();

  // 2. Express HTTP Serverni ishga tushirish
  const app = createApp(bot);
  const server = app.listen(config.port, () => {
    console.log(`🌍 Express API server ishlamoqda: http://localhost:${config.port}`);
    console.log(`🏥 Health check holati: http://localhost:${config.port}/health`);
  });

  // 2. Botni ishga tushirish
  if (bot && !config.disableBotPolling) {
    try {
      const me = await bot.telegram.getMe();
      console.log(`🤖 Telegram Bot faol: @${me.username} (${me.first_name})`);
      // Preserve payment updates received during a restart.
      require('./services/giftService').startRecovery(bot.telegram);
      bot.launch({ dropPendingUpdates: false }).catch((err) => {
        console.error('❌ Bot polling xatosi:', err.message);
      });
      console.log('✅ Polling muvaffaqiyatli boshlandi!');
      console.log('---------------------------------------------------------');
    } catch (err) {
      console.error('❌ Botni ishga tushirishda xatolik:', err.message);
    }
  } else if (config.disableBotPolling) {
    console.log('ℹ️ DISABLE_BOT_POLLING=true: Lokal WebApp test rejimi (Telegram bot polling o\'chirilgan, serverdagi botga xalaqit bermaydi).');
    console.log('---------------------------------------------------------');
  } else {
    console.log('💡 Eslatma: Telegram botni to\'liq ishga tushirish uchun .env faylida BOT_TOKEN ni belgilang.');
    console.log('---------------------------------------------------------');
  }

  // To'xtash signallarini to'g'ri qayta ishlash
  const stopHandler = () => {
    console.log('\nTizim to\'xtatilmoqda...');
    if (bot) bot.stop('SIGINT');
    server.close(() => {
      console.log('Server to\'xtatildi.');
      process.exit(0);
    });
  };

  process.once('SIGINT', stopHandler);
  process.once('SIGTERM', stopHandler);
}

bootstrap().catch((err) => {
  console.error('Boshlang\'ich yuklashda kutilmagan xato:', err);
  process.exit(1);
});
