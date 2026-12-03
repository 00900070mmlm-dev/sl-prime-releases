// ============================================================
// 37-mathforms.js — 수학 시험지 양식 5가지(2026-11-29 사장님 — "주간테스트에 양식 설정할 수 있게 해주고 이 5가지 양식 넣어",
// 수학만. 원본은 김정석 선생님 PDF 5개: 1_데일리테스트 · 2_주간테스트 · 3_월간테스트 · 4_주간지 · 5_모의고사).
//
//   · 데일리 · 주간 · 월간테스트(fam 'test') = 같은 틀. 앞표지 → 한 쪽에 2문항(왼쪽 문항 · 오른쪽 '풀이' 칸) → 뒤표지.
//   · 주간지(fam 'practice') = 앞표지 → 한 쪽에 4문항(2단 × 2줄) → 마지막 쪽 빈 칸에 '정답 입력' QR → 뒤표지.
//   · 모의고사(fam 'mock') = 지금의 평가원 양식(13-weekly.js 의 WeeklyTestSheets) 그대로 — 원본 PDF 가 그 양식으로 뽑은 것이다.
//   · 쪽 수는 표지까지 넣어 **4의 배수**로 맞춘다(원본이 그렇다 — 모자라면 뒤표지 앞에 빈 쪽). 중철로 묶는 책자라서다.
//   · 색은 원본 그대로 남색·금색(같은 날 사장님 — "원본 그대로"). 문항 그림은 31-mathcrop.js 가 흑백으로 자른 그대로다.
//   · 'Made by' 줄은 그 시험지 선생님의 영문 이름(등록 창에서 적는다 — payload.madeBy). 비우면 그 줄을 안 그린다.
//   · QR 은 원본 것이 아니라 우리 채점 링크(assets/grade-qr.svg)다(같은 날 사장님 — "QR은 우리꺼").
//   · 잘라 온 문항 그림 안에는 원본 번호(01 …)가 들어 있어 이 양식의 큰 번호와 겹친다 — 그림 왼쪽의 번호를 잘라 낸다
//     (31-mathcrop.js 의 mcDropNum. 못 자르는 문항은 그대로 둔다).
//
// 치수는 원본 PDF 를 재서 옮겼다(A4 595×842pt → 794×1123px, 1pt = 4/3px). 글꼴: 한글은 번들한 Spoqa(원본은 Pretendard — 생김이 거의 같다),
// 큰 영어 제목·번호는 Times 계열, 'Made by' 이름은 번들한 Dancing Script.
// ============================================================

const MF_FORMS = [
  { key: 'daily', label: '데일리테스트', fam: 'test', en: 'Daily', cap: 'DAILY', ko: '데일리테스트' },
  { key: 'weekly', label: '주간테스트', fam: 'test', en: 'Weekly', cap: 'WEEKLY', ko: '주간테스트' },
  { key: 'monthly', label: '월간테스트', fam: 'test', en: 'Monthly', cap: 'MONTHLY', ko: '월간테스트' },
  { key: 'practice', label: '주간지', fam: 'practice' },
  { key: 'mock', label: '모의고사', fam: 'mock' },
];
function mfForm(key) { return MF_FORMS.filter((f) => f.key === key)[0] || null; }
/** payload 에 양식이 없으면(이 기능 전에 등록한 시험지) 모의고사 = 예전 그대로 */
function mfFormOf(pl) { return (pl && mfForm(pl.form)) || mfForm('mock'); }
/** 새로 등록할 때 기본 양식 — 데이테스트는 데일리, 주간테스트는 주간테스트 */
function mfDefaultForm(kind) { return kind === 'day' ? 'daily' : 'weekly'; }

const MF_W = 794, MF_H = 1123;
const mfPx = (pt) => Math.round(pt * 4 / 3 * 10) / 10;
const MF_NAVY = '#243f61', MF_NUM = '#1f3a5c', MF_HEAD = '#1c2b3c', MF_GOLD = '#b79a61';
const MF_GRAY = '#666666', MF_LIGHT = '#878787', MF_RULE = '#d4d4d4', MF_VRULE = '#bdbdbd';
const MF_SANS = "'Spoqa Han Sans Neo', 'Malgun Gothic', sans-serif";
const MF_SERIF = "'Times New Roman', Times, 'Nimbus Roman', serif";
const MF_SCRIPT = "'Dancing Script SL', cursive";
const MF_L = mfPx(42.5), MF_R = mfPx(553);             // 본문 좌우 끝(57 · 737px)

