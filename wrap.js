// 라뚱 2026 결산 (2026-12-22 김형준 "연말정산 느낌으로 각 회원 2026년을 돌아보는 기록 — 밴드 기록 등 이용")
// 계산만 하는 함수들. 데이터(밴드 참가신청서·행사·대회·찬조)는 DB year_wrap에 있고 저장소에는 없음(실명)
// data = { year, asOf, days: [{ d, t, run(1=정기 운동), n(외부 참석 포함 인원), p: [pid] }], events: [{ d, kind: club|tour|cup|treat|badge, ... }] }
var Wrap = (function () {
  'use strict';
  var L = typeof Logic !== 'undefined' ? Logic : (typeof require === 'function' ? require('./logic.js') : null);

  function uniq(a) { var s = {}, o = []; (a || []).forEach(function (x) { if (x && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function runDays(data) { return ((data && data.days) || []).filter(function (x) { return x.run; }); }
  // 12/23 내 정보 달력·출석왕: 앱 신청(signups_list 모양) 대신, 결산 기준일까지는 밴드 신청으로 만든 줄을 씀. 그 뒤 날짜는 앱 신청 그대로
  function monthRows(data, ym, rows) {
    if (!rows || !data || !data.asOf || String(data.year) !== ym.slice(0, 4)) return rows;
    var by = {}; runDays(data).forEach(function (x) { if (x.d.slice(0, 7) === ym) by[x.d] = (by[x.d] || []).concat(x.p); });
    return Object.keys(by).sort().map(function (d) { return { day: d, entries: uniq(by[d]).map(function (p) { return { player_id: p, status: 'in' }; }) }; })
      .concat(rows.filter(function (r) { return r.day > data.asOf; }));
  }
  function dowOf(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function weekNo(d) { return Math.floor((Date.parse(d + 'T00:00:00Z') / 86400000 + 3) / 7); }   // 월요일 시작 주 번호
  function counts(data) {   // pid → 운동일 수
    var c = {};
    runDays(data).forEach(function (x) { uniq(x.p).forEach(function (p) { c[p] = (c[p] || 0) + 1; }); });
    return c;
  }
  function ranked(obj) {   // {pid: n} → [{p, n, rank}] 많은 순, 같으면 pid 순, 같은 수는 같은 순위
    var list = Object.keys(obj).map(function (p) { return { p: p, n: obj[p] }; }).filter(function (x) { return x.n > 0; });
    list.sort(function (a, b) { return b.n - a.n || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0); });
    list.forEach(function (x, i) { x.rank = i > 0 && list[i - 1].n === x.n ? list[i - 1].rank : i + 1; });
    return list;
  }

  function attendance(data, pid) {
    var all = runDays(data), mine = all.filter(function (x) { return uniq(x.p).indexOf(pid) >= 0; });
    var seen = {}, dates = [];
    mine.forEach(function (x) { if (!seen[x.d]) { seen[x.d] = 1; dates.push(x.d); } });
    dates.sort();
    var months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], dow = [0, 0, 0, 0, 0, 0, 0];
    dates.forEach(function (d) { months[+d.slice(5, 7) - 1]++; dow[dowOf(d)]++; });
    var topDow = null; dow.forEach(function (n, i) { if (n && (topDow === null || n > dow[topDow])) topDow = i; });
    var wk = uniq(dates.map(function (d) { return String(weekNo(d)); })).map(Number).sort(function (a, b) { return a - b; });
    var streak = 0, run = 0; wk.forEach(function (w, i) { run = i > 0 && w === wk[i - 1] + 1 ? run + 1 : 1; if (run > streak) streak = run; });
    var rk = ranked(counts(data)), me = rk.filter(function (x) { return x.p === pid; })[0];
    return { days: dates.length, of: all.length, months: months, dow: dow, topDow: topDow, topDows: topDow === null ? [] : [1, 2, 3, 4, 5, 6, 0].filter(function (i) { return dow[i] === dow[topDow]; }), first: dates[0] || null, last: dates[dates.length - 1] || null,
      streak: streak, rank: me ? me.rank : null, people: rk.length };
  }

  function mates(data, pid, n) {
    var c = {};
    runDays(data).forEach(function (x) {
      var ps = uniq(x.p); if (ps.indexOf(pid) < 0) return;
      ps.forEach(function (p) { if (p !== pid) c[p] = (c[p] || 0) + 1; });
    });
    return ranked(c).slice(0, n || 3).map(function (x) { return { p: x.p, n: x.n }; });
  }

  function evs(data, kind) { return ((data && data.events) || []).filter(function (e) { return e.kind === kind; }); }
  function club(data) {
    var all = runDays(data), signups = 0, busiest = null;
    all.forEach(function (x) { signups += uniq(x.p).length; if (!busiest || x.n > busiest.n) busiest = { d: x.d, t: x.t, n: x.n }; });
    var medals = 0; evs(data, 'tour').forEach(function (e) { (e.entries || []).forEach(function (en) { if (en.res) medals++; }); });
    return { runDays: all.length, signups: signups, busiest: busiest, top: ranked(counts(data)).map(function (x) { return { p: x.p, n: x.n }; }),
      tours: evs(data, 'tour').length, medals: medals, people: ranked(counts(data)).length };
  }

  function others(list, pid) { return (list || []).filter(function (p) { return p !== pid; }); }
  function mine(data, pid) {
    var has = function (e) { return (e.p || []).indexOf(pid) >= 0; };
    var out = { club: [], wins: [], tours: [], cups: [], treats: [], badges: [], medals: { 1: 0, 2: 0, 3: 0 }, tourMedals: { 1: 0, 2: 0, 3: 0 } };
    ((data && data.events) || []).forEach(function (e) {
      if (e.kind === 'club' && has(e)) { out.club.push({ d: e.d, title: e.title }); if ((e.win || []).indexOf(pid) >= 0) out.wins.push({ d: e.d, title: e.title, note: e.note || '' }); }
      if (e.kind === 'club' && !has(e) && (e.win || []).indexOf(pid) >= 0) out.wins.push({ d: e.d, title: e.title, note: e.note || '' });
      if (e.kind === 'tour') (e.entries || []).forEach(function (en) {
        if ((en.p || []).indexOf(pid) < 0) return;
        out.tours.push({ d: e.d, title: e.title, div: en.div, mates: others(en.p, pid), x: en.x || [], res: en.res || null });
        if (en.res >= 1 && en.res <= 3) { out.medals[en.res]++; out.tourMedals[en.res]++; }
      });
      if (e.kind === 'cup') {
        var inTeam = false;
        (e.teams || []).forEach(function (t) {
          if ((t.p || []).indexOf(pid) < 0) return;
          inTeam = true;
          out.cups.push({ d: e.d, title: e.title, g: t.g, mates: others(t.p, pid), x: t.x || [], place: t.place || null });
          if (t.place >= 1 && t.place <= 3) out.medals[t.place]++;
        });
        if (!inTeam && has(e)) out.cups.push({ d: e.d, title: e.title, g: '', mates: [], x: [], place: null });   // 참가 명단에만(입상 팀 아님)
      }
      if (e.kind === 'treat' && has(e)) out.treats.push({ d: e.d, what: e.what || '' });
      if (e.kind === 'badge' && has(e)) out.badges.push({ d: e.d, title: e.title });
    });
    return out;
  }

  function treatRank(data) {
    var c = {}; evs(data, 'treat').forEach(function (e) { uniq(e.p).forEach(function (p) { c[p] = (c[p] || 0) + 1; }); });
    return ranked(c);
  }

  // 다승왕전(앱 기록): logic.standings와 같은 기준 — 공식 경기만, 결과 난 경기만
  function dsw(state, pid) {
    var r = { games: 0, wins: 0, losses: 0, weeks: 0, rank: null, group: null, partner: null, rival: null, bestWeek: null };
    if (!state || !state.weeks) return r;
    var part = {}, opp = {}, byWeek = {};
    state.weeks.forEach(function (w) {
      (w.matches || []).forEach(function (m) {
        if (!m.win) return;
        var side = m.a.indexOf(pid) >= 0 ? 'a' : m.b.indexOf(pid) >= 0 ? 'b' : null;
        if (!side || !L.isOfficial(m, pid)) return;
        var won = m.win === side, other = side === 'a' ? 'b' : 'a';
        r.games++; if (won) r.wins++; else r.losses++;
        var wk = byWeek[w.date] || (byWeek[w.date] = { date: w.date, w: 0, l: 0 }); if (won) wk.w++; else wk.l++;
        m[side].forEach(function (p) { if (p && p !== pid) { var x = part[p] || (part[p] = { p: p, w: 0, g: 0 }); x.g++; if (won) x.w++; } });
        m[other].forEach(function (p) { if (p) { var x = opp[p] || (opp[p] = { p: p, w: 0, l: 0, g: 0 }); x.g++; if (won) x.w++; else x.l++; } });
      });
    });
    var pick = function (o, f) { var best = null; Object.keys(o).sort().forEach(function (k) { if (!best || f(o[k], best) > 0) best = o[k]; }); return best; };
    r.partner = pick(part, function (x, b) { return x.w - b.w || x.g - b.g; });
    r.rival = pick(opp, function (x, b) { return x.g - b.g || x.l - b.l; });
    r.bestWeek = pick(byWeek, function (x, b) { return (x.w - x.l) - (b.w - b.l) || x.w - b.w; });
    r.weeks = Object.keys(byWeek).length;
    if (r.games) {
      var st = L.standings(state), pm = {}; state.players.forEach(function (p) { pm[p.id] = p; });
      var g = pm[pid] ? pm[pid].group : null, row = g && st[g] ? st[g].filter(function (x) { return x.id === pid; })[0] : null;
      r.group = g; r.rank = row ? row.rank : null; r.of = g && st[g] ? st[g].filter(function (x) { return x.wins + x.losses > 0; }).length : null;
    }
    return r;
  }
  function preds(state, predictions, pid) { return L.predictionRecord(state, predictions, pid); }

  // 화면에 넘길 카드 목록 (기록 있는 것만). ctx = { data, state, preds, pid, appCup }
  function cards(ctx) {
    var pid = ctx.pid, data = ctx.data, out = [{ id: 'intro', year: (data && data.year) || 2026 }];
    var at = attendance(data, pid);
    if (at.days) {
      out.push({ id: 'attend', big: at.days, of: at.of, rank: at.rank, people: at.people, months: at.months, dow: at.dow, topDow: at.topDow, topDows: at.topDows, streak: at.streak, first: at.first, asOf: data.asOf });
      var ms = mates(data, pid, 3); if (ms.length) out.push({ id: 'mates', list: ms });
    }
    var d = dsw(ctx.state, pid);
    if (d.games) { var pr = preds(ctx.state, ctx.preds || [], pid); out.push({ id: 'dsw', w: d.wins, l: d.losses, games: d.games, weeks: d.weeks, rank: d.rank, of: d.of, group: d.group, partner: d.partner, rival: d.rival, bestWeek: d.bestWeek, pred: pr }); }
    var me = mine(data, pid), cups = me.cups.slice();
    if (ctx.appCup) cups.push(ctx.appCup);
    if (cups.length) out.push({ id: 'cup', list: cups });
    if (me.tours.length) out.push({ id: 'tour', list: me.tours, medals: me.tourMedals });
    if (me.club.length || me.wins.length || me.badges.length) out.push({ id: 'club', list: me.club, wins: me.wins, badges: me.badges });
    if (me.treats.length) { var tr = treatRank(data).filter(function (x) { return x.p === pid; })[0]; out.push({ id: 'treat', list: me.treats, rank: tr ? tr.rank : null }); }
    out.push({ id: 'club-total', club: club(data), treatTop: treatRank(data).slice(0, 3) });
    out.push({ id: 'outro' });
    return out;
  }

  // 앱에서 연 대회(12/18 아듀 뚱뚱배): 내 팀 순위·전적. deps = { myReview, place, groupName } (tourney.js·tourney_view.js를 앱이 넘김)
  function appCup(t, live, pid, deps) {
    if (!t || !t.setup) return null;
    var s = t.setup, ents = s.entrants || [];
    var mineE = ents.filter(function (e) { return e.player_id === pid; }).map(function (e) { return e.id; });
    var team = (s.teams || []).filter(function (x) { return (x.e || []).some(function (id) { return mineE.indexOf(id) >= 0; }); })[0];
    if (!team) return null;
    var r = deps.myReview(s, live || {}, team.id) || {}, mates = [], x = [];
    (team.e || []).forEach(function (id) {
      if (mineE.indexOf(id) >= 0) return;
      var e = ents.filter(function (q) { return q.id === id; })[0]; if (!e) return;
      if (e.player_id) mates.push(e.player_id); else if (e.name) x.push(e.name);
    });
    return { d: t.date, title: t.name, g: deps.groupName(team.group), place: deps.place(s, live || {}, team.id), w: r.w || 0, l: r.l || 0, of: r.of || null, mates: mates, x: x };
  }

  // 저장 이미지·마지막 장의 '주문서': 요일별 민턴(합계 = 운동 일수) + 나머지 품목(기록 있는 것만)
  var DAY = ['일', '월', '화', '수', '목', '금', '토'];
  function sheet(cs) {
    var get = function (id) { return cs.filter(function (c) { return c.id === id; })[0]; };
    var at = get('attend'), dw = get('dsw'), cu = get('cup'), to = get('tour'), cl = get('club'), tr = get('treat'), out = { days: [], total: at ? at.big : 0, extra: [] };
    if (at) [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      if (at.dow[d] || (d >= 1 && d <= 5)) out.days.push({ name: DAY[d] + '요 민턴', n: at.dow[d], note: at.topDows.indexOf(d) >= 0 ? '제일 많이 시킴' : '' });
    });
    if (dw) out.extra.push({ name: '다승왕전', n: dw.games, note: dw.w + '승 ' + dw.l + '패' });
    if (cu) { var best = cu.list.map(function (x) { return x.place; }).filter(Boolean).sort(function (a, b) { return a - b; })[0]; out.extra.push({ name: '뚱뚱배', n: cu.list.length, note: best ? '최고 ' + best + '위' : '' }); }
    if (to) out.extra.push({ name: '외부 대회', n: to.list.length, note: [1, 2, 3].filter(function (k) { return to.medals[k]; }).map(function (k) { return ['', '금', '은', '동'][k] + ' ' + to.medals[k]; }).join(' ') });
    if (cl && cl.list.length) out.extra.push({ name: '라뚱 행사', n: cl.list.length, note: '' });
    if (tr) out.extra.push({ name: '찬조', n: tr.list.length, note: '잘 먹었습니다' });
    return out;
  }

  // 두 사람 비교 (12/22 17:58). x = { data, state, a, b, cupA, cupB }. 맞대결·같은 편은 다승왕전 공식 경기, 승패는 a 기준
  function versus(x) {
    var a = x.a, b = x.b, rows = [];
    var one = function (pid, cup) {
      var at = attendance(x.data, pid), m = mine(x.data, pid), d = dsw(x.state, pid);
      var pl = m.cups.concat(cup ? [cup] : []).map(function (c) { return c.place; }).filter(Boolean).sort(function (p, q) { return p - q; })[0] || null;
      return [at.days, at.streak, d.wins, pl, m.tours.length, m.tourMedals[1] + m.tourMedals[2] + m.tourMedals[3], m.treats.length];
    };
    var A = one(a, x.cupA), B = one(b, x.cupB);
    [['운동', '일'], ['최장 연속 출석', '주'], ['다승왕전', '승'], ['뚱뚱배 최고', '위'], ['외부 대회', '종목'], ['대회 입상', '번'], ['찬조', '번']].forEach(function (k, i) {
      var p = A[i], q = B[i]; if (!p && !q) return;
      var win = p === q ? null : k[1] === '위' ? (!q || (p && p < q) ? 'a' : 'b') : p > q ? 'a' : 'b';
      rows.push({ k: k[0], u: k[1], a: p, b: q, win: win });
    });
    var out = { a: a, b: b, rows: rows, together: 0, h2h: { g: 0, w: 0, l: 0 }, pair: { g: 0, w: 0, l: 0 } };
    runDays(x.data).forEach(function (d) { if (d.p.indexOf(a) >= 0 && d.p.indexOf(b) >= 0) out.together++; });
    ((x.state && x.state.weeks) || []).forEach(function (w) {
      (w.matches || []).forEach(function (m) {
        if (!m.win || !L.isOfficial(m, a) || !L.isOfficial(m, b)) return;
        var sa = m.a.indexOf(a) >= 0 ? 'a' : m.b.indexOf(a) >= 0 ? 'b' : null, sb = m.a.indexOf(b) >= 0 ? 'a' : m.b.indexOf(b) >= 0 ? 'b' : null;
        if (!sa || !sb) return;
        var t = sa === sb ? out.pair : out.h2h; t.g++; if (m.win === sa) t.w++; else t.l++;
      });
    });
    return out;
  }

  return { versus: versus, monthRows: monthRows, sheet: sheet, appCup: appCup, attendance: attendance, mates: mates, club: club, mine: mine, treatRank: treatRank, dsw: dsw, preds: preds, cards: cards, weekNo: weekNo };
})();
if (typeof module !== 'undefined') module.exports = Wrap;
