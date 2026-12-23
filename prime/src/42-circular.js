// 회람 — 홈 앱 (2026-12-17 사장님 — "회람 이라는 어플 만들어줘, 거기선 회람 조회,추가가 가능하게").
// 아카 회람(aca_circular — 한 시간마다)과 앱에서 쓴 회람(circulars)을 한 목록으로 본다. 아카 API 는 읽기뿐이라 **앱에서 쓴 것은 아카에 안 올라간다.**
// 직원은(관리자도) 본인이 썼거나 받은 것만, **전부 보는 것은 개발자만**(같은 날 사장님) — 판정은 DB 함수가 한다(supabase/migrations/*_circulars.sql). 표는 직접 읽지 않는다.

const CR_PAGE = 50;
function crWhen(at) {
  if (!at) return '';
  const k = new Date(new Date(at).getTime() + 9 * 3600e3).toISOString(), now = new Date(Date.now() + 9 * 3600e3).toISOString();
  const md = Number(k.slice(5, 7)) + '.' + Number(k.slice(8, 10));
  return k.slice(0, 10) === now.slice(0, 10) ? k.slice(11, 16) : k.slice(0, 4) === now.slice(0, 4) ? md : k.slice(0, 4) + '.' + md;
}
function crFull(at) { const d = new Date(new Date(at).getTime() + 9 * 3600e3), k = d.toISOString(); return k.slice(0, 10).replace(/-/g, '.') + ' (' + '일월화수목금토'[d.getUTCDay()] + ') ' + k.slice(11, 16); }
/** 이어 받은 쪽을 붙인다 — 그사이 새 회람이 생겨 줄이 밀려도 같은 것이 두 번 뜨지 않게. */
function crMerge(old, more) { const s = new Set(old.map((r) => r.src + r.id)); return old.concat(more.filter((r) => !s.has(r.src + r.id))); }
/** LUCY 에게 줄 모양(circular_search 결과 → 짧게). 잘린 것은 반드시 몇 건인지 적는다. */
function crForLucy(r, go) {
  const rows = (r && r.rows) || [], cut = ((r && r.total) || 0) - rows.length, nb = rows.filter((x) => x.no_body).length;
  return { total: (r && r.total) || 0, authors: ((r && r.authors) || []).map((x) => (x.name || '이름 없음') + ' ' + x.n + '건').join(', '),
    circulars: rows.map((x) => { const ps = x.people || [], un = ps.filter((p) => !p.r).map((p) => p.n), co = ps.filter((p) => p.c).map((p) => p.n + ': ' + p.c); return {
      go: go ? go({ view: 'circular', src: x.src, at: x.at || '', author: x.author || '', title: x.title || '' }) : undefined,
      at: x.at, author: x.author || '이름 없음', title: x.title, kind: x.kind, src: x.src, to: ps.map((p) => p.n).join(', '),
      unread_by: x.src === 'app' ? (un.length ? un.join(', ') : '없음(모두 읽음)') : undefined, comments: co.length ? co.join(' / ') : undefined, body: x.no_body ? '(본문 생략 — 기간이나 쓴 사람을 좁히면 본문을 볼 수 있다)' : x.body }; }),
    truncated: cut > 0 || nb ? [cut > 0 ? '더 오래된 ' + cut + '건은 빠졌다' : '', nb ? nb + '건은 제목만 실었다' : ''].filter(Boolean).join(' · ') : undefined };
}
/** LUCY 의 바로가기 → 그 회람 한 줄. LUCY 조회(circular_search)는 번호를 안 주므로 목록에서 시각(분)·쓴 사람·제목이 같은 것을 찾는다. */
const crMin = (at) => (at ? new Date(new Date(at).getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '');
const crSame = (r, t) => r.src === t.src && (r.author || '') === t.author && (r.title || '') === t.title && crMin(r.at) === t.at;
async function crFind(t, ask) {
  for (let skip = 0; skip < 5000; skip += 100) {
    const rows = await ask(t.title.trim() || t.author, skip);
    const hit = rows.find((r) => crSame(r, t)); if (hit) return hit;
    if (rows.length < 100 || (t.at && rows[rows.length - 1].at && crMin(rows[rows.length - 1].at) < t.at)) return null;   // 최근 것부터라 더 옛것이면 없다
  }
  return null;
}
/** LUCY 가 준 낱말에서 '업무보고' 류를 뗀다 — 업무보고는 제목이 '26/12/16 수요일'처럼 날짜뿐인 것이 많아, 그 낱말로 찾으면 빠진다(실측 2026-12-17). */
function crWords(words) {
  const all = String(words || '').split(/\s+/).filter(Boolean), keep = all.filter((x) => !/^((업무|일일|일간|주간)?보고서?|회람|업무)$/.test(x));
  return { words: keep.join(' '), note: all.some((x) => /보고/.test(x) && keep.indexOf(x) < 0) ? '업무보고는 제목이 날짜뿐인 것도 많아 낱말로 거르지 않았다 — 아래에서 내용이 업무보고인 것을 전부 골라 답한다(회의·공지·교육 기록은 빼고).' : '' };
}
/** 직군마다 묶는다 — 사용자 관리의 권한 그룹(강사는 영어·수학으로). 순서는 PERM_GROUPS 그대로, 개발자는 맨 뒤. */
function crGroups(people) {
  const m = new Map();
  for (const p of people) { const k = permGroupKey(permOfMeta(p)); if (!m.has(k)) m.set(k, { key: k, label: PERM_GROUPS[k].label, ids: [] }); m.get(k).ids.push(p.user_id); }
  const keys = Object.keys(PERM_GROUPS).filter((k) => k !== '개발자').concat('개발자');
  return keys.filter((k) => m.has(k)).map((k) => m.get(k));
}
/** 묶음을 켜고 끈다 — 다 골라져 있으면 빼고, 하나라도 빠져 있으면 채운다. 한 사람도 같은 규칙. */
function crToggle(to, ids) { return ids.every((x) => to.indexOf(x) >= 0) ? to.filter((x) => ids.indexOf(x) < 0) : to.concat(ids.filter((x) => to.indexOf(x) < 0)); }
const CR_NEW = () => ({ id: crypto.randomUUID(), title: '', body: '', to: [] });

// 회람 쓰기는 잠가 뒀다(2026-12-17 사장님 — 누르면 「아직 개발중입니다」 팝업). 쓰는 화면은 그대로 있다 — 열 때 true 로.
const CR_WRITE_OPEN = false;

function CircularApp({ dark, perms, init }) {
  const K = TT(dark);
  const seeAll = permGroupKey(perms) === '개발자';
  const [box, setBox] = useState('in');
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');          // 치는 동안 매번 묻지 않게 잠깐 모은 검색어
  const [rows, setRows] = useState(null);
  const [end, setEnd] = useState(false);
  const [cur, setCur] = useState(null);          // 고른 줄
  const [doc, setDoc] = useState(null);          // 그 줄의 전문
  const [draft, setDraft] = useState(null);      // 쓰는 중인 글 — 다른 회람을 보고 와도 남아 있다
  const [writing, setWriting] = useState(false);
  const [locked, setLocked] = useState(false);   // 「아직 개발중입니다」 팝업
  useEffect(() => { if (!locked) return; const f = (e) => { if (e.key === 'Escape') setLocked(false); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [locked]);
  const [people, setPeople] = useState(null);
  const [who, setWho] = useState('');            // 직원 이름 찾기
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [tick, setTick] = useState(0);
  const seq = useRef(0), dseq = useRef(0), main = useRef(null);
  // 폰은 목록 아래에 내용이 있다 — 고르거나 쓰기를 누르면 그리로 내린다
  useEffect(() => { if ((writing || cur) && main.current && window.innerWidth <= 760) main.current.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [writing, cur, doc]);

  useEffect(() => { const t = setTimeout(() => setFind(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const ask = (skip) => SB.rpc('circular_list', { p_box: box, p_q: find, p_skip: skip, p_limit: CR_PAGE });
  useEffect(() => {
    const n = ++seq.current; setRows(null); setErr('');
    ask(0).then(({ data, error }) => { if (n !== seq.current) return; if (error) { setErr(error.message); setRows([]); return; } setRows(data || []); setEnd((data || []).length < CR_PAGE); });
  }, [box, find, tick]);
  const more = async () => {
    const n = seq.current; setBusy(true); const { data, error } = await ask(rows.length); setBusy(false);
    if (n !== seq.current) return; if (error) { setErr(error.message); return; }
    setRows((o) => crMerge(o, data || [])); setEnd((data || []).length < CR_PAGE);
  };
  const open = async (r) => {
    const n = ++dseq.current; setWriting(false); setCur(r); setDoc(null); setNote('');
    const { data, error } = await SB.rpc('circular_get', { p_src: r.src, p_id: r.id });
    if (n !== dseq.current) return;
    if (error || !data) { setErr(error ? error.message : '볼 수 없는 회람입니다.'); setCur(null); return; }
    setErr(''); setDoc(data);
    if (r.src === 'app' && r.to_me && !r.read_at) setRows((o) => (o || []).map((x) => (x.src === r.src && x.id === r.id ? Object.assign({}, x, { read_at: new Date().toISOString() }) : x)));
  };
  // LUCY 의 바로가기로 들어왔으면 그 회람을 찾아 연다(init 이 바뀌면 화면이 새로 뜬다 — 08-root.js)
  useEffect(() => {
    if (!init) return; let live = true; setCur({}); setDoc(null);
    crFind(init, async (s, skip) => { const { data, error } = await SB.rpc('circular_list', { p_box: 'all', p_q: s, p_skip: skip, p_limit: 100 }); if (error) throw new Error(error.message); return data || []; })
      .then((r) => { if (!live) return; if (!r) { setCur(null); setErr('그 회람을 찾지 못했습니다.'); return; } setBox(r.to_me ? 'in' : r.mine ? 'out' : 'all'); open(r); })
      .catch((e) => { if (live) { setCur(null); setErr(e.message); } });
    return () => { live = false; };
  }, []);
  const write = async () => {
    if (!CR_WRITE_OPEN) { setLocked(true); return; }
    setWriting(true); setCur(null); setDoc(null); setNote(''); dseq.current++; if (!draft) setDraft(CR_NEW());
    if (!people) { const { data, error } = await SB.rpc('circular_people'); if (error) setErr(error.message); else setPeople(data || []); }
  };
  const has = (id) => !!draft && draft.to.indexOf(id) >= 0;
  const chosen = (people || []).filter((p) => has(p.user_id));
  const hits = (people || []).filter((p) => !who.trim() || clNameHit(p.name, who.trim()));
  const can = draft && draft.title.trim() && draft.body.trim() && chosen.length && !busy;
  const send = async () => {
    if (!can) return;
    setBusy(true); setErr('');
    const { error } = await SB.rpc('circular_add', { p_id: draft.id, p_title: draft.title, p_body: draft.body, p_to: chosen.map((p) => p.user_id), p_all: chosen.length === people.length });
    setBusy(false);
    if (error) { setErr('올리지 못했습니다 — ' + error.message + ' (쓰던 글은 그대로 있습니다)'); return; }
    setDraft(null); setWriting(false); setWho(''); setNote('회람을 올렸습니다.'); setQ(''); setFind(''); setBox('out'); setTick((t) => t + 1);
  };
  const put = (o) => setDraft((d) => Object.assign({}, d, o));
  const dirty = draft && (draft.title.trim() || draft.body.trim() || draft.to.length);

  const btn = (main) => ({ fontFamily: 'inherit', fontSize: 13, fontWeight: main ? 600 : 400, height: 32, padding: '0 14px', borderRadius: K.rCtl, cursor: 'pointer', whiteSpace: 'nowrap', transition: K.ease, border: main ? 'none' : '1px solid ' + K.control, background: main ? K.ink : 'transparent', color: main ? K.inkText : K.text });
  const inp = { font: 'inherit', fontSize: 13.5, boxSizing: 'border-box', width: '100%', height: 32, padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: K.surface, color: K.text };
  const seg = (on) => ({ height: 28, padding: '0 12px', borderRadius: 4, fontSize: 13, fontWeight: on ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit', border: 'none', background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease, whiteSpace: 'nowrap' });
  const chip = (on) => ({ fontFamily: 'inherit', fontSize: 13, height: 30, padding: '0 12px', borderRadius: K.rCtl, cursor: 'pointer', whiteSpace: 'nowrap', transition: K.ease, border: '1px solid ' + (on ? K.ink : K.control), background: on ? K.ink : 'transparent', color: on ? K.inkText : K.text });
  const lab = { fontSize: 12, color: K.muted, marginBottom: 6 };
  const panel = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard };
  const nRead = doc ? doc.to.filter((x) => x.read).length : 0;
  const talk = doc ? doc.to.filter((x) => x.comment) : [];

  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text }}>
      <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '16px 24px', borderBottom: '1px solid ' + K.border }}>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.2px' }}>회람</div>
        <span style={{ display: 'inline-flex', background: K.raised, borderRadius: K.rCtl, padding: 2 }}>
          {[['in', '받은 회람'], ['out', '쓴 회람']].concat(seeAll ? [['all', '전체']] : []).map(([k, l]) => <button key={k} type="button" aria-pressed={box === k} onClick={() => { setBox(k); setNote(''); }} style={seg(box === k)}>{l}</button>)}
        </span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목 · 내용 · 쓴 사람 찾기" style={Object.assign({}, inp, { width: 220 })} />
        <span style={{ marginLeft: 'auto', fontSize: 12, color: K.muted }}>{note}</span>
        <button type="button" style={btn(false)} onClick={() => setTick((t) => t + 1)}>새로고침</button>
        <button type="button" style={btn(true)} onClick={write}>{dirty && !writing ? '쓰던 회람 이어 쓰기' : '회람 쓰기'}</button>
      </div>
      {err && <div style={{ margin: '12px 24px 0', padding: '10px 12px', border: '1px solid ' + K.neg, borderRadius: K.rCtl, color: K.neg, fontSize: 13, background: K.surface }}>{err}</div>}
      <div data-row="" data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16, padding: '16px 24px' }}>
        <div data-mpane="" style={Object.assign({}, panel, { flex: 'none', width: 340, overflowY: 'auto' })}>
          {!rows ? <SlLoading /> : rows.map((r, i) => { const on = cur && cur.src === r.src && cur.id === r.id, fresh = r.src === 'app' && r.to_me && !r.read_at; return (
            <button key={r.src + r.id} type="button" onClick={() => open(r)} aria-current={on ? 'true' : undefined} style={{ display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', border: 'none', borderTop: i ? '1px solid ' + K.border : 'none', background: on ? K.active : 'transparent', color: K.text, padding: '12px 16px', transition: K.ease }}>
              <div style={{ display: 'flex', gap: 8, fontSize: 12, color: K.muted }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.author || '이름 없음'} · {r.kind} {r.n_to}명{r.src === 'app' ? ' · 앱' : ''}</span>
                {fresh && <span style={{ color: K.neg, fontWeight: 600, whiteSpace: 'nowrap' }}>안 읽음</span>}
                <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{crWhen(r.at)}</span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, margin: '4px 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title || '제목 없음'}</div>
              <div style={{ fontSize: 12, color: K.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.preview}</div>
            </button>); })}
          {rows && !rows.length && !err && <div style={{ padding: 20, fontSize: 13.5, color: K.muted }}>{find ? '찾는 회람이 없습니다.' : box === 'out' ? '쓴 회람이 없습니다.' : '받은 회람이 없습니다.'}</div>}
          {rows && rows.length > 0 && !end && <div style={{ padding: 12, textAlign: 'center', borderTop: '1px solid ' + K.border }}><button type="button" style={btn(false)} disabled={busy} onClick={more}>{busy ? '불러오는 중…' : '더 보기'}</button></div>}
        </div>

        <div ref={main} data-main="" style={Object.assign({}, panel, { flex: 1, minWidth: 0, overflowY: 'auto' })}>
          {writing && draft ? (
            <div style={{ padding: 20, maxWidth: 760, display: 'grid', gap: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>회람 쓰기</div>
              <div>
                <div style={lab}>받는 사람</div>
                {!people ? <div style={{ fontSize: 13, color: K.muted }}>불러오는 중…</div> : (
                  <div style={{ border: '1px solid ' + K.border, borderRadius: K.rCtl, padding: 12, display: 'grid', gap: 12 }}>
                    <div>
                      <div style={lab}>직군별</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {[{ key: '', label: '전체', ids: people.map((p) => p.user_id) }].concat(crGroups(people)).map((g) => { const n = g.ids.filter(has).length, on = n === g.ids.length; return (
                          <button key={g.key} type="button" aria-pressed={on} style={chip(on)} onClick={() => put({ to: crToggle(draft.to, g.ids) })}>{g.label} {n && !on ? n + '/' : ''}{g.ids.length}명</button>); })}
                      </div>
                    </div>
                    <div>
                      <div style={lab}>직원별</div>
                      <input value={who} onChange={(e) => setWho(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits.length === 1) { e.preventDefault(); put({ to: crToggle(draft.to, [hits[0].user_id]) }); setWho(''); } }} placeholder="직원 이름 찾기" aria-label="직원 이름 찾기" style={Object.assign({}, inp, { maxWidth: 260, marginBottom: 8 })} />
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                        {hits.map((p) => <button key={p.user_id} type="button" aria-pressed={has(p.user_id)} title={permLabel(permOfMeta(p))} style={chip(has(p.user_id))} onClick={() => put({ to: crToggle(draft.to, [p.user_id]) })}>{p.name}</button>)}
                        {!hits.length && <span style={{ fontSize: 13, color: K.muted }}>찾는 직원이 없습니다.</span>}
                      </div>
                    </div>
                    <div style={{ borderTop: '1px solid ' + K.border, paddingTop: 10, fontSize: 13 }}>
                      {chosen.length ? <><b style={{ fontWeight: 600 }}>{chosen.length}명에게 보냅니다</b> <span style={{ color: K.muted }}>{chosen.map((p) => p.name).join(', ')}</span> <button type="button" onClick={() => put({ to: [] })} style={{ border: 'none', background: 'transparent', font: 'inherit', fontSize: 12, color: K.muted, cursor: 'pointer', textDecoration: 'underline' }}>모두 빼기</button></> : <span style={{ color: K.muted }}>아직 고른 직원이 없습니다.</span>}
                    </div>
                  </div>)}
              </div>
              <div><div style={lab}>제목</div><input value={draft.title} maxLength={200} onChange={(e) => put({ title: e.target.value })} style={inp} /></div>
              <div><div style={lab}>내용</div><textarea value={draft.body} maxLength={20000} onChange={(e) => put({ body: e.target.value })} rows={14} style={Object.assign({}, inp, { height: 'auto', padding: '10px', lineHeight: 1.6, resize: 'vertical' })} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" style={btn(false)} onClick={() => { if (!dirty || window.confirm('쓰던 회람을 지울까요?')) { setDraft(null); setWriting(false); } }}>취소</button>
                <button type="button" disabled={!can} style={Object.assign(btn(true), can ? {} : { opacity: 0.6, cursor: 'default' })} onClick={send}>{busy ? '올리는 중…' : '올리기'}</button>
              </div>
            </div>
          ) : cur ? (!doc ? <SlLoading /> : (
            <div style={{ padding: 24, maxWidth: 820 }}>
              <div style={{ fontSize: 20, fontWeight: 600, wordBreak: 'break-word' }}>{doc.title || '제목 없음'}</div>
              <div style={{ fontSize: 12, color: K.muted, margin: '8px 0 20px' }}>{doc.author || '이름 없음'} · {crFull(doc.at)} · {doc.kind} · {doc.src === 'aca' ? '아카 회람' : '앱 회람'}</div>
              <div style={{ fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{doc.body}</div>
              {talk.length > 0 && <div style={{ marginTop: 24, borderTop: '1px solid ' + K.border, paddingTop: 16 }}><div style={lab}>댓글</div>{talk.map((x, i) => <div key={i} style={{ fontSize: 13.5, padding: '4px 0' }}><b style={{ fontWeight: 600 }}>{x.name}</b> {x.comment}</div>)}</div>}
              <div style={{ marginTop: 24, borderTop: '1px solid ' + K.border, paddingTop: 16 }}>
                <div style={lab}>받은 사람 {doc.to.length}명 · 읽음 {nRead}명{doc.src === 'aca' ? ' (아카에서 연 사람)' : ''}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>{doc.to.map((x, i) => <span key={i} style={{ fontSize: 13, color: x.read ? K.text : K.muted, whiteSpace: 'nowrap' }}>{x.name}{x.read ? ' · 읽음' : ''}</span>)}</div>
              </div>
            </div>
          )) : <div style={{ padding: 24, fontSize: 13.5, color: K.muted }}>회람을 고르세요.</div>}
        </div>
      </div>
      {locked && <div onMouseDown={(e) => { if (e.target === e.currentTarget) setLocked(false); }} style={{ position: 'fixed', inset: 0, zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.32)' }}>
        <div role="dialog" aria-modal="true" style={Object.assign({}, panel, { width: 320, maxWidth: 'calc(100vw - 32px)', padding: 24, boxSizing: 'border-box', textAlign: 'center' })}>
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 20 }}>아직 개발중입니다</div>
          <button type="button" autoFocus style={btn(true)} onClick={() => setLocked(false)}>확인</button>
        </div>
      </div>}
    </div>
  );
}
