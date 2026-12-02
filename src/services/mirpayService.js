const crypto = require('crypto');
const axios = require('axios');
const config = require('../config');

class MirPayService {
  constructor() {
    this.cachedToken = '';
    this.tokenExpiresAt = 0;
    this.tokenPromise = null;
  }

  get cfg() {
    return config.mirpay || {};
  }

  isV3Configured() {
    return Boolean(this.cfg.secretKeyV3 && this.cfg.secretKeyV3.startsWith('sk_'));
  }

  isV2Configured() {
    return Boolean(Number(this.cfg.kassaId) > 0 && this.cfg.apiKey);
  }

  isConfigured() {
    return this.isV3Configured() || this.isV2Configured();
  }

  /**
   * Agar faqat API kalit kiritilib Kassa ID kiritilmagan bo'lsa aniq xabar berish uchun
   */
  getMissingReason() {
    if (this.isConfigured()) return null;
    if (this.cfg.apiKey && !Number(this.cfg.kassaId)) {
      return 'MIRPAY_KASSA_ID sozlanmagan (MirPay kabinetidan Kassa ID ni .env ga qo\'shing)';
    }
    return 'MirPay sozlamalari to\'liq kiritilmagan';
  }

  decodeJwtExpMs(token) {
    try {
      const parts = String(token).split('.');
      if (parts.length < 2) return 0;
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson);
      if (payload && typeof payload.exp === 'number') {
        return payload.exp * 1000;
      }
    } catch (e) {
      // JWT bo'lmasa standart muddat ishlatiladi
    }
    return 0;
  }

  /**
   * MirPay v2 Bearer token olish (10/daqiqa limit sababli keshda saqlanadi)
   */
  async getV2Token(forceRefresh = false) {
    if (!this.isV2Configured()) {
      throw new Error(this.getMissingReason() || 'MirPay v2 kalitlari topilmadi');
    }

    const now = Date.now();
    if (!forceRefresh && this.cachedToken && this.tokenExpiresAt > now + 60_000) {
      return this.cachedToken;
    }

    if (this.tokenPromise) {
      return this.tokenPromise;
    }

    this.tokenPromise = (async () => {
      try {
        const res = await axios.post(
          `${this.cfg.baseUrl}/api/v2/kassa/token`,
          {
            kassaid: Number(this.cfg.kassaId),
            api_key: this.cfg.apiKey
          },
          {
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json'
            },
            timeout: 15000
          }
        );

        const token = res.data?.data?.access_token;
        if (!res.data?.success || !token) {
          throw new Error(res.data?.message || 'MirPay token olib bo\'lmadi');
        }

        this.cachedToken = token;
        const jwtExpMs = this.decodeJwtExpMs(token);
        this.tokenExpiresAt = jwtExpMs > now ? jwtExpMs : now + 45 * 60 * 1000;
        return token;
      } catch (err) {
        this.cachedToken = '';
        this.tokenExpiresAt = 0;
        const msg = err.response?.data?.message || err.message;
        throw new Error(`MirPay avtorizatsiya xatosi: ${msg}`);
      } finally {
        this.tokenPromise = null;
      }
    })();

    return this.tokenPromise;
  }

  async v2Request(method, path, data = undefined, retried = false) {
    const token = await this.getV2Token(retried);
    try {
      const res = await axios({
        method,
        url: `${this.cfg.baseUrl}${path}`,
        data,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        timeout: 15000
      });
      return res.data;
    } catch (err) {
      if (err.response?.status === 401 && !retried) {
        return this.v2Request(method, path, data, true);
      }
      const apiMsg = err.response?.data?.message || err.response?.data?.error?.message || err.message;
      throw new Error(apiMsg);
    }
  }

  /**
   * Kassa balansini olish (v3 yoki v2)
   */
  async getBalance() {
    if (this.isV3Configured()) {
      const res = await axios.get(`${this.cfg.baseUrl}/api/v3/balance`, {
        headers: { Authorization: `Bearer ${this.cfg.secretKeyV3}` },
        timeout: 10000
      });
      return {
        available: Number(res.data?.available) || 0,
        currency: res.data?.currency || 'UZS',
        livemode: Boolean(res.data?.livemode)
      };
    }
    if (this.isV2Configured()) {
      const res = await this.v2Request('GET', '/api/v2/balance');
      return {
        available: Number(res?.data?.balans) || 0,
        currency: 'UZS',
        livemode: true
      };
    }
    throw new Error('MirPay sozlanmagan');
  }

  /**
   * Yangi to'lov (invoice) yaratish — v3 yoki v2
   */
  async createPayment({ amountUzs, txId, userId, description, returnUrl, cancelUrl }) {
    const amount = Math.round(Number(amountUzs));
    if (!Number.isFinite(amount) || amount < 1000 || amount > 100_000_000) {
      throw new Error('To\'lov summasi 1 000 so\'mdan 100 000 000 so\'mgacha bo\'lishi kerak');
    }

    const safeDesc = String(description || `SENSEY BOY balans #${txId}`).slice(0, 255);

    if (this.isV3Configured()) {
      const res = await axios.post(
        `${this.cfg.baseUrl}/api/v3/payments`,
        {
          amount,
          description: safeDesc,
          order_id: String(txId),
          metadata: {
            tx_id: String(txId),
            user_id: String(userId)
          },
          return_url: returnUrl || undefined,
          cancel_url: cancelUrl || returnUrl || undefined
        },
        {
          headers: {
            Authorization: `Bearer ${this.cfg.secretKeyV3}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `sensey-dep-${txId}`
          },
          timeout: 15000
        }
      );

      const p = res.data;
      if (!p || !p.id || !p.checkout_url) {
        throw new Error('MirPay v3 to\'lov havolasi olinmadi');
      }
      return {
        version: 'v3',
        payid: String(p.id),
        checkoutUrl: p.checkout_url,
        amount: Number(p.amount) || amount,
        raw: p
      };
    }

    const res = await this.v2Request('POST', '/api/v2/pay', {
      summa: amount,
      info_pay: safeDesc
    });

    const payid = res?.data?.payid;
    const checkoutUrl = res?.data?.payinfo?.redirect_url;
    if (!res?.success || !payid || !checkoutUrl) {
      throw new Error(res?.message || 'MirPay invoice yaratishda xatolik');
    }

    return {
      version: 'v2',
      payid: String(payid),
      checkoutUrl,
      amount: Number(res?.data?.payinfo?.summa) || amount,
      raw: res.data
    };
  }

  /**
   * Status matnini bir xil ko'rinishga keltirish
   */
  normalizeStatus(rawStatus) {
    const s = String(rawStatus || '').trim().toLowerCase().replace(/[!.\s]+$/g, '');
    if (s === 'succeeded' || s === 'muvaffaqiyatli' || s === 'paid') return 'succeeded';
    if (s === 'pending' || s === 'jarayonda') return 'pending';
    if (s === 'canceled' || s === 'cancelled' || s === 'bekor qilingan' || s === 'bekor qilindi' || s === 'expired') {
      return 'canceled';
    }
    if (s === 'failed') return 'failed';
    return 'unknown';
  }

  /**
   * MirPay serveridan to'lov holatini jonli tekshirish
   */
  async getPaymentStatus(payid) {
    const cleanId = String(payid || '').trim();
    if (!cleanId) throw new Error('payid ko\'rsatilmagan');

    if (this.isV3Configured()) {
      const res = await axios.get(`${this.cfg.baseUrl}/api/v3/payments/${encodeURIComponent(cleanId)}`, {
        headers: {
          Authorization: `Bearer ${this.cfg.secretKeyV3}`
        },
        timeout: 15000
      });
      const p = res.data;
      return {
        payid: String(p.id),
        status: this.normalizeStatus(p.status),
        rawStatus: p.status,
        amount: Number(p.amount) || 0,
        receiptUrl: p.receipt_url || null,
        raw: p
      };
    }

    const res = await this.v2Request('GET', `/api/v2/pay/${encodeURIComponent(cleanId)}`);
    const info = res?.data?.payinfo;
    if (!res?.success || !info) {
      throw new Error(res?.message || 'MirPay to\'lov ma\'lumoti topilmadi');
    }

    return {
      payid: String(info.payid || cleanId),
      status: this.normalizeStatus(info.status),
      rawStatus: info.status,
      amount: Number(info.summa) || 0,
      receiptUrl: null,
      raw: info
    };
  }

  /**
   * v2 Callback imzosini tekshirish:
   * X-MirPay-Signature = HMAC_SHA256(callback_secret, `${timestamp}.${rawBody}`)
   */
  verifyV2Callback({ rawBody, timestamp, signature }) {
    const secret = this.cfg.callbackSecret;
    if (!secret || !timestamp || !signature || typeof rawBody !== 'string') {
      return { ok: false, reason: 'missing_signature_or_secret' };
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
      return { ok: false, reason: 'stale_timestamp' };
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    const sigBuf = Buffer.from(String(signature).trim().toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { ok: false, reason: 'invalid_signature' };
    }

    return { ok: true };
  }

  /**
   * v3 Webhook imzosini tekshirish:
   * MirPay-Signature: t=<unix>,v1=<hex>
   */
  verifyV3Webhook({ rawBody, signatureHeader }) {
    const secret = this.cfg.webhookSecretV3;
    if (!secret || !signatureHeader || typeof rawBody !== 'string') {
      return { ok: false, reason: 'missing_signature_or_secret' };
    }

    let ts = 0;
    const sigs = [];
    for (const pair of String(signatureHeader).split(',')) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (k === 't') ts = Number(v);
      if (k === 'v1' && v) sigs.push(v.toLowerCase());
    }

    if (!ts || Math.abs(Date.now() / 1000 - ts) > 300 || sigs.length === 0) {
      return { ok: false, reason: 'stale_or_invalid_header' };
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${ts}.${rawBody}`)
      .digest('hex')
      .toLowerCase();
    const expBuf = Buffer.from(expected, 'utf8');

    const matched = sigs.some((sig) => {
      const sigBuf = Buffer.from(sig, 'utf8');
      return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
    });

    return matched ? { ok: true } : { ok: false, reason: 'invalid_signature' };
  }
}

module.exports = new MirPayService();
