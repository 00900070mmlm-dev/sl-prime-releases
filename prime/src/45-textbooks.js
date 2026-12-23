// ============================================================
// 교재 제작 (2026-12-18 사장님 — "통째로 바꿔야해"). 개발자만 — 권한 키 'textbooks'. 관리자는 예전 화면('textbook')을 그대로 쓴다
//
// 지점 → 과목 → 카테고리 → 책장(만든 교재) → 차수(1차·2차 …) → 학교·학년마다 한 권.
//   한 화면에 하나씩 크게 고르고 버튼은 숨기지 않는다(사장님 2026-12-18 — "따로 교육도 필요 없는 UI". 한 화면에 합친 것·버튼을 숨긴 것 둘 다 퇴짜). 고르는 칸은 화면 가운데에 크게, 안에는 거기서 최근에 만든 교재 표지를 보여 준다.
// 새 교재: 학교·학년(여러 개 · 내신대비만) → 종류 → 범위(손필기·워크북 · 권마다 따로) → 표지.
//   · 교재 = { id, branch, subject, cat, type, cover:{no, v}, by, at, rounds:[{ n:1, vols:[{ who:'원당고 2', scope:[지문 키] }] }] }.
//     책장에는 교재 하나가 한 장이고, 눌러 들어가면 '1차 - 교과서 · 모의고사' 처럼 차수가, 그 안에 학교·학년별 권이 나온다. 차수도 학교·학년도 거기서 더 넣는다.
//   · 카테고리: 학기 하나의 중간·기말 대비 + 특강교재 + 기타교재. 다음 학기는 그 학기가 다가오면 저절로 생긴다(tbTerms).
//   · 표지: design/covers 의 시안 63종(색 4개씩). 표지 글자는 그 권의 학교·학년·과목·종류로 바꿔 그린다(tbText).
//     표지마다 짧은 클래스 이름(.k · .w …)을 써서 앱 화면과 부딪히므로 섀도 DOM 안에 그린다.
//   · 손필기·워크북 종이는 새로 그리지 않는다 — 04-studio.js 의 App 을 book 으로 불러 지금 조판 그대로 쓴다(TbPaper).
// ============================================================

const TB_BRANCHES = { 원당본점: ['원당고', '아라고', '원당중', '아라중'], 이음점: ['이음중', '이음고'] };
const TB_SUBJECTS = ['영어', '수학', '국어', '과학'];
const TB_TYPES = ['손필기', '워크북', '변형문제', '파이널노트', '분석서'];
const TB_READY = ['손필기', '워크북'];                     // 범위·내지·PDF 까지 되는 종류(영어만)
const tbReady = (type, subject) => subject === '영어' && TB_READY.indexOf(type) >= 0;
const TB_EN = { 영어: 'ENGLISH', 수학: 'MATH', 국어: 'KOREAN', 과학: 'SCIENCE' };

/** 지금부터 준비할 학기까지 — 2027년 1학기부터, 12월이면 다음 해 1학기 · 6월이면 2학기가 더해진다 */
function tbTerms(now) {
  const out = []; const y1 = now.getFullYear() + (now.getMonth() === 11 ? 1 : 0); const last = now.getMonth() === 11 ? 1 : now.getMonth() >= 5 ? 2 : 1;
  for (let y = 2027; y <= y1; y++) for (let s = 1; s <= 2; s++) if (y < y1 || s <= last) out.push({ year: y, sem: s });
  return out.reverse();
}
function tbCats(now) {
  return tbTerms(now).flatMap((t) => ['중간', '기말'].map((ex) => ({ k: t.year + '-' + t.sem + '-' + ex, kind: '내신', label: String(t.year).slice(2) + '년 ' + t.sem + '학기 ' + ex + ' 대비', year: t.year, sem: t.sem, exam: ex })))
    .concat([{ k: 'special', kind: '특강', label: '특강교재' }, { k: 'etc', kind: '기타', label: '기타교재' }]);
}
const tbWho = (w) => (w ? w + '학년' : '');
/** 표지 색(0~3) — 차수마다 다르다(사장님 2026-12-18). 고른 색(cover.v)이 1차, 그다음 차수는 다음 색. 색이 4개라 5차는 1차 색으로 돌아온다. 같은 차수 안의 권은 다 같은 색. by 는 예전에 만든 것 */
const tbTint = (cover, n) => ((cover.v != null ? cover.v : cover.by ? Object.values(cover.by)[0] || 0 : 0) + (n || 1) - 1) % 4;

