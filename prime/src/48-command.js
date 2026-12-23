// 만능 검색창 (2026-12-23 사장님 — 시연 `design/command-search/` 을 보고 "앱에 넣어줘").
// **홈 맨 위의 검색창**(같은 날 사장님 — "컨트롤k말고 홈에 제일 위에 검색창 이쁘게". 단축키는 뺐다)이나 메뉴의 `검색` → 학생 · 반 · 시험 · 킵 · 회람 · 화면을 한 칸에서 찾아 그 자리로 바로 간다. **지금은 개발자만**(권한 키 'search').
// 읽기만 한다. 누가 무엇을 보는지는 두 겹 — 그 화면의 권한이 없으면 아예 안 읽고(cmdLoad), 읽는 것도 로그인한 사람의 권한(DB 정책)대로다.
// 가는 길은 LUCY 의 (바로가기)와 같다(08-root.js 의 goTo).

const CMD_ICON = 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l4.5 4.5';
const CMD_IC = { student: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0', phone: 'M6 3h4l1.5 5-2.500 2a12 12 0 0 0 5 5l2-2.500 5 1.500v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z', lucy: 'M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z' };
const CMD_HINT = '학생, 회람, 시험, 화면 찾기';

// ── 찾기 ── 초성(ㄱㅅㅇ) · 치는 중인 글자(김서 → 김선) · 띄어 쓴 여러 낱말 · 날짜 · 전화 뒷자리
const CMD_CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const CMD_JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
function cmdDec(ch) { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28] : null; }
/** 글자 하나 견주기 — t = 자료 글자, next = 그다음 글자, q = 친 글자, end = 친 글의 마지막 글자(아직 조합 중일 수 있다: '강' 은 '가온' 의 '가ㅇ') */
function cmdSame(t, next, q, end) {
  if (t === q) return true;
  const d = cmdDec(t); if (!d) return false;
  if (CMD_CHO.indexOf(q) >= 0) return CMD_CHO[d[0]] === q;
  const e = end && cmdDec(q); if (!e || d[0] !== e[0] || d[1] !== e[1]) return false;
  if (!e[2]) return true;
  const n = next && cmdDec(next); return !d[2] && !!n && CMD_CHO[n[0]] === CMD_JONG[e[2]];
}
/** text 안에서 q 의 자리 [처음, 끝) — 띄어쓰기는 무시한다. 없으면 null */
function cmdFind(text, q) {
  const s = String(text || ''), at = []; let t = '';
  for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) { at.push(i); t += s[i].toLowerCase().slice(0, 1); }
  for (let i = 0; i + q.length <= t.length; i++) {
    let ok = true;
    for (let j = 0; j < q.length && ok; j++) ok = cmdSame(t[i + j], t[i + j + 1], q[j], j === q.length - 1);
    if (ok) return [at[i], at[i + q.length - 1] + 1];
  }
  return null;
}
const cmdYmd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
/** 친 글 → { words, day }. '12/21' · '12월 21일' · '오늘' · '어제' 는 날짜로 뺀다(앞날이면 지난해) */
function cmdParse(text, today) {
  let day = ''; const [Y, M, D] = today.split('-').map(Number);
  const rest = String(text || '').normalize('NFC').toLowerCase()
    .replace(/(^|\s)(\d{1,2})\s*(?:월|[/.])\s*(\d{1,2})\s*일?(?=\s|$)/, (all, a, m, d) => { m = Number(m); d = Number(d); if (m < 1 || m > 12 || d < 1 || d > 31) return all; day = cmdYmd(new Date(m * 100 + d > M * 100 + D ? Y - 1 : Y, m - 1, d)); return a; })
    .replace(/(^|\s)(오늘|어제)(?=\s|$)/, (all, a, w) => { if (day) return all; day = cmdYmd(new Date(Y, M - 1, D - (w === '어제' ? 1 : 0))); return a; });
  return { words: rest.split(/\s+/).filter(Boolean), day };
}
/** 본문에서 그 낱말이 든 줄 — 낱말이 뒤쪽이면 앞을 자른다 */
function cmdSnip(body, w) {
  const line = String(body || '').split('\n').find((x) => cmdFind(x, w)); if (!line) return '';
  const s = line.trim(), p = (cmdFind(s, w) || [0])[0]; return (p > 24 ? '…' + s.slice(p - 16) : s).slice(0, 160);
}
/** 줄 하나의 점수 — 낱말이 전부 어딘가에 있어야 한다. 안 맞으면 null */
function cmdScore(it, words, day) {
  if (day && !(it.on && it.on(day))) return null;
  let n = day ? 60 : 0, snip = '';
  for (const w of words) {
    const t = cmdFind(it.title, w), num = /^[\d-]{3,}$/.test(w) ? w.replace(/-/g, '') : '';
    const tel = num.length >= 3 ? (it.tels || []).find((x) => x.replace(/\D/g, '').indexOf(num) >= 0) : '';
    if (t) n += (t[0] === 0 ? 100 : 60) + (t[1] - t[0] === it.title.length ? 40 : 0);
    else if (tel) { n += 90; snip = tel; }
    else if (it.sub && cmdFind(it.sub, w)) n += 30;
    else if (it.keys && cmdFind(it.keys, w)) n += 40;
    else { const s = w.length > 1 && it.body ? cmdSnip(it.body, w) : ''; if (!s) return null; n += 35; snip = s; }
  }
  return { score: n / (words.length + (day ? 1 : 0)) - (it.low || 0), snip };
}
const CMD_MAX = 5;
/** 찾은 줄들 — 묶음마다 다섯까지, 잘 맞는 묶음이 위. 회람(cir)은 서버가 찾아 온 것이라 늦게 와도 위의 줄이 밀리지 않게 아래에 둔다. 날짜를 쳤을 때만 그날 회람이 맨 위(올 때까지 아무 줄도 고르지 않는다). */
function cmdSearch(items, cir, cirTotal, q) {
  if (!q.words.length && !q.day) return [];
  const g = new Map(), put = (it, s) => { if (!g.has(it.kind)) g.set(it.kind, []); g.get(it.kind).push(Object.assign({}, it, { sub: s.snip || it.sub, score: s.score })); };
  items.forEach((it) => { const s = cmdScore(it, q.words, q.day); if (s) put(it, s); });
  // '서윤 상담' — 학생 이름 + 볼 것
  if (q.words.length > 1) items.forEach((it) => {
    if (!it.acts || it.kind !== '학생') return;
    const rest = q.words.filter((w) => !cmdFind(it.title, w)); if (!rest.length || rest.length === q.words.length) return;
    it.acts.forEach((a) => { if (rest.every((w) => w.length > 1 && cmdFind(a.title + ' ' + (a.keys || ''), w))) put(Object.assign({}, a, { kind: '바로 열기', key: it.key + a.key, title: it.title + ' ' + a.title, sub: [it.short, a.sub].filter(Boolean).join(' · '), sid: it.sid }), { score: 200 - (it.low || 0), snip: '' }); });
  });
  const newer = (a, b) => (b.at || '').localeCompare(a.at || ''), best = (l) => Math.max.apply(null, l.map((r) => r.score));   // 시험은 늘 최근 것부터
  const out = Array.from(g.values()).sort((a, b) => best(b) - best(a)).map((l) => l.sort((a, b) => (a.kind === '시험' && newer(a, b)) || b.score - a.score || newer(a, b)));
  const rows = cir.map((it) => { const s = cmdScore(it, q.words, q.day); return Object.assign({}, it, { sub: (s && s.snip) || it.sub }); });
  if (rows.length) { if (q.day) out.unshift(rows); else out.push(rows); }
  return out.flatMap((l) => l.slice(0, CMD_MAX).map((r, i) => (i ? r : Object.assign({}, r, { more: r.kind === '회람' ? Math.max(cirTotal, l.length) : l.length }))));
}

