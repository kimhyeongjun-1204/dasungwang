// 뚱뚱배 경기 순서 시뮬레이션 (개발 전용, 가짜 데이터) — node tools/sim_order.js [runs]
// 12/18 대회 모양(4개 조 × 5팀 리그 1바퀴 = 40경기, 랍스터 1코트·소갈비 2코트·양갈비/닭갈비 3코트)으로
// '다음 경기 고르는 방식'마다 대회를 끝까지 여러 번 돌려 대기·연속 경기·끝나는 시각을 잼
// 가정(실제 기록 아님): 경기 시간 = 평균 13분·표준편차 3분(8~22분), 코트 교대 1분, 시작 17:30
// node tools/sim_order.js 1000 13 3 2-5 5-10 → 교대·난타 2~5분, 코트 첫 경기 앞 몸풀기 5~10분 더
'use strict';
const T = require('../tourney.js');

// ---- 같은 결과가 다시 나오게 씨앗 있는 난수 ----
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r, mean, sd) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---- 대회 모양 ----
function mkSetup() {
  const setup = { groups: [], entrants: [], teams: [], matches: [] };
  let k = 0;
  ['랍스터', '소갈비', '양갈비', '닭갈비'].forEach((nm, gi) => {
    const id = String(gi + 1);
    setup.groups.push({ id, name: nm, format: 'league', target: 21, court: COURTS4 ? gi + 1 : (gi < 3 ? gi + 1 : 3) });
    for (let i = 0; i < 5; i++) {
      const e = [];
      for (let j = 0; j < 2; j++) { k++; setup.entrants.push({ id: 'e' + k, player_id: 'q' + k, arrive: null }); e.push('e' + k); }
      setup.teams.push({ id: id + 't' + (i + 1), group: id, e, name: null });
    }
  });
  setup.matches = T.groupMatches(setup, { slotMinutes: 15 });
  return setup;
}
const COURTS4 = process.env.SIM_COURTS !== '3';   // 12/2 김형준: 4개 조 = 4코트 (SIM_COURTS=3 이면 예전 3코트 모양)
const SETUP = mkSetup();
const COURT = {}; SETUP.groups.forEach(g => { COURT[g.id] = g.court; });

// ---- 다음 경기 고르는 방식 ----
// cands: 그 코트에서 지금 할 수 있는 경기(사람이 다 왔고 아직 안 한 경기), S: 지금 상태
const games = (S, tid) => S.played[tid] || 0;
const restOf = (S, tid) => S.now - S.freeAt[tid];   // 마지막 경기가 끝난 뒤(또는 도착·시작 뒤) 지난 분
const justPlayed = (S, court, m) => (S.played[m.a] && S.now - S.freeAt[m.a] < 2) || (S.played[m.b] && S.now - S.freeAt[m.b] < 2) ? 1 : 0;   // 방금(2분 안) 끝낸 팀이 낌
function fairKey(S, court) {
  return (x, y) => (justPlayed(S, court, x) - justPlayed(S, court, y))
    || ((games(S, x.a) + games(S, x.b)) - (games(S, y.a) + games(S, y.b)))
    || (Math.min(restOf(S, y.a), restOf(S, y.b)) - Math.min(restOf(S, x.a), restOf(S, x.b)))
    || (x.no - y.no);
}
// cross: 빈 코트가 다른 조 경기도 가져감(자기 코트 조 경기가 있으면 그게 먼저) / any: 코트 상관없이 가장 공정한 경기
const homeFirst = (court, f) => (S, c, cands) => { const h = cands.filter(m => COURT[m.group] === c); return f(S, c, h.length ? h : cands); };
const over2 = (S, court, cands) => {
  const over = cands.filter(m => Math.max(S.skip[m.a] || 0, S.skip[m.b] || 0) >= 2);
  if (over.length) return over.sort((x, y) => Math.max(S.skip[y.a] || 0, S.skip[y.b] || 0) - Math.max(S.skip[x.a] || 0, S.skip[x.b] || 0) || fairKey(S, court)(x, y))[0];
  return cands.slice().sort(fairKey(S, court))[0];
};
const POLICY = {
  '대진 순서': (S, court, cands) => cands.slice().sort((x, y) => x.no - y.no)[0],
  '연속만 막기': (S, court, cands) => cands.slice().sort((x, y) => (justPlayed(S, court, x) - justPlayed(S, court, y)) || (x.no - y.no))[0],
  '공정(연속 금지·덜 친 팀·오래 쉰 팀)': (S, court, cands) => cands.slice().sort(fairKey(S, court))[0],
  '공정 + 30분 넘게 기다리면 최우선': (S, court, cands) => {
    const over = cands.filter(m => Math.max(restOf(S, m.a), restOf(S, m.b)) > 30);
    if (over.length) return over.sort((x, y) => Math.max(restOf(S, y.a), restOf(S, y.b)) - Math.max(restOf(S, x.a), restOf(S, x.b)) || (x.no - y.no))[0];
    return cands.slice().sort(fairKey(S, court))[0];
  },
  '공정 + 차례가 2번 밀리면 최우선': over2,
  '[코트 나눠 쓰기] 대진 순서': Object.assign(homeFirst(0, (S, c, cands) => cands.slice().sort((x, y) => x.no - y.no || x.group.localeCompare(y.group))[0]), { cross: true }),
  '[코트 나눠 쓰기] 공정 + 2번 밀리면 최우선': Object.assign(homeFirst(0, over2), { cross: true }),
  '[코트 상관없이] 공정 + 2번 밀리면 최우선': Object.assign((S, c, cands) => over2(S, c, cands), { cross: true }),
};

