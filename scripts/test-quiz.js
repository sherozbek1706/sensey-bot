// QUIZ_TEST_DATABASE_URL must point to a disposable PostgreSQL database.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bank = require('../public/quiz-questions.json');
const config = require('../src/config');
const url = process.env.QUIZ_TEST_DATABASE_URL;
config.databaseUrl = url || 'postgres://localhost/unused';
config.pgSsl = false;
config.disableBotPolling = false;
config.botToken = '10000:quiz-test';
config.adminId = 777;
config.webappUrl = 'https://example.org/app';
const db = require('../src/db');
const keyboards = require('../src/bot/keyboards');

function signed(id, startParam = '') {
  const params = new URLSearchParams({
    auth_date: Math.floor(Date.now() / 1000),
    ...(startParam ? {start_param:startParam} : {}),
    user: JSON.stringify({ id, first_name: 'Friend ' + id })
  });
  const key = crypto.createHmac('sha256', 'WebAppData').update(config.botToken).digest();
  params.set('hash', crypto.createHmac('sha256', key).update([...params].map(p => p.join('=')).join('\n')).digest('hex'));
  return params.toString();
}

for (const cat of ['friends','love','family','birthday','fun']) {
  const keys = Object.keys(bank).filter(id => id.startsWith(cat));
  assert.equal(keys.length, 40);
  for (const key of keys) {
    const q = bank[key];
    assert.equal(q.icons.length, 2);
    for (const lang of ['uz','ru','en']) {
      assert.equal(q[lang].length, 3);
      assert(q[lang].every(v => v.trim()));
      assert.notEqual(q[lang][1], q[lang][2]);
    }
  }
}
console.log('200 questions in three languages OK');

async function testBotInvite(id) {
  const { Telegraf } = require('telegraf');
  const bot = require('../src/bot').createBot();
  const from = {id:42, language_code:'ru', first_name:'Demo'};
  const chat = {id:from.id,type:'private'};
  await db.query('INSERT INTO users(telegram_id) VALUES ($1)', [from.id]);
  bot.botInfo = { id:10000, username:'test_quiz_bot', is_bot:true };
  config.salesChannelId = '@example';
  let member = true;
  const replies = [];
  const prototype = Object.getPrototypeOf(bot.telegram);
  const original = prototype.callApi;
  const adminId = config.adminId;
  assert(bot instanceof Telegraf);
  try {
    config.adminId = 0; // No asynchronous admin notifications after restoring callApi.
    prototype.callApi = async (method,payload) => {
      if (method === 'getChatMember') return {status:member?'member':'left'};
      if (method === 'sendMessage') replies.push(payload);
      return true;
    };
    const message = {
      chat, from, message_id:1, date:1000, text:'/start quiz_'+id,
      entities:[{type:'bot_command',offset:0,length:6}]
    };
    const button = () => replies.at(-1).reply_markup.inline_keyboard.at(-1)[0];
    await bot.handleUpdate({update_id:1,message});
    assert.equal(button().web_app.url, config.webappUrl+'?tab=quiz&quiz='+id);
    assert.equal(button().text,'Открыть тест');
    from.id = chat.id = 43;
    await bot.handleUpdate({update_id:4,message});
    from.id = chat.id = 44;
    member = false;
    await bot.handleUpdate({update_id:2,message});
    const data = button().callback_data;
    assert.equal(data,'check_subscription:quiz_'+id);
    member = true;
    await bot.handleUpdate({update_id:3,callback_query:{id:'demo',from,data,message:{chat,message_id:2}}});
    assert.equal(button().web_app.url,config.webappUrl+'?tab=quiz&quiz='+id);
    const users = await db.query('SELECT telegram_id FROM users WHERE joined_via_quiz ORDER BY telegram_id');
    assert.deepEqual(users.rows.map(u=>u.telegram_id),[43,44]);
    console.log('Bot start and subscription continuation OK');
  } finally {
    config.adminId = adminId;
    prototype.callApi = original;
  }
}

