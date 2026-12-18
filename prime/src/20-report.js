// ============================================================
// 레포트 — 학부모 레포트 발행 (홈 → 레포트)
//
// 2026-11-12 사장님: "선생님이 본인 반 선택하고 레포트 발행 버튼을 누르면 우리가 만들어 뒀던 학부모 레포트
// 링크에 올라가는 방식" · "선생님은 레포트에 포함시킬 기간을 선택할 수 있어야 해" · "수학과 영어는 따로" ·
// 담는 것 = 점수 + 취약한 유형 + 잘한 유형 + 보완할 점 + 취약한 지문 + 기간 동안의 상담기록 요약(학생이 비밀로 한 건 제외) ·
// "AI 가 거르고, 선생님이 레포트를 전반적으로 수정할 수 있게 자유도를 높게".
//
// 흐름: 과목 → 반 → 기간 → `초안 만들기` → 학생별 초안(점수는 자동, 글은 항목 단위로 전부 고칠 수 있다) → `레포트 발행`.
//   · 초안은 주간테스트 성적(weekly_tests · weekly_scores)과 상담기록(aca_counsel)에서 만든다. 이 앱은 그 둘을 읽기만 한다.
//   · 화면은 세 칸 — ① 반 트리(과목 → 급 → 학교 → 학년 → 반 · 수학과 중등은 급 → 학년 → 반, 주간테스트 관리와 같은 waTree) ② 학생 ③ 고치기.
//   · 반은 여럿 고를 수 있다(트리에서 누르고 칩으로 뺀다). 두 반에 다 있는 학생은 한 번만 나온다 — 먼저 고른 반 밑에.
//   · 발행하면 report_issues 에 학생당 한 줄(과목 + 기간이 같으면 덮어쓴다). 학부모 페이지(web/report)는 발행된 것만 보여 준다.
//   · 글 항목은 { title, body } 의 목록이다 — 제목·내용을 고치고, 더하고, 빼고, 순서를 바꿀 수 있다. **내용이 빈 항목은 발행에 안 들어간다.**
//   · 상담 요약은 Claude 가 만든다(rpCounselSummary). 비밀로 해 달라고 한 것·사적인 고민·행정 내부 사정을 빼라고 시키지만,
//     **AI 만 믿고 내보내지 않는다** — 원문을 옆에 보여 주고(학부모에게는 안 나간다) 선생님이 고친 뒤 발행한다.
//   · 담임선생님의 한마디도 AI 초안이다(rpTeacherComment, 2026-11-24) — 점수·유형·지문·출결 + **거른 상담 요약**(원문 아님)으로 쓴다.
//   · 수학(PDF 시험지)은 유형·지문 정보가 없어 그 항목들이 비어 나온다 — 점수와 선생님이 적은 글만 나간다.
// 스키마: scripts/report_publish_schema.sql. 상담기록 동기화: scripts/aca-counsel-sync.mjs.
// 학부모 알림톡(2026-11-23): 발행한 학생에게 `학부모 알림톡` → DB 가 비즈고로 보낸다(scripts/report_alimtalk_schema.sql).
//   버튼은 그 학생 레포트를 바로 여는 /parents/?t=<링크>. 설정이 끝나기 전(report_alimtalk_ready = false)에는 버튼이 안 뜬다.
// ============================================================

/** 상담 요약 · 한마디 초안 둘 다 소넷(2026-11-24 사장님). 예전엔 오푸스였다. */
const RP_MODEL = 'claude-sonnet-5-5';
const RP_POOL = 4;
/** 취약 유형별 '보완할 점' 초안 문장. 약속("수업에서 보강합니다")은 적지 않는다 — 선생님이 직접 적을 일이다. */
const RP_ADVICE = {
  '어법': '문장에서 주어와 동사를 먼저 찾고, 밑줄 친 부분이 어떤 문법 요소인지 근거를 대며 푸는 연습이 필요합니다.',
  '어휘': '지문의 단어를 문맥 속에서 다시 정리하고, 반의어가 들어갈 만한 자리를 의심하며 읽는 연습이 필요합니다.',
  '대의': '첫 문장과 마지막 문장, 반복되는 핵심어를 표시하며 글의 주제를 한 문장으로 말해 보는 연습이 필요합니다.',
  '일치': '선지를 먼저 읽고 지문에서 해당 부분을 찾아 한 줄씩 대조하는 습관이 필요합니다.',
  '빈칸': '빈칸 앞뒤 문장의 논리 관계를 확인하고, 글 전체의 주제와 연결해 답을 고르는 연습이 필요합니다.',
  '무관': '글의 주제를 먼저 잡은 뒤, 각 문장이 그 주제를 뒷받침하는지 하나씩 확인하는 연습이 필요합니다.',
  '순서': '지시어·연결어·관사(a → the)를 단서로 단락의 앞뒤를 맞추는 연습이 필요합니다.',
  '삽입': '주어진 문장의 지시어와 연결어를 단서로, 글의 흐름이 끊기는 자리를 찾는 연습이 필요합니다.',
  '요약': '글의 핵심 내용을 한 문장으로 줄여 보고, 요약문의 빈칸이 본문의 어떤 표현을 바꾼 것인지 확인하는 연습이 필요합니다.',
  '지칭': '대명사가 나올 때마다 가리키는 대상을 표시하며 읽는 연습이 필요합니다.',
  '심경': '인물의 감정을 드러내는 형용사·부사에 표시하며 상황의 변화를 따라 읽는 연습이 필요합니다.',
  '영작': '본문 문장을 우리말만 보고 다시 써 보는 연습으로 문장 구조를 익혀야 합니다.',
  '배열': '주어·동사부터 세우고 수식어를 붙여 나가는 순서로 문장을 조립하는 연습이 필요합니다.',
  '오류수정': '틀린 부분을 찾는 데서 그치지 않고, 왜 틀렸는지 문법 근거를 적어 보는 연습이 필요합니다.',
};
function rpYmd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function rpShift(ymd, days) { const d = new Date(ymd + 'T00:00:00'); d.setDate(d.getDate() + days); return rpYmd(d); }
function rpMd(ymd) { const p = String(ymd || '').split('-'); return p.length === 3 ? Number(p[1]) + '/' + Number(p[2]) : ''; }
function rpRound1(n) { return Math.round(n * 10) / 10; }
function rpNum(v) { return (v === '' || v == null || isNaN(Number(v))) ? null : Number(v); }
let rpSeq = 0;
function rpSec(title, body) { rpSeq += 1; return { id: 'sec' + rpSeq, title: title, body: body || '' }; }

/** 점수 줄들의 평균·반 평균·응시 수 */
function rpAgg(rows) {
  const tk = rows.filter((r) => r.score != null), cv = tk.filter((r) => r.class_avg != null);
  return { avg: tk.length ? rpRound1(tk.reduce((a, r) => a + r.score, 0) / tk.length) : null,
    class_avg: cv.length ? rpRound1(cv.reduce((a, r) => a + r.class_avg, 0) / cv.length) : null, taken: tk.length, total: rows.length };
}
/** 수학 — 종류(데일리·주간·월간·주간지·모의고사)마다 따로 묶는다(2026-11-29 사장님 — "성적도 다 저 5가지에 맞게").
 *  종류가 없는 줄(영어)뿐이면 null — 예전처럼 한 묶음이다 */
function rpGroups(rows) {
  if (!rows.some((r) => r.kind)) return null;
  return MF_FORMS.map((f) => {
    const rs = rows.filter((r) => r.kind === f.key);
    return rs.length ? Object.assign({ kind: f.key, label: f.label, scores: rs }, rpAgg(rs)) : null;
  }).filter(Boolean);
}

/** 옮기기 전에 듣던 **같은 과목** 반 번호들(2026-12-17 사장님 — "같은 과목이면 옮기기 전 반의 시험과 결석·지각도 넣습니다") */
function rpPast(stu, classes, subject) {
  const by = new Map((classes || []).map((c) => [c.c_id, c]));
  return acaPastClasses(stu).filter((id) => { const c = by.get(id); return !!c && (c.subjects || []).indexOf(subject) >= 0 && !RS_HIDDEN.test(c.name || ''); });
}
/** 그 학생의 레포트에 들어갈 시험 — 지금 고른 반(own)의 시험 + 예전 반에서 본(점수가 있거나 그날 그 반이던) 시험 */
function rpTestsFor(stu, own, past, tests, scores) {
  return (tests || []).filter((t) => {
    const ids = t.class_ids || [];
    if (ids.some((id) => own.indexOf(id) >= 0)) return true;
    if (!ids.some((id) => past.indexOf(id) >= 0)) return false;
    const on = acaClassesOn(stu, acaTestDay(t));
    return scores.some((r) => r.test_id === t.id && r.s_id === stu.s_id) || ids.some((id) => past.indexOf(id) >= 0 && on.indexOf(id) >= 0);
  });
}

/** 학생 한 명의 초안 — 점수·유형·지문은 여기서 계산하고, 글은 항목(sections)의 초안으로 풀어 적는다.
 *  klassOf(시험지) = 그 시험 때 듣던 예전 반 이름(옮긴 학생 · 아니면 '').
 *  subject = '수학' 이면 점수 줄마다 종류(kind)를 달고 종류별로 묶는다(groups). */
