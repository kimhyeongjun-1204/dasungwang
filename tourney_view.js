// 뚱뚱배 회원 보기 화면: 대회 홈 · 대진 · 순위(플레이오프 포함) · 홈 카드 — TApp.view('home' | 'bracket' | 'standings' | 'homeCard', …)
// 동작 이름은 't-v-' 로 시작. 계산은 아래 순수 함수(tview.test.js), 그리기는 그 결과를 HTML로만
var TView = (function () {
  'use strict';
  var S = { g: null };   // 대진·순위에서 고른 시드
  var START = '17:30';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function TT() { return typeof Tourney !== 'undefined' ? Tourney : window.Tourney; }

  // ================= 순수 함수 =================
  // ---- 이름·날짜 ----
  function entName(setup, eid, pm) {
    var e = (setup.entrants || []).filter(function (x) { return x.id === eid; })[0];
    if (!e) return '?';
    if (e.player_id) return (pm && pm[e.player_id] && pm[e.player_id].name) || e.guest || '?';
    return e.guest || '?';
  }
  function teamById(setup, tid) { return (setup.teams || []).filter(function (t) { return t.id === tid; })[0] || null; }
  function teamName(setup, tid, pm) {
    var t = teamById(setup, tid);
    if (!t) return '?';
    if (t.name) return t.name;
    return (t.e || []).map(function (eid) { return entName(setup, eid, pm); }).join('·');
  }
  // 12/16 김형준 "내 이름에 밑줄": 팀 이름 HTML(이스케이프됨) — 로그인한 내 이름만 <u class="tv-meu">
  function hesc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tnH(setup, tid, pm, plain) {   // plain: 내 이름 밑줄 없이(12/16 14:19 예측 화면은 '내 팀' 표시로 대신)
    var t = teamById(setup, tid);
    if (!t) return '?';
    if (t.name) return hesc(t.name);
    var me = typeof TApp !== 'undefined' && TApp.me ? TApp.me() : null;
    return (t.e || []).map(function (eid) {
      var e = (setup.entrants || []).filter(function (x) { return x.id === eid; })[0], n = hesc(entName(setup, eid, pm));
      return me && e && e.player_id === me && !plain ? '<u class="tv-meu">' + n + '</u>' : n;
    }).join('·');
  }
  function dateLabel(d) {
    var p = String(d || '').split('-'); if (p.length < 3) return d || '';
    return (+p[1]) + '/' + (+p[2]) + '(' + DOW[new Date(d + 'T00:00:00Z').getUTCDay()] + ')';
  }
  function dday(today, date) { return Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5); }
  function ddayLabel(n) { return n > 0 ? 'D-' + n : n === 0 ? 'D-DAY · 오늘' : n === -1 ? '어제 끝났어요' : '끝났어요'; }
  // 시드 이름 안의 급수 단어 → 얼굴 아이콘 (가장 긴 단어)
  function groupFace(name, gradeCh) {
    var best = null;
    Object.keys(gradeCh || {}).forEach(function (g) { if (String(name || '').indexOf(g) >= 0 && (!best || g.length > best.length)) best = g; });
    return best ? gradeCh[best] : null;
  }
  function splitGroupName(name) {
    var m = /^\s*(\d+\s*시드)\s*(.*)$/.exec(String(name || ''));
    return m ? [m[1], m[2].trim()] : ['', String(name || '').trim()];
  }
  // 화면에 보일 조 이름 (12/2 김형준: '시드'라는 말은 빼고 랍스터·소갈비처럼만 — 옛 이름 "1시드 랍스터"도 앞을 뗌)
  function gn(g) {
    if (!g) return '';
    var n = splitGroupName(g.name);
    return n[1] || (n[0] ? n[0].replace(/\s*시드/, '조') : '');
  }
  function formatText(g) { return g.format === 'league_po' ? '리그 → 4강·결승' : TT().FORMAT_NAME[g.format] || '리그 1바퀴'; }
  function fmtDiff(n) { return n > 0 ? '+' + n : n < 0 ? '−' + (-n) : '0'; }
  function hhmm(ms) { if (!ms) return ''; return new Date(ms + 9 * 3600e3).toISOString().slice(11, 16); }

  // ---- 경기 상태 ----
  function mState(m, live) {
    var L = live && live[m.id];
    if (!L) return { kind: 'wait', court: null, sa: null, sb: null, win: null };
    if (L.status === 'playing') return { kind: 'playing', court: L.court, sa: L.score_a, sb: L.score_b, win: null };
    return { kind: 'done', court: null, sa: L.score_a, sb: L.score_b, win: L.score_a > L.score_b ? 'a' : 'b' };
  }
  function noLabel(m) { return TT().stageName(m); }
  // 12/17 한 사람이 두 팀(다른 조)에 들 수 있음 → teamsOf는 전부, teamOf는 첫 팀
  function teamsOf(setup, pid) {
    if (!pid) return [];
    var e = (setup.entrants || []).filter(function (x) { return x.player_id === pid; }).map(function (x) { return x.id; });
    if (!e.length) return [];
    return (setup.teams || []).filter(function (t) { return (t.e || []).some(function (x) { return e.indexOf(x) >= 0; }); });
  }
  function teamOf(setup, pid) { return teamsOf(setup, pid)[0] || null; }
  var KORD = { playing: 0, wait: 1, done: 2 };
  // 내 팀 경기: 진행 중 → 대기 → 끝, 같은 상태는 번호 순
  function myMatches(setup, live, pid) {
    var ids = teamsOf(setup, pid).map(function (t) { return t.id; }); if (!ids.length) return [];
    return (setup.matches || []).filter(function (m) { return ids.indexOf(m.a) >= 0 || ids.indexOf(m.b) >= 0; }).map(function (m) {
      var side = ids.indexOf(m.a) >= 0 ? 'a' : 'b';
      return { m: m, side: side, opp: side === 'a' ? m.b : m.a, st: mState(m, live) };
    }).sort(function (x, y) { return KORD[x.st.kind] - KORD[y.st.kind] || (x.m.no || 0) - (y.m.no || 0); });
  }
  // 내 쪽 기준 문구
  function myLine(x) {
    var s = x.st, mine = x.side === 'a' ? s.sa : s.sb, opp = x.side === 'a' ? s.sb : s.sa;
    if (s.kind === 'wait') return { kind: 'wait', tag: '대기', score: '' };
    if (s.kind === 'playing') return { kind: 'playing', tag: '지금 ' + s.court + '코트', score: mine + ' : ' + opp };
    var win = s.win === x.side;
    return { kind: 'done', tag: win ? '승리' : '패배', score: mine + ' : ' + opp, win: win };
  }
  // 코트마다 지금 경기
  function courtsNow(t, live) {
    var ms = (t.setup.matches || []).filter(function (m) { var L = live && live[m.id]; return L && L.status === 'playing'; });
    var cs = (t.courts || []).slice();
    ms.forEach(function (m) { var c = live[m.id].court; if (c != null && cs.indexOf(c) < 0) cs.push(c); });
    cs.sort(function (a, b) { return a - b; });
    return cs.map(function (c) { return { court: c, m: ms.filter(function (m) { return live[m.id].court === c; })[0] || null }; });
  }
  function groupById(setup, gid) { return (setup.groups || []).filter(function (g) { return g.id === gid; })[0] || null; }
  function lotsOf(setup, gid, lots) { var g = groupById(setup, gid); return lots || (g && g.lots) || undefined; }
  function stand(setup, live, gid, lots) { return TT().standings(setup, live || {}, gid, { lots: lotsOf(setup, gid, lots) }); }
  function teamSummary(setup, live, gid, tid, lots) {
    var st = stand(setup, live, gid, lots), r = st.filter(function (x) { return x.team === tid; })[0] || { rank: 0, w: 0, l: 0, diff: 0 };
    var left = (setup.matches || []).filter(function (m) { return (m.a === tid || m.b === tid) && mState(m, live).kind !== 'done'; }).length;
    return { rank: r.rank, n: st.length, w: r.w, l: r.l, diff: r.diff, left: left };
  }

  // ---- 대진 ----
  function isPo(m) { return TT().isPo(m); }
  function leagueList(setup, live, gid) {
    return (setup.matches || []).filter(function (m) { return m.group === gid && !isPo(m); }).sort(function (x, y) { return (x.no || 0) - (y.no || 0); });
  }
  // 리그 표: 칸은 가로 팀 기준 (이김 w / 짐 l / 지금 now / 안 함 todo)
  function matrix(setup, live, gid) {
    var teams = (setup.teams || []).filter(function (t) { return t.group === gid; }).map(function (t) { return t.id; });
    var ms = leagueList(setup, live, gid);
    var rows = teams.map(function (r) {
      return { team: r, cells: teams.map(function (c) {
        if (r === c) return { self: true };
        return { items: ms.filter(function (m) { return (m.a === r && m.b === c) || (m.a === c && m.b === r); }).map(function (m) {
          var s = mState(m, live);
          if (s.kind === 'playing') return { id: m.id, txt: '지금', cls: 'now' };
          if (s.kind === 'wait') return { id: m.id, txt: m.no + '번째', cls: 'todo' };
          var mine = m.a === r ? s.sa : s.sb, opp = m.a === r ? s.sb : s.sa;
          return { id: m.id, txt: mine + ':' + opp, cls: mine > opp ? 'w' : 'l' };
        }) };
      }) };
    });
    return { teams: teams, rows: rows };
  }
  // 플레이오프 트리: 4강 2개(번호 순) → 결승, 3·4위전. 칸마다 리그 순위(seed)·시작 점수·점수·이긴 쪽
  function poTree(setup, live, gid, lots) {
    var ms = (setup.matches || []).filter(function (m) { return m.group === gid && isPo(m); });
    if (!ms.length) return null;
    var seed = {}; stand(setup, live, gid, lots).forEach(function (r) { seed[r.team] = r.rank; });
    var box = function (m) {
      if (!m) return null;
      var s = mState(m, live);
      return { m: m, st: s, rows: ['a', 'b'].map(function (k) {
        return { team: m[k], seed: seed[m[k]] || null, start: (k === 'a' ? m.start_a : m.start_b) || 0, score: k === 'a' ? s.sa : s.sb, win: s.win === k };
      }) };
    };
    var by = function (st) { return ms.filter(function (m) { return m.stage === st; }).sort(function (x, y) { return (x.no || 0) - (y.no || 0); }); };
    return { sf: by('sf').map(box), final: box(by('final')[0]), third: box(by('third')[0]) };
  }

  // ---- 순위 ----
  // done=false(리그 중)면 아직 같은 순위인 팀에 '추첨 필요'를 안 띄움 (0승 0패끼리 같은 것 등)
  function tieLabel(row, rows, done) {
    if (row.tie === 'h2h') return '승자승';
    if (row.tie === 'pf') return '다득점';
    if (row.tie === 'lot') return !(rows || []).some(function (o) { return o !== row && o.rank === row.rank; }) ? '추첨' : done === false ? '' : '추첨 필요';
    return '';
  }
  // 확정 순위: running(리그 중) / lots(추첨 남음) / final(리그 끝 1~3위) / po(4강 진출 1~4위, 플레이오프 중) / po_done(최종 1~4위)
  function podium(setup, live, gid, lots) {
    var lg = leagueList(setup, live, gid);
    if (!lg.length || !lg.every(function (m) { return mState(m, live).kind === 'done'; })) return { state: 'running', top: [] };
    var g = groupById(setup, gid);
    if (g && g.format === 'special') return { state: 'special', top: [] };
    var st = stand(setup, live, gid, lots);
    if (g && (g.format === 'ladder' || g.format === 'q6')) return podium2(setup, live, g, st);
    var po = g && g.format === 'league_po' && st.length >= 4;
    var top = st.slice(0, po ? 4 : 3);
    var open = top.some(function (r) { return st.some(function (o) { return o !== r && o.rank === r.rank; }); });
    if (open) return { state: 'lots', top: [] };
    if (!po) return { state: 'final', top: top.map(function (r) { return r.team; }) };
    var tr = poTree(setup, live, gid, lots);
    if (tr && tr.final && tr.third && tr.final.st.kind === 'done' && tr.third.st.kind === 'done') {
      var w = function (b, yes) { return b.rows.filter(function (r) { return r.win === yes; })[0].team; };
      return { state: 'po_done', top: [w(tr.final, true), w(tr.final, false), w(tr.third, true), w(tr.third, false)] };
    }
    return { state: 'po', top: top.map(function (r) { return r.team; }) };
  }
  // 계단식·6강 최종 순위(12/8). 리그 끝 → po(리그 순위 전부), 마지막 경기 끝 → po_done
  //  계단식: 마지막 칸 승자 1위, 그다음은 진 팀을 뒤 칸부터(l4 패자 2위, l3 패자 3위 …)
  //  6강: 결승 승자·패자, 준결승 진 두 팀 공동 3위(3·4위전 없음)
  function podium2(setup, live, g, st) {
    var open = st.some(function (r) { return st.some(function (o) { return o !== r && o.rank === r.rank; }); });
    if (open) return { state: 'lots', top: [] };
    var ms = (setup.matches || []).filter(function (m) { return m.group === g.id && isPo(m); }), by = {};
    ms.forEach(function (m) { by[m.stage] = m; });
    var done = function (m) { return m && mState(m, live).kind === 'done'; };
    var win = function (m) { return mState(m, live).win === 'a' ? m.a : m.b; }, lose = function (m) { return win(m) === m.a ? m.b : m.a; };
    var all = { state: 'po', top: st.map(function (r) { return r.team; }) };
    if (g.format === 'ladder') {
      var n = Math.min(st.length, +g.poTeams || st.length), last = 'l' + (n - 1);   // 12/17 상위 N팀만(poTeams)
      if (!done(by[last])) return all;
      var top = [win(by[last])], sub = ['계단 우승'];
      for (var k = n - 1; k >= 1; k--) if (by['l' + k]) { top.push(lose(by['l' + k])); sub.push(TT().stageName(by['l' + k]) + ' 패'); }
      return { state: 'po_done', top: top, sub: sub };
    }
    if (!done(by.final) || !done(by.sf1) || !done(by.sf2)) return all;
    var rk = {}; st.forEach(function (r, i) { rk[r.team] = i; });
    var thirds = [lose(by.sf1), lose(by.sf2)].sort(function (x, y) { return rk[x] - rk[y]; });   // 공동 3위는 리그 순위 순으로 보여 줌
    return { state: 'po_done', top: [win(by.final), lose(by.final)].concat(thirds), sub: ['결승 승자', '결승 패자', '준결승 패자', '준결승 패자'] };
  }
  function pickGroup(setup, sel, myGid) {
    var ids = (setup.groups || []).map(function (g) { return g.id; });
    if (sel && ids.indexOf(sel) >= 0) return sel;
    if (myGid && ids.indexOf(myGid) >= 0) return myGid;
    return ids[0] || null;
  }

  // ================= 그리기 =================
  function gColor(setup, gid) { return (window.Tourney || Tourney).groupColor(setup, gid); }   // 12/16 급수 색(다승왕과 같게)
  function faceHtml(ctx, ch, cls) { return ch ? '<i class="face face-' + ch + (cls ? ' ' + cls : '') + '" aria-hidden="true"></i>' : ''; }
  function gFace(ctx, g) { return groupFace(g && g.name, ctx.gradeCh); }
  function liveDot(st) { return '<span class="tv-rt"><i aria-hidden="true"></i>실시간' + (st.at ? ' · ' + hhmm(st.at) : '') + '</span>'; }
  function seedTag(ctx, setup, gid) {
    var g = groupById(setup, gid) || { name: gid };
    var ch = gFace(ctx, g);   // 12/16 급수 얼굴(다승왕처럼)
    return '<span class="tv-sd' + (ch ? ' hf' : '') + '" style="--g:' + gColor(setup, gid) + '">' + (ch ? '<i class="face face-' + ch + ' tv-sdf" aria-hidden="true"></i>' : '') + ctx.esc(gn(g)) + '</span>';
  }

  // 시드 고르기 칩 (대진·순위 같이)
  function chips(ctx, setup, gid) {
    var gs = setup.groups || [];
    return '<div class="tv-gs" role="group" aria-label="조 고르기" style="--n:' + Math.max(1, Math.min(gs.length, 4)) + '">' + gs.map(function (g) {
      // 12/16 김형준: 칩 이름은 '1시드·2시드'(조 이름 앞부분, 없으면 화면 이름), 오른쪽 위에 몇 코트
      var nm = splitGroupName(g.name)[0] || gn(g), ct = g.court != null ? TT().gCourts(g).join('·') + '코트' : '';
      return '<button class="tv-g" data-act="t-v-g" data-v="' + ctx.esc(g.id) + '" aria-pressed="' + (g.id === gid) + '" style="--g:' + gColor(setup, g.id) + '">' +
        (ct ? '<span class="tv-gct num">' + ct + '</span>' : '') + faceHtml(ctx, gFace(ctx, g)) + '<b>' + ctx.esc(nm) + '</b></button>';
    }).join('') + '</div>';
  }
  function curGroup(ctx, t) {
    var ms = teamsOf(t.setup, TApp.me());
    var gid = pickGroup(t.setup, S.g, ms[0] && ms[0].group);
    var mine = ms.filter(function (x) { return x.group === gid; })[0] || ms[0] || null;   // 이 조에 든 내 팀 먼저
    return { gid: gid, g: groupById(t.setup, gid), mine: mine };
  }

  // ---- 대회 홈 ----
  // 내 다음 경기(12/8 김형준): 몇 코트 · 몇 경기 뒤 · 약 몇 분 뒤. 경기 시간은 오늘 기록 평균(없으면 추정)
  function nextBox(ctx, s, live, tid) {
    var esc = ctx.esc, pm = ctx.pm(), now = qBase(TApp.cur(), Date.now()), n = TT().myNext(s, live, tid, now);   // 12/18 시작 전엔 17:30부터
    if (!n) return '';
    var opp = tnH(s, n.m.a === tid ? n.m.b : n.m.a, pm);
    if (n.kind === 'playing') return '<div class="tv-next now"><b>지금 ' + n.court + '코트에서 경기 중</b><div class="small">vs ' + opp + '</div></div>';
    // 12/18 09:38 외부 검토 "예상 시각(약 N분·N시쯤)은 전부 빼고 확실한 것만": 시작 전 = 그 코트 몇 번째, 시작 뒤 = 몇 경기 뒤
    var main = notStarted(live) ? '<span class="num">' + n.court + '</span>코트 · <span class="num">' + (n.ahead + 1) + '</span>번째 경기'
      : n.ahead === 0 ? '곧 내 차례 · <span class="num">' + n.court + '</span>코트로 와 주세요'
      : '<span class="num">' + n.court + '</span>코트 · <span class="num">' + n.ahead + '</span>경기 뒤';
    // 12/18 김형준 "한 경기 15분 예상도 지우고"
    return '<div class="tv-next"><span class="tv-next-t">다음 경기</span><b>' + main + '</b><div class="small">vs ' + opp + ' · ' + esc(noLabel(n.m)) + '</div></div>';
  }

  // ===== 12/17 15:15 김형준 "내가 몇 번째고 몇 경기 정도 뒤에 하겠구나 한눈에" =====
  // 대회 날 17:30 전이면 17:30부터 셈(아직 시작 전인데 '지금부터'로 셈하면 시각이 틀림)
  function qBase(t, now) {
    var d = t && t.date, st = d ? Date.parse(d + 'T17:30:00+09:00') : 0;
    return Math.max(now, st || 0);
  }
  // tids: 팀 하나 또는 여러 팀(두 팀에 든 사람) → 합쳐서 진행 중 먼저, 시각 순
  function myQ(t, live, tids) {
    tids = [].concat(tids || []).filter(Boolean);
    var base = qBase(t, Date.now()), out = [];
    tids.forEach(function (tid) { TT().myQueue(t.setup, live || {}, tid, base).forEach(function (x) { x.tid = tid; out.push(x); }); });
    return out.sort(function (x, y) { return (x.kind === 'playing' ? -1 : 0) - (y.kind === 'playing' ? -1 : 0) || x.min - y.min || x.ahead - y.ahead; });
  }
  // 내 경기 둘의 예상 시각이 한 경기 시간 안으로 붙으면 겹칠 수 있음(두 팀이거나, 2시드처럼 한 조가 두 코트를 쓸 때)
  function clashes(t, live, xs) {
    var bad = {};
    xs.forEach(function (x, i) {
      xs.slice(i + 1).forEach(function (y) {
        var cy = TT().cycleMin(t.setup, live || {}, x.m.target).min;
        // 12/17 고침: 같은 팀이면 지금 경기 → 다음 경기는 순서대로라 겹침이 아님(예전엔 경기 중이면 무조건 겹침으로 봄)
        if (x.tid === y.tid && (x.kind === 'playing' || y.kind === 'playing')) return;
        if (Math.abs(x.at - y.at) < cy * 60000) { bad[x.m.id] = 1; bad[y.m.id] = 1; }
      });
    });
    return bad;
  }
  // 대회에서 아직 아무 경기도 시작·끝나지 않았나(그 전엔 '몇 경기 뒤' 대신 그 코트 '몇 번째')
  function notStarted(live) {
    return !Object.keys(live || {}).some(function (k) { return live[k] && (live[k].status === 'playing' || live[k].status === 'done'); });
  }
  function mqHead(x, pre) {
    if (x.kind === 'playing') return '지금 <b class="num">' + x.court + '</b>코트에서 경기 중';
    if (pre) return '<b class="num">' + x.court + '</b>코트 · <b class="num">' + (x.ahead + 1) + '</b>번째 경기';
    return '<b class="num">' + x.court + '</b>코트 · ' + (x.ahead === 0 ? '곧 내 차례' : '<b class="num">' + x.ahead + '</b>경기 뒤');
  }
  // 줄 왼쪽 칸(예전 'N시쯤' 자리): 지금 / 시작 전엔 몇 번째 / 시작 뒤엔 다음·몇 경기 뒤
  function mqWhen(x, pre) {
    if (x.kind === 'playing') return '지금';
    if (pre) return '<b class="num">' + (x.ahead + 1) + '</b>번째';
    return x.ahead === 0 ? '<b>다음</b>' : '<b class="num">' + x.ahead + '</b>경기 뒤';
  }
  function mqRows(ctx, s, xs, tid, clash, pre) {
    var pm = ctx.pm(), multi = xs.some(function (x) { return x.tid && x.tid !== xs[0].tid; });
    clash = clash || {};
    return '<ol class="tv-mq-l">' + xs.map(function (x, i) {
      var me = x.tid || tid, oid = x.m.a === me ? x.m.b : x.m.a, opp = tnH(s, oid, pm);
      // 12/18 10:41 김형준 "코트는 작게, 상대 누군지와 상대 지금 순위를 크게, 작은 글자 몇 번째는 지워(왼쪽에 있으니)"
      var ork = '';
      if (TT().groupStarted(s, TApp.st.live || {}, x.m.group)) stand(s, TApp.st.live || {}, x.m.group).forEach(function (r) { if (r.team === oid) ork = ' <span class="tv-mq-rk num">' + r.rank + '위</span>'; });
      return '<li class="tv-mq ' + x.kind + (i === 0 ? ' first' : '') + (clash[x.m.id] ? ' tv-mq-clash' : '') + '"' + (multi ? ' style="--g:' + gColor(s, x.m.group) + '"' : '') + '><span class="tv-mq-at">' + mqWhen(x, pre) + '</span>' +
        '<span class="tv-mq-b"><b>vs ' + opp + ork + '</b><small>' + (multi ? seedTag(ctx, s, x.m.group) + ' ' : '') + (x.kind === 'playing' ? mqHead(x) : '<b class="num">' + x.court + '</b>코트') + '</small></span></li>';
    }).join('') + '</ol>';
  }
  // 대진 탭: 이 조의 지금 경기 + 다음 경기 3개(누구에게나). 내 팀 경기는 테두리
  function groupNextBox(ctx, t, live, gid, myId) {
    var s = t.setup, pm = ctx.pm(), xs = TT().groupNext(s, live, gid, qBase(t, Date.now()), 3);
    if (!xs.length) return '';
    // 12/18 08:15 김형준 "2코트 반복 제거, 이 조 다음 경기 옆에 붙여": 코트 하나인 조는 제목 옆에만(옮긴 경기가 없을 때)
    var cs = TT().gCourts(groupById(s, gid)), one = cs.length === 1 && xs.every(function (x) { return +x.court === +cs[0]; });
    // 12/18 왼쪽 칸에 지금·몇 번째·몇 경기 뒤 → 굵은 줄엔 코트만(한 코트 조는 제목에 있으니 없음)
    var pre = notStarted(live);
    var head = function (x) { return one ? '' : '<b class="num">' + x.court + '</b>코트'; };
    return '<section class="card tv-gnext" style="--g:' + gColor(s, gid) + '"><div class="tv-h"><h2>이 조 다음 경기' + (one ? ' <span class="tv-gn-ct"><b class="num">' + cs[0] + '</b>코트</span>' : '') + '</h2></div><ol class="tv-mq-l">' +
      xs.map(function (x) {
        var L = live[x.m.id], mine = myId && (x.m.a === myId || x.m.b === myId);
        var sc = x.kind === 'playing' && L ? ' <b class="num">' + L.score_a + ':' + L.score_b + '</b>' : '';
        var hd = head(x) + sc;
        return '<li class="tv-mq ' + x.kind + (mine ? ' first' : '') + '"><span class="tv-mq-at">' + mqWhen(x, pre) + '</span>' +
          '<span class="tv-mq-b">' + (hd ? '<b>' + hd + '</b>' : '') + '<small>' + tnH(s, x.m.a, pm) + ' vs ' + tnH(s, x.m.b, pm) + '</small></span></li>';   // 12/18 번째는 왼쪽 칸에
      }).join('') + '</ol></section>';
  }
  // 12/17 22:22 김형준 "그냥 늦음을 도우미와 각 개인이 누를 수 있게 하고 도착하면 ×로 제거": 대회 날 본인 '늦어요' / '도착했어요 ×'
  // 12/18 09:38 김형준 "못 옴은 필요 없고 늦음만, 늦음은 17:40 전에는 이용자도 쉽게": 17:40 전에만 '늦어요'(늦음으로 표시돼 있으면 × 도착했어요는 계속)
  function lateBox(ctx, st, t, solo) {
    if (ctx.today() !== t.date) return '';
    var cls = solo ? 'card tv-late solo' : 'tv-late';   // solo: 홈 맨 위·앱 홈 상자 밑에 혼자 있는 칸   // 서버(set_availability)가 당일만 받음
    var a = (st.away || {})[TApp.me()];
    if (a && (a.status === 'late' || a.status === 'out')) return '<div class="' + cls + ' on"><p>🕖 <b>늦음</b>으로 표시했어요 · 도착하면 눌러 주세요</p><button class="btn tv-late-x" data-act="t-late" data-v="here">× 도착했어요</button></div>';
    if (Date.now() >= Date.parse(t.date + 'T17:40:00+09:00')) return '';
    return '<div class="' + cls + '"><button class="btn tv-late-ask" data-act="t-late" data-v="late">🕖 늦어요</button></div>';   // 12/18 설명 문구 뺌
  }
  // 앱 내 정보 탭 카드: 다음 경기 크게 + 남은 경기
  function viewMyCard(ctx, st, inHome) {
    var t = TApp.cur();
    if (!t || !t.setup || !TApp.navOn(ctx.today())) return '';
    var ms = teamsOf(t.setup, TApp.me()), mt = ms[0], tid = mt && mt.id, ids = ms.map(function (x) { return x.id; });
    if (!tid) return '';
    var s = t.setup, live = st.live || {}, xs = myQ(t, live, ids), cl = clashes(t, live, xs), pre = notStarted(live);
    var mine = (s.matches || []).filter(function (m) { return ids.indexOf(m.a) >= 0 || ids.indexOf(m.b) >= 0; }).length;
    var top = !xs.length ? '<b>내 경기는 다 끝났어요</b>' : '<span class="tv-mycard-k">다음 경기</span><b class="tv-mycard-big">' + mqHead(xs[0], pre) + '</b>' +
      '<span class="tv-mycard-at">' + (ms.length > 1 ? seedTag(ctx, s, xs[0].m.group) + ' ' : '') + 'vs ' + tnH(s, xs[0].m.a === xs[0].tid ? xs[0].m.b : xs[0].m.a, ctx.pm()) + ' · ' + ctx.esc(noLabel(xs[0].m)) + '</span>' +
      (cl[xs[0].m.id] ? '<span class="tv-mq-warn">⚠ 내 다른 경기와 겹칠 수 있어요</span>' : '');
    // 12/18 외부 검토 "다음 경기가 내 팀 카드와 반복": 대회 홈에선 큰 다음 경기·늦어요(맨 위로 감) 빼고 '남은 내 경기' 목록만
    if (inHome) return xs.length ? '<section class="card tv-mycard" style="--g:' + gColor(s, mt.group) + '"><div class="tv-h"><h2>남은 내 경기</h2></div>' +   // 12/18 남은 수는 내 팀 카드에
      (Object.keys(cl).length ? '<p class="tv-mq-warn tv-mq-legend">⚠ 주황 테두리: 내 다른 경기와 겹칠 수 있어요</p>' : '') + mqRows(ctx, s, xs, tid, cl, pre) + '</section>' : '';
    return '<section class="card tv-mycard" style="--g:' + gColor(s, mt.group) + '"><div class="tv-h"><h2>내 뚱뚱배 경기</h2><span class="small muted">' + ms.map(function (x) { return tnH(s, x.id, ctx.pm()); }).join(' / ') + ' · ' + (mine - xs.length) + '/' + mine + '경기 끝</span></div>' +
      '<div class="tv-mycard-top">' + top + '</div>' +
      (Object.keys(cl).length ? '<p class="tv-mq-warn tv-mq-legend">⚠ 주황 테두리: 내 다른 경기와 겹칠 수 있어요</p>' : '') +
      (xs.length ? mqRows(ctx, s, xs, tid, cl, pre) : '') +
      lateBox(ctx, st, t) + (inHome ? '' : '<button class="btn tv-mycard-go" data-act="t-open">뚱뚱배 화면 열기 ›</button>') + '</section>';
  }

  // ===== 12/16 우승 예측 카드: 조마다 우승 팀 하나(돼장 "그 조 우승 침"). (16:20부터 마감은 대회 날 17:30) 원래 첫 경기 시작에 마감 =====
  function predCard(ctx, st, s, live) {
    var b = st.pred; if (!b) return '';
    var esc = ctx.esc, pm = ctx.pm(), TT = window.Tourney || Tourney, gs = TT.predGroups(s), mine = st.predMine;
    var gName = function (gid) { return esc(gn(groupById(s, gid))); };
    // 12/16 14:19 김형준 "나한테 속한 팀은 테두리(조 색) + 우측 위에 작게 내 팀(형광펜)"
    var myIds = teamsOf(s, TApp.me()).map(function (x) { return x.id; }), TAG = '<span class="tv-mytag">내 팀</span>';
    var tag = function (tid) { return tid && myIds.indexOf(tid) >= 0 ? TAG : ''; };
    // 12/16 김형준: 팀 버튼·앱 홈 상자엔 인원 없이, 14:04 "맨 위 오른쪽 상단에 N명 참여로 표시" → 카드 머리 오른쪽에만
    var head = TApp.YE_FLAGS + '<div class="tv-h"><h2>우승 예측</h2><span class="tv-pn"><b class="num">' + (+b.n || 0) + '</b>명 참여</span></div>';
    if (b.closed) {
      if (!mine) return '<section class="card tv-pred done">' + head + '<p class="small muted">예측 마감 · 조마다 우승 팀을 다 맞히면 상품</p></section>';
      // 12/16 김형준: 확률 대신 고른 팀의 지금 순위 상자(1위면 조 색으로 채움). 끝난 경기가 없는 조는 –
      var me1 = TT.predRanks(s, live, [{ p: 'me', picks: mine }])[0], played = gs.filter(function (g) { return me1.ranks[g] != null; }).length;
      var rows = gs.map(function (g) {
        var k = me1.ranks[g];
        return '<div class="tv-pr" style="--g:' + gColor(s, g) + '"><span class="tv-pr-g">' + faceHtml(ctx, gFace(ctx, groupById(s, g))) + gName(g) + '</span><b class="tv-pr-t">' + tnH(s, mine[g], pm, true) + tag(mine[g]) + '</b><span class="tv-pr-rk' + (k === 1 ? ' top' : '') + '">' + (k ? k + '위' : '–') + '</span>' + predLive(s, live, mine[g]) + '</div>';
      }).join('');
      return '<section class="card tv-pred done">' + head + '<p class="tv-pr-all">지금 순위로 <b class="num">' + gs.length + '</b>개 중 <b class="num">' + me1.hit + '</b>개 맞는 중' + (played < gs.length ? '<small class="muted"> · 아직 시작 안 한 조 ' + (gs.length - played) + '개</small>' : '') + '</p>' + rows +
        '<p class="small muted">상자 = 내가 고른 팀의 지금 조 순위. 리그가 끝났을 때 모두 1위면 성공</p></section>';
    }
    var mt = ctx.member && ctx.member(), logged = !!(mt && mt.ok && mt.token);
    if (!logged) return '<section class="card tv-pred">' + head + '<p class="small muted">조마다 우승할 팀을 하나씩 골라요. 다 맞히면 상품! 로그인하면 예측할 수 있어요. (' + esc(TApp.predDeadline(TApp.cur())) + '까지)</p></section>';
    // 12/16 김형준 "엉"(낸 뒤엔 접기): 냈고 '바꾸기'를 안 눌렀으면 요약만 — 19팀 버튼이 홈을 길게 만들어서
    var chg = changedPicks(st);
    var chgNote = chg.length ? '<p class="tv-pchg">🔄 내가 고른 ' + chg.map(function (tid) { return '<b>' + tnH(s, tid, pm, true) + '</b>'; }).join(', ') + ' 팀 구성이 바뀌었어요. 그대로 둬도 되고, 바꾸려면 아래 바꾸기</p>' : '';
    if (mine && !S.pedit) {
      return '<section class="card tv-pred">' + head + chgNote + '<p class="tv-pr-ok">냈어요 ✓ <small class="muted">' + esc(TApp.predDeadline(TApp.cur())) + '까지 바꿀 수 있어요</small></p>' +
        gs.map(function (g) {
          var gg = groupById(s, g), ch = gFace(ctx, gg);
          return '<div class="tv-ps" style="--g:' + gColor(s, g) + '">' + (ch ? '<i class="face face-' + ch + '" role="img" aria-label="' + esc(gn(gg)) + '"></i>' : '<span class="tv-ps-g">' + gName(g) + '</span>') + '<b>' + tnH(s, mine[g], pm, true) + '</b>' + tag(mine[g]) + '</div>';
        }).join('') +
        '<button type="button" class="btn sm tv-pedit" data-act="t-v-pedit">바꾸기</button></section>';
    }
    var pk = S.pk || (mine ? Object.assign({}, mine) : {});
    var full = gs.every(function (g) { return pk[g]; }), same = mine && gs.every(function (g) { return pk[g] === mine[g]; });
    var out = '<section class="card tv-pred">' + head +
      '<p class="small muted">조마다 우승할 팀을 하나씩 골라요. 다 맞히면 상품! ' + esc(TApp.predDeadline(TApp.cur())) + '까지 바꿀 수 있어요.</p>' +
      (mine ? '<p class="tv-pr-ok">냈어요 ✓</p>' : '') +
      gs.map(function (g) {
        return '<div class="tv-pg" style="--g:' + gColor(s, g) + '"><b class="tv-pg-h">' + faceHtml(ctx, gFace(ctx, groupById(s, g))) + gName(g) + '</b><div class="tv-pg-l">' + teamsIn(s, g).map(function (t) {
          return '<button type="button" class="tv-pk' + (myIds.indexOf(t.id) >= 0 ? ' tv-pk-me' : '') + '" data-act="t-v-pk" data-g="' + esc(g) + '" data-t="' + esc(t.id) + '" aria-pressed="' + (pk[g] === t.id) + '"><span class="tv-pk-n">' + tnH(s, t.id, pm, true) + '</span>' + tag(t.id) +
            '</button>';
        }).join('') + '</div></div>';
      }).join('');
    // 12/16 김형준: 같은 조합(조마다 같은 팀)은 먼저 낸 사람만 — 서버도 막음(taken)
    var eqP = function (a, x) { return gs.every(function (g) { return a[g] === x[g]; }); };
    var taken = full && (b.taken || []).some(function (x) { return eqP(x, pk) && !(mine && eqP(x, mine)); });
    var dis = !full || same || taken || (st.busy && st.busy.pred);
    if (taken) out += '<p class="tv-ptaken">이미 다른 사람이 고른 조합이에요. 한 팀 이상 바꿔 주세요.</p>';
    return out + '<div class="tv-pbtns">' + (mine ? '<button type="button" class="btn tv-pedit-no" data-act="t-v-pedit-no">취소</button>' : '') +
      '<button type="button" class="btn tv-psub" data-act="t-v-psub"' + (dis ? ' disabled' : '') + '>' + (mine ? '바꾸기' : '예측 내기') + '</button></div></section>';
  }
  function teamsIn(s, gid) { return (s.teams || []).filter(function (t) { return t.group === gid; }); }

  // 12/16 대회 홈·앱 홈 예측 상자(누르면 예측 화면) — 한 줄 상태
  // 12/18 09:54 김형준 "1시드 두 팀 한 명씩 맞바꿈 — 예측은 고른 팀 그대로, 그 팀을 고른 사람에게 바꾸고 싶으면 바꾸라고": 대회 id → 구성이 바뀐 팀 id
  var TEAM_CHANGED = { ddb20261218: ['1t1', '1t4'] };
  function changedPicks(st) {
    var t = TApp.cur(), ids = (t && TEAM_CHANGED[t.id]) || [], mine = st.predMine;
    if (!mine || !st.pred || st.pred.closed) return [];
    return Object.keys(mine).map(function (g) { return mine[g]; }).filter(function (tid) { return ids.indexOf(tid) >= 0; });
  }
  function predLine(st, s, live) {
    var b = st.pred, mine = st.predMine, TT = window.Tourney || Tourney, gs = TT.predGroups(s);
    if (changedPicks(st).length) return '🔄 고른 팀 구성이 바뀌었어요 · 확인하기';
    if (b.closed) {
      if (!mine) return '예측 마감 · 결과 보기';
      var me1 = TT.predRanks(s, live, [{ p: 'me', picks: mine }])[0];
      return '지금 순위로 ' + gs.length + '개 중 <b class="num">' + me1.hit + '</b>개 맞는 중';
    }
    return mine ? '냈어요 ✓ · 바꾸기' : '조마다 우승 팀 고르기';
  }
  // 12/17 22:21 김형준 "내 예측 각 몇 등인지(빔프처럼 상자로 작게 1등처럼 3개), 내 예측 경기가 어디서 진행 중인지"
  function givenNames(setup, tid, pm) {
    var t = teamById(setup, tid); if (!t) return '?';
    if (t.name) return hesc(t.name);
    return (t.e || []).map(function (eid) { var n = entName(setup, eid, pm) || ''; return hesc(n.length >= 3 ? n.slice(1) : n); }).join('·');
  }
  // 그 팀이 지금 뛰는 코트 (12/17 "내 예측 경기가 어디서 진행 중인지")
  function predLive(s, live, tid) {
    var pl = (s.matches || []).filter(function (m) { return (m.a === tid || m.b === tid) && live && live[m.id] && live[m.id].status === 'playing'; })[0];
    return pl ? '<span class="tv-pbx-live">● ' + live[pl.id].court + '코트 경기 중</span>' : '';
  }
  function predMineBoxes(ctx, s, live, mine) {
    var TT = window.Tourney || Tourney, gs = TT.predGroups(s), pm = ctx.pm();
    var rk = TT.predRanks(s, live, [{ p: 'me', picks: mine }])[0].ranks;
    return '<span class="tv-pbxs">' + gs.map(function (g) {
      var tid = mine[g], k = rk[g];
      var lv = predLive(s, live, tid);
      return '<span class="tv-pbx' + (k === 1 ? ' top' : '') + (lv ? ' on' : '') + '" style="--g:' + gColor(s, g) + '">' + faceHtml(ctx, gFace(ctx, groupById(s, g))) +
        '<b class="tv-pbx-n">' + givenNames(s, tid, pm) + '</b><span class="tv-pbx-k">' + (k ? '<b class="num">' + k + '위</b>' : '경기 전') + '</span>' +
        lv + '</span>';
    }).join('') + '</span>';
  }
  function predBox(ctx, st, s, live) {
    if (!st.pred) return '';
    return '<button class="card tv-pbox' + (st.predMine ? ' mine' : '') + '" data-act="t-go" data-v="pred"><b>🏆 우승 예측</b><span class="tv-pbox-l">' + predLine(st, s, live) + '</span><span class="tv-pbox-go" aria-hidden="true">›</span>' +
      (st.predMine ? predMineBoxes(ctx, s, live || {}, st.predMine) : '') + '</button>';
  }
  // 12/18 08:35 김형준 "내 팀을 몇 명이 예측했나, 다승왕처럼 예측 순위 전체, 시드별"
  // 시드별: 팀마다 몇 명이 우승으로 골랐는지(마감 전에도 공개되는 수), 많은 순
  function predCountsBox(ctx, s, pred, mine) {
    var TT2 = window.Tourney || Tourney, gs = TT2.predGroups(s), pm = ctx.pm(), counts = (pred && pred.counts) || {};
    if (!pred || !pred.n) return '';
    return '<section class="card tv-pcnt"><div class="tv-h"><h2>시드별 예측</h2><span class="small muted"><b class="num">' + pred.n + '</b>명 참여</span></div>' + gs.map(function (g) {   // 12/18 11:31 김형준 "N명 참여는 넣어"
      var c = counts[g] || {}, ts = (s.teams || []).filter(function (t) { return t.group === g; }).slice().sort(function (a, b) { return (c[b.id] || 0) - (c[a.id] || 0); });
      var max = Math.max.apply(null, ts.map(function (t) { return c[t.id] || 0; }).concat([1]));
      return '<div class="tv-pcnt-g" style="--g:' + gColor(s, g) + '"><div class="tv-pcnt-h">' + seedTag(ctx, s, g) + '</div>' + ts.map(function (t) {
        var n = c[t.id] || 0;
        return '<div class="tv-pcnt-row' + (mine && mine[g] === t.id ? ' mine' : '') + '"><span class="tv-pcnt-n">' + tnH(s, t.id, pm) + '</span>' +
          '<span class="tv-pcnt-bar"><i style="width:' + Math.round(n / max * 100) + '%"></i></span><span class="tv-pcnt-c"><b class="num">' + n + '</b>명</span></div>';
      }).join('') + '</div>';
    }).join('') + '</section>';
  }
  // 예측 순위 전체(마감 뒤에만 — 누가 뭘 골랐는지는 마감 뒤 공개): 지금 1위 맞힌 수 많은 순 → 고른 팀 순위 합 적은 순
  function predBoard(ctx, s, live, pred) {
    if (!pred || !pred.closed || !pred.list || !pred.list.length) return '';
    var TT2 = window.Tourney || Tourney, gs = TT2.predGroups(s), pm = ctx.pm(), me = TApp.me(), esc = ctx.esc;
    var rows = TT2.predRanks(s, live, pred.list), started = gs.some(function (g) { return TT2.groupStarted && TT2.groupStarted(s, live, g); });
    return '<section class="card tv-plb"><div class="tv-h"><h2>예측 순위</h2><span class="small muted">' + (started ? '지금 1위 맞힌 수 순' : '경기 시작 전') + '</span></div><ol class="tv-plb-l">' +
      rows.map(function (r, i) {
        var nm = (pm[r.p] && pm[r.p].name) || '?';
        return '<li class="tv-plb-row' + (r.p === me ? ' mine' : '') + '" data-p="' + esc(r.p) + '"><span class="tv-plb-k num">' + (i + 1) + '</span><b class="tv-plb-nm">' + esc(nm) + '</b>' +
          '<span class="tv-plb-ps">' + gs.map(function (g) {
            var k = r.ranks[g];
            return '<span class="tv-plb-p' + (k === 1 ? ' top' : '') + '" style="--g:' + gColor(s, g) + '">' + givenNames(s, r.picks && r.picks[g], pm) + ' <b class="num">' + (k ? k + '위' : '–') + '</b></span>';
          }).join('') + '</span><span class="tv-plb-hit num">' + (started ? '★' + r.hit : '') + '</span></li>';
      }).join('') + '</ol></section>';
  }
  // 내 팀 카드: 우리 팀을 우승으로 고른 사람 수(12/18)
  function myPredCount(st, team) {
    var n = st.pred && st.pred.counts && st.pred.counts[team.group] && st.pred.counts[team.group][team.id];
    return n ? '<p class="tv-me-pc">🏆 <b class="num">' + n + '</b>명이 우리 팀 우승을 예측했어요</p>' : '';
  }
  function viewPred(ctx, st) {
    var t = TApp.cur(); if (!t) return '';
    var live = st.live || {};
    return (predCard(ctx, st, t.setup, live) || '<section class="card empty"><b>예측을 불러오지 못했어요.</b></section>') +
      predCountsBox(ctx, t.setup, st.pred, st.predMine) + predBoard(ctx, t.setup, live, st.pred);
  }
  function viewHome(ctx, st) {
    var t = TApp.cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, live = st.live || {};
    var me = TApp.me(), mines = teamsOf(s, me), mine = mines[0] || null;
    var out = mine ? lateBox(ctx, st, t, true) : '';   // 12/18 09:38 김형준 "늦음은 17:40 전에는 이용자도 쉽게" → 대회 홈 맨 위
    // 12/17 다 끝나면 맨 위에 리뷰 배너
    if (reviewReady(ctx, st)) out += '<button class="card tv-rvban" data-act="t-go" data-v="review"><span class="tv-rvban-t">🏆 대회가 끝났어요</span><span class="tv-rvban-l">우승 팀 · 오늘의 상 · 내 대회 리뷰 보기 <b>›</b></span></button>';
    if (mine) mines.forEach(function (mine, mi) {   // 12/17 두 팀에 든 사람은 팀마다 카드
      var g = groupById(s, mine.group), sm = teamSummary(s, live, mine.group, mine.id);
      out += '<section class="card tv-me" style="--g:' + gColor(s, mine.group) + '"><div class="tv-me-h">' + faceHtml(ctx, pm[me] && ctx.gradeCh[pm[me].grade]) +
        '<div class="tv-me-n"><b>' + tnH(s, mine.id, pm) + '</b></div>' +   // 12/18 김형준 "내 팀 랍스터 문구 필요없" (조는 얼굴·색으로)
        (TT().groupStarted(s, live, mine.group) ? '<div class="tv-me-rk"><b class="num">' + sm.rank + '위</b><small>' + sm.n + '팀 중</small></div></div>' : '<div class="tv-me-rk"><b class="num">–</b><small>경기 전</small></div></div>') +
        nextBox(ctx, s, live, mine.id) +   // 12/18 외부 검토 "홈은 내 다음 경기가 먼저"
        '<div class="tv-stats"><div><b class="num">' + sm.w + '승 ' + sm.l + '패</b><small>전적</small></div>' +
        '<div><b class="num ' + (sm.diff > 0 ? 'up' : sm.diff < 0 ? 'down' : '') + '">' + fmtDiff(sm.diff) + '</b><small>득실</small></div>' +
        '<div><b class="num">' + sm.left + '경기</b><small>남음</small></div></div>' + myPredCount(st, mine) + '</section>';   // 12/17 늦어요는 아래 '내 뚱뚱배 경기' 카드에
    });
    else {
      out += '<section class="card tv-guest"><b>이번 대회 참가자가 아니에요</b><span class="small muted">경기와 순위는 함께 볼 수 있어요.</span></section>';
    }
    out += predBox(ctx, st, s, live);   // 12/16: 홈엔 상자만, 예측은 예측 화면에서
    // 실시간 코트 (12/2 김형준: '지금 코트' → '실시간', 내 경기 위로. 회원 폰 '심판 하기'는 없앰 — 심판은 코트 태블릿)
    var cs = courtsNow(t, live), any = cs.some(function (c) { return c.m; });
    out += '<section class="card tv-courts"><div class="tv-h"><h2>실시간</h2>' + liveDot(st) + '</div>' +
      (!any ? '<p class="small muted">지금 진행 중인 경기가 없어요.</p>' : '<div class="tv-cl">' + cs.map(function (c) {
        if (!c.m) return '<div class="tv-ct off"><span class="tv-cno">' + c.court + '코트</span><span class="small muted">비어 있어요</span></div>';
        var m = c.m, L = live[m.id];
        return '<div class="tv-ct on">' +
          '<span class="tv-ct-h"><span class="tv-cno">' + c.court + '코트</span>' + seedTag(ctx, s, m.group) + '<span class="small muted num">' + esc(noLabel(m)) + '</span></span>' +
          '<span class="tv-ct-r"><span class="tv-ct-n">' + tnH(s, m.a, pm) + '</span><b class="num tv-pa">' + L.score_a + '</b></span>' +
          '<span class="tv-ct-r"><span class="tv-ct-n">' + tnH(s, m.b, pm) + '</span><b class="num tv-pb">' + L.score_b + '</b></span></div>';
      }).join('') + '</div>') + '</section>';
    if (mine) {
      // 12/17 22:34 김형준 "내 정보 => 다승왕 탭에" → 하단 내 정보 탭을 빼서, 남은 내 경기(코트·몇 경기 뒤·약 몇 시·늦어요)는 여기 대회 홈에. 아래 '내 경기'는 끝난 경기 결과만
      out += viewMyCard(ctx, st, true);
      var xs = myMatches(s, live, me).filter(function (x) { return myLine(x).kind === 'done'; });
      if (xs.length) out += '<section class="card tv-my"><div class="tv-h"><h2>끝난 내 경기</h2></div>' +
        (xs.length ? xs.map(function (x) {
          var ln = myLine(x), opp = tnH(s, x.opp, pm);   // 12/18 외부 검토: 줄마다 조·번째 뺌
          if (ln.kind === 'playing') return '<div class="tv-mm now"><div class="tv-mm-top"><span class="tv-live">' + esc(ln.tag) + '</span><b class="num tv-sc">' + ln.score + '</b></div>' +
            '<div class="tv-mm-vs"><b>우리</b> <span class="muted">vs</span> ' + opp + '</div></div>';
          return '<div class="tv-mm ' + ln.kind + '"><span class="tv-tag ' + (ln.kind === 'done' ? (ln.win ? 'w' : 'l') : 'wait') + '">' + esc(ln.tag) + '</span>' +
            '<span class="tv-mm-vs"><span class="muted">vs</span> ' + opp + '</span>' +
            '<b class="num tv-sc">' + (ln.score || '') + '</b></div>';
        }).join('') : '<p class="small muted">아직 정해진 경기가 없어요.</p>') + '</section>';
    }
    // 12/18 외부 검토 "홈 맨 아래 조 순위는 빼기"(내 순위는 내 팀 카드, 전체는 순위 탭). 참가자가 아니면 조별 1위는 그대로
    if (!mine) out += leadersCard(ctx, s, live, null, '조별 1위');
    // 12/17 김형준 "대회 정보는 필요 없어": 날짜·시작·장소·조·코트 카드 뺌
    return out;
  }
  // 시드마다 1위 (except: 뺄 시드)
  function leadersCard(ctx, s, live, except, title) {
    var pm = ctx.pm(), esc = ctx.esc;
    var gs = (s.groups || []).filter(function (g) { return g.id !== except; });
    if (!gs.length) return '';
    return '<section class="card tv-lead"><h2>' + esc(title) + '</h2>' + gs.map(function (g) {
      var started = leagueList(s, live, g.id).some(function (m) { return mState(m, live).kind === 'done'; });
      var r = started ? stand(s, live, g.id)[0] : null;
      return '<div class="tv-lr">' + faceHtml(ctx, gFace(ctx, g)) + '<span class="tv-lr-g">' + esc(gn(g)) + '</span>' +
        (r ? '<span class="tv-lr-n">' + tnH(s, r.team, pm) + '</span><span class="num muted">' + r.w + '승 ' + r.l + '패</span>'
          : '<span class="tv-lr-n muted">아직 경기 전</span>') + '</div>';
    }).join('') + '</section>';
  }

  // ---- 대진 ----
  var LETTER = 'ABCDEFGHIJKLMNOP';
  function viewBracket(ctx, st) {
    var t = TApp.cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, live = st.live || {};
    var c = curGroup(ctx, t), g = c.g;
    if (!g) return '<section class="card empty"><b>아직 대진이 없어요.</b></section>';
    var gid = g.id, mx = matrix(s, live, gid), myId = c.mine && c.mine.id;
    if (g.format === 'special') {   // 스페셜(12/8): 순위·리그 표 없이 경기만
      var sp = leagueList(s, live, gid);
      return chips(ctx, s, gid) + '<section class="card tv-list" style="--g:' + gColor(s, gid) + '"><div class="tv-h"><h2>' + esc(gn(g)) + '</h2><span class="small muted">' + (g.court ? TT().gCourts(g).join('·') + '코트 · ' : '') + (g.target || 21) + '점 · 순위 없음</span></div>' +
        (sp.length ? sp.map(function (m) { return listRow(ctx, s, m, live, myId); }).join('') : '<p class="small muted">아직 경기가 없어요.</p>') + '</section>';
    }
    var letter = {}; mx.teams.forEach(function (id, i) { letter[id] = LETTER[i] || '?'; });
    var out = chips(ctx, s, gid);
    // 12/17 김형준 "대진 전체로 나와 있는 거 보기 힘들어": 내 조면 내 경기 먼저, 리그 표·전체 순서는 접어 둠
    var inG = !!(c.mine && c.mine.group === gid);
    // 12/18 외부 검토: 대진의 '내 경기'는 홈 '남은 내 경기'와 같아서 뺌
    out += groupNextBox(ctx, t, live, gid, inG ? myId : null);   // 12/17 20:10 "대진 더 간단하게": 이 조 다음 경기 몇 개
    out += '<section class="card tv-grp" style="--g:' + gColor(s, gid) + '"><div class="tv-gh">' + faceHtml(ctx, gFace(ctx, g), 'tv-gface') +
      '<div><h2>' + esc(gn(g)) + ' · ' + mx.teams.length + '팀</h2><span class="small muted">' + (g.court ? TT().gCourts(g).join('·') + '코트 · ' : '') + (g.target || 21) + '점 ' + formatText(g) + ' · 듀스 없음</span></div></div>' +
      '<ol class="tv-teams">' + mx.teams.map(function (id) {
        return '<li' + (id === myId ? ' class="me"' : '') + '><span class="tv-lt">' + letter[id] + '</span><span>' + tnH(s, id, pm) + '</span>' + (id === myId ? ' <span class="chip tv-mine">내 팀</span>' : '') + '</li>';
      }).join('') + '</ol>' +
      (mx.teams.length > 1 ? '<details class="tv-fold tv-mxd"><summary>리그 표 보기</summary><div class="tv-mx-w"><table class="tv-mx" style="--n:' + mx.teams.length + '" aria-label="' + esc(gn(g)) + ' 리그 표"><thead><tr><th scope="col" class="tv-mx-c"></th>' + mx.teams.map(function (id) { return '<th scope="col">' + letter[id] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        mx.rows.map(function (r) {
          return '<tr' + (r.team === myId ? ' class="me"' : '') + '><th scope="row">' + letter[r.team] + ' ' + tnH(s, r.team, pm) + '</th>' + r.cells.map(function (cl) {
            if (cl.self) return '<td class="self"></td>';
            var one = cl.items.length === 1 ? ' class="' + cl.items[0].cls + '"' : '';
            return '<td' + one + '>' + cl.items.map(function (it) { return '<span class="num ' + it.cls + '">' + esc(it.txt) + '</span>'; }).join('') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div><div class="tv-legend"><span><b>21:18</b> 가로 팀 승리</span><span>번호 = 몇 번째 경기</span></div></details>' : '') +
      '</section>';
    // 경기 순서
    var ms = leagueList(s, live, gid);
    var left = ms.filter(function (m) { return !live[m.id] || live[m.id].status !== 'done'; }).length;
    var gcs = TT().gCourts(g);   // 12/18 13:12 단톡 대진표: 코트 둘인 조(소갈비 3·4)는 대기 줄에 몇 코트인지
    out += '<section class="card tv-list"><details class="tv-fold tv-ordd"><summary>전체 경기 순서 <span class="num">' + ms.length + '</span>경기' +
      '<span class="small muted"> · 남은 ' + left + (g.court ? ' · ' + TT().gCourts(g).join('·') + '코트' : '') + '</span></summary>' +
      (ms.length ? ms.map(function (m) { return listRow(ctx, s, m, live, myId, gcs.length > 1 ? (m.court != null ? +m.court : gcs[0]) : null); }).join('') : '<p class="small muted">아직 경기가 없어요.</p>') + '</details></section>';
    if (g.format === 'league_po') out += poCard(ctx, s, live, g, myId);
    else if (g.format === 'ladder' || g.format === 'q6') out += poList(ctx, s, live, g, myId);
    return out;
  }
  function listRow(ctx, s, m, live, myId, court) {
    var esc = ctx.esc, pm = ctx.pm(), x = mState(m, live);
    var nm = function (k) { var w = x.win === k; return '<span class="tv-ln' + (m[k] === myId ? ' mine' : '') + (w ? ' w' : '') + '">' + tnH(s, m[k], pm) + '</span>'; };
    var stTxt = x.kind === 'wait' ? '<span class="tv-ls wait">' + (court ? court + '코트 ' : '') + '대기</span>' : x.kind === 'playing' ? '<span class="tv-ls now">지금 ' + x.court + '코트 <b class="num">' + x.sa + ':' + x.sb + '</b></span>'
      : '<span class="tv-ls done">끝 <b class="num">' + x.sa + ':' + x.sb + '</b></span>';
    return '<div class="tv-lrow ' + x.kind + '"><span class="tv-no num">' + esc(noLabel(m)) + '</span><span class="tv-lvs">' + nm('a') + ' <i>vs</i> ' + nm('b') + '</span>' + stTxt + '</div>';
  }
  // 계단식·6강 플레이오프: 칸 목록(이미 만든 칸) + 방식 안내
  function poList(ctx, s, live, g, myId) {
    var h = g.handicap == null ? 3 : g.handicap, ms = (s.matches || []).filter(function (m) { return m.group === g.id && isPo(m); }).sort(function (x, y) { return (x.no || 0) - (y.no || 0); });
    var how = g.format === 'ladder' ? (g.poTeams ? '상위 ' + g.poTeams + '팀: ' + g.poTeams + '위 vs ' + (g.poTeams - 1) + '위부터, 이긴 팀이 다음 순위 팀과 붙어 1위까지 올라가요.' : '꼴찌 두 팀부터: 이긴 팀이 다음 순위 팀과 붙어 1위까지 올라가요.') : '6강 4위-5위 · 3위-6위 → 준결승(1·2위 직행) → 결승.';
    return '<section class="card tv-list tv-pocard" style="--g:' + gColor(s, g.id) + '"><div class="tv-h"><h2>플레이오프</h2><span class="small muted">위 순위 팀 ' + h + ':0 시작 · ' + (g.poTarget || g.target || 21) + '점</span></div>' +
      '<p class="small muted">' + how + '</p>' + (ms.length ? ms.map(function (m) { return listRow(ctx, s, m, live, myId); }).join('') : '<p class="small muted">리그가 다 끝나면 첫 경기가 나와요.</p>') + '</section>';
  }
  function poBox(ctx, s, b, empty) {
    var esc = ctx.esc, pm = ctx.pm();
    if (!b) return '<div class="bm ph"><div class="t"><span class="n">' + esc(empty[0]) + '</span></div><div class="t"><span class="n">' + esc(empty[1]) + '</span></div></div>';
    var stage = b.m.stage === 'sf';
    return '<div class="bm' + (b.st.kind === 'playing' ? ' on' : '') + '">' + b.rows.map(function (r) {
      var cls = b.st.kind === 'done' ? (r.win ? 'win' : 'lose') : '';
      var badge = stage && r.seed ? '<span class="sd">' + r.seed + '위</span>' : r.start ? '<span class="sd">' + r.start + ':0</span>' : '';
      return '<div class="t' + (cls ? ' ' + cls : '') + '">' + badge + '<span class="n">' + tnH(s, r.team, pm) + '</span><span class="s num">' + (r.score == null ? '–' : r.score) + '</span></div>';
    }).join('') + '</div>';
  }
  function poStatus(b, name) {
    if (!b) return name + ' · 대기';
    return name + ' · ' + (b.st.kind === 'playing' ? b.st.court + '코트 진행 중' : b.st.kind === 'done' ? '끝' : '대기');
  }
  function poCard(ctx, s, live, g, myId) {
    var tr = poTree(s, live, g.id), h = g.handicap == null ? 3 : g.handicap;
    var head = '<div><h2>플레이오프</h2><span class="small muted">조 순위 높은 팀이 ' + h + ':0으로 시작 · ' + (g.poTarget || g.target || 21) + '점 · 듀스 없음</span></div>';
    if (!tr) return '<section class="card tv-pocard" style="--g:' + gColor(s, g.id) + '">' + head + '<p class="small muted">리그가 다 끝나면 4강 대진이 나와요 (1위-4위, 2위-3위). 이긴 팀끼리 결승, 진 팀끼리 3·4위전을 해요.</p></section>';
    var sf = tr.sf, live1 = function (b) { return b && b.st.kind === 'playing'; };
    return '<section class="card tv-pocard" style="--g:' + gColor(s, g.id) + '">' + head +
      '<div class="tv-po"><div class="tv-po-l"><div class="tv-po-cap' + (live1(sf[0]) ? ' on' : '') + '">' + poStatus(sf[0], '4강') + '</div>' + poBox(ctx, s, sf[0], ['1위', '4위']) +
      (sf[1] ? '<div class="tv-po-cap' + (live1(sf[1]) ? ' on' : '') + '">' + poStatus(sf[1], '4강') + '</div>' : '') + poBox(ctx, s, sf[1], ['2위', '3위']) + '</div>' +
      '<div class="tv-po-line" aria-hidden="true"></div>' +
      '<div class="tv-po-r"><div class="tv-po-cap' + (live1(tr.final) ? ' on' : '') + '">' + poStatus(tr.final, '결승') + '</div>' + poBox(ctx, s, tr.final, ['4강 승자', '4강 승자']) + '</div></div>' +
      '<div class="tv-po-3"><div class="tv-po-cap' + (live1(tr.third) ? ' on' : '') + '">' + poStatus(tr.third, '3·4위전') + '</div>' + poBox(ctx, s, tr.third, ['4강 패자', '4강 패자']) + '</div>' +
      '<p class="small muted">\'' + h + ':0\'은 시작 점수예요. 리그 순위가 높은 팀이 ' + h + '점 먼저 갖고 시작해요.</p></section>';
  }

  // ---- 순위 ----
  function viewStandings(ctx, st) {
    var t = TApp.cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, live = st.live || {};
    var c = curGroup(ctx, t), g = c.g;
    if (!g) return '<section class="card empty"><b>아직 순위가 없어요.</b></section>';
    var gid = g.id, myId = c.mine && c.mine.id, rows = stand(s, live, gid), pd = podium(s, live, gid);
    var playingCourt = {};
    (s.matches || []).forEach(function (m) { var x = mState(m, live); if (m.group === gid && x.kind === 'playing') { playingCourt[m.a] = x.court; playingCourt[m.b] = x.court; } });
    var out = chips(ctx, s, gid);
    // 확정 순위
    var MED = ['1위', '2위', '3위', '4위'];
    if (pd.state === 'final' || pd.state === 'po_done') {
      var sub = pd.sub || (pd.state === 'po_done' ? ['결승 승자', '결승 패자', '3·4위전 승자', '3·4위전 패자'] : ['', '', '']);
      var co3 = g.format === 'q6';   // 6강: 준결승 진 두 팀 공동 3위
      out += '<section class="card tv-final win"><span class="tv-win-pig" aria-hidden="true"></span><div class="tv-h"><h2>' + (pd.state === 'po_done' ? '최종 순위' : '리그 끝 · 1~3위 확정') + '</h2></div>' + pd.top.map(function (id, i) {
        var no = co3 && i > 2 ? 3 : i + 1;
        return '<div class="tv-fr"><span class="tv-rk r' + no + ' num">' + no + '</span><b>' + tnH(s, id, pm) + '</b>' + (sub[i] ? '<span class="small muted">' + sub[i] + '</span>' : '') + '</div>';
      }).join('') + '</section>';
    } else if (pd.state === 'special') {
      return out + '<section class="card empty"><b>' + esc(gn(g)) + '은 순위 없는 경기예요.</b><span class="small muted">대진에서 경기 순서를 볼 수 있어요.</span></section>';
    } else if (pd.state === 'po' && g.format !== 'league_po') {
      out += '<section class="card tv-final"><div class="tv-h"><h2>리그 끝 · 플레이오프 중</h2></div><p class="small muted">리그 순위대로 플레이오프에 나가요. 최종 순위는 플레이오프가 끝나면 정해져요.</p>' +
        '<button class="btn sm" data-act="t-go" data-v="bracket">플레이오프 보기 ›</button></section>';
    } else if (pd.state === 'po') {
      out += '<section class="card tv-final"><div class="tv-h"><h2>리그 끝 · 4강 진출</h2></div>' + pd.top.map(function (id, i) {
        return '<div class="tv-fr"><span class="tv-rk r' + (i + 1) + ' num">' + (i + 1) + '</span><b>' + tnH(s, id, pm) + '</b><span class="small muted">리그 ' + MED[i] + '</span></div>';
      }).join('') + '<p class="small muted">최종 순위는 플레이오프 뒤에 정해져요: 결승 승자 1위, 패자 2위, 3·4위전 승자 3위.</p>' +
        '<button class="btn sm" data-act="t-go" data-v="bracket">플레이오프 대진 보기 ›</button></section>';
    } else if (pd.state === 'lots') {
      out += '<section class="card tv-final lots"><b>리그는 끝났는데 같은 순위가 있어요.</b><span class="small muted">돼장 추첨으로 순위를 정하면 바로 바뀌어요.</span></section>';
    }
    var started = TT().groupStarted(s, live, gid);   // 12/16: 경기 전엔 모두 공동 1위라 –
    out += '<section class="card tv-st" style="--g:' + gColor(s, gid) + '"><div class="tv-h"><h2>' + esc(gn(g)) + ' 순위</h2>' + liveDot(st) + '</div>' +
      '<table class="tv-tb"><thead><tr><th scope="col" class="rk">순위</th><th scope="col" class="tm">팀</th><th scope="col">승</th><th scope="col">패</th><th scope="col">득실</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var notes = [], tl = tieLabel(r, rows, pd.state !== 'running');
        if (tl) notes.push('<span class="tv-tie' + (tl === '추첨 필요' ? ' need' : '') + '">' + tl + '</span>');
        var rk = started ? r.rank : '–';
        return '<tr' + (r.team === myId ? ' class="me"' : '') + '><td><span class="tv-rk r' + rk + ' num">' + rk + '</span></td>' +
          '<td class="tm"><span class="tv-tn">' + tnH(s, r.team, pm) + '</span>' + (r.team === myId ? ' <span class="chip tv-mine">내 팀</span>' : '') +
          (notes.length ? '<span class="tv-notes">' + notes.join('') + '</span>' : '') + '</td>' +
          '<td class="num">' + r.w + '</td><td class="num">' + r.l + '</td><td class="num tv-df ' + (r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : '') + '">' + fmtDiff(r.diff) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="small muted">순위는 승 → 득실 → 승자승(2팀이 같을 때) → 다득점 → 돼장 추첨 순서로 정해요. 경기가 끝나면 바로 바뀌어요.</p></section>';
    out += leadersCard(ctx, s, live, gid, '다른 조 1위');
    return out;
  }

  // ================= 12/17 대회 리뷰 (김형준 "경기 다 끝나면 바로 볼 수 있게, 청백전 아이디어 참조 + 보다 개선") =================
  // 열리는 때: 스페셜 뺀 모든 경기 끝 + 조마다 최종 순위가 나옴(플레이오프까지, 동률 추첨 대기도 포함)
  // 12/23 리뷰용 대진: 대회 날짜가 지났으면 치른 경기만으로 마감(12/18에 2경기가 결과 없이 남아 리뷰가 안 열렸음). 원본은 안 건드림
  //  당일이거나 절반도 못 치렀으면 그대로 → '다 끝남'이 아니라서 리뷰가 안 열림
  function rvSetup(t, live, today) {
    var s = t.setup; if (!(t.date && today > t.date)) return s;
    var done = (s.matches || []).filter(function (m) { return live[m.id] && live[m.id].status === 'done'; });
    if (done.length === (s.matches || []).length || done.length * 2 < (s.matches || []).length) return s;
    var out = {}; Object.keys(s).forEach(function (k) { out[k] = s[k]; }); out.matches = done; return out;
  }
  function reviewReady(ctx, st) {
    var t = TApp.cur(); if (!t || !t.setup) return false;
    var live = st.live || {}, s = rvSetup(t, live, ctx.today());
    if (!TT().review(s, live).allDone) return false;
    return (s.groups || []).every(function (g) {
      if (g.format === 'special') return true;
      var k = podium(s, live, g.id).state; return k === 'final' || k === 'po_done' || k === 'lots';
    });
  }
  function byCourt(s) {   // 조를 첫 코트 순서로(빔·순위와 같게), 스페셜 뺌
    return (s.groups || []).filter(function (g) { return g.format !== 'special'; }).map(function (g, i) { return [g, i]; }).sort(function (x, y) {
      var cx = Math.min.apply(null, TT().gCourts(x[0]).concat([1e9])), cy = Math.min.apply(null, TT().gCourts(y[0]).concat([1e9]));
      return cx - cy || x[1] - y[1];
    }).map(function (x) { return x[0]; });
  }
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function hmLen(min) { if (min == null) return ''; var h = Math.floor(min / 60), m = min % 60; return (h ? h + '시간 ' : '') + (m || !h ? m + '분' : '').trim(); }
  function placeOf(s, live, tid) {   // 최종 순위: 시상대(플레이오프 포함)에 있으면 그 자리, 아니면 리그 순위
    var team = teamById(s, tid); if (!team) return null;
    var pd = podium(s, live, team.group), i = pd.top.indexOf(tid);
    if ((pd.state === 'final' || pd.state === 'po_done') && i >= 0) return (groupById(s, team.group) || {}).format === 'q6' && i > 2 ? 3 : i + 1;   // 6강은 준결승 진 두 팀 공동 3위
    var r = stand(s, live, team.group).filter(function (x) { return x.team === tid; })[0];
    return r ? r.rank : null;
  }
  function matchLine(s, live, mid, pm, html) {   // "가·나 21:5 다·라"
    var m = (s.matches || []).filter(function (x) { return x.id === mid; })[0], L = live[mid]; if (!m || !L) return '';
    var nm = html ? function (id) { return tnH(s, id, pm); } : function (id) { return teamName(s, id, pm); };
    return nm(m.a) + ' <b class="num">' + L.score_a + ':' + L.score_b + '</b> ' + nm(m.b);
  }
  // ===== 12/18 10:10 김형준 "청백전 리뷰처럼 '랍스터 압도, 경기를 지배했다' — 사람들이 궁금해하고 흥미진진한 아이템으로" =====
  // 받침 있으면 a, 없으면 b (을/를, 이/가). 한글이 아니면 b
  function josa(w, a, b) { var c = String(w || '').charCodeAt(String(w || '').length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? a : b; }
  // 조 헤드라인: 조가 끝났을 때(최종 순위가 나온 때)만. kind = perfect(전승) · upset(플레이오프 반전) · dominant(득점 60%↑) · close(1·2위 승수 같음) · normal
  function groupStory(s, live, gid, pred) {
    var g = groupById(s, gid); if (!g || g.format === 'special') return null;
    var pd = podium(s, live, gid); if (pd.state !== 'final' && pd.state !== 'po_done') return null;
    var champ = pd.top[0], rows = stand(s, live, gid), lr = 0;
    rows.forEach(function (r, i) { if (r.team === champ) lr = i + 1; });
    var T = TT().review(s, live).teams[champ] || { w: 0, l: 0, pf: 0, pa: 0 }, share = T.pf + T.pa ? T.pf / (T.pf + T.pa) : 0;
    var hasPo = (s.matches || []).some(function (m) { return m.group === gid && TT().isPo(m); });
    var pmName = function (tid) { return hesc(teamName(s, tid, PMX)); }, name = pmName(champ);
    var gname = hesc(gn(g)), rec = T.w + '승 ' + T.l + '패', kind, head, lead, pig;
    if (T.l === 0 && T.w >= 2) { kind = 'perfect'; pig = 'trophy'; head = gname + ' 전승 우승'; lead = name + ', ' + rec + '로 조를 지배했다'; }
    else if (hasPo && lr > 1) { kind = 'upset'; pig = 'trophy'; head = gname + ' 대반전'; lead = '리그 ' + lr + '위 ' + name + ', 플레이오프에서 뒤집고 우승'; }
    else if (share >= 0.6) { kind = 'dominant'; pig = 'cheer'; head = name + ' 압도'; lead = '득점 ' + Math.round(share * 100) + '% — ' + gname + josa(gn(g), '을', '를') + ' 지배했다 · ' + rec; }
    else if (rows[1] && rows[0].w === rows[1].w) {
      kind = 'close'; pig = 'think'; head = gname + ', 끝까지 몰랐다';
      var t2 = rows[1].team === champ ? rows[0].team : rows[1].team, champRaw = teamName(s, champ, PMX);
      lead = name + josa(champRaw, '과', '와') + ' ' + pmName(t2) + ', 같은 ' + rows[0].w + '승 — ' + (rows[0].diff !== rows[1].diff ? '득실' : '승자승') + '로 갈렸다';
    } else { kind = 'normal'; pig = 'smile'; head = name + ', ' + gname + ' 정상'; lead = rec + ' · 득실 ' + fmtDiff(T.pf - T.pa); }
    var chip = '';
    if (pred && pred.n) {
      var c = ((pred.counts || {})[gid] || {})[champ] || 0;
      chip = c ? '🔮 우승 예측 <b class="num">' + c + '</b>명이 맞힘' : '🔮 아무도 예상 못 한 우승';
    }
    return { gid: gid, champ: champ, kind: kind, pig: pig, head: head, lead: lead, chip: chip };
  }
  var PMX = {};   // groupStory가 쓰는 회원 이름표(화면에서 ctx.pm()으로 바꿔 끼움)
  function storiesHtml(ctx, s, live, pred) {
    PMX = ctx.pm();
    var xs = byCourt(s).map(function (g) { return groupStory(s, live, g.id, pred); }).filter(Boolean);
    if (!xs.length) return '';
    return '<section class="tv-rv-heads"><h2>📰 대회 헤드라인</h2>' + xs.map(function (x) {
      var g = groupById(s, x.gid);
      return '<article class="tv-rv-story ' + x.kind + ' pig-' + x.pig + '" style="--g:' + gColor(s, x.gid) + '"><div class="tv-rv-sg">' + faceHtml(ctx, gFace(ctx, g)) + '<span>' + ctx.esc(gn(g)) + '</span></div>' +
        '<h3>' + x.head + '</h3><p>' + x.lead + '</p>' + (x.chip ? '<span class="tv-rv-chip">' + x.chip + '</span>' : '') + '</article>';
    }).join('') + '</section>';
  }
  // 명장면: 접전 · 대승 · 골든 포인트(목표 점수−1 동점 뒤 한 점) · 연승 · 마라톤 · 예측왕
  function scenesHtml(ctx, s, live, st, R) {
    var pm = ctx.pm(), esc = ctx.esc, out = [];
    var L = function (id) { return live[id]; }, hi = function (id) { var x = L(id); return Math.max(x.score_a, x.score_b) + ':' + Math.min(x.score_a, x.score_b); };
    var vsOf = function (id) { var m = (s.matches || []).filter(function (x) { return x.id === id; })[0]; return m ? '<span class="tv-tn">' + tnH(s, m.a, pm) + '</span> vs <span class="tv-tn">' + tnH(s, m.b, pm) + '</span>' : ''; };
    var winOf = function (id) { var m = (s.matches || []).filter(function (x) { return x.id === id; })[0], x = L(id); return m ? tnH(s, x.score_a > x.score_b ? m.a : m.b, pm) : ''; };
    var a = R.awards;
    if (a.thriller) out.push(['😱', '<b class="num">' + hi(a.thriller.match) + '</b>, ' + (a.thriller.value === 1 ? '한 점 차 혈투' : a.thriller.value + '점 차 접전'), vsOf(a.thriller.match)]);
    if (a.bigwin && (!a.thriller || a.bigwin.match !== a.thriller.match)) out.push(['💥', '<b class="num">' + hi(a.bigwin.match) + '</b> 대승', winOf(a.bigwin.match) + ', ' + a.bigwin.value + '점 차로 눌렀다']);
    var gold = (s.matches || []).filter(function (m) { var x = L(m.id), tg = +m.target || 21; return x && x.status === 'done' && !TT().roughMatch(m, x) && Math.max(x.score_a, x.score_b) === tg && Math.min(x.score_a, x.score_b) === tg - 1; });
    if (gold.length) out.push(['⚡', '골든 포인트 <b class="num">' + gold.length + '</b>번', '동점에서 마지막 한 점으로 끝난 경기']);   // 21점·25점 조가 섞여 있어 점수는 안 씀
    if (a.streak) out.push(['🔥', a.streak.teams.slice(0, 2).map(function (id) { return tnH(s, id, pm); }).join(', ') + ' <b class="num">' + a.streak.value + '</b>연승 질주', '대회에서 가장 긴 연승']);
    if (a.longest) out.push(['⏱️', '<b class="num">' + a.longest.value + '</b>분 마라톤', vsOf(a.longest.match)]);
    var pw = predWinners(s, live, st);
    if (pw && pw.hit) out.push(['🔮', '예측왕 ' + pw.who.slice(0, 3).map(function (p) { return esc((pm[p] && pm[p].name) || '?'); }).join(', ') + (pw.who.length > 3 ? ' 외 ' + (pw.who.length - 3) + '명' : ''),
      pw.hit === pw.n ? pw.n + '개 조 우승 모두 맞힘' : pw.n + '개 조 중 ' + pw.hit + '개 맞힘']);
    if (!out.length) return '';
    return '<section class="card tv-rv-scenes"><div class="tv-h"><h2>명장면</h2></div><ul>' + out.map(function (x) {
      return '<li class="tv-rv-scene"><i aria-hidden="true">' + x[0] + '</i><div><b>' + x[1] + '</b><span>' + x[2] + '</span></div></li>';
    }).join('') + '</ul></section>';
  }
  function awMatch(s, live, mid, pm) {   // 상 카드의 경기: 점수 한 줄 + "가·나 vs 다·라"(좁은 2칸에서 이름 중간이 안 끊기게)
    var m = (s.matches || []).filter(function (x) { return x.id === mid; })[0], L = live[mid]; if (!m || !L) return '';
    return '<b class="num tv-rv-sc">' + L.score_a + ':' + L.score_b + '</b><span class="tv-rv-vs"><span class="tv-tn">' + tnH(s, m.a, pm) + '</span> vs <span class="tv-tn">' + tnH(s, m.b, pm) + '</span></span>';
  }
  var AW = [   // [키, 아이콘, 이름, 설명]
    ['perfect', '🏅', '전승', function (a) { return '한 번도 안 졌어요'; }],
    ['dominant', '💪', '압도왕', function (a) { return '득점 비율 ' + Math.round(a.value * 100) + '%'; }],
    ['streak', '🔥', '연승왕', function (a) { return a.value + '연승'; }],
    ['bigwin', '💥', '대승', function (a) { return a.value + '점 차'; }],
    ['thriller', '😱', '명승부', function (a) { return a.value + '점 차 접전'; }],
    ['longest', '⏱️', '최장 경기', function (a) { return a.value + '분'; }],
    ['fastest', '⚡', '스피드 경기', function (a) { return a.value + '분'; }],
  ];
  function predWinners(s, live, st) {   // 예측왕: 다 맞힌 사람, 없으면 가장 많이 맞힌 사람(1개 이상)
    var list = st.pred && st.pred.list; if (!list || !list.length) return null;
    // 12/22 리그 순위가 아니라 최종 우승 기준(헤드라인 칩과 같게): 계단식에서 뒤집힌 조가 있으면 달라짐
    var rk = list.map(function (x) { return { p: x.p, hit: predHits(s, live, x.picks).hit }; }), n = TT().predGroups(s).length, max = 0;
    rk.forEach(function (x) { if (x.hit > max) max = x.hit; });
    if (!max) return { n: n, hit: 0, who: [] };
    return { n: n, hit: max, who: rk.filter(function (x) { return x.hit === max; }).map(function (x) { return x.p; }) };
  }
  // 낸 예측을 조마다: 고른 팀 · 그 팀 최종 순위 · 적중(최종 우승)
  function predHits(s, live, picks) {
    var rows = TT().predGroups(s).map(function (gid) {
      var tid = (picks || {})[gid], team = tid && teamById(s, tid);
      return { gid: gid, team: team ? tid : null, place: team ? placeOf(s, live, tid) : null };
    });
    return { rows: rows, hit: rows.filter(function (x) { return x.place === 1; }).length };
  }
  // 12/22 18:26 김형준 "전체 리뷰 및 내 뚱뚱배 탭 두 개로": 리뷰 맨 위 탭 두 개
  function rvTabs(v) {
    return '<nav class="tabs tq-tabs tv-rvtabs" role="tablist" aria-label="뚱뚱배 리뷰">' + [['review', '전체 리뷰'], ['myreview', '내 뚱뚱배']].map(function (x) {
      return '<button role="tab" data-act="t-go" data-v="' + x[0] + '" aria-selected="' + (x[0] === v) + '">' + x[1] + '</button>';
    }).join('') + '</nav>';
  }
  function meCard(ctx, s, live, mine) {
    var pm = ctx.pm(), esc = ctx.esc, mr = TT().myReview(s, live, mine.id), place = placeOf(s, live, mine.id), g = groupById(s, mine.group);
    var oppOf = function (m) { return m.a === mine.id ? m.b : m.a; }, byId = {}; (s.matches || []).forEach(function (m) { byId[m.id] = m; });
    var sc = function (m) { var L = live[m.id]; return m.a === mine.id ? [L.score_a, L.score_b] : [L.score_b, L.score_a]; };   // 내 점수가 앞
    var line = function (lab, x) { return x ? '<li><span>' + lab + '</span><b>vs ' + tnH(s, oppOf(byId[x.match]), pm) + ' <span class="num">' + sc(byId[x.match]).join(':') + '</span></b></li>' : ''; };
    var ms = (s.matches || []).filter(function (m) { return (m.a === mine.id || m.b === mine.id) && live[m.id] && live[m.id].status === 'done'; })
      .sort(function (x, y) { return isPo(x) - isPo(y) || (x.no || 0) - (y.no || 0); });
    return '<section class="card tv-rv-me" style="--g:' + gColor(s, mine.group) + '"><div class="tv-h"><h2>' + esc(gn(g)) + '</h2><span class="small muted">' + tnH(s, mine.id, pm) + '</span></div>' +
      '<div class="tv-stats"><div><b class="num">' + (place || '–') + '위</b><small>' + mr.of + '팀 중</small></div><div><b class="num">' + mr.w + '승 ' + mr.l + '패</b><small>전적</small></div>' +
      '<div><b class="num ' + (mr.pf - mr.pa > 0 ? 'up' : mr.pf - mr.pa < 0 ? 'down' : '') + '">' + fmtDiff(mr.pf - mr.pa) + '</b><small>득실</small></div></div>' +
      '<ul class="tv-rv-list">' + line('베스트 경기', mr.best) + line('아쉬운 경기', mr.worst) +
      (mr.streak >= 2 ? '<li><span>최다 연승</span><b>' + mr.streak + '연승</b></li>' : '') + (mr.mins ? '<li><span>코트에 있던 시간</span><b>' + esc(hmLen(mr.mins)) + '</b></li>' : '') + '</ul>' +
      (ms.length ? '<h3 class="tv-rv-gh">내 경기 <span class="num">' + ms.length + '</span></h3><ul class="tv-rv-gms">' + ms.map(function (m) {
        var x = sc(m), w = x[0] > x[1], rough = TT().roughMatch(m, live[m.id]);   // 12/23 임의로 채운 점수는 안 보임
        return '<li class="tv-rv-gm ' + (w ? 'win' : 'lose') + '"><i>' + (w ? '승' : '패') + '</i><span>' + (isPo(m) ? '<small>' + esc(TT().stageName(m)) + '</small> ' : '') + 'vs ' + tnH(s, oppOf(m), pm) + '</span>' + (rough ? '<b class="muted">–</b>' : '<b class="num">' + x.join(':') + '</b>') + '</li>';
      }).join('') + '</ul>' + (ms.some(function (m) { return TT().roughMatch(m, live[m.id]); }) ? '<p class="small muted">– 는 막바지에 점수를 간단히 넣은 경기라 점수를 안 적었어요.</p>' : '') : '') + '</section>';
  }
  function myPicks(st) {   // 내 예측: 로그인으로 읽은 것, 없으면 마감 뒤 공개된 목록에서
    var me = TApp.me(), x = !st.predMine && st.pred && (st.pred.list || []).filter(function (y) { return y.p === me; })[0];
    return st.predMine || (x && x.picks) || null;
  }
  function viewMyReview(ctx, st) {
    var live = st.live || {}, s = rvSetup(TApp.cur(), live, ctx.today()), pm = ctx.pm(), esc = ctx.esc, teams = teamsOf(s, TApp.me()).filter(function (t) { return (groupById(s, t.group) || {}).format !== 'special'; }), picks = myPicks(st);
    var out = teams.map(function (t) { return meCard(ctx, s, live, t); }).join('') ||
      '<section class="card empty"><b>이번 대회에는 안 나갔어요.</b><span class="small muted">다음 뚱뚱배에서 만나요!</span></section>';
    if (picks) {
      var h = predHits(s, live, picks);
      out += '<section class="card tv-rv-mypred"><div class="tv-h"><h2>내 우승 예측</h2><span class="small muted">' + h.rows.length + '개 조 중 <b class="num">' + h.hit + '</b>개 적중</span></div><ul class="tv-rv-list">' +
        h.rows.map(function (x) {
          return '<li><span>' + esc(gn(groupById(s, x.gid))) + '</span><b>' + (x.team ? tnH(s, x.team, pm) + ' ' + (x.place === 1 ? '<em class="tv-rv-hit">적중</em>' : '<em class="num">' + (x.place || '–') + '위</em>') : '–') + '</b></li>';
        }).join('') + '</ul></section>';
    }
    return rvTabs('myreview') + '<div class="tv-rv">' + out + '</div>';
  }
  function viewReview(ctx, st) {
    var t = TApp.cur(), pm = ctx.pm(), esc = ctx.esc, live = st.live || {}, me = TApp.me(), s = rvSetup(t, live, ctx.today()), left = t.setup.matches.length - s.matches.length;
    var R = TT().review(s, live), out = '';
    // 머리: 금빛 밤 + 트로피 돼지 + 숫자 세 개
    out += '<section class="card tv-rv-hero">' + TApp.YE_FLAGS + '<h2>대회 리뷰</h2><p class="tv-rv-sub">' + esc(t.name) + '</p>' +
      '<div class="tv-rv-big"><span><b class="num">' + R.played + '</b>경기</span><span><b class="num">' + comma(R.points) + '</b>점</span>' +
      (R.spanMin != null ? '<span><b class="num">' + esc(hmLen(R.spanMin)) + '</b>동안</span>' : '') + '</div></section>';
    out += storiesHtml(ctx, s, live, st.pred);   // 12/18 조마다 헤드라인
    var mine = teamOf(s, me);   // 시상대에서 내 팀 표시(내 기록은 12/22부터 '내 뚱뚱배' 탭)
    // 조별 시상대
    var MED = ['r1', 'r2', 'r3'];
    out += '<section class="tv-rv-pods">' + byCourt(s).map(function (g) {
      var pd = podium(s, live, g.id), rows = stand(s, live, g.id), by = {}; rows.forEach(function (r) { by[r.team] = r; });
      var top = (pd.state === 'final' || pd.state === 'po_done') ? pd.top.slice(0, 3) : rows.slice(0, 3).map(function (r) { return r.team; });
      return '<div class="tv-rv-pod" style="--g:' + gColor(s, g.id) + '"><div class="tv-rv-ph">' + faceHtml(ctx, gFace(ctx, g)) + '<b>' + esc(gn(g)) + '</b></div>' +
        (pd.state === 'lots' ? '<p class="small muted">동률이 있어 돼장 추첨으로 순위를 정해요</p>' : '') +
        '<ol>' + top.map(function (id, i) { var r = by[id] || {};
          return '<li' + (mine && id === mine.id ? ' class="me"' : '') + '><span class="tv-rk ' + MED[i] + '">' + (i + 1) + '</span><span class="tv-tn">' + tnH(s, id, pm) + '</span><small class="num">' + (r.w || 0) + '승 ' + (r.l || 0) + '패 · ' + fmtDiff((r.pf || 0) - (r.pa || 0)) + '</small></li>'; }).join('') + '</ol></div>';
    }).join('') + '</section>';
    // 12/18 '오늘의 상' 칸 → 명장면(한 줄 제목). 전승·압도는 위 헤드라인에. 밴드 글(AW)은 그대로
    out += scenesHtml(ctx, s, live, st, R);
    // 숫자로 본 대회
    var cs = Object.keys(R.courts).sort(function (a, b) { return a - b; }).map(function (c) { return c + '코트 ' + R.courts[c]; }).join(' · ');
    out += '<section class="card tv-rv-nums"><div class="tv-h"><h2>숫자로 본 대회</h2></div><ul class="tv-rv-list">' +
      (R.avgMin != null ? '<li><span>한 경기 평균</span><b>' + R.avgMin + '분</b></li>' : '') +
      '<li><span>2점 차 이내 접전</span><b>' + R.close + '경기</b></li>' +
      (R.startAt ? '<li><span>첫 경기 ~ 마지막 경기</span><b>' + hhmm(R.startAt) + ' ~ ' + hhmm(R.endAt) + '</b></li>' : '') +
      (cs ? '<li><span>코트별 경기</span><b>' + esc(cs) + '</b></li>' : '') +
      (left ? '<li><span>안 치른 경기</span><b>' + left + '경기</b></li>' : '') +
      (R.rough ? '<li><span>점수를 간단히 넣은 경기</span><b>' + R.rough + '경기</b></li>' : '') + '</ul>' +
      (R.rough ? '<p class="small muted">간단히 넣은 경기는 승패만 세고 점수는 뺐어요.</p>' : '') + '</section>';
    out += '<button class="btn primary block tv-rv-copy" data-act="t-v-rvcopy">밴드에 올릴 결과 글 복사</button>';
    return rvTabs('review') + '<div class="tv-rv">' + out + '</div>';
  }
  function reviewText(s, live, pm, name) {
    live = live || {}; pm = pm || {};
    var R = TT().review(s, live), L = ['🏆 ' + name + ' 결과', ''], MEDAL = ['🥇', '🥈', '🥉'];
    byCourt(s).forEach(function (g) {
      var pd = podium(s, live, g.id), rows = stand(s, live, g.id), by = {}; rows.forEach(function (r) { by[r.team] = r; });
      var top = (pd.state === 'final' || pd.state === 'po_done') ? pd.top.slice(0, 3) : rows.slice(0, 3).map(function (r) { return r.team; });
      L.push('[' + gn(g) + ']');
      top.forEach(function (id, i) { var r = by[id] || {}; L.push(MEDAL[i] + ' ' + teamName(s, id, pm) + ' (' + (r.w || 0) + '승 ' + (r.l || 0) + '패, ' + fmtDiff((r.pf || 0) - (r.pa || 0)) + ')'); });
      L.push('');
    });
    var aw = AW.map(function (x) { var a = R.awards[x[0]]; if (!a) return '';
      return x[1] + ' ' + x[2] + ' · ' + (a.teams ? a.teams.map(function (id) { return teamName(s, id, pm); }).join(', ') : matchLine(s, live, a.match, pm, false).replace(/<\/?b[^>]*>/g, '')) + ' (' + x[3](a) + ')'; }).filter(Boolean);
    if (aw.length) { L.push('[오늘의 상]'); L.push.apply(L, aw); L.push(''); }
    L.push('📊 ' + R.played + '경기 · ' + comma(R.points) + '점' + (R.spanMin != null ? ' · ' + hmLen(R.spanMin) : ''));
    return L.join('\n');
  }

  // ---- 클럽 홈 맨 위: 우승 예측 상자만 ----
  // 12/16 김형준 "링크(상자)에 뚱뚱배·우승 예측·다승왕 중 뚱뚱배 링크를 빼라": 대회 카드는 없앰, 대회는 하단 뚱뚱배 탭으로
  function viewHomeCard(ctx, st) {
    var t = TApp.cur();
    if (!t) return '';
    if (!TApp.navOn(ctx.today())) return reviewReady(ctx, st) ? rvBox(ctx, t) : '';   // 12/22 대회가 지나도 리뷰 카드는 남김(다음 대회를 공개하면 그 대회로 바뀜)
    return goBox(ctx, st, t) + predOrReview(ctx, st, t);
  }
  // 12/17 15:00 김형준 "뚱뚱배 바로 가기 상자도 홈에 띄우고": 배너 그림 + 대회 이름 + (진행 중이면 경기 수, 아니면 일시·장소) → 뚱뚱배 탭 홈
  function goBox(ctx, st, t) {
    var live = st.live || {}, n = Object.keys(live).filter(function (k) { return live[k] && live[k].status === 'playing'; }).length;
    var sub = n ? '지금 <b class="num">' + n + '</b>경기 진행 중' : ctx.esc(TApp.predDeadline(t)) + (t.venue ? ' · ' + ctx.esc(t.venue) : '');
    var ids = t.setup ? teamsOf(t.setup, TApp.me()).map(function (y) { return y.id; }) : [], x = ids.length && myQ(t, live, ids)[0];   // 12/17 참가자면 내 다음 경기
    // 12/18 김형준 "상대 그러면 간단히 형준·진호 이렇게": 성 빼고
    // 12/18 08:48 김형준 "다음 경기 제거, 경기 시작 전이니 몇 번째 경기로, 몇 시쯤도 빼": 아직 아무 경기도 안 했으면 그 코트 N번째 경기
    var head = x && mqHead(x, notStarted(live));
    var hint = x ? '<span class="tv-hgo-me">' + head + ' · <span class="tv-nw">vs ' + givenNames(t.setup, x.m.a === x.tid ? x.m.b : x.m.a, ctx.pm()) + ' <b>›</b></span></span>'
      : '<span class="tv-hgo-a">코트 · 내 경기 · 대진 · 순위 <b>›</b></span>';
    // 12/18 09:38 김형준 "늦음은 17:40 전에는 이용자도 쉽게" → 참가자면 앱 홈 상자 바로 밑에도(17:40 뒤엔 늦음으로 표시된 사람만 × 도착했어요)
    return '<button class="ev-card tv-hgo" data-act="t-open"><span class="tv-hgo-t">' + ctx.esc(t.name) + '</span><span class="tv-hgo-l">' + sub + '</span>' + hint + '</button>' +
      (ids.length ? lateBox(ctx, st, t, true) : '');
  }
  function rvBox(ctx, t) {
    return '<button class="ev-card tv-hpred tv-hrev" data-act="t-review">' + TApp.YE_DECO + '<span class="tv-hpred-t">🏆 뚱뚱배 리뷰</span><span class="tv-hpred-l">' + ctx.esc(TApp.predDeadline(t).split(' ')[0]) + ' 대회 · 전체 리뷰 · 내 뚱뚱배</span><span class="ev-act">리뷰 보기 <b>›</b></span></button>';
  }
  function predOrReview(ctx, st, t) {
    // 12/17 다 끝나면 예측 상자 대신 리뷰 상자(트로피 돼지)
    if (reviewReady(ctx, st)) return rvBox(ctx, t);
    if (!st.pred) return '';
    return '<button class="ev-card tv-hpred" data-act="t-pred">' + TApp.YE_DECO + '<span class="tv-hpred-t">🏆 뚱뚱배 우승 예측</span><span class="tv-hpred-l">' + predLine(st, t.setup, st.live || {}) + '</span><span class="ev-act">예측 보기 <b>›</b></span></button>';   // 12/16 앱 홈 → 예측 화면
  }

  function fallbackCopy(txt) {
    try { var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); document.body.removeChild(ta); return ok; } catch (e) { return false; }
  }
  // ================= 등록 =================
  if (typeof TApp !== 'undefined') {
    TApp.view('home', viewHome);
    TApp.view('bracket', viewBracket);
    TApp.view('standings', viewStandings);
    TApp.view('homeCard', viewHomeCard);
    TApp.view('myCard', viewMyCard);
    TApp.view('pred', viewPred);
    TApp.view('review', viewReview);
    TApp.view('myreview', viewMyReview);
    TApp.view('reviewReady', reviewReady);
    TApp.act('t-v-g', function (el, ev, ctx) { S.g = el.getAttribute('data-v'); ctx.render(); });
    TApp.act('t-v-pk', function (el, ev, ctx) {
      var st = TApp.st; S.pk = S.pk || (st.predMine ? Object.assign({}, st.predMine) : {});
      S.pk[el.getAttribute('data-g')] = el.getAttribute('data-t'); if (ctx && ctx.render) ctx.render();
    });
    TApp.act('t-v-rvcopy', function (el, ev, ctx) {   // 12/17 결과 글 복사(밴드 붙여넣기)
      var t = TApp.cur(); if (!t) return;
      var txt = reviewText(rvSetup(t, TApp.st.live || {}, ctx.today()), TApp.st.live || {}, ctx.pm(), t.name), ok = function () { ctx.toast('결과 글을 복사했어요. 밴드 글쓰기에 붙여 넣으세요.'); };
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(ok, function () { fallbackCopy(txt) ? ok() : ctx.toast('복사하지 못했어요.'); }); return; } } catch (e) { }
      if (fallbackCopy(txt)) ok(); else ctx.toast('복사하지 못했어요.');
    });
    TApp.act('t-v-pedit', function (el, ev, ctx) { S.pedit = true; S.pk = null; if (ctx && ctx.render) ctx.render(); });
    TApp.act('t-v-pedit-no', function (el, ev, ctx) { S.pedit = false; S.pk = null; if (ctx && ctx.render) ctx.render(); });
    TApp.act('t-v-psub', function () {
      var pk = S.pk || TApp.st.predMine; if (!pk) return;
      TApp.predSubmit(Object.assign({}, pk)).then(function () { S.pk = null; S.pedit = false; }, function () { });
    });
  }

  return {
    _state: S, groupStory: groupStory, TEAM_CHANGED: TEAM_CHANGED, entName: entName, teamName: teamName, dateLabel: dateLabel, dday: dday, ddayLabel: ddayLabel, groupFace: groupFace, splitGroupName: splitGroupName,
    formatText: formatText, fmtDiff: fmtDiff, hhmm: hhmm, mState: mState, noLabel: noLabel, teamOf: teamOf, myMatches: myMatches, myLine: myLine,
    groupLabel: function (setup, gid) { return gn(groupById(setup, gid)); },   // 12/22 연말 결산
    courtsNow: courtsNow, teamSummary: teamSummary, matrix: matrix, leagueList: leagueList, poTree: poTree, tieLabel: tieLabel, podium: podium, placeOf: placeOf, rvSetup: rvSetup, pickGroup: pickGroup, reviewText: reviewText, reviewReady: reviewReady,
  };
})();
if (typeof module !== 'undefined') module.exports = TView;
