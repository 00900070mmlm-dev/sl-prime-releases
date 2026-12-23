// 수업 도구 화면(app/class-tools-panel.html) — 셸은 lib/class-tools.js. 2026-12-21 사장님.
// 도구 하나가 창 하나다. 주소 끝(#hub·#fan·#timer·#curtain)이 이 창이 맡은 도구이고, 창끼리는 셸을 거쳐 말한다(shell.send → onMsg). 자리·크기·모니터 옮기기는 전부 셸이 한다.
// 앱 본체와 따로 도는 작은 페이지라 React 를 쓰지 않는다. 다른 파일과 이름이 섞이지 않게 통째로 함수 안에 둔다.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 브라우저로 이 파일만 열어도(시험·미리보기) 돌게, 셸이 없으면 아무 일 안 하는 것을 쓴다
  const shell = window.ctShell || { canInvert: false, size() {}, drag() {}, show() {}, fan() {}, pass() {}, send() {}, type() {}, invert: () => Promise.resolve(false), onMsg() {}, onKey() {} };
  const part = location.hash.slice(1) || 'hub', root = $('#' + part);
  document.documentElement.dataset.part = part;
  const scaleOf = () => clamp(Math.min(screen.width / 1920, screen.height / 1080), .6, 2.5);

  // ── 크기 ── 원래 크기를 재어 셸에 알리고, 셸이 정한 창 크기에 맞춰 곱한다
  let nw = 0, nh = 0;
  const fit = () => { if (part === 'curtain') root.style.setProperty('--k', scaleOf()); else if (nw && window.ctShell) root.style.transform = 'scale(' + Math.min(innerWidth / nw, innerHeight / nh) + ')'; };
  function measure() {
    const w = root.offsetWidth, h = root.offsetHeight; if (!w || (w === nw && h === nh)) return;
    nw = w; nh = h; fit(); shell.size({ w, h });
  }
  addEventListener('resize', fit); fit();
  if (part === 'hub' || part === 'timer') { document.fonts.ready.then(() => { measure(); new ResizeObserver(measure).observe(root); }); }

  // ── 끌기 ── 단추 위에서 시작해도 된다. 5px 넘게 움직이면 끈 것, 아니면 누른 것
  let dragged = false, busy = false;
  function drag(kind, tap) {
    root.addEventListener('pointerdown', (e) => {
      if (e.button || busy) return;
      busy = true; dragged = false;
      const el = e.target, touch = e.pointerType !== 'mouse', x0 = e.screenX, y0 = e.screenY;
      shell.drag({ t: 'down', k: kind(el), x: e.clientX, y: e.clientY });
      const mv = (ev) => {
        if (ev.pointerId !== e.pointerId || (!dragged && Math.hypot(ev.screenX - x0, ev.screenY - y0) < 5)) return;
        if (!dragged) { dragged = true; try { root.setPointerCapture(e.pointerId); } catch (x) { /* 이미 뗐다 */ } }   // 창 밖으로 나가도 따라오게. 처음부터 붙잡으면 단추가 안 눌린다
        shell.drag({ t: 'move', touch, x: ev.screenX, y: ev.screenY });
      };
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        if (ev.type === 'pointerup') mv(ev);   // 느린 PC 는 마지막 움직임을 건너뛴다(윈도우 11 실측) — 뗀 자리로 맞춘다
        ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => removeEventListener(n, i ? up : mv));
        shell.drag({ t: 'up' }); busy = false;
        if (dragged) setTimeout(() => { dragged = false; }, 0); else if (tap && ev.type === 'pointerup') tap(el);
      };
      ['pointermove', 'pointerup', 'pointercancel'].forEach((n, i) => addEventListener(n, i ? up : mv));
    });
  }
  addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); } }, true);   // 끌고 난 자리의 단추가 눌리지 않게
  const moveOrSize = (el) => (el.closest('.corner') ? 'size' : 'move');

  if (part === 'curtain') return drag((el) => { const g = el.closest('.edge'); return g ? g.classList[1] : 'move'; });
  if (part === 'timer') return timerWindow();
  if (part === 'fan') return fanWindow();
  hubWindow();

  // ── 타이머 ─────────────────────────────────────────────
  function timerWindow() {
    const timer = root;
    let total = 180, remain = 180, until = 0, run = 'set', told = '타이머', ac = null;   // run: set · go · hold · end
    const two = (n) => String(n).padStart(2, '0'), mmss = (s) => two(Math.floor(s / 60)) + ':' + two(s % 60);
    const mi = $('#mi'), se = $('#se'); let edit = null, buf = '';
    function beep() {
      try {
        ac = ac || new AudioContext(); ac.resume();
        [0, .35, .7].forEach((d) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + d; o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .28); o.start(t); o.stop(t + .3); });
      } catch (e) { /* 소리를 못 내도 화면은 빨갛게 바뀐다 */ }
    }
    function fill() { mi.textContent = edit === mi && buf ? buf : two(Math.floor(total / 60)); se.textContent = edit === se && buf ? buf : two(total % 60); [mi, se].forEach((x) => x.classList.toggle('on', x === edit)); }
    function drawTimer() {
      const s = Math.ceil(remain), set = run === 'set';
      $('#num').textContent = mmss(s); $('#num').classList.toggle('off', set); $('#edit').classList.toggle('off', !set);
      if (set) { fill(); $('#go').disabled = total < 1; }
      $('#left').style.transform = 'scaleX(' + (total ? remain / total : 0) + ')';
      timer.classList.toggle('last', !set && run !== 'end' && s <= 10); timer.classList.toggle('end', run === 'end');
      $('#r-set').classList.toggle('off', !set); $('#r-run').classList.toggle('off', set); $('#hold').classList.toggle('off', run === 'end'); $('#hold').textContent = run === 'hold' ? '계속' : '멈춤';
      const label = set ? '타이머' : mmss(s); if (label !== told) shell.send('fan', { t: 'time', text: told = label });
    }
    setInterval(() => {
      if (run !== 'go') return;
      remain = Math.max(0, (until - performance.now()) / 1000);
      if (remain <= 0) { run = 'end'; timer.classList.remove('quiet'); beep(); drawTimer(); shell.show('timer', true); } else drawTimer();
    }, 100);
    const setTotal = (s) => { if (edit) type(null); total = remain = clamp(s, 0, 5999); run = 'set'; timer.classList.remove('quiet'); drawTimer(); };
    const go = () => { if (edit) type(null); run = 'go'; until = performance.now() + remain * 1000; timer.classList.add('quiet'); drawTimer(); };
    /* 분·초 직접 입력 — 이 창은 키보드를 갖지 않는다. 칸을 누르면 셸이 숫자 키만 잠깐 받아 넘겨준다(그동안 뒤 프로그램은 숫자를 못 받는다).
       분 두 자리를 치면 초로 넘어가고, 끝나면 두 자리로 맞춘다(90초 → 1분 30초). 8초 동안 안 치면 저절로 끝난다 */
    let idle = 0;
    function type(el) {
      clearTimeout(idle);
      if (!!el !== !!edit) shell.type(!!el);
      edit = el; buf = '';
      if (el) idle = setTimeout(() => type(null), 8000);
      if (run === 'set') drawTimer();
    }
    function key(c) {
      if (!edit) return;
      clearTimeout(idle); idle = setTimeout(() => type(null), 8000);
      if (c === 'Escape') return type(null);
      if (c === 'Tab') return type(edit === mi ? se : mi);
      if (c === 'Enter') { const ok = total > 0; type(null); if (ok) go(); return; }
      buf = c === 'Backspace' ? buf.slice(0, -1) : (buf.length > 1 ? '' : buf) + c;
      const m = edit === mi ? +buf : Math.floor(total / 60), s = edit === se ? +buf : total % 60;
      total = remain = clamp(m * 60 + s, 0, 5999);
      if (edit === se && s > 59) return type(null);
      if (edit === mi && buf.length === 2) return type(se);
      drawTimer();
    }
    shell.onKey(key);
    addEventListener('keydown', (e) => { if (edit && /^([0-9]|Enter|Backspace|Escape|Tab)$/.test(e.key)) { e.preventDefault(); key(e.key); } });   // 브라우저로 열어 볼 때
    $$('#timer [data-m]').forEach((b) => { b.onclick = () => setTotal(b.dataset.m * 60); });
    $$('#timer [data-add]').forEach((b) => { b.onclick = () => { const n = total + b.dataset.add * 60; if (n > 0) setTotal(n); }; });
    $('#go').onclick = go;
    $('#hold').onclick = () => { if (run === 'go') { run = 'hold'; drawTimer(); } else go(); };
    $('#again').onclick = () => { setTotal(total); };
    drag(moveOrSize, (el) => {
      if (el.closest('.b, .corner')) return;
      if (el.closest('.f')) return type(el.closest('.f'));
      if (edit) type(null); else if (run !== 'set') timer.classList.toggle('quiet');
    });
    shell.onMsg((m) => { if (m.t === 'blur' && edit) type(null); });
    drawTimer();
  }

  // ── 로고 동그라미 ──────────────────────────────────────
  function hubWindow() {
    const b = root.querySelector('button'); let open = false;
    drag(() => 'move');
    b.onclick = () => shell.fan(!open);
    shell.onMsg((m) => { if (m.t !== 'open') return; open = m.on; root.classList.toggle('open', open); b.setAttribute('aria-label', open ? '수업 도구 접기' : '수업 도구 펼치기'); });
  }

  // ── 펼친 도구 ──────────────────────────────────────────
  function fanWindow() {
    const ts = $$('.t'), inv = $('[data-t=inv]'), set = (el, o) => Object.keys(o).forEach((k) => el.style.setProperty('--' + k, o[k]));
    let on = false, invBusy = false;
    ts.forEach((b, i) => set(b, { i, x: 0, y: 0 })); set(root, { fx: 0, fy: 0, s: 1 });
    shell.onMsg((m) => {
      if (m.t === 'time') $('#t-label').textContent = m.text;
      if (m.t === 'shown') ts.forEach((b) => { if (b.dataset.t === m.part) b.setAttribute('aria-pressed', m.on); });
      if (m.t !== 'fan') return;
      if (!m.on) { on = false; pass(true); root.classList.remove('still'); root.classList.add('in'); return; }
      root.classList.add('still');   // 자리는 바로 옮기고(동그라미를 끌 때 뒤처지지 않게) 펼치는 것만 움직인다
      set(root, { fx: m.from.x, fy: m.from.y, s: m.s }); m.at.forEach((p, i) => set(ts[i], p));
      if (on) return;
      on = true; requestAnimationFrame(() => requestAnimationFrame(() => { if (on) root.classList.remove('still', 'in'); }));
    });
    // 맥 — 마우스가 도구 위에 있을 때만 받는다(빈 곳의 클릭은 뒤로). 윈도우는 셸이 창을 도구 모양으로 오려 둔다
    let passing = true;
    const pass = (v) => { if (v !== passing) { passing = v; shell.pass(v); } };
    addEventListener('mousemove', (e) => pass(!on || !e.target.closest('.t')));
    ts.forEach((b) => { b.onclick = async () => {
      if (!on) return;
      const want = b.getAttribute('aria-pressed') !== 'true'; shell.send('timer', { t: 'blur' });
      if (b !== inv) return shell.show(b.dataset.t, want);
      if (invBusy) return; invBusy = true;
      const ok = shell.canInvert && await shell.invert(want), lb = b.querySelector('span'); invBusy = false;
      if (ok) b.setAttribute('aria-pressed', want);
      else { b.setAttribute('aria-pressed', false); lb.textContent = '안 됨'; setTimeout(() => { lb.textContent = '색반전'; }, 2000); }
    }; });
  }
})();
