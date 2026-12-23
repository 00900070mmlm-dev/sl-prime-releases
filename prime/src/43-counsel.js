// 상담 — 홈 앱 (2026-12-17 사장님 — "상담 어플도 만들어 · 회람처럼 아카 API 가져와서").
// 아카 상담(aca_counsel — 한 시간마다)을 학교 → 학년 → 반 → 학생으로 본다. 강사와 담임 반이 있는 관리자는 본인 반이 기본이고 '전체 반 보기' 로 전부, 반이 없는 관리자와 개발자는 처음부터 전부.
// 상담 일정(14-booking.js — 일정 · 예약 링크)도 이 앱의 탭이다(같은 날 사장님 — "상담일정도 이 앱 안에 통합"). 상담기록 탭은 조교·제작자·PD 에게 안 뜬다(DB 정책도 못 읽는다) — 조교는 일정 · 예약 링크만.
// 목록에는 날짜·사람·종류만 받아 두고, 내용은 고른 학생 것만 그때 읽는다. 앱에서 쓴 상담도 같은 표(aca_counsel)에 **음수 번호**로 넣는다(counsel_save) — 그래서 홈 상담 경고 · 레포트 · LUCY 가 그대로 읽는다.
// 아카 API 는 읽기뿐이라 **앱에서 쓴 상담은 아카에 안 올라간다.** 고치고 지우는 것은 쓴 본인만.

const cnlDay = (v) => String(v || '').slice(0, 10);
const cnlDot = (v) => cnlDay(v).replace(/-/g, '.');
/** 학교 → 학년 → 반 → 학생 수. 반이 없는 학생도 학년까지는 들어간다. 순서: 초·중·고 → 학교 이름 → 낮은 학년 → T·S. */
function cnlTree(students, classes) {
  const byId = new Map(classes.map((c) => [c.c_id, c])), m = new Map();
  students.forEach((s) => {
    const sc = s.school || '학교 없음', gr = s.grade || '학년 없음';
    if (!m.has(sc)) m.set(sc, { name: sc, n: 0, grades: new Map() });
    const S = m.get(sc); S.n++;
    if (!S.grades.has(gr)) S.grades.set(gr, { grade: gr, n: 0, classes: new Map() });
    const G = S.grades.get(gr); G.n++;
    (s.class_ids || []).forEach((id) => { const c = byId.get(id); if (!c) return; if (!G.classes.has(id)) G.classes.set(id, { c_id: id, name: c.name, n: 0 }); G.classes.get(id).n++; });
  });
  return Array.from(m.values()).map((S) => {
    const grades = Array.from(S.grades.values()).sort((a, b) => waGradeRank(a.grade) - waGradeRank(b.grade) || a.grade.localeCompare(b.grade, 'ko'))
      .map((G) => ({ grade: G.grade, n: G.n, classes: Array.from(G.classes.values()).sort(waClassCmp) }));
    return { name: S.name, n: S.n, grades, level: waSchoolLevel(S.name, grades) };
  }).sort((a, b) => WA_LEVELS.indexOf(a.level) - WA_LEVELS.indexOf(b.level) || a.name.localeCompare(b.name, 'ko'));
}
/** 학생마다 묶는다 — 마지막 상담(전체 · 학생 · 학부모)과 건수. 상담대상이 '기타' 인 것은 전체에만 들어간다. */
function cnlByStudent(rows) {
  const m = new Map();
  rows.forEach((r) => {
    if (!m.has(r.s_id)) m.set(r.s_id, { n: 0, last: '', kid: '', parent: '' });
    const x = m.get(r.s_id), d = cnlDay(r.cs_date); x.n++;
    if (d > x.last) x.last = d;
    if (r.cs_with === '학생' && d > x.kid) x.kid = d;
    if (r.cs_with === '학부모' && d > x.parent) x.parent = d;
  });
  return m;
}
/** 상담마다 과목(2026-12-17 사장님 — 상담한 강사의 과목). 돌려주는 것은 (상담 줄) → '영어'|'수학'|'국어'|'과학'|''.
 *  ① 반을 맡은 강사 = 그 과목 ② 그만둔 강사(이름 뒤 (퇴)) = 그 사람 상담이 가장 많이 걸린 반의 과목 ③ 반이 없는 사람(한옥영·원장·실장) = 관리자라 과목이 없다 — 빈칸(같은 날 사장님). 두 과목을 맡은 강사만 그 상담이 걸린 반으로 가른다. */
