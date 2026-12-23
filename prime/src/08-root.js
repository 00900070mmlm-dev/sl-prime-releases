// Root/Shell — 로그인·데이터로딩·화면전환 게이팅 + 마운트
// index.html 에서 분리(2026-07-29). 로드 순서는 index.html 의 script 태그 순서가 결정한다.
function Root() {
  const [session, setSession] = useState(undefined); // undefined=확인중, null=로그아웃, obj=로그인
  const [dataState, setDataState] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [dataErr, setDataErr] = useState('');
  useEffect(() => {
    // 세션이 있으면: 로그인 시각을 (없을 때만) 기록하고, 12시간 지났으면 signOut.
    // 반환: 'expired'면 만료 처리됨, 아니면 세션(또는 null).
    const enforce = (s) => {
      if (!s) return null;
      let at = 0; try { at = Number(sessionStorage.getItem('sl-login-at')) || 0; } catch (e) {}
      if (!at) { at = Date.now(); try { sessionStorage.setItem('sl-login-at', String(at)); } catch (e) {} } // 최초 1회만 기록(복원 때 리셋 방지)
      if (Date.now() - at > SESSION_MAX_MS) { SB.auth.signOut(); return 'expired'; }
      return s;
    };
    SB.auth.getSession().then(({ data }) => {
      const r = enforce(data.session || null);
      if (r !== 'expired') setSession(r);
    }).catch(() => setSession(null));
    const { data: sub } = SB.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') { try { sessionStorage.removeItem('sl-login-at'); sessionStorage.removeItem('sl-ui-fallback'); } catch (e) {} location.reload(); return; }   // 로그아웃 → 새로고침: 로그인 화면은 구UI 것(index.html 갈림)
      const r = enforce(s || null);
      if (r !== 'expired') setSession(r);
    });
    // 1분마다 12시간 경과 확인 → 자동 로그아웃
    const timer = setInterval(() => {
      let at = 0; try { at = Number(sessionStorage.getItem('sl-login-at')) || 0; } catch (e) {}
      if (at && Date.now() - at > SESSION_MAX_MS) SB.auth.signOut();
    }, 60 * 1000);
    return () => { try { sub.subscription.unsubscribe(); } catch (e) {} clearInterval(timer); };
  }, []);

  // 지금 어느 화면인지 ui-update.js 에 알린다 — 받은 새 화면을 로그인·홈에서만 바로 적용하려고.
  useEffect(() => { if (!session && window.__slUiSetView) window.__slUiSetView(session === null ? 'login' : 'boot'); }, [session]);
  const loadData = () => {
    setDataState('loading'); setDataErr('');
    loadContent().then(() => setDataState('ready')).catch((e) => { setDataErr(String((e && e.message) || e)); setDataState('error'); });
  };
  useEffect(() => {
    if (session && dataState === 'idle') loadData();
    if (!session && dataState !== 'idle') setDataState('idle');
  }, [session]);

  // 다크 모드인 사람은 로딩 화면도 어둡게(2026-11-18 사장님). 로그인돼 있으면 계정 설정, 아니면 loader.js 가 읽어 둔 값.
  const bootDark = session && session.user ? !!(session.user.user_metadata || {}).dark : !!window.SL_BOOT_DARK;
  const splash = (msg, sub) => (
    <div className={bootDark ? 'dark' : ''} style={{ height: '100vh', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', justifyContent: 'center', background: bootDark ? '#121212' : '#f5f5f7', color: bootDark ? '#8a8a8a' : '#8a8a8e', fontSize: '15px', fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, sans-serif" }}>
      {/* 기다리는 화면(sub 없음)에만 로고 애니메이션 — loader.js 가 만든 것을 그대로 쓴다. 오류 화면에는 안 넣는다 */}
      {!sub && window.SL_LOADER_HTML && <div dangerouslySetInnerHTML={{ __html: window.SL_LOADER_HTML }} />}
      <div>{msg}</div>
      {sub}
    </div>
  );

  if (session === undefined) return splash('불러오는 중…');
  if (!session) return <LoginScreen />;
  if (dataState === 'error') return splash('데이터를 불러오지 못했습니다.',
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
      <div style={{ fontSize: '12.5px', color: '#e03131', maxWidth: '440px', textAlign: 'center' }}>{dataErr}</div>
      <button onClick={loadData} className="login-btn" style={{ width: '160px' }}><span>다시 시도</span></button>
    </div>);
  if (dataState !== 'ready') return splash('데이터 불러오는 중…');

  const m = (session.user && session.user.user_metadata) || {};
  const user = {
    name: m.name || EMAIL_TO_NAME[session.user.email] || session.user.email,
    email: session.user.email || '',
    role: m.role || '',
    // 값이 없으면 PERM_GROUPS 의 기본값(강사)이 적용된다 — 예전엔 'all'(전체 권한)이 기본이라
    // 메타데이터가 빠진 계정에 교재 제작까지 열렸다.
    perms: permOfMeta(m),   // 강사 + 과목 수학이면 '수학강사'(01-core.js — DB 의 perms 는 '강사' 그대로)
    dark: !!m.dark, // 계정별 다크모드 설정
  };
  // 신UI 는 사용자 관리의 "화면"이 신UI 인 사람만(사장님 2026-11-13 — 개발자도 예외 없음). 그 밖의 사람이 여기 오면 새로고침해
  // index.html 맨 앞의 갈림 스크립트가 구UI(app/legacy/)를 띄우게 한다. 구UI 를 못 읽은 경우에도 신UI 를 열지 않고 멈춘다.
  if (m.ui !== 'new') {
    let uiFallback = false; try { uiFallback = sessionStorage.getItem('sl-ui-fallback') === '1'; } catch (e) {}
    if (!uiFallback) { location.reload(); return splash('여는 중…'); }
    return splash('화면을 불러오지 못했습니다. 앱을 다시 시작해 주세요.', <button onClick={() => { try { sessionStorage.removeItem('sl-ui-fallback'); } catch (e) {} SB.auth.signOut(); }} className="login-btn" style={{ width: '120px' }}><span>로그아웃</span></button>);
  }
  return <Shell user={user} onLogout={() => SB.auth.signOut()} />;
}

// 로그인 후 셸: 홈(대시보드) ↔ 지문 스튜디오 ↔ 모의고사 를 한 앱 안에서 전환
function Shell({ user: realUser, onLogout }) {
  const [view, setViewRaw] = useState('home');
  // 권한 미리보기(개발자 전용, 설정 → 권한 미리보기) — 이 화면에서만 다른 그룹/사람처럼 보인다. 계정은 그대로.
  // 아래의 user 는 미리보기가 켜지면 그 그룹·이름으로 바뀐 '보이는 사용자'다. 진짜 계정은 realUser.
  const [viewAs, setViewAsRaw] = useState(null);   // null | { perms, name }
  const isDev = permGroupKey(realUser.perms) === '개발자';
  const user = isDev && viewAs ? Object.assign({}, realUser, { perms: viewAs.perms, name: viewAs.name || realUser.name, role: '' }) : realUser;
  const setViewAs = (v) => { setAsked(null); setViewAsRaw(v); setWtInit(null); setGoInit(null); setViewRaw('home'); };
  const asKey = user.perms + '|' + user.name;      // 바뀌면 앱들을 새로 띄운다(안에 들고 있는 권한·이름이 남지 않게)
  const [finding, setFinding] = useState(false);   // 만능 검색창(48-command.js)
  const [asked, setAsked] = useState(null);     // 검색창에서 LUCY 에게 넘긴 말 { k, text }
  const canFind = permAllows(user.perms, 'search', user.name), canLucy = permGroupKey(user.perms) !== '제작자';
  const [wtInit, setWtInit] = useState(null);   // 홈 반 줄 → 주간테스트 관리 그 반·그 시험으로 바로
  const [goInit, setGoInit] = useState(null);   // LUCY 의 바로가기 → 그 화면의 그 항목으로(k 가 바뀌면 화면을 새로 띄운다)
  const setView = (v) => { setWtInit(null); setGoInit(null); setViewRaw(v); };
  const openWtClass = (x) => { setGoInit(null); setWtInit(Object.assign({ k: Date.now() }, x)); setViewRaw('wtadmin'); }; // 'home' | 'studio' | 'mock' | 'booking' | 'roster' | 'wtadmin' | 'dashboard' | 'report' | 'attend' | 'diary'
  const goTo = (t) => { if (t.view === 'wtadmin') { openWtClass(t); return; } setWtInit(null); setGoInit(Object.assign({ k: Date.now() }, t)); setViewRaw(t.view); };
  const at = goInit && goInit.view === view ? goInit : null, atKey = at ? at.k : view;
  // 다크모드는 계정별(user_metadata.dark)로 저장 → 어느 PC든 로그인한 사람 설정을 따름. 앱 전체 공통으로 아래에 전달.
  const [dark, setDarkState] = useState(!!realUser.dark);
  const setDark = (d) => {
    setDarkState(!!d);
    try { localStorage.setItem('sl-dark', d ? '1' : '0'); } catch (e) {} // 로그인 화면 테마용 캐시
    SB.auth.updateUser({ data: { dark: !!d } }).catch(function () {}); // 계정에 저장(전 기기 동기화)
  };
  useEffect(() => { if (window.__slUiSetView) window.__slUiSetView(view); }, [view]);   // ui-update.js — 홈으로 돌아온 순간 새 화면 적용
  let content = null;
  if (view === 'studio' && permAllowsStudio(user.perms, user.name)) {
    content = <App key="studio" perms={user.perms} dark={dark} onLogout={onLogout} onHome={() => setView('home')} />;
  }
  // 교재 제작·삽화 — 수업자료와 같은 화면을 그 모드 하나로 띄운 따로 선 앱(2026-11-18 사장님). key 가 달라 고른 지문·옵션이 서로 섞이지 않는다.
  else if (view === 'textbook' && permAllows(user.perms, 'textbook', user.name)) {
    content = <App key="textbook" solo="textbook" perms={user.perms} name={user.name} dark={dark} onLogout={onLogout} onHome={() => setView('home')} />;
  }
  else if (view === 'textbooks' && permAllows(user.perms, 'textbooks', user.name)) {
    content = <TextbookLive dark={dark} userName={user.name} />;
  }
  else if (view === 'illust' && permAllows(user.perms, 'illust', user.name)) {
    content = <App key="illust" solo="illust" perms={user.perms} name={user.name} dark={dark} onLogout={onLogout} onHome={() => setView('home')} />;
  }
  else if (view === 'mock' && permAllows(user.perms, 'mock', user.name)) {
    content = <MockExamApp dark={dark} onHome={() => setView('home')} />;
  }
  else if (view === 'roster' && permAllows(user.perms, 'roster', user.name)) {
    content = <RosterApp key={atKey} init={at} dark={dark} onHome={() => setView('home')} />;
  }
  else if (view === 'booking' && permAllows(user.perms, 'booking', user.name)) {
    content = <ConsultApp key={at ? at.k : 'consult'} goTo={at} init={at ? 'links' : 'schedule'} dark={dark} perms={user.perms} userName={user.name} onHome={() => setView('home')} />;
  }
  else if (view === 'wtadmin' && permAllows(user.perms, 'weeklyadmin', user.name)) {
    content = <WeeklyAdminApp key={wtInit ? wtInit.k : 'wt'} init={wtInit} dark={dark} userName={user.name} perms={user.perms} onHome={() => setView('home')} />;
  }
  else if (view === 'dashboard' && permAllows(user.perms, 'dashboard', user.name)) {
    content = <DashboardApp dark={dark} onHome={() => setView('home')} />;
  }
  else if (view === 'counsel' && permAllows(user.perms, 'counsel', user.name)) {
    content = <ConsultApp key={at ? at.k : 'consult'} goTo={at} init="records" dark={dark} perms={user.perms} userName={user.name} onHome={() => setView('home')} />;
  }
  else if (view === 'grades' && permAllows(user.perms, 'grades', user.name)) {
    content = <GradesApp dark={dark} perms={user.perms} userName={user.name} />;
  }
  else if (view === 'circular' && permAllows(user.perms, 'circular', user.name)) {
    content = <CircularApp key={atKey} init={at} dark={dark} perms={user.perms} />;
  }
  else if (view === 'sales' && permAllows(user.perms, 'sales', user.name)) {
    content = <SalesApp dark={dark} />;
  }
  else if (view === 'examanalysis' && permAllows(user.perms, 'examanalysis', user.name)) {
    content = <ExamAnalysisApp dark={dark} />;
  }
  else if (view === 'users' && permAllows(user.perms, 'users', user.name)) {
    content = <UsersApp dark={dark} myName={user.name} />;
  }
  else if (view === 'entry' && permAllows(user.perms, 'entry', user.name)) {
    content = <EntryApp dark={dark} userName={user.name} perms={user.perms} />;
  }
  else if (view === 'exammaker' && permAllows(user.perms, 'exammaker', user.name)) {
    content = <ExamMakerApp dark={dark} userName={user.name} />;
  }
  else if (view === 'report' && permAllows(user.perms, 'report', user.name)) {
    content = <ReportApp dark={dark} userName={user.name} perms={user.perms} onHome={() => setView('home')} />;
  }
  else if (view === 'schoolreport' && permAllows(user.perms, 'schoolreport', user.name)) {
    content = <SchoolReportApp dark={dark} userName={user.name} perms={user.perms} />;
  }
  else if (view === 'attend' && permAllows(user.perms, 'attend', user.name)) {
    content = <AttendApp key={atKey} init={at} dark={dark} userName={user.name} perms={user.perms} onHome={() => setView('home')} />;
  }
  else if (view === 'diary' && permAllows(user.perms, 'diary', user.name)) {
    content = <DiaryApp dark={dark} perms={user.perms} userName={user.name} onHome={() => setView('home')} />;
  }
  else if (view === 'wordgrade' && permAllows(user.perms, 'wordgrade', user.name)) {
    content = <WordGradeApp dark={dark} userName={user.name} />;
  }
  else if (view === 'clinic' && permAllows(user.perms, 'clinic', user.name)) {
    content = <ClinicApp dark={dark} userName={user.name} perms={user.perms} />;
  }
  else if (view === 'classroom' && permAllows(user.perms, 'classroom', user.name)) {
    content = <ClassroomApp dark={dark} userName={user.name} />;
  }
  else if (view === 'homework' && permAllows(user.perms, 'homework', user.name)) {
    content = <HomeworkApp dark={dark} userName={user.name} />;
  }
  else if (view === 'keep' && permAllows(user.perms, 'keep', user.name)) {
    content = <KeepApp key={atKey} init={at} dark={dark} userName={user.name} />;
  }
  else if (view === 'notice' && permAllows(user.perms, 'notice', user.name)) {
    content = <NoticeApp dark={dark} userName={user.name} />;
  }
  else if (view === 'thumb' && permAllows(user.perms, 'thumb', user.name)) {
    content = <ThumbApp dark={dark} userName={user.name} />;
  }
  else if (view === 'decks' && permAllows(user.perms, 'decks', user.name)) {
    content = <DecksApp dark={dark} />;
  }
  else if (view === 'cg' && permAllows(user.perms, 'cg', user.name)) {
    content = <CgApp dark={dark} userName={user.name} />;
  }
  else content = <Home userName={user.name} roleLabel={user.role} perms={user.perms} dark={dark} setDark={setDark} onOpenStudio={() => setView('studio')} onOpenMock={() => setView('mock')} onOpenBooking={() => setView('booking')} onOpenRoster={() => setView('roster')} onOpenWtAdmin={() => setView('wtadmin')} onOpenWtClass={openWtClass} onOpenDashboard={() => setView('dashboard')} onOpenReport={() => setView('report')} onOpenAttend={() => setView('attend')} onOpenDiary={() => setView('diary')} onLogout={onLogout} onSearch={canFind ? setFinding : null} />;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const known = ['studio', 'textbooks', 'textbook', 'illust', 'mock', 'roster', 'booking', 'wtadmin', 'dashboard', 'report', 'schoolreport', 'attend', 'diary', 'wordgrade', 'clinic', 'classroom', 'homework', 'notice', 'keep', 'thumb', 'cg', 'decks', 'circular', 'counsel', 'grades', 'sales', 'examanalysis', 'users', 'entry', 'exammaker'];
  const railView = content && content.type === Home ? 'home' : (known.indexOf(view) >= 0 ? view : 'home');
  // taste 디자인 셸: 왼쪽 56px 아이콘 레일 + 본문. 앱들은 그대로 두고 레일로 오간다(각 앱의 '‹ 홈' 버튼은 2026-11-13 없앴다 — 레일의 홈으로 간다).
  return (
    <div className={'tt' + (dark ? ' dark' : '')}>
      <div className="tt-app">
        <TasteRail view={railView} setView={setView} perms={user.perms} userName={user.name} onSettings={() => setSettingsOpen(true)} onSearch={canFind ? () => setFinding(true) : null} />
        <div className="tt-main" key={asKey}>{content}</div>
      </div>
      {settingsOpen && <SettingsWindow dark={dark} setDark={setDark} perms={realUser.perms} myEmail={realUser.email} viewAs={viewAs} setViewAs={setViewAs} onClose={() => setSettingsOpen(false)} />}
      {canFind && <CommandSearch key={'find' + asKey} dark={dark} perms={user.perms} userName={user.name} open={finding} setOpen={setFinding} goTo={goTo} setView={setView} onSettings={() => setSettingsOpen(true)} onAsk={canLucy ? (text) => setAsked({ k: Date.now(), text }) : null} />}
      {canLucy && <AiAssistant asked={asked} key={asKey} userName={user.name} perms={user.perms} onGo={goTo} />}   {/* LUCY — 제작자는 못 쓴다 (2026-11-13 사장님) */}
      {isDev && viewAs && (
        <div className="tt-viewas" data-noprint="">
          <span>미리보기 · <b>{permLabel(viewAs.perms)}</b>{viewAs.name ? ' · ' + viewAs.name : ''}</span>
          <button onClick={() => setViewAs(null)}>끝내기</button>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<Root />);
