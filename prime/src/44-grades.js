// 성적관리 — 홈 앱 (2026-12-18 사장님 — "성적관리 어플도 만들어야해", "학교 시험으로 해야해").
// 학교 시험(중간·기말) 성적만 다룬다. 아카에는 성적 API 가 없어 우리 표(school_exams · school_exam_results — 학교시험 레포트와 같은 줄)에 쌓는다.
// 학생이 시험종료후상담에서 적은 점수가 같은 줄이라 저절로 보이고 **바꿀 수 없다**(사장님 — "무조건 학생이 적은것대로"). 그 밖의 점수·등급은 여기서 적는다(school_score_save).
// 강사는 본인 과목만 적고 나머지는 보기만 한다 — 화면과 서버가 같은 규칙. 개발자·관리자·강사만 본다 — 조교·PD·제작자에게는 열지 않는다(같은 날 사장님 — "피디도 보면 안돼").

// 고2 는 물리·화학을 같은 시험 기간에 따로 본다(사장님 성적 시트 실측) — 과학 하나로는 두 점수가 겹쳐서 나눈다
const GR_SUBJECTS = ['영어', '수학', '국어', '과학', '물리', '화학'];
const grMain = (sj) => (sj === '물리' || sj === '화학' ? '과학' : sj);   // 담당과목은 아카에 '과학' 으로만 있다
const grKey = (x) => x.year + '|' + x.term + '|' + x.exam;
const grLabel = (x) => x.year + '년 ' + x.term + '학기 ' + x.exam;
const grOrd = (x) => x.year * 10 + x.term * 2 + (x.exam === '기말' ? 1 : 0);
/** 적을 수 있는 시험 — 올해 치른(치르는 중인) 시험만, 가까운 것부터(2026-12-18 사장님 — "작년껀 다 빼"). 새해 첫 시험(4월) 전에는 올해 것이 없으므로 지난해 것을 보여 준다 */
function grExams(day) {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), [yy, mm] = m < 4 ? [y - 1, 12] : [y, m];
  return [[11, 2, '기말'], [9, 2, '중간'], [6, 1, '기말'], [4, 1, '중간']].filter((x) => mm >= x[0]).map(([, term, exam]) => ({ year: yy, term, exam }));
}
/** 지금 학년인 학생이 그 해에 몇 학년이었나 — 학교가 달랐던 해(고1의 작년)는 ''. 서버의 school_grade_at 과 같은 규칙(학년은 3월에 바뀐다) */
function grGradeAt(grade, year, day) {
  const m = /^([중고])([1-3])$/.exec(grade || ''); if (!m) return '';
  const now = Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) <= 2 ? 1 : 0), n = Number(m[2]) - (now - year);
  return n >= 1 && n <= 3 ? m[1] + n : '';
}
/** 등급 칸 — 고등학교만. 2025년 고1부터 5등급제, 그 전 입학은 9등급제 */
function grRatings(gradeThen, year) {
  if (!/^고[1-3]$/.test(gradeThen || '')) return 0;
  return year - Number(gradeThen[1]) + 1 >= 2025 ? 5 : 9;
}
/** 적은 점수 — '' 는 지움(null), 잘못 적으면 undefined */
function grParse(v) {
  const t = String(v == null ? '' : v).trim().replace(/점$/, '').trim();
  if (!t) return null;
  return /^\d{1,3}(\.\d{1,2})?$/.test(t) && Number(t) <= 100 ? Number(t) : undefined;
}
/** 반의 과목 — 아카 담당과목, 없으면 반 이름의 (영)(수)…. 과학은 반 이름에 물리·화학이 있으면 그 과목 */
const grClassSubj = (c) => { const b = grClassBase(c), m = b === '과학' && /물리|화학/.exec(c.name || ''); return m ? m[0] : b; };
const grClassBase = (c) => ((c.subjects || []).filter((x) => GR_SUBJECTS.indexOf(x) >= 0)[0]) || { 영: '영어', 수: '수학', 국: '국어', 과: '과학' }[dbSubject(c.name, [])] || '';
/** 가장 많은 값 — 반의 학년·학교는 학생 다수로 정한다 */
const grMost = (a) => { const m = {}; a.forEach((x) => { m[x || ''] = (m[x || ''] || 0) + 1; }); return Object.keys(m).sort((x, y) => m[y] - m[x] || x.localeCompare(y, 'ko'))[0] || ''; };
/** 고른 과목의 반마다 학생을 묶는다(2026-12-18 사장님 — "각 반별, 과목별로 정리"). 순서: 학년 → 학교 → T·S. 학생이 없는 반은 뺀다 */
function grGroups(classes, students, subject, only) {
  return classes.filter((c) => grClassSubj(c) === subject && (!only || only.has(c.c_id))).map((c) => ({ c, kids: students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0) })).filter((g) => g.kids.length)
    .map((g) => Object.assign(g, { gr: grMost(g.kids.map((k) => k.grade)), sc: grMost(g.kids.map((k) => k.school)) }))
    .sort((a, b) => waGradeRank(a.gr) - waGradeRank(b.gr) || a.sc.localeCompare(b.sc, 'ko') || waClassCmp(a.c, b.c));
}
/** 점수 묶음의 요약 — 적은 사람 수 · 평균 · 최고 · 최저 */
function grStat(vals) {
  const v = vals.filter((x) => x != null);
  return { n: v.length, avg: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null, max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null };
}
const grDiff = (a, b) => (a == null || b == null ? null : Math.round((a - b) * 10) / 10);

