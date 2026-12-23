// 뚱뚱배 순수 함수 테스트 (node tourney.test.js) — 구현 전에 작성 (명세 v2 10장, 1차 범위)
const assert = require('assert');
let T;
try { T = require('./tourney.js'); } catch (e) { T = {}; }

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}
const need = f => { assert.strictEqual(typeof T[f], 'function', f + ' 없음'); return T[f]; };
const key = (x, y) => [x, y].sort().join('|');

// ---- roundRobin: 원형 순환으로 모든 팀 쌍 ----
console.log('roundRobin');
test('4팀 1바퀴 = 6경기, 모든 쌍이 한 번씩', () => {
  const ps = need('roundRobin')(['t1', 't2', 't3', 't4'], 1);
  assert.strictEqual(ps.length, 6);
  assert.strictEqual(new Set(ps.map(p => key(p[0], p[1]))).size, 6);
});
test('5팀(홀수) 1바퀴 = 10경기, 자기 자신과의 경기 없음', () => {
  const ps = need('roundRobin')(['a', 'b', 'c', 'd', 'e'], 1);
  assert.strictEqual(ps.length, 10);
  assert.ok(ps.every(p => p[0] !== p[1] && p[0] && p[1]));
  assert.strictEqual(new Set(ps.map(p => key(p[0], p[1]))).size, 10);
});
test('6팀 2바퀴 = 30경기, 쌍마다 정확히 두 번', () => {
  const ps = need('roundRobin')(['a', 'b', 'c', 'd', 'e', 'f'], 2);
  assert.strictEqual(ps.length, 30);
  const c = {}; ps.forEach(p => { const k = key(p[0], p[1]); c[k] = (c[k] || 0) + 1; });
  assert.ok(Object.values(c).every(v => v === 2));
});
test('팀이 1개 이하면 경기 없음', () => {
  assert.deepStrictEqual(need('roundRobin')(['a'], 1), []);
  assert.deepStrictEqual(need('roundRobin')([], 1), []);
});