// ── 자료 ── 처음 열 때 읽고 3분 동안 다시 쓴다
let CMD_BASE = null, CMD_RECENT = [];
const CMD_DETAIL = new Map();
const cmdMd = (ymd) => { const p = String(ymd || '').slice(0, 10).split('-'); return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) : ''; };
const cmdTitle = (t) => String(t || '').replace(/^\d{4}학년도\s*/, '');
const cmdSubj = (c) => (waIsEnglish(c, '수학') ? '수학' : '영어');
async function cmdLoad(can) {
  const none = Promise.resolve([]), hasAca = can('roster') || can('attend') || can('weeklyadmin') || can('counsel');
  const [students, classes, tests, notes] = await Promise.all([
    hasAca ? aiPaged(() => SB.from('aca_student').select('s_id,name,grade,school,state,class_ids,s_hp,p_hp1,p_hp2,hist').order('s_id')) : none,
    hasAca ? aiPaged(() => SB.from('aca_class').select('c_id,name,subject,subjects,teachers,timetable_text,is_admin,active,deleted').order('c_id')) : none,
    can('weeklyadmin') ? aiPaged(() => SB.from('weekly_tests').select('id,title,week_start,teacher,range_text,class_ids').order('week_start', { ascending: false }).order('id')) : none,
    can('keep') ? aiPaged(() => SB.from('keep_notes').select(KP_SEL).is('trashed_at', null).order('updated_at', { ascending: false }).order('id')) : none,
  ]);
  return { students, classes, tests, notes: notes.map(kpShape) };
}
/** 시험의 종류·날짜 — 시험지 본문 칸(payload)에 들어 있어 읽는 데 몇 초 걸린다(실측 4초). 그래서 나머지를 먼저 띄우고 이것은 뒤에 채운다 */
async function cmdTestKinds(tests) {
  const m = new Map((await aiPaged(() => SB.from('weekly_tests').select('id,form:payload->>form,kind:payload->>kind,day:payload->>day').order('id'))).map((t) => [t.id, t]));
  return tests.map((t) => Object.assign({}, t, m.get(t.id)));
}
/** 자료를 새로 읽는다(3분 안이면 있던 것, 읽는 중이면 그것을 같이 기다린다). onKinds = 시험 종류까지 채워지면 한 번 더 */
let CMD_WAIT = null;
function cmdFresh(who, can, onKinds) {
  if (CMD_BASE && CMD_BASE.who === who && Date.now() - CMD_BASE.t < 180000) return Promise.resolve(CMD_BASE.data);
  if (!CMD_WAIT || CMD_WAIT.who !== who) {
    const put = (data) => { CMD_BASE = { who, t: Date.now(), data }; return data; }, w = { who };
    w.first = cmdLoad(can).then(put);
    w.kinds = w.first.then((data) => (data.tests.length ? cmdTestKinds(data.tests).then((tests) => put(Object.assign({}, data, { tests }))) : data));
    w.kinds.catch(() => {}).then(() => { if (CMD_WAIT === w) CMD_WAIT = null; });
    CMD_WAIT = w;
  }
  if (onKinds) CMD_WAIT.kinds.then(onKinds, () => {});
  return CMD_WAIT.first;
}
const cmdTel = (v) => String(v || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
function cmdItems(base, can) {
  const cls = new Map(base.classes.filter((c) => !c.deleted && !c.is_admin && c.active > 0 && !RS_HIDDEN.test(c.name || '')).map((c) => [c.c_id, c])), kids = new Map(), out = [];
  const tests = base.tests.slice().sort((a, b) => String(b.day || b.week_start).localeCompare(String(a.day || a.week_start))), today = bkTodayKey();
  const lastTest = (cid) => tests.find((t) => (t.class_ids || []).indexOf(cid) >= 0 && String(t.day || t.week_start) <= today);
  const clsActs = (c, name) => {   // 반(또는 그 반에서 본 학생)에서 갈 곳 — 시험 관리·출석부는 영어·수학 반만 다룬다
    if (!waIsEnglish(c)) return [];
    const go = { cid: c.c_id, subject: cmdSubj(c), branch: waBranchOf(c) }, t = can('weeklyadmin') && lastTest(c.c_id);
    return [t && { key: '|t' + c.c_id, ic: HOME_WTADMIN_ICON, title: '시험 성적', keys: '주간테스트 점수', view: 'test', go: Object.assign({ view: 'wtadmin', testId: t.id }, go) },
      can('attend') && { key: '|a' + c.c_id, ic: HOME_ATTEND_ICON, title: '출석부', keys: '출결 결석', view: 'attend', go: Object.assign({ view: 'attend' }, go, name ? { name } : {}) }].filter(Boolean);
  };
  base.students.forEach((s) => {
    const cs = (s.class_ids || []).filter((id) => rsStarted(s, id)).map((id) => cls.get(id)).filter(Boolean), [p1, p2, hp] = [s.p_hp1, s.p_hp2, s.s_hp].map(cmdTel), tels = [p1, p2, hp].filter(Boolean);
    if (s.state === '재원') cs.forEach((c) => { if (!kids.has(c.c_id)) kids.set(c.c_id, []); kids.get(c.c_id).push(s.name); });
    const acts = [can('roster') && { key: '|i', ic: HOME_ROSTER_ICON, title: '학생 정보', view: '', go: { view: 'roster', sid: s.s_id } }, can('counsel') && { key: '|c', ic: HOME_COUNSEL_ICON, title: '상담기록', view: 'counsel', go: { view: 'counsel', sid: s.s_id } }].filter(Boolean)
      .concat(cs.flatMap((c) => clsActs(c, s.name).map((a) => Object.assign(a, { sub: c.name }))));
    if (!acts.length) return;
    const short = [s.school, s.grade].filter(Boolean).join(' ');
    out.push({ key: 's' + s.s_id, kind: '학생', ic: CMD_IC.student, title: s.name || '', short, state: s.state === '재원' ? '' : s.state, sub: [short].concat(cs.map((c) => c.name)).filter(Boolean).join(' · '), low: s.state === '재원' ? 0 : 50, tels, sid: s.s_id, stu: s, classes: cs, go: acts[0].go,
      acts: acts.concat(can('roster') ? [['학부모 번호 복사', p1], ['학부모 번호 복사', p2], ['학생 번호 복사', hp]].filter((x) => x[1]).map((x, i) => ({ key: '|p' + i, ic: CMD_IC.phone, title: x[0], keys: '전화', sub: x[1], copy: x[1] })) : []) });
  });
  cls.forEach((c) => {
    const acts = (can('roster') ? [{ key: '|r', ic: HOME_ROSTER_ICON, title: '전체명단', view: '', go: { view: 'roster', cid: c.c_id } }] : []).concat(clsActs(c)), n = (kids.get(c.c_id) || []).length;
    if (acts.length && n) out.push({ key: 'c' + c.c_id, kind: '반', ic: HOME_ROSTER_ICON, title: c.name, sub: [(c.teachers || []).join('·'), n + '명', rsTimeShort(c.timetable_text)].filter(Boolean).join(' · '), cls: c, kids: kids.get(c.c_id), acts, go: acts[0].go });
  });
  tests.forEach((t) => (t.class_ids || []).forEach((id) => {
    const c = cls.get(id); if (!c || !waIsEnglish(c)) return;
    out.push({ key: 't' + t.id + '|' + id, kind: '시험', ic: HOME_WTADMIN_ICON, title: cmdTitle(t.title), sub: [c.name, t.teacher].filter(Boolean).join(' · '), keys: waWeekName(t.week_start), body: t.range_text || '', at: t.day || t.week_start, test: t, cls: c, on: (d) => t.day === d,
      go: { view: 'wtadmin', cid: id, subject: cmdSubj(c), branch: waBranchOf(c), testId: t.id } });
  }));
  base.notes.forEach((n) => {
    const text = [n.body].concat(kpItems(n.items).map((x) => x.text)).filter((x) => String(x || '').trim()).join('\n'), first = text.split('\n')[0] || '';
    out.push({ key: 'k' + n.id, kind: '킵', ic: HOME_KEEP_ICON, title: (n.title || '').trim() || first || '사진', sub: (n.title || '').trim() ? first : '', body: text, at: n.updated_at, note: n, go: { view: 'keep', id: n.id } });
  });
  return out;
}
const cmdCir = (x) => ({ key: 'r' + x.src + x.at + x.author + x.title, kind: '회람', ic: HOME_CIRCULAR_ICON, title: cmdMd(x.at) + ' ' + (x.title || '제목 없음'), sub: x.author || '이름 없음', body: x.body || '', at: x.at || '', on: (d) => String(x.at).slice(0, 10) === d, cir: x, go: { view: 'circular', src: x.src, at: x.at || '', author: x.author || '', title: x.title || '' } });
/** 회람은 서버가 찾는다 — 볼 수 있는 것만 오고 읽음으로 남지 않는다(circular_search). 쓴 사람 이름은 따로 물어 합친다. */
async function cmdCirAsk(q) {
  const ask = async (words, author) => aiQ(await SB.rpc('circular_search', { p_box: 'all', p_q: words.join(' '), p_author: author || '', p_receiver: '', p_from: q.day || null, p_to: q.day || null, p_unread: false, p_limit: CMD_MAX }));
  const names = q.words.length <= 2 ? q.words.filter((w) => /^[가-힣]{2,4}$/.test(w)) : [];
  const rs = await Promise.all([ask(q.words)].concat(names.map((w) => ask(q.words.filter((x) => x !== w), w)))), seen = {}, rows = [];
  rs.forEach((r) => (r.rows || []).forEach((x) => { const it = cmdCir(x); if (!seen[it.key]) { seen[it.key] = 1; rows.push(it); } }));
  rows.sort((a, b) => b.at.localeCompare(a.at));
  return { rows, total: Math.max.apply(null, rs.map((r) => r.total || 0)) };
}
const cmdAskable = (q) => !!(q.day || q.words.join('').length > 1) && !q.words.some((w) => /[ㄱ-ㅎㅏ-ㅣ]/.test(w) || /^[\d-]{3,}$/.test(w));

/** 고른 줄의 자세한 것 — 1분 동안 다시 쓴다 */
async function cmdDetail(it, can) {
  if (it.sid != null) {
    const [sc, cn, at] = await Promise.all([
      can('weeklyadmin') ? SB.from('weekly_scores').select('test_id,klass,score,excluded').eq('s_id', it.sid).limit(500).then(aiQ) : null,
      can('counsel') ? SB.from('aca_counsel').select('cs_date,p_name,cs_cont').eq('s_id', it.sid).order('cs_date', { ascending: false }).order('cns_id', { ascending: false }).limit(3).then(aiQ) : null,
      can('attend') ? SB.from('attendance').select('day,value').eq('s_id', it.sid).gte('day', bkTodayKey().slice(0, 8) + '01').limit(300).then(aiQ) : null,
    ]);
    return { sc, cn, at };
  }
  if (it.test) return { sc: aiQ(await SB.from('weekly_scores').select('klass,student,score,excluded').eq('test_id', it.test.id).eq('klass', it.cls.name).limit(500)) };
  return null;
}
const cmdNum = (r) => (r.excluded || r.score === '' || r.score == null || isNaN(Number(r.score)) ? null : Number(r.score));
/** 학생 성적 → 그래프 묶음. 과목마다, 수학은 종류마다 따로(섞지 않는다). 최근 여덟 번 · 많아야 둘 */
function cmdSeries(sc, tests, classes) {
  const tb = new Map(tests.map((t) => [t.id, t])), cb = new Map(classes.map((c) => [c.c_id, c])), g = {};
  (sc || []).forEach((r) => {
    const t = tb.get(r.test_id), v = cmdNum(r); if (!t || v == null) return;
    const math = (t.class_ids || []).some((id) => waIsEnglish(cb.get(id), '수학')), k = math ? '수학 ' + mfForm(mfTypeOf(t)).label : '영어 주간테스트';
    (g[k] = g[k] || []).push({ at: t.day || t.week_start, v });
  });
  return Object.keys(g).map((k) => ({ name: k, pts: g[k].sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-8) })).sort((a, b) => String(b.pts[b.pts.length - 1].at).localeCompare(String(a.pts[a.pts.length - 1].at))).slice(0, 2);
}

