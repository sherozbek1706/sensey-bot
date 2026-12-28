window.gameAdmin = (() => {
  const root = document.getElementById('adminModGame');
  const $ = selector => root.querySelector(selector);
  const search = $('.ga-search input');
  const results = $('#ga-results');
  const labels = { all: 'O‘yinchilar', ranked: 'Reyting', blocked: 'Bloklanganlar', history: 'Blok tarixi' };
  const reasons = {
    fastDoor: 'Bitta eshikni juda tez bosgan',
    sameDoor: 'Bir xil eshikni tanaffussiz bosgan',
    rapid: 'Ketma-ket juda tez bosgan'
  };
  const num = n => Number(n).toLocaleString('ru-RU');
  const date = value => new Date(value).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  let scope = 'all', page = 1, snapshot, version = 0, countdown, debounce, poll, resetting = false;
  const visible = () => currentUser?.isAdmin && !root.hidden && document.body.classList.contains('admin-open');

  async function request(path, body) {
    const res = await fetch('/api/webapp/million/admin' + path, {
      method: body ? 'POST' : 'GET',
      headers: tgHeaders(body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
    if (!res.ok) {
      if (res.status === 409) throw new Error('Reyting avval tozalangan. Ro‘yxatni yangilang.');
      if ([401, 403].includes(res.status)) throw new Error('Admin hisobidan Telegram orqali qayta kiring.');
      throw new Error('So‘rov bajarilmadi. Qayta urinib ko‘ring.');
    }
    return res.json();
  }

  function badge(data) {
    const el = document.getElementById('adminMenuGameBadge');
    el.textContent = data.blocked ? num(data.blocked) + ' blokda' : num(data.ranked) + ' ta';
    el.classList.toggle('adm-warn', data.blocked > 0);
    document.getElementById('adminMenuGameSub').textContent = num(data.total) + ' o‘yinchi · Reyting va bloklar';
  }

  async function summary() {
    if (!currentUser?.isAdmin) return;
    try {
      const data = await request('?summary=1');
      if (root.hidden) badge(data.summary);
    } catch {
      document.getElementById('adminMenuGameBadge').textContent = '—';
    }
  }

  function stop() {
    version++;
    clearInterval(countdown);
    clearTimeout(debounce);
    clearTimeout(poll);
  }

  function card(player) {
    const blocked = player.remaining > 0;
    const history = scope === 'history';
    const detail = player.username ? '@' + escHtml(player.username) + ' · ' : '';
    const reason = reasons[player.reason] || 'O‘yin qoidasi buzilgan';
    const blockInfo = blocked || history ? `
      <div class="ga-reason ${blocked ? 'ga-active' : ''}">
        <strong>${blocked ? 'Bloklangan' : player.unblocked_at ? 'Admin blokdan chiqardi' : 'Blok tugagan'}</strong>
        ${blocked ? `<time data-end="${performance.now() + Number(player.remaining)}"></time>` : ''}
        <p>${reason}</p>
        ${history ? `<small>${player.unblocked_at ? 'Blok olib tashlandi' : 'Blok tugash vaqti'} · ${date(player.unblocked_at || player.blocked_until)}</small>` : ''}
        ${blocked ? '<button type="button" class="ga-unblock">Blokdan chiqarish</button>' : ''}
      </div>` : '';
    return `<article class="ga-player">
        <div class="ga-line">
          <span class="ga-rank">${player.rank ? '#' + num(player.rank) : '—'}</span>
          <strong><bdi>${escHtml(player.display_name)}</bdi></strong>
          <b>${num(player.best)} ball</b>
        </div>
        <div class="ga-detail">${detail}ID ${player.user_id}</div>
        ${!history && player.achieved_at ? `<small>Rekord · ${date(player.achieved_at)}</small>` : ''}
        ${blockInfo}
      </article>`;
  }

  function tick() {
    let expired = false;
    root.querySelectorAll('time[data-end]').forEach(el => {
      const seconds = Math.max(0, Math.ceil((Number(el.dataset.end) - performance.now()) / 1000));
      el.textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
      if (!seconds) expired = true;
    });
    if (expired) load(true);
  }

  function paint(data) {
    snapshot = data.summary;
    badge(snapshot);
    for (const [key, value] of Object.entries({ all: snapshot.total, ranked: snapshot.ranked, blocked: snapshot.blocked })) {
      $(`[data-scope="${key}"] b`).textContent = num(value);
    }
    $('#ga-title').textContent = labels[scope] + ' · ' + num(data.matches);
    $('#ga-reset').disabled = !snapshot.ranked || resetting;
    const pages = Math.ceil(data.matches / data.size);
    $('#ga-pages').hidden = pages < 2;
    $('#ga-pages span').textContent = page + ' / ' + pages;
    $('#ga-prev').disabled = page <= 1;
    $('#ga-next').disabled = page >= pages;
    const empty = search.value.trim() ? 'Qidiruv bo‘yicha natija yo‘q.' :
      scope === 'blocked' ? 'Hozir bloklangan o‘yinchilar yo‘q.' :
      scope === 'history' ? 'Blok tarixi bo‘sh.' : 'Hali natijalar yo‘q.';
    results.innerHTML = data.players.map(card).join('') || `<p class="ga-empty">${empty}</p>`;
    results.querySelectorAll('.ga-player').forEach((row, index) => {
      const button = row.querySelector('.ga-unblock');
      if (button) button.onclick = () => confirmUnblock(data.players[index]);
    });
    if ($('time[data-end]')) {
      tick();
      countdown = setInterval(tick, 1000);
    }
  }

  async function load(quiet = false) {
    if (!visible()) return;
    stop();
    const current = version;
    if (!quiet) {
      results.innerHTML = '<p class="ga-empty">Yuklanmoqda…</p>';
      $('#ga-pages').hidden = true;
      $('#ga-reset').disabled = true;
    }
    try {
      const params = new URLSearchParams({ page, filter: scope, q: search.value.trim() });
      const data = await request('?' + params);
      if (current !== version || !visible()) return;
      if (!data.players.length && page > 1) {
        page = 1;
        return load();
      }
      paint(data);
    } catch (error) {
      if (current !== version) return;
      results.textContent = error.message;
      $('#ga-pages').hidden = true;
      $('#ga-reset').disabled = true;
    }
    if (current === version) poll = setTimeout(() => { if (!document.hidden) load(true); }, 30000);
  }

  root.querySelectorAll('[data-scope]').forEach(btn => {
    btn.onclick = () => {
      scope = btn.dataset.scope === 'history' && scope === 'history' ? 'all' : btn.dataset.scope;
      root.querySelectorAll('[data-scope]').forEach(el => el.setAttribute('aria-pressed', el.dataset.scope === scope));
      $('[data-scope="history"]').textContent = scope === 'history' ? 'Barchasi' : 'Blok tarixi';
      page = 1;
      load();
    };
  });
  search.oninput = () => {
    stop();
    page = 1;
    debounce = setTimeout(() => load(), 260);
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && visible()) load(true);
  });
  function changePage(delta) {
    page += delta;
    load();
    $('#ga-title').scrollIntoView({ block: 'center' });
  }
  $('#ga-prev').onclick = () => changePage(-1);
  $('#ga-next').onclick = () => changePage(1);

  function confirmUnblock(player) {
    openModal(`<div class="ga-confirm">
      <h2>O‘yin blokini olib tashlaysizmi?</h2>
      <p><bdi>${escHtml(player.display_name)}</bdi> · ID ${player.user_id}</p>
      <p>O‘yinchi yana o‘ynay oladi. Rekordi va blok tarixi saqlanadi.</p>
      <button type="button" id="ga-release">Blokdan chiqarish</button>
      <button type="button" id="ga-cancel">Bekor qilish</button>
    </div>`);
    const confirm = document.getElementById('ga-release');
    const cancel = document.getElementById('ga-cancel');
    cancel.onclick = closeModal;
    cancel.focus({ preventScroll: true });
    confirm.onclick = async () => {
      if (!visible() || confirm.disabled) return;
      confirm.disabled = cancel.disabled = true;
      confirm.textContent = 'Bajarilmoqda…';
      try {
        const data = await request('/unblock', { playerId: player.user_id, blockId: player.block_id });
        showToast(data.released ? 'O‘yinchi blokdan chiqarildi.' : 'Bu blok allaqachon tugagan.');
      } catch (error) {
        showToast(error.message);
      } finally {
        if (confirm.isConnected) closeModal();
        load(true);
      }
    };
  }

  $('#ga-reset').onclick = () => {
    if (!snapshot?.ranked || resetting) return;
    const reset = snapshot.reset;
    openModal(`<div class="ga-confirm">
      <h2>Umumiy reyting tozalansinmi?</h2>
      <p>Hozir reytingda <b>${num(snapshot.ranked)} ta o‘yinchi</b> bor. Qidiruv va filtrlardan qat’i nazar, barcha o‘yinchilarning reyting ballari o‘chadi. Buni qaytarib bo‘lmaydi.</p>
      <p>Bloklar, ularning tarixi va qurilmadagi shaxsiy rekordlar saqlanadi. Davom etayotgan o‘yinlar tugagach, natijalar yangi reytingga tushadi.</p>
      <button type="button" id="ga-cancel">Bekor qilish</button>
      <button type="button" id="ga-confirm">Ha, barcha ballarni tozalash</button>
    </div>`);
    const confirm = document.getElementById('ga-confirm');
    const cancel = document.getElementById('ga-cancel');
    cancel.onclick = closeModal;
    cancel.focus({ preventScroll: true });
    confirm.onclick = async () => {
      if (!visible() || resetting) return;
      resetting = true;
      confirm.disabled = cancel.disabled = true;
      confirm.textContent = 'Tozalanmoqda…';
      try {
        const data = await request('/reset', { confirm: 'reset-ranking', reset });
        showToast(num(data.cleared) + ' ta natija tozalandi.');
        search.value = '';
        page = 1;
      } catch (error) {
        showToast(error.message);
      } finally {
        resetting = false;
        if (confirm.isConnected) closeModal();
        load();
      }
    };
  };

  return { load, summary, stop };
})();