// ---- scheduleMatches: 코트·순서 배정 (도착 시각 포함) ----
console.log('scheduleMatches');
// 팀 = 두 사람. 엔트런트 arrive는 시작 기준 분(null이면 시작부터)
function mkGroup(gid, nTeams, courts, prefix) {
  const teams = [], entrants = {};
  for (let i = 0; i < nTeams; i++) {
    const e1 = prefix + i + 'x', e2 = prefix + i + 'y';
    entrants[e1] = { arrive: null }; entrants[e2] = { arrive: null };
    teams.push({ id: prefix + i, group: gid, players: [e1, e2] });
  }
  return { group: { id: gid, courts }, teams, entrants };
}
function mkInput(specs, slotMinutes) {
  const groups = [], teams = [], entrants = {}, matches = [];
  specs.forEach(s => {
    const g = mkGroup(s.id, s.n, s.courts, s.id);
    groups.push(g.group); teams.push(...g.teams); Object.assign(entrants, g.entrants);
    T.roundRobin(g.teams.map(t => t.id), s.laps || 1).forEach((p, i) => matches.push({ id: s.id + 'm' + i, group: s.id, a: p[0], b: p[1] }));
  });
  return { groups, teams, entrants, matches, settings: { slotMinutes: slotMinutes || 15, seed: 7 } };
}
function check(input, out) {
  const teamOf = {}; input.teams.forEach(t => { teamOf[t.id] = t; });
  const gOf = {}; input.groups.forEach(g => { gOf[g.id] = g; });
  const byId = {}; input.matches.forEach(m => { byId[m.id] = m; });
  const placed = out.matches;
  assert.strictEqual(placed.length, input.matches.length, '모든 경기가 한 번씩 배정돼야 함');
  assert.strictEqual(new Set(placed.map(p => p.id)).size, input.matches.length);
  const cell = {}, atSlot = {};
  placed.forEach(p => {
    const m = byId[p.id];
    assert.ok(gOf[m.group].courts.includes(p.court), p.id + ' 가 조 코트가 아닌 ' + p.court + ' 에 배정');
    const ck = p.court + '@' + p.seq;
    assert.ok(!cell[ck], '같은 코트 같은 순서에 두 경기: ' + ck); cell[ck] = 1;
    [m.a, m.b].forEach(tid => teamOf[tid].players.forEach(e => {
      const k = e + '@' + p.seq;
      assert.ok(!atSlot[k], e + ' 가 같은 시간(' + p.seq + ')에 두 코트'); atSlot[k] = 1;
      const arr = input.entrants[e].arrive;
      if (arr != null) assert.ok(p.seq * input.settings.slotMinutes >= arr, e + ' 도착(' + arr + '분) 전 순서 ' + p.seq + ' 에 배정');
    }));
  });
  return placed;
}
test('한 조 5팀·코트 1개: 모든 경기 배정, 겹침 없음, 순서는 0부터 빈칸 없이', () => {
  const input = mkInput([{ id: 'L', n: 5, courts: [1] }]);
  const out = need('scheduleMatches')(input);
  const placed = check(input, out);
  assert.deepStrictEqual(placed.map(p => p.seq).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});
test('세 조 · 코트 3개(조마다 1코트): 사람 겹침 없이 각 조 코트에만', () => {
  const input = mkInput([{ id: 'L', n: 4, courts: [1] }, { id: 'S', n: 5, courts: [2] }, { id: 'C', n: 4, courts: [3], laps: 2 }]);
  check(input, need('scheduleMatches')(input));
});
test('한 조가 코트 2개를 쓰면 두 코트에 나눠서, 같은 팀이 같은 시간 두 코트에 없음', () => {
  const input = mkInput([{ id: 'S', n: 6, courts: [2, 3] }]);
  const out = need('scheduleMatches')(input);
  const placed = check(input, out);
  assert.ok(placed.some(p => p.court === 2) && placed.some(p => p.court === 3), '두 코트를 다 써야 함');
});
test('늦게 오는 사람: 그 팀 경기는 도착 뒤 순서에만 (45분 도착 · 15분 경기 → 순서 3 이후)', () => {
  const input = mkInput([{ id: 'L', n: 5, courts: [1] }]);
  input.entrants['L0y'].arrive = 45;
  const out = need('scheduleMatches')(input);
  const placed = check(input, out);
  const t0 = placed.filter(p => { const m = input.matches.find(x => x.id === p.id); return m.a === 'L0' || m.b === 'L0'; });
  assert.ok(t0.every(p => p.seq >= 3), 'L0 경기가 도착 전에 있음: ' + t0.map(p => p.seq));
});
test('같은 팀 3연속 출전 없음 (5팀·코트 1개, 늦는 사람 없음)', () => {
  const input = mkInput([{ id: 'L', n: 5, courts: [1] }]);
  const placed = need('scheduleMatches')(input).matches.slice().sort((a, b) => a.seq - b.seq);
  const teamsAt = placed.map(p => { const m = input.matches.find(x => x.id === p.id); return [m.a, m.b]; });
  for (let i = 2; i < teamsAt.length; i++) {
    const three = teamsAt[i].filter(t => teamsAt[i - 1].includes(t) && teamsAt[i - 2].includes(t));
    assert.deepStrictEqual(three, [], '순서 ' + (i - 2) + '~' + i + ' 3연속: ' + three);
  }
});
test('연속 출전은 경고 목록에 kind: consecutive 로 (팀 id 포함)', () => {
  // 3팀·코트 1개면 3경기 모두 두 팀씩이라 연속 출전을 피할 수 없음
  const input = mkInput([{ id: 'L', n: 3, courts: [1] }]);
  const out = need('scheduleMatches')(input);
  check(input, out);
  assert.ok(Array.isArray(out.warnings), 'warnings 배열 없음');
  const w = out.warnings.filter(x => x.kind === 'consecutive');
  assert.ok(w.length >= 1 && w.every(x => x.team), '연속 출전 경고가 없음');
});
test('같은 입력·같은 seed면 같은 결과 (다시 눌러도 대진이 안 바뀜)', () => {
  const input = mkInput([{ id: 'L', n: 5, courts: [1] }, { id: 'S', n: 4, courts: [2] }]);
  const a = JSON.stringify(need('scheduleMatches')(input).matches);
  const b = JSON.stringify(need('scheduleMatches')(input).matches);
  assert.strictEqual(a, b);
});

// ---- estimateStarts: 'N경기' 번호 대신 예상 시작 시각 ----
console.log('estimateStarts');
test('17:30 시작 · 15분 경기: 순서 0 → 17:30, 순서 3 → 18:15 (KST 기준 ISO)', () => {
  const r = need('estimateStarts')([{ id: 'a', seq: 0 }, { id: 'b', seq: 3 }], { startAt: '2026-12-18T17:30:00+09:00', slotMinutes: 15 });
  assert.strictEqual(new Date(r.a).toISOString(), '2026-12-18T08:30:00.000Z');
  assert.strictEqual(new Date(r.b).toISOString(), '2026-12-18T09:15:00.000Z');
});

// ---- parseRoster: 밴드 참가신청서 명단 → 회원 매칭·게스트·급수 ----
console.log('parseRoster');
const players = [{ id: 'p1', name: '박기욱' }, { id: 'p2', name: '심현철' }, { id: 'p3', name: '조영재' }, { id: 'p9', name: '쉬는사람', active: false }];
test('"박기욱(닭갈비), 심현철, 코치김(게스트)": 회원 2명 매칭, 급수 읽기, 없는 이름은 게스트', () => {
  const r = need('parseRoster')('박기욱(닭갈비), 심현철, 코치김(게스트)', players);
  assert.deepStrictEqual(r.entrants.map(e => [e.name, e.player_id, e.grade]), [['박기욱', 'p1', '닭갈비'], ['심현철', 'p2', null], ['코치김', null, '게스트']]);
});
test('줄바꿈·번호 목록도 읽고, 같은 이름 두 번이면 한 번만 + dup에 표시', () => {
  const r = need('parseRoster')('1. 조영재(캐비어)\n2) 박기욱\n박기욱(닭갈비)', players);
  assert.deepStrictEqual(r.entrants.map(e => e.name), ['조영재', '박기욱']);
  assert.deepStrictEqual(r.dup, ['박기욱']);
  assert.strictEqual(r.entrants[0].grade, '캐비어');
});
test('쉬는 회원(active:false)은 매칭하지 않고 게스트로', () => {
  const r = need('parseRoster')('쉬는사람(소갈비)', players);
  assert.strictEqual(r.entrants[0].player_id, null);
});

// ---- defaultMode: 처음 열 때 [다승왕 | 뚱뚱배] 중 어느 쪽 ----
console.log('defaultMode');
const tours = [{ id: 't1', date: '2026-12-18', status: 'published', published_on: '2026-12-04' }];
test('공개 전날·공개일·대회 날·대회 다음 날·그다음 날 경계', () => {
  const f = need('defaultMode');
  assert.strictEqual(f(tours, '2026-12-03'), 'dsw');
  assert.strictEqual(f(tours, '2026-12-04'), 'tdd');
  assert.strictEqual(f(tours, '2026-12-18'), 'tdd');
  assert.strictEqual(f(tours, '2026-12-19'), 'tdd');
  assert.strictEqual(f(tours, '2026-12-20'), 'dsw');
});
test('초안(draft) 대회만 있으면 다승왕', () => {
  assert.strictEqual(need('defaultMode')([{ id: 't', date: '2026-12-18', status: 'draft', published_on: null }], '2026-12-18'), 'dsw');
});

// ================= 2026-12-01: 시드(조)별 대진 번호 · 경기 진행 보드 · 점수 · 순위 · 플레이오프 =================
// 설정(setup): { groups:[{id,name,format:'league'|'league2'|'league_po',target,poTarget,handicap}],
//   entrants:[{id, player_id|null, guest|null, arrive(시작 기준 분)|null}], teams:[{id, group, e:[엔트런트 2]}],
//   matches:[{id, group, stage:'league'|'sf'|'final'|'third', no, a, b, start_a, start_b, target}] }
// 진행 상태(live): { [match id]: {status:'playing'|'done', court, score_a, score_b, finished_at(ms)} }
function mkSetup(spec) {
  const groups = [], entrants = [], teams = [];
  spec.forEach(g => {
    groups.push({ id: g.id, name: g.id + '시드', format: g.format || 'league', target: 21, poTarget: g.poTarget || 21, handicap: g.handicap == null ? 3 : g.handicap });
    for (let i = 0; i < g.n; i++) {
      const a = g.id + i + 'x', b = g.id + i + 'y';
      entrants.push({ id: a, player_id: 'p' + a, guest: null, arrive: (g.late && g.late[i]) || null });
      entrants.push({ id: b, player_id: i === 0 && g.guest ? null : 'p' + b, guest: i === 0 && g.guest ? '게스트' : null, arrive: null });
      teams.push({ id: g.id + 't' + i, group: g.id, e: [a, b] });
    }
  });
  return { groups, entrants, teams, matches: [] };
}

console.log('groupMatches');
test('시드마다 리그 대진을 만들고 번호를 1부터 매김 (4팀 1바퀴 6경기, 2바퀴 12경기)', () => {
  const s = mkSetup([{ id: '1', n: 4 }, { id: '4', n: 4, format: 'league2' }]);
  const ms = need('groupMatches')(s, { slotMinutes: 15, seed: 3 });
  const g1 = ms.filter(m => m.group === '1'), g4 = ms.filter(m => m.group === '4');
  assert.strictEqual(g1.length, 6); assert.strictEqual(g4.length, 12);
  assert.deepStrictEqual(g1.map(m => m.no).sort((x, y) => x - y), [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(g4.map(m => m.no).sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(ms.every(m => m.stage === 'league' && m.target === 21 && m.start_a === 0 && m.start_b === 0));
  assert.strictEqual(new Set(ms.map(m => m.id)).size, ms.length, 'id 겹침 없음');
  assert.strictEqual(new Set(g1.map(m => [m.a, m.b].sort().join('|'))).size, 6, '1바퀴는 쌍마다 한 번');
});
test('늦게 오는 사람 팀의 경기는 앞 번호에 오지 않음 (45분 도착 · 15분 경기 → 4번째부터)', () => {
  const s = mkSetup([{ id: '1', n: 5, late: { 0: 45 } }]);
  const ms = need('groupMatches')(s, { slotMinutes: 15, seed: 1 });
  ms.filter(m => m.a === '1t0' || m.b === '1t0').forEach(m => assert.ok(m.no >= 4, m.id + ' 가 ' + m.no + '번째'));
});
test('같은 설정·같은 seed면 같은 번호 (다시 눌러도 안 바뀜)', () => {
  const s = mkSetup([{ id: '2', n: 5 }]);
  assert.deepStrictEqual(T.groupMatches(s, { seed: 9 }), T.groupMatches(s, { seed: 9 }));
});
test('리그→플레이오프 조도 처음엔 리그 경기만 (플레이오프는 리그가 끝난 뒤 buildPlayoff)', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po' }]);
  assert.ok(need('groupMatches')(s, {}).every(m => m.stage === 'league'));
});

console.log('applyPoint / finalScoreError');
test('한 점씩: +1·−1, 시작 점수 밑으로 안 내려감, 목표 점수에서 끝남(듀스 없음)', () => {
  const ap = need('applyPoint'), m = { target: 21, start_a: 3, start_b: 0 };
  assert.deepStrictEqual(ap(m, { score_a: 3, score_b: 0 }, 'b', 1), { score_a: 3, score_b: 1, ended: false });
  assert.deepStrictEqual(ap(m, { score_a: 3, score_b: 0 }, 'a', -1), { score_a: 3, score_b: 0, ended: false }, '핸디 3점 밑으로 X');
  assert.deepStrictEqual(ap(m, { score_a: 20, score_b: 20 }, 'a', 1), { score_a: 21, score_b: 20, ended: true }, '20:20에서도 21이면 끝');
  assert.deepStrictEqual(ap(m, { score_a: 21, score_b: 20 }, 'b', 1), { score_a: 21, score_b: 20, ended: true }, '끝난 뒤엔 더 안 올라감');
  assert.deepStrictEqual(ap(m, { score_a: 21, score_b: 20 }, 'a', -1), { score_a: 20, score_b: 20, ended: false }, '끝난 뒤 −1은 됨(잘못 누름)');
  assert.throws(() => ap(m, { score_a: 3, score_b: 0 }, 'c', 1), /bad_side/);
  assert.throws(() => ap(m, { score_a: 3, score_b: 0 }, 'a', 2), /bad_delta/);
});
test('최종 점수 검사: 21:19 OK / 22:20·21:21·20:18 거부 / 3:0 핸디 팀이 2점 거부 / 15점 플레이오프', () => {
  const fe = need('finalScoreError'), z = { target: 21, start_a: 0, start_b: 0 };
  assert.strictEqual(fe(z, 21, 19), null);
  assert.strictEqual(fe(z, 19, 21), null);
  [[22, 20], [21, 21], [20, 18], [21, -1], [21.5, 3]].forEach(([a, b]) => assert.ok(fe(z, a, b), a + ':' + b + ' 는 거부'));
  assert.ok(fe({ target: 21, start_a: 3, start_b: 0 }, 2, 21), '3:0 시작 팀이 2점은 불가');
  assert.strictEqual(fe({ target: 21, start_a: 3, start_b: 0 }, 3, 21), null);
  assert.strictEqual(fe({ target: 15, start_a: 0, start_b: 0 }, 15, 13), null);
});

console.log('standings');
function play(setup, results) { // results: [[a팀, b팀, a점수, b점수]]
  const live = {};
  results.forEach((r, i) => {
    const id = 'r' + setup.matches.length;
    setup.matches.push({ id, group: setup.teams.find(t => t.id === r[0]).group, stage: 'league', no: setup.matches.length + 1, a: r[0], b: r[1], start_a: 0, start_b: 0, target: 21 });
    live[id] = { status: 'done', score_a: r[2], score_b: r[3] };
  });
  return live;
}
const LEAGUE4 = t => [[t(0), t(1), 21, 10], [t(0), t(2), 21, 11], [t(0), t(3), 21, 12], [t(1), t(2), 21, 13], [t(1), t(3), 21, 14], [t(2), t(3), 21, 15]];
test('순위: 승 → 득실 → 2팀 같으면 승자승, 전적·득실 계산 (시안 소갈비 조 숫자)', () => {
  const s = mkSetup([{ id: '2', n: 5 }]); const t = i => '2t' + i;
  const live = play(s, [[t(0), t(1), 21, 18], [t(0), t(2), 16, 21], [t(0), t(3), 21, 12], [t(1), t(2), 21, 15], [t(1), t(4), 21, 17], [t(2), t(4), 19, 21], [t(3), t(4), 21, 9]]);
  const st = need('standings')(s, live, '2');
  assert.deepStrictEqual(st.map(r => r.team), [t(0), t(1), t(3), t(2), t(4)]);
  assert.deepStrictEqual(st.map(r => [r.w, r.l, r.diff]), [[2, 1, 7], [2, 1, 7], [1, 1, 3], [1, 2, -3], [1, 2, -14]]);
  assert.strictEqual(st[0].tie, 'h2h', '1위는 승자승으로 갈림 표시');
  assert.deepStrictEqual(st.map(r => r.rank), [1, 2, 3, 4, 5]);
});
test('3팀이 승·득실까지 같으면 다득점, 그래도 같으면 같은 순위 + 추첨 필요 표시, 돼장 추첨 순서를 넣으면 그대로', () => {
  const s = mkSetup([{ id: '3', n: 3 }]); const t = i => '3t' + i;
  const live = play(s, [[t(0), t(1), 21, 19], [t(1), t(2), 21, 19], [t(2), t(0), 21, 19]]);
  const st = T.standings(s, live, '3');
  assert.ok(st.every(r => r.w === 1 && r.diff === 0 && r.rank === 1 && r.tie === 'lot'));
  const st2 = T.standings(s, live, '3', { lots: [t(2), t(0), t(1)] });
  assert.deepStrictEqual(st2.map(r => [r.team, r.rank]), [[t(2), 1], [t(0), 2], [t(1), 3]]);
});
test('다득점으로 갈리는 경우 (승·득실 같고 승자승 없음)', () => {
  const s = mkSetup([{ id: '3', n: 4 }]); const t = i => '3t' + i;
  // t0·t1 둘 다 1승 1패 득실 0, 맞대결 없음. t1 득점 40, t0 득점 38 → 팀 목록에선 t0이 앞이지만 다득점으로 t1이 위
  const live = play(s, [[t(1), t(2), 21, 19], [t(3), t(1), 21, 19], [t(0), t(2), 21, 19], [t(3), t(0), 19, 17]]);
  const st = T.standings(s, live, '3');
  const i0 = st.findIndex(r => r.team === t(0)), i1 = st.findIndex(r => r.team === t(1));
  assert.ok(i1 < i0 && st[i1].tie === 'pf', '다득점으로 t1 위');
});
test('진행 중·안 한 경기는 순위에 안 들어감, 경기 없는 팀도 0승 0패로 나옴', () => {
  const s = mkSetup([{ id: '1', n: 3 }]); const t = i => '1t' + i;
  const live = play(s, [[t(0), t(1), 21, 10]]);
  s.matches.push({ id: 'x', group: '1', stage: 'league', no: 9, a: t(1), b: t(2), start_a: 0, start_b: 0, target: 21 });
  live.x = { status: 'playing', score_a: 15, score_b: 2 };
  const st = T.standings(s, live, '1');
  const r1 = st.find(r => r.team === t(1)), r2 = st.find(r => r.team === t(2));
  assert.deepStrictEqual([r1.w, r1.l, r1.diff], [0, 1, -11]);
  assert.deepStrictEqual([r2.w, r2.l, r2.diff], [0, 0, 0]);
});
test('플레이오프 경기는 리그 순위에 안 섞임', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po' }]); const t = i => '1t' + i;
  const live = play(s, LEAGUE4(t));
  s.matches.push({ id: 'sfx', group: '1', stage: 'sf', no: 7, a: t(3), b: t(0), start_a: 0, start_b: 3, target: 21 });
  live.sfx = { status: 'done', score_a: 21, score_b: 5 };
  assert.deepStrictEqual(T.standings(s, live, '1').map(r => r.team), [t(0), t(1), t(2), t(3)]);
});

console.log('buildPlayoff');
test('리그 끝나면 4강 1위-4위·2위-3위, 순위 높은 팀이 핸디로 시작, 목표 점수는 poTarget', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po', handicap: 3, poTarget: 15 }]); const t = i => '1t' + i;
  const live = play(s, LEAGUE4(t));
  const po = need('buildPlayoff')(s, live, '1');
  assert.strictEqual(po.length, 2);
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b, po[0].start_a, po[0].start_b, po[0].target], ['sf', t(0), t(3), 3, 0, 15]);
  assert.deepStrictEqual([po[1].stage, po[1].a, po[1].b, po[1].start_a, po[1].start_b], ['sf', t(1), t(2), 3, 0]);
  assert.ok(po.every(m => m.no > 6), '번호는 리그 다음부터');
});
test('리그가 덜 끝났거나, 리그만 하는 조거나, 4팀 미만이면 플레이오프 없음', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po' }, { id: '2', n: 4 }, { id: '3', n: 3, format: 'league_po' }]);
  const live = play(s, [['1t0', '1t1', 21, 10]]);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '1'), []);
  Object.assign(live, play(s, LEAGUE4(i => '2t' + i)));
  assert.deepStrictEqual(T.buildPlayoff(s, live, '2'), [], '리그만 하는 조');
  Object.assign(live, play(s, [['3t0', '3t1', 21, 1], ['3t0', '3t2', 21, 2], ['3t1', '3t2', 21, 3]]));
  assert.deepStrictEqual(T.buildPlayoff(s, live, '3'), [], '3팀');
});
test('순위에 추첨이 필요한 동률이 남아 있으면 플레이오프를 안 만듦(돼장이 추첨 순서를 넣으면 만듦)', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po' }]); const t = i => '1t' + i;
  // t0·t1·t2 서로 1승씩 21:19, 모두 t3에게 이김 → 3팀 동률
  const live = play(s, [[t(0), t(1), 21, 19], [t(1), t(2), 21, 19], [t(2), t(0), 21, 19], [t(0), t(3), 21, 10], [t(1), t(3), 21, 10], [t(2), t(3), 21, 10]]);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '1'), []);
  assert.strictEqual(T.buildPlayoff(s, live, '1', { lots: [t(1), t(2), t(0)] }).length, 2);
});
test('4강 둘 다 끝나면 결승(이긴 팀끼리)·3·4위전(진 팀끼리), 핸디는 리그 순위 높은 쪽, 이미 만든 건 다시 안 만듦', () => {
  const s = mkSetup([{ id: '1', n: 4, format: 'league_po', handicap: 3 }]); const t = i => '1t' + i;
  const live = play(s, LEAGUE4(t));
  const sf = T.buildPlayoff(s, live, '1'); s.matches.push(...sf);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '1'), [], '4강 진행 중엔 결승 없음');
  live[sf[0].id] = { status: 'done', score_a: 21, score_b: 14 };   // 1위 승
  live[sf[1].id] = { status: 'done', score_a: 19, score_b: 21 };   // 3위 승
  const fin = T.buildPlayoff(s, live, '1');
  const f = fin.find(m => m.stage === 'final'), th = fin.find(m => m.stage === 'third');
  assert.deepStrictEqual([f.a, f.b, f.start_a, f.start_b], [t(0), t(2), 3, 0]);
  assert.deepStrictEqual([th.a, th.b, th.start_a, th.start_b], [t(1), t(3), 3, 0]);
  s.matches.push(...fin);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '1'), []);
});

