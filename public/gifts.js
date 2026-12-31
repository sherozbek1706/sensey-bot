window.giftShop = (() => {
  const messages = {
    uz: {
      login: 'Telegram orqali kirish', funds: 'Hisobingiz', insufficient: 'Hisobingizda mablag‘ yetarli emas.',
      sender: 'Jo‘natuvchi akkaunt hali ulanmagan.', balanceHint: 'Username yoki t.me havolasini kiriting.',
      to: 'Kimga?', private: 'Ismingiz yashirin', paste: 'Joylash', clear: 'Tozalash',
      self: 'O‘zimga', noUsername: 'O‘zingizga yuborish uchun Telegram sozlamalarida username belgilang va ilovani qayta oching.',
      format: 'Username yoki t.me/username kiriting.', manual: 'Maydonni bosib turing va «Joylash»ni tanlang.',
      balanceTerms: 'Pul hisobingizdan yechiladi. Sovg‘a xizmat akkauntidan yuboriladi. Yuborish rad etilsa, pul hisobingizga qaytadi.',
      returned: 'Pul hisobga qaytarildi', deducted: 'Hisobdan to‘lash',
      title: 'Sovg‘a tanlang', send: 'Sovg‘a yuborish', refresh: 'Yangilash', close: 'Yopish',
      address: 'Oluvchining Telegram username’i', hint: 'Oluvchi avval botga /start yuborgan bo‘lishi kerak.',
      disclaimer: 'Bot sovg‘ani to‘lovdan so‘ng yuboradi. Uni Starsga almashtirib bo‘lmaydi. Telegram yuborishni rad etsa, Stars qaytariladi.',
      pay: 'Yuborish', history: 'Sovg‘alarim', help: 'Yordam', empty: 'Hali sovg‘a yubormadingiz.',
      auth: 'Mini App’ni Telegram orqali qayta oching.', loading: 'Yuklanmoqda…',
      unavailable: 'Sovg‘alar vaqtincha mavjud emas. Birozdan so‘ng yangilang.',
      recipient: 'Oluvchi topilmadi. Username’ni tekshiring.',
      reserve: 'Bu sovg‘ani hozir yuborib bo‘lmaydi. Keyinroq qayta urinib ko‘ring.',
      changed: 'Narx yoki katalog o‘zgardi. Yangilang va sovg‘ani qayta tanlang.',
      pending: 'To‘lov tasdiqlanishi kutilmoqda. Holatni pastda tekshiring.',
      sending: 'Yuborilmoqda', sent: 'Yuborildi', refunding: 'Qaytarilmoqda', refunded: 'Stars qaytarildi',
      review: 'Tekshirilmoqda', failed: 'To‘lov amalga oshmadi.', retry: 'Ma’lumotlarni yuklab bo‘lmadi. Yangilang.',
      stageSending: 'Sovg‘a yuborilmoqda…',
      stageHint1: 'Hisobingizdan yechildi. Telegram orqali yuborilmoqda…',
      stageHint2: 'Yuboruvchi balans tayyorlanmoqda, biroz kuting (20–40 soniya)…',
      stageBg: 'Orqa fonda davom ettirish',
      stageSent: 'Sovg‘a yuborildi! 🎉',
      stageSentSub: 'Muvaffaqiyatli yetkazildi.',
      stageWarnSub: 'Holatni pastdagi «Sovg‘alarim» bo‘limida tekshiring.',
      stageDone: 'Tayyor'
    },
    ru: {
      login: 'Войти через Telegram', funds: 'Ваш баланс', insufficient: 'Недостаточно средств на счёте.',
      sender: 'Аккаунт отправителя ещё не подключён.', balanceHint: 'Введите имя пользователя или ссылку t.me.',
      to: 'Кому', private: 'Ваше имя скрыто', paste: 'Вставить', clear: 'Очистить',
      self: 'Себе', noUsername: 'Чтобы отправить подарок себе, задайте имя пользователя в Telegram и заново откройте приложение.',
      format: 'Введите username или t.me/username.', manual: 'Зажмите поле и выберите «Вставить».',
      balanceTerms: 'Оплата с баланса. Подарок придёт от сервисного аккаунта. При отказе в отправке деньги вернутся на баланс.',
      returned: 'Средства возвращены', deducted: 'Оплатить',
      title: 'Выберите подарок', send: 'Отправить подарок', refresh: 'Обновить', close: 'Закрыть',
      address: 'Имя пользователя в Telegram', hint: 'Получатель должен сначала отправить боту /start.',
      disclaimer: 'Бот отправит подарок после оплаты. Обменять его на Stars нельзя. Если Telegram отклонит отправку, Stars вернутся.',
      pay: 'Отправить', history: 'Мои подарки', help: 'Помощь', empty: 'Вы ещё не отправляли подарки.',
      auth: 'Откройте мини-приложение в Telegram.', loading: 'Загрузка…',
      unavailable: 'Подарки временно недоступны. Обновите позже.',
      recipient: 'Получатель не найден. Проверьте имя пользователя.',
      reserve: 'Сейчас этот подарок отправить нельзя. Попробуйте позже.',
      changed: 'Цена или каталог изменились. Обновите и выберите подарок заново.',
      pending: 'Ждём подтверждения оплаты. Проверьте статус ниже.',
      sending: 'Отправляем', sent: 'Отправлено', refunding: 'Возвращаем', refunded: 'Stars возвращены',
      review: 'На проверке', failed: 'Платёж не прошёл.', retry: 'Ошибка загрузки. Обновите страницу.',
      stageSending: 'Отправляем подарок…',
      stageHint1: 'Оплата прошла. Доставляем через Telegram…',
      stageHint2: 'Пополняем баланс отправителя, подождите немного (20–40 сек)…',
      stageBg: 'Продолжить в фоне',
      stageSent: 'Подарок отправлен! 🎉',
      stageSentSub: 'Успешно доставлен получателю.',
      stageWarnSub: 'Проверьте статус в разделе «Мои подарки».',
      stageDone: 'Готово'
    },
    en: {
      login: 'Log in with Telegram', funds: 'Your balance', insufficient: 'Insufficient balance.',
      sender: 'Sender account is not connected yet.', balanceHint: 'Enter a username or paste a t.me link.',
      to: 'Recipient', private: 'Your name is hidden', paste: 'Paste', clear: 'Clear',
      self: 'For me', noUsername: 'To send yourself a gift, set a Telegram username and reopen the app.',
      format: 'Enter a username or t.me/username.', manual: 'Press and hold the field, then select Paste.',
      balanceTerms: 'Your balance will be charged. The gift comes from a service account. If delivery is rejected, your balance will be refunded.',
      returned: 'Balance refunded', deducted: 'Pay from balance',
      title: 'Choose a gift', send: 'Send a gift', refresh: 'Refresh', close: 'Close',
      address: 'Recipient’s Telegram username', hint: 'The recipient must have sent /start to the bot.',
      disclaimer: 'The bot sends your gift after payment. It cannot be converted to Stars. If Telegram rejects delivery, your Stars will be refunded.',
      pay: 'Send', history: 'My gifts', help: 'Support', empty: 'No gifts sent yet.',
      auth: 'Reopen this Mini App in Telegram.', loading: 'Loading…',
      unavailable: 'Gifts are unavailable right now. Refresh later.',
      recipient: 'Recipient not found. Check their username.',
      reserve: 'This gift cannot be sent right now. Please try again later.',
      changed: 'The price or catalog changed. Refresh and choose your gift again.',
      pending: 'Waiting for payment confirmation. Check the status below.',
      sending: 'Sending', sent: 'Sent', refunding: 'Refunding', refunded: 'Stars refunded',
      review: 'In review', failed: 'Payment failed.', retry: 'Failed to load. Please refresh.',
      stageSending: 'Sending gift…',
      stageHint1: 'Balance charged. Delivering via Telegram…',
      stageHint2: 'Topping up sender wallet, please wait (20–40 sec)…',
      stageBg: 'Continue in background',
      stageSent: 'Gift sent! 🎉',
      stageSentSub: 'Successfully delivered to recipient.',
      stageWarnSub: 'Check the status in My gifts below.',
      stageDone: 'Done'
    }
  };
  const el = name => document.getElementById('gift' + name);
  const t = key => messages[currentLang][key] || messages[currentLang].retry;
  const art = window.giftArt;
  const sheet = el('Sheet');
  const recipient = el('Recipient');
  const star = '<svg class="gift-star" aria-hidden="true" viewBox="0 0 24 24"><path d="M10.3 2.8a1.9 1.9 0 0 1 3.4 0l2.45 5 5.5.8a1.9 1.9 0 0 1 1 3.25l-4 3.85.96 5.45a1.9 1.9 0 0 1-2.76 2L12 20.5l-4.85 2.65a1.9 1.9 0 0 1-2.76-2l.96-5.45-4-3.85a1.9 1.9 0 0 1 1-3.25l5.5-.8z"/><path fill="#ffeaa1" d="m12 4 1.25 6-9 1 5-1.7z"/></svg>';
  const colors = { '💝': 335, '🧸': 32, '🎁': 262, '🌹': 357, '🎂': 200, '💐': 322,
    '🚀': 220, '🏆': 40, '💍': 265, '💎': 193, '🍾': 158 };
  let webToken, requestId, balanceUzs = 0, ownUsername = '';
  let selected, busy = false, notice = '', trackedId, timer, stageTimer, stageOrderId = null, stageRecipient = '';
  const form = el('Form');
  const stage = el('Stage');

  function clearStage() {
    clearTimeout(stageTimer);
    stageTimer = null;
    stageOrderId = null;
    stageRecipient = '';
    delete form.dataset.phase;
    stage.hidden = true;
    stage.innerHTML = '';
  }

  function showStage(phase, targetLabel, subKey, canClose = true) {
    form.dataset.phase = phase;
    stage.hidden = false;
    el('Close').disabled = !canClose;
    const pill = `<div class="gift-stage-pill">${escHtml(selected?.emoji || '🎁')} → ${escHtml(targetLabel)}</div>`;
    if (phase === 'sending') {
      stage.innerHTML =
        `<h2 class="gift-stage-title">${t('stageSending')}</h2>` +
        pill +
        `<div class="gift-stage-bar" aria-hidden="true"><i></i></div>` +
        `<p class="gift-stage-sub" id="giftStageSub">${t(subKey || 'stageHint1')}</p>` +
        (canClose ? `<button type="button" class="gift-stage-bg" id="giftStageBg">${t('stageBg')}</button>` : '');
      const bgBtn = el('StageBg');
      if (bgBtn) bgBtn.onclick = () => sheet.close();
    } else if (phase === 'sent') {
      stage.innerHTML =
        `<div class="gift-stage-badge is-sent" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5 9.8 17 19 7.5"/></svg></div>` +
        `<h2 class="gift-stage-title">${t('stageSent')}</h2>` +
        pill +
        `<p class="gift-stage-sub">${t('stageSentSub')}</p>` +
        `<button type="button" class="btn-primary gift-stage-done" id="giftStageDone">${t('stageDone')}</button>`;
      el('StageDone').onclick = () => sheet.close();
    } else {
      stage.innerHTML =
        `<div class="gift-stage-badge is-warn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/></svg></div>` +
        `<h2 class="gift-stage-title">${t(subKey || 'review')}</h2>` +
        pill +
        `<p class="gift-stage-sub">${t('stageWarnSub')}</p>` +
        `<button type="button" class="btn-primary gift-stage-done" id="giftStageDone">${t('stageDone')}</button>`;
      el('StageDone').onclick = () => sheet.close();
    }
  }
  const statusKey = status => ({ paid: 'sending', refund_due: 'refunding' })[status] || status;
  const uzs = amount => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (currentLang === 'uz' ? ' so‘m' : ' UZS');
  const price = gift => gift.currency === 'UZS'
    ? '<span class="gift-price gift-uzs">' + uzs(gift.price) + '</span>'
    : '<span class="gift-price">' + star + gift.price + '</span>';

  function notify(key) {
    notice = key;
    el('Notice').textContent = key ? t(key) : '';
  }

  function isSelf() {
    return !!ownUsername && recipient.value.toLowerCase() === ownUsername.toLowerCase();
  }

  function updatePay() {
    if (!selected) return;
    const local = selected.currency === 'UZS';
    el('Pay').innerHTML = busy ? t('loading') : t(local ? 'deducted' : 'pay') + price(selected);
    el('Funds').hidden = !local;
    if (local) {
      const funds = tg?.initData ? currentUser.balanceUzs : balanceUzs;
      el('Funds').innerHTML = '<span>' + t('funds') + '</span><b>' + uzs(funds) + '</b>';
    }
    el('Clear').hidden = !recipient.value;
    el('Paste').hidden = !!recipient.value || !navigator.clipboard?.readText;
    el('Self').setAttribute('aria-pressed', String(isSelf()));
    el('Pay').disabled = busy || !validUsername.test(recipient.value);
  }

  function translate() {
    for (const [id, key] of Object.entries({
      Title: 'title', SendTitle: 'send', Hint: 'hint', Disclaimer: 'disclaimer',
      To: 'to', PrivateLabel: 'private', SelfLabel: 'self', HistoryTitle: 'history', Help: 'help'
    })) el(id).textContent = t(key);
    el('Login').textContent = t('login');
    el('Refresh').setAttribute('aria-label', t('refresh'));
    el('Close').setAttribute('aria-label', t('close'));
    recipient.setAttribute('aria-label', t('address'));
    el('Clear').setAttribute('aria-label', t('clear'));
    el('Paste').setAttribute('aria-label', t('paste'));
    el('Paste').title = t('paste');
    updatePay();
    notify(notice);
  }

  function choose(gift) {
    if (busy || sheet.open) return;
    clearStage();
    selected = gift;
    requestId = null;
    el('Hint').textContent = t(gift.currency === 'UZS' ? 'balanceHint' : 'hint');
    el('Disclaimer').textContent = t(gift.currency === 'UZS' ? 'balanceTerms' : 'disclaimer');
    el('Privacy').hidden = gift.currency !== 'UZS';
    inputError('');
    sheet.style.setProperty('--hue', colors[gift.emoji] ?? 225);
    updatePay();
    sheet.showModal();
    art.mount(el('Showcase'), gift, true);
    art.syncAll();
  }

  sheet.oncancel = event => { if (busy) event.preventDefault(); };
  sheet.onclick = event => { if (!busy && event.target === sheet) sheet.close(); };
  el('Close').onclick = () => sheet.close();
  sheet.onclose = () => {
    clearStage();
    art.clear(el('Showcase'));
    art.syncAll();
  };

  async function api(path, body) {
    if (!tg?.initData && !webToken) throw new Error('auth');
    const response = await fetch('/api/webapp/gifts' + path, {
      headers: tgHeaders({ 'Content-Type': 'application/json', ...(webToken && { Authorization: 'Bearer ' + webToken }) }),
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body)
    });
    const result = await response.json();
    if (response.status === 401 && webToken) {
      webToken = null;
      el('Login').hidden = false;
      if (sheet.open) sheet.close();
    }
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  function renderCatalog(items) {
    const grid = el('Catalog');
    art.clear(grid);
    for (const gift of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.style.setProperty('--hue', colors[gift.emoji] ?? 225);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-label', gift.emoji + ' · ' + (gift.currency === 'UZS' ? uzs(gift.price) : gift.price + ' Stars'));
      art.mount(button, gift);
      if (gift.currency === 'UZS') button.insertAdjacentHTML('beforeend', '<span class="gift-cost">' + star + gift.stars + '</span>');
      button.insertAdjacentHTML('beforeend', price(gift));
      button.onclick = () => choose(gift);
      grid.append(button);
    }
  }

  function statusText(order) {
    return order.status === 'refunded' && order.currency === 'UZS' ? 'returned' : statusKey(order.status);
  }

  async function refreshBalance() {
    const data = await api('/balance');
    ownUsername = cleanUserHandle(data.username);
    balanceUzs = data.balanceUzs;
    updateBalanceUI(balanceUzs);
    updatePay();
  }

  async function history(attempt = 0) {
    clearTimeout(timer);
    try {
      const orders = await api('/orders');
      el('Orders').innerHTML = orders.map(order => {
        const status = statusText(order);
        const date = new Date(order.created_at).toLocaleString(currentLang, { dateStyle: 'short', timeStyle: 'short' });
        return `<div class="gift-order"><span>${escHtml(order.emoji)}</span>
          <div><b>${escHtml(order.recipient)}</b><small>${escHtml(date)} · #${escHtml(order.id.slice(0,8))}</small></div>
          <strong class="${escHtml(status)}">${t(status)}<small>${order.currency === 'UZS' ? uzs(order.price) : '⭐ ' + order.price}</small></strong></div>`;
      }).join('') || '<p>' + t('empty') + '</p>';
      const current = orders.find(o => o.id === trackedId);
      if (current) {
        const currentStatus = statusText(current);
        notify(currentStatus);
        if (['sent', 'refunded', 'review'].includes(current.status)) {
          if (sheet.open && stageOrderId === current.id) {
            clearTimeout(stageTimer);
            stageTimer = null;
            showStage(current.status === 'sent' ? 'sent' : 'error', current.recipient || stageRecipient, currentStatus, true);
          }
          trackedId = null;
          if (current.currency === 'UZS') await refreshBalance();
        }
      }
    } catch (error) {
      el('Orders').textContent = t(error.message);
    }
    if (trackedId && attempt < 60) timer = setTimeout(() => history(attempt + 1), 2000);
  }

  async function login() {
    const { clientId } = await fetch('/api/webapp/gifts/login').then(r => r.json());
    if (!clientId) throw new Error('auth');
    if (!window.Telegram?.Login) await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://oauth.telegram.org/js/telegram-login.js?6';
      script.onload = resolve;
      script.onerror = () => reject(new Error('auth'));
      document.head.append(script);
    });
    el('Login').hidden = false;
    el('Login').onclick = () => window.Telegram.Login.auth({ client_id: clientId, scope: ['profile'], lang: currentLang }, data => {
      if (!data?.id_token) return notify('auth');
      webToken = data.id_token;
      el('Login').hidden = true;
      load();
    });
  }

  async function load(fresh = false) {
    translate();
    if (busy) return;
    if (!trackedId) notify('');
    el('Refresh').disabled = true;
    art.clear(el('Catalog'));
    el('Catalog').innerHTML = '<p>' + t('loading') + '</p>';
    try {
      if (!tg?.initData && !webToken) {
        art.clear(el('Catalog'));
        return await login();
      }
      history();
      const items = await api(fresh ? '?refresh=1' : '');
      if (items.length) await refreshBalance();
      renderCatalog(items);
      if (!items.length) notify('unavailable');
    } catch (error) {
      el('Catalog').innerHTML = '<p>' + t(error.message) + '</p>';
    } finally {
      el('Refresh').disabled = false;
    }
  }

  el('Refresh').onclick = () => load(true);
  const validUsername = /^[a-z][a-z0-9_]{0,31}$/i;

  function inputError(key) {
    recipient.setAttribute('aria-invalid', String(!!key));
    el('Error').textContent = key ? t(key) : '';
  }

  function setRecipient(value) {
    requestId = null;
    el('Hint').textContent = t(selected.currency === 'UZS' ? 'balanceHint' : 'hint');
    const raw = value.trim();
    const profile = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([a-z][a-z0-9_]{0,31})\/?(?:[?#].*)?$/i);
    const handle = profile ? profile[1] : raw.replace(/^@/, '');
    if (recipient.value !== handle) recipient.value = handle;
    inputError(handle && !validUsername.test(handle) ? 'format' : '');
    updatePay();
  }

  recipient.oninput = () => setRecipient(recipient.value);
  el('Self').onclick = () => {
    if (!ownUsername) {
      setRecipient('');
      inputError('noUsername');
      return;
    }
    setRecipient(ownUsername);
  };
  recipient.onkeydown = event => {
    // Dismissing a mobile keyboard must not spend a user's balance.
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      recipient.blur();
    }
  };
  el('Clear').onclick = () => {
    setRecipient('');
    recipient.focus();
  };
  el('Paste').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!sheet.open || busy || recipient.value) return;
      if (text.trim()) setRecipient(text);
      else recipient.focus();
    } catch {
      recipient.focus();
      el('Hint').textContent = t('manual');
    }
  };
  el('Form').onsubmit = async event => {
    event.preventDefault();
    if (busy || !selected) return;
    if (!validUsername.test(recipient.value)) {
      inputError('format');
      recipient.focus();
      return;
    }
    const lock = value => {
      busy = value;
      el('Form').querySelector('fieldset').disabled = value;
      el('Refresh').disabled = value;
      el('Close').disabled = value;
      updatePay();
    };
    const local = selected.currency === 'UZS';
    const targetLabel = '@' + recipient.value;
    lock(true);
    el('Error').textContent = '';
    notify('');
    if (local) {
      showStage('sending', targetLabel, 'stageHint1', false);
    }
    try {
      if (local) requestId ||= crypto.randomUUID();
      const { id, link, balanceUzs: left } = await api(local ? '/purchase' : '/invoice', {
        ...(local && { requestId }),
        giftId: selected.id, price: selected.price, recipient: targetLabel,
        lang: currentLang, self: isSelf()
      });
      const done = status => {
        lock(false);
        if (status === 'cancelled') { clearStage(); return; }
        if (status === 'failed') { clearStage(); el('Error').textContent = t('failed'); return; }
        recipient.value = '';
        trackedId = id;
        notify(local ? 'sending' : 'pending');
        if (local) {
          stageOrderId = id;
          stageRecipient = targetLabel;
          showStage('sending', targetLabel, 'stageHint1', true);
          clearTimeout(stageTimer);
          stageTimer = setTimeout(() => {
            const sub = el('StageSub');
            if (sheet.open && form.dataset.phase === 'sending' && sub) {
              sub.textContent = t('stageHint2');
            }
          }, 5500);
        } else {
          sheet.close();
          el('Notice').scrollIntoView({ block: 'center' });
        }
        history();
      };
      if (local) {
        balanceUzs = left;
        updateBalanceUI(left);
        done('paid');
      } else if (tg.openInvoice && tg.isVersionAtLeast('6.1')) tg.openInvoice(link, done);
      else {
        tg.openTelegramLink(link);
        done('pending');
      }
    } catch (error) {
      lock(false);
      clearStage();
      if (error.message === 'recipient') {
        inputError('recipient');
        recipient.focus();
      } else el('Error').textContent = t(error.message);
      if (error.message === 'insufficient') refreshBalance().catch(() => {});
    }
  };
  return { load, translate() {
    if (document.getElementById('starsPaneGifts').style.display !== 'none') load();
  } };
})();