/** 시험 범위를 표지 제목으로 — '소수와 합성수 ~ 정수와 유리수' 는 '~' 앞에서 줄을 바꾼다(원본 그대로) */
function mfTitleLines(t) { return String(t || '').trim().replace(/\s*~\s*/g, '\n~ '); }
/** '11.23' — 데이테스트는 그 날, 주간테스트는 그 주 월요일 */
function mfShortDate(ymd) { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(ymd || '')); return m ? Number(m[1]) + '.' + Number(m[2]) : ''; }
/** 반 이름에서 대상 학년을 짐작한다('(수)예비중2 S1' → '예비중2'). 못 찾으면 빈 값 — 등록 창에서 고친다 */
function mfGuessTarget(names) {
  for (const n of names || []) { const m = /(예비)?\s*(초|중|고)[\s\-]*([1-6])/.exec(String(n || '')); if (m) return (m[1] ? '예비' : '') + m[2] + m[3]; }
  return '';
}

const mfAbs = (o) => Object.assign({ position: 'absolute' }, o);
const mfSheet = { position: 'relative', flexShrink: 0, width: MF_W + 'px', height: MF_H + 'px', margin: '0 auto', background: '#fff', color: '#111', overflow: 'hidden', fontFamily: MF_SANS };

/** 'Made by 이름' — 이름이 없으면 그리지 않는다 */
function MfMadeBy({ name, style }) {
  if (!String(name || '').trim()) return null;
  return (
    <div style={Object.assign({ display: 'flex', alignItems: 'baseline', gap: '6px', whiteSpace: 'nowrap', lineHeight: 1 }, style)}>
      <span style={{ fontSize: mfPx(6.5) + 'px', color: MF_GRAY }}>Made by</span>
      <span style={{ fontFamily: MF_SCRIPT, fontSize: mfPx(12) + 'px', color: '#111' }}>{name}</span>
    </div>
  );
}

/** 학원 로고(에스엘 프라임 학원 · Smart Learning Prime Academy) */
function MfLogo({ style, w }) {
  return <img src="assets/sl-logo-wide.png" alt="에스엘 프라임 학원" style={Object.assign({ display: 'block', width: w + 'px', height: Math.round(w * 239 / 900) + 'px' }, style)} />;
}