console.log('tBoard');
function boardSetup() {
  const s = mkSetup([{ id: '1', n: 3 }, { id: '2', n: 3, guest: true }]);
  const t = (g, i) => g + 't' + i;
  s.matches = [
    { id: 'a1', group: '1', no: 1, a: t(1, 0), b: t(1, 1) }, { id: 'a2', group: '1', no: 2, a: t(1, 0), b: t(1, 2) }, { id: 'a3', group: '1', no: 3, a: t(1, 1), b: t(1, 2) },
    { id: 'b1', group: '2', no: 1, a: t(2, 0), b: t(2, 1) }, { id: 'b2', group: '2', no: 2, a: t(2, 1), b: t(2, 2) }, { id: 'b3', group: '2', no: 3, a: t(2, 0), b: t(2, 2) }
  ].map(m => Object.assign({ stage: 'league', start_a: 0, start_b: 0, target: 21 }, m));
  return s;
}
test('코트 칸 · 바로 가능은 번호 오름차순(같은 번호면 시드 순) · 코트에 있는 사람의 경기는 지금 못 함(이유: 몇 코트)', () => {
  const s = boardSetup();
  const b = need('tBoard')(s, { a1: { status: 'playing', court: 2, score_a: 3, score_b: 2 } }, {}, { courts: [1, 2, 3], now: 0 });
  assert.deepStrictEqual(b.courts.map(c => [c.no, c.m ? c.m.id : null]), [[1, null], [2, 'a1'], [3, null]]);
  assert.deepStrictEqual(b.ready.map(r => r.m.id), ['b1', 'b2', 'b3']);
  assert.deepStrictEqual(b.blocked.map(x => x.m.id), ['a2', 'a3']);
  assert.deepStrictEqual(b.blocked[0].why[0], { kind: 'playing', team: '1t0', court: 2 });
  assert.deepStrictEqual(b.freeCourts, [1, 3]);
});
test('늦음·레슨·오늘 못 함(availability)인 회원이 있으면 지금 못 함, 게스트는 해당 없음', () => {
  const s = boardSetup(); s.matches.reverse();   // 배열 순서가 아니라 번호·시드 순으로 정렬되는지
  const b = T.tBoard(s, {}, { p11x: { status: 'late', until: null }, p20x: { status: 'out' } }, { courts: [1, 2, 3], now: 0 });
  assert.deepStrictEqual(b.ready.map(r => r.m.id), ['a2', 'b2'], '번호 같으면 시드 순');
  const why = id => b.blocked.find(x => x.m.id === id).why;
  assert.deepStrictEqual(why('a3')[0], { kind: 'away', player: 'p11x', status: 'late', until: null });
  assert.ok(why('b1').some(w => w.kind === 'away' && w.player === 'p20x'));
});
test('끝난 경기는 완료로, 방금 끝낸 팀은 restMs 안이면 경고(기본) 또는 restBlock이면 지금 못 함', () => {
  const s = boardSetup();
  const live = { a1: { status: 'done', score_a: 21, score_b: 15, finished_at: 1000 } };
  const b = T.tBoard(s, live, {}, { courts: [1, 2, 3], now: 1000 + 60000, restMs: 3 * 60000 });
  assert.deepStrictEqual(b.done.map(m => m.id), ['a1']);
  const a2 = b.ready.find(r => r.m.id === 'a2');
  assert.ok(a2 && a2.warn && a2.warn[0].kind === 'rest' && a2.warn[0].team === '1t0', '기본은 바로 가능 + 쉬는 중 경고');
  const b2 = T.tBoard(s, live, {}, { courts: [1, 2, 3], now: 1000 + 60000, restMs: 3 * 60000, restBlock: true });
  assert.ok(b2.blocked.some(x => x.m.id === 'a2' && x.why[0].kind === 'rest'));
  const b3 = T.tBoard(s, live, {}, { courts: [1, 2, 3], now: 1000 + 5 * 60000, restMs: 3 * 60000, restBlock: true });
  assert.ok(b3.ready.some(r => r.m.id === 'a2' && !r.warn), '쉬는 시간이 지나면 다시 바로 가능');
});
test('바로 가능 맨 위를 빈 코트 추천으로 (빈 코트가 없으면 추천 없음)', () => {
  const s = boardSetup();
  const b = T.tBoard(s, {}, {}, { courts: [1], now: 0 });
  assert.strictEqual(b.suggest && b.suggest.m.id, 'a1');
  assert.strictEqual(b.suggest.court, 1);
  const full = T.tBoard(s, { b2: { status: 'playing', court: 1, score_a: 0, score_b: 0 } }, {}, { courts: [1], now: 0 });
  assert.strictEqual(full.suggest, null);
});

test('리뷰 반영(12/1): 시간이 지난 레슨(away)은 자동으로 풀림, 늦음·못 옴은 그대로', () => {
  const s = boardSetup();
  const b = T.tBoard(s, {}, { p11x: { status: 'away', until: 500 }, p12x: { status: 'late', until: 500 } }, { courts: [1], now: 1000 });
  assert.ok(!b.blocked.some(x => x.why.some(w => w.player === 'p11x')), '레슨 끝 시각이 지나면 다시 가능');
  assert.ok(b.blocked.some(x => x.why.some(w => w.player === 'p12x')), '늦음은 본인·도우미가 지울 때까지');
  const b2 = T.tBoard(s, {}, { p11x: { status: 'away', until: 5000 } }, { courts: [1], now: 1000 });
  assert.ok(b2.blocked.some(x => x.why.some(w => w.player === 'p11x')), '아직 레슨 중');
});
test('리뷰 반영(12/1): 도착 시각(arrive, 시작부터 몇 분)이 아직이면 지금 못 함 — 게스트도', () => {
  const s = boardSetup();
  s.entrants.find(e => e.id === '20y').arrive = 40;   // 2시드 0팀 게스트, 시작 40분 뒤 도착
  const start = 100000;
  const b = T.tBoard(s, {}, {}, { courts: [1], now: start + 30 * 60000, startMs: start });
  const w = b.blocked.find(x => x.m.id === 'b1');
  assert.ok(w, 'b1(2t0) 지금 못 함');
  assert.deepStrictEqual(w.why[0], { kind: 'arrive', entrant: '20y', at: start + 40 * 60000 });
  const b2 = T.tBoard(s, {}, {}, { courts: [1], now: start + 40 * 60000, startMs: start });
  assert.ok(b2.ready.some(r => r.m.id === 'b1'), '도착 시각이 되면 바로 가능');
  const b3 = T.tBoard(s, {}, {}, { courts: [1], now: 0 });
  assert.ok(b3.ready.some(r => r.m.id === 'b1'), 'startMs를 안 주면 도착 시각은 안 봄');
});
test('리뷰 반영(12/1): 설정에서 뺀 코트라도 경기가 진행 중이면 코트 칸에 남김', () => {
  const s = boardSetup();
  const b = T.tBoard(s, { a1: { status: 'playing', court: 4, score_a: 0, score_b: 0 } }, {}, { courts: [1, 2], now: 0 });
  assert.deepStrictEqual(b.courts.map(c => [c.no, c.m ? c.m.id : null]), [[1, null], [2, null], [4, 'a1']]);
  assert.deepStrictEqual(b.freeCourts, [1, 2]);
});

