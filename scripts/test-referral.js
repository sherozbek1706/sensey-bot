/**
 * Comprehensive verification suite for the Referral & Bonus System
 * Usage: node scripts/test-referral.js
 */
require('dotenv').config();
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const express = require('express');

const config = require('../src/config');
const db = require('../src/db');
const repo = require('../src/db/repository');
const referralService = require('../src/services/referralService');
const { verifyTelegramInitData } = require('../src/server/middlewares/telegramAuth');
const webappRouter = require('../src/server/routes/webapp');
const keyboards = require('../src/bot/keyboards');

const TEST_REFERRER_ID = 999000001;
const TEST_FRIEND_ID = 999000002;
const TEST_EXISTING_ID = 999000003;
const TEST_IDS = [TEST_REFERRER_ID, TEST_FRIEND_ID, TEST_EXISTING_ID];

function buildSignedInitData(userObj, botToken = config.botToken, extra = {}) {
  const authDate = String(extra.auth_date || Math.floor(Date.now() / 1000));
  const params = new URLSearchParams();
  params.set('auth_date', authDate);
  params.set('user', JSON.stringify(userObj));
  if (extra.start_param) params.set('start_param', extra.start_param);

  const pairs = [];
  for (const [k, v] of params.entries()) {
    pairs.push([k, v]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

async function cleanupTestData() {
  await db.query('DELETE FROM bonus_transactions WHERE user_id = ANY($1) OR referred_id = ANY($1)', [TEST_IDS]);
  await db.query('DELETE FROM referrals WHERE referrer_id = ANY($1) OR referred_id = ANY($1)', [TEST_IDS]);
  await db.query('DELETE FROM pending_referrals WHERE referred_id = ANY($1) OR referrer_id = ANY($1)', [TEST_IDS]);
  await db.query('DELETE FROM smm_orders WHERE user_id = ANY($1)', [TEST_IDS]);
  await db.query('DELETE FROM transactions WHERE user_id = ANY($1)', [TEST_IDS]);
  await db.query('DELETE FROM users WHERE telegram_id = ANY($1)', [TEST_IDS]);
}

async function run() {
  let server;
  try {
    await db.initDatabase();
    await cleanupTestData();

    console.log('1) Testing parseReferralCode & keyboards...');
    assert.strictEqual(referralService.parseReferralCode('ref_123456'), 123456);
    assert.strictEqual(referralService.parseReferralCode('/start ref_98765'), 98765);
    assert.strictEqual(referralService.parseReferralCode('https://t.me/senseyboybot?start=ref_555555'), 555555);
    assert.strictEqual(referralService.parseReferralCode('ref_abc'), null);
    assert.strictEqual(referralService.parseReferralCode(''), null);

    // Bot inline keyboard check (Bonus button right beside Stars)
    const oldWebappUrl = config.webappUrl;
    config.webappUrl = 'https://example.com';
    const kb = keyboards.webAppMenu({ id: TEST_REFERRER_ID, username: 'ref_tester', first_name: 'Tester' });
    const row = kb.reply_markup.inline_keyboard[0];
    assert.strictEqual(row.length, 2, 'Expected 2 inline WebApp buttons side-by-side');
    assert.ok(row[0].text.includes('Stars'), 'First button should be Stars');
    assert.ok(row[1].text.includes('🎁') && row[1].text.includes('Bonus'), 'Second button should be 🎁 Bonus');
    assert.ok(row[1].web_app.url.includes('tab=bonus'), 'Bonus button should open tab=bonus');
    config.webappUrl = oldWebappUrl;

    console.log('2) Testing verifyTelegramInitData HMAC-SHA256...');
    const validInitData = buildSignedInitData({ id: TEST_REFERRER_ID, username: 'ref_user', first_name: 'Referrer' });
    const parsed = verifyTelegramInitData(validInitData, config.botToken);
    assert.strictEqual(parsed.userId, TEST_REFERRER_ID);
    assert.strictEqual(verifyTelegramInitData(validInitData + 'tamper', config.botToken), null);
    const expiredInitData = buildSignedInitData(
      { id: TEST_REFERRER_ID, username: 'ref_user', first_name: 'Referrer' },
      config.botToken,
      { auth_date: Math.floor(Date.now() / 1000) - 90000 }
    );
    assert.strictEqual(verifyTelegramInitData(expiredInitData, config.botToken), null);

    console.log('3) Testing referral registration, pending channel sub & +600 signup bonus...');
    const sentMessages = [];
    const mockBot = {
      botInfo: { username: 'senseyboybot' },
      telegram: {
        sendMessage: async (chatId, text) => {
          sentMessages.push({ chatId, text });
        }
      }
    };

    const refReg = await referralService.registerUserWithReferral({
      telegramId: TEST_REFERRER_ID,
      username: 'ref_user',
      firstName: 'Referrer',
      startPayload: '',
      bot: mockBot
    });
    assert.strictEqual(refReg.isNew, true);
    assert.strictEqual(refReg.referralCreated, false);

    // Friend hits mandatory channel check -> pending referral saved, then confirmed
    const savedPending = await referralService.savePendingReferral(TEST_FRIEND_ID, TEST_REFERRER_ID);
    assert.strictEqual(savedPending, true);

    const friendReg = await referralService.registerUserWithReferral({
      telegramId: TEST_FRIEND_ID,
      username: 'friend_user',
      firstName: 'Friend',
      startPayload: '',
      bot: mockBot
    });
    assert.strictEqual(friendReg.isNew, true);
    assert.strictEqual(friendReg.referralCreated, true);
    assert.strictEqual(friendReg.signupBonusPaid, true);
    assert.strictEqual(friendReg.referrerId, TEST_REFERRER_ID);

    let referrerDb = await repo.getUser(TEST_REFERRER_ID);
    assert.strictEqual(referrerDb.balance_uzs, 600, 'Referrer balance must be 600 UZS after signup bonus');
    assert.ok(sentMessages.some(m => m.chatId === TEST_REFERRER_ID && m.text.includes('600')), 'Referrer should get +600 notification');

    console.log('4) Testing anti-fraud: duplicate signup, self-referral & existing-user rejection...');
    // Duplicate signup call on already-registered friend
    const dupFriendReg = await referralService.registerUserWithReferral({
      telegramId: TEST_FRIEND_ID,
      username: 'friend_user',
      firstName: 'Friend',
      startPayload: `ref_${TEST_REFERRER_ID}`,
      bot: mockBot
    });
    assert.strictEqual(dupFriendReg.isNew, false);
    assert.strictEqual(dupFriendReg.signupBonusPaid, false);

    // Self-referral attempt on new user
    const selfReg = await referralService.registerUserWithReferral({
      telegramId: TEST_EXISTING_ID,
      username: 'existing_user',
      firstName: 'Existing',
      startPayload: `ref_${TEST_EXISTING_ID}`,
      bot: mockBot
    });
    assert.strictEqual(selfReg.isNew, true);
    assert.strictEqual(selfReg.referralCreated, false);
    assert.strictEqual(selfReg.signupBonusPaid, false);

    // Existing user trying to bind retroactively
    const retroReg = await referralService.registerUserWithReferral({
      telegramId: TEST_EXISTING_ID,
      username: 'existing_user',
      firstName: 'Existing',
      startPayload: `ref_${TEST_REFERRER_ID}`,
      bot: mockBot
    });
    assert.strictEqual(retroReg.isNew, false);
    assert.strictEqual(retroReg.referralCreated, false);

    referrerDb = await repo.getUser(TEST_REFERRER_ID);
    assert.strictEqual(referrerDb.balance_uzs, 600, 'Referrer balance must still be 600 UZS');

    console.log('5) Testing +400 first Stars purchase bonus, duplicate prevention & reversal...');
    // Pending Stars order must NOT award bonus
    await repo.createSmmOrderRecord({
      orderCode: 'STR-TEST-PENDING',
      userId: TEST_FRIEND_ID,
      seensmsOrderId: 1,
      serviceId: 88888,
      serviceName: '⭐️ Telegram Stars (50 ⭐️)',
      targetLink: '@friend_user',
      quantity: 50,
      totalUzs: 10000,
      costUzs: 8000,
      profitUzs: 2000
    });
    const pendingRes = await referralService.awardFirstStarsPurchaseBonus({
      buyerUserId: TEST_FRIEND_ID,
      orderCode: 'STR-TEST-PENDING',
      bot: mockBot
    });
    assert.strictEqual(pendingRes.awarded, false);

    // Premium order (99999) completed must NOT award Stars bonus
    await repo.createSmmOrderRecord({
      orderCode: 'STR-TEST-PREM',
      userId: TEST_FRIEND_ID,
      seensmsOrderId: 2,
      serviceId: 99999,
      serviceName: '💎 Telegram Premium (3 oy)',
      targetLink: '@friend_user',
      quantity: 3,
      totalUzs: 150000,
      costUzs: 130000,
      profitUzs: 20000
    });
    await repo.markSmmOrderCompleted('STR-TEST-PREM');
    const premRes = await referralService.awardFirstStarsPurchaseBonus({
      buyerUserId: TEST_FRIEND_ID,
      orderCode: 'STR-TEST-PREM',
      bot: mockBot
    });
    assert.strictEqual(premRes.awarded, false);

    // First verified Completed Stars order (88888) MUST award +400
    await repo.createSmmOrderRecord({
      orderCode: 'STR-TEST-OK-1',
      userId: TEST_FRIEND_ID,
      seensmsOrderId: 3,
      serviceId: 88888,
      serviceName: '⭐️ Telegram Stars (100 ⭐️)',
      targetLink: '@friend_user',
      quantity: 100,
      totalUzs: 20000,
      costUzs: 16000,
      profitUzs: 4000
    });
    await repo.markSmmOrderCompleted('STR-TEST-OK-1');
    const firstStarsRes = await referralService.awardFirstStarsPurchaseBonus({
      buyerUserId: TEST_FRIEND_ID,
      orderCode: 'STR-TEST-OK-1',
      bot: mockBot
    });
    assert.strictEqual(firstStarsRes.awarded, true);

    referrerDb = await repo.getUser(TEST_REFERRER_ID);
    assert.strictEqual(referrerDb.balance_uzs, 1000, 'Referrer balance must be 600 + 400 = 1000 UZS');

    // Second Completed Stars order MUST NOT award duplicate +400
    await repo.createSmmOrderRecord({
      orderCode: 'STR-TEST-OK-2',
      userId: TEST_FRIEND_ID,
      seensmsOrderId: 4,
      serviceId: 88888,
      serviceName: '⭐️ Telegram Stars (200 ⭐️)',
      targetLink: '@friend_user',
      quantity: 200,
      totalUzs: 40000,
      costUzs: 32000,
      profitUzs: 8000
    });
    await repo.markSmmOrderCompleted('STR-TEST-OK-2');
    const secondStarsRes = await referralService.awardFirstStarsPurchaseBonus({
      buyerUserId: TEST_FRIEND_ID,
      orderCode: 'STR-TEST-OK-2',
      bot: mockBot
    });
    assert.strictEqual(secondStarsRes.awarded, false);
    referrerDb = await repo.getUser(TEST_REFERRER_ID);
    assert.strictEqual(referrerDb.balance_uzs, 1000, 'Second Stars order must NOT pay bonus twice');

    console.log('6) Testing HTTP WebApp & Admin endpoints + auth security...');
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.bot = mockBot; next(); });
    app.use('/api/webapp', webappRouter);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/webapp`;

    // 6a. Tampered initData -> 401
    const badRes = await fetch(`${baseUrl}/bonus/me?user_id=${TEST_REFERRER_ID}`, {
      headers: { 'X-Telegram-Init-Data': validInitData + 'bad' }
    });
    assert.strictEqual(badRes.status, 401, 'Tampered initData must return 401');

    // 6b. Claimed user_id mismatch -> 403
    const mismatchRes = await fetch(`${baseUrl}/bonus/me?user_id=${TEST_FRIEND_ID}`, {
      headers: { 'X-Telegram-Init-Data': validInitData }
    });
    assert.strictEqual(mismatchRes.status, 403, 'Spoofed user_id must return 403');

    // 6c. Valid user -> /bonus/me 200 & privacy check
    const bonusRes = await fetch(`${baseUrl}/bonus/me`, {
      headers: { 'X-Telegram-Init-Data': validInitData }
    });
    assert.strictEqual(bonusRes.status, 200);
    const bonusJson = await bonusRes.json();
    assert.strictEqual(bonusJson.referralLink, `https://t.me/senseyboybot?start=ref_${TEST_REFERRER_ID}`);
    assert.strictEqual(bonusJson.stats.invitedCount, 1);
    assert.strictEqual(bonusJson.stats.signupBonusTotalUzs, 600);
    assert.strictEqual(bonusJson.stats.starsBonusTotalUzs, 400);
    assert.strictEqual(bonusJson.stats.totalBonusUzs, 1000);
    assert.strictEqual(bonusJson.invitedFriends.length, 1);
    assert.strictEqual(bonusJson.invitedFriends[0].starsBought, true);
    assert.strictEqual(bonusJson.invitedFriends[0].balance_uzs, undefined, 'Must not leak friend balance');

    // 6d. Non-admin -> /admin/referrals 403
    const nonAdminRes = await fetch(`${baseUrl}/admin/referrals`, {
      headers: { 'X-Telegram-Init-Data': validInitData }
    });
    assert.strictEqual(nonAdminRes.status, 403, 'Non-admin must get 403');

    // 6e. Admin -> /admin/referrals search + /admin/referrals/:referrerId
    const adminInitData = buildSignedInitData({ id: config.adminId, username: 'admin', first_name: 'Admin' });
    const adminListRes = await fetch(`${baseUrl}/admin/referrals?q=${TEST_REFERRER_ID}&filter=with_stars&page=1&limit=10`, {
      headers: { 'X-Telegram-Init-Data': adminInitData }
    });
    assert.strictEqual(adminListRes.status, 200);
    const adminListJson = await adminListRes.json();
    assert.strictEqual(adminListJson.referrers.length, 1);
    assert.strictEqual(Number(adminListJson.referrers[0].total_bonus_uzs), 1000);

    const adminDetailRes = await fetch(`${baseUrl}/admin/referrals/${TEST_REFERRER_ID}`, {
      headers: { 'X-Telegram-Init-Data': adminInitData }
    });
    assert.strictEqual(adminDetailRes.status, 200);
    const adminDetailJson = await adminDetailRes.json();
    assert.strictEqual(adminDetailJson.friends.length, 1);
    assert.strictEqual(adminDetailJson.bonusTransactions.length, 2);

    // 6f. Existing routes sanity check
    for (const ep of [
      `/init?user_id=${TEST_REFERRER_ID}`,
      '/catalog',
      '/stars/packages',
      '/smm/services',
      `/admin/dashboard?user_id=${config.adminId}`
    ]) {
      const r = await fetch(`${baseUrl}${ep}`);
      assert.strictEqual(r.status, 200, `Existing endpoint ${ep} must return 200`);
    }

    console.log('7) Testing bonus reversal on Stars refund/cancel...');
    const revRes = await referralService.reverseFirstStarsBonus({
      buyerUserId: TEST_FRIEND_ID,
      orderCode: 'STR-TEST-OK-1',
      reason: 'Test refund'
    });
    assert.strictEqual(revRes.reversed, true);
    referrerDb = await repo.getUser(TEST_REFERRER_ID);
    assert.strictEqual(referrerDb.balance_uzs, 600, 'Reversal must deduct 400 UZS back');

    console.log('8) Testing 12-friend paid referral cap & unlimited unpaid invites...');
    const extraIds = [];
    try {
      const beforeCap = await referralService.getUserReferralSummary(TEST_REFERRER_ID);
      assert.strictEqual(beforeCap.stats.limitReached, false, 'limitReached must be false before 12 paid referrals');

      for (let i = 2; i <= 13; i++) {
        const fid = 990000100 + i;
        extraIds.push(fid);
        await db.query('DELETE FROM bonus_transactions WHERE referred_id = $1', [fid]);
        await db.query('DELETE FROM referrals WHERE referred_id = $1', [fid]);
        await db.query('DELETE FROM users WHERE telegram_id = $1', [fid]);

        const r = await referralService.registerUserWithReferral({
          telegramId: fid,
          username: `capfriend${i}`,
          firstName: `Cap${i}`,
          startPayload: `ref_${TEST_REFERRER_ID}`,
          bot: mockBot
        });
        assert.strictEqual(r.referralCreated, true, `Friend #${i} referral must still be recorded`);
        if (i <= 12) {
          assert.strictEqual(r.signupBonusPaid, true, `Friend #${i} must pay +600 signup bonus`);
        } else {
          assert.strictEqual(r.signupBonusPaid, false, '13th friend must NOT pay signup bonus');
          assert.strictEqual(r.limitReached, true, '13th friend must flag limitReached');
        }
      }

      const afterCap = await referralService.getUserReferralSummary(TEST_REFERRER_ID);
      assert.strictEqual(afterCap.stats.invitedCount, 13, 'All 13 invited friends must be counted');
      assert.strictEqual(afterCap.stats.paidReferralsCount, 12, 'Only 12 referrals should be paid');
      assert.strictEqual(afterCap.stats.limitReached, true, 'limitReached must become true at 12 paid referrals');
    } finally {
      for (const fid of extraIds) {
        await db.query('DELETE FROM bonus_transactions WHERE referred_id = $1', [fid]);
        await db.query('DELETE FROM referrals WHERE referred_id = $1', [fid]);
        await db.query('DELETE FROM users WHERE telegram_id = $1', [fid]);
      }
    }

    console.log('\nALL REFERRAL & BONUS TESTS PASSED!');
  } finally {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    await cleanupTestData().catch(() => {});
    await db.pool.end().catch(() => {});
  }
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
