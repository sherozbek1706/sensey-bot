window.friendQuiz = (() => {
  const root = document.getElementById('tab-quiz');
  const copy = {
    picker: ['Meni taniysanmi?', 'Знаешь меня?', 'Know me?'],
    million: ['Millionga yetkaz', 'До миллиона', 'Reach a million'],
    title: ['Meni qanchalik taniysan?', 'Как хорошо ты меня знаешь?', 'How well do you know me?'],
    intro: ['10 ta savolga javob berib, do‘stlaringni sinab ko‘r!', 'Ответь на 10 вопросов и проверь друзей!', 'Answer 10 questions and put your friends to the test!'],
    audience: ['Kim uchun?', 'Для кого?', 'Who’s it for?'],
    friends: ['Do‘stlar', 'Друзья', 'Friends'],
    love: ['Sevgan insonim', 'Для любимых', 'My love'],
    family: ['Oilam', 'Семья', 'Family'],
    birthday: ['Tug‘ilgan kun', 'День рождения', 'Birthday'],
    fun: ['Kulgili savollar', 'С юмором', 'Just for fun'],
    custom: ['O‘zim tuzaman', 'Свои вопросы', 'Write my own'],
    mine: ['Testlarim', 'Мои тесты', 'My quizzes'],
    question: ['Savol', 'Вопрос', 'Question'],
    author: ['O‘zing haqingda javob ber', 'Ответь о себе', 'Answer about yourself'],
    replace: ['Almashtirish', 'Заменить', 'Swap'],
    write: ['O‘zim yozaman', 'Свой вопрос', 'Write my own'],
    back: ['Orqaga', 'Назад', 'Back'],
    exit: ['Boshiga', 'В начало', 'Home'],
    save: ['Saqlash', 'Сохранить', 'Save'],
    option: ['Javob', 'Ответ', 'Answer'],
    formHint: ['Masalan, eng sevimli shahrim?', 'Например, мой любимый город?', 'For example, my favourite city?'],
    invalid: ['Savol va ikkita turli javob yozing. Savollar takrorlanmasin.', 'Введите вопрос и два разных ответа. Не повторяйте вопросы.', 'Enter a question and two different answers. Avoid duplicate questions.'],
    done: ['10 ta javob tayyor!', 'Все 10 ответов готовы!', 'All 10 answers are ready!'],
    note: ['Sirli xabar', 'Секретное послание', 'Secret message'],
    optional: ['Ixtiyoriy', 'По желанию', 'Optional'],
    noteHint: ['Hayotimda borligingdan xursandman!', 'Как здорово, что ты есть!', 'I’m glad you’re in my life!'],
    privacy: ['Havolani olgan har bir kishi testni tugatgach, xabar va javoblaringni ko‘ra oladi.', 'Каждый, у кого есть ссылка, увидит сообщение и ответы после игры.', 'Anyone with the link can see your message and answers after finishing.'],
    review: ['Javoblarni tahrirlash', 'Изменить ответы', 'Edit answers'],
    create: ['Testni yaratish', 'Создать тест', 'Create quiz'],
    ready: ['Testing tayyor!', 'Тест готов!', 'Your quiz is ready!'],
    invitation: ['10 ta savol. Meni qanchalik yaxshi bilishingni tekshiramiz!', '10 вопросов. Посмотрим, как хорошо ты меня знаешь!', '10 questions. Let’s see how well you know me!'],
    share: ['Telegramda ulashish', 'Поделиться в Telegram', 'Share on Telegram'],
    shareLink: ['Havolani ulashish', 'Поделиться ссылкой', 'Share link'],
    preparing: ['Taklif tayyorlanmoqda…', 'Готовим приглашение…', 'Preparing invite…'],
    shareFailed: ['Taklif tayyorlanmadi. Qayta urinib ko‘ring yoki havolani nusxalang.', 'Не удалось подготовить приглашение. Попробуйте ещё раз или скопируйте ссылку.', 'Could not prepare the invite. Try again or copy the link.'],
    copy: ['Havolani nusxalash', 'Копировать ссылку', 'Copy link'],
    copied: ['Havola nusxalandi', 'Ссылка скопирована', 'Link copied'],
    board: ['Natijalar', 'Результаты', 'Results'],
    none: ['Hozircha hech kim o‘ynamadi.', 'Пока никто не сыграл.', 'Nobody has played yet.'],
    empty: ['Hali test yaratmading.', 'Ты пока не создавал тестов.', 'You haven’t created a quiz yet.'],
    new: ['Yangi test tuzish', 'Создать тест', 'Create a quiz'],
    remove: ['Testni o‘chirish', 'Удалить тест', 'Delete quiz'],
    confirm: ['Test va natijalar o‘chadi. Havola ham ishlamaydi. O‘chirilsinmi?', 'Тест, ссылка и результаты будут удалены. Продолжить?', 'Delete this quiz and its results? The link will stop working.'],
    playInfo: ['10 ta savol · Har biriga 7 soniya', '10 вопросов · По 7 секунд', '10 questions · 7 seconds each'],
    disclosure: ['Muallifning javobini top. Isming va javoblaring muallifga ko‘rinadi. Faqat birinchi natijang saqlanadi.', 'Угадай ответы автора. Автор увидит твоё имя и ответы. Учитывается первая попытка.', 'Guess the creator’s answers. They’ll see your name and choices. Only your first result counts.'],
    play: ['Boshlash', 'Начать', 'Start'],
    guess: ['Qaysi javobni tanlagan?', 'Какой ответ выбрал автор?', 'What did they choose?'],
    missing: ['Vaqt tugadi', 'Время вышло', 'Time’s up'],
    perfect: ['Hammasini topding!', 'Всё угадано!', 'A perfect match!'],
    great: ['Juda yaxshi bilasan!', 'Отлично знаешь!', 'You know them so well!'],
    nice: ['Yaxshi natija!', 'Хороший результат!', 'Nicely done!'],
    learn: ['Hali kashf qiladigan sirlar bor!', 'Есть ещё что узнать!', 'Still more to discover!'],
    correct: ['To‘g‘ri javoblar', 'Верные ответы', 'Correct answers'],
    reveal: ['Xabarni ochish', 'Открыть послание', 'Open message'],
    answers: ['Javoblarni solishtirish', 'Сравнить ответы', 'Compare answers'],
    original: ['Muallif', 'Автор', 'Creator'],
    guesser: ['Ishtirokchi', 'Участник', 'Player'],
    players: ['Ishtirokchilar', 'Участники', 'Players'],
    loading: ['Yuklanmoqda…', 'Загрузка…', 'Loading…'],
    saving: ['Saqlanmoqda…', 'Сохраняем…', 'Saving…'],
    retry: ['Qayta urinish', 'Повторить', 'Retry'],
    auth: ['Testni saqlash va o‘ynash uchun Telegram bot orqali kiring.', 'Чтобы сохранить или пройти тест, откройте приложение через Telegram.', 'Open the app through Telegram to save or play a quiz.'],
    expired: ['Test topilmadi yoki o‘chirilgan.', 'Тест не найден или удалён.', 'Quiz not found or deleted.'],
    failed: ['Ulanishda xatolik. Qayta urinib ko‘ring.', 'Ошибка подключения. Попробуйте ещё раз.', 'Connection failed. Please retry.'],
    leave: ['Tugallanmagan testdan chiqilsinmi?', 'Выйти из незавершённого теста?', 'Leave this unfinished quiz?'],
    change: ['Tahrirlash', 'Изменить', 'Edit']
  };
  const themes = { friends: ['🤝',215], love: ['💞',340], family: ['🏡',158], birthday: ['🎂',29], fun: ['😂',48], custom: ['✍️',267] };
  const icons = {
    back:'M19 12H5m6-6-6 6 6 6', next:'m9 6 6 6-6 6',
    refresh:'M20 4v6h-6M4 20v-6h6M5 9a7.5 7.5 0 0 1 14-1l1 2M4 14l1 2a7.5 7.5 0 0 0 14-1',
    write:'m4 16-1 5 5-1L20 8a2.83 2.83 0 0 0-4-4Zm10-10 4 4',
    copy:'M8 8h12v13H8zM4 16V3h11v2',
    share:'m3 10 18-7-5 18-5-7-8-4Zm8 4 10-11',
    home:'m3 11 9-8 9 8v10h-7v-6h-4v6H3z',
    list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
    check:'m4 12 5 5 11-11'
  };
  const icon = key => ' <svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[key]+'"/></svg>';
  const $ = sel => root.querySelector(sel);
  const esc = v => escHtml(String(v));
  const t = key => copy[key][['uz','ru','en'].indexOf(lang)];
  let lang = 'uz', active = false, screen = 'home', bank, draft, quiz, list, player, edit, retry;
  let index = 0, editing = null, busy = false, guesses = '', timer, deadline, remaining, lockedUntil = 0;
  const params = new URLSearchParams(location.search);
  const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param
    || params.get('tgWebAppStartParam') || params.get('start_param');
  // Existing /start buttons still open the Mini App with ?tab=quiz&quiz=...
  const incoming = /^quiz_([a-f0-9]{32})$/.exec(startParam)?.[1] || params.get('quiz');
  let initial = /^[a-f0-9]{32}$/.test(incoming) ? incoming : null;
  const art = () => `<div class="fq-art" aria-hidden="true"><i></i><b>♥</b><i></i></div>`;
  const button = (act, text, cls = 'link', attrs = '') => `<button type="button" class="fq-${cls}" data-fq="${act}" ${attrs}>${text}</button>`;
  const primary = (act, text) => button(act, text, 'primary');
  const nav = title => `<div class="fq-nav">${button('back',icon('back'),'round',`aria-label="${t('back')}"`)}<b>${title}</b>${button('home',icon('home'),'round',`aria-label="${t('exit')}"`)}</div>`;
  const tag = category => themes[category][0]+' '+t(category);
  const when = date => {
    const d = new Date(date);
    const pad = value => String(value).padStart(2,'0');
    return pad(d.getDate()) + '.' + pad(d.getMonth()+1) + '.' + d.getFullYear() + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const hero = (head, sub) => `<div class="fq-hero">${art()}<h1>${head}</h1><p>${sub}</p></div>`;
  const row = (act, label, detail, end='') => button(act, `<span><b>${label}</b><small>${detail}</small></span>${end}${icon('next')}`,'row');
  const text = q => Array.isArray(q) ? q : bank[q][lang];

  function home() {
    return hero(t('title'),t('intro')) +
      `<div class="fq-heading"><h2>${t('audience')}</h2>${button('mine',icon('list')+t('mine'))}</div>
      <div class="fq-grid">${Object.entries(themes).map(([key,[emoji,hue]]) =>
        button('start:'+key,`<span>${emoji}</span><b>${t(key)}</b>${icon('next')}`,'category',`style="--h:${hue}"`)).join('')}</div>`;
  }

  function start(category) {
    const pool = Object.keys(bank).filter(id => id.startsWith(category));
    for (let i=pool.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    draft = {category, questions:pool.splice(0,10), pool, answers:[], message:''};
    index=0;
    editing=null;
    showDraft();
  }

  function showDraft() {
    if (!draft.questions[index]) return startEdit();
    go('choose');
  }

  function startEdit() {
    const q=draft.questions[index];
    edit=Array.isArray(q) ? [...q] : ['','',''];
    go('edit');
  }

  function question(playing) {
    const source=playing ? quiz : draft;
    const q=source.questions[index], parts=text(q);
    const emojis=Array.isArray(q) ? ['🅰️','🅱️'] : bank[q].icons;
    const num=index+1;
    return nav(playing ? esc(quiz.creator) : tag(draft.category))+
      `<div class="fq-progress">${Array.from({length:10},(_,i)=>`<i class="${i<index?'done':i===index?'now':''}"></i>`).join('')}</div>
      <div class="fq-status"><b>${t('question')} ${num} / 10</b>${playing?'<strong id="fq-time"></strong>':t('author')}</div>
      <div class="fq-prompt">${art()}<div>${playing?t('guess'):''}</div><h2>${esc(parts[0])}</h2></div>
      <div class="fq-pair">${emojis.map((emoji,i)=>button('pick:'+i,
        `<span>${emoji}</span><b>${esc(parts[i+1])}</b>`,'answer',playing?'':`aria-pressed="${draft.answers[index]===String(i)}"`)).join('')}</div>`+
      (playing?'':`<div class="fq-tools">${draft.pool.length?button('swap',icon('refresh')+t('replace')):''}
        ${button('edit',icon('write')+t(Array.isArray(q)?'change':'write'))}</div>`);
  }

  function editForm() {
    return nav(t('question')+' '+(index+1)+' / 10')+`<div class="fq-form">
      <h2>${t('write')}</h2>
      ${edit.map((value,i)=>`<label>${i?t('option')+' '+i:t('question')}
        <input data-edit="${i}" maxlength="${i?60:120}" placeholder="${i?t('option')+' '+i:t('formHint')}" value="${esc(value)}"></label>`).join('')}
      <p class="fq-warning" role="alert"></p>${primary('save',t('save'))}</div>`;
  }

  function review() {
    return nav(t('done'))+`<div class="fq-form">
      <div class="fq-heading"><h2>💌 ${t('note')}</h2><small>${t('optional')}</small></div>
      <textarea maxlength="500" id="fq-note" placeholder="${t('noteHint')}">${esc(draft.message)}</textarea>
      <div class="fq-counter">${draft.message.length} / 500</div>
      <p>${t('privacy')}</p>${primary('create',icon('share')+t('create'))}</div>
      <h3>${t('review')}</h3>`+
      draft.questions.map((q,i)=>row('change:'+i,(i+1)+'. '+esc(text(q)[0]),esc(text(q)[Number(draft.answers[i])+1]))).join('');
  }

  function canShareMessage() {
    return typeof tg?.shareMessage === 'function' && tg.isVersionAtLeast('8.0');
  }

  function shareBox() {
    return `<div class="fq-share">
      ${primary('share',icon('share')+t(canShareMessage()?'share':'shareLink'))}
      ${button('copy',icon('copy'),'round',`aria-label="${t('copy')}" title="${t('copy')}"`)}
    </div>`;
  }

  function dashboard() {
    return nav(tag(quiz.category)) + shareBox()+
      `<div class="fq-heading"><h2>${t('board')} · ${quiz.results.length}</h2>${button('refresh',icon('refresh'),'round',`aria-label="${t('retry')}"`)}</div>`+
      (quiz.results.map((p,i)=>row('detail:'+i,(i+1)+'. '+esc(p.name),when(p.created_at),`<strong>${p.score*10}%</strong>`)).join('')||`<p class="fq-empty">${t('none')}</p>`)+
      `<details><summary>${t('answers')}</summary>${quiz.message?letter():''}${comparison()}</details>`+
      button('delete',t('remove'),'danger');
  }

  const letter = () => `<div class="fq-letter">💌<p dir="auto">${esc(quiz.message)}</p></div>`;
  function comparison(p) {
    return quiz.questions.map((q,i)=>{
      const a=text(q), correct=quiz.answers[i], pick=p?.guesses[i];
      return `<div class="fq-compare"><b>${i+1}. ${esc(a[0])}</b>
        <p>${t('original')} · ${esc(a[1+Number(correct)])}</p>
        ${p?`<p class="${pick===correct?'yes':'no'}">${pick===correct?'✓':'×'} ${t('guesser')} · ${pick==='-'?t('missing'):esc(a[1+Number(pick)])}</p>`:''}</div>`;
    }).join('');
  }
  function result() {
    const n=quiz.result.score;
    const verdict=n===10?'perfect':n>=8?'great':n>=5?'nice':'learn';
    return nav(esc(quiz.creator))+hero(n*10+'%',t(verdict))+
      `<h3>${t('correct')} · ${n} / 10</h3>`+
      (quiz.message?`<details class="fq-mail"><summary>💌 ${t('reveal')}</summary>${letter()}</details>`:'')+
      primary('home',t('new'))+`<details><summary>${t('answers')}</summary>${comparison(quiz.result)}</details>`;
  }

  function content() {
    switch(screen) {
      case 'home': return home();
      case 'choose': return question(false);
      case 'edit': return editForm();
      case 'review': return review();
      case 'ready': return hero(t('ready'),t('invitation'))+shareBox()+button('refresh',t('board'))+button('home',t('new'));
      case 'mine': return nav(t('mine'))+(list.map(q=>row('open:'+q.id,tag(q.category),when(q.created_at),`<small>${t('players')} · ${q.count}</small>`)).join('')||`<p class="fq-empty">${t('empty')}</p>`)+primary('home',t('new'));
      case 'dashboard': return dashboard();
      case 'detail': return nav(t('board'))+hero(player.score*10+'%',esc(player.name))+comparison(player);
      case 'invite': return nav(tag(quiz.category))+hero(t('title'),esc(quiz.creator))+
        `<div class="fq-form"><h3>${t('playInfo')}</h3><p>${t('disclosure')}</p>${primary('play',t('play'))}</div>`;
      case 'play': return question(true);
      case 'result': return result();
    }
  }

  function render() {
    root.lang=lang;
    root.dataset.view=screen;
    root.innerHTML=busy?`<p class="fq-empty" role="status">${t(busy)}</p>`:
      retry?`<div class="fq-form"><p role="alert">${t(retry.key)}</p>
        ${retry.key==='failed'?primary('retry',t('retry')):''}${button('return',t('back'))}</div>`:content();
    if (screen==='play' && !busy && !retry && active) tick();
  }
  function go(view) {
    clearTimeout(timer);
    screen=view;
    render();
    if(active) window.scrollTo(0,0);
  }

  async function api(path, method='GET', body) {
    if (!tg?.initData) throw new Error('auth');
    const r=await fetch('/api/webapp/quiz'+path, {
      method, headers:tgHeaders({'Content-Type':'application/json'}),
      body:body?JSON.stringify(body):undefined, cache:'no-store'
    });
    if (!r.ok) throw new Error(({401:'auth',403:'auth',404:'expired',400:'invalid'})[r.status]||'failed');
    return r.json();
  }
  async function request(task, status='loading') {
    if (busy) return;
    busy=status;
    retry=null;
    clearTimeout(timer);
    render();
    try {
      const view=await task();
      busy=false;
      go(view);
    } catch (err) {
      busy=false;
      const key=['auth','expired','invalid'].includes(err.message)?err.message:'failed';
      retry={task,status,key};
      render();
    }
  }
  function init() {
    return request(async()=>{
      const res=await fetch('/quiz-questions.json');
      if (!res.ok) throw new Error('failed');
      bank=await res.json();
      return initial?loadQuiz(initial):'home';
    });
  }
  async function loadQuiz(id) {
    quiz=await api('/'+id);
    initial=null;
    return quiz.owner?'dashboard':quiz.result?'result':'invite';
  }
  function create() {
    const {category,questions,answers,message}=draft;
    request(async()=>{
      quiz=await api('','POST',{category,questions,answers:answers.join(''),message,lang});
      draft=null;
      return 'ready';
    },'saving');
  }
  function finish() {
    request(async()=>{
      Object.assign(quiz,await api('/'+quiz.id+'/finish','POST',{guesses}));
      return 'result';
    },'saving');
  }
  function tick() {
    clearTimeout(timer);
    if (!active || busy || retry || screen!=='play') return;
    remaining=Math.max(0,deadline-performance.now());
    if (!remaining) return pick('-');
    $('#fq-time').textContent='⏱ '+Math.ceil(remaining/1000)+' s';
    root.style.setProperty('--time',(remaining/7000)*100+'%');
    timer=setTimeout(tick,80);
  }
  function playRound() {
    remaining=7000;
    deadline=performance.now()+remaining;
    go('play');
  }
  function pick(value) {
    if (screen==='play') {
      clearTimeout(timer);
      guesses+=performance.now()>=deadline?'-':value;
      if (guesses.length===10) return finish();
      index++;
      playRound();
    } else if (screen==='choose') {
      draft.answers[index]=value;
      if (editing || index===9) {
        editing=null;
        return go('review');
      }
      index++;
      showDraft();
    }
  }

  function back() {
    if (screen==='detail') return go('dashboard');
    if (screen==='dashboard') return showMine();
    if (screen==='review') {
      editing=null;
      index=9;
      return showDraft();
    }
    if (screen==='edit' && draft.questions[index]) return go('choose');
    if (screen==='edit'||screen==='choose') {
      if(editing) {
        draft.questions[index]=editing.question;
        draft.answers[index]=editing.answer;
        draft.pool=editing.pool;
        editing=null;
        return go('review');
      }
      if(index>0) {
        index--;
        return showDraft();
      }
    }
    leave();
  }
  function leave() {
    if ((draft||screen==='play') && !confirm(t('leave'))) return;
    draft=null;
    retry=null;
    initial=null;
    go('home');
  }
  function showMine() {
    request(async()=>{ list=await api(''); return 'mine'; });
  }
  function saveQuestion() {
    const q=edit.map(s=>s.trim());
    if (q.some(v=>!v) || q[1].toLowerCase()===q[2].toLowerCase() ||
        draft.questions.some((other,i)=>i!==index && text(other)[0].toLowerCase()===q[0].toLowerCase())) {
      $('.fq-warning').textContent=t('invalid');
      return;
    }
    draft.questions[index]=q;
    draft.answers[index]=undefined;
    go('choose');
  }
  async function share(target) {
    if (!canShareMessage()) {
      const url='https://t.me/share/url?'+new URLSearchParams({url:quiz.url,text:'🐧 '+t('title')+' '+t('invitation')});
      if (tg?.openTelegramLink) tg.openTelegramLink(url);
      else window.open(url,'_blank','noopener');
      return;
    }
    target.disabled=true;
    target.textContent=t('preparing');
    try {
      const {messageId}=await api('/'+quiz.id+'/share','POST');
      if (active && target.isConnected) tg.shareMessage(messageId);
    } catch (err) {
      if (active && target.isConnected) showToast(t(err.message==='expired'?'expired':'shareFailed'));
    } finally {
      target.disabled=false;
      target.innerHTML=icon('share')+t('share');
    }
  }
  async function copyLink() {
    if (await copyText(quiz.url)) showToast(t('copied'));
    else window.prompt(t('copy'),quiz.url);
  }
  root.addEventListener('input',e=>{
    if (e.target.id==='fq-note') {
      draft.message=e.target.value;
      $('.fq-counter').textContent=draft.message.length+' / 500';
    } else if(e.target.hasAttribute('data-edit')) edit[Number(e.target.dataset.edit)]=e.target.value;
  });
  root.addEventListener('click',e=>{
    const target=e.target.closest('[data-fq]');
    if(!target||busy) return;
    const [act,arg]=target.dataset.fq.split(':');
    switch(act) {
      case 'home': return leave();
      case 'back': return back();
      case 'start': return start(arg);
      case 'pick':
        if (performance.now()<lockedUntil) return;
        lockedUntil=performance.now()+200;
        try { tg?.HapticFeedback?.selectionChanged?.(); } catch {}
        return pick(arg);
      case 'swap': {
        const old=draft.questions[index];
        draft.questions[index]=draft.pool.shift();
        if(typeof old==='string') draft.pool.push(old);
        draft.answers[index]=undefined;
        return showDraft();
      }
      case 'edit': return startEdit();
      case 'save': return saveQuestion();
      case 'change':
        index=Number(arg);
        editing={question:draft.questions[index],answer:draft.answers[index],pool:[...draft.pool]};
        return showDraft();
      case 'create': return create();
      case 'share': return share(target);
      case 'copy': return copyLink();
      case 'mine': return showMine();
      case 'open': return request(()=>loadQuiz(arg));
      case 'refresh': return request(()=>loadQuiz(quiz.id));
      case 'detail': player=quiz.results[Number(arg)];return go('detail');
      case 'delete':
        if (confirm(t('confirm'))) request(async()=>{
          await api('/'+quiz.id,'DELETE');
          list=await api('');
          return 'mine';
        });
        return;
      case 'play':
        guesses='';
        index=0;
        return playRound();
      case 'retry': return request(retry.task,retry.status);
      case 'return':
        retry=null;
        initial=null;
        if(!bank) return init();
        return go(screen==='play'?'invite':screen);
    }
  });
  return {
    hasInvite: Boolean(initial),
    setLanguage(value) {
      lang=value;
      document.getElementById('pick-quiz').textContent=t('picker');
      document.getElementById('pick-million').textContent=t('million');
      if(active) render();
    },
    setActive(open) {
      if(active===open) return;
      active=open;
      if (!active) {
        clearTimeout(timer);
        if(screen==='play') remaining=Math.max(0,deadline-performance.now());
      } else if (!bank && !busy) init();
      else {
        if (screen==='play') deadline=performance.now()+remaining;
        render();
      }
    }
  };
})();
