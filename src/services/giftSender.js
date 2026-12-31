const config = require('../config');

function fail(code) {
  throw Object.assign(new Error(code), { giftError: code });
}

// A dedicated user account is the sender. Never pass the buyer's identity or message to Telegram.
function createSender(client, Long, expectedId) {
  const call = request => client.call(request, {
    maxRetryCount: 0, floodSleepThreshold: 0, timeout: 15000, throw503: true
  });
  return {
    async identify() {
      const me = await client.getMe();
      if (!expectedId || me.id !== expectedId || me.isBot || !me.username) fail('sender');
      return { id: me.id, username: me.username };
    },
    async resolve(input) {
      const username = typeof input === 'string' ? input.trim().replace(/^@/, '') : '';
      if (!/^[a-z][a-z0-9_]{0,31}$/i.test(username)) fail('recipient');
      const result = await call({ _: 'contacts.resolveUsername', username }).catch(error => {
        if (['USERNAME_INVALID', 'USERNAME_NOT_OCCUPIED'].includes(error.text)) fail('recipient');
        throw error;
      });
      const user = result.users.find(u => u.id === result.peer.userId);
      if (result.peer._ !== 'peerUser' || !user?.accessHash || user.bot || user.deleted || user.id === expectedId) {
        fail('recipient');
      }
      return {
        id: user.id, label: '@' + username,
        peer: { _: 'inputPeerUser', userId: user.id, accessHash: user.accessHash }
      };
    },
    async balance() {
      const { balance } = await call({ _: 'payments.getStarsStatus', peer: { _: 'inputPeerSelf' } });
      const amount = Number(balance.amount) - (balance.nanos < 0 ? 1 : 0);
      if (balance._ !== 'starsAmount' || !Number.isSafeInteger(amount) || amount < 0) fail('reserve');
      return amount;
    },
    async prepare(to, giftId, cost) {
      const invoice = { _: 'inputInvoiceStarGift', hideName: true, peer: to.peer, giftId: Long.fromString(giftId) };
      const form = await call({ _: 'payments.getPaymentForm', invoice });
      if (form._ !== 'payments.paymentFormStarGift' || form.invoice.currency !== 'XTR' ||
          form.invoice.prices.reduce((sum, p) => sum + Number(p.amount), 0) !== cost) fail('changed');
      return async () => {
        const result = await call({ _: 'payments.sendStarsForm', invoice, formId: form.formId });
        if (result._ !== 'payments.paymentResult') fail('unconfirmed');
      };
    }
  };
}

let connection;
async function connect() {
  const { apiId, apiHash, userId, session } = config.giftSender;
  if (!apiId || !apiHash || !userId || !session) fail('sender');
  const { TelegramClient, MemoryStorage, Long } = await import('@mtcute/node');
  const client = new TelegramClient({ apiId, apiHash, storage: new MemoryStorage(), disableUpdates: true });
  try {
    await client.importSession(session);
    const sender = createSender(client, Long, userId);
    await sender.identify();
    return sender;
  } catch {
    await client.destroy();
    fail('sender');
  }
}

function getSender() {
  if (!connection) connection = connect().catch(error => { connection = null; throw error; });
  return connection;
}

module.exports = { createSender, getSender };
