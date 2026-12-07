// 12/18 아듀뚱뚱배 실제 대진(밴드 12/7 공지) 모양으로 끝나는 시각 시뮬레이션 (개발 전용)
// node tools/sim_1218.js [횟수]
// 가정(실제 기록 아님): 21점 경기 13±3분, 25점 경기 15.5±3.5분(8~25분으로 자름), 교대·난타 2~5분,
//   코트 첫 경기 앞 몸풀기 5~10분, 시작 17:30. 같은 사람은 동시에 두 코트 못 감
// 조: 캐비어 4팀 2바퀴 25점 / 소갈비 5팀 1바퀴 + 계단식 4경기 / 퀸데이 6팀 1바퀴 + 6강2·준결승2·결승1 /
//     양갈비·닭갈비 5팀 1바퀴 + 계단식 4경기 / 스페셜 4경기(정채원이 4경기 다 나옴)
'use strict';
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r, m, sd) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return m + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// 팀 = 선수 2명(이름 대신 조·번호). 스페셜에 나오는 사람만 실제 소속 팀과 이어 줌(동시 출전 막기용)
const G = [
  { id: 'cav', n: 4, laps: 2, target: 25, po: 'none' },
  { id: 'sog', n: 5, laps: 1, target: 21, po: 'ladder' },
  { id: 'queen', n: 6, laps: 1, target: 21, po: 'six' },
  { id: 'yd', n: 5, laps: 1, target: 21, po: 'ladder' },
];
const P = t => [t + 'a', t + 'b'];
// 스페셜: 공지의 사람을 팀 선수 자리로 (박지섭=cav2, 서주영=queen2, 한지윤=queen1, 김다영=queen5, 이민석=sog3, 김용숙=yd1, 양연욱=yd5, 이영승=yd2, 여현서=yd3), 나머지는 다른 경기 없는 사람
const SPECIAL = [
  ['queen2a', '정채원', '서민희', 'yd3b'],
  ['cav2b', '정채원', '다영남편', 'queen5b'],
  ['queen1b', '정채원', 'yd5a', 'yd2b'],
  ['queen2a', '정채원', 'sog3b', 'yd1b'],
];
function buildMatches() {
  const M = [];
  G.forEach(g => {
    const T = Array.from({ length: g.n }, (_, i) => g.id + (i + 1));
    for (let lap = 0; lap < g.laps; lap++) for (let i = 0; i < g.n; i++) for (let j = i + 1; j < g.n; j++)
      M.push({ id: `${g.id}-L${lap}-${i}-${j}`, g: g.id, kind: 'league', target: g.target, players: [...P(T[i]), ...P(T[j])], teams: [T[i], T[j]] });
    if (g.po === 'ladder') for (let k = 1; k <= 4; k++) M.push({ id: `${g.id}-PO${k}`, g: g.id, kind: 'po', target: 21, step: k, needs: k === 1 ? 'league' : `${g.id}-PO${k - 1}` });
    if (g.po === 'six') {
      M.push({ id: `${g.id}-Q1`, g: g.id, kind: 'po', target: 21, needs: 'league' }, { id: `${g.id}-Q2`, g: g.id, kind: 'po', target: 21, needs: 'league' });
      M.push({ id: `${g.id}-S1`, g: g.id, kind: 'po', target: 21, needs: `${g.id}-Q1` }, { id: `${g.id}-S2`, g: g.id, kind: 'po', target: 21, needs: `${g.id}-Q2` });
      M.push({ id: `${g.id}-F`, g: g.id, kind: 'po', target: 21, needs: [`${g.id}-S1`, `${g.id}-S2`] });
    }
  });
  SPECIAL.forEach((p, i) => M.push({ id: 'sp' + (i + 1), g: 'sp', kind: 'sp', target: 21, players: p }));
  return M;
}