// ---- 상황 ----
// late: 늦게 오는 사람 [{ e(참가자 순번 0~39), min }]
const SCEN = {
  '아무도 안 늦음': r => [],
  '한 명 40분 늦음': r => [{ e: Math.floor(r() * 40), min: 40 }],
  '한 명 60분 늦음': r => [{ e: Math.floor(r() * 40), min: 60 }],
  '세 명 10~40분 늦음': r => { const s = new Set(); while (s.size < 3) s.add(Math.floor(r() * 40)); return [...s].map(e => ({ e, min: 10 + Math.floor(r() * 31) })); },
};

// ---- 대회 한 번 ----
function runOnce(policy, late, r, dur) {
  const arrive = {};   // 팀 → 다 모이는 분
  SETUP.teams.forEach(t => { arrive[t.id] = 0; });
  late.forEach(x => { const eid = 'e' + (x.e + 1); const t = SETUP.teams.find(tt => tt.e.indexOf(eid) >= 0); arrive[t.id] = Math.max(arrive[t.id], x.min); });
  const S = { now: 0, played: {}, freeAt: Object.assign({}, arrive), lastOn: {}, skip: {}, started: {} };
  const left = new Set(SETUP.matches.map(m => m.id)), byId = {}; SETUP.matches.forEach(m => { byId[m.id] = m; });
  const courts = COURTS4 ? [1, 2, 3, 4] : [1, 2, 3], busyUntil = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const gaps = [], b2b = { n: 0, late: 0 }, idle = { m: 0 };
  let maxDiff = 0, finish = 0;
  const teamGroup = {}; SETUP.teams.forEach(t => { teamGroup[t.id] = t.group; });
  // 사건 시뮬레이션: 가장 먼저 비는 코트부터
  for (let guard = 0; guard < 500 && left.size; guard++) {
    const cross = !!policy.cross;
    const c = courts.filter(cc => cross || [...left].some(id => COURT[byId[id].group] === cc)).sort((x, y) => busyUntil[x] - busyUntil[y])[0];
    if (c == null) break;
    S.now = busyUntil[c];
    const mine = [...left].map(id => byId[id]).filter(m => cross || COURT[m.group] === c);
    const freeT = tid => arrive[tid] <= S.now && S.freeAt[tid] <= S.now;   // 왔고, 다른 코트에서 뛰는 중 아님
    let cands = mine.filter(m => freeT(m.a) && freeT(m.b));
    if (!cands.length) {   // 지금 넣을 경기 없음 → 누가 오거나 끝나는 때까지 코트가 놂
      const t = mine.map(m => Math.max(arrive[m.a], arrive[m.b], S.freeAt[m.a], S.freeAt[m.b])).filter(x => x > S.now);
      if (!t.length) break;
      const next = Math.min(...t);
      if (left.size) idle.m += next - S.now; busyUntil[c] = next; continue;
    }
    const m = policy(S, c, cands);
    // 차례 밀림: 할 수 있었는데 이번에 안 들어간 팀
    const inM = [m.a, m.b], eligible = new Set(); cands.forEach(x => { eligible.add(x.a); eligible.add(x.b); });
    eligible.forEach(tid => { if (inM.indexOf(tid) < 0) S.skip[tid] = (S.skip[tid] || 0) + 1; });
    inM.forEach(tid => {
      const g = S.now - S.freeAt[tid];
      gaps.push({ team: tid, group: teamGroup[tid], court: c, wait: g, first: !S.played[tid], late: arrive[tid] > 0 });
      if (S.played[tid] && g < 2) { b2b.n++; if (arrive[tid] > 0) b2b.late++; }   // 끝나고 2분 안에 또 경기 = 연속
      S.skip[tid] = 0;
    });
    // 경기 시간 + 교대·난타(dur.gap: [최소, 최대]분, 코트 첫 경기는 dur.warm 만큼 더)
    const gap = dur.gap ? dur.gap[0] + r() * (dur.gap[1] - dur.gap[0]) : 1;
    const warm = dur.warm && !S.started[c] ? dur.warm[0] + r() * (dur.warm[1] - dur.warm[0]) : 0;
    S.started[c] = true;
    const d = Math.min(22, Math.max(8, normal(r, dur.mean, dur.sd))) + gap + warm;
    busyUntil[c] = S.now + d; finish = Math.max(finish, busyUntil[c]);
    inM.forEach(tid => { S.played[tid] = (S.played[tid] || 0) + 1; S.freeAt[tid] = S.now + d; });
    S.lastOn[c] = inM; left.delete(m.id);
    // 같은 조 경기 수 차이(이미 온 팀끼리)
    const g = m.group, here = SETUP.teams.filter(t => t.group === g && arrive[t.id] <= S.now).map(t => S.played[t.id] || 0);
    if (here.length) maxDiff = Math.max(maxDiff, Math.max(...here) - Math.min(...here));
  }
  // 늦은 팀과 같은 조의 다른 팀이 늦은 팀 도착 뒤 가장 오래 기다린 시간
  const lateTeams = SETUP.teams.filter(t => arrive[t.id] > 0);
  const lateGroups = new Set(lateTeams.map(t => t.group)), firstArr = Math.min(...lateTeams.map(t => arrive[t.id]).concat([Infinity]));
  const mateWait = Math.max(0, ...gaps.filter(x => lateGroups.has(x.group) && !x.late && x.wait >= 0).map(x => x.wait));
  return { gaps, b2b: b2b.n, b2bLate: b2b.late, mateWait: lateTeams.length ? mateWait : null, finish, idle: idle.m, maxDiff, left: left.size };
}