async function integration() {
  const schema = 'quiz_test_' + crypto.randomBytes(8).toString('hex');
  db.pool.options.onConnect = client => client.query('SET search_path TO ' + schema);
  await db.query('CREATE SCHEMA ' + schema);
  const notices = [];
  const prepared = [];
  const fakeBot = {
    botInfo: {username: 'test_quiz_bot'},
    telegram: {
      sendMessage: async (...args) => notices.push(args),
      callApi: async (method, payload) => {
        assert.equal(method,'savePreparedInlineMessage');
        prepared.push(payload);
        return {id:'invitation-'+prepared.length};
      }
    }
  };
  process.env.BOT_USERNAME = fakeBot.botInfo.username;
  let server;
  try {
    await db.initDatabase();
    server = require('../src/server/app').createApp(fakeBot).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const api = async (id, path, body, status=200, method=body?'POST':'GET') => {
      const res = await fetch('http://127.0.0.1:'+server.address().port+'/api/webapp/quiz'+path, {
        method, headers: {'Content-Type':'application/json','X-Telegram-Init-Data': id ? signed(id) : ''},
        body: body && JSON.stringify(body)
      });
      assert.equal(res.status, status, method + ' ' + path + ' returned ' + res.status);
      return res.ok && res.json();
    };
    const questions = Object.keys(bank).slice(0,9).concat([['X <script>?','ABC','XYZ']]);
    const stats = () => api(config.adminId,'/admin/stats');
    await api(0,'/admin/stats',null,401);
    await api(1,'/admin/stats',null,403);
    assert.deepEqual((await stats()).periods[0],{days:0,creators:0,quizzes:0,signups:0});
    const data = { category:'friends', answers:'0101010101', lang:'uz', questions, message:'<b>Salom!</b>' };
    await api(0,'',data,401);
    for (const override of [
      {questions:[]}, {category:'love'}, {answers:'1'}, {message:'x'.repeat(501)},
      {questions:Array(10).fill(questions[0])}, {questions:[...questions.slice(0,-1), ['ok','same','Same']]}
    ]) await api(1,'',{...data,...override},400);
    const { id, url } = await api(1,'',data,201);
    assert.equal(url,'https://t.me/test_quiz_bot?startapp=quiz_'+id);
    await api(0,'/'+id+'/share',{},401);
    await api(2,'/'+id+'/share',{},404);
    assert.equal(prepared.length,0);
    for (const [lang,label] of [['uz','Testni ochish'],['ru','Открыть тест'],['en','Open quiz']]) {
      const quiz = lang==='uz' ? {id,url} : await api(1,'',{...data,lang},201);
      const share = await api(1,'/'+quiz.id+'/share',{url:'https://example.org',user_id:2});
      assert.equal(share.messageId,'invitation-'+prepared.length);
      const {user_id,result,allow_user_chats,allow_group_chats} = prepared.at(-1);
      assert.equal(user_id,1);
      assert(allow_user_chats && allow_group_chats);
      assert.equal(result.type,'article');
      assert.deepEqual(result.reply_markup.inline_keyboard,[[{text:'🎮 '+label,url:quiz.url}]]);
      assert(!result.input_message_content.message_text.includes('https://'));
      for (const secret of [data.answers,data.message,'X <script>?']) assert(!JSON.stringify(result).includes(secret));
      if (lang!=='uz') await api(1,'/'+quiz.id,null,200,'DELETE');
    }
    assert.equal(notices.length,0);
    console.log('Private owner-only inline invitations in three languages OK');
    await testBotInvite(id);
    const replies = [];
    const ctx = {from:{language_code:'en'},chat:{type:'private'},reply:(...args)=>replies.push(args)};
    assert(await keyboards.openQuiz(ctx,'quiz_'+id));
    assert.equal(replies[0][1].reply_markup.inline_keyboard[0][0].web_app.url,config.webappUrl+'?tab=quiz&quiz='+id);
    const invite = await api(2,'/'+id);
    assert.deepEqual(invite.questions, questions);
    for (const field of ['message','answers','results','result','creator_id']) assert(!(field in invite));
    const finish = '/'+id+'/finish';
    await api(1,finish,{guesses:data.answers},403);
    await api(2,finish,{guesses:'01'},400);
    const first = await api(2,finish,{guesses:'010101010-',score:10});
    assert.equal(first.result.score,9);
    assert.equal(first.message, data.message);
    assert.deepEqual(await api(2,finish,{guesses:data.answers}),first);
    const attempts = await Promise.all([0,1].map(()=>api(3,finish,{guesses:data.answers})));
    assert.deepEqual(attempts[0],attempts[1]);
    const owner = await api(1,'/'+id);
    assert.equal(owner.url,url);
    assert.deepEqual(owner.results.map(r=>r.score),[10,9]);
    assert.equal(notices.length,2);
    for (const [recipient, , options] of notices) {
      assert.equal(String(recipient),'1');
      assert.equal(options.reply_markup.inline_keyboard[0][0].url,url);
    }
    assert.equal((await api(1,''))[0].count,2);
    assert.deepEqual(await api(2,''),[]);
    assert.equal((await api(2,'/'+id)).results,undefined);
    const init = async (uid, payload, query = '') => {
      const res = await fetch('http://127.0.0.1:'+server.address().port+'/api/webapp/init?start_param='+query,{
        headers: {'X-Telegram-Init-Data':signed(uid,payload)}
      });
      assert.equal(res.status,200);
    };
    const payload = 'quiz_'+id;
    await Promise.all([init(100,payload),init(100,payload)]);
    await init(100,payload);
    await init(101,'',payload); // Unsigned query must not establish the source.
    await init(101,payload);    // Already registered.
    await init(102,'quiz_'+'0'.repeat(32));
    await init(1,payload);      // Author opening their own quiz.
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM referrals')).rows[0].n,0);
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM bonus_transactions')).rows[0].n,0);
    const second = await api(2,'',data,201);
    await db.query("UPDATE friend_quiz_creations SET created_at=NOW()-interval '10 days' WHERE quiz_id=$1",[second.id]);
    await db.query("UPDATE users SET created_at=NOW()-interval '40 days' WHERE telegram_id=43");
    const report = await stats();
    assert(report.trackingSince);
    assert.deepEqual(report.periods,[
      {days:0,creators:2,quizzes:4,signups:3},
      {days:1,creators:1,quizzes:3,signups:2},
      {days:7,creators:1,quizzes:3,signups:2},
      {days:30,creators:2,quizzes:4,signups:2}
    ]);
    await api(2,'/'+id,null,404,'DELETE');
    await api(1,'/'+id,null,200,'DELETE');
    await api(1,'/'+id+'/share',{},404);
    await api(2,'/'+id,null,404);
    await init(103,payload); // Deleted quiz cannot acquire a new user.
    assert.deepEqual(await stats(),report);
    console.log('Admin-only analytics, unique authors, verified signups, periods and deletion OK');
    assert.equal((await db.query('SELECT * FROM friend_results')).rowCount,0);
    console.log('Signed invites, ownership, message privacy, scoring, duplicate submits, notifications and deletion OK');
  } finally {
    server?.close();
    await db.query('DROP SCHEMA '+schema+' CASCADE');
  }
}
if (url) integration().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>db.pool.end());
else console.log('Set QUIZ_TEST_DATABASE_URL to run integration checks.');
