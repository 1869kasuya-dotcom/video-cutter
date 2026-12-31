/*
 * 動画の切り分け
 * 長い動画を、指定した容量以下のmp4に切り分ける。処理はすべてブラウザの中で行う。
 */
'use strict';

(() => {
  const Media = Mediabunny;
  const $ = (id) => document.getElementById(id);
  const isEnglish = document.documentElement.lang === 'en';
  // 画面の文章。英語のページでは en.js の対訳に置き換える。{0} には値が入る
  const phrase = (text, ...values) => {
    const found = window.TEXT?.[text] ?? text;
    if (typeof found === 'function') return found(...values);
    return found.replace(/\{(\d)\}/g, (_, i) => values[i]);
  };
  const joinText = (list) => list.filter(Boolean).join(isEnglish ? ' ' : '');
  // 画面にそのまま見せてよい説明つきのエラー
  class UserError extends Error {}

  /* ---------- 設定 ---------- */

  const MB = 1e6;
  const MARGIN = 0.95; // 上限ぴったりを狙わず、少し余裕を持たせる
  const isIOS =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ZIP_MAX = isIOS || /Android/.test(navigator.userAgent) ? 5e8 : 3.5e9; // スマホは大きなZIPでメモリ不足になりやすい
  const MEMORY_MAX = 3.5e8; // 保存領域が使えないとき（HTMLファイルを直接開いた場合など）、これを超えたら一度保存してもらう
  const urls = []; // 保存用に作った一時的なURL
  const STALL_MS = +(new URLSearchParams(location.search).get('stall') || 45) * 1e3; // これだけ進まなければ固まったとみなす
  const isMobile = isIOS || /Android/.test(navigator.userAgent);
  // px:表示する画質 k:アイコンの大きさ side:短い辺 v:1秒あたりのデータ量
  const QUALITIES = [
    {
      id: 'copy',
      name: phrase('そのまま'),
      px: phrase('元の画質'),
      k: 1,
      note: phrase('動きや細部も残す'),
    },
    {
      id: 'high',
      name: phrase('きれい'),
      px: '1080p',
      k: 0.82,
      side: 1080,
      v: 4e6,
      note: phrase('小さな文字や資料'),
    },
    {
      id: 'mid',
      name: phrase('標準'),
      px: '720p',
      k: 0.62,
      side: 720,
      v: 1.5e6,
      note: phrase('AI・文字起こし'),
    },
    {
      id: 'low',
      name: phrase('軽い'),
      px: '480p',
      k: 0.42,
      side: 480,
      v: 0.6e6,
      note: phrase('本数を少なく'),
    },
  ];
  const AUDIO_BITRATE = 128e3;

  // いまの状態
  let video = null; // 選んだ動画（v:映像 a:音声 t0:始まり end:終わり dur:長さ w,h:大きさ）
  let job = null; // 作業中の情報。作業していないときは null
  let parts = []; // できあがった動画
  let madeCount = 0; // 作った本数（ファイル名の番号に使う）
  let resume = null; // 途中から続けるための情報
  let previous = null; // 前回の途中経過（ページを開き直したとき用）
  let readyZip = null; // 作り終えたZIP
  let saver = null; // Claudeのページで使う保存機能
  let leftAt = 0; // 画面を離れた時刻
  let backAt = 0; // 画面に戻った時刻
  const inFrame = !!window.claude || self !== top;
  if (window.claude) {
    window.claude.use('downloads').then(
      (d) => {
        saver = d;
        updateNote();
      },
      () => updateNote(),
    );
  }
  const canSave = () => !inFrame || !!saver;
  const RESUME_LABEL = phrase('保存したので、続きを作る');
  /* ---------- 文字と表示 ---------- */

  const pad2 = (n) => String(n).padStart(2, '0');
  const clock = (s) => {
    s = Math.round(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return `${h ? `${h}:${pad2(m)}` : m}:${pad2(s % 60)}`;
  };
  const sizeText = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)}GB` : `${(b / 1e6).toFixed(1)}MB`);
  const showMessage = (t, bad) => {
    const m = $('msg');
    m.hidden = !t;
    m.textContent = t || '';
    m.className = bad ? 'bad' : '';
  };

  const lengthText = (seconds) => {
    const all = Math.round(seconds);
    const h = Math.floor(all / 3600);
    const m = Math.floor(all / 60) % 60;
    const s = all % 60;
    if (h) return m ? phrase('{0}時間{1}分', h, m) : phrase('{0}時間', h);
    if (m) return m < 10 && s ? phrase('{0}分{1}秒', m, s) : phrase('{0}分', m);
    return phrase('{0}秒', s);
  };

  const showStep = (v) => {
    const b = document.body;
    if (b.dataset.v !== v) {
      b.dataset.v = v;
      scrollTo(0, 0);
    }
    const at = { pick: 0, set: 1, work: 1, done: 2 }[v];
    [...$('steps').children].forEach((l, i) => {
      l.className = i === at ? 'now' : i < at ? 'ok' : '';
      i === at ? l.setAttribute('aria-current', 'step') : l.removeAttribute('aria-current');
    });
    $('foot').hidden = v === 'work';
  };
  const limitBytes = () => Math.min(1000, Math.max(5, +$('lim').value || 30)) * MB;
  const pickedQuality = () => document.querySelector('[name=q]:checked')?.value;
  // ブラウザの対応確認が返ってこないことがあるため、時間切れなら非対応とみなす
  const withTimeout = (p, ms = 8000, v = false) =>
    Promise.race([p, new Promise((f) => setTimeout(() => f(v), ms))]).catch(() => v);
  class Stop extends Error {}
  class Full extends Error {}

  function updateNote() {
    $('note').textContent = !canSave()
      ? phrase(
          'この表示では保存機能が使えません。共有されたClaudeのページでは保存できないことがあるため、HTMLファイル版を使ってください。',
        )
      : isIOS && !inFrame && parts.length && !job
        ? phrase('保存画面で「ビデオを保存」を選ぶと、写真アプリに入ります。')
        : '';
    updateButtons();
  }

  /* ---------- できた動画を、ブラウザの保存領域に置く ---------- */

  // 古いSafariは画面側から書き込めないので、この関数を裏方（Worker）で動かして書かせる
  async function writeInWorker(event) {
    let handle;
    try {
      const [folder, name, blob] = event.data;
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(folder);
      const file = await dir.getFileHandle(name, { create: true });
      handle = await file.createSyncAccessHandle();
      handle.truncate(0);
      for (let at = 0; at < blob.size;) {
        const bytes = new Uint8Array(await blob.slice(at, at + 4194304).arrayBuffer());
        handle.write(bytes, { at });
        at += bytes.length;
      }
      handle.flush();
      handle.close();
      postMessage(true);
    } catch {
      try {
        handle?.close();
      } catch {}
      postMessage(false);
    }
  }

  // 完成分は可能ならブラウザ内の保存領域へ逃がす。メモリを節約し、画面が落ちても復元できる。使えなければメモリに置く
  const store = {
    id: null,
    dir: null,
    meta: [],
    async open() {
      this.dir = null;
      try {
        await this.wipe();
        this.id = `cut-${Date.now()}`;
        this.dir = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle(this.id, { create: true });
        this.meta = [];
      } catch {
        this.dir = null;
      }
    },
    async put(p) {
      if (!this.dir) return;
      try {
        const h = await this.dir.getFileHandle(p.name, { create: true });
        if (h.createWritable) {
          const w = await h.createWritable();
          await w.write(p.blob);
          await w.close();
        } else await this.viaWorker(p);
        const f = await h.getFile();
        if (f.size !== p.blob.size) throw 0;
        p.blob = f.slice(0, f.size, 'video/mp4');
        p.disk = true;
        this.meta.push({ n: p.name, s: p.s, e: p.e });
        this.note(p.next);
      } catch {
        this.dir = null;
      }
    },
    note(next) {
      try {
        if (this.dir) {
          localStorage.setItem('cut-meta', JSON.stringify({ id: this.id, parts: this.meta, next }));
        }
      } catch {}
    },
    viaWorker(p) {
      return new Promise((ok, no) => {
        const u = URL.createObjectURL(new Blob([`onmessage = ${writeInWorker}`]));
        const w = new Worker(u);
        const end = (x) => {
          w.terminate();
          URL.revokeObjectURL(u);
          x ? ok() : no(Error('opfs'));
        };
        w.onmessage = (e) => end(e.data);
        w.onerror = () => end(0);
        setTimeout(() => end(0), 6e4);
        try {
          w.postMessage([this.id, p.name, p.blob]);
        } catch {
          end(0);
        }
      });
    },
    async wipe() {
      try {
        const m = JSON.parse(localStorage.getItem('cut-meta') || 'null');
        localStorage.removeItem('cut-meta');
        if (m) {
          await (await navigator.storage.getDirectory()).removeEntry(m.id, { recursive: true });
        }
      } catch {}
    },
    async restore() {
      try {
        const m = JSON.parse(localStorage.getItem('cut-meta') || 'null');
        if (!m) return;
        previous = m.next || null;
        const d = await (await navigator.storage.getDirectory()).getDirectoryHandle(m.id);
        const L = [];
        for (const x of m.parts) {
          L.push({
            disk: true,
            blob: ((f) => f.slice(0, f.size, 'video/mp4'))(
              await (await d.getFileHandle(x.n)).getFile(),
            ),
            s: x.s,
            e: x.e,
            name: x.n,
          });
        }
        if (!L.length || video || job) return;
        parts = L;
        L.forEach(addRow);
        $('out').hidden = false;
        showStep('done');
        $('drop').hidden = true;
        $('film').hidden = true;
        $('sum').textContent = phrase('前回作った{0}本が残っています', L.length);
        if (previous) {
          showMessage(
            phrase(
              '前回は「{0}」の{1}まで進んでいました。残っている分を保存してから、同じ動画を選ぶと続きから作れます。',
              previous.name,
              clock(previous.at - previous.t0),
            ),
          );
        }
        updateNote();
      } catch {}
    },
  };
  /* ---------- ボタンと設定画面 ---------- */

  const totalSize = () => parts.reduce((a, p) => a + p.blob.size, 0);

  function updateButtons() {
    const ok = canSave() && parts.length && !job;
    const big = totalSize() > ZIP_MAX;
    const one = parts.length === 1;
    const left = parts.filter((p) => !p.saved).length;

    // いちばん楽に保存できる方法を黄色にして先頭へ。iPhoneは写真アプリに入れられるmp4、ほかは1回で済むZIP
    const main = one || big || (isMobile && !inFrame) ? $('all') : $('zip');
    const sub = main === $('zip') ? $('all') : $('zip');
    const noZip = one || big;
    $('all').disabled = !ok;
    $('zip').disabled = !ok || big;
    $('all').textContent = one
      ? phrase('保存する')
      : left && left < parts.length
        ? phrase('残り{0}本を保存', left)
        : phrase('すべて保存（mp4）');
    main.className = 'v-done go';
    sub.className = 'v-done';
    if ($('acts').firstChild !== main) $('acts').prepend(main);
    $('more').prepend(sub);
    sub.hidden = !ok || (sub === $('zip') && noZip);
    main.hidden = !parts.length;
    const o = $('other');
    o.textContent = video
      ? phrase('別の動画を選ぶ')
      : previous
        ? phrase('同じ動画を選んで、続ける')
        : phrase('動画を選ぶ');
    (!video && previous ? $('acts') : $('more')).append(o);
    if (resume) $('cont').className = resume.alt || !left ? 'go' : '';
    $('del').hidden = !parts.length || !!job;
    $('redo').hidden = !video;
    document.querySelectorAll('#list button').forEach((b) => (b.disabled = !canSave()));
  }

  function markSaved(b) {
    const p = parts.find((x) => x.b === b);
    if (p) p.saved = true;
    b.textContent = phrase('✓ 保存済み');
    b.classList.add('ok');
    updateButtons();
  }

  function outputSize(q) {
    // 出力サイズと目標ビットレート
    const sh = Math.min(video.w, video.h);
    const k = Math.min(1, q.side / sh);
    const e = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
    return {
      width: e(video.w),
      height: e(video.h),
      v: Math.round(Math.min(q.v, Math.max(2e5, video.rate * 8 * 0.9))),
    };
  }

  const bytesPerSecond = (q) =>
    q.id === 'copy'
      ? video.rate
      : ((outputSize(q).v + (video.audio ? AUDIO_BITRATE : 0)) / 8) * 1.03;

  // 画質が下がるほど小さくなる絵
  function qualityIcon(k) {
    const w = 56 * k;
    const h = 32 * k;
    return `<svg viewBox="0 0 64 40" aria-hidden="true">
      <rect x="4" y="4" width="56" height="32" rx="4" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/>
      <rect x="${32 - w / 2}" y="${20 - h / 2}" width="${w}" height="${h}" rx="4" fill="currentColor"/>
      <path d="M${32 - 5 * k} ${20 - 7 * k}v${14 * k}l${12 * k} ${-7 * k}z" fill="#ffd60a"/>
    </svg>`;
  }

  function renderQualities() {
    const cur = pickedQuality() || 'copy';
    const box = $('qs');
    box.querySelectorAll('.q').forEach((e) => e.remove());
    for (const q of QUALITIES) {
      const off = q.id === 'copy' ? !video.canCopy : !video.canEnc;
      const n = Math.max(1, Math.ceil((video.dur * bytesPerSecond(q)) / (limitBytes() * MARGIN)));
      const l = document.createElement('label');
      l.className = 'q';
      const c = q.id === cur && !off;
      l.innerHTML = `<input type="radio" name="q">${qualityIcon(q.k)}<span></span><small></small><small></small><em></em>`;
      const i = l.firstChild;
      i.value = q.id;
      i.id = `q-${q.id}`;
      i.disabled = off;
      i.checked = c;
      q.n = n;
      l.children[2].textContent = q.name;
      l.children[3].textContent = q.px;
      l.children[4].textContent = off
        ? q.id === 'copy'
          ? phrase('この形式では使えません')
          : phrase('このブラウザでは使えません')
        : q.note;
      l.children[5].textContent = off ? '—' : phrase('約{0}本', n);
      box.append(l);
    }
    if (!pickedQuality()) box.querySelector('input:not(:disabled)')?.click();
    $('start').disabled = !pickedQuality();
    drawCuts([], 0);
    renderEstimate();
  }

  function renderEstimate() {
    // 選んだ結果を、押す前にボタンのすぐ上で見せる
    const q = QUALITIES.find((x) => x.id === pickedQuality());
    if (!q) return;
    $('est').innerHTML =
      phrase('約<b>{0}本</b>に分かれます', q.n) +
      (q.n > 1 ? phrase('（1本 約{0}）', lengthText(video.dur / q.n)) : '');
    $('ovrow').hidden = q.id === 'copy';
    const alt =
      video.canEnc && q.n > 20 ? QUALITIES.filter((x) => x.side && x.n < q.n * 0.7)[0] : null;
    $('tip').hidden = q.n <= 20;
    $('tip').textContent = alt
      ? phrase(
          '本数が多めです。「{0}」なら約{1}本になります。1本の上限を上げても減らせます。',
          alt.name,
          alt.n,
        )
      : phrase('本数が多めです。1本の上限を上げると減らせます。');
  }

  // 1本の上限。よく使う送り先の上限に合わせる（数字が変わったら、guide.html の表も直す）
  const LIMITS = [
    ['25', '25MB', phrase('Gmailに')],
    ['30', '30MB', phrase('Claudeに')],
    ['500', '500MB', phrase('ChatGPTに')],
    ['', phrase('ほか'), phrase('自分で決める')],
  ];
  $('chips').innerHTML = LIMITS.map(
    ([mb, name, to]) =>
      `<label class="chip"><input type="radio" name="c" id="c-${mb || 'x'}" value="${mb}"${
        mb === '30' ? ' checked' : ''
      }><b>${name}</b><small>${to}</small></label>`,
  ).join('');

  $('chips').onchange = (e) => {
    const v = e.target.value;
    $('limrow').hidden = !!v;
    if (v) $('lim').value = v;
    else $('lim').focus();
    if (video) renderQualities();
  };
  if (isMobile) {
    $('dropn').textContent = isIOS
      ? phrase('長い動画は、準備に少し時間がかかります')
      : phrase('mp4・movなどが使えます');
  }

  function drawCuts(done, end) {
    // 切れ目の表示
    const c = $('cuts');
    c.textContent = '';
    const all = [...done];
    const q = QUALITIES.find((x) => x.id === pickedQuality());
    if (!q) return;
    const rem = video.dur - end;
    if (rem > 0.05) {
      const n = Math.max(1, Math.ceil((rem * bytesPerSecond(q)) / (limitBytes() * MARGIN)));
      for (let i = 0; i < n; i++) {
        all.push({ s: end + (rem * i) / n, e: end + (rem * (i + 1)) / n, plan: 1 });
      }
    }
    all.forEach((p, i) => {
      const e = document.createElement('i');
      e.style.left = `${(p.s / video.dur) * 100}%`;
      e.style.width = `${((p.e - p.s) / video.dur) * 100}%`;
      if (!p.plan || !job) e.className = 'done';
      if (all.length <= 16) {
        const b = document.createElement('b');
        b.textContent = i + 1;
        e.append(b);
      }
      c.append(e);
    });
  }

  /* ---------- 動画を読み込む ---------- */

  const openInput = (f) =>
    new Media.Input({ source: new Media.BlobSource(f), formats: Media.ALL_FORMATS });

  async function loadVideo(f) {
    if (!f || job) return;
    const back = previous && previous.name === f.name && previous.size === f.size ? previous : null;
    const old = parts;
    resetAll();
    if (back) {
      parts = old;
      old.forEach(addRow);
      $('out').hidden = !old.length;
    }
    showMessage(phrase('動画を読み込んでいます…'));
    try {
      const input = openInput(f);
      if (!(await input.canRead())) {
        throw new UserError(
          phrase('この形式は読み込めません。mp4かmovに書き出してから選び直してください。'),
        );
      }
      const v = await input.getPrimaryVideoTrack();
      if (!v) throw new UserError(phrase('動画の映像が見つかりませんでした。'));
      const vc = await v.getCodec();
      const as = await input.getAudioTracks();
      let a = null;
      let ac = null;
      for (const t of as) {
        const c = await t.getCodec();
        if (c) {
          a = t;
          ac = c;
          break;
        }
      } // iPhoneの空間オーディオなど読めない音声は飛ばす
      const tr = a ? [v, a] : [v];
      const t0 = Math.max(0, await input.getFirstTimestamp(tr));
      const end = await input.computeDuration(tr);

      const w = await v.getDisplayWidth();
      const h = await v.getDisplayHeight();
      const dur = end - t0;
      if (!(dur > 0)) {
        throw new UserError(
          phrase('動画の長さを読み取れませんでした。ファイルが壊れている可能性があります。'),
        );
      }
      const mp4 = new Media.Mp4OutputFormat();
      const dec = !!window.VideoDecoder && !!vc && (await withTimeout(v.canDecode()));
      video = {
        file: f,
        input,
        v,
        a,
        aNo: a?.number,
        t0,
        end,
        dur,
        w,
        h,
        vc,
        ac,
        rate: f.size / dur,
        audio: !!a,
      };
      video.aDec = !!a && (await withTimeout(a.canDecode()));
      video.canCopy = !!vc && mp4.getSupportedVideoCodecs().includes(vc);
      video.canEnc =
        dec &&
        !!window.VideoEncoder &&
        (await withTimeout(
          Media.canEncodeVideo('avc', {
            width: Math.min(1280, w) & ~1,
            height: Math.min(1280, h) & ~1,
            bitrate: 1.5e6,
          }),
        ));
      if (!video.canCopy && !video.canEnc) {
        throw new UserError(
          phrase(
            'この動画の圧縮方式（{0}）は、このブラウザでは扱えません。普通のmp4に書き出すか、パソコンのChromeでお試しください。',
            vc || phrase('不明'),
          ),
        );
      }
      const I = $('info');
      I.textContent = '';
      for (const [x, t] of [
        ['strong', f.name],
        ['span', clock(dur)],
        ['span', `${w}×${h}`],
        ['span', sizeText(f.size)],
      ]) {
        const e = document.createElement(x);
        e.textContent = t;
        I.append(e);
      }
      $('start').textContent = phrase('分ける');
      $('start').className = 'go v-set';
      $('drop').hidden = true;
      $('strip').hidden = $('set').hidden = false;
      showStep('set');
      let hdr = false;
      try {
        hdr = video.canEnc && (await v.hasHighDynamicRange());
      } catch {}
      showMessage(
        as.length && !a
          ? phrase('音声の形式を読み取れないため、映像だけになります。')
          : a && !video.aDec && ac !== 'aac' && video.canEnc
            ? phrase(
                'この動画の音声（{0}）は圧縮すると消えます。音声が必要なら「そのまま」を選んでください。',
                ac,
              )
            : hdr
              ? phrase(
                  'HDRで撮影された動画です。圧縮すると色が薄く見えることがあります。色を優先するなら「そのまま」を選んでください。',
                )
              : !video.canEnc && video.canCopy
                ? phrase(
                    'このブラウザではこの動画を圧縮できないため、「そのまま」で切り分けます。圧縮したい場合は、iPhoneのSafariかパソコンのChrome・Edgeをお試しください。',
                  )
                : '',
      );
      renderQualities();
      if (back) {
        const q = QUALITIES.find((x) => x.id === back.q);
        if (q) {
          madeCount = back.made;
          resume = { q, L: back.L, at: back.at, step: back.step, r: back.r };
          $('cont').hidden = false;
          $('cont').textContent = RESUME_LABEL;
          showStep(parts.length ? 'done' : 'set');
          $('start').className = 'v-set';
          $('start').textContent = phrase('最初から分ける');
          drawCuts([], back.at - video.t0);
          showMessage(
            joinText([
              phrase('{0}の続きから作れます。', clock(back.at - video.t0)),
              parts.length && phrase('先に、残っている動画を保存してください。'),
            ]),
          );
          updateNote();
        }
      }
      if (dec) drawThumbnails(video).catch(() => {});
    } catch (e) {
      video = null;
      console.error(e);
      showMessage(
        e instanceof UserError
          ? e.message
          : phrase(
              'この動画を読み込めませんでした。ファイルが壊れているか、対応していない形式です。',
            ),
        true,
      );
    }
  }

  async function drawThumbnails(s) {
    const n = innerWidth < 600 ? 5 : 8;
    const T = $('thumbs');
    const L = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      T.append(c);
      L.push(c);
    }
    const k = new Media.CanvasSink(s.v, { height: 200 });
    const ts = L.map((_, i) => s.t0 + (s.dur * (i + 0.5)) / n);
    let i = 0;
    for await (const r of k.canvasesAtTimestamps(ts)) {
      if (video !== s) return;
      const c = L[i++];
      if (r) {
        c.width = r.canvas.width;
        c.height = r.canvas.height;
        c.getContext('2d').drawImage(r.canvas, 0, 0);
      }
    }
  }

  function resetAll() {
    $('film').hidden = false;
    parts = [];
    resume = null;
    $('cont').hidden = true;
    video?.input.dispose?.();
    video = null;
    $('thumbs').textContent = $('cuts').textContent = $('list').textContent = '';
    $('drop').hidden = false;
    for (const i of ['strip', 'set', 'out', 'bar']) $(i).hidden = true;
    showStep('pick');
    showMessage('');
  }

  /* ---------- 切り分ける ---------- */

  // 失敗したら 同じ設定 → ソフトウェア処理 → 一段低い画質 の順に切り替える
  const RETRY_STEPS = [
    ['', 0],
    ['', 0],
    ['prefer-software', 0],
    ['no-preference', 1],
    ['prefer-software', 1],
  ];

  async function makePart(q, s, e, prog) {
    let err;
    let back = 0;
    for (let i = job.step || 0; i < (q.id === 'copy' ? 2 : RETRY_STEPS.length); i++) {
      const [hw, down] = RETRY_STEPS[i];
      let q2 = q;
      if (down) {
        const lower = QUALITIES.filter((x) => x.side && x.side < q.side).sort(
          (a, b) => b.side - a.side,
        )[0];
        if (!lower) break;
        q2 = lower;
      }
      if (i) {
        showMessage(
          joinText([
            phrase('うまく進まなかったため、方法を変えて試しています…'),
            down && phrase('（画質を一段下げます）'),
          ]),
        );
      }
      const t0 = Date.now();
      try {
        const b = await convertPart(q2, s, e, prog, hw);
        await verifyPart(b, e - s, q.id !== 'copy');
        if (i > 1) {
          job.step = i;
          if (down) job.down = q2.name;
        }
        return b;
      } catch (x) {
        err = x;
        try {
          job.conv?.cancel()?.catch?.(() => {});
        } catch {}
        job.conv = null;
        if (job.stop) throw new Stop();
        console.warn('retry', i, x);
        if (x.name === 'NotReadableError' || x.name === 'NotFoundError') {
          throw new UserError(phrase('元の動画を読めなくなりました。動画を選び直してください。'));
        }
        // 画面を離れたせいで止まったときは、画質を下げずに同じ設定でやり直す
        const wasAway = document.hidden || leftAt >= t0 || Date.now() - backAt < 2e4;
        if (wasAway && back++ < 5) {
          if (isMobile) await untilVisible();
          i--;
        }
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    throw err;
  }

  const untilVisible = () =>
    new Promise((r) => {
      if (!document.hidden) return r();
      const f = () => {
        if (!document.hidden || job?.stop) {
          document.removeEventListener('visibilitychange', f);
          r();
        }
      };
      document.addEventListener('visibilitychange', f);
    });

  async function verifyPart(b, len, dec) {
    // できた動画が開けて、長さが足り、映像が実際に出るか確かめる
    const i = openInput(b);
    try {
      const v = await i.getPrimaryVideoTrack();
      if (!v || (await i.computeDuration([v])) - (await v.getFirstTimestamp()) < len * 0.9 - 0.5) {
        throw Error('incomplete part');
      }
      if (dec) {
        const f = await withTimeout(
          new Media.VideoSampleSink(v).getSample((await v.getFirstTimestamp()) + len / 2),
          15000,
          null,
        );
        if (!f) throw Error('undecodable part');
        f.close();
      }
    } finally {
      i.dispose?.();
    }
  }

  async function convertPart(q, s, e, prog, hw) {
    // 1区間をmp4にする
    const out = new Media.Output({
      format: new Media.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new Media.BufferTarget(),
    });

    const copy = q.id === 'copy';
    const t = copy ? null : outputSize(q);
    const fps = video.fps;

    const c = await Media.Conversion.init({
      input: video.input,
      output: out,
      trim: { start: s, end: e },
      showWarnings: false,
      copy: { mode: 'preferred', shiftTolerance: 0.1 },
      video: (x) =>
        x.number !== video.v.number
          ? { discard: true }
          : copy
            ? {}
            : {
                width: t.width,
                height: t.height,
                fit: 'fill',
                codec: 'avc',
                bitrate: t.v,
                forceTranscode: true,
                keyFrameInterval: 2,
                ...(hw ? { hardwareAcceleration: hw } : {}),
                allowTransformationMetadata: false,
                ...(fps > 31 ? { frameRate: 30 } : {}),
              },
      audio: (x) =>
        x.number !== video.aNo
          ? { discard: true }
          : (
                copy
                  ? ['aac', 'mp3'].includes(video.ac) || !video.aDec
                  : video.ac === 'aac' && video.aRate < 2e5
              )
            ? {}
            : {
                codec: 'aac',
                bitrate: copy ? 256e3 : AUDIO_BITRATE,
                numberOfChannels: Math.min(2, x.numberOfChannels || 2),
              },
    });
    if (
      !c.isValid ||
      !c.utilizedTracks.some((x) => x.number === video.v.number && x.type === 'video')
    ) {
      throw new UserError(
        phrase('この動画は選んだ画質で処理できませんでした。別の画質でお試しください。'),
      );
    }
    if (video.a && !c.utilizedTracks.some((x) => x.type === 'audio')) job.noAudio = true;
    job.conv = c;
    if (job.stop) throw new Stop();
    let last = Date.now();
    let seen = last;
    let dog; // 端末が処理を止めていた時間は、固まったとみなさない
    c.onProgress = (x) => {
      last = Date.now();
      prog(x);
    };
    const ex = c.execute();
    ex.catch(() => {});
    try {
      await Promise.race([
        ex,
        new Promise((_, no) => {
          dog = setInterval(() => {
            const n = Date.now();
            if (document.hidden || n - seen > 5000) last = n;
            seen = n;
            if (backAt > last) last = backAt;
            if (n - last > STALL_MS) no(Error('stalled'));
            else if (job?.stop) no(new Stop());
          }, 500);
        }),
      ]);
    } finally {
      clearInterval(dog);
    }
    job.conv = null;
    return new Blob([out.target.buffer], { type: 'video/mp4' });
  }

  // 裏のタブではsetTimeoutが遅くなるため、別の方法でひと息つく
  const yieldToPage = () =>
    new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => {
        c.port1.close();
        r();
      };
      c.port2.postMessage(0);
    });

  async function findCutPoints() {
    // 切れる位置（キーフレーム）と容量を調べる
    const k = [];
    const sink = new Media.EncodedPacketSink(video.v);
    let cum = 0;
    let n = 0;
    for await (const p of sink.packets(undefined, undefined, { metadataOnly: true })) {
      if (p.type === 'key') k.push({ t: p.timestamp, b: cum });
      cum += p.byteLength;
      if (++n % 3000 === 0) {
        if (job.stop) throw new Stop();
        $('now').textContent = phrase('切れる位置を調べています');
        $('bar').value = ((p.timestamp - video.t0) / video.dur) * 0.1;
        await yieldToPage();
      }
    }
    if (!k.length) {
      throw new UserError(phrase('切れる位置が見つかりませんでした。別の画質でお試しください。'));
    }
    k[0].t = video.t0;
    k.push({ t: video.end, b: cum });
    const ar = video.audio
      ? Math.max(0, Math.min(video.file.size - cum, video.dur * 3e5)) / video.dur
      : 0;
    return k.map((x) => ({ t: x.t, b: x.b + (x.t - video.t0) * ar }));
  }

  // 音声をAACにできないブラウザ（Firefoxなど）だけ、変換の部品を追加で読み込む
  let aacReady;
  const loadAacEncoder = () =>
    (aacReady ??= withTimeout(Media.canEncodeAudio('aac')).then(
      (ok) =>
        ok ||
        new Promise((r) => {
          const x = document.createElement('script');
          x.src = 'aac-encoder.js';
          x.onload = () => {
            try {
              MediabunnyAacEncoder.registerAacEncoder();
            } catch (e) {
              console.warn(e);
            }
            r();
          };
          x.onerror = () => r();
          document.head.append(x);
        }),
    ));

  async function measureRates() {
    if (video.fps == null) {
      const st = await video.v.computePacketStats(120);
      video.fps = st.averagePacketRate;
    }
    if (video.a && video.aRate == null) {
      video.aRate = (await video.a.computePacketStats(200)).averageBitrate;
    }
  }

  // from: 途中から続けるときの情報
  async function startJob(from) {
    const q = from?.q || QUALITIES.find((x) => x.id === pickedQuality());
    if (!video || !q) return;
    if (!$('lim').reportValidity()) return;
    const L = from?.L || limitBytes();
    let here = from?.at ?? video.t0;
    job = { step: from?.step };
    parts = [];
    resume = null;
    if (!from) madeCount = 0;
    if (from) urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    $('list').textContent = '';
    $('out').hidden = false;
    $('sum').textContent = '';
    $('set').hidden = false;
    showStep('work');
    showMessage('');
    $('pct').firstChild.data = '0';
    $('now').textContent = phrase('準備しています…');
    for (const i of ['start', 'other', 'cont']) $(i).hidden = true;
    $('stop').hidden = false;
    $('bar').hidden = false;
    $('bar').value = 0;
    document.querySelectorAll('#set input').forEach((e) => (e.disabled = true));
    updateButtons();
    drawCuts([], here - video.t0);
    await store.open();
    await keepScreenOn();
    await loadAacEncoder();
    let thaw;
    try {
      navigator.locks?.request('cut-job', () => new Promise((r) => (thaw = r))).catch(() => {});
    } catch {} // ロックを持つタブは、省エネで凍らされにくい
    announceStart();
    const base =
      video.file.name
        .replace(/\.[^.]*$/, '')
        .replace(/[\\/:*?"<>|\s]+/g, '_')
        .slice(0, 80) || 'video';
    const began = Date.now();
    const at0 = (here - video.t0) / video.dur;

    const add = async (blob, s, e) => {
      const p = {
        blob,
        s: s - video.t0,
        e: e - video.t0,
        name: `${base}_${String(++madeCount).padStart(3, '0')}.mp4`,
        next:
          video.end - e > 0.05
            ? {
                name: video.file.name,
                size: video.file.size,
                t0: video.t0,
                at: e,
                q: q.id,
                L,
                step: job.step,
                made: madeCount,
              }
            : null,
      };
      await store.put(p);
      parts.push(p);
      addRow(p);
      drawCuts(parts, p.e);
      here = e;
      if (
        video.end - e > 0.05 &&
        parts.reduce((a, x) => a + (x.disk ? 0 : x.blob.size), 0) > MEMORY_MAX
      ) {
        throw new Full();
      }
    };
    let shown = 0;
    const prog = (s, e) => (x) => {
      const now = Date.now();
      if (now - shown < 200) return;
      shown = now;
      const at = (s - video.t0 + (e - s) * x) / video.dur;
      const did = at - at0;
      $('bar').value = at;
      const el = (Date.now() - began) / 1e3;
      $('pct').firstChild.data = Math.floor(at * 100);
      document.title = phrase('{0}%｜{1}', Math.floor(at * 100), TOOL_NAME);
      const rest =
        did > 0.03 && el > 8 ? phrase('（残り 約{0}）', lengthText((el * (1 - at)) / did)) : '';
      $('now').textContent = phrase('{0}本目を作っています', madeCount + 1) + rest;
    };
    try {
      if (q.id === 'copy') {
        const k = (video.keys ??= await findCutPoints());
        const N = k.length - 1;
        let i = Math.max(
          0,
          k.findIndex((x) => x.t >= here - 1e-6),
        );
        while (i < N) {
          const rem = k[N].b - k[i].b;
          const n = Math.max(1, Math.ceil(rem / (L * MARGIN)));
          const aim = rem / n;
          let j = i + 1;
          while (
            j < N &&
            k[j + 1].b - k[i].b <= L * MARGIN &&
            (n === 1 || Math.abs(k[j + 1].b - k[i].b - aim) <= Math.abs(k[j].b - k[i].b - aim))
          ) {
            j++;
          }
          for (;;) {
            const b = await makePart(q, k[i].t, k[j].t, prog(k[i].t, k[j].t));
            if (b.size <= L) {
              await add(b, k[i].t, k[j].t);
              break;
            }
            if (j === i + 1) {
              // これ以上短く切れない場面は、そこだけ圧縮する
              let c = null;
              if (video.canEnc) {
                await measureRates();
                for (const x of ['high', 'mid', 'low']) {
                  c = await makePart(
                    QUALITIES.find((y) => y.id === x),
                    k[i].t,
                    k[j].t,
                    prog(k[i].t, k[j].t),
                  );
                  if (c.size <= L) break;
                  c = null;
                }
              }
              if (!c) {
                throw Object.assign(
                  new UserError(
                    phrase(
                      '切れ目が少ない動画のため、{0}MB以下では切れない場面があります。上限を上げてください。',
                      Math.round(L / MB),
                    ),
                  ),
                  { hard: 1 },
                );
              }
              job.mix = 1;
              await add(c, k[i].t, k[j].t);
              break;
            }
            j = Math.max(i + 1, Math.min(j - 1, i + Math.floor((((j - i) * L) / b.size) * 0.95)));
          }
          i = j;
        }
      } else {
        await measureRates();
        let pos = here;
        let r = from?.r || bytesPerSecond(q);
        while (video.end - pos > 0.05) {
          const from = Math.max(video.t0, pos - ($('ov').checked ? 2 : 0));
          const rem = video.end - pos;
          const room = Math.max(1, (L * MARGIN) / r - (pos - from));
          const n = Math.max(1, Math.ceil(rem / room));
          const e = n === 1 ? video.end : pos + rem / n;
          const b = await makePart(q, from, e, prog(pos, e));
          if (b.size > L) {
            if (e - pos < 1) {
              throw new UserError(
                phrase('指定した容量に収まりませんでした。上限を上げてください。'),
              );
            }
            r = Math.max(r * 1.1, (b.size / (e - from)) * 1.06);
            continue;
          }
          r = Math.max(r, (b.size / (e - from)) * 1.02);
          await add(b, from, e);
          pos = e;
        }
      }
      $('bar').value = 1;
      showMessage(
        joinText([
          job.noAudio && phrase('音声は変換できなかったため、映像だけになっています。'),
          job.mix && phrase('短く切れない場面だけ圧縮しました。'),
          job.down && phrase('途中で処理が続かなかったため、一部は「{0}」で作りました。', job.down),
        ]),
        job.noAudio,
      );
    } catch (e) {
      const st = e instanceof Stop || job.stop;
      const full = e instanceof Full;
      if (!st && !full) console.error(e);
      const alt = !st && !full && q.id !== 'copy' && video.canCopy;
      if (!st && video.end - here > 0.05 && !e.hard && (full || parts.length || alt)) {
        resume = {
          q: alt ? QUALITIES.find((x) => x.id === 'copy') : q,
          L,
          at: here,
          step: alt ? 0 : job.step,
          alt,
        };
      }
      if (full) {
        showMessage(
          phrase(
            'メモリを空けるため、{0}の所で一時停止しました。下の動画を保存してから「続きを作る」を押してください（下の一覧は空になります）。',
            clock(here - video.t0),
          ),
        );
      } else if (st) {
        showMessage(
          joinText([phrase('中止しました。'), parts.length && phrase('できた分は保存できます。')]),
        );
      } else {
        let reason = phrase(
          '処理の途中で止まりました。メモリ不足の可能性があります。続けて止まる場合は、軽めの画質にするか、パソコンでお試しください。',
        );
        if (e instanceof UserError) reason = e.message;
        else if (alt) reason = phrase('この端末では、選んだ画質での圧縮がうまくいきませんでした。');
        let next = '';
        if (resume?.alt) {
          next = phrase('「画質そのままで続ける」を押すと、圧縮せずに切り分けます。');
        } else if (resume) next = phrase('保存後に「続きを作る」を押すと、続きから再開します。');
        showMessage(
          joinText([
            reason,
            parts.length && phrase('ここまでの分は、先に保存してください。'),
            next,
            phrase('それでも進まないときは、下の「うまくいかないときは」をご覧ください。'),
          ]),
          true,
        );
      }
    }
    try {
      wakeLock?.release();
    } catch {}
    wakeLock = null;
    thaw?.();
    const stopped = job.stop;
    job = null;
    $('stop').hidden = true;
    $('start').hidden = $('other').hidden = false;
    $('cont').hidden = !resume;
    $('cont').textContent = resume?.alt ? phrase('画質そのままで続ける') : RESUME_LABEL;
    previous = null;
    if (readyZip) {
      readyZip = null;
      $('zip').textContent = phrase('まとめて保存（ZIP）');
    }
    $('start').className = resume ? 'v-set' : 'go v-set';
    $('start').textContent = resume ? phrase('最初から分ける') : phrase('分ける');
    $('cont').className = resume?.alt ? 'go' : '';
    showStep(parts.length ? 'done' : 'set');
    document.querySelectorAll('#set input').forEach((e) => (e.disabled = false));
    QUALITIES.forEach(
      (x) => ($(`q-${x.id}`).disabled = x.id === 'copy' ? !video.canCopy : !video.canEnc),
    );
    $('bar').hidden = true;
    if (parts.length) {
      $('sum').textContent = resume
        ? phrase('{0}本まで分けました', parts.length)
        : phrase('{0}本に分けました', parts.length);
    } else $('out').hidden = true;
    updateNote();
    if (!stopped) announceEnd();
    else document.title = PAGE_TITLE;
  }

  function addRow(p) {
    const l = document.createElement('li');
    l.innerHTML = '<em></em><div><span></span><b></b></div><button></button>';
    l.querySelector('em').textContent = +p.name.match(/_(\d+)\.mp4$/)[1];
    l.querySelector('b').textContent = p.name;
    l.querySelector('span').textContent = phrase(
      '{0} 〜 {1}　{2}',
      clock(p.s),
      clock(p.e),
      sizeText(p.blob.size),
    );
    const b = l.querySelector('button');
    b.textContent = phrase('保存');
    b.disabled = !canSave();
    b.setAttribute('aria-label', phrase('{0}を保存', p.name));
    b.onclick = () => saveFile(p.blob, p.name, b);
    p.b = b;
    $('list').append(l);
  }

  /* ---------- 保存する ---------- */

  async function shareFiles(list) {
    // iPhone・iPadは共有シートから保存する。使えない・失敗なら通常の保存へ
    if (inFrame || !isIOS || !navigator.canShare) return null;
    const files = list.map(
      (p) =>
        new File([p.blob], p.name, {
          type: p.name.endsWith('.zip') ? 'application/zip' : 'video/mp4',
        }),
    );
    if (!navigator.canShare({ files })) return null;
    try {
      await navigator.share({ files });
      return true;
    } catch (e) {
      return e.name === 'AbortError' ? false : e.name === 'NotAllowedError' ? 'again' : null;
    }
  }

  async function saveFile(blob, name, b) {
    try {
      const sh = await shareFiles([{ blob, name }]);
      if (sh === 'again') {
        showMessage(phrase('準備ができました。もう一度ボタンを押すと、保存画面が開きます。'));
        return false;
      }
      if (sh !== null) {
        if (sh && b) markSaved(b);
        return sh;
      }
      if (inFrame) {
        if (!saver) return false;
        await saver.save({ filename: name, data: blob });
      } else {
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = u;
        a.download = name;
        document.body.append(a);
        a.click();
        a.remove();
        urls.push(u);
        setTimeout(() => URL.revokeObjectURL(u), 12e4);
      }
      if (b) markSaved(b);
      return true;
    } catch (e) {
      if (e?.code !== 'declined') {
        showMessage(
          e?.code === 'rate_limited'
            ? phrase('保存の確認が続いたため、少し待ってからもう一度押してください。')
            : e?.code === 'too_large'
              ? phrase(
                  'ファイルが大きすぎてこのアプリでは保存できません。mp4を1本ずつ保存してください。',
                )
              : phrase('この画面では保存できませんでした。ブラウザで開き直してお試しください。'),
          true,
        );
      }
      return false;
    }
  }

  const CRC_TABLE = new Uint32Array(256).map((_, n) => {
    for (let k = 8; k--;) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
    return n;
  });

  async function crc32(b) {
    let c = ~0;
    for (let o = 0; o < b.size; o += 4194304) {
      const u = new Uint8Array(await b.slice(o, o + 4194304).arrayBuffer());
      for (let i = 0; i < u.length; i++) c = CRC_TABLE[(c ^ u[i]) & 255] ^ (c >>> 8);
    }
    return ~c >>> 0;
  }

  async function makeZip() {
    // 無圧縮ZIP
    const out = [];
    const cd = [];
    const d = new Date();
    const t = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let off = 0;
    let cl = 0;
    for (const [i, p] of parts.entries()) {
      showMessage(phrase('ZIPを作っています…（{0}/{1}）', i + 1, parts.length));
      const nm = new TextEncoder().encode(p.name);
      const c = await crc32(p.blob);
      const z = p.blob.size;

      const h = (sig, cen) => {
        const u = new Uint8Array((cen ? 46 : 30) + nm.length);
        const v = new DataView(u.buffer);
        let o = 0;
        const w2 = (x) => {
          v.setUint16(o, x, true);
          o += 2;
        };

        const w4 = (x) => {
          v.setUint32(o, x, true);
          o += 4;
        };
        w4(sig);
        if (cen) w2(20);
        w2(20);
        w2(2048);
        w2(0);
        w2(t);
        w2(dt);
        w4(c);
        w4(z);
        w4(z);
        w2(nm.length);
        w2(0);
        if (cen) {
          w2(0);
          w2(0);
          w2(0);
          w4(0);
          w4(off);
        }
        u.set(nm, o);
        return u;
      };

      const L = h(0x04034b50);
      const C = h(0x02014b50, 1);
      out.push(L, p.blob);
      cd.push(C);
      cl += C.length;
      off += L.length + z;
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, parts.length, true);
    e.setUint16(10, parts.length, true);
    e.setUint32(12, cl, true);
    e.setUint32(16, off, true);
    return new Blob([...out, ...cd, e.buffer], { type: 'application/zip' });
  }

  /* ---------- ボタンを押したとき ---------- */

  // iOSでは video/* だと選択時に写真アプリ側で変換が入り、長い動画で何分も待たされて画質も落ちるため、元の形式を明示する
  if (isIOS) {
    $('file').accept = 'video/quicktime,video/mp4,video/hevc,video/x-m4v,.mov,.mp4,.m4v,.hevc';
  }
  $('file').onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    loadVideo(f);
  };
  $('other').onclick = $('again').onclick = () => $('file').click();
  $('start').onclick = () => startJob();
  $('cont').onclick = () => startJob(resume);
  $('stop').onclick = () => {
    if (job) {
      job.stop = true;
      job.conv?.cancel();
    }
  };

  $('qs').onchange = () => {
    if (video) {
      if (!resume) drawCuts([], 0);
      renderEstimate();
    }
  };

  $('redo').onclick = () => {
    resume = null;
    $('cont').hidden = true;
    $('start').className = 'go v-set';
    $('start').textContent = phrase('分ける');
    showStep('set');
    renderQualities();
    showMessage(
      parts.some((p) => !p.saved)
        ? phrase('まだ保存していない動画があります。分け直すと消えます。')
        : '',
    );
  };

  $('lim').oninput = () => {
    if (video) renderQualities();
  };

  $('all').onclick = async () => {
    // 保存していない分だけを保存する。iPhoneは一度に渡せる量に限りがあるので、小分けにする
    $('all').disabled = true;
    let list = parts.filter((p) => !p.saved);
    if (!list.length) list = [...parts];
    if (isIOS && !inFrame && navigator.canShare) {
      const set = [];
      let z = 0;
      for (const p of list) {
        if (set.length && z + p.blob.size > 3e8) break;
        set.push(p);
        z += p.blob.size;
      }
      const sh = await shareFiles(set);
      if (sh === 'again') {
        showMessage(phrase('準備ができました。もう一度ボタンを押すと、保存画面が開きます。'));
        updateButtons();
        return;
      }
      if (sh !== null) {
        if (sh) {
          set.forEach((p) => markSaved(p.b));
          const n = parts.filter((p) => !p.saved).length;
          showMessage(
            n
              ? phrase('あと{0}本あります。もう一度ボタンを押すと、続きを保存できます。', n)
              : phrase('すべて保存しました。'),
          );
        }
        updateButtons();
        return;
      }
    }
    for (const p of list) {
      if (!(await saveFile(p.blob, p.name, p.b))) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    updateButtons();
  };

  $('zip').onclick = async () => {
    const nm = `${
      parts[0].name.replace(/\.mp4$/, '') +
      (parts.length > 1 ? `-${parts.at(-1).name.match(/_(\d+)\.mp4$/)[1]}` : '')
    }.zip`;
    if (readyZip) {
      if (await saveFile(readyZip, nm)) {
        parts.forEach((p) => markSaved(p.b));
        readyZip = null;
        $('zip').textContent = phrase('まとめて保存（ZIP）');
      }
      return;
    } // iPhoneは作成に時間がかかると保存画面を開けないので、2回目のタップで開く
    $('zip').disabled = true;
    try {
      const b = await makeZip();
      showMessage(phrase('ZIPができました（{0}）。', sizeText(b.size)));
      if (isIOS && !inFrame && navigator.canShare) {
        readyZip = b;
        $('zip').textContent = phrase('できたZIPを保存');
      } else if (await saveFile(b, nm)) parts.forEach((p) => markSaved(p.b));
    } catch (e) {
      console.error(e);
      showMessage(phrase('ZIPを作れませんでした。mp4を1本ずつ保存してください。'), true);
    }
    updateButtons();
  };

  $('del').onclick = () => {
    parts = [];
    previous = null;
    readyZip = null;
    $('zip').textContent = phrase('まとめて保存（ZIP）');
    store.wipe();
    resetAll();
    showMessage(phrase('作った動画を消しました。'));
    updateNote();
  };
  /* ---------- 画面を離れたとき・終わったときの通知 ---------- */

  let wakeLock = null;

  async function keepScreenOn() {
    try {
      const pp = document.permissionsPolicy || document.featurePolicy;
      if (pp?.allowsFeature?.('screen-wake-lock') !== false) {
        wakeLock = await navigator.wakeLock?.request('screen');
      }
    } catch {}
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      leftAt = Date.now();
      return;
    }
    backAt = Date.now();
    if (!job) document.title = PAGE_TITLE;
    if (job) {
      $('now').textContent = phrase('続きから始めています…');
      keepScreenOn();
    }
  });

  // 終わったら知らせる（iPhoneは画面を離れると処理ごと止まるため、出さない）
  const TOOL_NAME = phrase('動画の切り分け');
  const PAGE_TITLE = document.title;
  const CAN_NOTIFY = !isIOS && !inFrame && isSecureContext && 'Notification' in window;
  let bellOn = false;
  try {
    bellOn =
      CAN_NOTIFY &&
      Notification.permission === 'granted' &&
      localStorage.getItem('cut-bell') === '1';
  } catch {}
  $('keep1').textContent = isMobile
    ? phrase('終わるまで、この画面を開いたままにしてください')
    : phrase('別のタブを見ていても、進みます');

  $('keep2').textContent = isIOS
    ? phrase('離れると止まりますが、戻れば続きから始めます。')
    : isMobile
      ? phrase('ほかの画面に移ると、止まることがあります。')
      : phrase('このタブは閉じないでください。');

  function updateBell(t) {
    $('bell').hidden = !CAN_NOTIFY || Notification.permission === 'denied';
    $('bell').textContent = bellOn
      ? phrase('✓ 終わったら知らせます')
      : phrase('終わったら知らせる');
    $('bell').setAttribute('aria-pressed', bellOn);
    $('belln').textContent = t || '';
  }

  async function getServiceWorker() {
    try {
      if (!/^https?:$/.test(location.protocol) || !navigator.serviceWorker) return null;
      await navigator.serviceWorker.register('sw.js');
      return await withTimeout(navigator.serviceWorker.ready, 5000, null);
    } catch {
      return null;
    }
  }

  $('bell').onclick = async () => {
    if (bellOn) {
      bellOn = false;
      try {
        localStorage.removeItem('cut-bell');
      } catch {}
      return updateBell(phrase('お知らせをやめました。'));
    }
    let p = Notification.permission;
    if (p === 'default') {
      try {
        p = await Notification.requestPermission();
      } catch {
        p = 'denied';
      }
    }
    if (p !== 'granted') {
      return updateBell(
        p === 'denied'
          ? phrase('通知は、ブラウザの設定で止められています。切り分けは、このまま続きます。')
          : phrase('通知は、まだ許可されていません。'),
      );
    }
    const r = await getServiceWorker();
    if (isMobile && !r) {
      return updateBell(
        phrase('この端末では、通知を出せませんでした。切り分けは、このまま続きます。'),
      );
    }
    bellOn = true;
    try {
      localStorage.setItem('cut-bell', '1');
    } catch {}
    updateBell();
  };

  function announceStart() {
    document.title = phrase('0%｜{0}', TOOL_NAME);
    updateBell();
  }

  async function announceEnd() {
    const ok = !resume && parts.length > 0;
    const t = ok
      ? phrase('{0}本に分けました', parts.length)
      : parts.length
        ? phrase('{0}本できた所で止まりました', parts.length)
        : phrase('切り分けが止まりました');

    const b = ok
      ? phrase('画面に戻って、保存してください。')
      : phrase('画面に戻って、確かめてください。');
    const off = document.hidden || !document.hasFocus();
    document.title = document.hidden ? (ok ? '✓ ' : '! ') + t : PAGE_TITLE;
    if (!bellOn || !off) return;
    try {
      const r = await getServiceWorker();
      if (r) await r.showNotification(t, { body: b, tag: 'cut', lang: 'ja' });
      else {
        const n = new Notification(t, { body: b, tag: 'cut', lang: 'ja' });
        n.onclick = () => {
          focus();
          n.close();
        };
      }
    } catch {
      console.info('通知を出せませんでした');
    }
  }

  /* ---------- 最初の画面の動く絵 ---------- */

  // 最初の画面の動き：全部読み込んでから、見えているときに1回だけ動かす
  const FILM_LAST = 'film-last.webp';
  let filmBlob = null;
  let filmUrl = '';
  let filmRun = 0;
  let filmTimer = 0;

  function filmFile() {
    const theme = document.documentElement.dataset.theme;
    const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
    return dark ? 'film-dark.webp' : 'film-light.webp';
  }

  async function playFilm() {
    const image = $('fv');
    const run = ++filmRun;
    clearTimeout(filmTimer);
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) {
      image.src = FILM_LAST;
      return;
    }
    if (document.hidden || document.body.dataset.v !== 'pick') return;
    try {
      let url = filmFile();
      try {
        filmBlob ??= await (await fetch(url)).blob();
        url = URL.createObjectURL(filmBlob); // 毎回ちがう名前にすると、最初から動く
      } catch {} // ファイルを直接開いたときは、そのまま読む
      await new Promise((ok, no) => {
        const loader = new Image();
        loader.onload = ok;
        loader.onerror = no;
        loader.src = url;
      });
      if (run !== filmRun) return;
      image.src = url;
      if (filmUrl) URL.revokeObjectURL(filmUrl);
      filmUrl = url;
      new Image().src = FILM_LAST;
      filmTimer = setTimeout(() => {
        if (run === filmRun) image.src = FILM_LAST;
      }, 4600);
    } catch {
      if (run === filmRun) image.src = FILM_LAST;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', playFilm);
  else playFilm();
  document.addEventListener('visibilitychange', () => {
    if (
      !document.hidden &&
      document.body.dataset.v === 'pick' &&
      (!leftAt || Date.now() - leftAt > 3e4 || !filmUrl)
    ) {
      playFilm();
    }
  });

  addEventListener('pageshow', (e) => {
    if (e.persisted) playFilm();
  });

  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('cmd').textContent);
      $('copy').textContent = phrase('コピーしました');
    } catch {
      getSelection().selectAllChildren($('cmd'));
      $('copy').textContent = phrase('選択しました。コピーしてください');
    }
  };
  showStep('pick');
  store.restore();
  updateNote();
  const dropArea = $('film');
  for (const t of ['dragenter', 'dragover']) {
    addEventListener(t, (e) => {
      e.preventDefault();
      dropArea.classList.add('over');
    });
  }
  for (const t of ['dragleave', 'drop']) {
    addEventListener(t, (e) => {
      e.preventDefault();
      dropArea.classList.remove('over');
    });
  }
  addEventListener('drop', (e) => loadVideo(e.dataTransfer?.files[0]));
  addEventListener('beforeunload', (e) => {
    if (job) e.preventDefault();
  });
})();