// ---- 여러 번 돌려 모으기 ----
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const hm = m => { const t = 17 * 60 + 30 + Math.round(m); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function run(runs, dur) {
  const out = [];
  Object.keys(SCEN).forEach((sn, si) => {
    Object.keys(POLICY).forEach(pn => {
      const r = rng(1000 + si);   // 방식마다 같은 상황(같은 지각자·같은 경기 시간 순서)을 쓰도록 상황별 같은 씨앗
      const maxW = [], allW = { 1: [], 2: [], 3: [] }, gW = { 1: [], 3: [] }, b2b = [], b2bL = [], mate = [], fin = [], diff = [], idle = [], over30 = [];
      let unfinished = 0;
      for (let i = 0; i < runs; i++) {
        const late = SCEN[sn](r);
        const res = runOnce(POLICY[pn], late, r, dur);
        if (res.left) unfinished++;
        const ws = res.gaps.map(x => x.wait);
        maxW.push(Math.max(...ws)); [1, 2, 3].forEach(c => res.gaps.filter(x => x.court === c).forEach(x => allW[c].push(x.wait)));
        res.gaps.forEach(x => { if (x.group === '1') gW[1].push(x.wait); if (x.group === '3' || x.group === '4') gW[3].push(x.wait); });
        b2b.push(res.b2b); b2bL.push(res.b2bLate); if (res.mateWait != null) mate.push(res.mateWait); fin.push(res.finish); diff.push(res.maxDiff); idle.push(res.idle); over30.push(ws.filter(w => w > 30).length);
      }
      out.push({ 상황: sn, 방식: pn,
        '최대 대기(분) 평균': +avg(maxW).toFixed(1), '최대 대기 95%': +pct(maxW, .95).toFixed(1),
        '대기 평균 랍스터': +avg(gW[1]).toFixed(1), '대기 평균 양갈비·닭갈비': +avg(gW[3]).toFixed(1), '양·닭 95%': +pct(gW[3], .95).toFixed(1),
        '늦은 팀 연속(회)': +avg(b2bL).toFixed(2), '늦은 팀 같은 조 최대 대기': mate.length ? +avg(mate).toFixed(1) : null,
        '30분 넘는 대기(회/대회)': +avg(over30).toFixed(2), '연속 경기(회/대회)': +avg(b2b).toFixed(2), '경기 수 차이 최대': +avg(diff).toFixed(2),
        '끝나는 시각(평균)': hm(avg(fin)), '코트 놂(분)': +avg(idle).toFixed(1), 못끝남: unfinished });
    });
  });
  return out;
}

if (require.main === module) {
  const runs = +process.argv[2] || 2000;
  const dur = { mean: +(process.argv[3] || 13), sd: +(process.argv[4] || 3) };
  if (process.argv[5]) { dur.gap = process.argv[5].split('-').map(Number); dur.warm = (process.argv[6] || '0-0').split('-').map(Number); }   // 예: 2-5 5-10
  const t0 = Date.now(), rows = run(runs, dur);
  console.log(JSON.stringify({ runs, dur, ms: Date.now() - t0, matches: SETUP.matches.length, rows }, null, 1));
}
module.exports = { run, runOnce, POLICY, SCEN, SETUP, rng };
