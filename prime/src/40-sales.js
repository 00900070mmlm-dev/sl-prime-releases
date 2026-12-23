// 매출관리 — 홈 앱 (2026-12-16 사장님 — "매출관리 앱 만들어 (김동영,임지선,박시환만 접근가능) 거기서 기간별 매출,미납액등 관리").
// 자료는 ACA2000 납입·미납을 한 시간마다 담아 둔 aca_pay · aca_due(lib/aca-feeds.js). 이 앱은 읽기만 한다.
// 관리자·개발자만(2026-12-22 사장님 — "매출관리는 관리자+개발자만". 예전엔 김동영·임지선·박시환 세 사람): 화면은 01-core.js 의 PERM_GROUPS, 자료는 DB 의 sales_can_view()(supabase/migrations/*_menu_perms_pd_sales.sql).
//
// 세는 법 — 매출 = 그 기간 결제일(payDate)의 납입액 합. 환불은 ACA2000 에 음수 줄로 들어와 저절로 빠진다.
//   장학쿠폰·설명회혜택 같은 결제수단도 ACA2000 납입이라 그대로 들어간다(결제수단별 표에 따로 보인다).
//   미납은 **지금** 안 낸 것이다 — 내면 ACA2000 목록에서 사라져 과거 시점의 미납은 알 수 없다.

const SM_PAY_COLS = 'row_key,s_id,c_id,day,ty:data->>type,item:data->>icName,amt:data->>payAmt,due:data->>dueDate,how:data->>fKubun,card:data->>fType,name:data->>sName,cls:data->>cName,bk:data->>bkClass,book:data->>bName,memo:data->>fMemo,by:data->>uName';
const SM_DUE_COLS = 'row_key,s_id,c_id,day,ty:data->>type,item:data->>icName,amt:data->>dueAmt,name:data->>sName,cls:data->>cName,bk:data->>bkClass,book:data->>bName,memo:data->>icReason';
const SM_TYPE = { C: '수강료', B: '교재비', E: '기타' };
const SM_SUBJECT = { 영: '영어', 수: '수학', 국: '국어', 과: '과학' };
const SM_PAGE = 100;

const smD = (s) => new Date(s + 'T00:00:00Z');
const smStr = (d) => d.toISOString().slice(0, 10);
const smAdd = (s, n) => { const d = smD(s); d.setUTCDate(d.getUTCDate() + n); return smStr(d); };
const smDays = (a, b) => Math.round((smD(b) - smD(a)) / 86400e3);
const smLast = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();   // m = 0~11
/** n 달 뒤의 같은 날 — 그 달에 없는 날이면 말일로. */
function smMonth(s, n) {
  const d = smD(s), y = d.getUTCFullYear(), m = d.getUTCMonth() + n;
  const f = new Date(Date.UTC(y, m, 1));
  return smStr(new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), Math.min(d.getUTCDate(), smLast(f.getUTCFullYear(), f.getUTCMonth())))));
}
const smMonthEnd = (s) => { const d = smD(s); return smStr(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); };

/** 견줄 직전 기간. 1일에 시작하면 달 단위로(12.1~12.16 → 11.1~11.16, 말일까지면 말일까지), 아니면 같은 날수만큼 앞. */
function smPrev(from, to) {
  if (from.slice(8) === '01') {
    const n = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
    const pt = smMonth(to, -n);
    return { from: smMonth(from, -n), to: to === smMonthEnd(to) ? smMonthEnd(pt) : pt };
  }
  const len = smDays(from, to) + 1;
  return { from: smAdd(from, -len), to: smAdd(from, -1) };
}

/** 납입 줄 → 합계. 음수 줄이 환불·취소. */
function smSum(rows) {
  const o = { net: 0, paid: 0, refund: 0, nRefund: 0, n: rows.length, kids: 0 }, s = new Set();
  for (const r of rows) {
    o.net += r.amt;
    if (r.amt < 0) { o.refund += r.amt; o.nRefund++; } else { o.paid += r.amt; s.add(r.s_id); }
  }
  o.kids = s.size;
  return o;
}

