const crypto = require('crypto');
const config = require('../../config');

/**
 * Telegram WebApp initData HMAC-SHA256 imzosini tekshirish
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
function verifyTelegramInitData(initDataRaw, botToken = config.botToken, maxAgeSeconds = 86400) {
  if (!initDataRaw || !botToken) return null;

  try {
    const params = new URLSearchParams(String(initDataRaw));
    const hash = params.get('hash');
    if (!hash) return null;

    const pairs = [];
    for (const [k, v] of params.entries()) {
      if (k !== 'hash') pairs.push([k, v]);
    }
    pairs.sort((a, b) => a[0].localeCompare(b[0]));
    const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    const expectedHex = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const hashBuf = Buffer.from(hash.toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
    if (hashBuf.length !== expBuf.length || !crypto.timingSafeEqual(hashBuf, expBuf)) {
      return null;
    }

    const authDate = Number(params.get('auth_date') || 0);
    if (maxAgeSeconds > 0 && authDate > 0) {
      const age = Math.floor(Date.now() / 1000) - authDate;
      if (age > maxAgeSeconds) return null;
    }

    const userJson = params.get('user');
    const user = userJson ? JSON.parse(userJson) : null;
    if (!user || !user.id) return null;

    return {
      userId: Number(user.id),
      username: user.username || '',
      firstName: user.first_name || '',
      startParam: params.get('start_param') || '',
      authDate
    };
  } catch (e) {
    return null;
  }
}

/**
 * WebApp API so'rovlaridan foydalanuvchini aniqlash va initData imzosini tekshirish.
 * requireVerified = true bo'lsa, production muhitda yaroqli initData talab qilinadi.
 */
function resolveWebAppUser(req, { requireVerified = false } = {}) {
  const initData = req.get('X-Telegram-Init-Data') || req.body?.initData || req.query?.initData || '';
  const isLocal = ['localhost', '127.0.0.1'].includes(req.hostname);

  if (initData) {
    const parsed = verifyTelegramInitData(initData, config.botToken);
    if (!parsed) {
      const err = new Error('Telegram WebApp imzosi (initData) yaroqsiz');
      err.status = 401;
      throw err;
    }

    const claimedId = Number(req.query?.user_id || req.body?.userId || req.body?.adminId || 0);
    if (claimedId && claimedId !== parsed.userId) {
      const err = new Error('Foydalanuvchi identifikatori mos emas');
      err.status = 403;
      throw err;
    }

    return {
      ...parsed,
      verified: true,
      isLocal
    };
  }

  if (requireVerified && !isLocal && config.nodeEnv === 'production' && process.env.ALLOW_UNVERIFIED_WEBAPP !== 'true') {
    const err = new Error('Telegram WebApp autentifikatsiyasi talab qilinadi');
    err.status = 401;
    throw err;
  }

  const fallbackId = Number(
    req.query?.user_id
    || req.body?.userId
    || req.body?.adminId
    || (isLocal ? config.adminId : 0)
  );

  if (!fallbackId) {
    const err = new Error('Telegram user_id aniqlanmadi');
    err.status = 400;
    throw err;
  }

  return {
    userId: fallbackId,
    username: req.query?.username || req.body?.username || '',
    firstName: req.query?.first_name || req.body?.firstName || '',
    startParam: req.body?.startParam || req.query?.startParam || '',
    verified: false,
    isLocal
  };
}

module.exports = {
  verifyTelegramInitData,
  resolveWebAppUser
};
