// 뚱뚱배 경기 날 화면: 경기 진행(돼장·도우미) · 점수 고치기 · 심판 점수판 · 빔프로젝터(#tv) · 전자 점수판(#board/코트) · 심판 태블릿(#tablet)
// — view('progress' | 'score' | 'ref' | 'tv' | 'board' | 'tablet', …)
// 동작 이름은 't-l-' 로 시작. 계산은 아래 순수 함수로 빼서 tlive.test.js에서 확인
var TLive = (function () {
  'use strict';
  function TT() { return (typeof window !== 'undefined' && window.Tourney) || Tourney; }
  var LONG_MIN = 25;            // 이보다 오래 걸리면 코트 칸 노란색
  var REST_MS = 5 * 60e3;       // 방금 끝낸 팀(경고만)
  var START_HM = '17:30';       // 대회 시작(도착 시각 arrive는 이때부터 몇 분 뒤)
  var QMAX = 6;                 // 심판 점수판: 서버로 보내는 중인 누름을 이만큼까지 쌓음
  var AWAY = { late: '늦음', away: '레슨', out: '못 옴' };
  // 꽉 찬 불꽃(Tabler Icons 'flame-filled', MIT) — 빔 박빙 표시
  var FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 2c0 -.88 1.056 -1.331 1.692 -.722c1.958 1.876 3.096 5.995 1.75 9.12l-.08 .174l.012 .003c.625 .133 1.203 -.43 2.303 -2.173l.14 -.224a1 1 0 0 1 1.582 -.153c1.334 1.435 2.601 4.377 2.601 6.27c0 4.265 -3.591 7.705 -8 7.705s-8 -3.44 -8 -7.706c0 -2.252 1.022 -4.716 2.632 -6.301l.247 -.237c.982 -.911 1.375 -1.29 1.948 -2.192c.669 -1.054 1.07 -2.341 1.07 -3.885z"/></svg>';
  var GRADES = ['돼지갈비', '캐비어', '랍스터', '소갈비', '양갈비', '닭갈비'];   // 조 이름에서 급수 찾기(긴 것 먼저)

  // ================= 순수 함수 =================
  function stageLabel(m) { return TT().stageName(m); }
  function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  // 12/18 08:58 김형준 "경기 진행 탭에서는 전부 성 빼고 이름으로": 진행 탭을 그리는 동안만 GIVEN=true (세 글자 이상이면 첫 글자 뺌)
  var GIVEN = false;
  function givenOf(n) { return GIVEN && n && n.length >= 3 ? n.slice(1) : n; }
  function playerName(pm, pid) { return givenOf((pm && pm[pid] && pm[pid].name) || '') || pid || '?'; }
  function entName(setup, pm, eid) {
    var e = byId(setup.entrants, eid);
    if (!e) return '?';
    return e.player_id ? playerName(pm, e.player_id) : (givenOf(e.guest) || '게스트');   // 게스트도 진행 탭에선 성 빼고
  }
  function teamName(setup, pm, tid, sep) {
    var t = byId(setup.teams, tid);
    if (!t) return '?';
    if (t.name) return t.name;
    return (t.e || []).map(function (eid) { return entName(setup, pm, eid); }).join(sep || '·');
  }
  function elapsedMin(L, now) {
    if (!L || L.started_at == null) return null;
    return Math.max(0, Math.floor((now - L.started_at) / 60000));
  }
  function isLong(L, now) { var e = elapsedMin(L, now); return e != null && e > LONG_MIN; }
  function hhmm(ms) { return new Date(ms + 9 * 3600e3).toISOString().slice(11, 16); }   // KST
  function awayText(status, until) {
    var b = AWAY[status] || status;
    return status === 'late' && until != null ? b + '(' + hhmm(until) + '까지)' : b;
  }
  // tBoard 지금 못 함 한 줄의 이유들 → 문구 (같은 문구는 한 번)
  function whyLines(x, setup, pm) {
    var out = [];
    (x.why || []).forEach(function (w) {
      var s = w.kind === 'playing' ? teamName(setup, pm, w.team) + ' ' + w.court + '코트에서 뛰는 중'
        : w.kind === 'away' ? playerName(pm, w.player) + ' ' + awayText(w.status, w.until)
        : w.kind === 'rest' ? teamName(setup, pm, w.team) + ' 방금 끝남'
        : w.kind === 'arrive' ? entName(setup, pm, w.entrant) + ' 도착 전(' + hhmm(w.at) + ')' : '';
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }
  function homeCourt(setup, gid) { var g = byId(setup.groups, gid); return g && g.court != null ? +g.court : null; }
  function entsOf(setup, m) {
    var out = [];
    [m.a, m.b].forEach(function (tid) { var t = byId(setup.teams, tid); if (t) out = out.concat(t.e || []); });
    return out;
  }
  function startOf(t) { return Date.parse(t.date + 'T' + START_HM + ':00+09:00'); }
  // 그 코트 다음 경기(12/2 김형준 — 돼장이 코트마다 정한 순서: 1코트 1경기 다음은 1코트 2경기, 도우미가 바꾸면 예약한 경기)
  // res: 경기 id → 예약한 코트. 1) 그 코트 예약(사람이 못 와도 보여 주고 why를 같이) 2) 그 코트가 기본인 시드의 바로 가능한 경기 중 번호 순
  // (못 하는 경기·다른 코트에 예약된 경기는 건너뜀). 그 코트에서 지금 하는 경기는 끝난 셈 치고 봄. 없으면 null → { m, reserved, why }
  function nextOn(setup, live, res, away, court, opt) {
    var n = TT().nextFixed(setup, live || {}, away || {}, court, opt || {});   // 12/8: 코트별 고정 순서(예약·자동 고르기 없앰)
    return n ? { m: n.m, reserved: false, why: n.why.length ? n.why : null } : null;
  }
  function canFinish(m, L) { return !!(m && L) && TT().finalScoreError(m, L.score_a, L.score_b) === null; }
  // 경기 진행 화면 한 번에: tBoard + 코트 칸(경과 분·오래 걸림·끝낼 수 있나·그 코트 다음 경기 nextOn) — opt.res: 예약
  function progressModel(setup, live, away, opt) {
    var now = opt.now, board = TT().tBoard(setup, live, away, { courts: opt.courts, now: now, restMs: REST_MS, startMs: opt.startMs });
    var cards = board.courts.map(function (c) {
      var L = c.m ? live[c.m.id] : null;
      return { no: c.no, m: c.m, L: L, min: c.m ? elapsedMin(L, now) : null, long: c.m ? isLong(L, now) : false, canFinish: c.m ? canFinish(c.m, L) : false,
        next: nextOn(setup, live, opt.res, away, c.no, { courts: opt.courts, now: now, startMs: opt.startMs }) };
    });
    return { board: board, cards: cards };
  }
  // 이 경기 심판 맡을 팀(12/1 김형준: 심판은 '그 코트' 직전 경기 이긴 두 사람 — 가장 최근에 끝난 다른 코트 경기가 아님)
  // court: 그 경기가 들어갈(또는 들어간) 코트. 안 주면 시드 기본 코트. 그 코트에서 끝난 경기를 최근순으로 보며
  // 이 경기에 나오는 팀·지금 다른 코트에서 뛰는 팀은 건너뜀. 그 코트에 후보가 없으면 null
  function refTeam(setup, live, m, court) {
    if (!m) return null;
    if (court == null) court = m.court != null ? +m.court : homeCourt(setup, m.group);   // 두 코트 조는 경기에 정해진 코트
    if (court == null) return null;
    var playing = {};
    (setup.matches || []).forEach(function (x) { var L = live[x.id]; if (L && L.status === 'playing') { playing[x.a] = 1; playing[x.b] = 1; } });
    var done = (setup.matches || []).filter(function (x) { var L = live[x.id]; return L && L.status === 'done' && L.played_court === court; })
      .sort(function (x, y) { return (live[y.id].finished_at || 0) - (live[x.id].finished_at || 0); });
    for (var i = 0; i < done.length; i++) {
      var L = live[done[i].id], w = L.score_a > L.score_b ? done[i].a : done[i].b;
      if (w !== m.a && w !== m.b && !playing[w]) return w;
    }
    return null;
  }
  function refHint(ctx, s, live, m, court) {
    var w = refTeam(s, live, m, court);
    return w ? '<span class="tl-refhint small">심판 ' + ctx.esc(teamName(s, ctx.pm(), w)) + '</span>' : '';
  }
  // 심판 점수판: 서버 점수 위에 아직 반영 안 된 누름을 applyPoint로 얹음
  function foldPending(m, L, q) {
    var cur = { score_a: L.score_a, score_b: L.score_b };
    (q || []).forEach(function (p) { var r = TT().applyPoint(m, cur, p.side, p.delta); cur = { score_a: r.score_a, score_b: r.score_b }; });
    return cur;
  }
  // 점수판 상태: none(코트에 없음) / done / claim(맡을 수 있음) / mine(내가 심판) / view(보기만)
  // o: { me, staff, entrant, pending:[{side, delta}], dismissed: '21:7'(끝낼지 묻기를 취소한 점수) }
  function refModel(m, L, o) {
    o = o || {};
    if (!m || !L) return { mode: 'none' };
    var t = m.target || 21;
    if (L.status === 'done') return { mode: 'done', a: L.score_a, b: L.score_b, target: t, winner: L.score_a > L.score_b ? 'a' : 'b', referee: L.referee || null };
    var q = o.pending || [], d = foldPending(m, L, q);
    // o.tablet: 그 코트 심판 태블릿(12/2) — 심판을 맡지 않고 바로 누름
    var mode = o.tablet ? 'mine' : L.referee ? (o.me && L.referee === o.me ? 'mine' : 'view') : (o.staff || o.entrant) ? 'claim' : 'view';
    var mine = mode === 'mine', ended = Math.max(d.score_a, d.score_b) >= t, key = d.score_a + ':' + d.score_b;
    return {
      // auto: 열자마자 심판 맡기 — 참가 회원만. 돼장·도우미는 보기만 열어도 심판이 되면 안 되니 버튼으로(12/1)
      mode: mode, auto: mode === 'claim' && !o.staff, referee: L.referee || null, a: d.score_a, b: d.score_b, target: t, ended: ended, key: key,
      lead: d.score_a >= t ? 'a' : d.score_b >= t ? 'b' : null,
      plus: { a: mine && !ended, b: mine && !ended },
      minus: { a: mine && d.score_a > (m.start_a || 0), b: mine && d.score_b > (m.start_b || 0) },
      ask: mine && ended && o.dismissed !== key,
      canFinish: mine && !q.length && canFinish(m, L), pending: q.length,
    };
  }
  function playingOn(setup, live, court) {
    return (setup.matches || []).filter(function (m) { var L = live[m.id]; return L && L.status === 'playing' && L.court === court; })[0] || null;
  }
  function nextM(t, live, res, away, court) {
    var n = nextOn(t.setup, live, res, away, court, { courts: t.courts || [], now: api.clock(), startMs: startOf(t) });
    return n ? n.m : null;
  }
  // 빔프로젝터: 코트마다 진행 중·다음 경기(태블릿과 같은 nextOn), 시드마다 리그 순위·끝난 경기 수
  function tvModel(t, live, res, away) {
    var s = t.setup;
    return {
      courts: (t.courts || []).map(function (no) { var m = playingOn(s, live, no); return { no: no, m: m, L: m ? live[m.id] : null, next: nextM(t, live, res, away, no) }; }),
      groups: (s.groups || []).map(function (g, i) { return [g, i]; }).filter(function (x) { return x[0].format !== 'special'; }).map(function (x) {   // 스페셜은 순위 없음
        var g = x[0], i = x[1];
        var ms = (s.matches || []).filter(function (m) { return m.group === g.id && !TT().isPo(m); });
        var po = (s.matches || []).filter(function (m) { return m.group === g.id && TT().isPo(m); });
        return { g: g, idx: i, rows: TT().standings(s, live, g.id, { lots: g.lots }), total: ms.length, po: po.length > 0,
          done: ms.filter(function (m) { return live[m.id] && live[m.id].status === 'done'; }).length };
      }).sort(function (x, y) {   // 12/17 김형준 "밑에 순위도 위랑 똑같이": 그 조 첫 코트 순서(코트 없으면 뒤, 같으면 원래 순서)
        var cx = Math.min.apply(null, TT().gCourts(x.g).concat([1e9])), cy = Math.min.apply(null, TT().gCourts(y.g).concat([1e9]));
        return cx - cy || x.idx - y.idx;
      }),
    };
  }
  // 전자 점수판: 그 코트에서 진행 중인 경기, 없으면 다음 경기
  function boardModel(t, live, court, res, away) {
    var m = playingOn(t.setup, live, court);
    return m ? { m: m, L: live[m.id], next: null } : { m: null, L: null, next: nextM(t, live, res, away, court) };
  }
  // 그 코트에서 가장 최근에 끝난 경기 (태블릿 '방금 끝남')
  function lastOn(setup, live, court) {
    return (setup.matches || []).filter(function (m) { var L = live[m.id]; return L && L.status === 'done' && L.played_court === court; })
      .sort(function (x, y) { return (live[y.id].finished_at || 0) - (live[x.id].finished_at || 0); })[0] || null;
  }
  function scoreErrText(code, m, a, b) {
    var t = (m && m.target) || 21;
    if (!code) return '';
    if (code === 'not_int') return '점수를 숫자로 넣어 주세요.';
    if (code === 'over_target') return a + ' : ' + b + '은 안 돼요. 듀스 없이 ' + t + '점 먼저 내면 끝나요.';
    if (code === 'below_start') return (m.start_a || 0) + ':' + (m.start_b || 0) + '으로 시작한 경기라 핸디 팀은 ' + Math.max(m.start_a || 0, m.start_b || 0) + '점부터예요.';
    if (code === 'tie') return '비기면 끝낼 수 없어요. 이긴 팀 점수가 더 높아야 해요.';
    return '한쪽만 ' + t + '점이어야 해요.';
  }

  // ================= 화면 =================
  var api = { clock: function () { return Date.now(); }, views: {} };
  var A = {};
  function resetState() {
    A.pick = null; A.ask = null; A.doneOpen = false; A.grp = ''; A.avAdd = false; A.avPick = '';
    A.editMatch = null; A.ea = null; A.eb = null; A.tBack = null; A.openState = null;
    A.swap = false; A.dismissed = {}; A.queue = []; A.qm = null; A.sending = false; A.claimed = {};
    A.pin = ''; A.pinMsg = ''; A.pinBusy = false;
    A.focus = null; A.mv = null; A.mvBusy = false;   // 12/17 담당 조 · 옮기기
  }
  resetState();
  if (typeof TApp === 'undefined') return mkApi();

  function view(name, fn) { api.views[name] = fn; TApp.view(name, fn); }
  function cur() { return TApp.cur(); }
  function gOf(setup, gid) { return byId(setup.groups, gid) || { id: gid, name: gid + '조' }; }
  // 화면에 보일 조 이름 (12/2 김형준: '시드'라는 말 없이 랍스터·소갈비처럼만 — 옛 이름 "1시드 랍스터"도 앞을 뗌)
  function gLabel(setup, gid) {
    var n = String(gOf(setup, gid).name || ''), m = /^\s*(\d+)\s*시드\s*(.*)$/.exec(n);
    return m ? (m[2].trim() || m[1] + '조') : n;
  }
  function gIdx(setup, gid) { var i = (setup.groups || []).map(function (g) { return g.id; }).indexOf(gid); return i < 0 ? 0 : i; }
  function gVar(setup, gid) { return '--gc:' + TT().groupColor(setup, gid); }   // 12/16 급수 색(다승왕과 같게)
  function gradeOf(name) { for (var i = 0; i < GRADES.length; i++) if (String(name || '').indexOf(GRADES[i]) >= 0) return GRADES[i]; return null; }
  function gFace(ctx, setup, gid, deco) {
    var g = gOf(setup, gid), k = gradeOf(g.name), ch = k && ctx.gradeCh && ctx.gradeCh[k];
    return ch ? '<i class="face face-' + ch + '"' + (deco ? ' aria-hidden="true"' : ' role="img" aria-label="' + ctx.esc(gLabel(setup, gid)) + '"') + '></i>' : '';
  }
  // 작은 얼굴 + 조 이름(12/16 김형준 "다승왕처럼 아이콘 … 전반적으로") — 글줄 안에 쓰는 것
  function gTag(ctx, setup, gid) {
    var k = gradeOf(gOf(setup, gid).name), ch = k && ctx.gradeCh && ctx.gradeCh[k];
    return (ch ? '<i class="face face-' + ch + ' tl-gf" aria-hidden="true"></i>' : '') + ctx.esc(gLabel(setup, gid));
  }
  function dot(setup, gid) { return '<span class="tl-dot" style="' + gVar(setup, gid) + '" aria-hidden="true"></span>'; }
  // 12/16 디자인 검토: 줄이 넘어가도 팀 이름 중간에서 안 끊기게 팀마다 묶음
  function vs(ctx, setup, m) { var pm = ctx.pm(); return '<span class="tl-tn">' + ctx.esc(teamName(setup, pm, m.a)) + '</span> <i>vs</i> <span class="tl-tn">' + ctx.esc(teamName(setup, pm, m.b)) + '</span>'; }
  function findM(setup, id) { return byId(setup.matches, id); }
  function staffOnly() { return '<section class="card empty"><b>경기 진행은 돼장·도우미만 볼 수 있어요.</b></section>'; }
  // 경과 분은 30초마다 다시 그려서 맞춤 (경기 진행·빔·전자 점수판을 보고 있을 때만)
  var ticker = null;
  function tickOn(ctx) {
    if (ticker || typeof setInterval === 'undefined') return;
    ticker = setInterval(function () {
      var v = TApp.st.view, sa = TApp.standalone();
      if ((typeof document === 'undefined' || document.visibilityState === 'visible') && (sa || (ctx.ui.tab === 'ddb' && v === 'progress'))) ctx.render();
    }, 30000);
    if (ticker.unref) ticker.unref();
  }

  // ---------- 1. 경기 진행 ----------
  view('progress', function (ctx, st) {
    GIVEN = true;
    try { return progressView(ctx, st); } finally { GIVEN = false; }
  });
  function progressView(ctx, st) {
    if (!TApp.isStaff()) return staffOnly();
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, now = api.clock();
    tickOn(ctx);
    var res = st.res || {};
    var P = progressModel(s, st.live, st.away, { courts: t.courts || [1, 2, 3], now: now, startMs: startOf(t), res: res }), b = P.board;
    // 12/17 22:16 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형": 도우미가 뛰는 조가 담당 → 그 조 코트 칸 먼저, 코트 순서는 담당 코트만('전체'로 다 보기)
    var fc = focusOf(s, ctx), fCourts = fc === 'all' ? null : TT().gCourts(groupById(s, fc)).map(Number);
    var inF = function (no) { return !fCourts || fCourts.indexOf(+no) >= 0; };
    var out = '<div class="tl-prog">' + poNeed(ctx, s, st.live) + focusBar(ctx, s, fc, fCourts);
    var cards = P.cards.filter(function (c) { return inF(c.no); });   // 12/18 김형준 "담당 눌렀을 때 자기 코트만"
    // 코트 칸
    // 12/18 14:21 김형준 "버튼은 일단 숨기고, 문제 생기면": 맨 아래 '태블릿이 안 될 때 ›'로 그 기기에서만 켬(ddw-paper)
    var paperOn = true;   // 12/18 17:19 김형준 "온오프 하지 말고 넣자" → 늘 보임(14:21 켜기·끄기는 뺌)
    out += '<section class="tl-courts" aria-label="코트">' + cards.map(function (c) {
      // 12/18 김형준 "바로 시작 없애고, 심판이 태블릿에서 시작 안 했으면 준비 중 빨간색"
      // 12/18 08:56 김형준 "바로 경기해야 되는데 난타 등으로 안 하고 있으면 '다음'으로 말고 경기 중일 때와 똑같이, 점수만 빼고"
      // → 지금 바로 할 수 있는 다음 경기(why 없음)면 경기 중 칸 모양 + 준비 중, '다음' 줄은 그다음 경기. 사람이 없어 못 하면 예전대로 '다음 · 지금 못 함'
      if (!c.m && c.next && !c.next.why) {
        var rm = c.next.m, live2 = {}; Object.keys(st.live || {}).forEach(function (k) { live2[k] = st.live[k]; });
        live2[rm.id] = { status: 'playing', court: c.no, score_a: 0, score_b: 0 };
        var after = nextOn(s, live2, res, st.away, c.no, { courts: t.courts || [1, 2, 3], now: now, startMs: startOf(t) });
        return '<div class="tl-court on ready" style="' + gVar(s, rm.group) + '">' +
          '<div class="tl-chd"><b class="tl-cn">' + c.no + '코트</b>' + (gFace(ctx, s, rm.group) || dot(s, rm.group)) + '<span class="tl-stage">' + stageLabel(rm) + '</span><span class="tl-ready">준비 중</span></div>' +
          '<div class="tl-tms big"><span class="tl-t">' + vs(ctx, s, rm) + '</span></div>' +   // 12/18 10:42 준비 중이면 두 팀 이름 크게
          '<p class="tl-cref small muted">' + (refHint(ctx, s, st.live, rm, c.no) || '심판 아직 없음') + '</p>' +
          (paperOn ? '<div class="tl-links"><button class="tl-lnk" data-act="t-l-paper" data-m="' + esc(rm.id) + '" data-c="' + c.no + '">수기 결과 넣기</button></div>' : '') +   // 12/18 14:10 수기 점수판
          nextBox(ctx, s, { live: live2, away: st.away }, { no: c.no, next: after }, false) + '</div>';   // 심판 추천도 준비 중 경기를 뛰는 셈 치고
      }
      // 12/18 늦은 사람 때문에 다음 경기를 못 하면: 같은 코트 순서에서 지금 할 수 있는 첫 경기를 한 번에 맨 위로(⤒ 먼저 하기)
      var skip = !c.m && c.next && c.next.why ? TT().sameCourtNext(s, st.live, st.away, c.no, { courts: t.courts || [1, 2, 3], now: now, startMs: startOf(t) }) : null;
      var skipBox = skip ? '<div class="tl-skip"><p class="small muted">이 코트에서 먼저 할 수 있는 경기</p><div class="tl-skip-r">' + (gFace(ctx, s, skip.m.group) || dot(s, skip.m.group)) +
        '<span class="tl-skip-t">' + stageLabel(skip.m) + '<br>' + vs(ctx, s, skip.m) + '</span><button class="btn sm tl-gold" data-act="t-l-mv" data-m="' + esc(skip.m.id) + '" data-c="' + c.no + '" data-d="top">⤒ 먼저 하기</button></div></div>' : '';
      // 12/18 14:10 김형준 "태블릿·인터넷 안 되면 수기 점수판 → 도우미가 결과 입력": 빈 코트 다음 경기에 '수기 결과 넣기'
      var resLnk = paperOn && c.next ? '<div class="tl-links"><button class="tl-lnk" data-act="t-l-paper" data-m="' + esc(c.next.m.id) + '" data-c="' + c.no + '">수기 결과 넣기</button></div>' : '';
      if (!c.m) return '<div class="tl-court free"><div class="tl-chd"><b class="tl-cn">' + c.no + '코트</b>' + (c.next ? '' : '<span class="small muted">비어 있음</span>') + '</div>' + nextBox(ctx, s, st, c, true) + resLnk + skipBox +
        (!c.next || (c.next.why && !skip) ? pullBox(ctx, s, st, c.no, 't-l-start') : '') + '</div>';
      var m = c.m, L = c.L, ask = A.ask && A.ask.m === m.id ? A.ask.kind : null;
      var win = L.score_a > L.score_b ? m.a : m.b;
      return '<div class="tl-court on' + (c.long ? ' long' : '') + '" style="' + gVar(s, m.group) + '">' +
        '<div class="tl-chd"><b class="tl-cn">' + c.no + '코트</b>' + (gFace(ctx, s, m.group) || dot(s, m.group)) + '<span class="tl-stage">' + stageLabel(m) + '</span>' +
        '<span class="tl-eta num">' + (c.min == null ? '' : c.min + '분째') + (c.long ? ' · 오래 걸림' : '') + '</span></div>' +
        '<div class="tl-tms"><span class="tl-t">' + vs(ctx, s, m) + '</span><b class="tl-csc num">' + L.score_a + ':' + L.score_b + '</b></div>' +
        '<p class="tl-cref small muted">' + (L.referee ? '심판 ' + esc(playerName(pm, L.referee)) : (refHint(ctx, s, st.live, m, c.no) || '심판 아직 없음')) + '</p>' +
        (ask === 'cancel' ? '<div class="tl-confirm" role="alert"><span>정말 코트에서 뺄까요? 점수도 지워져요.</span><span class="row"><button class="btn sm" data-act="t-l-ask-no">취소</button><button class="btn sm danger" data-act="t-l-cancel" data-m="' + esc(m.id) + '">빼기</button></span></div>'
          : ask === 'fin' && c.canFinish ? '<div class="tl-confirm" role="alert"><span><b>' + esc(teamName(s, pm, win)) + '</b> 승리 <b class="num">' + L.score_a + ':' + L.score_b + '</b>로 끝낼까요?</span><span class="row"><button class="btn sm" data-act="t-l-ask-no">취소</button><button class="btn sm tl-gold" data-act="t-l-fin" data-m="' + esc(m.id) + '">끝내기</button></span></div>'
          : '<div class="tl-links"><button class="tl-lnk" data-act="t-l-ref" data-m="' + esc(m.id) + '">점수판 열기</button>' +
            (c.canFinish ? '<button class="tl-lnk" data-act="t-l-fin-ask" data-m="' + esc(m.id) + '">끝내기</button>' : '') +
            (paperOn ? '<button class="tl-lnk" data-act="t-l-paper" data-m="' + esc(m.id) + '" data-c="' + c.no + '">결과 넣기</button>' : '') +
            '<button class="tl-lnk muted" data-act="t-l-cancel-ask" data-m="' + esc(m.id) + '">코트에서 빼기</button></div>') +
        nextBox(ctx, s, st, c, false) + '</div>';
    }).join('') + '</section>';
    // 12/18 09:38 김형준 "18:00 이후엔 늦은 사람이 다 없으면 최하단": 그 전이거나 늦은 사람이 있으면 코트 칸 바로 아래
    var awayHtml = awayBox(ctx, st, t, fc), awayN = +((awayHtml.match(/data-n="(\d+)"/) || [])[1] || 0);
    var awayLow = !awayN && now >= Date.parse(t.date + 'T18:00:00+09:00');
    if (!awayLow) out += awayHtml;
    // 코트별 순서(12/8 돼장: 순서 고정) — 남은 경기를 그 코트 순서대로. 맨 위가 다음 경기
    var done = b.done;
    out += (t.courts || []).filter(inF).map(function (no) {
      var q = TT().courtQueue(s, no).filter(function (m) { return !st.live[m.id]; });
      var nx = P.cards.filter(function (c) { return c.no === no; })[0], nn = nx && nx.next;
      return '<section class="tl-sec tl-q"><h3>' + no + '코트 순서 <span class="num muted">' + q.length + '</span><small class="muted">남은 경기</small></h3>' +
        (q.length ? q.map(function (m, i) {
          var blk = i === 0 && nn && nn.m.id === m.id && nn.why;
          var why = blk ? '<span class="tl-why"><b class="tl-blk">지금 못 함</b> ' + esc(whyLines(nn, s, pm).join(' · ')) + '</span>' : '';
          // 12/16 디자인 검토: 조 표시는 왼쪽 얼굴 하나(없으면 점). 12/18 몇 번째도 뺌
          return '<div class="tl-row' + (i === 0 ? ' nx' : '') + (blk ? ' blocked' : '') + '" style="' + gVar(s, m.group) + '">' + (gFace(ctx, s, m.group) || dot(s, m.group)) +
            '<span class="tl-no num">' + (i === 0 ? '다음' : (i + 1) + '') + '</span><span class="tl-t">' + vs(ctx, s, m) + why + '</span>' +   // 12/18 김형준 "몇 번째 필요없고 이름만, 글자 크게"
            '<button class="tl-mvbtn" data-act="t-l-mvopen" data-m="' + esc(m.id) + '" aria-expanded="' + (A.mv === m.id) + '">옮기기</button></div>' +
            (A.mv === m.id ? mvBar(ctx, t, m, no, i, q.length) : '');
        }).join('') : '<p class="small muted">이 코트에 남은 경기가 없어요.' + (s.groups.some(function (g) { return TT().gCourts(g).indexOf(+no) >= 0 && TT().PO_FORMATS[g.format]; }) ? ' 리그가 끝났으면 관리에서 플레이오프를 추가해 주세요.' : '') + '</p>') + '</section>';
    }).join('');
    // 완료 (접힘)
    var dT = doneTabs(ctx, s, doneOrder(s, st.live, done)), doneS = dT.list;
    out += '<section class="tl-sec tl-done"><button class="tl-done-h" data-act="t-l-done" aria-expanded="' + A.doneOpen + '"><span class="tl-chev" aria-hidden="true">›</span>완료 <span class="num muted">' + done.length + '</span><small class="muted">점수 고치기는 여기서</small></button>' +
      (A.doneOpen ? (done.length ? dT.bar : '') + doneS.map(function (m) {
        var L = st.live[m.id];
        return '<div class="tl-row done">' + dot(s, m.group) + '<span class="tl-no num">' + stageLabel(m) + '</span><span class="tl-t">' + vs(ctx, s, m) + '</span><b class="num tl-dsc">' + L.score_a + ':' + L.score_b + '</b>' +
          '<button class="btn sm" data-act="t-l-edit" data-m="' + esc(m.id) + '">점수 고치기</button></div>';
      }).join('') || '<p class="small muted">아직 끝난 경기가 없어요.</p>' : '') + '</section>';
    out += awayLow ? awayHtml : '';
    return out + '</div>';
  }
  // 12/18 리허설: 계단식·4강은 앞 경기가 끝날 때마다 돼장이 대회 관리에서 다음 경기를 추가해야 함 → 추가할 게 있으면 맨 위에 알림
  function poNeed(ctx, s, live) {
    var esc = ctx.esc, pm = ctx.pm(), news = [];
    (s.groups || []).forEach(function (g) { news = news.concat(TT().buildPlayoff(s, live || {}, g.id, { lots: g.lots || [] }) || []); });
    if (!news.length) return '';
    return '<section class="card tl-po-need"><b>🏆 플레이오프 다음 경기를 추가해야 해요</b><ul>' + news.map(function (m) {
      return '<li>' + (gFace(ctx, s, m.group) || dot(s, m.group)) + esc(gLabel(s, m.group)) + ' ' + stageLabel(m) + ' · ' + esc(teamName(s, pm, m.a)) + ' <i>vs</i> ' + esc(teamName(s, pm, m.b)) + '</li>';
    }).join('') + '</ul>' + '<button class="btn tl-gold" data-act="t-l-po-add"' + (A.poBusy ? ' disabled' : '') + '>추가하고 저장</button></section>';   // 12/18 12:50 도우미도(t_staff_po)
  }
  // 돼장·도우미: 대회 관리 7번 '플레이오프 경기 추가'와 같은 경기를 서버 t_staff_po로 붙임(플레이오프 경기만, 지금 rev)
  TApp.act('t-l-po-add', function (el, ev, ctx, st) {
    var t = cur(); if (!t || !TApp.isStaff() || A.poBusy) return;
    var news = []; (t.setup.groups || []).forEach(function (g) { news = news.concat(TT().buildPlayoff(t.setup, st.live || {}, g.id, { lots: g.lots || [] }) || []); });
    if (!news.length) { ctx.toast('아직 추가할 플레이오프 경기가 없어요.'); return; }
    A.poBusy = true; ctx.render();
    ctx.remote().tStaffPo(ctx.token(), t.id, news, t.rev || 0).then(function () {
      A.poBusy = false; ctx.toast('플레이오프 경기를 추가했어요.'); return TApp.load();
    }, function (e) {
      A.poBusy = false; if (e && e.code === 'unauthorized') ctx.adminExpired();
      ctx.toast(e && e.code === 'conflict' ? '다른 곳에서 먼저 바꿨어요. 새로 불러왔으니 다시 눌러 주세요.' : '저장하지 못했어요.'); TApp.load(); ctx.render();
    });
  });
  // 담당 조: A.focus(누른 칩) → 없으면 도우미가 뛰는 조 → 참가자 아니면 전체
  function groupById(s, gid) { return (s.groups || []).filter(function (g) { return g.id === gid; })[0] || null; }
  function focusOf(s, ctx) {
    if (A.focus && (A.focus === 'all' || groupById(s, A.focus))) return A.focus;
    var f = TT().staffFocus(s, ctx.ui && ctx.ui.me);
    return f ? f.group : 'all';
  }
  function focusBar(ctx, s, fc, fCourts) {
    // 12/18 김형준 "탭 코트순으로 닭 랍 소, 전체랑 각 조 위아래 바꿔"
    var esc = ctx.esc, gs = (s.groups || []).filter(function (g) { return TT().gCourts(g).length; }).slice().sort(function (a, b) { return Math.min.apply(null, TT().gCourts(a)) - Math.min.apply(null, TT().gCourts(b)); });
    // 12/18 10:41 김형준 "담당 닭갈비 말고 1코트, 2코트, 3·4코트로": 칩·제목은 코트 번호(조 얼굴은 그대로)
    var cl = function (g) { return TT().gCourts(g).join('·') + '코트'; };
    return '<div class="tl-focus"><span class="tl-focus-h">🎙 담당' + (fCourts ? ' <b>' + fCourts.join('·') + '코트</b>' : ' <b>전체</b>') + '</span><div class="tl-focus-all"><button data-act="t-l-focus" data-g="all" aria-pressed="' + (fc === 'all') + '">전체 코트</button></div><div class="chips">' +
      gs.map(function (g) { return '<button data-act="t-l-focus" data-g="' + esc(g.id) + '" aria-pressed="' + (fc === g.id) + '">' + (gFace(ctx, s, g.id, true) || dot(s, g.id)) + esc(cl(g)) + '</button>'; }).join('') + '</div></div>';
  }
  // 12/17 '옮기기': 위·아래 한 칸, 다른 코트의 다음 경기로
  function mvBar(ctx, t, m, no, i, n) {
    var esc = ctx.esc, id = esc(m.id), dis = A.mvBusy ? ' disabled' : '';
    var others = (t.courts || []).filter(function (c) { return +c !== +no; });
    return '<div class="tl-mvbar"><div class="row">' +
      '<button class="btn sm" data-act="t-l-mv" data-m="' + id + '" data-c="' + no + '" data-d="top"' + (i === 0 ? ' disabled' : dis) + '>⤒ 맨 위로</button>' +   // 12/18 외부 검토: 여러 칸 한 번에
      '<button class="btn sm" data-act="t-l-mv" data-m="' + id + '" data-c="' + no + '" data-d="-1"' + (i === 0 ? ' disabled' : dis) + '>▲ 위로</button>' +
      '<button class="btn sm" data-act="t-l-mv" data-m="' + id + '" data-c="' + no + '" data-d="1"' + (i === n - 1 ? ' disabled' : dis) + '>▼ 아래로</button></div>' +
      (others.length ? '<p class="small muted">다른 코트 다음 경기로</p><div class="row">' + others.map(function (c) {
        return '<button class="btn sm" data-act="t-l-mvc" data-m="' + id + '" data-to="' + c + '"' + dis + '>' + c + '코트로</button>';
      }).join('') + '</div>' : '') + '</div>';
  }
  var MV_ERR = { conflict: '다른 사람이 먼저 바꿨어요. 새로 불러왔으니 다시 해 주세요.', match_in_play: '이미 시작한 경기는 못 옮겨요.', not_open: '공개된 대회가 아니에요.',
    bad_court: '없는 코트예요.', bad_ids: '순서가 맞지 않아요. 새로 불러왔어요.', PGRST202: '서버 준비 전이에요. 돼장에게 말해 주세요.' };
  function sendQueue(ctx, court, order, move) {
    var t = cur(); if (!t || A.mvBusy) return;
    if (!ctx.remote().tStaffQueue) return;
    A.mvBusy = true;
    ctx.remote().tStaffQueue(ctx.token(), t.id, +court, order, move || null, t.rev).then(function () {
      A.mvBusy = false; A.mv = null; ctx.toast(move ? court + '코트 다음 경기로 보냈어요.' : '순서를 바꿨어요.'); return TApp.load();
    }, function (e) {
      A.mvBusy = false;
      var code = e && e.code;
      if (code === 'unauthorized') { ctx.adminExpired(); ctx.toast('도우미 로그인을 다시 확인해 주세요.'); return; }
      ctx.toast(MV_ERR[code] || '저장하지 못했어요 (' + (code || '오류') + ').');
      if (code === 'conflict' || code === 'bad_ids') TApp.load();
    });
  }
  TApp.act('t-l-dtab', function (el, ev, ctx) { A.doneG = el.getAttribute('data-g'); ctx.render(); });
  TApp.act('t-l-focus', function (el, ev, ctx) { A.focus = el.getAttribute('data-g'); A.mv = null; ctx.render(); });
  TApp.act('t-l-mvopen', function (el, ev, ctx) { var m = el.getAttribute('data-m'); A.mv = A.mv === m ? null : m; ctx.render(); });
  TApp.act('t-l-mv', function (el, ev, ctx, st) {
    var t = cur(); if (!t) return;
    var d = el.getAttribute('data-d'), r = TT().moveInQueue(t.setup, st.live, +el.getAttribute('data-c'), el.getAttribute('data-m'), d === 'top' ? 'top' : +d);
    if (r.err) { ctx.toast(r.err === 'in_play' ? '이미 시작한 경기는 못 옮겨요.' : '더 옮길 수 없어요.'); return; }
    sendQueue(ctx, el.getAttribute('data-c'), r.order, null);
  });
  TApp.act('t-l-mvc', function (el, ev, ctx, st) {
    var t = cur(); if (!t) return;
    var to = +el.getAttribute('data-to'), mid = el.getAttribute('data-m'), r = TT().moveToCourt(t.setup, st.live, mid, to);
    if (r.err) { ctx.toast(r.err === 'in_play' ? '이미 시작한 경기는 못 옮겨요.' : '이미 그 코트 경기예요.'); return; }
    sendQueue(ctx, to, r.order, mid);
  });
  // 코트 칸의 '다음' 줄: 예약(도우미가 정함) 또는 자동(그 코트 순서). free: 빈 코트면 태블릿 없이 여기서 바로 시작하는 버튼도
  // 다른 코트 경기 당겨오기(12/14 김형준): 이 코트가 비었는데 할 경기가 없거나 못 하면, 밀린 코트의 지금 바로 할 수 있는 경기를 여기서 시작
  // act: 도우미 진행 화면 't-l-start'(data-c 이 코트), 태블릿 't-l-tstart'(태블릿 코트)
  function pullBox(ctx, s, st, court, act) {
    var t = cur(), esc = ctx.esc, now = api.clock();
    var ps = TT().pullable(s, st.live, st.away, court, { courts: (t && t.courts) || [1, 2, 3], now: now, startMs: startOf(t) });
    if (!ps.length) return '';
    return '<div class="tl-pull"><p class="tl-pull-h">다른 코트 경기 당겨오기</p><div class="tl-pull-list">' + ps.map(function (p) {
      var m = p.m;
      return '<div class="tl-pull-r" style="' + gVar(s, m.group) + '">' + (gFace(ctx, s, m.group, true) || dot(s, m.group)) +
        '<span class="tl-pull-t"><small><b>' + p.from + '코트 ' + (p.pos === 1 ? '다음' : p.pos + '번째') + '</b> · ' + gTag(ctx, s, m.group) + ' ' + stageLabel(m) + ' · 남은 ' + p.left + '경기</small><br>' + vs(ctx, s, m) + '</span>' +
        '<button class="tl-put" data-act="' + act + '" data-m="' + esc(m.id) + '"' + (act === 't-l-start' ? ' data-c="' + court + '"' : '') + (st.busy[m.id] ? ' disabled' : '') + '>이 코트에서 시작</button></div>';
    }).join('') + '</div></div>';
  }
  function nextBox(ctx, s, st, c, free) {
    var n = c.next, esc = ctx.esc;
    if (!n) return free ? '<p class="small muted">이 코트 순서에 남은 경기가 없어요.</p>' : '';
    var m = n.m;
    return '<div class="tl-sug' + (n.reserved ? ' resv' : '') + '">' + (gFace(ctx, s, m.group) || dot(s, m.group)) + '<span class="tl-sug-t"><b>다음</b> ' +
      stageLabel(m) + '<br>' + vs(ctx, s, m) + ' ' + refHint(ctx, s, st.live, m, c.no) +   // 12/18 "다음 랍스터 1번째에서 랍스터 제거"(얼굴로 조 구분)
      (n.why ? '<span class="tl-why">' + esc(whyLines(n, s, ctx.pm()).join(' · ')) + '</span>' : '') + '</span><span class="tl-sug-b">' +
      '</span></div>';
  }
  // 자리 비움: 대회 참가자 중 늦음·못 옴 (12/17 22:22 김형준 "그냥 늦음을 도우미와 각 개인이 누를 수 있게, 도착하면 ×" → 15분·30분 뺌. 12/17 "레슨은 필요없음" → 레슨 버튼 뺌. 예전에 저장된 'away'는 표시만 '레슨'으로)
  // 12/18 09:38 김형준 "못 옴은 필요 없고 늦음만" → 이름을 한 번 누르면 늦음(고르기 단계 없앰). 외부 검토 반영: 담당 조를 고르면 그 조 사람만
  function awayBox(ctx, st, t, fc) {
    var s = t.setup, pm = ctx.pm(), esc = ctx.esc;
    var gOfE = {}; (s.teams || []).forEach(function (tm) { (tm.e || []).forEach(function (eid) { gOfE[eid] = tm.group; }); });
    var seen = {}, ents = (s.entrants || []).filter(function (e) {
      if (!e.player_id || (fc && fc !== 'all' && gOfE[e.id] !== fc) || seen[e.player_id]) return false;
      seen[e.player_id] = 1; return true;
    });
    var awayIds = ents.map(function (e) { return e.player_id; }).filter(function (pid) { return st.away[pid]; });
    var out = '<section class="card tl-away" data-n="' + awayIds.length + '"><div class="tl-ab-head"><h3>늦은 사람 <span class="num muted">' + awayIds.length + '</span></h3><button class="btn sm" data-act="t-l-av-add">' + (A.avAdd ? '닫기' : '+ 추가') + '</button></div>' +
      (awayIds.length ? '<div class="tl-ab-list">' + awayIds.map(function (pid) {
        return '<span class="tl-ab-chip late"><b>' + esc(playerName(pm, pid)) + '</b> 늦음' +
          '<button data-act="t-l-av" data-p="' + esc(pid) + '" data-st="here" aria-label="' + esc(playerName(pm, pid)) + ' 도착">×</button></span>';
      }).join('') + '</div>' : A.avAdd ? '' : '<p class="small muted">모두 있어요</p>');
    if (A.avAdd) {
      var here = ents.filter(function (e) { return !st.away[e.player_id]; }).sort(function (x, y) {
        return gIdx(s, gOfE[x.id]) - gIdx(s, gOfE[y.id]) || playerName(pm, x.player_id).localeCompare(playerName(pm, y.player_id), 'ko');
      });
      out += '<p class="small muted">누르면 늦음으로 표시돼요</p><div class="chips tl-ab-att">' + here.map(function (e) {
        return '<button data-act="t-l-av" data-p="' + esc(e.player_id) + '" data-st="late">' + dot(s, gOfE[e.id]) + esc(playerName(pm, e.player_id)) + '</button>';
      }).join('') + '</div>';
    }
    return out + '</section>';
  }
  var AV_ERR = { not_today: '대회 당일에만 표시할 수 있어요.', not_attending: '대회 참가자가 아니에요.', bad_minutes: '시간이 잘못됐어요.', unauthorized: '관리 권한을 다시 확인했어요. 한 번 더 해 주세요.', network: '인터넷 연결을 확인해 주세요.' };
  function noop() { }

  TApp.act('t-l-start', function (el, ev, ctx) {
    var id = el.getAttribute('data-m'), c = +el.getAttribute('data-c');
    A.pick = null;
    TApp.action('start', id, { court: c }).then(function () { ctx.toast(c + '코트에 넣었어요.'); }, noop);
  });
  TApp.act('t-l-cancel-ask', function (el, ev, ctx) { A.ask = { kind: 'cancel', m: el.getAttribute('data-m') }; ctx.render(); });
  TApp.act('t-l-fin-ask', function (el, ev, ctx) { A.ask = { kind: 'fin', m: el.getAttribute('data-m') }; ctx.render(); });
  TApp.act('t-l-ask-no', function (el, ev, ctx, st) {
    if (st.ref) { var r = curRef(ctx, st); if (r && r.key) A.dismissed[st.ref] = r.key; }   // 점수판: 같은 점수에선 다시 안 물음
    A.ask = null; ctx.render();
  });
  TApp.act('t-l-cancel', function (el, ev, ctx) {
    A.ask = null;
    TApp.action('cancel', el.getAttribute('data-m')).then(function () { ctx.toast('코트에서 뺐어요.'); }, noop);
  });
  TApp.act('t-l-fin', function (el, ev, ctx) {
    TApp.action('finish', el.getAttribute('data-m')).then(function () { A.ask = null; ctx.render(); }, noop);
  });
  TApp.act('t-l-done', function (el, ev, ctx) { A.doneOpen = !A.doneOpen; ctx.render(); });
  TApp.act('t-l-av-add', function (el, ev, ctx) { A.avAdd = !A.avAdd; A.avPick = ''; ctx.render(); });
  TApp.act('t-l-av', function (el, ev, ctx) {
    var t = cur(); if (!t) return;
    var pid = el.getAttribute('data-p'), s = el.getAttribute('data-st'), min = +el.getAttribute('data-min') || null;
    ctx.remote().adminSetAvailability(ctx.token(), t.date, pid, s, min).then(function () {
      A.avPick = ''; return TApp.refreshLive();   // 12/18 추가 목록은 열어 둠(여러 명 연달아 표시)
    }, function (e) {
      if (e && e.code === 'unauthorized') ctx.adminExpired();
      ctx.toast(AV_ERR[e && e.code] || '저장하지 못했어요.');
    });
  });
  // 점수판 열기: 닫으면 지금 화면으로 돌아오게 기억하고 공통 t-ref로
  TApp.act('t-l-ref', function (el, ev, ctx, st) {
    if (st.view && st.view !== 'ref') st.back = st.view;
    TApp.onAct('t-ref', el, ev);
  });

  // ---------- 2. 점수 고치기 ----------
  // 12/18 21:05 김형준 "완료된 경기 시드별 정렬 및 최신순": 조 순서 → 최근에 끝난 경기 먼저(finished_at은 ISO 글자라 Date.parse)
  function doneOrder(s, live, list) {
    var tm = function (id) { var L = live[id] || {}, v = L.finished_at; return typeof v === 'number' ? v : (Date.parse(v) || 0); };
    return list.slice().sort(function (x, y) { return gIdx(s, x.group) - gIdx(s, y.group) || tm(y.id) - tm(x.id); });
  }
  // 12/18 21:09 김형준 "메뉴 탭으로": 완료·점수 고치기 목록을 조 탭으로. 기본 = 고른 탭 → 담당 조 → 끝난 경기가 있는 첫 조
  function doneTabs(ctx, s, done) {
    var gs = byCourtGroups(s), cnt = {}; done.forEach(function (m) { cnt[m.group] = (cnt[m.group] || 0) + 1; });
    var f = A.doneG && groupById(s, A.doneG) ? A.doneG : null;
    if (!f) { var fo = focusOf(s, ctx); f = fo !== 'all' && groupById(s, fo) ? fo : null; }
    if (!f) { var first = gs.filter(function (g) { return cnt[g.id]; })[0] || gs[0]; f = first ? first.id : null; }
    var bar = '<div class="tl-dtabs" role="group" aria-label="조">' + gs.map(function (g) {
      return '<button class="tl-dtab' + (g.id === f ? ' on' : '') + '" data-act="t-l-dtab" data-g="' + ctx.esc(g.id) + '" aria-pressed="' + (g.id === f) + '">' + (gFace(ctx, s, g.id) || '') + ctx.esc(String(g.name).replace(/^\d+시드\s*/, '')) + ' <span class="num">' + (cnt[g.id] || 0) + '</span></button>';
    }).join('') + '</div>';
    return { bar: bar, g: f, list: done.filter(function (m) { return m.group === f; }) };
  }
  function byCourtGroups(s) { return (s.groups || []).slice().sort(function (x, y) { return gIdx(s, x.id) - gIdx(s, y.id); }); }
  function doneHead(ctx, s, prev, m) {   // 조가 바뀌는 곳에 머리 줄
    if (prev && prev.group === m.group) return '';
    var g = (s.groups || []).filter(function (x) { return x.id === m.group; })[0];
    return '<p class="tl-dgh" style="' + gVar(s, m.group) + '">' + (gFace(ctx, s, m.group) || dot(s, m.group)) + ctx.esc(g ? g.name : '') + ' <small class="muted">최근 끝난 순</small></p>';
  }
  function edErr(m) { return TT().earlyScoreError(m, A.ea, A.eb); }   // 12/18 20:45·20:54 결과 넣기·점수 고치기 모두 목표 점수 아래도(비기면 안 됨)
  function edMsg(m) {
    var e = edErr(m);
    return e ? scoreErrText(e, m, A.ea, A.eb) : A.ea + ' : ' + A.eb + ' 저장할 수 있어요';
  }
  view('score', function (ctx, st) {
    if (!TApp.isStaff()) return staffOnly();
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc;
    var m = A.editMatch && findM(s, A.editMatch), L = m && st.live[m.id];
    var isNew = !!(A.editNew && m && (!L || L.status !== 'done'));   // 12/18 수기 결과 넣기(아직 안 끝난 경기)
    var head = '<div class="tl-sh"><h2>' + (isNew ? '결과 넣기' : '점수 고치기') + '</h2><button class="btn sm" data-act="t-go" data-v="progress">‹ 경기 진행</button></div>';
    if (!isNew && (!m || !L || L.status !== 'done')) {
      A.editMatch = null;
      var ms = s.matches || [];
      var playing = ms.filter(function (x) { return st.live[x.id] && st.live[x.id].status === 'playing'; });
      var dAll = doneOrder(s, st.live, ms.filter(function (x) { return st.live[x.id] && st.live[x.id].status === 'done'; })), dT2 = doneTabs(ctx, s, dAll), done = dT2.list;
      return '<section class="card tl-score">' + head + '<p class="small muted">끝난 경기를 골라 점수를 고쳐요. 진행 중인 경기는 점수판에서 고쳐요.</p>' +
        (playing.length ? '<h3>진행 중</h3>' + playing.map(function (x) {
          var L2 = st.live[x.id];
          return '<div class="tl-row">' + dot(s, x.group) + '<span class="tl-no num">' + L2.court + '코트</span><span class="tl-t">' + vs(ctx, s, x) + '</span><b class="num tl-dsc">' + L2.score_a + ':' + L2.score_b + '</b>' +
            '<button class="btn sm" data-act="t-l-ref" data-m="' + esc(x.id) + '">점수판</button></div>';
        }).join('') : '') +
        '<h3>끝난 경기 <span class="num muted">' + dAll.length + '</span></h3>' + (dAll.length ? dT2.bar : '') +
        (done.length ? done.map(function (x) {
          var L2 = st.live[x.id];
          return '<button class="tl-row" data-act="t-l-edit" data-m="' + esc(x.id) + '">' + dot(s, x.group) + '<span class="tl-no num">' + stageLabel(x) + '</span><span class="tl-t">' + vs(ctx, s, x) + '</span><b class="num tl-dsc">' + L2.score_a + ':' + L2.score_b + '</b><span class="tl-go" aria-hidden="true">›</span></button>';
        }).join('') : '<p class="small muted">아직 끝난 경기가 없어요.</p>') + '</section>';
    }
    var tg = m.target || 21, err = edErr(m);
    var side = function (k) {
      var v = k === 'a' ? A.ea : A.eb, o = k === 'a' ? A.eb : A.ea, win = v === tg && o !== tg;
      return '<div class="tl-side' + (win ? ' win' : '') + '"><button class="tl-side-h" data-act="t-l-ed-win" data-side="' + k + '" aria-pressed="' + win + '"><span class="tl-wl">' + (win ? '이김' : '이긴 팀이면 누르기') + '</span>' +
        '<span class="tl-sn">' + esc(teamName(s, pm, m[k])) + '</span></button>' +
        '<div class="tl-stp"><button data-act="t-l-ed-step" data-side="' + k + '" data-d="-1" aria-label="1점 빼기">−</button>' +
        '<input id="tl-ed-' + k + '" class="num" type="number" inputmode="numeric" min="0" max="' + tg + '" value="' + (v == null ? '' : v) + '" aria-label="' + esc(teamName(s, pm, m[k])) + ' 점수">' +
        '<button data-act="t-l-ed-step" data-side="' + k + '" data-d="1" aria-label="1점 더하기">+</button></div></div>';
    };
    return '<section class="card tl-edit" style="' + gVar(s, m.group) + '">' + head +
      '<div class="tl-eh">' + (gFace(ctx, s, m.group) || dot(s, m.group)) + '<b>' + esc(gLabel(s, m.group)) + ' ' + stageLabel(m) + '</b><span class="small muted">' + tg + '점 · 듀스 없음' + (m.start_a || m.start_b ? ' · ' + (m.start_a || 0) + ':' + (m.start_b || 0) + ' 시작' : '') + '</span></div>' +
      (isNew ? '<p class="small muted">수기 점수판 결과를 넣으면 바로 끝난 경기가 돼요' + (A.editCourt ? ' (' + A.editCourt + '코트)' : '') + '. 목표 점수가 안 돼도 이긴 팀 점수가 더 높으면 끝낼 수 있어요.</p>' : '') +
      '<p class="small muted">이긴 팀을 누르면 ' + tg + '점이 채워져요. 진 팀 점수만 맞춰 주세요.</p>' +
      '<div class="tl-sides">' + side('a') + side('b') + '</div>' +
      '<p id="tl-ed-msg" class="tl-ed-msg ' + (err ? 'bad' : 'ok') + '" role="status">' + esc(edMsg(m)) + '</p>' +
      '<div class="tl-ed-btns"><button id="tl-ed-save" class="btn tl-gold" data-act="t-l-ed-save"' + (err ? ' disabled' : '') + '>저장</button><button class="btn" data-act="t-l-ed-cancel">취소</button></div></section>';
  });
  TApp.act('t-l-edit', function (el, ev, ctx, st) {
    var id = el.getAttribute('data-m'), L = st.live[id];
    A.editMatch = id; A.editNew = false; A.editCourt = null; A.ea = L ? L.score_a : 0; A.eb = L ? L.score_b : 0;
    if (st.view !== 'score') TApp.go('score'); else ctx.render();
  });
  function paperIsOn(ctx) { try { return !!(ctx.ls && ctx.ls.get('ddw-paper') === '1'); } catch (e) { return false; } }
  TApp.act('t-l-paper-tg', function (el, ev, ctx) {
    var on = !paperIsOn(ctx);
    try { if (ctx.ls.set) ctx.ls.set('ddw-paper', on ? '1' : '0'); } catch (e) { }
    if (on) ctx.toast('코트 칸에 \'수기 결과 넣기\'가 생겼어요.');
    ctx.render();
  });
  TApp.act('t-l-paper', function (el, ev, ctx, st) {
    var id = el.getAttribute('data-m'), L = st.live[id], t = cur(), m = t && findM(t.setup, id); if (!m || !TApp.isStaff()) return;
    A.editMatch = id; A.editNew = true; A.editCourt = +el.getAttribute('data-c') || null;
    A.ea = L && L.status === 'playing' ? L.score_a : (m.start_a || 0); A.eb = L && L.status === 'playing' ? L.score_b : (m.start_b || 0);
    if (st.view !== 'score') TApp.go('score'); else ctx.render();
  });
  TApp.act('t-l-ed-cancel', function (el, ev, ctx) { A.editMatch = null; A.editNew = false; ctx.render(); });
  TApp.act('t-l-ed-step', function (el, ev, ctx) {
    var k = el.getAttribute('data-side') === 'b' ? 'eb' : 'ea', d = +el.getAttribute('data-d');
    A[k] = Math.max(0, Math.min(99, (A[k] || 0) + d)); ctx.render();
  });
  TApp.act('t-l-ed-win', function (el, ev, ctx) {
    var t = cur(), m = t && findM(t.setup, A.editMatch); if (!m) return;
    var tg = m.target || 21, w = el.getAttribute('data-side') === 'b' ? 'eb' : 'ea', l = w === 'ea' ? 'eb' : 'ea';
    var was = A[w];   // 이긴 팀을 바꾸면 점수를 서로 바꿈(21:10 → 10:21)
    A[w] = tg; if (A[l] == null || A[l] >= tg) A[l] = was != null && was < tg ? was : tg - 1;
    ctx.render();
  });
  TApp.act('t-l-ed-save', function (el, ev, ctx) {
    var t = cur(), m = t && findM(t.setup, A.editMatch); if (!m) return;
    var e = edErr(m);
    if (e) { ctx.toast(scoreErrText(e, m, A.ea, A.eb)); return; }
    var L = TApp.st.live[m.id];
    if (A.editNew && (!L || L.status !== 'done')) {
      ctx.remote().tStaffResult(ctx.token(), t.id, m.id, A.ea, A.eb, A.editCourt).then(function () {
        A.editMatch = null; A.editNew = false; ctx.toast('결과를 넣었어요.'); TApp.go('progress'); return TApp.load();
      }, function (e) {
        if (e && e.code === 'unauthorized') ctx.adminExpired();
        ctx.toast(e && e.code === 'already_done' ? '이미 끝난 경기예요. 완료 목록에서 점수 고치기로 바꿔 주세요.' : e && e.code === 'bad_score' ? scoreErrText('bad_score', m, A.ea, A.eb) : '저장하지 못했어요. 인터넷 연결을 확인해 주세요.');
        TApp.load(); ctx.render();
      });
      return;
    }
    if (TT().finalScoreError(m, A.ea, A.eb)) {   // 12/18 20:54 목표 점수 아래로 고치기 → 도우미 전용 서버 함수
      ctx.remote().tStaffEdit(ctx.token(), t.id, m.id, A.ea, A.eb).then(function () {
        A.editMatch = null; ctx.toast('점수를 고쳤어요.'); ctx.render(); return TApp.load();
      }, function (e) {
        if (e && e.code === 'unauthorized') ctx.adminExpired();
        ctx.toast(e && e.code === 'bad_score' ? scoreErrText('tie', m, A.ea, A.eb) : '저장하지 못했어요. 인터넷 연결을 확인해 주세요.');
        TApp.load(); ctx.render();
      });
      return;
    }
    TApp.action('edit', m.id, { a: A.ea, b: A.eb }).then(function () { A.editMatch = null; ctx.toast('점수를 고쳤어요.'); ctx.render(); }, noop);
  });
  // 입력칸: 상태에만 담고, 다시 그리지 않고 안내 문구·저장 버튼만 바꿈
  TApp.input(function (ev) {
    var id = ev.target && ev.target.id;
    if (id !== 'tl-ed-a' && id !== 'tl-ed-b') return;
    var n = parseInt(ev.target.value, 10);
    A[id === 'tl-ed-a' ? 'ea' : 'eb'] = isNaN(n) ? null : n;
    var t = cur(), m = t && findM(t.setup, A.editMatch);
    if (!m || typeof document === 'undefined' || !document.getElementById) return;
    var msg = document.getElementById('tl-ed-msg'), btn = document.getElementById('tl-ed-save'), e = edErr(m);
    if (msg) { msg.textContent = edMsg(m); msg.className = 'tl-ed-msg ' + (e ? 'bad' : 'ok'); }
    if (btn) btn.disabled = !!e;
  });

  // ---------- 3. 심판 점수판 ----------
  // 누름은 바로 화면에 +1(낙관적)하고 줄을 세워 하나씩 보냄. 서버가 받은 누름(version이 올라감)은 줄에서 빠짐
  function livePending(L) { return A.queue.filter(function (p) { return !(p.v != null && L && L.version > p.v); }); }
  function curRef(ctx, st) {
    var t = cur(), m = t && findM(t.setup, st.ref), L = m && st.live[m.id];
    if (A.qm !== st.ref) { A.queue = []; A.qm = st.ref; A.swap = TApp.tablet() ? tLeft(ctx, st.ref) === 'b' : false; A.sending = false; }
    var me = TApp.me();
    return refModel(m, L, { me: me, staff: TApp.isStaff(), entrant: TApp.isEntrant(t, me), tablet: !!TApp.tablet(), pending: livePending(L), dismissed: A.dismissed[st.ref] });
  }
  function pump(ctx) {
    if (A.sending || !A.queue.length) return;
    var id = A.qm, p = A.queue[0], L = TApp.st.live[id];
    A.sending = true; p.v = L ? L.version : null;
    TApp.action('point', id, { side: p.side, delta: p.delta }).then(function () {
      A.sending = false; if (A.qm !== id) return;
      A.queue.shift(); ctx.render(); pump(ctx);
    }, function (e) {
      A.sending = false; if (A.qm !== id) return;
      if (e && e.code === 'busy') { p.v = null; setTimeout(function () { pump(ctx); }, 150); return; }   // 심판 맡기 요청과 겹침 → 잠깐 뒤 다시
      A.queue = []; ctx.render();   // 오류 문구·최신 점수 다시 읽기는 TApp.action이 함
    });
  }
  view('ref', function (ctx, st) {
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc;
    var m = findM(s, st.ref), L = m && st.live[m.id], r = curRef(ctx, st);
    var tab = TApp.tablet(), staff = !tab && TApp.isStaff();
    var close = tab ? '' : '<button class="tl-tb tl-x" data-act="t-ref-close" aria-label="점수판 닫기">✕ 닫기</button>';
    if (r.mode === 'none') return '<div class="tl-ref tl-ref-msg"><p>코트에 들어간 경기가 아니에요.</p><p class="small">돼장·도우미가 코트에 넣으면 점수판을 쓸 수 있어요.</p>' + close + '</div>';
    var nm = function (k) { return esc(teamName(s, pm, m[k], ' · ')); };
    var info = gTag(ctx, s, m.group) + ' · ' + stageLabel(m);
    if (r.mode === 'done') {
      return '<div class="tl-ref tl-ref-done"><p class="tl-dn-h">끝났어요</p><p class="tl-dn-info">' + info + '</p>' +
        '<div class="tl-dn-sc"><span class="s-a' + (r.winner === 'a' ? ' win' : '') + '">' + nm('a') + '</span><b class="num">' + r.a + ' : ' + r.b + '</b><span class="s-b' + (r.winner === 'b' ? ' win' : '') + '">' + nm('b') + '</span></div>' +
        '<p><b>' + nm(r.winner) + '</b> 이겼어요. 순위에 바로 반영돼요.</p>' + close + '</div>';
    }
    if (r.auto && !A.claimed[m.id]) {   // 처음 열면 내가 심판 (참가 회원, 한 번만)
      A.claimed[m.id] = true;
      setTimeout(function () { TApp.action('claim', m.id).catch(noop); }, 0);
    }
    var me = TApp.me(), mine = r.mode === 'mine';
    var sides = A.swap ? ['b', 'a'] : ['a', 'b'];
    var halves = sides.map(function (k, pos) {
      var sc = k === 'a' ? r.a : r.b;
      return '<div class="tl-half s-' + k + '">' +
        '<button class="tl-plus" data-act="t-l-pt" data-side="' + k + '" data-d="1"' + (r.plus[k] ? '' : ' disabled') + ' aria-label="' + nm(k) + ' 1점 더하기, 지금 ' + sc + '점">' +
        '<span class="tl-nm">' + nm(k) + '</span><b class="tl-sc num">' + sc + '</b></button>' +
        '<button class="tl-minus ' + (pos ? 'pos-r' : 'pos-l') + '" data-act="t-l-pt" data-side="' + k + '" data-d="-1"' + (r.minus[k] ? '' : ' disabled') + ' aria-label="' + nm(k) + ' 1점 빼기"><b>−1</b><small>잘못<br>눌렀을 때</small></button></div>';
    }).join('');
    var askFin = A.ask && A.ask.kind === 'fin' && A.ask.m === m.id;
    var posAsk = '<div class="tl-ask tl-tpos" role="alertdialog" aria-label="팀 위치 확인"><p><b>팀 위치 확인</b> · 실제 코트와 같은지 봐 주세요</p><div class="tl-tpos-row">' +
      sides.map(function (k, i) { return '<span class="tl-tpos-tm s-' + k + '"><small>' + (i ? '오른쪽' : '왼쪽') + '</small>' + nm(k) + '</span>'; }).join('') + '</div>' +
      '<div class="tl-ask-b"><button class="btn" data-act="t-l-swap">⇄ 바꾸기</button><button class="btn tl-gold" data-act="t-l-tpos-ok">맞아요</button></div></div>';
    var ask = r.ask || (mine && askFin) ? '<div class="tl-ask" role="alertdialog" aria-label="경기 끝내기">' +
      (r.lead ? '<p><b>' + nm(r.lead) + '</b> ' + r.target + '점! 경기를 끝낼까요?</p>' : '<p>아직 ' + r.target + '점이 안 됐어요. 한쪽이 ' + r.target + '점이 되면 끝낼 수 있어요.</p>') +
      '<div class="tl-ask-b">' + (r.lead ? '<button class="btn" data-act="t-l-pt" data-side="' + r.lead + '" data-d="-1">−1 잘못 눌렀어요</button>' : '') +
      '<button class="btn" data-act="t-l-ask-no" data-v="ref">취소</button>' +
      (r.lead ? '<button class="btn tl-gold" data-act="t-l-fin" data-m="' + esc(m.id) + '"' + (r.canFinish ? '' : ' disabled') + '>' + (r.pending ? '보내는 중…' : '경기 끝내기') + '</button>' : '') + '</div></div>' : '';
    var who = tab ? '심판 태블릿 · 한쪽이 ' + r.target + '점이 되면 끝낼지 물어봐요'
      : mine ? '내가 심판 · 한쪽이 ' + r.target + '점이 되면 끝낼지 물어봐요'
      : r.mode === 'claim' ? (r.auto ? '심판으로 들어가는 중…' : '심판이 아직 없어요 · 맡으려면 오른쪽 버튼')
      : r.referee ? '심판: ' + esc(playerName(pm, r.referee)) + ' · 보기만 해요' : '심판이 아직 없어요 · 보기만 해요';
    return '<div class="tl-ref ' + r.mode + '"' + (L ? ' data-court="' + L.court + '"' : '') + '>' +
      // 12/18 11:33 김형준 "중간에 코트 바꾸니 코트 스위치 버튼도 중앙에": 두 팀 칸 사이 가운데(아래 막대에선 뺌)
      '<div class="tl-halves">' + halves + '<button class="tl-swapc" data-act="t-l-swap" aria-pressed="' + A.swap + '" aria-label="코트 바꾸기">⇄<small>코트<br>바꾸기</small></button>' +
      (tab ? '<button class="tl-tback" data-act="t-l-tback" aria-label="뒤로 (점수는 저장돼 있어요)">‹ 뒤로</button>' : '') + '</div>' +   // 12/18 14:29 태블릿 왼쪽 위 뒤로가기
      '<p class="tl-rot" aria-hidden="true">폰을 가로로 돌려 주세요</p>' + (function (pop) { return pop ? '<div class="tl-dim" aria-hidden="true"></div>' + pop : ''; })(tab && mine && !tLeft(ctx, m.id) ? posAsk : ask) +
      '<div class="tl-rbar">' + close +
      '<span class="tl-who">' + (L ? L.court + '코트 · ' : '') + info + ' · ' + who + '</span>' +
      (staff && !mine && r.referee && r.referee !== me ? '<button class="tl-tb" data-act="t-l-claim" data-m="' + esc(m.id) + '">내가 이어서 맡기</button>' : '') +
      (tab ? '' : mine ? '<button class="tl-tb" data-act="t-l-release" data-m="' + esc(m.id) + '">심판 놓기</button>'
        : staff && r.referee ? '<button class="tl-tb" data-act="t-l-release" data-m="' + esc(m.id) + '">심판 비우기</button>' : '') +
      (r.mode === 'claim' && !r.auto ? '<button class="tl-tb" data-act="t-l-claim" data-m="' + esc(m.id) + '">내가 심판 맡기</button>' : '') +
      '<button class="tl-tb tl-fin" data-act="t-l-fin-ask" data-m="' + esc(m.id) + '"' + (mine ? '' : ' disabled') + '>경기 끝내기</button></div></div>';
  });
  TApp.act('t-l-pt', function (el, ev, ctx, st) {
    if (!st.ref) return;
    if (TApp.tablet() && !tLeft(ctx, st.ref)) return;   // 팀 위치 확인 전
    var r = curRef(ctx, st), k = el.getAttribute('data-side') === 'b' ? 'b' : 'a', d = +el.getAttribute('data-d') === -1 ? -1 : 1;
    if (r.mode !== 'mine' || !(d === 1 ? r.plus[k] : r.minus[k])) return;
    if (A.queue.length >= QMAX) { ctx.toast('잠깐만요, 점수를 보내는 중이에요.'); return; }
    A.queue.push({ side: k, delta: d, v: null });
    if (d === -1) A.ask = null;
    ctx.render(); pump(ctx);
  });
  TApp.act('t-l-swap', function (el, ev, ctx, st) { A.swap = !A.swap; if (TApp.tablet() && st.ref && tLeft(ctx, st.ref)) setTLeft(ctx, st.ref, A.swap ? 'b' : 'a'); ctx.render(); });
  // 심판 놓기(본인) · 비우기(돼장·도우미): 점수만 보려다 맡은 사람이 자리를 떠도 다른 참가자가 이어서 맡게
  TApp.act('t-l-release', function (el, ev, ctx) { TApp.action('release', el.getAttribute('data-m')).then(function () { ctx.toast('심판 자리를 비웠어요. 다른 참가자가 맡을 수 있어요.'); }, noop); });
  TApp.act('t-l-claim', function (el, ev, ctx) { TApp.action('claim', el.getAttribute('data-m')).then(function () { ctx.toast('이제 내가 심판이에요.'); }, noop); });

  // ---------- 4. 빔프로젝터 (#tv) ----------
  view('tv', function (ctx, st) {
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, v = tvModel(t, st.live, st.res, st.away);
    tickOn(ctx);
    var courts = v.courts.map(function (c) {
      var m = c.m, L = c.L, gid = m ? m.group : c.next ? c.next.group : null;
      // 지금 조 순위(12/8 김형준 "작게라도 각 순위") — 그 조 리그 경기가 하나라도 끝났을 때만, 스페셜은 순위 없음
      var rk = {};
      if (m && gOf(s, m.group).format !== 'special' && s.matches.some(function (x) { return x.group === m.group && !TT().isPo(x) && st.live[x.id] && st.live[x.id].status === 'done'; }))
        TT().standings(s, st.live, m.group).forEach(function (r) { rk[r.team] = r.rank; });
      var tm = function (k) {
        var sc = k === 'a' ? L.score_a : L.score_b, o = k === 'a' ? L.score_b : L.score_a;
        return '<div class="tlv-tm' + (sc > o || (sc === o && sc > 0) ? ' lead' : '') + '"><span class="tlv-nb">' + (rk[m[k]] ? '<span class="tlv-rk num">' + rk[m[k]] + '위</span>' : '') +
          '<span class="tlv-n">' + tvLines(ctx, s, pm, m[k]) + '</span></span><b class="tlv-s num">' + sc + '</b></div>';
      };
      var hot = m ? TT().closeLevel(m, L) : null;
      return '<div class="tlv-court' + (m ? '' : ' idle') + (hot ? ' ' + hot : '') + '"' + (gid ? ' style="' + gVar(s, gid) + '"' : '') + '><div class="tlv-ch"><b class="tlv-cno">' + c.no + '코트</b>' +
        (m ? gFace(ctx, s, m.group) + '<span class="tlv-cg">' + esc(gLabel(s, m.group)) + '</span><span class="tlv-on num">' + stageLabel(m) + '<span class="tq-sr"> 진행 중</span></span>' : '<span class="tlv-cg idle">쉬는 중</span>') + '</div>' +
        (m ? tm('a') + (hot ? '<div class="tlv-fire" role="img" aria-label="' + (hot === 'golden' ? '골든 포인트' : '박빙') + '">' + FLAME + '</div>' : '') + tm('b') : '<div class="tlv-empty">다음 경기를 준비하고 있어요</div>') +
        '<div class="tlv-nx">' + (c.next ? '다음 · ' + stageLabel(c.next) + ' ' + tvVs(ctx, s, pm, c.next) : '다음 경기 없음') + '</div></div>';
    }).join('');
    // 12/18 10:10 김형준 "빔은 순위 상위만": 리그 조는 3위까지(동률 포함), 계단식은 플레이오프 가는 팀까지. 자기 팀 순위는 각자 폰에서
    var sts = v.groups.map(function (gr) {
      var g = gr.g, cut = g.format === 'ladder' && +g.poTeams ? +g.poTeams : g.format === 'q6' ? 6 : 3;
      var shown = gr.rows.filter(function (r, i) { return gr.done ? r.rank <= cut : i < cut; }), rest = gr.rows.length - shown.length;
      var poCap = g.format === 'ladder' || g.format === 'q6' ? ' · 상위 <b class="num">' + cut + '</b>팀 플레이오프' : '';
      return '<div class="tlv-st" style="' + gVar(s, g.id) + '"><div class="tlv-sth">' + gFace(ctx, s, g.id, true) + '<b>' + esc(gLabel(s, g.id)) + '</b><span>' + (TT().FORMAT_NAME[g.format] || '리그') + ' · ' + gr.done + '/' + gr.total + ' 경기 끝' + (gr.po ? ' · 플레이오프' : poCap) + '</span></div>' +
        '<table><thead><tr><th>순위</th><th class="t">팀</th><th>승</th><th>패</th><th>득실</th></tr></thead><tbody>' +
        shown.map(function (r) {
          return '<tr><td class="num">' + (gr.done ? r.rank : '–') + '</td><td class="t">' + esc(teamName(s, pm, r.team)) + '</td><td class="num">' + r.w + '</td><td class="num">' + r.l + '</td>' +
            '<td class="num ' + (r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : '') + '">' + (r.diff > 0 ? '+' + r.diff : r.diff < 0 ? '−' + (-r.diff) : '0') + '</td></tr>';
        }).join('') + '</tbody></table>' + (rest > 0 ? '<p class="tlv-more">외 <b class="num">' + rest + '</b>팀</p>' : '') + '</div>';
    }).join('');
    // 12/16 김형준: 위 제목 줄(대회 이름·리본·실시간·날짜)은 지우고 나머지를 크게 — 이름은 화면 읽기용으로만
    return '<div class="tlv">' + TApp.YE_DECO + '<h1 class="tq-sr">' + esc(t.name) + '</h1>' +
      '<section class="tlv-courts" style="grid-template-columns:repeat(' + Math.max(v.courts.length, 1) + ',minmax(0,1fr))">' + courts + '</section>' +
      // 12/17 김형준 "상자 열 위아래 맞춰주고": 아래 줄(순위 + 우승 예측)을 위 코트 줄과 같은 격자로 — 칸 수가 같으면 열이 맞음
      (function () { var pr = tvPred(ctx, st, s, pm), k = Math.max(v.groups.length + (pr ? 1 : 0), 1);
        return '<div class="tlv-bot" style="grid-template-columns:repeat(' + k + ',minmax(0,1fr))"><section class="tlv-sts">' + sts + '</section>' + pr + '</div>'; })() + '</div>';
  });
  // 빔 '다음' 줄: 두 줄로 넘어가도 팀 이름 중간에서 안 끊기게 팀마다 묶음
  function tvVs(ctx, s, pm, m) { var esc = ctx.esc; return '<span class="tlv-nt">' + esc(teamName(s, pm, m.a)) + '</span> <i>vs</i> <span class="tlv-nt">' + esc(teamName(s, pm, m.b)) + '</span>'; }
  // 빔 코트 칸 팀 이름: 한 사람씩 줄 바꿈(12/16 크게 — '조영재 · 전철민'이 한 줄이면 잘림). 팀 이름(name)이 있으면 그것 한 줄
  function tvLines(ctx, s, pm, tid) {
    var t = byId(s.teams, tid), esc = ctx.esc;
    if (!t || t.name) return '<span class="tlv-p">' + esc(t ? t.name : '?') + '</span>';
    return (t.e || []).map(function (eid) { return '<span class="tlv-p">' + esc(entName(s, pm, eid)) + '</span>'; }).join('');
  }
  // 12/16 우승 예측(김형준 12/14 "빔프 오른쪽에 예측 성공 유력 1. 박** 2. 김** … 어느 정도 경기가 진행된 이후에")
  // 마감 전: 참여 인원 / 마감 뒤 리그 절반 전: 안내만 / 절반 넘으면: 전부 맞힐 확률 높은 5명(이름 가림) + 아직 가능한 사람 수 / 리그 끝: 다 맞힌 사람 이름
  function tvPred(ctx, st, s, pm) {
    var b = st.pred; if (!b) return '';
    var esc = ctx.esc, head = '<h2>우승 예측</h2>';   // 12/16 참여 인원은 안 보임
    if (!b.closed) return '<aside class="tlv-pred">' + head + '<p class="tlv-pr-msg">조마다 우승 팀을 골라요<br>' + ctx.esc(TApp.predDeadline(TApp.cur())) + ' 마감</p></aside>';
    var pr = TT().leagueDone(s, st.live), list = b.list || [];
    if (!pr.total || pr.done * 2 < pr.total) return '<aside class="tlv-pred">' + head + '<p class="tlv-pr-msg">리그 절반 끝나면 공개</p><p class="tlv-pr-sub num">' + pr.done + '/' + pr.total + ' 경기 끝</p></aside>';
    var rk = TT().predRank(TT().predOdds(s, st.live), list), alive = rk.filter(function (r) { return r.alive; });
    var nm = function (pid) { return (pm[pid] && pm[pid].name) || '?'; };
    if (pr.done === pr.total) {
      var win = rk.filter(function (r) { return r.prob >= 1; });
      return '<aside class="tlv-pred over">' + head + '<p class="tlv-pr-cap">다 맞힌 사람</p>' + (win.length ? '<ul class="tlv-pr-win">' + win.map(function (r) { return '<li>' + esc(nm(r.p)) + '</li>'; }).join('') + '</ul>'
        : '<p class="tlv-pr-msg">아무도 다 맞히지 못했어요</p>') + '</aside>';
    }
    // 12/16 김형준: 확률 대신 고른 팀의 지금 순위를 조 얼굴 상자로(1위면 조 색으로 채움). 순서는 1위 수 → 순위 합
    var rows = TT().predRanks(s, st.live, list, TT().predOdds(s, st.live)).filter(function (r) { return r.alive; });
    var gs = TT().predGroups(s);
    return '<aside class="tlv-pred">' + head + '<p class="tlv-pr-cap">예측 성공 유력</p><ol class="tlv-pr-list">' + rows.slice(0, 3).map(function (r, i) {   // 12/18 상위 3명(글자 크게)
      return '<li class="tlv-pr-row"><span class="num tlv-pr-i">' + (i + 1) + '</span><b>' + esc(TT().maskName(nm(r.p))) + '</b><span class="tlv-pbs">' + gs.map(function (g) {
        var k = r.ranks[g];
        return '<span class="tlv-pb' + (k === 1 ? ' top' : '') + '" style="' + gVar(s, g) + '">' + gFace(ctx, s, g, true) + '<span class="num">' + (k ? k + '위' : '–') + '</span></span>';
      }).join('') + '</span></li>';
    }).join('') + '</ol><p class="tlv-pr-sub">전부 맞힐 수 있는 사람 <b class="num">' + rows.length + '</b>명</p></aside>';
  }

  // ---------- 5. 전자 점수판 (#board/코트) ----------
  view('board', function (ctx, st) {
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, sa = TApp.standalone(), court = sa && sa.court;
    tickOn(ctx);
    if (!court) return '<div class="tl-board tl-board-idle"><b>코트 번호가 없어요</b><p>주소 끝에 #board/1 처럼 코트 번호를 붙여 주세요.</p></div>';
    var b = boardModel(t, st.live, court, st.res, st.away);
    if (!b.m) {
      var n = b.next;
      return '<div class="tl-board tl-board-idle"><b class="tl-bc">' + court + '코트</b><p>지금 진행 중인 경기가 없어요</p>' +
        (n ? '<div class="tl-bnext"><span>다음 경기</span><b>' + gTag(ctx, s, n.group) + ' · ' + stageLabel(n) + '</b><span>' + vs(ctx, s, n) + '</span></div>' : '') + '</div>';
    }
    var m = b.m, L = b.L;
    return '<div class="tl-board"><div class="tl-btag">' + court + '코트 · ' + gTag(ctx, s, m.group) + ' · ' + stageLabel(m) + ' · ' + (m.target || 21) + '점</div><div class="tl-halves">' +
      ['a', 'b'].map(function (k) {
        return '<div class="tl-half s-' + k + '"><div class="tl-bside"><span class="tl-nm">' + esc(teamName(s, pm, m[k], ' · ')) + '</span><b class="tl-sc num">' + (k === 'a' ? L.score_a : L.score_b) + '</b></div></div>';
      }).join('') + '</div></div>';
  });

  // ---------- 6. 심판 태블릿 (#tablet) — 12/2 김형준 ----------
  // PIN 4자리 → 코트를 선택하세요(1·2·3번코트) → 그 코트 전용: 진행 중이면 점수판, 아니면 그 코트 다음 경기 [이 경기 시작]
  // 다음 경기가 틀리면 심판이 도우미에게 말하고, 도우미가 경기 진행 화면에서 그 코트에 예약 → 여기 바로 바뀜
  var RECENT_MS = 15 * 60e3;   // 이 안에 끝난 경기는 '방금 끝남'
  // 팀 위치(12/2 김형준: 태블릿 점수판을 처음 열면 왼쪽·오른쪽 팀이 실제 코트와 맞는지 확인, 다르면 ⇄) — 확인한 쪽은 새로 고쳐도 그대로 가게 이 기기에 'ddw-tleft' = 경기id:a|b
  var TLEFT = 'ddw-tleft';
  function tLeft(ctx, mid) { try { var v = String(ctx.ls.get(TLEFT) || '').split(':'); return v[0] === mid ? v[1] : null; } catch (e) { return null; } }
  function setTLeft(ctx, mid, side) { try { ctx.ls.set(TLEFT, mid + ':' + side); } catch (e) { } }
  function pinPad(ctx) {
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    return '<div class="tl-tab tl-pin"><h1>🏸 심판 태블릿</h1><p>태블릿 PIN 4자리를 눌러 주세요</p>' +
      '<div class="tl-pdots" aria-label="' + A.pin.length + '자리 눌림">' + [0, 1, 2, 3].map(function (i) { return '<i' + (i < A.pin.length ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' +
      (A.pinMsg ? '<p class="tl-pmsg" role="alert">' + ctx.esc(A.pinMsg) + '</p>' : '') +
      '<div class="tl-keys">' + keys.map(function (k) {
        return k === '' ? '<span></span>' : k === 'del' ? '<button data-act="t-l-pin-del" aria-label="지우기"' + (A.pinBusy ? ' disabled' : '') + '>⌫</button>'
          : '<button data-act="t-l-pin" data-v="' + k + '"' + (A.pinBusy ? ' disabled' : '') + '>' + k + '</button>';
      }).join('') + '</div><a class="tl-tlink" href="#">회원 화면으로</a></div>';
  }
  view('tablet', function (ctx, st) {
    var tb = TApp.tablet() || {}, esc = ctx.esc;
    if (!tb.tok) {
      st.ref = null;
      // 12/18 16:36 대회 당일엔 PIN 없이: 한 번 열어 보고, 대회 날이 아니면(not_today) 예전 PIN 화면
      if (A.openState === 'pin') return pinPad(ctx);
      if (!A.openState) {   // 'busy' 여는 중 · 'err' 인터넷 오류 · 'out' 나가기 누름 · 'pin' 대회 날 아님
        A.openState = 'busy';
        TApp.tabletOpen().then(function (ok) { A.openState = ok ? null : 'pin'; ctx.render(); }, function (e) {
          A.openState = e && e.code === 'not_today' ? 'pin' : 'err'; ctx.render();
        });
      }
      return '<div class="tl-tab tl-pin"><h1>🏸 심판 태블릿</h1>' + (A.openState === 'out'
        ? '<p>태블릿에서 나왔어요.</p><button class="tl-tstart" data-act="t-l-topen">다시 열기</button>'
        : A.openState === 'err'
        ? '<p class="tl-pmsg" role="alert">인터넷 연결을 확인해 주세요.</p><button class="tl-tstart" data-act="t-l-topen">다시 열기</button>'
        : '<p>여는 중…</p>') + '<a class="tl-tlink" href="#">회원 화면으로</a></div>';
    }
    var t = cur(), courts = t && (t.courts || []).length ? t.courts : [1, 2, 3];
    if (!tb.court) {
      st.ref = null;
      return '<div class="tl-tab tl-tcourts"><h1>코트를 선택하세요</h1><p>이 태블릿은 고른 코트 전용이 돼요.</p><div class="tl-tcbtns">' +
        courts.map(function (n) { return '<button data-act="t-l-tcourt" data-c="' + n + '">' + n + '번코트</button>'; }).join('') + '</div>' +
        '<button class="tl-tlink" data-act="t-l-tout">태블릿에서 나가기</button></div>';
    }
    tickOn(ctx);
    var s = t.setup, pm = ctx.pm(), m = playingOn(s, st.live, tb.court);
    if (m && A.tBack !== m.id) { st.ref = m.id; return api.views.ref(ctx, st); }
    st.ref = null;
    if (m) {   // 12/18 14:29 '‹ 뒤로': 점수는 서버에 있으니 코트 화면에 진행 중 경기와 점수, 다시 점수판으로
      var Lm = st.live[m.id] || {};
      return '<div class="tl-tab tl-tcourt"><div class="tl-tbar"><b>' + tb.court + '번코트</b><span>심판 태블릿</span><button class="tl-tlink" data-act="t-l-tcourt" data-c="">코트 바꾸기</button></div>' +
        '<section class="tl-tnext" style="' + gVar(s, m.group) + '"><p class="tl-tn-h">진행 중인 경기 · 점수는 저장돼 있어요</p>' +
        '<p class="tl-tn-g">' + (gFace(ctx, s, m.group) || dot(s, m.group)) + esc(gLabel(s, m.group)) + ' · ' + stageLabel(m) + ' · ' + (m.target || 21) + '점</p>' +
        '<div class="tl-tn-vs"><div class="tl-tn-tm">' + esc(teamName(s, pm, m.a, ' · ')) + '</div><i>vs</i><div class="tl-tn-tm">' + esc(teamName(s, pm, m.b, ' · ')) + '</div></div>' +
        '<p class="tl-tn-scw"><b class="tl-tn-sc num">' + (Lm.score_a || 0) + ' : ' + (Lm.score_b || 0) + '</b></p>' +
        '<button class="tl-tstart" data-act="t-l-tresume">점수판으로 돌아가기</button></section></div>';
    }
    var now = api.clock(), n = nextOn(s, st.live, st.res, st.away, tb.court, { courts: courts, now: now, startMs: startOf(t) });
    var last = lastOn(s, st.live, tb.court), LL = last && st.live[last.id];
    var side = function (mm, k) { return '<div class="tl-tn-tm">' + esc(teamName(s, pm, mm[k], ' · ')) + '</div>'; };
    var out = '<div class="tl-tab tl-tcourt"><div class="tl-tbar"><b>' + tb.court + '번코트</b><span>심판 태블릿</span><button class="tl-tlink" data-act="t-l-tcourt" data-c="">코트 바꾸기</button></div>';
    if (last && LL.finished_at != null && now - LL.finished_at < RECENT_MS) {
      var w = LL.score_a > LL.score_b ? 'a' : 'b';
      out += '<p class="tl-tlast">방금 끝남 · <b>' + esc(teamName(s, pm, last[w], ' · ')) + '</b> 승리 <b class="num">' + LL.score_a + ' : ' + LL.score_b + '</b></p>';
    }
    var poHere = (s.groups || []).some(function (g) { return TT().gCourts(g).indexOf(+tb.court) >= 0 && TT().PO_FORMATS[g.format]; });
    if (!n) return out + '<section class="tl-tnext none"><b>다음 경기 없음</b><p>이 코트 순서에 남은 경기가 없어요.' + (poHere ? ' 플레이오프는 돼장이 추가하면 떠요' : '') + '</p></section>' + pullBox(ctx, s, st, tb.court, 't-l-tstart') + '</div>';
    var nm = n.m;
    return out + '<section class="tl-tnext" style="' + gVar(s, nm.group) + '"><p class="tl-tn-h">다음 경기' + (n.reserved ? ' <span class="chip tl-nx resv">도우미 예약</span>' : '') + '</p>' +
      '<p class="tl-tn-g">' + (gFace(ctx, s, nm.group) || dot(s, nm.group)) + esc(gLabel(s, nm.group)) + ' · ' + stageLabel(nm) + ' · ' + (nm.target || 21) + '점</p>' +
      '<div class="tl-tn-vs">' + side(nm, 'a') + '<i>vs</i>' + side(nm, 'b') + '</div>' +
      (n.why ? '<p class="tl-tn-why" role="alert">⚠ ' + esc(whyLines(n, s, pm).join(' · ')) + '</p>' : '') +
      '<p class="tl-tn-tip">코트에 온 선수가 맞는지 확인하고 시작해 주세요. 다르면 도우미에게 말해 주세요.</p>' +
      '<button class="tl-tstart" data-act="t-l-tstart" data-m="' + esc(nm.id) + '"' + (st.busy[nm.id] ? ' disabled' : '') + '>이 경기 시작</button>' + '</section>' +
      (n.why ? pullBox(ctx, s, st, tb.court, 't-l-tstart') : '') + '</div>';
  });
  TApp.act('t-l-pin', function (el, ev, ctx) {
    if (A.pinBusy || A.pin.length >= 4) return;
    A.pin += String(el.getAttribute('data-v') || '').replace(/\D/g, '').slice(0, 1); A.pinMsg = '';
    if (A.pin.length < 4) { ctx.render(); return; }
    A.pinBusy = true; ctx.render();
    var done = function (msg) { A.pinBusy = false; A.pin = ''; A.pinMsg = msg; ctx.render(); };
    TApp.tabletLogin(A.pin).then(function (ok) { done(ok ? '' : 'PIN이 틀렸어요. 다시 눌러 주세요.'); }, function (e) {
      done(e && e.code === 'locked' ? '여러 번 틀려서 잠겼어요. 1분 뒤 다시 해 주세요.' : e && e.code === 'network' ? '인터넷 연결을 확인해 주세요.' : '확인하지 못했어요. 다시 해 주세요.');
    });
  });
  TApp.act('t-l-topen', function (el, ev, ctx) { A.openState = null; ctx.render(); });
  TApp.act('t-l-pin-del', function (el, ev, ctx) { if (!A.pinBusy) { A.pin = A.pin.slice(0, -1); ctx.render(); } });
  TApp.act('t-l-tcourt', function (el, ev, ctx) { TApp.tabletCourt(+el.getAttribute('data-c') || null); A.ask = null; A.tBack = null; ctx.render(); });
  TApp.act('t-l-tback', function (el, ev, ctx, st) {
    if (A.queue.length || A.sending) { ctx.toast('점수를 보내는 중이에요. 잠깐 뒤 다시 눌러 주세요.'); return; }
    A.tBack = st.ref; A.ask = null; ctx.render();
  });
  TApp.act('t-l-tresume', function (el, ev, ctx) { A.tBack = null; ctx.render(); });
  TApp.act('t-l-tout', function (el, ev, ctx) { TApp.tabletOut(); A.openState = 'out'; ctx.render(); });   // 12/18 PIN 없이 열려도 나가면 바로 다시 열지 않음
  TApp.act('t-l-tstart', function (el, ev, ctx) {
    var tb = TApp.tablet(), id = el.getAttribute('data-m'); if (!tb || !tb.court || !id) return;
    if (tLeft(ctx, id)) { try { ctx.ls.set(TLEFT, ''); } catch (e) { } }   // 같은 경기를 다시 시작하면 위치도 다시 확인
    A.qm = null;
    TApp.action('start', id, { court: tb.court }).catch(noop);
  });
  // 팀 위치 확인 '맞아요': 지금 화면 좌우를 이 경기 위치로 기억
  TApp.act('t-l-tpos-ok', function (el, ev, ctx, st) { if (st.ref) setTLeft(ctx, st.ref, A.swap ? 'b' : 'a'); ctx.render(); });

  return mkApi();

  function mkApi() {
    api.LONG_MIN = LONG_MIN; api.stageLabel = stageLabel; api.teamName = teamName; api.elapsedMin = elapsedMin; api.isLong = isLong; api.awayText = awayText;
    api.whyLines = whyLines; api.nextOn = nextOn; api.lastOn = lastOn; api.progressModel = progressModel; api.canFinish = canFinish; api.foldPending = foldPending;
    api.refModel = refModel; api.refTeam = refTeam; api.tvModel = tvModel; api.boardModel = boardModel; api.scoreErrText = scoreErrText;
    api.A = A; api.resetState = resetState;
    return api;
  }
})();
if (typeof module !== 'undefined') module.exports = TLive;
