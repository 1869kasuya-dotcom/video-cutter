/*
 * 閲覧数（PV）
 * GASに1回分を記録し、今日・日別・月別の数を表示する。
 * 動画の処理とは切り離してあり、ここで失敗しても本体には影響しない。
 */
'use strict';

// 閲覧数（PV）を数えるGASのURL。空にすると、閲覧数を表示しない
const PV_URL =
  'https://script.google.com/macros/s/AKfycbz-GtGaNNPMHiMgzYZVM-AkU_OP_sD88vsTLdA3XymJVLvIJxHHEIriTuuskz9-mb8i/exec';

(() => {
  const $ = (i) => document.getElementById(i);
  const isSample = location.hash === '#pv-demo';
  const num = (n) => n.toLocaleString('ja-JP');

  const ymd = (d) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate(),
    ).padStart(2, '0')}`;

  const addDays = (s, n) => {
    const d = new Date(`${s}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return ymd(d);
  };

  const addMonths = (m, n) => {
    const d = new Date(`${m}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    return ymd(d).slice(0, 7);
  };

  const dayLabel = (s) => `${+s.slice(5, 7)}月${+s.slice(8)}日`;
  const weekday = (s) => '日月火水木金土'[new Date(`${s}T00:00:00Z`).getUTCDay()];
  const monthLabel = (m) => `${m.slice(0, 4)}年${+m.slice(5)}月`;
  let counts = null;
  let mode = 'd';
  let items = [];
  let selected = 0;

  function buildItems() {
    const out = [];
    if (mode === 'd') {
      const from = [
        addDays(counts.today, -29),
        [counts.first, addDays(counts.today, -6)].sort()[0],
      ].sort()[1];
      for (let d = from; d <= counts.today; d = addDays(d, 1)) {
        out.push({
          k: d,
          n: +counts.days[d] || 0,
          t: `${dayLabel(d)}（${weekday(d)}）`,
          x: dayLabel(d),
          now: d === counts.today,
          none: d < counts.first,
        });
      }
    } else {
      const m = counts.today.slice(0, 7);
      const from = [
        addMonths(m, -11),
        [counts.first.slice(0, 7), addMonths(m, -5)].sort()[0],
      ].sort()[1];
      for (let d = from; d <= m; d = addMonths(d, 1)) {
        out.push({
          k: d,
          n: +counts.months[d] || 0,
          t: monthLabel(d),
          x: monthLabel(d),
          now: d === m,
          none: d < counts.first.slice(0, 7),
        });
      }
    }
    return out;
  }

  function drawChart() {
    items = buildItems();
    const c = $('pvc');
    const peak = Math.max(1, ...items.map((r) => r.n));
    const p = 10 ** Math.floor(Math.log10(peak));
    const max = [1, 2, 3, 4, 5, 6, 8, 10].map((x) => x * p).find((x) => x >= peak);
    c.dataset.max = `${num(max)}回`;
    c.innerHTML = items
      .map((r) => `<i style="--h:${r.n ? Math.max(2.5, (r.n / max) * 100) : 0}%"></i>`)
      .join('');
    $('pvx').innerHTML = '<span></span><span></span>';
    $('pvx').firstChild.textContent = items[0].x;
    $('pvx').lastChild.textContent = mode === 'd' ? '今日' : '今月';
    const live = items.filter((r) => !r.none);
    const sum = live.reduce((a, r) => a + r.n, 0);
    const best = live.reduce((a, r) => (r.n >= a.n ? r : a), live[0]);
    $('pvs').textContent = `${
      (mode === 'd' ? `この${live.length}日間で ` : `この${live.length}か月で `) + num(sum)
    }回。いちばん多かったのは${best.t}の${num(best.n)}回です。`;

    $('pvl').innerHTML = `<table><tbody>${[...live]
      .reverse()
      .map(() => '<tr><td></td><td></td></tr>')
      .join('')}</tbody></table>`;

    [...live].reverse().forEach((r, i) => {
      const t = $('pvl').querySelectorAll('tr')[i].cells;
      t[0].textContent = r.t;
      t[1].textContent = `${num(r.n)}回`;
    });
    $('pvd').setAttribute('aria-pressed', mode === 'd');
    $('pvm').setAttribute('aria-pressed', mode === 'm');
    selectItem(items.length - 1);
  }

  function selectItem(i) {
    selected = Math.max(0, Math.min(items.length - 1, i));
    const r = items[selected];
    const q = items[selected - 1];
    const b = $('pvr');
    [...$('pvc').children].forEach((e, j) => (e.className = j === selected ? 'on' : ''));
    const df = q && !q.none && !r.none ? r.n - q.n : null;
    const p = mode === 'd' ? '前の日' : '前の月';
    b.firstChild.textContent = r.none ? '記録なし' : `${num(r.n)}回`;
    b.lastChild.textContent =
      (r.now ? (mode === 'd' ? '今日 ' : '今月 ') : '') +
      r.t +
      (r.now
        ? '・途中経過'
        : df == null
          ? ''
          : df === 0
            ? `・${p}と同じ`
            : `・${p}より${num(Math.abs(df))}回${df > 0 ? '多い' : '少ない'}`);
    $('pvc').setAttribute('aria-valuenow', selected);
    $('pvc').setAttribute('aria-valuemin', 0);
    $('pvc').setAttribute('aria-valuemax', items.length - 1);
    $('pvc').setAttribute('aria-valuetext', `${r.t} ${b.firstChild.textContent}`);
  }

  const pointTo = (e) => {
    const b = $('pvc').getBoundingClientRect();
    selectItem(Math.floor(((e.clientX - b.left) / b.width) * items.length));
  };
  // 閲覧数の欄があるページだけ（英語のページにはない）
  if ($('pv')) {
    $('pvc').onpointerdown = pointTo;
    $('pvc').onpointermove = pointTo;
    $('pvc').onkeydown = (e) => {
      const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (k) {
        e.preventDefault();
        selectItem(selected + k);
      }
    };

    $('pvd').onclick = () => {
      mode = 'd';
      drawChart();
    };

    $('pvm').onclick = () => {
      mode = 'm';
      drawChart();
    };

    $('pv').ontoggle = () => {
      $('pvo').textContent = $('pv').open ? '閉じる' : 'これまでの推移を見る';
    };
  }

  function showCounts(d) {
    if (!d?.ok || !/^\d{4}-\d\d-\d\d$/.test(d.today)) throw Error('pv');
    counts = {
      today: d.today,
      first: d.first || d.today,
      days: d.days || {},
      months: d.months || {},
    };
    $('pvn').textContent = num(+counts.days[counts.today] || 0);
    $('pv').hidden = false;
    drawChart();
  }

  function sampleCounts() {
    const t = ymd(new Date(Date.now() + 324e5));
    const days = {};
    const months = {};
    for (let i = 0; i < 270; i++) {
      const d = addDays(t, -i);
      const w = new Date(`${d}T00:00:00Z`).getUTCDay();
      const n = Math.round(
        (150 - i * 0.45) * (w % 6 ? 1 : 0.55) * (1 + 0.22 * Math.sin(i * 2.3)) * (i ? 1 : 0.6),
      );
      if (i < 60) days[d] = n;
      const m = d.slice(0, 7);
      months[m] = (months[m] || 0) + n;
    }
    return { ok: true, today: t, first: addDays(t, -269), days, months };
  }

  (async () => {
    try {
      if (isSample) {
        showCounts(sampleCounts());
        $('pvo').insertAdjacentText('beforebegin', '（見本の数字）');
        return;
      }
      if (!PV_URL || self !== top || !/^https?:$/.test(location.protocol)) return; // 設定前、Claudeの画面内、ファイルを直接開いたときは数えない
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 15000);
      const r = await fetch(`${PV_URL}?hit=1`, { signal: c.signal, cache: 'no-store' });
      clearTimeout(t);
      if ($('pv')) showCounts(await r.json());
    } catch {
      console.info('閲覧数を取得できませんでした');
    }
  })();
})();
