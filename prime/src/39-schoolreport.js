// ============================================================
// 학교시험 레포트 (홈 → 학교시험 레포트)
//
// 2026-12-10 사장님 — "학교시험 레포트", "카톡복사 대신 해당 학생의 학부모 휴대폰으로 카톡 발송", "반선택 가능하도록(중복도 가능)",
// "학생마다 링크 하나씩", "우리 사내프로그램에 앱으로 등록", "강사들은 본인 반만". 시안은 design/school-exam-report.
//   · 왼쪽 반 → 학생 → 가운데 학부모가 받는 화면(미리보기) → 오른쪽 입력판(틀린 번호 · 이번 시험은 · 한마디 · 보내기).
//   · 강사는 처음에 **본인 담임 반만** 뜬다. 시험 관리처럼 `전체 반 보기` 를 체크하면 지점별 전체 반에서 고른다(같은 날 사장님). 관리자·개발자는 늘 전체 반.
//   · 시험(문항표)은 학교·학년마다 한 줄(school_exams), 학생 입력은 school_exam_results — 저장 버튼 없이 바로 저장.
//     학생마다 시험은 **그 학생의 학교·학년**으로 찾는다(반이 아니라 — 한 반에 여러 학교가 섞일 수 있다).
//   · 학부모 화면은 web/sx-report.js 한 벌(app/sx-report.js 사본)로 그린다 — 학부모·학생 페이지도 같은 파일. 평균·등급 말은 없다(사장님).
//   · 보내기 = 레포트 발행 표(report_issues, subject '영어 학교시험', 기간 = 시행일 하루)에 한 줄 올리고
//     레포트 알림톡(report_alimtalk_send)을 그대로 부른다. 학부모 링크 /parents/?t= 는 학생·달마다 고정(report_links)이고,
//     학부모 페이지가 그 달 레포트를 열면 학교시험 레포트가 따로 그려진다(kind: 'school').
// 스키마: scripts/school_exam_schema.sql
// ============================================================

const SX_SCHEMA_HINT = 'Supabase SQL Editor 에서 scripts/school_exam_schema.sql 을 한 번 실행해야 합니다.';
function sxErrText(e) {
  const m = String((e && e.message) || e || '');
  if (/school_exam.*(does not exist|schema cache)|PGRST205/i.test(m)) return '학교시험 표가 아직 없습니다 — ' + SX_SCHEMA_HINT;
  return waErrText(e);
}
const sxIssueSubject = (ex) => (ex.subject || '영어') + ' 학교시험';
/** 이미 보낸 레포트 줄을 읽는 호출 묶음 — 시험마다 한 번씩 읽던 것을 과목(sxIssueSubject)마다 한 번으로 줄인다.
 *  시행일(exam_date)이 있는 시험만. 돌려주는 것: [{ subject, dates }] (dates 는 중복 없음, 시험 순서대로). */
function sxIssueQueries(exams) {
  const out = [];
  exams.filter((e) => e.exam_date).forEach((e) => {
    const s = sxIssueSubject(e);
    let q = out.find((x) => x.subject === s);
    if (!q) { q = { subject: s, dates: [] }; out.push(q); }
    if (q.dates.indexOf(e.exam_date) < 0) q.dates.push(e.exam_date);
  });
  return out;
}
/** 묶어 읽은 줄(rows: {id,s_id,subject,period_from,period_to}) → s_id → report_issues.id.
 *  시험 순서대로, 그 시험의 (과목, 시행일 하루짜리) 줄만 골라 덮어쓴다 — 시험마다 따로 읽던 것과 같은 결과. */
function sxIssueIdMap(exams, rows) {
  const m = {};
  exams.filter((e) => e.exam_date).forEach((e) => {
    const s = sxIssueSubject(e);
    rows.forEach((x) => {
      if (x.subject === s && x.period_from === e.exam_date && x.period_to === e.exam_date) m[x.s_id] = x.id;
    });
  });
  return m;
}
const sxDate = (ymd) => { const p = String(ymd || '').split('-'); return p.length === 3 ? p[0] + '. ' + Number(p[1]) + '. ' + Number(p[2]) : ''; };
const sxExamLabel = (ex) => ex.year + ' ' + ex.term + '학기 ' + ex.exam + '고사';
const sxGroupKey = (ex) => ex.year + '|' + ex.term + '|' + ex.exam;
const sxClassShort = (n) => String(n || '').replace(/^(\s*\([^)]*\))+/, '').trim();   // 앞 괄호들((영)(성민T)·(강)…)을 뗀다
// 틀린 번호 칸 → ['3', '서술1'] · '' = 아직 입력 전(null) · '0' = 다 맞음([])
function sxParseWrong(v) {
  v = String(v || '').trim();
  if (v === '') return null;
  if (v === '0') return [];
  return v.split(/[,\s·/]+/).filter(Boolean).map((t) => t.replace(/^서(술형?)?\s*/, '서술').replace(/번$/, ''));
}
const sxWrongText = (w) => (w == null ? '' : w.length ? w.map((n) => (/^\d+$/.test(n) ? n : n.replace('서술', '서술 '))).join(', ') : '0');
const sxPhone = (s) => {
  const ok = [s && s.p_hp1, s && s.p_hp2].map((p) => String(p || '').replace(/\D/g, '')).filter((p) => /^01[016789]\d{7,8}$/.test(p));
  return ok[0] || '';
};
const sxPhoneMask = (p) => (p ? p.slice(0, 3) + '-****-' + p.slice(-4) : '');