/** 표지 — back = 뒤표지(Made by 없음 · 제목이 작다) */
function MfCover({ form, meta, back }) {
  const arm = mfPx(51), off = mfPx(39), line = '1px solid ' + MF_NAVY;
  const corner = (k) => {
    const top = k < 2, left = k % 2 === 0;
    const pos = Object.assign({}, top ? { top: off } : { bottom: off }, left ? { left: off } : { right: off });
    return (
      <React.Fragment key={k}>
        <div style={mfAbs(Object.assign({ width: arm, height: 0, borderTop: line }, pos))} />
        <div style={mfAbs(Object.assign({ width: 0, height: arm, borderLeft: line }, pos))} />
      </React.Fragment>
    );
  };
  const test = form.fam === 'test';
  return (
    <div data-sheet="" style={mfSheet}>
      {[0, 1, 2, 3].map(corner)}
      {!back && <MfMadeBy name={meta.madeBy} style={mfAbs({ left: mfPx(68.5), top: mfPx(57) })} />}
      <div style={mfAbs({ left: 0, right: 0, top: mfPx(back ? 367 : 324.5), display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', color: MF_NAVY })}>
        <div style={{ fontSize: mfPx(back ? 9.5 : 11) + 'px', fontWeight: 700, lineHeight: 1.2 }}>{meta.course}</div>
        <div style={{ marginTop: mfPx(back ? 16 : 32) + 'px', maxWidth: '520px', whiteSpace: 'pre-line', wordBreak: 'keep-all',
          fontSize: mfPx(back ? 15 : 30) + 'px', fontWeight: back ? 400 : 700, lineHeight: back ? 1.45 : 1.3, letterSpacing: back ? 0 : '-0.01em' }}>{mfTitleLines(meta.range)}</div>
        <div style={{ marginTop: mfPx(back ? 16 : 45) + 'px', width: mfPx(45) + 'px', height: 0, borderTop: '1.5px solid ' + MF_GOLD }} />
        {test && <div style={{ marginTop: mfPx(back ? 23 : 33) + 'px', fontFamily: MF_SERIF, fontStyle: 'italic', fontSize: mfPx(back ? 17 : 22) + 'px', lineHeight: 1 }}>{form.en + ' Test'}</div>}
        {test && !back && <div style={{ marginTop: mfPx(7) + 'px', fontSize: mfPx(7.5) + 'px', color: MF_GRAY, lineHeight: 1 }}>{form.ko}</div>}
        {!test && <div style={{ marginTop: mfPx(back ? 24 : 40) + 'px', fontSize: mfPx(13) + 'px', lineHeight: 1 }}>주간지</div>}
        {!test && <div style={{ marginTop: mfPx(9) + 'px', fontSize: mfPx(6) + 'px', color: MF_LIGHT, letterSpacing: '0.6em', paddingLeft: '0.6em', lineHeight: 1 }}>WEEKLY PRACTICE</div>}
      </div>
      <MfLogo w={mfPx(142)} style={mfAbs({ left: '50%', marginLeft: -mfPx(71) + 'px', top: mfPx(725.5) })} />
    </div>
  );
}

/** 빈 쪽(쪽 수를 4의 배수로 맞춘다) */
function MfBlank() { return <div data-sheet="" style={mfSheet} />; }

/** 쪽 아래 — 가는 줄 · 로고 · (Made by) · 쪽 번호 */
function MfFooter({ page, total, madeBy, ruleTop }) {
  const two = (n) => (n < 10 ? '0' : '') + n;
  return (
    <React.Fragment>
      <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(ruleTop), borderTop: '1px solid ' + MF_RULE })} />
      <MfLogo w={mfPx(99)} style={mfAbs({ left: MF_L, top: mfPx(791) })} />
      {madeBy !== undefined && <MfMadeBy name={madeBy} style={mfAbs({ left: 0, right: 0, top: mfPx(797.5), justifyContent: 'center' })} />}
      <div style={mfAbs({ right: MF_W - MF_R, top: mfPx(801), fontSize: mfPx(7.5) + 'px', color: MF_GRAY, lineHeight: 1, fontVariantNumeric: 'tabular-nums' })}>{two(page) + ' / ' + two(total)}</div>
    </React.Fragment>
  );
}

/** 문항 그림 — 칸(w × h px)에 맞춰 줄인다(키우지는 않는다) */
function MfImg({ it, w, h, style }) {
  if (!it || !it.img) return null;
  const iw = it.imgW || w, ih = it.imgH || h;
  const k = Math.min(1, w / iw, h / ih);
  return <img src={it.img} alt="" style={Object.assign({ display: 'block', width: Math.round(iw * k) + 'px', height: Math.round(ih * k) + 'px' }, style)} />;
}

/** 빈 칸에 밑줄 */
function MfBlankLine({ w }) { return <span style={{ display: 'inline-block', width: w + 'px', height: '1px', borderBottom: '0.8px solid #111', margin: '0 3px', transform: 'translateY(2px)' }} />; }

// ── 데일리 · 주간 · 월간테스트 ─────────────────────────────────────
// 첫 쪽: 큰 'Daily TEST' 머리 · QR · 이름/문항 수/시간/점수 줄. 이어지는 쪽: 얇은 머리 + 이름 칸.
// 한 쪽에 두 칸(문항 + 풀이). 칸 자리는 원본 실측(pt).
const MF_TEST_SLOTS = { first: [[133, 440.5], [468.5, 762]], rest: [[87.5, 418], [446, 762]], sep: { first: 454, rest: 431.5 } };
const MF_TEST_COLW = mfPx(331.5 - 84 - 10);           // 문항 그림 폭(84pt 에서 시작해 세로줄 10pt 앞까지) ≈ 317px

