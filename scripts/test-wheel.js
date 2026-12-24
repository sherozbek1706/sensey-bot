const assert = require('assert');
const db = require('../src/db');
const {
  wheelService,
  REGULAR_PRIZES,
  BIG_PRIZES,
  validateInstagramStoryUrl,
  pickWeightedPrize,
  getPublicConfig
} = require('../src/services/wheelService');

async function main() {
  await db.initDatabase();

  console.log('1) Testing prize weights, public config & URL validation...');
  const regTotal = REGULAR_PRIZES.reduce((s, p) => s + p.weight, 0);
  const bigTotal = BIG_PRIZES.reduce((s, p) => s + p.weight, 0);
  assert.strictEqual(REGULAR_PRIZES.length, 14, 'Regular wheel must have 14 prizes');
  assert.strictEqual(BIG_PRIZES.length, 7, 'Big wheel must have 7 prizes');
  assert.strictEqual(regTotal, 10000, 'Regular weights must sum to 10000');
  assert.strictEqual(bigTotal, 10000, 'Big weights must sum to 10000');

  assert.strictEqual(REGULAR_PRIZES.find(p => p.key === 'stars_10').weight, 50);
  assert.strictEqual(REGULAR_PRIZES.find(p => p.key === 'uzs_5000').weight, 15);
  assert.strictEqual(BIG_PRIZES.find(p => p.key === 'big_uzs_5000').weight, 300);

  const pub = getPublicConfig();
  for (const p of [...pub.regularPrizes, ...pub.bigPrizes]) {
    if (p.type === 'stars') {
      assert.strictEqual(p.amountUzs, 0, `Stars prize ${p.key} must not expose UZS price`);
      assert.ok(!p.label.includes("so'm"), `Stars label ${p.label} must not contain so'm`);
      assert.strictEqual(p.weight, undefined, 'Weight must not be exposed publicly');
    }
  }

  // Verify small Stars prizes (< 50) carry internal UZS equivalents (5=1000, 10=2000, 20=4000)
  assert.strictEqual(REGULAR_PRIZES.find(p => p.key === 'stars_5').amountUzs, 1000);
  assert.strictEqual(REGULAR_PRIZES.find(p => p.key === 'stars_10').amountUzs, 2000);
  assert.strictEqual(BIG_PRIZES.find(p => p.key === 'big_stars_20').amountUzs, 4000);

  assert.strictEqual(validateInstagramStoryUrl('').valid, false);
  assert.strictEqual(validateInstagramStoryUrl('https://google.com/abc').valid, false);
  assert.strictEqual(validateInstagramStoryUrl('https://instagram.com/').valid, false);
  assert.strictEqual(validateInstagramStoryUrl('https://instagram.com/stories/testuser/123456789/').valid, true);

  console.log('2) Simulating 20,000 spins to verify big prizes remain rare...');
  const counts = {};
  for (let i = 0; i < 20000; i++) {
    const { prize } = pickWeightedPrize(REGULAR_PRIZES);
    counts[prize.key] = (counts[prize.key] || 0) + 1;
  }
  const bigHits = (counts.uzs_20000 || 0) + (counts.stars_100 || 0);
  assert.ok(bigHits < 40, `20k/100★ hits should be very rare (<40 / 20000), got ${bigHits}`);
  assert.ok((counts.uzs_300 || 0) > 7000, `300 so'm should be common, got ${counts.uzs_300}`);

  console.log('3) Testing full DB lifecycle (0 tickets -> story -> 15m timer -> +2 tickets -> spin -> claim -> admin notify)...');
  const testUid = 99988877711;
  const adminMessages = [];
  const userMessages = [];
  const fakeBot = {
    telegram: {
      sendMessage: async (chatId, text) => {
        if (Number(chatId) === testUid) userMessages.push(text);
        else adminMessages.push(text);
      }
    }
  };

  // Cleanup any previous leftover test data
  await db.query('DELETE FROM wheel_spins WHERE user_id = $1', [testUid]);
  await db.query('DELETE FROM wheel_story_submissions WHERE user_id = $1', [testUid]);
  await db.query('DELETE FROM transactions WHERE user_id = $1', [testUid]);
  await db.query('DELETE FROM users WHERE telegram_id = $1', [testUid]);

  try {
    await db.query(
      "INSERT INTO users (telegram_id, username, first_name, balance_uzs) VALUES ($1, 'wheeltester', 'WheelTester', 0)",
      [testUid]
    );

    const state0 = await wheelService.getUserState(testUid);
    assert.strictEqual(state0.tickets, 0, 'New user must start with 0 tickets');
    assert.strictEqual(state0.bigTickets, 0, 'New user must start with 0 big tickets');
    assert.strictEqual(state0.canSubmitStory, true, 'New user can submit story');

    // Spin with 0 tickets must fail
    let spinFailed = false;
    try {
      await wheelService.spinWheel({ userId: testUid, wheelType: 'regular', bot: fakeBot });
    } catch (e) {
      spinFailed = true;
    }
    assert.strictEqual(spinFailed, true, 'Spinning with 0 tickets must fail');

    // Submit Instagram story
    const sub = await wheelService.submitStory({
      userId: testUid,
      storyUrl: 'https://www.instagram.com/stories/wheeltester/35123456789/',
      bot: fakeBot
    });
    assert.strictEqual(sub.status, 'pending');
    const diffMin = (new Date(sub.review_deadline_at).getTime() - new Date(sub.created_at).getTime()) / 60000;
    assert.ok(diffMin >= 14.5 && diffMin <= 15.5, `Review deadline must be ~15 min, got ${diffMin}`);
    assert.ok(adminMessages.some(m => m.includes('YANGI INSTAGRAM STORY')), 'Admin must be notified of story');

    // Duplicate pending submission must be blocked
    let dupBlocked = false;
    try {
      await wheelService.submitStory({
        userId: testUid,
        storyUrl: 'https://www.instagram.com/stories/wheeltester/35123456789/',
        bot: fakeBot
      });
    } catch (e) {
      dupBlocked = true;
    }
    assert.strictEqual(dupBlocked, true, 'Duplicate pending story must be blocked');

    // Approve story (+2 tickets, idempotent)
    const app1 = await wheelService.approveStorySubmission({ submissionId: sub.id, bot: fakeBot });
    assert.strictEqual(app1.approved, true);
    const app2 = await wheelService.approveStorySubmission({ submissionId: sub.id, bot: fakeBot });
    assert.strictEqual(app2.approved, false, 'Second approval must be idempotent no-op');
    assert.ok(userMessages.some(m => m.includes('+2 ta chipta')), 'User must be notified of +2 tickets');

    const state1 = await wheelService.getUserState(testUid);
    assert.strictEqual(state1.tickets, 2, 'User must now have 2 tickets');

    // Spin regular wheel
    const spinRes = await wheelService.spinWheel({ userId: testUid, wheelType: 'regular', bot: fakeBot });
    assert.ok(spinRes.spin && spinRes.prize, 'Spin must return spin and prize');
    assert.ok(adminMessages.some(m => m.includes("BARABAN YUTUG'I")), 'Admin must be notified of wheel win');

    // Verify small Stars prize claim + manual admin delivery
    const fakeStarSpin = await db.query(
      `INSERT INTO wheel_spins (user_id, wheel_type, prize_key, prize_label, prize_type, stars_qty, status)
       VALUES ($1, 'regular', 'stars_10', '10 ⭐️', 'stars', 10, 'pending_claim') RETURNING *`,
      [testUid]
    );
    const claimRes = await wheelService.claimStarsPrize({
      userId: testUid,
      spinId: fakeStarSpin.rows[0].id,
      targetUsername: '@wheeltester',
      bot: fakeBot
    });
    assert.strictEqual(claimRes.spin.status, 'pending_manual');
    assert.strictEqual(claimRes.spin.target_username, 'wheeltester');

    const delivRes = await wheelService.markStarsPrizeDelivered({
      spinId: fakeStarSpin.rows[0].id,
      bot: fakeBot
    });
    assert.strictEqual(delivRes.updated, true);
    assert.strictEqual(delivRes.spin.status, 'delivered');

    // Admin overview works
    const overview = await wheelService.getAdminOverview();
    assert.ok(overview.summary && Array.isArray(overview.recentSpins));

    console.log('\nALL WHEEL & GIVEAWAY TESTS PASSED!');
  } finally {
    await db.query('DELETE FROM wheel_spins WHERE user_id = $1', [testUid]);
    await db.query('DELETE FROM wheel_story_submissions WHERE user_id = $1', [testUid]);
    await db.query('DELETE FROM transactions WHERE user_id = $1', [testUid]);
    await db.query('DELETE FROM users WHERE telegram_id = $1', [testUid]);
    await db.pool.end();
  }
}

main().catch((err) => {
  console.error('WHEEL TEST FAILED:', err);
  process.exit(1);
});