// 2026-12-22 사장님 — "과목은 사용자 관리 과목 기준으로", "과목을 선택할 수 있게, 기본값은 사용자 관리 과목".
//   ⓪ 앱에서 쓸 때 고른 과목(cs_subject — '' 는 과목 없음) ⓐ 작성자가 사용자 관리에서 강사면 그 과목(과목을 안 정한 강사는 영어 — 사용자 관리와 같다)
//   그 밖(관리자·그만둔 강사 등 사용자 관리에 과목이 없는 사람)만 아래 반 규칙으로 본다.
const CNL_SUBJECTS = ['국어', '영어', '수학', '과학'];
let CNL_STAFF = null;
/** 사용자 관리의 과목 — 이름 → 과목, 강사만. circular_people 는 나를 빼고 주므로 내 것은 로그인 정보에서. */
function cnlStaffSubj() {
  if (!CNL_STAFF) CNL_STAFF = Promise.all([SB.rpc('circular_people'), SB.auth.getSession()]).then(([p, s]) => {
    if (p.error) throw p.error;
    const m = new Map(), add = (name, perms, subject) => { const n = String(name || '').normalize('NFC').trim(); if (n && permGroupKey(perms) === '강사') m.set(n, CNL_SUBJECTS.indexOf(subject) >= 0 ? subject : '영어'); };
    (p.data || []).forEach((x) => add(x.name, x.perms, x.subject));
    const u = s && s.data && s.data.session && s.data.session.user, md = (u && u.user_metadata) || {};
    add(md.name, md.perms, md.subject);
    return m;
  }).catch(() => { CNL_STAFF = null; return new Map(); });
  return CNL_STAFF;
}
function cnlSubjOf(classes, rows, staff) {
  const FULL = { 영: '영어', 수: '수학', 국: '국어', 과: '과학' }, byCls = new Map(), byWho = new Map(), cnt = new Map();
  classes.forEach((c) => {
    const ss = (c.subjects || []).filter(Boolean), sj = ss.length === 1 ? ss[0] : FULL[dbSubject(c.name, [])] || '';
    byCls.set(c.c_id, sj);
    // 강사의 과목은 아카 담당과목이 적힌 반으로만 본다 — 문 닫은 옛 반에 담임으로 남은 실장(과학특강)이 과학 강사로 잡혔다
    if (ss.length) (c.teachers || []).forEach((t) => { if (!byWho.has(t)) byWho.set(t, new Set()); byWho.get(t).add(sj); });
  });
  rows.forEach((x) => { const sj = byCls.get(x.c_id); if (!sj || !/\(퇴\)/.test(x.p_name || '')) return; if (!cnt.has(x.p_name)) cnt.set(x.p_name, {}); const m = cnt.get(x.p_name); m[sj] = (m[sj] || 0) + 1; });
  return (x) => {
    if (x.cs_subject != null) return x.cs_subject;
    const who = String(x.p_name || '').normalize('NFC').trim();
    if (staff && staff.has(who)) return staff.get(who);
    const own = byWho.get(String(x.p_name || '').trim());
    if (own && own.size === 1) return Array.from(own)[0];
    const m = cnt.get(x.p_name);
    if (m) return Object.keys(m).sort((a, b) => m[b] - m[a])[0];
    return own ? byCls.get(x.c_id) || '' : '';
  };
}
/** 줄이 조건에 맞는가 — f = { who, type, withWho } (빈 칸은 안 거른다) */
function cnlHit(r, f) { return (!f.who || r.p_name === f.who) && (!f.type || r.cs_type === f.type) && (!f.withWho || r.cs_with === f.withWho); }