function MfTestPage({ form, meta, items, base, page, total }) {
  const first = page === 1;
  const slots = first ? MF_TEST_SLOTS.first : MF_TEST_SLOTS.rest;
  const sep = first ? MF_TEST_SLOTS.sep.first : MF_TEST_SLOTS.sep.rest;
  const t9 = { fontSize: mfPx(8.5) + 'px', lineHeight: 1 };
  const twoNo = (n) => (n < 10 ? '0' : '') + n;
  const dateTarget = [meta.date, meta.target].filter(Boolean).join(' · ');
  return (
    <div data-sheet="" style={mfSheet}>
      <MfMadeBy name={meta.madeBy} style={mfAbs({ left: MF_L, top: mfPx(29) })} />
      {first ? (
        <React.Fragment>
          <div style={mfAbs({ left: MF_L - 2, top: mfPx(61.5), display: 'flex', alignItems: 'baseline', gap: mfPx(14) + 'px', whiteSpace: 'nowrap' })}>
            <span style={{ fontFamily: MF_SERIF, fontStyle: 'italic', fontSize: mfPx(36) + 'px', lineHeight: 1, letterSpacing: '-0.01em' }}>{form.en}</span>
            <span style={{ fontSize: mfPx(7.5) + 'px', letterSpacing: '0.55em', lineHeight: 1 }}>TEST</span>
          </div>
          {/* 오른쪽 머리: [QR 찍고 답 입력][QR][과정 · 날짜 · 범위] — 글 묶음이 길면 QR 이 그만큼 왼쪽으로 간다(원본 그대로) */}
          <div style={mfAbs({ right: MF_W - MF_R, top: mfPx(32), display: 'flex', alignItems: 'flex-start', whiteSpace: 'nowrap' })}>
            <div style={{ marginTop: mfPx(28) + 'px', textAlign: 'right', fontSize: mfPx(6.5) + 'px', color: MF_GRAY, lineHeight: 1.45 }}>QR 찍고<br />답 입력</div>
            <img src="assets/grade-qr.svg" alt="채점 링크" style={{ display: 'block', marginTop: mfPx(8) + 'px', marginLeft: mfPx(5) + 'px', width: mfPx(52) + 'px', height: mfPx(52) + 'px' }} />
            <div style={{ marginLeft: mfPx(14) + 'px', textAlign: 'right' }}>
              <div style={{ fontSize: mfPx(7.5) + 'px', color: '#212121', lineHeight: 1 }}>{form.cap + (meta.course ? ' / ' + meta.course : '')}</div>
              <div style={{ marginTop: mfPx(21.5) + 'px', fontSize: mfPx(11) + 'px', lineHeight: 1 }}>{dateTarget}</div>
              <div style={{ marginTop: mfPx(8.5) + 'px', fontSize: mfPx(8.5) + 'px', lineHeight: 1 }}>{meta.range}</div>
            </div>
          </div>
          <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(99.5), borderTop: '1px solid #111' })} />
          <div style={mfAbs(Object.assign({ left: MF_L, top: mfPx(110), display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' }, t9))}>
            <span style={t9}>이름</span><MfBlankLine w={mfPx(108)} />
          </div>
          <div style={mfAbs(Object.assign({ right: MF_W - MF_R, top: mfPx(110), display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' }, t9))}>
            <span style={t9}>{meta.count + '문항'}</span>
            <span style={Object.assign({ marginLeft: mfPx(10) + 'px' }, t9)}>시간</span>
            {meta.minutes ? <span style={Object.assign({ marginLeft: '4px' }, t9)}>{meta.minutes + '분'}</span> : <React.Fragment><MfBlankLine w={mfPx(24)} /><span style={t9}>분</span></React.Fragment>}
            <span style={Object.assign({ marginLeft: mfPx(10) + 'px' }, t9)}>점수</span><MfBlankLine w={mfPx(24)} /><span style={t9}>/</span><MfBlankLine w={mfPx(24)} />
          </div>
        </React.Fragment>
      ) : (
        <React.Fragment>
          <div style={mfAbs({ right: MF_W - MF_R, top: mfPx(32), fontSize: mfPx(7.5) + 'px', color: '#212121', lineHeight: 1, whiteSpace: 'nowrap' })}>{form.cap + ' TEST' + (meta.course ? ' / ' + meta.course : '')}</div>
          <div style={mfAbs({ left: MF_L, top: mfPx(55.5), fontSize: mfPx(8) + 'px', lineHeight: 1, whiteSpace: 'nowrap' })}>{[meta.date, meta.target, meta.range].filter(Boolean).join(' · ')}</div>
          <div style={mfAbs(Object.assign({ right: MF_W - MF_R, top: mfPx(59), display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' }, t9))}>
            <span style={t9}>이름</span><MfBlankLine w={mfPx(108)} />
          </div>
          <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(71.5), borderTop: '1px solid #111' })} />
        </React.Fragment>
      )}
      {items.length > 1 && <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(sep), borderTop: '1px solid ' + MF_RULE })} />}
      {items.map((it, k) => {
        const [y0, y1] = slots[k];
        return (
          <React.Fragment key={it.id || k}>
            <div style={mfAbs({ left: MF_L, top: mfPx(y0 + 2.5), fontFamily: MF_SERIF, fontSize: mfPx(22) + 'px', lineHeight: 1, fontVariantNumeric: 'lining-nums' })}>{twoNo(base + k + 1)}</div>
            <MfImg it={it} w={MF_TEST_COLW} h={mfPx(y1 - y0 - 10)} style={mfAbs({ left: mfPx(84), top: mfPx(y0 + 0.5) })} />
            <div style={mfAbs({ left: mfPx(331.5), top: mfPx(y0), height: mfPx(y1 - y0), borderLeft: '1px solid ' + MF_VRULE })} />
            <div style={mfAbs({ left: mfPx(341), top: mfPx(y0 + 3), fontSize: mfPx(6.5) + 'px', color: MF_LIGHT, lineHeight: 1 })}>풀이</div>
          </React.Fragment>
        );
      })}
      <MfFooter page={page} total={total} madeBy={meta.madeBy} ruleTop={781.5} />
    </div>
  );
}

// ── 주간지 ───────────────────────────────────────────────────────
// 2단 × 2줄 = 한 쪽 4칸. 번호(남색 굵게) 아래 문항 그림. 마지막 쪽의 오른쪽 아래 빈 칸에 '정답 입력' QR.
const MF_PR_COL = [[42.5, 283], [310, 552.5]];
const MF_PR_ROW2 = { first: 448.5, rest: 423.5 }, MF_PR_BOTTOM = 770.5;   // 둘째 줄 번호 자리(원본 실측 — 첫 쪽은 머리가 길어 내려간다)
const MF_PR_COLW = mfPx(240);

function MfPracticePage({ meta, items, base, page, total, qr }) {
  const first = page === 1;
  const gridTop = first ? 113 : 65, row1 = first ? 117 : 69;
  const r2 = first ? MF_PR_ROW2.first : MF_PR_ROW2.rest;
  const rows = [[row1, r2 - 12], [r2, MF_PR_BOTTOM - 6]];
  const twoNo = (n) => (n < 10 ? '0' : '') + n;
  const t9 = { fontSize: mfPx(8.5) + 'px', lineHeight: 1 };
  return (
    <div data-sheet="" style={mfSheet}>
      {first ? (
        <React.Fragment>
          <div style={mfAbs({ left: MF_L, top: mfPx(44), fontSize: mfPx(30) + 'px', fontWeight: 700, color: MF_HEAD, lineHeight: 1, letterSpacing: '-0.02em' })}>주간지</div>
          <div style={mfAbs({ right: MF_W - MF_R, top: mfPx(44), textAlign: 'right', whiteSpace: 'nowrap' })}>
            <div style={{ fontSize: mfPx(10) + 'px', fontWeight: 700, color: MF_NAVY, lineHeight: 1 }}>{[meta.course, meta.range].filter(Boolean).join(' · ')}</div>
            <div style={{ marginTop: mfPx(7) + 'px', fontSize: mfPx(7.5) + 'px', color: MF_LIGHT, lineHeight: 1 }}>{[meta.count + '문항', meta.target].filter(Boolean).join(' · ')}</div>
          </div>
          <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(78.5), borderTop: '1px solid ' + MF_RULE })} />
          <div style={mfAbs(Object.assign({ left: MF_L, top: mfPx(89), display: 'flex', alignItems: 'baseline', whiteSpace: 'nowrap' }, t9))}>
            <span style={t9}>이름</span><MfBlankLine w={mfPx(108)} />
          </div>
          <div style={mfAbs(Object.assign({ right: MF_W - MF_R, top: mfPx(90) }, t9))}>{meta.date}</div>
        </React.Fragment>
      ) : (
        <React.Fragment>
          <div style={mfAbs({ left: MF_L, top: mfPx(36), fontSize: mfPx(8.5) + 'px', color: '#212121', lineHeight: 1, whiteSpace: 'nowrap' })}>{[meta.course, meta.range].filter(Boolean).join('  /  ')}</div>
          <div style={mfAbs({ right: MF_W - MF_R, top: mfPx(36), fontSize: mfPx(8.5) + 'px', color: '#212121', lineHeight: 1 })}>주간지</div>
          <div style={mfAbs({ left: MF_L, width: MF_R - MF_L, top: mfPx(49), borderTop: '1px solid ' + MF_RULE })} />
        </React.Fragment>
      )}
      <div style={mfAbs({ left: mfPx(297.5), top: mfPx(gridTop), height: mfPx(MF_PR_BOTTOM - gridTop), borderLeft: '1px solid ' + MF_VRULE })} />
      {items.map((it, k) => {
        const [x0] = MF_PR_COL[k % 2], [y0, y1] = rows[Math.floor(k / 2)];
        return (
          <React.Fragment key={it.id || k}>
            <div style={mfAbs({ left: mfPx(x0), top: mfPx(y0), fontSize: mfPx(18) + 'px', fontWeight: 700, color: MF_NUM, lineHeight: 1, fontVariantNumeric: 'tabular-nums' })}>{twoNo(base + k + 1)}</div>
            <MfImg it={it} w={MF_PR_COLW} h={mfPx(y1 - y0 - 23)} style={mfAbs({ left: mfPx(x0), top: mfPx(y0 + 21) })} />
          </React.Fragment>
        );
      })}
      {qr && (
        <div style={mfAbs({ left: mfPx(MF_PR_COL[1][0]), width: mfPx(MF_PR_COL[1][1] - MF_PR_COL[1][0]), top: mfPx(645.5), borderTop: '1px solid ' + MF_RULE, paddingTop: mfPx(11) + 'px' })}>
          <div style={{ fontSize: mfPx(10) + 'px', fontWeight: 700, color: MF_NUM, lineHeight: 1 }}>정답 입력</div>
          <div style={{ marginTop: mfPx(7) + 'px', fontSize: mfPx(7.5) + 'px', color: MF_LIGHT, lineHeight: 1 }}>QR코드를 스캔해 정답을 입력하세요.</div>
          <img src="assets/grade-qr.svg" alt="채점 링크" style={{ display: 'block', marginTop: mfPx(10) + 'px', width: mfPx(75) + 'px', height: mfPx(75) + 'px' }} />
        </div>
      )}
      <MfFooter page={page} total={total} ruleTop={781.5} />
    </div>
  );
}

