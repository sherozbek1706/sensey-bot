const { randomBytes } = require('node:crypto');
const db = require('../../db');
const config = require('../../config');
const { resolveWebAppUser } = require('../middlewares/telegramAuth');
const bank = require('../../../public/quiz-questions.json');

const name = user => (user.firstName.trim() || user.username || '🐧').slice(0, 64);
const validText = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit && !value.includes('\0');

function parseQuiz(body) {
  const { category, questions, answers, message, lang } = body;
  if (!['friends', 'love', 'family', 'birthday', 'fun', 'custom'].includes(category) ||
      !['uz', 'ru', 'en'].includes(lang) || typeof answers !== 'string' || !/^[01]{10}$/.test(answers) ||
      !Array.isArray(questions) || questions.length !== 10 ||
      typeof message !== 'string' || message.length > 500 || message.includes('\0')) return null;

  const clean = [], seen = new Set();
  for (const q of questions) {
    if (typeof q === 'string' && Object.hasOwn(bank, q) && q.startsWith(category)) {
      clean.push(q);
    } else if (Array.isArray(q) && q.length === 3 && q.every((s, i) => validText(s, i ? 60 : 120))) {
      const item = q.map(s => s.trim());
      if (item[1].toLowerCase() === item[2].toLowerCase()) return null;
      clean.push(item);
    } else return null;
    const key = JSON.stringify(clean.at(-1)).toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
  }
  return { category, questions: clean, answers, message: message.trim(), lang };
}

function invitation(quiz, url) {
  const [title, prompt, button] = {
    uz: ['Meni qanchalik taniysan?', '10 ta savoldan nechtasini topa olasan? Har biriga 7 soniya!', 'Testni ochish'],
    ru: ['Как хорошо ты меня знаешь?', 'Сколько из 10 ответов угадаешь? На каждый вопрос 7 секунд!', 'Открыть тест'],
    en: ['How well do you know me?', 'How many of my 10 answers can you guess? You get 7 seconds each!', 'Open quiz']
  }[quiz.lang];
  return {
    type: 'article',
    id: quiz.id,
    title,
    input_message_content: { message_text: '🐧 <b>' + title + '</b>\n\n' + prompt, parse_mode: 'HTML' },
    reply_markup: { inline_keyboard: [[{ text: '🎮 ' + button, url }]] }
  };
}

async function notify(bot, quiz, player, score, link) {
  if (!bot || config.disableBotPolling) return;
  const [line, label] = {
    uz: [player + ' testingizni yakunladi', 'Natijalarni ko‘rish'],
    ru: [player + ' прошёл ваш тест', 'Посмотреть результаты'],
    en: [player + ' completed your quiz', 'View results']
  }[quiz.lang];
  await bot.telegram.sendMessage(quiz.creator_id, '🐧 ' + line + ' · ' + score + '/10', {
    reply_markup: { inline_keyboard: [[{ text: label, url: link }]] }
  });
}

