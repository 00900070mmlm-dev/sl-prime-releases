/* 학교시험 레포트 — 한 장 그리기 (2026-12-10 사장님 — "학교시험 레포트", 시안 design/school-exam-report).
 *
 * **세 곳이 이 파일 하나를 같이 쓴다** — 선생님이 앱에서 본 화면이 학부모 폰에 그대로 나가야 해서다.
 *   · 학부모 페이지 web/parents · 학생 페이지 web/student  → <script src="../sx-report.js">
 *   · 사내 앱 학교시험 레포트(app/src/39-schoolreport.js) 미리보기 → app/sx-report.js (이 파일의 사본)
 * app/ 은 file:// 로 뜨고 web/ 은 다른 집이라 한 파일을 둘이 읽을 수 없다 — 그래서 사본을 두고
 * test/sx-report-sync.test.mjs 가 두 파일이 한 글자도 다르지 않은지 본다. **고치면 둘 다 고친다(cp web/sx-report.js app/sx-report.js).**
 *
 * 입력은 report_issues.data 의 학교시험 본문(kind: 'school') 하나다 — 앱이 발행할 때 만든다(39-schoolreport.js 의 sxBody).
 *   { v, kind:'school', name, klass, school, grade, subject, title, date, teacher,
 *     score, items:[{ no, pts, big, skill, desc }], wrong:[번호…] | null, note, say, sign }
 * 평균·등수·등급 말은 넣지 않는다(사장님 — 반 평균·학년 평균·'100점 만점'·'최상위권' 전부 빼라고 하셨다).
 * 색은 데이터에만: 보라(--sx-hue)는 점수 숫자와 유형 막대, 빨강은 틀린 문항.
 */
