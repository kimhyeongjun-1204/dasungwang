// 뚱뚱배(급수별 복식 리그 대회) 순수 함수 — 화면·서버와 무관하게 Node에서 테스트 (tourney.test.js)
// 명세: 프로젝트 문서 claude/뚱뚱배_기능명세.md v2 (10장, 1차 범위)
var Tourney = (function () {
  'use strict';

  // 시드가 같으면 같은 난수 (logic.js mulberry32와 같은 식)
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- 리그 대진: 원형 순환(circle method). 홀수면 쉬는 자리(null)를 넣고 그 경기는 뺌. 2바퀴째는 좌우를 바꿈
  function roundRobin(teamIds, laps) {
    var ids = (teamIds || []).slice(), out = [];
    if (ids.length < 2) return out;
    if (ids.length % 2) ids.push(null);
    var n = ids.length, rounds = n - 1, half = n / 2;
    for (var lap = 0; lap < (laps || 1); lap++) {
      var arr = ids.slice();
      for (var r = 0; r < rounds; r++) {
        for (var i = 0; i < half; i++) {
          var x = arr[i], y = arr[n - 1 - i];
          if (x === null || y === null) continue;
          out.push(lap % 2 ? [y, x] : [x, y]);
        }
        arr.splice(1, 0, arr.pop()); // 첫 자리는 고정, 나머지를 한 칸씩 돌림
      }
    }
    return out;
  }

  // ---- 코트·순서 배정
  // input: { groups:[{id, courts:[번호]}], teams:[{id, group, players:[엔트런트 id 2개]}], entrants:{id:{arrive: 시작 기준 분|null}},
  //          matches:[{id, group, a, b}], settings:{ slotMinutes, seed } }
  // 순서(seq) k의 예상 시작 = 시작 시각 + k × slotMinutes (코트마다 같은 박자로 돈다고 봄)
  // 지켜야 하는 것: 도착 전 배정 없음, 한 사람이 같은 순서에 두 코트 없음, 조 코트에만
  // 줄이고 싶은 것: 같은 팀 연속 출전(3연속은 매우 크게), 쉬는 간격 차이, 늘어지는 총 길이 → 무작위 탐욕 배치를 여러 번 해서 비용이 가장 작은 안
  var COST = { triple: 100000, consecutive: 1000, idle: 50, rest: 1 };
  function scheduleMatches(input) {
    var st = input.settings || {}, slotMin = st.slotMinutes || 15;
    var teamOf = {}, gCourts = {}, earliest = {};
    (input.teams || []).forEach(function (t) {
      teamOf[t.id] = t;
      var arr = 0;
      (t.players || []).forEach(function (e) {
        var a = input.entrants && input.entrants[e] && input.entrants[e].arrive;
        if (a != null && a > arr) arr = a;
      });
      earliest[t.id] = Math.ceil(arr / slotMin); // 도착 뒤 첫 순서
    });
    (input.groups || []).forEach(function (g) { gCourts[g.id] = (g.courts || []).slice().sort(function (x, y) { return x - y; }); });
    var courts = [];
    Object.keys(gCourts).forEach(function (gid) { gCourts[gid].forEach(function (c) { if (courts.indexOf(c) < 0) courts.push(c); }); });
    courts.sort(function (x, y) { return x - y; });
    var all = (input.matches || []).slice();
    var maxEarliest = 0; Object.keys(earliest).forEach(function (k) { if (earliest[k] > maxEarliest) maxEarliest = earliest[k]; });
    var limit = all.length * 2 + maxEarliest + 10;

    function once(rand) {
      var left = all.slice(), placed = [], last = {}, prev = {}, cost = 0;
      for (var seq = 0; left.length && seq < limit; seq++) {
        var busy = {};
        courts.forEach(function (c) {
          var best = null, bestScore = Infinity;
          left.forEach(function (m, idx) {
            if ((gCourts[m.group] || []).indexOf(c) < 0) return;
            var ts = [m.a, m.b], ok = true, score = 0;
            ts.forEach(function (tid) {
              if (seq < (earliest[tid] || 0)) ok = false;
              (teamOf[tid] ? teamOf[tid].players : []).forEach(function (e) { if (busy[e]) ok = false; });
              if (last[tid] === seq - 1) score += prev[tid] === seq - 2 ? COST.triple : COST.consecutive;
              score -= (last[tid] == null ? seq + 1 : seq - last[tid]) * COST.rest; // 오래 쉰 팀 먼저
            });
            if (!ok) return;
            score += rand() * 0.5;
            if (score < bestScore) { bestScore = score; best = idx; }
          });
          if (best === null) { cost += COST.idle; return; }
          var m = left.splice(best, 1)[0];
          [m.a, m.b].forEach(function (tid) {
            if (last[tid] === seq - 1) cost += prev[tid] === seq - 2 ? COST.triple : COST.consecutive;
            prev[tid] = last[tid]; last[tid] = seq;
            (teamOf[tid] ? teamOf[tid].players : []).forEach(function (e) { busy[e] = 1; });
          });
          placed.push({ id: m.id, court: c, seq: seq });
        });
      }
      var span = 0; placed.forEach(function (p) { if (p.seq + 1 > span) span = p.seq + 1; });
      return { placed: placed, cost: cost + span * 10, left: left };
    }

    var rand = rng(st.seed == null ? 1 : st.seed), best = null;
    for (var k = 0; k < 200; k++) {
      var r = once(rand);
      if (!best || r.left.length < best.left.length || (r.left.length === best.left.length && r.cost < best.cost)) best = r;
    }
    var placed = best.placed.sort(function (x, y) { return x.seq - y.seq || x.court - y.court; });
    // 경고: 같은 팀 연속 출전, 배정하지 못한 경기
    var warnings = [], byTeam = {}, mOf = {};
    all.forEach(function (m) { mOf[m.id] = m; });
    placed.forEach(function (p) { var m = mOf[p.id]; [m.a, m.b].forEach(function (t) { (byTeam[t] = byTeam[t] || []).push(p.seq); }); });
    Object.keys(byTeam).forEach(function (t) {
      var s = byTeam[t].sort(function (x, y) { return x - y; });
      for (var i = 1; i < s.length; i++) if (s[i] === s[i - 1] + 1) warnings.push({ kind: 'consecutive', team: t, seq: s[i] });
    });
    best.left.forEach(function (m) { warnings.push({ kind: 'unplaced', match: m.id }); });
    return { matches: placed, warnings: warnings };
  }

  // ---- 예상 시작 시각 (회원 화면은 'N경기' 대신 이 시각을 보여 줌)
  function estimateStarts(list, opt) {
    var t0 = Date.parse(opt.startAt), min = opt.slotMinutes || 15, out = {};
    (list || []).forEach(function (p) { out[p.id] = new Date(t0 + p.seq * min * 60000).toISOString(); });
    return out;
  }

  // ---- 밴드 참가신청서 명단: "박기욱(닭갈비), 심현철, …" / 줄바꿈·번호 목록
  // 활동 중인 회원과 이름이 같으면 player_id, 아니면 게스트(null). 괄호 안은 급수(grade) 그대로
  function parseRoster(text, players) {
    var byName = {};
    (players || []).forEach(function (p) { if (p.active !== false) byName[p.name] = p.id; });
    var entrants = [], dup = [], seen = {};
    String(text || '').split(/[,\n\r，、]+/).forEach(function (tok) {
      var m = tok.trim().replace(/^\d+[.)]\s*/, '').match(/^([가-힣A-Za-z]{2,10})\s*(?:\(([^)]*)\))?/);
      if (!m) return;
      var name = m[1], grade = (m[2] || '').trim() || null;
      if (seen[name]) { if (dup.indexOf(name) < 0) dup.push(name); return; }
      seen[name] = 1;
      entrants.push({ name: name, grade: grade, player_id: byName[name] || null });
    });
    return { entrants: entrants, dup: dup };
  }

  // ---- 처음 열 때 모드: 공개된 대회의 공개일 ~ 대회 다음 날이면 뚱뚱배('tdd'), 아니면 다승왕('dsw')
  function addDays(d, n) {
    var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }
  function defaultMode(tournaments, today) {
    var on = (tournaments || []).some(function (t) {
      if (t.status === 'draft' || !t.published_on) return false;
      return t.published_on <= today && today <= addDays(t.date, 1);
    });
    return on ? 'tdd' : 'dsw';
  }

  // ================= 2026-12-01: 시드(조)별 대진 번호 · 진행 보드 · 점수 · 순위 · 플레이오프 =================
  // 설정(setup) = 대회 하나의 편성: groups(시드·조) / entrants(참가자, 도착 분) / teams(고정 페어) / matches(대진, 조 안 번호 no)
  // 진행 상태(live) = 경기 id → { status:'playing'|'done', court, score_a, score_b, finished_at(ms) } (서버 t_live 한 줄씩)
  var STAGE_PO = { sf: 1, final: 1, third: 1, l1: 1, l2: 1, l3: 1, l4: 1, l5: 1, qf1: 1, qf2: 1, sf1: 1, sf2: 1 };
  // 플레이오프 방식(12/8): league_po 4강 / ladder 계단식(꼴찌부터 한 칸씩) / q6 6강→준결승(1·2위 직행)→결승
  var PO_FORMATS = { league_po: 4, ladder: 3, q6: 6 };
  var STAGE_NAME = { sf: '4강', final: '결승', third: '3·4위전', l1: '계단 1', l2: '계단 2', l3: '계단 3', l4: '계단 4', l5: '계단 5', qf1: '6강', qf2: '6강', sf1: '준결승', sf2: '준결승' };   // 스페셜은 'N번째'(조 이름이 이미 스페셜)
  var FORMAT_NAME = { league: '리그 1바퀴', league2: '리그 2바퀴', league_po: '리그 → 4강', ladder: '리그 → 계단식', q6: '리그 → 6강', special: '스페셜(순위 없음)' };
  function isPo(m) { return !!(m && STAGE_PO[m.stage]); }
  function stageName(m) { return (m && STAGE_NAME[m.stage]) || ((m && m.no || 0) + '번째'); }
  function teamsOf(setup, gid) { return (setup.teams || []).filter(function (t) { return t.group === gid; }); }
  function groupOf(setup, gid) { return (setup.groups || []).filter(function (g) { return g.id === gid; })[0] || null; }
  function gIndex(setup, gid) { var i = (setup.groups || []).map(function (g) { return g.id; }).indexOf(gid); return i < 0 ? 99 : i; }

  // 시드마다 리그 대진 + 번호(1부터). 늦게 오는 사람 팀은 도착 뒤 번호로 (scheduleMatches를 조마다 코트 하나로 돌려 순서만 씀)
  // 리그 핸디(12/14 돼장: "마이너스가 아니라 상대 팀이 점수 얻고 시작") → [start_a, start_b], 둘 다 0 이상
  //  팀 고정: team.hcap = +n 그 팀이 n점 먼저 / -n 상대 팀이 n점 먼저 (3시드: 이민석·정채원 +9, 이수환·여현서 -3)
  //  팀 종류: team.kind 'M'(남복)·'W'(여복)·'X'(혼복), group.kindH = { MW: 5, MX: 3, XW: 3 } — 앞 글자 팀이 뒤 글자 팀에게 그만큼 줌
  //  두 팀 다 받으면 차이만 남김(예: 9 vs 4 → 5:0)
  function leagueStart(setup, g, a, b) {
    var ta = null, tb = null;
    (setup.teams || []).forEach(function (t) { if (t.id === a) ta = t; if (t.id === b) tb = t; });
    var ha = (ta && +ta.hcap) || 0, hb = (tb && +tb.hcap) || 0, kh = (g && g.kindH) || {};
    var sa = Math.max(0, ha) + Math.max(0, -hb), sb = Math.max(0, hb) + Math.max(0, -ha);
    var ka = ta && ta.kind, kb = tb && tb.kind;
    if (ka && kb && ka !== kb) { sb += +kh[ka + kb] || 0; sa += +kh[kb + ka] || 0; }
    var c = Math.min(sa, sb);
    return [sa - c, sb - c];
  }
  // 핸디를 바꾼 뒤 아직 안 한 리그 경기의 시작 점수만 다시 계산(시작한 경기·플레이오프·스페셜은 그대로) → 새 setup
  function refreshStarts(setup, live) {
    live = live || {};
    var n = JSON.parse(JSON.stringify(setup)), gOf = {};
    (n.groups || []).forEach(function (g) { gOf[g.id] = g; });
    (n.matches || []).forEach(function (m) {
      if (live[m.id] || (m.stage && m.stage !== 'league')) return;
      var st = leagueStart(n, gOf[m.group], m.a, m.b); m.start_a = st[0]; m.start_b = st[1];
    });
    return n;
  }

  // 조가 쓰는 코트(12/16 돼장 "2시드가 3·4코트"): courts 목록이 있으면 그것, 없으면 [court]
  function gCourts(g) { return g && Array.isArray(g.courts) && g.courts.length ? g.courts.map(Number) : g && g.court != null ? [+g.court] : []; }
  function groupMatches(setup, opt) {
    opt = opt || {};
    var ent = {}, out = [];
    (setup.entrants || []).forEach(function (e) { ent[e.id] = { arrive: e.arrive == null ? null : e.arrive }; });
    (setup.groups || []).forEach(function (g) {
      var ts = teamsOf(setup, g.id), laps = g.format === 'league2' ? 2 : 1;
      if (g.format === 'special') {   // 스페셜(12/8): 팀을 두 개씩 묶어 한 경기, 순위 없음
        for (var si = 0; si + 1 < ts.length; si += 2)
          out.push({ id: g.id + '-' + (si / 2 + 1), group: g.id, stage: 'special', no: si / 2 + 1, a: ts[si].id, b: ts[si + 1].id, start_a: 0, start_b: 0, target: g.target || 21 });
        return;
      }
      var pairs = roundRobin(ts.map(function (t) { return t.id; }), laps);
      var ms = pairs.map(function (p, i) { return { id: g.id + '-' + (i + 1), group: g.id, a: p[0], b: p[1] }; });
      if (!ms.length) return;
      var cs = gCourts(g), multi = cs.length > 1;
      var r = scheduleMatches({ groups: [{ id: g.id, courts: multi ? cs : [1] }], teams: ts.map(function (t) { return { id: t.id, group: g.id, players: t.e || [] }; }),
        entrants: ent, matches: ms, settings: { slotMinutes: opt.slotMinutes || 15, seed: opt.seed == null ? 1 : opt.seed } });
      var noOf = {}, cOf = {};
      r.matches.forEach(function (pm, i) { noOf[pm.id] = i + 1; cOf[pm.id] = pm.court; });
      var next = r.matches.length;
      ms.forEach(function (m) { if (!noOf[m.id]) noOf[m.id] = ++next; });   // 혹시 못 놓은 경기는 맨 뒤
      ms.sort(function (x, y) { return noOf[x.id] - noOf[y.id]; }).forEach(function (m) {
        var st0 = leagueStart(setup, g, m.a, m.b);
        var mm = { id: m.id, group: g.id, stage: 'league', no: noOf[m.id], a: m.a, b: m.b, start_a: st0[0], start_b: st0[1], target: g.target || 21 };
        if (multi) mm.court = cOf[m.id] != null ? cOf[m.id] : cs[0];   // 두 코트 조: 경기마다 코트(같은 칸에 같은 팀이 두 코트에 안 섬)
        out.push(mm);
      });
    });
    return out;
  }

  // 심판 점수판: 한 번 누를 때마다 ±1. 시작 점수(핸디) 밑으로 안 내려가고, 목표 점수에 닿으면 끝(듀스 없음)
  function applyPoint(m, cur, side, delta) {
    if (side !== 'a' && side !== 'b') throw new Error('bad_side');
    if (delta !== 1 && delta !== -1) throw new Error('bad_delta');
    var t = m.target || 21, sa = cur.score_a, sb = cur.score_b;
    var ended = Math.max(sa, sb) >= t;
    if (delta === 1 && !ended) { if (side === 'a') sa++; else sb++; }
    if (delta === -1) {
      if (side === 'a' && sa > (m.start_a || 0)) sa--;
      if (side === 'b' && sb > (m.start_b || 0)) sb--;
    }
    return { score_a: sa, score_b: sb, ended: Math.max(sa, sb) >= t };
  }
  // 끝낸 점수 검사 → null(괜찮음) 또는 이유 코드
  function finalScoreError(m, a, b) {
    var t = m.target || 21;
    if (!(Number.isInteger(a) && Number.isInteger(b))) return 'not_int';
    if (a < (m.start_a || 0) || b < (m.start_b || 0)) return 'below_start';
    if (a > t || b > t) return 'over_target';
    if ((a === t) === (b === t)) return a === t ? 'both_target' : 'no_winner';
    return null;
  }

  // 12/18 20:45 김형준 "21점 안 돼도 경기 끝낼 수 있게": 도우미 결과 넣기 검사 — 시작 점수 이상 · 목표 이하 · 비기지 않으면
  function earlyScoreError(m, a, b) {
    var t = m.target || 21;
    if (!(Number.isInteger(a) && Number.isInteger(b))) return 'not_int';
    if (a < (m.start_a || 0) || b < (m.start_b || 0)) return 'below_start';
    if (a > t || b > t) return 'over_target';
    if (a === b) return 'tie';
    return null;
  }

  // 시드(조) 리그 순위: 승 → 득실 → 2팀이 같으면 승자승 → 다득점 → 돼장 추첨(opt.lots: 팀 id 순서)
  // 돌려주는 줄: { team, w, l, pf, pa, diff, rank, tie: null|'h2h'|'pf'|'lot' }
  function standings(setup, live, gid, opt) {
    opt = opt || {};
    var rows = {}, order = [], res = [];
    teamsOf(setup, gid).forEach(function (t) { rows[t.id] = { team: t.id, w: 0, l: 0, pf: 0, pa: 0, diff: 0, rank: 0, tie: null }; order.push(t.id); });
    (setup.matches || []).forEach(function (m) {
      if (m.group !== gid || (m.stage && m.stage !== 'league')) return;
      var L = live && live[m.id];
      if (!L || L.status !== 'done' || !rows[m.a] || !rows[m.b]) return;
      var A = rows[m.a], B = rows[m.b], aw = L.score_a > L.score_b;
      A.pf += L.score_a; A.pa += L.score_b; B.pf += L.score_b; B.pa += L.score_a;
      if (aw) { A.w++; B.l++; } else { B.w++; A.l++; }
      res.push({ a: m.a, b: m.b, win: aw ? m.a : m.b });
    });
    var list = order.map(function (id) { var r = rows[id]; r.diff = r.pf - r.pa; return r; });
    var lots = opt.lots || [], lotIdx = function (id) { var i = lots.indexOf(id); return i < 0 ? 999 : i; };
    list.sort(function (x, y) { return y.w - x.w || y.diff - x.diff || order.indexOf(x.team) - order.indexOf(y.team); });
    var out = [];
    for (var i = 0; i < list.length;) {
      var j = i; while (j < list.length && list[j].w === list[i].w && list[j].diff === list[i].diff) j++;
      var blk = list.slice(i, j);
      if (blk.length === 2) {
        var h = res.filter(function (r) { return (r.a === blk[0].team && r.b === blk[1].team) || (r.a === blk[1].team && r.b === blk[0].team); });
        var w0 = h.filter(function (r) { return r.win === blk[0].team; }).length, w1 = h.length - w0;
        if (w0 !== w1) { blk = w0 > w1 ? blk : [blk[1], blk[0]]; blk[0].tie = 'h2h'; out.push({ r: blk[0], key: 0 }, { r: blk[1], key: 1 }); i = j; continue; }
      }
      if (blk.length > 1) {
        blk.sort(function (x, y) { return y.pf - x.pf; });
        for (var k = 0; k < blk.length;) {
          var q = k; while (q < blk.length && blk[q].pf === blk[k].pf) q++;
          var sub = blk.slice(k, q);
          if (sub.length > 1) {
            var hasLots = sub.every(function (r) { return lotIdx(r.team) < 999; });
            sub.forEach(function (r) { r.tie = 'lot'; });
            if (hasLots) { sub.sort(function (x, y) { return lotIdx(x.team) - lotIdx(y.team); }); sub.forEach(function (r, n) { out.push({ r: r, key: n }); }); }
            else sub.forEach(function (r) { out.push({ r: r, key: 0, same: true }); });
          } else { if (blk.length > 1) sub[0].tie = 'pf'; out.push({ r: sub[0], key: 0 }); }
          k = q;
        }
      } else out.push({ r: blk[0], key: 0 });
      i = j;
    }
    out.forEach(function (o, n) {
      var prev = out[n - 1];
      o.r.rank = (o.same && prev && prev.same && prev.r.w === o.r.w && prev.r.diff === o.r.diff && prev.r.pf === o.r.pf) ? prev.r.rank : n + 1;
    });
    return out.map(function (o) { return o.r; });
  }

  // 리그 → 플레이오프: 리그가 다 끝나면 4강(1-4, 2-3, 순위 높은 팀 핸디), 4강이 다 끝나면 결승·3·4위전. 새로 만들 경기만 돌려줌
  function buildPlayoff(setup, live, gid, opt) {
    var g = groupOf(setup, gid);
    if (!g || !PO_FORMATS[g.format] || teamsOf(setup, gid).length < PO_FORMATS[g.format]) return [];
    var ms = (setup.matches || []).filter(function (m) { return m.group === gid; });
    var done = function (m) { var L = live && live[m.id]; return L && L.status === 'done'; };
    var league = ms.filter(function (m) { return !STAGE_PO[m.stage]; });
    if (!league.length || !league.every(done)) return [];
    if (g.format === 'ladder' || g.format === 'q6') return buildPo2(g, ms, live, standings(setup, live, gid, opt), done);
    var st = standings(setup, live, gid, opt), top = st.slice(0, 4);
    var rankOf = {}; st.forEach(function (r, i) { rankOf[r.team] = i; });
    var maxNo = ms.reduce(function (x, m) { return Math.max(x, m.no || 0); }, 0);
    var h = g.handicap == null ? 3 : g.handicap, tgt = g.poTarget || g.target || 21;
    var mk = function (stage, n, x, y) {
      var hi = rankOf[x] <= rankOf[y] ? x : y, lo = hi === x ? y : x;
      return { id: gid + '-' + stage + n, group: gid, stage: stage, no: 0, a: hi, b: lo, start_a: h, start_b: 0, target: tgt };
    };
    var sfs = ms.filter(function (m) { return m.stage === 'sf'; });
    if (!sfs.length) {
      for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) if (top[i].rank === top[j].rank) return [];   // 추첨 안 끝남
      var a = mk('sf', 1, top[0].team, top[3].team), b = mk('sf', 2, top[1].team, top[2].team);
      a.no = maxNo + 1; b.no = maxNo + 2;
      return [a, b];
    }
    if (ms.some(function (m) { return m.stage === 'final' || m.stage === 'third'; })) return [];
    if (sfs.length < 2 || !sfs.every(done)) return [];
    var win = function (m) { var L = live[m.id]; return L.score_a > L.score_b ? m.a : m.b; };
    var lose = function (m) { return win(m) === m.a ? m.b : m.a; };
    sfs.sort(function (x, y) { return x.no - y.no; });
    var f = mk('final', '', win(sfs[0]), win(sfs[1])), t3 = mk('third', '', lose(sfs[0]), lose(sfs[1]));
    t3.no = maxNo + 1; f.no = maxNo + 2;
    return [f, t3];
  }

  // 계단식·6강 (12/8 돼장 대진). 경기 칸마다 a = 핸디(start_a) 받는 쪽.
  //  ladder: l1 = (n-1)위 vs n위, l2 = (n-2)위 vs l1 승자 … 마지막 = 1위 vs 승자. 기다린 위 순위 팀이 a(+핸디)
  //  q6: qf1 4위-5위, qf2 3위-6위 → sf1 1위 vs qf1 승자, sf2 2위 vs qf2 승자 → 결승(리그 순위 높은 팀 +핸디)
  //  이미 만든 칸의 팀은 돼장이 바꿨을 수 있으니 승자는 실제 경기 결과에서 읽음. 새로 만들 칸만 돌려줌
  function buildPo2(g, ms, live, st, done) {
    // 12/17 계단식 상위 N팀만(group.poTeams — 돼장 "6팀 중 상위 5팀, 5위 vs 4위부터"). 없으면 전원
    var n = g.format === 'q6' ? 6 : Math.min(st.length, +g.poTeams || st.length), gid = g.id;
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) if (st[i].rank === st[j].rank) return [];   // 추첨 안 끝남
    var rankOf = {}; st.forEach(function (r, k) { rankOf[r.team] = k; });
    var h = g.handicap == null ? 3 : g.handicap, tgt = g.poTarget || g.target || 21;
    var maxNo = ms.reduce(function (x, m) { return Math.max(x, m.no || 0); }, 0);
    var by = {}; ms.forEach(function (m) { if (m.stage) by[m.stage] = m; });
    var win = function (m) { var L = live[m.id]; return L.score_a > L.score_b ? m.a : m.b; };
    var no = maxNo;
    var mk = function (stage, a, b) { return { id: gid + '-' + stage, group: gid, stage: stage, no: ++no, a: a, b: b, start_a: h, start_b: 0, target: tgt }; };
    if (g.format === 'ladder') {
      var steps = n - 1;
      for (var k = 1; k <= steps; k++) {
        var m = by['l' + k];
        if (m) { if (!done(m)) return []; continue; }
        var waiting = st[n - 1 - k].team, other = k === 1 ? st[n - 1].team : win(by['l' + (k - 1)]);
        return [mk('l' + k, waiting, other)];
      }
      return [];
    }
    if (!by.qf1 && !by.qf2) return [mk('qf1', st[3].team, st[4].team), mk('qf2', st[2].team, st[5].team)];
    if (!by.qf1 || !by.qf2 || !done(by.qf1) || !done(by.qf2)) return [];
    if (!by.sf1 && !by.sf2) return [mk('sf1', st[0].team, win(by.qf1)), mk('sf2', st[1].team, win(by.qf2))];
    if (!by.sf1 || !by.sf2 || !done(by.sf1) || !done(by.sf2) || by.final) return [];
    var x = win(by.sf1), y = win(by.sf2), hi = rankOf[x] <= rankOf[y] ? x : y;
    return [mk('final', hi, hi === x ? y : x)];
  }

  // 코트별 순서(12/7 돼장 "고정"): 그 코트가 기본인 조의 경기를 리그(조 순서·번호) → 스페셜 → 플레이오프 순으로.
  // 12/14: setup.order[코트] = [경기 id…]가 있으면 그 순서가 먼저(돼장이 위/아래로 옮긴 것), 목록에 없는 경기는 원래 순서로 뒤에
  function courtQueue(setup, court) {
    var gs = (setup.groups || []).filter(function (g) { return gCourts(g).indexOf(+court) >= 0; }).map(function (g) { return g.id; });
    var gc = {}; (setup.groups || []).forEach(function (g) { gc[g.id] = gCourts(g); });
    // 12/17: 경기에 court가 있으면 그 코트(도우미가 다른 코트로 보낸 것 포함, 한 코트 조도), 없으면 조의 첫 코트
    var here = function (m) { var cs = gc[m.group] || []; return m.court != null ? +m.court === +court : cs[0] === +court; };
    var tier = function (m) { return !m.stage || m.stage === 'league' ? 0 : m.stage === 'special' ? 1 : 2; };
    var def = (setup.matches || []).filter(function (m) { return here(m); }).slice().sort(function (x, y) {
      return tier(x) - tier(y) || (tier(x) === 2 ? 0 : gs.indexOf(x.group) - gs.indexOf(y.group)) || (x.no || 0) - (y.no || 0) || gs.indexOf(x.group) - gs.indexOf(y.group);
    });
    var ord = setup.order && setup.order[court];
    if (!Array.isArray(ord) || !ord.length) return def;
    var byId = {}; def.forEach(function (m) { byId[m.id] = m; });
    var head = [], seen = {};
    ord.forEach(function (id) { if (byId[id] && !seen[id]) { seen[id] = 1; head.push(byId[id]); } });
    return head.concat(def.filter(function (m) { return !seen[m.id]; }));
  }
  // 경기 하나를 지금 못 하는 이유: 다른 코트에서 뛰는 중(playing) / 늦음·레슨·못 옴(away) / 도착 시각 전(arrive).
  // opt.court에서 뛰는 중인 건 이유가 아님(그 코트의 다음 경기를 볼 때)
  function whyOf(setup, live, away, m, opt) {
    live = live || {}; away = away || {}; opt = opt || {};
    var teamOf = {}, entOf = {}, busy = {};
    (setup.teams || []).forEach(function (t) { teamOf[t.id] = t; });
    (setup.entrants || []).forEach(function (e) { entOf[e.id] = e; });
    (setup.matches || []).forEach(function (x) {
      var L = live[x.id];
      if (L && L.status === 'playing' && (opt.court == null || +L.court !== +opt.court)) [x.a, x.b].forEach(function (tid) { ((teamOf[tid] || {}).e || []).forEach(function (eid) { busy[eid] = L.court; }); });
    });
    var why = [];
    [m.a, m.b].forEach(function (tid) {
      var c = null;
      ((teamOf[tid] || {}).e || []).forEach(function (eid) { if (busy[eid] != null && c == null) c = busy[eid]; });
      if (c != null) why.push({ kind: 'playing', team: tid, court: c });
    });
    [m.a, m.b].forEach(function (tid) {
      ((teamOf[tid] || {}).e || []).forEach(function (eid) {
        var pid = entOf[eid] && entOf[eid].player_id, a = pid && away[pid];
        if (a && a.status === 'away' && a.until != null && a.until <= (opt.now || 0)) a = null;
        if (a && a.status === 'late' && a.until != null && a.until <= (opt.now || 0)) a = null;
        if (a) why.push({ kind: 'away', player: pid, status: a.status, until: a.until == null ? null : a.until });
      });
    });
    if (opt.startMs != null) [m.a, m.b].forEach(function (tid) {   // 도착 시각(시작부터 몇 분 뒤) 전
      ((teamOf[tid] || {}).e || []).forEach(function (eid) {
        var e = entOf[eid], at = e && e.arrive ? opt.startMs + e.arrive * 60000 : null;
        if (at != null && (opt.now || 0) < at) why.push({ kind: 'arrive', entrant: eid, at: at });
      });
    });
    return why;
  }
  // 사람마다 지금 상태(12/14 김형준 "불가는 이름 옆에 빨간 표시"): entrant id → {kind:'playing', court} | {kind:'late'|'away'|'out', until?}
  // 시각이 지난 늦음·레슨은 풀림. 상태 없는 사람은 키 없음
  function entStatus(setup, live, away, opt) {
    live = live || {}; away = away || {}; opt = opt || {};
    var out = {}, teamOf = {};
    (setup.teams || []).forEach(function (t) { teamOf[t.id] = t; });
    (setup.entrants || []).forEach(function (e) {
      var a = e.player_id && away[e.player_id];
      if (a && (a.status === 'late' || a.status === 'away') && a.until != null && a.until <= (opt.now || 0)) a = null;
      if (a) out[e.id] = a.status === 'late' && a.until != null ? { kind: 'late', until: a.until } : { kind: a.status };
    });
    (setup.matches || []).forEach(function (x) {
      var L = live[x.id];
      if (L && L.status === 'playing') [x.a, x.b].forEach(function (tid) { ((teamOf[tid] || {}).e || []).forEach(function (eid) { out[eid] = { kind: 'playing', court: L.court }; }); });
    });
    return out;
  }
  // 그 코트 다음 경기: 순서에서 아직 안 한(진행 중도 아닌) 첫 경기. 건너뛰지 않고 이유만 붙임
  function nextFixed(setup, live, away, court, opt) {
    live = live || {}; opt = opt || {};
    var m = courtQueue(setup, court).filter(function (x) { return !live[x.id]; })[0];
    if (!m) return null;
    var o = {}; Object.keys(opt).forEach(function (k) { o[k] = opt[k]; }); o.court = court;
    return { m: m, why: whyOf(setup, live, away, m, o) };
  }
  // 12/18 그 코트 다음 경기를 지금 못 하면(늦음·다른 코트에서 뛰는 중) 같은 코트 순서에서 지금 바로 할 수 있는 첫 경기. 다음 경기를 할 수 있으면 null
  function sameCourtNext(setup, live, away, court, opt) {
    live = live || {}; opt = opt || {};
    var q = courtQueue(setup, court).filter(function (x) { return !live[x.id]; });
    var o = {}; Object.keys(opt).forEach(function (k) { o[k] = opt[k]; }); o.court = court;
    if (!q.length || !whyOf(setup, live, away, q[0], o).length) return null;
    for (var i = 1; i < q.length; i++) if (!whyOf(setup, live, away, q[i], o).length) return { m: q[i], pos: i + 1 };
    return null;
  }
  // 12/14 김형준: 빈 코트가 밀린 코트의 경기를 당겨와 바로 시작. 다른 코트 순서의 앞 3경기 중 지금 바로 할 수 있는 첫 경기.
  // → [{ m, from(원래 코트), pos(그 코트 남은 순서에서 몇 번째, 1부터), left(그 코트 남은 경기 수) }], 남은 경기 많은 코트부터
  function pullable(setup, live, away, court, opt) {
    live = live || {}; opt = opt || {};
    var courts = opt.courts || [].concat.apply([], (setup.groups || []).map(gCourts)).filter(function (c, i, a) { return c != null && a.indexOf(c) === i; });
    var out = [];
    courts.forEach(function (c) {
      if (+c === +court) return;
      var q = courtQueue(setup, c).filter(function (x) { return !live[x.id]; });
      for (var i = 0; i < Math.min(3, q.length); i++) {
        var o = {}; Object.keys(opt).forEach(function (k) { o[k] = opt[k]; }); o.court = null;
        if (!whyOf(setup, live, away, q[i], o).length) { out.push({ m: q[i], from: +c, pos: i + 1, left: q.length }); break; }
      }
    });
    return out.sort(function (x, y) { return y.left - x.left || x.from - y.from; });
  }
  // 코트 안 순서 한 칸 옮기기(12/14, 돼장 "스페셜을 리그 사이사이에"): 아직 안 한 경기만, 시작·끝난 경기 위로는 못 감
  // → { order: 그 코트 전체 id 목록 } | { err }
  // 12/17 도우미 '다른 코트로 보내기': 남은 경기를 그 코트의 다음 경기로(시작·끝난 경기 뒤 첫 자리). 서버엔 order + 옮긴 경기 court
  function moveToCourt(setup, live, mid, court) {
    live = live || {};
    var m = (setup.matches || []).filter(function (x) { return x.id === mid; })[0];
    if (!m) return { err: 'not_here' };
    if (live[mid]) return { err: 'in_play' };
    if (courtQueue(setup, court).some(function (x) { return x.id === mid; })) return { err: 'same_court' };
    var q = courtQueue(setup, court).map(function (x) { return x.id; }), i = 0;
    while (i < q.length && live[q[i]]) i++;
    q.splice(i, 0, mid);
    return { order: q, court: +court };
  }
  // 12/17 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형": 도우미가 뛰는 조 = 담당 조
  function staffFocus(setup, pid) {
    if (!pid) return null;
    var eids = (setup.entrants || []).filter(function (e) { return e.player_id === pid; }).map(function (e) { return e.id; });
    var t = (setup.teams || []).filter(function (x) { return (x.e || []).some(function (e) { return eids.indexOf(e) >= 0; }); })[0];
    if (!t) return null;
    return { group: t.group, courts: gCourts(groupOf(setup, t.group)) };
  }
  function moveInQueue(setup, live, court, mid, dir) {
    live = live || {};
    var q = courtQueue(setup, court).map(function (m) { return m.id; }), i = q.indexOf(mid);
    if (i < 0) return { err: 'not_here' };
    if (live[mid]) return { err: 'in_play' };
    if (dir === 'top') {   // 12/18 맨 위로: 시작·끝난 경기 바로 다음
      var k = 0; while (k < q.length && live[q[k]]) k++;
      if (k >= i) return { err: 'top' };
      q.splice(i, 1); q.splice(k, 0, mid);
      return { order: q };
    }
    var j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || live[q[j]]) return { err: 'top' };
    if (j >= q.length) return { err: 'bottom' };
    var t = q[i]; q[i] = q[j]; q[j] = t;
    return { order: q };
  }

  // 한 경기 걸리는 시간(분) — 같은 코트에서 연달아 시작한 간격(교대 시간 포함)의 평균. 60분 넘는 간격은 쉬는 시간으로 뺌
  // 간격이 2개 안 되면 추정: 12/2 다승왕 실측 21점 13.6분 + 교대 약 1분 → 15분, 25점은 25/21배 → 17분 (docs/sim-order.md)
  var DEF_CYCLE = { 21: 15, 25: 17, 15: 11 };
  function cycleMin(setup, live, target) {
    live = live || {}; target = target || 21;
    var byC = {};
    (setup.matches || []).forEach(function (m) {
      var L = live[m.id], c = L && (L.played_court != null ? L.played_court : L.court);
      if (!L || L.started_at == null || c == null) return;
      (byC[c] = byC[c] || []).push({ t: L.started_at, target: m.target || 21 });
    });
    var gaps = [];
    Object.keys(byC).forEach(function (c) {
      var xs = byC[c].sort(function (a, b) { return a.t - b.t; });
      for (var i = 1; i < xs.length; i++) {
        var d = (xs[i].t - xs[i - 1].t) / 60000;
        if (xs[i - 1].target === target && d > 0 && d <= 60) gaps.push(d);
      }
    });
    if (gaps.length >= 2) return { min: Math.round(gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length), measured: true, n: gaps.length };
    return { min: DEF_CYCLE[target] || Math.round(15 * target / 21), measured: false, n: 0 };
  }
  // 내 팀 다음 경기(12/8 김형준): 그 코트 고정 순서에서 앞에 남은 경기 수(진행 중 포함)와 약 몇 분 뒤.
  // 진행 중 경기는 평균에서 지난 분을 뺌(0 밑으로 안 감). 내가 뛰는 중이면 playing, 남은 경기 없으면 null
  // 기다리는 경기 하나: 그 코트 고정 순서에서 앞에 남은 경기 수(진행 중 포함)와 약 몇 분 뒤. 진행 중 경기는 평균에서 지난 분을 뺌(0 밑으로 안 감)
  function etaOf(setup, live, m, now) {
    var g = groupOf(setup, m.group), gcs = gCourts(g), court = m.court != null ? +m.court : gcs[0];
    if (court == null) return null;
    var q = courtQueue(setup, court), idx = q.indexOf(m), ahead = 0, min = 0;
    q.slice(0, idx).forEach(function (x) {
      var X = live[x.id];
      if (X && X.status === 'done') return;
      var c = cycleMin(setup, live, x.target).min;
      ahead++;
      min += X && X.status === 'playing' && X.started_at != null ? Math.max(0, Math.round(c - (now - X.started_at) / 60000)) : c;
    });
    return { kind: 'wait', m: m, court: court, ahead: ahead, min: min, at: now + min * 60000 };
  }
  // 12/17 20:10 김형준 "대진 탭 더 간단하게": 그 조의 진행 중 경기 + 기다리는 경기 n개(약 몇 분 뒤 순)
  function groupNext(setup, live, gid, now, n) {
    live = live || {};
    var ms = (setup.matches || []).filter(function (m) { return m.group === gid; });
    var playing = ms.filter(function (m) { return live[m.id] && live[m.id].status === 'playing'; }).map(function (m) { return { kind: 'playing', m: m, court: live[m.id].court, ahead: 0, min: 0, at: now }; });
    var wait = ms.filter(function (m) { return !live[m.id]; }).map(function (m) { return etaOf(setup, live, m, now); }).filter(Boolean)
      .sort(function (x, y) { return x.min - y.min || x.ahead - y.ahead || x.court - y.court; });
    return playing.concat(wait.slice(0, n == null ? 3 : n));
  }
  // 12/17 김형준 "내가 몇 번째고 몇 경기 뒤에 하겠구나 한눈에": 남은 내 경기 전부(진행 중 → 기다리는 경기, 약 몇 분 뒤 순)
  function myQueue(setup, live, tid, now) {
    live = live || {};
    var mine = (setup.matches || []).filter(function (m) { return m.a === tid || m.b === tid; }), out = [];
    mine.forEach(function (m) {
      var L = live[m.id];
      if (L && L.status === 'playing') { out.push({ kind: 'playing', m: m, court: L.court, ahead: 0, min: 0, at: now }); return; }
      if (L) return;   // 끝난 경기
      var e = etaOf(setup, live, m, now);
      if (e) out.push(e);
    });
    return out.sort(function (x, y) { return (x.kind === 'playing' ? -1 : 0) - (y.kind === 'playing' ? -1 : 0) || x.min - y.min || x.ahead - y.ahead; });
  }
  // 내 팀 다음 경기(12/8 김형준): 그 코트 고정 순서에서 앞에 남은 경기 수(진행 중 포함)와 약 몇 분 뒤.
  // 진행 중 경기는 평균에서 지난 분을 뺌(0 밑으로 안 감). 내가 뛰는 중이면 playing, 남은 경기 없으면 null (12/17 myQueue의 첫 칸)
  function myNext(setup, live, tid, now) {
    var q = myQueue(setup, live, tid, now), x = q[0];
    if (!x) return null;
    return x.kind === 'playing' ? { kind: 'playing', m: x.m, court: x.court } : x;   // 예전 모양 그대로
  }

  // 빔 박빙 표시(12/8 김형준): 진행 중이고 앞선 팀이 목표−6점(21점→15, 25점→19) 이상, 2점 차 이하 → 'hot'
  // 둘 다 목표−1(20:20, 듀스 없어 다음 점수로 끝) → 'golden'. 아니면 null
  function closeLevel(m, L) {
    if (!m || !L || L.status !== 'playing') return null;
    var t = m.target || 21, a = L.score_a, b = L.score_b;
    if (a === t - 1 && b === t - 1) return 'golden';
    return Math.max(a, b) >= t - 6 && Math.abs(a - b) <= 2 && Math.max(a, b) < t ? 'hot' : null;
  }

  // 경기 진행 보드 (다승왕 진행 화면과 같은 틀): 코트 칸 / 바로 가능(번호 오름차순) / 지금 못 함(이유) / 완료 / 빈 코트 추천
  // away: availability { player_id: {status:'late'|'away'|'out', until} }
  // opt: { courts:[번호], now(ms), restMs: 방금 끝낸 팀 쉬는 시간, restBlock: true면 쉬는 팀 경기는 지금 못 함(기본은 경고만) }
  function tBoard(setup, live, away, opt) {
    opt = opt || {}; live = live || {}; away = away || {};
    var teamOf = {}, entOf = {}, busy = {}, lastDone = {};
    (setup.teams || []).forEach(function (t) { teamOf[t.id] = t; });
    (setup.entrants || []).forEach(function (e) { entOf[e.id] = e; });
    var ms = setup.matches || [];
    var playing = ms.filter(function (m) { return live[m.id] && live[m.id].status === 'playing'; });
    playing.forEach(function (m) { [m.a, m.b].forEach(function (tid) { ((teamOf[tid] || {}).e || []).forEach(function (eid) { busy[eid] = { team: tid, court: live[m.id].court }; }); }); });
    ms.forEach(function (m) {
      var L = live[m.id];
      if (L && L.status === 'done' && L.finished_at != null) [m.a, m.b].forEach(function (tid) { if (!(lastDone[tid] >= L.finished_at)) lastDone[tid] = L.finished_at; });
    });
    var courts = (opt.courts || []).map(function (no) {
      return { no: no, m: playing.filter(function (m) { return live[m.id].court === no; })[0] || null };
    });
    // 설정에서 뺀 코트라도 진행 중 경기가 있으면 코트 칸에 남김 (다승왕 진행 화면과 같게)
    playing.forEach(function (m) { var no = live[m.id].court; if (!courts.some(function (c) { return c.no === no; })) courts.push({ no: no, m: m }); });
    var cmp = function (x, y) { return (x.m.no || 0) - (y.m.no || 0) || gIndex(setup, x.m.group) - gIndex(setup, y.m.group); };
    var ready = [], blocked = [], done = [];
    ms.forEach(function (m) {
      var L = live[m.id];
      if (L && L.status === 'playing') return;
      if (L && L.status === 'done') { done.push(m); return; }
      var why = [], warn = [];
      [m.a, m.b].forEach(function (tid) {
        var es = (teamOf[tid] || {}).e || [], b = null;
        es.forEach(function (eid) { if (busy[eid] && !b) b = busy[eid]; });
        if (b) why.push({ kind: 'playing', team: tid, court: b.court });
      });
      [m.a, m.b].forEach(function (tid) {
        ((teamOf[tid] || {}).e || []).forEach(function (eid) {
          var pid = entOf[eid] && entOf[eid].player_id, a = pid && away[pid];
          if (a && a.status === 'away' && a.until != null && a.until <= (opt.now || 0)) a = null;   // 시간이 지난 레슨은 자동으로 풀림
          if (a) why.push({ kind: 'away', player: pid, status: a.status, until: a.until == null ? null : a.until });
        });
      });
      // 도착 시각(시작부터 몇 분 뒤)이 아직이면 — 게스트처럼 자리 비움 표시를 못 하는 사람도 걸리게
      if (opt.startMs != null) [m.a, m.b].forEach(function (tid) {
        ((teamOf[tid] || {}).e || []).forEach(function (eid) {
          var e = entOf[eid], at = e && e.arrive ? opt.startMs + e.arrive * 60000 : null;
          if (at != null && (opt.now || 0) < at) why.push({ kind: 'arrive', entrant: eid, at: at });
        });
      });
      if (opt.restMs) [m.a, m.b].forEach(function (tid) {
        if (lastDone[tid] != null && (opt.now || 0) - lastDone[tid] < opt.restMs) (opt.restBlock ? why : warn).push({ kind: 'rest', team: tid });
      });
      if (why.length) blocked.push({ m: m, why: why });
      else ready.push(warn.length ? { m: m, warn: warn } : { m: m });
    });
    ready.sort(cmp); blocked.sort(cmp);
    var freeCourts = courts.filter(function (c) { return !c.m; }).map(function (c) { return c.no; });
    return { courts: courts, ready: ready, blocked: blocked, done: done, freeCourts: freeCourts,
      suggest: freeCourts.length && ready.length ? { m: ready[0].m, court: freeCourts[0] } : null };
  }


  // ===== 12/16 뚱뚱배 우승 예측: 각 조 우승 팀 하나씩(돼장 "그 조 우승 침") =====
  // 예측할 조 = 스페셜이 아니고 팀이 둘 이상(서버 t_pred_groups와 같게, id 순)
  function predGroups(setup) {
    return (setup.groups || []).filter(function (g) {
      return g.format !== 'special' && (setup.teams || []).filter(function (t) { return t.group === g.id; }).length >= 2;
    }).map(function (g) { return String(g.id); }).sort();
  }
  function maskName(n) { n = String(n || ''); return n.length < 2 ? n : n.charAt(0) + new Array(n.length).join('*'); }
  // ---- 12/17 대회 리뷰(김형준 "경기 다 끝나면 바로 볼 수 있게, 청백전 아이디어 참조 + 보다 개선") ----
  // 스페셜 조는 순위가 없어 뺌. 끝난 경기(status done)만 셈. 시간은 t_live started_at ~ finished_at(분)
  // 12/23 김형준 "막바지에 15점 → 저장이 안돼서 임의로 25·21점으로 끝낸 경기들도 있음": 점수·시간을 못 믿는 경기
  //  = 목표 점수 아래(고친 경기) · 누른 횟수(version)보다 점수가 큼(결과만 넣음) · 한 점에 12초도 안 걸림(12/18 실측: 20:30 전 최소 14초, 채운 경기 5~9초)
  //  승패·순위·전적에는 쓰고, 명장면·접전·평균 시간에서만 뺌
  var ROUGH_SEC = 12;
  function roughMatch(m, L) {
    if (!L || L.status !== 'done') return false;
    var sa = +L.score_a || 0, sb = +L.score_b || 0, pts = sa + sb - (+m.start_a || 0) - (+m.start_b || 0), ms = toMs(L.finished_at) - toMs(L.started_at);
    return (+m.target > 0 && Math.max(sa, sb) < +m.target) || (L.version != null && +L.version < pts) || (ms >= 0 && pts > 0 && ms / 1000 / pts < ROUGH_SEC);
  }
  function reviewMatches(setup, live) {
    var sp = {}; (setup.groups || []).forEach(function (g) { if (g.format === 'special') sp[g.id] = true; });
    var all = (setup.matches || []).filter(function (m) { return !sp[m.group] && m.a && m.b; });
    var done = all.filter(function (m) { var L = live && live[m.id]; return L && L.status === 'done'; }).map(function (m) {
      var L = live[m.id], sa = +L.score_a || 0, sb = +L.score_b || 0, t0 = toMs(L.started_at), t1 = toMs(L.finished_at);
      var min = isFinite(t0) && isFinite(t1) && t1 >= t0 ? Math.round((t1 - t0) / 60000) : null;
      return { m: m, id: m.id, sa: sa, sb: sb, win: sa > sb ? m.a : m.b, lose: sa > sb ? m.b : m.a, diff: Math.abs(sa - sb), total: sa + sb, min: min, t0: t0, t1: t1, court: L.played_court || L.court || null, rough: roughMatch(m, L) };
    });
    return { all: all, done: done };
  }
  function toMs(x) { return typeof x === 'number' ? x : x ? Date.parse(x) : NaN; }   // 앱은 숫자(ms), 서버·테스트는 문자열
  function teamAgg(done) {
    var T = {};
    var get = function (id) { return T[id] || (T[id] = { w: 0, l: 0, pf: 0, pa: 0, mins: 0, games: 0, best: 0, cur: 0 }); };
    done.slice().sort(function (x, y) { return (x.t1 || 0) - (y.t1 || 0); }).forEach(function (d) {
      [[d.m.a, d.sa, d.sb], [d.m.b, d.sb, d.sa]].forEach(function (x) {
        var t = get(x[0]), won = x[0] === d.win;
        t.games++; t.pf += x[1]; t.pa += x[2]; if (d.min != null) t.mins += d.min;
        if (won) { t.w++; t.cur++; if (t.cur > t.best) t.best = t.cur; } else { t.l++; t.cur = 0; }
      });
    });
    return T;
  }
  // 가장 큰(작은) 값을 가진 것들 — 같으면 모두(ids 순서 유지)
  function topBy(items, val, max) {
    var best = null, out = [];
    items.forEach(function (it) { var v = val(it); if (v == null) return; if (best === null || (max ? v > best : v < best)) { best = v; out = [it]; } else if (v === best) out.push(it); });
    return { value: best, items: out };
  }
  var MIN_REAL = 5;   // 5분 미만은 점수판 없이 결과만 넣은 경기로 봄(최단 경기에서 뺌)
  function review(setup, live) {
    live = live || {};
    var R = reviewMatches(setup, live), done = R.done, sure = done.filter(function (d) { return !d.rough; }), T = teamAgg(done), ids = Object.keys(T);
    var t0s = done.map(function (d) { return d.t0; }).filter(isFinite), t1s = done.map(function (d) { return d.t1; }).filter(isFinite);
    var mins = sure.map(function (d) { return d.min; }).filter(function (x) { return x != null; });
    var courts = {}; done.forEach(function (d) { if (d.court != null) courts[d.court] = (courts[d.court] || 0) + 1; });
    var mAward = function (r) { return r.items.length ? { match: r.items[0].id, matches: r.items.map(function (d) { return d.id; }), value: r.value } : null; };
    var tAward = function (r, min) { return r.items.length && (min == null || r.value >= min) ? { teams: r.items, value: r.value } : null; };
    var thr = topBy(sure, function (d) { return d.diff; }, false);
    if (thr.items.length > 1) thr.items = topBy(thr.items, function (d) { return d.total; }, true).items;
    var real = sure.filter(function (d) { return d.min != null && d.min >= MIN_REAL; });
    var awards = {
      perfect: tAward({ items: ids.filter(function (id) { return T[id].l === 0 && T[id].w >= 2; }), value: null }),
      dominant: tAward(topBy(ids.filter(function (id) { return T[id].games >= 2; }), function (id) { var t = T[id]; return t.pf + t.pa ? Math.round(t.pf / (t.pf + t.pa) * 1000) / 1000 : null; }, true)),
      bigwin: mAward(topBy(sure, function (d) { return d.diff; }, true)),
      thriller: mAward(thr),
      longest: mAward(topBy(real, function (d) { return d.min; }, true)),
      fastest: mAward(topBy(real, function (d) { return d.min; }, false)),
      streak: tAward(topBy(ids, function (id) { return T[id].best; }, true), 3),
    };
    if (awards.perfect && !awards.perfect.teams.length) awards.perfect = null;
    return {
      allDone: R.all.length > 0 && done.length === R.all.length, total: R.all.length, played: done.length,
      points: done.reduce(function (a, d) { return a + d.total; }, 0), close: sure.filter(function (d) { return d.diff <= 2; }).length, rough: done.length - sure.length,
      startAt: t0s.length ? Math.min.apply(null, t0s) : null, endAt: t1s.length ? Math.max.apply(null, t1s) : null,
      spanMin: t0s.length && t1s.length ? Math.round((Math.max.apply(null, t1s) - Math.min.apply(null, t0s)) / 60000) : null,
      avgMin: mins.length ? Math.floor(mins.reduce(function (a, x) { return a + x; }, 0) / mins.length) : null,
      courts: courts, teams: T, awards: awards,
    };
  }
  function myReview(setup, live, tid) {
    live = live || {};
    var team = (setup.teams || []).filter(function (t) { return t.id === tid; })[0];
    if (!team) return null;
    var done = reviewMatches(setup, live).done.filter(function (d) { return d.m.a === tid || d.m.b === tid; });
    var t = teamAgg(done)[tid] || { w: 0, l: 0, pf: 0, pa: 0, mins: 0, games: 0, best: 0 };
    var st = standings(setup, live, team.group), me = st.filter(function (r) { return r.team === tid; })[0];
    var won = done.filter(function (d) { return d.win === tid && !d.rough; }), lost = done.filter(function (d) { return d.lose === tid && !d.rough; });
    var b = topBy(won, function (d) { return d.diff; }, true), w = topBy(lost, function (d) { return d.diff; }, false);
    return { w: t.w, l: t.l, pf: t.pf, pa: t.pa, mins: t.mins, games: t.games, streak: t.best, rank: me ? me.rank : null, of: st.length, group: team.group,
      best: b.items.length ? { match: b.items[0].id, value: b.value } : null, worst: w.items.length ? { match: w.items[0].id, value: w.value } : null };
  }
  function leagueDone(setup, live) {
    var gs = predGroups(setup), d = 0, t = 0;
    (setup.matches || []).forEach(function (m) {
      if (gs.indexOf(String(m.group)) < 0 || (m.stage && m.stage !== 'league')) return;
      t++; var L = live && live[m.id]; if (L && L.status === 'done') d++;
    });
    return { done: d, total: t };
  }
  // 남은 리그 경기를 n번 굴려 조마다 1위 확률. 한 경기 이길 확률 = 두 팀 (승+1)/(경기+2) 비율. 끝난 조는 지금 1위가 1
  function champOdds(setup, live, opt) {
    opt = opt || {}; live = live || {};
    var n = opt.n || 2000, rand = rng(opt.seed == null ? 1 : opt.seed), out = {};
    predGroups(setup).forEach(function (gid) {
      var ms = (setup.matches || []).filter(function (m) { return String(m.group) === gid && (!m.stage || m.stage === 'league'); });
      var left = ms.filter(function (m) { var L = live[m.id]; return !L || L.status !== 'done'; });
      var cnt = {}; teamsOf(setup, gid).forEach(function (t) { cnt[t.id] = 0; });
      var base = standings(setup, live, gid), str = {};
      base.forEach(function (r) { str[r.team] = (r.w + 1) / (r.w + r.l + 2); });
      var runs = left.length ? n : 1;
      for (var k = 0; k < runs; k++) {
        var sim = Object.assign({}, live);
        left.forEach(function (m) {
          var pa = str[m.a] / (str[m.a] + str[m.b]), aw = rand() < pa, tg = m.target || 21;
          var lose = Math.max(0, Math.min(tg - 1, Math.round(tg * (0.45 + rand() * 0.45))));
          sim[m.id] = { status: 'done', score_a: aw ? tg : lose, score_b: aw ? lose : tg };
        });
        var top = standings(setup, sim, gid)[0];
        if (top) cnt[top.team]++;
      }
      out[gid] = {}; Object.keys(cnt).forEach(function (t) { out[gid][t] = cnt[t] / runs; });
    });
    return out;
  }
  // 12/16 김형준 "확률 없애고 내 예측 팀 순위를 상자로": 사람마다 조별 고른 팀의 지금 순위(그 조에 끝난 경기가 없으면 null)
  // 정렬: 아직 다 맞힐 수 있는 사람(odds 곱 > 0) 먼저 → 지금 1위 수 많은 순 → 순위 합 작은 순 → id
  function predRanks(setup, live, list, odds) {
    live = live || {};
    var gs = predGroups(setup), rk = {};
    gs.forEach(function (g) {
      var any = (setup.matches || []).some(function (m) { var L = live[m.id]; return String(m.group) === g && (!m.stage || m.stage === 'league') && L && L.status === 'done'; });
      rk[g] = {}; if (any) standings(setup, live, g).forEach(function (r) { rk[g][r.team] = r.rank; });
    });
    return (list || []).map(function (x) {
      var ranks = {}, hit = 0, sum = 0, p = 1;
      gs.forEach(function (g) {
        var r = (x.picks && rk[g][x.picks[g]]) || null; ranks[g] = r;
        if (r === 1) hit++; sum += r || 0;
        if (odds) p *= (odds[g] && odds[g][x.picks && x.picks[g]]) || 0;
      });
      return { p: x.p, picks: x.picks, ranks: ranks, hit: hit, sum: sum, alive: !odds || p > 0 };
    }).sort(function (a, b) { return (b.alive - a.alive) || (b.hit - a.hit) || (a.sum - b.sum) || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0); });
  }
  // 화면용: 끝난 경기가 그대로면 다시 굴리지 않음(점수 +1마다 다시 그려서)
  var oddsMemo = { s: null, k: null, v: null };
  function predOdds(setup, live) {
    live = live || {};
    var k = (setup.matches || []).map(function (m) { var L = live[m.id]; return L && L.status === 'done' ? m.id + ':' + L.score_a + ':' + L.score_b : ''; }).join('|');
    if (oddsMemo.s === setup && oddsMemo.k === k) return oddsMemo.v;
    var v = champOdds(setup, live, { n: 2000, seed: 1 });
    oddsMemo = { s: setup, k: k, v: v };
    return v;
  }
  // 사람마다 전부 맞힐 확률 = 조별 고른 팀 우승 확률의 곱. 높은 순, 같으면 id 순
  function predRank(odds, list) {
    var gs = Object.keys(odds || {});
    return (list || []).map(function (x) {
      var p = 1; gs.forEach(function (g) { p *= (odds[g] && odds[g][x.picks && x.picks[g]]) || 0; });
      return { p: x.p, picks: x.picks, prob: p, alive: p > 0 };
    }).sort(function (a, b) { return b.prob - a.prob || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0); });
  }


  // ===== 12/16 조 급수 색(김형준 "1조 랍스터 2조 소갈비 3조 닭갈비, 다승왕처럼 아이콘·테두리") =====
  // 다승왕과 같은 색: 캐비어·랍스터 빨강(g1) · 소갈비·양갈비 초록(g3) · 돼지갈비·닭갈비 분홍(g4). 급수 없는 조는 조 순서(g1~g4)
  var GRADES = ['돼지갈비', '캐비어', '랍스터', '소갈비', '양갈비', '닭갈비'];   // 긴 것 먼저
  var GRADE_G = { '캐비어': 1, '랍스터': 1, '소갈비': 3, '양갈비': 3, '돼지갈비': 4, '닭갈비': 4 };
  // 그 조 리그 경기가 하나라도 끝났나(12/16 디자인 검토: 경기 전엔 모두 공동 1위로 보여서 순위 대신 –)
  function groupStarted(setup, live, gid) {
    return (setup.matches || []).some(function (m) { var L = live && live[m.id]; return String(m.group) === String(gid) && !isPo(m) && L && L.status === 'done'; });
  }
  function gradeOf(name) { for (var i = 0; i < GRADES.length; i++) if (String(name || '').indexOf(GRADES[i]) >= 0) return GRADES[i]; return null; }
  function groupColor(setup, gid) {
    var gs = (setup && setup.groups) || [], i = gs.map(function (g) { return g.id; }).indexOf(gid), k = i >= 0 ? gradeOf(gs[i].name) : null;
    return 'var(--tq-g' + (k ? GRADE_G[k] : (i < 0 ? 0 : i % 4) + 1) + ')';
  }

  return { roundRobin: roundRobin, scheduleMatches: scheduleMatches, estimateStarts: estimateStarts, parseRoster: parseRoster, defaultMode: defaultMode, COST: COST,
    groupMatches: groupMatches, applyPoint: applyPoint, finalScoreError: finalScoreError, earlyScoreError: earlyScoreError, standings: standings, buildPlayoff: buildPlayoff, tBoard: tBoard, courtQueue: courtQueue, sameCourtNext: sameCourtNext, nextFixed: nextFixed, whyOf: whyOf, entStatus: entStatus, pullable: pullable, moveInQueue: moveInQueue, PO_FORMATS: PO_FORMATS, FORMAT_NAME: FORMAT_NAME, isPo: isPo, stageName: stageName, cycleMin: cycleMin, myNext: myNext, closeLevel: closeLevel, leagueStart: leagueStart, refreshStarts: refreshStarts, gCourts: gCourts, myQueue: myQueue, moveToCourt: moveToCourt, staffFocus: staffFocus, groupNext: groupNext, review: review, myReview: myReview, roughMatch: roughMatch,
    predGroups: predGroups, maskName: maskName, leagueDone: leagueDone, champOdds: champOdds, predOdds: predOdds, predRank: predRank, predRanks: predRanks, gradeOf: gradeOf, groupColor: groupColor, groupStarted: groupStarted };
})();
if (typeof module !== 'undefined') module.exports = Tourney;
