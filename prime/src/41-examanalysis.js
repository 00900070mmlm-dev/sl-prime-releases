// 시험분석(ExamAnalysisApp) — 실제 학교 시험지를 왼쪽에 펼치고 문항을 누르면 오른쪽에 분석(정답·풀이·난도·지문 변형률)과 파이널 테스트 적중(문항·밑줄 비교)이 뜬다.
// 2026-12-16 사장님 — "분석지는 사내프로그램 시험분석 앱에 넣어줘", "조교제외 모두 볼 수 있게". 신UI 전용. 2026-12-22 — 영어 시험이라 수학·국어·과학 강사에게도 안 뜬다(01-core.js PERM_GROUPS).
// 자료(시험지 글·정답·풀이)는 DB 표 exam_analyses 에만 있다 — 이 파일은 공개 번들로 나가므로 시험 글을 적지 않는다.
// 화면은 그림자 DOM 안에서 그린다 — 시험지 조판 CSS(.q·.sh·.bar …)의 짧은 이름이 앱의 다른 화면과 섞이지 않게.
const EA_FONT = `@font-face{font-family:'SC Heavy';src:local('AppleSDGothicNeo-ExtraBold'),local('Apple SD Gothic Neo ExtraBold')}`;   // @font-face 는 그림자 DOM 안에서 안 먹는다 — 문서에 한 번 단다
const EA_SHEET = `.sh{position:relative;width:794px;height:1123px;background:#fff;color:#000;overflow:hidden}.sh *{box-sizing:border-box}.sh .ab{position:absolute}
.qc{color:#000;font-family:'Times New Roman','AppleMyungjo',Batang,serif;word-break:keep-all;overflow-wrap:break-word;text-decoration-skip-ink:none}
.qc u{text-underline-offset:2px;text-decoration-thickness:1px;text-decoration-skip-ink:none}
.q{display:flow-root}.q>div{display:flow-root}.b-lead{padding-bottom:6px}.b-lead i,.b-stem b{font-family:'Times New Roman',serif;font-style:italic;font-weight:700}.b-lead i{font-size:1.15em}.b-lead em{font-style:normal;font-weight:700;margin-right:4px}
.b-stem{padding:0 0 5px 1.5em;text-indent:-1.5em}.b-stem b{font-size:1.42em;line-height:1;margin-right:6px}.b-stem b.w{font-family:'HY궁서','HYGungSo-Bold','AppleMyungjo','Batang',serif;font-size:1.3em}.b-stem.en{text-align:justify;padding-left:0;text-indent:0}
.b-p{text-align:justify;text-indent:1em;padding-bottom:2px}.b-p.ft{text-align:right;text-indent:0}.b-p.ni{text-indent:0}
.b-box{padding:2px 0 7px}.b-box>div{border:1px solid #000;padding:6px 9px;position:relative;text-align:justify}.b-box p{margin:0;text-indent:1em}.b-box p.ni{text-indent:0}.b-box p.hg{padding-left:1.2em;text-indent:-1.2em;text-align:left}
.b-box.lb{padding-top:13px}.b-box.lb>div{padding:14px 12px 9px}.b-box.lb h6{position:absolute;left:0;right:0;top:-.75em;margin:0;text-align:center;font:inherit;line-height:1.5}.b-box.lb h6 span{background:#fff;padding:0 8px}.b-box.ct p{text-align:center;text-indent:0}
.b-ar{text-align:center;padding:0 0 4px}.b-part{text-align:justify;padding:0 0 4px}.b-ans{display:flex!important;gap:8px;padding:12px 0 8px}.b-ans s{flex:1;border-bottom:1px solid #000;text-decoration:none;height:1.4em}
.b-op{padding:5px 0 0 6px}.b-op .o{padding-left:1.5em;text-indent:-1.5em;text-align:justify}.b-op .o>span:first-child,.b-op td:first-child{font-family:'AppleMyungjo',Batang,serif}.b-op .o>span:first-child{display:inline-block;width:1.5em;text-indent:0}
.b-op.row{display:flex!important}.b-op.row .o{flex:1}.b-op.g3{display:grid!important;grid-template-columns:repeat(3,1fr);row-gap:2px}.b-op.g2{display:grid!important;grid-template-columns:1fr 1fr}.b-op table{border-collapse:collapse;font:inherit}.b-op td{padding:0 6px 0 0}.b-op td.d{padding:0 10px}.b-op th{font-weight:400;text-align:center}
.bl{display:inline-block;border-bottom:1px solid #000;height:1em;vertical-align:baseline;max-width:100%;text-indent:0}.bk{border-bottom:1px solid #000;padding:0 16px;white-space:nowrap}`;
const EA_CSS = `*{box-sizing:border-box}
.ea{height:100%;overflow:hidden;container-type:size;background:var(--ground);color:var(--text);font-family:Inter,'Spoqa Han Sans Neo','Malgun Gothic',system-ui,sans-serif;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.num{font-variant-numeric:tabular-nums}
.bar{flex:none;height:60px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 20px;background:var(--surface);border-bottom:1px solid var(--border)}
.seg{display:flex;background:var(--raised);border-radius:6px;padding:3px;position:relative}.seg i{position:absolute;top:3px;left:3px;width:88px;height:30px;background:var(--surface);border-radius:4px;box-shadow:0 0 0 1px var(--border);transition:transform .18s var(--ease)}
.seg button{position:relative;width:88px;height:30px;font-size:14px;color:var(--muted);border-radius:4px;white-space:nowrap}.seg button[aria-pressed=true]{color:var(--text);font-weight:600}
.meta{font-size:13px;color:var(--muted);white-space:nowrap}
.split{flex:1;min-height:0;display:grid;grid-template-columns:836px minmax(0,1fr)}
.paper{overflow:auto;background:var(--raised);border-right:1px solid var(--border);padding:20px}.sh{margin:0 auto 20px;border:0;outline:1px solid var(--border)}
.q{cursor:pointer;border-radius:3px;transition:background .12s}.q:hover{background:rgba(29,95,191,.06)}.q.on{background:rgba(29,95,191,.09);box-shadow:0 0 0 2px rgba(29,95,191,.6)}
.side{overflow-y:auto;padding:24px 28px 60px}
.in{max-width:820px;margin:0 auto}
h1{font-size:28px;letter-spacing:-.03em;margin:0;line-height:1.2;word-break:keep-all}.sub{font-size:14px;color:var(--muted);margin:8px 0 0}
h2{font-size:17px;margin:32px 0 12px;letter-spacing:-.02em}
.card{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:20px}
.nos{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:20px}.nos button{min-width:32px;height:30px;padding:0 7px;border:1px solid var(--control);border-radius:6px;font-size:13px;background:var(--surface);transition:background .14s}.nos button:hover{background:var(--active)}.nos button[aria-pressed=true]{background:var(--ink);color:var(--ink-text);border-color:var(--ink);font-weight:600}
.kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-top:20px}.kp .card{padding:16px}.kp span{font-size:13px;color:var(--muted);display:block}.kp b{font-size:30px;letter-spacing:-.03em;display:block;margin-top:8px;line-height:1}.kp small{font-size:13px;color:var(--muted);font-weight:400;margin-left:3px}
.hb{display:grid;grid-template-columns:minmax(130px,210px) 1fr 52px;gap:12px;align-items:center;padding:6px 0;font-size:13.5px}.hb .t{height:10px;background:var(--rule);border-radius:3px;overflow:hidden}.hb .f{height:100%;background:var(--bar);border-radius:3px}.hb.hi .f{background:var(--hue)}.hb b{text-align:right}.hb em{font-style:normal;color:var(--muted);font-size:12px;margin-left:4px}
.dt{padding:6px 20px}.dt .r{display:grid;grid-template-columns:44px minmax(0,1fr) 60px 64px;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--border);font-size:13.5px}.dt .r:first-child{border-top:0}.dt .hd{color:var(--muted);font-size:13px;padding:10px 0}.dt .r>b{font-size:22px;letter-spacing:-.03em;line-height:1}.dt .r>span:nth-last-child(-n+2){text-align:right;white-space:nowrap}.dt .lk button{min-width:34px}.dt .z{color:var(--grey)}
.top{display:grid;grid-template-columns:1fr auto;gap:16px;align-items:start}.no{font-size:44px;font-weight:700;letter-spacing:-.04em;line-height:1}.ty{font-size:18px;font-weight:600;margin-top:12px}
.nav{display:flex;gap:6px}.nav button{height:32px;padding:0 12px;border:1px solid var(--control);border-radius:6px;font-size:13px;background:var(--surface);white-space:nowrap}.nav button:hover{background:var(--active)}.nav button:disabled{opacity:.35;cursor:default}
.fx{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;gap:12px;border-top:1px solid var(--border);margin-top:18px;padding-top:16px}.fx span{font-size:12px;color:var(--muted);display:block;margin-bottom:6px}.fx b{font-size:18px}
.fx .dots,.dots{display:inline-flex;gap:3px}.dots i{width:16px;height:7px;border-radius:2px;background:var(--raised)}.dots .f{background:var(--ink)}
.bx{margin-top:12px}.bx h3{font-size:13px;color:var(--muted);font-weight:400;margin:0 0 8px}.bx p{margin:0;font-size:15px;line-height:1.75;word-break:keep-all;overflow-wrap:anywhere}.bx .an{font-size:17px;font-weight:600;line-height:1.5}
.lk{display:flex;gap:6px;flex-wrap:wrap}.lk button{height:30px;padding:0 10px;border:1px solid var(--control);border-radius:6px;font-size:13px}.lk button:hover{background:var(--active)}
.mode{display:flex;gap:22px;height:100%}.mode button{font-size:15px;color:var(--muted);border-bottom:2px solid transparent;border-top:2px solid transparent;white-space:nowrap}.mode button[aria-pressed=true]{color:var(--text);font-weight:600;border-bottom-color:var(--ink)}
.lt{display:flex;align-items:center;gap:28px;height:100%}
.ea.hm .nos .h2{border-color:var(--hue);color:var(--hue);font-weight:600}.ea.hm .nos .h0{color:var(--grey)}.ea.hm .nos button[aria-pressed=true]{background:var(--ink);color:var(--ink-text);border-color:var(--ink)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px}.two span{font-size:13px;color:var(--muted)}.two b{display:block;font-size:56px;letter-spacing:-.05em;line-height:1;margin:12px 0 10px}.two b small{font-size:24px}.two .hi b{color:var(--hue)}.two em{font-style:normal;font-size:14px}
.ls button{display:grid;grid-template-columns:72px minmax(0,1fr) 92px;gap:12px;width:100%;text-align:left;padding:11px 0;border-top:1px solid var(--border);font-size:14px;align-items:baseline}.ls button:first-child{border-top:0}.ls button:hover{background:var(--active)}.ls b{font-weight:600}.ls small{display:block;color:var(--muted);font-size:12.5px;margin-top:3px}.ls i{font-style:normal;text-align:right;font-size:13px;color:var(--muted)}.ls .h2 i{color:var(--hue);font-weight:600}.ls .h0 i{color:var(--grey)}
.vh{display:flex;align-items:baseline;justify-content:space-between;gap:16px}.vh b{font-size:40px;letter-spacing:-.04em;line-height:1}.vh b small{font-size:20px}.vh span{font-size:13.5px;color:var(--muted)}
.vd,.vt{text-align:justify}.vd{margin-top:18px;padding-top:16px;border-top:1px solid var(--border);font:14.5px/1.75 'Times New Roman',serif}.vd del{color:#9b9b9b}.vd ins{color:var(--hue);text-decoration:none;font-weight:700}
.vk{display:flex;gap:16px;font-size:12.5px;color:var(--muted);margin-top:14px}.vk del{color:#9b9b9b}.vk ins{color:var(--hue);text-decoration:none;font-weight:600}
.vt{font:14.5px/1.75 'Times New Roman',serif;white-space:pre-line}.vt.ko{font:inherit;font-size:14px;line-height:1.8;word-break:keep-all}
.vb{display:grid;grid-template-columns:72px 1fr 64px;gap:12px;align-items:center;width:100%;padding:6px 0;font-size:13.5px;text-align:left}.vb:hover{background:var(--active)}.vb i{height:8px;background:var(--rule);border-radius:4px;overflow:hidden}.vb i u{display:block;height:100%;background:var(--ink)}.vb em{font-style:normal;text-align:right;color:var(--muted)}
.ar{display:flex;gap:14px;align-items:baseline;margin-top:16px;padding-top:14px;border-top:1px solid var(--border);font-size:14.5px;line-height:1.6}.ar span{color:var(--muted);font-size:13px;flex:none}.ar b{font-weight:600}
.cm{padding:0}.cm .r{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--border)}.cm .r:first-child{border-top:0}.cm .r>div{padding:12px 16px;font:14px/1.6 'Times New Roman',serif;min-width:0}.cm .r>div+div{border-left:1px solid var(--border)}.cm .hd>div{font:600 13px/1.4 inherit;font-family:inherit;color:var(--muted)}.cm u{text-underline-offset:3px;font-weight:700}.cm .m2 u{color:var(--hue)}.cm .no2{color:var(--grey)}.cm u.l{font-weight:400}.cm p{margin:0}.cm p+p{margin-top:8px}.cm em{font:600 11.5px/1 Inter,'Spoqa Han Sans Neo',sans-serif;border:1px solid var(--ink);border-radius:4px;padding:2px 5px;margin-left:6px;white-space:nowrap}.cm .tg{grid-column:1/-1;padding:10px 16px 0!important;border:0!important;font:600 12px/1.3 Inter,'Spoqa Han Sans Neo',sans-serif!important;color:var(--muted)}.cm .m2 .tg{color:var(--hue)}.cm .tg+div{border-left:0!important}
.st{font-size:15px;font-weight:600;margin-top:10px}.st.h2{color:var(--hue)}.st.h0{color:var(--muted)}.so{font-size:13.5px;color:var(--muted);margin-top:8px;line-height:1.6}
.pk{display:flex;flex-direction:column;gap:6px;margin:12px 0}.pk button{display:flex;justify-content:space-between;gap:12px;text-align:left;padding:10px 14px;border:1px solid var(--border);border-radius:6px;background:var(--surface);font-size:13.5px}.pk button:hover{background:var(--active)}.pk button[aria-pressed=true]{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink);font-weight:600}.pk em{font-style:normal;color:var(--muted);font-weight:400;white-space:nowrap}.pk .s em{color:var(--hue);font-weight:600}
.vb.sv{grid-template-columns:minmax(120px,240px) 1fr 48px}.vb.sv span em{display:block;text-align:left;font-size:12.5px}.vb.sv:not([data-go]){cursor:default}.np{text-align:center;color:var(--muted);font-size:14px;padding:80px 0}
.sw{display:grid;grid-template-columns:72px 56px 1fr;gap:12px;padding:10px 0;border-top:1px solid var(--border);font-size:14px;line-height:1.6}.sw.tx{grid-template-columns:72px 1fr}.sw:first-child{border-top:0;padding-top:0}.sw:last-child{padding-bottom:0}.sw em{font-style:normal;overflow-wrap:anywhere;white-space:pre-wrap}.sw:not(.tx) em{color:var(--muted)}
.pt{background:#fff;color:#000;border:1px solid var(--border);border-radius:8px;padding:24px 26px}.pt .qc{font-size:14px;line-height:1.6}.pt .an{margin-top:16px;padding-top:14px;border-top:1px solid #e6e6e6;font-size:14px;line-height:1.6}.pt .an span{color:#6b6b6b;margin-right:10px}
@container (max-width:1219px){.split{grid-template-columns:1fr;grid-template-rows:55% 45%}.paper{border-right:0;border-bottom:1px solid var(--border);padding:12px}.side{padding:16px 16px 40px}.meta{display:none}}
@container (max-width:620px){.dt{padding:4px 14px}.dt .r{grid-template-columns:18px minmax(0,1fr) 44px 46px;gap:8px;font-size:12.5px}.dt .hd{font-size:12px}.dt .hd span{white-space:nowrap}.dt .r>b{font-size:18px}.lt,.mode{gap:12px}.mode button{font-size:13px}.two b{font-size:40px}.bar{padding:0 10px}.seg i,.seg button{width:64px}.seg button{font-size:13px}.fx{grid-template-columns:1fr 1fr}}`;
function eaVars(K) {
  return '.ea{' + Object.entries({ ground: K.ground, surface: K.surface, raised: K.raised, active: K.active, border: K.border, rule: K.rule, control: K.control, text: K.text, muted: K.muted, grey: K.grey, ink: K.ink, 'ink-text': K.inkText, hue: K.hue, bar: K.control, ease: 'cubic-bezier(.2,0,0,1)' }).map(([k, v]) => '--' + k + ':' + v).join(';') + '}';
}
const EA_HTML = '<div class="ea"><header class="bar"><div class="lt"><div class="mode" role="group" aria-label="보기"><button data-m="a">문항 분석</button><button data-m="h">적중률</button><button data-m="s">학생 답변</button></div></div><div class="seg" role="group" aria-label="시험 선택"><i></i></div><div class="meta"></div></header><div class="split"><section class="paper" aria-label="시험지"></section><main class="side"><div class="in"></div></main></div></div>';
/** 그림자 DOM(root)에 화면을 붙인다. D = { 시험 키: 자료 }. 돌려주는 함수로 걷어 낸다 */
// 학생 답변(2026-12-17 사장님 — "해당 칸에 적힌게 시험 분석에도 반영", "학생이름도 떠도 돼"): V = school_exam_surveys 줄들.
// 시험종료후상담을 예약하며 적은 것이 저절로 쌓인다. 시험지 분석이 없는 학교도 답변만으로 탭이 생긴다(none).
const eaKey = (v) => [v.year, v.term, v.exam, v.school, v.grade].join('-');
function eaWithSurveys(D, V) {
  const out = Object.assign({}, D), by = {};
  Object.keys(D).forEach((k) => { by[k] = []; });
  (V || []).forEach((v) => {
    let k = eaKey(v);
    if (D[k] && String(D[k].subject).indexOf(v.subject) < 0) k += '-' + v.subject;   // 같은 학교·학년의 다른 과목 시험
    if (!out[k]) { out[k] = { none: true, school: v.school, grade: v.grade, subject: v.subject, tab: v.school + v.grade[1] + (D[eaKey(v)] ? ' ' + v.subject : ''), term: v.year + '학년도 ' + v.term + '학기 ' + v.exam, pages: [], items: [] }; by[k] = []; }
    by[k].push(v);
  });
  return { D: out, by };
}
function eaMount(root, D0, V0) {
  const { D, by: V } = eaWithSurveys(D0, V0);
  const KS=Object.keys(D),C='①②③④⑤',$=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
  const esc=t=>String(t??'').replace(/[&<>]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[m])).replace(/`/g,'');
  const nm=k=>D[k].tab||D[k].school+D[k].grade[1],dots=n=>`<span class="dots">${[1,2,3,4,5].map(l=>`<i class="${l<=n?'f':''}"></i>`).join('')}</span>`;
  const sh=i=>i.label.replace(/(서술형|서답형) /,(m,a)=>a[0]+(a[1])+' '),r1=v=>+v.toFixed(1),sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
  let M='a',Q=0;let K=KS[0],S=null;
  $('.seg').insertAdjacentHTML('beforeend',KS.map(k=>`<button data-k="${k}">${nm(k)}</button>`).join(''));
  const nos=d=>`<div class="nos num"><button data-all aria-pressed="${S==null}">전체</button>${d.items.map(i=>`<button data-go="${i.no}" class="h${i.hit}" aria-pressed="${S===i.no}">${sh(i)}</button>`).join('')}</div>`;
  const HL=i=>i.hit===2?'지문·유형 적중':i.hit?(i.part?'지문 일부 적중':'지문 적중'):'미적중';
  // 문항 번호 — 답변은 '3'·'서술1', 분석은 label '3'·'서술형 1'
  const ik=i=>i.wr?'서술'+i.label.replace(/\D/g,''):i.label,nl=n=>n.replace('서술','서술 ')+'번',who=n=>V[K].filter(v=>v.wrong.includes(n));
  // 학생이 적은 글·이름·번호는 전부 esc 를 거쳐 글자로만 넣는다(safeHtml 은 번호 버튼까지 지운다) — 새 칸을 넣을 때도 esc
  function talkSide(){const d=D[K],v=V[K],it=d.items.find(i=>i.no===S);let h=d.items.length?nos(d):'';
   const head=`<h1>${esc(d.school)} ${d.grade[1]}학년 ${esc(d.subject)} 학생 답변</h1><p class="sub">${esc(d.term)} · 시험종료후상담을 예약하며 적은 내용</p>`;
   if(!v.length)h+=head+'<div class="card bx"><p>아직 답한 학생이 없습니다.</p></div>';
   else if(it){const w=who(ik(it));h+=`<div class="card"><div class="no num">${it.wr?esc(it.label):it.label+'번'}</div><div class="ty">${esc(it.type)}</div><div class="so num">답한 ${v.length}명 중 ${w.length}명이 틀림</div>${w.length?`<div class="ar"><span>틀린 학생</span><b>${w.map(x=>esc(x.name)).join(', ')}</b></div>`:''}</div>`;}
   else{const all=d.items.length?d.items.map(ik):[...new Set(v.flatMap(x=>x.wrong))],rk=all.map(n=>({n,w:who(n)})).filter(x=>x.w.length).sort((a,b)=>b.w.length-a.w.length),go=n=>{const i=d.items.find(i=>ik(i)===n);return i?` data-go="${i.no}"`:''};
    h+=head+`<div class="kp"><div class="card"><span>답한 학생</span><b class="num">${v.length}<small>명</small></b></div><div class="card"><span>평균 점수</span><b class="num">${r1(sum(v,x=>+x.score)/v.length)}<small>점</small></b></div>${rk.length?`<div class="card"><span>가장 많이 틀린 문항</span><b class="num">${esc(nl(rk[0].n))}</b></div>`:''}</div>
    ${rk.length?`<h2>문항별 틀린 학생</h2><div class="card">${rk.map(x=>`<button class="vb sv"${go(x.n)}><span>${esc(nl(x.n))}<em>${x.w.map(y=>esc(y.name)).join(', ')}</em></span><i><u style="width:${x.w.length/v.length*100}%"></u></i><em class="num">${x.w.length}명</em></button>`).join('')}</div>`:''}
    <h2>학생별 점수</h2><div class="card">${[...v].sort((a,b)=>b.score-a.score).map(x=>`<div class="sw"><b>${esc(x.name)}</b><span class="num">${+x.score}점</span><em>${x.wrong.length?'틀린 문항 '+x.wrong.map(n=>esc(n.replace('서술','서술 '))).join(', '):'다 맞음'}</em></div>`).join('')}</div>
    ${[['good','이번 시험에서 좋았던 점'],['improve','이번 시험 이후로 개선할 점'],['book_good','이번 교재에서 좋았던 점'],['book_bad','이번 교재에서 아쉬웠던 점']].map(([k,t])=>`<h2>${t}</h2><div class="card">${v.map(x=>`<div class="sw tx"><b>${esc(x.name)}</b><em>${esc(x[k])}</em></div>`).join('')}</div>`).join('')}`;}
   $('.in').innerHTML=h;$('.side').scrollTop=0;}
  function hitSide(){const d=D[K],I=d.items,it=I.find(i=>i.no===S);
   // 파이널 테스트를 내지 않은 시험(원당중)은 적중률 0% 로 보이면 안 된다
   if(!d.sets){$('.in').innerHTML=safeHtml('<div class="card bx"><p>이 시험은 파이널 테스트가 없습니다.</p></div>');return}
   let h=nos(d);
   if(it){const ix=I.indexOf(it);h+=`<div class="card"><div class="top"><div class="no num">${it.wr?esc(it.label):it.label+'번'}</div><div class="nav"><button data-go="${I[ix-1]?.no}" ${ix?'':'disabled'}>← 이전</button><button data-go="${I[ix+1]?.no}" ${ix<I.length-1?'':'disabled'}>다음 →</button></div></div><div class="ty">${esc(it.type)}</div><div class="st h${it.hit}">${HL(it)}</div>${it.src.length?`<div class="so">${it.src.map(esc).join('<br>')}</div>`:''}${it.vr?`<div class="so num">지문 변형률 ${it.vr.r}%</div>`:''}<div class="ar"><span>실제 시험 ${it.wr?'모범답안':'정답'}</span><b>${it.wr?esc(it.ans):[...it.ans].map(c=>C[c-1]).join(', ')+(it.at?' '+esc(it.at):'')}</b></div></div>`;
    if(it.hits.length){const q=d.pate[it.hits[Q].id];h+=`<h2>적중한 파이널 테스트 문항 ${it.hits.length}개</h2><div class="pk">${it.hits.map((x,n)=>{const p=d.pate[x.id];return`<button data-q="${n}" class="${x.same?'s':''}" aria-pressed="${n===Q}"><span>${esc(p.title)} ${esc(p.label)}</span><em>${KN(p.kind)}${x.same?' · 같은 유형':''}</em></button>`}).join('')}</div>${cmpCard(it,it.hits[Q].cmp)}<div class="pt"><div class="qc">${q.h}</div>${q.ans?`<div class="an"><span>정답</span><b>${esc(q.ans)}</b></div>`:''}</div>`;}
   }else{const n=I.filter(i=>i.hit&&!i.part).length,hp=I.filter(i=>i.part).length,t=I.filter(i=>i.hit===2).length,pc=v=>Math.round(v/I.length*100);
    h+=`<h1>${d.school} ${d.grade[1]}학년 파이널 테스트 적중률</h1><p class="sub">${d.term} · 파이널 테스트 ${d.sets}세트</p><div class="two"><div class="card"><span>지문 적중</span><b class="num">${pc(n)}<small>%</small></b><em class="num">${I.length}문항 중 ${n}문항${hp?` · 일부만 겹친 ${hp}문항 제외`:''}</em></div><div class="card hi"><span>지문·유형 모두 적중</span><b class="num">${pc(t)}<small>%</small></b><em class="num">${I.length}문항 중 ${t}문항 · ${r1(sum(I.filter(i=>i.hit===2),i=>i.pts))}점</em></div></div>
    <h2>문항별 적중</h2><div class="card ls">${I.map(i=>{const p=i.hits[0]&&d.pate[i.hits[0].id];return`<button data-go="${i.no}" class="h${i.hit}"><b>${i.wr?esc(i.label):i.label+'번'}</b><span>${esc(i.type)}${p?`<small>${esc(p.title)} ${esc(p.label)}${i.hits.length>1?` 외 ${i.hits.length-1}`:''}</small>`:''}</span><i>${HL(i)}</i></button>`}).join('')}</div>`;}
   $('.in').innerHTML=h;$('.side').scrollTop=0;}
  function cmpCard(it,c){if(!c)return'';const n=c.filter(r=>r.m===2).length,s=c.filter(r=>r.m===1).length,g=x=>`<p>${x.l} ${x.c}${x.k?'<em>정답</em>':''}</p>`;
   return`<h2>밑줄 비교</h2><p class="sub">같은 자리 ${n}곳 · 같은 문장 ${s}곳</p><div class="card cm" style="margin-top:12px"><div class="r hd"><div>실제 시험</div><div>파이널 테스트</div></div>${c.map(r=>`<div class="r m${r.m}">${r.m?`<div class="tg">${r.m===2?'같은 자리':'같은 문장'}</div>`:''}<div>${r.e?g(r.e):'<span class="no2">밑줄 없음</span>'}</div><div>${r.q.length?r.q.map(g).join(''):'<span class="no2">밑줄 없음</span>'}</div></div>`).join('')}</div><h2>파이널 테스트 문항</h2>`;}
  const vt=v=>!v?'—':v.r||v.add?v.r+'%':'0%';
  // nv = 변형률이 없는 까닭(자료에서 온다). 빈 글자면 지문이 아예 없는 문항이라 칸을 그리지 않는다
  // 지문은 변형이 없어도 늘 보이고(vr.d — 원문이 없는 지문은 tx), 그 아래에 해석(ko)을 통째로 둔다(2026-12-22 사장님).
  function varCard(it){const v=it.vr,ko=it.ko?`<h2>해석</h2><div class="card vt ko">${esc(it.ko)}</div>`:'',tx=!v&&it.tx?`<h2>지문</h2><div class="card vt">${esc(it.tx)}</div>`:'';
   if(!v)return(it.nv===''?'':`<h2>지문 변형률</h2><div class="card"><div class="vh"><b>—</b><span>${esc(it.nv||'시험 범위 밖 지문')}</span></div></div>`)+tx+ko;
   const ch=v.r||v.add;
   return`<h2>지문 변형률</h2><div class="card"><div class="vh"><b class="num">${v.r}<small>%</small></b><span class="num">${ch?`바꾼 낱말 ${v.chg} · 뺀 낱말 ${v.del} · 넣은 낱말 ${v.add}`:'원문 그대로'}</span></div><div class="so">${v.src.map(esc).join('<br>')}</div><div class="vd">${v.d}</div>${ch?`<div class="vk"><span><del>원문에서 빠진 말</del></span><span><ins>시험에서 바뀌거나 들어간 말</ins></span></div>`:''}</div>${ko}`;}
  function varAll(I){const V=I.filter(i=>i.vr),av=r1(sum(V,i=>i.vr.r)/V.length),same=V.filter(i=>!i.vr.r&&!i.vr.add).length;
   return`<h2>지문 변형률</h2><div class="card"><div class="vh"><b class="num">${av}<small>%</small></b><span class="num">문항 평균 · 원문 그대로 ${same}문항</span></div><div style="margin-top:16px">${I.map(i=>`<button class="vb" data-go="${i.no}"><span>${i.wr?esc(i.label):i.label+'번'}</span><i><u style="width:${i.vr?i.vr.r:0}%"></u></i><em class="num">${vt(i.vr)}</em></button>`).join('')}</div></div>`;}
  const KN=k=>({기타:'함축 의미',대의:'주제·제목·요지',일치:'내용 일치',무관:'무관한 문장',순서:'글의 순서',삽입:'문장 삽입',빈칸:'빈칸 추론',요약:'요약문'})[k]||k;
  function side(){if(M==='s')return talkSide();if(D[K].none){$('.in').innerHTML=safeHtml('<div class="card bx"><p>이 시험은 아직 시험지 분석이 없습니다. 위의 학생 답변에서 학생이 적은 내용을 볼 수 있습니다.</p></div>');return}if(M==='h')return hitSide();const d=D[K],it=d.items.find(i=>i.no===S);let h=nos(d);
   if(it){const ix=d.items.indexOf(it),same=d.items.filter(x=>x.tid===it.tid&&x!==it),t=d.types.find(t=>t.id===it.tid);
    h+=`<div class="card"><div class="top"><div class="no num">${it.wr?esc(it.label):it.label+'번'}</div><div class="nav"><button data-go="${d.items[ix-1]?.no}" ${ix?'':'disabled'}>← 이전</button><button data-go="${d.items[ix+1]?.no}" ${ix<d.items.length-1?'':'disabled'}>다음 →</button></div></div>
    <div class="ty">${esc(it.type)}</div><div class="fx"><div><span>영역</span><b>${it.area}</b></div><div><span>배점</span><b class="num">${it.pts.toFixed(1)}점</b></div><div><span>정답</span><b>${it.wr?'서술형':C[it.ans-1]}</b></div><div><span>난도 ${it.diff}/5</span>${dots(it.diff)}</div></div></div>
    ${it.wr?`<div class="card bx"><h3>모범답안</h3><p class="an">${esc(it.ans)}</p></div>`:''}
    <div class="card bx"><h3>풀이</h3><p>${esc(it.sol)}</p></div>${it.trap?`<div class="card bx"><h3>${it.wr?'주의할 점':'오답 함정'}</h3><p>${esc(it.trap)}</p></div>`:''}
    ${t?.hard?`<div class="card bx"><h3>이 유형이 어려운 지점</h3><p>${esc(t.hard)}</p></div>`:''}
    ${same.length?`<div class="card bx"><h3>같은 유형</h3><div class="lk">${same.map(x=>`<button data-go="${x.no}">${x.wr?x.label:x.label+'번'}</button>`).join('')}</div></div>`:''}${varCard(it)}`;
   } else {const I=d.items,P=sum(I,i=>i.pts),ar=['독해','어휘','어법','서술형'].map(a=>{const x=I.filter(i=>i.area===a);return{a,n:x.length,p:r1(sum(x,i=>i.pts))}}).filter(x=>x.n),w=I.filter(i=>i.wr).length;
    const ty=d.types.map(t=>{const x=I.filter(i=>i.tid===t.id);return{...t,x,p:r1(sum(x,i=>i.pts)),dd:x.length?sum(x,i=>i.diff)/x.length:0}}).filter(t=>t.x.length).sort((a,b)=>b.p-a.p),mp=ty[0].p,ds=[1,2,3,4,5].map(n=>I.filter(i=>!i.wr&&+i.ans===n).length);
    h+=`<h1>${d.school} ${d.grade[1]}학년 ${d.subject} 기말 분석</h1><p class="sub">${d.term} · 선택형 ${I.length-w}문항${w?` · ${I.find(i=>i.wr).label.split(' ')[0]} ${w}문항`:''} · ${Math.round(P)}점</p>
    <div class="kp"><div class="card"><span>출제 유형</span><b class="num">${ty.length}<small>가지</small></b></div><div class="card"><span>평균 난도</span><b class="num">${(sum(I,i=>i.diff)/I.length).toFixed(1)}</b></div><div class="card"><span>난도 4·5</span><b class="num">${I.filter(i=>i.diff>3).length}<small>문항</small></b></div><div class="card"><span>최고 배점</span><b class="num">${Math.max(...I.map(i=>i.pts)).toFixed(1)}<small>점</small></b></div></div>
    <h2>영역별 배점</h2><div class="card">${ar.map((x,n)=>`<div class="hb${n?'':' hi'}"><span>${x.a}<em>${x.n}문항</em></span><div class="t"><div class="f" style="width:${x.p}%"></div></div><b class="num">${x.p}점</b></div>`).join('')}</div>
    <h2>유형별 배점</h2><div class="card">${ty.map((t,n)=>`<div class="hb${n<3?' hi':''}"><span>${esc(t.name)}<em>${t.x.length}문항</em></span><div class="t"><div class="f" style="width:${t.p/mp*100}%"></div></div><b class="num">${t.p}점</b></div>`).join('')}</div>
    <h2>난도별 문항</h2><div class="card dt"><div class="r hd"><span>난도</span><span>문항</span><span>개수</span><span>배점</span></div>${[5,4,3,2,1].map(n=>{const x=I.filter(i=>i.diff===n);return`<div class="r${x.length?'':' z'}"><b class="num">${n}</b>${x.length?`<div class="lk">${x.map(i=>`<button class="num" data-go="${i.no}" aria-label="${i.wr?esc(i.label):i.label+'번'} 난도 ${n}">${i.wr?esc(i.label):i.label}</button>`).join('')}</div>`:'<span>없음</span>'}<span class="num">${x.length}문항</span><span class="num">${r1(sum(x,i=>i.pts))}점</span></div>`}).join('')}</div>
    ${varAll(I)}
    <h2>정답 번호 분포</h2><div class="card">${ds.map((n,j)=>`<div class="hb"><span>${C[j]}</span><div class="t"><div class="f" style="width:${n/Math.max(...ds)*100}%"></div></div><b class="num">${n}개</b></div>`).join('')}</div>`;}
   $('.in').innerHTML=h;$('.side').scrollTop=0;}
  function pick(n,move){S=n;Q=0;$$('.q').forEach(q=>q.classList.toggle('on',+q.dataset.no===n));side();if(move&&n!=null){const q=$(`.q[data-no="${n}"]`),p=$('.paper'),a=q.getBoundingClientRect(),b=p.getBoundingClientRect();p.scrollTo({top:p.scrollTop+a.top-b.top-60,left:p.scrollLeft+a.left-b.left-30,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});}}
  function load(k){K=k;const d=D[k];$('.paper').innerHTML=d.none?'<p class="np">등록된 시험지가 없습니다.</p>':d.pages.join('');$('.paper').scrollTop=0;$$('.seg button').forEach((b,i)=>{const o=b.dataset.k===k;b.setAttribute('aria-pressed',o);if(o)$('.seg i').style.transform=`translateX(${i*100}%)`});$('.meta').textContent=`${d.school}${/고$/.test(d.school)?'등학교':'학교'} · ${d.subject} · ${d.term}`;pick(null);}
  root.addEventListener('click',e=>{const q=e.target.closest('.q'),g=e.target.closest('[data-go]'),k=e.target.closest('[data-k]'),m=e.target.closest('[data-m]'),x=e.target.closest('[data-q]');if(m){mode(m.dataset.m);return}if(x){Q=+x.dataset.q;const y=$('.side').scrollTop;side();$('.side').scrollTop=y;return}if(q)pick(+q.dataset.no);else if(g&&!g.disabled)pick(+g.dataset.go,1);else if(e.target.closest('[data-all]'))pick(null);else if(k&&k.dataset.k!==K)load(k.dataset.k);});
  const onKey=e=>{const t=e.composedPath()[0];if(S==null||e.defaultPrevented||(t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable)))return;const I=D[K].items,i=I.findIndex(x=>x.no===S);if(e.key==='ArrowRight'&&I[i+1])pick(I[i+1].no,1);if(e.key==='ArrowLeft'&&I[i-1])pick(I[i-1].no,1);if(e.key==='Escape')pick(null);};
  document.addEventListener('keydown',onKey);
  function mode(m){M=m;$('.ea').classList.toggle('hm',m==='h');$$('.mode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));side();}
  mode('a');load(K);
  return () => document.removeEventListener('keydown', onKey);
}
function ExamAnalysisApp({ dark }) {
  const K = TT(dark); const mob = useMobile();
  const host = React.useRef(null); const vars = React.useRef(null);
  const [data, setData] = React.useState(null); const [err, setErr] = React.useState(''); const [surveys, setSurveys] = React.useState([]);
  const load = React.useCallback(async () => {
    setErr(''); setData(null);
    const { data: rows, error } = await SB.from('exam_analyses').select('key,data').order('sort').order('key');
    if (error) { setErr('시험분석을 불러오지 못했습니다. ' + error.message); return; }
    const sv = await SB.from('school_exam_surveys').select('*').order('name').limit(1000);
    if (sv.error) { setErr('학생 답변을 불러오지 못했습니다. ' + sv.error.message); return; }
    setSurveys(sv.data || []); setData(rows || []);
  }, []);
  React.useEffect(() => { load(); }, [load]);
  React.useLayoutEffect(() => {
    if (!data || !(data.length || surveys.length) || !host.current) return;
    if (!document.getElementById('ea-font')) document.head.append(Object.assign(document.createElement('style'), { id: 'ea-font', textContent: EA_FONT }));
    const box = host.current; const root = box.shadowRoot || box.attachShadow({ mode: 'open' });
    root.innerHTML = '<style></style><style>' + EA_SHEET + EA_CSS + '</style><div>' + EA_HTML + '</div>';
    root.lastChild.style.height = '100%';
    vars.current = root.firstChild; vars.current.textContent = eaVars(K);
    return eaMount(root.lastChild, Object.fromEntries(data.map((r) => [r.key, r.data])), surveys);
  }, [data]);
  React.useEffect(() => { if (vars.current) vars.current.textContent = eaVars(K); }, [dark, data]);
  const H = mob ? 'calc(100dvh - 48px)' : '100vh';
  if (data && (data.length || surveys.length)) return <div key="view" ref={host} data-nopop="" data-nobounce="" style={{ height: H }} />;
  return (
    <div key="wait" style={{ height: H, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, background: K.ground, color: K.muted, fontSize: 13.5 }}>
      {err ? <>
        <span style={{ color: K.neg }}>{err}</span>
        <button onClick={load} style={{ height: 32, padding: '0 14px', border: '1px solid ' + K.control, borderRadius: K.rCtl, background: 'transparent', color: K.text, fontSize: 13, cursor: 'pointer' }}>다시 시도</button>
      </> : data ? '등록된 시험분석이 없습니다.' : <SlLoading />}
    </div>
  );
}