(function (root) {
  var CSS = [
    '.sx{--sx-surface:var(--surface,#fff);--sx-border:var(--border,#e6e6e6);--sx-rule:var(--rule,#f0f0f0);--sx-text:var(--text,#0a0a0a);--sx-muted:var(--muted,#6b6b6b);--sx-grey:var(--grey,#8a8a8a);--sx-ground:var(--ground,#f4f4f2);--sx-neg:var(--neg,#c4242a);--sx-pos:var(--pos,#2e7d32);--sx-hue:var(--rp-hue,#5b40d6);--sx-chart:#c9c9cf;color:var(--sx-text);word-break:keep-all}',
    '.sx h1{font-size:22px;line-height:28px;margin:0;font-weight:700;letter-spacing:-.01em}',
    '.sx .sx-scope{font-size:12px;color:var(--sx-muted);margin-top:4px}',
    '.sx .sx-lead{font-size:15px;line-height:22px;margin:12px 0 0}',
    '.sx .sx-card{background:var(--sx-surface);border:1px solid var(--sx-border);border-radius:8px;padding:18px;margin-top:12px}',
    '.sx .sx-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}',
    '.sx .sx-head h2{font-size:16px;margin:0;font-weight:700;color:var(--sx-text)}',
    '.sx .sx-head span{font-size:12px;color:var(--sx-muted)}',
    '.sx .sx-score{display:grid;grid-template-columns:minmax(116px,auto) 1fr;gap:16px;align-items:center}',
    '.sx .sx-big{border-right:1px solid var(--sx-rule);padding-right:12px;font-size:52px;line-height:52px;font-weight:700;color:var(--sx-hue);letter-spacing:-1px;font-variant-numeric:tabular-nums}',
    '.sx .sx-big i{font-style:normal;font-size:16px;color:var(--sx-muted);font-weight:400;margin-left:2px;letter-spacing:0}',
    '.sx .sx-info{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--sx-muted)}',
    '.sx .sx-info b{color:var(--sx-text);font-weight:600}',
    '.sx .sx-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}',
    '.sx .sx-grid span{height:42px;border:1px solid var(--sx-border);border-radius:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}',
    '.sx .sx-grid span small{font-size:10px;color:var(--sx-muted);font-weight:400}',
    '.sx .sx-grid span.x{border-color:var(--sx-neg);color:var(--sx-neg)}',
    '.sx .sx-grid span.x small{color:var(--sx-neg)}',
    '.sx .sx-grid span.na{color:var(--sx-grey);background:var(--sx-ground)}',
    '.sx .sx-lg{display:flex;gap:12px;font-size:12px;color:var(--sx-muted);margin-top:10px}',
    '.sx .sx-lg .x{color:var(--sx-neg)}',
    '.sx .sx-lg .r{margin-left:auto}',
    '.sx .sx-ub{display:grid;grid-template-columns:92px 1fr auto;gap:10px;align-items:center;font-size:13px;margin:10px 0}',
    '.sx .sx-ub b{font-weight:600}',
    '.sx .sx-ub .t{height:6px;background:var(--sx-rule);border-radius:3px;overflow:hidden}',
    '.sx .sx-ub .t i{display:block;height:100%;background:var(--sx-hue)}',
    '.sx .sx-ub .t i.low{background:var(--sx-chart)}',
    '.sx .sx-ub .v{min-width:64px;white-space:nowrap;text-align:right;color:var(--sx-muted);font-size:12px;font-variant-numeric:tabular-nums}',
    '.sx .sx-ub .v b{color:var(--sx-text);font-size:13px}',
    '.sx .sx-ub .lowtx{color:var(--sx-neg);font-size:11px;display:block;font-weight:400}',
    '.sx .sx-it{display:grid;grid-template-columns:44px 1fr;gap:10px;padding:12px 0;border-top:1px solid var(--sx-rule)}',
    '.sx .sx-it:first-of-type{border-top:0;padding-top:0}',
    '.sx .sx-it .no{font-size:13px;font-weight:700;color:var(--sx-neg)}',
    '.sx .sx-it .tx{font-size:13.5px;line-height:20px}',
    '.sx .sx-it .u{font-size:12px;color:var(--sx-muted);display:block}',
    '.sx .sx-it .src{font-size:12px;color:var(--sx-muted);display:block;margin-top:2px}',
    '.sx .sx-ok{font-size:14px;color:var(--sx-pos);margin:0}',
    '.sx .sx-no{font-size:15px;font-weight:600;color:var(--sx-neg);margin:0;line-height:1.6}',
    '.sx .sx-top{display:flex;gap:12px;padding:14px 0;border-top:1px solid var(--sx-rule)}',
    '.sx .sx-top:first-of-type{border-top:0;padding-top:4px}',
    '.sx .sx-top .rk{flex:none;width:22px;font-size:15px;font-weight:700;color:var(--sx-text)}',
    '.sx .sx-top .bd{flex:1;min-width:0}',
    '.sx .sx-top .t1{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
    '.sx .sx-top .t1 b{font-size:15px}',
    '.sx .sx-top .t1 .rt{font-size:13px;color:var(--sx-muted)}',
    '.sx .sx-top .t1 .me{margin-left:auto;font-size:13px;font-weight:600}',
    '.sx .sx-top .t1 .me.x{color:var(--sx-neg)} .sx .sx-top .t1 .me.o{color:var(--sx-pos)}',
    '.sx .sx-top .t2{font-size:13px;color:var(--sx-muted);margin-top:3px}',
    '.sx .sx-top .t3{font-size:13.5px;line-height:21px;margin-top:4px;color:var(--sx-text)}',
    '.sx ul.sx-dots{list-style:none;margin:0;padding:0}',
    '.sx ul.sx-dots li{position:relative;padding-left:14px;font-size:13.5px;line-height:21px;margin:6px 0}',
    ".sx ul.sx-dots li::before{content:'';position:absolute;left:2px;top:9px;width:4px;height:4px;border-radius:2px;background:var(--sx-muted)}",
    '.sx .sx-say p{margin:0;font-size:14px;line-height:23px;white-space:pre-wrap}',
    '.sx .sx-say .sign{text-align:right;font-size:12px;color:var(--sx-muted);margin-top:10px}',
    '.sx .sx-say.blank p{color:var(--sx-grey)}',
    '@media print{.sx .sx-card{break-inside:avoid}}'
  ].join('\n');

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  function isMc(no) { return /^\d+$/.test(String(no)); }
  function lab(no) { return isMc(no) ? String(no) : String(no).replace('서술', '서술 '); }
  function sh(no) { return isMc(no) ? String(no) : String(no).replace('서술', '서'); }
  // 선생님 이름 → '성민' (세 글자면 성을 뗀다 — 레포트의 rpTeacherShort 와 같은 규칙)
  function shortName(n) { n = String(n || '').trim(); return /^[가-힣]{3}$/.test(n) ? n.slice(1) : n; }

  /* 점수 · 유형별 — 문항표와 틀린 번호에서 계산한다. 틀린 번호가 없으면(null) 점수는 적어 둔 값을 쓴다. */
  function calc(d) {
    var r1 = function (v) { return Math.round(v * 10) / 10; };   // 3.8 + 4.1 같은 소수 배점
    var items = d.items || [], has = Array.isArray(d.wrong), wr = has ? d.wrong.map(String) : [];
    var bigs = [];
    items.forEach(function (x) { if (bigs.indexOf(x.big) < 0) bigs.push(x.big); });
    var ub = bigs.map(function (b) {
      var its = items.filter(function (x) { return x.big === b; });
      var tot = its.reduce(function (s, x) { return s + (+x.pts || 0); }, 0);
      var got = its.filter(function (x) { return wr.indexOf(String(x.no)) < 0; }).reduce(function (s, x) { return s + (+x.pts || 0); }, 0);
      return { b: b, tot: r1(tot), got: r1(got), r: tot ? got / tot : 1 };
    });
    var lost = items.filter(function (x) { return wr.indexOf(String(x.no)) >= 0; }).reduce(function (s, x) { return s + (+x.pts || 0); }, 0);
    // 학생이 상담 예약 때 적은 점수(self)는 틀린 배점으로 다시 세지 않는다 — 무조건 학생이 적은 대로(2026-12-17 사장님)
    var given = d.score == null || d.score === '' ? null : +d.score;
    var score = d.self && given != null ? given : has && items.length ? r1(100 - lost) : given;
    return { items: items, has: has, wr: wr, ub: ub, score: score };
  }

  /* opts.blankSay — 한마디가 비었을 때 '비워 두면 안 보입니다' 자리 표시를 그릴지(앱 미리보기만 true) */
  function html(d, opts) {
    d = d || {}; opts = opts || {};
    var k = calc(d), items = k.items;
    var wItems = items.filter(function (x) { return k.wr.indexOf(String(x.no)) >= 0; });
    var note = String(d.note || '').split('\n').map(function (t) { return t.trim(); }).filter(Boolean);
    var mc = items.filter(function (x) { return isMc(x.no); }).length, wq = items.length - mc;
    var tShort = shortName(d.teacher);
    var o = [];
    o.push('<h1>' + esc(d.name) + ' · ' + esc(d.title) + ' 분석</h1>');
    o.push('<div class="sx-scope">' + esc([d.school, (d.grade || '').replace(/^[초중고]/, '') ? String(d.grade).replace(/^[초중고]/, '') + '학년' : '', d.subject].filter(Boolean).join(' ')) + (d.klass ? ' · ' + esc(d.klass) : '') + '</div>');
    // 몇 문항 중 몇 문항 맞혔는지는 적지 않는다(2026-12-10 사장님)
    if (!k.has && k.score == null) o.push('<p class="sx-lead">채점 결과를 정리하고 있습니다.</p>');

    if (k.score != null) {
      o.push('<div class="sx-card"><div class="sx-head"><h2>점수</h2></div><div class="sx-score">'
        + '<div class="sx-big">' + k.score + '<i>점</i></div>'
        + '<div class="sx-info">' + (items.length ? '<span><b>선택형 ' + mc + '문항</b>' + (wq ? ' · 서술형 ' + wq + '문항' : '') + '</span>' : '')
        + (d.date ? '<span>' + esc(d.date) + ' 시행</span>' : '') + '</div></div></div>');
    }

    // 이번 시험 오답률 TOP 3(2026-12-10 사장님) — d.top = [{ no, rate }] 은 앱이 그 시험의 학원생 채점 결과로 센다.
    // 문항 설명은 시험지 분석 엔진이 매긴 유형(big·skill)과 문항표의 설명(엔진 분석 한 줄 why, 없으면 desc). 이 학생이 맞았는지 틀렸는지 붙인다(틀린 번호를 모르면 안 붙인다).
    var top = (d.top || []).map(function (t) { var x = items.filter(function (y) { return String(y.no) === String(t.no); })[0]; return x ? { x: x, rate: t.rate } : null; }).filter(Boolean);
    if (top.length) {
      o.push('<div class="sx-card"><div class="sx-head"><h2>이번 시험 오답률 TOP ' + top.length + '</h2><span>SL PRIME 분석</span></div>' + top.map(function (t, i) {
        var bad = k.has && k.wr.indexOf(String(t.x.no)) >= 0;
        return '<div class="sx-top"><span class="rk">' + (i + 1) + '</span><div class="bd"><div class="t1"><b>' + esc(lab(t.x.no)) + '번</b><span class="rt">오답률 ' + esc(t.rate) + '%</span>'
          + (k.has ? '<span class="me ' + (bad ? 'x' : 'o') + '">' + (bad ? '✕ 틀렸어요' : '○ 맞혔어요') + '</span>' : '') + '</div>'
          + '<div class="t2">' + esc([t.x.big, t.x.skill].filter(Boolean).join(' · ')) + ' · ' + esc(t.x.pts) + '점</div>'
          + ((t.x.why || t.x.desc) ? '<div class="t3">' + esc(t.x.why || t.x.desc) + '</div>' : '') + '</div></div>';
      }).join('') + '</div>');
    }

    // 문항표가 없는 학교 — 틀린 번호만 적는다
    if (!items.length) { if (k.has) o.push('<div class="sx-card"><div class="sx-head"><h2>틀린 문항</h2><span>' + (k.wr.length ? k.wr.length + '문항' : '') + '</span></div><p class="' + (k.wr.length ? 'sx-no' : 'sx-ok') + '">' + (k.wr.length ? esc(k.wr.map(function (n) { return lab(n) + '번'; }).join(', ')) : '틀린 문제 없이 모두 맞혔습니다.') + '</p></div>'); }
    else o.push('<div class="sx-card"><div class="sx-head"><h2>문항별 결과</h2><span></span></div>'
      + '<div class="sx-grid">' + items.map(function (x) {
        var bad = k.has && k.wr.indexOf(String(x.no)) >= 0;
        return '<span class="' + (!k.has ? 'na' : bad ? 'x' : '') + '">' + (bad ? '✕' : '') + esc(sh(x.no)) + '<small>' + esc(x.pts) + '점</small></span>';
      }).join('') + '</div>'
      + '<div class="sx-lg">' + (k.has ? '<span>맞음</span><span class="x">✕ 틀림</span>' : '<span>채점 결과를 정리하고 있습니다</span>')
      + (wq ? '<span class="r">서 = 서술형</span>' : '') + '</div></div>');

    if (k.has && items.length) {
      o.push('<div class="sx-card"><div class="sx-head"><h2>유형별 점수</h2><span>맞힌 배점 / 유형 배점</span></div>'
        + k.ub.map(function (u) {
          var low = u.r < 0.6;
          return '<div class="sx-ub"><b>' + esc(u.b) + (low ? '<span class="lowtx">보완 필요</span>' : '') + '</b>'
            + '<span class="t"><i class="' + (low ? 'low' : '') + '" style="width:' + Math.max(2, u.r * 100) + '%"></i></span>'
            + '<span class="v"><b>' + u.got + '</b> / ' + u.tot + '</span></div>';
        }).join('') + '</div>');
      o.push('<div class="sx-card"><div class="sx-head"><h2>틀린 문제 짚어 보기</h2><span>' + (wItems.length ? wItems.length + '문항' : '') + '</span></div>'
        + (wItems.length ? wItems.map(function (x) {
          return '<div class="sx-it"><div class="no">' + esc(lab(x.no)) + '번</div><div class="tx"><span class="u">' + esc(x.big) + ' · ' + esc(x.pts) + '점</span>' + esc(x.skill)
            + (x.desc ? '<span class="src">' + esc(x.desc) + '</span>' : '') + '</div></div>';
        }).join('') : '<p class="sx-ok">틀린 문제 없이 모두 맞혔습니다.</p>') + '</div>');
    }

    if (note.length) o.push('<div class="sx-card"><div class="sx-head"><h2>이번 시험은 이랬습니다</h2></div><ul class="sx-dots">'
      + note.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>');

    // 시험종료후상담 — 선생님이 확인한 글(2026-12-17 사장님). 상담 원문은 나가지 않는다
    var talk = String(d.talk || '').trim();
    if (talk) o.push('<div class="sx-card sx-say"><div class="sx-head"><h2>선생님과의 상담</h2></div><p>' + esc(talk) + '</p></div>');

    var say = String(d.say || '').trim();
    var sayHead = '<div class="sx-head"><h2>' + esc(tShort ? tShort + '쌤의 한마디' : '선생님 한마디') + '</h2></div>';
    if (say) o.push('<div class="sx-card sx-say">' + sayHead + '<p>' + esc(say) + '</p>' + (String(d.sign || '').trim() ? '<div class="sign">' + esc(d.sign) + '</div>' : '') + '</div>');
    else if (opts.blankSay) o.push('<div class="sx-card sx-say blank">' + sayHead + '<p>비워 두면 학부모에게는 이 칸이 보이지 않습니다.</p></div>');
    return '<div class="sx">' + o.join('') + '</div>';
  }

  // 스타일은 한 번만 넣는다
  function css() {
    if (typeof document === 'undefined' || document.getElementById('sx-css')) return;
    var s = document.createElement('style'); s.id = 'sx-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  root.SX_REPORT = { html: html, calc: calc, css: css, CSS: CSS };
})(typeof window !== 'undefined' ? window : globalThis);
