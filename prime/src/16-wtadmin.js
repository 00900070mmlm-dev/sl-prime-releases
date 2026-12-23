// 주간테스트 관리 (홈 → 주간테스트 관리)
// **성적 아카이빙**이 본 용도다. 문항 출제는 여기서 하지 않는다(지문 스튜디오 → 주간테스트).
//   왼쪽  급 → 학교 → 학년 → 반 · 수학과 중등은 급 → 학년 → 반 (아카2000에서 받아 온 명단. '내 담당 반만 보기' 로 추릴 수 있다)
//   오른쪽 시험을 고르고, 그 반 재원 학생이 깔린 성적표에 점수를 적는다
//
// 시험지는 **강사별·반별**로 등록한다(사장님 2026-10-22) — 반은 여러 개를 고를 수 있고,
// 한 주에 몇 개를 등록하든 막지 않는다. 주는 그 주 월요일(week_start)로 저장한다.
//
// 명단: aca_student · aca_class (아카2000 openapi 동기화본, 이 앱은 **읽기만** 한다)
// 성적: scripts/weekly_schema.sql 의 weekly_tests · weekly_scores. 스키마를 안 돌렸으면 안내를 띄운다.

const WA_SCHEMA_HINT = 'scripts/weekly_schema.sql 을 Supabase SQL Editor 에서 한 번 실행해야 합니다.';
const WA_GRADE_ORDER = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];

function waErrText(e) {
  const m = String((e && e.message) || e || '');
  if (/relation .* does not exist|schema cache|PGRST205/i.test(m)) return '성적 표가 아직 없습니다 — ' + WA_SCHEMA_HINT;
  if (/duplicate key|weekly_tests_week/i.test(m)) return '그 주 시험이 이미 있습니다 — 위 목록에서 고르세요.';
  if (/row-level security|permission denied/i.test(m)) return '권한이 없습니다. 앱을 다시 켜서 로그인한 뒤에도 같으면 관리자에게 문의하세요.';
  return m || '알 수 없는 오류';
}
/** 시험지 payload 여러 개를 호출 한 번으로 읽는다(주차마다 한 건씩 읽던 N+1 을 없앤다).
 *  cache(id → payload)에 이미 있는 id 는 다시 읽지 않고, 없는 것만 fetchRows(ids) 한 번으로 읽어 cache 에 넣는다.
 *  fetchRows(ids) → Promise<{data:[{id,payload}], error}>. 돌려주는 것은 ids 순서대로의 payload 배열.
 *  원래 한 건씩 읽던 loadPayload 와 같게: 읽기 오류는 waErrText 문구의 Error 로 던지고, 줄이 없는 id 도 `.single()` 이 주던
 *  오류(PGRST116 — 0 rows)와 같은 문구로 던진다. 읽은 만큼은 오류가 나도 cache 에 남긴다. */
function wtLoadPayloadsBatch(ids, cache, fetchRows) {
  const missing = [];
  ids.forEach((id) => { if (!cache[id] && missing.indexOf(id) < 0) missing.push(id); });
  if (!missing.length) return Promise.resolve(ids.map((id) => cache[id]));
  return fetchRows(missing).then((r) => {
    if (r.error) throw new Error(waErrText(r.error));
    const got = {};
    (r.data || []).forEach((row) => { got[row.id] = row; cache[row.id] = row.payload || null; });
    const lost = missing.filter((id) => !got[id]);
    if (lost.length) throw new Error(waErrText({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 0 rows' }));
    return ids.map((id) => cache[id]);
  });
}
function waToday() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);   // 한국 시간 기준 오늘
}
// ── 주 ───────────────────────────────────────────────────────────
// 시험은 주마다 하나다. 주는 **그 주 월요일 날짜**(YYYY-MM-DD) 하나로 나타낸다 —
// weekly_tests.week_start 에 unique 가 걸려 있어 같은 주에 두 개가 들어가지 않는다.
function waYmd(d) { return d.toISOString().slice(0, 10); }
function waParse(ymd) {
  const p = String(ymd || '').split('-');
  return p.length === 3 ? new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))) : null;
}
/** 그 날이 든 주의 월요일. 일요일(getUTCDay 0)은 그 주의 마지막 날로 본다. */
function waMonday(ymd) {
  const d = waParse(ymd);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return waYmd(d);
}
function waWeekShift(mon, n) {
  const d = waParse(mon);
  if (!d) return mon || '';
  d.setUTCDate(d.getUTCDate() + n * 7);
  return waYmd(d);
}
// 학생이 스스로 채점하는 페이지(web/student/ — 옛 주소 /grade/ 는 넘겨 준다) — 상담 예약과 같은 집, 경로만 다르다.
// 토큰이 없는 **한 장짜리 주소**다. 학생이 이름·비밀번호(숫자 4자리)로 자기를 밝히고,
// 자기 반에 배정된 시험지 중에서 주차를 고른다. 그래서 반마다 링크를 따로 만들 필요가 없다.
const WA_GRADE_URL = 'https://my.sl-edu.com/student/';
function waGradeInvite(t, who) {
  return '[SL PRIME] ' + (t.title || '주간테스트') + ' 채점\n'
    + '아래 링크에서 이름과 비밀번호를 넣고 답을 입력하면\n'
    + '점수와 틀린 문항, 틀린 것 다시 풀어볼 시험지가 바로 나옵니다.\n'
    + WA_GRADE_URL + (who ? '\n— SL PRIME ' + who + ' 선생님' : '');
}

/** '10월 2주' — 그 달의 몇 번째 월요일인지로 센다(주가 두 달에 걸치면 월요일 쪽 달이 기준). */
function waWeekName(mon) {
  const p = String(mon || '').split('-');
  if (p.length !== 3) return mon || '';
  return Number(p[1]) + '월 ' + (Math.floor((Number(p[2]) - 1) / 7) + 1) + '주';
}
/** '10/13~10/19' */
function waWeekSpan(mon) {
  const d = waParse(mon);
  if (!d) return '';
  const a = Number(mon.split('-')[1]) + '/' + Number(mon.split('-')[2]);
  d.setUTCDate(d.getUTCDate() + 6);
  return a + '~' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
}
/** 학년도는 3월에 시작한다 → 1·2월 주는 전년도(13-weekly.js 의 wtDateTitle 과 같은 규칙). */
function waWeekTitle(mon) {
  const p = String(mon || '').split('-');
  if (p.length !== 3) return '';
  const y = Number(p[0]), m = Number(p[1]);
  return (m <= 2 ? y - 1 : y) + '학년도 ' + waWeekName(mon) + ' 주간테스트';
}
/** 데이테스트(2026-11-23 사장님 — "수학도 주간테스트,데이테스트도") — 주가 아니라 **날짜** 하나에 걸린 시험. 'YYYY학년도 M월 D일 데이테스트' */
function waDayTitle(ymd) {
  const p = String(ymd || '').split('-');
  if (p.length !== 3) return '';
  const y = Number(p[0]), m = Number(p[1]);
  return (m <= 2 ? y - 1 : y) + '학년도 ' + m + '월 ' + Number(p[2]) + '일 데이테스트';
}
/** 고를 수 있는 주 — 다음 주부터 과거 back 주까지(최근 주가 위로). */
function waWeekOptions(back) {
  const cur = waMonday(waToday());
  const out = [];
  for (let i = 1; i >= -back; i--) out.push(waWeekShift(cur, i));
  return out;
}
/** 목록·드롭다운에 쓰는 한 줄 — 주 · 반 · 담당. 제목이 자동 제목과 같으면 중복이라 뺀다.
 *  byId 를 주면 반 이름을 보여 주고, 없으면 개수만 보여 준다. */
function waTestLabel(t, byId) {
  const out = [waWeekName(t.week_start) + ' (' + waWeekSpan(t.week_start) + ')'];
  const ids = t.class_ids || [];
  if (ids.length) {
    const names = byId ? ids.map((id) => (byId.get(id) || {}).name).filter(Boolean) : [];
    out.push(names.length ? (names.length > 2 ? names.slice(0, 2).join(', ') + ' 외 ' + (names.length - 2) : names.join(', ')) : ids.length + '개 반');
  }
  if (t.title && t.title !== waWeekTitle(t.week_start)) out.push(t.title);
  if (t.teacher) out.push(t.teacher + 'T');
  return out.join(' · ');
}
function waGradeRank(g) {
  const i = WA_GRADE_ORDER.indexOf(String(g || ''));
  return i < 0 ? 99 : i;
}
// 학교를 초·중·고로 묶는다. 이름 끝 글자로 보고, 없으면 그 학교 학생의 학년으로 본다.
/** 받침이 있으면 앞 조사, 없으면 뒤 조사. '빈칸을' · '어휘를' */
function waJosa(word, withBatchim, without) {
  const c = String(word || '').trim().slice(-1).charCodeAt(0);
  if (isNaN(c) || c < 0xac00 || c > 0xd7a3) return withBatchim;
  return ((c - 0xac00) % 28) ? withBatchim : without;
}
/** 성적 추이의 한 칸 — 점수가 낮을수록 붉다. 미응시는 '—'. */
function waHeat(v, dark, T) {
  const K = TT(dark);   // taste 디자인: 높은 점수만 파랑(핵심 데이터), 보통은 먹, 낮을수록 경고색 → 빨강
  if (v == null) return <span style={{ color: K.muted }}>—</span>;
  const c = v >= 85 ? [K.hue, K.hueSoft]
    : v >= 70 ? [K.text, 'transparent']
    : v >= 55 ? [K.warn, dark ? 'rgba(224,160,80,0.14)' : 'rgba(146,64,14,0.07)']
    : [K.neg, dark ? 'rgba(239,107,107,0.14)' : 'rgba(196,36,42,0.07)'];
  return <span style={{ display: 'inline-block', minWidth: '42px', textAlign: 'center', borderRadius: '4px', padding: '3px 7px', fontWeight: 500, color: c[0], background: c[1] }}>{v}</span>;
}
/** '10월 23일 19:04' — 학생이 채점한 시각 */
function waWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
const WA_LEVELS = ['초등학교', '중학교', '고등학교', '기타'];
const WA_LEVEL_CHIP = { '초등학교': '초등', '중학교': '중등', '고등학교': '고등', '기타': '기타' };

/** 반 이름에서 **반 등급 표시**(T·T1·S1·S1-A …)를 떼어 정렬 키로 만든다.
 *  위에서부터 T → T1 → T2 → S1 → S1-A → S2 … 순으로 세운다(사장님 2026-10-23).
 *  이름 꼴이 제각각이라(원당고2 T · (강)중1-S2B1 · 중2-T1 영어-원당 · 아라중2 T반)
 *  **앞이 공백·하이픈·괄호인 T/S** 만 등급으로 본다 — '성혁T'·'파닉스' 의 T 에 걸리지 않게. */
function waClassRank(name) {
  const m = String(name || '').match(/(?:^|[ ()\-\[\]])([TS])(\d*)(-?[A-Z]*\d*)(?:반)?(?=$|[ \-])/);
  if (!m) return [9, 0, '', String(name || '')];         // 등급 표시가 없는 반(통합반·기초반…)은 맨 뒤
  const letter = m[1] === 'T' ? 0 : 1;                   // T 가 먼저, 그다음 S
  const num = m[2] ? Number(m[2]) : 0;                   // T=0 · T1=1 · S1=1 · S2=2
  const tail = (m[3] || '').replace(/-/g, '');           // '' < '1' < 'A' … (없는 것이 먼저)
  return [letter, num, (tail ? (/^\d/.test(tail) ? '1' : '2') + tail : '0'), String(name || '')];
}
function waClassCmp(a, b) {
  const x = waClassRank(a.name), y = waClassRank(b.name);
  for (let i = 0; i < 3; i++) {
    if (x[i] < y[i]) return -1;
    if (x[i] > y[i]) return 1;
  }
  return String(a.name).localeCompare(String(b.name), 'ko');
}
// 강사의 '내 반' 목록 — 담임인 반(재원생이 있는 것)을 지점 → **낮은 학년부터** → T·S 순으로(2026-12-03 사장님 — "낮은 학년부터").
// 반의 학년은 이름이 아니라 그 반 학생들의 학년 중 가장 많은 것(같으면 낮은 쪽)이다. 시험 관리·출석부가 같이 쓴다.
function waMineClasses(classes, students, me) {
  const grades = new Map();                  // c_id → Map(학년 → 명)
  students.forEach((s) => (s.class_ids || []).forEach((id) => {
    if (!grades.has(id)) grades.set(id, new Map());
    const g = grades.get(id), k = s.grade || '';
    g.set(k, (g.get(k) || 0) + 1);
  }));
  const rank = (c) => {
    let best = 99, n = -1;
    (grades.get(c.c_id) || new Map()).forEach((cnt, k) => { const r = waGradeRank(k); if (cnt > n || (cnt === n && r < best)) { best = r; n = cnt; } });
    return best;
  };
  return classes.filter((c) => (c.teachers || []).indexOf(me) >= 0 && grades.has(c.c_id))
    .sort((a, b) => waBranchOf(a).localeCompare(waBranchOf(b), 'ko') || rank(a) - rank(b) || waClassCmp(a, b));
}
function waSchoolLevel(name, grades) {
  if (grades && grades[0] && grades[0].level) return grades[0].level;   // 학년 묶음(flat) 칸은 만들 때 정한 급을 그대로 쓴다
  const c = String(name || '').trim().slice(-1);
  if (c === '초') return '초등학교';
  if (c === '중') return '중학교';
  if (c === '고') return '고등학교';
  const g = String((grades && grades[0] && grades[0].grade) || '').slice(0, 1);
  return g === '초' ? '초등학교' : g === '중' ? '중학교' : g === '고' ? '고등학교' : '기타';
}
/** 주간테스트는 영어 시험이므로 영어 반만 보여 준다. */
/** 주간테스트를 보는 과목의 반 — 영어와 **수학**(2026-11-12 사장님 — 수학 버전. 수학 시험지는 대부분 PDF 로 온다). 이름은 옛것 그대로. */
/** subj('영어'|'수학')를 주면 그 과목 반만 — 화면 맨 위 과목 캡슐이 고른 것(2026-11-12 사장님 — "수학/영어를 선택할 수 있게"). */
function waIsEnglish(c, subj, branch) {
  return !!c && !c.deleted && (c.subjects || []).some((s) => subj ? s === subj : (s === '영어' || s === '수학'))
    && (!branch || waBranchOf(c) === branch);
}
// ── 지점(이음점 · 원당점) — 반 트리 맨 위에서 고른다(2026-11-12 사장님) ──────────────
// ACA 에는 지점 칸이 없다. **반 이름이 '이음(' 으로 시작하면 이음점**(예: '이음(영) 예비고1 A'), 나머지는 원당점.
// ('(수)예비 이음고1 S1반' 은 이음고 대비반일 뿐 원당점이다 — 그래서 이름 '앞' 만 본다.)
// 고른 지점은 이 PC 에 남기고, 반 트리를 쓰는 화면(주간테스트 관리 · 레포트 · 출석부 · 업무일지)이 함께 쓴다.
const WA_BRANCHES = ['원당점', '이음점'];
function waBranchOf(c) { return /^\s*이음\(/.test(String((c && c.name) || '')) ? '이음점' : '원당점'; }
/** 선생님이 '이어서 풀게 하기'로 다시 연 줄인가 — 제출 표시(graded_at)는 없는데 틀린 문항 기록(wrong)이 남아 있다.
 *  wrong 은 채점 링크로 제출할 때만 생긴다(선생님이 점수만 적은 줄은 null). 칼럼을 늘리지 않으려고 이렇게 가른다 —
 *  새 칼럼을 읽으면 SQL 을 돌리기 전의 화면이 통째로 깨진다. */
/** 반을 옮긴 학생의 **예전 반 점수**(2026-12-17 사장님 — 시험 관리: "새 반의 성적 추이에 예전 점수도 나오게 하고, `예전 반`이라고 작게 표시").
 *  성적 줄에는 본 당시의 반 이름이 적혀 있어, 반을 옮기면 새 반 화면에서 빈칸으로 보였다. 학생 번호로 찾아 붙인다.
 *  rows = waKlassNow 를 거친 줄. 지금 듣는 반 이름으로 든 줄은 예전 반이 아니다. 같은 시험에 지금 반 줄이 있으면 그쪽이 맞다.
 *  stuNames(s_id) → 지금 듣는 반 이름들(명단에 없으면 null) · okTest(test_id) → 지금 보는 과목·종류의 시험인가
 *  → { s_id: { test_id: 줄 } }. 줄의 klass 는 본 당시의 반 그대로다(반 평균은 그 반 것으로 센다). */
function waMoved(rows, stuNames, okTest) {
  const out = {}, own = {};
  (rows || []).forEach((r) => { const ns = r.s_id == null ? null : stuNames(r.s_id); if (ns && ns.indexOf(r.klass) >= 0) own[r.s_id + '|' + r.test_id] = 1; });
  (rows || []).forEach((r) => {
    if (r.s_id == null || r.excluded || !r.klass || own[r.s_id + '|' + r.test_id] || !okTest(r.test_id)) return;
    if (r.score == null && !r.graded_at) return;
    const ns = stuNames(r.s_id); if (!ns || ns.indexOf(r.klass) >= 0) return;
    const m = out[r.s_id] = out[r.s_id] || {}, cur = m[r.test_id];
    if (!cur || String(r.graded_at || '') > String(cur.graded_at || '')) m[r.test_id] = r;
  });
  return out;
}
function waReopened(r) { return !!r && !r.graded_at && !r.excluded && Array.isArray(r.wrong); }
function waLoadBranch() { try { return localStorage.getItem('wa_branch') === '이음점' ? '이음점' : '원당점'; } catch (e) { return '원당점'; } }
function waSaveBranch(b) { try { localStorage.setItem('wa_branch', b); } catch (e) {} }
/** 지점 캡슐 — 반 트리 맨 위 */
function WaBranchPick({ value, onChange, T, dark }) {
  const K = TT(dark);   // taste 세그먼트: 회색 바탕 + 고른 칸만 흰 종이
  return (
    <div style={{ display: 'flex', gap: '2px', padding: '2px', marginBottom: '8px', borderRadius: '6px', background: K.raised }}>
      {WA_BRANCHES.map((b) => (
        <button key={b} onClick={() => { if (b !== value) { waSaveBranch(b); onChange(b); } }}
          style={{ flex: 1, border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: '0', fontSize: '13px', fontWeight: value === b ? 500 : 400,
            background: value === b ? K.surface : 'transparent', color: value === b ? K.text : K.muted, transition: K.ease }}>{b}</button>
      ))}
    </div>
  );
}
/** 점수가 있는 줄만 모아 평균·최고·최저를 낸다(미응시는 빼고 센다). */
/** 한 반 안에서도 수준별로 시험지를 다르게 낸다 — **제외한 학생은 아예 안 센다.**
 *  미응시가 아니라 '이 시험지 대상이 아님' 이라, 응시에도 미응시에도 들어가면 안 된다. */
/** 성적 줄의 반 이름(klass)을 **지금 반 이름**으로 읽는다(2026-12-14 사장님 — "채점했는데 강사 화면엔 안 됐다고 뜨네").
 *  성적 줄에는 반 번호가 없고 반 이름 글자만 있다. ACA2000 에서 반 이름을 바꾸면(이음점 예비중1 → 예비중1 T, 2026-12-11 무렵 8개 반)
 *  그 전에 채점한 줄이 옛 이름으로 남아, 반 이름으로 줄을 찾는 화면에서 통째로 미응시로 보였다(132줄).
 *  그래서 줄의 학생 번호(s_id)로 찾는다: 그 시험지에 걸린 반 가운데 그 학생이 지금 듣는 반이 하나로 정해지면 그 이름으로 읽는다.
 *  고쳐 읽은 줄에는 klass0(DB 에 든 옛 이름)이 붙는다 — 저장할 때 그 줄의 이름부터 고친다(flushSave).
 *  classIdsOf(test_id) → [c_id] · clsName(c_id) → 이름 · stuCls(s_id) → [c_id]. 명단이 아직 없으면 그대로 돌려준다. */
function waKlassNow(rows, classIdsOf, clsName, stuCls) {
  const list = rows || [];
  const key = (r) => r.test_id + '|' + r.s_id;
  const fits = (r) => (classIdsOf(r.test_id) || []).some((c) => clsName(c) === r.klass);
  const have = {};                                   // 'test|학생' → 지금 이름으로 이미 있는 줄의 반 이름
  list.forEach((r) => { if (r.s_id != null && fits(r)) (have[key(r)] = have[key(r)] || {})[r.klass] = 1; });
  const to = list.map((r) => {
    if (r.s_id == null || fits(r)) return null;
    const mine = stuCls(r.s_id) || [], got = have[key(r)] || {};
    const cand = (classIdsOf(r.test_id) || []).filter((c) => mine.indexOf(c) >= 0).map((c) => clsName(c)).filter((n) => n && !got[n]);
    return cand.length === 1 ? cand[0] : null;       // 두 반을 다 듣는 학생은 어느 반 줄인지 알 수 없다 — 그대로 둔다
  });
  // 옛 이름 줄이 둘 이상 같은 자리로 가면 가장 나중에 채점한 것만 옮긴다
  const best = {};
  list.forEach((r, i) => { if (!to[i]) return; const k = key(r) + '|' + to[i]; if (best[k] == null || String(r.graded_at || '') > String(list[best[k]].graded_at || '')) best[k] = i; });
  return list.map((r, i) => (to[i] && best[key(r) + '|' + to[i]] === i ? Object.assign({}, r, { klass: to[i], klass0: r.klass }) : r));
}
/** 소수 첫째 자리 평균 — 더하는 순서에 따라 35.85 가 35.8·35.9 로 갈리지 않게 먼저 셋째 자리에서 맞춘다 */
function waMean(ns) { return Math.round(Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 1000) / 100) / 10; }
function waStats(rows) {
  const on = rows.filter((r) => !r.excluded);
  const ns = on.map((r) => (r.score === '' || r.score == null ? null : Number(r.score)))
    .filter((n) => n != null && !isNaN(n));
  const out = { n: 0, avg: null, hi: null, lo: null, blank: on.length, total: on.length, off: rows.length - on.length };
  if (!ns.length) return out;
  return Object.assign(out, { n: ns.length, avg: waMean(ns), hi: Math.max.apply(null, ns), lo: Math.min.apply(null, ns), blank: on.length - ns.length });
}

/** 재원 학생 + 그 과목 반으로 급 → 학교 → 학년 → 반 트리를 만든다.
 *  반 하나에 학교·학년이 섞여 있으면 그 조합마다 나온다(어느 쪽에서 눌러도 반 전체가 열린다).
 *  **수학(모든 급)과 중등(모든 과목)은 학교 층을 뺀다** — 급 → 학년 → 반(2026-11-13 사장님 "수학과 중등은 학교기준이 아니라 학년,반 기준").
 *  그런 칸은 학교 대신 학년 하나가 노드가 된다: { name: '중2', flat: true, grades: [{ grade: '중2', level, classes }] }.
 *  여러 학교의 같은 학년 반을 한데 모으고(c_id 로 중복 제거), level 을 박아 두어 waSchoolLevel 이 그 급으로 넣는다. */
function waTree(students, classes, onlyMine, me, subj, branch) {
  const byId = new Map(classes.map((c) => [c.c_id, c]));
  const mine = (c) => (c.teachers || []).indexOf(me) >= 0;
  // 과목을 안 넘기면(subj 가 비면) 반의 과목으로 본다 — 영어가 없는 반이면 수학 반.
  const isMath = (c) => subj ? subj === '수학' : !(c.subjects || []).some((x) => x === '영어');
  const t = new Map();                       // 학교 → 학년 → Map(c_id → 반)
  const mathIds = new Set();                 // 수학으로 보는 반(학교 층을 뺀다)
  students.forEach((s) => {
    (s.class_ids || []).forEach((id) => {
      const c = byId.get(id);
      if (!waIsEnglish(c, subj, branch)) return;
      if (onlyMine && !mine(c)) return;
      if (isMath(c)) mathIds.add(id);
      const sc = s.school || '(학교 미기재)';
      if (!t.has(sc)) t.set(sc, new Map());
      const g = t.get(sc);
      const gr = s.grade || '(학년 미기재)';
      if (!g.has(gr)) g.set(gr, new Map());
      g.get(gr).set(id, c);
    });
  });
  const schools = [];
  const flat = new Map();                    // '급|학년' → { level, grade, cs: Map(c_id → 반) }
  [...t.entries()].forEach(([name, g]) => {
    const grades = [...g.entries()].map(([gr, cs]) => ({ grade: gr, classes: [...cs.values()].sort(waClassCmp) }))
      .sort((a, b) => waGradeRank(a.grade) - waGradeRank(b.grade));
    const keep = [];                         // 학교 층을 그대로 두는 학년(영어 고등·초등)
    grades.forEach((gg) => {
      // 급은 학년마다 본다 — 이름에 급이 없는 학교('(학교 미기재)')는 학생 학년으로 갈린다
      const lv = waSchoolLevel(name, [gg]);
      const flatCs = lv === '중학교' ? gg.classes : gg.classes.filter((c) => mathIds.has(c.c_id));
      const restCs = lv === '중학교' ? [] : gg.classes.filter((c) => !mathIds.has(c.c_id));
      if (flatCs.length) {
        const k = lv + '|' + gg.grade;
        if (!flat.has(k)) flat.set(k, { level: lv, grade: gg.grade, cs: new Map() });
        flatCs.forEach((c) => flat.get(k).cs.set(c.c_id, c));
      }
      if (restCs.length) keep.push({ grade: gg.grade, classes: restCs });
    });
    if (keep.length) schools.push({ name, grades: keep });
  });
  // 인원 많은 학교부터
  const headcount = (s) => s.grades.reduce((n, g) => n + g.classes.length, 0);
  schools.sort((a, b) => headcount(b) - headcount(a) || a.name.localeCompare(b.name, 'ko'));
  const flats = [...flat.values()]
    .map((f) => ({ name: f.grade, flat: true, grades: [{ grade: f.grade, level: f.level, classes: [...f.cs.values()].sort(waClassCmp) }] }))
    .sort((a, b) => waGradeRank(a.name) - waGradeRank(b.name) || a.name.localeCompare(b.name, 'ko'));
  return schools.concat(flats);
}