/** 수학 시험지 양식(데일리·주간·월간테스트·주간지) 한 벌. 모의고사는 WeeklyTestSheets 가 그린다(16-wtadmin.js).
 *  items = mcRenderItems 가 만든 문항(img · imgW · imgH) · meta = { course, range, date, target, count, minutes, madeBy } */
function MathFormSheets({ form, items, meta }) {
  const f = mfForm(form);
  if (!f || f.fam === 'mock') return null;
  const per = f.fam === 'test' ? 2 : 4;
  const pages = [];
  for (let i = 0; i < items.length; i += per) pages.push(items.slice(i, i + per));
  if (!pages.length) pages.push([]);
  // 주간지: 마지막 쪽 오른쪽 아래 칸이 비어 있으면 거기에 '정답 입력' QR, 꽉 찼으면 쪽을 하나 더 둔다
  const qrNewPage = f.fam === 'practice' && pages[pages.length - 1].length >= 4;
  if (qrNewPage) pages.push([]);
  const blanks = (4 - ((pages.length + 2) % 4)) % 4;        // 표지 둘을 더해 4의 배수로
  const m = Object.assign({ count: items.length }, meta);
  return (
    <React.Fragment>
      <MfCover form={f} meta={m} />
      {pages.map((its, p) => f.fam === 'test'
        ? <MfTestPage key={p} form={f} meta={m} items={its} base={p * per} page={p + 1} total={pages.length} />
        : <MfPracticePage key={p} meta={m} items={its} base={p * per} page={p + 1} total={pages.length} qr={p === pages.length - 1} />)}
      {Array.from({ length: blanks }).map((_, k) => <MfBlank key={'b' + k} />)}
      <MfCover form={f} meta={m} back />
    </React.Fragment>
  );
}