/** 그래프 칸 — 빈 날도 0 으로 채운다. unit: day | week(월요일 시작) | month */
function smBuckets(rows, from, to, unit) {
  const key = (d) => (unit === 'month' ? d.slice(0, 7) : unit === 'week' ? smAdd(d, -((smD(d).getUTCDay() + 6) % 7)) : d);
  const m = new Map();
  for (let d = from; d <= to; d = smAdd(d, 1)) { const k = key(d); if (!m.has(k)) m.set(k, { key: k, from: d, to: d, net: 0, n: 0 }); m.get(k).to = d; }
  for (const r of rows) { const b = m.get(key(r.day)); if (b) { b.net += r.amt; b.n++; } }
  return [...m.values()];
}

/** 이름별로 묶어 큰 것부터. */
function smGroup(rows, nameOf) {
  const m = new Map();
  for (const r of rows) { const k = nameOf(r); const o = m.get(k) || { name: k, net: 0, n: 0 }; o.net += r.amt; o.n++; m.set(k, o); }
  return [...m.values()].sort((a, b) => b.net - a.net);
}

/** 미납 줄 → 학생마다 한 묶음. 오래 밀린 학생부터. */
function smDebtors(rows, today) {
  const m = new Map();
  for (const r of rows) {
    const o = m.get(r.s_id) || { s_id: r.s_id, name: r.name, sum: 0, items: [], first: r.day };
    o.sum += r.amt; o.items.push(r); if (r.day && (!o.first || r.day < o.first)) o.first = r.day;
    m.set(r.s_id, o);
  }
  const out = [...m.values()];
  out.forEach((o) => { o.items.sort((a, b) => String(a.day).localeCompare(String(b.day))); o.late = o.first ? smDays(o.first, today) : 0; });
  return out.sort((a, b) => b.late - a.late || b.sum - a.sum);
}

const smCls = (r) => r.cls || r.bk || '';
/** 이음점 | 4층 | 5층 — 대시보드와 같은 dbZone(2026-12-16 사장님 — "원당점은 4층,5층,전체"). ctx = smZoneCtx 의 결과.
 *  반 이름으로 모르는 줄(반 없음 · 휴원목록 · 전반처리)만 학생의 학교·학년으로: 초등·원당중1·2 = 5층, 나머지 4층. */
function smZone(r, ctx) {
  const n = smCls(r);
  if (n && !/휴원목록|전반처리/.test(n)) return dbZone(n, ctx.maj[r.c_id]);
  const k = ctx.kid[r.s_id] || {};
  return /^초/.test(k.grade || '') || (k.school === '원당중' && /^중[12]/.test(k.grade || '')) ? '5층' : '4층';
}
/** 반마다 지금 재원생의 다수 학교(이름에 학교가 없는 중1·2 반용 — 대시보드와 같은 셈) + 학생 */
function smZoneCtx(stu) {
  const cnt = {}, maj = {}, kid = {};
  for (const x of stu) { kid[x.s_id] = x; if (x.state === '재원') for (const id of x.class_ids || []) { const m = (cnt[id] = cnt[id] || {}); m[x.school || ''] = (m[x.school || ''] || 0) + 1; } }
  for (const id of Object.keys(cnt)) maj[id] = Object.keys(cnt[id]).sort((a, b) => cnt[id][b] - cnt[id][a])[0];
  return { maj, kid };
}
// 영어과 옛 반은 '(강)원당고2 T' 처럼 과목 대신 (강) 이 붙는다 — 대시보드의 dbSubject 는 이걸 모른다
const smSubject = (r) => /^\s*\(강\)/.test(smCls(r)) ? '영어' : SM_SUBJECT[dbSubject(smCls(r))] || (smCls(r) ? '기타' : '반 없음');
const smWon = (v) => Math.round(v).toLocaleString('ko-KR') + '원';
/** 그래프 눈금·좁은 칸 — 만 원 단위 */
const smMan = (v) => Math.round(v / 10000).toLocaleString('ko-KR') + '만';
const smMD = (s) => (s ? Number(s.slice(5, 7)) + '.' + Number(s.slice(8, 10)) : '');
const smToday = () => dbYmd(new Date());