// opt: courts, home(조→코트, 없으면 아무 코트), late({선수: 분})
function runOnce(r, opt) {
  const M = buildMatches(), done = {}, freeAt = {}, played = {}, busy = {};
  const courts = Array.from({ length: opt.courts }, (_, i) => i + 1), cAt = {}, started = {};
  courts.forEach(c => { cAt[c] = 0; });
  const late = opt.late || {};
  const ready = (pl, t) => (late[pl] || 0) <= t && (freeAt[pl] || 0) <= t && !busy[pl];
  // 플레이오프 경기에 나올 팀: 리그가 끝나면 무작위 순위로 정함(시간 계산엔 사람이 겹치는지만 중요)
  const rank = {};
  const leagueDone = g => M.every(m => m.g !== g || m.kind !== 'league' || done[m.id]);
  function poPlayers(m) {
    const g = G.find(x => x.id === m.g);
    if (!rank[m.g]) { const T = Array.from({ length: g.n }, (_, i) => g.id + (i + 1)); for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; } rank[m.g] = T; }
    const R = rank[m.g], pick = k => P(R[k - 1]);
    if (m.step) { const up = R[4 - m.step]; return [...P(up), ...pick(5)]; }   // 대충: 위로 올라오는 팀은 5위 쪽 선수로 둠
    const map = { Q1: [4, 5], Q2: [3, 6], S1: [1, 4], S2: [2, 3], F: [1, 2] };
    const k = m.id.split('-')[1]; return [...pick(map[k][0]), ...pick(map[k][1])];
  }
  const can = (m, t) => {
    if (done[m.id] || m.on) return false;
    if (m.needs === 'league' && !leagueDone(m.g)) return false;
    const needs = Array.isArray(m.needs) ? m.needs : m.needs && m.needs !== 'league' ? [m.needs] : [];
    if (needs.some(n => !done[n])) return false;
    const pl = m.players || poPlayers(m);
    return pl.every(p => ready(p, t));
  };
  // 남은 일이 많은 조 먼저(가장 늦게 끝날 조를 앞당김), 같으면 덜 친 사람·오래 쉰 사람, 스페셜은 맨 뒤
  const remain = g => M.filter(m => m.g === g && !done[m.id]).length;
  let t = 0, finish = 0, n = 0;
  const events = [];   // [끝나는 시각, 코트, 경기]
  for (let guard = 0; guard < 5000 && Object.keys(done).length < M.length; guard++) {
    // 가장 먼저 비는 코트에서 넣을 경기 고르기
    const c = courts.slice().sort((x, y) => cAt[x] - cAt[y])[0];
    t = cAt[c];
    // 이 시각까지 끝난 경기 정리
    events.sort((a, b) => a[0] - b[0]);
    while (events.length && events[0][0] <= t) { const [, , m] = events.shift(); done[m.id] = true; (m.pl).forEach(p => { busy[p] = false; }); }
    let cands = M.filter(m => can(m, t));
    if (opt.home) { const h = cands.filter(m => opt.home[m.g] === c || (opt.extra && (opt.extra[m.g] || []).includes(c))); if (h.length) cands = h; else if (opt.strict) cands = cands.filter(m => m.g === 'sp' || opt.home[m.g] == null); }
    if (!cands.length) {
      const nexts = events.map(e => e[0]).concat(Object.values(late)).filter(x => x > t);
      if (!nexts.length) { cAt[c] = Infinity; if (courts.every(x => cAt[x] === Infinity)) break; continue; }   // 이 코트는 더 넣을 경기 없음
      cAt[c] = Math.min(...nexts); continue;
    }
    const key = m => {
      const pl = m.players || poPlayers(m);
      const rest = Math.min(...pl.map(p => t - (freeAt[p] || 0)));
      return [m.kind === 'sp' && opt.spLast ? 1 : 0, rest < 2 && pl.some(p => played[p]) ? 1 : 0, -remain(m.g), Math.max(...pl.map(p => played[p] || 0)), -rest];
    };
    cands.sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
    const m = cands[0], pl = m.players || poPlayers(m);
    // D: 경기 시간 가정 — 기본(처음 가정) 또는 opt.dur(다승왕 12/2 실제 기록 등)
    const D = opt.dur || { m21: 13, sd21: 3, m25: 15.5, sd25: 3.5, gap: [2, 5], warm: [5, 10] };
    const base = m.target === 25 ? normal(r, D.m25, D.sd25) : normal(r, D.m21, D.sd21);
    const warm = started[c] ? 0 : D.warm[0] + r() * (D.warm[1] - D.warm[0]); started[c] = true;
    const d = Math.min(25, Math.max(8, base)) + D.gap[0] + r() * (D.gap[1] - D.gap[0]) + warm;
    m.on = true; m.pl = pl; m.end = t + d; pl.forEach(p => { busy[p] = true; freeAt[p] = t + d; played[p] = (played[p] || 0) + 1; });
    cAt[c] = t + d; events.push([t + d, c, m]); finish = Math.max(finish, t + d); n++;
    if (opt.trace) opt.trace.push([Math.round(t), c, m.id, Math.round(d)]);
  }
  const gEnd = {}; M.forEach(m => { if (m.end != null) gEnd[m.g] = Math.max(gEnd[m.g] || 0, m.end); });
  return { finish, n, total: M.length, gEnd };
}
const hm = m => { const x = 17 * 60 + 30 + Math.round(m); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
function run(runs, opt, seed) {
  const r = rng(seed || 7), fin = [], ends = {};
  let bad = 0;
  for (let i = 0; i < runs; i++) {
    const res = runOnce(r, opt);
    if (res.n !== res.total) bad++;
    fin.push(res.finish); Object.keys(res.gEnd).forEach(g => { (ends[g] = ends[g] || []).push(res.gEnd[g]); });
  }
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  return { 평균: hm(avg(fin)), '빠르면(10%)': hm(pct(fin, .1)), '늦으면(90%)': hm(pct(fin, .9)), 조별끝평균: Object.fromEntries(Object.keys(ends).map(g => [g, hm(avg(ends[g]))])), 못끝냄: bad };
}
if (require.main === module) {
  const N = +process.argv[2] || 2000;
  const H4 = { cav: 1, sog: 2, queen: 3, yd: 4 };
  const out = {
    '★★ 돼장 확정 코트·순서 고정 + 다승왕 12/2 실제 경기 시간(21점 13.6±3.1분, 교대 0.5~1.5분, 25점은 21점의 25/21배)': run(N, { courts: 4, home: { yd: 1, sp: 1, queen: 2, cav: 3, sog: 4 }, strict: true, dur: { m21: 13.6, sd21: 3.1, m25: 13.6 * 25 / 21, sd25: 3.1 * 25 / 21, gap: [0.5, 1.5], warm: [5, 10] } }),
        '★ 돼장 확정(12/7): 1코트 양갈비닭갈비+스페셜, 2코트 퀸데이, 3코트 캐비어, 4코트 소갈비, 코트 고정·순서 고정': run(N, { courts: 4, home: { yd: 1, sp: 1, queen: 2, cav: 3, sog: 4 }, strict: true }),
        '4코트 · 스페셜을 중간중간(빈 코트·사람 쉴 때)': run(N, { courts: 4, home: H4 }),
    '4코트 · 스페셜을 맨 끝에': run(N, { courts: 4, home: H4, spLast: true }),
    '4코트 · 코트 안 정하고 남은 경기 많은 조부터(퀸데이를 여러 코트로)': run(N, { courts: 4 }),
    '4코트 · 퀸데이만 2코트(3·4), 양갈비닭갈비는 캐비어 끝난 뒤 1코트': run(N, { courts: 4, home: { cav: 1, sog: 2, queen: 3, yd: 4 }, extra: { queen: [3, 4] } }),
    '3코트 · 스페셜을 중간중간': run(N, { courts: 3 }),
    '3코트 · 스페셜을 맨 끝에': run(N, { courts: 3, spLast: true }),
    '4코트 · 한 명 40분 늦음(코트 안 정함)': run(N, { courts: 4, late: { queen3a: 40 } }),
    '3코트 · 한 명 40분 늦음': run(N, { courts: 3, late: { queen3a: 40 } }),
  };
  console.log(JSON.stringify({ runs: N, matches: buildMatches().length, out }, null, 1));
}
module.exports = { runOnce, run, buildMatches };
