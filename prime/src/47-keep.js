// 킵 — 홈 앱 (2026-12-22 사장님 — 구글 킵 같은 메모 앱). 시안은 design/keep/ (사장님이 「이대로」 하신 꼴 + 메모 색 B 「옅은 파스텔」).
// 짧은 메모 · 체크리스트 · 사진 · 메모 색 · 라벨 · 함께 쓰기. 알림·모바일은 모바일 앱 뒤로 미뤘다.
// 같은 날 정하신 것: 전 직원 · 함께 쓰는 사람은 다 같이 고친다(누구나 직원을 더 넣고, 빼기는 만든 사람·본인) · 라벨은 사람마다 따로 ·
// 사진은 긴 변 1600px JPEG 로 줄여 메모당 10장 · 지우면 휴지통(되돌리기·영영 지우기는 만든 사람).
// DB 는 supabase/migrations/*_keep_notes.sql — 누가 보고 고치는지는 DB 가 가른다(이 화면은 받은 것을 그릴 뿐).
// 같이 고치는 사람의 수정은 15초마다 다시 읽어 들인다(실시간 연결은 쓰지 않는다). 고치는 중인 칸은 덮지 않는다.

// 메모 색 — [키, 라이트(구글 킵 색을 흰색과 반씩), 다크(구글 킵 다크 색을 바탕색 쪽으로 40%)]. 키는 DB 의 check 와 같아야 한다.
const KP_COLORS = [
  ['red', '#fdd7d3', '#4f1d29'], ['orange', '#f9cfba', '#48251a'], ['yellow', '#fffbdb', '#55360d'], ['green', '#f0fae9', '#22362d'],
  ['teal', '#d9eee9', '#14423f'], ['blue', '#e9f1f6', '#21424f'], ['navy', '#d6e5ed', '#22313d'], ['purple', '#e9dfed', '#342641'],
  ['pink', '#fbf0ee', '#4a2b39'], ['brown', '#f4f1e9', '#36322c'], ['gray', '#f7f7f8', '#212122'],
];
function kpBg(color, dark, K) { const c = KP_COLORS.find((x) => x[0] === color); return c ? c[dark ? 2 : 1] : K.surface; }
const KP_PHOTO_MAX = 10, KP_PHOTO_EDGE = 1600, KP_POLL_MS = 15000;
const KP_SEL = '*, keep_items(*), keep_photos(*), keep_members(*)';
function kpWhen(at) {
  if (!at) return '';
  const d = new Date(new Date(at).getTime() + 9 * 3600e3), k = d.toISOString(), now = new Date(Date.now() + 9 * 3600e3).toISOString();
  return (k.slice(0, 4) === now.slice(0, 4) ? '' : k.slice(0, 4) + '년 ') + Number(k.slice(5, 7)) + '월 ' + Number(k.slice(8, 10)) + '일 ' + k.slice(11, 16);
}
/** 체크 안 한 것 먼저, 같은 쪽 안에서는 놓인 차례대로 */
function kpItems(items) { return (items || []).slice().sort((a, b) => (a.done - b.done) || (a.pos - b.pos)); }
function kpEmpty(n) { return !n.title.trim() && !n.body.trim() && !(n.items || []).some((x) => x.text.trim()) && !(n.photos || []).length; }
function kpNew(isList) { return { id: crypto.randomUUID(), fresh: true, title: '', body: '', is_list: !!isList, color: '', items: [], photos: [], members: [], owner_name: '', trashed_at: null }; }
/** 서버에서 읽은 메모 한 줄 → 화면 모양 */
function kpShape(r) { return Object.assign({}, r, { items: r.keep_items || [], photos: (r.keep_photos || []).slice().sort((a, b) => (a.created_at < b.created_at ? -1 : 1)), members: r.keep_members || [] }); }
/** LUCY 에게 줄 킵 메모(23-aichat.js 의 keep_notes 도구) — 거르고 줄이는 일만 한다. 누가 무엇을 보는지는 이미 DB(RLS)가 갈랐다.
 *  글은 자르지 않는다 — 너무 많으면 메모째로 빼고 truncated 로 알린다. 사진은 장수만. */
const KP_LUCY_MAX = 40, KP_LUCY_CHARS = 30000;
const KP_COLOR_KO = { red: '빨강', orange: '주황', yellow: '노랑', green: '연두', teal: '청록', blue: '하늘', navy: '남색', purple: '보라', pink: '분홍', brown: '갈색', gray: '회색' };
function kpForLucy(rows, labels, links, me, a, go) {
  a = a || {};
  const sq = (s) => String(s || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
  const lname = {}; (labels || []).forEach((l) => { lname[l.id] = l.name; });
  const lof = {}; (links || []).forEach((x) => { if (lname[x.label_id]) (lof[x.note_id] = lof[x.note_id] || []).push(lname[x.label_id]); });
  const note = [];
  let words = String(a.words || '').split(/\s+/).map(sq).filter(Boolean), label = sq(a.label);
  if (label && !(labels || []).some((l) => sq(l.name).includes(label))) { note.push('"' + a.label + '" 라벨은 없다 — 그 글자가 든 메모로 찾았다'); words = words.concat(label); label = ''; }
  const hit = (rows || []).map(kpShape).filter((n) => {
    if (!!n.trashed_at !== !!a.trash || kpEmpty(n)) return false;
    if (a.box === 'mine' && n.owner !== me) return false;
    if (a.box === 'received' && n.owner === me) return false;
    if (a.box === 'shared' && !n.members.length) return false;
    if (a.color && n.color !== a.color) return false;
    const ls = lof[n.id] || [];
    if (label && !ls.some((x) => sq(x).includes(label))) return false;
    const all = sq([n.title, n.body].concat(n.is_list ? n.items.map((x) => x.text) : [], ls).join(' '));
    return words.every((w) => all.includes(w));
  }).sort((x, y) => (x.updated_at < y.updated_at ? 1 : -1));
  const one = (n) => {
    const it = kpItems(n.items).filter((x) => x.text.trim()), ls = lof[n.id] || [];
    return { go: go ? go({ view: 'keep', id: n.id, trash: n.trashed_at ? 1 : 0 }) : undefined, title: n.title, body: n.is_list ? '' : n.body, checklist: n.is_list ? { todo: it.filter((x) => !x.done).map((x) => x.text), done: it.filter((x) => x.done).map((x) => x.text) } : undefined,
      labels: ls.length ? ls : undefined, color: KP_COLOR_KO[n.color], photos: n.photos.length || undefined,
      owner: n.owner === me ? '본인' : n.owner_name, shared_with: n.members.length ? n.members.map((m) => m.name) : undefined,
      updated: kpWhen(n.updated_at), updated_by: n.members.length ? n.updated_name : undefined };
  };
  const notes = []; let size = 0;
  for (const n of hit) {
    const o = one(n), len = JSON.stringify(o).length;
    if (notes.length && (notes.length >= KP_LUCY_MAX || size + len > KP_LUCY_CHARS)) break;
    notes.push(o); size += len;
  }
  const left = hit.length - notes.length;
  return { note: note.join(' ') || undefined, total: hit.length, notes, my_labels: (labels || []).map((l) => l.name), truncated: left ? left + '개 메모는 빠짐(최근에 고친 것부터 담았다) — 라벨이나 낱말로 좁혀 다시 물어야 함' : undefined };
}
/** 사진을 긴 변 1600px JPEG 로 줄인다 */
function kpShrink(file) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, KP_PHOTO_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? ok({ blob: b, w, h }) : no(new Error('사진을 줄이지 못했습니다.'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('사진을 읽지 못했습니다.')); };
    img.src = url;
  });
}