async function smAll(table, cols, q) {
  const out = [];
  for (let at = 0; ; at += 1000) {
    const { data, error } = await q(SB.from(table).select(cols)).order('row_key').range(at, at + 999);
    if (error) throw new Error(error.message);
    (data || []).forEach((r) => out.push(Object.assign(r, { amt: Number(r.amt) || 0 })));
    if (!data || data.length < 1000) return out;
  }
}

/** 막대 그래프 — 순매출. 마우스를 올리면 그 칸의 금액. */
function SmBars({ K, data, unit }) {
  const [hover, setHover] = useState(-1);
  const box = useRef(null);
  const [w, setW] = useState(900);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver((es) => setW(Math.max(280, es[0].contentRect.width)));
    ro.observe(box.current); return () => ro.disconnect();
  }, []);
  const H = 220, L = 52, B = 24, TOP = 10;
  const max = Math.max(1, ...data.map((d) => d.net));
  const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw);
  const yMax = Math.ceil(max / step) * step;
  const y = (v) => TOP + (H - TOP - B) * (1 - Math.max(0, v) / yMax);
  const cw = (w - L) / Math.max(1, data.length), bw = Math.min(40, Math.max(2, cw * 0.64));
  const lab = (d) => (unit === 'month' ? Number(d.key.slice(5)) + '월' : smMD(d.from));
  const every = Math.max(1, Math.ceil(44 / cw));
  const ticks = []; for (let v = 0; v <= yMax + 1; v += step) ticks.push(v);
  const h = data[hover];
  return (
    <div ref={box} style={{ position: 'relative' }} onMouseLeave={() => setHover(-1)}>
      <svg width="100%" height={H} style={{ display: 'block' }} role="img" aria-label="기간별 매출 막대 그래프">
        {ticks.map((v) => <g key={v}><line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke={v ? K.rule : K.border} /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill={K.muted}>{v ? smMan(v) : '0'}</text></g>)}
        {data.map((d, i) => (
          <g key={d.key} onMouseEnter={() => setHover(i)}>
            <rect x={L + i * cw} y={0} width={cw} height={H} fill="transparent" />
            {d.net > 0 && <rect x={L + i * cw + (cw - bw) / 2} y={y(d.net)} width={bw} height={H - B - y(d.net)} rx="2" fill={K.hue} opacity={hover < 0 || hover === i ? 1 : 0.4} />}
            {i % every === 0 && <text x={Math.min(w - 16, L + i * cw + cw / 2)} y={H - 6} textAnchor="middle" fontSize="12" fill={K.muted}>{lab(d)}</text>}
          </g>
        ))}
      </svg>
      {h && (
        <div data-nopop="" style={{ position: 'absolute', top: 0, left: Math.min(w - 170, Math.max(L, L + hover * cw + cw / 2 - 80)), width: 160, boxSizing: 'border-box', padding: '8px 10px', background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCtl, fontSize: 12, pointerEvents: 'none' }}>
          <div style={{ color: K.muted }}>{smMD(h.from)}{h.to !== h.from ? ' ~ ' + smMD(h.to) : ''}</div>
          <div style={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{smWon(h.net)}</div>
          <div style={{ color: K.muted }}>{h.n}건</div>
        </div>
      )}
    </div>
  );
}