/** 시험종료후상담을 그 시험 것으로 치는 기간 — 시행일(모르면 그 시험철)부터 75일 */
function sxTalkSpan(ex) {
  const from = ex.exam_date || ex.year + { '1중간': '-04-15', '1기말': '-06-20', '2중간': '-09-20', '2기말': '-11-25' }[ex.term + ex.exam];
  return [from, rpShift(from, 75)];
}
function SchoolReportApp({ dark, userName, perms }) {
  const K = TT(dark);
  const isTeacher = permIsTeacher(perms);
  const [wideView, setWideView] = useState(false);   // 강사 — 체크하면 다른 반도
  const mineMode = isTeacher && !wideView;
  const [aca, setAca] = useState(null);             // { students, classes } | null = 로딩
  const [exams, setExams] = useState(null);         // school_exams 줄들 | null = 로딩
  const [err, setErr] = useState('');
  const [subject, setSubject] = useState('영어');
  const [group, setGroup] = useState('');           // 'year|term|exam'
  const [branch, setBranchRaw] = useState(waLoadBranch);
  const [picked, setPicked] = useState(null);       // c_id 배열 | null = 아직(처음엔 내 반 전부)
  const [results, setResults] = useState({});       // exam_id|s_id → 줄
  const [cur, setCur] = useState(null);             // s_id
  const [wrongRaw, setWrongRaw] = useState(null);   // 틀린 번호 칸에 치는 글자(저장은 해석한 값)
  const [save, setSave] = useState('');             // '' | '저장 중…' | '✓ 저장됨' | 오류
  const [atReady, setAtReady] = useState(false);
  const [atZones, setAtZones] = useState({});
  const [issues, setIssues] = useState({});         // s_id → report_issues.id (이 시험 것)
  const [atLog, setAtLog] = useState({});           // report_issues.id → 최근 발송
  const [busy, setBusy] = useState('');
  const timers = useRef({}), pend = useRef({});
  const [talks, setTalks] = useState(null);         // 고른 학생의 시험종료후상담 원문 | null = 읽는 중
  const [talkBusy, setTalkBusy] = useState(false);

  const acaTick = useAcaTick();
  useEffect(() => {
    Promise.all([
      SB.from('aca_student').select('s_id,name,grade,state,school,class_ids,p_hp1,p_hp2').eq('state', '재원').limit(2000),
      SB.from('aca_class').select('c_id,name,subjects,teachers,deleted').limit(2000),
    ]).then(([a, b]) => {
      if (a.error || b.error) { if (acaTick) return; setErr(sxErrText(a.error || b.error)); setAca({ students: [], classes: [] }); return; }
      setAca({ students: a.data || [], classes: b.data || [] });
    });
  }, [acaTick]);
  useEffect(() => {
    SX_REPORT.css();
    SB.from('school_exams').select('*').order('year', { ascending: false }).order('term', { ascending: false }).then(({ data, error }) => {
      if (error) { setErr(sxErrText(error)); setExams([]); return; }
      setExams(data || []);
    });
    SB.rpc('report_alimtalk_ready').then(({ data, error }) => { setAtReady(!error && !!(data && data.ready)); setAtZones((!error && data && data.zones) || {}); });
  }, []);

  const students = (aca && aca.students) || [];
  const classes = (aca && aca.classes) || [];
  const headN = (c) => students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).length;
  // 반의 학년 = 그 반 학생들의 학년 중 가장 많은 것(전체명단의 rsClassGrade 와 같은 생각) — 목록을 학년으로 묶는다
  const gradeOf = (c) => { const m = {}; students.forEach((s) => { if ((s.class_ids || []).indexOf(c.c_id) >= 0) m[s.grade || ''] = (m[s.grade || ''] || 0) + 1; });
    return Object.keys(m).sort((a, b) => m[b] - m[a] || waGradeRank(a) - waGradeRank(b))[0] || ''; };
  // 반 목록 — 강사는 본인 담임 반만, 나머지는 고른 지점의 그 과목 반 전부
  const pool = classes.filter((c) => waIsEnglish(c, subject) && headN(c) > 0 && (mineMode ? (c.teachers || []).indexOf(userName) >= 0 : waBranchOf(c) === branch))
    .sort((a, b) => waBranchOf(a).localeCompare(waBranchOf(b), 'ko') || waGradeRank(gradeOf(a)) - waGradeRank(gradeOf(b)) || waClassCmp(a, b));
  // 처음 열면 내 담임 반을 다 골라 둔다(관리자도 담임 반이 있으면)
  useEffect(() => {
    if (!aca || picked !== null) return;
    setPicked(pool.filter((c) => (c.teachers || []).indexOf(userName) >= 0).map((c) => c.c_id));
  }, [aca]);
  const pick = picked || [];

  const subjExams = (exams || []).filter((e) => (e.subject || '영어') === subject);
  const groups = [];
  subjExams.forEach((e) => { const k = sxGroupKey(e); if (!groups.some((g) => g.k === k)) groups.push({ k: k, label: sxExamLabel(e) }); });
  const gKey = groups.some((g) => g.k === group) ? group : (groups[0] ? groups[0].k : '');
  const gExams = subjExams.filter((e) => sxGroupKey(e) === gKey);
  const examOf = (s) => gExams.find((e) => e.school === s.school && e.grade === s.grade) || null;

  // 학생 — 고른 반들에서(두 반에 다 있으면 한 번만, 첫 반으로)
  const classOrd = (id) => pool.findIndex((c) => c.c_id === id);
  const list = [];
  pool.filter((c) => pick.indexOf(c.c_id) >= 0).forEach((c) => {
    students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).forEach((s) => {
      if (!list.some((x) => x.s.s_id === s.s_id)) list.push({ s: s, c: c });
    });
  });
  list.sort((a, b) => classOrd(a.c.c_id) - classOrd(b.c.c_id) || String(a.s.name).localeCompare(String(b.s.name), 'ko'));

  // 결과·발송 기록 읽기 — 시험(묶음)이 바뀌면
  const examIds = gExams.map((e) => e.id).join(',');
  useEffect(() => {
    if (!gExams.length) { setResults({}); setIssues({}); return; }
    SB.from('school_exam_results').select('*').in('exam_id', gExams.map((e) => e.id)).then(({ data, error }) => {
      if (error) return setErr(sxErrText(error));
      const m = {}; (data || []).forEach((r) => { m[r.exam_id + '|' + r.s_id] = r; }); setResults(m);
    });
    // 이미 보낸 것 — 시험마다 같은 과목·시행일의 발행 줄
    Promise.all(sxIssueQueries(gExams).map((q) => SB.from('report_issues').select('id,s_id,subject,period_from,period_to').eq('subject', q.subject).in('period_from', q.dates).in('period_to', q.dates)))
      .then((rs) => {
        const rows = []; rs.forEach((r) => (r.data || []).forEach((x) => { rows.push(x); }));
        const m = sxIssueIdMap(gExams, rows);
        setIssues(m); atRefresh(Object.values(m));
      });
  }, [examIds]);

  const atRefresh = (ids) => {
    if (!ids.length) return Promise.resolve([]);
    return SB.rpc('report_alimtalk_status', { p_ids: ids }).then(({ data, error }) => {
      if (error) return [];
      setAtLog((m) => { const n = Object.assign({}, m); (data || []).forEach((r) => { n[r.issue_id] = r; }); return n; });
      return data || [];
    });
  };
  const atPoll = (ids, tries) => setTimeout(() => atRefresh(ids).then((rows) => { if (tries > 1 && rows.some((r) => r.status === 'queued')) atPoll(ids, tries - 1); }), 2500);

  // 이번 시험 오답률 TOP 3 — 그 시험의 학원생 중 틀린 번호가 들어간 학생 기준(틀린 번호를 아직 안 넣은 학생은 빼고 센다)
  const topOf = (ex) => {
    const rows = Object.keys(results).filter((k) => k.indexOf(ex.id + '|') === 0).map((k) => results[k]).filter((r) => Array.isArray(r.wrong));
    if (rows.length < 5) return [];   // 몇 명뿐이면 오답률이 뜻이 없다
    const cnt = {}; rows.forEach((r) => r.wrong.forEach((n) => { cnt[String(n)] = (cnt[String(n)] || 0) + 1; }));
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (parseInt(a, 10) || 99) - (parseInt(b, 10) || 99)).slice(0, 3)
      .map((n) => ({ no: n, rate: Math.round(cnt[n] / rows.length * 100) }));
  };
  const resOf = (s) => { const ex = examOf(s); return ex ? (results[ex.id + '|' + s.s_id] || null) : null; };
  // 레포트 본문 — 학부모 페이지와 미리보기가 같은 것을 그린다(web/sx-report.js). 정답은 내보내지 않는다.
  const bodyOf = (s, c) => {
    const ex = examOf(s), r = resOf(s) || {};
    if (!ex) return null;
    const teacher = (c.teachers || []).indexOf(userName) >= 0 ? userName : ((c.teachers || [])[0] || userName);
    return {
      v: 1, kind: 'school', name: String(s.name || '').replace(/\(.*\)$/, ''), klass: sxClassShort(c.name),
      school: ex.school_name || ex.school, grade: ex.grade, subject: ex.subject || '영어', title: ex.title, date: sxDate(ex.exam_date), teacher: teacher,
      score: r.score == null ? null : +r.score, self: !!r.by_student, wrong: r.wrong == null ? null : r.wrong,
      items: (ex.items || []).map((x) => ({ no: String(x.no), pts: x.pts, big: x.big, skill: x.skill, desc: x.desc || '', why: x.why || '' })),   // why = 시험지 분석 엔진의 출제 의도·함정 한 줄
      // 서명을 비워 두면 '담당 ○○○T'(그 반 선생님 — 보통 로그인한 선생님)가 들어간다(2026-12-10 사장님). 직접 쓴 서명이 있으면 그것.
      top: topOf(ex),
      note: ex.note || '', talk: r.talk || '', say: r.say || '', sign: String(r.sign || '').trim() || (teacher ? '담당 ' + teacher + 'T' : ''),
    };
  };

  // ── 저장(바로 저장 · 0.6초 모아서) ──
  const putResult = (ex, s, patch) => {
    const k = ex.id + '|' + s.s_id;
    const row = Object.assign({ exam_id: ex.id, s_id: s.s_id, score: null, wrong: null, say: '', sign: '' }, results[k] || {}, patch);
    pend.current[k] = Object.assign(pend.current[k] || {}, patch);   // 바꾼 칸만 보낸다 — 그사이 학생이 적은 점수를 옛 값으로 덮지 않게
    setResults((m) => Object.assign({}, m, { [k]: row }));
    clearTimeout(timers.current[k]); setSave('저장 중…');
    timers.current[k] = setTimeout(() => {
      const send = Object.assign({ exam_id: ex.id, s_id: s.s_id }, pend.current[k], { updated_by: userName, updated_at: new Date().toISOString() });
      delete pend.current[k];
      SB.from('school_exam_results').upsert(send, { onConflict: 'exam_id,s_id' }).then(({ error }) => setSave(error ? '저장 못 함 — ' + sxErrText(error) : '✓ 저장됨'));
    }, 600);
  };
  const putDate = (ex, d) => {
    setExams((xs) => xs.map((e) => (e.id === ex.id ? Object.assign({}, e, { exam_date: d || null }) : e)));
    SB.from('school_exams').update({ exam_date: d || null, updated_at: new Date().toISOString() }).eq('id', ex.id).then(({ error }) => setSave(error ? '저장 못 함 — ' + sxErrText(error) : '✓ 저장됨'));
  };
  const putNote = (ex, note) => {
    setExams((xs) => xs.map((e) => (e.id === ex.id ? Object.assign({}, e, { note: note }) : e)));
    clearTimeout(timers.current['n' + ex.id]); setSave('저장 중…');
    timers.current['n' + ex.id] = setTimeout(() => {
      SB.from('school_exams').update({ note: note, updated_at: new Date().toISOString() }).eq('id', ex.id).then(({ error }) => setSave(error ? '저장 못 함 — ' + sxErrText(error) : '✓ 저장됨'));
    }, 600);
  };

  // ── 보내기: 발행(report_issues) → 알림톡 ──
  // 원당점은 층과 상관없이 4층 채널로 보낸다(2026-12-10 사장님 — "학부모꺼도 그냥 4층껄로"). 이음점 반은 이음점 채널.
  const zoneOf = (c) => waBranchOf(c) === '이음점' ? '이음점' : '4층';
  const zoneLabel = (z) => atZones[z] || (z === '이음점' ? '이음점' : '원당점 ' + (z || '?'));
  const sendOne = (row) => {
    const s = row.s, c = row.c, ex = examOf(s), d = bodyOf(s, c), zone = zoneOf(c), phone = sxPhone(s);
    if (!ex || !d) return;
    if (!ex.exam_date) return setErr('이 시험의 시행일이 비어 있어 보낼 수 없습니다.');
    if (!atZones[zone]) return setErr(zoneLabel(zone) + ' 알림톡 채널이 아직 설정되지 않아 보낼 수 없습니다.');
    const again = issues[s.s_id] && atLog[issues[s.s_id]] && (atLog[issues[s.s_id]].status === 'ok' || atLog[issues[s.s_id]].status === 'queued');
    if (!window.confirm(d.name + ' 학생 학부모님(' + sxPhoneMask(phone) + ')께 ' + d.title + ' 레포트 알림톡을 보냅니다.\n'
      + zoneLabel(zone) + ' 채널' + (again ? '\n이미 보낸 학생입니다 — 한 번 더 갑니다.' : '') + '\n보낸 알림톡은 되돌릴 수 없습니다.')) return;
    setBusy('보내는 중…'); setErr('');
    const issue = { s_id: s.s_id, subject: sxIssueSubject(ex), period_from: ex.exam_date, period_to: ex.exam_date, klass: d.klass, data: d, published_by: userName, published_at: new Date().toISOString() };
    SB.from('report_issues').upsert(issue, { onConflict: 's_id,subject,period_from,period_to' }).select('id').then(({ data, error }) => {
      if (error || !data || !data[0]) { setBusy(''); return setErr('레포트를 올리지 못했습니다 — ' + sxErrText(error)); }
      const id = data[0].id;
      setIssues((m) => Object.assign({}, m, { [s.s_id]: id }));
      SB.rpc('report_alimtalk_send', { p_items: [{ id: id, zone: zone }] }).then((r) => {
        setBusy('');
        if (r.error) return setErr('알림톡을 보내지 못했습니다 — ' + waErrText(r.error));
        const no = (r.data && r.data.nophone) || [], noch = (r.data && r.data.nochannel) || [];
        if (no.length) setErr('학부모 휴대폰 번호가 없어 보내지 못했습니다(ACA2000).');
        else if (noch.length) setErr(zoneLabel(zone) + ' 채널 설정이 없어 보내지 못했습니다.');
        atRefresh([id]); atPoll([id], 6);
      });
    });
  };

  // ── 상태 글 ──
  const AT = { ok: ['보냄', K.pos], queued: ['보내는 중', K.muted], fail: ['발송 실패', K.neg], nophone: ['번호 없음', K.warn] };
  const stOf = (row) => {
    const s = row.s, ex = examOf(s), r = resOf(s);
    const log = issues[s.s_id] && atLog[issues[s.s_id]];
    if (log && AT[log.status]) return { t: AT[log.status][0], c: AT[log.status][1] };
    if (!ex) return { t: '시험 없음', c: K.grey };
    if (!sxPhone(s)) return { t: '번호 없음', c: K.warn };
    if (!r || (r.score == null && r.wrong == null)) return { t: '입력 전', c: K.warn };
    if (r.wrong == null) return { t: '오답 입력 전', c: K.warn };
    return { t: '준비됨', c: K.grey };
  };
  const scoreOf = (row) => { const d = bodyOf(row.s, row.c); return d ? SX_REPORT.calc(d).score : null; };

  // ── 화면 ──
  const card = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard + 'px' };
  const colHd = { padding: '12px 14px 10px', borderBottom: '1px solid ' + K.rule, fontSize: '13px', fontWeight: 600 };
  const inp = { height: '32px', border: '1px solid ' + K.control, borderRadius: K.rCtl + 'px', background: K.surface, color: K.text, padding: '0 10px', fontSize: '13.5px', fontFamily: 'inherit', boxSizing: 'border-box', width: '100%' };
  const ta = Object.assign({}, inp, { height: 'auto', padding: '8px 10px', lineHeight: '20px', resize: 'vertical' });
  const btn = (pri, off) => ({ height: '32px', padding: '0 14px', borderRadius: K.rCtl + 'px', border: pri ? 'none' : '1px solid ' + K.control, background: pri ? K.ink : 'transparent', color: pri ? K.inkText : K.text,
    fontSize: '13px', fontWeight: pri ? 600 : 400, fontFamily: 'inherit', cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1, whiteSpace: 'nowrap', transition: K.ease });
  const lab = { fontSize: '13px', fontWeight: 600, color: K.text };
  const seg = (vals, val, set) => (
    <div style={{ display: 'inline-flex', gap: '2px', padding: '2px', borderRadius: '6px', background: K.raised }}>
      {vals.map((v) => (
        <button key={v} onClick={() => set(v)} style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: '0 12px', fontSize: '13px',
          fontWeight: val === v ? 500 : 400, background: val === v ? K.surface : 'transparent', color: val === v ? K.text : K.muted, transition: K.ease }}>{v}</button>
      ))}
    </div>
  );

  const curRow = list.find((x) => x.s.s_id === cur) || list[0] || null;
  const curEx = curRow ? examOf(curRow.s) : null;
  const curBody = curRow ? bodyOf(curRow.s, curRow.c) : null;
  const curRes = curRow ? resOf(curRow.s) : null;
  const idx = curRow ? list.indexOf(curRow) : -1;
  useEffect(() => { setWrongRaw(null); }, [curRow ? curRow.s.s_id : null, gKey]);
  // 이 학생의 시험종료후상담 — 상담한 강사의 과목이 이 시험 과목인 것만(과목을 모르는 관리자 상담은 올린다)
  const talkKey = curRow && curEx ? curRow.s.s_id + '|' + curEx.id + '|' + (curEx.exam_date || '') : '';
  useEffect(() => {
    if (!talkKey) { setTalks([]); return; }
    let live = true; const [a, b] = sxTalkSpan(curEx); setTalks(null);
    SB.from('aca_counsel').select('*').eq('s_id', curRow.s.s_id).eq('cs_type', '시험종료후상담').gte('cs_date', a).lte('cs_date', b).order('cs_date').then(async ({ data, error }) => {
      if (!live) return;
      if (error) { setTalks([]); setErr('상담을 읽지 못했습니다 — ' + sxErrText(error)); return; }
      const staff = await cnlStaffSubj(); if (!live) return;
      const of = cnlSubjOf(classes, data || [], staff);
      setTalks((data || []).filter((r) => { const sj = of(r); return !sj || sj === (curEx.subject || '영어'); }));
    });
    return () => { live = false; };
  }, [talkKey, acaTick]);
  const draftTalk = () => {
    const ex = curEx, s = curRow.s, had = curRes && curRes.talk;
    if (had && !window.confirm('지금 적힌 상담 글을 새 초안으로 바꿉니다.')) return;
    setTalkBusy(true); setErr('');
    rpCounselSummary(String(s.name).replace(/\(.*\)$/, ''), talks).then((t) => { if (t) putResult(ex, s, { talk: t }); else setErr('상담 내용 가운데 학부모께 전할 것이 없다고 판단했습니다. 직접 적어 주세요.'); })
      .catch((e) => setErr('초안을 만들지 못했습니다 — ' + e.message)).then(() => setTalkBusy(false));
  };

  // 학생 목록을 학교·학년으로 묶는다
  const byGrp = [];
  list.forEach((row) => {
    const k = (row.s.school || '학교 미상') + ' ' + (row.s.grade || '');
    let g = byGrp.find((x) => x.k === k); if (!g) { g = { k: k, rows: [] }; byGrp.push(g); }
    g.rows.push(row);
  });

  const loading = aca === null || exams === null;
  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: K.ground, color: K.text }}>
      <nav data-noprint="" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', borderBottom: '1px solid ' + K.border, background: K.surface, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, fontSize: '17px', letterSpacing: '-0.2px' }}>학교시험 레포트</span>
        {groups.length > 0 && (
          <select value={gKey} onChange={(e) => setGroup(e.target.value)} style={Object.assign({}, inp, { width: 'auto', paddingRight: '28px' })}>
            {groups.map((g) => <option key={g.k} value={g.k}>{g.label}</option>)}
          </select>
        )}
        {seg(['영어', '수학'], subject, (v) => { if (v !== subject) { setSubject(v); setPicked(null); setCur(null); } })}
        <span style={{ marginLeft: 'auto', fontSize: '12px', color: save.indexOf('못') >= 0 ? K.neg : K.muted }}>{save}</span>
      </nav>
      {err && <div style={{ margin: '12px 20px 0', padding: '10px 14px', borderRadius: K.rCtl + 'px', background: K.surface, border: '1px solid ' + K.neg, fontSize: '13px', color: K.neg, display: 'flex', gap: '10px' }}>
        <span style={{ flex: 1 }}>{err}</span><button onClick={() => setErr('')} style={{ border: 'none', background: 'none', color: K.muted, cursor: 'pointer', fontFamily: 'inherit' }}>닫기</button></div>}
      {loading ? <SlLoading text="불러오는 중…" /> : (
      <div data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: '12px', padding: '12px 20px 16px' }}>
        {/* ① 반 */}
        <div data-mpane="" style={Object.assign({}, card, { flex: 'none', width: '230px', overflow: 'auto' })}>
          <div style={colHd}>{mineMode ? '내 반' : '반'}</div>
          <div style={{ padding: '10px' }}>
            {isTeacher && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px' }}>
                <input type="checkbox" style={{ accentColor: K.ink, margin: 0 }} checked={wideView} onChange={(e) => setWideView(e.target.checked)} />
                <span>전체 반 보기</span>
              </label>
            )}
            {!mineMode && <WaBranchPick value={branch} onChange={(b) => setBranchRaw(b)} dark={dark} />}
            {!pool.length && <div style={{ padding: '14px 4px', fontSize: '13px', color: K.muted, lineHeight: 1.6 }}>{mineMode ? '‘' + userName + '’ 선생님이 담임인 ' + subject + ' 반이 없습니다 — 위의 전체 반 보기를 켜세요.' : subject + ' 반이 없습니다.'}</div>}
            {pool.map((c, i) => {
              const on = pick.indexOf(c.c_id) >= 0, g = gradeOf(c), head = i === 0 || gradeOf(pool[i - 1]) !== g;
              return (
                <React.Fragment key={c.c_id}>
                {head && <div style={{ padding: (i ? '10px' : '2px') + ' 6px 4px', fontSize: '12px', color: K.muted }}>{g || '학년 미상'}</div>}
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 6px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} style={{ accentColor: K.ink, margin: 0 }}
                    onChange={() => { setPicked(on ? pick.filter((x) => x !== c.c_id) : pick.concat([c.c_id])); }} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sxClassShort(c.name)}</span>
                  <span style={{ color: K.grey, fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>{headN(c)}</span>
                </label>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* ② 학생 */}
        <div data-mpane="" style={Object.assign({}, card, { flex: 'none', width: '240px', overflow: 'auto' })}>
          <div style={colHd}>학생 {list.length}명<div style={{ fontSize: '12px', fontWeight: 400, color: K.muted, marginTop: '2px' }}>{pick.length}개 반 · 보냄 {list.filter((r) => { const l = issues[r.s.s_id] && atLog[issues[r.s.s_id]]; return l && l.status === 'ok'; }).length}명</div></div>
          {!list.length && <div style={{ padding: '30px 16px', textAlign: 'center', fontSize: '13px', color: K.muted, lineHeight: 1.6 }}>왼쪽에서 반을 고르세요.</div>}
          {byGrp.map((g) => {
            const ex = examOf(g.rows[0].s);
            return (
              <div key={g.k}>
                <div style={{ padding: '12px 14px 4px', fontSize: '12px', color: K.muted, display: 'flex', justifyContent: 'space-between' }}><span>{g.k}</span><span>{ex ? ex.title : '시험 미등록'}</span></div>
                {g.rows.map((row) => {
                  const on = curRow && row.s.s_id === curRow.s.s_id, st = stOf(row), sc = scoreOf(row);
                  return (
                    <div key={row.s.s_id} onClick={() => setCur(row.s.s_id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px 8px 14px', cursor: 'pointer',
                      background: on ? K.active : 'transparent', borderLeft: '2px solid ' + (on ? K.ink : 'transparent'), transition: K.ease }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: '13.5px' }}>{String(row.s.name).replace(/\(.*\)$/, '')}
                        <small style={{ display: 'block', fontSize: '12px', color: K.muted }}>{sxClassShort(row.c.name)}{sc != null ? ' · ' + sc + '점' : ''}</small></span>
                      <span style={{ fontSize: '12px', color: st.c, whiteSpace: 'nowrap' }}>{st.t}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* ③ 학부모가 받는 화면 */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '420px', maxWidth: '100%' }}>
            <div style={{ fontSize: '12px', color: K.muted, margin: '2px 0 8px', display: 'flex', justifyContent: 'space-between' }}><span>미리보기</span></div>
            {!curRow ? <div style={{ padding: '40px 0', textAlign: 'center', color: K.muted, fontSize: '13px' }}>학생을 고르세요.</div>
              : !curBody ? <div style={Object.assign({}, card, { padding: '30px 20px', textAlign: 'center', color: K.muted, fontSize: '13px', lineHeight: 1.6 })}>
                  {(curRow.s.school || '이 학교') + ' ' + (curRow.s.grade || '') + ' 의 ' + (groups.find((g) => g.k === gKey) || { label: '이 시험' }).label + ' 문항표가 아직 없습니다.'}</div>
              : <div style={{ background: K.ground, border: '1px solid ' + K.border, borderRadius: '8px', overflow: 'hidden',
                  '--surface': K.surface, '--border': K.border, '--rule': K.rule, '--text': K.text, '--muted': K.muted, '--grey': K.grey, '--ground': K.ground, '--neg': K.neg, '--pos': K.pos, '--rp-hue': dark ? '#9b86ff' : '#5b40d6' }}>
                  <div style={{ height: '48px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px', background: K.surface, borderBottom: '1px solid ' + K.border, fontWeight: 700, fontSize: '13px' }}>
                    <span>SL PRIME</span><small style={{ fontWeight: 400, color: K.muted, fontSize: '12px' }}>{curBody.date}</small></div>
                  <div style={{ padding: '20px 16px 28px' }} dangerouslySetInnerHTML={{ __html: safeHtml(SX_REPORT.html(curBody, { blankSay: true })) }}></div>
                </div>}
          </div>
        </div>

        {/* ④ 고치기 · 보내기 */}
        <div data-mpane="" style={Object.assign({}, card, { flex: 'none', width: '320px', overflow: 'auto', padding: '16px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '16px' })}>
          {!curRow || !curEx ? <div style={{ fontSize: '13px', color: K.muted }}>{curRow ? '이 학생의 학교·학년 시험 문항표가 없습니다.' : ''}</div> : (() => {
            const s = curRow.s, nos = (curEx.items || []).map((x) => String(x.no));
            const w = curRes && curRes.wrong != null ? curRes.wrong : null;
            const bad = (w || []).filter((n) => nos.indexOf(n) < 0);
            const lost = (curEx.items || []).filter((x) => (w || []).indexOf(String(x.no)) >= 0).reduce((a, x) => a + (+x.pts || 0), 0);
            const given = curRes && curRes.score != null ? curRes.score : null;
            const phone = sxPhone(s), zone = zoneOf(curRow.c), log = issues[s.s_id] && atLog[issues[s.s_id]];
            const canSend = atReady && !!phone && curBody && SX_REPORT.calc(curBody).score != null && !!atZones[zone] && !!curEx.exam_date && !busy;
            const why = !atReady ? '알림톡 설정이 끝나지 않았습니다.' : !phone ? '학부모 휴대폰 번호가 없습니다 — ACA2000 에 넣어야 보낼 수 있습니다.'
              : !atZones[zone] ? zoneLabel(zone) + ' 알림톡 채널이 아직 설정되지 않았습니다.' : !curEx.exam_date ? '시험 본 날을 넣어야 보낼 수 있습니다.'
              : (curBody && SX_REPORT.calc(curBody).score == null) ? '점수나 틀린 번호를 넣어야 보낼 수 있습니다.' : '';
            const name = String(s.name).replace(/\(.*\)$/, '');
            return (
              <React.Fragment>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span style={lab}>틀린 번호</span><span style={{ fontSize: '12px', color: K.muted }}>{name} · {sxClassShort(curRow.c.name)}</span></div>
                  {curRes && curRes.by_student ? <div style={{ fontSize: '13.5px', lineHeight: '21px' }}>{w && w.length ? sxWrongText(w) : '다 맞음'} · {+given}점
                    </div> : <React.Fragment>
                  <input style={inp} value={wrongRaw != null ? wrongRaw : sxWrongText(w)} placeholder="예: 3, 8, 서술2  (다 맞았으면 0)"
                    onChange={(e) => { setWrongRaw(e.target.value); putResult(curEx, s, { wrong: sxParseWrong(e.target.value) }); }} />
                  <div style={{ fontSize: '12px', lineHeight: '16px', color: w == null || bad.length ? K.warn : K.pos }}>
                    {w == null ? (given != null ? '아직 입력 전입니다 · 성적표 점수 ' + given + '점' : '아직 입력 전입니다')
                      : !nos.length ? '문항표가 없는 시험이라 점수를 계산할 수 없습니다' : bad.length ? '없는 번호: ' + bad.join(', ') : '틀린 배점 ' + lost + '점 → ' + (100 - lost) + '점'}
                  </div>
                  {w != null && !bad.length && given != null && given !== 100 - lost && <div style={{ fontSize: '12px', color: K.neg }}>성적표 점수 {given}점과 다릅니다 — 틀린 번호를 확인해 주세요.</div>}
                  </React.Fragment>}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span style={lab}>이번 시험은 이랬습니다</span></div>
                  <textarea rows={4} style={ta} value={curEx.note || ''} onChange={(e) => putNote(curEx, e.target.value)} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}><span style={lab}>시험종료후상담</span>
                    {talks && talks.length > 0 && <button style={btn(false, talkBusy)} disabled={talkBusy} onClick={draftTalk}>{talkBusy ? '쓰는 중…' : '학부모용 초안 쓰기'}</button>}</div>
                  {talks === null ? <div style={{ fontSize: '12px', color: K.muted }}>상담을 읽는 중…</div>
                    : !talks.length ? <div style={{ fontSize: '12px', color: K.muted, lineHeight: '17px' }}>시험종료후상담이 없습니다.</div>
                    : <details style={{ fontSize: '12.5px' }}><summary style={{ cursor: 'pointer', color: K.muted }}>상담 원문 {talks.length}건 보기 (학부모에게는 안 나갑니다)</summary>
                        {talks.map((r) => <div key={r.cns_id} style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid ' + K.rule, whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: '19px' }}><b>{cnlDot(r.cs_date)} · {[r.p_name, r.cs_with && r.cs_with + ' 상담'].filter(Boolean).join(' · ')}</b>{'\n' + aiTidy(String(r.cs_cont || ''))}</div>)}</details>}
                  {((talks && talks.length > 0) || (curRes && curRes.talk)) && <React.Fragment>
                    <textarea rows={5} style={ta} aria-label="학부모에게 보일 상담 글" placeholder="비워 두면 학부모에게 이 칸이 보이지 않습니다" value={(curRes && curRes.talk) || ''} onChange={(e) => putResult(curEx, s, { talk: e.target.value })} />
                    </React.Fragment>}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span style={lab}>선생님 한마디</span>
                  <textarea rows={5} style={ta} placeholder="비워 두면 학부모에게 이 칸이 보이지 않습니다" value={(curRes && curRes.say) || ''} onChange={(e) => putResult(curEx, s, { say: e.target.value })} />
                  <input style={inp} placeholder={'서명 — 비우면 \'' + ((curBody && curBody.sign) || ('담당 ' + userName + 'T')) + '\''} value={(curRes && curRes.sign) || ''} onChange={(e) => putResult(curEx, s, { sign: e.target.value })} />
                </div>

                <div style={{ border: '1px solid ' + K.border, borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 600 }}>학부모 알림톡
                    <span style={{ fontWeight: 400, fontSize: '12px', color: log && AT[log.status] ? AT[log.status][1] : K.muted }}>{log && AT[log.status] ? AT[log.status][0] : '보내기 전'}</span></div>
                  {phone && <div style={{ fontSize: '13px', display: 'flex', justifyContent: 'space-between' }}><span>받는 번호</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{sxPhoneMask(phone)}</span></div>}
                  {log && log.status === 'fail' && <div style={{ fontSize: '12px', color: K.neg }}>발송 실패 — {log.result || '사유 모름'}</div>}
                  {!list.some((x) => examOf(x.s) === curEx && issues[x.s.s_id]) && <label style={{ fontSize: '13px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>시험 본 날
                    <input type="date" style={Object.assign({}, inp, { width: '150px' })} value={curEx.exam_date || ''} onChange={(e) => putDate(curEx, e.target.value)} /></label>}
                  {why && <div style={{ fontSize: '12px', color: K.warn, lineHeight: '17px' }}>{why}</div>}
                  <button style={Object.assign(btn(true, !canSend), { height: '36px' })} disabled={!canSend} onClick={() => sendOne(curRow)}>
                    {busy || (log && (log.status === 'ok' || log.status === 'queued') ? '다시 보내기' : '이 학생 학부모에게 보내기')}</button>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button style={Object.assign(btn(false, idx <= 0), { flex: 1 })} disabled={idx <= 0} onClick={() => setCur(list[idx - 1].s.s_id)}>← 이전 학생</button>
                    <button style={Object.assign(btn(false, idx >= list.length - 1), { flex: 1 })} disabled={idx >= list.length - 1} onClick={() => setCur(list[idx + 1].s.s_id)}>다음 학생 →</button>
                  </div>
                </div>
              </React.Fragment>
            );
          })()}
        </div>
      </div>)}
    </div>
  );
}
