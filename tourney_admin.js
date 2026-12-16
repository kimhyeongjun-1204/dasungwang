// 뚱뚱배 관리(돼장) 화면: 대회 만들기 · 참가 명단 붙여넣기 · 시드(조)·페어 · 대진 만들기 · 공개 — TApp.view('admin', …)
// 동작 이름은 't-a-' 로 시작. 서버 저장은 ctx.remote().tSave / tStatus (토큰 ctx.token())
// 초안은 공개 목록(TApp.st.list)에 안 보여서(RLS) 편집 중인 대회를 여기서 들고 있고, 이 기기에 임시 저장(ddw-tdraft)
// 계산(명단 맞추기·팀 묶기·경고·단계)은 아래 순수 함수 → tadmin.test.js
var TAdmin = (function () {
  'use strict';
  var KEY = 'ddw-tdraft';
  var FORMATS = [['league', '리그 1바퀴'], ['league2', '리그 2바퀴'], ['league_po', '리그 → 4강'], ['ladder', '리그 → 계단식'], ['q6', '리그 → 6강'], ['special', '스페셜']];
  var STATUS = { draft: '초안', published: '공개', live: '진행 중', done: '끝' };
  function isPoM(m) { return TN().isPo(m); }
  function isPoF(f) { return !!TN().PO_FORMATS[f]; }
  function poName(m) { return TN().stageName(m); }
  function specialG(s, gid) { var g = (s.groups || []).filter(function (x) { return x.id === gid; })[0]; return !!g && g.format === 'special'; }
  function TN() { return typeof Tourney !== 'undefined' ? Tourney : window.Tourney; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function md(d) { var p = String(d || '').split('-'); return p.length === 3 ? (+p[1]) + '/' + (+p[2]) : String(d || ''); }

  // ================= 순수 함수 =================
  function tourId(date) { return 'ddb' + String(date || '').replace(/\D/g, ''); }
  var DEF_NAMES = ['랍스터', '소갈비', '양갈비', '닭갈비'];
  function defaultGroup(i, courts) {
    courts = courts && courts.length ? courts : [1];
    // 돼장 12/1: 기본은 리그 1바퀴, 핸디 0:0 (4강 방식을 고를 때만 핸디 칸이 보임)
    // 12/2 김형준: '시드'라는 말 없이 급수 이름만 (5번째부터는 'N조')
    return { id: String(i + 1), name: DEF_NAMES[i] || (i + 1) + '조', format: 'league', target: 21, poTarget: 21, handicap: 0, court: courts[Math.min(i, courts.length - 1)] };
  }
  // 12/14 돼장 대진(밴드 공지 + 카톡): 1시드 2바퀴 21점 2코트 / 2시드 1바퀴 21점 / 3시드 1바퀴 25점 1코트, 코트 고정, 스페셜·플옵 없음
  // 12/16 돼장 카톡: 박복균·황용담(남복) 핸디 삭제 → 혼복 vs 여복 3만 남음, 2시드는 3·4코트 같이 씀
  var DEF_1218 = [['1시드 랍스터', 'league2', 21, 2, null], ['2시드 소갈비', 'league', 21, [3, 4], { MW: 0, MX: 0, XW: 3 }], ['3시드 닭갈비', 'league', 25, 1, null]];   // 12/16 김형준: 1조 랍스터 2조 소갈비 3조 닭갈비(얼굴·급수 색)
  function newTour() {
    var courts = [1, 2, 3, 4], groups = DEF_1218.map(function (d, i) {
      var cs = [].concat(d[3]), g = { id: String(i + 1), name: d[0], format: d[1], target: d[2], poTarget: 21, handicap: 0, court: cs[0] };
      if (cs.length > 1) g.courts = cs;
      if (d[4]) g.kindH = Object.assign({}, d[4]);
      return g;
    });
    return { id: tourId('2026-12-18'), name: '2026 아듀 뚱뚱배', date: '2026-12-18', venue: '풍덕초', courts: courts, status: 'draft', rev: 0,
      setup: { groups: groups, entrants: [], teams: [], matches: [] } };
  }

  // 밴드 목록 머리표(-, •, ·, ✅ 등) 떼기 → parseRoster가 읽게
  function cleanRoster(text) {
    return String(text || '').split(/\r?\n/).map(function (l) { return l.replace(/^[\s\-–—•·*▪◦►✔✅☑️]+/, ''); }).join('\n');
  }
  // parseRoster 결과(entrants: {name, grade, player_id}) → setup.entrants. 같은 사람(회원 id / 게스트 이름)은 id·도착 시각 유지
  function mergeEntrants(prev, parsed) {
    prev = prev || [];
    var used = {}, maxN = 0, added = 0;
    prev.forEach(function (e) { var m = /^e(\d+)$/.exec(e.id); if (m && +m[1] > maxN) maxN = +m[1]; });
    var out = (parsed || []).map(function (p) {
      var hit = prev.filter(function (e) { return !used[e.id] && (p.player_id ? e.player_id === p.player_id : !e.player_id && e.guest === p.name); })[0];
      var e;
      if (hit) { used[hit.id] = 1; e = clone(hit); }
      else { added++; e = { id: 'e' + (++maxN), player_id: p.player_id || null, guest: p.player_id ? null : p.name, arrive: null }; }
      if (!e.player_id && p.grade) e.grade = p.grade;   // 게스트 급수(얼굴 아이콘용)
      return e;
    });
    return { entrants: out, added: added, removed: prev.filter(function (e) { return !used[e.id]; }).map(function (e) { return e.id; }) };
  }
  function rosterReport(parsed) {
    var es = parsed.entrants || [];
    return { members: es.filter(function (e) { return e.player_id; }).length, guests: es.filter(function (e) { return !e.player_id; }).map(function (e) { return e.name; }), dup: (parsed.dup || []).slice() };
  }
  // 명단에서 빠진 사람이 든 팀 → 지움, 없는 팀을 가리키는 경기 → 지움
  function pruneTeams(s) {
    var n = clone(s), ids = {}, tids = {};
    n.entrants.forEach(function (e) { ids[e.id] = 1; });
    n.teams = n.teams.filter(function (t) { return (t.e || []).every(function (x) { return ids[x]; }); });
    n.teams.forEach(function (t) { tids[t.id] = 1; });
    n.matches = n.matches.filter(function (m) { return tids[m.a] && tids[m.b]; });
    return n;
  }
  function setGroupCount(s, cnt, courts) {
    cnt = Math.max(1, Math.min(6, +cnt || 1));   // 12/8: 4개 조 + 스페셜 → 최대 6
    var n = clone(s);
    n.groups = n.groups.slice(0, cnt);
    for (var i = n.groups.length; i < cnt; i++) n.groups.push(defaultGroup(i, courts));
    var gids = {}; n.groups.forEach(function (g) { gids[g.id] = 1; });
    n.teams = n.teams.filter(function (t) { return gids[t.group]; });
    return pruneTeams(n);
  }
  function setGroup(s, gid, key, val) {
    var n = clone(s), g = n.groups.filter(function (x) { return x.id === gid; })[0];
    if (!g) return n;
    var num = parseInt(val, 10);
    if (key === 'name') g.name = String(val == null ? '' : val).trim();
    else if (key === 'format') {
      if (FORMATS.some(function (f) { return f[0] === val; })) { g.format = val; if (isPoF(val) && !g.handicap) g.handicap = 3; }   // 12/7 돼장: 플옵은 +3
    }
    else if (key === 'target') { if (num === 21 || num === 25) g.target = num; }
    else if (key === 'poTarget') { if (num === 15 || num === 21) g.poTarget = num; }
    else if (key === 'handicap') { if (num >= 0 && num <= 10) g.handicap = num; }
    else if (key === 'court') { if (num > 0) { g.court = num; delete g.courts; } }   // 기본 코트를 바꾸면 그 코트 하나부터 다시
    else if (key === 'court2') {   // 12/16 같이 쓰는 코트(돼장 "2시드가 3·4코트"). 기본 코트는 늘 첫째, 못 끔
      if (num > 0 && num !== +g.court) {
        var cs = (g.courts || [g.court]).slice(), i = cs.indexOf(num);
        if (i >= 0) cs.splice(i, 1); else cs.push(num);
        cs = [cs[0]].concat(cs.slice(1).sort(function (x, y) { return x - y; }));
        if (cs.length > 1) g.courts = cs; else delete g.courts;
      }
    }
    else if (/^kh_(MW|MX|XW)$/.test(key)) { if (num >= 0 && num <= 15) { g.kindH = Object.assign({}, g.kindH || {}); g.kindH[key.slice(3)] = num; return TN().refreshStarts(n, arguments[4] || liveFor()); } }
    return n;
  }
  // 팀 옵션(12/14): kind 'M'(남복)·'W'(여복)·'X'(혼복)·''(없음), hcap -15~+15(+n 그 팀이 n점 먼저, -n 상대 팀이 n점 먼저). 바꾸면 안 한 리그 경기 시작 점수 다시 계산
  function setTeamOpt(s, live, tid, key, val) {
    var n = clone(s), t = n.teams.filter(function (x) { return x.id === tid; })[0];
    if (!t) return s;
    if (key === 'kind') { if (['', 'M', 'W', 'X'].indexOf(val) < 0) return s; t.kind = val || null; }
    else if (key === 'hcap') { var h = parseInt(String(val).replace('+', ''), 10); if (!(h >= -15 && h <= 15)) return s; t.hcap = h; }
    else return s;
    return TN().refreshStarts(n, live || {});
  }
  // 그 시드에서 쓴 적 없는 팀 번호 (경기에 남은 id도 피함 — 같은 id가 다른 사람 팀이 되지 않게)
  function nextTeamId(s, gid) {
    var max = 0, re = new RegExp('^' + gid + 't(\\d+)$');
    var see = function (id) { var m = re.exec(id || ''); if (m && +m[1] > max) max = +m[1]; };
    s.teams.forEach(function (t) { see(t.id); });
    s.matches.forEach(function (m) { see(m.a); see(m.b); });
    return gid + 't' + (max + 1);
  }
  function inTeam(s, eid) { return s.teams.some(function (t) { return (t.e || []).indexOf(eid) >= 0; }); }
  // 일반(스페셜 아닌) 조 팀에 있나 — 스페셜은 다른 조 사람·여러 스페셜 팀에 겹쳐 나와도 됨(12/7 대진: 서주영·정채원 2번)
  function inRegular(s, eid) { return s.teams.some(function (t) { return !specialG(s, t.group) && (t.e || []).indexOf(eid) >= 0; }); }
  function hasEnt(s, eid) { return s.entrants.some(function (e) { return e.id === eid; }); }
  // 칩 누르기: 첫 번째 → 고름, 두 번째 → 한 팀, 같은 사람 다시 → 취소
  function pairTap(s, gid, pick, eid) {
    if (!hasEnt(s, eid)) return { setup: s, pick: pick, err: 'no_entrant' };
    var sp = specialG(s, gid);
    if (!sp && inRegular(s, eid)) return { setup: s, pick: pick, err: 'taken' };
    if (!pick) return { setup: s, pick: eid };
    if (pick === eid) return { setup: s, pick: null };
    if (!hasEnt(s, pick)) return { setup: s, pick: null, err: 'no_entrant' };
    if (!sp && inRegular(s, pick)) return { setup: s, pick: null, err: 'taken' };
    var n = clone(s);
    n.teams.push({ id: nextTeamId(s, gid), group: gid, e: [pick, eid], name: null });
    return { setup: n, pick: null };
  }
  function unpair(s, tid) {
    var n = clone(s);
    n.teams = n.teams.filter(function (t) { return t.id !== tid; });
    n.matches = n.matches.filter(function (m) { return m.a !== tid && m.b !== tid; });
    return n;
  }
  function freeEntrants(s) { return s.entrants.filter(function (e) { return !inTeam(s, e.id); }); }
  // 도착 시각 'HH:MM' ↔ 17:30부터 몇 분 뒤 (17:30 이전·비움 = 처음부터 null, 이상한 값 undefined)
  var T0 = 17 * 60 + 30;
  function parseArrive(v) {
    if (v == null || String(v).trim() === '') return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(v).trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return undefined;
    var d = +m[1] * 60 + +m[2] - T0;
    return d > 0 ? d : null;
  }
  function fmtArrive(n) {
    if (n == null) return '';
    var t = T0 + n, h = Math.floor(t / 60) % 24, mi = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }
  function inPlay(s, live) { return (s.matches || []).filter(function (m) { return live && live[m.id]; }).map(function (m) { return m.id; }); }
  function teamsIn(s, gid) { return s.teams.filter(function (t) { return t.group === gid; }); }
  function warnings(s) {
    var out = [], cnt = {};
    s.teams.forEach(function (t) { if (!specialG(s, t.group)) (t.e || []).forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; }); });
    var dbl = s.entrants.filter(function (e) { return cnt[e.id] > 1; }).map(function (e) { return e.id; });
    if (dbl.length) out.push({ kind: 'double', ids: dbl });
    s.groups.forEach(function (g) {
      var n = teamsIn(s, g.id).length;
      if (n < 2) out.push({ kind: 'few_teams', gid: g.id, n: n });
      else if (isPoF(g.format) && n < TN().PO_FORMATS[g.format]) out.push({ kind: 'po_teams', gid: g.id, n: n, need: TN().PO_FORMATS[g.format] });
      else if (g.format === 'special' && n % 2) out.push({ kind: 'special_odd', gid: g.id, n: n });
      // 홀수 팀(5팀 리그 등)은 라운드마다 한 팀 쉬는 게 정상 → 경고 아님, 대진 단계에 안내만 (groupInfo)
    });
    var free = freeEntrants(s).map(function (e) { return e.id; });
    if (free.length) out.push({ kind: 'unpaired', ids: free });
    if (s.entrants.length % 2) out.push({ kind: 'odd_entrants', n: s.entrants.length });
    return out;
  }
  // 시드 하나의 리그 크기: 팀 수 · 경기 수 · 팀당 경기 · 쉬는 팀 있음(홀수)
  function groupInfo(s, gid) {
    var g = s.groups.filter(function (x) { return x.id === gid; })[0];
    var n = g ? teamsIn(s, gid).length : 0, laps = g && g.format === 'league2' ? 2 : 1;
    if (n < 2) return { teams: n, matches: 0, perTeam: 0, rest: false };
    if (g.format === 'special') return { teams: n, matches: Math.floor(n / 2), perTeam: 1, rest: false };
    return { teams: n, matches: n * (n - 1) / 2 * laps, perTeam: (n - 1) * laps, rest: n % 2 === 1 };
  }
  // 대진이 지금 시드·팀과 맞나 (리그 경기만 봄: 쌍·횟수·목표 점수)
  function matchesStale(s) {
    var league = (s.matches || []).filter(function (m) { return !isPoM(m); });
    if (!league.length) return true;
    var tids = {}; s.teams.forEach(function (t) { tids[t.id] = t.group; });
    if ((s.matches || []).some(function (m) { return !tids[m.a] || !tids[m.b]; })) return true;
    var key = function (a, b) { return [a, b].sort().join('|'); };
    return s.groups.some(function (g) {
      var ids = teamsIn(s, g.id).map(function (t) { return t.id; });
      var want = {}, got = {};
      var pairs = [];
      if (g.format === 'special') { for (var i = 0; i + 1 < ids.length; i += 2) pairs.push([ids[i], ids[i + 1]]); }
      else pairs = TN().roundRobin(ids, g.format === 'league2' ? 2 : 1);
      pairs.forEach(function (p) { var k = key(p[0], p[1]); want[k] = (want[k] || 0) + 1; });
      var mine = league.filter(function (m) { return m.group === g.id; });
      var gcs = TN().gCourts(g);   // 두 코트 조인데 코트가 안 정해졌거나 목록 밖 코트면 다시 만들어야 함
      if (g.format !== 'special' && mine.some(function (m) { return gcs.length > 1 ? gcs.indexOf(+m.court) < 0 : m.court != null; })) return true;
      if (mine.some(function (m) { return (m.target || 21) !== (g.target || 21); })) return true;
      mine.forEach(function (m) { var k = key(m.a, m.b); got[k] = (got[k] || 0) + 1; });
      return JSON.stringify(Object.keys(want).sort().map(function (k) { return k + want[k]; })) !== JSON.stringify(Object.keys(got).sort().map(function (k) { return k + got[k]; }));
    });
  }
  function buildBracket(s, live) {
    var ids = inPlay(s, live);
    if (ids.length) return { ok: false, reason: 'in_play', ids: ids };
    if (!s.groups.some(function (g) { return teamsIn(s, g.id).length >= 2; })) return { ok: false, reason: 'no_teams' };
    var n = clone(s);
    n.matches = TN().groupMatches(n, { slotMinutes: 15 });
    return { ok: true, setup: n };
  }
  // 단계: 1 정보 → 2 명단 → 3 시드 → 4 페어 → 5 대진 → 6 공개. 1~4는 '다음'(done)을 눌렀고 값이 맞아야 끝, 5는 대진이 최신이면 끝, 6은 접지 않음
  function steps(t, done) {
    done = done || {};
    var s = t.setup;
    var valid = {
      1: !!(t.name && String(t.name).trim() && /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') && t.courts && t.courts.length),
      2: s.entrants.length >= 2,
      3: s.groups.length >= 1 && s.groups.every(function (g) { return String(g.name || '').trim(); }),
      4: s.teams.length >= 2,
      5: s.matches.length > 0 && !matchesStale(s),
      6: false,
    };
    var out = [1, 2, 3, 4, 5, 6].map(function (k) { return { k: k, valid: valid[k], done: k === 5 ? valid[5] : k === 6 ? false : !!done[k] && valid[k], cur: false }; });
    for (var i = 0; i < out.length; i++) if (!out[i].done) { out[i].cur = true; break; }
    return out;
  }
  function entName(e, pm) {
    if (!e) return '?';
    if (e.player_id) return pm && pm[e.player_id] ? pm[e.player_id].name : '(없는 회원)';
    return e.guest || '게스트';
  }
  function entOf(s, eid) { return s.entrants.filter(function (e) { return e.id === eid; })[0] || null; }
  function teamName(team, s, pm) {
    if (!team) return '?';
    return team.name || (team.e || []).map(function (x) { return entName(entOf(s, x), pm); }).join('·');
  }
  function summary(k, t, pm) {
    var s = t.setup;
    if (k === 1) return [t.name, md(t.date), t.venue, '코트 ' + (t.courts || []).join('·')].filter(Boolean).join(' · ');
    if (k === 2) return '참가 ' + s.entrants.length + '명 (게스트 ' + s.entrants.filter(function (e) { return !e.player_id; }).length + ')';
    if (k === 3) return s.groups.length + '개 조 · ' + s.groups.map(function (g) { return g.name; }).join(' · ');
    if (k === 4) return s.teams.length + '팀 · 짝 없음 ' + freeEntrants(s).length;
    if (k === 5) { var w = warnings(s).length; return s.matches.length + '경기' + (w ? ' · 경고 ' + w : ''); }
    return '';
  }
  // 추첨 동률 묶음: standings 줄 중 tie 'lot'이면서 승·득실·다득점이 같은 팀끼리
  function lotBlocks(rows) {
    var out = [], cur = null;
    (rows || []).forEach(function (r) {
      if (r.tie !== 'lot') { cur = null; return; }
      if (cur && cur.w === r.w && cur.diff === r.diff && cur.pf === r.pf) cur.ids.push(r.team);
      else { cur = { w: r.w, diff: r.diff, pf: r.pf, ids: [r.team] }; out.push(cur); }
    });
    return out.map(function (b) { return b.ids; });
  }
  function moveLot(order, id, dir) {
    var a = order.slice(), i = a.indexOf(id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= a.length) return a;
    a[i] = a[j]; a[j] = id;
    return a;
  }
  // standings·buildPlayoff에 넘길 추첨 순서 (setup.groups[i].lots)
  function lotsOpt(s, gid) {
    var g = s.groups.filter(function (x) { return x.id === gid; })[0];
    return { lots: (g && g.lots) || [] };
  }
  // 추첨이 필요한 시드: 리그가 다 끝났고 standings에 추첨 동률(tie 'lot')이 남은 시드 — 방식 상관없이(플레이오프 없는 리그도 1~3위)
  // { gid, blocks: 동률 묶음(추첨을 넣었으면 그 순서), decided: 묶음 안 순위가 모두 갈렸나 }
  function lotNeeds(s, live) {
    var out = [];
    s.groups.forEach(function (g) {
      var lg = (s.matches || []).filter(function (m) { return m.group === g.id && !isPoM(m); });
      if (!lg.length || !lg.every(function (m) { return live && live[m.id] && live[m.id].status === 'done'; })) return;
      var rows = TN().standings(s, live, g.id, lotsOpt(s, g.id)), blocks = lotBlocks(rows);
      if (!blocks.length) return;
      var decided = blocks.every(function (b) {
        var rk = rows.filter(function (r) { return b.indexOf(r.team) >= 0; }).map(function (r) { return r.rank; });
        return rk.every(function (x, i) { return rk.indexOf(x) === i; });
      });
      out.push({ gid: g.id, blocks: blocks, decided: decided });
    });
    return out;
  }
  function poNew(s, live) {
    var out = [];
    s.groups.forEach(function (g) { if (isPoF(g.format)) out = out.concat(TN().buildPlayoff(s, live || {}, g.id, lotsOpt(s, g.id))); });
    return out;
  }
  // 플레이오프 칸 고치기(12/7 돼장: "플옵은 명단만 수정할 수 있게") — 아직 안 한 칸의 팀·시작 점수만. → { setup } | { err }
  function setPoSlot(s, live, mid, v) {
    var m = (s.matches || []).filter(function (x) { return x.id === mid; })[0];
    if (!m) return { err: 'no_match' };
    if (!isPoM(m)) return { err: 'not_po' };
    if (live && live[mid]) return { err: 'in_play' };
    var a = v.a == null ? m.a : v.a, b = v.b == null ? m.b : v.b;
    var ok = function (tid) { return s.teams.some(function (t) { return t.id === tid && t.group === m.group; }); };
    if (!ok(a) || !ok(b)) return { err: 'bad_team' };
    if (a === b) return { err: 'same_team' };
    var sa = v.start_a == null ? m.start_a : +v.start_a, sb = v.start_b == null ? m.start_b : +v.start_b, t = m.target || 21;
    if (!(Number.isInteger(sa) && Number.isInteger(sb) && sa >= 0 && sb >= 0 && sa < t && sb < t)) return { err: 'bad_start' };
    var n = clone(s), x = n.matches.filter(function (q) { return q.id === mid; })[0];
    x.a = a; x.b = b; x.start_a = sa; x.start_b = sb;
    return { setup: n };
  }
  function readDraft(str) {
    if (!str) return null;
    try { var d = JSON.parse(str); return d && d.t && d.t.setup ? { t: d.t, done: d.done || {}, dirty: !!d.dirty } : null; } catch (e) { return null; }
  }

  // ================= 화면 상태 =================
  var A;
  function reset() {
    A = { loaded: false, t: null, done: {}, dirty: false, open: {}, roster: '', report: null, gsel: '1', pick: null, ask: null,
      conflict: false, busy: false, lot: {}, arrive: false, showM: {} };
  }
  reset();
  function ensure(ctx) {
    if (A.loaded) return;
    A.loaded = true;
    var d = readDraft(ctx.ls.get(KEY));
    if (d) { A.t = d.t; A.done = d.done; A.dirty = d.dirty; }
  }
  function persist(ctx) {
    if (A.t) ctx.ls.set(KEY, JSON.stringify({ t: A.t, done: A.done, dirty: A.dirty }));
    else if (ctx.ls.del) ctx.ls.del(KEY);
  }
  // 이 대회의 진행 상태: 공개 목록에서 지금 보고 있는 대회가 이 대회일 때만
  function liveFor() {
    var c = typeof TApp !== 'undefined' ? TApp.cur() : null;
    return c && A.t && c.id === A.t.id ? TApp.st.live || {} : {};
  }
  function pmOf(ctx) { return ctx.pm() || {}; }
  function changed(ctx) { A.dirty = true; persist(ctx); }

  // ================= 그리기 =================
  function face(ctx, e) {
    var pm = pmOf(ctx), g = e && (e.player_id ? (pm[e.player_id] || {}).grade : e.grade), ch = g && ctx.gradeCh && ctx.gradeCh[g];
    return ch ? '<i class="face face-' + ch + '" aria-hidden="true"></i>' : '<i class="ta-noface" aria-hidden="true"></i>';
  }
  function gIdx(s, gid) { var i = s.groups.map(function (g) { return g.id; }).indexOf(gid); return i < 0 ? 0 : i; }
  function seg(items, cur, attrs, dis) {
    return '<div class="ta-seg" role="group">' + items.map(function (it) {
      return '<button type="button" data-act="t-a-g" ' + attrs + ' data-v="' + it[0] + '" aria-pressed="' + (String(cur) === String(it[0])) + '"' + (dis ? ' disabled' : '') + '>' + it[1] + '</button>';
    }).join('') + '</div>';
  }
  function step(ctx, st, k, title, body) {
    // 지금 단계와 6(공개)은 늘 펼침, 끝난 단계는 요약 한 줄, 아직 안 온 단계는 제목만(눌러서 미리 볼 수 있음)
    var esc = ctx.esc, fixed = st.cur || k === 6, open = fixed || A.open[k];
    var head = fixed
      ? '<div class="ta-step-h"><span class="ta-no">' + k + '</span><span class="ta-step-t"><b>' + title + '</b></span></div>'
      : '<button type="button" class="ta-step-h" data-act="t-a-edit" data-v="' + k + '" aria-expanded="' + !!open + '"><span class="ta-no">' + (st.done ? '✓' : k) + '</span><span class="ta-step-t"><b>' + title + '</b>' +
        (!open ? '<span class="ta-sum">' + (st.done ? esc(summary(k, A.t, pmOf(ctx))) : '앞 단계를 끝내면 열려요') + '</span>' : '') + '</span><span class="ta-more">' + (open ? '접기' : st.done ? '고치기' : '미리 보기') + '</span></button>';
    return '<section class="card ta-step' + (st.cur ? ' is-cur' : '') + (st.done ? ' is-done' : !fixed ? ' is-later' : '') + '" data-step="' + k + '">' + head + (open ? '<div class="ta-body">' + body + '</div>' : '') + '</section>';
  }
  function nextBtn(k, ok, label) { return '<button class="btn primary ta-next" data-act="t-a-ok" data-v="' + k + '"' + (ok ? '' : ' disabled') + '>' + (label || '다음') + '</button>'; }
  function lockNote(ids) { return ids.length ? '<p class="ta-lock">진행 중이거나 끝난 경기가 있어(' + ids.length + '경기) 조·페어·대진은 바꿀 수 없어요.</p>' : ''; }

  function vStart(ctx) {
    var esc = ctx.esc, list = (TApp.st.list || []);
    return '<section class="card ta-start"><h2 class="ta-h">대회 관리</h2>' +
      '<p class="small muted">새 대회는 이 기기에 임시 저장돼요. 저장을 눌러야 서버에 올라가고, 공개해야 회원에게 보여요.</p>' +
      '<button class="btn primary ta-big" data-act="t-a-new">＋ 새 대회 만들기</button>' +
      (list.length ? '<h3 class="ta-h3">공개된 대회 이어서 고치기</h3><div class="ta-list">' + list.map(function (t) {
        return '<button class="ta-pick" data-act="t-a-open" data-v="' + esc(t.id) + '"><b>' + esc(t.name) + '</b><span class="small muted">' + esc(md(t.date)) + ' · ' + (STATUS[t.status] || esc(t.status)) + '</span><span aria-hidden="true">›</span></button>';
      }).join('') + '</div>' : '') + '</section>';
  }
  function askLine(text, okAct, okV, okLabel, danger) {
    return '<div class="ta-ask" role="alert"><span>' + text + '</span><div class="row"><button class="btn sm" data-act="t-a-ask-no">취소</button>' +
      '<button class="btn sm ' + (danger ? 'danger' : 'primary') + '" data-act="' + okAct + '"' + (okV ? ' data-v="' + okV + '"' : '') + '>' + okLabel + '</button></div></div>';
  }
  function vBar(ctx) {
    var esc = ctx.esc, t = A.t, ask = A.ask || '';
    return '<section class="card ta-bar"><div class="ta-bar-top"><b class="ta-bar-name">' + esc(t.name || '(이름 없음)') + '</b><span class="chip ta-st ta-st-' + esc(t.status) + '">' + (STATUS[t.status] || esc(t.status)) + '</span></div>' +
      '<span class="small ' + (A.dirty ? 'ta-dirty' : 'muted') + '">' + (A.dirty ? '● 저장 안 됨 · 이 기기에만 있어요' : '서버에 저장됨 · ' + t.rev + '판') + '</span>' +
      '<div class="row"><button class="btn primary" data-act="t-a-save"' + (A.busy ? ' disabled' : '') + '>' + (A.busy ? '저장 중…' : '저장') + '</button><button class="btn" data-act="t-a-close">다른 대회</button></div>' +
      (A.conflict ? '<div class="ta-ask" role="alert"><span>다른 곳에서 먼저 저장했어요. 서버 판을 다시 불러와 주세요. (공개 전 대회는 서버 판을 못 읽어요 — 그땐 이 기기 판을 새 id로 저장해요)</span>' +
        '<div class="row"><button class="btn sm primary" data-act="t-a-reopen">서버 판 다시 불러오기</button></div></div>' : '') +
      (ask === 'close' ? askLine('저장 안 된 변경이 있어요. 닫으면 이 기기 임시 저장도 지워요.', 't-a-close-ok', '', '닫기', true) : '') +
      (ask === 'new' ? askLine('저장 안 된 대회가 있어요. 버리고 새로 만들까요?', 't-a-new-ok', '', '새로 만들기', true) : '') +
      (ask.indexOf('open:') === 0 ? askLine('저장 안 된 변경이 있어요. 버리고 다른 대회를 열까요?', 't-a-open-ok', esc(ask.slice(5)), '열기', true) : '') +
      '</section>';
  }
  function vInfo(ctx) {
    var esc = ctx.esc, t = A.t;
    var cs = [1, 2, 3, 4, 5, 6].map(function (n) { return '<button type="button" data-act="t-a-court" data-v="' + n + '" aria-pressed="' + (t.courts.indexOf(n) >= 0) + '">' + n + '</button>'; }).join('');
    return '<label class="f">대회 이름<input type="text" id="ta-name" value="' + esc(t.name) + '" maxlength="40" autocomplete="off"></label>' +
      '<div class="ta-2"><label class="f">날짜<input type="date" id="ta-date" value="' + esc(t.date) + '"></label>' +
      '<label class="f">장소<input type="text" id="ta-venue" value="' + esc(t.venue || '') + '" maxlength="30" autocomplete="off"></label></div>' +
      '<div class="f"><span>쓰는 코트</span><div class="ta-seg ta-courts" role="group">' + cs + '</div></div>' +
      '<p class="small muted">대회 주소 <span class="num">' + esc(t.id) + '</span>' + (t.rev ? ' (저장한 뒤엔 바뀌지 않아요)' : ' · 날짜로 정해져요') + '</p>' + nextBtn(1, steps(t, A.done)[0].valid);
  }
  function vRoster(ctx, lock) {
    var esc = ctx.esc, s = A.t.setup, r = A.report;
    var out = '<label class="f">밴드 투표 명단 붙여넣기<textarea id="ta-roster" rows="5" placeholder="한 줄에 한 명. 예)&#10;유성준(캐비어)&#10;이제영(랍스터)">' + esc(A.roster) + '</textarea></label>' +
      '<div class="row"><button class="btn" data-act="t-a-roster"' + (lock.length ? ' disabled' : '') + '>명단 맞추기</button>' +
      (s.entrants.length ? '<span class="small muted">붙여넣은 명단으로 바꿔요. 같은 사람은 팀·도착 시각이 그대로예요.</span>' : '') + '</div>';
    if (r) out += '<div class="ta-report"><span>회원 <b class="num">' + r.members + '</b>명 · 게스트 <b class="num">' + r.guests.length + '</b>명</span>' +
      (r.guests.length ? '<span class="small">게스트(회원 명단에 없는 이름): ' + r.guests.map(esc).join(', ') + '</span>' : '') +
      (r.dup.length ? '<span class="small ta-warn-t">중복: ' + r.dup.map(esc).join(', ') + ' — 한 번만 넣었어요</span>' : '') +
      (r.removed ? '<span class="small muted">빠진 사람 ' + r.removed + '명(그 사람이 든 팀은 풀었어요)</span>' : '') + '</div>';
    if (s.entrants.length) {
      out += '<div class="ta-chips">' + s.entrants.map(function (e) {
        return '<span class="ta-ent">' + face(ctx, e) + esc(entName(e, pmOf(ctx))) + (e.player_id ? '' : '<em class="ta-guest">게스트</em>') + (e.arrive != null ? '<em class="ta-late num">' + fmtArrive(e.arrive) + '</em>' : '') + '</span>';
      }).join('') + '</div>' +
        '<button class="btn sm" data-act="t-a-arrive" aria-expanded="' + A.arrive + '">' + (A.arrive ? '도착 시각 닫기' : '늦게 오는 사람 도착 시각 넣기 · 빼기') + '</button>';
      if (A.arrive) out += '<p class="small muted">17:30보다 늦게 오는 사람만 넣으면 돼요. 비우면 처음부터. 대진을 만들 때 그 뒤 번호로 넣어요.</p><ul class="ta-arr">' + s.entrants.map(function (e) {
        return '<li>' + face(ctx, e) + '<span class="ta-arr-n">' + esc(entName(e, pmOf(ctx))) + '</span><input type="time" id="ta-arr-' + esc(e.id) + '" value="' + fmtArrive(e.arrive) + '" min="17:30" step="300" aria-label="' + esc(entName(e, pmOf(ctx))) + ' 도착 시각">' +
          '<button class="ta-x" data-act="t-a-ent-del" data-v="' + esc(e.id) + '" aria-label="' + esc(entName(e, pmOf(ctx))) + ' 빼기"' + (lock.length ? ' disabled' : '') + '>×</button></li>';
      }).join('') + '</ul>';
    }
    return out + nextBtn(2, s.entrants.length >= 2, '명단 확정');
  }
  function vGroups(ctx, lock) {
    var esc = ctx.esc, s = A.t.setup, L = lock.length > 0;
    var cnt = [1, 2, 3, 4, 5, 6].map(function (n) { return '<button type="button" data-act="t-a-gcount" data-v="' + n + '" aria-pressed="' + (s.groups.length === n) + '"' + (L ? ' disabled' : '') + '>' + n + '개</button>'; }).join('');
    return lockNote(lock) + '<div class="f"><span>조 수</span><div class="ta-seg" role="group">' + cnt + '</div></div>' + s.groups.map(function (g, i) {
      var a = 'data-g="' + esc(g.id) + '"';
      return '<div class="ta-g" style="--gc: ' + TN().groupColor(s, g.id) + '">' +
        '<label class="f">' + (i + 1) + '번째 조 이름<input type="text" id="ta-gname-' + esc(g.id) + '" value="' + esc(g.name) + '" maxlength="20" placeholder="예) ' + esc(DEF_NAMES[i] || '랍스터') + '" autocomplete="off"></label>' +
        '<div class="f"><span>방식</span>' + seg(FORMATS, g.format, a + ' data-k="format"', L) + '</div>' +
        '<div class="ta-2"><div class="f"><span>목표 점수</span>' + seg([[21, '21점'], [25, '25점']], g.target, a + ' data-k="target"', L) + '</div>' +
        '<div class="f"><span>기본 코트</span>' + seg(A.t.courts.map(function (c) { return [c, c + '코트']; }), g.court, a + ' data-k="court"') + '</div></div>' +
        (A.t.courts.length > 1 && g.format !== 'special' ? '<div class="f"><span>같이 쓰는 코트 <small class="muted">(경기가 많으면 코트를 더 켜요. 대진을 다시 만들면 코트마다 나눠요)</small></span><div class="ta-seg" role="group">' +
          A.t.courts.map(function (c) { var cs = TN().gCourts(g), main = c === +g.court; return '<button type="button" data-act="t-a-g" ' + a + ' data-k="court2" data-v="' + c + '" aria-pressed="' + (cs.indexOf(c) >= 0) + '"' + (main ? ' disabled title="기본 코트"' : '') + '>' + c + '코트</button>'; }).join('') + '</div></div>' : '') +
        (isPoF(g.format) ? '<div class="ta-2"><div class="f"><span>플레이오프 목표</span>' + seg([[21, '21점'], [15, '15점']], g.poTarget || 21, a + ' data-k="poTarget"') + '</div>' +
          '<label class="f">핸디(위 순위 팀 시작 점수)<input type="number" id="ta-hcap-' + esc(g.id) + '" value="' + (g.handicap == null ? 0 : g.handicap) + '" min="0" max="10" inputmode="numeric"></label></div>' : '') +
        (g.format !== 'special' ? '<div class="f ta-kh"><span>팀 종류 핸디 <small class="muted">(받는 팀 시작 점수, 페어 단계에서 팀마다 남복·여복·혼복을 고르면 적용)</small></span><div class="ta-3">' +
          [['MW', '남복 vs 여복 → 여복'], ['MX', '남복 vs 혼복 → 혼복'], ['XW', '혼복 vs 여복 → 여복']].map(function (k) {
            return '<label class="f">' + k[1] + '<input type="number" id="ta-kh-' + esc(g.id) + '-' + k[0] + '" value="' + ((g.kindH || {})[k[0]] || 0) + '" min="0" max="15" inputmode="numeric"></label>';
          }).join('') + '</div></div>' : '') +
        '</div>';
    }).join('') + nextBtn(3, steps(A.t, A.done)[2].valid, '조 확정');
  }
  function vPairs(ctx, lock) {
    var esc = ctx.esc, s = A.t.setup, pm = pmOf(ctx);
    if (!s.groups.some(function (g) { return g.id === A.gsel; })) A.gsel = s.groups[0] ? s.groups[0].id : '1';
    var tabs = '<div class="ta-gtabs" role="tablist">' + s.groups.map(function (g, i) {
      return '<button role="tab" data-act="t-a-gsel" data-v="' + esc(g.id) + '" aria-selected="' + (g.id === A.gsel) + '" style="--gc: ' + TN().groupColor(s, g.id) + '"><b>' + esc(g.name || g.id + '조') + '</b><span class="num">' + teamsIn(s, g.id).length + '팀</span></button>';
    }).join('') + '</div>';
    var ts = teamsIn(s, A.gsel), free = freeEntrants(s);
    var list = ts.length ? '<ol class="ta-teams">' + ts.map(function (t) {
      var kinds = [['', '종류'], ['M', '남복'], ['W', '여복'], ['X', '혼복']];
      return '<li><span class="ta-tm">' + (t.e || []).map(function (x) { var e = entOf(s, x); return '<span class="ta-tp">' + face(ctx, e) + esc(entName(e, pm)) + '</span>'; }).join('<i class="ta-dot">·</i>') + '</span>' +
        '<span class="ta-topt"><select id="ta-tk-' + esc(t.id) + '" aria-label="팀 종류">' + kinds.map(function (k) { return '<option value="' + k[0] + '"' + ((t.kind || '') === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select>' +
        '<label class="ta-th">핸디<input type="number" id="ta-th-' + esc(t.id) + '" value="' + (t.hcap || 0) + '" min="-15" max="15" inputmode="numeric" title="+면 이 팀이 먼저 점수, -면 상대 팀이 먼저 점수"></label></span>' +
        (lock.length ? '' : '<button class="btn sm" data-act="t-a-unpair" data-v="' + esc(t.id) + '">풀기</button>') + '</li>';
    }).join('') + '</ol>' : '<p class="small muted ta-empty">아직 팀이 없어요.</p>';
    var chips = lock.length ? '' : free.length ? '<p class="small muted">아래에서 두 명을 차례로 누르면 <b>' + esc((s.groups[gIdx(s, A.gsel)] || {}).name || '') + '</b> 한 팀이 돼요. 짝 없는 사람 <b class="num">' + free.length + '</b>명</p>' +
      '<div class="ta-chips">' + free.map(function (e) {
        return '<button type="button" class="ta-chip" data-act="t-a-pair" data-v="' + esc(e.id) + '" aria-pressed="' + (A.pick === e.id) + '">' + face(ctx, e) + esc(entName(e, pm)) + (e.player_id ? '' : '<em class="ta-guest">게스트</em>') + '</button>';
      }).join('') + '</div>' : '<p class="small muted">모두 팀이 정해졌어요.</p>';
    var hint = '<p class="small muted">팀 핸디: <b>+9</b>면 그 팀이 9점 먼저, <b>-3</b>이면 상대 팀이 3점 먼저 시작해요(마이너스 시작 없음). 종류(남복·여복·혼복)는 조 단계의 종류 핸디에 쓰여요. 아직 안 한 경기에 바로 반영돼요.</p>';
    return lockNote(lock) + tabs + list + hint + chips + nextBtn(4, s.teams.length >= 2, '페어 확정');
  }
  function warnText(w, s, pm, esc) {
    var gn = function (gid) { var g = s.groups.filter(function (x) { return x.id === gid; })[0]; return esc(g ? g.name : gid + '조'); };
    var names = function (ids) { return ids.map(function (x) { return esc(entName(entOf(s, x), pm)); }).join(', '); };
    if (w.kind === 'few_teams') return gn(w.gid) + ': 팀이 2개보다 적어요 — 경기가 안 생겨요.';
    if (w.kind === 'po_teams') return gn(w.gid) + ': 플레이오프에 팀이 ' + (w.need || 4) + '개 필요한데 ' + w.n + '개예요.';
    if (w.kind === 'special_odd') return gn(w.gid) + ': 스페셜은 두 팀씩 한 경기라 팀 수가 짝수여야 해요(지금 ' + w.n + '팀, 마지막 팀은 경기 없음).';
    if (w.kind === 'unpaired') return '짝이 없어요: ' + names(w.ids);
    if (w.kind === 'odd_entrants') return '참가자가 ' + w.n + '명(홀수)이에요.';
    if (w.kind === 'double') return '두 팀에 들어간 사람: ' + names(w.ids);
    return esc(w.kind);
  }
  function vBracket(ctx, lock) {
    var esc = ctx.esc, s = A.t.setup, pm = pmOf(ctx), ws = warnings(s), stale = matchesStale(s);
    var out = ws.length ? '<ul class="ta-warns">' + ws.map(function (w) { return '<li>' + warnText(w, s, pm, esc) + '</li>'; }).join('') + '</ul>' : '<p class="small ta-ok">경고 없음</p>';
    // 시드마다 리그 크기 안내 (5팀이면 라운드마다 한 팀 쉬는 게 정상)
    var infos = s.groups.map(function (g) { return { g: g, x: groupInfo(s, g.id) }; }).filter(function (o) { return o.x.matches; });
    if (infos.length) out += '<div class="ta-info"><span>총 <b class="num">' + infos.reduce(function (a, o) { return a + o.x.matches; }, 0) + '</b>경기 · 코트 <span class="num">' + A.t.courts.length + '</span>면</span><ul>' + infos.map(function (o) {
      return '<li style="--gc: ' + TN().groupColor(s, o.g.id) + '"><b>' + esc(o.g.name) + '</b> <span class="num">' + o.x.teams + '</span>팀 · <span class="num">' + o.x.matches + '</span>경기 · 팀당 <b class="num">' + o.x.perTeam + '</b>경기' +
        (o.x.rest ? '<span class="small muted"> · 라운드마다 한 팀 쉬어요</span>' : '') + '</li>';
    }).join('') + '</ul></div>';
    if (lock.length) out += '<p class="ta-lock">진행 중이거나 끝난 경기가 있어 대진을 다시 만들 수 없어요. (' + lock.length + '경기, 서버도 막아요)</p>';
    else if (s.matches.length && stale) out += '<p class="ta-lock">조·팀이 바뀌었어요. 대진을 다시 만들어 주세요.</p>';
    out += '<button class="btn primary ta-next" data-act="t-a-build"' + (lock.length ? ' disabled' : '') + '>' + (s.matches.length ? '대진 다시 만들기' : '대진 만들기') + '</button>';
    if (s.matches.length) out += s.groups.map(function (g, i) {
      var ms = s.matches.filter(function (m) { return m.group === g.id; }).sort(function (x, y) { return (x.no || 0) - (y.no || 0); });
      var tm = {}; s.teams.forEach(function (t) { tm[t.id] = t; });
      var open = A.showM[g.id];
      return '<div class="ta-mg" style="--gc: ' + TN().groupColor(s, g.id) + '"><button type="button" class="ta-mg-h" data-act="t-a-showm" data-v="' + esc(g.id) + '" aria-expanded="' + !!open + '"><b>' + esc(g.name) + '</b><span class="small muted"><span class="num">' + ms.length + '</span>경기 · ' + TN().gCourts(g).join('·') + '코트</span><span class="ta-more">' + (open ? '접기' : '보기') + '</span></button>' +
        (open ? '<ol class="ta-ms">' + ms.map(function (m) {
          return '<li><span class="ta-mno num">' + esc(poName(m)) + '</span><span>' + esc(teamName(tm[m.a], s, pm)) + ' <i class="ta-vs">vs</i> ' + esc(teamName(tm[m.b], s, pm)) +
            (m.start_a || m.start_b ? ' <small class="ta-st num">' + (m.start_a || 0) + ':' + (m.start_b || 0) + ' 시작</small>' : '') + '</span></li>';
        }).join('') + '</ol>' : '') + '</div>';
    }).join('');
    if (s.matches.length && A.t.status !== 'published' && A.t.status !== 'live') out += vOrder(ctx, s);   // 공개 뒤엔 아래 따로 펼친 칸에
    return out;
  }
  // 코트별 순서(12/14 김형준, 돼장 "스페셜을 리그 사이사이에"): 아직 안 한 경기를 위/아래로. 저장하면 태블릿·빔·진행 화면이 이 순서를 따름
  function vOrder(ctx, s) {
    var esc = ctx.esc, pm = pmOf(ctx), live = liveFor(), tm = {}, now = Date.now();
    var away = (typeof TApp !== 'undefined' && TApp.st && TApp.st.away) || {};
    s.teams.forEach(function (t) { tm[t.id] = t; });
    var courts = (A.t.courts || []).filter(function (c) { return TN().courtQueue(s, c).length; });
    if (!courts.length) return '';
    var stE = TN().entStatus(s, live, away, { now: now });
    var busyC = {}; Object.keys(live).forEach(function (id) { if (live[id].status === 'playing') busyC[live[id].court] = 1; });
    var free = (A.t.courts || []).filter(function (c) { return !busyC[c]; });
    // 사람 이름 + 옆에 상태(불가·늦음·레슨 빨강, 경기 중 주황)
    // 진행 중인 줄과, 같은 코트에서 지금 뛰는 사람(끝나면 바로 다음)은 표시 안 함. 다른 코트에서 뛰는 사람은 'N코트'
    var who = function (tid, c, quiet) {
      var t = tm[tid]; if (!t) return '?';
      if (t.name) return esc(t.name);
      return (t.e || []).map(function (eid) {
        var x = quiet ? null : stE[eid];
        if (x && x.kind === 'playing' && +x.court === +c) x = null;
        return '<span class="ta-p">' + esc(entName(entOf(s, eid), pm)) + (x ? '<b class="ta-x ' + x.kind + '">' + (x.kind === 'playing' ? x.court + '코트' : '불가') + '</b>' : '') + '</span>';
      }).join('·');
    };
    return '<div class="ta-ord"><p class="small"><b>코트별 순서</b> · 위에서부터 그 코트에서 하는 순서예요. ▲▼로 바꾸고 저장하면 태블릿·빔에 바로 반영돼요. 초록 줄은 지금 바로 할 수 있는 경기 — 빈 코트로 보내 바로 시작할 수 있어요.</p>' + courts.map(function (c) {
      var q = TN().courtQueue(s, c), main = (s.groups.filter(function (g) { return +g.court === +c; })[0] || {}).id;
      var playing = q.filter(function (m) { return live[m.id] && live[m.id].status !== 'done'; });
      var rest = q.filter(function (m) { return !live[m.id]; });
      var done = q.filter(function (m) { return live[m.id] && live[m.id].status === 'done'; });
      var row = function (m, kind, i) {
        var tag = m.group !== main ? esc(gName(s, m.group)) + (isPoM(m) ? ' ' + esc(poName(m)) : '') : isPoM(m) ? esc(poName(m)) : '';
        var ents = [m.a, m.b].map(function (tid) { return (tm[tid] || {}).e || []; }).reduce(function (x, y) { return x.concat(y); }, []);
        var ready = kind === 'rest' && !ents.some(function (eid) { return stE[eid]; });
        var btn = function (d, lab) { return '<button class="btn sm ta-ord-b" data-act="t-a-ord" data-c="' + c + '" data-m="' + esc(m.id) + '" data-v="' + d + '" aria-label="' + lab + '">' + (d < 0 ? '▲' : '▼') + '</button>'; };
        var send = ready && A.t.status === 'live' || ready && A.t.status === 'published' ? free.filter(function (fc) { return +fc !== +c || !busyC[c]; }).map(function (fc) {
          return '<button class="btn sm ta-send" data-act="t-l-start" data-m="' + esc(m.id) + '" data-c="' + fc + '">' + fc + '코트로 시작</button>';
        }).join('') : '';
        var L = live[m.id];
        return '<li class="ta-ord-li ' + kind + (ready ? ' ready' : '') + '" data-m="' + esc(m.id) + '"><span class="ta-mno num">' + (kind === 'rest' ? i + 1 : kind === 'playing' ? '▶' : '✓') + '</span>' +
          '<span class="ta-ord-t">' + (tag ? '<small class="ta-ord-tag">' + tag + '</small> ' : '') + who(m.a, c, kind !== 'rest') + ' <i class="ta-vs">vs</i> ' + who(m.b, c, kind !== 'rest') +
          (ready ? ' <small class="ta-ok-tag">바로 가능</small>' : '') + (send ? '<span class="ta-sends">' + send + '</span>' : '') + '</span>' +
          (kind === 'playing' ? '<span class="small ta-ord-st">진행 중 <span class="num">' + L.score_a + ':' + L.score_b + '</span></span>' :
            kind === 'done' ? '<span class="small muted num">' + L.score_a + ':' + L.score_b + '</span>' :
            '<span class="ta-ord-bs">' + btn(-1, '위로') + btn(1, '아래로') + '</span>') + '</li>';
      };
      return '<div class="ta-ord-c"><b>' + c + '코트 순서</b> <span class="small muted"><span class="num">' + rest.length + '</span>경기 남음 · 끝 <span class="num">' + done.length + '</span></span><ol class="ta-ms">' +
        playing.map(function (m) { return row(m, 'playing'); }).join('') + rest.map(function (m, i) { return row(m, 'rest', i); }).join('') + done.map(function (m) { return row(m, 'done'); }).join('') + '</ol></div>';
    }).join('') + '</div>';
  }
  function vPublish(ctx) {
    var t = A.t, s = t.setup, stale = matchesStale(s), ask = A.ask || '', st = t.status;
    var out = '<p class="small muted">' + ({ draft: '공개하면 회원 화면(대진·순위)에 보여요.', published: '회원에게 보이는 중이에요. 첫 경기를 코트에 넣으면 진행 중이 돼요.', live: '대회 진행 중이에요.', done: '끝난 대회예요. 기록으로 남아요.' }[st] || '') + '</p>';
    out += '<div class="row">';
    if (st === 'draft' || st === 'done') out += '<button class="btn primary" data-act="t-a-status" data-v="published"' + (stale || A.busy ? ' disabled' : '') + '>' + (A.dirty || !t.rev ? '저장하고 ' : '') + (st === 'done' ? '다시 공개' : '공개') + '</button>';
    if (st === 'published' || st === 'live') out += '<button class="btn" data-act="t-a-status" data-v="draft"' + (A.busy ? ' disabled' : '') + '>공개 취소</button><button class="btn" data-act="t-a-status" data-v="done"' + (A.busy ? ' disabled' : '') + '>대회 끝</button>';
    out += '</div>';
    if (stale && (st === 'draft' || st === 'done')) out += '<p class="small muted">대진을 만들어야 공개할 수 있어요.</p>';
    if (ask === 'status:draft') out += askLine('정말 공개를 취소할까요? 회원 화면에서 사라져요.', 't-a-status-ok', 'draft', '공개 취소', true);
    if (ask === 'status:done') out += askLine('대회를 끝낼까요? 경기 진행·심판 점수가 막혀요.', 't-a-status-ok', 'done', '대회 끝', true);
    return out;
  }
  // 7 순위 추첨·플레이오프 (공개 뒤): 리그가 끝나 동률(추첨)인 시드는 방식 상관없이 추첨 칸, league_po 시드가 있으면 진행·플레이오프 추가
  function vLots(ctx, need, tm) {
    var esc = ctx.esc, s = A.t.setup, pm = pmOf(ctx), gid = need.gid, order = A.lot[gid] || need.blocks;
    return '<div class="ta-lots"><p class="small">' + (need.decided ? '추첨으로 정한 순서예요. 바꾸려면 고치고 다시 정해요.' : '<b class="ta-warn-t">추첨이 필요해요.</b> 승·득실·다득점이 모두 같아요. 추첨 결과대로 위에서부터 순서를 맞춰 주세요.') + '</p>' +
      order.map(function (b) {
        return '<ol class="ta-lot">' + b.map(function (id, i) {
          return '<li><span class="num ta-lot-no">' + (i + 1) + '</span><span class="ta-lot-n">' + esc(teamName(tm[id], s, pm)) + '</span>' +
            '<button class="btn sm" data-act="t-a-lot" data-g="' + esc(gid) + '" data-v="' + esc(id) + '" data-d="-1" aria-label="위로"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
            '<button class="btn sm" data-act="t-a-lot" data-g="' + esc(gid) + '" data-v="' + esc(id) + '" data-d="1" aria-label="아래로"' + (i === b.length - 1 ? ' disabled' : '') + '>▼</button></li>';
        }).join('') + '</ol>';
      }).join('') + '<button class="btn sm primary" data-act="t-a-lot-ok" data-g="' + esc(gid) + '"' + (A.busy ? ' disabled' : '') + '>이 순서로 정하기 · 저장</button></div>';
  }
  // 이미 추가한 플레이오프 칸: 아직 안 한 칸은 팀·시작 점수를 고칠 수 있음(12/7 돼장 "플옵은 명단만 수정")
  function vSlots(ctx, s, live, tm, pm) {
    var esc = ctx.esc, ms = s.matches.filter(isPoM).sort(function (x, y) { return gIdx(s, x.group) - gIdx(s, y.group) || (x.no || 0) - (y.no || 0); });
    if (!ms.length) return '';
    return '<div class="ta-slots"><p class="small"><b>플레이오프 칸</b> · 아직 안 한 칸은 팀과 시작 점수를 바꿀 수 있어요.</p>' + ms.map(function (m) {
      var L = live[m.id], nm = function (tid) { return esc(teamName(tm[tid], s, pm)); };
      if (L) return '<div class="ta-slot done"><span class="ta-mno">' + esc(poName(m)) + '</span><span>' + nm(m.a) + ' <i class="ta-vs">vs</i> ' + nm(m.b) + '</span><span class="small muted">' + (L.status === 'done' ? L.score_a + ':' + L.score_b : '진행 중') + '</span></div>';
      var sel = function (side) {
        return '<select id="ta-slot-' + side + '-' + esc(m.id) + '" aria-label="' + esc(poName(m)) + ' ' + (side === 'a' ? '왼쪽' : '오른쪽') + ' 팀">' + teamsIn(s, m.group).map(function (t) {
          return '<option value="' + esc(t.id) + '"' + (t.id === m[side] ? ' selected' : '') + '>' + nm(t.id) + '</option>';
        }).join('') + '</select>';
      };
      var num = function (side) { return '<input type="number" id="ta-sst-' + side + '-' + esc(m.id) + '" value="' + (m['start_' + side] || 0) + '" min="0" max="20" inputmode="numeric" aria-label="' + esc(poName(m)) + ' ' + (side === 'a' ? '왼쪽' : '오른쪽') + ' 시작 점수">'; };
      return '<div class="ta-slot" style="--gc: ' + TN().groupColor(s, m.group) + '"><span class="ta-mno">' + esc(gName(s, m.group)) + ' ' + esc(poName(m)) + '</span>' +
        '<span class="ta-slot-r">' + sel('a') + num('a') + '<i class="ta-vs">vs</i>' + num('b') + sel('b') + '</span></div>';
    }).join('') + (A.slotErr ? '<p class="ta-warn-t small" role="alert">' + esc(A.slotErr) + '</p>' : '') +
      '<button class="btn sm" data-act="t-a-save"' + (A.busy ? ' disabled' : '') + '>고친 칸 저장</button></div>';
  }
  function gName(s, gid) { var g = s.groups.filter(function (x) { return x.id === gid; })[0]; return g ? g.name : gid; }
  function vRank(ctx) {
    var esc = ctx.esc, s = A.t.setup, pm = pmOf(ctx), live = liveFor(), st = A.t.status;
    if (st !== 'published' && st !== 'live' && st !== 'done') return '';
    var needs = lotNeeds(s, live), needOf = {};
    needs.forEach(function (n) { needOf[n.gid] = n; });
    var po = st !== 'done' ? s.groups.filter(function (g) { return isPoF(g.format); }) : [];
    if (!needs.length && !po.length) return '';
    var tm = {}; s.teams.forEach(function (t) { tm[t.id] = t; });
    var body = s.groups.filter(function (g) { return needOf[g.id] || po.indexOf(g) >= 0; }).map(function (g) {
      var lg = s.matches.filter(function (m) { return m.group === g.id && !isPoM(m); });
      var dn = lg.filter(function (m) { return live[m.id] && live[m.id].status === 'done'; }).length;
      return '<div class="ta-po" style="--gc: ' + TN().groupColor(s, g.id) + '"><b>' + esc(g.name) + '</b> <span class="small muted">리그 <span class="num">' + dn + '/' + lg.length + '</span> 끝</span>' +
        (needOf[g.id] ? vLots(ctx, needOf[g.id], tm) : '') + '</div>';
    }).join('');
    if (po.length) {
      var news = poNew(s, live);
      body += news.length ? '<ul class="ta-ms">' + news.map(function (m) {
        return '<li><span class="ta-mno">' + esc(poName(m)) + '</span><span>' + esc(teamName(tm[m.a], s, pm)) + ' <i class="ta-vs">vs</i> ' + esc(teamName(tm[m.b], s, pm)) + (m.start_a ? ' <em class="small muted">(' + m.start_a + ':0 시작)</em>' : '') + '</span></li>';
      }).join('') + '</ul><button class="btn primary ta-next" data-act="t-a-po"' + (A.busy ? ' disabled' : '') + '>플레이오프 경기 추가 (' + news.length + '경기) · 저장</button>'
        : '<p class="small muted">리그가 끝나면 플레이오프 첫 경기, 앞 경기가 끝나면 다음 경기를 여기서 추가해요.</p>';
      body += vSlots(ctx, s, live, tm, pm);
    }
    return '<section class="card ta-step" data-step="7"><div class="ta-step-h"><span class="ta-no">7</span><span class="ta-step-t"><b>' + (po.length ? '순위 추첨·플레이오프' : '순위 추첨') + '</b></span></div><div class="ta-body">' + body + '</div></section>';
  }
  function render(ctx, st) {
    if (typeof TApp === 'undefined' || !TApp.isAdmin()) return '<section class="card empty"><b>돼장만 볼 수 있어요.</b></section>';
    ensure(ctx);
    if (!A.t) return '<div class="ta">' + vStart(ctx) + '</div>';
    var S = steps(A.t, A.done), lock = inPlay(A.t.setup, liveFor());
    return '<div class="ta">' + vBar(ctx) +
      step(ctx, S[0], 1, '대회 정보', vInfo(ctx)) +
      step(ctx, S[1], 2, '참가 명단', vRoster(ctx, lock)) +
      step(ctx, S[2], 3, '조', vGroups(ctx, lock)) +
      step(ctx, S[3], 4, '페어 묶기', vPairs(ctx, lock)) +
      step(ctx, S[4], 5, '대진 만들기', vBracket(ctx, lock)) +
      step(ctx, S[5], 6, '저장·공개', vPublish(ctx)) +
      vRank(ctx) +
      (A.t.setup.matches.length && (A.t.status === 'published' || A.t.status === 'live') ? '<section class="card ta-step" data-step="8"><div class="ta-step-h"><span class="ta-no">↕</span><span class="ta-step-t"><b>코트별 순서 바꾸기</b></span></div><div class="ta-body">' + vOrder(ctx, A.t.setup) +
        (A.dirty ? '<button class="btn primary" data-act="t-a-save"' + (A.busy ? ' disabled' : '') + '>순서 저장</button>' : '') + '</div></section>' : '') + '</div>';
  }

  // ================= 서버 =================
  function fail(ctx, e) {
    A.busy = false;
    if (e && e.code === 'unauthorized') ctx.adminExpired();
    if (e && e.code === 'conflict') A.conflict = true;
    ctx.toast(TApp.errText(e));
    ctx.render();
  }
  function save(ctx, quiet) {
    if (A.busy || !A.t) return Promise.resolve(false);
    var t = A.t;
    A.busy = true; ctx.render();
    return ctx.remote().tSave(ctx.token(), t, t.rev || 0).then(function (rev) {
      A.busy = false; t.rev = +rev || (t.rev || 0) + 1; A.dirty = false; A.conflict = false; persist(ctx);
      if (!quiet) ctx.toast('저장했어요.');
      ctx.render();
      return true;
    }, function (e) { fail(ctx, e); return false; });
  }
  function setStatus(ctx, s) {
    var t = A.t;
    var p = A.dirty || !t.rev ? save(ctx, true) : Promise.resolve(true);
    return p.then(function (ok) {
      if (!ok) return;
      A.busy = true; ctx.render();
      return ctx.remote().tStatus(ctx.token(), t.id, s).then(function () {
        A.busy = false; A.ask = null; t.status = s; persist(ctx);
        ctx.toast({ published: '공개했어요.', draft: '공개를 취소했어요.', done: '대회를 끝냈어요.' }[s] || '바꿨어요.');
        if (s !== 'draft') TApp.st.tid = t.id;
        return TApp.load();
      }, function (e) { fail(ctx, e); });
    });
  }

  // ================= 동작 =================
  function lockNow() { return A.t ? inPlay(A.t.setup, liveFor()) : []; }
  function blocked(ctx) { if (lockNow().length) { ctx.toast(TApp.ERR.match_in_play); return true; } return false; }
  function openTour(ctx, id) {
    var t = (TApp.st.list || []).filter(function (x) { return x.id === id; })[0];
    if (!t) { ctx.toast('그 대회를 찾지 못했어요.'); return; }
    A.t = clone({ id: t.id, name: t.name, date: t.date, venue: t.venue, courts: t.courts || [1, 2, 3], status: t.status, rev: t.rev, setup: t.setup });
    ['groups', 'entrants', 'teams', 'matches'].forEach(function (k) { if (!Array.isArray(A.t.setup[k])) A.t.setup[k] = []; });
    A.done = { 1: true, 2: true, 3: true, 4: true }; A.dirty = false; A.open = {}; A.report = null; A.pick = null; A.ask = null; A.conflict = false; A.lot = {};
    TApp.st.tid = t.id;
    persist(ctx);
  }
  function newOne(ctx) {
    A.t = newTour(); A.done = {}; A.dirty = true; A.open = {}; A.report = null; A.roster = ''; A.pick = null; A.ask = null; A.conflict = false; A.lot = {}; A.gsel = '1';
    persist(ctx);
  }
  function reg() {
    TApp.view('admin', render);
    var on = function (name, fn) {
      TApp.act(name, function (el, ev, ctx, st) {
        if (!TApp.isAdmin()) return;
        ensure(ctx);
        TApp.st.view = 'admin';   // 대회가 없을 때 기본으로 열린 관리 화면 → 공개 뒤에도 홈으로 튀지 않게
        var v = el.getAttribute('data-v');
        if (fn(el, v, ctx, st) !== false) ctx.render();
      });
    };
    on('t-a-new', function (el, v, ctx) { if (A.t && A.dirty) A.ask = 'new'; else newOne(ctx); });
    on('t-a-new-ok', function (el, v, ctx) { newOne(ctx); });
    on('t-a-open', function (el, v, ctx) { if (A.t && A.dirty && A.t.id !== v) A.ask = 'open:' + v; else openTour(ctx, v); });
    on('t-a-open-ok', function (el, v, ctx) { openTour(ctx, v); });
    on('t-a-close', function (el, v, ctx) { if (A.dirty) A.ask = 'close'; else { A.t = null; persist(ctx); } });
    on('t-a-close-ok', function (el, v, ctx) { A.t = null; A.ask = null; A.dirty = false; persist(ctx); });
    on('t-a-ask-no', function () { A.ask = null; });
    on('t-a-ok', function (el, v, ctx) { A.done[v] = true; A.open[v] = false; persist(ctx); });
    on('t-a-edit', function (el, v) { A.open[v] = !A.open[v]; });
    on('t-a-court', function (el, v, ctx) {
      var n = +v, cs = A.t.courts.slice(), i = cs.indexOf(n);
      if (i >= 0) { if (cs.length === 1) { ctx.toast('코트는 하나 이상이어야 해요.'); return; } cs.splice(i, 1); } else cs.push(n);
      A.t.courts = cs.sort(function (a, b) { return a - b; });
      A.t.setup.groups.forEach(function (g) {
        if (g.courts) { g.courts = g.courts.filter(function (c) { return A.t.courts.indexOf(c) >= 0; }); if (g.courts.length < 2) delete g.courts; }
        if (A.t.courts.indexOf(g.court) < 0) g.court = g.courts ? g.courts[0] : A.t.courts[0];
      });
      changed(ctx);
    });
    on('t-a-roster', function (el, v, ctx) {
      if (blocked(ctx)) return;
      var players = Object.keys(pmOf(ctx)).map(function (k) { return pmOf(ctx)[k]; });
      var parsed = TN().parseRoster(cleanRoster(A.roster), players);
      if (!parsed.entrants.length) { ctx.toast('이름을 찾지 못했어요. 한 줄에 한 명씩 붙여넣어 주세요.'); return; }
      var r = mergeEntrants(A.t.setup.entrants, parsed.entrants);
      var s = clone(A.t.setup); s.entrants = r.entrants;
      A.t.setup = pruneTeams(s);
      A.report = rosterReport(parsed); A.report.removed = r.removed.length;
      A.pick = null;
      changed(ctx);
    });
    on('t-a-ent-del', function (el, v, ctx) {
      if (blocked(ctx)) return;
      var s = clone(A.t.setup); s.entrants = s.entrants.filter(function (e) { return e.id !== v; });
      A.t.setup = pruneTeams(s); if (A.pick === v) A.pick = null;
      changed(ctx);
    });
    on('t-a-arrive', function () { A.arrive = !A.arrive; });
    on('t-a-gcount', function (el, v, ctx) { if (blocked(ctx)) return; A.t.setup = setGroupCount(A.t.setup, +v, A.t.courts); changed(ctx); });
    on('t-a-g', function (el, v, ctx) {
      var k = el.getAttribute('data-k');
      if ((k === 'format' || k === 'target') && blocked(ctx)) return;
      A.t.setup = setGroup(A.t.setup, el.getAttribute('data-g'), k, v); changed(ctx);
    });
    on('t-a-gsel', function (el, v) { A.gsel = v; A.pick = null; });
    on('t-a-pair', function (el, v, ctx) {
      if (blocked(ctx)) return;
      var r = pairTap(A.t.setup, A.gsel, A.pick, v);
      if (r.err) ctx.toast(r.err === 'taken' ? '이미 다른 팀에 있는 사람이에요.' : '명단에 없는 사람이에요.');
      var made = r.setup !== A.t.setup;
      A.t.setup = r.setup; A.pick = r.pick;
      if (made) changed(ctx);
    });
    on('t-a-unpair', function (el, v, ctx) { if (blocked(ctx)) return; A.t.setup = unpair(A.t.setup, v); changed(ctx); });
    on('t-a-build', function (el, v, ctx) {
      var r = buildBracket(A.t.setup, liveFor());
      if (!r.ok) { ctx.toast(r.reason === 'in_play' ? TApp.ERR.match_in_play : '팀이 2개 이상인 조가 없어요.'); return; }
      A.t.setup = r.setup; A.showM = {}; delete A.t.setup.order;   // 대진을 다시 만들면 손으로 바꾼 순서는 지움
      changed(ctx);
      ctx.toast('대진을 만들었어요. 저장해야 서버에 올라가요.');
    });
    on('t-a-showm', function (el, v) { A.showM[v] = !A.showM[v]; });
    on('t-a-ord', function (el, v, ctx) {
      var c = el.getAttribute('data-c'), r = TN().moveInQueue(A.t.setup, liveFor(), c, el.getAttribute('data-m'), +v);
      if (r.err) { ctx.toast({ top: '진행 중이거나 끝난 경기 위로는 못 옮겨요.', bottom: '맨 아래예요.', in_play: '이미 시작한 경기예요.', not_here: '그 코트 경기가 아니에요.' }[r.err] || r.err); return; }
      A.t.setup.order = Object.assign({}, A.t.setup.order || {}); A.t.setup.order[c] = r.order;
      changed(ctx);
    });
    on('t-a-save', function (el, v, ctx) { save(ctx); return false; });
    on('t-a-status', function (el, v, ctx) {
      if (v === 'published') {
        if (matchesStale(A.t.setup)) { ctx.toast('대진을 먼저 만들어 주세요.'); return; }
        setStatus(ctx, v); return false;
      }
      A.ask = 'status:' + v;
    });
    on('t-a-status-ok', function (el, v, ctx) { setStatus(ctx, v); return false; });
    on('t-a-reopen', function (el, v, ctx) {
      var id = A.t.id;
      TApp.load().then(function () {
        var hit = (TApp.st.list || []).some(function (x) { return x.id === id; });
        if (hit) { openTour(ctx, id); ctx.toast('서버 판을 다시 불러왔어요.'); }
        else { A.t.id = id + '-' + String(Date.now()).slice(-4); A.t.rev = 0; A.conflict = false; changed(ctx); ctx.toast('공개 전 대회라 서버 판을 못 읽어요. 이 기기 판을 새 주소로 저장할게요.'); }
        ctx.render();
      });
      return false;
    });
    on('t-a-po', function (el, v, ctx) {
      var news = poNew(A.t.setup, liveFor());
      if (!news.length) { ctx.toast('아직 추가할 플레이오프 경기가 없어요.'); return; }
      A.t.setup = clone(A.t.setup); A.t.setup.matches = A.t.setup.matches.concat(news);
      changed(ctx); save(ctx); return false;
    });
    on('t-a-lot', function (el, v, ctx) {
      var gid = el.getAttribute('data-g'), d = +el.getAttribute('data-d');
      if (!A.lot[gid]) A.lot[gid] = lotBlocks(TN().standings(A.t.setup, liveFor(), gid, lotsOpt(A.t.setup, gid)));
      A.lot[gid] = A.lot[gid].map(function (b) { return b.indexOf(v) >= 0 ? moveLot(b, v, d) : b; });
    });
    on('t-a-lot-ok', function (el, v, ctx) {
      var gid = el.getAttribute('data-g');
      var order = A.lot[gid] || lotBlocks(TN().standings(A.t.setup, liveFor(), gid, lotsOpt(A.t.setup, gid)));
      var s = clone(A.t.setup);
      s.groups.forEach(function (g) { if (g.id === gid) g.lots = [].concat.apply([], order); });
      A.t.setup = s; delete A.lot[gid];
      changed(ctx); save(ctx); return false;
    });
    // 입력칸: 상태에만 담음(render X — 포커스 유지)
    TApp.input(function (ev, ctx) {
      var el = ev.target, id = (el && el.id) || '';
      if (id.indexOf('ta-') !== 0 || !TApp.isAdmin()) return;
      ensure(ctx);
      var v = el.value;
      if (id === 'ta-roster') { A.roster = v; return; }
      if (!A.t) return;
      if (id === 'ta-name') A.t.name = v;
      else if (id === 'ta-venue') A.t.venue = v;
      else if (id === 'ta-date') { A.t.date = v; if (!A.t.rev) A.t.id = tourId(v); }
      else if (id.indexOf('ta-gname-') === 0) A.t.setup = setGroup(A.t.setup, id.slice(9), 'name', v);
      else if (id.indexOf('ta-hcap-') === 0) A.t.setup = setGroup(A.t.setup, id.slice(8), 'handicap', v);
      else if (id.indexOf('ta-kh-') === 0) { var kk = id.slice(6), cut = kk.lastIndexOf('-'); A.t.setup = setGroup(A.t.setup, kk.slice(0, cut), 'kh_' + kk.slice(cut + 1), v, liveFor()); }
      else if (id.indexOf('ta-tk-') === 0) { A.t.setup = setTeamOpt(A.t.setup, liveFor(), id.slice(6), 'kind', v); changed(ctx); ctx.render(); return; }
      else if (id.indexOf('ta-th-') === 0) { if (v === '' || v === '-' || v === '+') return; A.t.setup = setTeamOpt(A.t.setup, liveFor(), id.slice(6), 'hcap', v); }
      else if (id.indexOf('ta-slot-') === 0 || id.indexOf('ta-sst-') === 0) {
        var sst = id.indexOf('ta-sst-') === 0, rest = id.slice(sst ? 7 : 8), side = rest.charAt(0), mid = rest.slice(2), patch = {};
        patch[sst ? 'start_' + side : side] = sst ? parseInt(v, 10) : v;
        if (sst && isNaN(patch['start_' + side])) return;
        var r = setPoSlot(A.t.setup, liveFor(), mid, patch);
        A.slotErr = r.err ? ({ in_play: '이미 시작한 경기예요.', same_team: '같은 팀이 양쪽에 있어요.', bad_start: '시작 점수가 이상해요.', bad_team: '그 조 팀이 아니에요.' }[r.err] || r.err) : '';
        if (r.err) { ctx.render(); return; }
        A.t.setup = r.setup;
        if (!sst) { changed(ctx); ctx.render(); return; }
      }
      else if (id.indexOf('ta-arr-') === 0) {
        var n = parseArrive(v);
        if (n === undefined) return;
        A.t.setup = clone(A.t.setup);
        A.t.setup.entrants.forEach(function (e) { if (e.id === id.slice(7)) e.arrive = n; });
      } else return;
      changed(ctx);
    });
  }
  if (typeof TApp !== 'undefined') reg();

  return {
    tourId: tourId, newTour: newTour, defaultGroup: defaultGroup, cleanRoster: cleanRoster, mergeEntrants: mergeEntrants, rosterReport: rosterReport,
    pruneTeams: pruneTeams, setGroupCount: setGroupCount, setGroup: setGroup, nextTeamId: nextTeamId, pairTap: pairTap, unpair: unpair, freeEntrants: freeEntrants,
    parseArrive: parseArrive, fmtArrive: fmtArrive, inPlay: inPlay, warnings: warnings, groupInfo: groupInfo, lotNeeds: lotNeeds, matchesStale: matchesStale, buildBracket: buildBracket,
    steps: steps, summary: summary, entName: entName, teamName: teamName, lotBlocks: lotBlocks, moveLot: moveLot, lotsOpt: lotsOpt, poNew: poNew, setPoSlot: setPoSlot, setTeamOpt: setTeamOpt, readDraft: readDraft,
    render: render, _reset: reset, _A: function () { return A; },
  };
})();
if (typeof module !== 'undefined') module.exports = TAdmin;
