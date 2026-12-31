// Run with GIFT_TEST_DATABASE_URL pointing to a disposable PostgreSQL database.
// The bot uses a fake token, all Telegram API calls are simulated.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const url = process.env.GIFT_TEST_DATABASE_URL;
const config = require('../src/config');
config.botToken = '123456:gift-test';
config.adminId = 999;
config.disableBotPolling = false;
config.giftBalanceCheckout = false;
config.giftSender = {};
config.fragment.walletMnemonic = '';
config.giftExtraStars = 2;
config.pgSsl = false;
config.databaseUrl = url || 'postgres://localhost/unused';
const db = require('../src/db');
const gifts = require('../src/services/giftService');
const { createBot } = require('../src/bot');
const { createApp } = require('../src/server/app');
const schema = 'gift_test_' + crypto.randomBytes(8).toString('hex');
const item = { id: '9007199254740993123', star_count: 15, sticker: { emoji: '💝', is_animated: true, file_id: 'private-file' } };
const catalog = [item, ...['total_count','remaining_count','personal_total_count','personal_remaining_count','is_premium']
  .map((key, i) => ({ ...item, id: String(i), [key]: key === 'is_premium' ? true : 0 }))];
assert.deepEqual(gifts.regularGifts(catalog).map(g => [g.id, g.price]), [[item.id, 17]]);
console.log('Gifts catalog and pricing OK');

function auth(id) {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, username: id === 100 ? "buyer" : "friend" }) });
  const data = [...params].map(pair => pair.join('=')).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(config.botToken).digest();
  params.set('hash', crypto.createHmac('sha256', key).update(data).digest('hex'));
  return params.toString();
}

