// 뚱뚱배 화면 틀 (2026-12-01) — app.js와 화면 파일(tourney_admin.js / tourney_view.js / tourney_live.js) 사이를 잇는 곳
// 데이터(대회 목록·진행 상태·자리 비움)를 읽고, 화면 이름 → 그리는 함수, 'tl-…' 동작 → 처리 함수를 등록받아 부름
// 화면 파일은 TApp.view / TApp.act / TApp.input 으로만 붙고, app.js 안쪽 변수는 TApp.ctx(app.js가 넘겨줌)로만 씀
var TApp = (function () {
  'use strict';
  var LABEL = '뚱뚱배';
  var VKEY = 'ddw-tview';
  var st = {
    list: null,      // 공개된 대회(돼장은 초안 포함 못 봄 — 초안은 관리 화면이 따로 들고 있음)
    tid: null,       // 보고 있는 대회 id
    live: {},        // match_id → t_live 줄 (예약 줄은 빼고)
    res: {},         // match_id → 코트: 도우미가 '그 코트 다음 경기'로 예약한 경기(12/2, t_live status 'reserved')
    away: {},        // player_id → { status, until(ms) } (대회 날 자리 비움)
    loading: false, err: '', at: 0,
    watch: null, poll: null,
    view: null,      // 'home' | 'bracket' | 'standings' | 'progress' | 'score' | 'ref' | 'admin'
    ref: null,       // 심판 점수판으로 연 경기 id
    busy: {},        // 진행 중인 서버 요청(경기 id → true): 같은 버튼 두 번 눌림 막기
    failAt: 0, ticks: 0,       // 대회 목록 읽기 실패 시각: 30초 동안 다시 안 읽음(그릴 때마다 다시 읽는 고리 막기)
    liveAt: {},      // 경기 id → 내 요청 결과를 받은 시각(늦게 도착한 다시 읽기가 덮지 않게)
    back: null,      // 점수판을 닫으면 돌아갈 화면
    pred: null,      // 12/16 우승 예측판(t_pred_board): { closed, n, counts{조:{팀:수}}, list(닫힌 뒤 [{p, picks}]) }. 못 읽으면 null
    predMine: null,  // 내 예측 { 조 id: 팀 id } (회원 로그인일 때만)
  };
  var views = {}, acts = {}, inputs = [], ctx = null;

  // ---- 등록 ----
  function init(c) { ctx = c; try { st.view = c.ls.get(VKEY) || null; } catch (e) { } }
  function view(name, fn) { views[name] = fn; }
  function act(name, fn) { if (!/^tl?-/.test(name)) throw new Error('뚱뚱배 동작 이름은 t- 로 시작: ' + name); acts[name] = fn; }
  function input(fn) { inputs.push(fn); }

  // ---- 데이터 ----
  function canLoad() { return !st.list && !st.loading && (!st.failAt || Date.now() - st.failAt > 30000); }
  function cur() { return (st.list || []).filter(function (t) { return t.id === st.tid; })[0] || null; }
  function liveMap(rows) {
    var m = {};
    (rows || []).forEach(function (r) {
      if (r.status === 'reserved') return;
      m[r.match_id] = { status: r.status, court: r.court, played_court: r.played_court == null ? null : r.played_court, score_a: r.score_a, score_b: r.score_b, referee: r.referee || null, version: r.version,
        started_at: r.started_at ? Date.parse(r.started_at) : null, finished_at: r.finished_at ? Date.parse(r.finished_at) : null };
    });
    return m;
  }
  function resMap(rows) {
    var m = {};
    (rows || []).forEach(function (r) { if (r.status === 'reserved') m[r.match_id] = r.court; });
    return m;
  }
  function awayMap(rows) {
    var m = {};
    (rows || []).forEach(function (r) { m[r.player_id] = { status: r.status, until: r.until ? Date.parse(r.until) : null }; });
    return m;
  }
  // 오늘 기준으로 보여 줄 대회: 오늘 이후 가장 가까운 것, 없으면 가장 최근 것
  function pick(list, today) {
    var up = list.filter(function (t) { return t.date >= today; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return up[0] || list.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; })[0] || null;
  }
  function load() {
    if (!ctx) return Promise.resolve();
    var R = ctx.remote();
    st.loading = true; st.err = '';
    return R.tournaments().then(function (list) {
      st.list = list || [];
      if (!cur()) { var p = pick(st.list, ctx.today()); st.tid = p ? p.id : null; }
      var t = cur();
      if (!t) return null;
      watch(t.id);
      var mt = ctx.member && ctx.member(), mtok = mt && mt.ok && mt.token, on = predOn();
      return Promise.all([R.tLive(t.id), R.availability(t.date).catch(function () { return []; }), on ? predBoard(t.id) : null,
        on && mtok && R.tPredMine ? R.tPredMine(mtok, t.id).catch(function () { return null; }) : null]).then(function (x) {
        st.live = liveMap(x[0]); st.res = resMap(x[0]); st.away = awayMap(x[1]); st.pred = x[2]; st.predMine = x[3] || null;
      });
    }).then(function () { st.loading = false; st.failAt = 0; st.at = Date.now(); ctx.render(); }, function (e) {
      st.loading = false; st.failAt = Date.now(); st.err = '대회 정보를 불러오지 못했어요.'; if (window.console) console.error(e); ctx.render();
    });
  }
  function refreshLive() {
    var t = cur(); if (!t || !ctx) return Promise.resolve();
    var R = ctx.remote(), t0 = Date.now();
    return Promise.all([R.tLive(t.id), R.availability(t.date).catch(function () { return null; })]).then(function (x) {
      st.live = mergeLive(st.live, liveMap(x[0]), st.liveAt, t0); st.res = mergeRes(st.res, resMap(x[0]), st.liveAt, t0); if (x[1]) st.away = awayMap(x[1]); st.at = Date.now(); ctx.render();
      // 경기가 바뀔 때 예측판도 한 번 다시 읽음(12/16 16:20부터 마감은 대회 날 17:30 — 서버 t_pred_deadline)
      if (st.pred && !st.pred.closed && Object.keys(st.live).some(function (k) { var L = st.live[k]; return L && (L.status === 'playing' || L.status === 'done'); }))
        predBoard(t.id).then(function (b) { if (b) { st.pred = b; ctx.render(); } });
    }, function () { });
  }
  // ---- 우승 예측 (12/16 돼장 "그 조 우승 침": 조마다 한 팀, 한 사람 한 번 — 다시 내면 바뀜, 첫 경기 시작에 마감) ----
  function predBoard(tid) {
    var R = ctx.remote();
    return R.tPredBoard ? R.tPredBoard(tid).then(function (b) { return b || null; }, function () { return null; }) : Promise.resolve(null);
  }
  // 로그인 상태가 바뀌면(새로 로그인 · 기억한 로그인 확인이 늦게 끝남 · 로그아웃) 내 예측만 다시 읽기 (12/16)
  function predMineLoad() {
    var t = cur(); if (!t || !ctx) return Promise.resolve();
    var mt = ctx.member && ctx.member(), R = ctx.remote();
    if (!predOn() || !mt || !mt.ok || !mt.token || !R.tPredMine) { st.predMine = null; return Promise.resolve(); }
    return R.tPredMine(mt.token, t.id).then(function (m) { st.predMine = m || null; ctx.render(); }, function () { });
  }
  function predSubmit(picks) {
    var t = cur(); if (!t || !ctx) return Promise.reject({ code: 'no_tournament' });
    var mt = ctx.member(); if (!mt || !mt.ok || !mt.token) { ctx.toast('예측은 로그인한 회원만 낼 수 있어요.'); return Promise.reject({ code: 'unauthorized' }); }
    if (st.busy.pred) return Promise.reject({ code: 'busy' });
    st.busy.pred = true; ctx.render();
    return ctx.remote().tPredSubmit(mt.token, t.id, picks).then(function () {
      delete st.busy.pred; st.predMine = picks; ctx.toast('예측을 냈어요. ' + predDeadline(cur()) + '까지 바꿀 수 있어요.');
      return predBoard(t.id).then(function (b) { if (b) st.pred = b; ctx.render(); });
    }, function (e) {
      delete st.busy.pred; ctx.toast(PERR[e && e.code] || errText(e)); ctx.render();
      if (e && e.code === 'closed') predBoard(t.id).then(function (b) { if (b) { st.pred = b; ctx.render(); } });
      throw e;
    });
  }
  var PERR = { taken: '같은 조합을 다른 사람이 먼저 냈어요. 한 팀 이상 바꿔 주세요.', closed: '첫 경기가 시작돼서 예측이 마감됐어요.', bad_picks: '조마다 한 팀씩 골라 주세요.', not_open: '아직 공개 전인 대회예요.',
    unauthorized: '로그인이 풀렸어요. 내 정보에서 다시 로그인해 주세요.', bad_player: '활동 중인 회원만 예측할 수 있어요.' };
  // 다시 읽은 판(fresh)과 지금 판(local) 합치기: 다시 읽기가 출발한 뒤(t0 이후) 내가 받은 줄은 version이 더 크면 남기고,
  // 그 밖엔 서버 판을 따름(서버에 없는 줄 = 코트에서 뺀 경기)
  function mergeLive(local, fresh, at, t0) {
    var out = {};
    Object.keys(fresh).forEach(function (k) { var L = local[k]; out[k] = L && (at[k] || 0) >= t0 && (L.version || 0) > (fresh[k].version || 0) ? L : fresh[k]; });
    Object.keys(local).forEach(function (k) { if (!(k in fresh) && (at[k] || 0) >= t0) out[k] = local[k]; });
    return out;
  }
  // 예약: 다시 읽기가 출발한 뒤 내가 바꾼 경기는 내 판(있든 없든), 나머지는 서버 판
  function mergeRes(local, fresh, at, t0) {
    var out = {}, mine = function (k) { return (at[k] || 0) >= t0; };
    Object.keys(fresh).forEach(function (k) { if (!mine(k)) out[k] = fresh[k]; });
    Object.keys(local || {}).forEach(function (k) { if (mine(k)) out[k] = local[k]; });
    return out;
  }
  // Realtime이 되면 바뀔 때마다, 안 되면(가짜 서버 등) 보고 있는 동안 5초마다 다시 읽음
  function watch(tid) {
    if (st.watch && st.watch.tid === tid) return;
    stopWatch();
    var w = ctx.remote().watchTourney(tid, function (table) { if (table === 'tournaments') load(); else refreshLive(); });
    st.watch = { tid: tid, w: w };
    st.poll = setInterval(function () {
      if (document.visibilityState !== 'visible' || (st.watch && st.watch.w.live())) return;
      if (ctx.ui.tab !== 'ddb' && !standalone()) return;
      if (++st.ticks % 6 === 0) load(); else refreshLive();   // 편성(추첨·플레이오프)이 바뀐 것도 30초 안에
    }, 5000);
  }
  function stopWatch() { if (st.watch) st.watch.w.stop(); st.watch = null; if (st.poll) clearInterval(st.poll); st.poll = null; }

  // ---- 심판 태블릿 (12/2 김형준: 태블릿 3대, PIN → 코트 고르기 → 그 코트 전용) ----
  var TTOK = 'ddw-ttok', TCOURT = 'ddw-tcourt';
  // 12/16 김형준 "예측 탭은 숨겨만 놔": 우승 예측은 기본 꺼 둠(앱 홈·대회 홈 상자, 예측 화면, 빔 칸 모두 안 보임).
  // 다시 켜려면 PRED_ON = true. 이 기기에서만 미리 보려면 localStorage ddw-pred = '1'
  var PRED_ON = true, PRED_KEY = 'ddw-pred';   // 12/16 12:43 김형준 "예측 기능도 다시 활성화"
  function predOn() { return PRED_ON || lsGet(PRED_KEY) === '1'; }
  function lsGet(k) { try { return ctx.ls.get(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { ctx.ls.set(k, v); } catch (e) { } }
  function lsDel(k) { try { if (ctx.ls.del) ctx.ls.del(k); else ctx.ls.set(k, ''); } catch (e) { } }
  // #tablet 화면일 때만 { tok, court } (열쇠·코트는 이 기기에 기억), 아니면 null
  function tablet() {
    var s = standalone();
    if (!s || s.kind !== 'tablet' || !ctx) return null;
    var c = +lsGet(TCOURT);
    return { tok: lsGet(TTOK) || null, court: c > 0 ? c : null };
  }
  function tabletLogin(pin) {
    return ctx.remote().tabletLogin(pin).then(function (tok) {
      if (!tok) return false;
      lsSet(TTOK, tok); return true;
    });
  }
  // 12/18 16:36 김형준 "심판 태블릿 로그인 핀 없애줘": 대회 당일엔 서버가 PIN 없이 열쇠를 줌(다른 날은 not_today)
  function tabletOpen() {
    return ctx.remote().tabletOpen().then(function (tok) {
      if (!tok) return false;
      lsSet(TTOK, tok); return true;
    });
  }
  function tabletCourt(c) { if (c) lsSet(TCOURT, String(c)); else lsDel(TCOURT); }
  function tabletOut() { lsDel(TTOK); lsDel(TCOURT); }

  // ---- 누가 ----
  function isAdmin() { return !!(ctx && ctx.ui.admin); }
  function isStaff() { return !!(ctx && (ctx.ui.admin || ctx.ui.op)); }
  function me() { return ctx ? ctx.ui.me : null; }
  // 이 대회 참가자인가 (심판 점수판을 열 수 있는 사람)
  function isEntrant(t, pid) { return !!(t && pid && (t.setup.entrants || []).some(function (e) { return e.player_id === pid; })); }

  // ---- 경기 진행 요청 (t_action) ----
  var ERR = {
    unauthorized: '권한이 없어요. 다시 로그인해 주세요.', not_open: '대회가 아직 공개 전이거나 끝났어요.', no_match: '없는 경기예요.', bad_action: '할 수 없는 동작이에요.',
    already_started: '이미 코트에 들어간 경기예요.', bad_court: '없는 코트예요.', court_busy: '그 코트는 경기 중이에요.', player_busy: '다른 코트에서 뛰는 중인 선수가 있어요.',
    not_entrant: '대회 참가자만 심판을 맡을 수 있어요.', claimed: '다른 사람이 이미 심판을 맡았어요. 보기만 할 수 있어요.', not_referee: '이 경기 심판만 점수를 누를 수 있어요.',
    stale: '다른 기기에서 먼저 눌렀어요. 최신 점수로 바꿨어요.', bad_side: '잘못된 쪽이에요.', bad_delta: '잘못된 점수예요.', not_playing: '진행 중인 경기가 아니에요.',
    not_done: '끝난 경기만 점수를 고칠 수 있어요.', bad_score: '점수가 규칙에 안 맞아요. 한쪽만 목표 점수여야 해요.', conflict: '다른 곳에서 먼저 저장했어요. 다시 불러와 주세요.',
    bad_setup: '대회 편성 모양이 잘못됐어요.', match_in_play: '진행 중이거나 끝난 경기는 빼거나 팀을 바꿀 수 없어요.', no_tournament: '없는 대회예요.', bad_input: '대회 이름·날짜를 확인해 주세요.',
    bad_status: '할 수 없는 상태예요.', network: '인터넷 연결을 확인해 주세요.',
  };
  function errText(e) { return ERR[e && e.code] || '저장하지 못했어요.'; }
  // action: start(court) · cancel · edit(a,b) · reserve(court) · unreserve — 돼장·도우미 관리 열쇠 / claim · point(side, delta) · finish — 심판은 회원 토큰, 돼장·도우미는 관리 열쇠
  // 태블릿 화면(#tablet)에선 태블릿 열쇠(start·point·finish만 됨)
  function action(name, matchId, o) {
    var t = cur(); if (!t || !ctx) return Promise.reject({ code: 'no_tournament' });
    if (st.busy[matchId]) return Promise.reject({ code: 'busy' });
    o = o || {};
    var tab = tablet(), staff = !tab && isStaff() && ctx.token();
    var tok = tab ? tab.tok : staff ? ctx.token() : ctx.member().token;
    if (name === 'point') o.version = (st.live[matchId] || {}).version;
    st.busy[matchId] = true;
    return ctx.remote().tAction(tok, t.id, matchId, name, o).then(function (row) {
      delete st.busy[matchId];
      var court = row ? row.court : null;
      if (row && (row.status === 'reserved' || row.status === 'playing')) Object.keys(st.res).forEach(function (k) { if (st.res[k] === court) { delete st.res[k]; st.liveAt[k] = Date.now(); } });   // 그 코트 예약은 하나 · 시작하면 그 코트 예약 없음(서버와 같게)
      delete st.res[matchId];
      if (row && row.status === 'reserved') { st.res[matchId] = row.court; delete st.live[matchId]; }
      else if (row) st.live[matchId] = liveMap([row])[matchId]; else delete st.live[matchId];
      st.liveAt[matchId] = Date.now();
      ctx.render();
      return row;
    }, function (e) {
      delete st.busy[matchId];
      if (e && e.code === 'unauthorized' && staff) ctx.adminExpired();
      if (e && e.code === 'unauthorized' && tab) lsDel(TTOK);   // 태블릿 열쇠 만료 → PIN 다시
      if (e && (e.code === 'stale' || e.code === 'claimed' || e.code === 'already_started' || e.code === 'not_playing')) refreshLive();
      ctx.toast(errText(e));
      throw e;
    });
  }

  // ---- 화면 ----
  // 하단 탭에 '뚱뚱배'를 띄울 때: 공개된 대회가 오늘부터 30일 안이거나 어제였을 때 (기록 자리를 잠시 빌림)
  function navOn(today) {
    return (st.list || []).some(function (t) {
      var d0 = addDays(today, -1), d1 = addDays(today, 30);
      return t.date >= d0 && t.date <= d1;
    });
  }
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function tabs() {
    var out = [['home', '홈'], ['bracket', '대진'], ['standings', '순위']];
    if (cur() && predOn()) out.push(['pred', '예측']);   // 12/18 09:19 김형준 "예측 순위 탭을 뚱뚱배 홈·대진 같은 탭에"
    // 12/17 김형준 "대회 리뷰는 경기 다 끝나면 바로": 리그·플레이오프가 다 끝나면 '리뷰' 탭(판단은 화면 파일의 reviewReady)
    try { if (cur() && views.reviewReady && views.reviewReady(ctx, st)) out.push(['review', '리뷰']); } catch (e) { }
    if (isStaff()) out.push(['progress', '경기 진행']);
    return out;   // 12/16 김형준 "관리탭은 없어도 됨": 관리는 다승왕 관리 화면의 '🏆 뚱뚱배 대회 관리'(t-admin)로만
  }
  function curView() {
    var tb = tabs().map(function (x) { return x[0]; });
    var ok = tb.concat(tb.indexOf('review') >= 0 ? ['myreview'] : [], st.ref ? ['ref'] : [], isStaff() ? ['score'] : [], isAdmin() ? ['admin'] : [], cur() && predOn() ? ['pred'] : []);
    var v = st.view;
    if (!v || ok.indexOf(v) < 0) v = !cur() && isAdmin() ? 'admin' : 'home';
    return v;
  }
  function go(v) { st.view = v; try { ctx.ls.set(VKEY, v); } catch (e) { } ctx.render(); window.scrollTo(0, 0); }
  function stub(name) { return '<section class="card empty"><b>' + name + ' 화면 준비 중</b></section>'; }
  function call(name) {
    try { return views[name] ? views[name](ctx, st) : stub(name); }
    catch (e) { if (window.console) console.error(e); return '<section class="card empty"><b>화면을 그리다 오류가 났어요.</b><span class="small muted">' + ctx.esc(e.message) + '</span></section>'; }
  }
  // 하단 탭 '뚱뚱배' 화면 전체
  function page() {
    if (canLoad()) load();
    var v = curView();
    if (v === 'ref') return call('ref');   // 심판 점수판은 화면 전체
    // 12/16 김형준 "예측 상자로 들어가면 예측 탭만": 탭줄 없이 예측만 + 돌아가기
    // 12/18 예측은 탭줄 안의 탭으로(12/16 '예측만' 화면은 없앰)   // 12/16 "뚱뚱배 탭은 없애줘": 뚱뚱배로 가는 링크 없음, 돌아가기는 맨 위 ‹ 라켓뚱보단
    var t = cur(), esc = ctx.esc;
    // 12/16 돼장 "연말 반짝반짝 + 공지(새 포스터) 느낌": 배너 + 반짝이(12/17 칠판 일시·장소는 뺌). 깃발·전구는 그림 안에 있어서 코드 깃발은 안 씀
    var head = t ? '<header class="tq-head art">' + YE_SPARKS + '<div class="tq-art"><h1 class="tq-title">' + esc(t.name) + '</h1></div></header>'   // 12/17 15:05 김형준 "밑에 일시는 필요없음" → 칠판 뺌
      : '<header class="tq-head"><span class="tq-flags" aria-hidden="true"></span><span class="tq-lights" aria-hidden="true"></span><span class="tq-ribbon">' + LABEL + '</span>' +
        '<h1 class="tq-title">' + (st.loading ? '불러오는 중…' : '열린 대회가 없어요') + '</h1></header>';
    var rv = v === 'review' || v === 'myreview';   // 12/22 대회가 지난 뒤 리뷰는 화면 안 탭 두 개만(전체 리뷰 | 내 뚱뚱배)
    var nav = rv && !navOn(ctx.today()) ? '' : t || isAdmin() ? '<nav class="tabs tq-tabs" role="tablist">' + tabs().map(function (x) {
      return '<button role="tab" data-act="t-go" data-v="' + x[0] + '" aria-selected="' + (v === x[0] || (v === 'myreview' && x[0] === 'review')) + '">' + x[1] + '</button>';
    }).join('') + '</nav>' : '';
    var body = st.err ? '<section class="card empty"><b>' + esc(st.err) + '</b><button class="btn" data-act="t-reload">다시 불러오기</button></section>'
      : !t && v !== 'admin' ? '<section class="card empty"><b>' + (st.loading ? '불러오는 중…' : '공개된 대회가 아직 없어요.') + '</b></section>'
      : call(v);
    // 아래 포스터 돼지들: 대회 홈에만(대진·순위·진행은 장식 없이)
    var foot = t && v === 'home' ? '<div class="tq-foot" aria-hidden="true"></div>' : '';
    return '<div class="tq">' + head + nav + body + foot + '</div>';
  }
  // 홈 맨 위 대회 카드 (화면 파일이 homeCard를 등록하면 그것, 아니면 기본)
  function homeCard() {
    if (canLoad()) load();
    if (views.homeCard) return call('homeCard');
    var t = cur(); if (!t || !navOn(ctx.today())) return '';
    return '<button class="card tq-homecard" data-act="tab" data-v="ddb"><b>' + ctx.esc(t.name) + '</b> <span class="small muted">' + ctx.md(t.date) + ' ›</span></button>';
  }
  // 12/17 앱 내 정보 탭 '내 뚱뚱배 경기' 카드 (대회 기간, 참가자만)
  function myCard() {
    if (canLoad()) load();
    return views.myCard ? call('myCard') : '';
  }
  // 로그인 없이 여는 화면: #tv (빔프로젝터), #board/2 (코트 2 전자 점수판), #tablet (심판 태블릿 — PIN). 공개 데이터만 읽음
  function standalone() {
    var h = String(location.hash || '');
    var m = /^#(tv|board|tablet)(?:\/(\d+))?$/.exec(h);
    return m ? { kind: m[1], court: m[2] ? +m[2] : null } : null;
  }
  function standalonePage() {
    var s = standalone();
    if (canLoad()) load();
    if (s.kind === 'tablet' && !(tablet() || {}).tok) return call('tablet');   // PIN 먼저(대회 없이도)
    if (!cur()) return '<main><section class="card empty"><b>' + (st.loading || !st.list ? '불러오는 중…' : '공개된 대회가 없어요.') + '</b></section></main>';
    return call(s.kind);   // 'tv' | 'board' (ctx, st) — st.board.court는 s.court
  }

  // 하단 탭 바꾸기: 앱이 tabTo를 주면 그걸로(탭 버튼과 같은 뒤로 가기 기록), 없으면 ui.tab만 (12/16)
  function tabTo(v) { if (ctx.tabTo) ctx.tabTo(v); else ctx.ui.tab = v; }
  // 12/16 연말 장식(깃발 줄·반짝이 6개) — 화면 파일들도 TApp.YE_DECO로 씀
  var YE_FLAGS = '<span class="ye-flags" aria-hidden="true"></span>';
  var YE_SPARKS = '<span class="ye-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>';
  var YE_DECO = YE_FLAGS + YE_SPARKS;
  var START = '17:30';
  var DOW_K = ['일', '월', '화', '수', '목', '금', '토'];
  // 12/16 16:20 김형준 "마감을 금요일 17:30으로": 예측 마감 = 대회 날 17:30 (서버 t_pred_deadline과 같음) → '12/18(금) 17:30'
  function predDeadline(t) {
    var d = t && t.date; if (!d) return START;
    return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) + '(' + DOW_K[new Date(d + 'T00:00:00Z').getUTCDay()] + ') ' + START;
  }
  function ymdDow(d) {   // '2026-12-18' → '2026.12.18(금)'
    var p = String(d || '').split('-'); if (p.length < 3) return d || '';
    return p[0] + '.' + p[1] + '.' + p[2] + '(' + DOW_K[new Date(d + 'T00:00:00Z').getUTCDay()] + ')';
  }

  // ---- app.js가 넘겨주는 이벤트 ----
  var LATE_ERR = { not_today: '대회 날에만 누를 수 있어요.', not_attending: '이번 대회 참가자만 누를 수 있어요.', admin_locked: "돼장이 '못 옴'으로 표시했어요. 돼장에게 말해 주세요." };
  function onAct(name, el, ev) {
    if (name === 't-go') { go(el.getAttribute('data-v')); return true; }
    if (name === 't-reload') { load(); return true; }
    if (name === 't-pred') { tabTo('ddb'); go('pred'); return true; }
    if (name === 't-review') { tabTo('ddb'); go('review'); return true; }
    if (name === 't-open') { tabTo('ddb'); go('home'); return true; }   // 12/17 앱 홈 뚱뚱배 바로 가기   // 12/17 앱 홈 리뷰 상자   // 12/16 앱 홈 예측 상자
    // 12/17 22:22 김형준 "그냥 늦음을 도우미와 각 개인이 누를 수 있게, 도착하면 ×": 본인 늦음 / 도착(here)
    if (name === 't-late') {
      var ta = cur(), me = ctx.ui && ctx.ui.me, v = el.getAttribute('data-v'), R2 = ctx.remote();
      if (!ta || !me || !R2.setAvailability) { ctx.toast('로그인하면 누를 수 있어요.'); return true; }
      R2.setAvailability(ta.date, me, v, null).then(function () {
        return R2.availability(ta.date).then(function (rows) { st.away = awayMap(rows); });
      }).then(function () {
        ctx.toast(v === 'late' ? "'늦음'으로 표시했어요. 도착하면 × 를 눌러 주세요." : '도착했어요. 늦음을 지웠어요.'); ctx.render();
      }, function (e) {
        ctx.toast(LATE_ERR[e && e.code] || '저장하지 못했어요. 다시 해 주세요.');
      });
      return true;
    }
    if (name === 't-pick') { st.tid = el.getAttribute('data-v'); st.live = {}; st.res = {}; st.away = {}; load(); return true; }
    // 돼장 관리 화면 버튼: 공개된 대회가 없어 하단 탭에 뚱뚱배가 없을 때도 들어가는 길
    if (name === 't-admin') { tabTo('ddb'); go('admin'); return true; }
    if (name === 't-ref') { st.back = curView() === 'ref' ? st.back : curView(); st.ref = el.getAttribute('data-m'); go('ref'); return true; }
    if (name === 't-ref-close') { st.ref = null; go(st.back || 'home'); return true; }
    var f = acts[name];
    if (!f) return false;
    f(el, ev, ctx, st);
    return true;
  }
  function onInput(ev) { inputs.forEach(function (f) { f(ev, ctx, st); }); }

  return {
    LABEL: LABEL, st: st, init: init, view: view, act: act, input: input,
    load: load, refreshLive: refreshLive, cur: cur, liveMap: liveMap, resMap: resMap, awayMap: awayMap, pick: pick,
    tablet: tablet, tabletLogin: tabletLogin, tabletOpen: tabletOpen, tabletCourt: tabletCourt, tabletOut: tabletOut,
    isAdmin: isAdmin, isStaff: isStaff, me: me, isEntrant: isEntrant, action: action, errText: errText, ERR: ERR,
    predSubmit: predSubmit, predMineLoad: predMineLoad, predOn: predOn, navOn: navOn, page: page, curView: curView, homeCard: homeCard, myCard: myCard, predDeadline: predDeadline, YE_DECO: YE_DECO, YE_FLAGS: YE_FLAGS, go: go, standalone: standalone, standalonePage: standalonePage,
    onAct: onAct, onInput: onInput, ctx: function () { return ctx; },
  };
})();
if (typeof module !== 'undefined') module.exports = TApp;