// ===== 12/18 대진 (2026-12-08): 계단식 · 6강 · 스페셜 · 코트별 고정 순서 =====
// 앞 번호 팀이 항상 이기는 리그 → 순위 = t0, t1, t2 ...
const RANKED = (t, n) => { const r = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) r.push([t(i), t(j), 21, 10 + j]); return r; };
const doneAs = (live, m, a, b) => { live[m.id] = { status: 'done', score_a: a, score_b: b }; };
console.log('계단식 플레이오프 (ladder)');
test('5팀 리그 끝 → 4위 vs 5위(4위 +3)만 먼저, 번호는 리그 다음', () => {
  const s = mkSetup([{ id: '2', n: 5, format: 'ladder', handicap: 3 }]); const t = i => '2t' + i;
  const live = play(s, RANKED(t, 5));
  const po = T.buildPlayoff(s, live, '2');
  assert.strictEqual(po.length, 1);
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b, po[0].start_a, po[0].start_b, po[0].no], ['l1', t(3), t(4), 3, 0, 11]);
});
test('12/17 계단식 상위 N팀만(group.poTeams, 돼장 "6팀 중 상위 5팀 계단식, 5위 vs 4위부터"): 6팀이어도 l1 = 4위(+3) vs 5위, 4칸으로 끝, 6위는 리그에서 끝', () => {
  const s = mkSetup([{ id: '3', n: 6, format: 'ladder', handicap: 3 }]); s.groups[0].poTeams = 5; const t = i => '3t' + i;
  const live = play(s, RANKED(t, 6));
  let po = T.buildPlayoff(s, live, '3');
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b, po[0].start_a], ['l1', t(3), t(4), 3], '5위(t4)·4위(t3)부터, 6위(t5) 없음');
  s.matches.push(...po); doneAs(live, po[0], 21, 15);
  for (let k = 2; k <= 4; k++) { po = T.buildPlayoff(s, live, '3'); assert.strictEqual(po[0].stage, 'l' + k); s.matches.push(...po); doneAs(live, po[0], 21, 15); }
  assert.deepStrictEqual(T.buildPlayoff(s, live, '3'), [], '4칸으로 끝(l5 없음)');
  const s2 = mkSetup([{ id: '3', n: 6, format: 'ladder', handicap: 3 }]); const live2 = play(s2, RANKED(t, 6));
  assert.deepStrictEqual(T.buildPlayoff(s2, live2, '3').map(m => [m.a, m.b]), [[t(4), t(5)]], 'poTeams 없으면 전원(예전 그대로)');
});
test('계단 한 칸씩: 이긴 팀이 다음 순위 팀과(위 순위 +3), 4칸 뒤 끝, 이미 만든 칸은 다시 안 만듦', () => {
  const s = mkSetup([{ id: '2', n: 5, format: 'ladder', handicap: 3 }]); const t = i => '2t' + i;
  const live = play(s, RANKED(t, 5));
  let po = T.buildPlayoff(s, live, '2'); s.matches.push(...po);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '2'), [], '1칸 진행 중엔 다음 칸 없음');
  doneAs(live, po[0], 18, 21);                                   // 5위 승
  po = T.buildPlayoff(s, live, '2'); s.matches.push(...po);
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b, po[0].start_a], ['l2', t(2), t(4), 3]);
  doneAs(live, po[0], 21, 15);                                   // 3위 승
  po = T.buildPlayoff(s, live, '2'); s.matches.push(...po);
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b], ['l3', t(1), t(2)]);
  doneAs(live, po[0], 20, 21);                                   // 3위 승
  po = T.buildPlayoff(s, live, '2'); s.matches.push(...po);
  assert.deepStrictEqual([po[0].stage, po[0].a, po[0].b, po[0].no], ['l4', t(0), t(2), 14]);
  doneAs(live, po[0], 21, 19);
  assert.deepStrictEqual(T.buildPlayoff(s, live, '2'), []);
});
test('돼장이 칸의 팀을 바꿔 두었으면 바꾼 팀의 승자를 다음 칸으로', () => {
  const s = mkSetup([{ id: '2', n: 5, format: 'ladder', handicap: 3 }]); const t = i => '2t' + i;
  const live = play(s, RANKED(t, 5));
  const po = T.buildPlayoff(s, live, '2'); po[0].b = t(1); s.matches.push(...po);  // 돼장이 5위 대신 2위를 넣음(가정)
  doneAs(live, po[0], 10, 21);
  const nx = T.buildPlayoff(s, live, '2');
  assert.deepStrictEqual([nx[0].a, nx[0].b], [t(2), t(1)]);
});
console.log('6강 플레이오프 (q6)');
test('6팀 리그 끝 → 6강 4위-5위 · 3위-6위 (위 순위 +3)', () => {
  const s = mkSetup([{ id: 'q', n: 6, format: 'q6', handicap: 3 }]); const t = i => 'qt' + i;
  const live = play(s, RANKED(t, 6));
  const po = T.buildPlayoff(s, live, 'q');
  assert.deepStrictEqual(po.map(m => [m.stage, m.a, m.b, m.start_a, m.start_b]), [['qf1', t(3), t(4), 3, 0], ['qf2', t(2), t(5), 3, 0]]);
  assert.deepStrictEqual(po.map(m => m.no), [16, 17]);
});
test('6강 둘 끝 → 준결승 1위 vs 4·5위 승자, 2위 vs 3·6위 승자 → 둘 끝 → 결승(리그 순위 높은 팀 +3), 3·4위전 없음', () => {
  const s = mkSetup([{ id: 'q', n: 6, format: 'q6', handicap: 3 }]); const t = i => 'qt' + i;
  const live = play(s, RANKED(t, 6));
  const qf = T.buildPlayoff(s, live, 'q'); s.matches.push(...qf);
  doneAs(live, qf[0], 15, 21); assert.deepStrictEqual(T.buildPlayoff(s, live, 'q'), [], '6강 하나 남으면 준결승 없음');
  doneAs(live, qf[1], 21, 17);
  const sf = T.buildPlayoff(s, live, 'q'); s.matches.push(...sf);
  assert.deepStrictEqual(sf.map(m => [m.stage, m.a, m.b, m.start_a]), [['sf1', t(0), t(4), 3], ['sf2', t(1), t(2), 3]]);
  doneAs(live, sf[0], 19, 21); doneAs(live, sf[1], 18, 21);
  const f = T.buildPlayoff(s, live, 'q');
  assert.deepStrictEqual(f.map(m => [m.stage, m.a, m.b, m.start_a, m.start_b]), [['final', t(2), t(4), 3, 0]]);
  s.matches.push(...f);
  assert.deepStrictEqual(T.buildPlayoff(s, live, 'q'), []);
});
test('계단식·6강 경기는 리그 순위에 안 섞임', () => {
  const s = mkSetup([{ id: 'q', n: 6, format: 'q6' }]); const t = i => 'qt' + i;
  const live = play(s, RANKED(t, 6));
  s.matches.push({ id: 'x', group: 'q', stage: 'qf1', no: 16, a: t(5), b: t(0), start_a: 0, start_b: 0, target: 21 }, { id: 'y', group: 'q', stage: 'l1', no: 17, a: t(5), b: t(0), start_a: 0, start_b: 0, target: 21 });
  live.x = { status: 'done', score_a: 21, score_b: 0 }; live.y = { status: 'done', score_a: 21, score_b: 0 };
  assert.deepStrictEqual(T.standings(s, live, 'q').map(r => r.team), [0, 1, 2, 3, 4, 5].map(t));
});
console.log('스페셜 매치 (special)');
test('스페셜 조는 팀을 두 개씩 묶어 한 경기(1-2, 3-4 …), 리그·플레이오프 없음', () => {
  const s = mkSetup([{ id: 's', n: 5, format: 'special' }]); const t = i => 'st' + i;
  const ms = T.groupMatches(s);
  assert.deepStrictEqual(ms.map(m => [m.stage, m.no, m.a, m.b]), [['special', 1, t(0), t(1)], ['special', 2, t(2), t(3)]], '짝 없는 5번째 팀은 경기 없음');
  s.matches = ms;
  const live = {}; ms.forEach(m => doneAs(live, m, 21, 10));
  assert.deepStrictEqual(T.buildPlayoff(s, live, 's'), []);
});
console.log('courtQueue · 코트별 고정 순서');
function courtSetup() {
  const s = mkSetup([{ id: 'y', n: 3 }, { id: 'sp', n: 2, format: 'special' }, { id: 'q', n: 3 }]);
  s.groups.find(g => g.id === 'y').court = 1; s.groups.find(g => g.id === 'sp').court = 1; s.groups.find(g => g.id === 'q').court = 2;
  s.teams.find(x => x.id === 'spt0').e = ['y0x', 'q0x'];   // 스페셜 팀에 다른 조 사람이 섞임
  s.matches = T.groupMatches(s);
  return s;
}
test('코트 순서 = 리그(조 순서·번호) → 스페셜 → 플레이오프, 그 코트 조만', () => {
  const s = courtSetup();
  s.matches.push({ id: 'y-l1', group: 'y', stage: 'l1', no: 4, a: 'yt0', b: 'yt1', start_a: 3, start_b: 0, target: 21 });
  const q = need('courtQueue')(s, 1);
  const yNo = s.matches.filter(m => m.group === 'y' && m.stage === 'league').sort((a, b) => a.no - b.no).map(m => m.id);
  assert.deepStrictEqual(q.map(m => m.id), [...yNo, 'sp-1', 'y-l1']);
  assert.deepStrictEqual(T.courtQueue(s, 2).map(m => m.group), ['q', 'q', 'q']);
});
test('다음 경기는 고정 순서의 첫 남은 경기 — 사람이 다른 코트에 있어도 건너뛰지 않고 이유만', () => {
  const s = courtSetup();
  const live = {};
  ['y-1', 'y-2', 'y-3'].forEach(id => doneAs(live, { id }, 21, 5));
  const q1 = s.matches.find(m => m.group === 'q' && (m.a === 'qt0' || m.b === 'qt0'));
  live[q1.id] = { status: 'playing', court: 2, score_a: 3, score_b: 1 };
  const n = need('nextFixed')(s, live, {}, 1, {});
  assert.strictEqual(n.m.id, 'sp-1');
  assert.deepStrictEqual(n.why, [{ kind: 'playing', team: 'spt0', court: 2 }]);
  const n2 = T.nextFixed(s, live, {}, 2, {});
  assert.strictEqual(n2.m.id, T.courtQueue(s, 2).filter(m => m.id !== q1.id)[0].id, '진행 중 경기는 빼고 그다음');
  assert.deepStrictEqual(n2.why, [], '같은 코트에서 뛰는 중인 건 이유가 아님');
  T.courtQueue(s, 2).forEach(m => { if (!live[m.id]) doneAs(live, m, 21, 3); });
  assert.strictEqual(T.nextFixed(s, live, {}, 2, {}), null, '남은 경기 없으면 null');
});
test('늦음·레슨 회원이 있으면 이유에 넣되 순서는 그대로', () => {
  const s = courtSetup();
  const first = T.courtQueue(s, 1)[0];
  const pid = 'p' + s.teams.find(t => t.id === first.a).e[0];
  const n = T.nextFixed(s, {}, { [pid]: { status: 'late', until: null } }, 1, {});
  assert.strictEqual(n.m.id, first.id);
  assert.deepStrictEqual(n.why.map(w => w.kind), ['away']);
});

// ===== 12/8 내 다음 경기: 몇 경기 뒤 · 약 몇 분 뒤 =====
console.log('cycleMin · myNext');
function etaSetup() {
  const s = mkSetup([{ id: 'a', n: 4 }, { id: 'b', n: 3 }]);
  s.groups.find(g => g.id === 'a').court = 1; s.groups.find(g => g.id === 'b').court = 2;
  s.matches = T.groupMatches(s);
  return s;
}
const MIN = 60e3, T0 = Date.parse('2026-12-18T08:30:00Z');
test('cycleMin: 기록 없으면 21점 15분 · 25점 17분(12/2 다승왕 실측 13.6분 + 교대 약 1분, 25점은 25/21배 — docs/sim-order.md)', () => {
  const s = etaSetup();
  assert.deepStrictEqual(need('cycleMin')(s, {}, 21), { min: 15, measured: false, n: 0 });
  assert.deepStrictEqual(T.cycleMin(s, {}, 25), { min: 17, measured: false, n: 0 });
});
test('cycleMin: 같은 코트 연달아 시작한 간격의 평균(교대 시간 포함), 60분 넘는 간격은 쉬는 시간이라 뺌, 2개부터 실측', () => {
  const s = etaSetup(), q = T.courtQueue(s, 1), live = {};
  [0, 12, 26, 120].forEach((t, i) => { live[q[i].id] = { status: 'done', played_court: 1, started_at: T0 + t * MIN, finished_at: T0 + (t + 10) * MIN, score_a: 21, score_b: 10 }; });
  assert.deepStrictEqual(T.cycleMin(s, live, 21), { min: 13, measured: true, n: 2 }, '12분·14분 → 13분(94분 간격은 뺌)');
  const one = {}; one[q[0].id] = live[q[0].id]; one[q[1].id] = live[q[1].id];
  assert.strictEqual(T.cycleMin(s, one, 21).measured, false, '간격 1개는 추정');
});
test('myNext: 내 팀 다음 경기 = 그 코트 순서에서 앞에 남은 경기 수 · 앞 경기 남은 시간 합(진행 중은 평균에서 지난 분 뺌)', () => {
  const s = etaSetup(), q = T.courtQueue(s, 1), live = {};
  live[q[0].id] = { status: 'playing', court: 1, started_at: T0, score_a: 5, score_b: 3 };
  const tid = [q[2].a, q[2].b].find(t => ![q[0].a, q[0].b, q[1].a, q[1].b].includes(t)) || q[2].a;
  const mine = q.findIndex(m => (m.a === tid || m.b === tid) && !live[m.id]);
  const r = need('myNext')(s, live, tid, T0 + 5 * MIN);
  assert.strictEqual(r.kind, 'wait');
  assert.strictEqual(r.m.id, q[mine].id);
  assert.strictEqual(r.ahead, mine, '앞에 남은 경기 수(진행 중 포함)');
  assert.strictEqual(r.court, 1);
  assert.strictEqual(r.min, (15 - 5) + (mine - 1) * 15, '진행 중 10분 + 대기 경기 15분씩');
  assert.strictEqual(r.at, T0 + 5 * MIN + r.min * MIN);
});
test('myNext: 진행 중이 평균보다 오래 걸리면 그 경기는 0분, 내가 뛰는 중이면 playing, 남은 경기 없으면 null', () => {
  const s = etaSetup(), q = T.courtQueue(s, 1), live = {};
  live[q[0].id] = { status: 'playing', court: 1, started_at: T0, score_a: 5, score_b: 3 };
  const r = T.myNext(s, live, q[1].a === q[0].a || q[1].a === q[0].b ? q[1].b : q[1].a, T0 + 30 * MIN);
  assert.ok(r.min >= 0 && r.min % 15 === 0, '지난 경기는 0분으로');
  assert.deepStrictEqual(T.myNext(s, live, q[0].a, T0), { kind: 'playing', m: q[0], court: 1 });
  const all = {}; s.matches.forEach(m => { all[m.id] = { status: 'done', score_a: 21, score_b: 1 }; });
  assert.strictEqual(T.myNext(s, all, q[0].a, T0), null);
});
test('myNext: 앞에 끝난 경기는 안 셈', () => {
  const s = etaSetup(), q = T.courtQueue(s, 1), live = {};
  live[q[0].id] = { status: 'done', played_court: 1, score_a: 21, score_b: 3 };
  const tid = [q[1].a, q[1].b].find(t => t !== q[0].a && t !== q[0].b);
  const r = T.myNext(s, live, tid, T0);
  assert.deepStrictEqual([r.m.id, r.ahead, r.min], [q[1].id, 0, 0]);
});
test('myNext: 25점 조는 25점 평균, 코트가 비어 있고 맨 앞이면 0경기 · 0분', () => {
  const s = etaSetup(); s.groups.find(g => g.id === 'b').target = 25; s.matches = T.groupMatches(s);
  const q = T.courtQueue(s, 2);
  const r = T.myNext(s, {}, q[0].a, T0);
  assert.deepStrictEqual([r.ahead, r.min], [0, 0]);
  const r2 = T.myNext(s, {}, q[2].a === q[0].a || q[2].a === q[0].b || q[2].a === q[1].a || q[2].a === q[1].b ? q[2].b : q[2].a, T0);
  assert.strictEqual(r2.min % 17, 0, '25점 17분 단위');
});

