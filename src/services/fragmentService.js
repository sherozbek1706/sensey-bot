const axios = require('axios');
const https = require('https');
const dns = require('dns');
const { WalletContractV5R1, WalletContractV4, internal, external, beginCell, storeMessage, SendMode } = require('@ton/ton');
const { Cell } = require('@ton/core');
const { mnemonicToPrivateKey } = require('@ton/crypto');
const config = require('../config');

try {
  if (typeof dns.setDefaultResultOrder === 'function') {
    dns.setDefaultResultOrder('ipv4first');
  }
} catch (e) {}

const fallbackResolver = new dns.Resolver();
try {
  fallbackResolver.setServers(['1.1.1.1', '8.8.8.8']);
} catch (e) {}

const fragmentHttpsAgent = new https.Agent({
  keepAlive: true,
  family: 4,
  lookup: (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, family: 4 }, (err, address, family) => {
      if (!err && address) {
        return callback(null, address, family || 4);
      }
      fallbackResolver.resolve4(hostname, (resErr, addresses) => {
        if (!resErr && addresses && addresses.length > 0) {
          if (options && options.all) {
            return callback(null, addresses.map(a => ({ address: a, family: 4 })));
          }
          return callback(null, addresses[0], 4);
        }
        return callback(err || resErr);
      });
    });
  }
});

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function cleanTelegramUsername(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^(t\.me|telegram\.me)\//i, '')
    .split(/[/?#\s]/)[0]
    .replace(/^@+/, '')
    .trim();
}

function translateFragmentError(errMsg = '') {
  const msg = String(errMsg || '').trim();
  const lower = msg.toLowerCase();
  if (!msg) return 'Bunday Telegram @username topilmadi';
  if (lower.includes('already has') || lower.includes('already subscribed')) {
    return 'Bu foydalanuvchida Telegram Premium allaqachon faol';
  }
  if (lower.includes('assigned to a user') || lower.includes('no telegram users found') || lower.includes('not found')) {
    return 'Bunday shaxsiy @username topilmadi (kanal yoki noto\'g\'ri username)';
  }
  if (lower.includes('too many') || lower.includes('flood')) {
    return 'So\'rovlar ko\'payib ketdi, birozdan so\'ng urinib ko\'ring';
  }
  return msg;
}

function extractImgSrc(photoHtml = '') {
  const m = String(photoHtml).match(/src="([^"]+)"/i) || String(photoHtml).match(/src=\\?"([^"\\]+)\\?"/i);
  if (!m) return '';
  return m[1].replace(/\\\//g, '/');
}

function parsePayloadCell(b64) {
  if (!b64) return undefined;
  let norm = String(b64).trim().replace(/-/g, '+').replace(/_/g, '/');
  while (norm.length % 4 !== 0) norm += '=';
  return Cell.fromBoc(Buffer.from(norm, 'base64'))[0];
}

function extractRefFromPayload(cell) {
  try {
    if (!cell) return '';
    const slice = cell.beginParse();
    if (slice.remainingBits >= 32) {
      const op = slice.loadUint(32);
      if (op === 0) {
        const comment = slice.loadStringTail();
        const refMatch = comment.match(/Ref#([A-Za-z0-9_-]+)/);
        return refMatch ? refMatch[1] : comment.replace(/\s+/g, ' ').trim();
      }
    }
  } catch (e) {}
  return '';
}

class FragmentService {
  constructor() {
    this.sessionCache = {
      hash: null,
      tonRate: 0.94, // 1 TON = X USD (Fragment live rate)
      accountName: null,
      connectedWalletRaw: null,
      premiumPackagesRaw: null,
      lastFetched: 0
    };
    this.sessionTTL = 4 * 60 * 1000; // 4 daqiqa kesh
  }

  /**
   * Foyda koeffitsientini normallashtirish:
   * - 1.15 -> 1.15 (+15%)
   * - 0.15 -> 1.15 (+15%)
   * - 15   -> 1.15 (+15%)
   * - 0    -> 1.00 (0%)
   */
  normalizeMultiplier(rawVal, fallback = 1.15) {
    const num = Number(rawVal);
    if (isNaN(num) || num < 0) return fallback;
    if (num === 0) return 1.0;
    if (num > 0 && num < 1) return 1 + num;
    if (num >= 5) return 1 + num / 100;
    return num;
  }

  getStarsMultiplier() {
    return this.normalizeMultiplier(config.fragment.starsProfitMultiplier, 1.15);
  }

  getPremiumMultiplier() {
    return this.normalizeMultiplier(config.fragment.premiumProfitMultiplier, this.getStarsMultiplier());
  }

  getCookieHeader() {
    const { stelSsid, stelToken, stelTonToken, stelDt } = config.fragment;
    const parts = [];
    if (stelSsid) parts.push(`stel_ssid=${stelSsid}`);
    if (stelToken) parts.push(`stel_token=${stelToken}`);
    if (stelTonToken) parts.push(`stel_ton_token=${stelTonToken}`);
    parts.push(`stel_dt=${stelDt || '-300'}`);
    return parts.join('; ');
  }

  hasDirectCookies() {
    return Boolean(config.fragment.stelSsid && config.fragment.stelToken);
  }

  /**
   * Fragment.com sahifasidan joriy `hash`, `tonRate` va Premium paket narxlarini olish
   */
  async ensureSession(force = false) {
    const now = Date.now();
    if (
      !force &&
      this.sessionCache.hash &&
      this.sessionCache.premiumPackagesRaw &&
      now - this.sessionCache.lastFetched < this.sessionTTL
    ) {
      return this.sessionCache;
    }

    const headers = {
      Cookie: this.getCookieHeader(),
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    };

    const [starsHtmlRes, premHtmlRes] = await Promise.all([
      axios.get('https://fragment.com/stars/buy', { headers, httpsAgent: fragmentHttpsAgent, timeout: 15000 }),
      axios.get('https://fragment.com/premium/gift', { headers, httpsAgent: fragmentHttpsAgent, timeout: 15000 }).catch(() => null)
    ]);

    const starsHtml = String(starsHtmlRes.data || '');
    const premHtml = premHtmlRes ? String(premHtmlRes.data || '') : '';

    // 1. apiUrl hash ni ajratib olish
    const hashMatch = starsHtml.match(/"apiUrl"\s*:\s*"\\?\/api\?hash=([a-zA-Z0-9_-]+)"/);
    if (!hashMatch) {
      throw new Error('Fragment.com hash topilmadi. Cookie (stel_ssid / stel_token) ma\'lumotlarini tekshiring.');
    }
    const hash = hashMatch[1];

    // 2. tonRate (1 TON necha USD) ni ajratib olish
    const rateMatch = starsHtml.match(/"tonRate"\s*:\s*([0-9.]+)/);
    const tonRate = rateMatch ? parseFloat(rateMatch[1]) : 0.94;

    // 3. Foydalanuvchi ismi va ulangan hamyonni ajratib olish
    const nameMatch = starsHtml.match(/"myself"\s*:\s*true[^}]*"name"\s*:\s*"([^"]+)"/);
    const accountName = nameMatch ? decodeHtmlEntities(nameMatch[1]) : null;

    const walletInitMatch = starsHtml.match(/Wallet\.init\(\{"address"\s*:\s*"([^"]+)"/);
    const connectedWalletRaw = walletInitMatch ? walletInitMatch[1] : null;

    // 4. Premium 3, 6, 12 oylik paketlarni HTML'dan o'qish
    const premiumPackagesRaw = this._parsePremiumPackagesFromHtml(premHtml, tonRate);

    this.sessionCache = {
      hash,
      tonRate: tonRate > 0 ? tonRate : 0.94,
      accountName,
      connectedWalletRaw,
      premiumPackagesRaw,
      lastFetched: now
    };

    return this.sessionCache;
  }

  _parsePremiumPackagesFromHtml(html, tonRate) {
    const defaults = [
      { months: 3, usd: 11.99, ton: Number((11.99 / tonRate).toFixed(4)) },
      { months: 6, usd: 15.99, ton: Number((15.99 / tonRate).toFixed(4)) },
      { months: 12, usd: 28.99, ton: Number((28.99 / tonRate).toFixed(4)) }
    ];

    if (!html) return defaults;

    try {
      const results = [];
      const blockRegex = /<input[^>]+name="months"[^>]+value="(\d+)"[^>]*>[\s\S]*?<\/label>/gi;
      let match;
      while ((match = blockRegex.exec(html)) !== null) {
        const months = parseInt(match[1], 10);
        const block = match[0];

        // TON qiymati: <div class="tm-value icon-before icon-ton">30<span class="mini-frac">.82</span></div>
        const tonMatch = block.match(/icon-ton">([0-9,]+)(?:<span[^>]*>(\.[0-9]+)<\/span>)?/i);
        let ton = 0;
        if (tonMatch) {
          ton = parseFloat((tonMatch[1].replace(/,/g, '') + (tonMatch[2] || '')).trim());
        }

        // USD qiymati: <div class="tm-radio-desc">&#036;28.99</div>
        const usdMatch = block.match(/tm-radio-desc">(?:&#036;|\$)?\s*([0-9.,]+)/i);
        let usd = 0;
        if (usdMatch) {
          usd = parseFloat(usdMatch[1].replace(/,/g, '').trim());
        }

        if (months && (ton > 0 || usd > 0)) {
          if (!usd && ton > 0) usd = Number((ton * tonRate).toFixed(2));
          if (!ton && usd > 0) ton = Number((usd / tonRate).toFixed(4));
          results.push({ months, ton, usd });
        }
      }

      if (results.length > 0) {
        results.sort((a, b) => a.months - b.months);
        return results;
      }
    } catch (e) {
      console.warn('[FragmentService] Premium HTML parse warning:', e.message);
    }

    return defaults;
  }

  /**
   * Fragment.com /api?hash=... ga POST so'rov yuborish
   */
  async apiRequest(method, params = {}, refererPath = '/stars/buy', retried = false) {
    const session = await this.ensureSession(retried);
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        form.append(k, String(v));
      }
    }
    form.append('method', method);

    const response = await axios.post(`https://fragment.com/api?hash=${session.hash}`, form.toString(), {
      headers: {
        Cookie: this.getCookieHeader(),
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://fragment.com',
        Referer: `https://fragment.com${refererPath}`,
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      },
      httpsAgent: fragmentHttpsAgent,
      timeout: 15000
    });

    const data = response.data;
    if (data && data.error && !retried && /access|expired|hash|session/i.test(String(data.error))) {
      return this.apiRequest(method, params, refererPath, true);
    }

    return data;
  }

  /**
   * 50 Stars uchun sotuv bazasi. 0 bo‘lsa, valyuta kursidan hisoblanadi.
   */
  getStarsSaleBase50() {
    const { starsSell50Uzs, starsBuy50Uzs } = config.fragment;
    return starsSell50Uzs || starsBuy50Uzs * this.getStarsMultiplier();
  }

  calculateStarsPackagePricing(quantity, tonRate = 0.94) {
    const qty = Number(quantity);
    // Fragment.com rasmiy narxi: 1 Star = $0.015 USD
    const usd = Number((qty * 0.015).toFixed(4));
    const ton = Number((usd / (tonRate > 0 ? tonRate : 0.94)).toFixed(4));

    const usdToUzs = Number(config.currency.usdToUzsRate) || 13000;
    const customTonToUzs = Number(config.fragment.tonToUzsRate) || 0;

    const { starsBuy50Uzs, starsSell50Uzs } = config.fragment;
    const wholesalePrice = starsBuy50Uzs
      ? Math.round(qty * starsBuy50Uzs / 50)
      : customTonToUzs > 0
        ? Math.round(ton * customTonToUzs)
        : Math.round(usd * usdToUzs);

    const base50 = this.getStarsSaleBase50();
    const extraFee = starsSell50Uzs ? 0 : config.fragment.starsExtraFeeUzs;
    const sale = base50 ? qty * base50 / 50 : wholesalePrice * this.getStarsMultiplier();
    const retailPrice = starsSell50Uzs ? Math.round(sale) : Math.round((sale + extraFee) / 100) * 100;
    const profit = retailPrice - wholesalePrice;

    return {
      quantity: qty,
      priceUsd: usd,
      priceTon: ton,
      wholesalePrice,
      retailPrice,
      profit
    };
  }

  calculatePremiumPackagePricing(pkg, tonRate = 0.94) {
    const months = Number(pkg.months);
    const usd = Number(pkg.usd);
    const ton = Number(pkg.ton || (usd / (tonRate > 0 ? tonRate : 0.94)).toFixed(4));

    const usdToUzs = Number(config.currency.usdToUzsRate) || 13000;
    const customTonToUzs = Number(config.fragment.tonToUzsRate) || 0;

    const wholesalePrice = customTonToUzs > 0
      ? Math.round(ton * customTonToUzs)
      : Math.round(usd * usdToUzs);

    const mult = this.getPremiumMultiplier();
    const extraFee = Number(config.fragment.premiumExtraFeeUzs) || 0;
    const retailPrice = Math.round((wholesalePrice * mult + extraFee) / 100) * 100;
    const profit = retailPrice - wholesalePrice;

    return {
      months,
      priceUsd: usd,
      priceTon: ton,
      wholesalePrice,
      retailPrice,
      profit
    };
  }

  /**
   * Barcha Stars va Premium paketlarini narxlari bilan olish
   */
  async getAllPackages(forceRefresh = false) {
    let tonRate = 0.94;
    let rawPremium = [
      { months: 3, usd: 11.99, ton: 12.74 },
      { months: 6, usd: 15.99, ton: 17.0 },
      { months: 12, usd: 28.99, ton: 30.82 }
    ];

    try {
      if (this.hasDirectCookies()) {
        const session = await this.ensureSession(forceRefresh);
        tonRate = session.tonRate;
        rawPremium = session.premiumPackagesRaw || rawPremium;
      } else if (config.fragment.apiUzKey) {
        const [s50, premRes] = await Promise.all([
          axios.post(
            `${config.fragment.apiUzBaseUrl}/stars/pricing`,
            { amount: 50 },
            { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 10000 }
          ),
          axios.post(
            `${config.fragment.apiUzBaseUrl}/premium/pricing`,
            {},
            { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 10000 }
          )
        ]);
        const p50 = s50.data?.result?.price;
        if (p50?.ton && p50?.usd) {
          tonRate = parseFloat(p50.usd) / parseFloat(p50.ton);
        }
        if (Array.isArray(premRes.data?.result?.packages)) {
          rawPremium = premRes.data.result.packages.map(p => ({
            months: Number(p.months),
            ton: parseFloat(p.ton),
            usd: parseFloat(p.usd)
          }));
        }
      }
    } catch (err) {
      console.warn('[FragmentService] getAllPackages session warning:', err.message);
    }

    const packageQuantities = config.fragment.starsPackages;
    const stars = packageQuantities.map(qty => this.calculateStarsPackagePricing(qty, tonRate));
    const premium = rawPremium.map(pkg => this.calculatePremiumPackagePricing(pkg, tonRate));

    // 1 Star narxi (ixtiyoriy miqdor kalkulyatori uchun)
    const singleStar = this.calculateStarsPackagePricing(100, tonRate);
    const retailPerStarUzs = singleStar.retailPrice / 100;
    const wholesalePerStarUzs = singleStar.wholesalePrice / 100;

    return {
      tonRate,
      usdToUzsRate: config.currency.usdToUzsRate,
      starsMultiplier: this.getStarsMultiplier(),
      premiumMultiplier: this.getPremiumMultiplier(),
      minCustomStars: config.fragment.minCustomStars,
      maxCustomStars: config.fragment.maxCustomStars,
      retailPerStarUzs,
      wholesalePerStarUzs,
      stars,
      premium
    };
  }

  /**
   * Qabul qiluvchi Telegram @username ni Fragment.com orqali tekshirish
   */
  async checkTelegramUser(username, type = 'stars', months = 3) {
    const cleanUsername = cleanTelegramUsername(username);
    if (!cleanUsername || cleanUsername.length < 3) {
      return {
        found: false,
        error: 'Username kamida 3 ta belgidan iborat bo\'lishi kerak'
      };
    }

    const validMonths = [3, 6, 12].includes(Number(months)) ? Number(months) : 3;

    // 1. To'g'ridan-to'g'ri Fragment.com orqali tekshirish
    if (this.hasDirectCookies()) {
      const isPrem = type === 'premium';
      const method = isPrem ? 'searchPremiumGiftRecipient' : 'searchStarsRecipient';
      const params = isPrem
        ? { query: cleanUsername, months: validMonths }
        : { query: cleanUsername, quantity: '' };
      const referer = isPrem ? '/premium/gift' : '/stars/buy';

      const data = await this.apiRequest(method, params, referer);

      if (data && data.found && data.found.recipient) {
        return {
          found: true,
          username: cleanUsername,
          name: decodeHtmlEntities(data.found.name || cleanUsername),
          recipient: data.found.recipient,
          avatar: extractImgSrc(data.found.photo),
          myself: Boolean(data.found.myself),
          premiumBlocked: false
        };
      }

      // Agar Premium tekshiruvida xato chiqsa (masalan, userda allaqachon Premium bor),
      // Stars qidiruvi orqali profilni aniqlab aniq ogohlantirish qaytaramiz
      if (isPrem) {
        const starCheck = await this.apiRequest(
          'searchStarsRecipient',
          { query: cleanUsername, quantity: '' },
          '/stars/buy'
        ).catch(() => null);

        if (starCheck && starCheck.found && starCheck.found.recipient) {
          const translatedWarn = translateFragmentError(data?.error);
          return {
            found: true,
            username: cleanUsername,
            name: decodeHtmlEntities(starCheck.found.name || cleanUsername),
            recipient: starCheck.found.recipient,
            avatar: extractImgSrc(starCheck.found.photo),
            myself: Boolean(starCheck.found.myself),
            premiumBlocked: Boolean(data?.error),
            warning: data?.error ? translatedWarn : ''
          };
        }
      }

      if (data && data.error) {
        return {
          found: false,
          error: translateFragmentError(data.error)
        };
      }
    }

    // 2. Zaxira sifatida fragment-api.uz orqali tekshirish
    if (config.fragment.apiUzKey) {
      try {
        const res = await axios.post(
          `${config.fragment.apiUzBaseUrl}/getInfo`,
          { username: cleanUsername },
          { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 10000 }
        );
        if (res.data?.ok && res.data?.result) {
          const r = res.data.result;
          return {
            found: true,
            username: r.username || cleanUsername,
            name: r.name || cleanUsername,
            recipient: r.username || cleanUsername,
            avatar: r.photo || '',
            isPremium: Boolean(r.is_premium),
            premiumBlocked: Boolean(type === 'premium' && r.is_premium),
            warning: (type === 'premium' && r.is_premium)
              ? 'Bu foydalanuvchida Telegram Premium allaqachon faol'
              : ''
          };
        }
      } catch (e) {}
    }

    return {
      found: false,
      error: 'Bunday Telegram @username topilmadi'
    };
  }

  /**
   * 24 ta maxfiy so'zdan (mnemonic) V4R2 yoki V5R1 hamyonni avtomatik aniqlash
   */
  async _resolveWalletFromMnemonic(mnemonicStr) {
    const words = String(mnemonicStr || '').trim().split(/\s+/).filter(Boolean);
    if (words.length !== 24) {
      throw new Error('FRAGMENT_WALLET_MNEMONIC 24 ta so\'zdan iborat bo\'lishi kerak!');
    }

    const keyPair = await mnemonicToPrivateKey(words);
    const w4 = WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });
    const w5 = WalletContractV5R1.create({ workchain: 0, publicKey: keyPair.publicKey });

    const addr4 = w4.address.toString({ bounceable: false });
    const addr5 = w5.address.toString({ bounceable: false });
    const configuredAddr = (config.fragment.walletAddress || '').trim();

    if (configuredAddr && configuredAddr === addr4) {
      return { wallet: w4, keyPair, address: addr4, walletVersion: 'V4R2', mismatch: false };
    }
    if (configuredAddr && configuredAddr === addr5) {
      return { wallet: w5, keyPair, address: addr5, walletVersion: 'V5R1', mismatch: false };
    }

    const preferredVer = (config.fragment.walletVersion || 'V5R1').toUpperCase();
    const isV4 = preferredVer === 'V4R2' || preferredVer === 'V4';
    const chosenWallet = isV4 ? w4 : w5;
    const chosenAddr = isV4 ? addr4 : addr5;

    return {
      wallet: chosenWallet,
      keyPair,
      address: chosenAddr,
      walletVersion: isV4 ? 'V4R2' : 'V5R1',
      mismatch: Boolean(configuredAddr && configuredAddr !== addr4 && configuredAddr !== addr5),
      configuredAddr
    };
  }

  /**
   * Hamyon balansi va seqno raqamini 429 (Rate Limit) xatosisiz olish
   * (1-usul: TonAPI, 2-usul: Toncenter getWalletInformation)
   */
  async _fetchWalletBalanceAndSeqno(address) {
    // 1. TonAPI orqali (Rate-limit yo'q va juda tez)
    try {
      const [accRes, seqRes] = await Promise.all([
        axios.get(`https://tonapi.io/v2/accounts/${encodeURIComponent(address)}`, {
          httpsAgent: fragmentHttpsAgent,
          timeout: 10000
        }),
        axios
          .get(`https://tonapi.io/v2/wallet/${encodeURIComponent(address)}/seqno`, {
            httpsAgent: fragmentHttpsAgent,
            timeout: 10000
          })
          .catch(() => ({ data: { seqno: 0 } }))
      ]);

      if (accRes.data && accRes.data.balance !== undefined) {
        const balanceNano = BigInt(accRes.data.balance || '0');
        const seqno = Number(seqRes.data?.seqno || 0);
        const state = accRes.data.status || 'active';
        return { balanceNano, seqno, state };
      }
    } catch (e) {}

    // 2. Zaxira: Toncenter getWalletInformation (bitta so'rovda ham balans, ham seqno keladi)
    const headers = {};
    if (config.fragment.toncenterApiKey) {
      headers['X-API-Key'] = config.fragment.toncenterApiKey;
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await axios.get(
          `https://toncenter.com/api/v2/getWalletInformation?address=${encodeURIComponent(address)}`,
          { headers, httpsAgent: fragmentHttpsAgent, timeout: 10000 }
        );
        if (res.data?.ok && res.data?.result) {
          return {
            balanceNano: BigInt(res.data.result.balance || '0'),
            seqno: Number(res.data.result.seqno || 0),
            state: res.data.result.account_state || 'active'
          };
        }
      } catch (err) {
        if (err.response?.status === 429 && attempt < 2) {
          await new Promise(r => setTimeout(r, 1300 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }

    throw new Error('TON tarmog\'idan hamyon ma\'lumotlarini olib bo\'lmadi');
  }

  /**
   * Imzolangan BOC tranzaksiyani TON blokcheyniga yuborish (TonAPI + Toncenter fallback bilan)
   */
  async _broadcastSignedBoc(bocBase64) {
    // 1. TonAPI orqali yuborish (429 cheklovisiz)
    try {
      const res = await axios.post(
        'https://tonapi.io/v2/blockchain/message',
        { boc: bocBase64 },
        {
          headers: { 'Content-Type': 'application/json' },
          httpsAgent: fragmentHttpsAgent,
          timeout: 15000
        }
      );
      if (res.status >= 200 && res.status < 300) {
        return { ok: true, provider: 'tonapi.io' };
      }
    } catch (tonApiErr) {
      console.warn('[FragmentService] TonAPI broadcast fallback to Toncenter:', tonApiErr.response?.data || tonApiErr.message);
    }

    // 2. Zaxira: Toncenter sendBoc orqali yuborish (429 bo'lsa kutib qayta urinadi)
    const headers = { 'Content-Type': 'application/json' };
    if (config.fragment.toncenterApiKey) {
      headers['X-API-Key'] = config.fragment.toncenterApiKey;
    }

    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise(r => setTimeout(r, 1400 * attempt));
        }
        const res = await axios.post(
          'https://toncenter.com/api/v2/sendBoc',
          { boc: bocBase64 },
          { headers, httpsAgent: fragmentHttpsAgent, timeout: 15000 }
        );
        if (res.data?.ok) {
          return { ok: true, provider: 'toncenter.com' };
        }
      } catch (err) {
        lastErr = err;
        if (err.response?.status === 429) {
          continue;
        }
        break;
      }
    }

    const errMsg = lastErr?.response?.data?.error || lastErr?.message || 'TON blokcheyniga tranzaksiya yuborishda xatolik';
    throw new Error(errMsg);
  }

  /**
   * TON Hamyon balansini va ma'lumotlarini olish
   */
  async getWalletInfo() {
    const mnemonicStr = config.fragment.walletMnemonic;
    let derivedAddress = config.fragment.walletAddress;
    let walletVersion = config.fragment.walletVersion || 'V5R1';
    let addressMismatch = false;

    if (mnemonicStr) {
      try {
        const resolved = await this._resolveWalletFromMnemonic(mnemonicStr);
        derivedAddress = resolved.address;
        walletVersion = resolved.walletVersion;
        addressMismatch = resolved.mismatch;
      } catch (e) {}
    }

    let balanceTon = 0;
    let balanceNano = 0n;
    let state = 'unknown';

    if (derivedAddress) {
      try {
        const info = await this._fetchWalletBalanceAndSeqno(derivedAddress);
        balanceNano = info.balanceNano;
        balanceTon = Number(balanceNano) / 1e9;
        state = info.state;
      } catch (err) {
        if (config.fragment.apiUzKey) {
          const fb = await axios
            .post(
              `${config.fragment.apiUzBaseUrl}/wallet/balance`,
              {},
              { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 10000 }
            )
            .catch(() => null);
          if (fb?.data?.ok && fb?.data?.result) {
            balanceTon = parseFloat(fb.data.result.balance_ton || '0');
            balanceNano = BigInt(Math.round(balanceTon * 1e9));
          }
        }
      }
    }

    return {
      address: derivedAddress,
      configuredAddress: config.fragment.walletAddress,
      addressMismatch,
      walletVersion,
      balanceTon,
      balanceNano,
      state
    };
  }

  /**
   * TON Hamyon orqali Fragment to'lov tranzaksiyasini imzolab blokcheynga yuborish
   */
  async _sendTonTransaction({ toAddress, amountNano, payloadBase64, beforeBroadcast }) {
    const mnemonicStr = config.fragment.walletMnemonic;
    if (!mnemonicStr) {
      throw new Error('FRAGMENT_WALLET_MNEMONIC .env faylida kiritilmagan!');
    }

    const { wallet, keyPair, address: fromAddress } = await this._resolveWalletFromMnemonic(mnemonicStr);
    const { balanceNano, seqno } = await this._fetchWalletBalanceAndSeqno(fromAddress);

    const requiredNano = BigInt(amountNano);
    const gasReserveNano = 12000000n; // ~0.012 TON blokcheyn komissiyasi (gaz) uchun

    if (balanceNano < requiredNano + gasReserveNano) {
      const haveTon = (Number(balanceNano) / 1e9).toFixed(4);
      const needTon = (Number(requiredNano + gasReserveNano) / 1e9).toFixed(4);
      throw new Error(
        `TON hamyonda mablag' yetarli emas! Mavjud: ${haveTon} TON, Kerak: ${needTon} TON (Hamyon: ${fromAddress})`
      );
    }

    const bodyCell = parsePayloadCell(payloadBase64);
    const refCode = extractRefFromPayload(bodyCell);

    // Tranzaksiyani xotirada (offline) imzolab BOC yaratish — RPC chaqiruvsiz!
    // MUHIM: sendMode = PAY_GAS_SEPARATELY + IGNORE_ERRORS (3) bo'lishi SHART,
    // aks holda TON blokcheyni komissiyani (fwd_fee ~66667 nanoton) yuborilayotgan summadan chegirib qoladi
    // va Fragment'ga summa 0.00006 TON kam borib, Stars berilmay qoladi!
    const transferCell = wallet.createTransfer({
      seqno,
      secretKey: keyPair.secretKey,
      sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [
        internal({
          to: toAddress,
          value: requiredNano,
          bounce: false,
          body: bodyCell
        })
      ]
    });

    const extMsg = external({
      to: wallet.address,
      init: seqno === 0 ? wallet.init : undefined,
      body: transferCell
    });

    const signedBocBase64 = beginCell().store(storeMessage(extMsg)).endCell().toBoc().toString('base64');

    // Blokcheynga yuborish (TonAPI -> Toncenter fallback)
    if (beforeBroadcast) await beforeBroadcast({ amountNano: requiredNano.toString(), refCode });
    await this._broadcastSignedBoc(signedBocBase64);

    return {
      seqno,
      boc: signedBocBase64,
      fromAddress,
      toAddress,
      amountTon: (Number(requiredNano) / 1e9).toFixed(4),
      refCode
    };
  }

  /**
   * ⭐️ Fragment.com orqali Telegram Stars sotib olish va yuborish
   */
  async buyStars({ username, quantity, showSender = config.fragment.showSender, beforeBroadcast }) {
    const cleanUsername = cleanTelegramUsername(username);
    const qty = Number(quantity);

    if (!cleanUsername) throw new Error('Telegram username kiritilmadi');
    if (!qty || qty < 50) throw new Error('Stars miqdori kamida 50 ta bo\'lishi kerak');

    // Agar rejim 'fragment_api_uz' bo'lsa
    if (config.fragment.mode === 'fragment_api_uz' && config.fragment.apiUzKey) {
      const res = await axios.post(
        `${config.fragment.apiUzBaseUrl}/stars/buy`,
        { username: cleanUsername, amount: qty },
        { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 45000 }
      );
      if (!res.data?.ok) {
        throw new Error(res.data?.message || 'Fragment-API.uz xarid xatosi');
      }
      return {
        id: res.data.result?.order_id || Date.now(),
        status: 'completed',
        costTon: res.data.result?.cost,
        provider: 'fragment-api.uz'
      };
    }

    // To'g'ridan-to'g'ri Fragment.com + TON hamyon orqali xarid
    // 0-qadam: Agar oldingi seans "processing" yoki "done" holatida qolgan bo'lsa, yangi holatga qaytarish
    await this.apiRequest('repeatStars', {}, '/stars/buy').catch(() => {});

    // 1-qadam: Qabul qiluvchini qidirish
    const searchRes = await this.apiRequest(
      'searchStarsRecipient',
      { query: cleanUsername, quantity: qty },
      '/stars/buy'
    );
    if (searchRes?.error || !searchRes?.found?.recipient) {
      throw new Error(searchRes?.error || `@${cleanUsername} foydalanuvchisi Fragment.com da topilmadi`);
    }

    const recipient = searchRes.found.recipient;

    // 2-qadam: Buyurtmani boshlash (initBuyStarsRequest)
    const initRes = await this.apiRequest(
      'initBuyStarsRequest',
      {
        recipient,
        quantity: qty,
        payment_method: 'ton'
      },
      '/stars/buy'
    );

    if (initRes?.error || !initRes?.req_id) {
      throw new Error(initRes?.error || 'Fragment.com buyurtma yaratishda xatolik berdi (initBuyStarsRequest)');
    }

    const reqId = initRes.req_id;

    // 3-qadam: To'lov tranzaksiyasi va BOC payload'ni olish (getBuyStarsLink)
    const linkRes = await this.apiRequest(
      'getBuyStarsLink',
      {
        id: reqId,
        show_sender: showSender ? 1 : 0,
        transaction: 1
      },
      '/stars/buy'
    );

    if (linkRes?.need_verify) {
      throw new Error('Fragment.com akkauntida KYC tasdiqlash talab etilmoqda');
    }
    if (linkRes?.error || !linkRes?.transaction?.messages?.[0]) {
      throw new Error(linkRes?.error || 'Fragment.com to\'lov ma\'lumotlarini qaytarishda xatolik berdi');
    }

    const txMsg = linkRes.transaction.messages[0];

    // 4-qadam: TON hamyondan tranzaksiyani imzolab blokcheynga yuborish
    const txResult = await this._sendTonTransaction({
      toAddress: txMsg.address,
      amountNano: txMsg.amount,
      beforeBroadcast: beforeBroadcast && (tx => beforeBroadcast({ ...tx, reqId })),
      payloadBase64: txMsg.payload
    });

    return {
      id: txResult.refCode || reqId,
      reqId,
      refCode: txResult.refCode,
      status: 'completed',
      costTon: txResult.amountTon,
      fromAddress: txResult.fromAddress,
      toAddress: txResult.toAddress,
      provider: 'fragment.com'
    };
  }

  /**
   * 💎 Fragment.com orqali Telegram Premium (3, 6, 12 oy) sotib olish va sovg'a qilish
   */
  async buyPremium({ username, months }) {
    const cleanUsername = cleanTelegramUsername(username);
    const duration = Number(months);

    if (!cleanUsername) throw new Error('Telegram username kiritilmadi');
    if (![3, 6, 12].includes(duration)) {
      throw new Error('Premium muddati faqat 3, 6 yoki 12 oy bo\'lishi mumkin');
    }

    // Agar rejim 'fragment_api_uz' bo'lsa
    if (config.fragment.mode === 'fragment_api_uz' && config.fragment.apiUzKey) {
      const res = await axios.post(
        `${config.fragment.apiUzBaseUrl}/premium/buy`,
        { username: cleanUsername, duration },
        { headers: { 'X-API-Key': config.fragment.apiUzKey }, timeout: 45000 }
      );
      if (!res.data?.ok) {
        throw new Error(res.data?.message || 'Fragment-API.uz Premium xarid xatosi');
      }
      return {
        id: res.data.result?.order_id || Date.now(),
        status: 'completed',
        costTon: res.data.result?.cost,
        provider: 'fragment-api.uz'
      };
    }

    // To'g'ridan-to'g'ri Fragment.com + TON hamyon orqali Premium sovg'a qilish
    // 0-qadam: Agar oldingi seans "processing" yoki "done" holatida qolgan bo'lsa, yangi holatga qaytarish
    await this.apiRequest('repeatStars', {}, '/stars/buy').catch(() => {});

    // 0-qadam: Agar oldingi seans "processing" yoki "done" holatida qolgan bo'lsa, yangi holatga qaytarish
    await this.apiRequest('repeatPremium', {}, '/premium/gift').catch(() => {});

    // 1-qadam: Qabul qiluvchini qidirish
    const searchRes = await this.apiRequest(
      'searchPremiumGiftRecipient',
      { query: cleanUsername, months: duration },
      '/premium/gift'
    );
    if (searchRes?.error || !searchRes?.found?.recipient) {
      throw new Error(searchRes?.error || `@${cleanUsername} foydalanuvchisi Fragment.com da topilmadi`);
    }

    const recipient = searchRes.found.recipient;

    // 2-qadam: Buyurtmani boshlash (initGiftPremiumRequest)
    const initRes = await this.apiRequest(
      'initGiftPremiumRequest',
      {
        recipient,
        months: duration,
        payment_method: 'ton'
      },
      '/premium/gift'
    );

    if (initRes?.error || !initRes?.req_id) {
      throw new Error(initRes?.error || 'Fragment.com Premium buyurtma yaratishda xatolik berdi');
    }

    const reqId = initRes.req_id;

    // 3-qadam: To'lov tranzaksiyasi va BOC payload'ni olish (getGiftPremiumLink)
    const linkRes = await this.apiRequest(
      'getGiftPremiumLink',
      {
        id: reqId,
        show_sender: config.fragment.showSender ? 1 : 0,
        transaction: 1
      },
      '/premium/gift'
    );

    if (linkRes?.need_verify) {
      throw new Error('Fragment.com akkauntida KYC tasdiqlash talab etilmoqda');
    }
    if (linkRes?.error || !linkRes?.transaction?.messages?.[0]) {
      throw new Error(linkRes?.error || 'Fragment.com Premium to\'lov ma\'lumotlarini qaytarishda xatolik berdi');
    }

    const txMsg = linkRes.transaction.messages[0];

    // 4-qadam: TON hamyondan tranzaksiyani imzolab blokcheynga yuborish
    const txResult = await this._sendTonTransaction({
      toAddress: txMsg.address,
      amountNano: txMsg.amount,
      payloadBase64: txMsg.payload
    });

    return {
      id: txResult.refCode || reqId,
      reqId,
      refCode: txResult.refCode,
      status: 'completed',
      costTon: txResult.amountTon,
      fromAddress: txResult.fromAddress,
      toAddress: txResult.toAddress,
      provider: 'fragment.com'
    };
  }
}

module.exports = new FragmentService();
