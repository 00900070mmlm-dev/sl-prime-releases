// ============================================================
// 발표자료 (홈 → 발표자료) — 신UI 전용 · 개발자만
//
// 2026-12-03 사장님: "사내프로그램에 발표자료 앱을 만들고 그 안에 넣어줘"(직원 발표용 웹 PT — 원본은 design/pt-2026-12, 레포에 올리지 않는다).
//   · **자료는 앱 코드에 넣지 않는다.** app/ 은 UI 번들로 공개 레포·웹판에 나가는데, 발표자료에는 학교 원본 시험지 스캔이 들어 있고
//     십몇 MB 가 화면 업데이트마다 전 PC 로 실린다. 그래서 한 파일로 묶어(scripts/pack-deck.mjs — 그림까지 전부 든 HTML 하나)
//     storage 버킷 'exam'(개발자만 읽고 쓴다)의 decks/<id>.html 에 올려 두고, 목록은 decks/index.json 에서 읽는다.
//   · 재생은 그 HTML 을 **iframe 의 srcdoc** 으로 넣는다. srcdoc 문서는 부모와 같은 출처라(설치본 file:// 에서도) 발표자료가
//     앱의 로그인을 그대로 쓴다 — window.__slDeckHost.sb(카톡 시연이 따로 로그인하지 않는다). blob: 주소는 file:// 에서 출처가 갈릴 수 있어 쓰지 않는다.
//   · 넘기기(→·Space·클릭 · ← · F 전체화면)는 발표자료가 스스로 한다. 여기는 목록 · 내려받기 · 전체화면 버튼뿐.
//   · 재생 중에는 LUCY 버튼(.ai-root)을 감춘다 — 발표 화면 위에 떠 있으면 안 된다.
// 권한 키 'decks' — 개발자는 전 모드라 PERM_GROUPS 에 따로 넣은 곳이 없다. 열려면 그룹 modes 에 'decks' 를 넣고 버킷 정책(읽기)도 같이 풀어야 한다.
// ============================================================

const DK_BUCKET = 'exam';
const DK_INDEX = 'decks/index.json';
const DK_CACHE = {};   // id|updated → 묶은 HTML (다시 열 때 또 내려받지 않는다)
function dkSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round((n || 0) / 1024)) + 'KB'; }
function dkDay(iso) { const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }

