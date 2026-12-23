// safeHtml — DB·AI·사람이 적은 HTML 을 화면에 넣기 전에 거른다 (보안 검토 M9, 2026-12-10).
//
// 일반 스크립트다(JSX 아님, 신UI·구UI 공용). vendor/purify.min.js(DOMPurify) 바로 뒤에 로드한다.
// 화면 코드에서는 이렇게 쓴다:
//   <div dangerouslySetInnerHTML={{ __html: safeHtml(item.passageHtml) }} />
//   box.innerHTML = safeHtml(html);
// 코드에 박힌 고정 글자(로고 애니메이션 등)가 아니면 HTML 을 넣는 자리는 전부 이걸 거친다.
// 새로 거르지 않고 넣는 자리를 만들면 test/html-sinks.test.mjs 가 실패한다.
//
// 무엇을 남기고 무엇을 지우나:
//  · 남긴다 — 서식 태그 전부(u·b·i·em·strong·span·div·p·br·table·ul·li·sup·sub …)와 class·style 속성.
//    워크북의 <span class="box">·변형문제의 <u>·<table class="vq-table">·인라인 style 이 그대로 그려져야 한다.
//    링크(<a href>)도 남기되 http(s)·mailto·tel 만 — 새 창으로 열게 한다(앱 창이 남의 주소로 넘어가지 않게).
//  · 지운다 — <script>·on* 이벤트 속성(onerror 등)·javascript: 주소(DOMPurify 기본),
//    그리고 SVG·MathML(이름공간 혼동 우회를 막는다 — USE_PROFILES html),
//    <style>(앱 전체 모양을 바꿀 수 있다), 입력 양식(<form>·<input>·<button> 등 — 가짜 로그인 칸을 막는다),
//    <iframe>·<object>·<embed>.
//  · DOMPurify 를 못 불러왔으면 태그를 그대로 글자로 보여 준다(거르지 못한 HTML 을 넣지 않는다).
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  var CFG = {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['formaction', 'srcset'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|[^:]*$)/i,   // 쌍점이 없는 상대 주소(#·/·./)도 된다
  };

  function esc(s) {
    return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  var hooked = false;
  function hook(P) {
    if (hooked) return; hooked = true;
    // 링크는 새 창으로 — 데스크톱은 main.js 가 시스템 브라우저로 넘기고, 웹판은 새 탭이 된다.
    P.addHook('afterSanitizeAttributes', function (node) {
      if (node.tagName === 'A' && node.hasAttribute('href')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
  }

  window.safeHtml = function safeHtml(html) {
    if (html == null || html === '') return '';
    var s = String(html);
    var P = window.DOMPurify;
    if (!P || !P.isSupported || typeof P.sanitize !== 'function') return esc(s);
    hook(P);
    return P.sanitize(s, CFG);
  };
})();
