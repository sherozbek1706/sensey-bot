window.winterGame = (() => {
  const rules = MillionRules;
  const copy = {
    uz: {
      blocked: '5 daqiqalik blok',
      blockedMessage: 'Siz 5 daqiqaga bloklandingiz.',
      fastDoor: 'Sabab — bitta eshikni juda tez bosdingiz.',
      sameDoor: 'Sabab — bir xil eshikni tanaffussiz bosdingiz.',
      rapid: 'Sabab — eshiklarni ketma-ket juda tez bosdingiz.',
      invalidRun: 'Bu urinish reytingga kiritilmadi. Avvalgi rekordingiz saqlandi.',

      ranking: 'Reyting',
      leaders: 'Eng yaxshi 100 o‘yinchi',
      you: 'Siz',
      noScores: 'Hali natija yo‘q. Birinchi bo‘ling!',
      loadFailed: 'Reytingni yuklab bo‘lmadi',
      refresh: 'Yangilash',
      back: 'Orqaga',
      loading: 'Yuklanmoqda…',
      signIn: 'Reyting uchun Telegram orqali kiring.',
      offline: 'Natija faqat qurilmada saqlandi.',
      saving: 'Yuborilmoqda…',
      retrySave: 'Natijani qayta yuborish',
      disclosure: 'Reytingda Telegram ismingiz va eng yuqori ballingiz ko‘rinadi.',

      title: 'Millionga yetkaz', best: 'Rekord', turn: 'Yurish', goal: 'Maqsad',
      intro: '100 ball bilan boshlang. Ikki eshikdan birini tanlab, 1 000 000 ballga yeting!',
      tip: 'Har 2 yurishda vaqt qisqaradi. Vaqt tugasa yoki ball 0 ga yoki undan pastga tushsa, yutqazasiz.',
      start: 'Boshlash', retry: 'Yana o‘ynash', resume: 'Davom etish', paused: 'Tanaffus', quit: 'Boshiga qaytish',
      music: 'Musiqa', pause: 'To‘xtatib turish', choose: 'Eshikni tanlang', risk: 'Kamroq yo‘qoting!',
      timeout: 'Vaqt tugadi!', empty: 'Ball tugadi!', win: 'Millionga yetdingiz!', peak: 'Eng yuqori ball', record: 'Yangi rekord!',
      streak: 'Ketma-ket eng yaxshi tanlov', rules: 'Hisob butun songacha pastga yaxlitlanadi. Faqat o‘yin ballari.', soundError: 'Musiqa yuklanmadi'
    },
    ru: {
      blocked: 'Блокировка на 5 минут',
      blockedMessage: 'Игра заблокирована на 5 минут.',
      fastDoor: 'Причина — слишком быстрые нажатия на одну дверь.',
      sameDoor: 'Причина — непрерывные нажатия на одну и ту же дверь.',
      rapid: 'Причина — слишком много быстрых нажатий подряд.',
      invalidRun: 'Попытка не засчитана. Предыдущий рекорд сохранён.',

      ranking: 'Рейтинг',
      leaders: 'Топ-100 игроков',
      you: 'Вы',
      noScores: 'Пока нет результатов. Станьте первым!',
      loadFailed: 'Не удалось загрузить рейтинг',
      refresh: 'Обновить',
      back: 'Назад',
      loading: 'Загрузка…',
      signIn: 'Для участия откройте игру в Telegram.',
      offline: 'Результат сохранён только на устройстве.',
      saving: 'Отправка…',
      retrySave: 'Отправить результат ещё раз',
      disclosure: 'В рейтинге видны ваше имя в Telegram и лучший результат.',

      title: 'Дойди до миллиона', best: 'Рекорд', turn: 'Ход', goal: 'Цель',
      intro: 'На старте 100 очков. Выбирайте одну из двух дверей и наберите 1 000 000 очков!',
      tip: 'Каждые 2 хода времени меньше. Время вышло или счёт ≤ 0 — игра окончена.',
      start: 'Начать', retry: 'Играть ещё', resume: 'Продолжить', paused: 'Пауза', quit: 'В начало',
      music: 'Музыка', pause: 'Пауза', choose: 'Выберите дверь', risk: 'Потеряйте меньше!',
      timeout: 'Время вышло!', empty: 'Очки закончились!', win: 'Есть миллион!', peak: 'Максимум очков', record: 'Новый рекорд!',
      streak: 'Лучших ходов подряд', rules: 'Счёт округляется вниз до целого. Только игровые очки.', soundError: 'Музыка недоступна'
    },
    en: {
      blocked: '5-minute block',
      blockedMessage: 'You’re blocked for 5 minutes.',
      fastDoor: 'Reason — tapping one door too quickly.',
      sameDoor: 'Reason — repeatedly tapping the same door without a break.',
      rapid: 'Reason — too many rapid taps in a row.',
      invalidRun: 'This run did not count. Your previous record is safe.',

      ranking: 'Ranking',
      leaders: 'Top 100 players',
      you: 'You',
      noScores: 'No scores yet. Be the first!',
      loadFailed: 'Could not load rankings',
      refresh: 'Refresh',
      back: 'Back',
      loading: 'Loading…',
      signIn: 'Open in Telegram to join the rankings.',
      offline: 'Saved on this device only.',
      saving: 'Saving…',
      retrySave: 'Retry score upload',
      disclosure: 'The rankings show your Telegram first name and best score.',

      title: 'Reach a Million', best: 'Best', turn: 'Turn', goal: 'Goal',
      intro: 'Start with 100 points. Pick one of two doors each turn to reach 1,000,000!',
      tip: 'Less time every 2 turns. You lose if time runs out or your score drops to 0 or below.',
      start: 'Start', retry: 'Play again', resume: 'Resume', paused: 'Paused', quit: 'Back to start',
      music: 'Music', pause: 'Pause', choose: 'Pick a door', risk: 'Lose fewer points!',
      timeout: 'Time’s up!', empty: 'Out of points!', win: 'A million points!', peak: 'Peak score', record: 'New record!',
      streak: 'Best moves in a row', rules: 'Scores round down to whole numbers. Game points only.', soundError: 'Music unavailable'
    }
  };
  const root = document.getElementById('tab-game');
  const icon = path => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const soundOn = icon('M4 9h4l5-5v16l-5-5H4zM17 9q3 3 0 6m3-9q5 6 0 12');
  const soundOff = icon('M4 9h4l5-5v16l-5-5H4zM17 10l5 5m0-5-5 5');
  const trophy = icon('M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-4 1h8');
  const pauseIcon = icon('M8 5v14m8-14v14');
  const clock = icon('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2');
  const door = i => `<button class="mg-door" data-door="${i}"><span></span></button>`;
  root.innerHTML = `
    <div class="mg-scene">
      <div class="mg-snow" aria-hidden="true"></div>
      <div class="mg-head">
        <div class="mg-best">${trophy}<span></span><b></b></div>
        <button class="mg-ranking"></button>
        <button class="mg-pause">${pauseIcon}</button>
        <button class="mg-sound"></button>
      </div>
      <div class="mg-menu">
        <h1></h1>
        <div class="mg-summary"></div>
        <div class="mg-mascot"></div>
        <div class="mg-panel">
          <p></p>
          <button class="mg-go"></button>
          <button class="mg-quit"></button>
        </div>
      </div>
      <div class="mg-play" hidden>
        <div class="mg-time">${clock}<div><i></i></div><b></b></div>
        <div class="mg-round"></div>
        <strong class="mg-score" aria-live="polite"></strong>
        <div class="mg-goal"></div>
        <div class="mg-doors">${door(0)}${door(1)}</div>
        <div class="mg-prompt"></div>
      </div>
      <section class="mg-board" hidden>
        <div class="mg-board-head">
          <button class="mg-back">${icon('M20 12H4m7-7-7 7 7 7')}</button>
          <h2></h2>
          <button class="mg-refresh">${icon('M20 10a8 8 0 1 0-1 6M20 4v6h-6')}</button>
        </div>
        <div class="mg-mine" hidden></div>
        <div class="mg-rows" role="list"></div>
        <p class="mg-board-status" role="status"></p>
      </section>
      <div class="mg-alert" role="status" hidden></div>
    </div>
    <button class="mg-sync" hidden></button>
    <p class="mg-info"></p>
    <p class="mg-note"></p>`;
  const $ = selector => root.querySelector(selector);
  const doors = [...root.querySelectorAll('.mg-door')];
  const music = new Audio();
  music.preload = 'none';
  music.loop = true;
  music.volume = 0.46;
  music.src = '/million.mp3';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  let enabled = read('million.music') !== 'off';
  let words = copy.uz, language = 'uz', active = false;
  let mode = 'intro', bestKey, best = 0, priorBest, peak, round, score, pair;
  let frame, deadline, remaining, lockedUntil = 0, notice, streak = 0;
  const number = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, language === 'en' ? ',' : ' ');
  const label = ({op, value}) => op + (op === '×' || op === '÷'
    ? String(value / 10).replace('.', language === 'en' ? '.' : ',') : number(value));

  const board = $('.mg-board');
  let gameSeed = null, random = Math.random, taps = [], startedAt;
  let block = null, blockTimer, nextBlockCheck = 0, spamExempt = false;
  async function checkBlock(current) {
    nextBlockCheck = performance.now() + 5000;
    try {
      const status = await api('block-status');
      if (block === current && status?.blocked === false) {
        current.until = 0;
        updateBlockClock();
      }
    } catch {
      // When offline keep the existing countdown.
    }
  }

  function updateBlockClock() {
    clearTimeout(blockTimer);
    if (!block) return;
    const left = Math.ceil((block.until - Date.now()) / 1000);
    if (left <= 0) {
      block = null;
      save(bestKey + '.block', 'null');
      // Never resubmit an expired penalty as a new violation.
      pending = null;
      mode = 'intro';
      render();
      return;
    }
    $('.mg-summary').textContent = [Math.floor(left / 60), left % 60]
      .map(n => String(n).padStart(2, '0')).join(':');
    if (active && !document.hidden && signedIn() && block.server !== false &&
        !pending && !saving && performance.now() >= nextBlockCheck) checkBlock(block);
    if (active) blockTimer = setTimeout(updateBlockClock, 1000);
  }

  function applyBlock(reason, remainingMs, server = false) {
    cancelAnimationFrame(frame);
    block = { reason, until: Date.now() + remainingMs, server };
    nextBlockCheck = performance.now() + 5000;
    save(bestKey + '.block', JSON.stringify(block));
    gameSeed = null;
    mode = 'blocked';
    starting = false;
    updateMusic();
    render();
    haptic('heavy');
  }
  let starting = false, pending = null, saving = null, boardVersion = 0;
  const signedIn = () => Boolean(window.Telegram?.WebApp?.initData);

  async function api(endpoint, body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch('/api/webapp/million/' + endpoint, {
        method: body ? 'POST' : 'GET',
        headers: tgHeaders({ 'Content-Type': 'application/json' }),
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        keepalive: endpoint === 'finish'
      });
      if (response.status === 429) {
        const data = await response.json();
        if (data.remainingMs > 0 && ['fastDoor', 'sameDoor', 'rapid'].includes(data.reason)) {
          applyBlock(data.reason, data.remainingMs, true);
          return null;
        }
      }
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  function restoreBest(value) {
    if (value > best) {
      best = value;
      save(bestKey, best);
      $('.mg-best b').textContent = number(best);
    }
  }

  function syncStatus() {
    const sync = $('.mg-sync');
    sync.hidden = !pending || mode === 'play' || mode === 'blocked';
    sync.disabled = Boolean(saving);
    sync.textContent = saving ? words.saving : words.retrySave;
    $('.mg-info').textContent = mode === 'blocked' ? '' : !board.hidden || mode === 'intro'
      ? (signedIn() ? words.disclosure : words.signIn)
      : gameSeed === null && !pending ? words.offline : '';
  }

  function upload() {
    if (saving || !pending) return saving;
    saving = api('finish', pending).then(data => {
      if (data) restoreBest(data.best);
      pending = null;
    }).catch(() => {
      // Keep the sequence available for a manual retry until the next game.
    }).finally(() => {
      saving = null;
      syncStatus();
      if (!board.hidden) showBoard();
    });
    syncStatus();
    return saving;
  }

  function rankRow(player) {
    const row = document.createElement('div');
    row.className = 'mg-row';
    row.dataset.rank = player.rank;
    row.classList.toggle('mg-self', player.me);
    row.setAttribute('role', 'listitem');
    const rank = document.createElement('span');
    rank.textContent = '#' + player.rank;
    const name = document.createElement('bdi');
    name.textContent = player.me ? words.you + ' · ' + player.name : player.name;
    const score = document.createElement('b');
    score.textContent = number(player.score);
    row.append(rank, name, score);
    return row;
  }

  function closeBoard() {
    boardVersion++;
    board.hidden = true;
    $('.mg-head').hidden = false;
    $('.mg-menu').hidden = false;
    render();
  }

  async function showBoard() {
    if (!active || starting || mode === 'play') return;
    const version = ++boardVersion;
    board.hidden = false;
    $('.mg-head').hidden = $('.mg-menu').hidden = true;
    $('.mg-board h2').textContent = words.leaders;
    $('.mg-back').setAttribute('aria-label', words.back);
    $('.mg-refresh').setAttribute('aria-label', words.refresh);
    $('.mg-refresh').disabled = true;
    $('.mg-note').hidden = true;
    syncStatus();
    const status = $('.mg-board-status'), rows = $('.mg-rows'), mine = $('.mg-mine');
    rows.replaceChildren();
    mine.hidden = true;
    status.textContent = words.loading;
    try {
      if (saving) await saving;
      if (version !== boardVersion) return;
      const result = await api('leaderboard');
      if (version !== boardVersion) return;
      status.textContent = result.top.length ? '' : words.noScores;
      rows.replaceChildren(...result.top.map(rankRow));
      rows.scrollTop = 0;
      if (result.mine) {
        restoreBest(result.mine.score);
        mine.replaceChildren(rankRow(result.mine));
        mine.hidden = false;
      }
    } catch {
      if (version === boardVersion) status.textContent = words.loadFailed;
    } finally {
      if (version === boardVersion) $('.mg-refresh').disabled = false;
    }
  }
  $('.mg-ranking').onclick = showBoard;
  $('.mg-refresh').onclick = showBoard;
  $('.mg-back').onclick = closeBoard;
  $('.mg-sync').onclick = upload;

  function updateMusic() {
    $('.mg-sound').innerHTML = enabled ? soundOn : soundOff;
    $('.mg-sound').setAttribute('aria-pressed', enabled);
    if (mode !== 'play' || !enabled || !active) {
      music.pause();
      return;
    }
    music.play().catch(error => {
      if (error.name === 'AbortError' || !active || mode !== 'play') return;
      $('.mg-alert').textContent = words.soundError;
      $('.mg-alert').hidden = false;
      clearTimeout(notice);
      notice = setTimeout(() => $('.mg-alert').hidden = true, 2000);
    });
  }

  function render() {
    const playing = mode === 'play', paused = mode === 'paused', intro = mode === 'intro';
    root.dataset.mode = mode;
    root.lang = language;
    if (!board.hidden) return showBoard();
    $('.mg-ranking').hidden = playing;
    $('.mg-ranking').textContent = words.ranking;
    $('.mg-ranking').disabled = starting;
    $('.mg-note').hidden = false;
    syncStatus();
    $('.mg-best span').textContent = words.best;
    $('.mg-best b').textContent = number(best);
    $('.mg-sound').setAttribute('aria-label', words.music);
    $('.mg-pause').setAttribute('aria-label', words.pause);
    $('.mg-pause').hidden = !playing;
    $('.mg-play').hidden = !playing;
    $('.mg-menu').hidden = playing;
    $('.mg-note').textContent = playing ? words.rules : words.tip;
    if (mode === 'blocked') {
      $('.mg-menu h1').textContent = words.blocked;
      $('.mg-panel p').textContent = words[block.reason];
      $('.mg-go').textContent = words.blockedMessage;
      $('.mg-go').disabled = true;
      $('.mg-quit').hidden = true;
      $('.mg-note').textContent = words.invalidRun;
      updateBlockClock();
      return;
    }
    if (playing) {
      $('.mg-round').textContent = words.turn + ' ' + round;
      $('.mg-score').textContent = number(score);
      $('.mg-goal').textContent = words.goal + ' · ' + number(rules.goal);
      const defense = pair.every(card => rules.apply(score, card) < score);
      $('.mg-prompt').textContent = defense ? words.risk
        : streak >= 2 ? '★ ' + words.streak + ' · ' + streak : words.choose;
      $('.mg-prompt').classList.toggle('mg-highlight', defense || streak >= 2);
      doors.forEach((button, i) => {
        const text = label(pair[i]);
        button.querySelector('span').textContent = text;
        button.classList.toggle('mg-long', text.length >= 7);
      });
    } else {
      $('.mg-menu h1').textContent = intro ? words.title : words[mode];
      $('.mg-summary').textContent = intro ? '100  →  ' + number(rules.goal)
        : words.turn + ' ' + round + '  ·  ' + number(score);
      $('.mg-panel p').textContent = intro ? words.intro : paused ? words.goal + ' · ' + number(rules.goal)
        : (peak > priorBest ? words.record : words.peak) + '  ' + number(peak);
      $('.mg-go').disabled = $('.mg-quit').disabled = starting;
      $('.mg-go').textContent = starting ? words.loading : intro ? words.start : paused ? words.resume : words.retry;
      $('.mg-quit').hidden = intro;
      $('.mg-quit').textContent = words.quit;
    }
  }

  function haptic(type) {
    try { window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(type); } catch {}
  }

  function submitRun(violation = false) {
    if (gameSeed !== null && (violation || taps.some(tap => tap[2]))) {
      pending = { seed: gameSeed, taps };
      upload();
    }
  }

  function finish(reason) {
    cancelAnimationFrame(frame);
    mode = reason;
    restoreBest(peak);
    submitRun();
    lockedUntil = performance.now() + 400;
    updateMusic();
    render();
    haptic(reason === 'win' ? 'heavy' : 'medium');
  }

  function tick(now) {
    if (mode !== 'play') return;
    remaining = Math.max(0, deadline - now);
    if (!remaining) return finish('timeout');
    const fraction = Math.min(1, remaining / rules.timeFor(round));
    $('.mg-time i').style.transform = `scaleX(${fraction})`;
    $('.mg-time').classList.toggle('mg-urgent', fraction <= 0.3);
    const time = (Math.ceil(Math.min(remaining, rules.timeFor(round)) / 100) / 10).toFixed(1);
    const digits = $('.mg-time b');
    if (digits.textContent !== time) digits.textContent = time;
    frame = requestAnimationFrame(tick);
  }

  function run(resume = false) {
    mode = 'play';
    if (!resume) {
      pair = rules.deal(score, round, random);
      remaining = rules.timeFor(round);
      if (round === 1 || round === 7 || round === 13 || round === 19) {
        music.playbackRate = 1 + (round - 1) / 150;
      }
    }
    render();
    const now = performance.now();
    deadline = now + remaining;
    lockedUntil = now + rules.inputLockMs;
    tick(now);
  }

  function choose(i) {
    const now = performance.now();
    if (mode !== 'play') return;
    if (now >= deadline) return finish('timeout');
    // Inspect every press before ignoring double-taps or changing the score.
    taps.push([Math.round(now - startedAt), i, Number(now >= lockedUntil)]);
    const reason = !spamExempt && rules.spamReason(taps);
    if (reason) {
      submitRun(true);
      applyBlock(reason, rules.blockMs);
      return;
    }
    if (now < lockedUntil) return;
    cancelAnimationFrame(frame);
    const old = score;
    score = rules.apply(old, pair[i]);
    streak = score > rules.apply(old, pair[1 - i]) ? streak + 1 : 0;
    peak = Math.max(peak, score);
    if (score <= 0) return finish('empty');
    if (score >= rules.goal) return finish('win');
    haptic('light');
    round++;
    run();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      doors[i].animate?.([
        { filter: 'brightness(1.45)', transform: 'scale(.96)' },
        { filter: 'brightness(1)', transform: 'scale(1)' }
      ], 210);
      $('.mg-score').animate?.([
        { color: score > old ? '#80ffcc' : '#ffb5b0', transform: 'scale(1.12)' },
        { color: '#fff', transform: 'scale(1)' }
      ], 320);
    }
  }

  function pause() {
    if (mode !== 'play') return;
    remaining = deadline - performance.now();
    if (remaining <= 0) return finish('timeout');
    cancelAnimationFrame(frame);
    mode = 'paused';
    updateMusic();
    render();
  }

  $('.mg-go').onclick = async () => {
    if (starting || !active || mode === 'play' || mode === 'blocked') return;
    if (mode !== 'intro' && mode !== 'paused' && performance.now() < lockedUntil) return;
    if (mode !== 'paused') {
      starting = true;
      render();
      taps = [];
      gameSeed = null;
      random = Math.random;
      if (signedIn()) {
        // Start playback from the tap so Telegram's mobile WebView permits audio.
        if (enabled) music.play().catch(() => {});
        if (saving) await saving;
        if (pending) await upload();
        if (block) return;
        try {
          const session = await api('start', {});
          if (!session) return;
          spamExempt = session.spamExempt === true;
          gameSeed = session.seed;
          random = rules.sequence(gameSeed);
          restoreBest(session.best);
          pending = null;
        } catch {
          // A connection failure should still allow a local game.
        }
      }
      starting = false;
      if (!active || document.hidden || document.querySelector('#modalBackdrop.open')) {
        music.pause();
        render();
        return;
      }
      startedAt = performance.now();
      score = peak = 100;
      streak = 0;
      round = 1;
      priorBest = best;
      music.currentTime = 0;
    }
    run(mode === 'paused');
    updateMusic();
  };
  $('.mg-sound').onclick = () => {
    enabled = !enabled;
    save('million.music', enabled ? 'on' : 'off');
    updateMusic();
  };
  $('.mg-pause').onclick = pause;
  $('.mg-quit').onclick = () => {
    if (mode === 'paused') {
      restoreBest(peak);
      submitRun();
    }
    mode = 'intro';
    render();
  };
  doors.forEach((door, i) => { door.onclick = () => choose(i); });
  document.addEventListener('keydown', event => {
    if (!active || mode !== 'play' || event.repeat || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowLeft') choose(0);
    if (event.key === 'ArrowRight') choose(1);
    if (event.key === 'Escape') pause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  window.addEventListener('online', () => {
    if (pending && block && block.until > Date.now()) upload();
  });
  window.Telegram?.WebApp?.onEvent?.('deactivated', pause);
  return {
    pause,
    setLanguage(lang) {
      words = copy[lang] || copy.uz;
      language = lang;
      if (active) render();
    },
    setActive(open, userId, isAdmin = false) {
      if (!open) {
        pause();
        if (starting) music.pause();
        if (!board.hidden) closeBoard();
      }
      active = open;
      if (!open) clearTimeout(blockTimer);
      if (open) {
        bestKey = 'million.best.' + (userId || 'guest');
        best = Number(read(bestKey)) || 0;
        spamExempt = isAdmin === true;
        if (spamExempt) {
          clearTimeout(blockTimer);
          block = null;
          if (mode === 'blocked') mode = 'intro';
          save(bestKey + '.block', 'null');
        }
        try {
          const cached = !spamExempt && JSON.parse(read(bestKey + '.block'));
          if (cached?.until > Date.now()) {
            block = cached;
            nextBlockCheck = 0;
            mode = 'blocked';
          }
        } catch {}
        render();
        updateMusic();
      }
    }
  };
})();