function rpDraft(stu, cls, tests, scores, subject, klassOf) {
  const mine = (r) => r.s_id === stu.s_id || (r.s_id == null && r.student === stu.name && r.klass === cls.name);
  const rows = [];          // 주차별 한 줄
  const typeTot = {}, typeWrong = {}, srcTot = {}, srcWrong = {};
  let graded = 0;
  tests.forEach((t) => {
    const all = scores.filter((r) => r.test_id === t.id && !r.excluded);
    // 반을 옮긴 학생은 예전 반 이름으로 든 줄이다 — 같은 시험에 둘이면 지금 반 것
    const me = scores.find((r) => r.test_id === t.id && mine(r) && r.klass === cls.name) || scores.find((r) => r.test_id === t.id && mine(r));
    const avgK = (me && me.klass) || (klassOf && klassOf(t)) || cls.name;   // 반 평균은 **본 당시의 반**(2026-12-17 사장님)
    if (me && me.excluded) return;                       // 수준별로 빠진 시험지 — 그 학생 시험이 아니다
    // 첫 수업 전 시험 — 미응시가 아니라 그 학생에게 없는 시험이다(2026-11-29 사장님). 점수가 있으면 그대로 넣는다
    if ((!me || rpNum(me.score) == null) && acaBeforeFirst(stu, cls.c_id, acaTestDay(t)) && !(klassOf && klassOf(t))) return;
    const cs = all.filter((r) => r.klass === avgK).map((r) => rpNum(r.score)).filter((n) => n != null);
    const sc = me ? rpNum(me.score) : null;
    const tt = Object.assign({ title: t.title, week_start: t.week_start }, t.payload || {});
    const math = subject === '수학', kind = math ? mfTypeOf(tt) : null;
    rows.push({ tid: t.id, week_start: t.week_start, kind: kind, label: math ? mfShortLabel(tt) : waWeekName(t.week_start), range: t.range_text || '', score: sc,
      class_avg: cs.length ? rpRound1(cs.reduce((a, b) => a + b, 0) / cs.length) : null });
    // 유형·지문은 채점 링크로 채점한 시험에서만 안다(wrong 이 있는 줄)
    const items = (t.payload && t.payload.items) || [];
    if (!me || !Array.isArray(me.wrong) || sc == null || !items.length) return;
    graded += 1;
    const wrongNo = {}; me.wrong.forEach((w) => { wrongNo[w.no] = true; });
    items.forEach((it, i) => {
      const no = it.no != null ? Number(it.no) : i + 1;
      const ty = it.aiType || '', src = String(it.source || '').trim();
      if (ty && ty !== '기타') { typeTot[ty] = (typeTot[ty] || 0) + 1; if (wrongNo[no]) typeWrong[ty] = (typeWrong[ty] || 0) + 1; }
      if (src) { srcTot[src] = (srcTot[src] || 0) + 1; if (wrongNo[no]) srcWrong[src] = (srcWrong[src] || 0) + 1; }
    });
  });
  // 수학은 종류 순서(데일리 → 주간 → 월간 → 주간지 → 모의고사)로 모은다 — 같은 종류 안에서는 날짜 순 그대로(안정 정렬)
  if (subject === '수학') { const ord = (k) => MF_FORMS.findIndex((f) => f.key === k); rows.sort((a, b) => ord(a.kind) - ord(b.kind)); }
  const taken = rows.filter((r) => r.score != null);
  const avg = taken.length ? rpRound1(taken.reduce((a, r) => a + r.score, 0) / taken.length) : null;
  const cav = taken.filter((r) => r.class_avg != null);
  const classAvg = cav.length ? rpRound1(cav.reduce((a, r) => a + r.class_avg, 0) / cav.length) : null;

  const types = Object.keys(typeTot).map((k) => { const w = typeWrong[k] || 0; return { type: k, total: typeTot[k], right: typeTot[k] - w, acc: (typeTot[k] - w) / typeTot[k] }; });
  const line = (x) => x.type + ' — ' + x.total + '문항 중 ' + x.right + '문항 정답 (' + Math.round(x.acc * 100) + '%)';
  const strong = types.filter((x) => x.total >= 2 && x.acc >= 0.8).sort((a, b) => b.acc - a.acc || b.total - a.total).slice(0, 4);
  const weak = types.filter((x) => x.total >= 2 && x.acc < 0.6).sort((a, b) => a.acc - b.acc || b.total - a.total).slice(0, 4);
  const srcs = Object.keys(srcWrong).map((k) => ({ src: k, total: srcTot[k], wrong: srcWrong[k] }))
    .filter((x) => x.wrong >= 2 || (x.total >= 2 && x.wrong === x.total)).sort((a, b) => b.wrong - a.wrong || (b.wrong / b.total) - (a.wrong / a.total)).slice(0, 4);
  const advice = weak.slice(0, 2).map((x) => RP_ADVICE[x.type] ? '· ' + x.type + ': ' + RP_ADVICE[x.type] : '').filter(Boolean);
  if (rows.length && rows.length - taken.length >= 2) advice.push('· 기간 중 ' + (rows.length - taken.length) + '회 미응시가 있었습니다. 시험에 빠지지 않고 응시하는 것이 우선입니다.');

  return {
    s_id: stu.s_id, name: stu.name, on: true, showScores: true,
    scores: rows, groups: rpGroups(rows), avg: avg, class_avg: classAvg, taken: taken.length, total: rows.length, graded: graded,
    sections: [
      rpSec('잘한 유형', strong.map(line).join('\n')),
      rpSec('취약한 유형', weak.map(line).join('\n')),
      rpSec('취약한 지문', srcs.map((x) => x.src + ' — ' + x.total + '문항 중 ' + x.wrong + '문항 오답').join('\n')),
      rpSec('보완할 점', advice.join('\n')),
      rpSec('출결', ''),                  // 고른 기간의 결석·지각 — 초안 만들 때 출석부(attendance)에서 채운다
      rpSec('담임선생님의 한마디', ''),   // 늘 있는 칸(2026-11-12 사장님). 초안은 AI 가 이 학생의 기록으로 채운다(rpTeacherComment, 2026-11-24). 비워 두면 발행에 안 들어간다
      rpSec('상담 요약', ''),
    ],
    counsel: [], ai: '', aiErr: '', cm: '', cmErr: '',
  };
}