// ===== 12/8 빔 박빙 표시 =====
console.log('closeLevel');
test('closeLevel: 앞선 팀이 목표−6점(21점이면 15) 이상이고 2점 차 이하면 hot, 둘 다 목표−1(20:20, 듀스 없음)이면 golden, 아니면 null', () => {
  const f = need('closeLevel'), m = { target: 21 }, m25 = { target: 25 };
  const L = (a, b, st) => ({ status: st || 'playing', score_a: a, score_b: b });
  assert.strictEqual(f(m, L(15, 13)), 'hot');
  assert.strictEqual(f(m, L(14, 13)), null, '15점 전');
  assert.strictEqual(f(m, L(15, 12)), null, '3점 차');
  assert.strictEqual(f(m, L(19, 20)), 'hot', '한 팀만 20');
  assert.strictEqual(f(m, L(20, 20)), 'golden');
  assert.strictEqual(f(m25, L(18, 17)), null, '25점은 19부터');
  assert.strictEqual(f(m25, L(19, 18)), 'hot');
  assert.strictEqual(f(m25, L(24, 24)), 'golden');
  assert.strictEqual(f(m, L(21, 20, 'done')), null, '끝난 경기는 없음');
  assert.strictEqual(f(m, L(17, 16, 'done')), null, '목표 전에 끝낸(고친) 경기도 없음');
  assert.strictEqual(f(m, null), null);
});

// ===== 12/14 다른 코트 경기 당겨오기 · 코트 안 순서 직접 바꾸기 =====
console.log('pullable · courtQueue order');
function pullSetup() {   // 3개 조, 코트 1·2·3. 1·3코트 4팀(6경기), 2코트 3팀(3경기)
  const s = mkSetup([{ id: 'a', n: 4 }, { id: 'b', n: 3 }, { id: 'c', n: 4 }]);
  s.groups.find(g => g.id === 'a').court = 1; s.groups.find(g => g.id === 'b').court = 2; s.groups.find(g => g.id === 'c').court = 3;
  s.matches = T.groupMatches(s);
  return s;
}
const ids = ms => ms.map(m => m.id);
test('pullable: 빈 코트가 다른 코트 순서 앞쪽(3경기 안)에서 지금 바로 할 수 있는 첫 경기를 가져옴, 남은 경기 많은 코트부터', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 2).forEach(m => doneAs(live, m, 21, 5));   // 2코트 끝 → 빈 코트
  const q1 = T.courtQueue(s, 1), q3 = T.courtQueue(s, 3);
  live[q1[0].id] = { status: 'playing', court: 1, score_a: 3, score_b: 2 };
  live[q3[0].id] = { status: 'playing', court: 3, score_a: 3, score_b: 2 };
  const r = need('pullable')(s, live, {}, 2, { courts: [1, 2, 3] });
  assert.deepStrictEqual(r.map(x => x.from), [1, 3], '남은 경기 같으면(5·5) 코트 번호 순');
  const busy1 = new Set([q1[0].a, q1[0].b]);
  const want1 = q1.slice(1, 4).find(m => !busy1.has(m.a) && !busy1.has(m.b));
  assert.strictEqual(r[0].m.id, want1 && want1.id, '1코트 진행 중 팀이 없는 첫 경기');
  assert.strictEqual(r[0].pos, q1.slice(1).indexOf(want1) + 1, '그 코트 순서에서 몇 번째인지');
  assert.strictEqual(r[0].left, 5);
});
test('pullable: 남은 경기가 더 많은(더 밀린) 코트가 먼저', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 2).forEach(m => doneAs(live, m, 21, 5));
  T.courtQueue(s, 1).slice(0, 2).forEach(m => doneAs(live, m, 21, 5));   // 1코트 남은 4, 3코트 남은 6
  assert.deepStrictEqual(T.pullable(s, live, {}, 2, { courts: [1, 2, 3] }).map(x => [x.from, x.left]), [[3, 6], [1, 4]]);
});
test('pullable: 늦음·레슨·못 옴, 다른 코트에서 뛰는 사람이 있는 경기는 빼고, 3경기 안에 없으면 그 코트는 없음', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 2).forEach(m => doneAs(live, m, 21, 5));
  const q1 = T.courtQueue(s, 1);
  const away = {};
  q1.slice(0, 3).forEach(m => { away['p' + s.teams.find(t => t.id === m.a).e[0]] = { status: 'late', until: null }; });
  const r = T.pullable(s, live, away, 2, { courts: [1, 2, 3] });
  assert.ok(!r.some(x => x.from === 1), '1코트 앞 3경기 모두 늦는 사람 있음');
  assert.deepStrictEqual(T.pullable(s, live, {}, 2, { courts: [1, 2, 3] }).map(x => x.from), [1, 3]);
});
test('pullable: 그 코트 맨 앞 경기를 못 하면(늦음) 두 번째·세 번째 중 할 수 있는 경기를 가져옴', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 2).forEach(m => doneAs(live, m, 21, 5));
  T.courtQueue(s, 3).forEach(m => doneAs(live, m, 21, 5));
  const q1 = T.courtQueue(s, 1);
  const away = { ['p' + s.teams.find(t => t.id === q1[0].a).e[0]]: { status: 'late', until: null } };
  const late = s.teams.find(t => t.id === q1[0].a).e[0];
  const want = q1.find(m => ![m.a, m.b].some(tid => s.teams.find(t => t.id === tid).e.includes(late)));
  const r = T.pullable(s, live, away, 2, { courts: [1, 2, 3] });
  assert.deepStrictEqual([r[0].m.id, r[0].pos], [want.id, q1.indexOf(want) + 1]);
  assert.ok(r[0].pos > 1);
});
test('pullable: 원래 코트에서 지금 뛰는 팀이 든 경기는 당겨오지 않음', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 2).forEach(m => doneAs(live, m, 21, 5));
  T.courtQueue(s, 3).forEach(m => doneAs(live, m, 21, 5));
  const q1 = T.courtQueue(s, 1), cur = q1[0];
  live[cur.id] = { status: 'playing', court: 1, score_a: 3, score_b: 2 };
  const withCur = q1.filter(m => m !== cur && [m.a, m.b].some(t => t === cur.a || t === cur.b));
  const without = q1.filter(m => m !== cur && !withCur.includes(m));
  s.order = { 1: [cur.id, withCur[0].id, without[0].id] };   // 다음 경기가 지금 뛰는 팀 경기
  const r = T.pullable(s, live, {}, 2, { courts: [1, 2, 3] });
  assert.strictEqual(r[0].m.id, without[0].id);
});
test('pullable: 자기 코트는 후보 아님, 남은 경기 없는 코트도 없음', () => {
  const s = pullSetup(), live = {};
  T.courtQueue(s, 3).forEach(m => doneAs(live, m, 21, 5));
  assert.deepStrictEqual(T.pullable(s, live, {}, 2, { courts: [1, 2, 3] }).map(x => x.from), [1]);
});
test('whyOf: 경기 하나가 지금 못 하는 이유(다른 코트에서 뛰는 중·늦음), except 코트에서 뛰는 건 이유 아님', () => {
  const s = pullSetup(), q1 = T.courtQueue(s, 1), live = {};
  live[q1[0].id] = { status: 'playing', court: 1, score_a: 3, score_b: 2 };
  const nxt = q1.slice(1).find(m => [q1[0].a, q1[0].b].includes(m.a) || [q1[0].a, q1[0].b].includes(m.b));
  assert.deepStrictEqual(need('whyOf')(s, live, {}, nxt, {}).map(w => [w.kind, w.court]), [['playing', 1]]);
  assert.deepStrictEqual(T.whyOf(s, live, {}, nxt, { court: 1 }), [], '같은 코트 진행 중은 이유 아님');
});
test('courtQueue: setup.order[코트]가 있으면 그 순서가 먼저, 목록에 없는 경기(나중에 생긴 플레이오프 등)는 원래 순서로 뒤에', () => {
  const s = pullSetup(), def = ids(T.courtQueue(s, 1));
  s.order = { 1: [def[2], def[0], def[1]] };
  assert.deepStrictEqual(ids(T.courtQueue(s, 1)), [def[2], def[0], def[1], ...def.slice(3)]);
  s.order = { 1: ['zz', def[5]] };
  assert.deepStrictEqual(ids(T.courtQueue(s, 1)), [def[5], ...def.slice(0, 5)], '없는 id는 무시');
  assert.deepStrictEqual(ids(T.courtQueue(s, 2)), ids(T.courtQueue(pullSetup(), 2)), '다른 코트는 그대로');
});
test('moveInQueue: 남은 경기를 위/아래로 한 칸, 시작한 경기는 못 옮기고 시작한 경기 위로도 못 감', () => {
  const s = pullSetup(), def = ids(T.courtQueue(s, 1)), live = {};
  let r = need('moveInQueue')(s, live, 1, def[3], -1);
  assert.deepStrictEqual(r.order, [def[0], def[1], def[3], def[2], def[4], def[5]]);
  s.order = { 1: r.order };
  r = T.moveInQueue(s, live, 1, def[3], 1);
  assert.deepStrictEqual(r.order, def, '다시 아래로');
  delete s.order;
  doneAs(live, { id: def[0] }, 21, 3);
  assert.strictEqual(T.moveInQueue(s, live, 1, def[1], -1).err, 'top', '끝난 경기 위로는 못 감');
  assert.strictEqual(T.moveInQueue(s, live, 1, def[0], 1).err, 'in_play');
  assert.strictEqual(T.moveInQueue(s, live, 1, def[5], 1).err, 'bottom');
  assert.strictEqual(T.moveInQueue(s, live, 2, def[2], 1).err, 'not_here');
});
// 12/18 외부 검토 "5번째 경기를 다음으로 올리려면 여러 번 눌러야" → '맨 위로'(시작·끝난 경기 바로 다음)
// 12/18 박지섭 20~30분 늦음 + 1코트 첫 경기가 그 사람 경기 → 같은 코트 순서에서 지금 바로 할 수 있는 첫 경기
test('sameCourtNext: 그 코트 다음 경기를 못 하면 같은 코트 순서에서 지금 바로 할 수 있는 첫 경기(늦은 사람·다른 코트에서 뛰는 사람 빼고), 다음 경기를 할 수 있으면 null', () => {
  const s = pullSetup(), q = T.courtQueue(s, 1), live = {};
  assert.strictEqual(need('sameCourtNext')(s, live, {}, 1, {}), null, '다음 경기를 바로 할 수 있으면 없음');
  const late = {}; const ent = s.entrants.find(e => s.teams.find(t => t.id === q[0].a).e.includes(e.id));
  late[ent.player_id] = { status: 'late' };
  const busyIn = new Set([q[0].a]);
  const want = q.slice(1).find(m => !busyIn.has(m.a) && !busyIn.has(m.b));
  const r = T.sameCourtNext(s, live, late, 1, {});
  assert.ok(r && r.m.id === want.id, JSON.stringify(r && r.m.id) + ' ≠ ' + want.id);
  // 다른 코트에서 뛰는 팀이 든 경기도 건너뜀
  const r2 = T.sameCourtNext(s, { [T.courtQueue(s, 3)[0].id]: { status: 'playing', court: 3 } }, late, 1, {});
  assert.ok(r2, '다른 코트 경기는 1코트 팀과 안 겹침');
});

