require('dotenv').config({ override: true });

function starsPrice(name, unit = 'so‘m', defaultValue = 0) {
  const value = Number(process.env[name] || defaultValue);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} uchun musbat butun ${unit} yoki 0 kiriting`);
  }
  return value;
}

function parsePackagesList(envVal, defaultList) {
  if (!envVal) return defaultList;
  const parsed = String(envVal)
    .split(',')
    .map(v => parseInt(v.trim(), 10))
    .filter(v => !isNaN(v) && v >= 50);
  return parsed.length > 0 ? parsed : defaultList;
}

module.exports = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  pgSsl: process.env.PGSSL === 'true',
  botToken: process.env.BOT_TOKEN,
  disableBotPolling: process.env.DISABLE_BOT_POLLING === 'true',
  giftExtraStars: starsPrice('GIFT_EXTRA_STARS', 'Stars'),
  giftBalanceCheckout: (process.env.GIFT_PAYMENT_MODE || 'balance').trim().toLowerCase() !== 'stars',
  giftBase50Uzs: starsPrice('GIFT_BASE_50_UZS'),
  giftExtraFeeUzs: starsPrice('GIFT_EXTRA_FEE_UZS', 'so‘m', 400),
  giftSender: {
    apiId: Number(process.env.GIFT_API_ID),
    apiHash: (process.env.GIFT_API_HASH || '').trim(),
    userId: Number(process.env.GIFT_SENDER_ID),
    session: (process.env.GIFT_SENDER_SESSION || '').trim()
  },
  adminId: process.env.ADMIN_ID ? Number(process.env.ADMIN_ID) : 1118457274,
  adminUsername: (process.env.ADMIN_USERNAME || 'senseyboy_admin').replace(/^@+/, ''),
  resellerApi: {
    baseUrl: process.env.AIVAULTHUB_BASE_URL || 'https://reseller.aivaulthub.store',
    apiKey: process.env.AIVAULTHUB_API_KEY || 'rsk_vgDZjLFNugRlRqNB0VBtneToMzUNlDTyvVAe4zeEtX0'
  },
  seenSms: {
    baseUrl: process.env.SEENSMS_BASE_URL || 'https://seensms.uz/api/v1',
    apiKey: process.env.SEENSMS_API_KEY || 'TUJxv3Vh0jWztlIEi28jZfx2EEQyQcRQ',
    profitMultiplier: Number(process.env.SEENSMS_PROFIT_MULTIPLIER) || 1.5,
    starsProfitMultiplier: Number(process.env.STARS_PROFIT_MULTIPLIER) || 1.15
  },
  fragment: {
    // 'direct' = to'g'ridan-to'g'ri fragment.com + TON hamyon, 'fragment_api_uz' = fragment-api.uz orqali
    mode: (process.env.FRAGMENT_MODE || 'direct').trim().toLowerCase(),
    stelSsid: (process.env.FRAGMENT_STEL_SSID || '').trim(),
    stelToken: (process.env.FRAGMENT_STEL_TOKEN || '').trim(),
    stelTonToken: (process.env.FRAGMENT_STEL_TON_TOKEN || '').trim(),
    stelDt: (process.env.FRAGMENT_STEL_DT || '-300').trim(),
    showSender: process.env.FRAGMENT_SHOW_SENDER === '1' || process.env.FRAGMENT_SHOW_SENDER === 'true',

    // TON Hamyon sozlamalari (V5R1 / W5R1 yoki V4R2)
    walletMnemonic: (process.env.FRAGMENT_WALLET_MNEMONIC || '').trim(),
    walletVersion: (process.env.FRAGMENT_WALLET_VERSION || 'V5R1').trim().toUpperCase(),
    walletAddress: (process.env.FRAGMENT_WALLET_ADDRESS || '').trim(),
    toncenterApiKey: (process.env.TONCENTER_API_KEY || '').trim(),

    // Zaxira sifatida fragment-api.uz sozlamalari
    apiUzBaseUrl: (process.env.FRAGMENT_API_UZ_URL || 'https://fragment-api.uz/api/v1').trim(),
    apiUzKey: (process.env.FRAGMENT_API_UZ_KEY || '').trim(),

    // Foyda va narx sozlamalari (.env orqali boshqariladi)
    starsSell50Uzs: starsPrice('STARS_SELL_50_UZS'),
    starsBuy50Uzs: starsPrice('STARS_BUY_50_UZS'),
    starsProfitMultiplier: Number(process.env.STARS_PROFIT_MULTIPLIER ?? 1.15),
    premiumProfitMultiplier: Number(process.env.PREMIUM_PROFIT_MULTIPLIER ?? process.env.STARS_PROFIT_MULTIPLIER ?? 1.15),
    starsExtraFeeUzs: Number(process.env.STARS_EXTRA_FEE_UZS) || 0,
    premiumExtraFeeUzs: Number(process.env.PREMIUM_EXTRA_FEE_UZS) || 0,
    tonToUzsRate: Number(process.env.TON_TO_UZS_RATE) || 0,
    starsPackages: parsePackagesList(
      process.env.STARS_PACKAGES,
      [50, 75, 100, 150, 200, 500, 1000]
    ),
    minCustomStars: Number(process.env.STARS_MIN_CUSTOM) || 50,
    maxCustomStars: Number(process.env.STARS_MAX_CUSTOM) || 1000000
  },
  currency: {
    usdToUzsRate: Number(process.env.USD_TO_UZS_RATE) || 13000,
    profitMultiplier: Number(process.env.DEFAULT_PROFIT_MULTIPLIER) || 3.0
  },
  paymentCard: {
    number: process.env.PAYMENT_CARD_NUMBER || '8600 0000 0000 0000',
    holder: process.env.PAYMENT_CARD_HOLDER || 'ISMI FAMILIYASI'
  },
  mirpay: {
    baseUrl: (process.env.MIRPAY_BASE_URL || 'https://mirpay.uz').trim().replace(/\/+$/, ''),
    kassaId: Number(process.env.MIRPAY_KASSA_ID) || 0,
    apiKey: (process.env.MIRPAY_API_KEY || '').trim(),
    callbackSecret: (process.env.MIRPAY_CALLBACK_SECRET || '').trim(),
    secretKeyV3: (process.env.MIRPAY_SECRET_KEY || '').trim(),
    webhookSecretV3: (process.env.MIRPAY_WEBHOOK_SECRET || '').trim()
  },
  salesChannelId: process.env.SALES_CHANNEL_ID || '',
  instagramProfileUrl: (process.env.INSTAGRAM_PROFILE_URL || process.env.INSTAGRAM_PROMO_URL || 'https://www.instagram.com/reel/DhU_H__BZfN/').trim(),
  webappUrl: process.env.WEBAPP_URL || process.env.RENDER_EXTERNAL_URL || '',
  wheel: {
    instagramUrl: (process.env.INSTAGRAM_PROMO_URL || 'https://www.instagram.com/reel/DhU_H__BZfN/').trim(),
    prizePoolUzs: Number(process.env.WHEEL_PRIZE_POOL_UZS) || 100000,
    ticketsPerStory: Number(process.env.WHEEL_TICKETS_PER_STORY) || 2,
    reviewMinutes: Number(process.env.WHEEL_REVIEW_MINUTES) || 15,
    maxStoryClaims: Number(process.env.WHEEL_MAX_STORY_CLAIMS) || 1
  }
};
