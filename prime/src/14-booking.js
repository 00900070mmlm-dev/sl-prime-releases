// 상담 일정 — 학부모 상담 예약 링크 만들기 · 시간칸 열기 · 예약된 일정 보기
// 학부모는 폰에서 공개 페이지(web/booking/, GitHub Pages)로 예약하고, 여기서는 그 결과를 본다.
// 백엔드: scripts/booking_schema.sql (booking_links · booking_slots + 학부모용 RPC 4개)
// 시간은 전부 한국 시간 기준으로 만들고 보여준다(+09:00 고정 — 한국은 서머타임이 없다).

const BK_PAGE_URL = 'https://my.sl-edu.com/booking/';   // web/CNAME · sl-edu.com DNS 의 my CNAME 으로 연결(GitHub Pages). 학생용 채점은 같은 집의 /student/ 다.
const BK_DOW = ['일', '월', '화', '수', '목', '금', '토'];

function bkParts(iso) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
}
function bkPad(n) { return (n < 10 ? '0' : '') + n; }
function bkHM(p) { return bkPad(p.h) + ':' + bkPad(p.mi); }
function bkDayKey(p) { return p.y + '-' + bkPad(p.m) + '-' + bkPad(p.d); }
function bkDayLabel(p) { return p.m + '월 ' + p.d + '일 (' + BK_DOW[p.w] + ')'; }
function bkEnd(iso, min) { return bkParts(new Date(new Date(iso).getTime() + min * 60000).toISOString()); }
function bkTodayKey() { return bkDayKey(bkParts(new Date().toISOString())); }
// 'YYYY-MM-DD' + 'HH:MM' (한국 시간) → ISO
function bkIso(day, hm) { return new Date(day + 'T' + hm + ':00+09:00').toISOString(); }
function bkPhone(d) { d = String(d || ''); return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d; }
// 전화번호 옆 꼬리표 — 누구 번호인가(2026-11-16 사장님: "학생상담은 전화번호 옆에 (학생), 학부모상담엔 (학부모)").
// 학생 대상 링크이거나 학생이 직접 잡은 예약(parent_name = '학생 본인')이면 학생, 그 밖(학부모 대상 · 비원생)은 학부모.
function bkWho(s, l) { return ((l && l.audience === 'student') || (s && s.parent_name === '학생 본인')) ? '학생' : '학부모'; }
// 비원생 상담은 학생 연락처도 받는다(booking_slots.student_phone — 2026-11-17). 있으면 뒤에 붙여 보여 준다.
function bkPhoneWho(s, l) { const p = bkPhone(s.phone), sp = bkPhone(s.student_phone || ''); return (p ? p + ' ' : '') + '(' + bkWho(s, l) + ')' + (sp ? ' · ' + sp + ' (학생)' : ''); }
function bkLinkUrl(token) { return BK_PAGE_URL + '?k=' + token; }
// 상담 대상(2026-11-16 사장님 — "학생/학부모 선택해서 열 수 있고, 열리면 각 학부모/학생 전용링크에 새로운 탭으로").
// 열려 있는 링크는 **그 선생님이 담임인 반의 재원생**에게 대상의 페이지(학부모 /parents/ · 학생 /student/)에 `상담 예약` 탭으로 뜬다.
// 서버 쪽은 scripts/student_schema.sql(booking_links.audience · portal_*). 그 SQL 을 아직 안 돌렸으면 칸이 없어
// BK_HAS_AUD 가 꺼지고 화면은 예전 그대로다(대상 고르기 없음 · 안내문은 ?k= 링크).
let BK_HAS_AUD = true;
// 반을 골라 여는 상담(2026-11-16 사장님 — "반선택 넣어야 할듯, 해당 반만 여는걸로"). booking_links.class_ids 에 반이 있으면
// 그 반을 듣는 학생에게만 뜬다(담임이 아니어도 된다). 비어 있으면 선생님 담임 반 전체. 칸이 없으면(SQL 전) 반 고르기를 감춘다.
let BK_HAS_CLS = true;
// 한 타임 최대 인원(2026-11-16 사장님 — "한 타임 최대인원도 설정할 수 있게"). 같은 시각에 줄을 인원만큼 둔다(booking_slots.seat 1..N) —
// 줄 하나 = 예약 하나라는 구조는 그대로라 일정 표·취소·홈 할 일이 그대로 돈다. 칸이 없으면(SQL 전) 인원 고르기를 감춘다.
let BK_HAS_SEAT = true;
// 사전 질문(2026-11-16 사장님 — "질문 추가, 사전질문 더 할 수 있게"). 링크에 질문 목록(booking_links.questions), 예약에 같은 순서의 답(booking_slots.answers).
// 예약하는 쪽(일반 상담링크 · 학부모·학생 페이지)이 답을 다 적어야 예약된다. 칸이 없으면(SQL 전) 질문 편집을 감춘다.
let BK_HAS_Q = true;
// 인원 제한 없는 시간칸(2026-11-16 사장님 — "한타임 인원은 직접작성 … 무제한도"). 그 시각의 줄에 unlimited 를 켠다 — 줄은 하나로 시작하고
// 빈 줄이 없을 때 예약이 오면 서버가 줄을 하나 더 만든다(scripts/booking_schema.sql). 칸이 없으면(SQL 전) '무제한' 을 감춘다.
let BK_HAS_UNL = true;
let BK_HAS_SP = true;    // booking_slots.student_phone — SQL(booking_schema.sql) 전이면 꺼진다
function bkQs(l) { return (BK_HAS_Q && l && Array.isArray(l.questions)) ? l.questions.filter((q) => String(q || '').trim()) : []; }
function bkCleanQs(arr) { return (arr || []).map((q) => String(q || '').trim()).filter(Boolean).slice(0, 10); }
// 상담 종류(2026-12-17 사장님). 시험종료후상담이면 시험을 고르고 아래 일곱 질문이 저절로 들어간다 — 전부 필수.
// 답은 순서로 읽는다(서버 booking_exam_sync): 1·2 → 학교시험 레포트, 1~6 → 시험분석, 7 은 담당 강사만 일정에서 본다. **순서를 바꾸면 SQL 도 같이.**
const BK_EXAM_TYPE = '시험종료후상담';
const BK_EXAM_QS = ['틀린 문항', '점수', '이번 시험에서 좋았던 점', '이번 시험 이후로 개선할 점', '이번 교재에서 좋았던 점', '이번 교재에서 아쉬웠던 점', '담당 강사에게 한마디'];
const BK_EXAM_SUBJ = ['영어', '수학', '국어', '과학'];
const bkIsExam = (l) => !!l && l.cs_type === BK_EXAM_TYPE;
const bkExamLabel = (x) => (x ? x.year + ' ' + x.term + '학기 ' + x.exam + ' ' + (x.subject || '') : '');
/** 이미 치렀거나 치르는 중인 학교 시험 — 가까운 것부터 넷 */
function bkExamList(day) {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), out = [];
  [y, y - 1].forEach((yy) => [[11, 2, '기말'], [9, 2, '중간'], [6, 1, '기말'], [4, 1, '중간']].forEach(([from, term, exam]) => { if (yy < y || m >= from) out.push({ year: yy, term, exam }); }));
  return out.slice(0, 4);
}
/** 담당 강사에게 한마디는 그 강사만 본다 */
const bkAnswer = (l, qi, v, me) => (bkIsExam(l) && qi === 6 && l.owner_name !== me && v ? '담당 강사만 볼 수 있습니다' : v);
function BkKind({ type, setType, exam, setExam, owner, locked, inp, lbl, T }) {
  const on = type === BK_EXAM_TYPE, list = bkExamList(bkTodayKey()), key = (x) => x.year + '|' + x.term + '|' + x.exam;
  const opts = exam && !list.some((x) => key(x) === key(exam)) ? [exam].concat(list) : list;
  // 과목은 그 선생님 담임 반의 과목이 하나뿐이면 채워 둔다
  useEffect(() => {
    if (!on || (exam && exam.subject)) return;
    let live = true;
    bkLoadClasses().then((cs) => {
      if (!live) return;
      const ss = Array.from(new Set(cs.filter((c) => (c.teachers || []).indexOf(owner) >= 0).map((c) => BK_EXAM_SUBJ.find((s) => String(c.subject || '').indexOf(s) >= 0)).filter(Boolean)));
      setExam(Object.assign({}, exam || list[0], { subject: ss.length === 1 ? ss[0] : '' }));
    });
    return () => { live = false; };
  }, [on, owner]);
  return (
    <React.Fragment>
      <div style={lbl}>상담 종류</div>
      <select style={inp} aria-label="상담 종류" value={type} disabled={locked} onChange={(e) => setType(e.target.value)}>{CNL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      {locked && <div style={{ fontSize: '12px', color: T.textFaint, marginTop: '6px' }}>이미 예약한 학생이 있어 종류와 시험은 바꿀 수 없습니다.</div>}
      {on && exam && <React.Fragment>
        <div style={lbl}>어느 시험인가요</div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <select style={inp} aria-label="시험" value={key(exam)} disabled={locked} onChange={(e) => setExam(Object.assign({}, opts.find((x) => key(x) === e.target.value), { subject: exam.subject }))}>{opts.map((x) => <option key={key(x)} value={key(x)}>{x.year} {x.term}학기 {x.exam}</option>)}</select>
          <select style={Object.assign({}, inp, { width: '120px', flex: 'none' })} aria-label="과목" value={exam.subject || ''} disabled={locked} onChange={(e) => setExam(Object.assign({}, exam, { subject: e.target.value }))}><option value="">과목</option>{BK_EXAM_SUBJ.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </div>
        <div style={lbl}>학생이 꼭 답해야 하는 질문</div>
        <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', lineHeight: 1.8, color: T.text }}>{BK_EXAM_QS.map((q) => <li key={q}>{q}</li>)}</ol>
      </React.Fragment>}
    </React.Fragment>
  );
}
/** 링크에 저장할 종류·시험·질문. 비원생은 명단에 없어 종류를 달지 않는다 */
function bkKindRow(guest, type, exam, qs) {
  const on = !guest && type === BK_EXAM_TYPE;
  return { cs_type: guest ? null : type, exam: on ? exam : null, questions: on ? BK_EXAM_QS.concat(bkCleanQs(qs).slice(0, 10 - BK_EXAM_QS.length)) : bkCleanQs(qs) };
}
function BkQuestions({ max = 10, value, onChange, inp, btn, T }) {
  return (
    <div>
      {value.map((q, i) => (
        <div key={i} style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '6px' }}>
          <span style={{ flex: 'none', width: '18px', fontSize: '12px', color: T.textFaint, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
          <input style={inp} value={q} maxLength={100} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} placeholder="예: 가장 궁금하신 점은 무엇인가요?" />
          <button type="button" title="이 질문 빼기" onClick={() => onChange(value.filter((_, j) => j !== i))} style={{ flex: 'none', border: 'none', background: 'none', cursor: 'pointer', color: T.textFaint, fontSize: '16px', padding: '0 4px' }}>×</button>
        </div>
      ))}
      {value.length < max && <button type="button" style={btn()} onClick={() => onChange(value.concat(['']))}>+ 질문 추가</button>}
    </div>
  );
}
function bkSlotRows(linkId, plan) {
  const out = [];
  plan.forEach((x) => {
    if (x.unl && BK_HAS_SEAT && BK_HAS_UNL) { out.push({ link_id: linkId, starts_at: x.iso, minutes: x.min, seat: 1, unlimited: true }); return; }   // 무제한 = 줄 하나 + 표시
    const n = BK_HAS_SEAT ? Math.max(1, x.cap || 1) : 1;
    for (let k = 1; k <= n; k++) out.push(Object.assign({ link_id: linkId, starts_at: x.iso, minutes: x.min }, BK_HAS_SEAT ? { seat: k } : {}));
  });
  return out;
}
let BK_CLASSES = null, BK_CLASSES_AT = 0;   // 반 목록(관리용·삭제된 반 제외) — 잠깐(5분) 같이 쓴다. 예전엔 앱을 끌 때까지 그대로라 새 반·옮긴 학생이 안 보였다(2026-12-17)
let BK_TICK = 0;
/** 아직 쓸 만한가 — 5분 안에 읽었고 그사이 새 명단이 안 들어왔을 때만 */
function bkFresh(at) { if (BK_TICK !== ACA_TICK) { BK_TICK = ACA_TICK; BK_CLASSES_AT = 0; BK_ACA_AT = 0; return false; } return Date.now() - at < 5 * 60 * 1000; }
function bkLoadClasses() {
  if (BK_CLASSES && bkFresh(BK_CLASSES_AT)) return Promise.resolve(BK_CLASSES);
  return SB.from('aca_class').select('c_id,name,subject,teachers').eq('deleted', false).eq('is_admin', false).then(({ data, error }) => {
    if (error || !data) return BK_CLASSES || [];
    BK_CLASSES_AT = Date.now();
    BK_CLASSES = data.filter((c) => !/전반처리|강의평가|휴원목록|세미나|설명회|테스트반|프리미엄입시관리/.test(c.name || '')).sort(waClassCmp);
    return BK_CLASSES;
  });
}
function bkCls(l) { return (l && Array.isArray(l.class_ids)) ? l.class_ids : []; }
// 반 고르기 — **주간테스트 관리의 왼쪽 판과 같은 트리**(2026-11-16 사장님: "주간테스트관리 옆에 사이드바로 반선택 뜨는거처럼").
// 지점 → 과목 → 급 → 학교 → 학년 → 반(여러 개). waTree·WaBranchPick·waIsEnglish·WA_LEVELS 를 그대로 쓴다(16-wtadmin.js).
// 아무 반도 안 고르면 선생님 담임 반 전체에 뜬다. 명단은 잠깐 같이 쓴다(bkFresh).
let BK_ACA = null, BK_ACA_AT = 0;
function bkLoadAca() {
  if (BK_ACA && bkFresh(BK_ACA_AT)) return Promise.resolve(BK_ACA);
  return Promise.all([
    SB.from('aca_student').select('s_id,name,grade,state,school,class_ids').eq('state', '재원').limit(3000),
    SB.from('aca_class').select('c_id,name,subjects,teachers,deleted,timetable_text').limit(3000),
  ]).then(([a, b]) => { if (a.error || b.error) return BK_ACA || { students: [], classes: [] }; BK_ACA_AT = Date.now(); BK_ACA = { students: a.data || [], classes: b.data || [] }; return BK_ACA; });
}
// label·emptyHint = 머리 글자와 아무 반도 안 골랐을 때의 안내(시험지 관리의 '주간테스트로 등록' 창이 같이 쓴다 — 거기서는 상담 문구가 맞지 않는다)
function BkClassTree({ owner, value, onChange, dark, T, label, emptyHint }) {
  const K = TT(dark);
  const [aca, setAca] = useState(BK_ACA);
  const [branch, setBranchRaw] = useState(waLoadBranch());
  const [subject, setSubject] = useState('영어');
  const [wide, setWide] = useState(false);   // 전체 반 보기
  const [level, setLevel] = useState(null);
  const [openSchool, setOpenSchool] = useState(null);
  const [openGrade, setOpenGrade] = useState(null);
  const [cq, setCq] = useState('');
  const acaTick = useAcaTick();
  useEffect(() => { let on = true; bkLoadAca().then((r) => { if (on) setAca(r); }); return () => { on = false; }; }, [acaTick]);
  const students = (aca && aca.students) || [], all = (aca && aca.classes) || [];
  const classes = all.filter((c) => waIsEnglish(c, subject, branch));
  const byId = {}; all.forEach((c) => { byId[c.c_id] = c; });
  // 그 선생님의 **본인 반만** 늘어놓는 것이 기본이다(2026-12-17 사장님 — 시험 관리·레포트처럼). '전체 반 보기' 를 켜면 아래 트리. 담임 반이 없는 사람(원장·관리자)은 처음부터 트리.
  const mine = aca ? waMineClasses(all.filter((c) => !c.deleted), students, owner) : [];
  const mineMode = !wide && mine.length > 0;
  const tree = aca ? waTree(students, all, false, owner, subject, branch) : [];
  const levels = WA_LEVELS.map((lv) => ({ level: lv, schools: tree.filter((x) => waSchoolLevel(x.name, x.grades) === lv) })).filter((x) => x.schools.length);
  const curLevel = (level && levels.some((x) => x.level === level)) ? level : (levels[0] || {}).level;
  const shownSchools = (levels.filter((x) => x.level === curLevel)[0] || { schools: [] }).schools;
  const toggle = (id) => onChange(value.indexOf(id) >= 0 ? value.filter((x) => x !== id) : value.concat([id]));
  const headN = (c) => students.filter((x) => (x.class_ids || []).indexOf(c.c_id) >= 0).length;
  const reset = () => { setLevel(null); setOpenSchool(null); setOpenGrade(null); };
  const seg = (on) => ({ border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: '0 12px', fontSize: '13px', fontWeight: on ? 500 : 400, background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease });
  const boxBtn = (open, small) => ({ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', boxSizing: 'border-box', fontSize: '13px', height: small ? '32px' : '34px', padding: '0 10px', borderRadius: K.rCtl + 'px',
    border: 'none', background: open ? K.active : 'transparent', color: K.text, fontWeight: open ? 500 : 400, transition: K.ease });
  const caretS = (open) => ({ flex: 'none', width: '14px', textAlign: 'center', fontSize: '11px', lineHeight: '13px', color: K.muted, display: 'inline-block', transform: open ? 'rotate(180deg)' : 'none', transition: K.ease });
  const row = (c) => {
    const on = value.indexOf(c.c_id) >= 0;
    return (
      <button key={c.c_id} type="button" onClick={() => toggle(c.c_id)} style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: K.rCtl + 'px', height: '32px', padding: '0 10px', fontSize: '13px', background: on ? K.active : 'transparent', color: on ? K.text : K.muted, fontWeight: on ? 500 : 400, transition: K.ease }}>
        <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: on ? K.ink : K.muted, opacity: on ? 1 : 0.45 }}></span>
        <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
        <span style={{ flex: 'none', color: K.muted, fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>{headN(c)}명</span>
      </button>
    );
  };
  // 본인 반 목록에서는 고른 줄이 목록에 바로 보인다 — 목록에 없는 반(다른 선생님 반)만 위에 칩으로
  const sel = value.filter((id) => !mineMode || !mine.some((c) => c.c_id === id)).map((id) => byId[id] || { c_id: id, name: '반 ' + id });
  return (
    <div data-mpane="" style={{ flex: 'none', width: '270px', boxSizing: 'border-box', padding: '12px', maxHeight: '640px', overflowY: 'auto', background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard + 'px' }}>
      <div style={{ fontSize: '12px', fontWeight: 500, color: K.muted, margin: '0 2px 8px' }}>{label == null ? '상담을 열 반' : label}</div>
      {mine.length > 0 && (
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px' }}>
          <input type="checkbox" style={{ accentColor: K.ink }} checked={wide} onChange={(e) => { setWide(e.target.checked); reset(); }} />
          <span>전체 반 보기</span>
        </label>
      )}
      {!mineMode && <WaBranchPick value={branch} onChange={(b) => { setBranchRaw(b); reset(); }} T={T} dark={dark} />}
      {!mineMode && <div style={{ display: 'inline-flex', gap: '2px', padding: '2px', marginBottom: '10px', borderRadius: K.rCtl + 'px', background: K.raised }}>
        {['영어', '수학'].map((sj) => <button key={sj} type="button" onClick={() => { setSubject(sj); reset(); }} style={seg(subject === sj)}>{sj}</button>)}
      </div>}
      {sel.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
          {sel.map((c) => (
            <button key={c.c_id} type="button" onClick={() => toggle(c.c_id)} title="빼기"
              style={{ display: 'flex', alignItems: 'center', gap: '5px', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', padding: '3px 8px 3px 10px', fontSize: '12px', background: K.raised, color: K.text, fontWeight: 500, transition: K.ease }}>
              <span>{c.name}</span><span style={{ fontSize: '13px', lineHeight: '13px', opacity: 0.75 }}>×</span>
            </button>
          ))}
          <button type="button" onClick={() => onChange([])} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '12px', color: K.muted, fontFamily: 'inherit' }}>전체 해제</button>
        </div>
      ) : !value.length && emptyHint !== '' && <div style={{ fontSize: '12px', color: K.muted, padding: '0 4px 10px', lineHeight: 1.6 }}>{emptyHint == null ? owner + ' 선생님 담임 반 전체' : emptyHint}</div>}
      {mineMode && <div style={{ padding: '0 4px 6px', fontSize: '12px', color: K.muted }}>{(owner || '') + ' 선생님 반 ' + mine.length + '개'}</div>}
      {mineMode && mine.map(row)}
      {!mineMode && <React.Fragment>
      <input value={cq} onChange={(e) => setCq(e.target.value)} placeholder="반 이름으로 찾기"
        style={{ width: '100%', boxSizing: 'border-box', marginBottom: '8px', border: '1px solid ' + K.control, borderRadius: K.rCtl + 'px', padding: '7px 10px', fontSize: '13px', fontFamily: 'inherit', background: K.surface, color: K.text, outline: 'none' }} />
      {!!cq.trim() && <div style={{ marginBottom: '10px' }}>{classes.filter((c) => !c.deleted && String(c.name).replace(/\s/g, '').indexOf(cq.trim().replace(/\s/g, '')) >= 0).sort(waClassCmp).slice(0, 12).map(row)}</div>}
      {!aca && <div style={{ fontSize: '12.5px', color: K.muted, padding: '8px 4px' }}>반 목록을 불러오는 중…</div>}
      <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '2px', padding: '2px', marginBottom: '10px', borderRadius: K.rCtl + 'px', background: K.raised }}>
        {levels.map((sec) => (
          <button key={sec.level} type="button" onClick={() => { setLevel(sec.level); setOpenSchool(null); setOpenGrade(null); }} style={Object.assign(seg(sec.level === curLevel), { padding: '0 10px' })}>
            {WA_LEVEL_CHIP[sec.level] || sec.level}<span style={{ marginLeft: '4px', fontSize: '12px', color: K.muted }}>{sec.schools.length}</span>
          </button>
        ))}
      </div>
      {shownSchools.map((sc) => {
        const scOpen = openSchool === sc.name;
        return (
          <div key={sc.name} style={{ marginBottom: '2px' }}>
            <button type="button" onClick={() => setOpenSchool(scOpen ? null : sc.name)} style={boxBtn(scOpen)}>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sc.name}</span>
              <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{sc.flat ? sc.grades[0].classes.length + '반' : sc.grades.length + '개 학년'}</span>
              <span style={caretS(scOpen)}>▾</span>
            </button>
            {scOpen && (
              <div style={{ margin: '2px 0 0 12px' }}>
                {sc.grades.map((g) => {
                  const gKey = sc.name + '|' + g.grade, gOpen = sc.flat || openGrade === gKey;
                  const ids = g.classes.map((c) => c.c_id), allIn = ids.every((x) => value.indexOf(x) >= 0);
                  return (
                    <div key={gKey} style={{ marginBottom: '3px' }}>
                      {!sc.flat && <button type="button" onClick={() => setOpenGrade(gOpen ? null : gKey)} style={boxBtn(gOpen, true)}>
                        <span style={{ flex: 1, minWidth: 0 }}>{g.grade}</span>
                        <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{g.classes.length}반</span>
                        <span style={caretS(gOpen)}>▾</span>
                      </button>}
                      {gOpen && (
                        <div style={{ margin: sc.flat ? '0' : '2px 0 0 12px' }}>
                          {g.classes.length > 1 && (
                            <button type="button" onClick={() => onChange(allIn ? value.filter((x) => ids.indexOf(x) < 0) : value.concat(ids.filter((x) => value.indexOf(x) < 0)))}
                              style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px', color: K.muted, padding: '3px 6px', margin: '0 0 2px 4px' }}>{allIn ? '이 학년 전체 해제' : '이 학년 전체 선택'}</button>
                          )}
                          {g.classes.map(row)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      </React.Fragment>}
    </div>
  );
}
// 비원생(guest)은 대상 페이지가 없다 — 예전처럼 일반 상담링크(/booking/?k=…)를 뿌린다(2026-11-16 사장님: "비원생에 체크하면 그냥 일반상담링크로").
const BK_AUD = { parents: { label: '학부모', page: 'https://my.sl-edu.com/parents/', name: '학부모 페이지' }, student: { label: '학생', page: 'https://my.sl-edu.com/student/', name: '학생 페이지' } };
function bkAud(l) { return BK_AUD[l && l.audience] ? l.audience : 'parents'; }
function bkGuest(l) { return !BK_HAS_AUD || (l && l.audience === 'guest'); }
// 뿌리는 주소 — 원생 대상은 그 대상의 페이지(/parents/ · /student/), 비원생은 일반 상담링크(/booking/?k=).
// 원생 대상 링크의 ?k= 주소는 어디에도 내주지 않고, 누가 들어와도 예약 페이지가 받지 않는다(2026-11-17 사장님 — "아예 쓸 일이 없게").
function bkShareUrl(l) { return bkGuest(l) ? bkLinkUrl(l.token) : BK_AUD[bkAud(l)].page; }
function bkInvite(l) {
  const a = BK_AUD[bkAud(l)];
  return '[SL PRIME] ' + l.title + '\n'
    + '안녕하세요, SL PRIME ' + l.owner_name + ' 선생님입니다.\n'
    + (!bkGuest(l)
      ? '아래 ' + a.name + '에 로그인하시면 「상담 예약」에서 편하신 시간을 고르실 수 있습니다.\n' + a.page
      : '아래 링크에서 편하신 상담 시간을 골라 예약해 주세요.\n' + bkLinkUrl(l.token));
}
// 이 링크가 대상 페이지에 뜨는 학생 수 — 선생님(owner_name)이 담임인 반의 재원생. 서버의 portal_link_ok 와 같은 기준.
async function bkTargetCount(owner, classIds) {
  let ids = classIds || [];
  if (!ids.length) {
    const c = await SB.from('aca_class').select('c_id').contains('teachers', [owner]).eq('deleted', false).eq('is_admin', false);
    if (c.error) return null;
    ids = (c.data || []).map((x) => x.c_id);
  }
  if (!ids.length) return 0;
  const r = await SB.from('aca_student').select('s_id', { count: 'exact', head: true }).eq('state', '재원').overlaps('class_ids', ids);
  return r.error ? null : (r.count || 0);
}
function BkAudPick({ value, onChange, dark }) {
  const K = TT(dark);
  return (
    <div style={{ display: 'inline-flex', padding: '2px', borderRadius: K.rCtl + 'px', background: K.raised }}>
      {Object.keys(BK_AUD).map((k) => (
        <button key={k} type="button" onClick={() => onChange(k)} style={{ height: '28px', padding: '0 16px', whiteSpace: 'nowrap', border: 'none', borderRadius: '4px', cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', fontWeight: value === k ? 500 : 400, background: value === k ? K.surface : 'transparent', color: value === k ? K.text : K.muted, transition: K.ease }}>{BK_AUD[k].label}</button>
      ))}
    </div>
  );
}
function bkCopy(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(() => bkCopyFallback(text));
  bkCopyFallback(text);
  return Promise.resolve();
}
function bkCopyFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
}
function bkErrText(e) {
  const msg = String((e && e.message) || e);
  // 테이블이 없으면(SQL 미실행) PostgREST 가 "relation ... does not exist" / PGRST205 를 준다
  if (/booking_(links|slots)/.test(msg) && /(exist|schema cache|find)/i.test(msg)) return '상담 예약 DB가 아직 준비되지 않았습니다. 관리자에게 scripts/booking_schema.sql 실행을 요청해 주세요.';
  return msg;
}

// ── 앱 안 확인창 ── window.alert/confirm 대신 쓴다.
// 윈도우 Electron 에서 네이티브 alert/confirm 을 한 번 띄우고 닫으면 그 뒤로 입력칸에 글자가 안 쳐진다
// (창이 키보드 포커스를 잃는 Electron 버그 — 다른 창을 눌렀다 돌아와야 풀린다). 그래서 이 화면은 DOM 으로 직접 그린다.
// bkAsk(문구) → Promise<boolean>. { cancel:false } 면 확인 버튼만(알림), { danger:true } 면 빨간 확인 버튼.
function bkAsk(msg, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const dark = !!document.querySelector('[data-root].dark');
    const K = TT(dark);   // taste 디자인: 8px 카드 · 6px 버튼 · 먹 주 버튼 · 위험은 투명 + neg 글자
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.32);font-family:inherit';
    const box = document.createElement('div');
    box.style.cssText = 'width:360px;max-width:86vw;border-radius:8px;padding:22px 22px 16px;box-shadow:0 8px 24px rgba(0,0,0,0.12);'
      + 'background:' + K.surface + ';color:' + K.text + ';border:1px solid ' + K.border;
    const text = document.createElement('div');
    text.style.cssText = 'font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:keep-all';
    text.textContent = msg;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:18px';
    const mk = (label, primary) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'cursor:pointer;font:inherit;font-size:13px;font-weight:500;height:32px;padding:0 16px;border-radius:6px;'
        + (primary
          ? (opt.danger ? 'color:' + K.neg + ';background:transparent;border:1px solid ' + K.control : 'color:' + K.inkText + ';background:' + K.ink + ';border:1px solid ' + K.ink)
          : 'color:' + K.text + ';background:transparent;border:1px solid ' + K.control);
      return b;
    };
    const done = (v) => { document.removeEventListener('keydown', onKey, true); wrap.remove(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); done(opt.cancel === false); }
      else if (e.key === 'Enter') { e.preventDefault(); done(true); }
    };
    if (opt.cancel !== false) { const c = mk(opt.cancelText || '취소', false); c.onclick = () => done(false); row.appendChild(c); }
    const ok = mk(opt.okText || '확인', true); ok.onclick = () => done(true); row.appendChild(ok);
    box.appendChild(text); box.appendChild(row); wrap.appendChild(box);
    wrap.onclick = (e) => { if (e.target === wrap) done(opt.cancel === false); };
    document.body.appendChild(wrap);
    document.addEventListener('keydown', onKey, true);
    ok.focus();
  });
}
function bkAlert(msg) { return bkAsk(msg, { cancel: false }); }

/** 홈 브리핑용: 오늘 내 상담 일정 문장 목록. 테이블이 없거나 실패하면 빈 배열. */
async function bkTodayBrief(userName) {
  const t = bkTodayKey();
  const from = bkIso(t, '00:00');
  const to = new Date(new Date(from).getTime() + 24 * 3600000).toISOString();
  const { data, error } = await SB.from('booking_slots')
    .select('starts_at,minutes,parent_name,student_name,booking_links!inner(owner_name)')
    .not('booked_at', 'is', null).gte('starts_at', from).lt('starts_at', to)
    .eq('booking_links.owner_name', userName).order('starts_at');
  if (error || !data) return [];
  return data.map((s) => bkHM(bkParts(s.starts_at)) + ' 상담 — ' + s.student_name + (s.parent_name === '학생 본인' ? ' 학생' : ' 학부모(' + s.parent_name + ')'));
}

// 상담 앱(43-counsel.js 의 ConsultApp)의 '일정' · '예약 링크' 탭이다(2026-12-17 사장님 — 통합). 머리와 탭은 그쪽이 넘긴다. tab: 'schedule' | 'links'
function BookingApp({ dark, userName, onHome, tab, head, init }) {   // init = LUCY 의 바로가기 { linkId, own }
  const T = THEME(dark);
  const K = TT(dark);   // taste 디자인 — 크롬은 먹/회색, 파랑(hue)은 예약된 시간(데이터)에만
  const [links, setLinks] = useState(null);       // null = 로딩
  const [err, setErr] = useState('');
  const [myId, setMyId] = useState(null);
  const [amAdmin, setAmAdmin] = useState(false);   // 남의 링크도 고칠 수 있는 사람(DB 정책 booking_is_admin 과 같은 기준: 관리자·개발자)
  const [who, setWho] = useState(init && !init.own ? 'all' : 'me');            // 예약 링크 탭: 'me' | 'all' | 선생님 이름
  const [scope, setScope] = useState('mine');     // 일정: 'mine' | 'all'
  const [showFree, setShowFree] = useState(false);
  const [day, setDay] = useState(bkTodayKey());   // 일정 탭: 보고 있는 날짜(YYYY-MM-DD, 한국 시간)
  const [selId, setSelId] = useState(init ? init.linkId : null);       // 링크 탭: 선택한 링크 id | 'new'
  const [toast, setToast] = useState('');

  const load = () => {
    setErr('');
    const q = () => SB.from('booking_links')
      .select('id,token,owner_id,owner_name,title,place,note,active,created_at,cs_type,exam,' + (BK_HAS_AUD ? 'audience,' : '') + (BK_HAS_AUD && BK_HAS_CLS ? 'class_ids,' : '') + (BK_HAS_Q ? 'questions,' : '') + 'booking_slots(id,starts_at,minutes,parent_name,student_name,phone,memo,booked_at' + (BK_HAS_SP ? ',student_phone' : '') + (BK_HAS_SEAT ? ',seat' : '') + (BK_HAS_SEAT && BK_HAS_UNL ? ',unlimited' : '') + (BK_HAS_Q ? ',answers' : '') + ')')
      .order('created_at', { ascending: false });
    return q()
      .then((r) => { if (r.error && BK_HAS_SP && /student_phone/.test(String(r.error.message || ''))) { BK_HAS_SP = false; return q(); } return r; })
      .then((r) => { if (r.error && BK_HAS_UNL && /unlimited/.test(String(r.error.message || ''))) { BK_HAS_UNL = false; return q(); } return r; })
      .then((r) => { if (r.error && BK_HAS_Q && /questions|answers/.test(String(r.error.message || ''))) { BK_HAS_Q = false; return q(); } return r; })
      .then((r) => { if (r.error && BK_HAS_SEAT && /seat/.test(String(r.error.message || ''))) { BK_HAS_SEAT = false; return q(); } return r; })
      .then((r) => { if (r.error && BK_HAS_AUD && BK_HAS_CLS && /class_ids/.test(String(r.error.message || ''))) { BK_HAS_CLS = false; return q(); } return r; })
      .then((r) => { if (r.error && BK_HAS_AUD && /audience/.test(String(r.error.message || ''))) { BK_HAS_AUD = false; return q(); } return r; })
      .then(({ data, error }) => {
        if (error) { setErr(bkErrText(error)); setLinks([]); return; }
        (data || []).forEach((l) => { l.booking_slots.sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1)); });
        setLinks(data || []);
      });
  };
  useEffect(() => {
    SB.auth.getSession().then(({ data }) => { const u = data.session && data.session.user; setMyId(u && u.id); setAmAdmin(['개발자', '관리자', 'all'].includes(((u && u.user_metadata) || {}).perms || '')); });
    load();
    // 학부모가 폰에서 예약하면 30초 안에 보이게
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 1800); };
  const mine = (l) => l.owner_id === myId;
  const myLinks = (links || []).filter(mine);
  // 예약 링크 탭은 강사별로 골라 본다(2026-11-17 사장님 — "만든 본인만 말고 강사별로 선택할 수 있게 해서 모두가 볼 수 있게끔").
  // '내 링크' = 내가 만들었거나 내가 담당 선생님인 링크. 남의 링크는 보기만 한다(고치기·시간칸·취소는 만든 사람과 관리자·개발자 — DB 정책과 같다).
  const isMine = (l) => mine(l) || l.owner_name === userName;
  const canEdit = (l) => mine(l) || amAdmin;
  // 선생님 목록 = **지금 링크를 열어 둔 선생님만**(2026-11-17 사장님 — "링크 안 연 선생님은 보여주지 마", "상담일이 지나 마감된 선생님 것도 안 떠야 함").
  // 열어 둔 링크 = **앞으로 시간칸이 남은 것**. `예약 마감`을 누른 링크도 날짜가 남았으면 뜬다(같은 날 사장님 — "예약마감을 클릭한 경우엔 떠야 해,
  // 예약 날짜가 지난 경우와 링크가 아무것도 없는 선생님들만 안 뜨면 됨"). 남의 링크는 이런 것만 보이고, 내 링크는 날짜가 지난 것도 다 보인다(내가 관리해야 하니까).
  // 한때 직원 전원을 올렸는데(같은 날), 링크가 없는 이름을 골라 봐야 빈 목록이라 도로 뺐다.
  const isOpen = (l) => l.booking_slots.some((s) => new Date(s.starts_at) > new Date());
  const linkCount = (n) => (links || []).filter((l) => l.owner_name === n && isOpen(l)).length;
  const teachers = Array.from(new Set((links || []).filter((l) => isOpen(l) && !isMine(l)).map((l) => l.owner_name).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko'));
  const shownLinks = (links || []).filter((l) => who === 'me' ? isMine(l) : who === 'all' ? (isMine(l) || isOpen(l)) : (l.owner_name === who && isOpen(l)));

  // ── 공통 스타일 ──
  const panel = { borderRadius: K.rCard + 'px', background: K.surface, border: '1px solid ' + K.border };
  const inp = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: K.rCtl + 'px', border: '1px solid ' + K.control, background: K.surface, color: K.text, fontFamily: 'inherit', fontSize: '13.5px', outline: 'none', colorScheme: dark ? 'dark' : 'light' };
  // 주 버튼 = 먹 바탕 흰 글자 · 보조 = 투명 + 1px control 선 · 위험 = 투명 + neg 글자
  const btn = (kind) => ({
    cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', fontWeight: 500, padding: '7px 14px', borderRadius: K.rCtl + 'px',
    border: '1px solid ' + (kind === 'primary' ? K.ink : K.control),
    background: kind === 'primary' ? K.ink : 'transparent',
    color: kind === 'primary' ? K.inkText : kind === 'danger' ? K.neg : K.text, transition: K.ease,
  });
  const segBtn = (on) => ({ flex: 'none', height: '28px', padding: '0 12px', whiteSpace: 'nowrap', border: 'none', borderRadius: '4px', cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', fontWeight: on ? 500 : 400, background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease });
  const lbl = { fontSize: '12px', fontWeight: 500, color: K.muted, margin: '12px 2px 6px' };

  // ── 예약 취소(학원 쪽) ──
  const cancelSlot = async (s) => {
    if (!(await bkAsk(bkDayLabel(bkParts(s.starts_at)) + ' ' + bkHM(bkParts(s.starts_at)) + ' ' + s.student_name + ' 학부모 상담 예약을 취소할까요?\n(학부모에게는 따로 연락해 주세요)', { okText: '예약 취소', cancelText: '닫기', danger: true }))) return;
    const { error } = await SB.from('booking_slots').update({ parent_name: null, student_name: null, phone: null, memo: null, booked_at: null, cancel_token: null }).eq('id', s.id);
    if (error) { bkAlert('취소하지 못했습니다: ' + bkErrText(error)); return; }
    flash('예약을 취소했습니다'); load();
  };

  // ════════════════ 일정 탭 (하루 단위 표) ════════════════
  const renderSchedule = () => {
    const today = bkTodayKey();
    const p = bkParts(bkIso(day, '12:00'));
    const shift = (n) => setDay(bkDayKey(bkParts(new Date(new Date(bkIso(day, '12:00')).getTime() + n * 86400000).toISOString())));
    const rows = [];
    (links || []).forEach((l) => {
      if (scope === 'mine' && l.owner_name !== userName) return;   // 내 일정 = 내가 담당 선생님인 상담(누가 만들었든)
      const freeAt = {};   // 시각 → 빈 자리 줄(한 타임 여러 명이면 빈 자리가 여러 줄이다 — 한 줄로 모은다)
      l.booking_slots.forEach((s) => {
        if (!s.booked_at && !showFree) return;
        if (bkDayKey(bkParts(s.starts_at)) !== day) return;
        if (!s.booked_at) { if (freeAt[s.starts_at]) { freeAt[s.starts_at].free++; return; } freeAt[s.starts_at] = { s, l, free: 1 }; rows.push(freeAt[s.starts_at]); return; }
        rows.push({ s, l });
      });
    });
    rows.sort((a, b) => (a.s.starts_at < b.s.starts_at ? -1 : 1));
    const booked = rows.filter((x) => x.s.booked_at).length;
    const groups = [];   // [{ key, title, qs, rows }] — 질문 없는 것 한 묶음 + 질문 있는 링크마다 한 묶음
    rows.forEach((r) => { const qs = bkQs(r.l), key = qs.length ? r.l.id : '-'; let g = groups.find((x) => x.key === key); if (!g) { g = { key, title: r.l.title, qs, rows: [] }; groups.push(g); } g.rows.push(r); });
    groups.sort((a, b) => (a.key === '-' ? -1 : b.key === '-' ? 1 : 0));
    const th = { textAlign: 'left', height: '40px', padding: '0 12px', fontSize: '12px', fontWeight: 400, color: K.muted, borderBottom: '1px solid ' + K.border, whiteSpace: 'nowrap' };
    const td = { padding: '12px 12px', fontSize: '13.5px', borderBottom: '1px solid ' + K.rule, verticalAlign: 'top' };

    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '16px 20px 20px' }}>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
          <button style={btn()} onClick={() => shift(-1)}>‹</button>
          <div style={{ fontSize: '19px', fontWeight: 600, minWidth: '170px', textAlign: 'center', color: p.w === 0 ? K.neg : p.w === 6 ? K.hue : K.text }}>{bkDayLabel(p)}</div>
          <button style={btn()} onClick={() => shift(1)}>›</button>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} style={Object.assign({}, inp, { width: '150px' })} />
          {day !== today && <button style={btn()} onClick={() => setDay(today)}>오늘</button>}
          <span style={{ fontSize: '13.5px', color: K.muted, marginLeft: '6px' }}>예약 <b style={{ color: K.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{booked}</b>건</span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '13px', color: K.muted, cursor: 'pointer', marginRight: '6px' }}>
              <input type="checkbox" style={{ accentColor: K.ink }} checked={showFree} onChange={(e) => setShowFree(e.target.checked)} /> 빈 시간도 보기
            </label>
            <span style={{ display: 'inline-flex', gap: '2px', padding: '2px', background: K.raised, borderRadius: K.rCtl + 'px' }}>
              {[['mine', '내 일정'], ['all', '전체']].map(([k, t]) => (
                <button key={k} style={segBtn(scope === k)} onClick={() => setScope(k)}>{t}</button>
              ))}
            </span>
          </div>
        </div>
        <div style={Object.assign({}, panel, { flex: 1, minHeight: 0, overflow: 'auto', padding: '4px 8px' })}>
          {!rows.length ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', color: K.muted, fontSize: '14px' }}>이 날은 {showFree ? '열린 시간이' : '예약이'} 없습니다</div>
          ) : (
            // 사전 질문이 있는 상담은 **링크마다 표를 따로** 그린다 — 맨 윗줄에 질문, 그 아래 줄마다 답(2026-11-16 사장님: "시트처럼 맨윗줄에 질문, 아래엔 답변 — 연락처 옆에 질문").
            // 질문이 없는 상담은 예전처럼 한 표에 모은다.
            <React.Fragment>{groups.map((g) => { const qs = g.qs; return (
              <div key={g.key} style={{ marginBottom: groups.length > 1 ? '20px' : 0, overflowX: 'auto' }}>
                {qs.length > 0 && <div style={{ padding: '12px 12px 4px', fontSize: '13px', fontWeight: 600 }}>{g.title}<span style={{ fontWeight: 400, color: K.muted, marginLeft: '8px' }}>사전 질문 {qs.length}개</span></div>}
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>시간</th><th style={th}>학생</th><th style={th}>학부모</th><th style={th}>연락처</th>{qs.map((q, qi) => <th key={qi} style={Object.assign({}, th, { whiteSpace: 'normal', minWidth: '120px', color: K.text, fontWeight: 500 })}>{q}</th>)}
                  <th style={th}>상담</th>{scope === 'all' && <th style={th}>선생님</th>}<th style={th}>상담 내용</th><th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map(({ s, l, free }) => {
                  const st = bkParts(s.starts_at), en = bkEnd(s.starts_at, s.minutes);
                  const time = <td style={Object.assign({}, td, { fontWeight: s.booked_at ? 600 : 400, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: s.booked_at ? K.hue : K.muted })}>{bkHM(st)}–{bkHM(en)}</td>;
                  if (!s.booked_at) return (
                    <tr key={s.id}>{time}<td style={Object.assign({}, td, { color: T.textFaint })} colSpan={3 + qs.length}>빈 시간{s.unlimited ? ' · 인원 제한 없음' : free > 1 ? ' · ' + free + '자리' : ''}</td>
                      <td style={Object.assign({}, td, { color: T.textFaint })}>{l.title}</td>{scope === 'all' && <td style={Object.assign({}, td, { color: T.textFaint })}>{l.owner_name}</td>}<td style={td}></td><td style={td}></td></tr>
                  );
                  return (
                    <tr key={s.id}>
                      {time}
                      <td style={Object.assign({}, td, { fontWeight: 500, whiteSpace: 'nowrap' })}>{s.student_name}</td>
                      <td style={Object.assign({}, td, { whiteSpace: 'nowrap' })}>{s.parent_name}</td>
                      <td style={Object.assign({}, td, { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' })}>{bkPhoneWho(s, l)}</td>
                      {qs.map((q, qi) => { const v = bkAnswer(l, qi, (Array.isArray(s.answers) ? s.answers[qi] : '') || '', userName); return <td key={qi} style={Object.assign({}, td, { whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxWidth: '260px', color: v ? T.text : T.textFaint })}>{v || '—'}</td>; })}
                      <td style={Object.assign({}, td, { color: T.textDim })}>{l.title}</td>
                      {scope === 'all' && <td style={Object.assign({}, td, { whiteSpace: 'nowrap', color: T.textDim })}>{l.owner_name}</td>}
                      <td style={Object.assign({}, td, { whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxWidth: '360px', color: s.memo ? T.text : T.textFaint })}>{s.memo || '—'}</td>
                      <td style={Object.assign({}, td, { textAlign: 'right' })}>{mine(l) && <button onClick={() => cancelSlot(s)} style={Object.assign(btn('danger'), { padding: '5px 11px', fontSize: '12px' })}>취소</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
              </div>
            ); })}</React.Fragment>
          )}
        </div>
      </div>
    );
  };

  // ════════════════ 링크 탭 ════════════════
  const sel = selId === 'new' ? null : (links || []).find((l) => l.id === selId) || null;

  const renderLinks = () => (
    <div data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <aside data-mpane="" style={Object.assign({}, panel, { flex: 'none', width: '280px', margin: '16px 0 16px 16px', padding: '12px', display: 'flex', flexDirection: 'column', minHeight: 0 })}>
        <button style={Object.assign(btn('primary'), { marginBottom: '10px' })} onClick={() => setSelId('new')}>+ 새 상담 링크</button>
        <select data-bk="who" style={Object.assign({}, inp, { marginBottom: '10px' })} value={who} onChange={(e) => { setWho(e.target.value); setSelId(null); }}>
          <option value="me">내 링크</option>
          <option value="all">전체 선생님</option>
          {teachers.map((n) => <option key={n} value={n}>{n} 선생님{linkCount(n) ? ' (' + linkCount(n) + ')' : ''}</option>)}
        </select>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {!shownLinks.length && <div style={{ padding: '24px 8px', textAlign: 'center', fontSize: '12.5px', color: T.textFaint, lineHeight: 1.6 }}>{who === 'me' ? <React.Fragment>아직 만든 링크가 없습니다.<br />새 상담 링크를 만들어 보세요.</React.Fragment> : who === 'all' ? '열려 있는 링크가 없습니다.' : who + ' 선생님이 열어 둔 링크가 없습니다.'}</div>}
          {shownLinks.map((l) => {
            const fut = l.booking_slots.filter((s) => new Date(s.starts_at) > new Date());
            const booked = fut.filter((s) => s.booked_at).length;
            const on = l.id === selId;
            return (
              <button key={l.id} onClick={() => setSelId(l.id)} style={{ textAlign: 'left', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: '10px 12px', borderRadius: K.rCtl + 'px', background: on ? K.active : 'transparent', color: K.text, transition: K.ease }}>
                <div style={{ fontSize: '13.5px', fontWeight: on ? 600 : 500, display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title}</span>
                  {!l.active && <span style={{ flex: 'none', fontSize: '11px', color: T.textFaint, fontWeight: 500 }}>마감</span>}
                </div>
                <div style={{ fontSize: '12px', color: T.textDim, marginTop: '2px' }}>{who !== 'me' && l.owner_name + ' · '}예약 {booked} / {fut.length}칸</div>
              </button>
            );
          })}
        </div>
      </aside>
      <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '16px 20px 24px' }}>
        {selId === 'new' && <BkLinkForm T={T} dark={dark} inp={inp} btn={btn} lbl={lbl} panel={panel} userName={userName}
          onSaved={(id, n) => { load().then(() => setSelId(id)); flash(n ? '링크를 만들고 ' + n + '칸을 열었습니다 — 안내문을 복사해 보내세요' : '링크를 만들었습니다 — 이제 시간칸을 여세요'); }} onCancel={() => setSelId(null)} />}
        {sel && <BkLinkDetail key={sel.id} link={sel} me={userName} T={T} dark={dark} inp={inp} btn={btn} lbl={lbl} panel={panel} PC={K.hue}
          canEdit={canEdit(sel)} reload={load} flash={flash} cancelSlot={cancelSlot} onDeleted={() => { setSelId(null); load(); }} />}
        {!selId && (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: T.textFaint, fontSize: '13.5px', lineHeight: 1.8 }}>
            링크를 고르세요.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div data-root="" className={dark ? 'dark' : ''} style={{ height: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', background: K.ground, fontFamily: TT_FONT, color: K.text }}>
      {head}
      {err && <div style={{ margin: '14px 20px 0', padding: '12px 14px', borderRadius: K.rCtl + 'px', background: K.surface, border: '1px solid ' + K.border, fontSize: '13px', color: K.neg }}>{err}</div>}
      {links === null
        ? <SlLoading pad={60} />
        : tab === 'schedule' ? renderSchedule() : renderLinks()}
      {toast && <div style={{ position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', padding: '10px 16px', borderRadius: K.rCtl + 'px', background: K.ink, color: K.inkText, fontSize: '13px', zIndex: 50, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>{toast}</div>}
    </div>
  );
}

// 담당 선생님 — 직원 이름 목록에서 고르거나 직접 입력(외부 강사 등)
function BkTeacherInput({ style, value, onChange }) {
  return (
    <React.Fragment>
      <input style={style} list="bk-teachers" value={value} onChange={(e) => onChange(e.target.value)} placeholder="이름을 고르거나 입력" />
      <datalist id="bk-teachers">{Object.keys(NAME_TO_EMAIL).filter((n) => n !== 'LUCY').map((n) => <option key={n} value={n} />)}</datalist>
    </React.Fragment>
  );
}

// 새 링크 만들기
function BkLinkForm({ T, dark, inp, btn, lbl, panel, userName, onSaved, onCancel }) {
  const [title, setTitle] = useState('');
  const [teacher, setTeacher] = useState(userName);
  const [place, setPlace] = useState('SL PRIME 상담실');
  const [note, setNote] = useState('');
  const [aud, setAud] = useState('parents');
  const [cls, setCls] = useState([]);
  const [guest, setGuest] = useState(false);   // 비원생 — 일반 상담링크
  const [qs, setQs] = useState([]);            // 사전 질문
  const [type, setType] = useState(CNL_TYPES[0]);
  const [exam, setExam] = useState(null);      // { year, term, exam, subject }
  const pickType = (t) => { setType(t); if (t === BK_EXAM_TYPE) setAud('student'); };
  const [rows, setRows] = useState([bkNewRow()]);
  const [busy, setBusy] = useState(false);
  const isExam = !guest && type === BK_EXAM_TYPE, ok = title.trim() && (!isExam || (exam && exam.subject));
  const { plan } = bkPlan(rows, new Set());
  // 링크와 시간칸을 한 번에 만든다(시간칸은 비워 두고 나중에 열어도 된다)
  const save = async () => {
    if (!ok) return;
    setBusy(true);
    const { data, error } = await SB.from('booking_links').insert(Object.assign({ owner_name: teacher.trim() || userName, title: title.trim(), place: place.trim(), note: note.trim() }, BK_HAS_AUD ? { audience: guest ? 'guest' : aud } : {}, BK_HAS_AUD && BK_HAS_CLS ? { class_ids: guest ? [] : cls } : {}, bkKindRow(guest, type, exam, qs))).select('id').single();
    if (error) { setBusy(false); bkAlert('만들지 못했습니다: ' + bkErrText(error)); return; }
    if (plan.length) {
      const r = await SB.from('booking_slots').insert(bkSlotRows(data.id, plan));
      if (r.error) bkAlert('링크는 만들었지만 시간칸을 열지 못했습니다: ' + bkErrText(r.error) + '\n링크 화면에서 다시 열어 주세요.');
    }
    setBusy(false);
    onSaved(data.id, plan.length);
  };
  return (
    <div data-mstack="" style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
    {BK_HAS_AUD && BK_HAS_CLS && !guest && <BkClassTree owner={teacher.trim() || userName} value={cls} onChange={setCls} dark={dark} T={T} />}
    <div style={Object.assign({}, panel, { flex: 1, minWidth: 0, padding: '18px', maxWidth: '640px' })}>
      <div style={{ fontSize: '17px', fontWeight: 700 }}>새 상담 링크</div>
      {BK_HAS_AUD && <React.Fragment>
        <div style={lbl}>대상</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          {!guest && <BkAudPick value={aud} onChange={setAud} dark={dark} />}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: T.text }}>
            <input type="checkbox" style={{ accentColor: TT(dark).ink }} checked={guest} onChange={(e) => setGuest(e.target.checked)} />
            <span>비원생</span>
          </label>
        </div>
      </React.Fragment>}
      {!guest && <BkKind type={type} setType={pickType} exam={exam} setExam={setExam} owner={teacher.trim() || userName} inp={inp} lbl={lbl} T={T} />}
      <div style={lbl}>제목</div>
      <input style={inp} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={guest ? '예: 11월 입학 상담' : aud === 'student' ? '예: 11월 기말 대비 학생 상담' : '예: 10월 중간고사 대비 학부모 상담'} autoFocus />
      <div style={lbl}>선생님</div>
      <BkTeacherInput style={inp} value={teacher} onChange={setTeacher} />
      <div style={lbl}>장소</div>
      <input style={inp} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="예: SL PRIME 3층 상담실 / 전화 상담" />
      <div style={lbl}>안내 문구 (선택)</div>
      <textarea style={Object.assign({}, inp, { minHeight: '80px', resize: 'vertical' })} value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 상담은 약 20분 진행됩니다. 궁금하신 점을 적어 주시면 미리 준비하겠습니다." />
      {BK_HAS_Q && <React.Fragment><div style={lbl}>{isExam ? '더 물어볼 것 (선택)' : '사전 질문 (선택)'}</div><BkQuestions max={isExam ? 3 : 10} value={qs} onChange={setQs} inp={inp} btn={btn} T={T} /></React.Fragment>}
      <div style={Object.assign({}, lbl, { marginTop: '18px', fontSize: '13px', color: T.text })}>시간칸 </div>
      <BkSlotPlanner rows={rows} setRows={setRows} existingSlots={[]} T={T} dark={dark} inp={inp} lbl={lbl} btn={btn} />
      <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
        <button style={btn('primary')} disabled={busy || !ok} onClick={save}>{busy ? '만드는 중…' : plan.length ? '만들기 · ' + plan.length + '칸 열기' : '만들기'}</button>
        <button style={btn()} onClick={onCancel}>취소</button>
      </div>
    </div>
    </div>
  );
}

// 24시간제 시각 선택 — <input type="time"> 은 윈도우 지역 설정을 따라 '오전/오후'로 나와서 쓰지 않는다
const BK_HOURS = Array.from({ length: 24 }, (_, i) => bkPad(i));
const BK_MINS = Array.from({ length: 12 }, (_, i) => bkPad(i * 5));
function BkTimePick({ value, onChange, inp, allow24 }) {
  const [h, m] = (value || '00:00').split(':');
  const sel = Object.assign({}, inp, { width: '68px', padding: '9px 6px' });
  const hours = allow24 ? BK_HOURS.concat(['24']) : BK_HOURS;   // 끝 시각은 24:00(자정)까지
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
      <select style={sel} value={h} onChange={(e) => onChange(e.target.value + ':' + (e.target.value === '24' ? '00' : m))}>{hours.map((x) => <option key={x} value={x}>{x}시</option>)}</select>
      <select style={sel} value={m} disabled={h === '24'} onChange={(e) => onChange(h + ':' + e.target.value)}>{BK_MINS.map((x) => <option key={x} value={x}>{x}분</option>)}</select>
    </div>
  );
}

// ── 시간칸 계획: 여러 날짜를 한 번에 ──
// 날짜 줄마다 두 가지 방식:
//   auto   — 시작~끝을 '한 칸' 길이로 똑같이 자른다
//   custom — 사용자설정. 10분 단위 표에서 칸을 하나씩 직접 만든다(10~11시 · 11~11:20 · 11:20~12시 같은 변칙 시간)
// 칸 길이가 제각각이어도 booking_slots.minutes 가 칸마다 따로라 DB 는 그대로다.
const BK_GRID_FROM = 0, BK_GRID_TO = 24;   // 사용자설정 표: 하루 전체 00:00 ~ 24:00, 10분 단위
const BK_GRID_SCROLL_TO = 8;               // 처음 열 때 이 시각 줄이 맨 위에 오게 스크롤
function bkMinToHM(m) { return bkPad(Math.floor(m / 60)) + ':' + bkPad(m % 60); }
function bkHMToMin(hm) { const [h, m] = hm.split(':'); return Number(h) * 60 + Number(m); }
function bkNewRow(prev) {
  if (!prev) return { day: bkTodayKey(), mode: 'auto', from: '00:00', to: '00:00', gap: 30, restOn: false, restFrom: '18:00', restTo: '19:00', cap: 1, blocks: [] };
  // 다음 날짜 · 같은 설정으로 채워 둔다(보통 며칠 연속 같은 시간대로 연다)
  const next = bkDayKey(bkParts(new Date(new Date(bkIso(prev.day, '12:00')).getTime() + 86400000).toISOString()));
  return Object.assign({}, prev, { day: next, blocks: prev.blocks.slice() });
}
/** 그 날짜 줄의 쉬는 시간 목록 [{ from, to }] — 예전 줄(restFrom·restTo 하나)도 같은 모양으로 읽는다 */
function bkRests(r) { return r.rests && r.rests.length ? r.rests : [{ from: r.restFrom || '18:00', to: r.restTo || '19:00' }]; }
/** rows → 열 칸 목록 [{ iso, min }]. existing = 이미 열린 칸의 시작 시각(ms) Set */
function bkPlan(rows, existing) {
  const plan = [], seen = new Set();
  let pastSkipped = 0;   // 오늘 날짜면 이미 지난 칸은 못 연다 — 조용히 빼면 '시간이 밀렸다'로 보이므로 개수를 알려 준다
  const push = (t, min, r) => {
    if (existing.has(t) || seen.has(t)) return;
    if (t <= Date.now()) { pastSkipped++; return; }
    seen.add(t); plan.push({ iso: new Date(t).toISOString(), min, cap: Math.max(1, Math.floor(r.cap) || 1), unl: !!r.unl });
  };
  rows.forEach((r) => {
    if (!r.day) return;
    const d0 = new Date(bkIso(r.day, '00:00')).getTime();
    if (r.mode === 'custom') {
      r.blocks.forEach((b) => push(d0 + b.s * 60000, b.e - b.s, r));
      return;
    }
    if (!(r.gap >= 1)) return;   // 직접 입력에는 제한을 두지 않는다(2026-11-16 사장님) — 1분 이상이면 연다
    const a = d0 + bkHMToMin(r.from) * 60000, z = d0 + bkHMToMin(r.to) * 60000;
    // 쉬는 시간 — 중간의 **한 덩어리**를 비운다(2026-11-16 사장님: "일정간격으로 열 때 중간에 쉬는시간", "한 덩어리를 비우는거야").
    // 쉬는 시간 앞까지 칸을 채우고, 쉬는 시간이 끝나는 시각부터 다시 채운다(16:00~21:00 · 30분 · 쉬는 18:00~19:00 → … 17:30 | 19:00 …).
    const fill = (p, q) => { for (let t = p; t + r.gap * 60000 <= q && plan.length < 5000; t += r.gap * 60000) push(t, r.gap, r); };
    // 쉬는 시간은 여러 개 둘 수 있다(2026-11-17 사장님 — "쉬는시간 추가할 수 있게"). 시작 순으로 놓고, 하나 끝날 때마다 거기서 다시 채운다. 겹치면 합쳐진다.
    let cur = a;
    if (r.restOn) bkRests(r).map((x) => [d0 + bkHMToMin(x.from || '00:00') * 60000, d0 + bkHMToMin(x.to || '00:00') * 60000])
      .filter(([b0, b1]) => b1 > b0).sort((x, y) => x[0] - y[0]).forEach(([b0, b1]) => {
        if (b1 <= cur || b0 >= z) return;
        fill(cur, Math.max(cur, b0)); cur = Math.max(cur, Math.min(z, b1));
      });
    fill(cur, z);
  });
  plan.sort((x, y) => (x.iso < y.iso ? -1 : 1));
  return { plan, pastSkipped };
}

// 사용자설정 표: 시작 칸을 누르고 → 끝 칸을 누르면 그 사이가 한 타임이 된다. 만든 타임을 누르면 지워진다.
function BkCustomGrid({ row, onBlocks, busyRanges, T, dark }) {
  const [pick, setPick] = useState(null);   // 시작으로 고른 칸(분)
  const boxRef = useRef(null);
  useEffect(() => {
    const box = boxRef.current, tr = box && box.querySelector('tr[data-h="' + BK_GRID_SCROLL_TO + '"]');
    if (box && tr) box.scrollTop = tr.offsetTop - 28;   // 28 = 머리줄 높이
  }, []);
  const blocks = row.blocks;
  const blockAt = (m) => blocks.find((b) => m >= b.s && m < b.e);
  const busyAt = (m) => busyRanges.some((r) => m >= r.s && m < r.e);
  const click = (m) => {
    const hit = blockAt(m);
    if (hit) { onBlocks(blocks.filter((b) => b !== hit)); setPick(null); return; }
    if (busyAt(m)) return;
    if (pick === null) { setPick(m); return; }
    const s = Math.min(pick, m), e = Math.max(pick, m) + 10;
    for (let x = s; x < e; x += 10) {
      if (blockAt(x) || busyAt(x)) { bkAlert('이미 만든 타임이나 열려 있는 칸과 겹칩니다.'); setPick(null); return; }
    }
    if (e - s > 240) { bkAlert('한 타임은 4시간까지 만들 수 있습니다.'); setPick(null); return; }
    onBlocks(blocks.concat([{ s, e }]).sort((x, y) => x.s - y.s));
    setPick(null);
  };
  const K = TT(dark);
  // 만드는 타임 = 데이터 → hue 를 두 단계 옅게 번갈아(이웃 타임 구분). 지금 고른 시작 칸 = 선택 크롬 → 먹.
  const tones = dark ? ['rgba(91,147,230,0.34)', 'rgba(91,147,230,0.18)'] : ['rgba(29,95,191,0.22)', 'rgba(29,95,191,0.11)'];
  const hours = [];
  for (let h = BK_GRID_FROM; h < BK_GRID_TO; h++) hours.push(h);
  const cell = { height: '26px', border: '1px solid ' + K.border, cursor: 'pointer', fontSize: '10.5px', padding: '0 4px', whiteSpace: 'nowrap', overflow: 'visible', position: 'relative' };
  return (
    <div style={{ marginTop: '8px' }}>
      <div ref={boxRef} style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid ' + K.border, borderRadius: K.rCtl + 'px' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={{ width: '46px', fontSize: '11px', color: K.muted, fontWeight: 400, padding: '4px', position: 'sticky', top: 0, background: K.surface }}></th>
              {[0, 10, 20, 30, 40, 50].map((m) => <th key={m} style={{ fontSize: '11px', color: K.muted, fontWeight: 400, padding: '4px', position: 'sticky', top: 0, background: K.surface }}>{bkPad(m)}분</th>)}
            </tr>
          </thead>
          <tbody>
            {hours.map((h) => (
              <tr key={h} data-h={h}>
                <td style={{ fontSize: '11.5px', fontWeight: 500, color: K.muted, textAlign: 'center', borderTop: '1px solid ' + K.border, fontVariantNumeric: 'tabular-nums' }}>{bkPad(h)}시</td>
                {[0, 10, 20, 30, 40, 50].map((mm) => {
                  const m = h * 60 + mm;
                  const b = blockAt(m), busy = !b && busyAt(m), isPick = pick === m;
                  const idx = b ? blocks.indexOf(b) : -1;
                  const bg = b ? tones[idx % 2] : busy ? K.raised : isPick ? K.ink : 'transparent';
                  return (
                    <td key={mm} onClick={() => click(m)} title={b ? bkMinToHM(b.s) + '~' + bkMinToHM(b.e) + ' (누르면 삭제)' : busy ? '이미 열린 칸' : bkMinToHM(m)}
                      style={Object.assign({}, cell, { background: bg, cursor: busy ? 'not-allowed' : 'pointer', color: isPick ? K.inkText : b ? K.text : K.muted, transition: K.ease })}>
                      {b && b.s === m ? <b>{bkMinToHM(b.s)}~{bkMinToHM(b.e)}</b> : busy && !busyAt(m - 10) ? '열림' : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BkSlotPlanner({ rows, setRows, existingSlots, T, dark, inp, lbl, btn }) {
  const existing = new Set(existingSlots.map((x) => new Date(x.starts_at).getTime()));
  const { plan, pastSkipped } = bkPlan(rows, existing);
  const upd = (i, patch) => setRows(rows.map((r, j) => (j === i ? Object.assign({}, r, patch) : r)));
  // 그 날짜에 이미 열린 칸(분 범위) — 사용자설정 표에서 회색으로 막는다
  const busyOf = (day) => existingSlots.filter((x) => bkDayKey(bkParts(x.starts_at)) === day).map((x) => {
    const p = bkParts(x.starts_at), s0 = p.h * 60 + p.mi;
    return { s: s0, e: s0 + x.minutes };
  });
  const byDay = {};
  plan.forEach((x) => {
    const k = bkDayLabel(bkParts(x.iso));
    const p = bkParts(x.iso), s0 = p.h * 60 + p.mi;
    (byDay[k] = byDay[k] || []).push(bkMinToHM(s0) + '~' + bkMinToHM(s0 + x.min) + (x.unl ? ' ×무제한' : x.cap > 1 ? ' ×' + x.cap + '명' : ''));
  });
  const K = TT(dark);
  const seg = (on) => ({ border: 'none', borderRadius: '4px', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px', fontWeight: on ? 500 : 400, height: '28px', padding: '0 12px', background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease });
  return (
    <div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
        {rows.map((r, i) => (
          <div key={i} style={{ padding: '10px 12px', borderRadius: K.rCtl + 'px', border: '1px solid ' + K.border }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="date" style={Object.assign({}, inp, { width: '150px' })} value={r.day} min={bkTodayKey()} onChange={(e) => upd(i, { day: e.target.value })} />
              <div style={{ display: 'flex', gap: '2px', padding: '2px', borderRadius: K.rCtl + 'px', background: K.raised }}>
                <button style={seg(r.mode === 'auto')} onClick={() => upd(i, { mode: 'auto' })}>일정 간격</button>
                <button style={seg(r.mode === 'custom')} onClick={() => upd(i, { mode: 'custom' })}>사용자설정</button>
              </div>
              {BK_HAS_SEAT && <React.Fragment>
                <span style={{ fontSize: '12px', fontWeight: 700, color: T.textFaint, marginLeft: '6px' }}>한 타임</span>
                <select style={Object.assign({}, inp, { width: '104px' })} value={r.unl ? 'unl' : r.capCustom ? 'custom' : String(r.cap || 1)}
                  onChange={(e) => { const v = e.target.value; upd(i, v === 'unl' ? { unl: true, capCustom: false } : v === 'custom' ? { unl: false, capCustom: true } : { unl: false, capCustom: false, cap: Number(v) }); }}>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}명</option>)}
                  <option value="custom">직접 입력</option>
                  {BK_HAS_UNL && <option value="unl">무제한</option>}
                </select>
                {r.capCustom && !r.unl && <React.Fragment>
                  <input type="number" min="1" data-bk="cap" style={Object.assign({}, inp, { width: '84px' })} value={r.cap || ''} onChange={(e) => upd(i, { cap: e.target.value === '' ? '' : Math.max(1, Math.floor(Number(e.target.value)) || 1) })} />
                  <span style={{ fontSize: '12px', color: T.textFaint }}>명</span>
                </React.Fragment>}
              </React.Fragment>}
              {r.mode === 'custom' && <span style={{ fontSize: '12.5px', color: T.textDim }}>{r.blocks.length}타임</span>}
              {rows.length > 1 && <button title="이 날짜 빼기" onClick={() => setRows(rows.filter((_, j) => j !== i))} style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: T.textFaint, fontSize: '16px', padding: '0 4px' }}>×</button>}
            </div>
            {r.mode === 'auto' ? (
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: T.textFaint }}>시작</span>
                <BkTimePick value={r.from} onChange={(v) => upd(i, { from: v })} inp={inp} />
                <span style={{ color: T.textFaint }}>~</span>
                <span style={{ fontSize: '12px', fontWeight: 700, color: T.textFaint }}>끝</span>
                <BkTimePick value={r.to} onChange={(v) => upd(i, { to: v })} inp={inp} allow24 />
                <span style={{ fontSize: '12px', fontWeight: 700, color: T.textFaint, marginLeft: '6px' }}>한 칸</span>
                <select style={Object.assign({}, inp, { width: '104px' })} value={r.gapCustom ? 'custom' : String(r.gap)} onChange={(e) => upd(i, e.target.value === 'custom' ? { gapCustom: true } : { gapCustom: false, gap: Number(e.target.value) })}>
                  {[10, 15, 20, 30, 40, 50, 60, 90, 120].map((m) => <option key={m} value={m}>{m}분</option>)}
                  <option value="custom">직접 입력</option>
                </select>
                {r.gapCustom && <React.Fragment>
                  <input type="number" min="1" data-bk="gap" style={Object.assign({}, inp, { width: '84px' })} value={r.gap || ''} onChange={(e) => upd(i, { gap: e.target.value === '' ? '' : Math.max(1, Math.floor(Number(e.target.value)) || 1) })} />
                  <span style={{ fontSize: '12px', color: T.textFaint }}>분</span>
                </React.Fragment>}
                <div style={{ flexBasis: '100%', display: 'flex', gap: '10px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, color: T.textFaint, height: '34px' }}>
                    <input type="checkbox" style={{ accentColor: K.ink }} checked={!!r.restOn} onChange={(e) => upd(i, { restOn: e.target.checked, rests: bkRests(r) })} />
                    <span>쉬는 시간</span>
                  </label>
                  {r.restOn && <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {bkRests(r).map((x, ri, arr) => (
                      <div key={ri} data-bk="rest" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <BkTimePick value={x.from} onChange={(v) => upd(i, { rests: arr.map((y, k) => (k === ri ? Object.assign({}, y, { from: v }) : y)) })} inp={inp} />
                        <span style={{ color: T.textFaint }}>~</span>
                        <BkTimePick value={x.to} onChange={(v) => upd(i, { rests: arr.map((y, k) => (k === ri ? Object.assign({}, y, { to: v }) : y)) })} inp={inp} allow24 />
                        {arr.length > 1 && <button title="이 쉬는 시간 빼기" onClick={() => upd(i, { rests: arr.filter((_, k) => k !== ri) })} style={{ border: 'none', background: 'none', cursor: 'pointer', color: T.textFaint, fontSize: '16px', padding: '0 4px' }}>×</button>}
                      </div>
                    ))}
                    <button onClick={() => { const last = bkHMToMin(bkRests(r)[bkRests(r).length - 1].to); upd(i, { rests: bkRests(r).concat([{ from: bkMinToHM(Math.min(last, 1380)), to: bkMinToHM(Math.min(last + 60, 1440)) }]) }); }}
                      style={{ alignSelf: 'flex-start', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px', color: T.textDim, padding: '2px 0', textDecoration: 'underline', textUnderlineOffset: '3px' }}>+ 쉬는 시간 추가</button>
                  </div>}
                </div>
              </div>
            ) : (
              <BkCustomGrid row={r} onBlocks={(bl) => upd(i, { blocks: bl })} busyRanges={busyOf(r.day)} T={T} dark={dark} />
            )}
          </div>
        ))}
      </div>
      <button style={Object.assign(btn(), { marginTop: '8px' })} onClick={() => setRows(rows.concat([bkNewRow(rows[rows.length - 1])]))}>+ 날짜 추가</button>
      {plan.length > 0 && (
        <div style={{ fontSize: '12.5px', color: T.textFaint, marginTop: '10px', lineHeight: 1.7 }}>
          {Object.keys(byDay).map((k) => <div key={k}><b style={{ color: T.textDim }}>{k}</b> {byDay[k].join(' · ')}</div>)}
        </div>
      )}
      {pastSkipped > 0 && <div style={{ fontSize: '12.5px', color: K.neg, marginTop: '6px' }}>이미 지난 시간 {pastSkipped}칸은 열 수 없어 뺐습니다. 다른 날짜를 고르세요.</div>}
    </div>
  );
}

// ── 엑셀 내보내기: 링크 하나의 시간표 ──
// 날짜마다 [시간 | 학생 이름] 두 칸, 줄은 시간대. 열린 칸은 흰색(예약자 이름), 안 연 칸은 짙은 회색.
// 라이브러리 없이 진짜 .xlsx(OOXML)를 만든다 — xlsx 는 zip 이라 삽화의 무압축 zip(illZipStore)을 그대로 쓴다.
function bkXml(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function bkColName(i) { let n = '', x = i + 1; while (x > 0) { const r = (x - 1) % 26; n = String.fromCharCode(65 + r) + n; x = Math.floor((x - 1) / 26); } return n; }
function bkSlotRange(sl) { const p = bkParts(sl.starts_at), a = p.h * 60 + p.mi; return { s: a, e: a + sl.minutes }; }

/** 시간 줄 만들기: 칸 길이가 전부 같고 줄이 맞으면 처음~끝을 그 간격으로 빈틈없이(안 연 시간은 회색 줄),
 *  길이가 제각각(사용자설정)이면 실제 있는 시간대만 모아서. */
function bkExcelRows(slots) {
  const rs = slots.map(bkSlotRange);
  const lens = new Set(rs.map((r) => r.e - r.s));
  if (lens.size === 1) {
    const L = rs[0].e - rs[0].s, s0 = Math.min.apply(null, rs.map((r) => r.s)), e0 = Math.max.apply(null, rs.map((r) => r.e));
    if (rs.every((r) => (r.s - s0) % L === 0)) {
      const out = [];
      for (let t = s0; t + L <= e0; t += L) out.push({ s: t, e: t + L });
      return out;
    }
  }
  const seen = {}, out = [];
  rs.forEach((r) => { const k = r.s + '-' + r.e; if (!seen[k]) { seen[k] = 1; out.push(r); } });
  return out.sort((a, b) => a.s - b.s || a.e - b.e);
}

function bkExportXlsx(link, me) {
  const slots = link.booking_slots;
  if (!slots.length) { bkAlert('열린 시간칸이 없습니다.'); return; }
  const dayMap = {};
  slots.forEach((sl) => { const k = bkDayKey(bkParts(sl.starts_at)); (dayMap[k] = dayMap[k] || []).push(sl); });
  const days = Object.keys(dayMap).sort();
  const rows = bkExcelRows(slots);
  const label = (r) => bkMinToHM(r.s) + '-' + bkMinToHM(r.e);
  const dayTitle = (k) => { const p = bkParts(bkIso(k, '12:00')); return p.y + '. ' + p.m + '. ' + p.d + ' (' + BK_DOW[p.w] + ')'; };
  const cell = (ref, text, style) => '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t>' + bkXml(text) + '</t></is></c>';

  // 사전 질문이 있으면 날짜마다 [시간 | 학생 이름 | 질문1 | 질문2 …] 로 넓히고, 날짜 줄 아래에 **질문 머리줄**을 하나 더 둔다
  // (2026-11-16 사장님 — "엑셀 내보내기에도 답 들어가게"). 한 타임 여러 명이면 답을 ' / ' 로 잇는다(이름 순서와 같다).
  const qs = bkQs(link), W = 2 + qs.length, head = qs.length ? 2 : 1;
  const col0 = (i) => i * W;
  // 스타일: 1=날짜 머리(굵게·연파랑) 2=열린 칸 3=안 연 칸(짙은 회색)
  let sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + head + '" topLeftCell="A' + (head + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="24" customHeight="1"/><cols>'
    + days.map((k, i) => '<col min="' + (col0(i) + 1) + '" max="' + (col0(i) + 2) + '" width="16" customWidth="1"/>' + (qs.length ? '<col min="' + (col0(i) + 3) + '" max="' + (col0(i) + W) + '" width="32" customWidth="1"/>' : '')).join('')
    + '</cols><sheetData>';
  sheet += '<row r="1" ht="32" customHeight="1">' + days.map((k, i) => { let c = cell(bkColName(col0(i)) + '1', dayTitle(k), 1); for (let x = 1; x < W; x++) c += cell(bkColName(col0(i) + x) + '1', '', 1); return c; }).join('') + '</row>';
  if (qs.length) sheet += '<row r="2" ht="28" customHeight="1">' + days.map((k, i) => cell(bkColName(col0(i)) + '2', '시간', 2) + cell(bkColName(col0(i) + 1) + '2', '학생 이름', 2) + qs.map((q, qi) => cell(bkColName(col0(i) + 2 + qi) + '2', q, 2)).join('')).join('') + '</row>';
  rows.forEach((r, ri) => {
    const rn = ri + head + 1;
    sheet += '<row r="' + rn + '" ht="24" customHeight="1">' + days.map((k, i) => {
      const hits = dayMap[k].filter((sl) => { const x = bkSlotRange(sl); return x.s === r.s && x.e === r.e; });   // 한 타임 여러 명이면 여러 줄
      const st = hits.length ? 2 : 3, got = hits.filter((h) => h.booked_at);
      return cell(bkColName(col0(i)) + rn, label(r), st) + cell(bkColName(col0(i) + 1) + rn, got.map((h) => h.student_name).join(', '), st)
        + qs.map((q, qi) => cell(bkColName(col0(i) + 2 + qi) + rn, got.map((h) => bkAnswer(link, qi, (Array.isArray(h.answers) ? h.answers[qi] : '') || '', me)).filter((v, vi, arr) => arr.length === 1 || v).join(' / '), st)).join('');
    }).join('') + '</row>';
  });
  sheet += '</sheetData><mergeCells count="' + days.length + '">' + days.map((k, i) => '<mergeCell ref="' + bkColName(col0(i)) + '1:' + bkColName(col0(i) + W - 1) + '1"/>').join('') + '</mergeCells>'
    + '<pageSetup orientation="landscape" paperSize="9"/></worksheet>';

  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="14"/><name val="맑은 고딕"/></font><font><sz val="11"/><color rgb="FF1A1A1A"/><name val="맑은 고딕"/></font></fonts>'
    + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFC9DAF8"/><bgColor indexed="64"/></patternFill></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FF474747"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>'
    + '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const sheetName = (link.title.replace(/[\[\]:*?\/\\]/g, ' ').trim() || '상담 일정').slice(0, 31);
  const enc = new TextEncoder();
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + bkXml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', styles],
    ['xl/worksheets/sheet1.xml', sheet],
  ].map(([name, xml]) => ({ name, bytes: enc.encode(xml) }));
  const blob = new Blob([illZipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (link.title.replace(/[\\/:*?"<>|]/g, '').trim() || '상담') + ' 일정.xlsx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// 링크 상세: 공유 · 정보 수정 · 시간칸 열기 · 시간칸 목록
function BkLinkDetail({ link, me, T, dark, inp, btn, lbl, panel, PC, canEdit, reload, flash, cancelSlot, onDeleted }) {
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(link.title);
  const [teacher, setTeacher] = useState(link.owner_name);
  const [place, setPlace] = useState(link.place);
  const [note, setNote] = useState(link.note);
  const [aud, setAud] = useState(bkAud(link));
  const [cls, setCls] = useState(bkCls(link));
  const [guest, setGuest] = useState(link.audience === 'guest');
  const baseQs = () => (bkIsExam(link) ? bkQs(link).slice(BK_EXAM_QS.length) : bkQs(link));
  const [qs, setQs] = useState(baseQs);
  const [type, setType] = useState(link.cs_type || CNL_TYPES[0]);
  const [exam, setExam] = useState(link.exam || null);
  const isExam = !guest && type === BK_EXAM_TYPE, anyBooked = link.booking_slots.some((s) => s.booked_at);
  const [clsAll, setClsAll] = useState(BK_CLASSES || []);
  const acaTick = useAcaTick();
  useEffect(() => { let on = true; bkLoadClasses().then((r) => { if (on) setClsAll(r); }); return () => { on = false; }; }, [acaTick]);
  const [target, setTarget] = useState(null);   // 대상 페이지에 뜨는 학생 수(null = 모름)
  useEffect(() => { let on = true; setTarget(null); if (BK_HAS_AUD) bkTargetCount(link.owner_name, bkCls(link)).then((n) => { if (on) setTarget(n); }); return () => { on = false; }; }, [link.owner_name, bkCls(link).join(',')]);
  const [rows, setRows] = useState([bkNewRow()]);
  const [busy, setBusy] = useState(false);

  // 추가할 시간칸 미리 계산 (이미 있는 시각은 건너뜀)
  const existing = new Set(link.booking_slots.map((s) => new Date(s.starts_at).getTime()));
  const { plan } = bkPlan(rows, existing);
  const addSlots = async () => {
    if (!plan.length) return;
    setBusy(true);
    const { error } = await SB.from('booking_slots').insert(bkSlotRows(link.id, plan));
    setBusy(false);
    if (error) { bkAlert('시간칸을 열지 못했습니다: ' + bkErrText(error)); return; }
    flash(plan.length + '칸을 열었습니다'); setRows([bkNewRow()]); reload();
  };
  const delSlot = async (s) => {
    const { error } = await SB.from('booking_slots').delete().eq('id', s.id).is('booked_at', null);
    if (error) { bkAlert('지우지 못했습니다: ' + bkErrText(error)); return; }
    reload();
  };
  const saveInfo = async () => {
    if (isExam && !(exam && exam.subject)) { bkAlert('어느 과목 시험인지 골라 주세요.'); return; }
    const { error } = await SB.from('booking_links').update(Object.assign({ title: title.trim() || link.title, owner_name: teacher.trim() || link.owner_name, place: place.trim(), note: note.trim() }, BK_HAS_AUD ? { audience: guest ? 'guest' : aud } : {}, BK_HAS_AUD && BK_HAS_CLS ? { class_ids: guest ? [] : cls } : {}, bkKindRow(guest, type, exam, qs))).eq('id', link.id);
    if (error) { bkAlert('저장하지 못했습니다: ' + bkErrText(error)); return; }
    setEdit(false); flash('저장했습니다'); reload();
  };
  const toggleActive = async () => {
    const { error } = await SB.from('booking_links').update({ active: !link.active }).eq('id', link.id);
    if (error) { bkAlert(bkErrText(error)); return; }
    flash(link.active ? '예약을 마감했습니다 (기존 예약은 유지)' : '예약을 다시 받습니다'); reload();
  };
  const del = async () => {
    const n = link.booking_slots.filter((s) => s.booked_at && new Date(s.starts_at) > new Date()).length;
    if (!(await bkAsk('"' + link.title + '" 링크를 삭제할까요?' + (n ? '\n앞으로 잡힌 예약 ' + n + '건도 함께 사라집니다. 학부모님께 따로 연락해 주세요.' : '') + '\n되돌릴 수 없습니다.', { okText: '삭제', danger: true }))) return;
    const { error } = await SB.from('booking_links').delete().eq('id', link.id);
    if (error) { bkAlert('삭제하지 못했습니다: ' + bkErrText(error)); return; }
    onDeleted();
  };

  const now = new Date();
  const fut = link.booking_slots.filter((s) => new Date(s.starts_at).getTime() + s.minutes * 60000 > now.getTime());
  const byDay = [];
  fut.forEach((s) => {
    const k = bkDayKey(bkParts(s.starts_at));
    let g = byDay.find((x) => x.k === k);
    if (!g) { g = { k, p: bkParts(s.starts_at), list: [] }; byDay.push(g); }
    g.list.push(s);
  });
  const url = bkShareUrl(link);   // 원생 대상은 /parents/ · /student/, 비원생은 /booking/?k=
  const card = Object.assign({}, panel, { padding: '16px 18px', marginBottom: '14px' });

  return (
    <div data-mstack="" style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
    {edit && BK_HAS_AUD && BK_HAS_CLS && !guest && <BkClassTree owner={teacher.trim() || link.owner_name} value={cls} onChange={setCls} dark={dark} T={T} />}
    <div style={{ flex: 1, minWidth: 0, maxWidth: '860px' }}>
      <div style={card}>
        {!edit ? (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '19px', fontWeight: 600 }}>{link.title} {!link.active && <span style={{ fontSize: '12px', color: TT(dark).neg, fontWeight: 500 }}>· 예약 마감</span>}</div>
              <div style={{ fontSize: '13px', color: T.textDim, marginTop: '3px' }}>{BK_HAS_AUD && (link.audience === 'guest' ? '비원생 상담 · ' : BK_AUD[bkAud(link)].label + ' 상담 · ')}{link.owner_name} 선생님{link.place && ' · ' + link.place}{link.cs_type && ' · ' + link.cs_type}{bkIsExam(link) && ' · ' + bkExamLabel(link.exam)}</div>
              {BK_HAS_AUD && link.audience !== 'guest' && target != null && <div style={{ fontSize: '12px', color: target ? T.textFaint : TT(dark).neg, marginTop: '6px' }}>{target
                ? (bkCls(link).length ? bkCls(link).map((id) => (clsAll.find((c) => c.c_id === id) || {}).name || ('반 ' + id)).join(' · ') : link.owner_name + ' 선생님 담임 반') + ' 재원생 ' + target + '명의 ' + BK_AUD[bkAud(link)].name + '에 「상담 예약」으로 뜹니다' + (link.active ? '' : ' (지금은 마감이라 안 뜹니다)') + '.'
                : (bkCls(link).length ? '고른 반에 재원생이 없어 ' : link.owner_name + ' 선생님이 담임인 반이 없어 ') + BK_AUD[bkAud(link)].name + '에는 뜨지 않습니다 — 수정에서 반을 골라 주세요. 원생 상담은 그 페이지에서만 예약합니다(비원생이면 수정에서 비원생을 체크).'}</div>}
              {link.note && <div style={{ fontSize: '13px', color: T.textDim, marginTop: '8px', whiteSpace: 'pre-wrap' }}>{link.note}</div>}
              {bkQs(link).length > 0 && <div style={{ fontSize: '12.5px', color: T.textDim, marginTop: '8px', lineHeight: 1.7 }}>{bkQs(link).map((q, i) => <div key={i}><span style={{ color: T.textFaint, marginRight: '6px' }}>질문 {i + 1}</span>{q}</div>)}</div>}
            </div>
            {!canEdit && <div style={{ flex: 'none', fontSize: '12px', color: T.textFaint, paddingTop: '4px' }}>보기 전용</div>}
            {canEdit && <div style={{ display: 'flex', gap: '6px', flex: 'none' }}>
              <button style={btn()} onClick={() => setEdit(true)}>수정</button>
              <button style={btn()} onClick={toggleActive}>{link.active ? '예약 마감' : '다시 받기'}</button>
              <button style={btn('danger')} onClick={del}>삭제</button>
            </div>}
          </div>
        ) : (
          <div>
            {BK_HAS_AUD && <React.Fragment><div style={lbl}>대상</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                {!guest && <BkAudPick value={aud} onChange={setAud} dark={dark} />}
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: T.text }}>
                  <input type="checkbox" style={{ accentColor: TT(dark).ink }} checked={guest} onChange={(e) => setGuest(e.target.checked)} /><span>비원생</span>
                </label>
              </div></React.Fragment>}
            {!guest && <BkKind type={type} setType={setType} exam={exam} setExam={setExam} owner={teacher.trim() || link.owner_name} locked={anyBooked} inp={inp} lbl={lbl} T={T} />}
            <div style={lbl}>제목</div><input style={inp} value={title} onChange={(e) => setTitle(e.target.value)} />
            <div style={lbl}>선생님</div><BkTeacherInput style={inp} value={teacher} onChange={setTeacher} />
            <div style={lbl}>장소</div><input style={inp} value={place} onChange={(e) => setPlace(e.target.value)} />
            <div style={lbl}>안내 문구</div><textarea style={Object.assign({}, inp, { minHeight: '70px', resize: 'vertical' })} value={note} onChange={(e) => setNote(e.target.value)} />
            {BK_HAS_Q && <React.Fragment><div style={lbl}>{isExam ? '더 물어볼 것' : '사전 질문'}</div><BkQuestions max={isExam ? 3 : 10} value={qs} onChange={setQs} inp={inp} btn={btn} T={T} />
              {bkQs(link).length > 0 && <div style={{ fontSize: '12px', color: TT(dark).neg, marginTop: '6px' }}>이미 받은 답은 질문 순서대로 저장돼 있습니다 — 질문을 빼거나 순서를 바꾸면 답이 다른 질문 밑으로 갑니다.</div>}</React.Fragment>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              <button style={btn('primary')} onClick={saveInfo}>저장</button>
              <button style={btn()} onClick={() => { setEdit(false); setTitle(link.title); setTeacher(link.owner_name); setPlace(link.place); setNote(link.note); setAud(bkAud(link)); setCls(bkCls(link)); setGuest(link.audience === 'guest'); setQs(baseQs()); setType(link.cs_type || CNL_TYPES[0]); setExam(link.exam || null); }}>취소</button>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '14px', paddingTop: '14px', borderTop: '1px solid ' + T.divider }}>
          <input readOnly value={url} onFocus={(e) => e.target.select()} style={Object.assign({}, inp, { flex: 1, fontSize: '12.5px', color: T.textDim })} />
          <button style={btn()} onClick={() => bkExportXlsx(link, me)}>엑셀 내보내기</button>
          <button style={btn()} onClick={() => bkCopy(url).then(() => flash('링크를 복사했습니다'))}>링크 복사</button>
          <button style={btn('primary')} onClick={() => bkCopy(bkInvite(link)).then(() => flash('안내문을 복사했습니다 — 카톡·문자에 붙여 넣으세요'))}>안내문 복사</button>
        </div>
      </div>

      {canEdit && <div style={card}>
        <div style={{ fontSize: '15px', fontWeight: 700 }}>시간칸 열기</div>
        <BkSlotPlanner rows={rows} setRows={setRows} existingSlots={link.booking_slots} T={T} dark={dark} inp={inp} lbl={lbl} btn={btn} />
        <button style={Object.assign(btn('primary'), { marginTop: '12px' })} disabled={busy || !plan.length} onClick={addSlots}>{busy ? '여는 중…' : plan.length ? plan.length + '칸 열기' : '열 칸 없음'}</button>
      </div>}

      <div style={card}>
        <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '6px' }}>시간칸 <span style={{ fontSize: '13px', color: T.textDim, fontWeight: 500 }}>예약 {fut.filter((s) => s.booked_at).length} / {fut.length}</span></div>
        {!byDay.length && <div style={{ padding: '16px 2px', fontSize: '13px', color: T.textFaint }}>열린 시간칸이 없습니다.{canEdit && ' 위에서 시간칸을 열어 주세요.'}</div>}
        {byDay.map((g) => (
          <div key={g.k} style={{ marginTop: '12px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: T.textDim, marginBottom: '6px' }}>{bkDayLabel(g.p)}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {g.list.map((s) => s.booked_at ? (
                <div key={s.id} title={(s.memo || '') + ''} style={{ padding: '7px 10px', borderRadius: '6px', background: TT(dark).hueSoft, border: '1px solid transparent', fontSize: '12.5px', display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <b style={{ color: PC, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{bkHM(bkParts(s.starts_at))}~{bkHM(bkEnd(s.starts_at, s.minutes))}</b>
                  <span>{s.student_name} · {s.parent_name} · {bkPhoneWho(s, link)}</span>
                  {canEdit && <button onClick={() => cancelSlot(s)} title="예약 취소" style={{ border: 'none', background: 'none', cursor: 'pointer', color: T.textFaint, fontSize: '12px', padding: '0 0 0 2px' }}>취소</button>}
                </div>
              ) : g.list.findIndex((x) => !x.booked_at && x.starts_at === s.starts_at) !== g.list.indexOf(s) ? null : (
                <div key={s.id} style={{ padding: '7px 8px 7px 10px', borderRadius: '6px', border: '1px dashed ' + TT(dark).control, fontVariantNumeric: 'tabular-nums', fontSize: '12.5px', display: 'flex', gap: '6px', alignItems: 'center', color: T.textDim }}>
                  {bkHM(bkParts(s.starts_at))}~{bkHM(bkEnd(s.starts_at, s.minutes))}{s.unlimited ? ' · 무제한' : g.list.filter((x) => !x.booked_at && x.starts_at === s.starts_at).length > 1 ? ' · 빈 ' + g.list.filter((x) => !x.booked_at && x.starts_at === s.starts_at).length + '자리' : ''}
                  {canEdit && <button onClick={() => delSlot(s)} title="이 칸 닫기" style={{ border: 'none', background: 'none', cursor: 'pointer', color: T.textFaint, fontSize: '13px', padding: 0, lineHeight: 1 }}>×</button>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
    </div>
  );
}