async function cnlAll() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await SB.from('aca_counsel').select('cns_id,s_id,cs_date,p_name,cs_type,cs_subj,cs_with,c_id,cs_subject').order('cns_id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

// 과목 표 — 눈에 띄게 꽉 찬 색 + 흰 글자. 밝은 화면·어두운 화면 같은 색.
const CNL_SUBJ_COLOR = { 영어: '#2457c5', 수학: '#c2410c', 국어: '#15803d', 과학: '#7c3aed' };
/** 상담 하나 — 제목과 첫 줄만 보이다가 누르면 아래로 펼쳐지며 전체 내용이 나온다(2026-12-17 사장님). 다시 누르면 접힌다. 여럿을 같이 펼칠 수 있다. */
const CNL_LINE = 24;
function CnlItem({ r, cls, subj, K, onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null), run = useRef(null);
  const text = aiTidy(String(r.cs_cont || '')) || '내용 없음';
  const slide = (from, to, done) => {
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (run.current) run.current.cancel();
    if (still || !box.current || !box.current.animate) { if (done) done(); return; }
    const a = run.current = box.current.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 280, easing: 'ease-in-out', fill: 'forwards' });
    a.onfinish = () => { if (run.current !== a) return; run.current = null; if (done) done(); a.cancel(); };
  };
  React.useLayoutEffect(() => { if (open && box.current) slide(CNL_LINE, box.current.scrollHeight); }, [open]);
  const toggle = () => { if (!open) setOpen(true); else slide(box.current.offsetHeight, CNL_LINE, () => ReactDOM.flushSync(() => setOpen(false))); };
  return (
    <div data-counsel="" style={{ borderTop: '1px solid ' + K.border, marginTop: 12, paddingTop: 12 }}>
      <button type="button" aria-expanded={open} onClick={toggle} style={{ display: 'flex', alignItems: 'baseline', gap: 10, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', color: K.text, cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px' }}>
          <span data-subj={subj} style={Object.assign({ fontSize: 13, fontWeight: 700, lineHeight: '22px', padding: '0 8px', borderRadius: 4, whiteSpace: 'nowrap' }, CNL_SUBJ_COLOR[subj] ? { background: CNL_SUBJ_COLOR[subj], color: '#fff' } : { background: K.raised, color: K.muted })}>{subj ? subj + '상담' : '관리자상담'}</span>
          <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{cnlDot(r.cs_date)}</span>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{r.cs_subj || r.cs_type || '제목 없음'}</span>
          <span style={{ fontSize: 13, color: K.muted }}>{[r.cs_with ? r.cs_with + ' 상담' : '', r.p_name, r.cs_type, cls, r.cns_id < 0 ? '앱에서 씀' : ''].filter(Boolean).join(' · ')}</span>
        </span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke={K.muted} strokeWidth="1.5" style={{ flex: 'none', alignSelf: 'center', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .28s ease-in-out' }}><path d="M3 5l4 4 4-4" /></svg>
      </button>
      <div ref={box} data-nopop="" onClick={open ? undefined : toggle} style={Object.assign({ fontSize: 14, lineHeight: CNL_LINE + 'px', marginTop: 6, overflow: 'hidden' },
        open ? { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } : { height: CNL_LINE, whiteSpace: 'nowrap', textOverflow: 'ellipsis', color: K.muted, cursor: 'pointer' })}>{open ? text : text.split('\n')[0]}
        {open && onEdit && <div style={{ display: 'flex', gap: 8, padding: '8px 0 2px' }}>{[['고치기', onEdit], ['지우기', onDelete]].map(([l, f]) => <button key={l} type="button" onClick={f} style={{ fontFamily: 'inherit', fontSize: 12, lineHeight: '26px', padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: 'transparent', color: l === '지우기' ? K.neg : K.text, cursor: 'pointer' }}>{l}</button>)}</div>}
      </div>
    </div>
  );
}

const CNL_TYPES = ['재원생상담', '시험종료후상담', '퇴원예정상담', '퇴원생상담'];   // 쓰기에서 고르는 종류 — 신규 관련은 뺐다(2026-12-17 사장님). 아카에서 온 옛 종류는 목록·거르기에 그대로 나온다
const cnlToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
/** 앱에서 쓴 상담의 번호 — 음수라 아카 번호와 안 겹친다. 화면이 미리 정해서 두 번 보내도 하나만 남는다. */
const cnlNewId = () => -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
const cnlDraft = (s_id, subject) => ({ id: cnlNewId(), s_id: s_id == null ? null : s_id, date: cnlToday(), withWho: '', type: '재원생상담', subject: subject || '', subj: '', body: '', edit: false });

/** 왼쪽 학교 → 학년 → 반 고르기 — 상담(여기)과 성적관리(44-grades.js)가 같이 쓴다. pick = { school, grade, c_id } | { left: true } | {}. left = 휴원·퇴원생 수(안 주면 그 줄이 없다) */
function CnlPick({ K, now, classes, mine, isTeacher, wide, setWide, pick, go, left }) {
  const mineMode = isTeacher && !wide, mineIds = new Set(mine.map((c) => c.c_id));
  const mineN = now.filter((s) => (s.class_ids || []).some((id) => mineIds.has(id))).length;
  const tree = React.useMemo(() => cnlTree(now, classes), [now, classes]);
  const cut = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const num = { flex: 'none', fontSize: 12, color: K.muted, fontVariantNumeric: 'tabular-nums' };
  const line = (key, label, n, depth, on, onClick, openNow) => (
    <button key={key} type="button" onClick={onClick} aria-pressed={on} aria-expanded={openNow} title={label} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', boxSizing: 'border-box', textAlign: 'left', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, height: 32, padding: '0 10px 0 ' + (10 + depth * 14) + 'px', borderRadius: K.rCtl, background: on ? K.active : 'transparent', color: K.text, fontWeight: on ? 600 : 400, transition: K.ease }}>
      <span style={cut}>{label}</span><span style={num}>{n}명</span>
    </button>);
  const same = (a) => (pick.school || '') === (a.school || '') && (pick.grade || '') === (a.grade || '') && (pick.c_id || '') === (a.c_id || '') && !!pick.left === !!a.left;
  return (
    <div data-mpane="" style={{ flex: 'none', width: 240, overflowY: 'auto', padding: 8, boxSizing: 'border-box', background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard }}>
      {isTeacher && <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 10px 10px', cursor: 'pointer' }}><input type="checkbox" checked={wide} onChange={(e) => { setWide(e.target.checked); go({}); }} style={{ accentColor: K.ink }} />전체 반 보기</label>}
      {line('all', mineMode ? '내 반 전체' : '전체 학생', mineMode ? mineN : now.length, 0, same({}), () => go({}))}
      {mineMode ? <>
        {mine.map((c) => line(c.c_id, c.name, now.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).length, 0, pick.c_id === c.c_id, () => go(pick.c_id === c.c_id ? {} : { c_id: c.c_id })))}
        {!mine.length && <div style={{ padding: 10, fontSize: 13, color: K.muted }}>담임인 반이 없습니다. 전체 반 보기를 켜세요.</div>}
      </> : <>
        {tree.map((S, i) => (<React.Fragment key={S.name}>
          {(!i || tree[i - 1].level !== S.level) && <div style={{ fontSize: 12, color: K.muted, padding: '12px 10px 4px' }}>{WA_LEVEL_CHIP[S.level] || S.level}</div>}
          {line(S.name, S.name, S.n, 0, same({ school: S.name }), () => go(same({ school: S.name }) ? {} : { school: S.name }), pick.school === S.name)}
          {pick.school === S.name && S.grades.map((G) => (<React.Fragment key={G.grade}>
            {line(G.grade, G.grade, G.n, 1, same({ school: S.name, grade: G.grade }), () => go(same({ school: S.name, grade: G.grade }) ? { school: S.name } : { school: S.name, grade: G.grade }), pick.grade === G.grade)}
            {pick.grade === G.grade && G.classes.map((c) => line(c.c_id, c.name, c.n, 2, pick.c_id === c.c_id, () => go({ school: S.name, grade: G.grade, c_id: pick.c_id === c.c_id ? undefined : c.c_id })))}
          </React.Fragment>))}
        </React.Fragment>))}
        {left != null && <><div style={{ borderTop: '1px solid ' + K.border, margin: '8px 0' }}></div>
        {line('left', '휴원 · 퇴원생', left, 0, !!pick.left, () => go(pick.left ? {} : { left: true }))}</>}
      </>}
    </div>
  );
}

function CounselApp({ dark, perms, userName, head, initSid }) {   // initSid = LUCY 의 바로가기 — 그 학생을 고른 채로
  const K = TT(dark);
  const [base, setBase] = useState(null);        // { students, classes, rows }
  const [err, setErr] = useState('');
  const [wide, setWide] = useState(false);       // 강사의 '전체 반 보기'
  const [pick, setPick] = useState({});          // { school, grade, c_id } 또는 { left: true }
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const [type, setType] = useState('');
  const [withWho, setWithWho] = useState('');
  const [sort, setSort] = useState('old');
  const [cur, setCur] = useState(initSid == null ? null : initSid);   // 고른 학생 s_id
  const [docs, setDocs] = useState(null);        // 그 학생의 상담 전문
  const [docErr, setDocErr] = useState('');
  const [allDocs, setAllDocs] = useState(false); // 조건을 걸어도 이 학생 것은 전부 보기
  const [draft, setDraft] = useState(null);      // 쓰는 중인 상담 — 다른 학생을 보고 와도 남아 있다
  const [writing, setWriting] = useState(false);
  const [who2, setWho2] = useState('');          // 쓰기에서 학생 찾기
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [ver, setVer] = useState(0);             // 쓰고 나서 다시 읽기
  const seq = useRef(0), main = useRef(null);

  const tick = useAcaTick();
  useEffect(() => {
    let live = true;
    Promise.all([
      SB.from('aca_student').select('s_id,name,grade,state,school,class_ids').order('s_id').limit(1000),
      SB.from('aca_class').select('c_id,name,subjects,teachers,deleted').limit(1000), cnlAll(), cnlStaffSubj(),
    ]).then(async ([a, b, rows, staff]) => {
      if (a.error || b.error) throw new Error((a.error || b.error).message);
      const students = a.data || [], has = new Set(students.map((s) => s.s_id));
      // 오래전에 그만둬 명단에 없는 학생 — 이름만 원본에서
      const miss = Array.from(new Set(rows.map((r) => r.s_id))).filter((id) => !has.has(id));
      if (miss.length) { const m = await SB.from('aca_raw_student').select('s_id,s_name,sc_name').in('s_id', miss.slice(0, 300)); (m.data || []).forEach((x) => students.push({ s_id: x.s_id, name: x.s_name, school: x.sc_name || '', grade: '', state: '퇴원', class_ids: [] })); }
      if (live) { setBase({ students, allClasses: b.data || [], classes: (b.data || []).filter((c) => !c.deleted && !RS_HIDDEN.test(c.name || '')), rows, staff }); setErr(''); }
    }).catch((e) => { if (live && !tick) { setErr('상담기록을 불러오지 못했습니다 — ' + e.message); setBase((o) => o || { students: [], allClasses: [], classes: [], rows: [] }); } });
    return () => { live = false; };
  }, [tick, ver]);

  useEffect(() => {
    if (cur == null) return;
    const n = ++seq.current;
    SB.from('aca_counsel').select('cns_id,s_id,cs_date,p_name,cs_type,cs_subj,cs_cont,cs_with,c_id,cs_subject').eq('s_id', cur).order('cs_date', { ascending: false }).order('cns_id', { ascending: false }).limit(1000)
      .then(({ data, error }) => { if (n !== seq.current) return; if (error) { setDocErr(error.message); return; } setDocErr(''); setDocs(data || []); });
  }, [cur, tick, ver]);
  const open = (id) => { setWriting(false); setNote(''); if (id !== cur) { setDocs(null); setDocErr(''); setCur(id); } setAllDocs(false); if (main.current && window.innerWidth <= 760) setTimeout(() => main.current && main.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50); };

  const { students, allClasses, classes, rows, staff } = base || { students: [], allClasses: [], classes: [], rows: [] };
  const subjOf = React.useMemo(() => cnlSubjOf(allClasses, rows, staff), [allClasses, rows, staff]);
  const mySubj = (staff && staff.get(String(userName || '').normalize('NFC').trim())) || '';   // 새 상담의 과목 기본값 — 사용자 관리 과목(강사가 아니면 없음)
  const stuBy = React.useMemo(() => new Map(students.map((s) => [s.s_id, s])), [students]);
  const clsBy = React.useMemo(() => new Map(classes.map((c) => [c.c_id, c])), [classes]);
  const now = React.useMemo(() => students.filter((s) => s.state === '재원'), [students]);
  const mine = React.useMemo(() => waMineClasses(classes, now, userName), [classes, now, userName]);
  const total = React.useMemo(() => cnlByStudent(rows), [rows]);
  // 본인 반이 먼저인 사람 = 강사, 그리고 **담임 반이 있는 관리자**(진성혁). 반이 없는 관리자와 개발자는 처음부터 전부 본다.
  const isTeacher = permIsTeacher(perms) || (permGroupKey(perms) === '관리자' && mine.length > 0);
  const mineMode = isTeacher && !wide;
  const mineIds = new Set(mine.map((c) => c.c_id));
  const isMine = (s) => s.state === '재원' && (s.class_ids || []).some((id) => mineIds.has(id));

  const f = { who, type, withWho }, find = q.trim();
  const filtered = !!(who || type || withWho);
  const hits = filtered ? cnlByStudent(rows.filter((r) => cnlHit(r, f))) : total;
  const inPick = (s) => {
    if (pick.left) return s.state !== '재원';
    if (pick.c_id && mineMode) return s.state === '재원' && (s.class_ids || []).indexOf(pick.c_id) >= 0;
    if (pick.school) return s.state === '재원' && (s.school || '학교 없음') === pick.school && (!pick.grade || (s.grade || '학년 없음') === pick.grade) && (!pick.c_id || (s.class_ids || []).indexOf(pick.c_id) >= 0);
    if (mineMode) return isMine(s);
    return s.state === '재원' || filtered;       // 조건을 걸면 그만둔 학생의 상담까지 — '모든 상담'
  };
  // 찾을 때는 어디를 골라 뒀든 학원 전체에서 찾는다(내 반 학생이 위). 조건이 없으면 상담이 없는 학생도 보인다.
  const list = students.filter((s) => (find ? clNameHit(s.name, find) : inPick(s)) && (!filtered || hits.has(s.s_id)));
  const lastOf = (s) => ((hits.get(s.s_id) || total.get(s.s_id) || {}).last || '');
  list.sort((a, b) => (find && isTeacher ? Number(isMine(b)) - Number(isMine(a)) : 0) || (sort === 'old' ? lastOf(a).localeCompare(lastOf(b)) : lastOf(b).localeCompare(lastOf(a))) || a.name.localeCompare(b.name, 'ko'));

  const people = React.useMemo(() => { const m = new Map(); rows.forEach((r) => { if (r.p_name) m.set(r.p_name, (m.get(r.p_name) || 0) + 1); }); return Array.from(m).sort((a, b) => Number(/\(퇴\)/.test(a[0])) - Number(/\(퇴\)/.test(b[0])) || a[0].localeCompare(b[0], 'ko')); }, [rows]);
  const types = React.useMemo(() => { const m = new Map(); rows.forEach((r) => { if (r.cs_type) m.set(r.cs_type, (m.get(r.cs_type) || 0) + 1); }); return Array.from(m).sort((a, b) => b[1] - a[1]); }, [rows]);
  const stu = cur != null ? stuBy.get(cur) : null;
  const okDocs = (docs || []).filter((r) => cnlHit(r, f));
  const shown = filtered && !allDocs ? okDocs : docs || [];
  const clsLabel = (s) => (s.class_ids || []).map((id) => (clsBy.get(id) || {}).name).filter(Boolean).join(', ');

  // ── 쓰기 — 학생을 골라 둔 채 누르면 그 학생, 아니면 찾아서 고른다(2026-12-17 사장님) ──
  const put = (o) => setDraft((d) => Object.assign({}, d, o));
  const dirty = !!draft && !!(draft.subj.trim() || draft.body.trim());
  const write = () => {
    if (!writing) { if (!dirty) { setDraft(cnlDraft(cur, mySubj)); setWho2(''); } setWriting(true); setNote(''); }
    if (main.current && window.innerWidth <= 760) setTimeout(() => main.current && main.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
  };
  const edit = (r) => {
    if (dirty && draft.id !== r.cns_id && !window.confirm('쓰던 상담이 있습니다. 지우고 이 상담을 고칠까요?')) return;
    setDraft({ id: r.cns_id, s_id: r.s_id, date: cnlDay(r.cs_date), withWho: r.cs_with || '', type: r.cs_type || '', subject: subjOf(r), subj: r.cs_subj || '', body: r.cs_cont || '', edit: true }); setWriting(true); setNote('');
  };
  const del = async (r) => {
    if (!window.confirm(cnlDot(r.cs_date) + ' 「' + (r.cs_subj || r.cs_type || '상담') + '」 상담을 지울까요? 되돌릴 수 없습니다.')) return;
    const { error } = await SB.rpc('counsel_delete', { p_id: r.cns_id });
    if (error) { setErr('지우지 못했습니다 — ' + error.message); return; }
    setErr(''); setNote('상담을 지웠습니다.'); setVer((v) => v + 1);
  };
  const target = draft && draft.s_id != null ? stuBy.get(draft.s_id) : null;
  const finds = writing && who2.trim() ? students.filter((s) => clNameHit(s.name, who2.trim())).sort((a, b) => Number(isMine(b)) - Number(isMine(a)) || Number(b.state === '재원') - Number(a.state === '재원') || a.name.localeCompare(b.name, 'ko')) : [];
  const lack = !draft ? '' : !target ? '학생을 골라 주세요' : !draft.withWho ? '학생 상담인지 학부모 상담인지 골라 주세요' : !draft.date || draft.date > cnlToday() ? '상담한 날짜를 확인해 주세요' : !draft.subj.trim() ? '제목을 적어 주세요' : !draft.body.trim() ? '내용을 적어 주세요' : '';
  const save = async () => {
    if (lack || busy) return;
    setBusy(true); setErr('');
    const own = (target.class_ids || []).filter((id) => ((clsBy.get(id) || {}).teachers || []).indexOf(userName) >= 0)[0];
    const { error } = await SB.rpc('counsel_save', { p_id: draft.id, p_s_id: draft.s_id, p_date: draft.date, p_with: draft.withWho, p_type: draft.type, p_subj: draft.subj, p_cont: draft.body, p_c_id: own == null ? null : own, p_subject: draft.subject || '' });
    setBusy(false);
    if (error) { setErr('저장하지 못했습니다 — ' + error.message + ' (쓰던 글은 그대로 있습니다)'); return; }
    const id = draft.s_id; setDraft(null); setWho2(''); open(id); setNote('상담을 저장했습니다.'); setVer((v) => v + 1);
  };

  const panel = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard };
  const btn = (main) => ({ fontFamily: 'inherit', fontSize: 13, fontWeight: main ? 600 : 400, height: 32, padding: '0 14px', borderRadius: K.rCtl, cursor: 'pointer', whiteSpace: 'nowrap', transition: K.ease, border: main ? 'none' : '1px solid ' + K.control, background: main ? K.ink : 'transparent', color: main ? K.inkText : K.text });
  const inp = { font: 'inherit', fontSize: 13.5, boxSizing: 'border-box', height: 32, padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: K.surface, color: K.text };
  const lab = { fontSize: 12, color: K.muted, marginBottom: 6 };
  const cut = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const num = { flex: 'none', fontSize: 12, color: K.muted, fontVariantNumeric: 'tabular-nums' };
  const go = (p) => { setPick(p); setQ(''); };
  const where = pick.left ? '휴원 · 퇴원생' : pick.c_id ? (clsBy.get(pick.c_id) || {}).name || '' : pick.school ? pick.school + (pick.grade ? ' ' + pick.grade : '') : mineMode ? '내 반 전체' : '전체 학생';

  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text }}>
      {head}
      <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '12px 24px 0' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="학생 이름 찾기" aria-label="학생 이름 찾기" style={Object.assign({}, inp, { width: 230 })} />
        <select value={withWho} onChange={(e) => setWithWho(e.target.value)} aria-label="상담 대상" style={inp}><option value="">학생 · 학부모</option><option value="학생">학생 상담</option><option value="학부모">학부모 상담</option></select>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="상담한 사람" style={inp}><option value="">상담한 사람 전체</option>{people.map(([n, c]) => <option key={n} value={n}>{n} ({c})</option>)}</select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="상담 종류" style={inp}><option value="">종류 전체</option>{types.map(([n, c]) => <option key={n} value={n}>{n} ({c})</option>)}</select>
        {filtered && <button type="button" style={btn(false)} onClick={() => { setWho(''); setType(''); setWithWho(''); }}>조건 풀기</button>}
        <span role="status" style={{ marginLeft: 'auto', fontSize: 12, color: K.muted }}>{note}</span>
        <button type="button" style={btn(true)} onClick={write}>{dirty && !writing ? '쓰던 상담 이어 쓰기' : '상담 쓰기'}</button>
      </div>
      {err && <div style={{ margin: '12px 24px 0', padding: '10px 12px', border: '1px solid ' + K.neg, borderRadius: K.rCtl, color: K.neg, fontSize: 13, background: K.surface }}>{err}</div>}
      {!base ? <SlLoading /> : (
        <div data-row="" data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '12px 24px 16px' }}>
          <CnlPick K={K} now={now} classes={classes} mine={mine} isTeacher={isTeacher} wide={wide} setWide={setWide} pick={pick} go={go} left={students.length - now.length} />

          <div data-mpane="" style={Object.assign({}, panel, { flex: 'none', width: 320, overflowY: 'auto' })}>
            <div style={{ position: 'sticky', top: 0, zIndex: 1, background: K.surface, borderBottom: '1px solid ' + K.border, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={Object.assign({}, cut, { fontSize: 13, fontWeight: 600 })}>{find ? '찾은 학생' : where} <span style={{ fontWeight: 400, color: K.muted }}>{list.length}명</span></span>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="순서" style={Object.assign({}, inp, { height: 28, fontSize: 12 })}><option value="old">상담 오래된 순</option><option value="new">최근 상담 순</option></select>
            </div>
            {list.map((s, i) => { const t = total.get(s.s_id), on = cur === s.s_id; return (
              <button key={s.s_id} type="button" onClick={() => open(s.s_id)} aria-current={on ? 'true' : undefined} style={{ display: 'block', width: '100%', boxSizing: 'border-box', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', border: 'none', borderTop: i ? '1px solid ' + K.border : 'none', background: on ? K.active : 'transparent', color: K.text, padding: '10px 14px', transition: K.ease }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>{s.name}</span>
                  <span style={Object.assign({}, cut, { fontSize: 12, color: K.muted })}>{[s.school, s.grade, s.state !== '재원' ? s.state : ''].filter(Boolean).join(' ')}</span>
                  <span style={num}>{filtered && hits.get(s.s_id) ? hits.get(s.s_id).n + '/' : ''}{t ? t.n : 0}건</span>
                </div>
                <div style={{ fontSize: 12, color: K.muted, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>학생 {t && t.kid ? cnlDot(t.kid) : '없음'} · 학부모 {t && t.parent ? cnlDot(t.parent) : '없음'}</div>
              </button>); })}
            {!list.length && <div style={{ padding: 20, fontSize: 13.5, color: K.muted }}>{find ? '찾는 학생이 없습니다.' : filtered ? '조건에 맞는 상담이 없습니다.' : '학생이 없습니다.'}</div>}
          </div>

          <div ref={main} data-main="" style={Object.assign({}, panel, { flex: 1, minWidth: 0, overflowY: 'auto' })}>
            {writing && draft ? (
              <div style={{ padding: 24, maxWidth: 760, display: 'grid', gap: 16 }}>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{draft.edit ? '상담 고치기' : '상담 쓰기'}</div>
                <div>
                  <div style={lab}>학생</div>
                  {target ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{target.name}</span>
                      <span style={{ fontSize: 13, color: K.muted }}>{[target.school, target.grade, target.state !== '재원' ? target.state : ''].filter(Boolean).join(' ')}</span>
                      {!draft.edit && <button type="button" style={Object.assign(btn(false), { height: 28, fontSize: 12 })} onClick={() => { put({ s_id: null }); setWho2(''); }}>학생 바꾸기</button>}
                    </div>) : <>
                    <input autoFocus value={who2} onChange={(e) => setWho2(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && finds.length === 1) { e.preventDefault(); put({ s_id: finds[0].s_id }); } }} placeholder="학생 이름 찾기" aria-label="상담한 학생 찾기" style={Object.assign({}, inp, { width: '100%' })} />
                    {finds.length > 0 && <div style={{ border: '1px solid ' + K.border, borderRadius: K.rCtl, marginTop: 6, maxHeight: 240, overflowY: 'auto' }}>
                      {finds.slice(0, 50).map((s, i) => <button key={s.s_id} type="button" data-find="" onClick={() => put({ s_id: s.s_id })} style={{ display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', boxSizing: 'border-box', textAlign: 'left', border: 'none', borderTop: i ? '1px solid ' + K.border : 'none', background: 'transparent', color: K.text, fontFamily: 'inherit', fontSize: 14, padding: '8px 12px', cursor: 'pointer' }}>
                        <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{s.name}</span><span style={Object.assign({}, cut, { fontSize: 12, color: K.muted })}>{[[s.school, s.grade].filter(Boolean).join(' '), s.state !== '재원' ? s.state : '', clsLabel(s)].filter(Boolean).join(' · ')}</span></button>)}
                    </div>}
                    {who2.trim() && !finds.length && <div style={{ fontSize: 13, color: K.muted, marginTop: 8 }}>찾는 학생이 없습니다.</div>}
                  </>}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                  <div><div style={lab}>누구와</div><div style={{ display: 'flex', gap: 6 }}>{['학생', '학부모'].map((x) => { const on = draft.withWho === x; return <button key={x} type="button" aria-pressed={on} onClick={() => put({ withWho: x })} style={Object.assign(btn(on), { border: '1px solid ' + (on ? K.ink : K.control) })}>{x}</button>; })}</div></div>
                  <div><div style={lab}>상담한 날짜</div><input type="date" value={draft.date} max={cnlToday()} onChange={(e) => put({ date: e.target.value })} aria-label="상담한 날짜" style={Object.assign({}, inp, { colorScheme: dark ? 'dark' : 'light' })} /></div>
                  <div><div style={lab}>종류</div><select value={draft.type} onChange={(e) => put({ type: e.target.value })} aria-label="종류" style={inp}>{(CNL_TYPES.indexOf(draft.type) < 0 ? [draft.type] : []).concat(CNL_TYPES).map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
                  <div><div style={lab}>과목</div><select value={draft.subject || ''} onChange={(e) => put({ subject: e.target.value })} aria-label="과목" style={inp}>{CNL_SUBJECTS.map((x) => <option key={x} value={x}>{x}</option>)}<option value="">없음</option></select></div>
                </div>
                <div><div style={lab}>제목</div><input value={draft.subj} maxLength={100} onChange={(e) => put({ subj: e.target.value })} placeholder="예: 성적상담" aria-label="제목" style={Object.assign({}, inp, { width: '100%' })} /></div>
                <div><div style={lab}>내용</div><textarea value={draft.body} maxLength={20000} rows={12} onChange={(e) => put({ body: e.target.value })} aria-label="내용" style={Object.assign({}, inp, { width: '100%', height: 'auto', padding: 10, lineHeight: 1.6, resize: 'vertical' })} /></div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                  <span style={{ fontSize: 12, color: K.muted }}>{lack}</span>
                  <button type="button" style={btn(false)} onClick={() => { if (!dirty || window.confirm(draft.edit ? '고치던 내용을 버릴까요?' : '쓰던 상담을 지울까요?')) { setDraft(null); setWriting(false); } }}>취소</button>
                  <button type="button" disabled={!!lack || busy} style={Object.assign(btn(true), lack || busy ? { opacity: 0.6, cursor: 'default' } : {})} onClick={save}>{busy ? '저장하는 중…' : '저장'}</button>
                </div>
              </div>
            ) : !stu ? <div style={{ padding: 24, fontSize: 13.5, color: K.muted }}>학생을 고르세요.</div> : (
              <div style={{ padding: 24, maxWidth: 820 }}>
                <div style={{ fontSize: 20, fontWeight: 600 }}>{stu.name}</div>
                <div style={{ fontSize: 12, color: K.muted, margin: '6px 0 16px', lineHeight: 1.6 }}>{[[stu.school, stu.grade].filter(Boolean).join(' '), stu.state !== '재원' ? stu.state : '', clsLabel(stu)].filter(Boolean).join(' · ')}</div>
                {docErr ? <div style={{ fontSize: 13, color: K.neg }}>상담 내용을 불러오지 못했습니다 — {docErr}</div> : !docs ? <SlLoading /> : <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: K.muted }}>
                    {filtered && !allDocs ? '조건에 맞는 상담 ' + okDocs.length + '건 (전체 ' + docs.length + '건)' : '상담 ' + docs.length + '건'}
                    {filtered && okDocs.length < docs.length && <button type="button" style={Object.assign(btn(false), { height: 28, fontSize: 12 })} onClick={() => setAllDocs((v) => !v)}>{allDocs ? '조건에 맞는 것만' : '이 학생 상담 전부 보기'}</button>}
                  </div>
                  {shown.map((r) => <CnlItem key={r.cns_id} r={r} cls={(clsBy.get(r.c_id) || {}).name} subj={subjOf(r)} K={K} onEdit={r.cns_id < 0 && r.p_name === userName ? () => edit(r) : undefined} onDelete={() => del(r)} />)}
                </>}
              </div>)}
          </div>
        </div>)}
    </div>
  );
}

/** 상담 앱의 껍데기 — 상담기록 · 일정 · 예약 링크를 한 앱의 탭으로(2026-12-17 사장님). 탭을 옮겨도 쓰던 상담이 남게 상담기록은 숨겨만 둔다.
 *  init = 처음 열 탭(홈의 상담 일정 버튼은 '일정'). 상담기록을 못 보는 조교는 일정 · 예약 링크만. */
function ConsultApp({ dark, perms, userName, init, onHome, goTo }) {
  const K = TT(dark);
  const canRec = permAllows(perms, 'counsel', userName), canBook = permAllows(perms, 'booking', userName);
  const tabs = (canRec ? [['records', '상담기록']] : []).concat(canBook ? [['schedule', '일정'], ['links', '예약 링크']] : []);
  const ok = (t) => (tabs.some((x) => x[0] === t) ? t : (tabs[0] || [])[0]);
  const [tab, setTab] = useState(ok(init));
  useEffect(() => { setTab(ok(init)); }, [init]);
  const head = (
    <nav style={{ position: 'relative', zIndex: 3, flex: 'none', height: '52px', display: 'flex', alignItems: 'center', gap: '18px', padding: '0 24px', background: K.ground, borderBottom: '1px solid ' + K.border }}>
      <span style={{ fontWeight: 700, fontSize: '17px', letterSpacing: '-0.2px', color: K.text, whiteSpace: 'nowrap' }}>상담</span>
      <div role="tablist" style={{ display: 'flex', gap: '20px', alignSelf: 'stretch' }}>
        {tabs.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ flex: 'none', whiteSpace: 'nowrap', padding: '0 2px', border: 'none', borderBottom: '2px solid ' + (tab === k ? K.ink : 'transparent'), marginBottom: '-1px', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '14px', fontWeight: tab === k ? 600 : 400, color: tab === k ? K.text : K.muted, transition: K.ease }}>{t}</button>)}
      </div>
    </nav>);
  return (<>
    {canRec && <div data-nopop="" style={{ display: tab === 'records' ? 'block' : 'none' }}><CounselApp dark={dark} perms={perms} userName={userName} head={tab === 'records' ? head : null} initSid={goTo ? goTo.sid : null} /></div>}
    {canBook && tab !== 'records' && <BookingApp dark={dark} userName={userName} onHome={onHome} tab={tab} head={head} init={goTo && goTo.linkId ? goTo : null} />}
  </>);
}
