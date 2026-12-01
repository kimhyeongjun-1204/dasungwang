// 뚱뚱배 경기 날 화면: 경기 진행(돼장·도우미) · 점수 고치기 · 심판 점수판 · 빔프로젝터(#tv) · 전자 점수판(#board/코트) — view('progress' | 'score' | 'ref' | 'tv' | 'board', …)
// 동작 이름은 't-l-' 로 시작. 계산은 아래 순수 함수로 빼서 tlive.test.js에서 확인
var TLive = (function () {
  'use strict';
  function TT() { return (typeof window !== 'undefined' && window.Tourney) || Tourney; }
  var LONG_MIN = 25;            // 이보다 오래 걸리면 코트 칸 노란색
  var REST_MS = 5 * 60e3;       // 방금 끝낸 팀(경고만)
  var START_HM = '17:30';       // 대회 시작(도착 시각 arrive는 이때부터 몇 분 뒤)
  var QMAX = 6;                 // 심판 점수판: 서버로 보내는 중인 누름을 이만큼까지 쌓음
  var STAGE = { sf: '4강', final: '결승', third: '3·4위전' };
  var AWAY = { late: '늦음', away: '레슨', out: '못 옴' };
  var FMT = { league: '리그', league2: '리그 2바퀴', league_po: '리그 → 4강' };
  var GRADES = ['돼지갈비', '캐비어', '랍스터', '소갈비', '양갈비', '닭갈비'];   // 시드 이름에서 급수 찾기(긴 것 먼저)

  // ================= 순수 함수 =================
  function stageLabel(m) { return STAGE[m.stage] || ((m.no || 0) + '번째'); }
  function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function playerName(pm, pid) { return (pm && pm[pid] && pm[pid].name) || pid || '?'; }
  function entName(setup, pm, eid) {
    var e = byId(setup.entrants, eid);
    if (!e) return '?';
    return e.player_id ? playerName(pm, e.player_id) : (e.guest || '게스트');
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
  // 빈 코트 추천: 바로 가능 맨 위(번호가 가장 작은) 경기. 같은 번호 중엔 그 코트가 기본인 시드 경기 먼저. 이미 다른 코트에 추천한 사람과 겹치면 건너뜀
  function pickSuggest(setup, ready, court, used) {
    var avail = (ready || []).map(function (r) { return r.m; }).filter(function (m) {
      return entsOf(setup, m).every(function (e) { return !used[e]; });
    });
    if (!avail.length) return null;
    var top = avail[0].no || 0;
    return avail.filter(function (m) { return (m.no || 0) === top && homeCourt(setup, m.group) === court; })[0] || avail[0];
  }
  function canFinish(m, L) { return !!(m && L) && TT().finalScoreError(m, L.score_a, L.score_b) === null; }
  // 경기 진행 화면 한 번에: tBoard + 코트 칸(경과 분·오래 걸림·끝낼 수 있나·빈 코트 추천)
  function progressModel(setup, live, away, opt) {
    var now = opt.now, board = TT().tBoard(setup, live, away, { courts: opt.courts, now: now, restMs: REST_MS, startMs: opt.startMs });
    var used = {};
    var cards = board.courts.map(function (c) {
      var L = c.m ? live[c.m.id] : null;
      return { no: c.no, m: c.m, L: L, min: c.m ? elapsedMin(L, now) : null, long: c.m ? isLong(L, now) : false, canFinish: c.m ? canFinish(c.m, L) : false, suggest: null };
    });
    cards.forEach(function (c) {
      if (c.m) return;
      c.suggest = pickSuggest(setup, board.ready, c.no, used);
      if (c.suggest) entsOf(setup, c.suggest).forEach(function (e) { used[e] = 1; });
    });
    return { board: board, cards: cards };
  }
  // 이 경기 심판 맡을 팀(12/1 김형준: 심판은 '그 코트' 직전 경기 이긴 두 사람 — 가장 최근에 끝난 다른 코트 경기가 아님)
  // court: 그 경기가 들어갈(또는 들어간) 코트. 안 주면 시드 기본 코트. 그 코트에서 끝난 경기를 최근순으로 보며
  // 이 경기에 나오는 팀·지금 다른 코트에서 뛰는 팀은 건너뜀. 그 코트에 후보가 없으면 null
  function refTeam(setup, live, m, court) {
    if (!m) return null;
    if (court == null) court = homeCourt(setup, m.group);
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
    var mode = L.referee ? (o.me && L.referee === o.me ? 'mine' : 'view') : (o.staff || o.entrant) ? 'claim' : 'view';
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
  // 그 코트의 다음 경기: 그 코트가 기본인 시드의 아직 안 한 경기 중 번호가 가장 작은 것
  function nextFor(setup, live, court) {
    var gi = function (gid) { return (setup.groups || []).map(function (g) { return g.id; }).indexOf(gid); };
    return (setup.matches || []).filter(function (m) { return !live[m.id] && homeCourt(setup, m.group) === court; })
      .sort(function (x, y) { return (x.no || 0) - (y.no || 0) || gi(x.group) - gi(y.group); })[0] || null;
  }
  function playingOn(setup, live, court) {
    return (setup.matches || []).filter(function (m) { var L = live[m.id]; return L && L.status === 'playing' && L.court === court; })[0] || null;
  }
  // 빔프로젝터: 코트마다 진행 중·다음 경기, 시드마다 리그 순위·끝난 경기 수
  function tvModel(t, live) {
    var s = t.setup;
    return {
      courts: (t.courts || []).map(function (no) { var m = playingOn(s, live, no); return { no: no, m: m, L: m ? live[m.id] : null, next: nextFor(s, live, no) }; }),
      groups: (s.groups || []).map(function (g, i) {
        var ms = (s.matches || []).filter(function (m) { return m.group === g.id && !STAGE[m.stage]; });
        var po = (s.matches || []).filter(function (m) { return m.group === g.id && STAGE[m.stage]; });
        return { g: g, idx: i, rows: TT().standings(s, live, g.id, { lots: g.lots }), total: ms.length, po: po.length > 0,
          done: ms.filter(function (m) { return live[m.id] && live[m.id].status === 'done'; }).length };
      }),
    };
  }
  // 전자 점수판: 그 코트에서 진행 중인 경기, 없으면 다음 경기
  function boardModel(t, live, court) {
    var m = playingOn(t.setup, live, court);
    return m ? { m: m, L: live[m.id], next: null } : { m: null, L: null, next: nextFor(t.setup, live, court) };
  }
  function scoreErrText(code, m, a, b) {
    var t = (m && m.target) || 21;
    if (!code) return '';
    if (code === 'not_int') return '점수를 숫자로 넣어 주세요.';
    if (code === 'over_target') return a + ' : ' + b + '은 안 돼요. 듀스 없이 ' + t + '점 먼저 내면 끝나요.';
    if (code === 'below_start') return (m.start_a || 0) + ':' + (m.start_b || 0) + '으로 시작한 경기라 핸디 팀은 ' + Math.max(m.start_a || 0, m.start_b || 0) + '점부터예요.';
    return '한쪽만 ' + t + '점이어야 해요.';
  }

  // ================= 화면 =================
  var api = { clock: function () { return Date.now(); }, views: {} };
  var A = {};
  function resetState() {
    A.pick = null; A.ask = null; A.doneOpen = false; A.grp = ''; A.avAdd = false; A.avPick = '';
    A.editMatch = null; A.ea = null; A.eb = null;
    A.swap = false; A.dismissed = {}; A.queue = []; A.qm = null; A.sending = false; A.claimed = {};
  }
  resetState();
  if (typeof TApp === 'undefined') return mkApi();

  function view(name, fn) { api.views[name] = fn; TApp.view(name, fn); }
  function cur() { return TApp.cur(); }
  function gOf(setup, gid) { return byId(setup.groups, gid) || { id: gid, name: gid + '시드' }; }
  function gIdx(setup, gid) { var i = (setup.groups || []).map(function (g) { return g.id; }).indexOf(gid); return i < 0 ? 0 : i; }
  function gVar(setup, gid) { return '--gc:var(--tq-g' + (Math.min(gIdx(setup, gid), 3) + 1) + ')'; }
  function gradeOf(name) { for (var i = 0; i < GRADES.length; i++) if (String(name || '').indexOf(GRADES[i]) >= 0) return GRADES[i]; return null; }
  function gFace(ctx, setup, gid, deco) {
    var g = gOf(setup, gid), k = gradeOf(g.name), ch = k && ctx.gradeCh && ctx.gradeCh[k];
    return ch ? '<i class="face face-' + ch + '"' + (deco ? ' aria-hidden="true"' : ' role="img" aria-label="' + ctx.esc(g.name) + '"') + '></i>' : '';
  }
  function dot(setup, gid) { return '<span class="tl-dot" style="' + gVar(setup, gid) + '" aria-hidden="true"></span>'; }
  function vs(ctx, setup, m) { var pm = ctx.pm(); return ctx.esc(teamName(setup, pm, m.a)) + ' <i>vs</i> ' + ctx.esc(teamName(setup, pm, m.b)); }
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
    if (!TApp.isStaff()) return staffOnly();
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, now = api.clock();
    tickOn(ctx);
    var P = progressModel(s, st.live, st.away, { courts: t.courts || [1, 2, 3], now: now, startMs: Date.parse(t.date + 'T' + START_HM + ':00+09:00') }), b = P.board;
    var out = '<div class="tl-prog">';
    // 코트 칸
    out += '<section class="tl-courts" aria-label="코트">' + P.cards.map(function (c) {
      if (!c.m) {
        var sg = c.suggest;
        return '<div class="tl-court free"><div class="tl-chd"><b class="tl-cn">' + c.no + '코트</b><span class="small muted">비어 있음</span></div>' +
          (sg ? '<div class="tl-sug">' + (gFace(ctx, s, sg.group) || dot(s, sg.group)) + '<span class="tl-sug-t"><b>추천</b> ' + esc(gOf(s, sg.group).name) + ' ' + stageLabel(sg) + '<br>' + vs(ctx, s, sg) + ' ' + refHint(ctx, s, st.live, sg, c.no) + '</span>' +
            '<button class="tl-put" data-act="t-l-start" data-m="' + esc(sg.id) + '" data-c="' + c.no + '">' + c.no + '코트에 넣기</button></div>'
            : '<p class="small muted">바로 넣을 경기가 없어요.</p>') + '</div>';
      }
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
            '<button class="tl-lnk muted" data-act="t-l-cancel-ask" data-m="' + esc(m.id) + '">코트에서 빼기</button></div>') +
        '</div>';
    }).join('') + '</section>';
    out += awayBox(ctx, st, t);
    // 시드 탭: 전체 / 시드마다 바로 가능 개수
    var gids = (s.groups || []).map(function (g) { return g.id; });
    if (A.grp && gids.indexOf(A.grp) < 0) A.grp = '';
    var inG = function (x) { var m = x.m || x; return !A.grp || m.group === A.grp; };
    var cnt = function (gid) { return b.ready.filter(function (r) { return r.m.group === gid; }).length; };
    if (gids.length > 1) out += '<div class="seg tl-grp" role="tablist" aria-label="시드">' +
      '<button role="tab" data-act="t-l-grp" data-v="" aria-selected="' + !A.grp + '">전체 <span class="num">' + b.ready.length + '</span></button>' +
      gids.map(function (gid) {
        return '<button role="tab" data-act="t-l-grp" data-v="' + esc(gid) + '" aria-selected="' + (A.grp === gid) + '" aria-label="' + esc(gOf(s, gid).name) + ' 바로 가능 ' + cnt(gid) + '">' +
          (gFace(ctx, s, gid, true) || dot(s, gid) + esc(gid)) + '<span class="num">' + cnt(gid) + '</span></button>';
      }).join('') + '</div>';
    var ready = b.ready.filter(inG), blocked = b.blocked.filter(inG), done = b.done.filter(inG);
    // 바로 가능
    out += '<section class="tl-sec"><h3>바로 가능 <span class="num muted">' + ready.length + '</span><small class="muted">번호 순 · 누르면 코트 선택</small></h3>' +
      (ready.length ? ready.map(function (r) {
        var m = r.m, open = A.pick === m.id;
        var row = '<button class="tl-row" style="' + gVar(s, m.group) + '" data-act="t-l-pick" data-m="' + esc(m.id) + '" aria-expanded="' + open + '">' + dot(s, m.group) + (gFace(ctx, s, m.group) || '') +
          '<span class="tl-no num">' + stageLabel(m) + '</span><span class="tl-t">' + vs(ctx, s, m) + (r.warn ? ' <span class="chip tl-rest">방금 끝남</span>' : '') + ' ' + refHint(ctx, s, st.live, m) + '</span><span class="tl-go" aria-hidden="true">›</span></button>';
        if (!open) return row;
        var home = homeCourt(s, m.group);
        return row + '<div class="tl-cpick"><p class="small"><b>' + esc(gOf(s, m.group).name) + ' ' + stageLabel(m) + '</b> 몇 코트에 넣을까요?</p><div class="tl-cbtns">' +
          P.cards.map(function (c) {
            var busy = !!c.m, isHome = c.no === home;
            return '<button class="btn tl-cbtn' + (isHome ? ' home' : '') + '" data-act="t-l-start" data-m="' + esc(m.id) + '" data-c="' + c.no + '"' + (busy ? ' disabled' : '') + '><b>' + c.no + '코트</b><small>' +
              (isHome ? '기본' + (busy ? ' · 경기 중' : '') : busy ? '경기 중' : '비어 있음') + '</small></button>';
          }).join('') + '</div><button class="btn sm" data-act="t-l-pick" data-m="">닫기</button></div>';
      }).join('') : '<p class="small muted">' + (A.grp ? '이 시드는 ' : '') + '지금 바로 할 수 있는 경기가 없어요.</p>') + '</section>';
    // 지금 못 함
    if (blocked.length) out += '<section class="tl-sec"><h3>지금 못 함 <span class="num muted">' + blocked.length + '</span><small class="muted">사람이 끝나거나 오면 위로 올라가요</small></h3>' +
      blocked.map(function (x) {
        var m = x.m;
        return '<div class="tl-row blk">' + dot(s, m.group) + (gFace(ctx, s, m.group, true) || '') + '<span class="tl-no num">' + stageLabel(m) + '</span><span class="tl-t">' + vs(ctx, s, m) +
          '<span class="tl-why">' + esc(whyLines(x, s, pm).join(' · ')) + '</span></span></div>';
      }).join('') + '</section>';
    // 완료 (접힘)
    var doneS = done.slice().sort(function (x, y) { return ((st.live[y.id] || {}).finished_at || 0) - ((st.live[x.id] || {}).finished_at || 0); });
    out += '<section class="tl-sec tl-done"><button class="tl-done-h" data-act="t-l-done" aria-expanded="' + A.doneOpen + '"><span class="tl-chev" aria-hidden="true">›</span>완료 <span class="num muted">' + done.length + '</span><small class="muted">점수 고치기는 여기서</small></button>' +
      (A.doneOpen ? doneS.map(function (m) {
        var L = st.live[m.id];
        return '<div class="tl-row done">' + dot(s, m.group) + '<span class="tl-no num">' + stageLabel(m) + '</span><span class="tl-t">' + vs(ctx, s, m) + '</span><b class="num tl-dsc">' + L.score_a + ':' + L.score_b + '</b>' +
          '<button class="btn sm" data-act="t-l-edit" data-m="' + esc(m.id) + '">점수 고치기</button></div>';
      }).join('') || '<p class="small muted">아직 끝난 경기가 없어요.</p>' : '') + '</section>';
    return out + '</div>';
  });
  // 자리 비움: 대회 참가자 중 늦음·레슨·못 옴 (다승왕 진행 화면 '지금 못 하는 사람'과 같은 방식)
  function awayBox(ctx, st, t) {
    var s = t.setup, pm = ctx.pm(), esc = ctx.esc;
    var ents = (s.entrants || []).filter(function (e) { return e.player_id; });
    var gOfE = {}; (s.teams || []).forEach(function (tm) { (tm.e || []).forEach(function (eid) { gOfE[eid] = tm.group; }); });
    var awayIds = ents.map(function (e) { return e.player_id; }).filter(function (pid) { return st.away[pid]; });
    var out = '<section class="card tl-away"><div class="tl-ab-head"><h3>지금 못 하는 사람 <span class="num muted">' + awayIds.length + '</span></h3><button class="btn sm" data-act="t-l-av-add">' + (A.avAdd ? '닫기' : '+ 추가') + '</button></div>' +
      (awayIds.length ? '<div class="tl-ab-list">' + awayIds.map(function (pid) {
        var a = st.away[pid];
        return '<span class="tl-ab-chip ' + esc(a.status) + '"><b>' + esc(playerName(pm, pid)) + '</b> ' + esc(awayText(a.status, a.until)) +
          '<button data-act="t-l-av" data-p="' + esc(pid) + '" data-st="here" aria-label="' + esc(playerName(pm, pid)) + ' 다시 가능">×</button></span>';
      }).join('') + '</div>' : A.avAdd ? '' : '<p class="small muted">모두 있어요. 늦거나 레슨으로 빠지는 사람은 + 추가</p>');
    if (A.avAdd) {
      if (A.avPick) {
        var p = esc(A.avPick), b = function (st2, min, label) { return '<button class="btn sm" data-act="t-l-av" data-p="' + p + '" data-st="' + st2 + '"' + (min ? ' data-min="' + min + '"' : '') + '>' + label + '</button>'; };
        out += '<div class="tl-ab-pick"><p><b>' + esc(playerName(pm, A.avPick)) + '</b>을(를) 어떻게 표시할까요?</p><div class="row">' +
          b('late', 15, '늦음 15분') + b('late', 30, '늦음 30분') + b('late', 0, '늦음') + b('away', 0, '레슨') + b('out', 0, '못 옴') +
          '<button class="btn sm" data-act="t-l-av-pick" data-p="">취소</button></div></div>';
      } else {
        var here = ents.filter(function (e) { return !st.away[e.player_id]; }).sort(function (x, y) {
          return gIdx(s, gOfE[x.id]) - gIdx(s, gOfE[y.id]) || playerName(pm, x.player_id).localeCompare(playerName(pm, y.player_id), 'ko');
        });
        out += '<div class="chips tl-ab-att">' + here.map(function (e) {
          return '<button data-act="t-l-av-pick" data-p="' + esc(e.player_id) + '">' + dot(s, gOfE[e.id]) + esc(playerName(pm, e.player_id)) + '</button>';
        }).join('') + '</div>';
      }
    }
    return out + '</section>';
  }
  var AV_ERR = { not_today: '대회 당일에만 표시할 수 있어요.', not_attending: '대회 참가자가 아니에요.', bad_minutes: '시간이 잘못됐어요.', unauthorized: '관리 권한을 다시 확인했어요. 한 번 더 해 주세요.', network: '인터넷 연결을 확인해 주세요.' };
  function noop() { }

  TApp.act('t-l-pick', function (el, ev, ctx) { var id = el.getAttribute('data-m') || null; A.pick = A.pick === id ? null : id; ctx.render(); });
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
  TApp.act('t-l-grp', function (el, ev, ctx) { A.grp = el.getAttribute('data-v') || ''; ctx.render(); });
  TApp.act('t-l-av-add', function (el, ev, ctx) { A.avAdd = !A.avAdd; A.avPick = ''; ctx.render(); });
  TApp.act('t-l-av-pick', function (el, ev, ctx) { A.avPick = el.getAttribute('data-p') || ''; ctx.render(); });
  TApp.act('t-l-av', function (el, ev, ctx) {
    var t = cur(); if (!t) return;
    var pid = el.getAttribute('data-p'), s = el.getAttribute('data-st'), min = +el.getAttribute('data-min') || null;
    ctx.remote().adminSetAvailability(ctx.token(), t.date, pid, s, min).then(function () {
      A.avPick = ''; A.avAdd = false; return TApp.refreshLive();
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
  function edErr(m) { return TT().finalScoreError(m, A.ea, A.eb); }
  function edMsg(m) {
    var e = edErr(m);
    return e ? scoreErrText(e, m, A.ea, A.eb) : A.ea + ' : ' + A.eb + ' 저장할 수 있어요';
  }
  view('score', function (ctx, st) {
    if (!TApp.isStaff()) return staffOnly();
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc;
    var m = A.editMatch && findM(s, A.editMatch), L = m && st.live[m.id];
    var head = '<div class="tl-sh"><h2>점수 고치기</h2><button class="btn sm" data-act="t-go" data-v="progress">‹ 경기 진행</button></div>';
    if (!m || !L || L.status !== 'done') {
      A.editMatch = null;
      var ms = s.matches || [];
      var playing = ms.filter(function (x) { return st.live[x.id] && st.live[x.id].status === 'playing'; });
      var done = ms.filter(function (x) { return st.live[x.id] && st.live[x.id].status === 'done'; })
        .sort(function (x, y) { return gIdx(s, x.group) - gIdx(s, y.group) || (x.no || 0) - (y.no || 0); });
      return '<section class="card tl-score">' + head + '<p class="small muted">끝난 경기를 골라 점수를 고쳐요. 진행 중인 경기는 점수판에서 고쳐요.</p>' +
        (playing.length ? '<h3>진행 중</h3>' + playing.map(function (x) {
          var L2 = st.live[x.id];
          return '<div class="tl-row">' + dot(s, x.group) + '<span class="tl-no num">' + L2.court + '코트</span><span class="tl-t">' + vs(ctx, s, x) + '</span><b class="num tl-dsc">' + L2.score_a + ':' + L2.score_b + '</b>' +
            '<button class="btn sm" data-act="t-l-ref" data-m="' + esc(x.id) + '">점수판</button></div>';
        }).join('') : '') +
        '<h3>끝난 경기 <span class="num muted">' + done.length + '</span></h3>' +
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
      '<div class="tl-eh">' + (gFace(ctx, s, m.group) || dot(s, m.group)) + '<b>' + esc(gOf(s, m.group).name) + ' ' + stageLabel(m) + '</b><span class="small muted">' + tg + '점 · 듀스 없음' + (m.start_a || m.start_b ? ' · ' + (m.start_a || 0) + ':' + (m.start_b || 0) + ' 시작' : '') + '</span></div>' +
      '<p class="small muted">이긴 팀을 누르면 ' + tg + '점이 채워져요. 진 팀 점수만 맞춰 주세요.</p>' +
      '<div class="tl-sides">' + side('a') + side('b') + '</div>' +
      '<p id="tl-ed-msg" class="tl-ed-msg ' + (err ? 'bad' : 'ok') + '" role="status">' + esc(edMsg(m)) + '</p>' +
      '<div class="tl-ed-btns"><button id="tl-ed-save" class="btn tl-gold" data-act="t-l-ed-save"' + (err ? ' disabled' : '') + '>저장</button><button class="btn" data-act="t-l-ed-cancel">취소</button></div></section>';
  });
  TApp.act('t-l-edit', function (el, ev, ctx, st) {
    var id = el.getAttribute('data-m'), L = st.live[id];
    A.editMatch = id; A.ea = L ? L.score_a : 0; A.eb = L ? L.score_b : 0;
    if (st.view !== 'score') TApp.go('score'); else ctx.render();
  });
  TApp.act('t-l-ed-cancel', function (el, ev, ctx) { A.editMatch = null; ctx.render(); });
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
    if (A.qm !== st.ref) { A.queue = []; A.qm = st.ref; A.swap = false; A.sending = false; }
    var me = TApp.me();
    return refModel(m, L, { me: me, staff: TApp.isStaff(), entrant: TApp.isEntrant(t, me), pending: livePending(L), dismissed: A.dismissed[st.ref] });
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
    var close = '<button class="tl-tb tl-x" data-act="t-ref-close" aria-label="점수판 닫기">✕ 닫기</button>';
    if (r.mode === 'none') return '<div class="tl-ref tl-ref-msg"><p>코트에 들어간 경기가 아니에요.</p><p class="small">돼장·도우미가 코트에 넣으면 점수판을 쓸 수 있어요.</p>' + close + '</div>';
    var nm = function (k) { return esc(teamName(s, pm, m[k], ' · ')); };
    var info = esc(gOf(s, m.group).name) + ' · ' + stageLabel(m);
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
    var ask = r.ask || (mine && askFin) ? '<div class="tl-ask" role="alertdialog" aria-label="경기 끝내기">' +
      (r.lead ? '<p><b>' + nm(r.lead) + '</b> ' + r.target + '점! 경기를 끝낼까요?</p>' : '<p>아직 ' + r.target + '점이 안 됐어요. 한쪽이 ' + r.target + '점이 되면 끝낼 수 있어요.</p>') +
      '<div class="tl-ask-b">' + (r.lead ? '<button class="btn" data-act="t-l-pt" data-side="' + r.lead + '" data-d="-1">−1 잘못 눌렀어요</button>' : '') +
      '<button class="btn" data-act="t-l-ask-no" data-v="ref">취소</button>' +
      (r.lead ? '<button class="btn tl-gold" data-act="t-l-fin" data-m="' + esc(m.id) + '"' + (r.canFinish ? '' : ' disabled') + '>' + (r.pending ? '보내는 중…' : '경기 끝내기') + '</button>' : '') + '</div></div>' : '';
    var who = mine ? '내가 심판 · 한쪽이 ' + r.target + '점이 되면 끝낼지 물어봐요'
      : r.mode === 'claim' ? (r.auto ? '심판으로 들어가는 중…' : '심판이 아직 없어요 · 맡으려면 오른쪽 버튼')
      : r.referee ? '심판: ' + esc(playerName(pm, r.referee)) + ' · 보기만 해요' : '심판이 아직 없어요 · 보기만 해요';
    return '<div class="tl-ref ' + r.mode + '"' + (L ? ' data-court="' + L.court + '"' : '') + '>' +
      '<div class="tl-halves">' + halves + '</div>' +
      '<p class="tl-rot" aria-hidden="true">폰을 가로로 돌려 주세요</p>' + ask +
      '<div class="tl-rbar">' + close + '<button class="tl-tb" data-act="t-l-swap" aria-pressed="' + A.swap + '">⇄ 코트 바꾸기</button>' +
      '<span class="tl-who">' + (L ? L.court + '코트 · ' : '') + info + ' · ' + who + '</span>' +
      (TApp.isStaff() && !mine && r.referee && r.referee !== me ? '<button class="tl-tb" data-act="t-l-claim" data-m="' + esc(m.id) + '">내가 이어서 맡기</button>' : '') +
      (mine ? '<button class="tl-tb" data-act="t-l-release" data-m="' + esc(m.id) + '">심판 놓기</button>'
        : TApp.isStaff() && r.referee ? '<button class="tl-tb" data-act="t-l-release" data-m="' + esc(m.id) + '">심판 비우기</button>' : '') +
      (r.mode === 'claim' && !r.auto ? '<button class="tl-tb" data-act="t-l-claim" data-m="' + esc(m.id) + '">내가 심판 맡기</button>' : '') +
      '<button class="tl-tb tl-fin" data-act="t-l-fin-ask" data-m="' + esc(m.id) + '"' + (mine ? '' : ' disabled') + '>경기 끝내기</button></div></div>';
  });
  TApp.act('t-l-pt', function (el, ev, ctx, st) {
    if (!st.ref) return;
    var r = curRef(ctx, st), k = el.getAttribute('data-side') === 'b' ? 'b' : 'a', d = +el.getAttribute('data-d') === -1 ? -1 : 1;
    if (r.mode !== 'mine' || !(d === 1 ? r.plus[k] : r.minus[k])) return;
    if (A.queue.length >= QMAX) { ctx.toast('잠깐만요, 점수를 보내는 중이에요.'); return; }
    A.queue.push({ side: k, delta: d, v: null });
    if (d === -1) A.ask = null;
    ctx.render(); pump(ctx);
  });
  TApp.act('t-l-swap', function (el, ev, ctx) { A.swap = !A.swap; ctx.render(); });
  // 심판 놓기(본인) · 비우기(돼장·도우미): 점수만 보려다 맡은 사람이 자리를 떠도 다른 참가자가 이어서 맡게
  TApp.act('t-l-release', function (el, ev, ctx) { TApp.action('release', el.getAttribute('data-m')).then(function () { ctx.toast('심판 자리를 비웠어요. 다른 참가자가 맡을 수 있어요.'); }, noop); });
  TApp.act('t-l-claim', function (el, ev, ctx) { TApp.action('claim', el.getAttribute('data-m')).then(function () { ctx.toast('이제 내가 심판이에요.'); }, noop); });

  // ---------- 4. 빔프로젝터 (#tv) ----------
  view('tv', function (ctx, st) {
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, v = tvModel(t, st.live);
    tickOn(ctx);
    var courts = v.courts.map(function (c) {
      var m = c.m, L = c.L, gid = m ? m.group : c.next ? c.next.group : null;
      var tm = function (k) {
        var sc = k === 'a' ? L.score_a : L.score_b, o = k === 'a' ? L.score_b : L.score_a;
        return '<div class="tlv-tm' + (sc > o ? ' lead' : '') + '"><span class="tlv-n">' + esc(teamName(s, pm, m[k], ' · ')) + '</span><b class="tlv-s num">' + sc + '</b></div>';
      };
      return '<div class="tlv-court' + (m ? '' : ' idle') + '"' + (gid ? ' style="' + gVar(s, gid) + '"' : '') + '><div class="tlv-ch"><b class="tlv-cno">' + c.no + '코트</b>' +
        (m ? gFace(ctx, s, m.group) + '<span class="tlv-cg">' + esc(gOf(s, m.group).name) + ' · ' + stageLabel(m) + '</span><span class="tlv-on"><i></i>진행 중</span>' : '<span class="tlv-cg idle">쉬는 중</span>') + '</div>' +
        (m ? tm('a') + tm('b') : '<div class="tlv-empty">다음 경기를 준비하고 있어요</div>') +
        '<div class="tlv-nx">' + (c.next ? '다음 · ' + stageLabel(c.next) + ' ' + vs(ctx, s, c.next) : '다음 경기 없음') + '</div></div>';
    }).join('');
    var sts = v.groups.map(function (gr) {
      var g = gr.g;
      return '<div class="tlv-st" style="' + gVar(s, g.id) + '"><div class="tlv-sth">' + gFace(ctx, s, g.id, true) + '<b>' + esc(g.name) + '</b><span>' + (FMT[g.format] || '리그') + ' · ' + gr.done + '/' + gr.total + ' 경기 끝' + (gr.po ? ' · 플레이오프' : '') + '</span></div>' +
        '<table><thead><tr><th>순위</th><th class="t">팀</th><th>승</th><th>패</th><th>득실</th></tr></thead><tbody>' +
        gr.rows.map(function (r) {
          return '<tr><td class="num">' + r.rank + '</td><td class="t">' + esc(teamName(s, pm, r.team)) + '</td><td class="num">' + r.w + '</td><td class="num">' + r.l + '</td>' +
            '<td class="num ' + (r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : '') + '">' + (r.diff > 0 ? '+' + r.diff : r.diff < 0 ? '−' + (-r.diff) : '0') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }).join('');
    return '<div class="tlv"><header class="tlv-head"><span class="tq-lights" aria-hidden="true"></span><h1 class="tlv-title">' + esc(t.name) + '</h1><span class="tlv-ribbon">' + esc(TApp.LABEL) + '</span>' +
      '<div class="tlv-meta"><span class="tlv-live"><i></i>실시간</span><span>' + esc(ctx.md(t.date)) + (t.venue ? ' · ' + esc(t.venue) : '') + '</span></div></header>' +
      '<section class="tlv-courts" style="grid-template-columns:repeat(' + Math.max(v.courts.length, 1) + ',minmax(0,1fr))">' + courts + '</section>' +
      '<section class="tlv-sts" style="grid-template-columns:repeat(' + Math.max(v.groups.length, 1) + ',minmax(0,1fr))">' + sts + '</section></div>';
  });

  // ---------- 5. 전자 점수판 (#board/코트) ----------
  view('board', function (ctx, st) {
    var t = cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, sa = TApp.standalone(), court = sa && sa.court;
    tickOn(ctx);
    if (!court) return '<div class="tl-board tl-board-idle"><b>코트 번호가 없어요</b><p>주소 끝에 #board/1 처럼 코트 번호를 붙여 주세요.</p></div>';
    var b = boardModel(t, st.live, court);
    if (!b.m) {
      var n = b.next;
      return '<div class="tl-board tl-board-idle"><b class="tl-bc">' + court + '코트</b><p>지금 진행 중인 경기가 없어요</p>' +
        (n ? '<div class="tl-bnext"><span>다음 경기</span><b>' + esc(gOf(s, n.group).name) + ' · ' + stageLabel(n) + '</b><span>' + vs(ctx, s, n) + '</span></div>' : '') + '</div>';
    }
    var m = b.m, L = b.L;
    return '<div class="tl-board"><div class="tl-btag">' + court + '코트 · ' + esc(gOf(s, m.group).name) + ' · ' + stageLabel(m) + ' · ' + (m.target || 21) + '점</div><div class="tl-halves">' +
      ['a', 'b'].map(function (k) {
        return '<div class="tl-half s-' + k + '"><div class="tl-bside"><span class="tl-nm">' + esc(teamName(s, pm, m[k], ' · ')) + '</span><b class="tl-sc num">' + (k === 'a' ? L.score_a : L.score_b) + '</b></div></div>';
      }).join('') + '</div></div>';
  });

  return mkApi();

  function mkApi() {
    api.LONG_MIN = LONG_MIN; api.stageLabel = stageLabel; api.teamName = teamName; api.elapsedMin = elapsedMin; api.isLong = isLong; api.awayText = awayText;
    api.whyLines = whyLines; api.pickSuggest = pickSuggest; api.progressModel = progressModel; api.canFinish = canFinish; api.foldPending = foldPending;
    api.refModel = refModel; api.refTeam = refTeam; api.nextFor = nextFor; api.tvModel = tvModel; api.boardModel = boardModel; api.scoreErrText = scoreErrText;
    api.A = A; api.resetState = resetState;
    return api;
  }
})();
if (typeof module !== 'undefined') module.exports = TLive;