/** 상담기록 → 학부모에게 보낼 요약. 비밀·사적인 것·내부 사정을 빼고, 부정적인 내용은 쿠션어로 부드럽게 쓴다. 남길 게 없으면 ''. */
async function rpCounselSummary(name, recs, signal) {
  const src = recs.map((r) => '[' + r.cs_date + ' · ' + (r.cs_with || '') + ' 상담 · ' + (r.cs_type || '') + (r.cs_subj ? ' · ' + r.cs_subj : '') + ']\n' + (r.cs_cont || '')).join('\n\n');
  const data = await acCall('report', RP_MODEL, {
    // 모델이 답 전에 스스로 생각(thinking)하며 이 한도 안에서 700~800 토큰을 먼저 쓴다(2026-11-23 실측).
    // 1024 였을 때 요약이 문장 중간에서 잘려 나왔다 — 넉넉히 잡고, 그래도 잘리면 아래에서 실패로 돌린다.
    max_tokens: 4096,
    system: '너는 학원이 학부모에게 보내는 학습 레포트의 "상담 요약" 칸을 쓰는 사람이다. 주어진 상담기록에 있는 사실만 쓴다. 지어내지 않는다.',
    messages: [{ role: 'user', content: [
      '아래는 ' + name + ' 학생의 상담기록이다(강사가 내부용으로 적은 원문). 학부모가 읽을 요약을 써라.', '',
      '[쓰는 것] 학습 태도·과제·성적과 목표·학습 계획·학원과 학생(또는 학부모)이 합의한 것.',
      // 2026-11-23 사장님: "상담내용중에 부정적인 내용이 들어가면 알아서 쿠션어로"
      '[부정적인 내용은 쿠션어로] 과제 미제출·지각·결석·집중 부족·수업 태도·성적 하락처럼 학부모가 읽기 불편한 내용은',
      '  사실은 빼지 말되 부드럽게 바꿔 쓴다. 단정·비난·낙인 말(게으르다·불성실하다·문제가 많다·전혀·매번·항상)과 명령조(~해야 합니다)를 쓰지 않는다.',
      '  예) "숙제를 계속 안 해 옴" → "과제를 꾸준히 챙기는 습관을 조금 더 다지면 좋겠습니다" ·',
      '      "수업 중에 자주 졺·딴짓" → "수업 집중도를 조금 더 높여 가면 좋겠습니다" ·',
      '      "성적이 크게 떨어짐" → "이번 기간에는 점수가 다소 아쉬웠습니다".',
      '  가능하면 부정적인 내용 앞이나 뒤에 기록에 있는 잘한 점·노력한 점을 함께 적는다(없는 칭찬은 지어내지 않는다).',
      '  학원이 하겠다고 기록에 없는 조치("수업에서 보강하겠습니다" 등)는 약속하지 않는다.',
      '[반드시 빼는 것]',
      '  · 학생이 비밀로 해 달라고 했거나 부모님께 말하지 말아 달라고 한 내용, 그리고 그런 부탁이 있었다는 사실 자체',
      '  · 학생이 털어놓은 사적인 고민(가정사·교우관계·이성 문제·건강·심리 상태 등) — 부탁이 없었어도 뺀다',
      '  · 학부모에 대한 강사의 평가나 내부 메모, 수납·환불·퇴원·전반 같은 행정 사정',
      '  · 다른 학생과 강사의 실명',
      '[형식] 한국어 존댓말 서술체(~했습니다) 2~4문장. 머리말·목록·따옴표 없이 본문만. 날짜는 안 적어도 된다.',
      '[남길 것이 없으면] 정확히 "없음" 한 단어만 답한다.',
      '', '=== 상담기록 ===', src.slice(0, 12000),
    ].join('\n') }],
  }, signal);
  if (data && data.stop_reason === 'max_tokens') throw new Error('요약이 길이 한도에서 잘렸습니다 — 다시 시도하세요');
  const txt = ((data && data.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return /^없음[.。]?$/.test(txt) ? '' : txt;
}

/** 이 학생의 기록(점수·유형·지문·출결·상담 요약) → '담임선생님의 한마디' 초안. 기록이 없으면 ''.
 *  2026-11-24 사장님: "선생님의 한마디는 이 학생의 기록들 바탕으로 초안이 자동으로 작성되도록".
 *  상담은 원문이 아니라 **이미 거른 상담 요약**만 넘긴다 — 비밀·사적인 고민이 한마디로 새지 않게. */
// 상담기록 원문을 상담대상으로 나눠 보기(2026-12-16 사장님 — 홈 경고처럼 학생·학부모 따로). '기타' 는 전체에서만 보인다.
const RP_WITH = ['전체', '학생', '학부모'];
function rpCounselWith(recs, w) { return w === '전체' ? recs : recs.filter((r) => r.cs_with === w); }
async function rpTeacherComment(d, meta, counselText, signal) {
  const sec = (t) => { const x = (d.sections || []).find((y) => y.title === t); return x ? String(x.body || '').trim() : ''; };
  const lines = [];
  lines.push('학생: ' + d.name + ' · 과목: ' + meta.subject + ' · 기간: ' + meta.from + ' ~ ' + meta.to);
  if (d.total) {
    lines.push('주간테스트 ' + d.total + '회 중 ' + d.taken + '회 응시 · 평균 ' + (d.avg == null ? '—' : d.avg + '점') + (d.class_avg == null ? '' : ' (반 평균 ' + d.class_avg + '점)'));
    d.scores.forEach((r) => lines.push('  · ' + (r.kind ? (mfForm(r.kind) || {}).label + ' ' : '') + r.label + ': ' + (r.score == null ? '미응시' : r.score + '점') + (r.class_avg == null ? '' : ' / 반 평균 ' + r.class_avg)));
  } else lines.push('이 기간 주간테스트 기록 없음');
  [['잘한 유형', '잘한 유형'], ['취약한 유형', '취약한 유형'], ['취약한 지문', '취약한 지문'], ['출결', '출결']].forEach(([t, lab]) => { const b = sec(t); if (b) lines.push(lab + ':\n' + b); });
  if (counselText) lines.push('상담 요약(학부모에게 보내도 되는 내용만 거른 것):\n' + counselText);
  const data = await acCall('report', RP_MODEL, {
    max_tokens: 4096,   // 답 전에 생각하는 몫까지(상담 요약과 같은 이유)
    system: '너는 학원 담임선생님이 학부모에게 보내는 학습 레포트의 "담임선생님의 한마디" 칸 초안을 쓰는 사람이다. 주어진 기록에 있는 사실만 쓴다. 지어내지 않는다.',
    messages: [{ role: 'user', content: [
      '아래 기록을 바탕으로 담임선생님이 학부모님께 드리는 한마디 초안을 써라. 선생님이 읽고 고쳐서 보낸다.', '',
      '[쓰는 것] 이 기간 학생의 모습을 기록에 근거해 따뜻하게 전한다 — 잘한 점·나아진 점을 먼저, 그다음 앞으로 함께 다져 갈 점 한두 가지.',
      '  점수는 꼭 필요할 때만 한 번 언급한다(표가 따로 있다). 숫자를 늘어놓지 않는다.',
      '[부정적인 내용은 쿠션어로] 미응시·결석·지각·낮은 점수·취약 유형은 빼지 말되 부드럽게 쓴다.',
      '  단정·비난·낙인 말(게으르다·불성실하다·문제가 많다·전혀·매번·항상)과 명령조(~해야 합니다)를 쓰지 않는다.',
      '  예) "~을 조금 더 다지면 좋겠습니다" · "~이 다소 아쉬웠습니다".',
      '[쓰지 않는 것] 학원이 하겠다는 약속("수업에서 보강하겠습니다", "따로 지도하겠습니다")·등수·다른 학생과의 비교·다른 사람 실명·기록에 없는 칭찬이나 사실.',
      '[형식] 한국어 존댓말 서술체 2~4문장. 인사말("안녕하세요")·서명·머리말·목록·따옴표 없이 본문만. "학부모님"을 부를 필요는 없다.',
      '[기록이 거의 없으면] 정확히 "없음" 한 단어만 답한다.',
      '', '=== 기록 ===', lines.join('\n').slice(0, 8000),
    ].join('\n') }],
  }, signal);
  if (data && data.stop_reason === 'max_tokens') throw new Error('한마디가 길이 한도에서 잘렸습니다 — 다시 시도하세요');
  const txt = ((data && data.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return /^없음[.。]?$/.test(txt) ? '' : txt;
}

function ReportApp({ dark, userName, onHome, perms }) {
  const T = THEME(dark);
  const K = TT(dark);   // taste(2026-11-12) — 앱 화면 크롬만. 학부모 레포트 페이지(web/report)는 이 파일 밖이다
  const today = rpYmd(new Date());
  const [aca, setAca] = useState(null);
  const [err, setErr] = useState('');
  const [subject, setSubject] = useState('영어');
  const [branch, setBranchRaw] = useState(waLoadBranch);   // 지점(원당점 · 이음점) — 반 트리 맨 위
  const [allCls, setAllCls] = useState(false);
  // 강사는 **본인 반만** 늘어놓는다 — 지점·과목·급 캡슐 없이(2026-11-29 사장님 — "레포트도 시험관리처럼"). 맨 위 '전체 반 보기' 를 켜면 예전 트리(모든 반).
  const isTeacher = permIsTeacher(perms);
  const [wideView, setWideView] = useState(false);
  const mineMode = isTeacher && !wideView;
  const [level, setLevel] = useState(null);         // 급 캡슐(초등·중등·고등) — 주간테스트 관리와 같은 트리
  const [openSchool, setOpenSchool] = useState(null);
  const [openGrade, setOpenGrade] = useState(null);  // '학교|학년'
  const [classIds, setClassIds] = useState([]);     // 반 **중복 선택**(2026-11-12 사장님) — 여러 반을 한 번에 초안·발행한다
  const [from, setFrom] = useState(rpShift(today, -27));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState('');             // 진행 중인 일의 이름('' = 없음)
  const [drafts, setDrafts] = useState(null);       // 학생별 초안 | null = 아직 안 만듦
  const [meta, setMeta] = useState(null);           // 초안을 만든 조건 { subject, classes, from, to, tests }
  const [sel, setSel] = useState(null);             // 고른 학생 s_id
  // 좁은 창(960 등)에서는 ① 반 · ② 학생을 한 칸에 위아래로 쌓아 ③ 레포트 칸을 넓힌다(사장님 2026-11-15 — 세 칸이 다 좁아지던 것).
  // 폭은 세 칸이 놓인 줄을 ResizeObserver 로 잰다(DESIGN.md §9). 폰(760 이하)은 index.html 의 [data-mstack] 규칙이 따로 세로로 쌓는다.
  const [rowW, setRowW] = useState(0);
  const rowRoRef = useRef(null);
  const rowRef = useRef((el) => {
    if (rowRoRef.current) { rowRoRef.current.disconnect(); rowRoRef.current = null; }
    if (el && typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => setRowW(el.clientWidth)); ro.observe(el); rowRoRef.current = ro; }
  }).current;
  const rowPhone = typeof window !== 'undefined' && window.innerWidth <= 760;
  const rowCompact = !rowPhone && rowW > 0 && rowW < 1060;
  const [issued, setIssued] = useState({});         // s_id → 발행 시각(같은 과목·기간)
  const [issueIds, setIssueIds] = useState({});     // s_id → report_issues.id (알림톡이 가리키는 레포트 줄)
  // 학부모 알림톡(비즈고) — 2026-11-23 사장님 "레포트 발행 알림톡". 보내기는 DB 가 한다(scripts/report_alimtalk_schema.sql).
  // 설정(키·발신 프로필·승인 템플릿)이 끝나야 버튼이 뜬다 — report_alimtalk_ready.
  const [atReady, setAtReady] = useState(false);
  const [atZones, setAtZones] = useState({});       // 보낼 수 있는 채널 { '4층' | '5층' | '이음점' → 채널 이름 } (설정이 다 찬 것만)
  const [atLog, setAtLog] = useState({});           // report_issues.id → 가장 최근 발송 { status, result, to_tail, sent_at, sent_by }
  const [toast, setToast] = useState('');
  const [note, setNote] = useState('');             // 초안 위 안내(상담기록 못 읽음 등)
  const [showRaw, setShowRaw] = useState(false);
  const [rawWith, setRawWith] = useState('전체');     // 상담기록 원문 — 전체 | 학생 | 학부모 (aca_counsel.cs_with)
  // 발행 내역 — 지금 학부모에게 보이는 레포트 전부. 여기서 골라 지운다(2026-11-12 사장님 — "레포트 삭제도 할 수 있게").
  const [hist, setHist] = useState(null);           // null = 닫힘 | { rows | null(로딩), q, picked: {id: true} }
  const say = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const acaTick = useAcaTick();
  useEffect(() => {
    Promise.all([
      SB.from('aca_student').select('s_id,name,grade,state,school,class_ids,hist').eq('state', '재원').limit(2000),   // hist — 첫 수업 전 시험은 레포트에 안 넣는다
      SB.from('aca_class').select('c_id,name,subjects,teachers,deleted').limit(2000),
    ]).then(([a, b]) => {
      if (a.error || b.error) { if (acaTick) return; setErr(waErrText(a.error || b.error)); setAca({ students: [], classes: [] }); return; }
      setAca({ students: a.data || [], classes: b.data || [] });
    });
  }, [acaTick]);
  useEffect(() => {
    SB.rpc('report_alimtalk_ready').then(({ data, error }) => { setAtReady(!error && !!(data && data.ready)); setAtZones((!error && data && data.zones) || {}); });
  }, []);
  const classes = (aca && aca.classes) || [];
  const students = (aca && aca.students) || [];
  const headN = (c) => students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).length;
  // 반 고르기 = 주간테스트 관리와 같은 트리(급 → 학교 → 학년 → 반, 여러 반 · 수학과 중등은 학교 층 없이 급 → 학년 → 반). 만드는 함수도 그쪽 것을 그대로 쓴다(waTree).
  const tree = aca ? waTree(students, classes, isTeacher ? false : !allCls, userName, subject, branch) : [];
  const setBranch = (b) => { setBranchRaw(b); setClassIds([]); setLevel(null); setOpenSchool(null); setOpenGrade(null); };
  const levels = WA_LEVELS.map((lv) => ({ level: lv, schools: tree.filter((x) => waSchoolLevel(x.name, x.grades) === lv) })).filter((x) => x.schools.length);
  const curLevel = (level && levels.some((x) => x.level === level)) ? level : (levels[0] || {}).level;
  const shownSchools = (levels.filter((x) => x.level === curLevel)[0] || { schools: [] }).schools;
  const toggleClass = (id) => setClassIds((cur0) => cur0.indexOf(id) >= 0 ? cur0.filter((x) => x !== id) : cur0.concat([id]));
  // 본인 반 목록에서 고를 때 — 반의 지점·과목으로 맞춘다(과목·지점이 다른 반을 누르면 새로 고른다 — 레포트는 과목 하나로 발행한다)
  const pickMine = (c) => {
    const sj = waIsEnglish(c, '수학', waBranchOf(c)) ? '수학' : '영어', br = waBranchOf(c);
    if (sj !== subject || br !== branch) { setSubject(sj); setBranchRaw(br); setClassIds([c.c_id]); return; }
    toggleClass(c.c_id);
  };
  const selCls = classIds.map((id) => classes.find((c) => c.c_id === id)).filter(Boolean).sort(waClassCmp);
  const clsKey = (list) => list.map((c) => c.c_id).sort().join(',');
  const metaName = meta ? meta.classes.map((c) => c.name).join(', ') : '';
  const dirty = !!drafts && !!meta && (meta.subject !== subject || clsKey(meta.classes) !== clsKey(selCls) || meta.from !== from || meta.to !== to);

  // ── 초안 만들기 ─────────────────────────────────────────────────
  const build = () => {
    if (!selCls.length) return say('반을 고르세요');
    if (!from || !to || from > to) return say('기간을 확인하세요');
    setBusy('초안 만드는 중…'); setErr(''); setNote('');
    // 학생 = 고른 반들의 합집합. 두 반에 다 있는 학생은 **한 번만**(발행은 학생·과목·기간에 한 줄이다) —
    // 먼저 고른 반에 넣고, 시험은 그 학생이 속한 고른 반 것을 다 본다.
    const picked = selCls.slice();
    const cids = picked.map((c) => c.c_id);
    const kids = [];
    picked.forEach((c) => students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      .forEach((s) => { if (!kids.some((k) => k.stu.s_id === s.s_id)) kids.push({ stu: s, cls: c }); }));
    const ids = kids.map((k) => k.stu.s_id);
    const pastBy = {}; kids.forEach((k) => { pastBy[k.stu.s_id] = rpPast(k.stu, classes, subject); });
    const allCids = cids.concat(...Object.values(pastBy)).filter((v, i, a) => a.indexOf(v) === i);   // 고른 반 + 옮겨 온 학생들의 예전 반
    // 주(월요일)가 기간에 걸친 시험지 — 그 주 월~일 중 하루라도 기간 안이면 넣는다
    SB.from('weekly_tests').select('id,title,week_start,range_text,class_ids,payload')
      .overlaps('class_ids', allCids).gte('week_start', rpShift(from, -6)).lte('week_start', to).order('week_start')
      .then(({ data: tests, error }) => {
        if (error) throw new Error(waErrText(error));
        tests = tests || [];
        const tids = tests.map((t) => t.id);
        return Promise.all([
          tids.length ? SB.from('weekly_scores').select('test_id,klass,student,s_id,score,wrong,graded_at,excluded').in('test_id', tids).limit(5000) : Promise.resolve({ data: [] }),
          SB.from('aca_counsel').select('cns_id,s_id,cs_date,p_name,cs_type,cs_subj,cs_cont,cs_with').in('s_id', ids).gte('cs_date', from).lte('cs_date', to).order('cs_date').limit(2000),
          SB.from('report_issues').select('id,s_id,published_at').in('s_id', ids).eq('subject', subject).eq('period_from', from).eq('period_to', to),
          // 출결 — 고른 기간의 결석·지각(2026-11-12 사장님). 출석부의 '결'·'지각' 칸만 센다
          SB.from('attendance').select('s_id,c_id,value').in('s_id', ids).in('c_id', allCids).in('value', ['결', '지각'])
            .gte('day', from).lte('day', to).limit(5000),
        ]).then(([sc, cn, iss, at]) => {
          if (sc.error) throw new Error(waErrText(sc.error));
          // 반 이름이 바뀐 반의 옛 성적 줄도 지금 반 이름으로 읽는다(16-wtadmin.js 의 waKlassNow) — 반 평균이 반 이름으로 줄을 고른다
          const tById = new Map(tests.map((t) => [t.id, t])), cNm = new Map((classes || []).map((c) => [c.c_id, c.name])), sCl = new Map(students.map((s) => [s.s_id, s.class_ids]));
          sc.data = waKlassNow(sc.data || [], (id) => (tById.get(id) || {}).class_ids, (c) => cNm.get(c), (sid) => sCl.get(sid));
          const notes = [];
          if (cn.error) notes.push('상담기록을 읽지 못했습니다 — 상담 요약 없이 만들었습니다(scripts/report_publish_schema.sql 실행 · 상담기록 동기화 확인).');
          if (at.error) notes.push('출석부를 읽지 못했습니다 — 출결 없이 만들었습니다.');
          if (iss.error) notes.push('발행 표가 아직 없습니다 — scripts/report_publish_schema.sql 을 실행해야 발행할 수 있습니다.');
          if (!tests.some((t) => (t.class_ids || []).some((c) => cids.indexOf(c) >= 0))) notes.push('이 기간에 고른 반에 등록된 시험지가 없습니다.');
          const ds = kids.map((k) => {
            const own = (k.stu.class_ids || []).filter((id) => cids.indexOf(id) >= 0);
            const past = pastBy[k.stu.s_id];
            // 그 시험 때 듣던 예전 반 이름 — 그날 지금 반이 아니었을 때만
            const klassOf = (t) => { const on = acaClassesOn(k.stu, acaTestDay(t)); if ((t.class_ids || []).some((c) => own.indexOf(c) >= 0 && on.indexOf(c) >= 0)) return '';
              const c = (t.class_ids || []).filter((id) => past.indexOf(id) >= 0 && on.indexOf(id) >= 0)[0]; return c == null ? '' : cNm.get(c) || ''; };
            const d = rpDraft(k.stu, k.cls, rpTestsFor(k.stu, own, past, tests, sc.data || []), sc.data || [], subject, klassOf);
            d.klass = k.cls.name; d.c_id = k.cls.c_id;
            d.counsel = ((cn.data || []).filter((r) => r.s_id === k.stu.s_id));
            if (!at.error) {
              const mine = (at.data || []).filter((r) => r.s_id === k.stu.s_id && (own.indexOf(r.c_id) >= 0 || past.indexOf(r.c_id) >= 0));
              const ab = mine.filter((r) => r.value === '결').length, late = mine.filter((r) => r.value === '지각').length;
              d.sections = d.sections.map((x) => x.title === '출결' ? Object.assign({}, x, { body: '결석 ' + ab + '회 · 지각 ' + late + '회' }) : x);
            }
            return d;
          });
          const im = {}, idm = {}; ((iss.data) || []).forEach((r) => { im[r.s_id] = r.published_at; idm[r.s_id] = r.id; });
          setIssued(im); setIssueIds(idm); setDrafts(ds);
          if (atReady) atRefresh(Object.values(idm)); setSel(ds.length ? ds[0].s_id : null);
          setMeta({ subject: subject, classes: picked, from: from, to: to, tests: tests.length });
          setNote(notes.join(' ')); setBusy('');
          runAi(ds, null, 'all', { subject: subject, from: from, to: to });
        });
      }).catch((e) => { setBusy(''); setErr(String((e && e.message) || e)); });
  };

  // ── AI 초안 — ① 상담 요약(상담기록이 있는 학생만) → ② 담임선생님의 한마디(기록이 있는 학생 전부).
  //    끝나는 대로 그 학생의 빈 항목에 넣는다(선생님이 이미 적은 칸은 건드리지 않는다).
  //    what: 'all' = 둘 다 · 'counsel' = 상담 요약만 · 'comment' = 한마디만(지금 칸에 든 상담 요약을 쓴다)
  const patch = (sid, fn) => setDrafts((cur) => (cur || []).map((d) => d.s_id === sid ? fn(d) : d));
  const putSec = (d, title, text) => Object.assign({}, d, { sections: d.sections.map((x) => x.title === title && !x.body ? Object.assign({}, x, { body: text }) : x) });
  const secBody = (d, title) => { const x = d.sections.find((y) => y.title === title); return x ? String(x.body || '').trim() : ''; };
  const hasRecord = (d) => d.taken > 0 || d.counsel.length > 0;
  const runAi = (ds, only, what, m) => {
    const mt = m || meta;
    const doC = what !== 'comment', doM = what !== 'counsel';
    const todo = ds.filter((d) => !only || d.s_id === only).map((d) => ({ d: d, c: doC && d.counsel.length > 0, m: doM && hasRecord(d) })).filter((x) => x.c || x.m);
    if (!todo.length) return;
    todo.forEach((t) => patch(t.d.s_id, (x) => Object.assign({}, x, t.c ? { ai: 'busy', aiErr: '' } : {}, t.m ? { cm: 'busy', cmErr: '' } : {})));
    const errMsg = (e) => String((e && e.message) || e);
    Promise.resolve().then(() => {   // 키는 서버(ai-proxy)에 있다 — 보안 검토 H2
      let i = 0;
      const next = () => {
        const t = todo[i]; i += 1;
        if (!t) return Promise.resolve();
        const d = t.d;
        const counsel = !t.c ? Promise.resolve(secBody(d, '상담 요약'))
          : rpCounselSummary(d.name, d.counsel)
            .then((txt) => { patch(d.s_id, (x) => Object.assign(putSec(x, '상담 요약', txt), { ai: 'done' })); return txt; })
            .catch((e) => { patch(d.s_id, (x) => Object.assign({}, x, { ai: 'err', aiErr: errMsg(e) })); return ''; });
        return counsel.then((ctext) => !t.m ? null : rpTeacherComment(d, mt, ctext)
          .then((txt) => patch(d.s_id, (x) => Object.assign(putSec(x, '담임선생님의 한마디', txt), { cm: 'done' })))
          .catch((e) => patch(d.s_id, (x) => Object.assign({}, x, { cm: 'err', cmErr: errMsg(e) }))))
          .then(next);
      };
      return Promise.all(Array.from({ length: RP_POOL }, next));
    }).catch((e) => todo.forEach((t) => patch(t.d.s_id, (x) => Object.assign({}, x, t.c ? { ai: 'err', aiErr: errMsg(e) } : {}, t.m ? { cm: 'err', cmErr: errMsg(e) } : {}))));
  };

  // ── 고치기 ──────────────────────────────────────────────────────
  const cur = (drafts || []).find((d) => d.s_id === sel) || null;
  const setSecs = (fn) => patch(sel, (d) => Object.assign({}, d, { sections: fn(d.sections) }));
  const updSec = (id, p) => setSecs((ss) => ss.map((x) => x.id === id ? Object.assign({}, x, p) : x));
  const moveSec = (id, dir) => setSecs((ss) => { const i = ss.findIndex((x) => x.id === id), j = i + dir; if (i < 0 || j < 0 || j >= ss.length) return ss; const a = ss.slice(); const t = a[i]; a[i] = a[j]; a[j] = t; return a; });
  // 시험 하나를 뺀다 — 한 주에 시험이 여럿(수학 데일리)일 수 있어 시험지 id 로 가른다(예전 초안은 주로)
  const delScore = (r0) => patch(sel, (d) => {
    const rows = d.scores.filter((r) => (r0.tid ? r.tid !== r0.tid : r.week_start !== r0.week_start));
    return Object.assign({}, d, { scores: rows, groups: rpGroups(rows) }, rpAgg(rows));
  });

  // ── 발행 ────────────────────────────────────────────────────────
  const body = (d) => ({
    v: 1, name: d.name, subject: meta.subject, klass: d.klass, teacher: userName, from: meta.from, to: meta.to,
    showScores: !!d.showScores, avg: d.avg, class_avg: d.class_avg, taken: d.taken, total: d.total, scores: d.scores,
    groups: d.groups || undefined,   // 수학 — 종류별 묶음(학부모·학생 페이지가 종류마다 그래프를 따로 그린다)
    sections: d.sections.filter((x) => String(x.body).trim()).map((x) => ({ title: String(x.title).trim() || '안내', body: String(x.body).trim() })),
  });
  const publish = (list) => {
    if (!meta || dirty) return say('조건이 바뀌었습니다 — 초안을 다시 만드세요');
    const waiting = list.filter((d) => d.ai === 'busy' || d.cm === 'busy');
    if (waiting.length) return say('상담 요약·한마디 초안을 만드는 중입니다 — 잠시 뒤에 다시 누르세요');
    if (!list.length) return say('발행할 학생이 없습니다');
    if (!window.confirm(metaName + ' · ' + meta.subject + ' · ' + meta.from + ' ~ ' + meta.to + '\n' + list.length + '명의 레포트를 학부모 레포트 주소에 올립니다. 같은 기간에 이미 발행한 것은 덮어씁니다.')) return;
    setBusy('발행 중…');
    const rows = list.map((d) => ({ s_id: d.s_id, subject: meta.subject, period_from: meta.from, period_to: meta.to, klass: d.klass, data: body(d), published_by: userName, published_at: new Date().toISOString() }));
    SB.from('report_issues').upsert(rows, { onConflict: 's_id,subject,period_from,period_to' }).select('id,s_id').then(({ data, error }) => {
      setBusy('');
      if (error) return setErr('발행 실패 — ' + waErrText(error));
      const im = Object.assign({}, issued); rows.forEach((r) => { im[r.s_id] = r.published_at; }); setIssued(im);
      setIssueIds((m) => { const n = Object.assign({}, m); (data || []).forEach((r) => { n[r.s_id] = r.id; }); return n; });
      say(list.length + '명 발행했습니다');
    });
  };
  // ── 학부모 알림톡 ───────────────────────────────────────────────
  // 보내기는 DB(pg_net)가 비즈고에 던지고 바로 돌아온다. 결과는 report_alimtalk_status 가 거둔다 — 몇 번 다시 읽는다.
  const atRefresh = (ids) => {
    if (!ids.length) return Promise.resolve([]);
    return SB.rpc('report_alimtalk_status', { p_ids: ids }).then(({ data, error }) => {
      if (error) return [];
      setAtLog((m) => { const n = Object.assign({}, m); (data || []).forEach((r) => { n[r.issue_id] = r; }); return n; });
      return data || [];
    });
  };
  const atPoll = (ids, tries) => setTimeout(() => atRefresh(ids).then((rows) => {
    if (tries > 1 && rows.some((r) => r.status === 'queued')) atPoll(ids, tries - 1);
  }), 2500);
  // 채널은 지점·층마다 따로다(카카오 채널 3개 — 원당점 4층 · 원당점 5층 · 이음점, 2026-11-23 사장님).
  // 층은 대시보드와 같은 dbZone(반 이름, 그 반 재원생의 다수 학교 — 19-dashboard.js)으로 정한다.
  const zoneOf = (d) => {
    const cnt = {};
    students.forEach((s) => { if ((s.class_ids || []).indexOf(d.c_id) >= 0 && s.school) cnt[s.school] = (cnt[s.school] || 0) + 1; });
    const maj = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '';
    return dbZone(d.klass, maj);
  };
  const zoneLabel = (z) => atZones[z] || (z === '이음점' ? '이음점' : '원당점 ' + (z || '?'));
  const sendTalk = (list) => {
    const pub = list.filter((d) => issueIds[d.s_id]);
    if (!pub.length) return say('발행한 레포트가 없습니다 — 먼저 발행하세요');
    const items = pub.map((d) => ({ id: issueIds[d.s_id], zone: zoneOf(d), name: d.name }));
    const go = items.filter((x) => atZones[x.zone]), off = items.filter((x) => !atZones[x.zone]);
    if (!go.length) return setErr('알림톡을 보낼 수 없습니다 — ' + Array.from(new Set(off.map((x) => zoneLabel(x.zone)))).join(' · ') + ' 채널이 아직 설정되지 않았습니다.');
    const byZone = {}; go.forEach((x) => { byZone[x.zone] = (byZone[x.zone] || 0) + 1; });
    const again = go.filter((x) => atLog[x.id] && (atLog[x.id].status === 'ok' || atLog[x.id].status === 'queued')).length;
    const skip = list.length - pub.length;
    if (!window.confirm(go.length + '명의 학부모님께 레포트 알림톡을 보냅니다.\n'
      + Object.keys(byZone).map((z) => zoneLabel(z) + ' 채널 ' + byZone[z] + '명').join(' · ')
      + (again ? '\n이미 보낸 ' + again + '명에게도 한 번 더 갑니다.' : '')
      + (off.length ? '\n' + Array.from(new Set(off.map((x) => zoneLabel(x.zone)))).join(' · ') + ' 채널이 아직 설정되지 않아 ' + off.length + '명은 빠집니다.' : '')
      + (skip ? '\n발행하지 않은 ' + skip + '명은 빠집니다.' : '')
      + '\n보낸 알림톡은 되돌릴 수 없습니다.')) return;
    const ids = go.map((x) => x.id);
    setBusy('알림톡 보내는 중…'); setErr('');
    SB.rpc('report_alimtalk_send', { p_items: go.map((x) => ({ id: x.id, zone: x.zone })) }).then(({ data, error }) => {
      setBusy('');
      if (error) return setErr('알림톡을 보내지 못했습니다 — ' + waErrText(error));
      const no = (data && data.nophone) || [], noch = (data && data.nochannel) || [];
      say(((data && data.queued) || 0) + '명에게 보냈습니다' + (no.length ? ' · 학부모 번호 없음 ' + no.length + '명' : '') + (noch.length ? ' · 채널 설정 없음 ' + noch.length + '명' : ''));
      atRefresh(ids); atPoll(ids, 6);
    });
  };
  const AT_LABEL = { ok: ['알림톡', K.pos], queued: ['보내는 중', K.muted], fail: ['알림톡 실패', K.neg], nophone: ['번호 없음', K.warn] };
  const atOf = (sid) => (atReady && issueIds[sid] && atLog[issueIds[sid]]) || null;
  const atWhen = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const openHist = () => {
    setHist({ rows: null, q: '', picked: {} });
    SB.from('report_issues').select('id,s_id,subject,period_from,period_to,klass,published_by,published_at,name:data->>name')
      .order('published_at', { ascending: false }).limit(3000)
      .then(({ data, error }) => {
        if (error) { setHist(null); setErr('발행 내역을 읽지 못했습니다 — ' + waErrText(error)); return; }
        setHist({ rows: data || [], q: '', picked: {} });
      });
  };
  const delIssues = (rows) => {
    if (!rows.length) return;
    const label = rows.length === 1 ? rows[0].name + ' · ' + rows[0].subject + ' · ' + rows[0].period_from + ' ~ ' + rows[0].period_to : rows.length + '건';
    if (!window.confirm('레포트를 삭제합니다 — ' + label + '\n학부모 화면에서 바로 사라지고 되돌릴 수 없습니다(다시 발행하면 다시 올라갑니다).')) return;
    const ids = rows.map((r) => r.id);
    SB.from('report_issues').delete().in('id', ids).then(({ error }) => {
      if (error) return setErr('삭제 실패 — ' + waErrText(error));
      setHist((h) => h && Object.assign({}, h, { rows: (h.rows || []).filter((r) => ids.indexOf(r.id) < 0), picked: {} }));
      // 지금 띄운 초안과 같은 과목·기간이면 '발행됨' 표시도 내린다
      if (meta) { const im = Object.assign({}, issued); rows.forEach((r) => { if (r.subject === meta.subject && r.period_from === meta.from && r.period_to === meta.to) delete im[r.s_id]; }); setIssued(im); }
      say(rows.length + '건 삭제했습니다');
    });
  };
  const unpublish = (d) => {
    if (!window.confirm(d.name + ' 학생의 이 기간 레포트 발행을 취소합니다. 학부모 화면에서 사라집니다.')) return;
    SB.from('report_issues').delete().eq('s_id', d.s_id).eq('subject', meta.subject).eq('period_from', meta.from).eq('period_to', meta.to).then(({ error }) => {
      if (error) return setErr('발행 취소 실패 — ' + waErrText(error));
      const im = Object.assign({}, issued); delete im[d.s_id]; setIssued(im);
      setIssueIds((m) => { const n = Object.assign({}, m); delete n[d.s_id]; return n; }); say('발행을 취소했습니다');
    });
  };

  // ── 화면 ────────────────────────────────────────────────────────
  // taste(2026-11-12): 흰 카드 + 1px 선 · 주 버튼 먹 · 보조 버튼 1px 선 · 트리 행은 시안 .tr(선택 = active 회색 바탕 · 먹 글자)
  const card = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard + 'px' };
  const inputS = { border: '1px solid ' + K.control, borderRadius: K.rCtl + 'px', padding: '7px 10px', fontSize: '13px', fontFamily: 'inherit', background: K.surface, color: K.text, outline: 'none' };
  const btn = (primary, off) => ({ border: '1px solid ' + (primary ? K.ink : K.control), cursor: off ? 'default' : 'pointer', fontFamily: 'inherit', borderRadius: K.rCtl + 'px', height: '34px', padding: '0 14px', fontSize: '13px', fontWeight: 500, whiteSpace: 'nowrap', background: primary ? K.ink : 'transparent', color: primary ? K.inkText : K.text, opacity: off ? 0.45 : 1, transition: K.ease });
  const mini = { border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px', color: K.muted, padding: '3px 6px', borderRadius: K.rCtl + 'px', transition: K.ease };
  const boxBtn = (open, small) => ({ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', boxSizing: 'border-box', fontSize: '13px', height: small ? '32px' : '34px', padding: '0 10px', borderRadius: K.rCtl + 'px',
    border: 'none', background: open ? K.active : 'transparent', color: K.text, fontWeight: open ? 500 : 400, transition: K.ease });
  const caret = (open) => ({ flex: 'none', width: '14px', textAlign: 'center', fontSize: '11px', lineHeight: '13px', color: K.muted, display: 'inline-block', transform: open ? 'rotate(180deg)' : 'none', transition: K.ease });
  const rowBtn = (on) => ({ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: K.rCtl + 'px', height: '32px', padding: '0 10px', fontSize: '13px', background: on ? K.active : 'transparent', color: on ? K.text : K.muted, fontWeight: on ? 500 : 400, transition: K.ease });
  const labS = { fontSize: '12px', color: K.muted, marginBottom: '4px' };
  const preset = (label, f, t) => <button key={label} style={mini} onClick={() => { setFrom(f); setTo(t); }}>{label}</button>;
  const d0 = new Date();
  const mFirst = rpYmd(new Date(d0.getFullYear(), d0.getMonth(), 1));
  const pFirst = rpYmd(new Date(d0.getFullYear(), d0.getMonth() - 1, 1)), pLast = rpYmd(new Date(d0.getFullYear(), d0.getMonth(), 0));
  const onList = (drafts || []).filter((d) => d.on);
  const talkList = onList.filter((d) => issued[d.s_id]);   // 알림톡은 발행한 학생만

  return (
    <div data-root="" style={{ height: '100vh', overflow: 'auto', background: K.ground, color: K.text, fontFamily: 'inherit' }}>
      <nav data-noprint="" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', borderBottom: '1px solid ' + K.border }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
          <span style={{ fontWeight: 700, fontSize: '17px', letterSpacing: '-0.2px', color: K.text, whiteSpace: 'nowrap' }}>레포트</span>
        </div>
        <button onClick={openHist} style={{ marginLeft: 'auto', border: '1px solid ' + K.control, cursor: 'pointer', background: 'transparent', fontSize: '13px', color: K.text, fontFamily: 'inherit', height: '32px', padding: '0 12px', borderRadius: K.rCtl + 'px', transition: K.ease }}>발행 내역</button>
      </nav>

      {err && <div style={{ margin: '14px 20px 0', padding: '12px 14px', borderRadius: K.rCtl + 'px', background: K.surface, border: '1px solid ' + K.neg, fontSize: '13px', color: K.neg }}>{err}</div>}

      {/* 조건 — 기간 · 초안 · 발행. 과목과 반은 아래 왼쪽 트리에서 고른다 */}
      <div style={Object.assign({}, card, { margin: '16px 20px 0', padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: '14px 18px', alignItems: 'flex-end' })}>
        <div>
          <div style={Object.assign({}, labS, { display: 'flex', gap: '2px', alignItems: 'center' })}>
            <span style={{ marginRight: '6px' }}>기간</span>
            {preset('최근 4주', rpShift(today, -27), today)}{preset('이번 달', mFirst, today)}{preset('지난달', pFirst, pLast)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} style={inputS} />
            <span style={{ color: K.muted }}>~</span>
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} style={inputS} />
          </div>
        </div>
        <button style={btn(true, !!busy || !selCls.length)} disabled={!!busy || !selCls.length} onClick={build}>{busy === '초안 만드는 중…' ? busy : (drafts ? '초안 다시 만들기' : '초안 만들기')}</button>
        {drafts && !dirty && (
          <button style={Object.assign({}, btn(true, !!busy || !onList.length), { marginLeft: 'auto' })} disabled={!!busy || !onList.length} onClick={() => publish(onList)}>
            {busy === '발행 중…' ? busy : '레포트 발행 (' + onList.length + '명)'}
          </button>
        )}
        {drafts && !dirty && atReady && (
          <button style={btn(false, !!busy || !talkList.length)} disabled={!!busy || !talkList.length} onClick={() => sendTalk(talkList)}
            title="발행한 학생의 학부모 휴대폰으로 카카오 알림톡을 보냅니다. 버튼을 누르면 그 학생 레포트가 열립니다.">
            {busy === '알림톡 보내는 중…' ? busy : '학부모 알림톡 (' + talkList.length + '명)'}
          </button>
        )}
      </div>
      {dirty && <div style={{ margin: '10px 20px 0', fontSize: '12.5px', color: K.warn }}>조건이 바뀌었습니다. 아래 초안은 {metaName} · {meta.subject} · {meta.from} ~ {meta.to} 것입니다 — `초안 다시 만들기` 를 눌러야 반영됩니다(고친 글은 사라집니다).</div>}
      {note && <div style={{ margin: '10px 20px 0', fontSize: '12.5px', color: K.warn }}>{note}</div>}


      <div data-mstack="" ref={rowRef} style={{ display: 'flex', gap: '16px', padding: '16px 20px', alignItems: 'flex-start' }}>
        {/* 좁으면 ①②를 한 칸(280px)에 위아래로, 넓으면 display:contents 로 풀어 예전처럼 세 칸 */}
        <div style={rowCompact ? { flex: 'none', width: '280px', display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 } : { display: 'contents' }}>
        {/* ① 반 — 과목 → 급 → 학교 → 학년 → 반(여러 개 · 수학과 중등은 급 → 학년 → 반). 주간테스트 관리와 같은 모양 */}
        <div data-mpane="" style={Object.assign({}, card, { flex: 'none', width: '280px', padding: '12px' })}>
          {/* 강사 — 맨 위 '전체 반 보기'. 끄면 본인 반만(캡슐 없음), 켜면 아래 예전 트리(지점·과목·급·학교·반) */}
          {isTeacher && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px' }}>
              <input type="checkbox" style={{ accentColor: K.ink }} checked={wideView} onChange={(e) => { setWideView(e.target.checked); setClassIds([]); }} />
              <span>전체 반 보기</span>
            </label>
          )}
          {mineMode && (() => {
            const mine = classes.filter((c) => (c.teachers || []).indexOf(userName) >= 0 && headN(c) > 0)
              .sort((a, b) => waBranchOf(a).localeCompare(waBranchOf(b), 'ko') || waClassCmp(a, b));
            if (aca === null) return <SlLoading text="명단 불러오는 중…" pad="30px 0" />;
            if (!mine.length) return <div style={{ padding: '18px 6px', color: K.muted, fontSize: '13px', lineHeight: 1.6 }}>{'‘' + userName + '’ 선생님이 담임인 반이 없습니다 — 위의 전체 반 보기를 켜세요.'}</div>;
            return (
              <div>
                <div style={{ padding: '0 4px 6px', fontSize: '12px', color: K.muted }}>{'내 반 ' + mine.length + '개'}</div>
                {mine.map((c) => {
                  const on = classIds.indexOf(c.c_id) >= 0;
                  return (
                    <button key={c.c_id} onClick={() => pickMine(c)} style={rowBtn(on)}>
                      <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: on ? K.ink : K.muted, opacity: on ? 1 : 0.45 }}></span>
                      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                      <span style={{ flex: 'none', color: K.muted, fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>{headN(c)}명</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {!mineMode && <React.Fragment>
          <WaBranchPick value={branch} onChange={setBranch} T={T} dark={dark} />
          <div style={{ display: 'flex', gap: '2px', padding: '2px', marginBottom: '10px', borderRadius: K.rCtl + 'px', background: K.raised }}>
            {['영어', '수학'].map((sj) => (
              <button key={sj} onClick={() => { if (sj === subject) return; setSubject(sj); setClassIds([]); setLevel(null); setOpenSchool(null); setOpenGrade(null); }}
                style={{ flex: 1, border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: 0, fontSize: '13px', fontWeight: subject === sj ? 500 : 400,
                  background: subject === sj ? K.surface : 'transparent', color: subject === sj ? K.text : K.muted, transition: K.ease }}>{sj}</button>
            ))}
          </div>
          {!!selCls.length && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
              {selCls.map((c) => (
                <button key={c.c_id} onClick={() => toggleClass(c.c_id)} title="빼기"
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', padding: '3px 8px 3px 10px', fontSize: '12px', background: K.raised, color: K.text, fontWeight: 500, transition: K.ease }}>
                  <span>{c.name}</span><span style={{ fontSize: '13px', lineHeight: '13px', opacity: 0.75 }}>×</span>
                </button>
              ))}
            </div>
          )}
          {!isTeacher && <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px', color: K.muted }}>
            <input type="checkbox" style={{ accentColor: K.ink }} checked={!allCls} onChange={(e) => { setAllCls(!e.target.checked); setClassIds([]); }} />
            <span>내 담당 반만 보기</span>
          </label>}
          {aca === null ? <SlLoading text="명단 불러오는 중…" pad="30px 0" />
            : !tree.length ? (
              <div style={{ padding: '18px 6px', color: K.muted, fontSize: '13px', lineHeight: 1.6 }}>
                {!allCls && !isTeacher ? ('‘' + userName + '’ 선생님이 담당으로 설정된 ' + subject + ' 반이 없습니다. 위의 체크를 끄면 전체 반이 보입니다.') : (subject + ' 반이 없습니다.')}
              </div>
            ) : (
              <React.Fragment>
                <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '2px', padding: '2px', marginBottom: '10px', borderRadius: K.rCtl + 'px', background: K.raised }}>
                  {levels.map((sec) => {
                    const on = sec.level === curLevel;
                    return (
                      <button key={sec.level} onClick={() => { setLevel(sec.level); setOpenSchool(null); setOpenGrade(null); }}
                        style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: '0 10px', fontSize: '13px', fontWeight: on ? 500 : 400, background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease }}>
                        {WA_LEVEL_CHIP[sec.level] || sec.level}
                        <span style={{ marginLeft: '4px', fontSize: '12px', color: K.muted }}>{sec.schools.length}</span>
                      </button>
                    );
                  })}
                </div>
                {shownSchools.map((sc) => {
                  const scOpen = openSchool === sc.name;
                  return (
                    <div key={sc.name} style={{ marginBottom: '2px' }}>
                      <button onClick={() => setOpenSchool(scOpen ? null : sc.name)} style={boxBtn(scOpen)}>
                        <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sc.name}</span>
                        <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{sc.flat ? sc.grades[0].classes.length + '반' : sc.grades.length + '개 학년'}</span>
                        <span style={caret(scOpen)}>▾</span>
                      </button>
                      {scOpen && (
                        <div style={{ margin: '2px 0 0 12px' }}>
                          {sc.grades.map((g) => {
                            // 학년 칸(sc.flat — 수학·중등)은 열면 반이 바로 나온다 — 안쪽 학년 버튼 없음
                            const gKey = sc.name + '|' + g.grade, gOpen = sc.flat || openGrade === gKey;
                            const allIn = g.classes.every((c) => classIds.indexOf(c.c_id) >= 0);
                            return (
                              <div key={gKey} style={{ marginBottom: '3px' }}>
                                {!sc.flat && <button onClick={() => setOpenGrade(gOpen ? null : gKey)} style={boxBtn(gOpen, true)}>
                                  <span style={{ flex: 1, minWidth: 0 }}>{g.grade}</span>
                                  <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{g.classes.length}반</span>
                                  <span style={caret(gOpen)}>▾</span>
                                </button>}
                                {gOpen && (
                                  <div style={{ margin: sc.flat ? '0' : '2px 0 0 12px' }}>
                                    {g.classes.length > 1 && (
                                      <button style={Object.assign({}, mini, { margin: '0 0 2px 4px' })} onClick={() => setClassIds((cur0) => { const ids = g.classes.map((c) => c.c_id); return allIn ? cur0.filter((x) => ids.indexOf(x) < 0) : cur0.concat(ids.filter((x) => cur0.indexOf(x) < 0)); })}>{allIn ? '이 학년 전체 해제' : '이 학년 전체 선택'}</button>
                                    )}
                                    {g.classes.map((c) => {
                                      const on = classIds.indexOf(c.c_id) >= 0;
                                      return (
                                        <button key={c.c_id} onClick={() => toggleClass(c.c_id)} style={rowBtn(on)}>
                                          <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: on ? K.ink : K.muted, opacity: on ? 1 : 0.45 }}></span>
                                          <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                                          <span style={{ flex: 'none', color: K.muted, fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>{headN(c)}명</span>
                                        </button>
                                      );
                                    })}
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
              </React.Fragment>
            )}
          </React.Fragment>}
        </div>

        {/* ② 학생 — 반을 고르면 바로 이름이 뜬다. 초안을 만들면 평균·발행 체크가 붙는다 */}
        <div data-mpane="" style={Object.assign({}, card, { flex: 'none', width: rowCompact ? 'auto' : '250px', padding: '10px' })}>
          {(drafts && !dirty) ? (
            <React.Fragment>
            <div style={{ display: 'flex', alignItems: 'center', padding: '2px 6px 8px', fontSize: '12px', color: K.muted }}>
              <span>{meta.classes.length > 1 ? '반 ' + meta.classes.length + '개 · ' + drafts.length + '명' : metaName} · 시험 {meta.tests}회</span>
              <button style={Object.assign({}, mini, { marginLeft: 'auto' })} onClick={() => { const allOn = drafts.every((d) => d.on); setDrafts(drafts.map((d) => Object.assign({}, d, { on: !allOn }))); }}>{drafts.every((d) => d.on) ? '전체 해제' : '전체 선택'}</button>
            </div>
            {drafts.map((d, di) => (
              <React.Fragment key={d.s_id}>
              {meta.classes.length > 1 && (di === 0 || drafts[di - 1].c_id !== d.c_id) && <div style={{ padding: '9px 8px 4px', fontSize: '12px', fontWeight: 500, color: K.muted }}>{d.klass}</div>}
              <div onClick={() => setSel(d.s_id)}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '34px', padding: '0 8px', borderRadius: K.rCtl + 'px', cursor: 'pointer', fontSize: '13px', background: d.s_id === sel ? K.active : 'transparent', opacity: d.on ? 1 : 0.5, transition: K.ease }}>
                <input type="checkbox" style={{ accentColor: K.ink }} checked={d.on} title="발행에 포함" onClick={(e) => e.stopPropagation()} onChange={(e) => patch(d.s_id, (x) => Object.assign({}, x, { on: e.target.checked }))} />
                <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: d.s_id === sel ? 500 : 400 }}>{d.name}</span>
                {(d.ai === 'busy' || d.cm === 'busy') && <span style={{ fontSize: '11px', color: K.muted }}>초안 중</span>}
                {issued[d.s_id] && !atOf(d.s_id) && <span style={{ fontSize: '11px', color: K.pos, fontWeight: 500 }}>발행됨</span>}
                {atOf(d.s_id) && <span title={atOf(d.s_id).result || ''} style={{ fontSize: '11px', color: AT_LABEL[atOf(d.s_id).status][1], fontWeight: 500, whiteSpace: 'nowrap' }}>{AT_LABEL[atOf(d.s_id).status][0]}</span>}
                <span style={{ fontSize: '12px', color: K.muted, fontVariantNumeric: 'tabular-nums', width: '34px', textAlign: 'right' }}>{d.avg == null ? '—' : d.avg}</span>
              </div>
              </React.Fragment>
            ))}
            {!drafts.length && <div style={{ padding: '20px 6px', fontSize: '12.5px', color: K.muted }}>고른 반에 재원생이 없습니다.</div>}
            </React.Fragment>
          ) : !selCls.length ? (
            <div style={{ padding: '26px 8px', fontSize: '12.5px', color: K.muted, lineHeight: 1.7 }}>왼쪽에서 반을 고르세요.</div>
          ) : (
            <React.Fragment>
              <div style={{ padding: '2px 6px 6px', fontSize: '12px', color: K.muted }}>{'반 ' + selCls.length + '개 · ' + students.filter((x) => (x.class_ids || []).some((id) => classIds.indexOf(id) >= 0)).length + '명'}</div>
              {selCls.map((c) => (
                <React.Fragment key={c.c_id}>
                  <div style={{ padding: '9px 8px 4px', fontSize: '12px', fontWeight: 500, color: K.muted }}>{c.name}</div>
                  {students.filter((x) => (x.class_ids || []).indexOf(c.c_id) >= 0).sort((x, y) => x.name.localeCompare(y.name, 'ko')).map((x) => (
                    <div key={c.c_id + '|' + x.s_id} style={{ padding: '6px 10px', fontSize: '13px', color: K.muted }}>{x.name}</div>
                  ))}
                </React.Fragment>
              ))}
            </React.Fragment>
          )}
        </div>

        </div>

        {/* ③ 고른 학생의 레포트 고치기 */}
        {!(drafts && !dirty && cur) ? (
          <div style={Object.assign({}, card, { flex: 1, minWidth: 0, padding: '60px 20px', textAlign: 'center', color: K.muted, fontSize: '13.5px', lineHeight: 1.8 })}>
            {dirty ? '반·과목·기간이 바뀌었습니다. `초안 다시 만들기` 를 누르세요.' : <React.Fragment>반과 기간을 고르고 `초안 만들기` 를 누르세요.</React.Fragment>}
          </div>
        ) : (
            <div style={Object.assign({}, card, { flex: 1, minWidth: 0, padding: '16px 18px' })}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '17px', fontWeight: 500 }}>{cur.name}</span>
                <span style={{ fontSize: '12.5px', color: K.muted }}>{cur.klass} · {meta.subject} · {meta.from} ~ {meta.to}</span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {issued[cur.s_id] && <button style={mini} onClick={() => unpublish(cur)}>발행 취소</button>}
                  <button style={btn(false, !!busy || dirty)} disabled={!!busy || dirty} onClick={() => publish([cur])}>{issued[cur.s_id] ? '이 학생만 다시 발행' : '이 학생만 발행'}</button>
                  {atReady && issued[cur.s_id] && <button style={btn(false, !!busy || dirty)} disabled={!!busy || dirty} onClick={() => sendTalk([cur])} title={zoneLabel(zoneOf(cur)) + ' 채널로 보냅니다' + (atZones[zoneOf(cur)] ? '' : ' — 아직 설정되지 않은 채널입니다')}>{atOf(cur.s_id) ? '알림톡 다시 보내기' : '이 학생만 알림톡'}</button>}
                </span>
              </div>
              {atOf(cur.s_id) && (
                <div style={{ marginTop: '6px', fontSize: '12.5px', color: K.muted }}>
                  <span style={{ color: AT_LABEL[atOf(cur.s_id).status][1], fontWeight: 500 }}>{{ ok: '알림톡 보냄', queued: '알림톡 보내는 중', fail: '알림톡 실패', nophone: '알림톡 못 보냄 — 학부모 번호 없음' }[atOf(cur.s_id).status]}</span>
                  {atOf(cur.s_id).zone ? ' · ' + zoneLabel(atOf(cur.s_id).zone) + ' 채널' : ''}
                  {' · ' + atWhen(atOf(cur.s_id).sent_at)}
                  {atOf(cur.s_id).to_tail ? ' · 끝자리 ' + atOf(cur.s_id).to_tail : ''}
                  {atOf(cur.s_id).sent_by ? ' · ' + atOf(cur.s_id).sent_by : ''}
                  {atOf(cur.s_id).status === 'fail' && atOf(cur.s_id).result ? ' — ' + atOf(cur.s_id).result : ''}
                </div>
              )}

              {/* 점수 — 자동. 주를 빼거나 통째로 감출 수 있다 */}
              <div style={{ marginTop: '14px', padding: '12px 14px', borderRadius: K.rCard + 'px', border: '1px solid ' + K.border, opacity: cur.showScores ? 1 : 0.5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                  <b style={{ fontSize: '13.5px', fontWeight: 600 }}>점수</b>
                  <span style={{ fontSize: '12.5px', color: K.muted, fontVariantNumeric: 'tabular-nums' }}>
                    {cur.avg == null ? '응시한 시험이 없습니다' : '평균 ' + cur.avg + '점' + (cur.class_avg != null ? ' · 반 평균 ' + cur.class_avg + '점' : '') + ' · ' + cur.total + '회 중 ' + cur.taken + '회 응시'}
                  </span>
                  <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: K.muted, cursor: 'pointer' }}>
                    <input type="checkbox" style={{ accentColor: K.ink }} checked={cur.showScores} onChange={(e) => patch(sel, (d) => Object.assign({}, d, { showScores: e.target.checked }))} />레포트에 점수 넣기
                  </label>
                </div>
                {cur.scores.map((r, i) => (
                  <React.Fragment key={r.tid || r.week_start}>
                  {r.kind && (i === 0 || cur.scores[i - 1].kind !== r.kind) && (() => {
                    const g = (cur.groups || []).find((x) => x.kind === r.kind) || {};
                    return <div style={{ padding: '8px 0 3px', fontSize: '12px', fontWeight: 600 }}>{g.label}<span style={{ marginLeft: '8px', fontWeight: 400, color: K.muted }}>{g.avg == null ? '응시 없음' : '평균 ' + g.avg + '점' + (g.class_avg != null ? ' · 반 평균 ' + g.class_avg + '점' : '') + ' · ' + g.total + '회 중 ' + g.taken + '회'}</span></div>;
                  })()}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '4px 0', fontSize: '12.5px', borderTop: '1px solid ' + K.rule, fontVariantNumeric: 'tabular-nums' }}>
                    <span style={{ width: '64px', flex: 'none' }}>{r.label}</span>
                    <span style={{ width: '54px', flex: 'none', fontWeight: 500, color: r.score == null ? K.muted : K.text }}>{r.score == null ? '미응시' : r.score + '점'}</span>
                    <span style={{ width: '90px', flex: 'none', color: K.muted }}>{r.class_avg == null ? '' : '반 평균 ' + r.class_avg}</span>
                    <span style={{ flex: 1, minWidth: 0, color: K.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.range}</span>
                    <button style={mini} title="이 시험을 레포트에서 뺀다" onClick={() => delScore(r)}>빼기</button>
                  </div>
                  </React.Fragment>
                ))}
              </div>

              {/* 글 항목 — 전부 고칠 수 있다. 내용이 빈 항목은 발행에 안 들어간다 */}
              {cur.sections.map((x, i) => (
                <div key={x.id} style={{ marginTop: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
                    <input value={x.title} onChange={(e) => updSec(x.id, { title: e.target.value })} style={Object.assign({}, inputS, { fontWeight: 500, padding: '5px 9px', width: '200px' })} />
                    {!String(x.body).trim() && <span style={{ fontSize: '12px', color: K.muted }}>비어 있음</span>}
                    {x.title === '상담 요약' && cur.ai === 'busy' && <span style={{ fontSize: '12px', color: K.muted }}>AI 가 상담기록을 요약하는 중…</span>}
                    {x.title === '상담 요약' && cur.ai === 'done' && <span style={{ fontSize: '12px', color: K.warn }}>AI 요약 — 발행 전에 읽어 보세요</span>}
                    {x.title === '상담 요약' && cur.ai === 'err' && <span style={{ fontSize: '12px', color: K.neg }}>요약 실패 — {cur.aiErr.slice(0, 80)}</span>}
                    {x.title === '담임선생님의 한마디' && cur.cm === 'busy' && <span style={{ fontSize: '12px', color: K.muted }}>AI 가 이 학생의 기록으로 초안을 쓰는 중…</span>}
                    {x.title === '담임선생님의 한마디' && cur.cm === 'done' && <span style={{ fontSize: '12px', color: K.warn }}>AI 초안 — 발행 전에 읽고 고쳐 주세요</span>}
                    {x.title === '담임선생님의 한마디' && cur.cm === 'err' && <span style={{ fontSize: '12px', color: K.neg }}>초안 실패 — {cur.cmErr.slice(0, 80)}</span>}
                    <span style={{ marginLeft: 'auto', display: 'flex' }}>
                      <button style={mini} disabled={i === 0} onClick={() => moveSec(x.id, -1)}>▲</button>
                      <button style={mini} disabled={i === cur.sections.length - 1} onClick={() => moveSec(x.id, 1)}>▼</button>
                      <button style={mini} onClick={() => setSecs((ss) => ss.filter((y) => y.id !== x.id))}>삭제</button>
                    </span>
                  </div>
                  <textarea value={x.body} onChange={(e) => updSec(x.id, { body: e.target.value })} rows={Math.max(2, Math.min(10, String(x.body).split('\n').length + Math.floor(String(x.body).length / 70)))}
                    style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.6 })} />
                </div>
              ))}
              <div style={{ marginTop: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button style={btn(false)} onClick={() => setSecs((ss) => ss.concat([rpSec('새 항목', '')]))}>+ 항목 추가</button>
                {cur.counsel.length > 0 && <button style={btn(false, cur.ai === 'busy')} disabled={cur.ai === 'busy'} onClick={() => { setSecs((ss) => ss.some((y) => y.title === '상담 요약') ? ss.map((y) => y.title === '상담 요약' ? Object.assign({}, y, { body: '' }) : y) : ss.concat([rpSec('상담 요약', '')])); runAi(drafts, cur.s_id, 'counsel'); }}>상담 요약 다시 만들기</button>}
                {hasRecord(cur) && <button style={btn(false, cur.cm === 'busy' || cur.ai === 'busy')} disabled={cur.cm === 'busy' || cur.ai === 'busy'} onClick={() => { const nd = Object.assign({}, cur, { sections: cur.sections.some((y) => y.title === '담임선생님의 한마디') ? cur.sections.map((y) => y.title === '담임선생님의 한마디' ? Object.assign({}, y, { body: '' }) : y) : cur.sections.concat([rpSec('담임선생님의 한마디', '')]) }); patch(cur.s_id, () => nd); runAi([nd], cur.s_id, 'comment'); }}>한마디 다시 만들기</button>}
                <button style={btn(false)} onClick={() => setShowRaw(!showRaw)}>{showRaw ? '상담기록 원문 접기' : '상담기록 원문 보기 (' + cur.counsel.length + '건)'}</button>
              </div>
              {showRaw && (
                <div style={{ marginTop: '10px', padding: '12px 14px', borderRadius: K.rCtl + 'px', background: K.raised, fontSize: '12.5px', lineHeight: 1.65 }}>
                  <div style={{ color: K.neg, fontWeight: 500, marginBottom: '6px' }}>원문은 참고용입니다 — 학부모에게는 나가지 않습니다.</div>
                  {!cur.counsel.length && <div style={{ color: K.muted }}>이 기간의 상담기록이 없습니다.</div>}
                  {cur.counsel.length > 0 && (
                    <div className="lg-track" style={{ '--n': RP_WITH.length, width: '300px', maxWidth: '100%', boxSizing: 'border-box', margin: '2px 0 10px' }}>
                      <div className="lg-thumb" style={{ transform: 'translateX(' + (RP_WITH.indexOf(rawWith) * 100) + '%)' }}><div className="lg-glass"></div></div>
                      {RP_WITH.map((w) => (
                        <button key={w} className="lg-seg" aria-pressed={rawWith === w} onClick={() => setRawWith(w)} style={{ flex: 1, fontWeight: rawWith === w ? 600 : 400, color: rawWith === w ? K.text : K.muted }}>{w} {rpCounselWith(cur.counsel, w).length}</button>
                      ))}
                    </div>
                  )}
                  {cur.counsel.length > 0 && !rpCounselWith(cur.counsel, rawWith).length && <div style={{ color: K.muted }}>이 기간의 {rawWith} 상담기록이 없습니다.</div>}
                  {rpCounselWith(cur.counsel, rawWith).map((r) => (
                    <div key={r.cns_id} style={{ padding: '6px 0', borderTop: '1px solid ' + K.border }}>
                      <div style={{ color: K.muted }}><b style={{ color: K.text, fontWeight: 600 }}>{r.cs_with ? r.cs_with + ' 상담' : '상담대상 없음'}</b> · {r.cs_date} · {r.cs_type || ''}{r.cs_subj ? ' · ' + r.cs_subj : ''}{r.p_name ? ' · ' + r.p_name : ''}</div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{r.cs_cont}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
        )}
      </div>
      {hist && (() => {
        const k = hist.q.replace(/\s/g, '');
        const shown = (hist.rows || []).filter((r) => !k || (String(r.name) + String(r.klass) + String(r.subject) + String(r.published_by)).replace(/\s/g, '').indexOf(k) >= 0);
        const pickedRows = shown.filter((r) => hist.picked[r.id]);
        const allOn = shown.length > 0 && pickedRows.length === shown.length;
        const setPicked = (fn) => setHist((h) => Object.assign({}, h, { picked: fn(h.picked) }));
        return (
          <div onClick={() => setHist(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.30)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '720px', maxWidth: '94vw', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: K.rCard + 'px', padding: '18px 20px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <span style={{ fontSize: '16px', fontWeight: 500 }}>발행 내역</span>
                <span style={{ fontSize: '12.5px', color: K.muted }}>{hist.rows ? '지금 학부모에게 보이는 레포트 ' + hist.rows.length + '건' : '불러오는 중…'}</span>
                <button style={Object.assign({}, mini, { marginLeft: 'auto', fontSize: '13px' })} onClick={() => setHist(null)}>닫기</button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                <input value={hist.q} onChange={(e) => setHist(Object.assign({}, hist, { q: e.target.value, picked: {} }))} placeholder="이름·반·과목·발행한 사람으로 찾기" style={Object.assign({}, inputS, { flex: 1, minWidth: '200px' })} />
                <button style={btn(false, !shown.length)} disabled={!shown.length} onClick={() => setPicked(() => { const m = {}; if (!allOn) shown.forEach((r) => { m[r.id] = true; }); return m; })}>{allOn ? '선택 해제' : '보이는 것 전체 선택'}</button>
                <button style={Object.assign({}, btn(false, !pickedRows.length), { color: K.neg, borderColor: K.control })} disabled={!pickedRows.length} onClick={() => delIssues(pickedRows)}>{'선택 삭제' + (pickedRows.length ? ' (' + pickedRows.length + ')' : '')}</button>
              </div>
              <div style={{ overflowY: 'auto', flex: 1, minHeight: '120px', borderTop: '1px solid ' + K.border }}>
                {hist.rows && !shown.length && <div style={{ padding: '36px 0', textAlign: 'center', color: K.muted, fontSize: '13px' }}>{hist.rows.length ? '찾는 레포트가 없습니다.' : '발행된 레포트가 없습니다.'}</div>}
                {shown.map((r) => (
                  <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', padding: '0 4px', borderBottom: '1px solid ' + K.rule, fontSize: '13px', cursor: 'pointer' }}>
                    <input type="checkbox" style={{ accentColor: K.ink }} checked={!!hist.picked[r.id]} onChange={(e) => setPicked((m) => { const n = Object.assign({}, m); if (e.target.checked) n[r.id] = true; else delete n[r.id]; return n; })} />
                    <b style={{ width: '84px', flex: 'none', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name || ('학생 ' + r.s_id)}</b>
                    <span style={{ width: '34px', flex: 'none', color: K.muted }}>{r.subject}</span>
                    <span style={{ width: '104px', flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{rpMd(r.period_from) + ' ~ ' + rpMd(r.period_to)}</span>
                    <span style={{ flex: 1, minWidth: 0, color: K.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.klass}</span>
                    <span style={{ flex: 'none', color: K.muted, fontSize: '12px', whiteSpace: 'nowrap' }}>{(r.published_by || '') + ' · ' + rpMd(String(r.published_at).slice(0, 10))}</span>
                    <button style={Object.assign({}, mini, { color: K.neg })} onClick={(e) => { e.preventDefault(); delIssues([r]); }}>삭제</button>
                  </label>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
      {toast && <div style={{ position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', background: K.ink, color: K.inkText, padding: '9px 18px', borderRadius: K.rCtl + 'px', fontSize: '13px', zIndex: 60 }}>{toast}</div>}
    </div>
  );
}
