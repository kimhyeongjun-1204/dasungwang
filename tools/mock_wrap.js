// 가짜 서버용 연말 결산 데이터 (MOCK_WRAP=1). 이름은 가짜 서버 명단 그대로, 운동일·행사는 정해진 난수로 지어냄 (실제 밴드 기록 아님)
'use strict';
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function fakeWrap(state, year, asOf) {
  const r = rng(2026), ps = state.players.filter(p => p.active !== false).map(p => p.id), pick = n => ps.slice().sort(() => r() - 0.5).slice(0, n);
  const days = [], DOW = ['일', '월', '화', '수', '목', '금', '토'];
  for (let t = Date.parse(year + '-01-02T00:00:00Z'); t <= Date.parse(asOf + 'T00:00:00Z'); t += 864e5) {
    const d = new Date(t), w = d.getUTCDay(); if (w === 0 || w === 6) continue;
    if (r() < 0.1) continue;   // 쉬는 날
    const n = w === 3 ? 16 + Math.floor(r() * 8) : 3 + Math.floor(r() * 12), p = pick(Math.min(n, ps.length));
    days.push({ d: d.toISOString().slice(0, 10), t: DOW[w] + '요민턴', run: 1, n: p.length + Math.floor(r() * 3), p });
  }
  const team = () => pick(2);
  const events = [
    { d: year + '-04-10', kind: 'club', title: '청백전', p: pick(24) },
    { d: year + '-07-29', kind: 'club', title: '청백전', p: pick(20), win: pick(1), note: '우승 팀' },
    { d: year + '-06-12', kind: 'cup', title: '뚱뚱배', teams: [1, 2, 3, null, null].map(place => ({ g: '랍스터', p: team(), place })) },
    { d: year + '-06-21', kind: 'tour', title: '시 여성부대회', entries: [{ div: '혼복 30D', p: team(), res: 1 }, { div: '여복 40D', p: pick(1), x: ['다른 클럽 회원'], res: 2 }, { div: '혼복 40초심', p: team(), res: null }] },
    { d: year + '-10-17', kind: 'tour', title: '구청장배', entries: [{ div: '남복 30D', p: team(), res: 3 }, { div: '혼복 40D', p: team(), res: 1 }] },
    { d: year + '-10-26', kind: 'badge', title: '시 C조 승급', p: pick(1) },
  ];
  for (let i = 0; i < 14; i++) events.push({ d: year + '-' + String(1 + Math.floor(r() * 11)).padStart(2, '0') + '-1' + Math.floor(r() * 9), kind: 'treat', p: pick(1), what: ['포카리', '간식', '음료수', '과자'][i % 4] });
  return { year, asOf, days, events };
}
module.exports = { fakeWrap };
