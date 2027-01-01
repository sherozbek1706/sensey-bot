window.adminSales = (() => {
  const root = document.getElementById('adminSales');
  const $ = selector => root.querySelector(selector);
  const from = $('#salesFrom'), to = $('#salesTo');
  const dayMs = 86400000;
  const daysPerPage = 10;
  // Work with calendar dates, independent of the admin device's time zone.
  const shift = (date, n) => new Date(Date.parse(date) + n * dayMs).toISOString().slice(0, 10);
  const label = date => date.split('-').reverse().join('.');
  const range = (a, b) => a === b ? label(a) : label(a) + ' – ' + label(b);
  const num = n => n.toLocaleString('ru-RU');
  const sum = n => num(n) + ' so‘m';
  const compact = n => {
    const i = n >= 1e9 ? 3 : n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0;
    return num(Number((n / 1000 ** i).toFixed(2))) + ['', ' ming', ' mln', ' mlrd'][i];
  };
  let today, first, last, selected, pageEnd, records;
  let mode = 'ten', metric = 'turnoverUzs';

  function setPeriod(reset = true) {
    for (const button of root.querySelectorAll('[data-period]')) {
      button.setAttribute('aria-pressed', button.dataset.period === mode);
    }
    const one = mode === 'one';
    $('#salesDates').hidden = !one && mode !== 'range';
    $('#salesFromLabel').textContent = one ? 'Sana' : 'Boshlanishi';
    $('#salesToLabel').hidden = one;
    first = mode === 'ten' ? shift(today, -9) : mode === 'all' ? records.keys().next().value || today : from.value;
    last = one ? first : mode === 'range' ? to.value : today;
    const error = !first || !last ? 'Sanani tanlang.' : last > today || first > today
      ? 'Kelajakdagi sanani tanlab bo‘lmaydi.' : first > last ? 'Boshlanish sanasi tugash sanasidan keyin bo‘la olmaydi.' : '';
    $('#salesError').textContent = error;
    $('#salesError').hidden = !error;
    $('#salesContent').hidden = Boolean(error);
    if (error) return;

    if (reset || !pageEnd || pageEnd < first || pageEnd > last) {
      pageEnd = last;
      selected = last;
    }
    const total = {turnoverUzs: 0, starsQty: 0, starsUzs: 0, count: 0};
    for (const row of records.values()) {
      if (row.date < first || row.date > last) continue;
      for (const key of Object.keys(total)) total[key] += row[key];
    }
    $('#salesRange').textContent = range(first, last);
    $('[data-metric="turnoverUzs"] b').textContent = sum(total.turnoverUzs);
    $('[data-metric="turnoverUzs"] small').textContent = num(total.count) + ' ta savdo';
    $('[data-metric="starsQty"] b').textContent = num(total.starsQty) + ' dona';
    $('[data-metric="starsQty"] small').textContent = sum(total.starsUzs);
    draw();
  }

  function draw() {
    const rows = [];
    for (let i = 0; i < daysPerPage; i++) {
      const date = shift(pageEnd, -i);
      if (date < first) break;
      rows.unshift(records.get(date) || {date, count:0, turnoverUzs:0, starsQty:0, starsUzs:0});
    }
    const pageStart = rows[0].date;
    $('.sales-pages').hidden = first === pageStart && last === pageEnd;
    $('.sales-pages span').textContent = range(pageStart, pageEnd);
    $('[data-move="-1"]').disabled = first === pageStart;
    $('[data-move="1"]').disabled = last === pageEnd;

    const stars = metric === 'starsQty';
    const value = n => stars ? num(n) + ' dona' : sum(n);
    root.dataset.plot = metric;
    for (const button of root.querySelectorAll('[data-metric]')) {
      button.setAttribute('aria-pressed', button.dataset.metric === metric);
    }
    const max = Math.max(...rows.map(r => r[metric]));
    const step = 10 ** Math.floor(Math.log10(max || 1));
    const top = Math.max(2, Math.ceil(max / step) * step);
    const plot = $('#salesPlot');
    plot.setAttribute('aria-label', stars ? 'Sotilgan Stars, dona' : 'Tushum, so‘m');
    plot.innerHTML = '<div class="sales-axis">' +
      [top, top/2, 0].map(n => '<span>' + compact(n) + '</span>').join('') + '</div>' +
      '<div class="sales-bars">' + rows.map(row => {
        const text = label(row.date) + ' · ' + value(row[metric]);
        return `<button type="button" data-day="${row.date}" aria-label="${text}" title="${text}"
          aria-pressed="${row.date === selected}">
          <span style="height:${100 * row[metric] / top}%"></span><small>${row.date.slice(-2)}</small>
        </button>`;
      }).join('') + '</div>';
    const day = records.get(selected) || rows.find(r=>r.date === selected) || rows.at(-1);
    $('#salesDetail').innerHTML = `<div><b>${label(day.date)}</b><span>${num(day.count)} ta savdo</span></div>
      <strong>${sum(day.turnoverUzs)}</strong><span>Stars · ${num(day.starsQty)} dona · ${sum(day.starsUzs)}</span>`;
    $('#salesRows').innerHTML = rows.reverse().map(row =>
      `<tr data-day="${row.date}" class="${row.date===selected?'is-selected':''}">
        <th scope="row">${label(row.date).slice(0,5)}</th><td>${num(row.turnoverUzs)}</td><td>${num(row.starsQty)}</td>
      </tr>`).join('');
  }

  root.addEventListener('click', e => {
    const target = e.target.closest('button, tr[data-day]');
    if (!target || !today) return;
    const {period, day, move, metric: nextMetric} = target.dataset;
    if (period) {
      if (mode !== period) {
        from.value = period === 'one' ? selected || today : shift(today,-9);
        to.value = today;
      }
      mode = period;
      return setPeriod();
    }
    if (move) selected = pageEnd = shift(pageEnd, Number(move) * daysPerPage);
    if (day) selected = day;
    if (nextMetric) metric = nextMetric;
    draw();
    if (day && target.tagName === 'BUTTON') $('#salesPlot [aria-pressed="true"]').focus({preventScroll:true});
  });
  $('#salesDates').addEventListener('change', () => setPeriod());

  return {
    update(revenue) {
      if (!revenue.asOf || !Array.isArray(revenue.daily)) return this.failed();
      const changed = today !== revenue.asOf;
      today = revenue.asOf;
      from.max = to.max = today;
      records = new Map(revenue.daily.map(row => [row.date, row]));
      $('#salesLoading').hidden = true;
      $('#salesReport').hidden = false;
      setPeriod(changed);
    },
    failed() {
      $('#salesLoading').textContent = 'Kunlik savdo yuklanmadi. Yangilash tugmasini bosing.';
      $('#salesLoading').hidden = false;
      $('#salesReport').hidden = true;
    }
  };
})();