test('moveInQueue(top): 남은 경기 맨 앞(시작·끝난 경기 바로 다음)으로, 이미 맨 앞이면 top', () => {
  const s = pullSetup(), def = ids(T.courtQueue(s, 1)), live = {};
  doneAs(live, { id: def[0] }, 21, 3);
  const r = T.moveInQueue(s, live, 1, def[4], 'top');
  assert.deepStrictEqual(r.order, [def[0], def[4], def[1], def[2], def[3], def[5]]);
  assert.strictEqual(T.moveInQueue(s, live, 1, def[1], 'top').err, 'top', '이미 다음 경기');
  assert.strictEqual(T.moveInQueue(s, live, 1, def[0], 'top').err, 'in_play');
});

console.log('entStatus');
test('entStatus: 사람마다 지금 상태 — 경기 중(코트) / 늦음·레슨·못 옴, 시간 지난 늦음은 풀림', () => {
  const s = pullSetup(), q1 = T.courtQueue(s, 1), live = {};
  live[q1[0].id] = { status: 'playing', court: 1, score_a: 3, score_b: 2 };
  const ea = s.teams.find(t => t.id === q1[0].a).e[0], eb = s.teams.find(t => t.id === q1[0].b).e[1];
  const other = s.teams.find(t => t.group === 'b').e[0], late = s.teams.find(t => t.group === 'c').e[0];
  const pl = e => s.entrants.find(x => x.id === e).player_id;
  const r = need('entStatus')(s, live, { [pl(other)]: { status: 'out', until: null }, [pl(late)]: { status: 'late', until: 1000 } }, { now: 500 });
  assert.deepStrictEqual([r[ea], r[eb], r[other], r[late]], [{ kind: 'playing', court: 1 }, { kind: 'playing', court: 1 }, { kind: 'out' }, { kind: 'late', until: 1000 }]);
  assert.strictEqual(T.entStatus(s, live, { [pl(late)]: { status: 'late', until: 1000 } }, { now: 2000 })[late], undefined, '늦음 시각 지나면 풀림');
});

// ===== 12/14 리그 핸디(돼장: 마이너스가 아니라 상대 팀이 점수를 얻고 시작) =====
console.log('leagueStart · refreshStarts');
function hcSetup() {
  const s = mkSetup([{ id: 'h', n: 4 }]);
  const g = s.groups[0]; g.kindH = { MW: 5, MX: 3, XW: 3 };
  s.teams[0].kind = 'M'; s.teams[1].kind = 'W'; s.teams[2].kind = 'X'; s.teams[3].kind = 'X';
  return s;
}
test('leagueStart: 팀 종류 핸디 — 남복 vs 여복이면 여복 5점, 남복 vs 혼복 혼복 3점, 혼복 vs 여복 여복 3점, 혼복끼리·같은 종류는 0', () => {
  const s = hcSetup(), g = s.groups[0], f = need('leagueStart');
  assert.deepStrictEqual(f(s, g, 'ht0', 'ht1'), [0, 5]);
  assert.deepStrictEqual(f(s, g, 'ht1', 'ht0'), [5, 0], '순서 바뀌어도');
  assert.deepStrictEqual(f(s, g, 'ht0', 'ht2'), [0, 3]);
  assert.deepStrictEqual(f(s, g, 'ht2', 'ht1'), [0, 3]);
  assert.deepStrictEqual(f(s, g, 'ht2', 'ht3'), [0, 0]);
});
test('leagueStart: 팀 고정 핸디 — +n이면 그 팀이 n점, -n이면 상대 팀이 n점 먼저(마이너스 시작 없음), 둘 다 받으면 차이만', () => {
  const s = mkSetup([{ id: 'h', n: 4 }]), g = s.groups[0], f = T.leagueStart;
  s.teams[0].hcap = 9; s.teams[1].hcap = -3;
  assert.deepStrictEqual(f(s, g, 'ht0', 'ht2'), [9, 0], '+9 팀');
  assert.deepStrictEqual(f(s, g, 'ht2', 'ht1'), [3, 0], '-3 팀의 상대가 3점');
  assert.deepStrictEqual(f(s, g, 'ht0', 'ht1'), [12, 0], '+9 팀 vs -3 팀 → 9+3');
  s.teams[2].hcap = 4;
  assert.deepStrictEqual(f(s, g, 'ht0', 'ht2'), [5, 0], '9 vs 4 → 차이 5만');
  assert.deepStrictEqual(f(s, g, 'ht2', 'ht3'), [4, 0]);
});
test('groupMatches: 리그 경기 시작 점수에 핸디가 들어감', () => {
  const s = hcSetup(); const ms = T.groupMatches(s);
  const m = ms.find(x => (x.a === 'ht0' && x.b === 'ht1') || (x.a === 'ht1' && x.b === 'ht0'));
  assert.deepStrictEqual(m.a === 'ht0' ? [m.start_a, m.start_b] : [m.start_b, m.start_a], [0, 5]);
  assert.ok(ms.filter(x => x.start_a === 0 && x.start_b === 0).length >= 1, '혼복끼리는 0:0');
});
test('refreshStarts: 핸디를 바꾸면 아직 안 한 리그 경기만 시작 점수를 다시 계산, 시작한 경기·플레이오프는 그대로', () => {
  const s = hcSetup(); s.matches = T.groupMatches(s);
  const live = {}, m0 = s.matches[0], m1 = s.matches[1];
  live[m0.id] = { status: 'playing', score_a: m0.start_a, score_b: m0.start_b };
  const before0 = [m0.start_a, m0.start_b];
  s.groups[0].kindH = { MW: 7, MX: 3, XW: 3 }; s.teams.forEach(t => { t.hcap = 0; });
  s.matches.push({ id: 'h-sf1', group: 'h', stage: 'sf1', no: 99, a: 'ht0', b: 'ht1', start_a: 3, start_b: 0, target: 21 });
  const n = need('refreshStarts')(s, live);
  assert.deepStrictEqual([n.matches[0].start_a, n.matches[0].start_b], before0, '시작한 경기 그대로');
  const mw = n.matches.find(x => x.stage === 'league' && !live[x.id] && [x.a, x.b].includes('ht0') && [x.a, x.b].includes('ht1'));
  if (mw) assert.strictEqual(Math.max(mw.start_a, mw.start_b), 7);
  assert.deepStrictEqual([n.matches.find(x => x.id === 'h-sf1').start_a], [3], '플레이오프 그대로');
  assert.notStrictEqual(n, s, '새 객체');
});

// ===== 12/16 한 조가 코트 두 개(돼장: 2시드 3·4코트) =====
console.log('gCourts · 두 코트 조');
function twoCourt() {
  const s = mkSetup([{ id: 'w', n: 8 }, { id: 'o', n: 3 }]);
  s.groups[0].court = 3; s.groups[0].courts = [3, 4]; s.groups[1].court = 1;
  s.matches = T.groupMatches(s);
  return s;
}
test('gCourts: courts가 있으면 그 목록, 없으면 [court]', () => {
  assert.deepStrictEqual(need('gCourts')({ court: 3, courts: [3, 4] }), [3, 4]);
  assert.deepStrictEqual(T.gCourts({ court: 2 }), [2]);
  assert.deepStrictEqual(T.gCourts({ court: 2, courts: [] }), [2]);
});
test('groupMatches: 두 코트 조는 경기마다 코트(3·4)를 나눠 줌 — 같은 순서 칸에 같은 팀이 두 코트에 동시에 안 섬, 한 코트 조는 court 없음', () => {
  const s = twoCourt(), w = s.matches.filter(m => m.group === 'w');
  assert.strictEqual(w.length, 28);
  assert.ok(w.every(m => m.court === 3 || m.court === 4), '모두 3 또는 4');
  const n3 = w.filter(m => m.court === 3).length;
  assert.ok(n3 >= 13 && n3 <= 15, '반씩: 3코트 ' + n3);
  const q3 = T.courtQueue(s, 3), q4 = T.courtQueue(s, 4);
  for (let i = 0; i < Math.min(q3.length, q4.length); i++) {
    const a = [q3[i].a, q3[i].b], b = [q4[i].a, q4[i].b];
    assert.ok(!a.some(t => b.includes(t)), i + '번째 칸 두 코트에 같은 팀');
  }
  assert.ok(s.matches.filter(m => m.group === 'o').every(m => m.court == null));
});
test('courtQueue: 두 코트 조는 자기 코트 경기만, 코트가 안 정해진 경기(나중 플레이오프)는 첫 코트로', () => {
  const s = twoCourt();
  assert.ok(T.courtQueue(s, 3).every(m => m.court === 3) && T.courtQueue(s, 4).every(m => m.court === 4));
  s.matches.push({ id: 'w-sf1', group: 'w', stage: 'sf1', no: 99, a: 'wt0', b: 'wt1', start_a: 0, start_b: 0, target: 21 });
  assert.ok(T.courtQueue(s, 3).some(m => m.id === 'w-sf1') && !T.courtQueue(s, 4).some(m => m.id === 'w-sf1'));
  assert.strictEqual(T.courtQueue(s, 1).length, 3);
});
test('myNext: 두 코트 조 경기는 그 경기 코트 기준으로 몇 경기 뒤', () => {
  const s = twoCourt(), q4 = T.courtQueue(s, 4);
  const tid = q4[1].a;
  const first = s.matches.filter(m => m.a === tid || m.b === tid);
  const r = T.myNext(s, {}, tid, 0);
  assert.strictEqual(r.court, r.m.court);
});