// ── 그리기 ──
function CmdMark({ text, words }) {
  const s = String(text || ''), r = words.map((w) => cmdFind(s, w)).filter(Boolean).sort((a, b) => a[0] - b[0]), out = []; let p = 0;
  r.forEach(([a, b], i) => { if (a < p) return; out.push(s.slice(p, a), <mark key={i}>{s.slice(a, b)}</mark>); p = b; });
  return <React.Fragment>{out}{s.slice(p)}</React.Fragment>;
}
function CmdChart({ pts }) {
  const W = 300, H = 108, n = pts.length, vs = pts.map((p) => p.v), lo = Math.min.apply(null, vs) - 6, hi = Math.max.apply(null, vs.concat(100)), x = (i) => (n === 1 ? W / 2 : 15 + (i * (W - 30)) / (n - 1)), y = (v) => H - 26 - ((v - lo) / (hi - lo)) * (H - 46);
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} width="100%" style={{ display: 'block' }} role="img" aria-label={pts.map((p) => cmdMd(p.at) + ' ' + p.v + '점').join(', ')}>
      <path d={pts.map((p, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(p.v)).join('')} fill="none" stroke="var(--hue)" strokeWidth="2" />
      {pts.map((p, i) => <g key={i}><circle cx={x(i)} cy={y(p.v)} r="2.5" fill="var(--hue)" /><text x={x(i)} y={y(p.v) - 8} fontSize="11" textAnchor="middle" fill="var(--text)" fontWeight={i === n - 1 ? 700 : 400}>{p.v}</text><text x={x(i)} y={H - 4} fontSize="10" textAnchor="middle" fill="var(--muted)">{cmdMd(p.at)}</text></g>)}
    </svg>
  );
}
function CmdPreview({ it, stu, base, can, words, dark }) {
  const K = TT(dark), id = it ? (it.sid != null ? 's' + it.sid : it.test ? it.key : '') : '';
  const [d, setD] = useState({ id: '' });
  useEffect(() => {
    if (!id) return; const old = CMD_DETAIL.get(id);
    if (old && Date.now() - old.t < 60000) { setD(old); return; }
    let live = true; const w = setTimeout(() => { cmdDetail(it, can).then((v) => { const o = Object.assign({ id, t: Date.now() }, v); CMD_DETAIL.set(id, o); if (live) setD(o); }, (e) => { if (live) setD({ id, err: e.message }); }); }, 120);
    return () => { live = false; clearTimeout(w); };
  }, [id]);
  if (!it) return null;
  const got = d.id === id ? d : null, bad = got && got.err ? <div style={{ color: 'var(--neg)', marginTop: 16 }}>불러오지 못했습니다 — {got.err}</div> : null;
  const facts = (o) => <dl>{o.filter((x) => x[1]).map((x, i) => <React.Fragment key={i}><dt>{x[0]}</dt><dd className="num">{x[1]}</dd></React.Fragment>)}</dl>;
  if (it.sid != null) {
    const s = stu ? stu.stu : {}, only = it.view || '', series = got && got.sc ? cmdSeries(got.sc, base.tests, base.classes) : [], abs = got && got.at ? got.at.filter((x) => atdIsAbs(x.value)).length : null, cn = (got && got.cn) || [];
    return (<div><h2>{s.name}</h2>
      {!only && facts([['상태', s.state === '재원' ? '' : s.state], ['학교', [s.school, s.grade].filter(Boolean).join(' ')], ['반', stu.classes.map((c) => c.name).join(', ')], ['담임', Array.from(new Set(stu.classes.flatMap((c) => c.teachers || []))).join(', ')], ['학부모', can('roster') && [s.p_hp1, s.p_hp2].filter(Boolean).map(cmdTel).join(', ')], ['학생', can('roster') && cmdTel(s.s_hp)]])}
      {(!only || only === 'attend') && abs != null && facts([['이번 달 결석', abs + '회']])}
      {(!only || only === 'test') && series.map((g) => <React.Fragment key={g.name}><h3>{g.name}</h3><CmdChart pts={g.pts} /></React.Fragment>)}
      {(!only || only === 'counsel') && cn.length > 0 && <h3>{only ? '상담기록' : '최근 상담'}</h3>}
      {(!only || only === 'counsel') && cn.slice(0, only ? 3 : 1).map((r, i) => <div className="cmd-log" key={i}><small className="num">{cmdMd(r.cs_date)} · {r.p_name}</small><p>{aiTidy(String(r.cs_cont || '')) || '내용 없음'}</p></div>)}
      {bad}</div>);
  }
  if (it.test) {
    const l = got && got.sc ? got.sc.map((r) => ({ n: r.student, v: cmdNum(r) })).filter((r) => r.v != null).sort((a, b) => b.v - a.v) : [];
    return (<div><h2>{it.title}</h2>
      {facts([['반', it.cls.name], ['범위', it.test.range_text], ['반 평균', l.length ? Math.round(l.reduce((a, r) => a + r.v, 0) / l.length * 10) / 10 : ''], ['응시', got && got.sc ? l.length + '명' : '']])}
      {l.length > 0 && <h3>점수</h3>}{l.map((r) => <div key={r.n} className="num" style={{ display: 'flex', justifyContent: 'space-between' }}><span>{r.n}</span><span>{r.v}</span></div>)}{bad}</div>);
  }
  if (it.cls) return (<div><h2>{it.cls.name}</h2>{facts([['담임', (it.cls.teachers || []).join(', ')], ['수업', rsTimeShort(it.cls.timetable_text)]])}<h3>학생 {it.kids.length}명</h3>{it.kids.map((n, i) => <div key={i}>{n}</div>)}</div>);
  if (it.cir) return (<div><h2>{it.cir.title || '제목 없음'}</h2><small className="num">{it.cir.at} · {it.cir.author || '이름 없음'}</small><div className="cmd-body">{String(it.cir.body || '').split('\n').map((x, i) => <div key={i}>{x ? <CmdMark text={x} words={words} /> : ' '}</div>)}</div></div>);
  if (it.note) { const n = it.note; return (<div>{n.title.trim() && <h2>{n.title}</h2>}<div className="cmd-note" style={{ background: kpBg(n.color, dark, K) }}>{n.body}{kpItems(n.items).map((x) => <div key={x.id} style={{ textDecoration: x.done ? 'line-through' : 'none', opacity: x.done ? 0.6 : 1 }}>{x.text}</div>)}{n.photos.length > 0 && <div>사진 {n.photos.length}장</div>}</div></div>); }
  return <h2>{it.ask || it.title}</h2>;
}