// 아이콘(24 상자, 선만)
const KP_I = {
  note: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z',
  label: 'M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9-9-9Z M8 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3',
  pen: 'm4 20 4-1 11-11-3-3L5 16l-1 4Z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  list: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z m3 9 3 3 5-6',
  photo: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M9 8a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M21 17l-5-5-9 8',
  color: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.9-.7-1.2-.7-2 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-5-4-9-9-9Z M7.5 10a1 1 0 1 0 0 2 1 1 0 1 0 0-2 M10 6a1 1 0 1 0 0 2 1 1 0 1 0 0-2 M15 6a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  share: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7 M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M18 8v6M15 11h6',
  text: 'M4 6h16M4 12h16M4 18h10',
  undo: 'M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
};
function KpIcon({ d, size }) { return <svg viewBox="0 0 24 24" width={size || 18} height={size || 18} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}></path></svg>; }

/** 떠 있는 판 — 누른 단추 바로 아래(아래가 모자라면 위)에. 바깥을 누르거나 Esc 로 닫힌다. */
function KpPop({ K, at, width, onClose, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const h = ref.current ? ref.current.offsetHeight : 0, r = at;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const top = r.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    setPos({ left, top });
  }, [at, width]);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key, true); };
  }, [onClose]);
  return <div ref={ref} onClick={(e) => e.stopPropagation()} style={{ position: 'fixed', zIndex: 120, left: pos ? pos.left : -9999, top: pos ? pos.top : 0, width, boxSizing: 'border-box', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: K.rCard, boxShadow: '0 8px 24px rgba(0,0,0,.08)', padding: 8 }}>{children}</div>;
}