// init = 홈에서 반 줄을 눌러 들어올 때 { cid, testId, subject, branch } — 그 반·그 시험 성적이 바로 열린다(PC 에 저장하지 않음)
function WeeklyAdminApp({ dark, userName, onHome, init, perms }) {
  const T = THEME(dark);
  const K = TT(dark);   // taste 디자인 토큰(03-lib.js) — 라이트·다크 한 번에
  const PC = K.ink;     // taste 디자인: 크롬은 먹(색은 데이터에만). 화면 전용 — 시험지 양식(WeeklyTestSheets)에는 안 넘어간다
  const [aca, setAca] = useState(null);         // { students, classes } | null = 로딩
  const [acaErr, setAcaErr] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  // 강사는 **본인 반만** 늘어놓는다 — 지점·과목·급 캡슐 없이(2026-11-29 사장님). 위의 '전체 반 보기' 를 켜면 예전 화면(모든 반)이다.
  const isTeacher = permIsTeacher(perms);
  const [wideView, setWideView] = useState(false);
  const mineMode = isTeacher && !wideView;
  // 과목 — 영어 | 수학. 한 번에 한 과목만 본다(반·시험지가 섞이지 않게). 고른 것은 이 PC 에 남긴다.
  // 수학 시험지 종류(37-mathforms.js 의 MF_FORMS — 2026-11-29 사장님 "성적도 다 저 5가지에 맞게"). 성적 추이·유형 분석·주차 칩이 이 종류 시험지만 본다
  const [mtype, setMtypeRaw] = useState(() => { try { const v = localStorage.getItem('wa_mtype'); return mfForm(v) ? v : 'weekly'; } catch (e) { return 'weekly'; } });
  const [subject, setSubjectRaw] = useState(() => { if (init && init.subject) return init.subject; try { return localStorage.getItem('wa_subject') === '수학' ? '수학' : '영어'; } catch (e) { return '영어'; } });
  const [branch, setBranchRaw] = useState(() => (init && init.branch) || waLoadBranch());   // 지점(원당점 · 이음점) — 반 트리 맨 위
  const [level, setLevel] = useState(null);      // 고른 급(초등학교·중학교·고등학교·기타). null = 아직 안 고름 → 첫 급
  const [openSchool, setOpenSchool] = useState(null);
  const [openGrade, setOpenGrade] = useState(null);   // '학교|학년'
  const [classIds, setClassIds] = useState(() => (init && init.cid ? [init.cid] : []));   // 반 **중복 선택**(사장님 2026-10-23) — 여러 반 성적을 한 표에서 본다
  const [sortKey, setSortKey] = useState('name');  // 머리 칸을 눌러 정렬 — 'name' | 'score' | 'wrong'
  const [sortDir, setSortDir] = useState(1);       // 1 오름 · -1 내림
  const [tab, setTab] = useState('scores');        // 'scores' | 'trend' | 'types'
  useEffect(() => { if (subject === '수학' && tab === 'types') setTab('scores'); }, [subject, tab]);   // 수학에는 유형 분석 탭이 없다
  const [trendSort, setTrendSort] = useState(null);  // 성적 추이 정렬 — { col: 주차 index | 'avg', dir: 'desc' | 'asc' } · null 이면 명단 순서
  const [menu, setMenu] = useState(false);         // ⋯ 메뉴
  // 반 머리 카드의 폭 — 좁으면(960 창 등) 시험지 보기·다운로드 버튼을 ⋯ 메뉴로 접는다(사장님 2026-11-15: 버튼이 두 줄로 꺾이던 것)
  const [headW, setHeadW] = useState(0);
  const headRoRef = useRef(null);
  const headRef = useRef((el) => {
    if (headRoRef.current) { headRoRef.current.disconnect(); headRoRef.current = null; }
    if (el && typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => setHeadW(el.clientWidth)); ro.observe(el); headRoRef.current = ro; }
  }).current;
  const headCompact = headW > 0 && headW < 900;
  const [editCell, setEditCell] = useState('');    // 점수를 고치는 중인 줄 '반|학생'
  const [memoOf, setMemoOf] = useState(null);      // 메모를 여는 줄
  const [q, setQ] = useState('');                  // 왼쪽 반 검색
  const [histRaw, setHist] = useState([]);         // 그 반에 걸린 시험지 전부의 성적(추이·유형용) — 읽은 그대로. 쓰는 것은 아래 hist(반 이름을 지금 이름으로 고쳐 읽은 것)
  const [saveState, setSaveState] = useState('');  // '' | 'saving' | 'saved' | 오류 글
  const savedAt = useRef('');                      // 마지막으로 저장한 시각
  const pending = useRef({});                      // 아직 안 보낸 줄 '반|학생'
  const saveTimer = useRef(null);
  const scoresRef = useRef({});                    // 보낼 때 **그 순간의** 값을 읽는다
  const klassRef = useRef((rs) => rs);            // 성적 줄의 반 이름을 지금 이름으로 고쳐 읽는 함수 — 아래에서 렌더마다 갈아 끼운다
  const rowsRef = useRef([]);
  const testRef = useRef(null);
  const [wrongOf, setWrongOf] = useState(null);   // 틀린 문항을 펼쳐 볼 학생 줄
  const [itemPop, setItemPop] = useState(null);   // 문항 하나를 양식 그대로 띄우는 팝업 { no, it, answer, type, mine?, student?, who? }
  const plCache = useRef({});                     // 시험지 id → payload(문항 전체). 한 번 읽으면 다시 안 읽는다
  const [trash, setTrash] = useState(null);       // 휴지통 목록(null = 안 열림)

  const [tests, setTests] = useState(null);
  const [testId, setTestId] = useState(() => (init && init.testId) || null);
  const [weekSel, setWeekSel] = useState(null);   // 고른 주(월요일). 한 주에 시험지가 여럿이면 그다음에 시험지를 고른다
  const [scores, setScores] = useState({});     // '반이름|학생' → { id, score, note }
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [editTest, setEditTest] = useState(null);
  const [allCls, setAllCls] = useState(false);   // 등록 창에서 담당 반 말고 전체 반까지 고를지
  const [editErr, setEditErr] = useState('');    // 등록 창 안에서 난 오류(페이지 띠는 모달에 가려 안 보인다)
  const [hwpx, setHwpx] = useState(null);        // 읽어들인 시험지 { name, head, items, paras } | 'busy'
  const [pdfStep, setPdfStep] = useState('');     // PDF 를 읽는 중의 진행(3/8쪽)
  const [cropEd, setCropEd] = useState(false);   // 수학 PDF 문항 자리 고치기 창(31-mathcrop.js 의 McEditor)
  const [pdf, setPdf] = useState(null);          // PDF 시험지(수학) { name, file?, path?, items: [{ no, answer }] } — 문항을 쪼개지 않고 정답표만 받는다(객관식만)
  const [ai, setAi] = useState(null);            // AI 검사 'busy' | { step } | { done } | { error }
  const [oldHwp, setOldHwp] = useState('');      // 옛 .hwp 를 넣었을 때 보여 줄 안내(파일 이름)
  const [ansFile, setAnsFile] = useState(null);  // 따로 올린 답지 'busy' | { name, matched } | { error }
  const [preview, setPreview] = useState(null);  // 양식으로 조립해 보여 줄 시험지 { title, teacher, range, dateTitle, items, withAnswers? }
  const [retest, setRetest] = useState(null);    // 오답 시험지 창 { klass, student, tests: [시험지 id], types: [유형] | null(전부), withAnswers }

  const say = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  // ── 명단(읽기 전용) ──────────────────────────────────────────────
  const acaTick = useAcaTick();
  useEffect(() => {
    Promise.all([
      SB.from('aca_student').select('s_id,name,grade,state,school,class_ids,hist').eq('state', '재원').limit(2000),   // hist — 첫 수업 전 시험을 가른다(acaBeforeFirst)
      SB.from('aca_class').select('c_id,name,subjects,teachers,deleted,timetable_text').limit(2000),
    ]).then(([a, b]) => {
      if (a.error || b.error) { if (acaTick) return; setAcaErr(waErrText(a.error || b.error)); setAca({ students: [], classes: [] }); return; }
      setAca({ students: a.data || [], classes: b.data || [] });
    });
  }, [acaTick]);

  // ── 시험 ─────────────────────────────────────────────────────────
  const loadTests = () => SB.from('weekly_tests')
    .select('id,title,week_start,teacher,range_text,item_count,owner_name,class_ids,source:payload->>source,crop:payload->>crop,form:payload->>form,kind:payload->>kind,day:payload->>day')
    .order('week_start', { ascending: false })
    .then(({ data, error }) => {
      if (error) { setErr(waErrText(error)); setTests([]); return; }
      setErr(''); setTests(data || []);
    });
  useEffect(() => { loadTests(); }, []);
  // 창을 떠나거나 다른 시험으로 옮길 때 아직 안 보낸 줄을 마저 보낸다.
  useEffect(() => {
    const go = () => flushSave();
    window.addEventListener('beforeunload', go);
    window.addEventListener('blur', go);
    return () => { window.removeEventListener('beforeunload', go); window.removeEventListener('blur', go); go(); };
  }, []);

  // 학생이 채점 링크로 넣은 점수는 이 화면 모르게 들어온다 — 그래서 손으로도 다시 읽을 수 있어야 한다.
  const loadScores = (say1) => {
    if (!testId) { setScores({}); return; }
    SB.from('weekly_scores').select('id,klass,student,s_id,score,note,wrong,graded_at,excluded').eq('test_id', testId)
      .then(({ data, error }) => {
        if (error) { setErr(waErrText(error)); setScores({}); return; }
        const m = {};
        // 반 이름이 바뀐 반의 옛 줄도 지금 이름으로 읽는다(waKlassNow). 명단·시험지 목록은 **지금 것**을 본다(klassRef)
        klassRef.current((data || []).map((r) => Object.assign({ test_id: testId }, r)))
          .forEach((r) => { m[r.klass + '|' + r.student] = { k: r.klass, sid: r.s_id, id: r.id, klass0: r.klass0 || null, score: r.score == null ? '' : String(r.score), note: r.note || '', wrong: r.wrong || null, graded_at: r.graded_at || null, excluded: !!r.excluded }; });
        setScores(m);
        if (say1) say1((data || []).length + '명분을 다시 읽었습니다');
      });
  };
  const acaReady = !!(aca && aca.students && aca.students.length && tests);   // 명단이 늦게 오면 그때 한 번 더 읽는다 — 옛 이름 줄을 못 고쳐 읽은 채로 남지 않게
  useEffect(() => { loadScores(); }, [testId, acaReady]);

  const classes = (aca && aca.classes) || [];
  const students = (aca && aca.students) || [];
  const tree = aca ? waTree(students, classes, onlyMine, userName, subject, branch) : [];
  // 초등·중학·고등으로 나눠 보여 준다(섞여 있으면 어느 학교가 어느 급인지 안 보인다)
  const sections = WA_LEVELS
    .map((lv) => ({ level: lv, schools: tree.filter((s) => waSchoolLevel(s.name, s.grades) === lv) }))
    .filter((s) => s.schools.length);
  // 홈에서 반 줄을 눌러 들어오면 왼쪽 트리도 그 반 자리(급 → 학교 → 학년, 수학·중등은 급 → 학년)까지 펼쳐 둔다. 명단이 들어온 뒤 한 번만.
  // 한 반에 여러 학교 학생이 있으면 트리 순서(인원 많은 학교)로 처음 만나는 곳.
  // 학교 층이 없는 칸(수학·중등 — sc.flat)은 그 학년 칸을 열기만 하면 반이 바로 보인다(openGrade 는 쓰이지 않는다).
  const initOpened = useRef(false);
  useEffect(() => {
    if (!init || !init.cid || !aca || initOpened.current) return;
    initOpened.current = true;
    for (const sec of sections) for (const sc of sec.schools) for (const g of sc.grades) {
      if (g.classes.some((c) => c.c_id === init.cid)) { setLevel(sec.level); setOpenSchool(sc.name); setOpenGrade(sc.name + '|' + g.grade); return; }
    }
  }, [aca]);
  // 캡슐로 급을 하나 고른다. 안 골랐거나 고른 급이 비면 첫 급으로 떨어진다.
  const curLevel = (level && sections.filter((x) => x.level === level).length) ? level : (sections[0] || {}).level;
  const shownSchools = (sections.filter((x) => x.level === curLevel)[0] || { schools: [] }).schools;
  // 고른 반들(왼쪽에서 누른 순서가 아니라 반 이름 순으로 세운다)
  const selCls = classes.filter((c) => classIds.indexOf(c.c_id) >= 0)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
  const cls = selCls[0] || null;              // 시험지 등록 창의 기본값 등 '대표 반'이 필요한 자리
  // 고른 반들의 재원 학생. 두 반을 다 듣는 학생은 반마다 한 줄씩 선다 —
  // 성적 줄도 (시험, 반, 학생) 하나당 하나라 그렇게 보는 것이 맞다.
  const roster = [];
  selCls.forEach((c) => {
    students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0)
      .sort((a, b) => waGradeRank(a.grade) - waGradeRank(b.grade) || String(a.name).localeCompare(String(b.name), 'ko'))
      .forEach((s) => roster.push({ stu: s, klass: c.name, cid: c.c_id }));
  });
  const setSubject = (sj) => {
    if (sj === subject) return;
    try { localStorage.setItem('wa_subject', sj); } catch (e) {}
    setSubjectRaw(sj); setClassIds([]); setTestId(null); setWeekSel(null); setLevel(null); setOpenSchool(null); setOpenGrade(null); setQ('');
  };
  const setBranch = (b) => { setBranchRaw(b); setClassIds([]); setTestId(null); setWeekSel(null); setLevel(null); setOpenSchool(null); setOpenGrade(null); setQ(''); };
  // 본인 반 목록에서 고를 때 — 반의 지점·과목으로 화면을 맞춘다(과목이 다른 반을 섞어 고르지 않게 그때는 새로 고른다)
  const pickMine = (c) => {
    const sj = waIsEnglish(c, '수학', waBranchOf(c)) ? '수학' : '영어', br = waBranchOf(c);
    if (sj !== subject || br !== branch) {
      try { localStorage.setItem('wa_subject', sj); } catch (e) {}
      setSubjectRaw(sj); setBranchRaw(br); setClassIds([c.c_id]); setTestId(null); setWeekSel(null);
      return;
    }
    toggleClass(c.c_id);
  };
  const toggleClass = (id) => setClassIds((cur) => {
    const next = cur.indexOf(id) >= 0 ? cur.filter((x) => x !== id) : cur.concat(id);
    setTestId(null); setWeekSel(null);        // 반이 바뀌면 고른 시험·주를 푼다 — 그 반 것이 아닐 수 있다
    return next;
  });
  const test = (tests || []).find((t) => t.id === testId) || null;
  scoresRef.current = scores; testRef.current = test;
  // 한 주에 몇 개든 등록할 수 있다(강사·반이 다르면 같은 주에 여러 시험지가 나온다).
  const weekOpts = waWeekOptions(16);
  const thisWeek = waMonday(waToday());
  // 주 → 그 주에 **이 반들**로 이미 등록된 시험지 수(고를 때 참고만).
  // 전체를 세면 다른 학년 것까지 들어가 뜬금없는 숫자가 된다(사장님 2026-10-25).
  const weekCount = {};
  const editCls = (editTest && editTest.class_ids) || [];
  (tests || []).forEach((t) => {
    if (editTest && editTest.id && editTest.id === t.id) return;   // 고치는 중인 그 시험지는 빼고 센다
    if (editCls.length && !(t.class_ids || []).some((c) => editCls.indexOf(c) >= 0)) return;
    weekCount[t.week_start] = (weekCount[t.week_start] || 0) + 1;
  });
  const clsById = new Map(classes.map((c) => [c.c_id, c]));
  // 성적 줄의 반 이름을 지금 이름으로 고쳐 읽는다(waKlassNow) — 이번 시험(loadScores)과 추이(hist)가 같이 쓴다
  const testById = new Map((tests || []).map((t) => [t.id, t]));
  const stuById = new Map(students.map((s) => [s.s_id, s]));
  const klassNow = (rs) => waKlassNow(rs, (id) => (testById.get(id) || {}).class_ids, (c) => (clsById.get(c) || {}).name, (sid) => (stuById.get(sid) || {}).class_ids);
  klassRef.current = klassNow;
  const hist = klassNow(histRaw);
  // 반을 고르면 **그 반에 배정된 시험지만** 보여 준다 — 반이 늘면 목록이 금세 길어진다.
  const clsTests = (tests || []).filter((t) => !selCls.length
    || selCls.some((c) => (t.class_ids || []).indexOf(c.c_id) >= 0));
  // 수학은 종류(데일리·주간·월간·주간지·모의고사)마다 따로 본다 — 섞어서 평균 내지 않는다
  const shownTests = subject === '수학' ? clsTests.filter((t) => mfTypeOf(t) === mtype) : clsTests;
  // 홈·LUCY 바로가기로 한 시험을 열 때 수학 종류 칩도 그 시험 것으로(안 맞추면 데일리테스트를 열어 놓고 '주간테스트 0' 이 켜져 있었다). 한 번만, PC 에는 안 남긴다
  const initType = useRef(false);
  useEffect(() => { if (!init || !init.testId || !tests || initType.current) return; initType.current = true; const t = tests.find((x) => x.id === init.testId); if (t && subject === '수학') setMtypeRaw(mfTypeOf(t)); }, [tests]);
  const setMtype = (k) => {
    if (k === mtype) return;
    try { localStorage.setItem('wa_mtype', k); } catch (e) {}
    setMtypeRaw(k); setTestId(null); setWeekSel(null);
  };
  // 고른 반 가운데 **이 시험지가 걸린 반**만 점수표에 올린다.
  const testCls = test ? selCls.filter((c) => (test.class_ids || []).indexOf(c.c_id) >= 0) : selCls;
  const offCls = test ? selCls.filter((c) => (test.class_ids || []).indexOf(c.c_id) < 0) : [];
  const onNames = testCls.map((c) => c.name);
  // 첫 수업 전 시험은 그 학생 줄을 아예 안 올린다 — 미응시가 아니다(2026-11-29 사장님). 점수·기록이 있는 줄은 그대로 둔다
  const scoreless = (sc) => !sc || ((sc.score === '' || sc.score == null) && !sc.graded_at && !sc.excluded && !sc.note);
  // 같은 시험지를 예전 반에서 본 학생 — 그 줄을 그대로 쓴다(고치면 그 줄이 고쳐진다. 새 줄을 만들지 않는다)
  const stuNames = (sid) => { const s = stuById.get(sid); return s ? (s.class_ids || []).map((c) => (clsById.get(c) || {}).name).filter(Boolean) : null; };
  const oldOf = {};
  Object.keys(scores).forEach((k) => { const v = scores[k]; if (v.sid == null || v.excluded || !v.k || scoreless(v)) return; const ns = stuNames(v.sid); if (ns && ns.indexOf(v.k) < 0) oldOf[v.sid] = v; });
  const scoreOf = (r) => { const v = scores[r.klass + '|' + r.stu.name]; const o = scoreless(v) ? oldOf[r.stu.s_id] : null; return o ? Object.assign({ oldKlass: o.k }, o) : v; };
  /** 이 줄의 점수가 DB 에 든 반 이름 */
  const kOf = (r) => r.oldKlass || r.klass;
  const rows0 = roster.filter((r) => !test || onNames.indexOf(r.klass) >= 0)
    .filter((r) => !(test && acaBeforeFirst(r.stu, r.cid, acaTestDay(test)) && scoreless(scoreOf(r))))
    .map((r) => Object.assign(
    { student: r.stu.name, s_id: r.stu.s_id, grade: r.stu.grade, school: r.stu.school, klass: r.klass },
    scoreOf(r) || { id: null, score: '', score0: '', note: '', wrong: null, excluded: false }));
  // 머리 칸을 눌러 정렬한다(2026-10-24). 미응시는 어느 쪽으로 정렬하든 **언제나 맨 아래**다 —
  // 0점과 안 본 것은 다른 일이라 섞이면 안 된다.
  const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  const rows = sortKey === 'name' ? rows0 : rows0.slice().sort((a, b) => {
    const x = sortKey === 'wrong' ? (Array.isArray(a.wrong) ? a.wrong.length : null) : num(a.score);
    const y = sortKey === 'wrong' ? (Array.isArray(b.wrong) ? b.wrong.length : null) : num(b.score);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * sortDir;
  });
  rowsRef.current = rows;
  const sortHead = (k) => { if (sortKey === k) setSortDir(-sortDir); else { setSortKey(k); setSortDir(k === 'name' ? 1 : -1); } };
  const sortMark = (k) => (sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
  // 반 평균·응시는 **본 당시의 반**으로 센다 — 예전 반에서 본 줄은 그 반도 같이 골랐을 때만 넣는다
  const ownRows = rows.filter((r) => !r.oldKlass || onNames.indexOf(r.oldKlass) >= 0);
  // 이 반에서 시험을 보고 다른 반으로 옮겼거나 그만둔 학생 — 표에는 없지만 그때 이 반이었으므로 평균에는 넣는다(성적 추이·레포트의 반 평균과 같은 기준)
  const inTable = {}; rows.forEach((r) => { inTable[kOf(r) + '|' + r.student] = 1; });
  const leftRows = !test ? [] : Object.keys(scores).filter((k) => { const v = scores[k]; return v.k && onNames.indexOf(v.k) >= 0 && !v.excluded && !scoreless(v) && !inTable[k]; })
    .map((k) => Object.assign({ klass: scores[k].k, student: k.slice(scores[k].k.length + 1) }, scores[k]));
  const st = waStats(ownRows.concat(leftRows));
  /** 바뀐 줄을 서버에 보낸다. 줄 단위로만 보내므로 남의 줄을 덮어쓰지 않는다. */
  const flushSave = () => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const t = testRef.current;
    const keys = Object.keys(pending.current);
    pending.current = {};
    if (!t || !keys.length) return;
    const byKey = {};
    (rowsRef.current || []).forEach((r) => { byKey[kOf(r) + '|' + r.student] = r; });
    const body = keys.map((key) => {
      const r = byKey[key];
      if (!r) return null;
      const v = scoresRef.current[key] || {};
      const sc = v.score == null ? '' : String(v.score);
      return {
        test_id: t.id, klass: kOf(r), student: r.student, s_id: r.s_id,
        score: sc === '' ? null : Number(sc), note: v.note || null,
        excluded: !!v.excluded, updated_at: new Date().toISOString(),
      };
    }).filter(Boolean).filter((x) => !(x.score === null && !x.note && !x.excluded && !byKey[x.klass + '|' + x.student].id));
    if (!body.length) { setSaveState('saved'); return; }
    setSaveState('saving');
    // 반 이름이 바뀌기 전에 든 줄(klass0)은 **그 줄의 반 이름부터** 지금 이름으로 고친다 — upsert 는 (시험, 반 이름, 학생)으로 줄을 찾아서,
    // 그냥 보내면 새 이름으로 줄이 하나 더 생기고 채점 기록(틀린 문항)이 든 옛 줄이 따로 남는다
    const heal = body.map((x) => byKey[x.klass + '|' + x.student]).filter((r) => r.id && r.klass0 && r.klass0 !== kOf(r));
    Promise.all(heal.map((r) => SB.from('weekly_scores').update({ klass: kOf(r) }).eq('id', r.id)))
      .then((rs) => { const bad = rs.find((r) => r && r.error); if (bad) throw bad.error; return SB.from('weekly_scores').upsert(body, { onConflict: 'test_id,klass,student' }); })
      .then(({ error }) => {
        if (error) { setSaveState(waErrText(error)); return; }
        savedAt.current = waWhen(new Date().toISOString());
        setSaveState('saved');
        loadScores();                 // id 와 서버가 채운 값을 받아 온다
      }, (e) => setSaveState(waErrText(e)));
  };

  const setScore = (klass, name, k, v) => {
    const key = klass + '|' + name;
    setScores((m) => Object.assign({}, m, { [key]: Object.assign({ id: null, score: '', note: '', wrong: null, excluded: false }, m[key], { [k]: v }) }));
    // 저장 버튼 없이 **바뀔 때마다 바로 저장**한다(사장님 2026-10-25).
    // 글자는 치는 중에 매번 보내지 않게 잠깐 모아서 보낸다.
    pending.current[key] = true;
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushSave, 600);
  };
  /** 이 시험지 대상에서 빼고 넣는다. 뺀 학생은 평균·응시에서 빠지고 채점 링크에도 그 시험지가 안 뜬다. */
  const toggleExcl = (r) => setScore(kOf(r), r.student, 'excluded', !r.excluded);

  // 제출한 시험을 **이어서 풀게** 다시 연다(2026-12-14 사장님 — "끝까지 안 풀고 제출한 애들 … 이어서 채점할 수 있도록, 초기화가 아니라" · "선생님이 열기").
  // 서버(grade_reopen — supabase/migrations/20261214075701_grade_reopen.sql)가 고른 답을 중간 저장에 도로 넣고 제출 표시만 지운다.
  // 점수·틀린 문항은 그대로 두고, 학생이 다시 제출하면 새 결과로 덮인다. 그동안 줄은 '이어서 푸는 중'(waReopened)으로 뜬다.
  const reopen = (r) => {
    if (!test || !r.s_id || !r.graded_at) return;
    // 안 고른 문항 수 — 틀린 문항 기록에서 '내 답' 이 빈 것. 전에 고른 답은 다시 열어도 못 바꾼다(서버가 잠근다 — grade_submit).
    const blank = (Array.isArray(r.wrong) ? r.wrong : []).filter((w) => !w.mine).length;
    if (!window.confirm(r.student + ' 학생이 이 시험을 이어서 풀 수 있게 엽니다.\n\n'
      + (blank ? '· 안 고른 문항 ' + blank + '개만 새로 고를 수 있습니다\n' : '· 안 고른 문항이 없습니다 — 열어도 바꿀 수 있는 답이 없습니다\n')
      + '· 전에 고른 답은 그대로 남고, 학생이 바꿀 수 없습니다\n· 다시 제출하면 점수와 틀린 문항이 새로 매겨집니다\n· 그때까지 지금 점수는 그대로 둡니다\n· 다시 제출할 때까지 학생은 결과·해설지를 못 봅니다')) return;
    flushSave();
    SB.rpc('grade_reopen', { p_test: test.id, p_s_id: r.s_id }).then(({ data, error }) => {
      if (error) {
        const m = String(error.message || '') + ' ' + String(error.code || '');
        setErr(/PGRST202|schema cache|grade_reopen|404/i.test(m) && !/권한|기록/.test(m) ? '이어서 풀게 하기는 서버 함수가 있어야 합니다 — supabase/migrations/20261214075701_grade_reopen.sql 을 SQL Editor 에서 한 번 실행해 주세요.' : waErrText(error));
        return;
      }
      loadScores();
      say(r.student + ' — 이어서 풀 수 있게 열었습니다' + (data && data.total ? ' (고른 답 ' + data.kept + '/' + data.total + ')' : ''));
    });
  };

  // ── 화면 세 갈래(2026-10-24 사장님) ──────────────────────────────
  // 선생님이 하는 일이 '입력'에서 '보고 판단하기'로 바뀌었다(학생이 링크로 채점한다).
  // 그래서 반 하나를 대시보드로 세우고 탭 셋으로 가른다:
  //   이번 시험 · 성적 추이(주차별) · 유형 분석(무엇을 더 가르칠지)
  // 추이·유형은 이번 시험 하나로는 못 만든다 — 그 반에 걸린 **시험지 전부**의 성적을 따로 읽는다(hist).
  const shownIds = shownTests.map((t) => t.id);
  const histKey = shownIds.slice().sort().join(',');
  useEffect(() => {
    if (!shownIds.length) { setHist([]); return; }
    SB.from('weekly_scores').select('test_id,klass,student,s_id,score,wrong,graded_at,excluded')
      .in('test_id', shownIds)
      .then(({ data, error }) => { if (error) { setErr(waErrText(error)); setHist([]); return; } setHist(data || []); });
  }, [histKey]);

  // 반을 옮긴 학생이 예전 반에서 본 점수 — 이 반 명단의 학생 번호로 한 번 더 읽는다(새 반에 안 걸린 시험도 있다)
  const [mvRaw, setMvRaw] = useState([]);
  const mvKey = roster.map((r) => r.stu.s_id).filter((v, i, a) => a.indexOf(v) === i).sort().join(',');
  useEffect(() => {
    if (!mvKey) { setMvRaw([]); return; }
    let on = true; const ids = mvKey.split(',').map(Number), jobs = [];
    for (let i = 0; i < ids.length; i += 60) jobs.push(SB.from('weekly_scores').select('test_id,klass,student,s_id,score,wrong,graded_at,excluded').in('s_id', ids.slice(i, i + 60)));
    Promise.all(jobs).then((rs) => { if (on && !rs.some((r) => r.error)) setMvRaw(rs.reduce((a, r) => a.concat(r.data || []), [])); }, () => {});
    return () => { on = false; };
  }, [mvKey, histKey]);
  const movedBy = waMoved(klassNow(mvRaw), stuNames, (tid) => { const t = testById.get(tid);
    return !!t && (t.class_ids || []).some((c) => ((clsById.get(c) || {}).subjects || []).indexOf(subject) >= 0) && (subject !== '수학' || mfTypeOf(t) === mtype); });
  const movedAt = (sid, tid) => (movedBy[sid] || {})[tid] || null;

  // 주차 칩 — 오래된 것부터. 한 주에 여러 시험지가 있으면 각각 칩이 된다.
  // 같은 주 안에서는 시험 날짜 순(수학 데일리는 한 주에 여럿이다)
  const byWeek = (a, b) => String(a.week_start).localeCompare(String(b.week_start)) || String(a.day || '').localeCompare(String(b.day || ''));
  const weekTests = shownTests.slice().sort(byWeek);
  // 성적 추이의 열 — 이 반 시험 + 옮겨 온 학생이 예전 반에서만 본 시험(머리글에 '예전 반')
  const extraIds = {};
  roster.filter((r) => !test || onNames.indexOf(r.klass) >= 0).forEach((r) => Object.keys(movedBy[r.stu.s_id] || {}).forEach((id) => { if (shownIds.indexOf(id) < 0) extraIds[id] = 1; }));
  const trendTests = weekTests.concat(Object.keys(extraIds).map((id) => testById.get(id)).filter(Boolean)).sort(byWeek);
  // 주차 칩은 **주 하나에 칩 하나**다 — 예전엔 시험지마다 칩이라 한 주에 둘이면 '10월 4주' 가 두 번 떴다.
  const weeks = weekTests.map((t) => t.week_start).filter((w, i, a) => a.indexOf(w) === i);
  // 다른 곳(등록 직후 등)에서 시험지가 골라지면 그 주도 따라 고른다
  const curWeek = (testId && (weekTests.find((t) => t.id === testId) || {}).week_start) || weekSel;
  const inWeek = curWeek ? weekTests.filter((t) => t.week_start === curWeek) : [];
  /** 고른 시험지에 안 걸린 반이 같은 주에 따로 본 시험지(없으면 undefined) */
  const otherOf = (c) => inWeek.find((t) => t.id !== testId && (t.class_ids || []).indexOf(c.c_id) >= 0);
  const pickWeek = (w) => {
    if (w === curWeek) { setWeekSel(null); setTestId(null); return; }
    const ts = weekTests.filter((t) => t.week_start === w);
    setWeekSel(w);
    setTestId(ts.length === 1 ? ts[0].id : null);   // 하나뿐이면 바로 연다
  };
  /** 같은 주의 시험지끼리 가를 이름. 자동 제목이면 다 같아서 범위·교사·반으로 가른다. */
  const testLabel = (t) => {
    if (subject === '수학' && mfDateMode(mfTypeOf(t)) !== 'week') return mfShortLabel(t) + (t.range_text ? ' · ' + t.range_text : '');
    if (t.title && t.title !== waWeekTitle(t.week_start)) return t.title;
    if (t.range_text) return t.range_text;
    const cn = (t.class_ids || []).map((id) => (clsById.get(id) || {}).name).filter(Boolean);
    return (t.teacher ? t.teacher + 'T' : '') + (cn.length ? (t.teacher ? ' · ' : '') + cn.join(', ') : '') || '시험지';
  };
  const curIdx = weekTests.findIndex((t) => t.id === testId);
  const prevTest = curIdx > 0 ? weekTests[curIdx - 1] : null;
  /** 그 시험의 (고른 반) 평균. 없으면 null. */
  const avgOf = (tid) => {
    const ns = hist.filter((h) => h.test_id === tid && !h.excluded && selCls.some((c) => c.name === h.klass))
      .map((h) => (h.score == null ? null : Number(h.score))).filter((n) => n != null && !isNaN(n));
    return ns.length ? waMean(ns) : null;
  };
  const prevAvg = prevTest ? avgOf(prevTest.id) : null;
  const missNames = ownRows.filter((r) => !r.excluded && (r.score === '' || r.score == null)).map((r) => r.student);

  // 성적 추이 — 학생 × 주차
  const histAt = {};   // 'test|반|학생' → 점수
  hist.forEach((h) => { if (!h.excluded) histAt[h.test_id + '|' + h.klass + '|' + h.student] = h.score == null ? null : Number(h.score); });
  const trendRows = roster.filter((r) => !test || onNames.indexOf(r.klass) >= 0).map((r) => {
    const mv = [];   // 그 칸이 예전 반에서 본 점수면 그 반 이름
    const vs = trendTests.map((t, j) => {
      const v = histAt[t.id + '|' + r.klass + '|' + r.stu.name];
      if (v != null && !isNaN(v)) return v;
      const o = movedAt(r.stu.s_id, t.id);
      if (!o || o.score == null || isNaN(Number(o.score))) return null;
      mv[j] = o.klass; return Number(o.score);
    });
    // 첫 수업 전 시험 칸은 '—'(미응시)가 아니라 빈칸이다
    const na = trendTests.map((t, j) => vs[j] == null && (!!extraIds[t.id] || acaBeforeFirst(r.stu, r.cid, acaTestDay(t))));
    const ok = vs.filter((v) => v != null);
    return { klass: r.klass, student: r.stu.name, s_id: r.stu.s_id, vs: vs, na: na, mv: mv, avg: ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 10) / 10 : null };
  });
  // 주차 머리글을 누르면 **그 주 성적순**(2026-11-09 사장님 — "9월4주를 클릭하면 해당 주 성적순, 10월1주를 클릭하면
  // 9월4주는 상관없어지고 10월1주 성적순"). 한 주만 기준이다. 다시 누르면 낮은 점수부터, 또 누르면 명단 순서로.
  // 반이 여럿이면 **반 안에서** 정렬한다 — 표가 반별 머리줄로 나뉘어 있어 섞으면 머리줄이 틀린다. 미응시(빈칸)는 맨 뒤.
  const trendSorted = (() => {
    if (!trendSort) return trendRows;
    const key = (r) => (trendSort.col === 'avg' ? r.avg : r.vs[trendSort.col]);
    const kOrder = []; trendRows.forEach((r) => { if (kOrder.indexOf(r.klass) < 0) kOrder.push(r.klass); });
    return trendRows.map((r, i) => ({ r: r, i: i })).sort((a, b) => {
      const ka = kOrder.indexOf(a.r.klass), kb = kOrder.indexOf(b.r.klass);
      if (ka !== kb) return ka - kb;
      const va = key(a.r), vb = key(b.r);
      if (va == null && vb == null) return a.i - b.i;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (trendSort.dir === 'asc' ? va - vb : vb - va) || a.i - b.i;
    }).map((x) => x.r);
  })();
  const trendTh = (label, col, key) => {
    const on = !!trendSort && trendSort.col === col;
    const next = on ? (trendSort.dir === 'desc' ? { col: col, dir: 'asc' } : null) : { col: col, dir: 'desc' };
    return (
      <th key={key} onClick={() => setTrendSort(next)} title={on ? (trendSort.dir === 'desc' ? '한 번 더 누르면 낮은 점수부터' : '한 번 더 누르면 명단 순서로') : '누르면 이 주 성적순으로 정렬합니다'}
        style={{ padding: '10px 12px', fontWeight: on ? 500 : 400, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none', color: on ? K.text : undefined, transition: K.ease }}>
        {label}{on ? (trendSort.dir === 'desc' ? ' ▼' : ' ▲') : ''}
      </th>
    );
  };
  const weekAvg = trendTests.map((t) => avgOf(t.id));   // 본 당시의 반으로 센다(hist 의 반 이름) — 옮겨 온 학생의 예전 점수는 안 들어간다
  const weekTook = trendTests.map((t) => hist.filter((h) => h.test_id === t.id && !h.excluded && selCls.some((c) => c.name === h.klass) && h.score != null).length);

  // 유형 분석 — 틀린 문항의 유형을 모은다(채점 링크로 들어온 줄만 유형을 갖는다)
  const typeCount = {}; let wrongTotal = 0;
  const byStudentType = {};   // '학생|유형' → 횟수
  hist.forEach((h) => {
    if (h.excluded || !selCls.some((c) => c.name === h.klass)) return;
    (Array.isArray(h.wrong) ? h.wrong : []).forEach((w) => {
      const k = w.type || '기타';
      typeCount[k] = (typeCount[k] || 0) + 1; wrongTotal++;
      const sk = h.student + '|' + k;
      byStudentType[sk] = (byStudentType[sk] || 0) + 1;
    });
  });
  const itemTotal = hist.filter((h) => selCls.some((c) => c.name === h.klass) && h.graded_at)
    .reduce((a, h) => a + (weekTests.find((t) => t.id === h.test_id) || {}).item_count || 0, 0);
  const typeRows = Object.keys(typeCount).map((k) => ({ type: k, n: typeCount[k] }))
    .sort((a, b) => b.n - a.n);
  const topType = typeRows.length ? typeRows[0].type : '';
  const topTypeStudents = Object.keys(byStudentType).filter((k) => k.split('|')[1] === topType)
    .map((k) => ({ student: k.split('|')[0], n: byStudentType[k] }))
    .sort((a, b) => b.n - a.n).slice(0, 6);
  // 떨어지고 있는 학생 — 처음 본 시험과 마지막 시험의 차이
  const dropping = trendRows.map((r) => {
    const ok = r.vs.map((v, i) => ({ v: v, i: i })).filter((x) => x.v != null);
    if (ok.length < 2) return null;
    return { student: r.student, d: Math.round((ok[ok.length - 1].v - ok[0].v) * 10) / 10 };
  }).filter((x) => x && x.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);

  // 이번 시험에서 많이 틀린 문항 — 고른 반의 점수표 줄 가운데 **채점 링크로 채점한 학생**만 센다
  // (선생님이 점수만 적은 줄은 어느 문항을 틀렸는지 모른다). 대상에서 뺀 학생은 안 센다.
  const gradedRows = ownRows.filter((r) => !r.excluded && r.graded_at && Array.isArray(r.wrong));
  const missBy = {};
  gradedRows.forEach((r) => r.wrong.forEach((w) => {
    const k = Number(w.no);
    if (!missBy[k]) missBy[k] = { no: k, type: w.type || '', n: 0, who: [] };
    missBy[k].n++; missBy[k].who.push(r.student);
  }));
  const missRows = Object.keys(missBy).map((k) => missBy[k]).sort((a, b) => b.n - a.n || a.no - b.no);

  // 주를 바꾸면 제목도 따라간다 — 선생님이 직접 고친 제목은 그대로 둔다.
  const setWeek = (w) => setEditTest((f) => Object.assign({}, f, {
    week_start: w,
    weekPicked: true,          // 직접 고른 주차는 파일을 올려도 지킨다
    title: autoTitle(f) ? (f.form ? mfAutoTitle(f.form, f.day, w) : waWeekTitle(w)) : f.title,
  }));

  // 데이테스트 — 날짜를 고르면 그 날이 든 주(월요일)에 걸리고 제목이 'M월 D일 데이테스트' 로 따라간다. 직접 고친 제목은 그대로 둔다.
  const autoTitle = (f) => !f.title || f.title === waWeekTitle(f.week_start) || f.title === waDayTitle(f.day)
    || MF_FORMS.some((m) => f.title === mfAutoTitle(m.key, f.day, f.week_start));
  const setDay = (d) => { if (!waParse(d)) return; setEditTest((f) => Object.assign({}, f, { day: d, week_start: waMonday(d), weekPicked: true, title: autoTitle(f) ? (f.form ? mfAutoTitle(f.form, d, waMonday(d)) : waDayTitle(d)) : f.title })); };
  // 수학 종류(= 양식 = 성적 분류). 데일리·모의고사·월간은 날짜를, 주간테스트·주간지는 주를 고른다
  const setForm = (key) => setEditTest((f) => {
    const mode = mfDateMode(key), auto = autoTitle(f);
    const g = Object.assign({}, f, { form: key, kind: mode === 'week' ? 'week' : 'day' });
    if (mode !== 'week') { const day = f.day && waParse(f.day) ? f.day : waToday(); Object.assign(g, { day, week_start: waMonday(day), weekPicked: true }); }
    g.title = auto ? mfAutoTitle(key, g.day, g.week_start) : f.title;
    return g;
  });
  const setKind = (k) => setEditTest((f) => {
    if ((f.kind || 'week') === k) return f;
    const day = f.day && waParse(f.day) ? f.day : waToday();
    return k === 'day' ? Object.assign({}, f, { kind: 'day', day, week_start: waMonday(day), weekPicked: true, title: autoTitle(f) ? waDayTitle(day) : f.title })
      : Object.assign({}, f, { kind: 'week', title: autoTitle(f) ? waWeekTitle(f.week_start) : f.title });
  });

  /** 시험지의 payload(문항 전체). 문항 팝업이 번호를 누를 때마다 쓰므로 시험지마다 한 번만 읽는다. */
  const loadPayload = (tid) => {
    if (plCache.current[tid]) return Promise.resolve(plCache.current[tid]);
    return SB.from('weekly_tests').select('payload').eq('id', tid).single().then(({ data, error }) => {
      if (error) throw new Error(waErrText(error));
      plCache.current[tid] = (data && data.payload) || null;
      return plCache.current[tid];
    });
  };
  /** 여러 시험지의 payload 를 한 번에(캐시에 없는 것만 호출 한 번). 순서는 tids 그대로. */
  const loadPayloads = (tids) => wtLoadPayloadsBatch(tids, plCache.current, (ids) => SB.from('weekly_tests').select('id,payload').in('id', ids));
  /** 문항 하나를 평가원 양식 그대로 팝업에 띄운다(2026-10-29 사장님 — 틀린 문항 번호를 누르면 바로 그 문항).
   *  문항 하나만 hwpxToItems 에 넘기면 묶음([20~21])의 둘째 문항이라도 **그 문항이 머리가 되어** 지시문·지문이 같이 붙는다 —
   *  시험지에서는 첫 문항에만 붙지만, 혼자 띄울 때는 지문이 없으면 읽을 수 없다. */
  const openItem = (no, extra) => {
    if (!test) return;
    if (test.source === 'pdf') return say(no + '번 — PDF 시험지는 문항을 따로 띄울 수 없습니다. 시험지 보기로 PDF 를 여세요.');
    loadPayload(test.id).then((pl) => {
      const src = ((pl && pl.items) || []).find((x) => Number(x.no) === Number(no));
      if (!src) return say(no + '번 문항을 시험지에서 찾지 못했습니다');
      const it = hwpxToItems({ items: [src] })[0];
      setItemPop(Object.assign({ no: Number(no), it: it, answer: src.answer, type: src.aiType || hxTypeLabel(src.prompt) || '' }, extra || {}));
    }).catch((e) => setErr(e.message));
  };

  /** 보관된 시험지(payload)를 평가원 양식으로 펼친다. payload 가 없으면 알려 준다. */
  // auto = '시험지 다운로드' — 양식을 그려 두고 곧바로 PDF 로 저장한 뒤 원래 화면으로 돌아온다(사장님 2026-10-26:
  // 시험지 보기 → 다운로드 두 번 누르는 게 번거롭다). ansOnly = '답지 다운로드' — 정답지(정답 표 + 해설)만 저장한다.
  const openPreview = (auto, ansOnly) => {
    if (!test) return;
    // 시험지 파일 이름 끝과 표지 `반` 칸에 넣을 반 이름(2026-12-07 사장님) — 왼쪽에서 고른 반 중 이 시험지가 걸린 반, 없으면 시험지에 걸린 반 전부.
    // **반이 여럿이면 반마다 따로 저장한다** — 파일마다 그 반 이름 하나(같은 날 사장님 — "여러반이면 각 반 파일에 각 반명"). 첫 반으로 그리고 나머지는 queue 로 이어 간다
    const klassList = (testCls.length ? testCls.slice() : (test.class_ids || []).map((id) => clsById.get(id)).filter(Boolean)).sort(waClassCmp).map((c) => c.name);
    const baseName = test.title || '시험지';
    const nameFor = (k) => baseName + (k ? ' (' + k + ')' : '');
    const klass = klassList[0] || '';
    const fileName = nameFor(klass);
    const queue = klassList.slice(1);
    setBusy(true);
    SB.from('weekly_tests').select('payload').eq('id', test.id).single().then(({ data, error }) => {
      setBusy(false);
      if (error) return setErr(waErrText(error));
      const pl = data && data.payload;
      // PDF 시험지(수학): 문항 글이 없으니 양식으로 못 그린다 — 저장해 둔 PDF 를 그대로 연다(새 창 → 데스크톱은 기본 브라우저).
      if (pl && pl.source === 'pdf') {
        if (ansOnly && pl.crop && pl.path && (pl.items || []).some((x) => Array.isArray(x.ex))) {
          setBusy(true);
          return SB.storage.from('weekly').download(pl.path).then(({ data: blob, error: e2 }) => {
            if (e2 || !blob) throw new Error(waErrText(e2 || {}));
            return blob.arrayBuffer();
          }).then((buf) => mcRenderItems(buf, pl.items, WT_G.COLW, pl.gap)).then((its) => {
            setBusy(false);
            setPreview({ title: test.title + ' 답지', answersOnly: true, teacher: test.teacher || '', range: test.range_text || '', subject: '수학',
              dateTitle: test.title || waWeekTitle(test.week_start), ansLabel: pl.kind === 'day' ? '데이테스트 정답 및 해설' : null, items: its, auto: auto === true });
          }).catch((e) => { setBusy(false); setErr('답지를 만들지 못했습니다 — ' + String((e && e.message) || e)); });
        }
        if (ansOnly) {
          const its = (pl.items || []).map((x) => ({ id: 'pdf' + x.no, status: 'done', type: '', typeLabel: '', stem: '', given: '', passage: '', choices: [], answer: x.answer || 0, explanation: '', rev: 0 }));
          return setPreview({ title: test.title + ' 답지', answersOnly: true, teacher: test.teacher || '', range: test.range_text || '', dateTitle: test.title || waWeekTitle(test.week_start), ansLabel: pl.kind === 'day' ? '데이테스트 정답 및 해설' : null, items: its, auto: auto === true });
        }
        // 김정석 선생님 '클리닉 테스트' 앱에서 옮겨 온 시험(2026-11-29) — 점수·정답만 옮겼고 시험지 그림은 없다(사장님 결정)
        if (!pl.path && pl.from === 'clinic-test') return say('김정석 선생님 앱에서 옮겨 온 시험이라 시험지가 없습니다 — 답지 다운로드(정답표)만 됩니다');
        if (!pl.path) return say('이 시험지의 PDF 가 없습니다 — 시험지 고치기에서 PDF 를 다시 올려 주세요');
        // 문항을 자른 시험지(31-mathcrop.js): 저장해 둔 PDF 를 내려받아 상자대로 잘라 우리 양식(표지·백지·2단)에 문항 그림으로 넣는다
        if (pl.crop && (pl.items || []).some((x) => Array.isArray(x.box))) {
          setBusy(true);
          const day = pl.kind === 'day';
          return SB.storage.from('weekly').download(pl.path).then(({ data: blob, error: e2 }) => {
            if (e2 || !blob) throw new Error(waErrText(e2 || {}));
            return blob.arrayBuffer();
          }).then((buf) => {
            const fm = mfFormOf(pl);
            // 데일리·주간·월간테스트·주간지(37-mathforms.js) — 그 양식의 문항 칸 폭으로 자르고 원본 번호는 뗀다(양식이 큰 번호를 따로 찍는다)
            if (fm.fam !== 'mock') return mcRenderItems(buf, pl.items, fm.fam === 'test' ? MF_TEST_COLW : MF_PR_COLW, 0, { dropNum: true }).then((its) => {
              setBusy(false);
              setPreview({ title: test.title, fileName, baseName, queue, items: its, auto: auto === true, mform: fm.key,
                mmeta: { course: pl.course || '', range: test.range_text || '', target: pl.target || '', madeBy: pl.madeBy || '', minutes: pl.minutes || '',
                  date: mfShortDate(day ? (pl.day || test.week_start) : test.week_start) } });
              return null;
            });
            return mcRenderItems(buf, pl.items, WT_G.COLW, pl.gap);
          }).then((its) => {
            if (!its) return;
            setBusy(false);
            setPreview({ title: test.title, fileName, baseName, queue, klass, teacher: test.teacher || '', range: test.range_text || '', subject: '수학',
              dateTitle: test.title || waWeekTitle(test.week_start),
              info: day ? ['SL PRIME 데이테스트 시험지입니다', '시험 범위는 〔 ' + (test.range_text || '    ') + ' 〕 입니다'] : null,
              items: its, auto: auto === true });
          }).catch((e) => { setBusy(false); setErr('시험지를 만들지 못했습니다 — ' + String((e && e.message) || e)); });
        }
        // 원본 양식의 '시험지 다운로드' — 올린 PDF 의 문제 쪽만(뒤 답지 빼고) 그대로 파일로 저장한다(2026-11-29 사장님). '시험지 보기' 는 원본 통째로 새 창
        if (auto === true) {
          setBusy(true);
          return SB.storage.from('weekly').download(pl.path).then(({ data: blob, error: e2 }) => {
            if (e2 || !blob) throw new Error(waErrText(e2 || {}));
            return blob.arrayBuffer();
          }).then((buf) => mcPdfFirstPages(buf, pl.qpages || 0))
            .then(async (r) => {
              let saved = 0;
              for (const k of (klassList.length ? klassList : [''])) {
                const sv = await mcSavePdfFile(r.bytes, nameFor(k).replace(/[\\/:*?"<>|]/g, ' ').trim() + '.pdf');
                if (!(sv && sv.canceled)) saved++;
              }
              setBusy(false);
              if (!saved) return;
              say((saved > 1 ? saved + '개 반 파일로 · ' : '') + (r.pages < r.total ? '원본 ' + r.total + '쪽 중 문제 ' + r.pages + '쪽을 저장했습니다' : '원본 PDF ' + r.total + '쪽을 저장했습니다'));
            })
            .catch((e) => { setBusy(false); setErr('시험지를 저장하지 못했습니다 — ' + String((e && e.message) || e)); });
        }
        return SB.storage.from('weekly').createSignedUrl(pl.path, 600).then(({ data: s, error: e2 }) => {
          if (e2 || !s) return setErr('PDF 를 열지 못했습니다 — ' + waErrText(e2 || {}));
          window.open(s.signedUrl, '_blank');
        });
      }
      if (!pl || !pl.items || !pl.items.length) return say('이 시험지에는 문항이 없습니다 — .hwpx 를 올려 다시 저장하세요');
      if (ansOnly && !pl.items.some((x) => x.answer)) return say('이 시험지에는 정답이 없습니다 — 답지를 올려 다시 저장하세요');
      // 시험지 관리(29-exammaker.js)에서 등록한 시험지는 시험지 모양을 payload.sheet 에 그대로 싣고 온다 — 그것으로 그린다(학교 양식이면 학교 양식으로, 배점·묶음 머리도 그대로).
      // 2026-11-19 에 한 번 등록했다가 '시험지 보기'가 평가원 양식으로 떠서("실제 시험지 모양으로 떠야지") 지운 일이 있다. 답지는 평소처럼 payload.items 로 그린다
      // 이 시험지들은 주간테스트가 아니라 (미니)파이널테스트다 — 표지·첫 쪽 안내·정답지 머리에 '주간테스트'가 찍히면 안 된다(2026-11-20 사장님 —
      // "주간테스트라는 이름이 찍히면 안돼", "미니파이널테스트 or 파이널테스트야"). 그 자리에는 등록할 때 정한 시험 이름(test.title)을 쓴다
      const ex = pl.sheet && Array.isArray(pl.sheet.items) && pl.sheet.items.length ? pl.sheet : null;
      const sh = ansOnly ? null : ex;
      setPreview({
        title: ansOnly ? test.title + ' 답지' : test.title,
        fileName: ansOnly ? null : fileName,
        baseName, queue: ansOnly ? [] : queue,
        klass: ansOnly ? '' : klass,
        answersOnly: ansOnly === true,
        teacher: test.teacher || (pl.head && pl.head.teacher) || '',
        range: test.range_text || '',
        dateTitle: test.title || waWeekTitle(test.week_start),
        info: ex ? [test.title + ' 시험지입니다'] : null,
        ansLabel: ex ? test.title + ' 정답 및 해설' : null,
        ansPlain: !!ex,
        items: sh ? sh.items : hwpxToItems(pl),
        school: sh && sh.form ? { form: sh.form, cfg: sh.cfg || {} } : null,
        auto: auto === true,
      });
    });
  };

  // ── 오답 시험지(2026-11-09 사장님 — "선생님이 직접 시험 주차를(중복 가능) 설정해서 학생이 틀렸던 문항들만 뽑을 수 있도록"
  //    + 같은 날 "틀린 문항 시험지 일괄 생성도 가능하게") ──
  // 채점 링크의 '틀린 것 다시 풀어보기'는 학생이 시험 하나씩만 뽑는다. 이쪽은 선생님이 **학생을 여럿**(반 전체까지),
  // **주차를 여럿** 고르고 **유형**으로 거른 뒤, 학생마다 틀린 문항만 모은 시험지를 **PDF 한 파일**에 이어 붙인다
  // (학생마다 표지부터 다시 시작 — 한 번 인쇄해서 나눠 주면 된다). 틀린 문항은 weekly_scores.wrong 에서 온다 —
  // 채점 링크로 채점한 줄만 갖고 있다(선생님이 점수만 적은 줄은 어느 문항을 틀렸는지 모른다).
  /** 그 학생의 (시험지 id → 틀린 문항 배열). 대상에서 뺀 줄·점수만 적힌 줄은 없다. */
  const wrongByTest = (klass, student, sid) => {
    const m = {};
    // 수학 PDF 시험지는 문항을 잘라 둔 것(payload.crop)만 — 'PDF 그대로' 등록한 시험지는 잘린 문항이 없어 모을 수 없다
    const pdfIds = trendTests.filter((t) => t.source === 'pdf' && !t.crop).map((t) => t.id);
    hist.forEach((h) => { if (h.klass === klass && h.student === student && !h.excluded && Array.isArray(h.wrong) && h.wrong.length && pdfIds.indexOf(h.test_id) < 0) m[h.test_id] = h.wrong; });
    Object.keys(movedBy[sid] || {}).forEach((id) => { const o = movedBy[sid][id]; if (!m[id] && Array.isArray(o.wrong) && o.wrong.length && pdfIds.indexOf(id) < 0) m[id] = o.wrong; });   // 예전 반에서 틀린 것
    return m;
  };
  const rkey = (c) => c.klass + '|' + c.student;
  /** 오답 시험지를 만들 수 있는 학생 — 고른 반 명단 가운데 채점 기록이 있는 학생(명단 순서) */
  const retestCands = () => roster.map((r) => ({ klass: r.klass, student: r.stu.name, sid: r.stu.s_id, by: wrongByTest(r.klass, r.stu.name, r.stu.s_id) }))
    .filter((c) => Object.keys(c.by).length);
  /** 창을 연다 — (klass, student) 를 주면 그 학생만, 안 주면 기록 있는 학생 전부 */
  const openRetest = (klass, student) => {
    const cands = retestCands();
    const who = klass ? cands.filter((c) => c.klass === klass && c.student === student) : cands;
    setRetest({
      students: who.map(rkey),
      tests: trendTests.filter((t) => who.some((c) => c.by[t.id])).map((t) => t.id),
      types: null, withAnswers: true,   // 정답지는 기본으로 붙인다(2026-11-18 사장님) — 오답 시험지는 채점 링크가 없어 종이로 채점한다
    });
  };
  /** 창에서 고른 학생·주차·유형 → [{ klass, student, picks: [{ t, wrong }] }] — 문항이 하나도 없는 학생은 뺀다 */
  const retestPlan = (rt) => retestCands().filter((c) => rt.students.indexOf(rkey(c)) >= 0).map((c) => ({
    klass: c.klass, student: c.student,
    picks: trendTests.filter((t) => rt.tests.indexOf(t.id) >= 0 && c.by[t.id]).map((t) => ({
      t: t, wrong: c.by[t.id].filter((w) => !rt.types || rt.types.indexOf(w.type || '기타') >= 0),
    })).filter((p) => p.wrong.length),
  })).filter((s) => s.picks.length);
  /** 시험지 이름표 — 주간테스트는 '10월 4주', 수학 데일리·월간 양식은 그 양식의 짧은 이름 */
  const rtWeek = (t) => subject === '수학' && mfDateMode(mfTypeOf(t)) !== 'week' ? mfShortLabel(t) : waWeekName(t.week_start);
  /** 한 학생의 틀린 문항을 양식 문항으로 조립한다. plOf = 시험지 id → payload · cropOf = 시험지 id → (번호 → 잘라 온 문항 그림) — 수학 PDF 시험지 */
  const assembleWrong = (picks, plOf, cropOf) => {
    const out = [];
    picks.forEach((p) => {
      const nos = p.wrong.map((w) => Number(w.no));
      const wk = rtWeek(p.t);
      // 수학 PDF 시험지(2026-12-02 사장님 — "수학 시험관리에서도 영어처럼 오답 시험지"): 잘라 온 문항 그림을 넣는다. 원본 번호는 그림에서 떼어 냈고(dropNum)
      // 시트가 1번부터 다시 매긴다 — 여러 주를 섞어도 번호가 겹치지 않게. 어느 시험 몇 번인지는 영어처럼 출처 꼬리('10월 4주 3번')로 남긴다.
      if (cropOf && cropOf[p.t.id]) {
        nos.slice().sort((a, b) => a - b).forEach((no) => {
          const c = cropOf[p.t.id][no];
          if (c) out.push(Object.assign({}, c, { cropNum: true, source: wk + ' ' + no + '번' }));
        });
        return;
      }
      // 원래 시험지의 그 문항들을 번호 순으로 베껴 온다(캐시의 payload 는 건드리지 않는다)
      const its = (((plOf[p.t.id] || {}).items) || []).filter((x) => nos.indexOf(Number(x.no)) >= 0).map((x) => Object.assign({}, x));
      // 묶음 손질 — 남은 문항들에 **새 번호**로 [a-b] 를 단다(하나면 [a]). 채점 링크의 assemble 은 하나 남으면 단독 문항으로 돌리는데, 여기서는 지문이 발문 위에 오도록 공유로 둔다.
      // 번호는 시트가 1부터 다시 매기므로(WeeklyTestSheets 는 순서로 센다) 출처 꼬리에 '10월 4주 3번'을 달아 어느 시험 몇 번인지 남긴다.
      const key = (x) => x.source + '|' + ((x.passage || [])[0] || '');
      let i = 0;
      while (i < its.length) {
        const x = its[i];
        if (!x.shared) { x.source = wk + ' ' + x.no + '번' + (x.source ? ' · ' + x.source : ''); i++; continue; }
        let j = i + 1;
        while (j < its.length && its[j].shared && key(its[j]) === key(x)) j++;
        const run = its.slice(i, j);
        const tag = wk + ' ' + run.map((r) => r.no).join('·') + '번' + (x.source ? ' · ' + x.source : '');
        // 하나만 남아도 공유로 둔다 — 발문이 '윗글의 …' 라 지문이 발문 **위**에 와야 읽힌다. 묶음 표기만 [a] 로.
        const a = out.length + i + 1, b = out.length + j;
        run.forEach((r) => { r.gLabel = run.length === 1 ? '[' + a + ']' : '[' + a + '-' + b + ']'; r.source = tag; });
        i = j;
      }
      // 시험지마다 따로 조립한다 — 다른 주에 같은 지문이 다시 나오면 하나로 묶여 버린다(hwpxToItems 가 출처+첫 줄로 묶는다)
      hwpxToItems({ items: its }).forEach((it) => out.push(it));
    });
    out.forEach((it, k) => { it.id = 'rt' + (k + 1); });   // 'hx3' 이 시험지마다 겹친다 — 키를 새로 준다
    return out;
  };
  /** 고른 것으로 시험지를 조립해 양식으로 펼친다(auto = 바로 PDF). 학생이 여럿이면 papers 에 학생마다 한 벌. */
  const buildRetest = (auto) => {
    const rt = retest;
    if (!rt) return;
    const plan = retestPlan(rt);
    if (!plan.length) return say('고른 학생·주차·유형에 틀린 문항이 없습니다');
    const tids = trendTests.filter((t) => rt.tests.indexOf(t.id) >= 0).map((t) => t.id);
    setBusy(true);
    loadPayloads(tids).then((pls) => {
      const plOf = {};
      tids.forEach((id, k) => { plOf[id] = pls[k]; });
      // 수학 PDF 시험지 — 저장해 둔 PDF 를 내려받아 고른 학생들이 틀린 문항만 잘라 온다(원본 번호는 뗀다). 시험지마다 몇 초 걸린다
      const cropIds = tids.filter((id) => { const pl = plOf[id]; return pl && pl.source === 'pdf' && pl.crop && pl.path && (pl.items || []).some((x) => Array.isArray(x.box)); });
      const cropOf = {};
      return Promise.all(cropIds.map((id) => {
        const pl = plOf[id];
        const want = {};
        plan.forEach((s) => s.picks.forEach((p) => { if (p.t.id === id) p.wrong.forEach((w) => { want[Number(w.no)] = true; }); }));
        const its = pl.items.filter((x) => want[Number(x.no)] && Array.isArray(x.box));
        if (!its.length) return null;
        return SB.storage.from('weekly').download(pl.path).then(({ data: blob, error: e2 }) => {
          if (e2 || !blob) throw new Error(waErrText(e2 || {}));
          return blob.arrayBuffer();
        }).then((buf) => mcRenderItems(buf, its, WT_G.COLW, pl.gap, { dropNum: true })).then((rs) => {
          cropOf[id] = {};
          its.forEach((x, k) => { cropOf[id][Number(x.no)] = rs[k]; });
        });
      })).then(() => ({ plOf, cropOf }));
    }).then(({ plOf, cropOf }) => {
      setBusy(false);
      const usedWeeks = trendTests.filter((t) => plan.some((s) => s.picks.some((p) => p.t.id === t.id)));
      const weeksTxt = usedWeeks.map((t) => waWeekName(t.week_start)).join(' · ');
      const typesTxt = rt.types ? ' · ' + rt.types.join('·') : '';
      const papers = plan.map((s) => ({
        student: s.student, klass: s.klass,
        range: s.student + ' · ' + s.picks.map((p) => waWeekName(p.t.week_start)).join(' · ') + typesTxt,
        items: assembleWrong(s.picks, plOf, cropOf),
      }));
      const d = new Date();
      const one = papers.length === 1;
      const clsTxt = selCls.map((c) => c.name).join(', ');
      setPreview({
        title: (one ? papers[0].student : clsTxt + ' ' + papers.length + '명') + ' 오답 시험지 (' + weeksTxt + ')',
        teacher: usedWeeks[usedWeeks.length - 1].teacher || userName || '',
        dateTitle: (d.getMonth() + 1 <= 2 ? d.getFullYear() - 1 : d.getFullYear()) + '학년도 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 오답 다시 풀기',
        papers: papers,
        items: papers.reduce((a, p) => a.concat(p.items), []),
        withAnswers: !!rt.withAnswers,
        subject: subject === '수학' ? '수학' : null,
        auto: auto === true,
      });
      setRetest(null);
    }).catch((e) => { setBusy(false); setErr(e.message); });
  };

  // 답지가 합본이 아닌 시험지를 위해 정답만 따로 받는다. 답지는 .hwpx 또는 .pdf(2026-11-30 사장님 — "답지도 pdf로 올릴 수 있게") —
  // PDF 는 글자 층에서 읽는다(31-mathcrop.js 의 mcAnswersOnly). 둘 다 { 번호: { answer, explain } } 를 돌려준다.
  const ansOf = (file) => (ab) => (/\.pdf$/i.test(file.name) ? mcAnswersOnly(ab) : hwpxAnswersOnly(ab));
  const readAnswers = (file) => {
    if (!file) return;
    if (pdf && pdf !== 'busy') {
      // PDF 시험지의 정답표를 답지(.hwpx·.pdf)로 채운다 — 번호가 맞는 칸만
      if (!/\.(hwpx|pdf)$/i.test(file.name)) return setAnsFile({ error: '답지는 .hwpx 또는 .pdf 로 넣어 주세요.' });
      setAnsFile('busy');
      file.arrayBuffer().then(ansOf(file)).then((ans) => {
        let matched = 0;
        const items = pdf.items.map((it) => { const a = ans[it.no]; if (!a || !a.answer) return it; matched++; return Object.assign({}, it, { answer: a.answer }); });
        setPdf(Object.assign({}, pdf, { items }));
        setAnsFile({ name: file.name, matched, found: Object.keys(ans).length });
      }).catch((e) => setAnsFile({ error: String((e && e.message) || e) }));
      return;
    }
    if (!hwpx || hwpx === 'busy') return;
    if (!/\.(hwpx|pdf)$/i.test(file.name)) {
      return setAnsFile({ error: '답지는 .hwpx 또는 .pdf 만 받습니다. 한글 문서(.hwp)는 「파일 → 다른 이름으로 저장 → 한글 표준 (*.hwpx)」로, 또는 PDF 로 저장해 주세요.' });
    }
    setAnsFile('busy');
    file.arrayBuffer()
      .then(ansOf(file))
      .then((ans) => {
        let matched = 0;
        hwpx.items.forEach((it) => {
          const a = ans[it.no];
          if (!a) return;
          it.answer = a.answer; it.explain = a.explain || it.explain; matched++;
          // 답지에서 두 가지로 읽힌 정답은 비워 두고 두 값을 남긴다(17-hwpx.js 의 hxAnswersFrom) — 아래 확인 칸에서 고른다
          if (a.conflict) it.ansConflict = a.conflict; else delete it.ansConflict;
        });
        setAnsFile({ name: file.name, matched: matched, found: Object.keys(ans).length });
        const more = Object.keys(ans).map(Number);
        setHwpx((h) => (h && h !== 'busy') ? Object.assign({}, h, { items: h.items.slice(),
          ansNos: (h.ansNos || []).concat(more.filter((n) => (h.ansNos || []).indexOf(n) < 0)) }) : h);
      })
      .catch((e) => setAnsFile({ error: String((e && e.message) || e) }));
  };

  // 규칙으로 쪼갠 결과를 Claude 가 대조하고, 틀린 덩어리만 다시 쪼갠다(18-hwpxai.js).
  // 돌리지 않아도 등록은 된다 — 누를 때만 호출한다(돈이 든다).
  const startAi = (h) => {
    if (!h || h === 'busy') return;
    setAi({ step: '준비 중…' });
    hwpxAiReview(h, (m) => setAi({ step: m }))
      .then((r) => {
        // 지적 내역은 화면에 안 띄운다(2026-11-02 사장님 — 선생님이 읽을 글이 아니다). 파서를 고칠 때 보게 콘솔에만 남긴다.
        if (r.problems.length) console.info('[시험지 AI 검사] 원문과 달랐던 곳', r.problems, '다시 쪼갬', r.fixed, '못 고침', r.rejected);
        setAi({ done: r });
        // 고친 문항이 있으면 요약(문항 수·정답 수)도 다시 그려야 한다. AI 가 따로 나눈 쪽을 골랐으면(r.split === 'ai') 문항이 통째로 바뀐다 —
        // 그사이 답지를 따로 올렸거나 정답을 골랐으면 그 값을 번호대로 지킨다. 다른 파일을 새로 넣었으면 건드리지 않는다.
        setHwpx((cur) => {
          if (!cur || cur === 'busy' || cur.name !== h.name || cur.paras !== h.paras) return cur;
          const byNo = {};
          cur.items.forEach((x) => { byNo[x.no] = x; });
          const items = h.items.map((it) => {
            const c = byNo[it.no];
            if (c && c !== it && (c.answer || c.ansConflict)) { it.answer = c.answer; it.explain = c.explain || it.explain; if (c.ansConflict) it.ansConflict = c.ansConflict; else delete it.ansConflict; }
            return it;
          });
          return Object.assign({}, cur, { items: items.slice(), splitUsed: h.splitUsed, splitDiff: h.splitDiff, splitErr: h.splitErr });
        });
        if (r.split === 'ai') setEditTest((f) => f ? Object.assign({}, f, { item_count: String(h.items.length) }) : f);
      })
      .catch((e) => setAi({ error: String((e && e.message) || e) }));
  };
  const runAi = () => startAi(hwpx);

  // 등록 창에 올릴 반 — 기본은 담당 강사의 영어 반, 이미 고른 반은 담당이 아니어도 남긴다.
  // 등록 창의 '보는 반' — 기본은 **담당 강사의 반 전부**(지점·과목 상관없이, 재원생이 있는 반 · 2026-11-29 사장님 — "시험지 등록할 때 본인의 반들 다 띄워주고
  // 그중에 선택할 수 있게"). 예전엔 왼쪽에서 고른 지점·과목으로 걸러 다른 지점의 본인 반이 안 보였다. '전체 반 보기' 를 켜면 지금 지점·과목의 모든 반.
  const pickFor = (teacher) => {
    const t = String(teacher || '').trim();
    const picked = (c) => editTest && (editTest.class_ids || []).indexOf(c.c_id) >= 0;
    if (allCls) return classes.filter((c) => waIsEnglish(c, subject, branch) || picked(c)).sort(waClassCmp);
    return classes.filter((c) => picked(c) || ((c.teachers || []).indexOf(t) >= 0 && students.some((s) => (s.class_ids || []).indexOf(c.c_id) >= 0)))
      .sort((a, b) => waBranchOf(a).localeCompare(waBranchOf(b), 'ko') || waClassCmp(a, b));
  };
  const pickClasses = editTest ? pickFor(editTest.teacher || userName) : [];

  // 시험지 .hwpx 를 읽어 문항으로 쪼갠다(17-hwpx.js). 실패해도 등록 자체는 막지 않는다.
  /** PDF 시험지의 정답표 칸을 문항 수에 맞춘다 — 이미 적은 정답은 남긴다 */
  const pdfItemsFor = (n, prev) => Array.from({ length: Math.max(0, Math.min(200, n | 0)) }, (_, i) => {
    const old = (prev || []).find((x) => Number(x.no) === i + 1);
    return old ? Object.assign({}, old) : { no: i + 1, answer: 0 };
  });
  /** 이 PDF 시험지를 문항으로 잘라 우리 양식에 넣는가(끄면 예전처럼 PDF 그대로 + 정답표) */
  const pdfCropOn = (p) => !!p && p !== 'busy' && !p.raw && (!!p.crop || p.items.some((x) => Array.isArray(x.box)));
  /** 문항 상자가 바뀌면 문항 수·정답표를 따라 맞춘다 — 적어 둔 정답은 번호로 남기고, 새 번호는 PDF 에서 읽은 정답으로 채운다 */
  const setBoxes = (boxes) => {
    const p = pdf;
    if (!p || p === 'busy' || !p.crop) return;
    const items = pdfItemsFor(boxes.length, p.items).map((x) => (x.answer || !p.ans || !p.ans[x.no]) ? { no: x.no, answer: x.answer } : { no: x.no, answer: p.ans[x.no] });
    setPdf(Object.assign({}, p, { crop: Object.assign({}, p.crop, { boxes }), items }));
    setEditTest((f) => f && Object.assign({}, f, { item_count: String(items.length) }));
  };
  /** 문항 자리 고치기 창을 연다. 이미 등록한 시험지는 저장해 둔 PDF 를 내려받아 쪽 그림을 만든다(상자는 저장된 것을 쓴다) */
  const openCropEd = () => {
    if (!pdf || pdf === 'busy') return;
    if (pdf.crop) return setCropEd(true);
    if (!pdf.path) return;
    setPdfStep('PDF 를 여는 중…');
    SB.storage.from('weekly').download(pdf.path).then(({ data, error }) => {
      if (error || !data) throw new Error(waErrText(error || {}));
      return data.arrayBuffer();
    }).then((buf) => mcAnalyze(buf, (i, n) => setPdfStep(i + '/' + n + '쪽')).then((r) => Object.assign(r, { bytes: buf }))).then((r) => {
      setPdfStep('');
      const saved = pdf.items.filter((x) => Array.isArray(x.box));
      const boxes = saved.length ? saved.map((x) => ({ id: 's' + x.no, p: x.box[0], x: x.box[1], y: x.box[2], w: x.box[3], h: x.box[4], sp: x.sp || 0, mask: x.mask || null })) : r.boxes;
      setPdf((p) => {
        const np = Object.assign({}, p, { ans: r.answers, ex: r.ex || {}, bytes: r.bytes, crop: { pages: r.pages, boxes }, raw: false });
        if (!saved.length) np.items = pdfItemsFor(boxes.length, p.items).map((x) => (x.answer || !r.answers[x.no]) ? x : Object.assign({}, x, { answer: r.answers[x.no] }));
        return np;
      });
      setCropEd(true);
    }).catch((e) => { setPdfStep(''); setEditErr('PDF 를 열지 못했습니다 — ' + String((e && e.message) || e)); });
  };
  const readHwpx = (file) => {
    if (!file) return;
    // .pdf — 수학 시험지(2026-11-12 사장님). 문항을 쪼개지 않고 PDF 원본 + 정답표로 등록한다.
    if (/\.pdf$/i.test(file.name)) {
      setHwpx(null); setAi(null); setAnsFile(null); setOldHwp(''); setEditErr('');
      setPdf('busy');
      file.slice(0, 5).arrayBuffer().then((ab) => {
        const head = String.fromCharCode.apply(null, new Uint8Array(ab));
        if (head.indexOf('%PDF') !== 0) { setPdf(null); return setEditErr('PDF 파일이 아닙니다 — ' + file.name); }
        // 문항 자리를 찾아 자른다(31-mathcrop.js) — 우리 시험지 양식에 문항 그림으로 들어간다. 정답은 뒤쪽 정답표에서 읽는다.
        // 못 찾으면(글자 층이 없는 스캔 등) 예전처럼 PDF 그대로 + 정답표로 등록하거나, 상자를 직접 그린다.
        let bytes = null;
        return file.arrayBuffer().then((buf) => { bytes = buf; return mcAnalyze(buf, (i, n) => setPdfStep(i + '/' + n + '쪽')); }).then((r) => {
          const items = mcSort(r.boxes, r.pages).map((b, i) => ({ no: i + 1, answer: r.answers[i + 1] || 0 }));
          setPdfStep('');
          setPdf({ name: file.name, file, bytes, items, ans: r.answers, ex: r.ex || {}, crop: { pages: r.pages, boxes: r.boxes }, raw: r.found < 2, found: r.found,
            read: items.filter((x) => x.answer).length });
          setEditTest((f) => Object.assign({}, f, { item_count: String(items.length || '') }));
        }).catch((e) => {
          setPdfStep('');
          const n = Number(editTest && editTest.item_count) || 0;
          setPdf({ name: file.name, file, items: pdfItemsFor(n, []), crop: null, raw: true, found: 0, cropErr: String((e && e.message) || e) });
        });
      });
      return;
    }
    // .hwpx 만 받는다(2026-10-23 사장님). 이름으로 한 번, 알맹이로 또 한 번 거른다.
    if (!/\.hwpx$/i.test(file.name)) { setHwpx(null); setAi(null); setAnsFile(null); setEditErr(''); return setOldHwp(file.name); }
    setPdf(null);
    setOldHwp('');
    setHwpx('busy'); setEditErr(''); setAi(null); setAnsFile(null);
    file.arrayBuffer()
      .then((ab) => hwpxParse(ab))
      .then((r) => {
        const h = { name: file.name, head: r.head, items: r.items, paras: r.paras, parasU: r.parasU, ans: r.ans, ansNos: r.ansNos };
        setHwpx(h);
        startAi(h);                 // 올리면 바로 대조한다 — 누를 필요 없다
        setEditTest((f) => {
          // 선생님이 주차를 직접 고르셨으면 파일의 실시일로 덮어쓰지 않는다 — 제목과 같은 규칙.
          const wk = (!f.weekPicked && r.head.date) ? waMonday(r.head.date) : f.week_start;
          return Object.assign({}, f, {
            item_count: String(r.items.length),
            week_start: wk,
            // 주가 바뀌면 자동 제목도 그 주로. 직접 고친 제목은 건드리지 않는다.
            title: (!f.title || f.title === waWeekTitle(f.week_start)) ? waWeekTitle(wk) : f.title,
          });
        });
      })
      .catch((e) => {
        setHwpx(null);
        const m = String((e && e.message) || e);
        // 이름만 .hwpx 이고 알맹이는 옛 .hwp 인 경우도 같은 안내로 보낸다
        // 변환 방법을 담은 오류는 빨간 줄 말고 안내 상자로 보낸다(이름만 .hwpx 로 바꾼 파일 포함)
        if (m.indexOf('다른 이름으로 저장') >= 0) return setOldHwp(file.name);
        setEditErr('시험지를 읽지 못했습니다 — ' + m);
      });
  };

  // 등록 창에서 반을 켜고 끈다(중복 선택).
  const toggleCls = (id) => setEditTest((f) => {
    const cur = f.class_ids || [];
    return Object.assign({}, f, { class_ids: cur.indexOf(id) >= 0 ? cur.filter((x) => x !== id) : cur.concat(id) });
  });

  const saveTest = () => {
    const f = editTest;
    // 새로 등록할 때는 시험지 파일이 반드시 있어야 한다 — 문항 없는 껍데기가 쌓이면
    // '시험지 보기'도 채점 링크도 쓸 수 없다. (고치기는 이미 들어 있는 문항을 그대로 둔다)
    const isPdf = pdf && pdf !== 'busy';
    if (!f.id && !isPdf && (!hwpx || hwpx === 'busy')) return setEditErr('시험지 파일(.hwpx, 수학은 .pdf)을 먼저 넣어 주세요. 문항이 없으면 등록할 수 없습니다.');
    if (!f.title.trim()) return setEditErr('시험 이름을 적어 주세요.');
    if (!(f.class_ids || []).length) return setEditErr('이 시험지를 보는 반을 하나 이상 고르세요.');
    // .hwpx 를 새로 넣었으면 스스로 검사를 통과해야 저장된다(2026-12-23 사장님 — "인식실패·오류는 절대 발생해선 안돼").
    // 정답 문제는 아래 칸에서 골라야 하고, 구조 문제는 시험지 보기로 확인했다고 표시해야 한다. AI 대조가 도는 동안은 기다린다.
    if (hwpx && hwpx !== 'busy') {
      if (ai && ai.step) return setEditErr('AI 가 원문과 대조하는 중입니다 — 끝난 뒤 저장해 주세요.');
      const hv = hxVerify(hwpx.items, { ansNos: hwpx.ansNos, diff: hwpx.splitDiff, aiErr: (ai && ai.error) || hwpx.splitErr });
      if (!hwpx.items.length) return setEditErr('시험지에서 문항을 하나도 찾지 못했습니다 — 등록할 수 없습니다.');
      if (hv.answer.length) return setEditErr('정답을 확인할 문항이 있습니다 — ' + hv.answer.map((x) => x.no).join(', ') + '번');
      if (hv.structure.length && !hwpx.checked) return setEditErr('확인이 필요한 곳이 있습니다 — 시험지 보기로 확인한 뒤 「확인했습니다」에 표시해 주세요.');
    }
    if (isPdf) {
      if (!pdf.items.length) return setEditErr(pdfCropOn(pdf) ? '자른 문항이 없습니다 — 문항 자리를 그리거나 「원본 양식 사용」을 켜세요.' : '문항 수를 적어 주세요.');
      const blank = pdf.items.filter((x) => !x.answer).map((x) => x.no);
      if (blank.length) return setEditErr('정답이 빈 문항이 있습니다 — ' + blank.slice(0, 8).join(', ') + (blank.length > 8 ? ' 외 ' + (blank.length - 8) : '') + '번');
    }
    setEditErr(''); setBusy(true);
    const body = {
      title: f.title.trim(), week_start: f.week_start, teacher: f.teacher.trim() || null,
      range_text: f.range_text.trim() || null, item_count: isPdf ? pdf.items.length : (Number(f.item_count) || 0),
      class_ids: f.class_ids,
    };
    // 읽어들인 시험지가 있으면 문항째로 담는다 — 보관함에서 다시 열어 인쇄할 것이다
    if (hwpx && hwpx !== 'busy') body.payload = Object.assign({ source: 'hwpx', file: hwpx.name, head: hwpx.head, items: hwpx.items }, f.kind === 'day' ? { kind: 'day', day: f.day } : null);
    // PDF 시험지: 파일은 storage 'weekly' 에, 정답표는 payload 에. 새 파일이 없으면(고치기) 경로를 그대로 둔다.
    const up = isPdf && pdf.file
      ? (() => { const path = (f.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()))) + '/paper.pdf';   // storage 키는 ASCII 만 받는다(한글 이름이면 Invalid key — 실측). 원래 이름은 payload.file 에 남는다
          return SB.storage.from('weekly').upload(path, pdf.file, { upsert: true, contentType: 'application/pdf' }).then(({ error }) => { if (error) throw new Error('PDF 올리기 실패 — ' + waErrText(error)); return path; }); })()
      : Promise.resolve(isPdf ? pdf.path : null);
    const q = up.then((path) => {
      if (isPdf) {
        // 자른 시험지: 문항마다 상자 좌표([쪽, x, y, w, h] pt)와 풀이 자리(sp)를 싣는다 — 볼 때 저장해 둔 PDF 를 다시 그려 자른다(그림 파일을 따로 올리지 않는다).
        const cropOn = pdfCropOn(pdf);
        const boxes = cropOn && pdf.crop ? mcSort(pdf.crop.boxes, pdf.crop.pages) : null;
        const r1 = (v) => Math.round(v * 10) / 10;
        body.payload = { source: 'pdf', file: pdf.name, path: path, items: pdf.items.map((x, i) => {
          const o = { no: x.no, answer: Number(x.answer) || 0 };
          if (boxes) { const b = boxes[i]; o.box = [b.p, r1(b.x), r1(b.y), r1(b.w), r1(b.h)]; o.sp = Math.round(b.sp || 0); if (b.mask) o.mask = b.mask; if (pdf.ex && pdf.ex[x.no]) o.ex = pdf.ex[x.no]; }
          // 자리를 다시 열지 않은 고치기 — 저장돼 있던 상자·해설·그림을 그대로 둔다
          else if (cropOn && Array.isArray(x.box)) { ['box', 'sp', 'mask', 'ex', 'img', 'iw', 'eimg', 'ew'].forEach((k) => { if (x[k] != null) o[k] = x[k]; }); if (o.sp == null) o.sp = 0; }
          return o;
        }) };
        if (cropOn) { body.payload.crop = 1; body.payload.gap = pdf.gap == null ? 1 : pdf.gap; }
        // 원본 양식 — 내보낼 때 쓸 문제 쪽 수(뒤에 합본된 답지 앞까지). 분석에서 못 찾았으면 0 = 통째로
        else { const qp = (pdf.crop && mcQuestionPages(pdf.crop.boxes)) || pdf.qpages || 0; if (qp) body.payload.qpages = qp; body.payload.original = 1; }
        // 수학 시험지 양식(37-mathforms.js, 2026-11-29 사장님) — 양식과 표지·머리에 쓸 칸. 선생님 영문 이름·과정은 이 PC 에 기억해 다음 등록에 채운다
        if (cropOn) {
          const fm = mfForm(f.form) ? f.form : mfDefaultForm(f.kind);
          body.payload.form = fm;
          ['course', 'target', 'madeBy', 'minutes'].forEach((k) => { const v = String(f[k] || '').trim(); if (v) body.payload[k] = v; });
          if (!body.payload.target) { const g = mfGuessTarget((f.class_ids || []).map((id) => (clsById.get(id) || {}).name)); if (g) body.payload.target = g; }
          if (fm !== 'mock') mfRemember(f);
        }
        if (f.kind === 'day') { body.payload.kind = 'day'; body.payload.day = f.day; }
      }
      // 수학: 종류(= 양식 = 성적 분류)를 시험지에 싣는다 — 성적 줄은 이 시험지에 묶여 있어 종류별로 갈린다(2026-11-29 사장님)
      const kindPart = f.kind === 'day' ? { kind: 'day', day: f.day } : { kind: null, day: null };
      const typed = subject !== '수학' ? Promise.resolve()
        : body.payload ? Promise.resolve(Object.assign(body.payload, { form: mfForm(f.form) ? f.form : mfDefaultForm(f.kind) }, kindPart))
        : f.id ? loadPayload(f.id).then((pl) => { if (pl) body.payload = Object.assign({}, pl, { form: mfForm(f.form) ? f.form : mfDefaultForm(f.kind) }, kindPart); }) : Promise.resolve();
      // 채점 링크(학생)에 내려갈 문항·해설 그림을 payload 에 싣는다(mcEmbed) — 학생은 저장된 PDF 를 못 읽는다
      const emb = typed.then(() => isPdf && body.payload.crop && pdf.crop && pdf.bytes
        ? mcEmbed(pdf.bytes, body.payload.items).then((its) => { body.payload.items = its; }) : null);
      return emb.then(() => f.id ? SB.from('weekly_tests').update(body).eq('id', f.id)
        : SB.from('weekly_tests').insert(Object.assign({ owner_name: userName }, body)).select('id').single());
    }).catch((e) => ({ error: { message: String((e && e.message) || e) } }));
    q.then(({ data, error }) => {
      setBusy(false);
      if (error) { setEditErr(waErrText(error)); setErr(waErrText(error)); return; }   // 창을 열어 둔 채 창 안에 띄운다
      setErr(''); setEditTest(null); delete plCache.current[f.id];
      loadTests().then(() => { if (!f.id && data) setTestId(data.id); });
      say(f.id ? '고쳤습니다' : '시험을 만들었습니다');
    });
  };
  // ── 휴지통 ───────────────────────────────────────────────────────
  // 시험지를 지우면 성적까지 함께 사라진다. 지우기 직전에 통째로 베껴 두고(트리거)
  // 여기서 되돌린다. 되돌리기는 관리자·강사만 — 서버(weekly_restore)가 확인한다.
  const openTrash = () => {
    setBusy(true);
    SB.from('weekly_trash').select('id,test_id,deleted_at,deleted_by,test,scores')
      .order('deleted_at', { ascending: false }).limit(50)
      .then(({ data, error }) => {
        setBusy(false);
        if (error) return setErr(waErrText(error));
        setErr(''); setTrash(data || []);
      });
  };
  const restore = (row) => {
    const t = row.test || {};
    const n = Array.isArray(row.scores) ? row.scores.length : 0;
    if (!window.confirm((t.title || '시험지') + '\n이 시험과 성적 ' + n + '줄을 되돌립니다.')) return;
    setBusy(true);
    SB.rpc('weekly_restore', { p_trash: row.id }).then(({ data, error }) => {
      setBusy(false);
      if (error) return setErr(waErrText(error));
      setErr(''); say('되돌렸습니다 — 성적 ' + ((data && data.scores) || 0) + '줄');
      setTrash((cur) => (cur || []).filter((x) => x.id !== row.id));
      loadTests();
    });
  };

  const delTest = () => {
    if (!test || !window.confirm(test.title + '\n이 시험과 성적을 모두 지웁니다. 되돌릴 수 없습니다.')) return;
    SB.from('weekly_tests').delete().eq('id', test.id).then(({ error }) => {
      if (error) return setErr(waErrText(error));
      setTestId(null); loadTests(); say('지웠습니다');
    });
  };

  // taste 디자인: 컨트롤 6px · 1px control 선 · 주 버튼 먹 바탕 · 보조 버튼 투명 + 선 · 모션은 TT_EASE 하나
  const inputS = {
    border: '1px solid ' + K.control, borderRadius: '6px', padding: '7px 10px', fontSize: '13px',
    fontFamily: 'inherit', background: K.surface, color: K.text, outline: 'none', transition: K.ease,
  };
  const btnS = (primary) => ({
    border: '1px solid ' + (primary ? K.ink : K.control), borderRadius: '6px', cursor: 'pointer',
    padding: '6px 14px', minHeight: '32px', fontSize: '13px', fontFamily: 'inherit', fontWeight: 500,
    background: primary ? K.ink : 'transparent', color: primary ? K.inkText : K.text, transition: K.ease,
  });
  // 펼치는 줄(학교·학년)은 상자 + 화살표로 그린다 — 글씨만 있으면 누르는 줄인지 안 보인다
  const waBoxBtn = (open, small) => ({
    display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left',
    cursor: 'pointer', fontFamily: 'inherit', boxSizing: 'border-box',
    fontSize: small ? '13px' : '13.5px', padding: small ? '7px 10px' : '9px 11px',
    borderRadius: '6px', transition: K.ease,
    border: '1px solid ' + (open ? K.control : K.border),
    background: open ? K.raised : K.surface,
    color: K.text,
  });
  const waCaret = (open) => ({
    flex: 'none', width: '14px', textAlign: 'center', fontSize: '13px', lineHeight: '13px',
    color: open ? K.text : K.muted, display: 'inline-block',
    transform: open ? 'rotate(180deg)' : 'none', transition: K.ease,
  });
  const rowBtn = (on, pad) => ({
    display: 'flex', gap: '8px', alignItems: 'center', width: '100%', textAlign: 'left', border: 'none',
    cursor: 'pointer', fontFamily: 'inherit', borderRadius: '6px', padding: pad,
    background: on ? K.active : 'transparent',
    color: on ? K.text : K.muted, fontWeight: on ? 500 : 400, fontSize: '13.5px', transition: K.ease,
  });

  /** 지금 펼친 시험지를 PDF 로 — 데스크톱은 저장 창, 웹은 브라우저 인쇄(→ PDF 로 저장) */
  const savePaper = () => {
    if (!preview) return Promise.resolve();
    const name = (preview.fileName || preview.title || '주간테스트').replace(/[\\/:*?"<>|]/g, ' ').trim();
    if (window.desktopSavePDF) return window.desktopSavePDF(name + '.pdf');
    const prev = document.title; document.title = name;
    window.print();
    document.title = prev;
    return Promise.resolve();
  };
  useEffect(() => {
    if (!preview || !preview.auto) return;
    let gone = false;
    // 시트는 화면 밖에서 문항 높이를 재고 나서 쪽을 나눈다 — 글꼴이 다 오고 시트 수가 멈출 때까지 기다린다.
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      try { await document.fonts.ready; } catch (e) { /* 없어도 된다 */ }
      let last = -1;
      for (let i = 0; i < 40 && !gone; i++) {
        await wait(150);
        const n = document.querySelectorAll('[data-sheet]').length;
        if (n && n === last) break;
        last = n;
      }
      if (gone) return;
      await savePaper();
      if (gone) return;
      // 반이 여럿이면 다음 반으로 다시 그려 또 저장한다(표지·파일 이름이 그 반 것)
      const q = preview.queue || [];
      if (q.length) setPreview(Object.assign({}, preview, { klass: q[0], fileName: preview.baseName + ' (' + q[0] + ')', queue: q.slice(1), auto: true }));
      else setPreview(null);
    })();
    return () => { gone = true; };
  }, [preview]);

  // ── 시험지 보기(평가원 양식) ─────────────────────────────────────
  // 인쇄 CSS 가 [data-sheet] 를 A4 쪽으로 만든다 — 그래서 이 화면에서는 시트 말고는 아무것도 그리지 않고,
  // 도구 막대에는 data-noprint 를 붙여 인쇄에서 뺀다. 표지·백지는 WeeklyTestSheets 가 알아서 넣는다.
  if (preview) {
    return (
      <div data-main="" style={{ minHeight: '100vh', background: '#f5f5f7' }}>
        <nav data-noprint="" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', background: K.ground, borderBottom: '1px solid ' + K.border, position: 'sticky', top: 0, zIndex: 20, color: K.text, fontFamily: TT_FONT }}>
          <button onClick={() => setPreview(null)} style={btnS(false)}>‹ 돌아가기</button>
          <span style={{ fontSize: '13.5px', fontWeight: 600 }}>{preview.title}</span>
          <span style={{ fontSize: '12.5px', color: K.muted }}>{preview.papers && preview.papers.length > 1 ? preview.papers.length + '명 · ' : ''}{preview.items.length}문항</span>
          {preview.auto ? <span style={{ marginLeft: 'auto', fontSize: '12.5px', color: K.muted }}>{'PDF 만드는 중…' + (preview.klass ? ' · ' + preview.klass : '')}</span>
            : <button onClick={() => (preview.queue && preview.queue.length ? setPreview(Object.assign({}, preview, { auto: true })) : savePaper())} style={Object.assign({}, btnS(true), { marginLeft: 'auto' })}>
              {preview.queue && preview.queue.length ? '인쇄 · PDF 저장 (반 ' + (preview.queue.length + 1) + '개 — 반마다 따로)' : '인쇄 · PDF 저장'}</button>}
        </nav>
        <div data-main="" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', padding: '16px 0 40px' }}>
          {/* 오답 시험지 일괄: papers 에 학생마다 한 벌 — 각각 표지·백지·시험지·(정답지)로 시작해 PDF 한 파일에 이어진다 */}
          {/* 시험지 관리에서 등록한 학교 양식 시험지 — 우리 표지(선생님·주차·채점 링크 QR)·백지 다음에 학교 양식 시험지. 정답지는 붙이지 않는다(학생용) */}
          {preview.school && <React.Fragment>
            <WeeklyTestCover teacher={preview.teacher} dateTitle={preview.dateTitle} klass={preview.klass} style={{ position: 'relative', width: WT_G.W + 'px', height: WT_G.H + 'px', margin: '0 auto', background: '#fff', color: '#000', overflow: 'hidden' }} />
            <div data-sheet="" className="wt-print-only" style={{ position: 'relative', width: WT_G.W + 'px', height: WT_G.H + 'px', margin: '0 auto', background: '#fff' }} />
            <SchoolSheets items={preview.items} cfg={Object.assign({}, preview.school.cfg, { school: preview.school.form, noAns: true })} />
          </React.Fragment>}
          {/* 수학 시험지 양식(데일리·주간·월간테스트·주간지 — 37-mathforms.js). 표지·빈 쪽·뒤표지까지 그 안에서 그린다 */}
          {preview.mform && <MathFormSheets form={preview.mform} items={preview.items} meta={preview.mmeta || {}} />}
          {!preview.school && !preview.mform && (preview.papers || [{ range: preview.range, items: preview.items }]).map((p, k) => (
            <WeeklyTestSheets key={k} items={p.items} teacher={preview.teacher} range={p.range} student={p.student} klass={preview.papers ? undefined : preview.klass} noQr={!!preview.papers /* 오답 시험지는 채점 링크에 없다 — QR 을 넣지 않는다 */}
              dateTitle={preview.dateTitle} subject={preview.subject || undefined} selId={null} onSelect={() => {}} withAnswers={preview.withAnswers === true} answersOnly={preview.answersOnly === true}
              info={preview.info || undefined} ansLabel={preview.ansLabel || undefined} ansPlain={preview.ansPlain === true} />
          ))}
        </div>
      </div>
    );
  }

  // taste 디자인: 흰 종이 카드 + 1px 선 · 8px. 유리(backdropFilter)·큰 그림자 없음
  const card = { background: K.surface, border: '1px solid ' + K.border, borderRadius: '8px' };
  const tableS = { width: '100%', borderCollapse: 'collapse', fontSize: '13.5px', fontVariantNumeric: 'tabular-nums' };
  const thSort = { padding: '10px 12px', fontWeight: 400, cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' };
  const oldTag = { marginLeft: '6px', fontSize: '11px', fontWeight: 400, color: K.muted };   // '예전 반' 꼬리표
  const tdS = (c) => ({ padding: '11px 12px', borderTop: '1px solid ' + K.rule, color: c });
  // 채점 칸의 상태(링크·직접 입력·미응시)는 알약이 아니라 회색 글자로(시안) — bg 인자는 옛 호출 모양을 위해 받기만 한다
  const pillS = (fg, bg) => ({ display: 'inline-block', fontSize: '13px', fontWeight: 400, color: fg, whiteSpace: 'nowrap' });
  const tagS = { borderRadius: '4px', padding: '1px 7px', fontSize: '12px', color: K.muted, background: K.raised };
  const menuItem = { display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '6px', padding: '7px 10px', fontSize: '13px', color: K.text, transition: K.ease };
  const emptyS = { padding: '44px 0', textAlign: 'center', color: K.muted, fontSize: '13px' };
  const kpiNum = { fontSize: '30px', lineHeight: '36px', fontWeight: 400, marginTop: '6px', fontVariantNumeric: 'tabular-nums', color: K.text };
  /** 최고·최저 칸 아래 이름 — 그 점수를 받은 학생 */
  const whoGot = (v) => (v == null ? '' : ownRows.concat(leftRows).filter((r) => !r.excluded && r.score !== '' && r.score != null && Number(r.score) === v).map((r) => r.student).join(', '));

  return (
    <div style={{ minHeight: '100vh', background: K.ground, color: K.text, fontFamily: TT_FONT }}>
      <nav style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 20px', background: K.ground, borderBottom: '1px solid ' + K.border, position: 'sticky', top: 0, zIndex: 20 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '17px', letterSpacing: '-0.2px', color: K.text, whiteSpace: 'nowrap' }}>시험 관리</span>
        </div>
      </nav>

      {(err || acaErr) && <div style={{ margin: '14px 20px 0', padding: '12px 14px', borderRadius: '6px', background: K.surface, border: '1px solid ' + K.neg, fontSize: '13px', color: K.neg }}>{err || acaErr}</div>}

      <div data-mstack="" style={{ display: 'flex', gap: '12px', padding: '16px 20px', alignItems: 'flex-start' }}>
        {/* 왼쪽 — 급 → 학교 → 학년 → 반(수학·중등은 급 → 학년 → 반). data-mpane — 폰에서는 위로 올라가 전체 폭(index.html 모바일 CSS) */}
        <div data-mpane="" style={{ flex: 'none', width: '290px', background: K.surface, border: '1px solid ' + K.border, borderRadius: '8px', padding: '14px', maxHeight: 'calc(100vh - 110px)', overflowY: 'auto' }}>
          {/* 강사 — 맨 위 '전체 반 보기'. 끄면 본인 반만(캡슐 없음), 켜면 아래 예전 화면(지점·과목·급·학교·반) */}
          {isTeacher && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px' }}>
              <input type="checkbox" style={{ accentColor: K.ink }} checked={wideView} onChange={(e) => { setWideView(e.target.checked); setClassIds([]); setTestId(null); setWeekSel(null); }} />
              <span>전체 반 보기</span>
            </label>
          )}
          {mineMode && (() => {
            const mine = waMineClasses(classes, students, userName);
            if (aca === null) return <SlLoading text="명단 불러오는 중…" pad="30px 0" />;
            if (!mine.length) return <div style={{ padding: '22px 6px', color: K.muted, fontSize: '13px', lineHeight: 1.6 }}>{'‘' + userName + '’ 선생님이 담임인 반이 없습니다 — 위의 전체 반 보기를 켜세요.'}</div>;
            return (
              <div>
                <div style={{ padding: '0 4px 6px', fontSize: '12px', color: K.muted }}>{'내 반 ' + mine.length + '개'}</div>
                {mine.map((c) => {
                  const on = classIds.indexOf(c.c_id) >= 0;
                  return (
                    <button key={c.c_id} onClick={() => pickMine(c)} style={Object.assign({}, rowBtn(on, '8px 10px'), { fontSize: '13px' })}>
                      <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: on ? PC : K.muted, opacity: on ? 1 : 0.45 }}></span>
                      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                      <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{students.filter((s2) => (s2.class_ids || []).indexOf(c.c_id) >= 0).length}명</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {!mineMode && <React.Fragment>
          {/* 지점 — 원당점 | 이음점(반 이름 앞 '이음(' 이면 이음점). 바꾸면 고른 반·시험을 푼다 */}
          <WaBranchPick value={branch} onChange={setBranch} T={T} dark={dark} />
          {/* 과목 — 영어 | 수학. 바꾸면 고른 반·시험을 푼다(다른 과목 반이 남아 있으면 그 과목 시험지인 줄 안다) */}
          <div style={{ display: 'flex', gap: '2px', padding: '2px', marginBottom: '10px', borderRadius: '6px', background: K.raised }}>
            {['영어', '수학'].map((sj) => (
              <button key={sj} onClick={() => setSubject(sj)}
                style={{ flex: 1, border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderRadius: '4px', height: '28px', padding: '0', fontSize: '13px',
                  fontWeight: subject === sj ? 500 : 400, background: subject === sj ? K.surface : 'transparent',
                  color: subject === sj ? K.text : K.muted, transition: K.ease }}>{sj}</button>
            ))}
          </div>
          {!!selCls.length && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '10px' }}>
              {selCls.map((c) => (
                <button key={c.c_id} onClick={() => toggleClass(c.c_id)} title="빼기"
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                    borderRadius: '4px', padding: '3px 8px 3px 10px', fontSize: '12px', background: K.raised, color: K.text, fontWeight: 500, transition: K.ease }}>
                  <span>{c.name}</span>
                  <span style={{ fontSize: '13px', lineHeight: '13px', opacity: 0.75 }}>×</span>
                </button>
              ))}
            </div>
          )}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="반 이름으로 찾기"
            style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box', marginBottom: '8px' })} />
          {/* 찾는 중에는 급·학교·학년을 건너뛰고 반을 바로 보여 준다 — 클릭 네 번이 타이핑 한 번이 된다. */}
          {!!q.trim() && (
            <div style={{ marginBottom: '10px' }}>
              {classes.filter((c) => waIsEnglish(c, subject, branch) && String(c.name).replace(/\s/g, '').indexOf(q.trim().replace(/\s/g, '')) >= 0)
                .sort((a, b) => waClassRank(a.name) < waClassRank(b.name) ? -1 : 1).slice(0, 12)
                .map((c) => (
                  <button key={c.c_id} onClick={() => toggleClass(c.c_id)} style={Object.assign({}, rowBtn(classIds.indexOf(c.c_id) >= 0, '7px 10px'), { fontSize: '13px' })}>
                    <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: classIds.indexOf(c.c_id) >= 0 ? PC : K.muted, opacity: classIds.indexOf(c.c_id) >= 0 ? 1 : 0.45 }}></span>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                    <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{students.filter((s2) => (s2.class_ids || []).indexOf(c.c_id) >= 0).length}명</span>
                  </button>
                ))}
              {!classes.filter((c) => waIsEnglish(c, subject, branch) && String(c.name).replace(/\s/g, '').indexOf(q.trim().replace(/\s/g, '')) >= 0).length
                && <div style={{ padding: '10px 6px', fontSize: '12.5px', color: K.muted }}>그런 반이 없습니다.</div>}
            </div>
          )}
          {/* 강사는 '전체 반 보기' 를 끄면 본인 반만이라 이 칸이 겹친다 — 강사에게는 안 보인다(2026-11-29 사장님) */}
          {!isTeacher && <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 4px 10px', cursor: 'pointer', fontSize: '13px' }}>
            <input type="checkbox" style={{ accentColor: K.ink }} checked={onlyMine} onChange={(e) => { setOnlyMine(e.target.checked); setClassIds([]); setTestId(null); setWeekSel(null); }} />
            <span>내 담당 반만 보기</span>
          </label>}
          {aca === null ? <SlLoading text="명단 불러오는 중…" pad="30px 0" />
            : !tree.length ? (
              <div style={{ padding: '22px 6px', color: K.muted, fontSize: '13px', lineHeight: 1.6 }}>
                {onlyMine ? ('‘' + userName + '’ 선생님이 담당으로 설정된 ' + subject + ' 반이 없습니다.') : (subject + ' 반이 없습니다.')}
              </div>
            ) : (
              <React.Fragment>
                {/* 급 캡슐 — 초등·중등·고등 중 하나를 고른다(사장님 2026-10-23) */}
                {/* taste 세그먼트(시안 .seg): 회색 바탕 + 고른 칸만 흰 종이 */}
                <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '2px', padding: '2px', margin: '2px 0 10px', borderRadius: '6px', background: K.raised }}>
                  {sections.map((sec) => {
                    const on = sec.level === curLevel;
                    return (
                      <button key={sec.level} onClick={() => { setLevel(sec.level); setOpenSchool(null); setOpenGrade(null); }}
                        style={{ border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                          borderRadius: '4px', height: '28px', padding: '0 10px', fontSize: '13px', fontWeight: on ? 500 : 400,
                          background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease }}>
                        {WA_LEVEL_CHIP[sec.level] || sec.level}
                        <span style={{ marginLeft: '4px', fontSize: '12px', color: K.muted }}>{sec.schools.length}</span>
                      </button>
                    );
                  })}
                </div>
                {shownSchools.map((sc) => {
              const scOpen = openSchool === sc.name;
              return (
                <div key={sc.name} style={{ marginBottom: '6px' }}>
                  {/* 학교 — 누르는 줄인 게 보이게 상자로 그린다. 수학·중등(sc.flat)은 학교 대신 학년 칸 */}
                  <button onClick={() => setOpenSchool(scOpen ? null : sc.name)} style={waBoxBtn(scOpen)}>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500 }}>{sc.name}</span>
                    <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{sc.flat ? sc.grades[0].classes.length + '반' : sc.grades.length + '개 학년'}</span>
                    <span style={waCaret(scOpen)}>▾</span>
                  </button>
                  {scOpen && (
                    <div style={{ margin: '4px 0 0 10px', paddingLeft: '10px', borderLeft: '1px solid ' + K.border }}>
                      {sc.grades.map((g) => {
                        const gKey = sc.name + '|' + g.grade;
                        const gOpen = sc.flat || openGrade === gKey;   // 학년 칸(flat)은 열면 반이 바로 나온다
                        return (
                          <div key={gKey} style={{ marginBottom: '3px' }}>
                            {!sc.flat && <button onClick={() => setOpenGrade(gOpen ? null : gKey)} style={waBoxBtn(gOpen, true)}>
                              <span style={{ flex: 1, minWidth: 0, fontWeight: 500 }}>{g.grade}</span>
                              <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{g.classes.length}반</span>
                              <span style={waCaret(gOpen)}>▾</span>
                            </button>}
                            {gOpen && (
                              <div style={{ margin: sc.flat ? '0' : '3px 0 0 8px' }}>
                                {g.classes.map((c) => (
                                  <button key={c.c_id} onClick={() => toggleClass(c.c_id)} style={Object.assign({}, rowBtn(classIds.indexOf(c.c_id) >= 0, '7px 10px'), { fontSize: '13px' })}>
                                    <span style={{ flex: 'none', width: '5px', height: '5px', borderRadius: '50%', background: classIds.indexOf(c.c_id) >= 0 ? PC : K.muted, opacity: classIds.indexOf(c.c_id) >= 0 ? 1 : 0.45 }}></span>
                                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                                    <span style={{ flex: 'none', color: K.muted, fontSize: '12px' }}>{students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).length}명</span>
                                  </button>
                                ))}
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

        {/* 오른쪽 — 반 하나의 대시보드 (머리 숫자 → 탭 → 표) */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {!selCls.length ? (
            <div style={{ background: K.surface, border: '1px solid ' + K.border, borderRadius: '8px', padding: '70px 0', textAlign: 'center', color: K.muted, fontSize: '13.5px' }}>
              왼쪽에서 반을 고르세요.
            </div>
          ) : (
          <React.Fragment>
            {/* 반 머리 + 하는 일 */}
            {/* 메뉴가 열리면 이 카드를 위로 올린다 — 예전엔 card 의 backdropFilter 가 **쌓임 맥락**을 만들어
                메뉴가 뒤 카드 밑으로 깔렸다. 유리는 걷었지만 올려 두는 편이 안전하다. */}
            <div ref={headRef} style={Object.assign({}, card, menu ? { position: 'relative', zIndex: 32 } : null)}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap', padding: '18px 20px 0' }}>
                <span style={{ fontSize: '22px', lineHeight: '30px', fontWeight: 500 }}>{selCls.map((c) => c.name).join(' · ')}</span>
                <span style={{ fontSize: '13px', color: K.muted }}>
                  재원 {roster.length}명{selCls.length === 1 && (cls.teachers || []).length ? ' · ' + cls.teachers.join(', ') : ''}{selCls.length === 1 && cls.timetable_text ? ' · ' + cls.timetable_text : ''}
                </span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  {test && <button style={btnS(true)} onClick={() => bkCopy(waGradeInvite(test, userName)).then(() => say('채점 안내문을 복사했습니다 — 카톡·문자로 보내세요'))}>채점 링크 복사</button>}
                  {test && !headCompact && <button style={btnS(false)} disabled={busy} onClick={() => openPreview(false)}>{busy ? '여는 중…' : '시험지 보기'}</button>}
                  {test && !headCompact && <button style={btnS(false)} disabled={busy} onClick={() => openPreview(true)}>시험지 다운로드</button>}
                  {test && !headCompact && <button style={btnS(false)} disabled={busy} onClick={() => openPreview(true, true)}>답지 다운로드</button>}
                  <button style={btnS(!test)} onClick={() => { setEditErr(''); setHwpx(null); setOldHwp(''); setAnsFile(null); setPdf(null); setCropEd(false); const f0 = { id: null, kind: 'week', day: waToday(), week_start: thisWeek, title: waWeekTitle(thisWeek), teacher: userName || '', range_text: '', item_count: '', class_ids: selCls.map((c) => c.c_id), course: mfRecallCourse(), madeBy: mfRecallMadeBy(userName) };
                    if (subject === '수학') { const md = mfDateMode(mtype); Object.assign(f0, { form: mtype, kind: md === 'week' ? 'week' : 'day', week_start: md === 'week' ? thisWeek : waMonday(f0.day) }); f0.title = mfAutoTitle(mtype, f0.day, f0.week_start); }
                    setEditTest(f0); }}>+ 시험지 등록</button>
                  <span style={{ position: 'relative' }}>
                    <button style={Object.assign({}, btnS(false), { padding: '6px 10px' })} title="더 보기" onClick={() => setMenu(!menu)}>⋯</button>
                    {menu && (
                      <React.Fragment>
                        <div onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 30 }}></div>
                        <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 5px)', zIndex: 31, minWidth: '158px', background: K.surface, border: '1px solid ' + K.border, borderRadius: '8px', padding: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
                          {test && headCompact && <React.Fragment>
                            <button style={menuItem} disabled={busy} onClick={() => { setMenu(false); openPreview(false); }}>{busy ? '여는 중…' : '시험지 보기'}</button>
                            <button style={menuItem} disabled={busy} onClick={() => { setMenu(false); openPreview(true); }}>시험지 다운로드</button>
                            <button style={menuItem} disabled={busy} onClick={() => { setMenu(false); openPreview(true, true); }}>답지 다운로드</button>
                            <div style={{ borderTop: '1px solid ' + K.border, margin: '4px 2px' }}></div>
                          </React.Fragment>}
                          {test && <button style={menuItem} onClick={() => { setMenu(false); setEditErr(''); setHwpx(null); setOldHwp(''); setAnsFile(null); setPdf(null); setCropEd(false); const ty = mfTypeOf(test);
                    setEditTest({ id: test.id, kind: /데이테스트/.test(test.title || '') || (subject === '수학' && mfDateMode(ty) !== 'week') ? 'day' : 'week', day: test.day || test.week_start, week_start: test.week_start, title: test.title, teacher: test.teacher || '', range_text: test.range_text || '', item_count: test.item_count || '', class_ids: test.class_ids || [], form: subject === '수학' ? ty : undefined });
                    if (test.source === 'pdf') loadPayload(test.id).then((pl) => { if (pl) { setPdf({ name: pl.file || '', path: pl.path || '', items: (pl.items || []).map((x) => Object.assign({}, x)), crop: null, raw: !pl.crop, gap: pl.gap == null ? 1 : pl.gap, qpages: pl.qpages || 0 }); if (pl.kind === 'day') setEditTest((f) => f && Object.assign({}, f, { kind: 'day', day: pl.day || f.day }));
                      setEditTest((f) => f && Object.assign({}, f, { course: pl.course || '', target: pl.target || '', madeBy: pl.madeBy || '', minutes: pl.minutes || '' })); } }).catch(() => {}); }}>시험지 고치기</button>}
                          {test && <button style={menuItem} onClick={() => { setMenu(false); loadScores(say); }}>점수 다시 읽기</button>}
                          <button style={menuItem} onClick={() => { setMenu(false); openTrash(); }}>휴지통</button>
                          {test && <div style={{ borderTop: '1px solid ' + K.border, margin: '4px 2px' }}></div>}
                          {test && <button style={Object.assign({}, menuItem, { color: K.neg })} onClick={() => { setMenu(false); delTest(); }}>시험지 삭제</button>}
                        </div>
                      </React.Fragment>
                    )}
                  </span>
                </span>
              </div>

              {/* 수학 — 종류 칩(데일리·주간·월간·주간지·모의고사). 성적은 종류마다 따로 본다(2026-11-29 사장님) */}
              {subject === '수학' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', margin: '14px 20px 0' }}>
                  <span style={{ flex: 'none', fontSize: '12px', color: K.muted, marginRight: '2px' }}>종류</span>
                  {MF_FORMS.map((m) => {
                    const on = m.key === mtype, n = clsTests.filter((t) => mfTypeOf(t) === m.key).length;
                    return (
                      <button key={m.key} onClick={() => setMtype(m.key)}
                        style={{ flex: 'none', border: '1px solid ' + (on ? K.ink : K.control), cursor: 'pointer', fontFamily: 'inherit', borderRadius: '6px', padding: '4px 11px', fontSize: '13px', whiteSpace: 'nowrap',
                          fontWeight: on ? 500 : 400, background: on ? K.ink : 'transparent', color: on ? K.inkText : (n ? K.text : K.muted), transition: K.ease }}>
                        {m.label}<span style={{ marginLeft: '5px', fontSize: '11.5px', opacity: 0.7 }}>{n}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* 주차 고르기 */}
              {/* 주차 — 시안 .wtabs: 검정 칠 대신 아래 2px 먹 밑줄 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '22px', overflowX: 'auto', margin: '14px 20px 0', borderBottom: '1px solid ' + K.border }}>
                <span style={{ flex: 'none', fontSize: '12px', color: K.muted, marginRight: '-8px' }}>시험</span>
                {!weeks.length ? <span style={{ fontSize: '13px', color: K.muted, padding: '10px 0' }}>이 반에 등록된 시험지가 없습니다 — <b>+ 시험지 등록</b></span>
                  : weeks.map((w) => {
                    const on = w === curWeek;
                    const n = weekTests.filter((t) => t.week_start === w).length;
                    return (
                      <button key={w} onClick={() => pickWeek(w)} title={waWeekSpan(w)}
                        style={{ flex: 'none', border: 'none', borderBottom: '2px solid ' + (on ? K.ink : 'transparent'), cursor: 'pointer', fontFamily: 'inherit',
                          borderRadius: 0, padding: '10px 0 8px', fontSize: '13.5px', whiteSpace: 'nowrap',
                          fontWeight: on ? 500 : 400, background: 'transparent', color: on ? K.text : K.muted, transition: K.ease }}>
                        {subject === '수학' && mfDateMode(mtype) === 'month' ? mfShortLabel(weekTests.find((t) => t.week_start === w)) : waWeekName(w)}{n > 1 && <span style={{ marginLeft: '5px', fontSize: '12px', color: K.muted }}>{n}</span>}
                      </button>
                    );
                  })}
              </div>
              {/* 그 주에 시험지가 여럿이면 하나를 더 고른다(수준별 상·하 등 — 사장님 2026-10-25) */}
              {inWeek.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', padding: '10px 20px 0' }}>
                  <span style={{ flex: 'none', fontSize: '12px', color: K.muted, marginRight: '2px' }}>시험지</span>
                  {inWeek.map((t) => {
                    const on = t.id === testId;
                    return (
                      <button key={t.id} onClick={() => setTestId(on ? null : t.id)} title={t.title}
                        style={{ flex: 'none', border: '1px solid ' + (on ? K.ink : K.control), cursor: 'pointer', fontFamily: 'inherit',
                          borderRadius: '6px', padding: '5px 12px', fontSize: '13px', whiteSpace: 'nowrap',
                          fontWeight: on ? 500 : 400, background: on ? K.active : 'transparent', color: on ? K.text : K.muted, transition: K.ease }}>
                        {testLabel(t)}
                        <span style={{ marginLeft: '6px', fontSize: '11px', color: K.muted, fontWeight: 400 }}>{(t.item_count || 0) + '문항'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div style={{ padding: '10px 20px 16px', fontSize: '13px', color: K.muted, display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', minHeight: '20px' }}>
                {test && <b style={{ color: K.text }}>{test.title}</b>}
                {test && !!test.item_count && <span style={tagS}>{test.item_count}문항</span>}
                {test && test.source === 'pdf' && <span style={tagS}>PDF</span>}
                {test && !!test.teacher && <span style={tagS}>{test.teacher}T</span>}
                {test && !!test.range_text && <span style={tagS}>{test.range_text}</span>}
                {test && <span>{waWeekSpan(test.week_start)}</span>}
              </div>
            </div>

            {/* 큰 숫자 — 가장 중요한 값을 가장 크게 */}
            {test && (
              // 시안 .kpis: 한 장의 띠에 같은 폭 칸 다섯 개(응시·평균·최고·최저·미응시). 숫자는 전부 먹, 30px 400
              <div style={Object.assign({}, card, { display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' })}>
                {[
                  { k: '응시', v: st.n, small: st.total ? '/ ' + st.total : '', sub: st.total ? Math.round(st.n * 100 / st.total) + '%' + (st.off ? ' · 제외 ' + st.off : '') + (leftRows.length ? ' · 옮기거나 그만둔 ' + leftRows.length + '명 포함' : '') : '' },
                  { k: '반 평균', v: st.avg == null ? '—' : st.avg, sub: (st.avg != null && prevAvg != null) ? (st.avg >= prevAvg ? '지난 시험보다 ▲ ' : '지난 시험보다 ▼ ') + Math.abs(Math.round((st.avg - prevAvg) * 10) / 10) : (prevTest ? '지난 시험 기록 없음' : '첫 시험') },
                  { k: '최고', v: st.hi == null ? '—' : st.hi, sub: whoGot(st.hi) },
                  { k: '최저', v: st.lo == null ? '—' : st.lo, sub: whoGot(st.lo) },
                  { k: '미응시', v: st.blank, sub: missNames.slice(0, 3).join(' · ') + (missNames.length > 3 ? ' 외 ' + (missNames.length - 3) : '') || (st.off ? '제외 ' + st.off + '명' : '') },
                ].map((c, i) => (
                  <div key={c.k} style={{ padding: headCompact ? '14px 12px' : '16px 20px', minWidth: 0, borderLeft: i ? '1px solid ' + K.rule : 'none' }}>
                    <div style={{ fontSize: '13px', color: K.muted }}>{c.k}</div>
                    <div style={kpiNum}>{c.v}{c.small && <small style={{ fontSize: '16px', color: K.muted, marginLeft: '4px' }}>{c.small}</small>}</div>
                    {/* 보조 글자는 두 줄까지 보이고(좁은 창에서 '지난 시험보…'처럼 잘리던 것), 넘치면 마우스를 올려 전체를 본다 */}
                    <div title={c.sub || undefined} style={{ fontSize: '12px', lineHeight: '16px', marginTop: '4px', color: K.muted, minHeight: '16px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'keep-all' }}>{c.sub}</div>
                  </div>
                ))}
              </div>
            )}

            {/* 탭 */}
            <div style={card}>
              <div style={{ display: 'flex', gap: '22px', borderBottom: '1px solid ' + K.border, padding: '0 20px' }}>
                {/* 수학은 유형 분석 탭이 없다(2026-11-30 사장님 — "수학은 유형을 우리가 알 수 없으니 유형분포 없애야") — PDF 시험지라 문항 유형이 없어 전부 '기타' 로만 모였다 */}
                {[['scores', '이번 시험'], ['trend', '성적 추이']].concat(subject === '수학' ? [] : [['types', '유형 분석']]).map(([k, label]) => (
                  <button key={k} onClick={() => setTab(k)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit',
                    padding: '13px 0 10px', fontSize: '14px', marginBottom: '-1px',
                    color: tab === k ? K.text : K.muted, fontWeight: tab === k ? 500 : 400, transition: K.ease,
                    borderBottom: '2px solid ' + (tab === k ? K.ink : 'transparent') }}>{label}</button>
                ))}
              </div>

              {/* ① 이번 시험 */}
              {tab === 'scores' && (!test ? <div style={emptyS}>위에서 주차를 고르세요.</div> : (
                <React.Fragment>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={tableS}>
                      <thead>
                        <tr style={{ color: K.muted, fontSize: '12px', textAlign: 'left' }}>
                          <th style={{ padding: '10px 12px', width: '34px', fontWeight: 400 }}>#</th>
                          <th style={thSort} onClick={() => sortHead('name')}>학생{sortMark('name')}</th>
                          <th style={thSort} onClick={() => sortHead('score')}>점수{sortMark('score')}</th>
                          <th style={thSort} onClick={() => sortHead('wrong')}>틀린 문항{sortMark('wrong')}</th>
                          <th style={{ padding: '10px 12px', width: '170px', fontWeight: 400 }}>채점</th>
                          <th style={{ padding: '10px 12px', width: '74px', fontWeight: 400 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => {
                          const ws = Array.isArray(r.wrong) ? r.wrong : [];
                          const head = sortKey === 'name' && (i === 0 || rows[i - 1].klass !== r.klass) && testCls.length > 1;
                          const n = r.score === '' || r.score == null ? null : Number(r.score);
                          const editing = editCell === r.klass + '|' + r.student;
                          return (
                            <React.Fragment key={r.klass + '|' + r.student}>
                              {head && <tr><td colSpan={6} style={{ background: K.ground, borderTop: '1px solid ' + K.border, padding: '6px 12px', fontSize: '12px', fontWeight: 500, color: K.muted }}>{r.klass}</td></tr>}
                              <tr style={r.excluded ? { opacity: 0.45 } : null}>
                                <td style={tdS(K.muted)}>{r.excluded ? '' : i + 1}</td>
                                <td style={Object.assign({}, tdS(n == null ? K.muted : K.text), { fontWeight: n == null ? 400 : 500, whiteSpace: 'nowrap' })}>{r.student}{r.oldKlass && <span title={r.oldKlass + '에서 본 시험입니다 — 이 반 평균에는 넣지 않습니다'} style={oldTag}>예전 반</span>}</td>
                                <td style={tdS(K.text)}>
                                  {r.excluded ? <span style={{ color: K.muted }}>—</span> : editing ? (
                                    <input autoFocus style={Object.assign({}, inputS, { width: '66px', textAlign: 'right' })} value={r.score} inputMode="decimal"
                                      onChange={(e) => setScore(kOf(r), r.student, 'score', e.target.value)}
                                      onBlur={() => setEditCell('')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setEditCell(''); }} />
                                  ) : (
                                    <button onClick={() => setEditCell(r.klass + '|' + r.student)} title="눌러서 고치기"
                                      style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: '2px 4px', borderRadius: '6px',
                                        fontSize: '14px', fontWeight: 400, fontVariantNumeric: 'tabular-nums', transition: K.ease,
                                        color: n == null ? K.muted : K.text }}>
                                      {n == null ? '—' : r.score}
                                    </button>
                                  )}
                                </td>
                                <td style={tdS(K.text)}>
                                  {r.excluded ? <span style={{ color: K.muted }}>—</span> : !ws.length ? <span style={{ color: K.muted }}>{r.graded_at ? '없음' : '—'}</span> : (
                                    <button onClick={() => setWrongOf(r)} title="눌러서 유형까지 보기"
                                      style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: '13.5px', textAlign: 'left', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 6px', fontVariantNumeric: 'tabular-nums' }}>
                                      {/* 시안: 빨간 알약 대신 개수(먹) + 번호(회색 글자) */}
                                      <span style={{ color: K.text, marginRight: '4px' }}>{ws.length}개</span>
                                      {ws.slice(0, 8).map((w, j) => (
                                        <span key={j} style={{ color: K.muted }}>{w.no}</span>
                                      ))}
                                      {ws.length > 8 && <span style={{ color: K.muted }}>+{ws.length - 8}</span>}
                                    </button>
                                  )}
                                </td>
                                <td style={tdS(K.text)}>
                                  {r.excluded ? <span style={pillS(K.muted, dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)')}>이 시험지 대상 아님</span>
                                    : r.graded_at ? (
                                    <span style={pillS(K.muted)}>링크 · {waWhen(r.graded_at)}</span>
                                  ) : waReopened(r) ? <span style={pillS(K.text)}>이어서 푸는 중</span>
                                  : n != null ? <span style={pillS(K.muted, dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)')}>직접 입력</span>
                                    : <span style={pillS(K.muted)}>미응시</span>}
                                </td>
                                <td style={Object.assign({}, tdS(K.text), { whiteSpace: 'nowrap' })}>
                                  {/* 한 반 안에서도 수준별로 시험지를 다르게 낸다 — 이 시험지를 안 보는 학생을 뺀다. */}
                                  <button onClick={() => toggleExcl(r)} title={r.excluded ? '이 시험지 대상으로 되돌리기' : '이 시험지 대상에서 빼기 — 평균·응시에서 빠지고 채점 링크에도 안 뜹니다'}
                                    style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '14px', padding: '2px 6px', borderRadius: '6px', color: r.excluded ? K.text : K.muted, transition: K.ease }}>{r.excluded ? '↩' : '⊘'}</button>
                                  {/* 제출한 학생만 — 이어서 풀게 다시 연다(고른 답은 그대로). 줄 높이를 늘리지 않으려고 ⊘·✎ 옆에 둔다 */}
                                  {r.graded_at && r.s_id && !r.excluded && <button onClick={() => reopen(r)} aria-label="이어서 풀게 하기" title="이어서 풀게 하기 — 이 학생이 이 시험을 다시 열어 안 고른 문항을 마저 풉니다. 전에 고른 답은 그대로 남고 바꿀 수 없습니다"
                                    style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '15px', padding: '2px 6px', borderRadius: '6px', color: K.muted, transition: K.ease }}>↻</button>}
                                  <button onClick={() => setMemoOf(r)} title={r.note || '메모'}
                                    style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '15px', padding: '2px 6px', borderRadius: '6px', color: r.note ? K.text : K.muted, transition: K.ease }}>✎</button>
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* 많이 틀린 문항 — 순서대로(2026-10-29 사장님). 번호를 누르면 그 문항이 양식 그대로 뜬다. */}
                  {missRows.length > 0 && (
                    <div style={{ margin: '0 20px', padding: '16px 0 4px', borderTop: '1px solid ' + K.border }}>
                      <div style={{ fontSize: '14px', fontWeight: 500, marginBottom: '8px' }}>
                        많이 틀린 문항 
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {missRows.map((m, mi) => {
                          const pct = Math.round(m.n * 100 / gradedRows.length);
                          const col = mi === 0 ? K.ink : K.grey;   // 시안: 1위만 먹, 나머지 회색 — 빨강·주황 없음
                          return (
                            <button key={m.no} onClick={() => openItem(m.no, { who: m.who })} title="눌러서 문항 보기"
                              style={{ display: 'grid', gridTemplateColumns: '44px 54px minmax(0,1fr) 110px', alignItems: 'center', gap: '10px', height: '32px', padding: '0 6px',
                                border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', color: K.text, textAlign: 'left', borderRadius: '6px' }}>
                              <span style={{ fontSize: '13.5px', fontWeight: 400, color: K.text, fontVariantNumeric: 'tabular-nums' }}>{m.no}번</span>
                              <span style={{ fontSize: '12px', color: K.muted }}>{m.type || '—'}</span>
                              <span style={{ height: '2px', borderRadius: 0, background: K.raised, overflow: 'hidden' }}>
                                <span style={{ display: 'block', height: '100%', width: pct + '%', borderRadius: 0, background: col }}></span>
                              </span>
                              <span style={{ fontSize: '13px', color: K.muted, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{m.n}명 · {pct}%</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* 같은 주에 그 반 시험지가 따로 있으면(수준별) '등록되지 않은 반' 이 아니다 — 갈라서 알리고 바로 옮겨 가게 한다 */}
                  {offCls.filter((c) => otherOf(c)).map((c) => {
                    const o = otherOf(c);
                    return (
                      <div key={c.c_id} style={{ margin: '10px 20px 0', padding: '10px 12px', borderRadius: '6px', fontSize: '13px', lineHeight: 1.6,
                        background: K.ground, border: '1px solid ' + K.border, color: K.text, display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ marginRight: 'auto' }}><b>{c.name}</b> 은(는) 이 주에 다른 시험지(<b>{testLabel(o)}</b>)를 봤습니다 — 이 표에서는 뺐습니다.</span>
                        <button onClick={() => setTestId(o.id)}
                          style={{ flex: 'none', border: '1px solid ' + K.control, background: K.surface, color: K.text, borderRadius: '6px', padding: '4px 10px', fontSize: '12.5px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', transition: K.ease }}>
                          그 시험지 보기
                        </button>
                      </div>
                    );
                  })}
                  {offCls.some((c) => !otherOf(c)) && (
                    <div style={{ margin: '10px 20px 0', padding: '10px 12px', borderRadius: '6px', fontSize: '13px', lineHeight: 1.6,
                      background: K.ground, border: '1px solid ' + K.control, color: K.text }}>
                      <b style={{ color: K.warn }}>{offCls.filter((c) => !otherOf(c)).map((c) => c.name).join(' · ')}</b> 은(는) 이 시험지가 등록되지 않은 반입니다 — 명단에서 뺐습니다.
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 20px', marginTop: '8px', borderTop: '1px solid ' + K.rule }}>
                    {/* 저장 버튼은 없다 — 바뀌는 대로 바로 저장한다(사장님 2026-10-25). */}
                    {saveState === 'saving' ? <span style={{ fontSize: '12px', color: K.muted }}>저장 중…</span>
                      : saveState === 'saved' ? <span style={{ fontSize: '12px', color: K.muted }}>✓ 저장됨{savedAt.current ? ' ' + savedAt.current : ''}</span>
                      : saveState ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '12px', color: K.neg }}>저장하지 못했습니다 — {saveState}</span>
                          <button style={btnS(true)} onClick={flushSave}>다시 시도</button>
                        </span>
                      ) : null}
                  </div>
                </React.Fragment>
              ))}

              {/* ② 성적 추이 */}
              {tab === 'trend' && (!trendTests.length ? <div style={emptyS}>등록된 시험지가 없습니다.</div> : (
                <React.Fragment>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 20px 4px' }}>
                    <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} disabled={!retestCands().length} onClick={() => openRetest(null)}>오답 시험지 만들기</button>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={tableS}>
                      <thead>
                        <tr style={{ color: K.muted, fontSize: '12px', textAlign: 'left' }}>
                          <th style={{ padding: '10px 12px', width: '34px', fontWeight: 400 }}>#</th>
                          <th style={{ padding: '10px 12px', width: '110px', fontWeight: 400 }}>학생</th>
                          {trendTests.map((t, j) => trendTh((subject === '수학' ? mfShortLabel(t) : waWeekName(t.week_start)) + (extraIds[t.id] ? ' (예전 반)' : ''), j, t.id))}
                          {trendTh('평균', 'avg', 'avg')}
                        </tr>
                      </thead>
                      <tbody>
                        {trendSorted.map((r, i) => {
                          const head = (i === 0 || trendSorted[i - 1].klass !== r.klass) && testCls.length > 1;
                          const hasWrong = r.vs.some((v, j) => v != null) && hist.some((h) => h.klass === r.klass && h.student === r.student && !h.excluded && Array.isArray(h.wrong) && h.wrong.length)
                            || Object.keys(movedBy[r.s_id] || {}).some((id) => (movedBy[r.s_id][id].wrong || []).length > 0);
                          return (
                            <React.Fragment key={r.klass + '|' + r.student}>
                              {head && <tr><td colSpan={trendTests.length + 3} style={{ background: K.ground, borderTop: '1px solid ' + K.border, padding: '6px 12px', fontSize: '12px', fontWeight: 500, color: K.muted }}>{r.klass}</td></tr>}
                              <tr>
                                <td style={tdS(K.muted)}>{i + 1}</td>
                                <td style={Object.assign({}, tdS(K.text), { fontWeight: 500, whiteSpace: 'nowrap' })}>
                                  {/* 이름을 누르면 그 학생의 오답 시험지 창 — 채점 링크로 채점한 기록이 있는 학생만 */}
                                  {hasWrong
                                    ? <button onClick={() => openRetest(r.klass, r.student)} title="눌러서 오답 시험지 만들기"
                                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 500, color: K.text, padding: 0, textDecoration: 'underline', textDecorationColor: K.control, textUnderlineOffset: '3px', transition: K.ease }}>{r.student}</button>
                                    : r.student}
                                </td>
                                {r.vs.map((v, j) => <td key={j} style={Object.assign({}, tdS(K.text), r.mv[j] ? { whiteSpace: 'nowrap' } : null)} title={r.mv[j] ? r.mv[j] + '에서 본 시험' : extraIds[trendTests[j].id] ? '이 반 시험이 아님' : r.na[j] ? '첫 수업 전 시험' : undefined}>{r.na[j] ? '' : waHeat(v, dark, T)}{r.mv[j] && <span style={oldTag}>예전 반</span>}</td>)}
                                <td style={Object.assign({}, tdS(K.text), { fontWeight: 500, fontVariantNumeric: 'tabular-nums' })}>{r.avg == null ? '—' : r.avg}</td>
                              </tr>
                            </React.Fragment>
                          );
                        })}
                        <tr>
                          <td style={{ padding: '11px 12px', borderTop: '1px solid ' + K.control }}></td>
                          <td style={{ padding: '11px 12px', borderTop: '1px solid ' + K.control, fontWeight: 500 }}>반 평균</td>
                          {weekAvg.map((v, j) => <td key={j} style={{ padding: '11px 12px', borderTop: '1px solid ' + K.control, fontWeight: 500, color: K.hue, fontVariantNumeric: 'tabular-nums' }}>{v == null ? (extraIds[trendTests[j].id] ? '' : '—') : v}</td>)}
                          <td style={{ padding: '11px 12px', borderTop: '1px solid ' + K.control }}></td>
                        </tr>
                        <tr>
                          <td style={tdS(K.muted)}></td>
                          <td style={Object.assign({}, tdS(K.muted), { fontSize: '12px' })}>응시</td>
                          {/* 분모 = 그 시험 대상 — 첫 수업 전 학생(빈칸)은 뺀다 */}
                          {weekTook.map((v, j) => <td key={j} style={Object.assign({}, tdS(K.muted), { fontSize: '12px', fontVariantNumeric: 'tabular-nums' })}>{extraIds[trendTests[j].id] ? '' : v + '/' + (v + trendRows.filter((r) => r.vs[j] == null && !r.na[j]).length)}</td>)}
                          <td style={tdS(K.text)}></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </React.Fragment>
              ))}

              {/* ③ 유형 분석 */}
              {tab === 'types' && subject !== '수학' && (!typeRows.length ? <div style={emptyS}>아직 모인 오답이 없습니다. 학생이 채점 링크로 채점하면 유형이 쌓입니다.</div> : (
                <React.Fragment>
                  <div style={{ display: 'flex', gap: '24px', padding: '16px 20px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 380px', minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 500, marginBottom: '10px' }}>
                        이 반이 자주 틀리는 유형 <span style={{ fontWeight: 400, color: K.muted }}>· 시험 {weekTests.length}회 · 오답 {wrongTotal}개</span>
                      </div>
                      {typeRows.map((t, ti) => {
                        const pct = Math.round(t.n * 1000 / wrongTotal) / 10;
                        const w = Math.round(t.n * 100 / typeRows[0].n);
                        const col = ti === 0 ? K.hue : K.grey;   // 1위만 파랑(핵심 데이터), 나머지 회색
                        return (
                          <div key={t.type} style={{ display: 'grid', gridTemplateColumns: '54px minmax(0,1fr) 92px', alignItems: 'center', gap: '10px', padding: '5px 0' }}>
                            <span style={{ fontSize: '13px' }}>{t.type}</span>
                            <span style={{ height: '8px', borderRadius: 0, background: K.raised, overflow: 'hidden' }}>
                              <span style={{ display: 'block', height: '100%', width: w + '%', borderRadius: 0, background: col }}></span>
                            </span>
                            <span style={{ fontSize: '12.5px', color: K.muted, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct}% · {t.n}개</span>
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ flex: '0 1 300px', minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 500, marginBottom: '10px' }}>{topType + waJosa(topType, '을', '를')} 자주 틀리는 학생</div>
                      {!topTypeStudents.length ? <div style={{ fontSize: '12.5px', color: K.muted }}>없음</div> : topTypeStudents.map((s) => (
                        <div key={s.student} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', padding: '3px 0' }}>
                          <span style={{ fontWeight: 500 }}>{s.student}</span>
                          <span style={{ marginLeft: 'auto', color: K.text, fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{s.n}회</span>
                        </div>
                      ))}
                      <div style={{ fontSize: '14px', fontWeight: 500, margin: '18px 0 10px' }}>점수가 떨어지고 있는 학생</div>
                      {!dropping.length ? <div style={{ fontSize: '12.5px', color: K.muted }}>없음</div> : dropping.map((s) => (
                        <div key={s.student} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', padding: '3px 0' }}>
                          <span style={{ fontWeight: 500 }}>{s.student}</span>
                          <span style={{ color: K.muted, fontSize: '12px' }}>처음 대비</span>
                          <span style={{ marginLeft: 'auto', color: K.neg, fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{s.d}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </React.Fragment>
          )}
        </div>
      </div>

      {/* 메모 — 표에서는 ✎ 하나뿐이다. 거의 안 쓰는 칸이 화면을 먹지 않게. */}
      {memoOf && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }} onClick={() => setMemoOf(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '380px', maxWidth: '92vw', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: '8px', padding: '18px 20px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <div style={{ fontSize: '16px', fontWeight: 500 }}>{memoOf.student}</div>
            <div style={{ fontSize: '12px', color: K.muted, marginBottom: '12px' }}>{memoOf.klass}</div>
            <textarea autoFocus value={(scores[kOf(memoOf) + '|' + memoOf.student] || {}).note || ''}
              onChange={(e) => setScore(kOf(memoOf), memoOf.student, 'note', e.target.value)}
              placeholder="상담 때 쓸 메모"
              style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box', minHeight: '96px', resize: 'vertical', lineHeight: 1.5 })} />
            <div style={{ display: 'flex', marginTop: '14px' }}>
              
              <button style={Object.assign({}, btnS(true), { marginLeft: 'auto' })} onClick={() => setMemoOf(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}

      {/* 휴지통 — 지워진 시험지와 그때의 성적을 통째로 들고 있다 */}
      {trash && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }} onClick={() => setTrash(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '560px', maxWidth: '92vw', maxHeight: '76vh', overflow: 'auto', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: '8px', padding: '18px 20px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <div style={{ fontSize: '16px', fontWeight: 500, marginBottom: '2px' }}>휴지통</div>
            {!trash.length ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: K.muted, fontSize: '13px' }}>비어 있습니다.</div>
            ) : trash.map((row) => {
              const t = row.test || {};
              const n = Array.isArray(row.scores) ? row.scores.length : 0;
              return (
                <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderTop: '1px solid ' + K.rule }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13.5px', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || '(이름 없음)'}</div>
                    <div style={{ fontSize: '12px', color: K.muted, marginTop: '2px' }}>
                      {(t.week_start || '') + ' · ' + (t.item_count || 0) + '문항 · 성적 ' + n + '줄'}
                      {' · '}{waWhen(row.deleted_at)} {row.deleted_by || '(알 수 없음)'} 지움
                    </div>
                  </div>
                  <button style={btnS(true)} disabled={busy} onClick={() => restore(row)}>되돌리기</button>
                </div>
              );
            })}
            <div style={{ display: 'flex', marginTop: '16px' }}>
              <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} onClick={() => setTrash(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}

      {/* 틀린 문항 — 채점 링크로 들어온 줄만 가진다(학생이 폰에서 넣은 답으로 서버가 매긴 것) */}
      {wrongOf && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }} onClick={() => setWrongOf(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '440px', maxWidth: '92vw', maxHeight: '76vh', overflow: 'auto', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: '8px', padding: '18px 20px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '2px' }}>
              <span style={{ fontSize: '16px', fontWeight: 500 }}>{wrongOf.student}</span>
              <span style={{ fontSize: '12px', color: K.muted }}>{wrongOf.klass}</span>
              <span style={{ marginLeft: 'auto', fontSize: '16px', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: K.text }}>{wrongOf.score}</span>
            </div>
            <div style={{ fontSize: '12px', color: K.muted, marginBottom: '14px' }}>
              틀린 {(wrongOf.wrong || []).length}문항{wrongOf.graded_at ? ' · 학생이 ' + waWhen(wrongOf.graded_at) + ' 채점' : ''}
            </div>

            {/* 유형별로 몇 개를 틀렸나 — 월간 레포트가 보게 될 그 숫자다. 수학은 유형이 없어 안 그린다(2026-11-30) */}
            {subject !== '수학' && (function () {
              const by = {};
              (wrongOf.wrong || []).forEach((w) => { const k = w.type || '기타'; by[k] = (by[k] || 0) + 1; });
              const ks = Object.keys(by).sort((x, y) => by[y] - by[x]);
              if (!ks.length) return null;
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '14px' }}>
                  {ks.map((k) => (
                    <span key={k} style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 400,
                      background: K.raised, color: K.text }}>{k} <span style={{ color: K.muted }}>{by[k]}</span></span>
                  ))}
                </div>
              );
            })()}

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ color: K.muted, fontSize: '12px', textAlign: 'left' }}>
                  <th style={{ padding: '6px 6px', width: '46px', fontWeight: 400 }}>문항</th>
                  <th style={{ padding: '6px 6px', width: '74px', fontWeight: 400 }}>유형</th>
                  <th style={{ padding: '6px 6px', width: '54px', fontWeight: 400 }}>정답</th>
                  <th style={{ padding: '6px 6px', fontWeight: 400 }}>학생 답</th>
                </tr>
              </thead>
              <tbody>
                {(wrongOf.wrong || []).map((w, i) => (
                  <tr key={i} style={{ borderTop: '1px solid ' + K.rule }}>
                    <td style={{ padding: '2px 0' }}>
                      {/* 번호를 누르면 그 문항만 양식 그대로 뜬다(2026-10-29 사장님) */}
                      <button onClick={() => openItem(w.no, { mine: w.mine, student: wrongOf.student })} title="눌러서 문항 보기"
                        style={{ border: '1px solid ' + K.control, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12.5px', fontWeight: 500, padding: '2px 8px', borderRadius: '4px', fontVariantNumeric: 'tabular-nums',
                          background: 'transparent', color: K.text, transition: K.ease }}>{w.no}</button>
                    </td>
                    <td style={{ padding: '5px 6px', color: K.muted }}>{w.type || '—'}</td>
                    <td style={{ padding: '5px 6px', color: K.text, fontWeight: 500 }}>{wtCirc(w.answer) || '—'}</td>
                    <td style={{ padding: '5px 6px', color: K.neg, fontWeight: 400 }}>{wtCirc(w.mine) || '안 품'}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
              <button style={btnS(true)} onClick={() => { const w = wrongOf; setWrongOf(null); openRetest(w.klass, w.student); }}>오답 시험지 만들기</button>
              <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} onClick={() => setWrongOf(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}

      {/* 오답 시험지 — 학생(여럿)·주차(여럿)·유형을 골라 틀린 문항만 모은다. 학생이 여럿이면 PDF 한 파일에 학생마다 한 벌 */}
      {retest && (() => {
        const cands = retestCands();
        const isOn = (c) => retest.students.indexOf(rkey(c)) >= 0;
        const chosen = cands.filter(isOn);
        const plan = retestPlan(retest);
        const nItems = plan.reduce((a, s) => a + s.picks.reduce((b, p) => b + p.wrong.length, 0), 0);
        // 주차마다: 고른 학생 가운데 기록이 있는 사람 수 · 오답 수
        const wk = trendTests.map((t) => {
          const who = chosen.filter((c) => c.by[t.id]);
          // 채점은 했는데 틀린 문항이 없는(100점) 학생 수 — '채점 기록 없음' 과 가른다
          const clean = chosen.filter((c) => !c.by[t.id] && ((movedAt(c.sid, t.id) || {}).graded_at || hist.some((h) => h.test_id === t.id && h.klass === c.klass && h.student === c.student && !h.excluded && h.graded_at))).length;
          return { t: t, who: who.length, clean: clean, n: who.reduce((a, c) => a + c.by[t.id].length, 0) };
        });
        const tc = {};   // 고른 학생·주차에서 틀린 유형 → 개수
        chosen.forEach((c) => trendTests.forEach((t) => {
          if (retest.tests.indexOf(t.id) < 0 || !c.by[t.id]) return;
          c.by[t.id].forEach((w) => { const k = w.type || '기타'; tc[k] = (tc[k] || 0) + 1; });
        }));
        const types = Object.keys(tc).sort((a, b) => tc[b] - tc[a]);
        const typeOn = (k) => !retest.types || retest.types.indexOf(k) >= 0;
        const set = (patch) => setRetest((r) => Object.assign({}, r, patch));
        const togStudent = (c) => set({ students: isOn(c) ? retest.students.filter((x) => x !== rkey(c)) : retest.students.concat(rkey(c)) });
        const togTest = (id) => set({ tests: retest.tests.indexOf(id) >= 0 ? retest.tests.filter((x) => x !== id) : retest.tests.concat(id) });
        const togType = (k) => {
          const cur = retest.types || types;
          const nx = cur.indexOf(k) >= 0 ? cur.filter((x) => x !== k) : cur.concat(k);
          set({ types: nx.length >= types.length ? null : nx });
        };
        const border = K.border;
        const secLabel = { fontSize: '12px', fontWeight: 400, color: K.muted, paddingTop: '7px' };
        const chip = (on, extra) => Object.assign({
          border: '1px solid ' + (on ? K.ink : K.control), cursor: 'pointer', fontFamily: 'inherit', padding: '5px 11px', borderRadius: '6px',
          fontSize: '13px', fontWeight: on ? 500 : 400, background: on ? K.ink : 'transparent', color: on ? K.inkText : K.muted, display: 'inline-flex', alignItems: 'center', gap: '5px', transition: K.ease,
        }, extra || {});
        const tiny = { border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px', color: K.text, padding: '0 4px', textDecoration: 'underline', textDecorationColor: K.control, textUnderlineOffset: '3px' };
        const box = (on, off) => ({ width: '16px', height: '16px', borderRadius: '4px', border: '1px solid ' + (on ? K.ink : (off ? border : K.control)), background: on ? K.ink : K.surface, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', transition: K.ease });
        const tick = <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={K.inkText} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"></path></svg>;
        const row = { display: 'grid', gridTemplateColumns: '52px 1fr', gap: '14px', padding: '14px 0', borderTop: '1px solid ' + border };
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }} onClick={() => setRetest(null)}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '600px', maxWidth: '94vw', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', overflow: 'hidden' }}>
              <div style={{ padding: '18px 22px 12px' }}>
                <div style={{ fontSize: '16px', fontWeight: 500 }}>오답 시험지</div>
              </div>

              <div style={{ padding: '0 22px', overflowY: 'auto', flex: 1 }}>
                {/* 학생 */}
                <div style={row}>
                  <div style={secLabel}>학생</div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '8px', fontSize: '12px', color: K.muted }}>
                      <span>{chosen.length}명 고름 · 채점 기록이 있는 학생 {cands.length}명</span>
                      <span style={{ marginLeft: 'auto' }}>
                        <button style={tiny} onClick={() => set({ students: cands.map(rkey) })}>전체</button>
                        <button style={tiny} onClick={() => set({ students: [] })}>해제</button>
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {cands.map((c) => {
                        const n = Object.keys(c.by).reduce((a, id) => a + c.by[id].length, 0);
                        return (
                          <button key={rkey(c)} onClick={() => togStudent(c)} style={chip(isOn(c))} title={c.klass}>
                            {c.student}<span style={{ fontWeight: 500, opacity: 0.75, fontSize: '11.5px' }}>{n}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 주차 */}
                <div style={row}>
                  <div style={secLabel}>주차</div>
                  <div style={{ border: '1px solid ' + border, borderRadius: '6px', overflow: 'hidden' }}>
                    {wk.map((w, i) => {
                      const off = !w.who;
                      const on = !off && retest.tests.indexOf(w.t.id) >= 0;
                      return (
                        <div key={w.t.id} onClick={() => !off && togTest(w.t.id)}
                          style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px', borderTop: i ? '1px solid ' + border : 'none', cursor: off ? 'default' : 'pointer', opacity: off ? 0.5 : 1, background: on ? K.active : 'transparent', transition: K.ease }}>
                          <span style={box(on, off)}>{on && tick}</span>
                          <span style={{ fontWeight: 500, whiteSpace: 'nowrap', minWidth: '56px' }}>{waWeekName(w.t.week_start)}</span>
                          <span style={{ fontSize: '12px', color: K.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{testLabel(w.t)}</span>
                          <span style={{ fontSize: '12px', color: K.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                            {off ? (w.t.source === 'pdf' && !w.t.crop ? 'PDF 시험지 · 문항을 못 모읍니다' : w.clean ? (chosen.length > 1 ? w.clean + '명 채점 · ' : '') + '틀린 문항 없음' : '채점 기록 없음') : (chosen.length > 1 ? w.who + '명 · ' : '') + '오답 ' + w.n + '문항'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 유형 */}
                {types.length > 0 && subject !== '수학' && (
                  <div style={row}>
                    <div style={secLabel}>유형</div>
                    <div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {types.map((k) => (
                          <button key={k} onClick={() => togType(k)} style={chip(typeOn(k))}>
                            {k}<span style={{ fontWeight: 500, opacity: 0.75, fontSize: '11.5px' }}>{tc[k]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 옵션 */}
                <div style={row}>
                  <div style={secLabel}>정답지</div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', cursor: 'pointer' }} onClick={(e) => { e.preventDefault(); set({ withAnswers: !retest.withAnswers }); }}>
                    <span style={box(!!retest.withAnswers, false)}>{retest.withAnswers && tick}</span>
                    <span>맨 뒤에 정답·해설을 붙인다 </span>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '14px 22px 18px', borderTop: '1px solid ' + border, background: K.ground }}>
                <span style={{ fontSize: '13px', fontWeight: 500, color: nItems ? K.text : K.muted }}>
                  {nItems ? (plan.length > 1 ? plan.length + '명 · ' : '') + nItems + '문항' : '고른 문항이 없습니다'}
                </span>
                {nItems > 0 && plan.length > 1 && <span style={{ fontSize: '12px', color: K.muted }}>· PDF 한 파일</span>}
                <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} onClick={() => setRetest(null)}>닫기</button>
                <button style={btnS(false)} disabled={busy || !nItems} onClick={() => buildRetest(false)}>{busy ? '여는 중…' : '시험지 보기'}</button>
                <button style={btnS(true)} disabled={busy || !nItems} onClick={() => buildRetest(true)}>PDF 다운로드</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 문항 하나 — 시험지와 똑같은 평가원 양식(13-weekly.js 의 wtItemParts)으로 그린다. 흰 종이 위 검정 글자라 다크 모드에서도 종이색 그대로. */}
      {itemPop && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} onClick={() => setItemPop(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '520px', maxWidth: '92vw', maxHeight: '84vh', overflow: 'auto', background: '#fff', color: '#000', borderRadius: '8px', padding: '20px 24px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <style>{WT_CSS}</style>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '12px', fontFamily: 'inherit' }}>
              <span style={{ fontSize: '15px', fontWeight: 700 }}>{itemPop.no}번</span>
              {itemPop.type && <span style={{ fontSize: '12px', color: '#6e6e73' }}>{itemPop.type}</span>}
              <span style={{ marginLeft: 'auto', fontSize: '12px', color: '#6e6e73' }}>{test ? testLabel(test) : ''}</span>
            </div>
            <div className="wt" style={{ fontSize: '13.6px' }}>
              {wtItemParts(itemPop.it, itemPop.no)}
            </div>
            <div style={{ borderTop: '1px solid rgba(0,0,0,0.1)', marginTop: '6px', paddingTop: '12px', fontSize: '13px', lineHeight: 1.7, fontFamily: 'inherit' }}>
              <div><span style={{ color: '#6e6e73', marginRight: '8px' }}>정답</span><b style={{ color: '#1a7f37' }}>{wtCirc(itemPop.answer) || '—'}</b>
                {itemPop.student && <React.Fragment><span style={{ color: '#6e6e73', margin: '0 8px 0 18px' }}>{itemPop.student} 답</span><b style={{ color: '#e03131' }}>{wtCirc(itemPop.mine) || '안 품'}</b></React.Fragment>}
              </div>
              {itemPop.who && (
                <div style={{ marginTop: '4px' }}><span style={{ color: '#6e6e73', marginRight: '8px' }}>틀린 학생 {itemPop.who.length}명</span>{itemPop.who.join(' · ')}</div>
              )}
              {itemPop.it.explanation && <div style={{ marginTop: '6px', color: '#3a3a3c' }}><span style={{ color: '#6e6e73', marginRight: '8px' }}>해설</span>{itemPop.it.explanation}</div>}
            </div>
            <div style={{ display: 'flex', marginTop: '14px' }}>
              <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} onClick={() => setItemPop(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}

      {/* 수학 PDF 문항 자리 고치기 — 등록 창 위에 뜬다 */}
      {editTest && cropEd && pdf && pdf !== 'busy' && pdf.crop && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 120 /* 왼쪽 레일(90) 위 */, background: K.ground, color: K.text, display: 'flex', flexDirection: 'column', fontFamily: TT_FONT }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 20px', borderBottom: '1px solid ' + K.border, background: K.surface, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '14px', fontWeight: 600 }}>문항 자리</span>
            <span style={{ fontSize: '12.5px', color: K.muted }}>{pdf.crop.boxes.length + '문항'}</span>
            <button style={Object.assign({}, btnS(true), { marginLeft: 'auto' })} onClick={() => setCropEd(false)}>완료</button>
          </div>
          <div style={{ flex: 1, overflow: 'auto', padding: '16px 0 40px' }}>
            <McEditor pages={pdf.crop.pages} boxes={pdf.crop.boxes} onChange={setBoxes} K={K} />
          </div>
        </div>
      )}

      {/* 시험 만들기/고치기 */}
      {editTest && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }}>
          <div style={{ width: (pdf && pdf !== 'busy') ? '600px' : '420px', maxWidth: '92vw', maxHeight: '92vh', overflowY: 'auto', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: '8px', padding: '18px 20px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <div style={{ fontSize: '16px', fontWeight: 500, marginBottom: '14px' }}>{editTest.id ? '시험지 고치기' : '시험지 등록'}</div>
            <div style={{ marginBottom: '12px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>
                시험지 파일 (.hwpx · 수학은 .pdf){!editTest.id && <b style={{ color: K.neg }}> · 필수</b>}
              </span>
              <input type="file" accept=".hwpx,.pdf" style={{ fontSize: '12.5px', fontFamily: 'inherit', color: K.text }}
                onChange={(e) => readHwpx(e.target.files && e.target.files[0])} />
              {pdf === 'busy' && <div style={{ marginTop: '6px', fontSize: '12.5px', color: K.muted }}>{'문항을 찾는 중…' + (pdfStep ? ' ' + pdfStep : '')}</div>}
              {pdf && pdf !== 'busy' && (() => {
                // PDF 시험지(수학) — 문항을 쪼개지 않는다. 문항 수를 적고 정답표를 채운다(①~⑤ 객관식만 — 서답형은 받지 않는다, 2026-11-12 사장님).
                const setItems = (items) => setPdf(Object.assign({}, pdf, { items }));
                const setN = (v) => { const n = Number(v) || 0; setEditTest((f) => Object.assign({}, f, { item_count: String(v) })); setItems(pdfItemsFor(n, pdf.items)); };
                const upd = (no, patch) => setItems(pdf.items.map((x) => x.no === no ? Object.assign({}, x, patch) : x));
                // 정답표의 번호 버튼은 **하나씩 켜고 끈다** — 복수정답(25 = ②·⑤)은 든 번호가 전부 켜진다.
                // 예전엔 '정답 == 그 번호' 일 때만 켜져서 복수정답 문항이 빈 줄로 보였고, 누르면 하나로 바뀌어 손으로는 둘을 넣을 수 없었다(2026-12-14 사장님).
                const ansHas = (a, k) => String(Number(a) || '').indexOf(String(k)) >= 0;
                const ansTog = (a, k) => {
                  const ds = String(Number(a) || '').split('').filter((d) => d >= '1' && d <= '5');
                  const at = ds.indexOf(String(k));
                  if (at >= 0) ds.splice(at, 1); else ds.push(String(k));
                  return Number(ds.sort().join('')) || 0;
                };
                const filled = pdf.items.filter((x) => x.answer).length;
                const cropOn = pdfCropOn(pdf);
                const fmNow = mfForm(editTest.form) ? editTest.form : mfDefaultForm(editTest.kind);
                const circBtn = (on) => ({ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid ' + (on ? K.ink : K.control), background: on ? K.ink : K.surface, color: on ? K.inkText : K.muted, cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', padding: 0, transition: K.ease });
                return (
                  <div style={{ marginTop: '6px', padding: '10px 12px', borderRadius: '6px', fontSize: '12.5px', lineHeight: 1.55, background: K.ground, border: '1px solid ' + K.border, color: K.text }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <b style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '180px' }}>{pdf.name}</b>
                      <span style={{ color: K.muted }}>{cropOn ? 'PDF 시험지 · 문항 잘라 넣기' : 'PDF 시험지 · 원본 양식'}</span>
                    </div>
                    {/* 문항 자르기(31-mathcrop.js, 2026-11-23 사장님) — 자리를 자동으로 찾고, 틀린 곳은 창을 열어 상자를 끌어 고친다 */}
                    {(pdf.crop || pdf.path) && (
                      <div style={{ margin: '8px 0 2px', padding: '8px 10px', borderRadius: '6px', background: K.surface, border: '1px solid ' + K.border }}>
                        {cropOn
                          ? <div><b>{pdf.items.length + '문항'}</b>{'을 잘랐습니다'}{pdf.ex && Object.keys(pdf.ex).length ? ' · 해설 ' + Object.keys(pdf.ex).length + '개' : ''}{pdf.read ? ' · 정답 ' + pdf.read + '개를 PDF 에서 읽었습니다' : (pdf.crop && pdf.found ? ' · 정답표는 찾지 못했습니다 — 아래에서 눌러 넣으세요' : '')}</div>
                          : <div style={{ color: K.muted }}>{pdf.crop && !pdf.found ? '문항 번호를 찾지 못했습니다 — 원본 양식(PDF 통째로)으로 등록하거나, 문항 자리를 직접 그릴 수 있습니다' : (() => {
                              // 문제 쪽 수 — 문항이 있는 마지막 쪽까지. 그 뒤에 쪽이 더 있으면 합본된 답지로 보고 내보낼 때 뺀다
                              const qp = (pdf.crop && mcQuestionPages(pdf.crop.boxes)) || pdf.qpages || 0, tot = pdf.crop ? pdf.crop.pages.length : 0;
                              const what = qp && tot && qp < tot ? '앞 ' + qp + '쪽(뒤 ' + (tot - qp) + '쪽 답지는 빼고)' : qp && !tot ? '앞 ' + qp + '쪽' : '전부';
                              return '원본 양식 · PDF ' + what;
                            })()}</div>}
                        {pdf.cropErr && <div style={{ color: K.neg }}>{'문항을 찾지 못했습니다 — ' + pdf.cropErr}</div>}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', flexWrap: 'wrap' }}>
                          <button onClick={() => { if (pdf.raw) setPdf(Object.assign({}, pdf, { raw: false })); openCropEd(); }} disabled={!!pdfStep}
                            style={{ border: '1px solid ' + K.control, background: 'transparent', color: K.text, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px', fontWeight: 500, borderRadius: '6px', padding: '4px 11px', transition: K.ease }}>{pdfStep || (cropOn ? '문항 자리 확인 · 고치기' : '문항 자리 직접 그리기')}</button>
                          {(pdf.crop || pdf.items.some((x) => Array.isArray(x.box))) && <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: K.muted, cursor: 'pointer' }}>
                            <input type="checkbox" style={{ accentColor: K.ink }} checked={!!pdf.raw} onChange={(e) => setPdf(Object.assign({}, pdf, { raw: e.target.checked }))} />
                            <span>원본 양식 사용</span>
                          </label>}
                          {cropOn && fmNow === 'mock' && <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: K.muted }}>
                            <span>풀이 자리</span>
                            <select style={Object.assign({}, inputS, { padding: '3px 8px', fontSize: '12px' })} value={String(pdf.gap == null ? 1 : pdf.gap)} onChange={(e) => setPdf(Object.assign({}, pdf, { gap: Number(e.target.value) }))}>
                              <option value="1">원본만큼</option><option value="0.5">절반</option><option value="0">없음</option>
                            </select>
                          </label>}
                        </div>
                      </div>
                    )}
                    {/* 수학 시험지 양식(37-mathforms.js, 2026-11-29 사장님 — "주간테스트에 양식 설정할 수 있게 해주고 이 5가지 양식 넣어") */}
                    {cropOn && (() => {
                      const setF = (patch) => setEditTest((f) => Object.assign({}, f, patch));
                      const guess = mfGuessTarget((editTest.class_ids || []).map((id) => (clsById.get(id) || {}).name));
                      const fld = (k, label, ph, grow) => (
                        <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: (grow || 1) + ' 1 0', minWidth: '90px' }}>
                          <span style={{ color: K.muted, fontSize: '12px' }}>{label}</span>
                          <input type="text" placeholder={ph} value={editTest[k] || ''} onChange={(e) => { const v = e.target.value; setF({ [k]: v }); }}
                            style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box', padding: '5px 8px', fontSize: '12.5px' })} />
                        </label>
                      );
                      const fam = (mfForm(fmNow) || {}).fam;
                      return (
                        <div style={{ margin: '8px 0 2px', padding: '8px 10px', borderRadius: '6px', background: K.surface, border: '1px solid ' + K.border }}>
                          <div style={{ color: K.muted }}>{'양식 — ' + (mfForm(fmNow) || {}).label}</div>
                          {fam !== 'mock' && (
                            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                              {fld('course', '과정', '예: 중등수학 1-1', 1.2)}
                              {fld('target', '대상', guess || '예: 예비중2', 0.8)}
                              {fld('madeBy', 'Made by (영문 이름)', '예: Hong Gil Dong', 1.4)}
                              {fam === 'test' && fld('minutes', '시간(분)', '비우면 빈칸', 0.7)}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0 6px' }}>
                      <span style={{ color: K.muted }}>문항 수</span>
                      {cropOn ? <b>{pdf.items.length}</b> : <input type="number" min="1" max="200" value={editTest.item_count} onChange={(e) => setN(e.target.value)}
                        style={Object.assign({}, inputS, { width: '72px' })} />}
                      <span style={{ color: K.muted }}>{'정답 ' + filled + ' / ' + pdf.items.length}</span>
                      <button onClick={() => setItems(pdf.items.map((x) => Object.assign({}, x, { answer: 0 })))}
                        style={{ marginLeft: 'auto', border: 'none', background: 'transparent', color: K.muted, cursor: 'pointer', fontFamily: 'inherit', fontSize: '12px' }}>정답표 비우기</button>
                    </label>
                    {pdf.items.length > 0 && (
                      <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 18px', paddingRight: '4px' }}>
                        {pdf.items.map((x) => (
                          <div key={x.no} style={{ display: 'flex', alignItems: 'center', gap: '4px', height: '32px' }}>
                            <span className="num" style={{ width: '26px', textAlign: 'right', color: K.muted, fontVariantNumeric: 'tabular-nums' }}>{x.no}</span>
                            {[1, 2, 3, 4, 5].map((k) => <button key={k} onClick={() => upd(x.no, { answer: ansTog(x.answer, k) })} style={circBtn(ansHas(x.answer, k))}>{WT_CIRC[k - 1]}</button>)}
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <input type="file" accept=".hwpx,.pdf" style={{ fontSize: '12px', fontFamily: 'inherit', color: K.text }} onChange={(e) => readAnswers(e.target.files && e.target.files[0])} />
                    </div>
                    {ansFile === 'busy' && <div style={{ marginTop: '4px', color: K.muted }}>읽는 중…</div>}
                    {ansFile && ansFile.error && <div style={{ marginTop: '4px', color: K.neg }}>{ansFile.error}</div>}
                    {ansFile && ansFile.matched != null && <div style={{ marginTop: '4px', color: ansFile.matched ? K.pos : K.neg }}>{ansFile.matched ? '✓ 정답 ' + ansFile.matched + '개를 채웠습니다' : '번호가 맞는 정답이 없습니다(' + ansFile.found + '개 찾음)'}</div>}
                  </div>
                );
              })()}
              {!!oldHwp && (
                <div style={{ marginTop: '8px', padding: '12px 14px', borderRadius: '6px', fontSize: '12.5px', lineHeight: 1.6,
                  background: K.surface, border: '1px solid ' + K.neg, color: K.text }}>
                  <div style={{ fontWeight: 700, color: K.neg, marginBottom: '2px' }}>한글 문서(.hwp)는 넣을 수 없습니다 — .hwpx 만 받습니다</div>
                  <div style={{ color: K.muted, marginBottom: '8px' }}>{oldHwp}</div>
                  <div style={{ fontWeight: 600, marginBottom: '4px' }}>한글에서 hwpx 로 저장한 뒤 다시 넣어 주세요</div>
                  <div style={{ paddingLeft: '2px' }}>
                    <div><b>1.</b> 한글에서 그 시험지를 엽니다</div>
                    <div><b>2.</b> <b>파일 → 다른 이름으로 저장</b></div>
                    <div><b>3.</b> 파일 형식에서 <b>한글 표준 (*.hwpx)</b> 선택</div>
                    <div><b>4.</b> 저장한 <b>.hwpx</b> 파일을 위에 다시 넣습니다</div>
                  </div>
                </div>
              )}
              {hwpx === 'busy' && <div style={{ marginTop: '6px', fontSize: '12.5px', color: K.muted }}>읽는 중…</div>}
              {hwpx && hwpx !== 'busy' && (
                <div style={{ marginTop: '6px', padding: '8px 10px', borderRadius: '6px', fontSize: '12.5px', lineHeight: 1.55,
                  background: K.ground, border: '1px solid ' + K.border, color: K.text }}>
                  <div><b>{hwpx.items.length}문항</b> · 정답 {hwpx.items.filter((x) => x.answer).length}개
                    {hwpx.items.filter((x) => x.aiFixed).length ? ' · AI가 고친 문항 ' + hwpx.items.filter((x) => x.aiFixed).length + '개' : ''}
                    {ansFile && ansFile.matched ? ' · 답지 따로 올림(' + ansFile.matched + '개)' : ''}</div>
                  {(() => {
                    // 스스로 검사 결과(17-hwpx.js 의 hxVerify) — 정답은 여기서 고르고, 구조 문제는 확인 표시를 받는다.
                    const hv0 = hxVerify(hwpx.items, { ansNos: hwpx.ansNos, diff: hwpx.splitDiff, aiErr: (ai && ai.error) || hwpx.splitErr });
                    // 정답을 하나도 못 찾았으면(답지가 따로인 시험지) '정답이 없습니다' 줄은 안 늘어놓는다 — 아래 '답지를 업로드해 주세요' 상자가 그 몫이다.
                    // 저장은 여전히 막힌다(saveTest 가 같은 검사를 다시 한다).
                    const anyAns = hwpx.items.some((x) => x.answer || x.ansConflict);
                    const hv = { answer: hv0.answer.filter((x) => anyAns || x.why !== '정답이 없습니다'), structure: hv0.structure };
                    if (!hv.answer.length && !hv.structure.length) return null;
                    const ansHas = (a, k) => String(Number(a) || '').indexOf(String(k)) >= 0;
                    const ansTog = (a, k) => {
                      const ds = String(Number(a) || '').split('').filter((d) => d >= '1' && d <= '5');
                      const at = ds.indexOf(String(k));
                      if (at >= 0) ds.splice(at, 1); else ds.push(String(k));
                      return Number(ds.sort().join('')) || 0;
                    };
                    const circBtn = (on) => ({ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid ' + (on ? K.ink : K.control), background: on ? K.ink : K.surface, color: on ? K.inkText : K.muted, cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', padding: 0, transition: K.ease });
                    const pick = (no, k) => setHwpx((h) => {
                      if (!h || h === 'busy') return h;
                      h.items.forEach((it) => { if (it.no === no) { it.answer = ansTog(it.ansConflict ? 0 : it.answer, k); delete it.ansConflict; } });
                      return Object.assign({}, h, { items: h.items.slice() });
                    });
                    const byNo = {};
                    hwpx.items.forEach((it) => { byNo[it.no] = it; });
                    return (
                      <div style={{ marginTop: '8px', padding: '10px 12px', borderRadius: '6px', lineHeight: 1.6, background: K.surface, border: '1px solid ' + K.neg }}>
                        {!!hv.answer.length && (
                          <div>
                            <div style={{ fontWeight: 700, color: K.neg }}>{'정답을 확인해 주세요 — ' + hv.answer.length + '문항'}</div>
                            {hv.answer.map((x) => (
                              <div key={'a' + x.no} style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px', flexWrap: 'wrap' }}>
                                <span className="num" style={{ width: '30px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{x.no + '번'}</span>
                                {[1, 2, 3, 4, 5].map((k) => <button key={k} onClick={() => pick(x.no, k)} style={circBtn(!byNo[x.no].ansConflict && ansHas(byNo[x.no].answer, k))}>{WT_CIRC[k - 1]}</button>)}
                                <span style={{ marginLeft: '6px', color: K.neg }}>{x.why}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {!!hv.structure.length && (
                          <div style={{ marginTop: hv.answer.length ? '10px' : 0 }}>
                            <div style={{ fontWeight: 700, color: K.neg }}>시험지 보기로 확인해 주세요</div>
                            {hv.structure.map((x, i) => <div key={'s' + i} style={{ color: K.neg }}>{(x.no ? x.no + '번 — ' : '') + x.why}</div>)}
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', cursor: 'pointer' }}>
                              <input type="checkbox" checked={!!hwpx.checked} onChange={(e) => { const v = e.target.checked; setHwpx((h) => (h && h !== 'busy') ? Object.assign({}, h, { checked: v }) : h); }} />
                              확인했습니다 — 이대로 등록합니다
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {hwpx.items.filter((x) => x.answer || !(x.choices || []).length).length < hwpx.items.length && (
                    <div style={{ marginTop: '8px', padding: '10px 12px', borderRadius: '6px', lineHeight: 1.6,
                      background: K.surface, border: '1px solid ' + K.control }}>
                      <div style={{ fontWeight: 700, color: K.warn }}>
                        {hwpx.items.filter((x) => x.answer).length
                          ? '답지가 일부만 합본되어 있습니다 — 답지를 업로드해 주세요'
                          : '답지가 합본되어 있지 않습니다 — 답지를 업로드해 주세요'}
                      </div>
                      <div style={{ color: K.muted, marginBottom: '6px' }}>
                        {'객관식 ' + hwpx.items.filter((x) => (x.choices || []).length).length + '문항 중 정답 ' + hwpx.items.filter((x) => (x.choices || []).length && x.answer).length + '개만 찾았습니다.'}
                      </div>
                      <input type="file" accept=".hwpx,.pdf" style={{ fontSize: '12.5px', fontFamily: 'inherit', color: K.text }}
                        onChange={(e) => readAnswers(e.target.files && e.target.files[0])} />
                      {ansFile === 'busy' && <div style={{ marginTop: '5px', color: K.muted }}>읽는 중…</div>}
                      {ansFile && ansFile.error && <div style={{ marginTop: '5px', color: K.neg }}>{ansFile.error}</div>}
                      {ansFile && ansFile.matched != null && (
                        <div style={{ marginTop: '5px', color: ansFile.matched ? K.pos : K.neg }}>
                          {ansFile.matched
                            ? '✓ ' + ansFile.name + ' — 정답 ' + ansFile.matched + '개를 붙였습니다'
                            : '정답 ' + ansFile.found + '개를 찾았지만 문항 번호가 맞는 것이 없습니다. 같은 시험지의 답지가 맞는지 확인해 주세요.'}
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {(ai && ai.step)
                      ? <span style={{ fontSize: '12px', color: K.muted }}>{'원문과 대조하는 중… ' + ai.step}</span>
                      : <React.Fragment>
                          <button onClick={runAi}
                            style={{ border: '1px solid ' + K.control, background: 'transparent', color: K.text, cursor: 'pointer',
                              fontFamily: 'inherit', fontSize: '12px', fontWeight: 500, borderRadius: '6px', padding: '4px 11px', transition: K.ease }}>다시 검사</button>
                        </React.Fragment>}
                  </div>
                  {ai && ai.error && <div style={{ marginTop: '5px', color: K.neg }}>검사하지 못했습니다 — {ai.error}</div>}
                  {ai && ai.done && (
                    <div style={{ marginTop: '5px' }}>
                      {/* 한 줄로만 말한다 — 모델의 지적 문장(지문 오배치·지문공유=true …)은 선생님이 읽을 글이 아니고,
                          이미 고쳐진 것이라 읽어도 할 일이 없다(2026-11-02 사장님). 못 고친 번호만 아래 빨간 줄로 남긴다. */}
                      {(() => {
                        const n = hwpx.items.length;
                        const scope = ai.done.unchecked.length ? (n - ai.done.unchecked.length) + '/' + n + '문항 대조' : n + '문항 전부 대조';
                        if (!ai.done.problems.length) return <div style={{ color: K.pos }}>{'✓ 원문과 어긋난 곳을 찾지 못했습니다 (' + scope + ')'}</div>;
                        if (ai.done.fixed) return <div style={{ color: K.pos }}>{'✓ ' + scope + ' · ' + ai.done.fixed + '개 문항은 원문에 맞춰 바로잡았습니다'}</div>;
                        return <div style={{ color: K.warn }}>{'⚠ ' + scope 
                          + ' · 원문과 다른 곳이 있는데 고치지 못했습니다 — 시험지 보기로 확인해 주세요'}</div>;
                      })()}
                      {!!ai.done.rejected.length && (
                        <div style={{ marginTop: '3px', color: K.neg }}>
                          {ai.done.rejected.map((r, i) => <div key={i}>✕ {r.nos.join(', ')}번은 그대로 뒀습니다 — {r.why}</div>)}
                        </div>
                      )}
                      {!!ai.done.typed && (
                        <div style={{ marginTop: '4px', color: K.muted }}>
                          {'유형 — ' + Object.entries(hwpx.items.reduce(function (m, it) {
                            if (it.aiType) m[it.aiType] = (m[it.aiType] || 0) + 1;
                            return m;
                          }, {})).sort(function (a, b) { return b[1] - a[1]; })
                            .map(function (e) { return e[0] + ' ' + e[1]; }).join(' · ')}
                        </div>
                      )}
                      {!!ai.done.unchecked.length && (
                        <div style={{ marginTop: '3px', color: K.muted }}>
                          {ai.done.unchecked.join(', ') + '번은 대조하지 못했습니다(그대로 뒀습니다).'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {/* 수학은 주간테스트 말고 데이테스트(날짜 하나에 걸린 시험)도 등록한다 — 2026-11-23 사장님 */}
            {subject === '수학' && (
              <div style={{ marginBottom: '10px' }}>
                <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>종류 · 양식 </span>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                  {MF_FORMS.map((m) => {
                    const on = (mfForm(editTest.form) ? editTest.form : mfDefaultForm(editTest.kind)) === m.key;
                    return (
                      <button key={m.key} onClick={() => setForm(m.key)}
                        style={{ flex: '1 1 0', minWidth: '72px', border: '1px solid ' + (on ? K.ink : K.control), borderRadius: '6px', cursor: 'pointer', padding: '6px 0', fontSize: '12.5px', fontFamily: 'inherit', fontWeight: 500,
                          background: on ? K.ink : 'transparent', color: on ? K.inkText : K.text, transition: K.ease }}>{m.label}</button>
                    );
                  })}
                </div>
              </div>
            )}
            {subject !== '수학' && editTest.kind === 'day' && (
              <div style={{ marginBottom: '10px' }}>
                <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>종류</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {[['week', '주간테스트'], ['day', '데이테스트']].map(([k, label]) => (
                    <button key={k} onClick={() => setKind(k)}
                      style={{ flex: 1, border: '1px solid ' + ((editTest.kind || 'week') === k ? K.ink : K.control), borderRadius: '6px', cursor: 'pointer', padding: '6px 0', fontSize: '13px', fontFamily: 'inherit', fontWeight: 500,
                        background: (editTest.kind || 'week') === k ? K.ink : 'transparent', color: (editTest.kind || 'week') === k ? K.inkText : K.text, transition: K.ease }}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            {editTest.kind === 'day' && (
              <label style={{ display: 'block', marginBottom: '10px' }}>
                <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>{subject === '수학' && mfDateMode(editTest.form) === 'month' ? '시험 날짜 (이 날이 든 달의 월간테스트)' : '시험 날짜'}</span>
                <input type="date" style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box' })} value={editTest.day || ''} onChange={(e) => setDay(e.target.value)} />
              </label>
            )}
            <label style={{ display: editTest.kind === 'day' ? 'none' : 'block', marginBottom: '10px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>주</span>
              <select style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box' })}
                value={editTest.week_start} onChange={(e) => setWeek(e.target.value)}>
                {(weekOpts.indexOf(editTest.week_start) < 0 ? [editTest.week_start].concat(weekOpts) : weekOpts).map((w) => {
                  const n = weekCount[w] || 0;
                  return <option key={w} value={w}>{waWeekName(w) + ' (' + waWeekSpan(w) + ')' + (n ? ' · 이 반 시험지 ' + n + '개' : '')}</option>;
                })}
              </select>
            </label>
            <div style={{ marginBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '4px' }}>
                <span style={{ fontSize: '12px', color: K.muted }}>보는 반 <b style={{ color: K.text }}>{(editTest.class_ids || []).length}개</b></span>
                <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: K.muted, cursor: 'pointer' }}>
                  <input type="checkbox" style={{ accentColor: K.ink }} checked={allCls} onChange={(e) => setAllCls(e.target.checked)} />
                  <span>전체 반 보기</span>
                </label>
              </div>
              {!!(editTest.class_ids || []).length && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginBottom: '6px' }}>
                  {(editTest.class_ids || []).map((id) => (
                    <button key={id} onClick={() => toggleCls(id)} title="빼기"
                      style={{ display: 'flex', alignItems: 'center', gap: '5px', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                        borderRadius: '4px', padding: '3px 8px 3px 10px', fontSize: '12px', fontWeight: 500,
                        background: K.raised, color: K.text, transition: K.ease }}>
                      <span>{(clsById.get(id) || {}).name || id}</span>
                      <span style={{ fontSize: '13px', lineHeight: '13px', opacity: 0.75 }}>×</span>
                    </button>
                  ))}
                </div>
              )}
              <div style={{ maxHeight: allCls ? '172px' : '300px', overflowY: 'auto', border: '1px solid ' + K.border, borderRadius: '6px', padding: '4px' }}>{/* 본인 반은 한눈에 다 보이게(9개쯤까지) */}
                {pickClasses.length ? pickClasses.map((c) => {
                  const on = (editTest.class_ids || []).indexOf(c.c_id) >= 0;
                  return (
                    <label key={c.c_id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '13px', background: on ? K.active : 'transparent', transition: K.ease }}>
                      <input type="checkbox" style={{ accentColor: K.ink }} checked={on} onChange={() => toggleCls(c.c_id)} />
                      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                      <span style={{ flex: 'none', fontSize: '11.5px', color: K.muted }}>{students.filter((s) => (s.class_ids || []).indexOf(c.c_id) >= 0).length}명</span>
                    </label>
                  );
                }) : <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: '12.5px', color: K.muted }}>{'‘' + (editTest.teacher || userName) + '’ 담당 영어·수학 반이 없습니다 — 전체 반 보기를 켜세요.'}</div>}
              </div>
            </div>
            {[['title', '시험 이름', editTest.kind === 'day' ? waDayTitle(editTest.day) : waWeekTitle(editTest.week_start)], ['teacher', '담당 강사', userName || ''], ['range_text', '시험 범위', '고1 2025년 9월'], ['item_count', '문항 수', '']].filter(([k]) => !(k === 'item_count' && pdf && pdf !== 'busy')).map(([k, label, ph]) => (
              <label key={k} style={{ display: 'block', marginBottom: '10px' }}>
                <span style={{ display: 'block', fontSize: '12px', color: K.muted, marginBottom: '4px' }}>{label}</span>
                <input style={Object.assign({}, inputS, { width: '100%', boxSizing: 'border-box' })} type="text"
                  placeholder={ph} value={editTest[k]}
                  onChange={(e) => { const v = e.target.value; setEditTest((f) => Object.assign({}, f, { [k]: v })); }} />
              </label>
            ))}
            {!!editErr && (
              <div style={{ margin: '12px 0 0', padding: '10px 12px', borderRadius: '6px', fontSize: '12.5px', lineHeight: 1.55,
                background: K.surface, border: '1px solid ' + K.neg, color: K.neg }}>{editErr}</div>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
              <button style={Object.assign({}, btnS(false), { marginLeft: 'auto' })} onClick={() => setEditTest(null)}>취소</button>
              <button style={btnS(true)} disabled={busy} onClick={saveTest}>{busy ? '저장 중…' : '저장'}</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div style={{ position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', padding: '10px 18px', borderRadius: '6px', background: K.ink, color: K.inkText, fontSize: '13px', zIndex: 50, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>{toast}</div>}
    </div>
  );
}