// ── 등록 창에서 쓰는 기억값 ─────────────────────────────────────────
// 'Made by' 영문 이름은 선생님마다, 과정(중등수학 1-1)은 마지막 것을 이 PC 에 기억해 다음 등록에 채운다.
const MF_MADEBY = { '김정석': 'Kim Jeong Seok' };      // 양식 원본에 적혀 있던 이름 — 기억값이 없을 때만 쓴다
function mfRecallMadeBy(teacher) {
  const t = String(teacher || '').trim();
  try { const m = JSON.parse(localStorage.getItem('mf_madeby') || '{}'); if (m[t]) return m[t]; } catch (e) { /* 없음 */ }
  return MF_MADEBY[t] || '';
}
function mfRecallCourse() { try { return localStorage.getItem('mf_course') || ''; } catch (e) { return ''; } }
function mfRemember(f) {
  try {
    if (String(f.course || '').trim()) localStorage.setItem('mf_course', String(f.course).trim());
    const t = String(f.teacher || '').trim(), n = String(f.madeBy || '').trim();
    if (t && n) { const m = JSON.parse(localStorage.getItem('mf_madeby') || '{}'); m[t] = n; localStorage.setItem('mf_madeby', JSON.stringify(m)); }
  } catch (e) { /* 저장 못 해도 다음에 다시 적으면 된다 */ }
}