// ===== 12/16 뚱뚱배 우승 예측(돼장 "그 조 우승 침", 각 조 1팀씩) =====
console.log('우승 예측');
function predSetup() {
  const s = mkSetup([{ id: '1', n: 4 }, { id: '2', n: 3 }, { id: '9', n: 2, format: 'special' }]);
  s.matches = T.groupMatches(s);
  return s;
}
const done = (s, live, a, b, sa, sb) => { const m = s.matches.find(x => x.stage === 'league' && ((x.a === a && x.b === b) || (x.a === b && x.b === a))); live[m.id] = { status: 'done', score_a: m.a === a ? sa : sb, score_b: m.a === a ? sb : sa }; };
test('predGroups: 스페셜 빼고 팀 둘 이상인 조(서버 t_pred_groups와 같게, id 순)', () => {
  const s = predSetup(); s.groups.push({ id: '5', name: '빈', format: 'league' });
  assert.deepStrictEqual(need('predGroups')(s), ['1', '2']);
});
test('maskName: 첫 글자 + 나머지 * ("박희수" → "박**", "곤자" → "곤*", 한 글자 그대로)', () => {
  assert.strictEqual(need('maskName')('박희수'), '박**');
  assert.strictEqual(T.maskName('곤자'), '곤*');
  assert.strictEqual(T.maskName('곤'), '곤');
  assert.strictEqual(T.maskName(''), '');
});
test('leagueDone: 예측 조 리그 경기 끝난 수 / 전체(스페셜·플레이오프 빼고)', () => {
  const s = predSetup(), live = {};
  assert.deepStrictEqual(need('leagueDone')(s, live), { done: 0, total: 9 });
  done(s, live, '1t0', '1t1', 21, 10);
  assert.deepStrictEqual(T.leagueDone(s, live), { done: 1, total: 9 });
});
test('champOdds: 조마다 팀별 우승 확률 합 1, 리그가 끝난 조는 1위가 1, 같은 seed면 같은 값', () => {
  const s = predSetup(), live = {};
  const o0 = need('champOdds')(s, live, { n: 400, seed: 7 });
  assert.deepStrictEqual(Object.keys(o0).sort(), ['1', '2']);
  ['1', '2'].forEach(g => { const sum = Object.values(o0[g]).reduce((x, y) => x + y, 0); assert.ok(Math.abs(sum - 1) < 1e-9, g + ' 합 ' + sum); });
  assert.ok(Object.values(o0['1']).every(p => p > 0.1 && p < 0.45), '아무것도 안 했으면 비슷: ' + JSON.stringify(o0['1']));
  // 2시드 3경기 모두 끝: 2t0 2승
  done(s, live, '2t0', '2t1', 21, 5); done(s, live, '2t0', '2t2', 21, 9); done(s, live, '2t1', '2t2', 21, 19);
  const o1 = T.champOdds(s, live, { n: 400, seed: 7 });
  assert.strictEqual(o1['2']['2t0'], 1); assert.strictEqual(o1['2']['2t1'], 0);
  // 1시드 1t0이 2승 0패, 나머지 2t… → 1t0이 가장 높음
  done(s, live, '1t0', '1t1', 21, 3); done(s, live, '1t0', '1t2', 21, 4);
  const o2 = T.champOdds(s, live, { n: 400, seed: 7 });
  const best = Object.keys(o2['1']).sort((x, y) => o2['1'][y] - o2['1'][x])[0];
  assert.strictEqual(best, '1t0', JSON.stringify(o2['1']));
  assert.deepStrictEqual(T.champOdds(s, live, { n: 400, seed: 7 }), o2, '같은 seed 같은 값');
  // 수학적으로 1위가 안 되는 팀은 0: 1t1·1t2가 0승 2패로 끝나 1t0(2승)을 못 넘음
  done(s, live, '1t1', '1t3', 5, 21); done(s, live, '1t2', '1t3', 8, 21);
  const o3 = T.champOdds(s, live, { n: 400, seed: 7 });
  assert.strictEqual(o3['1']['1t1'], 0); assert.strictEqual(o3['1']['1t2'], 0);
});
test('champOdds: 한 경기 이길 확률은 성적 반영((승+1)/(경기+2) 비율) — 2승 팀 vs 1승1패 팀 마지막 경기, 이기는 팀이 우승이면 약 60%', () => {
  const s = mkSetup([{ id: '1', n: 4 }]); s.matches = T.groupMatches(s); const live = {};
  done(s, live, '1t0', '1t2', 21, 20); done(s, live, '1t0', '1t3', 21, 20);   // A 2승(득실 +2)
  done(s, live, '1t1', '1t2', 21, 0); done(s, live, '1t1', '1t3', 0, 21);    // B 1승 1패(득실 0)
  done(s, live, '1t2', '1t3', 21, 19);
  const o = T.champOdds(s, live, { n: 4000, seed: 3 })['1'];
  assert.ok(o['1t0'] > 0.55 && o['1t0'] < 0.65, 'A 3/4 vs B 2/4 → 0.6: ' + o['1t0']);
  assert.ok(Math.abs(o['1t0'] + o['1t1'] - 1) < 1e-9, '둘 중 하나');
});
test('predRanks(12/16 김형준 "확률 없애고 내 예측 팀 순위를 상자로"): 사람마다 조별 고른 팀 지금 순위·1위 수, 정렬은 가능한 사람 먼저 → 1위 많은 순 → 순위 합 작은 순 → id', () => {
  const s = predSetup(), live = {};
  done(s, live, '1t0', '1t1', 21, 5); done(s, live, '1t2', '1t3', 21, 9);   // 1시드: 1t0·1t2 1승(1t0 득실 더 큼 → 1위)
  done(s, live, '2t0', '2t1', 21, 5);                                        // 2시드: 2t0 1위, 2t1 3위(0승 1패, 득실 꼴찌)
  const list = [{ p: 'b', picks: { 1: '1t2', 2: '2t0' } }, { p: 'a', picks: { 1: '1t0', 2: '2t0' } }, { p: 'c', picks: { 1: '1t1', 2: '2t1' } }, { p: 'd', picks: { 1: '1t0', 2: '2t2' } }];
  const odds = { 1: { '1t0': 0.5, '1t1': 0.1, '1t2': 0.3, '1t3': 0.1 }, 2: { '2t0': 0.6, '2t1': 0, '2t2': 0.4 } };
  const r = need('predRanks')(s, live, list, odds);
  assert.deepStrictEqual(r.map(x => x.p), ['a', 'b', 'd', 'c'], JSON.stringify(r.map(x => [x.p, x.hit, x.sum, x.alive])));
  assert.deepStrictEqual(r[0].ranks, { 1: 1, 2: 1 }); assert.strictEqual(r[0].hit, 2);
  assert.deepStrictEqual(r[1].ranks, { 1: 2, 2: 1 });
  assert.strictEqual(r[3].alive, false, '2t1 우승 확률 0 → 맨 뒤');
});
test('predRanks 정렬: 1위 수가 순위 합보다 먼저, 다 맞힐 수 없는 사람은 순위가 좋아도 맨 뒤', () => {
  const s = predSetup(), live = {};
  done(s, live, '1t0', '1t1', 21, 5); done(s, live, '1t2', '1t3', 21, 9);   // 1시드 순위: 1t0 1 · 1t2 2 · 1t3 3 · 1t1 4
  done(s, live, '2t0', '2t1', 21, 5);                                        // 2시드 순위: 2t0 1 · 2t2 2 · 2t1 3
  const odds = { 1: { '1t0': 0.4, '1t1': 0.1, '1t2': 0.3, '1t3': 0.2 }, 2: { '2t0': 0.6, '2t1': 0, '2t2': 0.4 } };
  const list = [{ p: 'f', picks: { 1: '1t2', 2: '2t2' } },   // 2위·2위: 1위 0개, 합 4
    { p: 'e', picks: { 1: '1t1', 2: '2t0' } },              // 4위·1위: 1위 1개, 합 5
    { p: 'g', picks: { 1: '1t0', 2: '2t1' } }];             // 1위·3위지만 2t1 우승 불가
  const r = T.predRanks(s, live, list, odds);
  assert.deepStrictEqual(r.map(x => [x.p, x.hit, x.sum, x.alive]), [['e', 1, 5, true], ['f', 0, 4, true], ['g', 1, 4, false]]);
});
test('predRank: 사람마다 전부 맞힐 확률(조별 곱) 높은 순, 같으면 id 순, 0이면 alive false', () => {
  const odds = { 1: { a: 0.6, b: 0.4 }, 2: { c: 0.5, d: 0.5, e: 0 } };
  const r = need('predRank')(odds, [{ p: 'x', picks: { 1: 'b', 2: 'c' } }, { p: 'y', picks: { 1: 'a', 2: 'd' } }, { p: 'w', picks: { 1: 'a', 2: 'c' } }, { p: 'z', picks: { 1: 'a', 2: 'e' } }]);
  assert.deepStrictEqual(r.map(x => x.p), ['w', 'y', 'x', 'z']);
  assert.ok(Math.abs(r[0].prob - 0.3) < 1e-9);
  assert.deepStrictEqual(r.map(x => x.alive), [true, true, true, false]);
  assert.deepStrictEqual(T.predRank(odds, [{ p: 'q', picks: { 1: 'zz', 2: 'c' } }]).map(x => x.prob), [0], '없는 팀 0');
});

// ===== 12/16 조 급수(김형준 "1조 랍스터 2조 소갈비 3조 닭갈비, 다승왕처럼 아이콘·테두리") =====
console.log('조 급수 색');
test('gradeOf: 조 이름에서 급수(긴 것 먼저 — "돼지갈비"를 "갈비"로 착각 안 함), 없으면 null', () => {
  assert.strictEqual(need('gradeOf')('1시드 랍스터'), '랍스터');
  assert.strictEqual(T.gradeOf('3시드 돼지갈비'), '돼지갈비');
  assert.strictEqual(T.gradeOf('닭갈비'), '닭갈비');
  assert.strictEqual(T.gradeOf('1시드'), null);
});
test('groupColor: 다승왕과 같은 급수 색(캐비어·랍스터 빨강 g1, 소갈비·양갈비 초록 g3, 돼지갈비·닭갈비 분홍 g4), 급수 없으면 조 순서', () => {
  const s = { groups: [{ id: 'a', name: '1시드 랍스터' }, { id: 'b', name: '2시드 소갈비' }, { id: 'c', name: '3시드 닭갈비' }, { id: 'd', name: '양갈비' }, { id: 'e', name: '1시드' }, { id: 'f', name: '돼지갈비' }] };
  assert.deepStrictEqual(['a', 'b', 'c', 'd', 'e', 'f'].map(g => need('groupColor')(s, g)), ['var(--tq-g1)', 'var(--tq-g3)', 'var(--tq-g4)', 'var(--tq-g3)', 'var(--tq-g1)', 'var(--tq-g4)']);
  assert.strictEqual(T.groupColor({ groups: [{ id: 'x', name: 'A' }, { id: 'y', name: 'B' }] }, 'y'), 'var(--tq-g2)', '급수 없으면 두 번째 조 g2');
});

