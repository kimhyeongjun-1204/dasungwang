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
  function tnH(setup, tid, pm, col) {   // col: 내 이름을 내 조 색으로 칠함(12/16 예측 화면에서만)
    var t = teamById(setup, tid);
    if (!t) return '?';
    if (t.name) return hesc(t.name);
    var me = typeof TApp !== 'undefined' && TApp.me ? TApp.me() : null;
    return (t.e || []).map(function (eid) {
      var e = (setup.entrants || []).filter(function (x) { return x.id === eid; })[0], n = hesc(entName(setup, eid, pm));
      return me && e && e.player_id === me ? '<u class="tv-meu"' + (col ? ' style="--mc:' + gColor(setup, t.group) + '"' : '') + '>' + n + '</u>' : n;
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
  function teamOf(setup, pid) {
    if (!pid) return null;
    var e = (setup.entrants || []).filter(function (x) { return x.player_id === pid; }).map(function (x) { return x.id; });
    if (!e.length) return null;
    return (setup.teams || []).filter(function (t) { return (t.e || []).some(function (x) { return e.indexOf(x) >= 0; }); })[0] || null;
  }
  var KORD = { playing: 0, wait: 1, done: 2 };
  // 내 팀 경기: 진행 중 → 대기 → 끝, 같은 상태는 번호 순
  function myMatches(setup, live, pid) {
    var t = teamOf(setup, pid); if (!t) return [];
    return (setup.matches || []).filter(function (m) { return m.a === t.id || m.b === t.id; }).map(function (m) {
      var side = m.a === t.id ? 'a' : 'b';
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
      var last = 'l' + (st.length - 1);
      if (!done(by[last])) return all;
      var top = [win(by[last])], sub = ['계단 우승'];
      for (var k = st.length - 1; k >= 1; k--) if (by['l' + k]) { top.push(lose(by['l' + k])); sub.push(TT().stageName(by['l' + k]) + ' 패'); }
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
    var mine = teamOf(t.setup, TApp.me());
    var gid = pickGroup(t.setup, S.g, mine && mine.group);
    return { gid: gid, g: groupById(t.setup, gid), mine: mine };
  }

  // ---- 대회 홈 ----
  // 내 다음 경기(12/8 김형준): 몇 코트 · 몇 경기 뒤 · 약 몇 분 뒤. 경기 시간은 오늘 기록 평균(없으면 추정)
  function nextBox(ctx, s, live, tid) {
    var esc = ctx.esc, pm = ctx.pm(), now = Date.now(), n = TT().myNext(s, live, tid, now);
    if (!n) return '';
    var opp = tnH(s, n.m.a === tid ? n.m.b : n.m.a, pm);
    if (n.kind === 'playing') return '<div class="tv-next now"><b>지금 ' + n.court + '코트에서 경기 중</b><div class="small">vs ' + opp + '</div></div>';
    var cy = TT().cycleMin(s, live, n.m.target), hm = hhmm(n.at);
    var main = n.ahead === 0 ? '곧 내 차례 · <span class="num">' + n.court + '</span>코트로 와 주세요'
      : '<span class="num">' + n.court + '</span>코트 · <span class="num">' + n.ahead + '</span>경기 뒤 · 약 <span class="num">' + n.min + '</span>분' + (hm ? ' <small>(' + hm + '쯤)</small>' : '');
    return '<div class="tv-next"><span class="tv-next-t">다음 경기</span><b>' + main + '</b><div class="small">vs ' + opp + ' · ' + esc(noLabel(n.m)) +
      '<span class="muted"> · 한 경기 평균 ' + cy.min + '분 기준 ' + (cy.measured ? '(오늘 기록)' : '예상') + '</span></div></div>';
  }

  // ===== 12/16 우승 예측 카드: 조마다 우승 팀 하나(돼장 "그 조 우승 침"). 첫 경기 시작에 마감 =====
  function predCard(ctx, st, s, live) {
    var b = st.pred; if (!b) return '';
    var esc = ctx.esc, pm = ctx.pm(), TT = window.Tourney || Tourney, gs = TT.predGroups(s), mine = st.predMine;
    var gName = function (gid) { return esc(gn(groupById(s, gid))); };
    var head = '<div class="tv-h"><h2>우승 예측</h2><span class="small muted">' + b.n + '명 참여</span></div>';
    if (b.closed) {
      if (!mine) return '<section class="card tv-pred done">' + head + '<p class="small muted">예측 마감 · ' + b.n + '명 참여 · 조마다 우승 팀을 다 맞히면 상품</p></section>';
      // 12/16 김형준: 확률 대신 고른 팀의 지금 순위 상자(1위면 조 색으로 채움). 끝난 경기가 없는 조는 –
      var me1 = TT.predRanks(s, live, [{ p: 'me', picks: mine }])[0], played = gs.filter(function (g) { return me1.ranks[g] != null; }).length;
      var rows = gs.map(function (g) {
        var k = me1.ranks[g];
        return '<div class="tv-pr" style="--g:' + gColor(s, g) + '"><span class="tv-pr-g">' + faceHtml(ctx, gFace(ctx, groupById(s, g))) + gName(g) + '</span><b class="tv-pr-t">' + tnH(s, mine[g], pm, true) + '</b><span class="tv-pr-rk' + (k === 1 ? ' top' : '') + '">' + (k ? k + '위' : '–') + '</span></div>';
      }).join('');
      return '<section class="card tv-pred done">' + head + '<p class="tv-pr-all">지금 순위로 <b class="num">' + gs.length + '</b>개 중 <b class="num">' + me1.hit + '</b>개 맞는 중' + (played < gs.length ? '<small class="muted"> · 아직 시작 안 한 조 ' + (gs.length - played) + '개</small>' : '') + '</p>' + rows +
        '<p class="small muted">상자 = 내가 고른 팀의 지금 조 순위. 리그가 끝났을 때 모두 1위면 성공</p></section>';
    }
    var mt = ctx.member && ctx.member(), logged = !!(mt && mt.ok && mt.token);
    if (!logged) return '<section class="card tv-pred">' + head + '<p class="small muted">조마다 우승할 팀을 하나씩 골라요. 다 맞히면 상품! 로그인하면 예측할 수 있어요. (첫 경기 시작 전까지)</p></section>';
    // 12/16 김형준 "엉"(낸 뒤엔 접기): 냈고 '바꾸기'를 안 눌렀으면 요약만 — 19팀 버튼이 홈을 길게 만들어서
    if (mine && !S.pedit) {
      return '<section class="card tv-pred">' + head + '<p class="tv-pr-ok">냈어요 ✓ <small class="muted">첫 경기 시작 전까지 바꿀 수 있어요</small></p>' +
        gs.map(function (g) {
          var gg = groupById(s, g), ch = gFace(ctx, gg);
          return '<div class="tv-ps" style="--g:' + gColor(s, g) + '">' + (ch ? '<i class="face face-' + ch + '" role="img" aria-label="' + esc(gn(gg)) + '"></i>' : '<span class="tv-ps-g">' + gName(g) + '</span>') + '<b>' + tnH(s, mine[g], pm, true) + '</b></div>';
        }).join('') +
        '<button type="button" class="btn sm tv-pedit" data-act="t-v-pedit">바꾸기</button></section>';
    }
    var pk = S.pk || (mine ? Object.assign({}, mine) : {});
    var full = gs.every(function (g) { return pk[g]; }), same = mine && gs.every(function (g) { return pk[g] === mine[g]; });
    var counts = b.counts || {};
    var out = '<section class="card tv-pred">' + head +
      '<p class="small muted">조마다 우승할 팀을 하나씩 골라요. 다 맞히면 상품! 첫 경기 시작 전까지 바꿀 수 있어요.</p>' +
      (mine ? '<p class="tv-pr-ok">냈어요 ✓</p>' : '') +
      gs.map(function (g) {
        return '<div class="tv-pg" style="--g:' + gColor(s, g) + '"><b class="tv-pg-h">' + faceHtml(ctx, gFace(ctx, groupById(s, g))) + gName(g) + '</b><div class="tv-pg-l">' + teamsIn(s, g).map(function (t) {
          var n = (counts[g] && counts[g][t.id]) || 0;
          return '<button type="button" class="tv-pk" data-act="t-v-pk" data-g="' + esc(g) + '" data-t="' + esc(t.id) + '" aria-pressed="' + (pk[g] === t.id) + '"><span class="tv-pk-n">' + tnH(s, t.id, pm, true) + '</span>' +
            (n ? '<small class="num">' + n + '명</small>' : '') + '</button>';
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
  function predLine(st, s, live) {
    var b = st.pred, mine = st.predMine, TT = window.Tourney || Tourney, gs = TT.predGroups(s);
    if (b.closed) {
      if (!mine) return b.n + '명 참여 · 결과 보기';
      var me1 = TT.predRanks(s, live, [{ p: 'me', picks: mine }])[0];
      return '지금 순위로 ' + gs.length + '개 중 <b class="num">' + me1.hit + '</b>개 맞는 중';
    }
    return (mine ? '냈어요 ✓ · 바꾸기' : '조마다 우승 팀 고르기') + ' <span class="muted">· ' + b.n + '명 참여</span>';
  }
  function predBox(ctx, st, s, live) {
    if (!st.pred) return '';
    return '<button class="card tv-pbox" data-act="t-go" data-v="pred"><b>🏆 우승 예측</b><span class="tv-pbox-l">' + predLine(st, s, live) + '</span><span class="tv-pbox-go" aria-hidden="true">›</span></button>';
  }
  function viewPred(ctx, st) {
    var t = TApp.cur(); if (!t) return '';
    return predCard(ctx, st, t.setup, st.live || {}) || '<section class="card empty"><b>예측을 불러오지 못했어요.</b></section>';
  }
  function viewHome(ctx, st) {
    var t = TApp.cur(), s = t.setup, pm = ctx.pm(), esc = ctx.esc, live = st.live || {};
    var me = TApp.me(), mine = teamOf(s, me);
    var out = '';
    if (mine) {
      var g = groupById(s, mine.group), sm = teamSummary(s, live, mine.group, mine.id);
      out += '<section class="card tv-me" style="--g:' + gColor(s, mine.group) + '"><div class="tv-me-h">' + faceHtml(ctx, pm[me] && ctx.gradeCh[pm[me].grade]) +
        '<div class="tv-me-n"><small>내 팀 · ' + esc(gn(g)) + '</small><b>' + tnH(s, mine.id, pm) + '</b></div>' +
        (TT().groupStarted(s, live, mine.group) ? '<div class="tv-me-rk"><b class="num">' + sm.rank + '위</b><small>' + sm.n + '팀 중</small></div></div>' : '<div class="tv-me-rk"><b class="num">–</b><small>경기 전</small></div></div>') +
        '<div class="tv-stats"><div><b class="num">' + sm.w + '승 ' + sm.l + '패</b><small>전적</small></div>' +
        '<div><b class="num ' + (sm.diff > 0 ? 'up' : sm.diff < 0 ? 'down' : '') + '">' + fmtDiff(sm.diff) + '</b><small>득실</small></div>' +
        '<div><b class="num">' + sm.left + '경기</b><small>남음</small></div></div>' + nextBox(ctx, s, live, mine.id) + '</section>';
    } else {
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
      var xs = myMatches(s, live, me);
      out += '<section class="card tv-my"><div class="tv-h"><h2>내 경기</h2><span class="small muted">번호 = 몇 번째 경기</span></div>' +
        (xs.length ? xs.map(function (x) {
          var ln = myLine(x), opp = tnH(s, x.opp, pm), meta = seedTag(ctx, s, x.m.group) + '<span class="num">' + esc(noLabel(x.m)) + '</span>';
          if (ln.kind === 'playing') return '<div class="tv-mm now"><div class="tv-mm-top"><span class="tv-live">' + esc(ln.tag) + '</span><span class="tv-mm-meta">' + meta + '</span><b class="num tv-sc">' + ln.score + '</b></div>' +
            '<div class="tv-mm-vs"><b>우리</b> <span class="muted">vs</span> ' + opp + '</div></div>';
          return '<div class="tv-mm ' + ln.kind + '"><span class="tv-tag ' + (ln.kind === 'done' ? (ln.win ? 'w' : 'l') : 'wait') + '">' + esc(ln.tag) + '</span>' +
            '<span class="tv-mm-vs"><span class="muted">vs</span> ' + opp + '<span class="tv-mm-meta">' + meta + '</span></span>' +
            '<b class="num tv-sc">' + (ln.score || '') + '</b></div>';
        }).join('') : '<p class="small muted">아직 정해진 경기가 없어요.</p>') + '</section>';
    }
    // 내 조 순위 요약 / 참가자 아니면 조별 1위
    if (mine) {
      var rows = stand(s, live, mine.group);
      out += '<section class="card tv-mini"><div class="tv-h"><h2>' + esc(gn(groupById(s, mine.group))) + ' 순위</h2><button class="btn sm" data-act="t-go" data-v="standings">순위 전체 ›</button></div>' +
        rows.map(function (r) {
          var rk = TT().groupStarted(s, live, mine.group) ? r.rank : '–';
          return '<div class="tv-mr' + (r.team === mine.id ? ' me' : '') + '"><span class="tv-rk r' + rk + ' num">' + rk + '</span><span class="tv-mr-n">' + tnH(s, r.team, pm) + '</span>' +
            '<span class="num muted">' + r.w + '승 ' + r.l + '패</span><span class="num tv-df ' + (r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : '') + '">' + fmtDiff(r.diff) + '</span></div>';
        }).join('') + '</section>';
    } else out += leadersCard(ctx, s, live, null, '조별 1위');
    // 대회 정보
    out += '<section class="card tv-info"><h2>대회 정보</h2><dl>' +
      '<div><dt>날짜</dt><dd>' + esc(dateLabel(t.date)) + '</dd></div><div><dt>시작</dt><dd class="num">' + START + '</dd></div>' +
      (t.venue ? '<div><dt>장소</dt><dd>' + esc(t.venue) + '</dd></div>' : '') +
      '<div><dt>조</dt><dd>' + (s.groups || []).length + '개 · ' + (s.teams || []).length + '팀</dd></div>' +
      ((t.courts || []).length ? '<div><dt>코트</dt><dd>' + t.courts.join('·') + '코트</dd></div>' : '') + '</dl></section>';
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
    out += '<section class="card tv-grp" style="--g:' + gColor(s, gid) + '"><div class="tv-gh">' + faceHtml(ctx, gFace(ctx, g), 'tv-gface') +
      '<div><h2>' + esc(gn(g)) + ' · ' + mx.teams.length + '팀</h2><span class="small muted">' + (g.court ? TT().gCourts(g).join('·') + '코트 · ' : '') + (g.target || 21) + '점 ' + formatText(g) + ' · 듀스 없음</span></div></div>' +
      '<ol class="tv-teams">' + mx.teams.map(function (id) {
        return '<li' + (id === myId ? ' class="me"' : '') + '><span class="tv-lt">' + letter[id] + '</span><span>' + tnH(s, id, pm) + '</span>' + (id === myId ? ' <span class="chip tv-mine">내 팀</span>' : '') + '</li>';
      }).join('') + '</ol>' +
      (mx.teams.length > 1 ? '<div class="tv-mx-w"><table class="tv-mx" style="--n:' + mx.teams.length + '" aria-label="' + esc(gn(g)) + ' 리그 표"><thead><tr><th scope="col" class="tv-mx-c"></th>' + mx.teams.map(function (id) { return '<th scope="col">' + letter[id] + '</th>'; }).join('') + '</tr></thead><tbody>' +
        mx.rows.map(function (r) {
          return '<tr' + (r.team === myId ? ' class="me"' : '') + '><th scope="row">' + letter[r.team] + ' ' + tnH(s, r.team, pm) + '</th>' + r.cells.map(function (cl) {
            if (cl.self) return '<td class="self"></td>';
            var one = cl.items.length === 1 ? ' class="' + cl.items[0].cls + '"' : '';
            return '<td' + one + '>' + cl.items.map(function (it) { return '<span class="num ' + it.cls + '">' + esc(it.txt) + '</span>'; }).join('') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div><div class="tv-legend"><span><b>21:18</b> 가로 팀 승리</span><span>번호 = 몇 번째 경기</span></div>' : '') +
      '</section>';
    // 경기 순서
    var ms = leagueList(s, live, gid);
    out += '<section class="card tv-list"><div class="tv-h"><h2>경기 순서</h2><span class="small muted">' + (g.court ? TT().gCourts(g).join('·') + '코트 기본' : '') + '</span></div>' +
      (ms.length ? ms.map(function (m) { return listRow(ctx, s, m, live, myId); }).join('') : '<p class="small muted">아직 경기가 없어요.</p>') + '</section>';
    if (g.format === 'league_po') out += poCard(ctx, s, live, g, myId);
    else if (g.format === 'ladder' || g.format === 'q6') out += poList(ctx, s, live, g, myId);
    return out;
  }
  function listRow(ctx, s, m, live, myId) {
    var esc = ctx.esc, pm = ctx.pm(), x = mState(m, live);
    var nm = function (k) { var w = x.win === k; return '<span class="tv-ln' + (m[k] === myId ? ' mine' : '') + (w ? ' w' : '') + '">' + tnH(s, m[k], pm) + '</span>'; };
    var stTxt = x.kind === 'wait' ? '<span class="tv-ls wait">대기</span>' : x.kind === 'playing' ? '<span class="tv-ls now">지금 ' + x.court + '코트 <b class="num">' + x.sa + ':' + x.sb + '</b></span>'
      : '<span class="tv-ls done">끝 <b class="num">' + x.sa + ':' + x.sb + '</b></span>';
    return '<div class="tv-lrow ' + x.kind + '"><span class="tv-no num">' + esc(noLabel(m)) + '</span><span class="tv-lvs">' + nm('a') + ' <i>vs</i> ' + nm('b') + '</span>' + stTxt + '</div>';
  }
  // 계단식·6강 플레이오프: 칸 목록(이미 만든 칸) + 방식 안내
  function poList(ctx, s, live, g, myId) {
    var h = g.handicap == null ? 3 : g.handicap, ms = (s.matches || []).filter(function (m) { return m.group === g.id && isPo(m); }).sort(function (x, y) { return (x.no || 0) - (y.no || 0); });
    var how = g.format === 'ladder' ? '꼴찌 두 팀부터: 이긴 팀이 다음 순위 팀과 붙어 1위까지 올라가요.' : '6강 4위-5위 · 3위-6위 → 준결승(1·2위 직행) → 결승.';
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
      out += '<section class="card tv-final"><div class="tv-h"><h2>' + (pd.state === 'po_done' ? '최종 순위' : '리그 끝 · 1~3위 확정') + '</h2></div>' + pd.top.map(function (id, i) {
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
        if (playingCourt[r.team] != null) notes.push('<span class="tv-now">지금 ' + playingCourt[r.team] + '코트 경기 중</span>');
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

  // ---- 클럽 홈 맨 위 카드 ----
  function viewHomeCard(ctx, st) {
    var t = TApp.cur();
    if (!t || !TApp.navOn(ctx.today())) return '';
    var esc = ctx.esc, pm = ctx.pm(), s = t.setup, n = dday(ctx.today(), t.date);
    var mine = teamOf(s, TApp.me());
    var playing = (s.matches || []).filter(function (m) { return mState(m, st.live || {}).kind === 'playing'; }).length;
    return '<button class="ev-card tv-hc" data-act="tab" data-v="ddb" aria-label="' + esc(t.name) + ' 보기">' +
      '<span class="tq-lights" aria-hidden="true"></span>' +
      '<span class="tv-hc-top"><span class="tv-hc-dd' + (n === 0 ? ' today' : '') + '">' + esc(ddayLabel(n)) + '</span><span class="tv-hc-rib">' + esc(TApp.LABEL) + '</span></span>' +
      '<span class="tv-hc-title">' + esc(t.name) + '</span>' +
      '<span class="tv-hc-sub">' + esc(dateLabel(t.date)) + ' ' + START + (t.venue ? ' · ' + esc(t.venue) : '') + '</span>' +
      (mine ? '<span class="tv-hc-me">내 팀 <b>' + tnH(s, mine.id, pm) + '</b> · ' + esc(gn(groupById(s, mine.group))) + '</span>' : '') +
      (n === 0 && playing ? '<span class="tv-hc-live"><i aria-hidden="true"></i>지금 ' + playing + '경기 진행 중</span>' : '') +
      '<span class="ev-act">' + (n === 0 ? '코트·내 경기 보기' : '대진·순위 보기') + ' <b>›</b></span></button>' +
      (st.pred ? '<button class="ev-card tv-hpred" data-act="t-pred"><span class="tv-hpred-t">🏆 뚱뚱배 우승 예측</span><span class="tv-hpred-l">' + predLine(st, s, st.live || {}) + '</span><span class="ev-act">예측 보기 <b>›</b></span></button>' : '');   // 12/16 앱 홈 → 예측 화면
  }

  // ================= 등록 =================
  if (typeof TApp !== 'undefined') {
    TApp.view('home', viewHome);
    TApp.view('bracket', viewBracket);
    TApp.view('standings', viewStandings);
    TApp.view('homeCard', viewHomeCard);
    TApp.view('pred', viewPred);
    TApp.act('t-v-g', function (el, ev, ctx) { S.g = el.getAttribute('data-v'); ctx.render(); });
    TApp.act('t-v-pk', function (el, ev, ctx) {
      var st = TApp.st; S.pk = S.pk || (st.predMine ? Object.assign({}, st.predMine) : {});
      S.pk[el.getAttribute('data-g')] = el.getAttribute('data-t'); if (ctx && ctx.render) ctx.render();
    });
    TApp.act('t-v-pedit', function (el, ev, ctx) { S.pedit = true; S.pk = null; if (ctx && ctx.render) ctx.render(); });
    TApp.act('t-v-pedit-no', function (el, ev, ctx) { S.pedit = false; S.pk = null; if (ctx && ctx.render) ctx.render(); });
    TApp.act('t-v-psub', function () {
      var pk = S.pk || TApp.st.predMine; if (!pk) return;
      TApp.predSubmit(Object.assign({}, pk)).then(function () { S.pk = null; S.pedit = false; }, function () { });
    });
  }

  return {
    _state: S, entName: entName, teamName: teamName, dateLabel: dateLabel, dday: dday, ddayLabel: ddayLabel, groupFace: groupFace, splitGroupName: splitGroupName,
    formatText: formatText, fmtDiff: fmtDiff, hhmm: hhmm, mState: mState, noLabel: noLabel, teamOf: teamOf, myMatches: myMatches, myLine: myLine,
    courtsNow: courtsNow, teamSummary: teamSummary, matrix: matrix, leagueList: leagueList, poTree: poTree, tieLabel: tieLabel, podium: podium, pickGroup: pickGroup,
  };
})();
if (typeof module !== 'undefined') module.exports = TView;