// ── 종류 = 양식 = 성적 분류(2026-11-29 사장님 — "성적도 다 저 5가지에 맞게 저장되어야 해") ─────────────
// 수학 시험지는 등록할 때 고른 종류(MF_FORMS 다섯) 하나가 시험지 양식이자 성적을 가르는 기준이다. 성적 줄(weekly_scores)은 시험지(test_id)에
// 묶여 있으므로 시험지 payload.form 하나만 있으면 성적이 종류별로 갈린다 — 표는 바꾸지 않았다.
// 날짜 잡는 법: 데일리·모의고사 = 그 날 · 월간테스트 = 그 달(날짜를 고른다) · 주간테스트·주간지 = 그 주.
/** 시험지(또는 payload)의 종류. 양식이 없는 예전 시험지는 데이테스트면 데일리, 아니면 주간테스트로 본다(표시용 — 그리는 양식은 mfFormOf) */
function mfTypeOf(t) {
  if (!t) return 'weekly';
  if (mfForm(t.form)) return t.form;
  return t.kind === 'day' || /데이테스트/.test(String(t.title || '')) ? 'daily' : 'weekly';
}
/** 종류의 날짜 단위 — 'day' · 'month' · 'week' */
function mfDateMode(key) { return key === 'daily' || key === 'mock' ? 'day' : key === 'monthly' ? 'month' : 'week'; }
function mfSchoolYear(ymd) { const p = String(ymd || '').split('-').map(Number); return p.length === 3 ? { y: p[1] <= 2 ? p[0] - 1 : p[0], m: p[1], d: p[2] } : null; }
/** 자동 시험 이름 — 'YYYY학년도 M월 D일 데일리테스트' · 'YYYY학년도 M월 월간테스트' · 'YYYY학년도 M월 N주 주간지' 등(1·2월은 전년도) */
function mfAutoTitle(key, day, weekStart) {
  const f = mfForm(key) || mfForm('weekly'), mode = mfDateMode(f.key);
  if (mode === 'week') { const t = waWeekTitle(weekStart); return f.key === 'practice' ? t.replace(/주간테스트$/, '주간지') : t; }
  const s = mfSchoolYear(day); if (!s) return '';
  return s.y + '학년도 ' + s.m + '월 ' + (mode === 'day' ? s.d + '일 ' : '') + f.label;
}
/** 시험지 하나의 짧은 이름(주차 칩 · 성적 추이 머리 · 레포트 그래프) — 데일리·모의고사 '11/23' · 월간 '11월' · 주간 '11월 4주' */
function mfShortLabel(t) {
  const key = mfTypeOf(t), mode = mfDateMode(key), day = t.day || t.week_start;
  if (mode === 'week') return waWeekName(t.week_start);
  const p = String(day || '').split('-');
  return p.length === 3 ? (mode === 'month' ? Number(p[1]) + '월' : Number(p[1]) + '/' + Number(p[2])) : waWeekName(t.week_start);
}