// ---- 12/17 대회 리뷰(김형준 "경기 다 끝나면 바로 볼 수 있게, 청백전 아이디어 참조 + 보다 개선") ----
console.log('review / myReview');
function revSetup() {
  const s = mkSetup([{ id: '1', n: 3 }, { id: '2', n: 2 }, { id: '9', n: 2, format: 'special' }]);
  s.matches = T.groupMatches(s);
  return s;
}
const RT0 = Date.parse('2026-12-18T08:30:00Z');   // 17:30 KST
const doneAt = (s, live, a, b, sa, sb, startMin, durMin, court) => {
  const m = s.matches.find(x => x.stage === 'league' && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
  live[m.id] = { status: 'done', score_a: m.a === a ? sa : sb, score_b: m.a === a ? sb : sa, played_court: court || 1,
    started_at: new Date(RT0 + startMin * 60000).toISOString(), finished_at: new Date(RT0 + (startMin + durMin) * 60000).toISOString() };
  return m.id;
};
test('review: 스페셜 빼고 모든 경기가 끝나야 allDone, 끝난 경기만 셈', () => {
  const s = revSetup(), live = {};
  doneAt(s, live, '1t0', '1t1', 21, 5, 0, 10);
  let r = need('review')(s, live);
  assert.strictEqual(r.allDone, false); assert.strictEqual(r.total, 4); assert.strictEqual(r.played, 1);
  doneAt(s, live, '1t0', '1t2', 21, 19, 12, 25); doneAt(s, live, '1t1', '1t2', 21, 20, 40, 18); doneAt(s, live, '2t0', '2t1', 21, 10, 5, 4, 2);
  r = T.review(s, live);
  assert.strictEqual(r.allDone, true, '스페셜(9조) 경기는 안 끝나도 됨'); assert.strictEqual(r.played, 4);
});
test('review: 숫자(득점 합·2점 차 이내 접전·첫 시작~마지막 끝·평균 경기 시간·코트별 경기 수)', () => {
  const s = revSetup(), live = {};
  doneAt(s, live, '1t0', '1t1', 21, 5, 0, 10); doneAt(s, live, '1t0', '1t2', 21, 19, 12, 25); doneAt(s, live, '1t1', '1t2', 21, 20, 40, 18); doneAt(s, live, '2t0', '2t1', 21, 10, 5, 4, 2);
  const r = T.review(s, live);
  assert.strictEqual(r.points, 107, '26+40+41, 4분에 31점(간단히 넣은 경기)은 뺌(12/23)'); assert.strictEqual(r.close, 2);
  assert.strictEqual(r.spanMin, 58, '17:30 시작 ~ 18:28 끝'); assert.strictEqual(r.avgMin, 17, '(10+25+18)/3 = 17.7 → 17, 4분에 31점은 간단히 넣은 경기라 뺌(12/23)');
  assert.deepStrictEqual(r.courts, { 1: 3, 2: 1 });
});
test('review 어워드: 전승(2승 이상·무패) · 압도(2경기 이상, 득점÷(득점+실점) 최고) · 대승(점수 차 최대) · 명승부(점수 차 최소, 같으면 총점 큰 쪽) · 최장·최단 경기(5분 미만은 결과만 넣은 경기로 보고 뺌)', () => {
  const s = revSetup(), live = {};
  const ab = doneAt(s, live, '1t0', '1t1', 21, 5, 0, 10), ac = doneAt(s, live, '1t0', '1t2', 21, 19, 12, 25), bc = doneAt(s, live, '1t1', '1t2', 21, 20, 40, 18);
  doneAt(s, live, '2t0', '2t1', 21, 10, 5, 4, 2);
  const a = T.review(s, live).awards;
  assert.deepStrictEqual(a.perfect.teams, ['1t0'], '2t0은 1승뿐이라 전승 아님');
  assert.deepStrictEqual(a.dominant.teams, ['1t0'], '2t0(21/31)은 1경기라 뺌, 1t0 42/66');
  assert.strictEqual(a.bigwin.match, ab); assert.strictEqual(a.bigwin.value, 16);
  assert.strictEqual(a.thriller.match, bc); assert.strictEqual(a.thriller.value, 1);
  assert.strictEqual(a.longest.match, ac); assert.strictEqual(a.longest.value, 25);
  assert.strictEqual(a.fastest.match, ab, '4분짜리 2조 경기는 뺌'); assert.strictEqual(a.fastest.value, 10);
  assert.strictEqual(a.streak, null, '3연승 이상만');
});
test('review 연승왕: 끝난 시각 순서로 가장 긴 연승(3연승 이상), 같으면 둘 다', () => {
  const s = mkSetup([{ id: '1', n: 4 }]); s.matches = T.groupMatches(s); const live = {};
  doneAt(s, live, '1t0', '1t1', 21, 3, 0, 10); doneAt(s, live, '1t0', '1t2', 21, 3, 20, 10); doneAt(s, live, '1t0', '1t3', 21, 3, 40, 10);
  doneAt(s, live, '1t1', '1t2', 21, 3, 5, 10); doneAt(s, live, '1t1', '1t3', 21, 3, 25, 10); doneAt(s, live, '1t2', '1t3', 21, 3, 45, 10);
  const r = T.review(s, live).awards.streak;
  assert.deepStrictEqual(r && r.teams, ['1t0']); assert.strictEqual(r.value, 3);
});
test('myReview: 내 팀 전적·득실·경기 시간 합·조 순위, 베스트(가장 크게 이긴 경기)·아쉬운 경기(가장 적게 진 경기)', () => {
  const s = revSetup(), live = {};
  const ab = doneAt(s, live, '1t0', '1t1', 21, 5, 0, 10), ac = doneAt(s, live, '1t0', '1t2', 21, 19, 12, 25), bc = doneAt(s, live, '1t1', '1t2', 21, 20, 40, 18);
  let m = need('myReview')(s, live, '1t2');
  assert.deepStrictEqual([m.w, m.l, m.pf, m.pa, m.mins, m.rank, m.of], [0, 2, 39, 42, 43, 3, 3]);
  assert.strictEqual(m.best, null); assert.strictEqual(m.worst.match, bc); assert.strictEqual(m.worst.value, 1);
  m = T.myReview(s, live, '1t0');
  assert.deepStrictEqual([m.w, m.l, m.rank], [2, 0, 1]); assert.strictEqual(m.best.match, ab); assert.strictEqual(m.best.value, 16); assert.strictEqual(m.worst, null);
  assert.strictEqual(T.myReview(s, live, 'nope'), null);
});
test('review: 앱이 들고 있는 시간은 숫자(ms, tourney_app이 Date.parse 해 둠) — 문자열과 같은 결과', () => {
  const s = revSetup(), live = {};
  doneAt(s, live, '1t0', '1t1', 21, 5, 0, 10); doneAt(s, live, '1t0', '1t2', 21, 19, 12, 25);
  const iso = T.review(s, live);
  Object.values(live).forEach(L => { L.started_at = Date.parse(L.started_at); L.finished_at = Date.parse(L.finished_at); });
  const num = T.review(s, live);
  assert.strictEqual(num.spanMin, iso.spanMin); assert.strictEqual(num.avgMin, 17); assert.strictEqual(num.awards.longest.value, 25);
  assert.strictEqual(T.myReview(s, live, '1t0').mins, 35);
});
test('12/17 myQueue(김형준 "내가 몇 번째고 몇 경기 뒤에 하겠구나 한눈에"): 남은 내 경기 전부 — 코트·앞에 남은 경기 수·약 몇 분 뒤, 시간 순. 끝난 경기는 빼고 진행 중이면 맨 앞', () => {
  const s = mkSetup([{ id: '1', n: 4 }]); s.groups[0].court = 1; s.matches = T.groupMatches(s);
  const q = T.courtQueue(s, 1), tid = q[0].a, now = Date.parse('2026-12-18T09:00:00Z');
  const mine = q.filter(m => m.a === tid || m.b === tid);
  let r = need('myQueue')(s, {}, tid, now);
  assert.strictEqual(r.length, mine.length, '내 경기 수만큼');
  assert.deepStrictEqual(r.map(x => x.m.id), mine.map(m => m.id), '코트 순서대로');
  assert.deepStrictEqual(r.map(x => x.ahead), mine.map(m => q.indexOf(m)), '앞에 남은 경기 수');
  assert.strictEqual(r[1].min, r[1].ahead * 15, '21점 한 경기 15분(기록 없을 때)');
  assert.strictEqual(r[0].court, 1); assert.strictEqual(r[0].at, now + r[0].min * 60000);
  const live = {}; live[q[0].id] = { status: 'done', score_a: 21, score_b: 10 }; live[q[1].id] = { status: 'playing', court: 1, score_a: 3, score_b: 2, started_at: now - 5 * 60000 };
  r = T.myQueue(s, live, tid, now);
  assert.ok(!r.some(x => x.m.id === q[0].id), '끝난 경기 없음');
  const first = r[0]; assert.strictEqual(first.kind, mine.includes(q[1]) ? 'playing' : 'wait');
  assert.deepStrictEqual(T.myNext(s, live, tid, now) && T.myNext(s, live, tid, now).m.id, first.m.id, 'myNext = 첫 칸');
});
test('12/17 groupNext(김형준 "대진 더 간단하게"): 그 조 경기 중 진행 중 + 기다리는 경기 n개 — 코트·앞에 남은 수·약 몇 분 뒤, 시각 순', () => {
  const s = etaSetup(), q = T.courtQueue(s, 1), live = {};
  live[q[0].id] = { status: 'done', score_a: 21, score_b: 3 };
  live[q[1].id] = { status: 'playing', court: 1, score_a: 5, score_b: 4, started_at: T0 };
  const r = need('groupNext')(s, live, 'a', T0, 3);
  assert.strictEqual(r.length, 4, '진행 중 1 + 기다림 3');
  assert.deepStrictEqual(r.map(x => x.kind), ['playing', 'wait', 'wait', 'wait']);
  assert.deepStrictEqual(r.slice(1).map(x => x.m.id), q.slice(2, 5).map(m => m.id), '코트 순서대로');
  assert.deepStrictEqual(r.slice(1).map(x => x.ahead), [1, 2, 3], '진행 중 경기도 앞에 셈');
  assert.strictEqual(r[1].min, 15, '진행 중 경기는 평균 15분에서 지난 0분');
  assert.ok(r.every(x => x.m.group === 'a'), '그 조 경기만');
  assert.strictEqual(T.groupNext(s, live, 'b', T0, 3).filter(x => x.kind === 'wait').length, 3);
});
// ---- 12/17 22:16 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형 … 도우미들 권한" + 순서 바꾸기 · 다른 코트로 보내기 ----
test('12/17 courtQueue: 경기에 court를 주면(다른 코트로 보냄) 원래 코트에서 빠지고 그 코트 순서에 들어감 — 한 코트 조도', () => {
  const s = etaSetup(), q1 = ids(T.courtQueue(s, 1)), mv = q1[3];
  s.matches.find(m => m.id === mv).court = 2;
  assert.ok(!ids(T.courtQueue(s, 1)).includes(mv), '1코트에서 빠짐');
  assert.ok(ids(T.courtQueue(s, 2)).includes(mv), '2코트에 들어감');
  s.order = { 2: [mv] };
  assert.strictEqual(T.courtQueue(s, 2)[0].id, mv, '순서 목록대로 맨 앞');
  const e = T.myQueue(s, {}, T.courtQueue(s, 2)[0].a, T0).find(x => x.m.id === mv);
  assert.strictEqual(e.court, 2, '예상 시각도 옮긴 코트 기준');
});
test('12/17 moveToCourt: 남은 경기를 다른 코트의 다음 경기로(시작한 경기 뒤 첫 자리), 시작한 경기는 못 옮김', () => {
  const s = etaSetup(), q1 = ids(T.courtQueue(s, 1)), q2 = ids(T.courtQueue(s, 2)), live = {};
  live[q2[0]] = { status: 'done' }; live[q2[1]] = { status: 'playing', court: 2 };
  const r = need('moveToCourt')(s, live, q1[4], 2);
  assert.deepStrictEqual(r.order, [q2[0], q2[1], q1[4], ...q2.slice(2)]);
  assert.strictEqual(r.court, 2);
  assert.strictEqual(T.moveToCourt(s, live, q2[1], 1).err, 'in_play');
  assert.strictEqual(T.moveToCourt(s, live, q2[2], 2).err, 'same_court');
});
test('12/17 staffFocus: 도우미가 뛰는 조 = 담당 조(코트 목록과 함께), 참가자 아니면 null', () => {
  const s = etaSetup();
  const pid = s.entrants.find(e => (s.teams.find(t => t.group === 'b').e || []).includes(e.id)).player_id;
  assert.deepStrictEqual(need('staffFocus')(s, pid), { group: 'b', courts: [2] });
  assert.strictEqual(T.staffFocus(s, 'nobody'), null);
});
// ---- 12/23 09:43 김형준 "막바지에 15점 => 결과 저장이 안돼서 임의로 25,21점으로 끝낸 경기들도 있음" ----
test('12/23 리뷰: 점수를 임의로 채우거나 직접 넣은 경기는 승패에만 쓰고 명장면·접전·시간에서 뺌', () => {
  const s = { groups: [{ id: 'g', name: '소갈비', format: 'league', target: 21 }], entrants: [], teams: ['a', 'b', 'c', 'd'].map(x => ({ id: x, group: 'g', e: [], name: x })), matches: [] }, live = {};
  let t = Date.parse('2026-12-18T09:00:00Z');
  const put = (id, a, b, sa, sb, min, over) => { s.matches.push({ id, group: 'g', stage: 'league', no: s.matches.length + 1, a, b, start_a: 0, start_b: 0, target: 21 }); live[id] = Object.assign({ status: 'done', score_a: sa, score_b: sb, started_at: t, finished_at: t += min * 60000, version: sa + sb + 2, played_court: 1 }, over); };
  put('real1', 'a', 'b', 21, 12, 10); put('real2', 'c', 'd', 21, 19, 12); put('real3', 'a', 'c', 21, 15, 9);
  put('fill', 'b', 'd', 21, 5, 3);                       // 3분에 26점 = 한 점 7초
  put('typed', 'a', 'd', 21, 20, 14, { version: 20 });   // 누른 횟수보다 점수가 큼 = 결과 넣기
  put('cut', 'b', 'c', 15, 14, 8);                       // 목표 점수 아래 = 고친 경기
  const r = T.review(s, live);
  assert.deepStrictEqual([r.allDone, r.played, r.rough], [true, 6, 3], '경기 수·끝남은 그대로');
  assert.strictEqual(r.teams.a.w, 3, '승패는 다 셈');
  assert.deepStrictEqual([r.awards.bigwin.match, r.awards.thriller.match, r.awards.longest.match, r.awards.fastest.match], ['real1', 'real2', 'real2', 'real3']);
  assert.strictEqual(r.close, 1); assert.strictEqual(r.avgMin, 10, '(10+12+9)/3');
  assert.strictEqual(r.points, 33 + 40 + 36, '총점도 진짜 점수만(12/23 10:03)');
  assert.deepStrictEqual(['real1', 'fill', 'typed', 'cut'].map(id => T.roughMatch(s.matches.filter(m => m.id === id)[0], live[id])), [false, true, true, true]);
  const b = T.myReview(s, live, 'b');
  assert.deepStrictEqual([b.w, b.l, b.best, b.worst.match], [2, 1, null, 'real1'], '베스트 경기도 진짜 점수만');
});

console.log('\n' + passed + ' passed');
