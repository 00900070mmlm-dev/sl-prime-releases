// 학교별 시험지 양식(A4) — 원당고·이음고·이음중·아라고·아라중·원당중. 사장님이 Saas 레포 스킬에 저장해 둔 틀(wondang/assets/frame.hwpx — A4,
// ieum/assets/frame_b4.hwpx — B4)의 모양을 A4 한 장에 옮겼다. 이음고는 B4 틀의 비율(여백·단 간격)을 A4 로 줄여 맞췄다.
// 앱의 문항 조각(13-weekly.js 의 wtItemParts·WT_CSS)을 그대로 쓰고, 머리(첫 쪽·둘째 쪽부터)와 꼬리만 틀 모양으로 그린다.
// 정답·해설은 싣지 않는다(틀도 정답과 해설을 시험지에서 뺀다). 머리글 글자는 cfg 로 받는다(exam-lab/forms/<학교>.json → 시험지마다 exam_papers.cfg).
// 앱의 시험지 관리(29-exammaker.js)와 exam-lab/school.mjs(PDF) 가 이 한 파일을 같이 쓴다.
const SC_SANS = "'Spoqa Han Sans Neo', 'Malgun Gothic', sans-serif";
// 틀의 글꼴(HY견고딕·함초롬돋움·함초롬바탕·HY궁서·바탕체)을 먼저 찾고, 없으면 비슷한 글꼴로(맥 = Apple SD Gothic Neo·AppleMyungjo, 윈도우 = 맑은 고딕·바탕)
const SC_F = {
  heavy: "'HY견고딕', 'HYGothic-Extra', 'SC Heavy', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",   // 원당고 과목·날짜
  dotum: "'함초롬돋움', 'HCR Dotum', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",       // 이음고 머리
  batang: "'함초롬바탕', 'HCR Batang', 'AppleMyungjo', 'Batang', serif",                          // 이음고 교시·안내
  gungseo: "'HY궁서', 'HYGungSo-Bold', 'AppleMyungjo', 'Batang', serif",                          // 원당고 안내
  batangche: "'바탕체', 'BatangChe', 'AppleMyungjo', 'Batang', serif",                            // 원당고 학교 이름·꼬리
  // 원당중(원본 = 한양신명조 본문 · 한양견명조 제목). 맥 명조의 대괄호는 〔 〕 꼴이라 대괄호·따옴표만 다른 글꼴로 그린다('SC Mark' — scCss)
  sinmj: "'SC Mark', '한양신명조', 'HY신명조', 'HYSinMyeongJo-Medium', 'AppleMyungjo', 'Batang', serif",
  gyeonmj: "'SC Mark', '한양견명조', 'HY견명조', 'HYMyeongJo-Extra', 'Nanum Myeongjo', 'NanumMyeongjoExtraBold', 'Batang', serif",
};
// 틀 실측(px, A4 794×1123)에서 출발해 사장님 지시로 고쳤다(2026-11-19): 좌우 여백은 두 학교 모두 원당고 틀(15mm)보다 조금 좁게(44px ≈ 11.6mm),
// 둘째 쪽부터는 문항을 머리 줄 바로 아래(8px)에 붙인다 — 원본 시험지가 그렇다
// 머리를 통째로 위로 올렸다(2026-11-20 사장님 — "전체적으로 위쪽 마진이 너무 넓어보이더라", "이음고도 마찬가지야"). 원본 스캔에서 잰 자리는 첫 글자가 위에서
// 원당고 61px(첫 쪽)·65px(둘째 쪽부터), 이음고 82px·67px 였다 → 전부 40px 안팎(≈10mm)으로. 아래 여백(꼬리 밑 39px)과 비슷해졌고 쪽마다 문항이 그만큼 더 들어간다.
// 올린 양은 여기 하나 — 머리 글자·줄(아래 header 의 top − U)과 RULE1·TOP1·RULEN·TOPN 이 같이 움직인다. p1 = 첫 쪽, pn = 둘째 쪽부터
// 이음중도 올렸다(2026-12-14 사장님 — "이음중 양식 상단 마진이 너무 넓어", "원당고랑 비슷하게 상하좌우마진 맞춰봐"). 원본에서 잰 첫 글자 자리는 위에서
// 55px(첫 쪽)·73px(둘째 쪽부터) → 원당고와 같은 높이(첫 글자 37px · 둘째 쪽부터 문항이 81px 에서 시작)
const SC_UP = { wondang: { p1: 24, pn: 24 }, ieum: { p1: 40, pn: 26 }, ieumjung: { p1: 18, pn: 29 } };
const SC_G = {
  wondang: { L: 44, R: 750, GAP: 26, RULE1: 201 - SC_UP.wondang.p1, TOP1: 213 - SC_UP.wondang.p1, RULEN: 97 - SC_UP.wondang.pn, TOPN: 105 - SC_UP.wondang.pn, BOTTOM: 1048 },
  ieum:    { L: 44, R: 750, GAP: 26, RULE1: 214 - SC_UP.ieum.p1, TOP1: 226 - SC_UP.ieum.p1, RULEN: 95 - SC_UP.ieum.pn, TOPN: 103 - SC_UP.ieum.pn, BOTTOM: 1048 },
  // 이음중(2026-12-14 사장님 — "이음중 양식도 좀 가져와봐, 최대한 비슷하게"). 원본 스캔(2학년 2학기 1차시험 6쪽 · 3학년 1학기 1차시험 1쪽)에서 잰 자리 그대로다 —
  // 머리·안내문·꼬리의 모양과 글자 크기는 원본 그대로이고, 여백(좌우 44px · 본문 아래 끝 1048px · 꼬리 자리)은 원당고와 같게 맞췄다(같은 날 사장님 지시 — 원본은 좌우 57px·아래 1040px). BOXGAP = 안내문 밑줄과 첫 문항 사이, VEND = 가운데 세로줄이 끝나는 곳(쪽 칸 위)
  ieumjung: { L: 44, R: 750, GAP: 26, RULE1: 177 - SC_UP.ieumjung.p1, TOP1: 193 - SC_UP.ieumjung.p1, RULEN: 98 - SC_UP.ieumjung.pn, TOPN: 110 - SC_UP.ieumjung.pn, BOTTOM: 1048, BOXGAP: 20, VEND: 1056 },
  // 아라고·아라중(2026-12-21 사장님 — "아라고,아라중 모두 시험지 제작에도 쓸 수 있게"). 2026학년도 2학기 2차시험 원본(아라고 고1·고2 · 아라중 중1·중2)의 모양이다.
  // 두 학교 다 쪽마다 가는 테두리(좌우 44px · 위 40px · 아래 1052px — 여백은 원당고와 같게)를 두르고 글은 그 안에 들어간다. 머리는 첫 쪽에만 있다.
  // arago 는 머리 표가 왼단 안에 있고 오른단은 그 아래(COL2TOP)에서 시작한다. VTOP = 첫 쪽 가운데 세로줄이 시작하는 곳
  arago:   { L: 54, R: 740, GAP: 20, TOP1: 54, TOPN: 54, BOTTOM: 1040, BOXGAP: 13, VEND: 1040, COL2TOP: 160, VTOP: 154 },
  arajung: { L: 57, R: 737, GAP: 30, TOP1: 188, TOPN: 56, BOTTOM: 1040, BOXGAP: 14, VEND: 1040, VTOP: 188 },
  // 원당중(2026-12-22 사장님 — "상하좌우 마진만 원당고랑 똑같이 하고 이거 파테생성때도 쓸 수 있도록 양식등록"). 2026학년도 2학기 기말시험 원본(중1·중2 스캔)에서 잰 모양이고
  // 여백은 원당고와 같다(좌우 44px · 첫 글자 37px · 꼬리 끝 1084px). 첫 쪽의 날짜 칸·쪽 번호·가로줄은 원본보다 14px 올렸다(같은 날 사장님 — "위로 좀 더 올려도 될듯"). RULEB = 본문 아래 가로줄(가운데 세로줄이 여기서 끝난다), CONT = 오른단 맨 아래 '− 뒷면에 계속 −' 자리
  wondangjung: { L: 44, R: 750, GAP: 26, RULE1: 141, TOP1: 154, RULEN: 73, TOPN: 83, BOTTOM: 1030, BOXGAP: 14, VEND: 1036, RULEB: 1036, CONT: 24 },
};
// 아라고 과목 이름 · 과목코드 — 학년과 학기(머리의 '1학기')에서 정한다. cfg.subject·cfg.code 가 있으면 그것이 이긴다
function scAragoSubject(cfg) {
  const g = String(cfg.gradeNo || ''), first = /1\s*학기/.test(String(cfg.term || ''));
  return { subject: cfg.subject || (g === '1' ? '공통영어' + (first ? 1 : 2) : g === '2' ? '영어' + (first ? 'Ⅰ' : 'Ⅱ') : '영어'), code: cfg.code == null ? (first ? '' : { 1: '03', 2: '25' }[g] || '') : cfg.code };
}
// 글자·간격을 앱 양식(12.4px)보다 줄여 학교 원본 쪽수(원당고 24문항 8쪽)에 가깝게 한다(2026-11-19 사장님 — "줄여").
// 이음고는 B4 를 A4 로 줄여 단이 좁으므로 조금 더 작게.
const SC_CSS = {
  wondang: { fs: 11, lh: 1.5, gap: 14 },
  ieum: { fs: 10.6, lh: 1.48, gap: 13 },
  ieumjung: { fs: 12.2, lh: 1.47, gap: 24 },   // 원본 글자 크기·줄 간격 그대로(25문항이 5쪽) — 줄이지 않았다
  arago: { fs: 12.2, lh: 1.52, gap: 28 },
  arajung: { fs: 12.4, lh: 1.56, gap: 28 },
  wondangjung: { fs: 13.3, lh: 1.62, gap: 30 },   // 원본 글자 크기·줄 간격 그대로
};
function scCss(school) { const c = SC_CSS[school];
  // 맥에서는 Apple SD Gothic Neo 의 ExtraBold 를 이름으로 불러야 원본(HY헤드라인)만큼 굵게 나온다(굵기 값만으로는 Bold 에서 멈춘다). Heavy 는 원본보다 뚱뚱했다
  return "@font-face{font-family:'SC Heavy';src:local('AppleSDGothicNeo-ExtraBold'),local('Apple SD Gothic Neo ExtraBold')}"
    + '.sc .wt{font-size:' + c.fs + 'px;line-height:' + c.lh + '}'
    + '.sc .wt-item{padding-bottom:' + c.gap + 'px}'
    + '.sc .wt-stem,.sc .wt-lead{font-size:' + (c.fs + 0.2) + 'px;line-height:1.45;margin-bottom:4px}'
    // 문항 번호는 학교 원본처럼 기울인 굵은 숫자(1. 4. 6.)를 조금 크게. 묶음 머리: 원당고 【1~3】, 이음고는 줄 전체 굵게
    + ".sc .wt-stem b{font-family:'Times New Roman',Times,serif;font-style:italic;font-weight:700;font-size:1.42em;line-height:1;margin-right:5px}"
    + (school === 'ieum' ? ".sc .wt-lead{font-family:" + SC_F.heavy.replace(/"/g, "'") + ";font-weight:700}" : '')
    // 이음중: 지문은 전부 가는 상자 안 · 묶음 머리는 【1~3】(괄호 굵게, 숫자는 기울인 굵은 글씨) · 문항 사이가 넓다(풀이 자리)
    + (school === 'ieumjung' ? '.sc .wt-psg{border:1px solid #000;padding:9px 12px 10px;margin-bottom:4px}.sc .wt-given{padding:8px 12px}.sc .wt-given.wt-bogi{padding:13px 12px 9px;text-align:left}.sc .wt-lead{margin-bottom:8px}'
      + ".sc .sc-grp{font-weight:700;margin-right:5px}.sc .sc-grp i{font-family:'Times New Roman',Times,serif;font-style:italic;font-weight:700;font-size:1.3em;line-height:1;padding:0 1px}"
      + '.sc .wt-ch{margin-top:6px}.sc .wt-ch div{line-height:1.56}' : '')
    + (school === 'arago' ? ".sc .sc-grp{font-weight:700;margin-right:5px}.sc .sc-grp i{font-family:'Times New Roman',Times,serif;font-style:italic;font-weight:700;font-size:1.15em;line-height:1}.sc .wt-given.wt-bogi{padding:13px 12px 9px;text-align:left}" : '')
    // 아라중: 지문은 전부 가는 상자 안 · 묶음 머리 [1~2] 는 줄 전체 굵게 · 문항 번호는 기울이지 않은 굵은 숫자
    + (school === 'arajung' ? '.sc .wt-psg{border:1px solid #000;padding:7px 10px 8px;margin-bottom:4px}.sc .wt-given{padding:7px 10px}.sc .wt-given.wt-bogi{padding:13px 12px 9px;text-align:left}.sc .wt-lead{font-weight:700;margin-bottom:8px}.sc .wt-stem b{font-style:normal;font-size:1.28em}.sc .wt-ch{margin-top:7px}' : '')
    // 원당중: 지문은 전부 가는 상자 안 · 묶음 머리 [1~2] 는 줄 전체가 굵은 견명조 · 선지 번호와 글 사이가 넓다
    + (school === 'wondangjung' ? "@font-face{font-family:'SC Mark';src:local('Times New Roman'),local('TimesNewRomanPSMT');unicode-range:U+5B,U+5D,U+2018-2019,U+201C-201D}"
      + '.sc .wt{font-family:' + SC_F.sinmj + ';word-spacing:1px}.sc .wt .wt-psg{text-indent:0}.sc .wt-psg{border:1px solid #000;padding:5px 7px 6px;margin-bottom:4px}.sc .wt-given{padding:5px 7px 6px}.sc .wt-given.wt-bogi{padding:11px 8px 6px;text-align:left}'
      + '.sc .wt-lead{font-family:' + SC_F.gyeonmj + ';font-weight:800;margin-bottom:7px}.sc .wt-stem{line-height:1.66;padding-left:16px;text-align:justify}.sc .wt-stem b{float:left;margin-left:-16px;margin-right:7px;font-size:1.22em;line-height:1.36}'
      + '.sc .wt-ch{padding-left:12px}.sc .wt-ch div{line-height:1.66;text-align:justify}.sc .wt-ch:not([style])>div{padding-left:25px;text-indent:0}.sc .wt-ch:not([style])>div::first-letter{float:left;margin-left:-25px;margin-right:0}.sc .wt-ch.row>div{padding-left:25px}' : '')
    // 묶음 지문 바로 밑에 오는 발문(【1~3】의 1번처럼)은 원본처럼 한 줄쯤 띄운다(2026-11-19 사장님 — "문항이랑 본문이랑 너무 붙어 있어")
    + '.sc .wt-psg+.wt-stem,.sc .wt-part+.wt-stem{margin-top:16px}'
    + (school === 'wondangjung' ? '.sc .wt-psg+.wt-stem{margin-top:8px}' : '')
    + '.sc .wt-given{'+ (school === 'wondangjung' ? '' : 'padding:4px 7px;') + 'margin-bottom:4px}.sc .wt-ch{margin-top:4px}.sc .wt-part{margin-top:3px}'
    // 단을 넘어 쪼개진 문항(school.mjs 가 표시를 단다)은 여기서 한 단계씩 더 줄인다
    + '.sc .wt .wt-item:has(img[src$="#c1"]){font-size:' + (c.fs - 0.4) + 'px;line-height:1.45}'
    + '.sc .wt .wt-item:has(img[src$="#c2"]){font-size:' + (c.fs - 0.8) + 'px;line-height:1.42}'
    + '.sc .wt .wt-item:has(img[src$="#c3"]){font-size:' + (c.fs - 1.2) + 'px;line-height:1.4}'
    + '.sc .wt .wt-item:has(img[src*="#c"]) .wt-stem{font-size:inherit}';
}
// 이음중 — 묶음 머리 [1~3] → 【1~3】(숫자는 기울인 굵은 글씨), 주어진 글의 '<보기>' 는 상자 윗줄 가운데 꼬리표로(13-weekly.js 의 it.givenLabel). 저장된 문항은 그대로 두고 그릴 때만 바꾼다
function scMidItem(it, plainLead, indent) {
  const o = Object.assign({}, it);
  // 원당중 원본처럼 지문의 문단 첫 줄을 한 칸 들인다(대화의 'A:' 줄은 들이지 않는다)
  if (indent && typeof o.passage === 'string') o.passage = o.passage.split('\n').map(l => !l.trim() || /^\s*(?:[A-Z][\w. ]{0,14}:|[•※*])/.test(l) ? l : '\u2003' + l.trim()).join('\n');
  if (typeof o.lead === 'string' && !plainLead) { const m = o.lead.match(/^\s*[\[【]\s*(\d+)\s*[~\-–]\s*(\d+)\s*[\]】]\s*([\s\S]*)$/); if (m) o.lead = <React.Fragment><span className="sc-grp">【<i>{m[1] + '~' + m[2]}</i>】</span>{m[3]}</React.Fragment>; }
  if (typeof o.given === 'string' && !o.givenLabel) { const g = o.given.match(/^\s*<\s*보\s*기\s*>\s*([\s\S]+)$/); if (g) { o.givenLabel = '<보기>'; o.given = g[1]; } }
  // 선지가 기호 하나뿐이면(ⓐ ⓑ ⓒ ⓓ ⓔ — 삽입 자리) 원본처럼 한 줄에 가로로 놓는다
  if (Array.isArray(o.choices) && o.choices.length >= 4 && o.choices.every(c => /^\s*[ⓐ-ⓩ]\s*$/.test(String(c)))) o.chRow = true;
  return o;
}
function scNotice(cfg, nPages, nMc, nWr, hasPts) {
  // 이음중 원본 안내문 다섯 줄 가운데 '답안지에 학년, 반, 번호, 과목코드를 표기하고…' 줄은 뺐다 — OMR·답안지를 쓰지 않는다(2026-11-25 사장님). 배점 줄은 배점이 있을 때만
  if (cfg.school === 'ieumjung') return [
    '먼저 문제지가 ( ' + (cfg.gradeNo || ' ') + ' )학년 ( ' + (cfg.subj || '영어') + ' ) 문제인지 확인합니다.',
    '문제지의 총 면수가 ( ' + nPages + ' )면인지를 정확히 확인합니다.',
  ].concat(hasPts ? ['문항에 따라 배점이 다르니, 각 물음의 끝에 표시된 배점을 참고합니다.'] : [], nWr ? ['서답형 문항의 답은 문항 아래 답란에 씁니다.'] : [], ['평가는 총 ( ' + (nMc + nWr) + ' )문항입니다.']);
  if (cfg.school === 'arago') return [
    '먼저 문제지가 ( ' + (cfg.gradeNo || ' ') + ' )학년 ( ' + scAragoSubject(cfg).subject + ' ) 문제인지 확인합니다.',
    '문제지의 총 면수가 ( ' + nPages + ' )면인지를 정확히 확인합니다.',
  ].concat(hasPts ? ['문항에 따라 배점이 다르니, 각 물음의 끝에 표시된 배점을 참고합니다.'] : [], nWr ? ['서술형은 총 ( ' + nWr + ' )문항이며, 답은 문항 아래 답란에 씁니다.'] : []);
  if (cfg.school === 'arajung') return (hasPts ? ['문항에 따라 배점이 다르니, 각 물음의 끝에 표시된 배점을 참고하시오.'] : []).concat(
    ['문항의 수는 선택형 ' + nMc + '문항' + (nWr ? ', 서답형 ' + nWr + '문항' : '') + '입니다.'], nWr ? ['서답형 답은 문항 아래 답란에 쓰시오.'] : []);
  if (cfg.school === 'wondangjung') return ['문제지는 총 ' + nPages + '면입니다.', '문항 수는 총 ' + (nMc + nWr) + '문항(선택형 ' + (nWr ? nMc + ', 서답형 ' + nWr : '1~' + nMc) + ')입니다.'].concat(nWr ? ['서답형 답은 문항 아래 답란에 쓰시오.'] : []);   // 원본의 'OMR 답안지에 바르게 표기' 줄은 뺐다
  if (cfg.school === 'ieum') return [
    '문제지는 모두 ( ' + nPages + ' )면이고 총 문항 수는 ( ' + (nMc + nWr) + ' ) 문항입니다.',
    '선택형 ( ' + nMc + ' )문항, 서답형 ( ' + nWr + ' ) 문항으로 이루어져 있으며, 문항 배점은 각 물음의 끝에 표시되어 있습니다.',
    '서답형 문항의 답안은 문항 아래 답란에 작성하시오.',   // OMR·답안지를 쓰지 않는다(2026-11-25 사장님) — 원본의 '답안지 표기 사항…' 줄은 뺐다
  ];
  return [
    '문제를 잘 읽고 물음에 답하시오.',
    '시험지는 모두 ' + nPages + '면이며, 선다형 ' + nMc + '문항' + (nWr ? ', 서답형 ' + nWr + '문항' : '') + '입니다.',
    '배점은 각 문항 뒤에 제시되어 있습니다.',
  ].concat(nWr ? ['서답형 답은 문항 아래 답란에 작성하시오.'] : []);   // 원본의 'OCR 카드에 표기' 줄은 뺐다 — OMR 을 쓰지 않는다(2026-11-25 사장님)
}
// sel·onPick — 화면에서 문항을 누르면 고른다(주간테스트 '시험지 보기'의 wt-click·wt-sel 과 같은 표시). 인쇄에는 아무 영향이 없다
function SchoolSheets({ items: rawItems, cfg, sel, onPick }) {
  const MID = cfg.school === 'ieumjung';   // 이음중
  const AGO = cfg.school === 'arago', AJ = cfg.school === 'arajung', WJ = cfg.school === 'wondangjung';   // 아라고 · 아라중 · 원당중
  const items = React.useMemo(() => (MID || AGO || AJ || WJ ? rawItems.map(it => scMidItem(it, AJ || WJ, WJ)) : rawItems), [rawItems, MID, AGO, AJ, WJ]);
  const G = Object.assign({}, SC_G[cfg.school]); G.COLW = Math.floor((G.R - G.L - G.GAP) / 2); G.COL2 = G.L + G.COLW + G.GAP; G.MID = G.L + G.COLW + Math.round(G.GAP / 2);
  const measRef = React.useRef(null);
  const [meas, setMeas] = React.useState(null);
  const nWr = items.filter(it => !it.missing && !(it.choices || []).length && it.typeLabel === '서답형').length;
  const nMc = items.length - nWr;
  const [nPages, setNPages] = React.useState(0);
  const hasPts = items.some(it => /\[\s*[\d.]+\s*점\s*\]/.test(String(it.stem || '')));
  const noticeOf = n => scNotice(cfg, n || '  ', nMc, nWr, hasPts);
  // 아라고 — 왼단 맨 위의 머리 표(학년·학기·시험명·교과명·과목코드 / 문항수·대상학급·시행 일시) + 안내문
  const aragoBox = (n) => {
    const S = scAragoSubject(cfg), term = String(cfg.term || '2026학년도 2학기 2차시험'); const semester = (term.match(/([12])\s*학기/) || [])[1] || '';
    const name = term.replace(/^\s*\d{4}\s*학년도\s*/, '').replace(/^[12]\s*학기\s*/, '') || '2차시험'; const when = String(cfg.date || '').match(/^(.*?일)\s*(.*)$/);
    const td = { border: '1px solid #000', padding: 0, whiteSpace: 'nowrap', overflow: 'hidden' };
    return (<div style={{ width: G.COLW + 'px' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', border: '1.6px solid #000', fontFamily: SC_F.dotum, fontWeight: 700, fontSize: '13.5px', lineHeight: 1.2, textAlign: 'center' }}>
        <colgroup>{[18, 13, 13, 12, 25, 19].map((w, i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
        <tbody>
          <tr style={{ height: '18px' }}><td style={td}>학년</td><td style={td}>학기</td><td style={td} colSpan={2}>시험명</td><td style={td}>교과명</td><td style={td}>과목코드</td></tr>
          <tr style={{ height: '34px', fontSize: '15px' }}><td style={td}>{cfg.gradeNo}</td><td style={td}>{semester}</td><td style={td} colSpan={2}>{name}</td><td style={td}>{S.subject}</td><td style={td}>{S.code}</td></tr>
          <tr style={{ height: '19px' }}><td style={td}>문항수</td><td style={td} colSpan={2}>{'[' + (nMc + nWr) + ']문항'}</td><td style={td} rowSpan={2}>시행<br />일시</td><td style={td} colSpan={2} rowSpan={2}>{when ? <React.Fragment>{when[1]}<br />{when[2]}</React.Fragment> : cfg.date}</td></tr>
          <tr style={{ height: '19px' }}><td style={td}>대상학급</td><td style={td} colSpan={2}>{cfg.klass || '전체'}</td></tr>
        </tbody>
      </table>
      <div style={{ fontFamily: SC_F.dotum, fontWeight: 700, fontSize: '11.6px', lineHeight: 1.5, padding: '16px 4px 10px', borderBottom: '2px solid #000', wordBreak: 'keep-all' }}>
        {noticeOf(n).map((l, i) => <div key={i} style={{ paddingLeft: '0.6em', textIndent: '-0.6em' }}>{'·' + l}</div>)}
      </div>
    </div>);
  };
  // 아라중 — 저작권 상자 · 안내 상자 · 가는 줄. 저작권은 학교가 아니라 우리 것이다
  const ajBox = (n) => (<div style={{ width: G.COLW + 'px', borderBottom: '1px solid #000' }}>
    {[['이 시험문제의 저작권은 에스엘프라임학원에 있습니다. 저작권법에 의해 보호받는 저작물이므로 전재와 복제는 금지되며, 이를 어길 시 저작권법에 의거 처벌될 수 있습니다.'], noticeOf(n)].map((a, k) => (
      <div key={k} style={{ border: '1px solid #000', padding: '6px 7px', marginBottom: '9px', fontFamily: SC_F.dotum, fontWeight: 700, fontSize: '11.4px', lineHeight: 1.6, wordBreak: 'keep-all' }}>
        {a.map((l, i) => <div key={i} style={{ paddingLeft: '1.25em', textIndent: '-1.25em' }}>{'※ ' + l}</div>)}
      </div>))}
  </div>);
  const wjBox = (n) => (<div style={{ width: G.COLW + 'px', boxSizing: 'border-box', border: '1px solid #000', padding: '2px 10px 3px', fontFamily: SC_F.gyeonmj, fontWeight: 800, fontSize: '14px', lineHeight: '22.6px' }}>
    {noticeOf(n).map((l, i) => <div key={i} style={{ whiteSpace: 'nowrap' }}>{'•\u00a0 ' + l}</div>)}
  </div>);
  const noticeBox = (n) => WJ ? wjBox(n) : AGO ? aragoBox(n) : AJ ? ajBox(n) : MID ? (
    <div style={{ width: G.COLW + 'px', fontFamily: SC_F.batang, fontSize: '12.2px', fontWeight: 700, lineHeight: '17.2px', paddingBottom: '11px', borderBottom: '1px solid #000', wordBreak: 'keep-all', letterSpacing: '-0.2px' }}>
      {noticeOf(n).map((l, i) => <div key={i} style={{ paddingLeft: '0.85em', textIndent: '-0.85em' }}>{'•' + l}</div>)}
    </div>
  ) : (
    <div style={{ width: G.COLW + 'px', fontFamily: cfg.school === 'ieum' ? SC_F.batang : SC_F.gungseo, fontSize: '11.5px', fontWeight: cfg.school === 'ieum' ? 400 : 700, lineHeight: 1.6, paddingBottom: '7px', borderBottom: cfg.school === 'ieum' ? 'none' : '1px solid #000', wordBreak: 'keep-all' }}>
      {noticeOf(n).map((l, i) => <div key={i} style={{ paddingLeft: '0.9em', textIndent: '-0.9em' }}>{(cfg.school === 'ieum' ? '• ' : '·') + l}</div>)}
    </div>
  );
  React.useLayoutEffect(() => {
    const c = measRef.current; if (!c) return;
    const itemH = Array.from(c.querySelectorAll('[data-wt-item]')).map(el => {
      const kids = Array.from(el.children); const tops = kids.map(k => k.offsetTop - el.offsetTop);
      return { total: el.offsetHeight, parts: kids.map((k, j) => ((j + 1 < kids.length ? tops[j + 1] : el.offsetHeight) - tops[j])), stem: kids.map(k => /(^| )wt-stem( |$)/.test(k.className || '')) };
    });
    const boxEl = c.querySelector('[data-sc-box]');
    setMeas({ itemH, boxH: boxEl ? boxEl.offsetHeight : 90 });
  }, [items]);
  const measure = (
    <div data-noprint="" style={{ position: 'absolute', left: '-99999px', top: 0, visibility: 'hidden' }}>
      <div ref={measRef} className="wt" style={{ width: G.COLW + 'px', display: 'flow-root' }}>
        {items.map((it, i) => <div key={it.id} data-wt-item="" className="wt-item">{wtItemParts(it, i + 1)}</div>)}
        <div data-sc-box="">{noticeBox(88)}</div>
      </div>
    </div>
  );
  if (!meas || meas.itemH.length !== items.length) return <div className="sc"><style>{WT_CSS + scCss(cfg.school)}</style>{measure}</div>;
  const colTop = (page, col) => page === 0 ? (col === 0 ? G.TOP1 + meas.boxH + (G.BOXGAP || 14) : G.COL2TOP || G.TOP1) : G.TOPN;
  const pages = []; let page = 0, col = 0, used = 0;
  const cap = () => G.BOTTOM - colTop(page, col) - (col ? G.CONT || 0 : 0);
  const cell = () => { while (pages.length <= page) pages.push([[], []]); return pages[page][col]; };
  const next = () => { if (col === 0) col = 1; else { col = 0; page += 1; } used = 0; };
  items.forEach((it, i) => {
    const h = meas.itemH[i];
    // 장문 묶음(it.boxed — 단락 상자 지문에 문항 여럿): 지문 밑에 문항을 억지로 끼우지 않는다(2026-12-08 사장님 — "과감하게 오른쪽에서 시작해도 돼").
    // 지문 아래 남은 자리에 그 묶음의 문항(it.mates 개 더)이 다 들어가지 않으면 첫 발문부터 다음 단에서 시작한다.
    const s0 = it.boxed && h.stem ? h.stem.indexOf(true) : -1;
    if (s0 > 0) {
      const sum = a => a.reduce((x, y) => x + y, 0); const headH = sum(h.parts.slice(0, s0));
      let tail = sum(h.parts.slice(s0)); for (let k = 1; k <= (it.mates || 0) && i + k < items.length; k++) tail += meas.itemH[i + k].total;
      if (used > 0 && used + headH > cap()) next();
      let chunk = [];
      h.parts.forEach((ph, j) => {
        if ((j === s0 && used > 0 && used + tail > cap()) || (used + ph > cap() && (used > 0 || chunk.length))) { if (chunk.length) cell().push({ it, i, parts: chunk }); chunk = []; next(); }
        chunk.push(j); used += ph; });
      if (chunk.length) cell().push({ it, i, parts: chunk }); used += 22; return;
    }
    if (used > 0 && used + h.total > cap()) next();
    if (h.total <= cap()) { cell().push({ it, i, parts: null }); used += h.total; return; }
    let chunk = [];
    // 발문은 바로 뒤 조각(선지·주어진 글)과 떨어뜨리지 않는다 — 발문만 단 맨 아래에 남고 선지가 옆 단 위로 넘어갔다(2026-12-08 사장님, 원당고1 장문 묶음 1번)
    h.parts.forEach((ph, j) => { const keep = h.stem && h.stem[j] && j + 1 < h.parts.length ? h.parts[j + 1] : 0; if (used + ph + keep > cap() && (used > 0 || chunk.length)) { if (chunk.length) cell().push({ it, i, parts: chunk }); chunk = []; next(); } chunk.push(j); used += ph; });
    if (chunk.length) cell().push({ it, i, parts: chunk }); used += 22;
  });
  if (!pages.length) pages.push([[], []]);
  const total = pages.length;
  // 이음중 마지막 쪽의 '확인 사항' 상자(오른쪽 단 맨 아래) — 자리가 남을 때만. 안 남으면 꼬리 왼쪽에 저작권 두 줄로
  const NOTE_H = 82; const noteRoom = (MID || AGO) && (page < total - 1 || col === 0 || used + NOTE_H + 14 <= G.BOTTOM - colTop(page, 1));
  const abs = x => Object.assign({ position: 'absolute' }, x);
  const B = { fontFamily: SC_SANS, fontWeight: 700, whiteSpace: 'nowrap', lineHeight: 1 };
  const rule = (top, w) => <div style={abs({ left: G.L, width: G.R - G.L, top, borderTop: (w || 1.4) + 'px solid #000' })} />;
  // 색은 전부 검정(사장님 — "무조건 검정색"). 원본 스캔의 회색 과목명도 검정으로.
  // 첫 쪽 머리 — 학교 원본 시험지(스캔본, in/exam.pdf · in/ieum1/exam.pdf) 1쪽에서 잰 자리·크기를 A4 로 옮겼다(2026-11-19 사장님 — "원본 시험지랑 비교").
  // 원본 글꼴(HY헤드라인·HY신명조·HY궁서)은 없으면 비슷한 것으로 — 맥은 Apple SD Gothic Neo ExtraBold·AppleMyungjo.
  const header = p => {
    const HV = { fontFamily: SC_F.heavy, fontWeight: 900, whiteSpace: 'nowrap', lineHeight: 1 };
    if (cfg.school === 'wondang') {
      const U = SC_UP.wondang.p1, UN = SC_UP.wondang.pn;   // 머리를 올린 양(아래 top 값은 원본에서 잰 자리 − 올린 양)
      // 둘째 쪽부터 — 원본 2쪽: 왼쪽 과목(영어Ⅱ) · 오른쪽 학년·반, 굵은 머리 글씨 + 아래 굵은 줄
      if (p > 0) return (<React.Fragment>
        <div style={abs(Object.assign({ left: 80, top: 65 - UN, fontSize: '25px' }, HV))}>{cfg.subject}</div>
        <div style={abs(Object.assign({ right: 794 - 735, top: 65 - UN, fontSize: '25px', letterSpacing: '-0.3px' }, HV))}>{cfg.klass}</div>
        {rule(G.RULEN, 2)}
      </React.Fragment>);
      return (<React.Fragment>
        <div style={abs(Object.assign({ left: 80, top: 61 - U, fontSize: '22px', letterSpacing: '-0.3px' }, HV))}>{cfg.term}</div>
        <div style={abs(Object.assign({ right: 794 - 712, top: 61 - U, fontSize: '22px', letterSpacing: '-0.3px' }, HV))}>{cfg.klass}</div>
        {rule(91 - U, 1.2)}
        {/* 날짜를 비우면(2026-11-20 사장님) 과목(영어Ⅱ)을 위아래 두 줄 사이 가운데로 — 날짜 자리가 비어 위로 쏠려 보였다 */}
        <div style={abs(Object.assign({ left: 80, top: 136 - U, fontSize: '25px', letterSpacing: '-0.5px' }, HV))}>{cfg.name}</div>
        <div style={abs(Object.assign({ left: 394, width: 200, textAlign: 'center', top: cfg.date ? 101 - U : Math.round((91 - U + G.RULE1) / 2 - 20), fontSize: '40px', color: '#000' }, HV))}>{cfg.subject}{cfg.subNote ? <span style={{ fontSize: '13px', marginLeft: '12px', color: '#000' }}>{cfg.subNote}</span> : null}</div>
        <div style={abs(Object.assign({ left: 387, width: 216, textAlign: 'center', top: 163 - U, fontSize: '23px', letterSpacing: '-0.3px' }, HV))}>{cfg.date}</div>
        {rule(G.RULE1, 1.2)}
      </React.Fragment>);
    }
    if (WJ) {
      const KM = { fontFamily: SC_F.gyeonmj, fontWeight: 800, whiteSpace: 'nowrap', lineHeight: 1 }, g = cfg.gradeNo || ' ';
      const no = <div style={abs({ right: 58, top: p ? 40 : 109, fontFamily: "'Times New Roman', Times, serif", fontStyle: 'italic', fontWeight: 700, fontSize: '27px', lineHeight: 1 })}>{p + 1}</div>;
      if (p > 0) return (<React.Fragment>
        <div style={abs(Object.assign({ left: 0, right: 0, textAlign: 'center', top: 39, fontSize: '28px', wordSpacing: '9px', WebkitTextStroke: '0.7px #000' }, KM))}>{g + '학년 ' + String(cfg.subj || '영어').split('').join(' ')}</div>
        {no}{rule(G.RULEN, 1.3)}{rule(G.RULEB, 1.3)}
      </React.Fragment>);
      const term = String(cfg.term || ''), full = /학년(?!도)/.test(term) ? term : term.replace(/(학기)\s*/, '$1 ' + g + '학년 ');
      return (<React.Fragment>
        <div style={abs({ left: 0, right: 0, textAlign: 'center', top: 36, fontFamily: SC_F.sinmj, fontSize: '20.5px', letterSpacing: '0.6px', whiteSpace: 'nowrap', lineHeight: 1 })}>{full}</div>
        <div style={abs(Object.assign({ left: 0, right: 0, textAlign: 'center', top: 67, fontSize: '42px', wordSpacing: '14px', WebkitTextStroke: '1.1px #000' }, KM))}>{String(cfg.subj || '영어').split('').join(' ')}</div>
        {cfg.date ? <div style={abs(Object.assign({ left: G.L, top: 110, height: 25, boxSizing: 'border-box', border: '1.6px solid #000', padding: '4px 10px', fontSize: '14.5px' }, KM))}>{cfg.date}</div> : null}
        {no}{rule(G.RULE1, 1.3)}{rule(G.RULEB, 1.3)}
      </React.Fragment>);
    }
    if (AGO || AJ) {
      const frame = <div style={abs({ left: 44, top: 40, width: 706, height: 1012, boxSizing: 'border-box', border: '1px solid #000' })} />;
      if (AGO || p > 0) return frame;
      const cell = (l, t, w, h, x, fs) => <div style={abs({ left: l, top: t, width: w, height: h, boxSizing: 'border-box', border: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: SC_F.dotum, fontWeight: 700, fontSize: fs + 'px' })}>{x}</div>;
      return (<React.Fragment>
        {frame}
        <div style={abs({ left: 55, top: 51, width: 684, height: 122, boxSizing: 'border-box', border: '1px solid #000' })} />
        {cell(57, 53, 331, 87, <div style={{ lineHeight: 1.32 }}>{cfg.term || '2026학년도 2학기 2차 시험'}<br />{'( ' + (cfg.subj || '영어') + ' )교과 ( ' + (cfg.gradeNo || ' ') + ' )학년'}</div>, 23.5)}
        {cell(387, 53, 350, 87, '', 12)}
        {cell(57, 139, 82, 32, '과목 코드', 15)}{cell(138, 139, 83, 32, cfg.code == null ? '03' : cfg.code, 18)}{cell(220, 139, 83, 32, '시행 일시', 15)}{cell(302, 139, 435, 32, cfg.date, 17.5)}
      </React.Fragment>);
    }
    if (MID) {
      // 위쪽 두 글(학년도·시행일)은 원본이 장평을 좁힌 고딕이다 — 글자 폭만 줄인다(글자는 벡터 그대로)
      const NR = { fontFamily: SC_F.dotum, fontWeight: 600, fontSize: '18.5px', whiteSpace: 'nowrap', lineHeight: 1, transform: 'scaleX(0.76)' };
      const subject = cfg.subject || ((cfg.gradeNo ? cfg.gradeNo + '학년 ' : '') + (cfg.subj || '영어'));
      const tag = cfg.gradeTag || ('( ' + (cfg.gradeNo || ' ') + ' )학년 (  ' + (cfg.subj || '영어') + '  )과목');
      if (p > 0) return (<React.Fragment>
        <div style={abs(Object.assign({}, NR, { left: G.L + 1, top: G.RULEN - 25, transformOrigin: 'left center' }))}>{cfg.term}</div>
        <div style={abs(Object.assign({}, NR, { right: 794 - G.R + 8, top: G.RULEN - 25, transformOrigin: 'right center' }))}>{tag}</div>
        {rule(G.RULEN, 1.6)}
      </React.Fragment>);
      const cellC = { display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' };
      return (<React.Fragment>
        <div style={abs(Object.assign({}, NR, { left: G.L, top: 55 - SC_UP.ieumjung.p1, transformOrigin: 'left center' }))}>{cfg.term}</div>
        <div style={abs(Object.assign({}, NR, { right: 794 - G.R + 9, top: 55 - SC_UP.ieumjung.p1, transformOrigin: 'right center' }))}>{cfg.date}</div>
        {/* 쪽 폭 전체를 두른 상자 — 왼쪽에 교과명 · 과목코드 칸, 오른쪽은 빈칸(원본 그대로) */}
        <div style={abs({ left: G.L, top: 85 - SC_UP.ieumjung.p1, width: G.R - G.L, height: 76, boxSizing: 'border-box', border: '1.3px solid #000', display: 'flex' })}>
          <div style={Object.assign({}, cellC, { width: 24, borderRight: '1px solid #000', flexDirection: 'column', justifyContent: 'space-evenly', fontFamily: SC_F.batang, fontSize: '12.5px', lineHeight: 1 })}><span>교</span><span>과</span><span>명</span></div>
          <div style={Object.assign({}, cellC, HV, { width: 179, borderRight: '1px solid #000', fontSize: '31px', wordSpacing: '3px' })}>{subject}</div>
          <div style={{ width: 59, borderRight: '1px solid #000', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
            <div style={Object.assign({}, cellC, { height: 18, borderBottom: '1px solid #000', fontFamily: SC_F.dotum, fontSize: '12.5px', whiteSpace: 'nowrap', lineHeight: 1 })}>과목코드</div>
            <div style={Object.assign({}, cellC, HV, { flex: 1, fontSize: '22px', transform: 'scaleX(0.85)' })}>{cfg.code == null ? '10' : cfg.code}</div>
          </div>
        </div>
        {rule(G.RULE1, 1.7)}
      </React.Fragment>);
    }
    const V = SC_UP.ieum.p1, VN = SC_UP.ieum.pn;
    if (p === 0) return (<React.Fragment>
      <div style={abs(Object.assign({ left: 0, right: 0, textAlign: 'center', top: 82 - V, fontSize: '22px', letterSpacing: '-0.2px', wordSpacing: '3px' }, HV))}>{cfg.title}</div>
      <div style={abs(Object.assign({ left: 72, top: 134 - V, fontSize: '21px', letterSpacing: '-0.2px', wordSpacing: '2px' }, HV))}>{cfg.date}</div>
      {cfg.period ? <div style={abs({ left: 72, top: 167 - V, height: 27, width: 108, boxSizing: 'border-box', border: '1.2px solid #000', borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SC_F.batang, fontWeight: 700, fontSize: '19px', whiteSpace: 'nowrap', wordSpacing: '3px' })}>{cfg.period}</div> : null}
      <div style={abs(Object.assign({ left: 0, right: 0, textAlign: 'center', top: 138 - V, fontSize: '50px', color: '#000', letterSpacing: '0.5px' }, HV))}>{cfg.subject}</div>
      {cfg.code ? <div style={abs({ right: 794 - 727, top: 141 - V, width: 141, height: 42, boxSizing: 'border-box', border: '1.2px solid #000', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-evenly', fontFamily: SC_F.heavy, fontWeight: 900, whiteSpace: 'nowrap' })}><span style={{ fontSize: '17px' }}>과목코드</span><span style={{ fontSize: '21px' }}>{cfg.code}</span></div> : null}
      {rule(G.RULE1, 1.4)}
    </React.Fragment>);
    // 둘째 쪽부터 — 원본 2쪽: 왼쪽 학년도·학기 · 오른쪽 ( 학년 )( 과목 ), 굵은 머리 글씨 + 아래 줄
    return (<React.Fragment>
      <div style={abs(Object.assign({ left: 75, top: 67 - VN, fontSize: '22px', letterSpacing: '-0.3px', wordSpacing: '2px' }, HV))}>{cfg.term}</div>
      <div style={abs(Object.assign({ right: 794 - 728, top: 67 - VN, fontSize: '22px', letterSpacing: '-0.3px', wordSpacing: '2px' }, HV))}>{cfg.gradeTag}</div>
      {rule(G.RULEN, 1.4)}
    </React.Fragment>);
  };
  // 꼬리 — 원본처럼 가운데 아래 사선 칸(현재 쪽 / 전체 쪽), 그 오른쪽에 저작권. 저작권 글은 학교가 아니라 우리(에스엘프라임학원) 것 — 우리가 만든 시험지다
  // 이음중 꼬리 — 가운데 쪽 칸(현재 / 전체) · 오른쪽에 '-다음 면에 계속-' 과 학교 이름. 저작권은 마지막 쪽 '확인 사항' 상자에(자리가 없으면 왼쪽 아래 두 줄)
  const footerMid = p => (<React.Fragment>
    <div style={abs({ left: G.MID - 35, top: 1058, width: 70, height: 24, boxSizing: 'border-box', border: '1.3px solid #000', fontFamily: SC_F.dotum, fontSize: '14px', fontWeight: 700, lineHeight: 1 })}>
      <svg style={abs({ left: 0, top: 0, width: '100%', height: '100%' })}><line x1="100%" y1="0" x2="0" y2="100%" stroke="#000" strokeWidth="1.1" /></svg>
      <span style={abs({ left: 9, top: 2 })}>{p}</span><span style={abs({ right: 9, bottom: 1 })}>{total}</span>
    </div>
    {p < total && <div style={abs({ right: 794 - G.R + 2, top: 1056, fontFamily: SC_F.batang, fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap', lineHeight: 1 })}>-다음 면에 계속-</div>}
    <div style={abs({ right: 794 - G.R - 1, top: 1072, fontFamily: SC_F.dotum, fontWeight: 600, fontSize: '19px', whiteSpace: 'nowrap', lineHeight: 1, transform: 'scaleX(0.8)', transformOrigin: 'right center' })}>{cfg.name || '인천이음중학교'}</div>
    {p === total && noteRoom && noteBox}
    {p === total && !noteRoom && <div style={abs({ left: G.L, top: 1062, fontFamily: SC_F.batangche, fontSize: '10px', lineHeight: 1.55, whiteSpace: 'nowrap' })}>
      <div>◎ 이 문제지에 대한 저작권은 에스엘프라임학원에 있습니다.</div>
      <div>무단 전송·복제·배포 시 저작권법에 의거 처벌될 수 있습니다.</div>
    </div>}
  </React.Fragment>);
  // 마지막 쪽 오른단 맨 아래의 '확인 사항' 상자 — 이음중·아라고
  const noteBox = (<div style={abs({ left: G.COL2, width: G.COLW, bottom: 1123 - (G.BOTTOM + 2), boxSizing: 'border-box', border: '1px solid #000', padding: '7px 12px 8px', fontFamily: SC_F.batang, fontSize: '11.5px', lineHeight: 1.75, wordBreak: 'keep-all' })}>
    <div>* 확인 사항</div>
    <div style={{ paddingLeft: '1.5em', textIndent: '-1.1em' }}>○ 이 시험문제의 저작권은 에스엘프라임학원에 있습니다. 무단 전송·복제·배포 시 저작권법에 의거 처벌될 수 있습니다.</div>
  </div>);
  // 아라고 꼬리 — 왼쪽 (학년)(과목) · 가운데 전체-현재 · 오른쪽 학교 이름 / 아라중 꼬리 — 가운데 한 줄
  const footerAra = p => {
    const F = { fontFamily: SC_F.dotum, fontWeight: 700, whiteSpace: 'nowrap', lineHeight: 1, top: 1064 };
    if (AJ) return <div style={abs(Object.assign({ left: 44, width: 706, textAlign: 'center', fontSize: '13.5px' }, F))}>{(cfg.gradeNo || ' ') + '학년 (' + (cfg.subj || '영어') + ') ' + total + '쪽 중 ' + p + '쪽'}</div>;
    return (<React.Fragment>
      <div style={abs(Object.assign({ left: 44, fontSize: '14.5px' }, F))}>{'(' + (cfg.gradeNo || ' ') + ')학년 (' + scAragoSubject(cfg).subject + ')'}</div>
      <div style={abs(Object.assign({ left: 44, width: 706, textAlign: 'center', fontSize: '14px' }, F))}>{total + '-' + p}</div>
      <div style={abs(Object.assign({ right: 44, fontSize: '14.5px' }, F))}>{cfg.name || '인천아라고등학교'}</div>
      {p === total && noteRoom && noteBox}
      {p === total && !noteRoom && <div style={abs({ left: 44, width: 706, top: 1084, textAlign: 'center', fontFamily: SC_F.batangche, fontSize: '10px', lineHeight: 1.4, whiteSpace: 'nowrap' })}>◎ 이 문제지에 대한 저작권은 에스엘프라임학원에 있습니다. 무단 전송·복제·배포 시 저작권법에 의거 처벌될 수 있습니다.</div>}
    </React.Fragment>);
  };
  // 원당중 꼬리 — 가운데 쪽 칸 · 그 아래 저작권 한 줄 · 오른단 맨 아래 '− 뒷면에 계속 −'(홀수 쪽) / '− 다음 장에 계속 −'(짝수 쪽)
  const footerWj = p => (<React.Fragment>
    <div style={abs({ left: G.MID - 30, top: 1041, width: 60, height: 26, boxSizing: 'border-box', border: '1.2px solid #000', fontFamily: SC_F.sinmj, fontSize: '14px', fontWeight: 700, lineHeight: 1 })}>
      <svg style={abs({ left: 0, top: 0, width: '100%', height: '100%' })}><line x1="100%" y1="0" x2="0" y2="100%" stroke="#000" strokeWidth="1.1" /></svg>
      <span style={abs({ left: 9, top: 3 })}>{p}</span><span style={abs({ right: 9, bottom: 3 })}>{total}</span>
    </div>
    <div style={abs({ left: 0, right: 0, top: 1073, textAlign: 'center', fontFamily: SC_F.gyeonmj, fontWeight: 700, fontSize: '10.5px', whiteSpace: 'nowrap', lineHeight: 1 })}>이 문제지에 관한 저작권은 에스엘프라임학원에 있습니다.</div>
    {p < total && <div style={abs({ right: 794 - G.R + 6, top: 1012, fontFamily: SC_F.sinmj, fontSize: '13.3px', whiteSpace: 'nowrap', lineHeight: 1 })}>{'− ' + (p % 2 ? '뒷면에' : '다음 장에') + ' 계속 −'}</div>}
  </React.Fragment>);
  const footer = p => WJ ? footerWj(p) : AGO || AJ ? footerAra(p) : MID ? footerMid(p) : (<React.Fragment>
    <div style={abs({ left: G.MID - 31, top: 1058, width: 62, height: 26, border: '1.3px solid #000', fontFamily: WT_SERIF, fontSize: '15px', fontWeight: 700 })}>
      {/* `/` 사선은 진짜 선(SVG)으로 — 그라데이션은 PDF 에서 그림이 된다(2026-11-23 사장님: 화면용 그리기 금지) */}
      <svg style={abs({ left: 0, top: 0, width: '100%', height: '100%' })}><line x1="100%" y1="0" x2="0" y2="100%" stroke="#000" strokeWidth="1.4" /></svg>
      <span style={abs({ left: 7, top: -1 })}>{p}</span><span style={abs({ right: 7, bottom: -2 })}>{total}</span>
    </div>
    <div style={abs({ left: G.MID + 46, top: 1059, fontFamily: SC_F.batangche, fontSize: '10px', fontWeight: cfg.school === 'wondang' ? 700 : 400, lineHeight: 1.55, whiteSpace: 'nowrap' })}>
      <div>◎ 이 문제지에 대한 저작권은 에스엘프라임학원에 있습니다.</div>
      <div>무단 전송·복제·배포 시 저작권법에 의거 처벌될 수 있습니다.</div>
    </div>
  </React.Fragment>);
  const vTop = p => p === 0 ? G.VTOP || G.RULE1 : G.RULEN || G.TOPN;   // 가운데 세로줄이 시작하는 곳
  const sheetStyle = { position: 'relative', width: '794px', height: '1123px', margin: '0 auto 28px', background: '#fff', color: '#000', overflow: 'hidden' };
  return (
    <div className="sc">
      <style>{WT_CSS + scCss(cfg.school)}</style>
      {measure}
      {pages.map((cols, p) => (
        <div data-sheet="" key={p} style={sheetStyle}>
          {header(p)}
          <div style={abs({ left: G.MID, top: vTop(p), height: (G.VEND || G.BOTTOM + 8) - vTop(p), borderLeft: '1px solid #000' })} />
          {p === 0 && <div style={abs({ left: G.L, top: G.TOP1 })}>{noticeBox(total)}</div>}
          {cols.map((cells, ci) => (
            <div key={ci} className="wt" style={abs({ left: ci === 0 ? G.L : G.COL2, top: colTop(p, ci), width: G.COLW })}>
              {cells.map((c, k) => { const all = wtItemParts(c.it, c.i + 1); const shown = c.parts ? c.parts.map(j => all[j]) : all;
                return <div key={k} data-no={c.it.num} className={'wt-item' + (onPick ? ' wt-click' : '') + (sel === c.it.num ? ' wt-sel' : '')} onClick={onPick ? () => onPick(c.it.num) : undefined} style={c.parts && c.parts[c.parts.length - 1] !== all.length - 1 ? { paddingBottom: 0 } : null}>{shown}</div>; })}
            </div>
          ))}
          {footer(p + 1)}
        </div>
      ))}
      {/* 시험지가 짝수 쪽으로 끝나면 백지 한 장을 더한다 — 정답지가 다음 장을 넘겨야 나오게(2026-11-19 사장님) */}
      {total % 2 === 0 && !cfg.noAns && <div data-sheet="" data-sc-blank="" className="wt-print-only" style={sheetStyle} />}
    </div>
  );
}
