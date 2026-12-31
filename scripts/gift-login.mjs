// Interactive local setup only. Never print the session or verification code.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { TelegramClient, MemoryStorage } from '@mtcute/node';
import config from '../src/config.js';

async function secret(prompt) {
  const rl = createInterface({
    input: process.stdin, output: new Writable({ write(chunk, enc, done) { done(); } }), terminal: true
  });
  process.stdout.write(prompt);
  try {
    return await rl.question('');
  } finally {
    process.stdout.write('\n');
    rl.close();
  }
}

async function login() {
  if (!process.stdin.isTTY) throw Error('terminal');
  const { apiId, apiHash, userId } = config.giftSender;
  if (!apiId || !apiHash) {
    console.error('Avval .env faylida GIFT_API_ID va GIFT_API_HASH qiymatlarini kiriting.');
    process.exitCode = 1;
    return;
  }
  const client = new TelegramClient({ apiId, apiHash, storage: new MemoryStorage(), disableUpdates: true });
  try {
    const me = await client.start({
      phone: () => secret('Jo‘natuvchi akkaunt telefon raqami (+998...) > '),
      code: () => secret('Telegram tasdiqlash kodi > '),
      password: () => secret('Telegram 2FA paroli > '),
      codeSentCallback: () => {}
    });
    if (me.isBot || !me.username || (userId && userId !== me.id)) {
      console.error('Akkaunt username yoki GIFT_SENDER_ID qiymatini tekshiring.');
      process.exitCode = 1;
      return;
    }
    const session = await client.exportSession();
    let file = await readFile('.env', 'utf8');
    for (const [key,value] of Object.entries({ GIFT_SENDER_ID: me.id, GIFT_SENDER_SESSION: session })) {
      const pattern = new RegExp('^' + key + '=.*$', 'gm');
      const line = key + '=' + value;
      file = pattern.test(file) ? file.replace(pattern, () => line) : file + '\n' + line + '\n';
    }
    const temp = '.env.gift-' + process.pid;
    await writeFile(temp, file, { mode: 0o600, flag: 'wx' });
    await rename(temp, '.env');
    console.log('@' + me.username + ' ulandi. Sessiya .env faylida saqlandi. Serverni qayta ishga tushiring.');
  } finally {
    await client.destroy();
  }
}
login().catch(() => {
  console.error('Kirish amalga oshmadi. Buyruqni mahalliy terminalda bajaring va akkauntni tekshiring.');
  process.exitCode = 1;
});