// ── 내지 포인트색 — 그 차수 표지의 색 그대로다. 다른 교재와 비슷해도 바꾸지 않는다(사장님 2026-12-18 — "내지 포인트색을 표지에 맞춰야된다니까"). 색은 표지를 실제로 그려 뽑아 두었다(pack.covers[].point — design/textbook-app/points.mjs · points.py)
const tbPoint = (pack, cover, n) => { const c = pack.covers.find((x) => x.no === cover.no); return (c && c.point && c.point[tbTint(cover, n)]) || '#1d1d1f'; };
const tbRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const tbLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const tbLum = (h) => { const [r, g, b] = tbRgb(h).map(tbLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function tbLab(h) { const [r, g, b] = tbRgb(h).map(tbLin); const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
const tbFar = (a, b) => Math.hypot.apply(null, tbLab(a).map((v, i) => v - tbLab(b)[i]));
const tbNear = (h, used) => Math.min.apply(null, used.map((u) => tbFar(u, h)).concat(200));
/** 표지를 골랐을 때 먼저 넣을 색 — 같은 카테고리의 다른 교재와 가장 다른 것 */
function tbBest(point, used) {
  if (!used.length) return 0;
  const d = point.map((h) => tbNear(h, used));
  return d.indexOf(Math.max.apply(null, d));
}
/** '원당고 2' → '고2' */
const tbGrade = (w) => { const m = /([고중]) (\d)$/.exec(w || ''); return m ? m[1] + m[2] : ''; };

// ── 지문 범위 ──
/** 지문 키 → 지문 스튜디오가 쓰는 선택값(selKey 의 거꾸로) */
function tbSel(k) {
  const p = k.split('|');
  if (p[0] === 'mock') return { kind: 'mock', grade: p[1], year: p[2], month: p[3], num: p[4] };
  if (p[0] === 'school') return { kind: 'school', school: p[1], grade: p[2], unit: p.slice(3).join('|') };
  return { kind: 'book', src: p[0] === 'market' ? 'market' : undefined, grade: p[1], book: p[2], lesson: p[3], unit: p[4] };
}
/** 교재에 실리는 순서 — 교과서(책마다) → 모의고사 → 추가지문, 안에서는 지문 스튜디오와 같은 순서 */
const tbSort = (keys) => keys.map(tbSel).sort((a, b) => (a.kind === 'book' && b.kind === 'book' ? String(a.book).localeCompare(String(b.book), 'ko') : 0) || cmpSel(a, b) || String(a.unit || '').localeCompare(String(b.unit || ''), 'ko', { numeric: true }));
/** 범위 한 줄 — '2026년 10월 18지문 · YBM(박) 영어 Ⅱ 1과·2과' */
function tbScopeText(scope) {
  const g = []; const put = (k, v) => { let x = g.find((y) => y.k === k); if (!x) g.push(x = { k, v: [] }); if (x.v.indexOf(v) < 0) x.v.push(v); };
  tbSort(scope).forEach((s) => (s.kind === 'mock' ? put(s.year + ' ' + s.month, s.num) : s.kind === 'book' ? put(s.book, s.lesson) : put(s.school + ' 추가지문', s.unit)));
  return g.map((x) => x.k + ' ' + (/과$/.test(x.v[0]) ? x.v.join('·') : x.v.length + '지문')).join(' · ');
}
/** 차수·표지에 적는 범위 — 갈래만('교과서 · 모의고사'). 과·연월·교과서 이름은 학교마다 달라 적지 않는다(사장님 2026-12-18) */
const tbKinds = (scope) => [['book', '교과서'], ['market', '시중교재'], ['mock', '모의고사'], ['school', '추가지문']].filter(([k]) => scope.some((x) => x.indexOf(k + '|') === 0)).map((x) => x[1]).join(' · ');
const tbRoundText = (n, vols, sep) => [n + '차', tbKinds(vols.flatMap((v) => v.scope))].filter(Boolean).join(sep || ' · ');
/** 차수가 생기기 전에 만든 교재는 1차로 */
const tbNorm = (list) => list.map((x) => (x.rounds ? x : Object.assign({}, x, { rounds: [{ n: 1, vols: x.vols || [] }], vols: undefined })));

// ── 표지 ──
/** 표지 글자 하나를 이 권에 맞게 — 시안에는 '원당고 2학년 영어 내신 · 2학기 기말 · 2026' 이 적혀 있다 */
function tbText(s, b) {
  const nae = b.kind === '내신', en = TB_EN[b.subject], cap = (x) => x[0] + x.slice(1).toLowerCase();
  const who = tbWho(b.who), T = b.subject + (b.type ? ' ' + b.type : nae ? ' 내신' : ''), wT = (who ? who + ' ' : '') + T;
  const term = nae ? b.sem + '학기 ' + b.exam : b.kind === '특강' ? '특강' : '';
  return s.replace(/서술형 · 영작 완성|서술형 완성 · |오답 노트 · /g, '').replace(/^완성$/, '').replace(/^봄날의$/, who || term).replace(/^독해 편지$/, T)
    .replace(/WONDANG ENGLISH/g, wT).replace(/^W$/, 'S').replace(/영어 구문|원당고 2학년 영어$/g, wT).replace(/영어 (내신|독해|어법)/g, T)
    .replace(/원당고 2학년 · 2학기 기말/g, [who, term].filter(Boolean).join(' · ') || T).replace(/원당고 2학년 2학기/g, nae ? (who + ' ' + b.sem + '학기').trim() : T)
    .replace(/2학기 기말 대비/g, nae ? term + ' 대비' : term).replace(/2학기 기말/g, term).replace(/원당고 2학년/g, who)
    .replace(/^내신$/, b.type || '내신').replace(/^영어$/, b.subject).replace(/^원당$/, who ? b.who.split(' ')[0].replace(/[고중]$/, '') : 'SL').replace(/^2nd$/, nae ? (b.sem === 1 ? '1st' : '2nd') : '—')
    .replace(/ENGLISH/g, en).replace(/English/g, cap(en)).replace(/english/g, en.toLowerCase())
    .replace(/SECOND SEMESTER/g, nae ? (b.sem === 1 ? 'FIRST' : 'SECOND') + ' SEMESTER' : 'SPECIAL').replace(/\bFINAL\b/g, nae && b.exam === '중간' ? 'MIDTERM' : nae ? 'FINAL' : 'CLASS')
    .replace(/2026/g, String(b.year)).replace(/(VOL|Vol)(\.? ?)0?[2-4]\b/g, (m, v, g) => v + g + (/0/.test(m) ? '01' : '1')).replace(/^0[2-4]$/, '01').replace(/ {2,}/g, ' ').trim();
}
/** 영어 낱말이 크게 적힌 표지는 영어 교재에만 */
const tbCoverFits = (c, subject) => subject === '영어' || !/READ|GRAMMA|WRIT|VOCAB|어법|구문|서술형/i.test(c.html[0].replace(/<[^>]+>/g, ' '));

/** 표지 한 장 — w 는 화면 폭(px) */
function TbCover({ pack, no, v, book, w }) {
  const ref = useRef(null);
  const c = pack.covers.find((x) => x.no === no);
  const key = [book.subject, book.kind, book.year, book.sem, book.exam, book.who, book.type, book.line || ''].join('|');
  useEffect(() => {
    const host = ref.current; if (!host || !c) return undefined;
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [pack.sheet];
    root.innerHTML = c.html[v] || c.html[0];
    const el = root.firstElementChild; el.classList.remove('m'); el.style.setProperty('--w', w + 'px'); el.style.cursor = 'inherit';
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = []; while (tw.nextNode()) if (tw.currentNode.nodeValue.trim()) nodes.push(tw.currentNode);
    // 여덟 칸에 한 글자씩 적은 표지 — 윗줄 과목·시험, 아랫줄 종류
    const one = nodes.filter((n) => /^[가-힣]$/.test(n.nodeValue.trim())), type = book.type || '';
    if (one.length === 8) { const t = Array.from((book.subject + (book.exam || (book.kind === '특강' ? '특강' : '교재'))).padEnd(4) + (type.length > 4 ? '파이널' : type)); one.forEach((n, i) => { n.nodeValue = (t[i] || '').trim(); }); }
    const rest = nodes.filter((n) => one.length !== 8 || one.indexOf(n) < 0), who = tbWho(book.who);
    rest.forEach((n) => { n.nodeValue = tbText(n.nodeValue.trim(), book); });
    // 종류가 어디에도 안 적히는 표지는 학교 이름 줄에 붙인다
    if (type && !rest.some((n) => n.nodeValue.indexOf(type) >= 0)) { const n = rest.find((x) => who && x.nodeValue.indexOf(who) >= 0) || rest.find((x) => x.nodeValue.indexOf(book.subject) >= 0); if (n) n.nodeValue = who ? n.nodeValue.replace(who, who + ' ' + type) : n.nodeValue + ' ' + type; }
    // 차수·범위 한 줄 — 학교 이름(없으면 종류) 줄에 붙인다
    const named = rest.find((n) => who && n.nodeValue.indexOf(who) >= 0) || rest.find((n) => type && n.nodeValue.indexOf(type) >= 0);
    const box = named && named.parentElement, own = rest.filter((n) => box && box.contains(n)); let sc = null;
    if (box && book.line) { sc = document.createElement('span'); sc.textContent = book.line; box.appendChild(sc); }
    // 글자 안에 사진을 채운 표지(background-clip: text)는 PDF 를 맥·아이폰에서 열면 글자가 네모로 깨진다 — 눈에 안 띄는 필터를 걸면 크로미움이 그 글자만 그림으로 구워 어디서 열어도 같다
    if (w > 700) el.querySelectorAll('*').forEach((x) => { const s = getComputedStyle(x); if (s.webkitBackgroundClip === 'text' && s.filter === 'none') x.style.filter = 'contrast(.999)'; });
    let off = false;
    // 시안보다 글자가 길어져 표지 밖으로 나가는 줄만 그만큼 줄인다
    const fit = () => { if (off) return; const W = el.getBoundingClientRect(); const R = W.right - W.width * 0.07, B = W.bottom - W.height * 0.05;
      rest.forEach((n) => { const p = n.parentElement; if (!p || !((type && n.nodeValue.indexOf(type) >= 0) || (who && n.nodeValue.indexOf(who) >= 0))) return;
        const cs = getComputedStyle(p), up = /vertical/.test(cs.writingMode); p.style.whiteSpace = 'nowrap';
        const r = document.createRange(); r.selectNodeContents(n); const x = r.getBoundingClientRect();
        const k = up ? x.height / Math.min(B - x.top, W.height * 0.34) : Math.max(x.width / Math.max(1, Math.min(R - Math.max(x.left, W.left + W.width * 0.06), W.width * 0.87)), 0);
        if (k > 1.001) p.style.fontSize = parseFloat(cs.fontSize) / k + 'px'; }); };
    // 자리 — 이름 아래, 안 되면 이름을 조금 올리고 아래, 이름 위, 이름 옆. 다른 글자·선·바코드·작은 그림과 덜 겹치는 첫 자리를 쓴다
    const seat = () => { if (off || !sc) return; const W = el.getBoundingClientRect(), g = W.height * 0.008;
      const rect = (list) => { const q = list.map((n) => { const x = document.createRange(); x.selectNodeContents(n); return x.getBoundingClientRect(); }); return { left: Math.min.apply(null, q.map((x) => x.left)), right: Math.max.apply(null, q.map((x) => x.right)), top: Math.min.apply(null, q.map((x) => x.top)), bottom: Math.max.apply(null, q.map((x) => x.bottom)) }; };
      const blocks = rest.filter((n) => own.indexOf(n) < 0).map((n) => rect([n])).concat(Array.from(el.querySelectorAll('*')).filter((x) => !x.contains(box) && !box.contains(x) && !x.textContent.trim() && !x.closest('svg svg')).map((x) => x.getBoundingClientRect()).filter((x) => x.width && x.height && x.width * x.height < W.width * W.height * 0.14));
      const hit = (a) => blocks.reduce((t, b) => t + Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom + g, b.bottom) - Math.max(a.top - g, b.top)), 0) + Math.max(0, W.top + W.height * 0.03 - a.top) * 1e3 + Math.max(0, a.bottom - W.bottom + W.height * 0.03) * 1e3 + Math.max(0, a.right - W.right + W.width * 0.03) * 1e3;
      const base = 'white-space:nowrap;font-size:' + w * 0.024 + 'px;line-height:1.5;font-weight:500;letter-spacing:0;font-family:Spoqa,InterB,sans-serif;', gap = w * 0.012;
      const at = [['below', 0], ['below', 0.02], ['below', 0.035], ['below', 0.05], ['above', 0], ['below', 0.065], ['side', 0]];
      const put = ([k, up]) => { if (k === 'above') box.insertBefore(sc, box.firstChild); else box.appendChild(sc); sc.style.cssText = base + (k === 'side' ? 'display:inline-block;margin-left:' + gap * 1.6 + 'px' : 'display:block;margin-' + (k === 'above' ? 'bottom' : 'top') + ':' + gap + 'px'); box.style.translate = up ? '0 ' + -up * W.height + 'px' : ''; };
      sc.style.display = 'none'; box.style.translate = ''; const was = hit(rect(own));
      const score = at.map((x) => { put(x); return hit(rect([sc])) + Math.max(0, hit(rect(own)) - was); }); put(at[score.indexOf(Math.min.apply(null, score))]); };
    const lay = () => { const m = host.closest('.tbk-bk'); if (m) m.classList.add('flat'); fit(); seat(); if (m) m.classList.remove('flat'); };   // 책 목업은 기울어져 있어 잴 때만 편다
    document.fonts.ready.then(lay); lay();
    return () => { off = true; };
  }, [pack, no, v, w, key]);   // eslint-disable-line
  return <div ref={ref} aria-hidden="true" style={{ width: w + 'px', height: w * 297 / 210 + 'px', overflow: 'hidden', flex: 'none', textAlign: 'left', fontWeight: 400, letterSpacing: 'normal', lineHeight: 1.5, color: '#1d1d1f' }} />;   // 감싼 버튼의 가운데 정렬·굵기가 표지 안으로 물려 들어가지 않게
}

/** 책장의 책 — 사장님이 주신 Book 컴포넌트(2026-12-18)를 빌드 없는 이 앱에 맞게 옮긴 것: 평소엔 정면, 왼쪽에 제본 홈, 올리면 돌아가며 두께가 보인다. 화면에서만 쓴다. PDF 첫 쪽은 TbCover 그대로다 */
const TbMock = (props) => <span className="tbk-bk"><span className="in"><span className="front"><TbCover {...props} /><i className="bind" /><i className="bind lo" /></span><i className="pg" /><i className="back" /></span></span>;

/** 표지에 들어갈 값 — vol 을 비우면 교재(대분류) 표지, line 은 차수·범위 한 줄 */
function tbBookOf(set, cat, vol, line) { const c = cat || {}; return { subject: set.subject, kind: c.kind || '기타', year: c.year || Number(String(set.at || new Date().toISOString()).slice(0, 4)) + (String(set.at || new Date().toISOString()).slice(5, 7) === '12' ? 1 : 0), sem: c.sem, exam: c.exam, who: (vol && vol.who) || '', type: set.type, line: line || '' }; }

/** 한 권의 종이 — 표지 + 단어장 + 나만의 손필기. PDF 는 이걸 찍는다 */
function TbPaper({ pack, set, vol }) {
  const cat = tbCats(new Date()).find((c) => c.k === set.cat);
  const sels = React.useMemo(() => tbSort(vol.scope), [vol]);
  return <App perms="개발자" name="" dark={false} solo="textbook" book={{ type: set.type, sels, point: set.point, cover: <TbCover pack={pack} no={set.cover.no} v={tbTint(set.cover, set.n)} book={tbBookOf(set, cat, vol, tbRoundText(set.n, [vol]))} w={794} /> }} />;
}

// ── 책 보기 — 한 권을 펼쳐 놓고 책장을 넘긴다(사장님 2026-12-18 — "실제 책을 넘기는 모션으로"). 종이는 PDF 와 같은 것(TbPaper)을 화면 밖에 한 번 그려 베껴 쓴다
// 넘기기 — 버튼·누르기·키보드로만 넘긴다(마우스로 당겨 넘기는 것은 뺐다 — 사장님 2026-12-18). 바깥 모서리의 점 G 가 P 로 옮겨 갈 때 종이가 원통처럼 말리는 선을 구해, 말린 뒷면을 그 선에 맞춰 놓는다. 책등은 떨어지지 않는다
const TB_CURL = 10, TB_TURN = 900;                       // 말린 부분을 나누는 조각 수(앞면이 휘어 오르는 0~90° 와 뒷면이 넘어오는 90~180° 각각) · 한 번 넘기는 시간(ms)
/** 사각형 꼭짓점들을 a ≤ n·q − c ≤ b 띠로 자른다 */
function tbCut(poly, n, c, a, b) {
  const half = (pts, f) => pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length], x = f(p), y = f(q), o = x >= 0 ? [p] : []; if ((x >= 0) !== (y >= 0)) { const t = x / (x - y); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } return o; });
  const d = (p) => n[0] * p[0] + n[1] * p[1] - c;
  return half(half(poly, (p) => d(p) - a), (p) => b - d(p));
}
/** 넘기는 장 한 장. host 의 (0,0) = 책등 위쪽. s = 1 오른쪽 장을 왼쪽으로, −1 왼쪽 장을 오른쪽으로. front 는 들리는 면, back 은 그 뒷면 */
function tbSheet(host, { w, h, s, front, back, G, gutA, gutB }) {
  const el = (cls, into) => { const x = document.createElement('div'); x.className = cls; into.appendChild(x); return x; };
  const paper = (make, cls, into) => { const x = el('paper ' + cls, into); x.style.width = w + 'px'; x.style.height = h + 'px'; const c = el('sheet', x); c.style.transform = 'scale(' + w / 794 + ')'; if (make) c.appendChild(make()); return x; };
  const A = paper(front, 'a', host); A.style.left = (s > 0 ? 0 : -w) + 'px'; if (gutA) el('gut ' + (s > 0 ? 'r' : 'l'), A);
  const fall = el('fall', host); fall.style.cssText = 'left:' + (s > 0 ? 0 : -w) + 'px;width:' + w + 'px;height:' + h + 'px'; const fallIn = el('', fall);
  const soft = el('soft', host), softIn = el('', soft);
  // 0 은 다 말려 납작하게 누운 뒷면. 앞면 조각을 먼저(아래에), 뒷면 조각을 나중에 깐다
  const bit = (isBack, t0, t1) => { const x = paper(isBack ? back : front, 'b', host); if (isBack ? gutB : gutA) el('gut ' + ((s > 0) === isBack ? 'l' : 'r'), x); return { x, isBack, t0, t1, dim: t1 ? el('dim', x) : null }; };
  const q90 = Math.PI / 2 / TB_CURL, bits = Array.from({ length: TB_CURL }, (_, i) => bit(false, i * q90, (i + 1) * q90)).concat([bit(true, Math.PI, 0)], Array.from({ length: TB_CURL }, (_, i) => bit(true, Math.PI - (i + 1) * q90, Math.PI - i * q90)));
  host.insertBefore(soft, bits[TB_CURL].x);                 // 들린 종이의 그림자는 휘어 오르는 앞면 위에도 이어져야 한다 — 그 밑에 두면 거기서 뚝 끊긴다
  // 빛은 위에서 — 종이가 설수록 어둡다
  const shade = (t, isBack) => (isBack ? 0.3 : 0.2) * Math.pow(1 - Math.abs(Math.cos(t)), 1.3);
  const rect = [[0, 0], [w, 0], [w, h], [0, h]], R0 = w * 0.085, pts = (l, f) => 'polygon(' + l.map((q) => { const [x, y] = f(q); return x.toFixed(2) + 'px ' + y.toFixed(2) + 'px'; }).join(',') + ')';
  return (P0) => {
    // 옮겨 간 만큼만 기운다 — 처음부터 비스듬하면 종이 전체가 한 번에 뒤집힌다
    const dx = Math.max(0, G[0] - P0[0]), dy = P0[1] - G[1], far = Math.max(1, dy < 0 ? h - G[1] : G[1]), top = Math.min(dx * 2.5, dx * 0.1 + 4 * dx * dx / far);
    let P = [G[0] - dx, G[1] + Math.max(-top, Math.min(top, dy))];
    // 책등은 떨어지지 않는다 — 책등 위·아래 끝에서 잰 거리가 종이보다 길 수 없다. 그 안에서 가장 가까운 자리로
    const C = [[0, 0], [0, h]], len = (a, o) => Math.hypot(a[0] - o[0], a[1] - o[1]), ok = (q) => C.every((o) => len(q, o) <= len(G, o) + 0.01);
    if (!ok(P)) P = C.map((o) => { const b = len(P, o) || 1, a = Math.min(1, len(G, o) / b); return [o[0] + (P[0] - o[0]) * a, o[1] + (P[1] - o[1]) * a]; }).find(ok) || [P[0] < 0 ? -G[0] : G[0], G[1]];
    const gp = Math.hypot(G[0] - P[0], G[1] - P[1]), up = gp > 0.8;
    bits.forEach((b) => { b.x.style.display = up ? '' : 'none'; }); fall.style.display = soft.style.display = up ? '' : 'none';
    
    if (!up) { A.style.clipPath = 'none'; return; }
    const n = [(G[0] - P[0]) / gp, (G[1] - P[1]) / gp], mid = (n[0] * (G[0] + P[0]) + n[1] * (G[1] + P[1])) / 2;
    const R = Math.max(0.02, Math.min(R0, gp / Math.PI, (2 / Math.PI) * Math.min(mid, mid - n[1] * h))), c = n[0] * G[0] + n[1] * G[1] - (gp + Math.PI * R) / 2, k = Math.min(1, R / R0);
    A.style.clipPath = pts(tbCut(rect, n, c, -1e5, 0.6), ([u, v]) => [s > 0 ? u : w - u, v]);
    const out = [];
    bits.forEach((b) => {
      const flat = !b.t1, { t0, t1 } = b, a = t0 * R, z = flat ? 1e5 : t1 * R, m = flat ? -1 : (R * Math.sin(t1) - R * Math.sin(t0)) / (z - a), k0 = flat ? Math.PI * R : R * Math.sin(t0) - m * a;
      const q = tbCut(rect, n, c, a - 1.2, z + 1.2); if (q.length < 3) { b.x.style.display = 'none'; return; }
      // 장 위의 점 (u,v) → 화면 (u',v') = q + n·((m−1)d + k0)
      const f = m - 1, e = k0 - f * c, m11 = 1 + f * n[0] * n[0], m12 = f * n[0] * n[1], m22 = 1 + f * n[1] * n[1], tx = n[0] * e, ty = n[1] * e;
      const flip = (s > 0) === b.isBack ? -1 : 1, off = flip < 0 ? w : 0, ex = (u) => (flip < 0 ? w - u : u);          // 그 종이의 가로 좌표 ex ↔ u
      b.x.style.transform = 'matrix(' + [s * m11 * flip, m12 * flip, s * m12, m22, s * (m11 * off + tx), m12 * off + ty].map((x) => x.toFixed(5)).join(',') + ')';
      b.x.style.clipPath = pts(q, ([u, v]) => [ex(u), v]);
      if (b.dim) { const o = c + a - 1.5, g = (t) => 'rgba(0,0,0,' + (shade(t, b.isBack) * k).toFixed(3) + ')'; b.dim.style.cssText = 'width:' + (z - a + 3) + 'px;height:' + h * 4 + 'px;background:linear-gradient(90deg,' + g(t0) + ',' + g(t1) + ');transform:translate(' + ex(n[0] * o) + 'px,' + n[1] * o + 'px) rotate(' + Math.atan2(n[1], flip * n[0]) + 'rad) translateY(-50%)'; }
      if (flat) q.forEach(([u, v]) => out.push([s * (m11 * u + m12 * v + tx), m12 * u + m22 * v + ty]));
    });
    // 말린 곳 앞에 드리우는 그늘(아래 쪽) · 들린 종이 둘레의 그림자
    const deg = Math.atan2(n[1], s * n[0]), L = R + w * 0.16; fallIn.style.cssText = 'width:' + L + 'px;height:' + h * 4 + 'px;opacity:' + k + ';transform:translate(' + (s * n[0] * c + (s > 0 ? 0 : w)) + 'px,' + n[1] * c + 'px) rotate(' + deg + 'rad) translateY(-50%)';
    if (out.length > 2) { softIn.style.cssText = 'width:' + w * 4 + 'px;height:' + h * 3 + 'px;left:' + -w * 2 + 'px;top:' + -h + 'px;clip-path:' + pts(out, ([x, y]) => [x + w * 2, y + h]); soft.style.opacity = String(0.3 * k); } else soft.style.opacity = '0';
  };
}
/** 다 그려진 종이들 → 쪽마다 새 사본을 주는 함수들. 표지는 shadow DOM 이라 속까지 따로 베낀다 */
function tbPages(src) {
  return Array.from(src.querySelectorAll('[data-sheet]')).map((el, k) => () => {
    const n = el.cloneNode(true); n.removeAttribute('data-sheet');
    Object.assign(n.style, { margin: 0, border: 'none', boxShadow: 'none', borderRadius: 0, zoom: '' });
    if (k === 0) { ['bind', 'bind lo'].forEach((x) => { const b = document.createElement('i'); b.className = x; n.appendChild(b); }); const from = Array.from(el.querySelectorAll('div')).find((x) => x.shadowRoot); if (from) { const d = document.createElement('div'); d.style.cssText = from.style.cssText; const root = d.attachShadow({ mode: 'open' }); root.adoptedStyleSheets = from.shadowRoot.adoptedStyleSheets; from.shadowRoot.childNodes.forEach((x) => root.appendChild(x.cloneNode(true))); n.replaceChildren(d, ...Array.from(n.querySelectorAll(':scope > .bind'))); } }
    return n;
  });
}
/** 펼친 면의 한 쪽 */
function TbSide({ make, w, side, gut }) {
  const ref = useRef(null);
  useLayoutEffect(() => { if (ref.current) ref.current.replaceChildren(make ? make() : ''); }, [make]);
  return <div className={'side ' + side} style={{ width: w, visibility: make ? 'visible' : 'hidden' }}><div ref={ref} className="sheet" style={{ transform: 'scale(' + w / 794 + ')' }} />{gut && <i className={'gut ' + side} />}</div>;
}
function TbReader({ pack, set, vol, coverBook }) {
  const box = useRef(null), src = useRef(null), book = useRef(null), host = useRef(null), run = useRef(null);
  const [size, setSize] = useState(null);                // { w, two } — 한 쪽 폭 · 두 쪽을 펼치는지(폰은 한 쪽씩)
  const [pages, setPages] = useState(null);
  const [at, setAt] = useState(0);                       // 오른쪽에 보이는 쪽(0 = 표지). 두 쪽 펼침에서는 늘 짝수
  const [turn, setTurn] = useState(null);                // 넘기는 중 { from, to }
  useLayoutEffect(() => {
    const el = box.current; const fit = () => { const W = el.clientWidth, H = el.clientHeight, two = W >= 760; setSize({ two, w: Math.floor(Math.max(120, Math.min(H * 210 / 297, (W - (two ? 150 : 24)) / (two ? 2 : 1)))) }); if (two) setAt((a) => a + a % 2); };
    fit(); const ob = new ResizeObserver(fit); ob.observe(el); return () => ob.disconnect();
  }, []);
  // 종이가 다 그려질 때까지(장수가 멈추고 글꼴이 올 때까지) 기다렸다가 베낀다
  useEffect(() => {
    let off = false, n = -1; const look = async () => { await document.fonts.ready; if (off || !src.current) return; const k = src.current.querySelectorAll('[data-sheet]').length; if (k > 1 && k === n) { setPages(tbPages(src.current)); return; } n = k; setTimeout(look, 250); };
    look(); return () => { off = true; if (run.current) cancelAnimationFrame(run.current.raf); };
  }, []);
  const N = pages ? pages.length : 1, two = !!size && size.two, step = two ? 2 : 1, last = two ? N - N % 2 : N - 1, w = size ? size.w : 0, h = w * 297 / 210;
  const page = (k) => (pages && k >= 0 && k < N ? pages[k] : null);
  const shiftAt = (k) => (!two ? 0 : k === 0 ? -w / 2 : k >= N ? w / 2 : 0);
  const now = useRef(0); now.current = turn ? now.current : at;

  // 넘기는 중에 또 누르면 앞 장은 바로 다 넘어간 것으로 치고 다음 장을 넘긴다
  const go = (d) => {
    if (run.current) run.current.end();
    const from = now.current, to = from + d * step; if (!pages || !w || to < 0 || to > last) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setAt(to); return; }
    const s = two ? d : 1, back = !two && d < 0, lo = Math.min(from, to), G = [w, h * 0.86], S0 = shiftAt(from), S1 = shiftAt(to);
    ReactDOM.flushSync(() => setTurn({ from, to }));
    const draw = tbSheet(host.current, { w, h, s, G, front: page(s > 0 ? lo : lo + 1), back: two ? page(s > 0 ? lo + 1 : lo) : null, gutA: s < 0 || lo > 0, gutB: two && (s > 0 || lo > 0) });
    const pose = (t) => { const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, q = back ? 1 - e : e; draw([w * Math.cos(Math.PI * q), G[1] - h * 0.13 * Math.sin(Math.PI * q)]); book.current.style.translate = S0 + (S1 - S0) * (1 - Math.cos(Math.PI * e)) / 2 + 'px 0'; };
    const o = run.current = { raf: 0, end: () => { cancelAnimationFrame(o.raf); run.current = null; book.current.style.translate = S1 + 'px 0'; ReactDOM.flushSync(() => { setAt(to); setTurn(null); }); now.current = to; host.current.replaceChildren(); } };
    const t0 = performance.now(), tick = (n) => { const t = Math.max(0, Math.min(1, (n - t0) / TB_TURN)); pose(t); if (t < 1) o.raf = requestAnimationFrame(tick); else o.end(); };
    pose(0); o.raf = requestAnimationFrame(tick);
  };
  const tap = (e) => { const r = book.current.getBoundingClientRect(); go(e.clientX - r.left > r.width * (two ? 0.5 : 0.35) ? 1 : -1); };   // 오른쪽을 누르면 다음, 왼쪽을 누르면 앞으로
  useEffect(() => { if (run.current) run.current.end(); }, [w]);
  const goRef = useRef(go); goRef.current = go;
  useEffect(() => { const k = (e) => { const d = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0; if (d) { e.preventDefault(); goRef.current(d); } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const lo = turn ? Math.min(turn.from, turn.to) : at, hi = turn ? Math.max(turn.from, turn.to) : at, goal = turn ? turn.to : at;
  const thick = Math.min(9, N / 8), done = N > 1 ? Math.min(1, at / (N - 1)) : 0;
  const shown = [two ? goal - 1 : -1, goal].filter((k) => k >= 0 && k < N).map((k) => k || '표지');   // 종이에 찍힌 쪽 번호와 같게 — 표지는 세지 않는다
  // 가운데 패인 그늘은 모든 종이의 책등 쪽에 똑같이 붙어 있다 — 넘기는 동안에도 짙어지거나 옅어지지 않고, 장을 갈아 끼우는 순간에도 튀지 않는다(사장님 2026-12-18). 표지만 없다(오시가 있다)
  const arrow = (d, label, off) => <button type="button" className={'nav ' + (d < 0 ? 'l' : 'r')} aria-label={label} disabled={off} onClick={() => go(d)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg></button>;
  return (
    <section className="tbk-read" data-nopop="" data-nobounce="">
      {set.type === '워크북' && <style>{WB_STYLE_FOR(set.point)}</style>}
      <div ref={box} className="desk">
        {size && (
          <div ref={book} className="book" style={{ width: two ? w * 2 : w, height: h, translate: shiftAt(at) + 'px 0' }} onClick={tap}>
            {two && <i className="edge l" style={{ width: thick * done, opacity: lo > 0 ? 1 : 0 }} />}
            <i className="edge r" style={{ width: thick * (1 - done), opacity: hi < N - 1 ? 1 : 0 }} />
            {two && <TbSide key={'l' + lo} side="l" w={w} make={page(lo - 1)} gut />}
            {pages ? <TbSide key={'r' + hi} side="r" w={w} make={page(hi)} gut={hi > 0} /> : <div className="side r" style={{ width: w }}><TbCover pack={pack} no={set.cover.no} v={tbTint(set.cover, set.n)} book={coverBook} w={w} /><i className="bind" /><i className="bind lo" /></div>}
            <div ref={host} className="turning" style={{ left: two ? w : 0 }} />
          </div>)}
        {arrow(-1, '이전 쪽', !pages || goal === 0)}{arrow(1, '다음 쪽', !pages || goal >= last)}
      </div>
      <div className="num" aria-live="polite">{pages ? shown.join(' – ') + (goal ? ' / ' + (N - 1) : '') : ''}</div>
      {!pages && <div ref={src} className="src" aria-hidden="true"><TbPaper pack={pack} set={set} vol={vol} /></div>}
    </section>);
}

/** 범위 고르기 — 왼쪽 권 목록, 오른쪽 그 권의 지문. 누르는 대로 들어가고 빠진다 */
function TbScope({ K, name, type, vols, first, recent, onChange }) {
  const [at, setAt] = useState(Math.max(0, vols.findIndex((v) => v.who === first)));
  const [free, setFree] = useState('고1');                        // 학교가 없는 교재(특강·기타)의 학년
  const vol = vols[at] || vols[0], grade = tbGrade(vol.who) || free, mid = grade[0] === '중';
  const [tab, setTab] = useState('');
  const all = React.useMemo(() => Object.keys(window.PASSAGES || {}).filter((k) => type !== '워크북' || WORKBOOK_BY_KEY[k]), [type]);   // 워크북은 5유형이 만들어진 지문만
  const keys = React.useMemo(() => all.filter((k) => { const p = k.split('|'); return p[0] === 'school' ? p[2] === grade : p[1] === grade; }), [all, grade]);
  const has = new Set(vol.scope), put = (list, on) => { const n = new Set(vol.scope); list.forEach((k) => (on ? n.add(k) : n.delete(k))); onChange(vols.map((v) => (v === vol ? Object.assign({}, v, { scope: Array.from(n) }) : v))); };
  const tabs = [['mock', '모의고사'], ['book', '교과서'], ['market', '시중교재'], ['school', '추가지문']].filter(([t]) => keys.some((k) => k.indexOf(t + '|') === 0));
  if (tabs.length) tabs.push(['recent', '최근교재']);
  // 최근교재 — 전에 만든 권의 범위를 새것부터. 지금 고르는 학교·학년 것만(사장님 2026-12-18), 워크북이면 문제가 있는 지문만 남기고, 범위가 같은 것은 가장 최근 것 하나만
  const olds = React.useMemo(() => { const ok = new Set(keys), seen = new Set(); return recent.filter((x) => x.who === vol.who).map((x) => Object.assign({}, x, { scope: x.scope.filter((k) => ok.has(k)) })).filter((x) => { const id = x.scope.slice().sort().join(); if (!id || seen.has(id)) return false; seen.add(id); return true; }).slice(0, 10); }, [recent, keys, vol.who]);
  const cur = tabs.some(([t]) => t === tab) ? tab : (tabs[0] || [''])[0];
  const mine = keys.filter((k) => k.indexOf(cur + '|') === 0);
  const group = (list, f) => { const m = new Map(); list.forEach((k) => { const g = f(k.split('|')); if (!m.has(g)) m.set(g, []); m.get(g).push(k); }); return Array.from(m); };
  const num = (a, b) => String(a).localeCompare(String(b), 'ko', { numeric: true });
  const chip = (list, label) => { const on = list.every((k) => has.has(k)), some = !on && list.some((k) => has.has(k)); return <button key={label} type="button" aria-pressed={on} className={'tbk-chip' + (on ? ' on' : some ? ' some' : '')} onClick={() => put(list, !on)}>{label}</button>; };
  const rounds = group(mine, (p) => p[2] + ' ' + p[3]).filter(([, l]) => l.some((k) => has.has(k))).sort((a, b) => num(b[0], a[0]));
  return (
    <div className="tbk-scope">
      <div className="l">
        {vols.map((v, i) => <button key={v.who} type="button" aria-pressed={v === vol} className={v === vol ? 'on' : ''} onClick={() => setAt(i)}><b>{tbWho(v.who) || name}</b><span>{v.scope.length ? tbScopeText(v.scope) : '범위 없음'}</span></button>)}
      </div>
      <div className="r">
        <div className="top">
          {!vol.who && <select value={free} aria-label="학년" onChange={(e) => setFree(e.target.value)}>{['고1', '고2', '고3', '중1', '중2', '중3'].map((g) => <option key={g}>{g}</option>)}</select>}
          <div className="tabs">{tabs.map(([t, l]) => <button key={t} type="button" aria-pressed={t === cur} className={t === cur ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}</div>
          <span className="n">{vol.scope.length}지문</span>
        </div>
        {!tabs.length && <div className="none">{grade} {type === '워크북' ? '워크북이' : '지문이'} 없습니다.</div>}
        {cur === 'mock' && <React.Fragment>
          {group(mine, (p) => p[2]).sort((a, b) => num(b[0], a[0])).map(([y, l]) => <div key={y} className="row"><i>{y}</i><div>{group(l, (p) => p[3]).sort((a, b) => num(a[0], b[0])).map(([m, ks]) => chip(ks, m))}</div></div>)}
          {rounds.map(([r, l]) => <div key={r} className="blk"><h3>{r}</h3><div className="chips">{l.slice().sort((a, b) => num(a.split('|')[4], b.split('|')[4])).map((k) => chip([k], k.split('|')[4]))}</div></div>)}
        </React.Fragment>}
        {(cur === 'book' || cur === 'market') && group(mine, (p) => p[2]).sort((a, b) => num(a[0], b[0])).map(([bk, l]) => (
          <div key={bk} className="blk"><h3>{bk}</h3>{group(l, (p) => p[3]).sort((a, b) => num(a[0], b[0])).map(([les, ks]) => { const body = ks.filter((k) => /^지문/.test(k.split('|')[4])), etc = ks.filter((k) => body.indexOf(k) < 0).sort(num); return <div key={les} className="row"><i>{les}</i><div>{body.length > 0 && chip(body, '본문')}{etc.map((k) => chip([k], k.split('|')[4]))}</div></div>; })}</div>))}
        {cur === 'recent' && (olds.length ? <div className="olds">{olds.map((x) => { const on = x.scope.every((k) => has.has(k)); return <button key={x.id} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => put(x.scope, !on)}><b>{x.name}</b><span>{tbScopeText(x.scope)}</span></button>; })}</div> : <div className="none">{tbWho(vol.who) || grade} 최근교재가 없습니다.</div>)}
        {cur === 'school' && group(mine, (p) => p[1]).sort((a, b) => num(a[0], b[0])).map(([sc, l]) => <div key={sc} className="blk"><h3>{sc}</h3><div className="chips">{l.slice().sort(num).map((k) => chip([k], k.split('|').slice(3).join('|')))}</div></div>)}
      </div>
    </div>
  );
}

function TextbookApp({ dark, userName, pack, store, first: start0 }) {
  const K = TT(dark);
  const cats = React.useMemo(() => tbCats(new Date()), []);
  const [sets, setSets] = useState(() => tbNorm(start0));
  const [branch, setBranch] = useState('');
  const [subject, setSubject] = useState('');
  const [catK, setCatK] = useState('');
  const [openId, setOpenId] = useState('');              // 들어가 있는 교재
  const [roundN, setRoundN] = useState(0);               // 들어가 있는 차수
  const [step, setStep] = useState('');                  // '' 책장·교재 안 · 'school' · 'type' · 'scope' · 'cover'
  const [type, setType] = useState('');
  const [vols, setVols] = useState([]);
  const [cover, setCover] = useState(null);              // { no, v }
  const [first, setFirst] = useState('');                // 범위 화면에서 먼저 열 권
  const [read, setRead] = useState('');                  // 펼쳐 보는 권
  const [busy, setBusy] = useState('');                  // PDF 만드는 중인 권
  const cat = cats.find((c) => c.k === catK) || null;
  const set = sets.find((x) => x.id === openId) || null;
  const round = (set && set.rounds.find((x) => x.n === roundN)) || null;
  const nextN = set ? Math.max.apply(null, set.rounds.map((x) => x.n).concat(0)) + 1 : 1;
  // 바뀐 교재만 바로 저장한다. 못 했으면 알리고 저장된 것으로 되돌린다
  const save = (list) => { setSets(list); Promise.resolve(store.save(list, sets)).catch(async (e) => { window.alert('저장하지 못했습니다.\n' + (e && e.message || e)); try { setSets(tbNorm(await store.load())); } catch (x) { /* 인터넷이 끊긴 경우 — 화면은 그대로 둔다 */ } }); };
  const patch = (id, p) => save(sets.map((x) => (x.id === id ? Object.assign({}, x, p) : x)));
  const inPlace = sets.filter((b) => b.branch === branch);
  const mine = inPlace.filter((b) => b.subject === subject);
  const nae = cat && cat.kind === '내신';
  const scoped = tbReady(type, subject);
  const seen = vols[0] || { who: '' };
  const peers = cat ? mine.filter((b) => b.cat === cat.k) : [];
  const others = peers.filter((b) => b.id !== openId).flatMap((b) => b.rounds.map((x) => tbPoint(pack, b.cover, x.n)));
  // 같은 카테고리 안에서 다른 교재가 쓰는 표지는 못 고른다 — { 표지 번호: 교재 이름 }
  const taken = {}; peers.filter((b) => b.id !== openId).forEach((b) => { taken[b.cover.no] = b.type; });
  const nameOf = (s) => s.subject + ' ' + s.type;
  const volName = (s, v) => [tbWho(v.who), s.type].filter(Boolean).join(' ');

  const home = () => { setBranch(''); setSubject(''); setCatK(''); setOpenId(''); setRoundN(0); setStep(''); };
  const start = () => { setOpenId(''); setRoundN(0); setType(''); setFirst(''); setCover(null); setVols(nae ? [] : [{ who: '', scope: [] }]); setStep(nae ? 'school' : 'type'); };
  const enter = (s) => { setOpenId(s.id); setRoundN(0); setType(s.type); setCover(s.cover); setStep(''); };
  const edit = (st) => { setVols(round ? round.vols : set.rounds[0].vols); setCover({ no: set.cover.no, v: tbTint(set.cover) }); setStep(st); };
  const putRound = (n, vs) => { patch(set.id, { rounds: set.rounds.filter((x) => x.n !== n).concat([{ n, vols: vs, at: (set.rounds.find((x) => x.n === n) || {}).at || new Date().toISOString() }]).sort((a, b) => a.n - b.n) }); setRoundN(n); setStep(''); };
  // 다음 차수 — 앞 차수의 학교·학년을 골라 둔 채로 연다(범위는 비어 있다)
  const addRound = () => { const vs = set.rounds[set.rounds.length - 1].vols.map((v) => ({ who: v.who, scope: [] })); setFirst(''); setVols(vs); if (nae) setStep('school'); else if (scoped) setStep('scope'); else putRound(nextN, vs); };
  const finish = () => {
    if (set && step === 'cover') { patch(set.id, { cover }); setStep(''); return; }
    if (set) { putRound(round ? round.n : nextN, vols); return; }
    const s = { id: crypto.randomUUID(), branch, subject, cat: cat.k, type, cover, rounds: [{ n: 1, vols }], by: userName, at: new Date().toISOString() };
    save([s].concat(sets)); setOpenId(s.id); setRoundN(1); setStep('');
  };
  const recent = React.useMemo(() => sets.filter((b) => b.subject === subject).flatMap((b) => b.rounds.filter((x) => !(b.id === openId && x.n === roundN)).flatMap((x) => x.vols.filter((v) => v.scope.length).map((v) => ({ id: b.id + x.n + v.who, who: v.who, at: x.at || b.at, scope: v.scope, name: volName(b, v) + ' ' + x.n + '차' })))).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)), [sets, subject, openId, roundN]);
  const order = TB_BRANCHES[branch] || [];
  const toggle = (who) => setVols((a) => order.flatMap((s) => ['1', '2', '3'].map((y) => s + ' ' + y)).map((w) => { const v = a.find((x) => x.who === w); return w === who ? (v ? null : { who: w, scope: [] }) : v; }).filter(Boolean));
  const drop = (v) => { if (!window.confirm(volName(set, v) + ' — 이 권을 뺄까요? 되돌릴 수 없습니다.')) return; putRound(round.n, round.vols.filter((x) => x !== v)); };
  const dropRound = () => { if (!window.confirm(round.n + '차를 지울까요? 안에 든 ' + round.vols.length + '권이 모두 지워지고 되돌릴 수 없습니다.')) return; patch(set.id, { rounds: set.rounds.filter((x) => x !== round) }); setRoundN(0); };
  const del = () => { if (!window.confirm(nameOf(set) + ' 교재를 지울까요? 안에 든 ' + set.rounds.reduce((a, x) => a + x.vols.length, 0) + '권이 모두 지워지고 되돌릴 수 없습니다.')) return; save(sets.filter((x) => x.id !== set.id)); setOpenId(''); };
  const asPaper = () => Object.assign({}, set, { point: tbPoint(pack, set.cover, round.n), n: round.n });
  const reading = (round && !step && read && round.vols.find((v) => (v.who || '-') === read)) || null;
  const pdf = async (v) => { setBusy(v.who || '-'); try { await store.pdf(asPaper(), v, [volName(set, v), round.n + '차', cat.label].join(' ') + '.pdf'); } catch (e) { window.alert('PDF를 만들지 못했습니다.\n' + (e && e.message || e)); } setBusy(''); };

  const btn = (primary, off) => ({ height: 36, padding: '0 18px', borderRadius: K.rCtl, border: primary ? 'none' : '1px solid ' + K.control, background: primary ? K.ink : 'transparent', color: primary ? K.inkText : K.text, font: 'inherit', fontSize: 14, fontWeight: primary ? 600 : 400, cursor: off ? 'default' : 'pointer', opacity: off ? 0.4 : 1, whiteSpace: 'nowrap', transition: K.ease });
  // 고르는 칸 안의 표지 — 최근 것부터
  const fan = (bs, n, w) => <span className="fan" style={{ height: Math.floor(w * 297 / 210) }}>{bs.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, n).map((b) => <TbCover key={b.id} pack={pack} no={b.cover.no} v={tbTint(b.cover)} book={tbBookOf(b, cats.find((c) => c.k === b.cat))} w={w} />)}</span>;
  const h1 = { margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.3px' };
  const crumbs = [['교재 제작', home], branch && [branch, () => { setSubject(''); setCatK(''); setOpenId(''); setRoundN(0); setStep(''); }], subject && [subject, () => { setCatK(''); setOpenId(''); setRoundN(0); setStep(''); }], cat && [cat.label, () => { setOpenId(''); setRoundN(0); setStep(''); }],
    set ? [nameOf(set), () => { setRoundN(0); setStep(''); }] : null, set && step !== 'cover' && (round || step) ? [(round ? round.n : nextN) + '차', () => setStep('')] : null, reading && [volName(set, reading), () => {}], step && [{ school: '학교 · 학년', type: '종류', scope: '범위', cover: '표지' }[step], () => {}]].filter(Boolean);
  const prev = { type: nae ? 'school' : '', scope: set ? (round || !nae ? '' : 'school') : 'type', cover: set ? '' : scoped ? 'scope' : 'type', school: '' }[step];
  // 뒤로 — 어디서든 바로 앞 화면으로 한 칸
  const back = reading ? () => setRead('') : step ? () => setStep(prev) : round ? () => setRoundN(0) : set ? () => setOpenId('') : cat ? () => setCatK('') : subject ? () => setSubject('') : branch ? () => setBranch('') : null;
  const foot = (text, label, off, go) => <div className="tbk-foot"><span style={{ fontSize: 14 }}>{text}</span><span style={{ flex: 1 }} /><button type="button" style={btn(false)} onClick={() => setStep(prev)}>이전</button><button type="button" disabled={off} style={btn(true, off)} onClick={go}>{label}</button></div>;

  return (
    <div data-root="" className="tbk" style={{ minHeight: '100vh', background: K.ground, color: K.text }}>
      <nav className="tbk-nav">
        {back && <button type="button" className="tbk-back" onClick={back}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>뒤로</button>}
        {crumbs.map(([t, go], i) => (
          <React.Fragment key={i}>
            {i > 0 && <span aria-hidden="true" style={{ color: K.grey }}>›</span>}
            {i === crumbs.length - 1 ? <span style={{ fontSize: i ? 14 : 17, fontWeight: i ? 600 : 700 }}>{t}</span>
              : <button type="button" onClick={() => { setRead(''); go(); }} style={{ border: 'none', background: 'transparent', padding: '6px 2px', font: 'inherit', fontSize: i ? 14 : 17, fontWeight: i ? 400 : 700, color: i ? K.muted : K.text, cursor: 'pointer' }}>{t}</button>}
          </React.Fragment>))}
      </nav>

      {reading && <TbReader key={set.id + round.n + read} pack={pack} set={asPaper()} vol={reading} coverBook={tbBookOf(set, cat, reading, tbRoundText(round.n, [reading]))} />}

      <main className="tbk-main" hidden={!!reading}>
        {!branch && (
          <section className="tbk-full"><h1 style={h1}>지점</h1>
            <div className="tbk-cats" style={{ marginTop: 16 }}>{Object.keys(TB_BRANCHES).map((b) => <button key={b} type="button" className="tbk-tile" onClick={() => setBranch(b)}><span className="tx"><b>{b}</b><span>{TB_BRANCHES[b].join(' · ')}</span></span>{fan(sets.filter((x) => x.branch === b), 4, 112)}</button>)}</div>
          </section>)}

        {branch && !subject && (
          <section className="tbk-full"><h1 style={h1}>과목</h1>
            <div className="tbk-subj" style={{ marginTop: 16 }}>{TB_SUBJECTS.map((s) => <button key={s} type="button" className="tbk-tile" onClick={() => setSubject(s)}><span className="tx"><b>{s}</b><span>{inPlace.filter((b) => b.subject === s).length}개</span></span>{fan(inPlace.filter((b) => b.subject === s), 2, 100)}</button>)}</div>
          </section>)}

        {subject && !cat && (
          <section className="tbk-full"><h1 style={h1}>카테고리</h1>
            <div className="tbk-cats" style={{ marginTop: 16 }}>
              {cats.map((c) => { const bs = mine.filter((b) => b.cat === c.k); return (
                <button key={c.k} type="button" className="tbk-tile tbk-cat" onClick={() => setCatK(c.k)}>
                  <span className="tx"><b>{c.label}</b><span>{bs.length}개</span></span>
                  {fan(bs, 3, 96)}
                </button>); })}
            </div>
          </section>)}

        {cat && !set && !step && (
          <section><h1 style={h1}>{cat.label}</h1>
            <div className="tbk-shelf" style={{ marginTop: 20 }}>
              <button type="button" className="tbk-new" onClick={start}><span aria-hidden="true">+</span>새 교재</button>
              {mine.filter((b) => b.cat === cat.k).map((b) => (
                <button key={b.id} type="button" className="tbk-book" onClick={() => enter(b)}>
                  <span className="cv"><TbMock pack={pack} no={b.cover.no} v={tbTint(b.cover)} book={tbBookOf(b, cat)} w={176} /></span>
                  <b>{nameOf(b)}</b>
                  <span>{b.rounds.length}차까지 · {Number(b.at.slice(5, 7))}월 {Number(b.at.slice(8, 10))}일{b.by ? ' · ' + b.by : ''}</span>
                </button>))}
            </div>
          </section>)}

        {cat && set && !round && !step && (
          <section>
            <div className="tbk-head"><h1 style={h1}>{nameOf(set)}</h1><span style={{ flex: 1 }} /><button type="button" style={btn(false)} onClick={() => edit('cover')}>표지 바꾸기</button><button type="button" style={Object.assign(btn(false), { color: K.neg })} onClick={del}>교재 지우기</button></div>
            <div className="tbk-shelf" style={{ marginTop: 20 }}>
              <button type="button" className="tbk-new" onClick={addRound}><span aria-hidden="true">+</span>{nextN}차</button>
              {set.rounds.map((x) => (
                <button key={x.n} type="button" className="tbk-book" onClick={() => setRoundN(x.n)}>
                  <span className="cv"><TbMock pack={pack} no={set.cover.no} v={tbTint(set.cover, x.n)} book={tbBookOf(set, cat, null, tbRoundText(x.n, x.vols))} w={176} /></span>
                  <b>{tbRoundText(x.n, x.vols, ' - ')}</b>
                  <span>{x.vols.length}권</span>
                </button>))}
            </div>
          </section>)}

        {cat && round && !step && (
          <section>
            <div className="tbk-head"><h1 style={h1}>{tbRoundText(round.n, round.vols, ' - ')}</h1><span style={{ flex: 1 }} />{set.rounds.length > 1 && <button type="button" style={Object.assign(btn(false), { color: K.neg })} onClick={dropRound}>{round.n}차 지우기</button>}</div>
            <div className="tbk-shelf" style={{ marginTop: 20 }}>
              {nae && <button type="button" className="tbk-new" onClick={() => edit('school')}><span aria-hidden="true">+</span>학교 · 학년</button>}
              {round.vols.map((v) => (
                <div key={v.who} className="tbk-vol">
                  <button type="button" className="cv" disabled={!scoped || !v.scope.length} aria-label={volName(set, v) + ' 펼쳐 보기'} onClick={() => setRead(v.who || '-')}><TbMock pack={pack} no={set.cover.no} v={tbTint(set.cover, round.n)} book={tbBookOf(set, cat, v, tbRoundText(round.n, [v]))} w={176} /></button>
                  <b>{volName(set, v)}</b>
                  {scoped && <React.Fragment>
                    <span className="sc">{tbKinds(v.scope) || '범위 없음'}</span>
                    <button type="button" disabled={!v.scope.length || !!busy} style={Object.assign(btn(true, !v.scope.length || !!busy), { width: '100%' })} onClick={() => pdf(v)}>{busy === (v.who || '-') ? 'PDF 만드는 중…' : 'PDF 다운로드'}</button>
                  </React.Fragment>}
                  <div className="act">{scoped && <button type="button" onClick={() => { setFirst(v.who); edit('scope'); }}>범위</button>}{round.vols.length > 1 && <button type="button" onClick={() => drop(v)}>빼기</button>}</div>
                </div>))}
            </div>
          </section>)}

        {cat && step === 'school' && (
          <section><h1 style={h1}>학교 · 학년</h1>
            {[['고등', order.filter((s) => /고$/.test(s))], ['중등', order.filter((s) => /중$/.test(s))]].map(([g, list]) => (
              <div key={g} style={{ marginTop: 20 }}>
                <div style={{ fontSize: 12, color: K.muted, marginBottom: 8 }}>{g}</div>
                <div className="tbk-schools">
                  {list.map((s) => (
                    <div key={s} className="tbk-sch" role="group" aria-label={s}><b>{s}</b>
                      {['1', '2', '3'].map((y) => { const k = s + ' ' + y, on = vols.some((v) => v.who === k), old = !!round && round.vols.some((v) => v.who === k); return <button key={y} type="button" disabled={old} aria-pressed={on} aria-label={s + ' ' + y + '학년'} className={on ? 'on' : ''} onClick={() => toggle(k)}>{y}학년</button>; })}
                    </div>))}
                </div>
              </div>))}
            {foot(vols.length + '권', set && !scoped ? '저장' : '다음', !vols.length || (!!round && vols.length === round.vols.length), () => (set ? (scoped ? (setFirst((vols.find((v) => !(round && round.vols.some((x) => x.who === v.who))) || {}).who || ''), setStep('scope')) : finish()) : setStep('type')))}
          </section>)}

        {cat && step === 'type' && (
          <section className="tbk-full"><h1 style={h1}>종류</h1>
            <div className="tbk-types" style={{ marginTop: 16 }}>
              {TB_TYPES.map((t) => <button key={t} type="button" aria-pressed={type === t} className={'tbk-tile' + (type === t ? ' on' : '')} onClick={() => { if (t !== type) setVols(vols.map((v) => ({ who: v.who, scope: [] }))); setType(t); setStep(tbReady(t, subject) ? 'scope' : 'cover'); }}><b>{t}</b></button>)}
            </div>
          </section>)}

        {cat && step === 'scope' && (
          <section><h1 style={Object.assign({}, h1, { marginBottom: 16 })}>범위</h1>
            <TbScope K={K} name={subject + ' ' + type} type={type} vols={vols} first={first} recent={recent} onChange={setVols} />
            {foot('', set ? '저장' : '다음', false, () => (set ? finish() : setStep('cover')))}
          </section>)}

        {cat && step === 'cover' && (
          <section className="tbk-two">
            <div>
              <h1 style={h1}>표지</h1>
              <div className="tbk-covers" style={{ marginTop: 16 }}>
                {pack.covers.filter((c) => tbCoverFits(c, subject)).map((c) => { const on = cover && cover.no === c.no, no = taken[c.no], t = on ? cover.v : tbBest(c.point, others); return (
                  <button key={c.no} type="button" disabled={!!no} aria-pressed={!!on} className={'tbk-cov' + (on ? ' on' : '')} onClick={() => setCover({ no: c.no, v: t })}>
                    <TbCover pack={pack} no={c.no} v={t} book={tbBookOf({ subject, type }, cat, seen, tbRoundText(set ? set.rounds[0].n : 1, vols[0] ? [vols[0]] : []))} w={132} /><span>{no ? no + '에서 사용 중' : c.name}</span>
                  </button>); })}
              </div>
            </div>
            <aside>
              {cover ? <React.Fragment>
                <div className="big"><TbCover pack={pack} no={cover.no} v={cover.v} book={tbBookOf({ subject, type }, cat, seen, tbRoundText(set ? set.rounds[0].n : 1, vols[0] ? [vols[0]] : []))} w={300} /></div>
                <div className="tbk-cols">{pack.covers.find((c) => c.no === cover.no).html.map((h, i) => <button key={i} type="button" className={cover.v === i ? 'on' : ''} aria-label={'색 ' + (i + 1)} aria-pressed={cover.v === i} onClick={() => setCover({ no: cover.no, v: i })}><TbCover pack={pack} no={cover.no} v={i} book={tbBookOf({ subject, type }, cat, seen, tbRoundText(set ? set.rounds[0].n : 1, vols[0] ? [vols[0]] : []))} w={58} /></button>)}</div>
              </React.Fragment> : <div className="none">표지를 고르세요.</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}><button type="button" style={btn(false)} onClick={() => setStep(prev)}>이전</button><button type="button" disabled={!cover} style={Object.assign(btn(true, !cover), { flex: 1 })} onClick={finish}>{set ? '저장' : '교재 만들기'}</button></div>
            </aside>
          </section>)}
      </main>
    </div>
  );
}

// ── 앱에 붙이는 자리 — DB(textbooks 표) · 표지(storage 버킷 'textbook') · PDF
// 표지의 짜임(HTML·CSS)은 앱에 싣고(assets/textbook-covers.js — scripts/textbook-covers.mjs 가 찍는다), 무거운 그림·글꼴(22MB)만 저장소에 두고 이 화면을 열 때 읽는다.
// 짜임을 저장소에 두지 않는 까닭: 저장소에 쓸 수 있는 사람이 화면에 코드를 심을 수 있게 된다.
const TB_ASSET = /\b[0-9a-f]{10}\.(?:jpg|webp|ttf)\b/g;
let tbPackReady = null;                                   // 한 번 읽은 표지는 앱이 켜져 있는 동안 다시 읽지 않는다
async function tbLoadPack() {
  if (!window.TB_COVERS) await new Promise((ok, no) => { const x = document.createElement('script'); x.src = 'assets/textbook-covers.js'; x.onload = ok; x.onerror = () => { x.remove(); no(new Error('표지 파일을 읽지 못했습니다.')); }; document.head.appendChild(x); });
  const raw = window.TB_COVERS, names = Array.from(new Set((raw.css + JSON.stringify(raw.covers)).match(TB_ASSET)));
  // 주소는 7일짜리. 같은 주소를 다시 써야 그림을 또 내려받지 않으므로 6일 동안 이 PC 에 적어 둔다
  let url = null; try { const x = JSON.parse(localStorage.getItem('tb_assets') || 'null'); if (x && x.until > Date.now() && names.every((n) => x.url[n])) url = x.url; } catch (e) { /* 못 읽으면 새로 받는다 */ }
  if (!url) {
    const { data, error } = await SB.storage.from('textbook').createSignedUrls(names, 7 * 86400); if (error) throw error;
    url = {}; data.forEach((x, i) => { if (x.signedUrl) url[names[i]] = x.signedUrl; });
    const none = names.filter((n) => !url[n]); if (none.length) throw new Error('표지 그림 ' + none.length + '개가 저장소에 없습니다.');
    try { localStorage.setItem('tb_assets', JSON.stringify({ until: Date.now() + 6 * 86400000, url })); } catch (e) { /* 못 적어도 된다 */ }
  }
  const put = (s) => s.replace(TB_ASSET, (n) => url[n]), css = put(raw.css), face = /@font-face \{[^}]*\}/g;
  const st = document.createElement('style'); st.textContent = (css.match(face) || []).join('\n'); document.head.appendChild(st);   // 글꼴은 문서에 걸어야 섀도 DOM 안에서도 쓰인다
  const sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(face, ''));
  return { sheet, covers: raw.covers.map((c) => Object.assign({}, c, { html: c.html.map(put) })) };
}
const tbRow = (s) => ({ id: s.id, branch: s.branch, subject: s.subject, cat: s.cat, type: s.type, cover: s.cover, rounds: s.rounds, made_by: s.by || '', at: s.at });
async function tbLoadSets() {
  const { data, error } = await SB.from('textbooks').select('id,branch,subject,cat,type,cover,rounds,made_by,at').order('at', { ascending: false }).limit(1000); if (error) throw error;
  return data.map((r) => ({ id: r.id, branch: r.branch, subject: r.subject, cat: r.cat, type: r.type, cover: r.cover, rounds: r.rounds, by: r.made_by, at: r.at }));
}
let tbSaving = Promise.resolve();                         // 저장은 차례로 — 먼저 누른 것이 나중 것을 덮지 않게
function tbSaveSets(list, was) {
  const put = list.filter((s) => was.indexOf(s) < 0).map(tbRow), del = was.filter((s) => !list.some((x) => x.id === s.id)).map((s) => s.id);
  const run = async () => {
    if (put.length) { const { error } = await SB.from('textbooks').upsert(put); if (error) throw error; }
    if (del.length) { const { error } = await SB.from('textbooks').delete().in('id', del); if (error) throw error; }
  };
  const p = tbSaving.then(run); tbSaving = p.catch(() => {}); return p;
}
/** 종이가 다 그려질 때까지 — 장수가 멈추고 글꼴과 표지 그림이 올 때까지 */
async function tbPaperReady(box) {
  let n = -1;
  for (let i = 0; i < 240; i++) {
    await document.fonts.ready; const k = box.current ? box.current.querySelectorAll('[data-sheet]').length : 0;
    const imgs = box.current ? Array.from(box.current.querySelectorAll('div')).filter((x) => x.shadowRoot).flatMap((x) => Array.from(x.shadowRoot.querySelectorAll('img'))) : [];
    if (k > 1 && k === n && imgs.every((x) => x.complete)) { const bad = imgs.find((x) => !x.naturalWidth); if (bad) throw new Error('표지 그림을 읽지 못했습니다. 인터넷 연결을 확인해 주세요.'); return; }
    n = k; await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('시간이 너무 오래 걸립니다. 다시 눌러 주세요.');
}
function TextbookLive({ dark, userName }) {
  const K = TT(dark);
  const [got, setGot] = useState(null);                   // { pack, rows }
  const [err, setErr] = useState('');
  const [job, setJob] = useState(null);                   // PDF 로 찍는 중인 권
  const paper = useRef(null);
  const load = () => { setErr(''); if (!tbPackReady) tbPackReady = tbLoadPack().catch((e) => { tbPackReady = null; throw e; }); Promise.all([tbPackReady, tbLoadSets()]).then(([pack, rows]) => setGot({ pack, rows }), (e) => setErr((e && e.message) || String(e))); };
  useEffect(load, []);   // eslint-disable-line
  const pdf = async (set, vol, name) => {
    setJob({ set, vol });
    try {
      await new Promise((r) => setTimeout(r, 50)); await tbPaperReady(paper);
      if (window.desktopSavePDF) { await window.desktopSavePDF(name.replace(/[\\/:*?"<>|]/g, ' ')); return; }
      const was = document.title; document.title = name.replace(/\.pdf$/, ''); window.print(); await new Promise((r) => setTimeout(r, 800)); document.title = was;
    } finally { setJob(null); }
  };
  if (err) return <div data-root="" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, background: K.ground, color: K.text, fontSize: 14 }}><div role="alert">교재를 불러오지 못했습니다. {err}</div><button type="button" onClick={load} style={{ height: 36, padding: '0 18px', border: 'none', borderRadius: K.rCtl, background: K.ink, color: K.inkText, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>다시 시도</button></div>;
  if (!got) return <div data-root="" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: K.ground }}><SlLoading /></div>;
  return (
    <React.Fragment>
      <TextbookApp dark={dark} userName={userName} pack={got.pack} first={got.rows} store={{ load: tbLoadSets, save: tbSaveSets, pdf }} />
      {job && ReactDOM.createPortal(<div ref={paper} className="tbk-print" data-nopop=""><TbPaper pack={got.pack} set={job.set} vol={job.vol} /></div>, document.body)}
    </React.Fragment>);
}