function DecksApp({ dark }) {
  const K = TT(dark);
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');       // 내려받는 중인 자료 id
  const [playing, setPlaying] = useState(null);   // { deck, html }
  const frameRef = useRef(null);
  const btn = (primary) => ({ height: 32, padding: '0 14px', borderRadius: K.rCtl, border: primary ? 'none' : '1px solid ' + K.control, background: primary ? K.ink : 'transparent', color: primary ? K.inkText : K.text, font: 'inherit', fontSize: 13, fontWeight: primary ? 600 : 400, cursor: 'pointer', whiteSpace: 'nowrap', transition: K.ease });

  const load = () => {
    setList(null); setErr('');
    SB.storage.from(DK_BUCKET).download(DK_INDEX + '?t=' + Date.now()).then(({ data, error }) => {
      if (error || !data) { setList([]); return; }   // 목록 파일이 아직 없으면 빈 목록
      data.text().then((t) => { try { setList(((JSON.parse(t) || {}).decks || []).slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated)))); } catch (e) { setErr('목록을 읽지 못했습니다.'); setList([]); } });
    });
  };
  useEffect(load, []);

  const open = (d) => {
    if (busy) return;
    const ck = d.id + '|' + d.updated;
    const play = (html) => { window.__slDeckHost = { sb: SB }; setPlaying({ deck: d, html }); };
    if (DK_CACHE[ck]) { play(DK_CACHE[ck]); return; }
    setBusy(d.id); setErr('');
    SB.storage.from(DK_BUCKET).download(d.file).then(({ data, error }) => {
      if (error || !data) { setBusy(''); setErr('자료를 내려받지 못했습니다' + (error && error.message ? ' — ' + error.message : '') + '.'); return; }
      data.text().then((html) => { DK_CACHE[ck] = html; setBusy(''); play(html); });
    });
  };
  // 재생 — srcdoc 은 속성이 아니라 프로퍼티로 넣는다(십몇 MB 글자를 React 가 속성으로 견주지 않게)
  useEffect(() => {
    const f = frameRef.current; if (!f || !playing) return;
    f.srcdoc = playing.html;
    const focus = () => { try { f.contentWindow.focus(); } catch (e) {} };
    f.addEventListener('load', focus);
    return () => { f.removeEventListener('load', focus); delete window.__slDeckHost; };
  }, [playing]);
  const full = () => { const f = frameRef.current; if (!f) return; if (f.requestFullscreen) f.requestFullscreen().catch(() => {}); try { f.contentWindow.focus(); } catch (e) {} };

  if (playing) return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text, fontFamily: 'inherit' }}>
      <style>{'.ai-root{display:none!important}'}</style>
      <nav style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', background: K.ground, borderBottom: '1px solid ' + K.border }}>
        <button type="button" onClick={() => setPlaying(null)} style={btn(false)}>‹ 목록</button>
        <span style={{ fontWeight: 600, fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{playing.deck.title}</span>
        <span style={{ flex: 1 }}></span>
        <span data-mhide="" style={{ fontSize: '12.5px', color: K.muted, whiteSpace: 'nowrap' }}>→ · Space · 클릭 다음 &nbsp;·&nbsp; ← 이전 &nbsp;·&nbsp; Esc 전체화면 끝</span>
        <button type="button" onClick={full} style={btn(true)}>전체화면</button>
      </nav>
      <iframe ref={frameRef} title={playing.deck.title} allow="fullscreen" data-nopop="" style={{ flex: 1, minHeight: 0, width: '100%', border: 'none', display: 'block', background: '#000' }}></iframe>
    </div>
  );

  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text, fontFamily: 'inherit' }}>
      <nav style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', background: K.ground, borderBottom: '1px solid ' + K.border }}>
        <span style={{ fontWeight: 700, fontSize: '17px', letterSpacing: '-0.2px', whiteSpace: 'nowrap' }}>발표자료</span>
        <span style={{ fontSize: '12.5px', color: K.muted }}>고르면 이 화면에서 바로 재생합니다</span>
        <span style={{ flex: 1 }}></span>
        <button type="button" onClick={load} style={btn(false)}>새로고침</button>
      </nav>
      {err && <div style={{ margin: '12px 20px 0', padding: '10px 12px', border: '1px solid ' + K.neg, borderRadius: K.rCtl + 'px', color: K.neg, fontSize: '13px', background: K.surface }}>{err}</div>}
      <div data-main="" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 20px' }}>
        {!list && <SlLoading />}
        {list && (
          <div style={{ background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard + 'px', maxWidth: '760px' }}>
            {!list.length && <div style={{ padding: '18px 20px', fontSize: '13px', color: K.muted }}>아직 올린 발표자료가 없습니다.</div>}
            {list.map((d, i) => (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px', borderTop: i ? '1px solid ' + K.rule : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.title}</div>
                  {d.sub && <div style={{ fontSize: '13px', color: K.muted, marginTop: '4px', wordBreak: 'keep-all' }}>{d.sub}</div>}
                  <div className="num" style={{ fontSize: '12px', color: K.grey, marginTop: '6px' }}>{[d.slides ? d.slides + '장' : '', dkSize(d.size), dkDay(d.updated) + ' 올림'].filter(Boolean).join(' · ')}</div>
                </div>
                <button type="button" onClick={() => open(d)} disabled={!!busy} style={Object.assign(btn(true), { opacity: busy && busy !== d.id ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' })}>{busy === d.id ? '불러오는 중…' : '열기'}</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
