window.starShop = (() => {
  const $ = id => document.getElementById(id);
  const grid = $('starsPackagesGrid');
  const sheet = $('starSheet');
  const fields = $('starFields');
  const quantity = $('customStarsInput');
  const recipient = $('starRecipient');
  const hint = $('starHint');
  const pay = $('starPay');
  const error = $('starError');
  const number = value => Number(value).toLocaleString('fr-FR').replace(/\s/g, ' ');
  const money = value => number(value) + ' ' + ({ uz: 'so‘m', ru: 'сум', en: 'UZS' }[currentLang] || 'UZS');
  const range = () => number(starsMeta.minCustomStars) + ' – ' + number(starsMeta.maxCustomStars);
  const inRange = n => Number.isInteger(n) && n >= starsMeta.minCustomStars && n <= starsMeta.maxCustomStars;
  let timer, lookup;
  let unknown = false;

  function loading() {
    grid.setAttribute('aria-busy', 'true');
    grid.innerHTML = '<div class="star-skeleton" aria-hidden="true"></div>'.repeat(6);
  }

  function loadError() {
    grid.removeAttribute('aria-busy');
    grid.innerHTML = `<div class="star-failed"><p data-i18n="starLoadError">${t('starLoadError')}</p>
      <button type="button" data-i18n="starRetry">${t('starRetry')}</button></div>`;
    grid.querySelector('button').onclick = loadStarsPackages;
  }

  function render() {
    for (const n of [100, 200]) {
      const label = $('banner' + n + 'StarsPrice');
      label.textContent = money(calcCustomStarsRetailUzs(n));
      label.closest('button').disabled = !inRange(n);
    }
    grid.removeAttribute('aria-busy');
    grid.innerHTML = starsPackages.filter(pkg => inRange(+pkg.quantity)).map(pkg => {
      const n = +pkg.quantity;
      const count = n >= 1000 ? 5 : n >= 500 ? 4 : n >= 150 ? 3 : n >= 75 ? 2 : 1;
      return `<button type="button" data-quantity="${n}" class="star-pack">
        <span class="star-pile pile-${count}" aria-hidden="true">${'<i></i>'.repeat(count)}</span>
        <strong>${number(n)} Stars</strong>
        <span class="star-cost">${money(pkg.retailPrice)}</span>
      </button>`;
    }).join('') + `
      <button type="button" class="star-pack star-custom">
        <span class="star-edit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8a2.82 2.82 0 0 0-4-4Zm10-10 4 4"/></svg></span>
        <strong>${t('starCustom')}</strong><span class="star-cost">${range()}</span>
      </button>`;
  }

  grid.addEventListener('click', event => {
    const pack = event.target.closest('.star-pack');
    if (pack) open(pack.dataset.quantity);
  });

  function open(value) {
    if (sheet.open || fields.disabled) return;
    const custom = value == null;
    quantity.value = inRange(Number(value)) ? Number(value) : starsMeta.minCustomStars;
    $('starLimits').textContent = range();
    for (const key of ['starLess', 'starMore', 'starClear', 'starClose']) $(key).setAttribute('aria-label', t(key));
    recipient.value = '';
    $('starSelf').hidden = !cleanUserHandle(currentUser.username);
    onRecipientInput();
    sheet.showModal();
    sheet.scrollTop = 0;
    if (custom) {
      quantity.focus();
      quantity.select();
    }
  }

  function update() {
    if (fields.disabled) return;
    const n = Number(quantity.value);
    const valid = /^\d+$/.test(quantity.value) && inRange(n);
    const total = valid ? Number(calcCustomStarsRetailUzs(n)) : 0;
    const balance = Number(currentUser.balanceUzs) || 0;
    const short = total > balance;
    quantity.setAttribute('aria-invalid', String(!valid));
    $('starLess').disabled = n <= starsMeta.minCustomStars;
    $('starMore').disabled = n >= starsMeta.maxCustomStars;
    $('starBalance').textContent = money(balance);
    $('starTotal').textContent = total > 0 ? money(total) : '—';
    $('starShortfall').hidden = !short;
    $('starShortfall').querySelector('b').textContent = short ? money(total - balance) : '';
    pay.disabled = !(total > 0) || (!short && (unknown || !validName()));
    pay.textContent = t(short ? 'subTopupBtn' : 'starPay');
    pay.dataset.action = short ? 'deposit' : 'pay';
  }

  function changeQuantity(delta) {
    const n = Number(quantity.value);
    quantity.value = Math.min(starsMeta.maxCustomStars, Math.max(starsMeta.minCustomStars,
      Number.isInteger(n) ? n + delta : starsMeta.minCustomStars));
    error.textContent = '';
    update();
  }
  $('starLess').onclick = () => changeQuantity(-1);
  $('starMore').onclick = () => changeQuantity(1);
  quantity.oninput = () => {
    quantity.value = quantity.value.replace(/\s/g, '');
    error.textContent = '';
    update();
  };
  quantity.onkeydown = e => { if (e.key === 'Enter' && inRange(+quantity.value)) recipient.focus(); };
  recipient.onkeydown = e => { if (e.key === 'Enter') recipient.blur(); };

  function validName() {
    return /^[a-zA-Z0-9_]{3,32}$/.test(recipient.value);
  }

  function cancelCheck() {
    clearTimeout(timer);
    lookup?.abort();
  }

  function onRecipientInput() {
    cancelCheck();
    unknown = false;
    error.textContent = '';
    const raw = recipient.value.trim().replace(/^@+/, '');
    const name = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/[^/?#\s]+/i.test(raw)
      ? cleanModalUsername(raw.replace(/^www\./i, ''))
      : raw;
    if (name !== recipient.value) recipient.value = name;
    const own = cleanUserHandle(currentUser.username);
    $('starSelf').setAttribute('aria-pressed', String(!!own && own.toLowerCase() === name.toLowerCase()));
    $('starClear').hidden = !name;
    const invalid = !!name && !validName();
    recipient.setAttribute('aria-invalid', String(invalid));
    hint.className = invalid ? 'star-invalid' : '';
    hint.textContent = t(invalid ? 'starInvalid' : 'starHint');
    update();
    if (!validName()) return;

    timer = setTimeout(async () => {
      lookup = new AbortController();
      const { signal } = lookup;
      try {
        const params = new URLSearchParams({ username: name, type: 'stars' });
        const res = await fetch('/api/webapp/stars/check-user?' + params, { signal });
        const data = await res.json();
        if (signal.aborted || !sheet.open || !res.ok) return;
        if (data.found) {
          hint.className = 'star-found';
          hint.textContent = '✓ ' + (data.name || '@' + name);
          if (data.avatar) {
            const avatar = new Image(22, 22);
            avatar.alt = '';
            avatar.onerror = () => avatar.remove();
            avatar.src = data.avatar;
            hint.prepend(avatar);
          }
        } else if (data.found === false) {
          unknown = true;
          recipient.setAttribute('aria-invalid', 'true');
          hint.className = 'star-invalid';
          hint.textContent = t('starUnknown');
          update();
        }
      } catch {
        // The purchase API also validates the recipient if preview is unavailable.
      }
    }, 420);
  }
  recipient.oninput = onRecipientInput;
  $('starSelf').onclick = () => {
    recipient.value = cleanUserHandle(currentUser.username);
    onRecipientInput();
  };
  $('starClear').onclick = () => {
    recipient.value = '';
    onRecipientInput();
    recipient.focus();
  };

  $('starClose').onclick = () => sheet.close();
  sheet.oncancel = event => { if (fields.disabled) event.preventDefault(); };
  sheet.onclick = event => { if (event.target === sheet && !fields.disabled) sheet.close(); };
  sheet.onclose = () => { if (!sheet.open) cancelCheck(); };

  pay.onclick = async () => {
    if (fields.disabled || pay.disabled) return;
    const action = pay.dataset.action;
    update();
    if (pay.disabled || pay.dataset.action !== action) return;
    if (action === 'deposit') {
      sheet.close();
      return switchTab('profile');
    }
    cancelCheck();
    fields.disabled = $('starClose').disabled = true;
    pay.textContent = t('starBusy');
    error.textContent = '';
    try {
      const { res, data } = await requestStarsPurchase('stars', quantity.value, recipient.value);
      if (res.ok && data.success) {
        updateBalanceUI(data.newBalance);
        sheet.close();
        showToast(t('starSuccess'));
        switchTab('orders');
      } else if (data.code === 'ADMIN_WALLET_LOW') {
        sheet.close();
        showWalletShortfallModal(data);
      } else if (data.code === 'INSUFFICIENT_BALANCE') {
        sheet.close();
        showToast(data.error || t('starMissing'));
        switchTab('profile');
      } else {
        error.textContent = data.error || t('starError');
      }
    } catch {
      error.textContent = t('starError');
    } finally {
      fields.disabled = $('starClose').disabled = false;
      update();
    }
  };

  return { open, render, loading, loadError, money, refreshBalance() { if (sheet.open) update(); } };
})();