/** 홈 맨 위의 검색창 — 누르면 그 자리에서 아래로 결과가 펼쳐진다(누른 자리를 onOpen 에 넘긴다) */
function HomeSearch({ onOpen }) {
  return (
    <button className="home-find" aria-label="검색" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpen({ left: r.left, top: r.top, width: r.width }); }}>
      <svg viewBox="0 0 24 24"><path d={CMD_ICON}></path></svg><span>{CMD_HINT}</span>
    </button>
  );
}
/** open = false | true(메뉴에서 — 화면 가운데) | { left, top, width }(홈 검색창 자리) */
function CommandSearch({ dark, perms, userName, open, setOpen, goTo, setView, onSettings, onAsk }) {
  // 처음 열 때 기다리지 않게 뒤에서 미리 읽어 둔다 — 로그인 직후에는 홈이 자료를 읽느라 바빠 몇 초 걸린다(실측 5초)
  useEffect(() => { const t = setTimeout(() => cmdFresh(perms + '|' + userName, (k) => permAllows(perms, k, userName)).catch(() => {}), 1500); return () => clearTimeout(t); }, []);
  return open ? <CommandWindow dark={dark} perms={perms} userName={userName} at={open === true ? null : open} onClose={() => setOpen(false)} goTo={goTo} setView={setView} onSettings={onSettings} onAsk={onAsk} /> : null;
}
function CommandWindow({ dark, perms, userName, at: spot, onClose, goTo, setView, onSettings, onAsk }) {
  const can = (k) => permAllows(perms, k, userName), who = perms + '|' + userName, today = bkTodayKey();
  const [base, setBase] = useState(CMD_BASE && CMD_BASE.who === who ? CMD_BASE.data : null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [cir, setCir] = useState({ of: '', rows: [], total: 0 });
  const [sel, setSel] = useState('');            // 고른 줄의 key — 빈 값 = 맨 위
  const [stu, setStu] = useState(null);          // → 로 들어간 학생·반 { it, back }
  const [copied, setCopied] = useState('');
  const inp = useRef(null), list = useRef(null), box = useRef(null);
  const [pos, setPos] = useState(spot && window.innerWidth > 760 ? spot : null);   // 창 크기가 바뀌면 검색창 자리도 달라지므로 가운데로
  useEffect(() => { if (!pos) return; const f = () => setPos(null); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, [pos]);

  // 닫으면 글을 치던 칸으로만 돌아간다
  useEffect(() => { const old = document.activeElement; inp.current.focus(); return () => { if (old && /^(INPUT|TEXTAREA)$/.test(old.tagName) && document.contains(old)) old.focus({ preventScroll: true }); }; }, []);
  useEffect(() => {
    let live = true; const put = (data) => { if (live) { setBase(data); setErr(''); } };
    cmdFresh(who, can, put).then(put, (e) => { if (live) setErr('불러오지 못했습니다 — ' + e.message); });
    return () => { live = false; };
  }, []);
  const items = React.useMemo(() => (base ? cmdItems(base, can) : []), [base]);
  const apps = React.useMemo(() => [['home', '홈', HOME_RAIL_ICONS.home]].concat(homeRailItems(perms, userName).items, [['settings', '설정', HOME_SETTINGS_ICON]]).map((a) => ({ key: 'v' + a[0], kind: '화면', ic: a[2], title: a[1], sub: '', app: a[0] })), []);

  const q = cmdParse(text, today), qk = JSON.stringify(q), askable = !stu && can('circular') && cmdAskable(q);
  useEffect(() => {
    if (!askable) return; let live = true;
    const w = setTimeout(() => cmdCirAsk(q).then((r) => { if (live) { setCir(Object.assign({ of: qk }, r)); setErr(''); } }, (e) => { if (live) { setCir({ of: qk, rows: [], total: 0 }); setErr('회람을 찾지 못했습니다 — ' + e.message); } }), 220);
    return () => { live = false; clearTimeout(w); };
  }, [qk, askable]);
  const wait = askable && cir.of !== qk;
  // 새 답이 올 때까지는 앞 답 가운데 지금 글에도 맞는 것만 둔다
  const cirRows = !askable ? [] : wait ? cir.rows.filter((x) => cmdScore(x, q.words, q.day)) : cir.rows;
  const canAsk = !!onAsk && !stu && !!text.trim();
  const rows = stu ? stu.it.acts.filter((a) => q.words.every((w) => cmdFind(a.title + ' ' + (a.keys || '') + ' ' + (a.sub || ''), w))).map((a) => Object.assign({ sid: stu.it.sid, cls: stu.it.cls, kids: stu.it.kids, kind: '' }, a))
    : text.trim() ? cmdSearch(items.concat(apps), cirRows, wait ? 0 : cir.total, q).concat(canAsk ? [{ key: 'lucy', kind: 'LUCY', ic: CMD_IC.lucy, title: '“' + text.trim() + '” LUCY 에게 묻기', sub: '', ask: text.trim() }] : [])
      : CMD_RECENT.filter((r) => r.who === who).map((r) => Object.assign({}, items.find((x) => x.key === r.it.key) || r.it, { kind: '최근' })).concat(apps);
  // 아직 찾는 중인데 맨 위가 'LUCY 에게 묻기' 뿐이면 고르지 않는다 — 엔터가 엉뚱하게 질문이 된다
  const at0 = rows.findIndex((r) => r.key === sel), at = at0 >= 0 ? at0 : rows.length && !((wait || !base) && rows[0].ask) && !(wait && q.day) ? 0 : -1, cur = at >= 0 ? rows[at] : null;
  const type = (v) => { setText(v); setSel(''); setCopied(''); if (list.current) list.current.scrollTop = 0; };
  const enter = () => { if (stu || !cur || !cur.acts) return false; setStu({ it: cur, back: text }); type(''); inp.current.focus(); return true; };
  const leave = () => { const b = stu; setStu(null); setText(b.back); setSel(b.it.key); };
  const move = (n) => { if (!rows.length) return; const i = (at + n + rows.length) % rows.length; setSel(rows[i].key); setTimeout(() => { const e = list.current && list.current.querySelector('[aria-selected="true"]'); if (!e) return; if (i === 0) list.current.scrollTop = 0; else e.scrollIntoView({ block: 'nearest' }); }, 0); };
  const run = (r) => {
    if (!r) return;
    if (r.copy) { navigator.clipboard.writeText(r.copy).then(() => { setCopied(r.key); setTimeout(onClose, 700); }, () => setErr('복사하지 못했습니다')); return; }
    onClose();
    if (r.ask) { onAsk(r.ask); return; }
    if (r.app) { if (r.app === 'settings') onSettings(); else setView(r.app); return; }
    const it = stu ? stu.it : r.sid != null && !r.acts ? items.find((x) => x.key === 's' + r.sid) : r;
    if (it) CMD_RECENT = [{ who, it }].concat(CMD_RECENT.filter((x) => x.it.key !== it.key || x.who !== who)).slice(0, 5);
    goTo(r.go);
  };
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.isComposing || e.keyCode === 229) return;   // 한글을 조합하는 중의 엔터·방향키는 글자를 끝내는 것이다
    const k = e.key, typing = e.target === inp.current;
    if (k === 'Escape') { if (stu) leave(); else onClose(); }
    else if (k === 'ArrowDown') move(1); else if (k === 'ArrowUp') move(-1);
    else if (k === 'Enter' && typing) { if (!e.repeat) run(cur); }
    else if (k === 'ArrowRight' && typing && inp.current.selectionStart === text.length && enter()) {}
    else if (k === 'Tab') { if (!e.shiftKey) enter(); inp.current.focus(); }
    else if (stu && !text && typing && (k === 'Backspace' || k === 'ArrowLeft')) leave();
    else return;
    e.preventDefault(); e.stopPropagation();   // 뒤에 있는 화면·LUCY 창이 같은 키에 닫히지 않게
  };
  useEffect(() => { const h = (e) => keys.current(e); window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, []);

  const pstu = cur && cur.sid != null ? items.find((x) => x.key === 's' + cur.sid) : null;
  return (
    <div className="cmd-dim" data-noprint="" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'cmd' + (pos ? ' at' : '')} data-nopop={pos ? '' : undefined} style={pos ? Object.assign({ '--cmd-h': Math.min(480, window.innerHeight - pos.top - 74) + 'px' }, pos) : undefined} ref={box} role="dialog" aria-modal="true" aria-label="검색">
        <div className="cmd-in">
          <svg viewBox="0 0 24 24"><path d={CMD_ICON}></path></svg>
          {stu && <button className="cmd-who" tabIndex={-1} onClick={() => { leave(); inp.current.focus(); }}>{stu.it.title}</button>}
          <input ref={inp} value={text} onChange={(e) => type(e.target.value)} placeholder={stu ? '' : CMD_HINT} autoComplete="off" autoCorrect="off" spellCheck={false} role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={cur ? 'cmd-' + at : undefined} aria-label="검색" />
          <button className="cmd-x" tabIndex={-1} aria-label="닫기" onClick={onClose}><kbd>esc</kbd><span>닫기</span></button>
        </div>
        <div className="cmd-cols" data-nopop="">
          <div className="cmd-list" id="cmd-list" ref={list} role="listbox" aria-label="찾은 것">
            {err && <div className="cmd-err">{err}</div>}
            {rows.map((r, i) => (
              <React.Fragment key={r.kind + r.key}>
                {r.kind && r.kind !== 'LUCY' && (!i || rows[i - 1].kind !== r.kind) && <div className="cmd-gh">{r.kind}{r.more > CMD_MAX ? ' ' + r.more : ''}</div>}
                <div id={'cmd-' + i} role="option" aria-selected={i === at} className="cmd-row" onMouseMove={() => { if (i !== at) setSel(r.key); }} onMouseDown={(e) => e.preventDefault()} onClick={() => run(r)}>
                  <svg viewBox="0 0 24 24"><path d={r.ic}></path></svg>
                  <div><strong>{copied === r.key ? '복사했습니다' : r.ask ? r.title : <CmdMark text={r.title} words={q.words} />}</strong>{(r.sub || r.state) && <small className="num">{r.state && r.state + (r.sub ? ' · ' : '')}<CmdMark text={r.sub} words={q.words} /></small>}</div>
                  {r.acts && <button className="cmd-more" tabIndex={-1} aria-label={r.title + ' 더 보기'} onClick={(e) => { e.stopPropagation(); setStu({ it: r, back: text }); type(''); inp.current.focus(); }}><kbd>→</kbd></button>}<kbd>↵</kbd>
                </div>
              </React.Fragment>
            ))}
            {(wait || (!base && !err)) && <div className="cmd-wait">찾는 중…</div>}
            {!rows.length && !wait && base && <div className="cmd-wait">없습니다</div>}
          </div>
          <div className="cmd-pre" key={cur ? cur.key : ''}><CmdPreview it={cur && cur.sid != null && !pstu ? null : cur} stu={pstu} base={base || { tests: [], classes: [] }} can={can} words={q.words} dark={dark} /></div>
        </div>
      </div>
    </div>
  );
}