function SalesApp({ dark }) {
  const K = TT(dark);
  const today = smToday();
  const [tab, setTab] = useState('sales');
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [branch, setBranch] = useState('전체');
  const [floor, setFloor] = useState('');    // 원당점 안에서 — '' | '4층' | '5층'
  const [zctx, setZctx] = useState(null);
  const [unitPick, setUnitPick] = useState('');
  const [pay, setPay] = useState(null);      // { from, to, rows, prev }
  const [due, setDue] = useState(null);
  const [first, setFirst] = useState(null);  // 갖고 있는 가장 이른 결제일
  const [kids, setKids] = useState({});
  const [sync, setSync] = useState(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const acaTick = useAcaTick();
  const [dueKind, setDueKind] = useState('late');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(SM_PAGE);
  const prev = smPrev(from, to);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const ok = await SB.rpc('sales_can_view');
        if (ok.error) throw new Error(ok.error.message);
        if (!ok.data) throw new Error('이 계정은 매출 자료를 볼 수 없습니다.');
        const [f, d, s, stu] = await Promise.all([
          SB.from('aca_pay').select('day').not('day', 'is', null).order('day').limit(1),
          smAll('aca_due', SM_DUE_COLS, (x) => x),
          SB.from('aca_sync').select('started_at,ok,error').order('id', { ascending: false }).limit(1),
          dbAll('aca_student', 's_id,school,grade,state,class_ids'),
        ]);
        if (f.error) throw new Error(f.error.message);
        // 전화번호는 미납 학생 것만 읽는다
        const ids = [...new Set(d.map((r) => r.s_id).filter((x) => x != null))], km = {};
        for (let i = 0; i < ids.length; i += 200) {
          const k = await SB.from('aca_student').select('s_id,grade,school,state,p_hp1,p_hp2,s_hp').in('s_id', ids.slice(i, i + 200));
          (k.data || []).forEach((r) => { km[r.s_id] = r; });
        }
        if (off) return;
        setFirst(f.data && f.data[0] ? f.data[0].day : ''); setDue(d); setKids(km); setZctx(smZoneCtx(stu)); setSync((s.data || [])[0] || null); setErr('');
      } catch (e) { if (!off) setErr(String((e && e.message) || e)); }
    })();
    return () => { off = true; };
  }, [tick, acaTick]);

  useEffect(() => {
    if (first == null) return;
    let off = false;
    (async () => {
      try {
        const rows = await smAll('aca_pay', SM_PAY_COLS, (x) => x.gte('day', from).lte('day', to));
        // 직전 기간은 자료가 그 첫날까지 있을 때만 견준다 — 반쪽 자료와 견주면 늘어난 것처럼 보인다
        const p = first && first <= prev.from ? await smAll('aca_pay', 'row_key,s_id,c_id,day,amt:data->>payAmt,cls:data->>cName,bk:data->>bkClass', (x) => x.gte('day', prev.from).lte('day', prev.to)) : null;
        if (!off) { setPay({ from, to, rows, prev: p }); setErr(''); }
      } catch (e) { if (!off) setErr(String((e && e.message) || e)); }
    })();
    return () => { off = true; };
  }, [from, to, first, tick, acaTick]);
  useEffect(() => { setLimit(SM_PAGE); }, [tab, from, to, branch, floor, q, dueKind]);

  const inBranch = (r) => { if (branch === '전체') return true; const z = smZone(r, zctx); return branch === '이음점' ? z === '이음점' : z !== '이음점' && (!floor || z === floor); };
  const ready = pay && due && zctx && pay.from === from && pay.to === to;
  const rows = ready ? pay.rows.filter(inBranch) : [];
  const sum = smSum(rows);
  const before = ready && pay.prev ? smSum(pay.prev.filter(inBranch)) : null;
  const diff = before && before.net > 0 ? (sum.net - before.net) / before.net * 100 : null;
  const dueB = ready ? due.filter(inBranch) : [];
  const dueLate = dueB.filter((r) => r.day && r.day < today), dueSoon = dueB.filter((r) => !(r.day && r.day < today));
  const total = (a) => a.reduce((x, r) => x + r.amt, 0);
  const days = smDays(from, to) + 1;
  const unit = unitPick || (days <= 45 ? 'day' : days <= 190 ? 'week' : 'month');
  const hit = (r) => !q.trim() || [r.name, smCls(r), r.memo, r.book].some((v) => String(v || '').includes(q.trim()));
  const debtors = smDebtors((dueKind === 'late' ? dueLate : dueKind === 'soon' ? dueSoon : dueB).filter(hit), today);
  const list = rows.filter(hit).sort((a, b) => b.day.localeCompare(a.day) || String(a.name).localeCompare(String(b.name), 'ko'));

  const preset = (k) => {
    const m1 = today.slice(0, 8) + '01';
    if (k === 'last') { const f = smMonth(m1, -1); setFrom(f); setTo(smMonthEnd(f)); return; }
    setFrom(k === 'this' ? m1 : k === '3m' ? smMonth(m1, -2) : today.slice(0, 4) + '-01-01'); setTo(today);
  };
  const card = { background: K.surface, border: '1px solid ' + K.border, borderRadius: K.rCard, padding: 20 };
  const seg = (on) => ({ height: 28, padding: '0 12px', borderRadius: 4, fontSize: 13, fontWeight: on ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit', border: 'none', background: on ? K.surface : 'transparent', color: on ? K.text : K.muted, transition: K.ease, whiteSpace: 'nowrap' });
  const Seg = ({ v, set, opts }) => <span style={{ display: 'inline-flex', background: K.raised, borderRadius: K.rCtl, padding: 2 }}>{opts.map(([k, l]) => <button key={k} type="button" aria-pressed={v === k} onClick={() => set(k)} style={seg(v === k)}>{l}</button>)}</span>;
  const ghost = { font: 'inherit', fontSize: 13, height: 32, padding: '0 12px', borderRadius: K.rCtl, cursor: 'pointer', border: '1px solid ' + K.control, background: 'transparent', color: K.text, transition: K.ease, whiteSpace: 'nowrap' };
  const inp = { font: 'inherit', fontSize: 13.5, height: 32, boxSizing: 'border-box', padding: '0 10px', borderRadius: K.rCtl, border: '1px solid ' + K.control, background: K.surface, color: K.text, colorScheme: dark ? 'dark' : 'light' };
  const th = { textAlign: 'left', fontSize: 12, fontWeight: 400, color: K.muted, height: 36, padding: '0 12px', whiteSpace: 'nowrap' };
  const td = { fontSize: 13.5, padding: '10px 12px', borderTop: '1px solid ' + K.border, verticalAlign: 'top' };
  const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
  const stale = !sync || !sync.ok || /납입|미납/.test(sync.error || '') || Date.now() - new Date(sync.started_at) > 3 * 3600e3;
  const syncText = sync ? new Date(sync.started_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '기록 없음';

  const Stat = ({ label, value, sub, color }) => (
    <div style={card}>
      <div style={{ fontSize: 12, color: K.muted }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, marginTop: 6, color: color || K.text, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{value}</div>
      <div style={{ fontSize: 12, color: K.muted, marginTop: 4, wordBreak: 'keep-all' }}>{sub}</div>
    </div>);
  const Group = ({ title, data, wide }) => { const top = Math.max(1, ...data.map((d) => d.net)); return (
    <div style={wide ? Object.assign({}, card, { gridColumn: '1 / -1' }) : card}>
      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{title}</div>
      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
        {data.map((d) => (
          <div key={d.name} style={{ padding: '8px 0', borderTop: '1px solid ' + K.rule }}>
            <div style={{ display: 'flex', gap: 8, fontSize: 13.5 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.name}>{d.name}</span>
              <span style={{ color: K.muted, fontSize: 12 }}>{d.n}건</span>
              <span style={Object.assign({ minWidth: 104 }, num)}>{smWon(d.net)}</span>
            </div>
            <div style={{ height: 4, marginTop: 6, background: K.raised, borderRadius: 2 }}><div style={{ height: 4, width: Math.max(0, d.net / top * 100) + '%', background: K.grey, borderRadius: 2 }} /></div>
          </div>))}
        {!data.length && <div style={{ fontSize: 13.5, color: K.muted }}>이 기간에는 납입이 없습니다.</div>}
      </div>
    </div>); };
  const more = (n) => (n > limit ? <div style={{ padding: 12, textAlign: 'center', borderTop: '1px solid ' + K.border }}><button type="button" style={ghost} onClick={() => setLimit(limit + SM_PAGE)}>더 보기 ({limit}/{n})</button></div> : null);
  const tableCard = Object.assign({}, card, { padding: 0, overflowX: 'auto' });

  return (
    <div style={{ minHeight: '100vh', background: K.ground, color: K.text }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '16px 24px', borderBottom: '1px solid ' + K.border }}>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.2px', whiteSpace: 'nowrap' }}>매출관리</div>
        <Seg v={tab} set={setTab} opts={[['sales', '매출'], ['due', '미납'], ['list', '납입 내역']]} />
        <span style={{ marginLeft: 'auto', fontSize: 12, color: stale ? K.neg : K.muted, whiteSpace: 'nowrap' }}>{stale ? '갱신 확인 필요 · ' : '아카 갱신 '}{syncText}</span>
        <button type="button" style={ghost} onClick={() => setTick(tick + 1)}>새로고침</button>
      </div>
      <div style={{ padding: '16px 24px 60px', maxWidth: 1280, margin: '0 auto' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <Seg v={branch} set={setBranch} opts={[['전체', '전체'], ['원당점', '원당점'], ['이음점', '이음점']]} />
          {branch === '원당점' && <Seg v={floor} set={setFloor} opts={[['', '전체'], ['4층', '4층'], ['5층', '5층']]} />}
          {tab !== 'due' ? <>
            <input type="date" aria-label="시작일" value={from} max={to} onChange={(e) => e.target.value && e.target.value <= to && setFrom(e.target.value)} style={inp} />
            <span style={{ color: K.muted }}>~</span>
            <input type="date" aria-label="종료일" value={to} min={from} max={today} onChange={(e) => e.target.value && e.target.value >= from && setTo(e.target.value)} style={inp} />
            {[['this', '이번 달'], ['last', '지난달'], ['3m', '3개월'], ['year', '올해']].map(([k, l]) => <button key={k} type="button" style={Object.assign({}, ghost, { padding: '0 8px' })} onClick={() => preset(k)}>{l}</button>)}
          </> : <Seg v={dueKind} set={setDueKind} opts={[['late', '기한 지남'], ['soon', '기한 남음'], ['all', '전체']]} />}
          {tab !== 'sales' && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="학생 · 반 이름 찾기" style={Object.assign({}, inp, { width: 190 })} />}
        </div>

        {err ? <div style={Object.assign({}, card, { borderColor: K.neg, color: K.neg, fontSize: 13.5 })}>불러오지 못했습니다 — {err}</div> : !ready ? <SlLoading /> : <>
          {tab !== 'due' && first && from < first && <div style={{ fontSize: 12, color: K.warn, marginBottom: 12 }}>납입 자료는 {first} 것부터 있습니다. 그 전 금액은 빠져 있습니다.</div>}

          {tab === 'sales' && <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 12 }}>
              <Stat label="매출 (환불 뺀 금액)" value={smWon(sum.net)} sub={diff == null ? '견줄 직전 기간 자료 없음' : <><span style={{ color: diff < 0 ? K.neg : K.pos }}>{diff < 0 ? '▼ ' : '▲ '}{Math.abs(diff).toFixed(1)}%</span> · {smMD(prev.from)}~{smMD(prev.to)} 대비</>} />
              <Stat label="결제" value={smWon(sum.paid)} sub={(sum.n - sum.nRefund) + '건 · 학생 ' + sum.kids + '명'} />
              <Stat label="환불 · 취소" value={smWon(sum.refund)} sub={sum.nRefund + '건'} />
              <Stat label="미납 · 기한 지남 (오늘 기준)" value={smWon(total(dueLate))} color={dueLate.length ? K.neg : K.text} sub={'학생 ' + new Set(dueLate.map((r) => r.s_id)).size + '명 · 기한 남은 것 ' + smWon(total(dueSoon))} />
            </div>
            <div style={Object.assign({}, card, { marginBottom: 12 })}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontSize: 16, fontWeight: 600, flex: 1 }}>기간별 매출</span>
                <Seg v={unit} set={setUnitPick} opts={[['day', '일'], ['week', '주'], ['month', '월']]} />
              </div>
              <SmBars K={K} data={smBuckets(rows, from, to, unit)} unit={unit} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
              <Group title="과목별" data={smGroup(rows, smSubject)} />
              <Group title="항목별" data={smGroup(rows, (r) => SM_TYPE[r.ty] || '기타')} />
              <Group title="결제수단별" data={smGroup(rows, (r) => r.how || '모름')} />
              <Group wide title="반별" data={smGroup(rows, (r) => smCls(r) || '반 없음')} />
            </div>
          </>}

          {tab === 'due' && <>
            <div style={{ fontSize: 13.5, marginBottom: 12 }}><b style={{ fontWeight: 600 }}>{smWon(debtors.reduce((a, d) => a + d.sum, 0))}</b> <span style={{ color: K.muted }}>· 학생 {debtors.length}명</span></div>
            <div style={tableCard}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 780 }}>
                <thead><tr><th style={th}>학생</th><th style={th}>학부모 연락처</th><th style={th}>미납 내역</th><th style={th}>납입기한</th><th style={Object.assign({}, th, num)}>금액</th><th style={Object.assign({}, th, num)}>합계</th></tr></thead>
                <tbody>{debtors.slice(0, limit).map((d) => { const k = kids[d.s_id] || {}; return (
                  <tr key={d.s_id}>
                    <td style={td}><div style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{d.name}</div><div style={{ fontSize: 12, color: K.muted, whiteSpace: 'nowrap' }}>{[k.school, k.grade, k.state && k.state !== '재원' ? k.state : ''].filter(Boolean).join(' · ') || '재원 명단에 없음'}</div></td>
                    <td style={Object.assign({}, td, { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' })}>{k.p_hp1 || k.p_hp2 || '—'}</td>
                    <td style={td}>{d.items.map((r) => <div key={r.row_key} style={{ lineHeight: '22px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 300 }} title={[smCls(r), r.book, r.memo].filter(Boolean).join(' · ')}>{[smCls(r), SM_TYPE[r.ty] || r.item, r.memo].filter(Boolean).join(' · ')}</div>)}</td>
                    <td style={Object.assign({}, td, { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' })}>{d.items.map((r) => { const n = r.day ? smDays(r.day, today) : 0; return <div key={r.row_key} style={{ lineHeight: '22px' }}>{r.day || '—'} <span style={{ fontSize: 12, color: n > 0 ? K.neg : K.muted }}>{n > 0 ? n + '일 지남' : n === 0 ? '오늘까지' : -n + '일 남음'}</span></div>; })}</td>
                    <td style={Object.assign({}, td, num)}>{d.items.map((r) => <div key={r.row_key} style={{ lineHeight: '22px' }}>{smWon(r.amt)}</div>)}</td>
                    <td style={Object.assign({}, td, num, { fontWeight: 600 })}>{smWon(d.sum)}</td>
                  </tr>); })}</tbody>
              </table>
              {!debtors.length && <div style={{ padding: 20, fontSize: 13.5, color: K.muted, borderTop: '1px solid ' + K.border }}>{q ? '찾는 이름이 없습니다.' : '미납이 없습니다.'}</div>}
              {more(debtors.length)}
            </div>
          </>}

          {tab === 'list' && <>
            <div style={{ fontSize: 13.5, marginBottom: 12 }}><b style={{ fontWeight: 600 }}>{smWon(total(list))}</b> <span style={{ color: K.muted }}>· {list.length}건</span></div>
            <div style={tableCard}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 780 }}>
                <thead><tr><th style={th}>결제일</th><th style={th}>학생</th><th style={th}>반</th><th style={th}>항목</th><th style={th}>결제수단</th><th style={th}>메모</th><th style={Object.assign({}, th, num)}>금액</th></tr></thead>
                <tbody>{list.slice(0, limit).map((r) => (
                  <tr key={r.row_key}>
                    <td style={Object.assign({}, td, { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' })}>{r.day}</td>
                    <td style={Object.assign({}, td, { whiteSpace: 'nowrap' })}>{r.name}</td>
                    <td style={td}>{smCls(r) || '—'}</td>
                    <td style={td}>{SM_TYPE[r.ty] || r.item}{r.ty === 'B' && r.book ? ' · ' + r.book : ''}</td>
                    <td style={Object.assign({}, td, { whiteSpace: 'nowrap' })}>{r.card || r.how || '—'}</td>
                    <td style={Object.assign({}, td, { color: K.muted })}>{r.memo || ''}</td>
                    <td style={Object.assign({}, td, num, { color: r.amt < 0 ? K.neg : K.text })}>{r.amt < 0 ? '환불 ' : ''}{smWon(r.amt)}</td>
                  </tr>))}</tbody>
              </table>
              {!list.length && <div style={{ padding: 20, fontSize: 13.5, color: K.muted, borderTop: '1px solid ' + K.border }}>{q ? '찾는 이름이 없습니다.' : '이 기간에는 납입이 없습니다.'}</div>}
              {more(list.length)}
            </div>
          </>}
        </>}
      </div>
    </div>
  );
}