async function test() {
  db.pool.options.onConnect = client => client.query('SET search_path TO ' + schema);
  await db.query('CREATE SCHEMA ' + schema);
  await db.initDatabase();
  await db.query("INSERT INTO users(telegram_id,username) VALUES (100,'buyer'), (200,'friend')");
  const bot = createBot();
  bot.botInfo = { id: 300, username: 'gift_bot', is_bot: true };
  const sent = [], refunds = [], answers = [], invoices = [], notices = [];
  let balance = 100, failure, username = 'friend';
  bot.telegram.callApi = async (method, data) => {
    switch (method) {
      case 'getAvailableGifts': return { gifts: catalog };
      case 'getMyStarBalance': return { amount: balance };
      case 'getChat': return { id: data.chat_id, type: 'private', username: data.chat_id === 100 ? 'buyer' : username };
      case 'createInvoiceLink': invoices.push(data); return 'https://t.me/$test';
      case 'answerPreCheckoutQuery': answers.push(data.ok); return true;
      case 'sendGift':
        sent.push(data);
        if (failure) throw failure;
        return true;
      case 'refundStarPayment': refunds.push(data); return true;
      case 'sendMessage': notices.push(data); return true;
      default: throw Error('Unexpected request ' + method);
    }
  };
  const server = createApp(bot).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/api/webapp/gifts';
    const api = async (path, body, user = 100) => {
      const res = await fetch(base + path, {
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': user ? auth(user) : '' },
        method: body ? 'POST' : 'GET', body: body && JSON.stringify(body)
      });
      return res.json();
    };
    const order = { giftId: item.id, price: 17, recipient: '@Friend', text: 'Salom' };
    assert.equal((await api('/invoice', order, null)).error, 'auth');
    assert.equal((await api('/invoice', { ...order, self: true })).error, 'recipient');
    assert.equal((await api('/balance')).username, 'buyer');
    assert.equal((await api('/purchase', order)).error, 'unavailable');
    assert.deepEqual(await api(''), [{ id: item.id, price: 17, emoji: '💝', preview: false, animated: true }]);
    for (const recipient of ['', '200', '@@friend', 'invalid name', 'self']) {
      assert.equal((await api('/invoice', { ...order, recipient })).error, 'recipient');
    }
    assert.equal((await api('/invoice', { ...order, price: 1 })).error, 'changed');
    assert.equal((await api('/invoice', { ...order, text: 'a'.repeat(129) })).error, 'message');
    username = 'another';
    assert.equal((await api('/invoice', order)).error, 'recipient');
    username = 'friend';
    balance = 14;
    assert.equal((await api('/invoice', order)).error, 'reserve');
    balance = 100;
    let seq = 0;
    const checkout = async (id, expected, buyer = 100, amount = 17) => {
      await bot.handleUpdate({ update_id: ++seq, pre_checkout_query: {
        id: String(seq), from: { id: buyer }, invoice_payload: 'gift:' + id, currency: 'XTR', total_amount: amount
      }});
      assert.equal(answers.pop(), expected);
    };
    const pay = (id, charge, amount = 17) => bot.handleUpdate({
      update_id: ++seq,
      message: { message_id: seq, from: { id: 100 }, chat: { type: 'private', id: 100 },
        successful_payment: { currency: 'XTR', total_amount: amount, invoice_payload: 'gift:' + id,
          telegram_payment_charge_id: charge } }
    });
    const { id } = await api('/invoice', order);
    assert.equal(invoices[0].currency, 'XTR');
    assert.equal(invoices[0].payload, 'gift:' + id);
    assert.equal(invoices[0].prices[0].amount, 17);
    await checkout(id, false, 200);
    await checkout(id, false, 100, 1);
    item.star_count = 16;
    await checkout(id, false);
    item.star_count = 15;
    await checkout(id, true);
    await checkout(id, false);
    assert.equal(sent.length, 0);
    await Promise.all([pay(id, 'one'), pay(id, 'one')]);
    assert.deepEqual(sent, [{ user_id: 200, gift_id: item.id, text: 'Salom' }]);
    assert.equal((await api('/orders'))[0].status, 'sent');
    assert.deepEqual(await api('/orders', null, 200), []);
    await pay(id, 'two');
    await pay(id, 'three', 1);
    assert.deepEqual(refunds.map(r => r.telegram_payment_charge_id), ['two', 'three']);
    for (const status of ['refunded', 'review']) {
      failure = status === 'refunded' ? { response: { error_code: 400 } } : new Error('timeout');
      const next = await api('/invoice', { ...order, recipient: 'Buyer', self: true });
      await checkout(next.id, true);
      await pay(next.id, status);
      await pay(next.id, status);
      assert.equal((await api('/orders'))[0].status, status);
      assert.equal(sent.at(-1).user_id, 100);
    }
    assert.equal(sent.length, 3);
    assert.equal(refunds.length, 3);
    assert.ok(notices.some(n => n.chat_id === config.adminId));
    console.log('Gifts authentication, checkout, delivery, deduplication, refunds and review OK');

    failure = null;
    for (const state of ['paid', 'sending', 'refund_due', 'refunding']) {
      const next = await api('/invoice', order);
      await checkout(next.id, true);
      await db.query(`
        INSERT INTO gift_payments(charge_id, order_id, payer_id, payload, amount, status, updated_at)
        VALUES ($1, $2, 100, $3, 17, $1, NOW() - INTERVAL '3 minutes')
      `, [state, next.id, 'gift:' + next.id]);
    }
    await Promise.all([gifts.recover(bot.telegram), gifts.recover(bot.telegram)]);
    assert.equal(sent.length, 4);
    assert.equal(refunds.length, 4);
    const states = await db.query("SELECT charge_id, status FROM gift_payments WHERE charge_id IN ('paid','sending','refund_due','refunding')");
    assert.deepEqual(Object.fromEntries(states.rows.map(r => [r.charge_id, r.status])), {
      paid: 'sent', sending: 'review', refund_due: 'refunded', refunding: 'review'
    });
    console.log('Gifts restart and concurrent recovery OK');
    const sender = require('../src/services/giftSender');
    const web = require('../src/server/middlewares/giftWebAuth');
    const fragment = require('../src/services/fragmentService');
    const { Long } = await import('@mtcute/node');
    config.giftBalanceCheckout = true;
    config.giftBase50Uzs = 10000;
    config.giftExtraFeeUzs = 400;
    config.fragment.mode = 'direct';
    let available = 0, giftCalls = 0, walletCalls = 0, invalidForm = false, unknown = false;
    // Exercise Telegram Login validation with a local issuer key. No live login or external JWKS requests.
    const { generateKeyPair, SignJWT } = await import('jose');
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const verifier = web.verify;
    web.verify = token => verifier(token, publicKey);
    const sign = (aud,exp) => new SignJWT({ id:100, preferred_username:'buyer' }).setProtectedHeader({alg:'RS256'})
      .setIssuer('https://oauth.telegram.org').setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(privateKey);
    await assert.rejects(web.verify(await sign('123457','10m')));
    await assert.rejects(web.verify(await sign('123456','-1m')));
    const jwt = await sign('123456','10m');
    let expectedRecipient = 200;
    const client = {
      getMe: async () => ({ id: 400, username: 'service' }),
      async call(q) {
        if (q._ === 'contacts.resolveUsername') {
          const id = q.username === 'buyer' ? 100 : 200;
          return { peer: { _: 'peerUser', userId: id }, users: [{ id, accessHash: Long.ONE }] };
        }
        if (q._ === 'payments.getStarsStatus') return { balance: { _: 'starsAmount', amount: Long.fromNumber(available), nanos: 0 } };
        assert.equal(q.invoice.hideName, true);
        assert.equal(q.invoice.peer.userId, expectedRecipient);
        assert.equal(q.invoice.giftId.toString(), item.id);
        assert.equal(q.invoice.message, undefined);
        if (q._ === 'payments.getPaymentForm') return {
          _: 'payments.paymentFormStarGift', formId: Long.ONE,
          invoice: { currency: 'XTR', prices: [{ amount: Long.fromNumber(invalidForm ? 51 : item.star_count) }] }
        };
        assert.equal(q._, 'payments.sendStarsForm');
        giftCalls++;
        if (unknown) throw new Error('timeout');
        available -= item.star_count;
        return { _: 'payments.paymentResult' };
      }
    };
    sender.getSender = async () => sender.createSender(client,Long,400);
    fragment.buyStars = async ({ username,quantity,showSender,beforeBroadcast }) => {
      assert.equal(username, 'service');
      assert.equal(quantity,50);
      assert.equal(showSender,false);
      await beforeBroadcast({ amountNano: '100000000', reqId: String(++walletCalls) });
      available += quantity;
    };
    const shop = async (path, body) => (await fetch(base + path, {
      method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    })).json();
    const buy = (price,requestId = crypto.randomUUID()) => api('/purchase', { ...order, price, requestId });
    const settled = async (id, expected) => {
      for (let i=0;i<60;i++) {
        const status = (await shop('/orders')).find(o => o.id === id)?.status;
        if (status === expected) return;
        await new Promise(r=>setTimeout(r,40));
      }
      assert.fail('Status expected ' + expected + ' ' + JSON.stringify((await shop('/orders'))[0]));
    };
    await db.query('UPDATE users SET balance_uzs=10400 WHERE telegram_id=100');
    item.star_count = 50;
    // Mini App checkout uses signed initData only, without browser login or a Stars invoice.
    const [gift] = await api('?refresh=1');
    assert.equal(gift.currency,'UZS');
    assert.equal(gift.stars,50);
    assert.equal(gift.price,10400);
    assert.deepEqual(await shop(''), [gift]);
    const invoicesBefore = invoices.length;
    assert.equal((await api('/invoice', order)).error,'unavailable');
    const draft = { ...order, price:10400, requestId:crypto.randomUUID() };
    assert.equal((await api('/purchase', draft, null)).error,'auth');
    assert.equal((await api('/purchase', { ...draft, userId:200 })).error,'auth');
    assert.equal((await shop('/balance')).username, 'buyer');
    assert.equal((await api('/purchase', { ...draft, self:true })).error, 'recipient');
    assert.equal((await api('/balance')).balanceUzs,10400);
    assert.equal((await buy(10000)).error,'changed');
    const id1=crypto.randomUUID();
    const attempts = await Promise.all([buy(10400,id1),buy(10400,id1)]);
    assert.ok(attempts.some(r=>r.id === id1 && r.balanceUzs === 0));
    assert.equal(invoices.length, invoicesBefore);
    await settled(id1,'sent');
    assert.equal((await api('/balance')).balanceUzs,0);
    assert.equal((await buy(10400)).error,'insufficient');
    assert.equal(giftCalls,1);
    assert.equal(walletCalls,1);
    await db.query('UPDATE users SET balance_uzs=10200 WHERE telegram_id=100');
    item.star_count = 15;
    assert.equal((await shop('?refresh=1'))[0].price,3400);
    expectedRecipient = 100;
    const mine = await api('/purchase', { ...order, price:3400, requestId:crypto.randomUUID(), recipient:'@buyer', self:true });
    await settled(mine.id,'sent');
    assert.equal((await api('/orders'))[0].recipient,'@buyer');
    expectedRecipient = 200;
    await settled((await shop('/purchase', { ...order, price:3400, requestId:crypto.randomUUID() })).id,'sent');
    assert.equal(available,20);
    assert.equal(walletCalls,2);
    invalidForm = true;
    await settled((await buy(3400)).id,'refunded');
    assert.equal((await shop('/balance')).balanceUzs,3400);
    invalidForm = false;
    unknown = true;
    await settled((await buy(3400)).id,'review');
    assert.equal((await shop('/balance')).balanceUzs,0);
    assert.equal(walletCalls,2);
    const tx = await db.query("SELECT type,amount_uzs FROM transactions WHERE user_id=100");
    assert.equal(tx.rowCount,6);
    assert.equal(tx.rows.filter(r=>r.type==='refund').length,1);
    console.log('Signed Mini App and web UZS checkout, pricing, debit, reserve topups, sender privacy, idempotency, refund and review OK');

  } finally {
    server.close();
    await db.query('DROP SCHEMA ' + schema + ' CASCADE');
  }
}
if (url) test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.pool.end());
else console.log('Integration checks skipped. Set GIFT_TEST_DATABASE_URL to use a temporary PostgreSQL schema.');