module.exports = function quizRouter(getBotUsername) {
  const router = require('express').Router();
  const route = handler => async (req, res) => {
    try {
      const user = resolveWebAppUser(req, { requireVerified: true });
      if (!user.verified) return res.sendStatus(401);
      const link = async id => 'https://t.me/' + await getBotUsername(req.bot) + '?startapp=quiz_' + id;
      await handler(req, res, user, link);
    } catch (err) {
      if (err.status) return res.sendStatus(err.status);
      console.error('[Quiz]', err.code || 'unavailable');
      res.sendStatus(500);
    }
  };

  router.post('/', route(async (req, res, user, link) => {
    const data = parseQuiz(req.body || {});
    if (!data) return res.sendStatus(400);
    const id = randomBytes(16).toString('hex');
    const url = await link(id);
    await db.query(`WITH created AS (
        INSERT INTO friend_quizzes (id,creator_id,creator_name,category,lang,questions,answers,message)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        RETURNING id, creator_id, created_at
      )
      INSERT INTO friend_quiz_creations (quiz_id, creator_id, created_at)
      SELECT id, creator_id, created_at FROM created`,
      [id, user.userId, name(user), data.category, data.lang, JSON.stringify(data.questions), data.answers, data.message]);
    res.status(201).json({ id, url });
  }));

  router.get('/', route(async (req, res, user) => {
    const { rows } = await db.query(`SELECT q.id, q.category, q.created_at,
      (SELECT count(*) FROM friend_results WHERE quiz_id=q.id) AS count
      FROM friend_quizzes q WHERE creator_id=$1 ORDER BY created_at DESC`, [user.userId]);
    res.json(rows);
  }));

  router.get('/admin/stats', route(async (req, res, user) => {
    if (user.userId !== config.adminId) return res.sendStatus(403);
    const { rows } = await db.query(`
      WITH periods AS (
        SELECT days,
          CASE WHEN days = 0 THEN '-infinity'::timestamptz
            ELSE ((NOW() AT TIME ZONE 'Asia/Tashkent')::date - (days - 1))::timestamp
              AT TIME ZONE 'Asia/Tashkent' END AS since
        FROM (VALUES (0), (1), (7), (30)) AS ranges(days)
      )
      SELECT days, COUNT(DISTINCT creator_id) AS creators, COUNT(quiz_id) AS quizzes,
        (SELECT COUNT(*) FROM users WHERE joined_via_quiz AND created_at >= p.since) AS signups,
        (SELECT value::timestamptz FROM app_settings WHERE key='quiz_tracking_since') AS tracking_since
      FROM periods p LEFT JOIN friend_quiz_creations c ON c.created_at >= p.since
      GROUP BY days, p.since ORDER BY days
    `);
    res.json({
      trackingSince: rows[0].tracking_since,
      periods: rows.map(({ days, creators, quizzes, signups }) => ({ days, creators, quizzes, signups }))
    });
  }));

  router.delete('/:id', route(async (req, res, user) => {
    const removed = await db.query('DELETE FROM friend_quizzes WHERE id=$1 AND creator_id=$2', [req.params.id, user.userId]);
    if (!removed.rowCount) return res.sendStatus(404);
    res.json({ deleted: true });
  }));

  router.get('/:id', route(async (req, res, user, link) => {
    const { rows: [quiz] } = await db.query('SELECT * FROM friend_quizzes WHERE id=$1', [req.params.id]);
    if (!quiz) return res.sendStatus(404);
    const { id, category, questions, creator_name: creator, answers, message } = quiz;
    const payload = { id, category, creator, questions };
    if (user.userId === quiz.creator_id) {
      const { rows } = await db.query(`SELECT player_name AS name, guesses, score, created_at
        FROM friend_results WHERE quiz_id=$1 ORDER BY score DESC, created_at`, [id]);
      return res.json({ ...payload, owner: true, answers, message, results: rows, url: await link(id) });
    }
    const { rows: [result] } = await db.query('SELECT guesses,score FROM friend_results WHERE quiz_id=$1 AND player_id=$2', [id,user.userId]);
    res.json(result ? { ...payload, answers, message, result } : payload);
  }));

  router.post('/:id/share', route(async (req, res, user, link) => {
    const { rows: [quiz] } = await db.query(
      'SELECT id, lang FROM friend_quizzes WHERE id=$1 AND creator_id=$2', [req.params.id, user.userId]);
    if (!quiz) return res.sendStatus(404);
    if (!req.bot || config.disableBotPolling) return res.sendStatus(503);

    const result = invitation(quiz, await link(quiz.id));
    try {
      const prepared = await req.bot.telegram.callApi('savePreparedInlineMessage', {
        user_id: user.userId, result, allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true
      }, { signal: AbortSignal.timeout(8000) });
      res.json({ messageId: prepared.id });
    } catch (err) {
      console.warn('[Quiz] Cannot prepare invitation', err.code || 'unavailable');
      res.sendStatus(502);
    }
  }));

  router.post('/:id/finish', route(async (req, res, user, link) => {
    const guesses = req.body?.guesses;
    if (typeof guesses !== 'string' || !/^[01-]{10}$/.test(guesses)) return res.sendStatus(400);
    const { rows: [quiz] } = await db.query('SELECT * FROM friend_quizzes WHERE id=$1', [req.params.id]);
    if (!quiz) return res.sendStatus(404);
    if (quiz.creator_id === user.userId) return res.sendStatus(403);
    const { id, answers, message } = quiz;
    const score = [...guesses].filter((g, i) => g === answers[i]).length;
    // The first completed attempt wins, including when a client retries after losing the response.
    const inserted = await db.query(`INSERT INTO friend_results (quiz_id,player_id,player_name,guesses,score)
      SELECT id,$2,$3,$4,$5 FROM friend_quizzes WHERE id=$1 ON CONFLICT DO NOTHING`,
      [id, user.userId, name(user), guesses, score]);
    const { rows: [result] } = await db.query('SELECT guesses,score FROM friend_results WHERE quiz_id=$1 AND player_id=$2', [id,user.userId]);
    if (!result) return res.sendStatus(404);
    res.json({ answers, message, result });
    if (inserted.rowCount) {
      link(id).then(url => notify(req.bot, quiz, name(user), score, url)).catch(() => console.warn('[Quiz] Notification unavailable'));
    }
  }));
  return router;
};