/** 점수 한 칸 — 칸을 벗어나거나 엔터를 치면 저장한다. 잘못 적으면 그 칸만 빨갛고 적은 글은 그대로 남는다 */
function GrScore({ K, row, label, onSave }) {
  const was = row && row.score != null ? String(row.score) : '';
  const [v, setV] = useState(was), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setV(was); setBad(''); }, [was]);
  const commit = async () => {
    const n = grParse(v);
    if (n === undefined) { setBad('0에서 100 사이의 숫자로 적어 주세요'); return; }
    if ((n == null ? '' : String(n)) === was) { setV(was); setBad(''); return; }
    setBusy(true); const e = await onSave({ score: n }); setBusy(false); setBad(e || '');
  };
  return (
    <span style={{ display: 'inline-block' }}>
      <input value={v} inputMode="decimal" aria-label={label} aria-invalid={!!bad} disabled={busy} onChange={(e) => { setV(e.target.value); if (bad) setBad(''); }} onBlur={commit}
        onKeyDown={(e) => { if (e.key !== 'Enter' || e.nativeEvent.isComposing) return; e.preventDefault(); const all = Array.from(document.querySelectorAll('[data-grscore]')), nx = all[all.indexOf(e.currentTarget) + 1]; if (nx) nx.focus(); else e.currentTarget.blur(); }}
        data-grscore="" style={{ font: 'inherit', fontSize: 13.5, width: 72, boxSizing: 'border-box', height: 32, padding: '0 10px', textAlign: 'right', borderRadius: K.rCtl, border: '1px solid ' + (bad ? K.neg : K.control), background: K.surface, color: K.text, fontVariantNumeric: 'tabular-nums' }} />
      {bad && <span role="alert" style={{ display: 'block', fontSize: 12, color: K.neg, marginTop: 4 }}>{bad}</span>}
    </span>);
}
/** 한 시험의 점수·등급 두 칸 — 적을 수 있으면 입력 칸, 아니면 글자. (표와 학생 화면이 같이 쓴다) */
function GrCells({ K, s, x, subject, row, day, canWrite, onSave, td }) {
  const then = grGradeAt(s.grade, x.year, day), max = grRatings(row && row.grade ? row.grade : then, x.year), open = canWrite && !!then;
  const locked = !open || (row && (row.by_student || row.wrong));
  const [err, setErr] = useState('');
  const who = s.name + ' ' + grLabel(x) + ' ' + subject;
  return (<>
    <td style={td}>
      {locked ? <span style={{ fontVariantNumeric: 'tabular-nums', color: row && row.score != null ? K.text : K.grey }}>{row && row.score != null ? row.score + '점' : then || row ? '없음' : '다른 학교'}</span>
        : <GrScore K={K} row={row} label={who + ' 점수'} onSave={(o) => onSave(s, x, subject, row, o)} />}
      {row && row.score != null && (row.by_student || row.wrong) ? <span style={{ fontSize: 12, color: K.muted, marginLeft: 8, whiteSpace: 'nowrap' }}>{row.by_student ? '학생이 적음' : '틀린 번호로 계산'}</span> : null}
    </td>
    <td style={td}>
      {!max ? <span style={{ color: K.grey }}>-</span> : !open ? (row && row.rating ? row.rating + '등급' : <span style={{ color: K.grey }}>없음</span>)
        : <select value={(row && row.rating) || ''} aria-label={who + ' 등급'} onChange={async (e) => setErr((await onSave(s, x, subject, row, { rating: e.target.value })) || '')} style={{ font: 'inherit', fontSize: 13.5, height: 32, minWidth: 84, padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + (err ? K.neg : K.control), background: K.surface, color: K.text }}>
          <option value="">없음</option>{Array.from({ length: max }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}등급</option>)}</select>}
      {err && <span role="alert" style={{ display: 'block', fontSize: 12, color: K.neg, marginTop: 4 }}>{err}</span>}
    </td>
  </>);
}
/** 과목 하나의 추이 — 시험 순서대로 점수 선 하나. 점에 마우스를 올리면 그 시험의 점수 */
function GrTrend({ K, pts }) {
  const W = 260, H = 96, lo = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.score)) / 20) * 20 - 20), X = (i) => 10 + (W - 50) * (i / (pts.length - 1)), Y = (v) => 10 + (H - 34) * (1 - (v - lo) / (100 - lo));
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} width="100%" style={{ display: 'block', maxWidth: 320 }} role="img" aria-label={pts.map((p) => grLabel(p) + ' ' + p.score + '점').join(', ')}>
      {[lo, 100].map((v) => <g key={v}><line x1="10" x2={W - 36} y1={Y(v)} y2={Y(v)} stroke={K.border} strokeWidth="1" /><text x={W - 4} y={Y(v) + 4} textAnchor="end" fontSize="11" fill={K.muted}>{v}</text></g>)}
      <polyline points={pts.map((p, i) => X(i) + ',' + Y(p.score)).join(' ')} fill="none" stroke={K.hue} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => <g key={grKey(p)}><circle cx={X(i)} cy={Y(p.score)} r="4" fill={K.hue} stroke={K.surface} strokeWidth="2" /><circle cx={X(i)} cy={Y(p.score)} r="14" fill="transparent"><title>{grLabel(p) + ' · ' + p.score + '점'}</title></circle>
        {(i === 0 || i === pts.length - 1) && <text x={i ? X(i) : 4} y={H - 4} textAnchor={i ? 'middle' : 'start'} fontSize="11" fill={K.muted}>{String(p.year).slice(2)}.{p.term} {p.exam}</text>}</g>)}
    </svg>);
}
const GrUp = ({ K, d }) => (d == null ? <span style={{ color: K.grey }}>-</span> : <span style={{ color: d > 0 ? K.pos : d < 0 ? K.neg : K.muted, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{d > 0 ? '▲ ' + d : d < 0 ? '▼ ' + -d : '같음'}</span>);

function GradesApp({ dark, perms, userName }) {
  const K = TT(dark), day = bkTodayKey();
  const [base, setBase] = useState(null);        // { students, classes }
  const [res, setRes] = useState([]);            // 결과 줄 + 시험 정보
  const [err, setErr] = useState('');
  const [wide, setWide] = useState(false);
  const [pick, setPick] = useState({});
  const [q, setQ] = useState('');
  const [subj, setSubj] = useState('');          // 빈 값 = 본인 과목(없으면 영어)
  const exams = React.useMemo(() => grExams(day), [day]);
  const [xk, setXk] = useState(grKey(exams[0]));
  const [sort, setSort] = useState('name');
  const [cur, setCur] = useState(null);
  const [fold, setFold] = useState({});          // 반 번호 → 펼침(손댄 것만). 안 손댔으면 반이 여섯 이하일 때 펼쳐 둔다
  const [note, setNote] = useState('');
  const main = useRef(null), tick = useAcaTick(), resRef = useRef([]);
  resRef.current = res;

  const loadRes = () => Promise.all([dbAll('school_exams', 'id,subject,school,grade,year,term,exam'), dbAll('school_exam_results', 'exam_id,s_id,score,rating,wrong,by_student,updated_by', ['exam_id', 's_id'])]).then(([es, rs]) => {
    const by = new Map(es.map((e) => [e.id, e]));
    setRes(rs.filter((r) => by.has(r.exam_id)).map((r) => Object.assign({}, by.get(r.exam_id), r)));
  });
  useEffect(() => {
    let live = true;
    Promise.all([SB.from('aca_student').select('s_id,name,grade,state,school,class_ids').eq('state', '재원').order('s_id').limit(1000), SB.from('aca_class').select('c_id,name,subjects,teachers,deleted').limit(1000), loadRes()])
      .then(([a, b]) => { if (a.error || b.error) throw new Error((a.error || b.error).message); if (live) { setBase({ students: a.data || [], classes: (b.data || []).filter((c) => !c.deleted && !RS_HIDDEN.test(c.name || '')) }); setErr(''); } })
      .catch((e) => { if (live && !tick) { setErr('성적을 불러오지 못했습니다 — ' + e.message); setBase((o) => o || { students: [], classes: [] }); } });
    return () => { live = false; };
  }, [tick]);

  const { students, classes } = base || { students: [], classes: [] };
  const now = React.useMemo(() => students.filter((s) => /^[중고]/.test(s.grade || '')), [students]);   // 학교 시험은 중·고등학생만
  const clsBy = React.useMemo(() => new Map(classes.map((c) => [c.c_id, c])), [classes]);
  const mine = React.useMemo(() => waMineClasses(classes, now, userName), [classes, now, userName]);
  const isTeacher = permIsTeacher(perms) || (permGroupKey(perms) === '관리자' && mine.length > 0);
  const mineMode = isTeacher && !wide, mineIds = new Set(mine.map((c) => c.c_id));
  const mySubj = Array.from(new Set(classes.filter((c) => (c.teachers || []).indexOf(userName) >= 0).flatMap((c) => c.subjects || []))).filter((x) => GR_SUBJECTS.indexOf(x) >= 0);
  const canWrite = (sj) => !permIsTeacher(perms) || mySubj.indexOf(grMain(sj)) >= 0;
  // 반을 고르면 그 반 과목이 먼저
  const clsSubj = pick.c_id && clsBy.get(pick.c_id) ? grClassSubj(clsBy.get(pick.c_id)) : '';
  const subject = subj || clsSubj || mine.map(grClassSubj).filter(Boolean)[0] || mySubj[0] || '영어', x = exams.find((e) => grKey(e) === xk) || exams[0];
  const rowBy = React.useMemo(() => new Map(res.map((r) => [r.s_id + '|' + r.subject + '|' + grKey(r), r])), [res]);
  const get = (s, sj, e) => rowBy.get(s.s_id + '|' + sj + '|' + grKey(e));
  const before = (s, sj, e) => res.filter((r) => r.s_id === s.s_id && r.subject === sj && r.score != null && grOrd(r) < grOrd(e)).sort((a, b) => grOrd(b) - grOrd(a))[0];

  const find = q.trim();
  const inPick = (s) => {
    const ids = s.class_ids || [];
    if (pick.c_id && ids.indexOf(pick.c_id) < 0) return false;
    if (pick.school) return (s.school || '학교 없음') === pick.school && (!pick.grade || s.grade === pick.grade);
    return pick.c_id ? true : mineMode ? ids.some((id) => mineIds.has(id)) : true;
  };
  const list = now.filter((s) => (find ? clNameHit(s.name, find) : inPick(s)));
  const val = (s) => { const r = get(s, subject, x); return r && r.score != null ? r.score : null; };
  const byName = (a, b) => a.name.localeCompare(b.name, 'ko');
  list.sort((a, b) => { if (sort === 'name') return byName(a, b); const A = val(a), B = val(b); return A == null || B == null ? Number(A == null) - Number(B == null) || byName(a, b) : (sort === 'high' ? B - A : A - B) || byName(a, b); });
  // 이름으로 찾을 때만 한 줄로, 나머지는 늘 반별로
  const groups = find ? [{ c: null, kids: list }] : grGroups(classes, list, subject, pick.c_id ? new Set([pick.c_id]) : mineMode ? mineIds : null);
  const isOpen = (g) => !g.c || (fold[g.c.c_id] == null ? groups.length <= 6 : fold[g.c.c_id]);
  const everyone = Array.from(new Set(groups.flatMap((g) => g.kids))), st = grStat(everyone.map(val));

  const save = async (s, e, sj, row, o) => {
    const r0 = resRef.current.find((r) => r.s_id === s.s_id && r.subject === sj && grKey(r) === grKey(e)) || row || {};
    const score = 'score' in o ? o.score : r0.score == null ? null : r0.score, rating = 'rating' in o ? o.rating : r0.rating || '';
    const { data, error } = await SB.rpc('school_score_save', { p_s_id: s.s_id, p_subject: sj, p_year: e.year, p_term: e.term, p_exam: e.exam, p_score: score, p_rating: rating });
    if (error) { setNote(''); return '저장하지 못했습니다 — ' + error.message; }
    const nr = Object.assign({}, r0, { exam_id: data.exam_id, school: data.school, grade: data.grade, subject: sj, year: e.year, term: e.term, exam: e.exam, s_id: s.s_id, score, rating: rating || null });
    setRes((a) => a.filter((r) => !(r.s_id === s.s_id && r.exam_id === data.exam_id)).concat(nr)); setNote(s.name + ' ' + sj + ' 저장했습니다');
    return '';
  };

  const panel = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard };
  const inp = { font: 'inherit', fontSize: 13.5, boxSizing: 'border-box', height: 32, padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: K.surface, color: K.text };
  const th = { textAlign: 'left', fontSize: 12, fontWeight: 400, color: K.muted, height: 36, padding: '0 12px', whiteSpace: 'nowrap' };
  const td = { borderTop: '1px solid ' + K.border, padding: '8px 12px', height: 36, fontSize: 13.5, verticalAlign: 'middle', whiteSpace: 'nowrap' };
  const txt = { border: 'none', background: 'transparent', font: 'inherit', color: K.text, cursor: 'pointer', padding: 0 };
  const top = () => { if (main.current) main.current.scrollTop = 0; };
  const go = (p) => { setPick(p); setQ(''); setCur(null); setSubj(''); top(); };
  const toSubj = (sj) => { setSubj(sj); if (pick.c_id && clsSubj !== sj) setPick(pick.school ? { school: pick.school, grade: pick.grade } : {}); top(); };
  const stu = cur != null ? students.find((s) => s.s_id === cur) : null;
  const where = find ? '찾은 학생' : pick.c_id ? (clsBy.get(pick.c_id) || {}).name || '' : pick.school ? pick.school + (pick.grade ? ' ' + pick.grade : '') : mineMode ? '내 반 전체' : '전체 학생';

  const student = () => {
    const own = res.filter((r) => r.s_id === stu.s_id && (r.score != null || r.rating));
    const subs = GR_SUBJECTS.filter((sj) => own.some((r) => r.subject === sj) || (stu.class_ids || []).some((id) => clsBy.get(id) && grClassSubj(clsBy.get(id)) === sj));
    const tab = subs.length ? subs : GR_SUBJECTS;
    const all = new Map(exams.map((e) => [grKey(e), e])); own.forEach((r) => { if (!all.has(grKey(r))) all.set(grKey(r), { year: r.year, term: r.term, exam: r.exam }); });
    const rows = Array.from(all.values()).filter((e) => grGradeAt(stu.grade, e.year, day) || own.some((r) => grKey(r) === grKey(e))).sort((a, b) => grOrd(b) - grOrd(a));
    const cls = (stu.class_ids || []).map((id) => (clsBy.get(id) || {}).name).filter(Boolean).join(', ');
    return (
      <div style={{ padding: 20 }}>
        <button type="button" onClick={() => { setCur(null); top(); }} style={Object.assign({}, txt, { fontSize: 13, color: K.muted, height: 28 })}>← {where}</button>
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 10, margin: '4px 0 16px' }}><span style={{ fontSize: 20, fontWeight: 600 }}>{stu.name}</span><span style={{ fontSize: 13, color: K.muted }}>{[stu.school + ' ' + stu.grade, cls].filter(Boolean).join(' · ')}</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12, marginBottom: 20 }}>
          {tab.map((sj) => { const pts = own.filter((r) => r.subject === sj && r.score != null).sort((a, b) => grOrd(a) - grOrd(b)), last = pts[pts.length - 1], prev = pts[pts.length - 2]; return (
            <div key={sj} style={{ border: '1px solid ' + K.border, borderRadius: K.rCard, padding: 16 }}>
              <div style={{ fontSize: 13, color: K.muted }}>{sj}</div>
              {last ? <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '4px 0' }}><span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{last.score}</span>{last.rating && <span style={{ fontSize: 13.5 }}>{last.rating}등급</span>}{prev && <span style={{ fontSize: 13 }}><GrUp K={K} d={grDiff(last.score, prev.score)} /></span>}</div>
                <div style={{ fontSize: 12, color: K.muted, marginBottom: pts.length > 1 ? 8 : 0 }}>{grLabel(last)}</div>
                {pts.length > 1 && <GrTrend K={K} pts={pts} />}
              </> : <div style={{ fontSize: 13.5, color: K.grey, marginTop: 8 }}>아직 성적이 없습니다.</div>}
            </div>); })}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr><th style={th}>시험</th><th style={th}>학교</th>{tab.map((sj) => <React.Fragment key={sj}><th style={th}>{sj}</th><th style={th}>등급</th></React.Fragment>)}</tr></thead>
            <tbody>{rows.map((e) => { const r1 = own.find((r) => grKey(r) === grKey(e)); return (
              <tr key={grKey(e)}><td style={Object.assign({}, td, { fontWeight: 600 })}>{grLabel(e)}</td><td style={Object.assign({}, td, { color: K.muted })}>{r1 ? r1.school + ' ' + r1.grade : stu.school + ' ' + grGradeAt(stu.grade, e.year, day)}</td>
                {tab.map((sj) => <GrCells key={sj} K={K} s={stu} x={e} subject={sj} row={get(stu, sj, e)} day={day} canWrite={canWrite(sj)} onSave={save} td={td} />)}</tr>); })}</tbody>
          </table>
        </div>
      </div>);
  };

  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text }}>
      <nav style={{ position: 'relative', zIndex: 3, flex: 'none', height: 52, display: 'flex', alignItems: 'center', gap: 12, padding: '0 24px', background: K.ground, borderBottom: '1px solid ' + K.border }}>
        <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: '-0.2px', whiteSpace: 'nowrap' }}>성적관리</span>
        <span role="status" style={{ marginLeft: 'auto', fontSize: 12, color: K.muted }}>{note}</span>
      </nav>
      <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '12px 24px 0' }}>
        <input value={q} onChange={(e) => { setQ(e.target.value); setCur(null); }} placeholder="학생 이름 찾기" aria-label="학생 이름 찾기" style={Object.assign({}, inp, { width: 230 })} />
        {!stu && <>
          <div role="tablist" aria-label="과목" style={{ display: 'flex', gap: 2, padding: 2, borderRadius: K.rCtl, background: K.raised }}>{GR_SUBJECTS.map((sj) => <button key={sj} type="button" role="tab" aria-selected={subject === sj} onClick={() => toSubj(sj)} style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, height: 28, padding: '0 14px', borderRadius: 4, transition: K.ease, color: K.text, fontWeight: subject === sj ? 600 : 400, background: subject === sj ? K.surface : 'transparent' }}>{sj}</button>)}</div>
          <select value={xk} onChange={(e) => setXk(e.target.value)} aria-label="시험" style={inp}>{exams.map((e) => <option key={grKey(e)} value={grKey(e)}>{grLabel(e)}</option>)}</select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="순서" style={inp}><option value="name">이름순</option><option value="high">점수 높은 순</option><option value="low">점수 낮은 순</option></select>
        </>}
      </div>
      {err && <div role="alert" style={{ margin: '12px 24px 0', padding: '10px 12px', border: '1px solid ' + K.neg, borderRadius: K.rCtl, color: K.neg, fontSize: 13, background: K.surface }}>{err}</div>}
      {!base ? <SlLoading /> : (
        <div data-row="" data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '12px 24px 16px' }}>
          <CnlPick K={K} now={now} classes={classes} mine={mine} isTeacher={isTeacher} wide={wide} setWide={setWide} pick={pick} go={go} />
          <div ref={main} data-main="" data-nopop="" style={Object.assign({}, panel, { flex: 1, minWidth: 0, overflowY: 'auto' })}>
            {stu ? student() : <>
              <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 16px', padding: '16px 20px 12px' }}>
                <span style={{ fontSize: 16, fontWeight: 600 }}>{where}</span><span style={{ fontSize: 13, color: K.muted }}>{grLabel(x)} {subject}</span>
                <span style={{ marginLeft: 'auto', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{st.avg != null && <>평균 <b>{st.avg}</b>점 · </>}{everyone.length}명 중 {st.n}명 입력</span>
              </div>
              {!canWrite(subject) && <div style={{ padding: '0 20px 12px', fontSize: 13, color: K.muted }}>본인 과목이 아니어서 보기만 됩니다.</div>}
              {groups.map((g) => { const open = isOpen(g), t = grStat(g.kids.map(val)); return (
                <section key={g.c ? g.c.c_id : 'find'}>
                  {g.c && <button type="button" aria-expanded={open} onClick={() => setFold((f) => Object.assign({}, f, { [g.c.c_id]: !open }))} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 14px', width: '100%', boxSizing: 'border-box', textAlign: 'left', font: 'inherit', color: K.text, cursor: 'pointer', border: 'none', borderTop: '1px solid ' + K.border, background: open ? K.row : 'transparent', padding: '12px 20px', transition: K.ease }}>
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style={{ flex: 'none', transform: open ? 'rotate(90deg)' : 'none', transition: K.ease }}><path d="M3 1l4 4-4 4" fill="none" stroke={K.muted} strokeWidth="1.5" /></svg>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{g.c.name}</span><span style={{ fontSize: 12, color: K.muted }}>{(g.c.teachers || []).join(', ')}</span>
                    <span style={{ marginLeft: 'auto', fontSize: 12, color: K.muted, fontVariantNumeric: 'tabular-nums' }}>{t.n ? '최고 ' + t.max + ' · 최저 ' + t.min + ' · ' : ''}{g.kids.length}명 중 {t.n}명 입력</span>
                    <span style={{ minWidth: 84, textAlign: 'right', fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: t.n ? K.text : K.grey }}>{t.n ? '평균 ' + t.avg : '평균 없음'}</span>
                  </button>}
                  {open && <div style={{ overflowX: 'auto', padding: '0 8px 16px' }}>
                    <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: 720 }}>
                      <thead><tr>{[['학생', '17%'], ['학교', '15%'], ['점수', '24%'], ['등급', '15%'], ['지난 시험', '18%'], ['변화', '11%']].map(([h, w]) => <th key={h} style={Object.assign({}, th, { width: w })}>{h}</th>)}</tr></thead>
                      <tbody>{g.kids.map((s) => { const r = get(s, subject, x), p = before(s, subject, x); return (
                        <tr key={s.s_id}>
                          <td style={td}><button type="button" onClick={() => { setCur(s.s_id); top(); }} title="이 학생의 성적 전체 보기" style={Object.assign({}, txt, { fontWeight: 600, textDecoration: 'underline', textDecorationColor: K.control, textUnderlineOffset: 3 })}>{s.name}</button></td>
                          <td style={Object.assign({}, td, { color: K.muted })}>{s.school} {s.grade}</td>
                          <GrCells key={subject + grKey(x)} K={K} s={s} x={x} subject={subject} row={r} day={day} canWrite={canWrite(subject)} onSave={save} td={td} />
                          <td style={Object.assign({}, td, { fontVariantNumeric: 'tabular-nums' })}>{p ? <>{p.score}점 <span style={{ fontSize: 12, color: K.muted }}>{p.year !== x.year ? p.year + '년 ' : ''}{p.term}학기 {p.exam}</span></> : <span style={{ color: K.grey }}>-</span>}</td>
                          <td style={td}><GrUp K={K} d={grDiff(r ? r.score : null, p ? p.score : null)} /></td>
                        </tr>); })}</tbody>
                    </table>
                  </div>}
                </section>); })}
              {!everyone.length && <div style={{ padding: 20, fontSize: 13.5, color: K.muted }}>{find ? '찾는 학생이 없습니다.' : subject + ' 반이 없습니다.'}</div>}
            </>}
          </div>
        </div>)}
    </div>
  );
}