function KeepApp({ dark, userName, init }) {   // init = LUCY 의 바로가기 { id, trash }
  const K = TT(dark);
  const [me, setMe] = useState('');
  const [notes, setNotes] = useState(null);
  const [labels, setLabels] = useState([]);
  const [links, setLinks] = useState([]);            // 내 라벨이 붙은 메모 — { label_id, note_id }
  const [view, setView] = useState(init && init.trash ? 'trash' : 'all');           // 'all' | 'trash' | 라벨 id
  const [draft, setDraft] = useState(null);          // 새로 쓰는 메모(아직 DB 에 없을 수 있다)
  const [openId, setOpenId] = useState(init && !init.trash ? init.id : null);        // 눌러 연 메모
  const [pop, setPop] = useState(null);              // { kind: 'color'|'label', id, at }
  const [share, setShare] = useState(null);          // 함께 쓰기 창 — 메모 id
  const [editLabels, setEditLabels] = useState(false);
  const [people, setPeople] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const pendNote = useRef({}), pendItem = useRef({}), timers = useRef({}), ensuring = useRef({}), draftRef = useRef(null);
  draftRef.current = draft;
  const fileRef = useRef(null), fileFor = useRef(null);

  const fail = (e, what) => { const m = (e && e.message) || String(e || ''); setErr((what ? what + ' — ' : '') + m); };
  // 서버에서 읽은 것 위에 아직 안 보낸 내 수정을 얹는다(15초마다 다시 읽어도 치던 글자가 되돌아가지 않게)
  const overlay = (list) => list.map((n) => {
    const p = pendNote.current[n.id]; let x = p ? Object.assign({}, n, p) : n;
    if (x.items.some((it) => pendItem.current[it.id] != null)) x = Object.assign({}, x, { items: x.items.map((it) => (pendItem.current[it.id] != null ? Object.assign({}, it, { text: pendItem.current[it.id] }) : it)) });
    return x;
  });
  const loadNotes = async () => {
    const { data, error } = await SB.from('keep_notes').select(KP_SEL).order('created_at', { ascending: false });
    if (error) { fail(error, '메모를 읽지 못했습니다'); setNotes((o) => o || []); return; }
    setNotes(overlay((data || []).map(kpShape)));
  };
  const loadLabels = async () => {
    const [a, b] = await Promise.all([SB.from('keep_labels').select('id,name').order('name'), SB.from('keep_note_labels').select('label_id,note_id')]);
    if (a.error || b.error) { fail(a.error || b.error, '라벨을 읽지 못했습니다'); return; }
    setLabels(a.data || []); setLinks(b.data || []);
  };
  useEffect(() => {
    SB.auth.getSession().then(({ data }) => setMe(data && data.session ? data.session.user.id : ''));
    loadNotes(); loadLabels();
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadNotes(); }, KP_POLL_MS);
    const vis = () => { if (document.visibilityState === 'visible') loadNotes(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); Object.keys(timers.current).forEach((k) => { clearTimeout(timers.current[k]); }); flushAll(); };
  }, []);

  // ---- 메모 고치기 ----
  const setNote = (id, f) => setNotes((list) => (list || []).map((n) => (n.id === id ? f(n) : n)));
  const sendNote = async (id) => {
    const p = pendNote.current[id]; if (!p) return;
    delete pendNote.current[id];
    const { error } = await SB.from('keep_notes').update(p).eq('id', id);
    if (error) fail(error, '저장하지 못했습니다');
  };
  const sendItem = async (itemId) => {
    const text = pendItem.current[itemId]; if (text == null) return;
    delete pendItem.current[itemId];
    const { error } = await SB.from('keep_items').update({ text }).eq('id', itemId);
    if (error) fail(error, '저장하지 못했습니다');
  };
  const later = (key, fn, ms) => { clearTimeout(timers.current[key]); timers.current[key] = setTimeout(() => { delete timers.current[key]; fn(); }, ms); };
  function flushAll() {
    Object.keys(pendNote.current).forEach((id) => { clearTimeout(timers.current['n' + id]); sendNote(id); });
    Object.keys(pendItem.current).forEach((id) => { clearTimeout(timers.current['i' + id]); sendItem(id); });
  }
  /** 메모 칸(title·body·color·is_list) — 새 메모면 화면에만, 있는 메모면 화면 + 0.6초 모아 DB */
  const patch = (n, o, now) => {
    if (n.fresh) { setDraft((d) => (d && d.id === n.id ? Object.assign({}, d, o) : d)); return; }
    setNote(n.id, (x) => Object.assign({}, x, o));
    pendNote.current[n.id] = Object.assign({}, pendNote.current[n.id], o);
    if (now) { clearTimeout(timers.current['n' + n.id]); sendNote(n.id); } else later('n' + n.id, () => sendNote(n.id), 600);
  };
  /** 새 메모를 DB 에 넣는다(사진·함께 쓰기·라벨을 붙이거나 닫을 때). 넣은 메모를 돌려준다. */
  const ensure = (n) => {
    if (!n.fresh) return Promise.resolve(n);
    if (!ensuring.current[n.id]) ensuring.current[n.id] = ensureNow(n).finally(() => { delete ensuring.current[n.id]; });
    return ensuring.current[n.id];
  };
  const ensureNow = async (n) => {
    n = draftRef.current && draftRef.current.id === n.id && draftRef.current.fresh ? draftRef.current : n;   // 그사이 더 친 글자까지
    const { error } = await SB.from('keep_notes').insert({ id: n.id, title: n.title, body: n.body, is_list: n.is_list, color: n.color });
    if (error) { fail(error, '메모를 만들지 못했습니다'); return null; }
    const its = n.items.filter((x) => x.text.trim()).map((x) => ({ id: x.id, note_id: n.id, pos: x.pos, text: x.text, done: x.done }));
    if (its.length) { const r = await SB.from('keep_items').insert(its); if (r.error) fail(r.error, '항목을 저장하지 못했습니다'); }
    const saved = Object.assign({}, n, { fresh: false, items: n.items.filter((x) => x.text.trim()), owner: me, owner_name: userName, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_name: userName });
    setNotes((list) => [saved].concat((list || []).filter((x) => x.id !== n.id)));
    setDraft((d) => (d && d.id === n.id ? { id: n.id, fresh: false } : d));   // 작성 칸은 그대로 열어 두고, 이제부터는 저장된 메모를 고친다
    return saved;
  };
  const closeDraft = async () => {
    const d = draftRef.current; if (!d) return;
    if (d.fresh) { if (kpEmpty(d)) { setDraft(null); return; } if (!(await ensure(d))) return; }
    flushAll(); setDraft(null);
  };

  // ---- 체크리스트 항목 ----
  const putItems = (n, f) => {
    if (n.fresh) setDraft((d) => (d && d.id === n.id ? Object.assign({}, d, { items: f(d.items) }) : d));
    else setNote(n.id, (x) => Object.assign({}, x, { items: f(x.items) }));
  };
  const addItem = async (n, text) => {
    const pos = n.items.reduce((m, x) => Math.max(m, x.pos), 0) + 1, it = { id: crypto.randomUUID(), note_id: n.id, pos, text, done: false };
    putItems(n, (xs) => xs.concat(it));
    if (!n.fresh) { const { error } = await SB.from('keep_items').insert(it); if (error) fail(error, '항목을 더하지 못했습니다'); }
  };
  const setItemText = (n, it, text) => {
    putItems(n, (xs) => xs.map((x) => (x.id === it.id ? Object.assign({}, x, { text }) : x)));
    if (n.fresh) return;
    pendItem.current[it.id] = text; later('i' + it.id, () => sendItem(it.id), 600);
  };
  const toggleItem = async (n, it) => {
    putItems(n, (xs) => xs.map((x) => (x.id === it.id ? Object.assign({}, x, { done: !x.done }) : x)));
    if (n.fresh) return;
    const { error } = await SB.from('keep_items').update({ done: !it.done }).eq('id', it.id);
    if (error) fail(error, '체크하지 못했습니다');
  };
  const delItem = async (n, it) => {
    putItems(n, (xs) => xs.filter((x) => x.id !== it.id));
    if (n.fresh) return;
    delete pendItem.current[it.id]; clearTimeout(timers.current['i' + it.id]);
    const { error } = await SB.from('keep_items').delete().eq('id', it.id);
    if (error) fail(error, '항목을 지우지 못했습니다');
  };
  /** 글 메모 ↔ 체크리스트 — 줄마다 항목 하나 */
  const switchList = async (n) => {
    if (!n.is_list) {
      const lines = n.body.split('\n').map((s) => s.trim()).filter(Boolean);
      const its = lines.map((text, i) => ({ id: crypto.randomUUID(), note_id: n.id, pos: (n.items.length ? n.items.reduce((m, x) => Math.max(m, x.pos), 0) : 0) + i + 1, text, done: false }));
      putItems(n, (xs) => xs.concat(its)); patch(n, { is_list: true, body: '' }, true);
      if (!n.fresh && its.length) { const { error } = await SB.from('keep_items').insert(its); if (error) fail(error, '항목을 만들지 못했습니다'); }
    } else {
      const body = [n.body].concat(kpItems(n.items).map((x) => x.text)).filter((s) => s.trim()).join('\n');
      const ids = n.items.map((x) => x.id);
      putItems(n, () => []); patch(n, { is_list: false, body }, true);
      if (!n.fresh && ids.length) { const { error } = await SB.from('keep_items').delete().in('id', ids); if (error) fail(error, '항목을 지우지 못했습니다'); }
    }
  };

  // ---- 사진 ----
  const [urls, setUrls] = useState({});
  useEffect(() => {
    const paths = [];
    (notes || []).concat(draft && draft.fresh ? [draft] : []).forEach((n) => n.photos.forEach((p) => { if (!urls[p.path]) paths.push(p.path); }));
    if (!paths.length) return;
    SB.storage.from('keep').createSignedUrls(paths, 6 * 3600).then(({ data }) => {
      if (!data) return;
      setUrls((o) => { const m = Object.assign({}, o); data.forEach((x) => { if (x.signedUrl) m[x.path] = x.signedUrl; }); return m; });
    });
  }, [notes, draft]);
  const pickPhotos = (n) => { fileFor.current = n; if (fileRef.current) { fileRef.current.value = ''; fileRef.current.click(); } };
  const addPhotos = async (files) => {
    let n = fileFor.current; if (!n || !files.length) return;
    const room = KP_PHOTO_MAX - n.photos.length;
    if (room <= 0) { setErr('사진은 메모 하나에 ' + KP_PHOTO_MAX + '장까지 붙일 수 있습니다.'); return; }
    n = await ensure(n); if (!n) return;
    const list = Array.from(files).slice(0, room);
    if (files.length > room) setErr('사진은 메모 하나에 ' + KP_PHOTO_MAX + '장까지라 ' + list.length + '장만 붙였습니다.');
    setBusy('사진 올리는 중…');
    for (const f of list) {
      try {
        const { blob, w, h } = await kpShrink(f), id = crypto.randomUUID(), path = n.id + '/' + id + '.jpg';
        const up = await SB.storage.from('keep').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const row = { id, note_id: n.id, path, w, h };
        const { error } = await SB.from('keep_photos').insert(row);
        if (error) { SB.storage.from('keep').remove([path]); throw error; }
        const local = URL.createObjectURL(blob);
        setUrls((o) => Object.assign({}, o, { [path]: local }));
        setNote(n.id, (x) => Object.assign({}, x, { photos: x.photos.concat(Object.assign({ created_at: new Date().toISOString() }, row)) }));
      } catch (e) { fail(e, '사진을 붙이지 못했습니다'); break; }
    }
    setBusy('');
  };
  const delPhoto = async (n, p) => {
    if (!window.confirm('이 사진을 뺄까요?')) return;
    setNote(n.id, (x) => Object.assign({}, x, { photos: x.photos.filter((y) => y.id !== p.id) }));
    const { error } = await SB.from('keep_photos').delete().eq('id', p.id);
    if (error) { fail(error, '사진을 빼지 못했습니다'); return; }
    SB.storage.from('keep').remove([p.path]);
  };

  // ---- 라벨(내 것) ----
  const labelsOf = (id) => links.filter((l) => l.note_id === id).map((l) => labels.find((x) => x.id === l.label_id)).filter(Boolean);
  const toggleLabel = async (n, lab) => {
    n = await ensure(n); if (!n) return;
    const on = links.some((l) => l.note_id === n.id && l.label_id === lab.id);
    setLinks((o) => (on ? o.filter((l) => !(l.note_id === n.id && l.label_id === lab.id)) : o.concat({ label_id: lab.id, note_id: n.id })));
    const r = on ? await SB.from('keep_note_labels').delete().eq('note_id', n.id).eq('label_id', lab.id) : await SB.from('keep_note_labels').insert({ label_id: lab.id, note_id: n.id });
    if (r.error) { fail(r.error, '라벨을 바꾸지 못했습니다'); loadLabels(); }
  };
  const makeLabel = async (name, n) => {
    name = name.trim().slice(0, 50); if (!name) return null;
    const old = labels.find((x) => x.name === name); if (old) { if (n) await toggleLabel(n, old); return old; }
    const lab = { id: crypto.randomUUID(), name };
    const { error } = await SB.from('keep_labels').insert(lab);
    if (error) { fail(error, '라벨을 만들지 못했습니다'); return null; }
    setLabels((o) => o.concat(lab).sort((a, b) => a.name.localeCompare(b.name, 'ko')));
    if (n) await toggleLabel(n, lab);
    return lab;
  };
  const renameLabel = async (lab, name) => {
    name = name.trim().slice(0, 50); if (!name || name === lab.name) return;
    if (labels.some((x) => x.name === name)) { setErr('같은 이름의 라벨이 있습니다.'); return; }
    setLabels((o) => o.map((x) => (x.id === lab.id ? Object.assign({}, x, { name }) : x)));
    const { error } = await SB.from('keep_labels').update({ name }).eq('id', lab.id);
    if (error) { fail(error, '라벨 이름을 바꾸지 못했습니다'); loadLabels(); }
  };
  const dropLabel = async (lab) => {
    if (!window.confirm('「' + lab.name + '」 라벨을 지울까요? 메모는 그대로 남습니다.')) return;
    setLabels((o) => o.filter((x) => x.id !== lab.id)); setLinks((o) => o.filter((l) => l.label_id !== lab.id));
    if (view === lab.id) setView('all');
    const { error } = await SB.from('keep_labels').delete().eq('id', lab.id);
    if (error) { fail(error, '라벨을 지우지 못했습니다'); loadLabels(); }
  };

  // ---- 휴지통 ----
  const toTrash = async (n) => {
    if (n.fresh) { setDraft(null); return; }
    if (openId === n.id) setOpenId(null);
    setNote(n.id, (x) => Object.assign({}, x, { trashed_at: new Date().toISOString() }));
    const { error } = await SB.from('keep_notes').update({ trashed_at: new Date().toISOString() }).eq('id', n.id);
    if (error) { fail(error, '휴지통에 넣지 못했습니다'); loadNotes(); } else setErr('');
  };
  const restore = async (n) => {
    setNote(n.id, (x) => Object.assign({}, x, { trashed_at: null }));
    const { error } = await SB.from('keep_notes').update({ trashed_at: null }).eq('id', n.id);
    if (error) { fail(error, '되돌리지 못했습니다'); loadNotes(); }
  };
  const purge = async (n) => {
    if (!window.confirm('이 메모를 영영 지울까요? 되돌릴 수 없습니다.')) return;
    if (n.photos.length) { const r = await SB.storage.from('keep').remove(n.photos.map((p) => p.path)); if (r.error) { fail(r.error, '사진을 지우지 못했습니다'); return; } }
    const { error } = await SB.from('keep_notes').delete().eq('id', n.id);
    if (error) { fail(error, '지우지 못했습니다'); return; }
    setNotes((list) => list.filter((x) => x.id !== n.id)); setLinks((o) => o.filter((l) => l.note_id !== n.id));
  };

  // ---- 함께 쓰기 ----
  const openShare = async (n) => {
    n = await ensure(n); if (!n) return;
    setShare(n.id);
    if (!people) { const { data, error } = await SB.rpc('keep_people'); if (error) fail(error, '직원 목록을 읽지 못했습니다'); else setPeople(data || []); }
  };
  const saveShare = async (n, add, drop) => {
    setBusy('저장하는 중…');
    if (add.length) { const { error } = await SB.rpc('keep_members_add', { p_note: n.id, p_users: add }); if (error) { fail(error, '함께 쓸 사람을 넣지 못했습니다'); setBusy(''); return false; } }
    if (drop.length) { const { error } = await SB.from('keep_members').delete().eq('note_id', n.id).in('user_id', drop); if (error) { fail(error, '빼지 못했습니다'); setBusy(''); return false; } }
    setBusy(''); await loadNotes();
    if (drop.indexOf(me) >= 0) { setOpenId(null); setShare(null); }
    return true;
  };

  useEffect(() => { if (!openId) return; const f = (e) => { if (e.key === 'Escape') { flushAll(); setOpenId(null); } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [openId]);
  // 연 메모를 다른 사람이 휴지통에 넣었거나 내가 빠졌으면 닫는다
  useEffect(() => { if (openId && notes && !notes.some((n) => n.id === openId && !n.trashed_at)) setOpenId(null); }, [notes, openId]);

  // ---- 그리기 ----
  const btn = (main) => ({ fontFamily: 'inherit', fontSize: 13, fontWeight: main ? 600 : 400, height: 32, padding: '0 14px', borderRadius: K.rCtl, cursor: 'pointer', whiteSpace: 'nowrap', transition: K.ease, border: main ? 'none' : '1px solid ' + K.control, background: main ? K.ink : 'transparent', color: main ? K.inkText : K.text });
  const inp = { font: 'inherit', fontSize: 13.5, boxSizing: 'border-box', width: '100%', height: 32, padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: K.surface, color: K.text };
  const ib = { width: 32, height: 32, border: 'none', background: 'transparent', borderRadius: K.rCtl, display: 'inline-grid', placeItems: 'center', color: K.muted, cursor: 'pointer', transition: K.ease, padding: 0 };
  const av = { width: 24, height: 24, boxSizing: 'border-box', borderRadius: K.rCtl, border: '1px solid ' + K.control, display: 'inline-grid', placeItems: 'center', fontSize: 12, fontWeight: 600, background: K.surface, color: K.text };
  const tag = { height: 22, padding: '0 8px', border: '1px solid ' + K.control, borderRadius: K.rCtl, fontSize: 12, display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap' };
  const nav = (on) => ({ display: 'flex', alignItems: 'center', gap: 10, width: '100%', height: 32, padding: '0 10px', border: 'none', borderRadius: K.rCtl, fontFamily: 'inherit', fontSize: 13, fontWeight: on ? 600 : 400, cursor: 'pointer', textAlign: 'left', transition: K.ease, background: on ? K.ink : 'transparent', color: on ? K.inkText : K.text });
  const hov = { onMouseEnter: (e) => { e.currentTarget.style.background = K.active; e.currentTarget.style.color = K.text; }, onMouseLeave: (e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = K.muted; } };
  const tool = (title, d, fn, on) => <button key={title} type="button" title={title} aria-label={title} style={Object.assign({}, ib, on ? { color: K.text } : null)} {...hov} onClick={(e) => { e.stopPropagation(); fn(e.currentTarget.getBoundingClientRect()); }}><KpIcon d={d} /></button>;
  const box = (done) => <span aria-hidden="true" style={{ flex: 'none', width: 14, height: 14, marginTop: 3, boxSizing: 'border-box', border: '1.5px solid ' + (done ? K.ink : K.muted), borderRadius: 3, background: done ? K.ink : 'transparent', display: 'grid', placeItems: 'center' }}>{done && <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke={K.inkText} strokeWidth="2"><path d="m2.5 6 2.5 2.5 4.5-5"></path></svg>}</span>;
  const people4 = (n) => (n.members.length ? [{ name: n.owner_name }].concat(n.members) : []);

  const live = (notes || []).filter((n) => !n.trashed_at);
  const trash = (notes || []).filter((n) => n.trashed_at && n.owner === me);
  const shown = (view === 'trash' ? trash : view === 'all' ? live : live.filter((n) => links.some((l) => l.note_id === n.id && l.label_id === view))).filter((n) => !draft || n.id !== draft.id);   // 작성 칸에서 쓰는 중인 메모는 바둑판에 두 번 안 그린다
  const byId = (id) => (draft && draft.fresh && draft.id === id ? draft : (notes || []).find((n) => n.id === id));
  const draftNote = draft ? byId(draft.id) : null;
  const openNote = openId ? byId(openId) : null;
  const shareNote = share ? byId(share) : null;
  const popNote = pop ? byId(pop.id) : null;

  // 메모 도구 줄 — 카드 아래 · 연 메모 아래 · 새 메모 아래 같은 것
  const tools = (n) => {
    const mine = n.fresh || n.owner === me;
    return [
      tool('색', KP_I.color, (at) => setPop({ kind: 'color', id: n.id, at })),
      tool('함께 쓰기', KP_I.share, () => openShare(n)),
      tool('사진 붙이기', KP_I.photo, () => pickPhotos(n)),
      tool('라벨', KP_I.label, (at) => setPop({ kind: 'label', id: n.id, at })),
      tool(n.is_list ? '글로 바꾸기' : '체크리스트로 바꾸기', n.is_list ? KP_I.text : KP_I.list, () => switchList(n)),
      mine ? tool('휴지통으로', KP_I.trash, () => toTrash(n)) : null,
    ];
  };

  // 메모 고치는 판(새 메모는 작성 칸 자리에, 있는 메모는 가운데 창에)
  const Editor = (n, close) => {
    const its = kpItems(n.items), todo = its.filter((x) => !x.done), done = its.filter((x) => x.done), labs = labelsOf(n.id), who = people4(n);
    const itemRow = (it) => (
      <div key={it.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '3px 0' }}>
        <button type="button" aria-label={it.done ? '체크 풀기' : '체크'} onClick={() => toggleItem(n, it)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex' }}>{box(it.done)}</button>
        <textarea rows={1} value={it.text} onChange={(e) => setItemText(n, it, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const a = e.currentTarget.closest('[data-kp-ed]').querySelector('[data-kp-add]'); if (a) a.focus(); } }}
          style={{ flex: 1, font: 'inherit', fontSize: 14, lineHeight: 1.5, border: 'none', outline: 'none', background: 'transparent', color: it.done ? K.grey : K.text, textDecoration: it.done ? 'line-through' : 'none', resize: 'none', padding: 0, fieldSizing: 'content', minHeight: 21 }} />
        <button type="button" aria-label="항목 지우기" onClick={() => delItem(n, it)} style={{ border: 'none', background: 'none', color: K.muted, cursor: 'pointer', font: 'inherit', fontSize: 14, padding: '0 4px' }}>×</button>
      </div>);
    return (
      <div data-kp-ed="" style={{ background: kpBg(n.color, dark, K), color: K.text, border: '1px solid ' + K.border, borderRadius: K.rCard, overflow: 'hidden', transition: K.ease }}>
        {n.photos.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: n.photos.length > 1 ? 'repeat(auto-fill, minmax(160px, 1fr))' : '1fr', gap: 2 }}>
          {n.photos.map((p) => <div key={p.id} style={{ position: 'relative' }}>
            {urls[p.path] ? <img src={urls[p.path]} alt="" style={{ display: 'block', width: '100%', maxHeight: n.photos.length > 1 ? 200 : 420, objectFit: 'cover' }} /> : <div style={{ height: 120, background: K.raised }}></div>}
            <button type="button" aria-label="사진 빼기" onClick={() => delPhoto(n, p)} style={Object.assign({}, ib, { position: 'absolute', right: 6, bottom: 6, background: K.surface, color: K.text, border: '1px solid ' + K.border })}><KpIcon d={KP_I.trash} size={16} /></button>
          </div>)}
        </div>}
        <div style={{ padding: '14px 20px 6px' }}>
          <input value={n.title} maxLength={1000} placeholder="제목" onChange={(e) => patch(n, { title: e.target.value })} style={{ width: '100%', font: 'inherit', fontSize: 16, fontWeight: 600, border: 'none', outline: 'none', background: 'transparent', color: K.text, padding: '4px 0 8px' }} />
          {n.is_list ? (
            <div>
              {todo.map(itemRow)}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', margin: '2px 0', borderTop: '1px solid ' + K.border, borderBottom: done.length ? '1px solid ' + K.border : 'none' }}>
                <span style={{ width: 14, textAlign: 'center', color: K.muted }}>＋</span>
                <input data-kp-add="" placeholder="항목 추가" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.value.trim()) { addItem(n, e.currentTarget.value.trim()); e.currentTarget.value = ''; } }}
                  onBlur={(e) => { if (e.currentTarget.value.trim()) { addItem(n, e.currentTarget.value.trim()); e.currentTarget.value = ''; } }}
                  style={{ flex: 1, font: 'inherit', fontSize: 14, border: 'none', outline: 'none', background: 'transparent', color: K.text, padding: 0, height: 24 }} />
              </div>
              {done.length > 0 && <div style={{ fontSize: 12, color: K.muted, padding: '6px 0 2px' }}>완료 {done.length}개</div>}
              {done.map(itemRow)}
            </div>
          ) : (
            <textarea value={n.body} rows={Math.min(20, n.body.split('\n').length + 1)} maxLength={20000} placeholder="메모 작성…" onChange={(e) => patch(n, { body: e.target.value })} autoFocus={n.fresh && !n.title}
              style={{ width: '100%', font: 'inherit', fontSize: 14, lineHeight: 1.6, border: 'none', outline: 'none', background: 'transparent', color: K.text, resize: 'none', padding: 0, fieldSizing: 'content', minHeight: 48, maxHeight: '55vh', overflowY: 'auto' }} />
          )}
          {(labs.length > 0 || who.length > 0) && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 10 }}>
            {labs.map((l) => <span key={l.id} style={tag}>{l.name}</span>)}
            {who.map((p, i) => <span key={i} title={p.name} style={Object.assign({}, av, i ? null : { marginLeft: labs.length ? 8 : 0 })}>{(p.name || '?').slice(0, 1)}</span>)}
          </div>}
          {!n.fresh && n.updated_at && <div style={{ fontSize: 12, color: K.muted, textAlign: 'right', paddingTop: 8 }}>{n.updated_name ? n.updated_name + ' · ' : ''}{kpWhen(n.updated_at)} 수정</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '2px 12px 10px' }}>
          {tools(n)}
          <span style={{ flex: 1 }}></span>
          <button type="button" style={btn(false)} onClick={close}>닫기</button>
        </div>
      </div>
    );
  };

  const Card = (n) => {
    const its = kpItems(n.items), todo = its.filter((x) => !x.done), nDone = its.length - todo.length, labs = labelsOf(n.id), who = people4(n), inTrash = !!n.trashed_at;
    return (
      <div key={n.id} className="kp-card" onClick={() => { if (!inTrash) { flushAll(); setOpenId(n.id); } }}
        style={{ breakInside: 'avoid', margin: '0 0 16px', background: kpBg(n.color, dark, K), border: '1px solid ' + K.border, borderRadius: K.rCard, overflow: 'hidden', cursor: inTrash ? 'default' : 'pointer', transition: K.ease, color: K.text }}>
        {n.photos.length > 0 && <div style={{ position: 'relative' }}>
          {urls[n.photos[0].path] ? <img src={urls[n.photos[0].path]} alt="" style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'cover' }} /> : <div style={{ height: 120, background: K.raised }}></div>}
          {n.photos.length > 1 && <span style={Object.assign({}, tag, { position: 'absolute', right: 8, bottom: 8, background: K.surface })}>+{n.photos.length - 1}</span>}
        </div>}
        <div style={{ padding: '12px 16px 8px' }}>
          {n.title && <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6, wordBreak: 'break-word' }}>{n.title}</div>}
          {n.is_list ? <div>
            {todo.slice(0, 8).map((it) => <div key={it.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13.5, padding: '2px 0', wordBreak: 'break-word' }}>
              <button type="button" aria-label="체크" disabled={inTrash} onClick={(e) => { e.stopPropagation(); toggleItem(n, it); }} style={{ border: 'none', background: 'none', padding: 0, cursor: inTrash ? 'default' : 'pointer', display: 'flex' }}>{box(false)}</button>{it.text}</div>)}
            {(todo.length > 8 || nDone > 0) && <div style={{ fontSize: 12, color: K.muted, padding: '4px 0 0 22px' }}>{[todo.length > 8 ? '항목 ' + (todo.length - 8) + '개 더' : '', nDone ? '완료 ' + nDone + '개' : ''].filter(Boolean).join(' · ')}</div>}
          </div> : n.body && <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 12, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</div>}
          {kpEmpty(n) && <div style={{ fontSize: 13.5, color: K.grey }}>빈 메모</div>}
          {(labs.length > 0 || who.length > 0) && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 10 }}>
            {labs.map((l) => <span key={l.id} style={tag}>{l.name}</span>)}
            {who.map((p, i) => <span key={i} title={p.name} style={Object.assign({}, av, i ? null : { marginLeft: labs.length ? 8 : 0 })}>{(p.name || '?').slice(0, 1)}</span>)}
          </div>}
        </div>
        {inTrash
          ? <div style={{ display: 'flex', gap: 8, padding: '0 12px 12px' }} onClick={(e) => e.stopPropagation()}>
              <button type="button" style={btn(false)} onClick={() => restore(n)}>되돌리기</button>
              <button type="button" style={Object.assign(btn(false), { border: 'none', color: K.neg })} onClick={() => purge(n)}>영영 지우기</button>
            </div>
          : <div className="kp-tools" style={{ display: 'flex', gap: 2, padding: '0 8px 6px', transition: K.ease }}>{tools(n)}</div>}
      </div>
    );
  };

  const counts = (id) => live.filter((n) => links.some((l) => l.note_id === n.id && l.label_id === id)).length;
  return (
    <div data-root="" style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: K.ground, color: K.text }}>
      <style>{'.kp-in:focus{outline:none;border-color:var(--text)!important;box-shadow:0 0 0 1px var(--text)}.kp-card .kp-tools{opacity:0}.kp-card:hover .kp-tools,.kp-card:focus-within .kp-tools{opacity:1}@media (hover:none){.kp-card .kp-tools{opacity:1}}'}</style>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
      <div data-row="" data-mstack="" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div data-mpane="" style={{ flex: 'none', width: 208, padding: '20px 12px', boxSizing: 'border-box', overflowY: 'auto' }}>
          <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.2px', padding: '0 8px 16px' }}>킵</div>
          <button type="button" style={nav(view === 'all')} onClick={() => setView('all')}><KpIcon d={KP_I.note} size={16} /><span style={{ flex: 1 }}>메모</span><span style={{ fontSize: 12, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{live.length || ''}</span></button>
          {labels.length > 0 && <div style={{ fontSize: 12, color: K.muted, padding: '16px 10px 6px' }}>라벨</div>}
          {labels.map((l) => { const c = counts(l.id); return <button key={l.id} type="button" style={nav(view === l.id)} onClick={() => setView(l.id)}><KpIcon d={KP_I.label} size={16} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span><span style={{ fontSize: 12, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{c || ''}</span></button>; })}
          <button type="button" style={Object.assign(nav(false), { marginTop: labels.length ? 0 : 8 })} onClick={() => setEditLabels(true)}><KpIcon d={KP_I.pen} size={16} />라벨 수정</button>
          <button type="button" style={Object.assign(nav(view === 'trash'), { marginTop: 8 })} onClick={() => setView('trash')}><KpIcon d={KP_I.trash} size={16} /><span style={{ flex: 1 }}>휴지통</span><span style={{ fontSize: 12, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{trash.length || ''}</span></button>
        </div>
        <div data-main="" style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '20px 24px 40px' }}>
          {err && <div style={{ display: 'flex', gap: 12, alignItems: 'center', maxWidth: 560, margin: '0 auto 16px', padding: '10px 12px', border: '1px solid ' + K.neg, borderRadius: K.rCtl, color: K.neg, fontSize: 13, background: K.surface }}><span style={{ flex: 1 }}>{err}</span><button type="button" aria-label="닫기" onClick={() => setErr('')} style={{ border: 'none', background: 'none', color: K.neg, cursor: 'pointer', font: 'inherit' }}>×</button></div>}
          {busy && <div style={{ maxWidth: 560, margin: '0 auto 12px', fontSize: 12, color: K.muted }}>{busy}</div>}
          {view !== 'trash' && <div style={{ maxWidth: 560, margin: '0 auto 28px' }}>
            {draftNote ? Editor(draftNote, closeDraft) : (
              <div style={{ display: 'flex', alignItems: 'center', height: 46, padding: '0 8px 0 16px', background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard }}>
                <button type="button" onClick={() => setDraft(kpNew(false))} style={{ flex: 1, height: '100%', border: 'none', background: 'transparent', textAlign: 'left', font: 'inherit', fontSize: 14, color: K.grey, cursor: 'text', padding: 0 }}>메모 작성…</button>
                {tool('새 체크리스트', KP_I.list, () => setDraft(kpNew(true)))}
                {tool('사진 붙이기', KP_I.photo, () => { const d = kpNew(false); setDraft(d); pickPhotos(d); })}
              </div>)}
          </div>}
          {!notes ? <SlLoading /> : !shown.length
            ? <div style={{ textAlign: 'center', fontSize: 13.5, color: K.muted, padding: 40 }}>{view === 'trash' ? '휴지통이 비어 있습니다.' : view === 'all' ? '메모가 없습니다.' : '이 라벨이 붙은 메모가 없습니다.'}</div>
            : <div style={{ columnWidth: 240, columnGap: 16 }}>{shown.map(Card)}</div>}
        </div>
      </div>

      {openNote && <div onMouseDown={(e) => { if (e.target === e.currentTarget) { flushAll(); setOpenId(null); } }} style={{ position: 'fixed', inset: 0, zIndex: 90, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '8vh 16px', boxSizing: 'border-box', background: 'rgba(0,0,0,.32)', overflowY: 'auto' }}>
        <div role="dialog" aria-modal="true" style={{ width: 600, maxWidth: '100%' }}>{Editor(openNote, () => { flushAll(); setOpenId(null); })}</div>
      </div>}

      {pop && popNote && pop.kind === 'color' && <KpPop K={K} at={pop.at} width={212} onClose={() => setPop(null)}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[['', '색 없음']].concat(KP_COLORS.map((c) => [c[0], ''])).map(([k]) => { const on = popNote.color === k; return (
            <button key={k || 'none'} type="button" title={k ? '' : '색 없음'} aria-label={k || '색 없음'} aria-pressed={on} onClick={() => patch(popNote, { color: k }, true)}
              style={{ width: 28, height: 28, padding: 0, borderRadius: K.rCtl, border: '1px solid ' + K.control, background: kpBg(k, dark, K), cursor: 'pointer', outline: on ? '2px solid ' + K.ink : 'none', outlineOffset: 1, position: 'relative' }}>
              {!k && <span style={{ position: 'absolute', left: 4, right: 4, top: 12, height: 1.5, background: K.muted, transform: 'rotate(-45deg)' }}></span>}
            </button>); })}
        </div>
      </KpPop>}
      {pop && popNote && pop.kind === 'label' && <KpPop K={K} at={pop.at} width={232} onClose={() => setPop(null)}>
        <div style={{ maxHeight: 240, overflowY: 'auto' }}>
          {labels.map((l) => { const on = links.some((x) => x.note_id === popNote.id && x.label_id === l.id); return (
            <button key={l.id} type="button" onClick={() => toggleLabel(popNote, l)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', height: 32, padding: '0 8px', border: 'none', borderRadius: K.rCtl, background: 'transparent', color: K.text, font: 'inherit', fontSize: 13, cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ display: 'flex', marginTop: -3 }}>{box(on)}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span></button>); })}
        </div>
        <input className="kp-in" placeholder="새 라벨" maxLength={50} onKeyDown={async (e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { const v = e.currentTarget.value; e.currentTarget.value = ''; await makeLabel(v, popNote); } }} style={Object.assign({}, inp, { marginTop: labels.length ? 6 : 0 })} />
      </KpPop>}

      {shareNote && <KpShare K={K} n={shareNote} me={me} people={people} btn={btn} inp={inp} av={av} busy={!!busy}
        onSave={async (add, drop) => { if (await saveShare(shareNote, add, drop)) setShare(null); }} onClose={() => setShare(null)} />}

      {editLabels && <KpLabels K={K} labels={labels} btn={btn} inp={inp} ib={ib} onAdd={(v) => makeLabel(v)} onRename={renameLabel} onDrop={dropLabel} onClose={() => setEditLabels(false)} />}
    </div>
  );
}

/** 함께 쓰기 창 — 넣고 빼는 것을 모았다가 저장 */
function KpShare({ K, n, me, people, btn, inp, av, busy, onSave, onClose }) {
  const [list, setList] = useState(() => n.members.map((m) => ({ user_id: m.user_id, name: m.name })));
  const [q, setQ] = useState('');
  useEffect(() => { const f = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  const owner = n.owner === me;
  const had = n.members.map((m) => m.user_id), now = list.map((m) => m.user_id);
  const add = now.filter((x) => had.indexOf(x) < 0), drop = had.filter((x) => now.indexOf(x) < 0);
  const hits = q.trim() ? (people || []).filter((p) => p.user_id !== n.owner && now.indexOf(p.user_id) < 0 && clNameHit(p.name, q.trim())).slice(0, 8) : [];
  const put = (p) => { setList((o) => o.concat({ user_id: p.user_id, name: p.name })); setQ(''); };
  const row = { display: 'flex', alignItems: 'center', gap: 10, height: 40, borderTop: '1px solid ' + K.border, fontSize: 13.5 };
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.32)' }}>
      <div role="dialog" aria-modal="true" aria-label="함께 쓰기" style={{ width: 380, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: K.rCard, boxShadow: '0 8px 24px rgba(0,0,0,.08)', padding: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 14 }}>함께 쓰기</div>
        <div style={row}><span style={av}>{(n.owner_name || '?').slice(0, 1)}</span>{n.owner_name}<span style={{ marginLeft: 'auto', fontSize: 12, color: K.muted }}>만든 사람</span></div>
        {list.map((m) => { const can = owner || m.user_id === me || had.indexOf(m.user_id) < 0; return (
          <div key={m.user_id} style={row}><span style={av}>{(m.name || '?').slice(0, 1)}</span>{m.name}
            {can && <button type="button" onClick={() => setList((o) => o.filter((x) => x.user_id !== m.user_id))} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: K.muted, font: 'inherit', fontSize: 12.5, cursor: 'pointer' }}>{m.user_id === me ? '빠지기' : '빼기'}</button>}
          </div>); })}
        <div style={{ position: 'relative', marginTop: 12 }}>
          <input className="kp-in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="직원 이름 찾기" aria-label="직원 이름 찾기" disabled={!people}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits.length) { e.preventDefault(); put(hits[0]); } }} style={inp} />
          {hits.length > 0 && <div style={{ marginTop: 4, border: '1px solid ' + K.border, borderRadius: K.rCard, padding: 4 }}>
            {hits.map((p) => <button key={p.user_id} type="button" onClick={() => put(p)} style={{ display: 'block', width: '100%', height: 32, padding: '0 8px', border: 'none', borderRadius: K.rCtl, background: 'transparent', color: K.text, font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer' }}>{p.name}</button>)}
          </div>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" style={btn(false)} onClick={onClose}>취소</button>
          <button type="button" disabled={busy || (!add.length && !drop.length)} style={Object.assign(btn(true), busy || (!add.length && !drop.length) ? { opacity: 0.6, cursor: 'default' } : null)} onClick={() => onSave(add, drop)}>{busy ? '저장하는 중…' : '저장'}</button>
        </div>
      </div>
    </div>
  );
}

/** 라벨 수정 창 — 만들기 · 이름 바꾸기 · 지우기 */
function KpLabels({ K, labels, btn, inp, ib, onAdd, onRename, onDrop, onClose }) {
  const [v, setV] = useState('');
  useEffect(() => { const f = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.32)' }}>
      <div role="dialog" aria-modal="true" aria-label="라벨 수정" style={{ width: 340, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', background: K.surface, color: K.text, border: '1px solid ' + K.border, borderRadius: K.rCard, boxShadow: '0 8px 24px rgba(0,0,0,.08)', padding: 20 }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 14 }}>라벨 수정</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input className="kp-in" value={v} maxLength={50} placeholder="새 라벨 이름" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && v.trim()) { onAdd(v); setV(''); } }} style={inp} />
          <button type="button" style={btn(false)} disabled={!v.trim()} onClick={() => { onAdd(v); setV(''); }}>만들기</button>
        </div>
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          {labels.map((l) => <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 4, borderTop: '1px solid ' + K.border, padding: '4px 0' }}>
            <input className="kp-in" defaultValue={l.name} maxLength={50} aria-label="라벨 이름" onBlur={(e) => onRename(l, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} style={Object.assign({}, inp, { border: '1px solid transparent', background: 'transparent' })} />
            <button type="button" aria-label="라벨 지우기" title="라벨 지우기" onClick={() => onDrop(l)} style={Object.assign({}, ib, { color: K.neg })}><KpIcon d={KP_I.trash} size={16} /></button>
          </div>)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={btn(true)} onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
