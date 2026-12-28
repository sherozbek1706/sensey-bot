window.winterGame = (() => {
  const rules = MillionRules;
  const copy = {
    uz: {
      title: 'Millionga yetkaz', best: 'Rekord', turn: 'Yurish', goal: 'Maqsad',
      intro: '100 ball bilan boshlang. Ikki eshikdan birini tanlab, 1 000 000 ballga yeting!',
      tip: 'Vaqt har ikki yurishda qisqaradi. Vaqt tugasa yoki ball 0 va undan pastga tushsa, o‘yin tugaydi.',
      start: 'Boshlash', retry: 'Yana o‘ynash', resume: 'Davom etish', paused: 'Tanaffus', quit: 'Boshiga qaytish',
      music: 'Musiqa', pause: 'To‘xtatib turish', choose: 'Eshikni tanlang', risk: 'Kamroq yo‘qoting!',
      timeout: 'Vaqt tugadi!', empty: 'Ball tugadi!', win: 'Millionga yetdingiz!', peak: 'Eng yuqori ball', record: 'Yangi rekord!',
      streak: 'Ketma-ket eng yaxshi tanlov', rules: 'Hisob butun songacha pastga yaxlitlanadi. Faqat o‘yin ballari.', soundError: 'Musiqa yuklanmadi'
    },
    ru: {
      title: 'Дойди до миллиона', best: 'Рекорд', turn: 'Ход', goal: 'Цель',
      intro: 'На старте 100 очков. Выбирайте одну из двух дверей и наберите 1 000 000 очков!',
      tip: 'Каждые два хода времени всё меньше. Игра заканчивается, если время истекло или счёт упал до нуля или ниже.',
      start: 'Начать', retry: 'Играть ещё', resume: 'Продолжить', paused: 'Пауза', quit: 'В начало',
      music: 'Музыка', pause: 'Пауза', choose: 'Выберите дверь', risk: 'Потеряйте меньше!',
      timeout: 'Время вышло!', empty: 'Очки закончились!', win: 'Есть миллион!', peak: 'Максимум очков', record: 'Новый рекорд!',
      streak: 'Лучших ходов подряд', rules: 'Счёт округляется вниз до целого. Только игровые очки.', soundError: 'Музыка недоступна'
    },
    en: {
      title: 'Reach a Million', best: 'Best', turn: 'Turn', goal: 'Goal',
      intro: 'Start with 100 points. Pick one of two doors each turn to reach 1,000,000!',
      tip: 'You get less time every two turns. The game ends if time runs out or your score drops to zero or below.',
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
      <div class="mg-alert" role="status" hidden></div>
    </div>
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
    $('.mg-best span').textContent = words.best;
    $('.mg-best b').textContent = number(best);
    $('.mg-sound').setAttribute('aria-label', words.music);
    $('.mg-pause').setAttribute('aria-label', words.pause);
    $('.mg-pause').hidden = !playing;
    $('.mg-play').hidden = !playing;
    $('.mg-menu').hidden = playing;
    $('.mg-note').textContent = playing ? words.rules : words.tip;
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
      $('.mg-go').textContent = intro ? words.start : paused ? words.resume : words.retry;
      $('.mg-quit').hidden = intro;
      $('.mg-quit').textContent = words.quit;
    }
  }

  function haptic(type) {
    try { window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(type); } catch {}
  }

  function finish(reason) {
    cancelAnimationFrame(frame);
    mode = reason;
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
      pair = rules.deal(score, round);
      remaining = rules.timeFor(round);
      if (round === 1 || round === 7 || round === 13 || round === 19) {
        music.playbackRate = 1 + (round - 1) / 150;
      }
    }
    render();
    const now = performance.now();
    deadline = now + remaining;
    lockedUntil = now + 170;
    tick(now);
  }

  function choose(i) {
    const now = performance.now();
    if (mode !== 'play' || now < lockedUntil) return;
    if (now >= deadline) return finish('timeout');
    cancelAnimationFrame(frame);
    const old = score;
    score = rules.apply(old, pair[i]);
    streak = score > rules.apply(old, pair[1 - i]) ? streak + 1 : 0;
    peak = Math.max(peak, score);
    if (peak > best) {
      best = peak;
      save(bestKey, best);
      $('.mg-best b').textContent = number(best);
    }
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

  $('.mg-go').onclick = () => {
    if (!active || mode === 'play') return;
    if (mode !== 'intro' && mode !== 'paused' && performance.now() < lockedUntil) return;
    if (mode !== 'paused') {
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
  $('.mg-quit').onclick = () => { mode = 'intro'; render(); };
  doors.forEach((door, i) => { door.onclick = () => choose(i); });
  document.addEventListener('keydown', event => {
    if (!active || mode !== 'play' || event.repeat || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowLeft') choose(0);
    if (event.key === 'ArrowRight') choose(1);
    if (event.key === 'Escape') pause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  window.Telegram?.WebApp?.onEvent?.('deactivated', pause);
  return {
    pause,
    setLanguage(lang) {
      words = copy[lang] || copy.uz;
      language = lang;
      if (active) render();
    },
    setActive(open, userId) {
      if (!open) pause();
      active = open;
      if (open) {
        bestKey = 'million.best.' + (userId || 'guest');
        best = Number(read(bestKey)) || 0;
        render();
        updateMusic();
      }
    }
  };
})();
