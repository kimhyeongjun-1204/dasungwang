// 라뚱 2026 결산 (wrap.js) 테스트 — 구현 전에 작성. 데이터는 전부 가짜
const assert = require('assert');
let W = {};
try { W = require('./wrap.js'); } catch (e) { }
const L = require('./logic.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}

// 가짜 결산 데이터: 운동일 7일(1월 3주 + 2월 1주), 행사 몇 개
const DATA = {
  year: 2026, asOf: '2026-02-04',
  days: [
    { d: '2026-01-05', t: '월요민턴', run: 1, n: 5, p: ['a', 'b', 'c'] },      // 1주 월
    { d: '2026-01-07', t: '수요민턴', run: 1, n: 4, p: ['a', 'b', 'd'] },      // 1주 수
    { d: '2026-01-07', t: '적마대제전', run: 0, n: 3, p: ['a', 'c'] },          // 행사(운동일로 안 셈)
    { d: '2026-01-14', t: '수요민턴', run: 1, n: 3, p: ['a', 'b', 'b'] },      // 2주 수 (같은 사람 두 번 → 한 번)
    { d: '2026-01-28', t: '수요민턴', run: 1, n: 2, p: ['a', 'c'] },           // 4주 (3주는 빔)
    { d: '2026-02-02', t: '월요민턴', run: 1, n: 2, p: ['a', 'b'] },           // 5주 월
    { d: '2026-02-04', t: '수요민턴', run: 1, n: 1, p: ['a'] },                // 5주 수
    { d: '2026-02-06', t: '금요민턴', run: 1, n: 0, p: [] },
  ],
  events: [
    { d: '2026-01-07', kind: 'club', title: '적마대제전', p: ['a', 'c'], win: ['c'] },
    { d: '2026-01-20', kind: 'tour', title: '용인시 협회장기', entries: [
      { div: '혼복 30D', p: ['a', 'b'], res: 1 },
      { div: '남복 30초심', p: ['c'], x: ['외부'], res: null },
      { div: '여복 40D', p: ['b'], x: ['외부2'], res: 3 },
    ] },
    { d: '2026-01-25', kind: 'cup', title: '뚱뚱배', teams: [
      { g: '랍스터', p: ['a', 'd'], place: 2 }, { g: '랍스터', p: ['b'], x: ['외부3'], place: 1 }, { g: '랍스터', p: ['c', 'e'], place: null },
    ] },
    { d: '2026-01-09', kind: 'treat', p: ['b'], what: '포카리' },
    { d: '2026-01-30', kind: 'treat', p: ['b', 'c'], what: '내기 포카리' },
    { d: '2026-01-31', kind: 'treat', p: ['a'], what: '간식' },
    { d: '2026-02-01', kind: 'badge', title: '용인시 C조 승급', p: ['c'] },
  ],
};

test('attendance: 운동일(run)만, 같은 날 같은 사람은 한 번, 월·요일·첫날·마지막 날', () => {
  const a = W.attendance(DATA, 'a');
  assert.strictEqual(a.days, 6, '운동일 6일 (행사·같은 날 두 번 제외)');
  assert.strictEqual(a.of, 7, '클럽 운동일 7일');
  assert.deepStrictEqual(a.months.slice(0, 3), [4, 2, 0]);
  assert.strictEqual(a.dow[3], 4, '수요일 4번');
  assert.strictEqual(a.topDow, 3);
  assert.strictEqual(a.first, '2026-01-05');
  assert.strictEqual(a.last, '2026-02-04');
  const b = W.attendance(DATA, 'b');
  assert.strictEqual(b.days, 4, 'b: 1/5 1/7 1/14 2/2 (1/14 두 번 → 한 번)');
  const z = W.attendance(DATA, 'zz');
  assert.strictEqual(z.days, 0); assert.strictEqual(z.first, null); assert.strictEqual(z.rank, null);
});

test('attendance: 순위(같은 일수는 같은 순위)와 참여 인원, 연속 출석 주(월요일 시작 주)', () => {
  assert.strictEqual(W.attendance(DATA, 'a').rank, 1);
  assert.strictEqual(W.attendance(DATA, 'b').rank, 2);
  const c = W.attendance(DATA, 'c'), d = W.attendance(DATA, 'd');
  assert.strictEqual(c.days, 2); assert.strictEqual(c.rank, 3);
  assert.strictEqual(d.days, 1); assert.strictEqual(d.rank, 4);
  assert.strictEqual(W.attendance(DATA, 'a').people, 4, '운동일에 한 번이라도 나온 사람 4명');
  assert.strictEqual(W.attendance(DATA, 'a').streak, 2, 'a: 1주·2주 연속, 3주 빔, 4주·5주 연속 → 2');
  assert.strictEqual(W.attendance(DATA, 'b').streak, 2, 'b: 1·2주');
  assert.strictEqual(W.attendance(DATA, 'd').streak, 1);
});

test('mates: 같은 운동일에 겹친 횟수 많은 순, 같으면 이름(pid) 순, 나 빼고', () => {
  assert.deepStrictEqual(W.mates(DATA, 'a', 3), [{ p: 'b', n: 4 }, { p: 'c', n: 2 }, { p: 'd', n: 1 }]);
  assert.deepStrictEqual(W.mates(DATA, 'd', 5), [{ p: 'a', n: 1 }, { p: 'b', n: 1 }]);
  assert.deepStrictEqual(W.mates(DATA, 'zz', 3), []);
});

test('club: 운동일·신청 수(같은 날 중복 빼고)·가장 붐빈 날(n 기준)·출석 상위', () => {
  const c = W.club(DATA);
  assert.strictEqual(c.runDays, 7);
  assert.strictEqual(c.signups, 13, '3+3+2+2+2+1+0');
  assert.deepStrictEqual(c.busiest, { d: '2026-01-05', t: '월요민턴', n: 5 });
  assert.deepStrictEqual(c.top.slice(0, 2), [{ p: 'a', n: 6 }, { p: 'b', n: 4 }]);
  assert.strictEqual(c.tours, 1); assert.strictEqual(c.medals, 2, '대회 입상 2개(1위·3위)');
});

test('mine: 행사 참가·대회 출전(파트너·성적)·뚱뚱배 순위·찬조·배지', () => {
  const a = W.mine(DATA, 'a');
  assert.deepStrictEqual(a.club.map(x => x.title), ['적마대제전']);
  assert.deepStrictEqual(a.tours, [{ d: '2026-01-20', title: '용인시 협회장기', div: '혼복 30D', mates: ['b'], x: [], res: 1 }]);
  assert.deepStrictEqual(a.cups, [{ d: '2026-01-25', title: '뚱뚱배', g: '랍스터', mates: ['d'], x: [], place: 2 }]);
  assert.deepStrictEqual(a.medals, { 1: 1, 2: 1, 3: 0 }, '대회 1위 + 뚱뚱배 2위');
  assert.strictEqual(a.treats.length, 1);
  const b = W.mine(DATA, 'b');
  assert.strictEqual(b.treats.length, 2);
  assert.deepStrictEqual(b.medals, { 1: 2, 2: 0, 3: 1 });
  const c = W.mine(DATA, 'c');
  assert.deepStrictEqual(c.wins.map(x => x.title), ['적마대제전'], '행사 우승(win)');
  assert.deepStrictEqual(c.badges.map(x => x.title), ['용인시 C조 승급']);
  assert.deepStrictEqual(c.tours[0].x, ['외부'], '외부 파트너 이름');
  assert.deepStrictEqual(c.cups[0].mates, ['e']);
});

test('mine: 뚱뚱배 참가 명단(p)만 있고 입상 팀에 없으면 순위 없이 한 줄', () => {
  const D2 = { days: [], events: [{ d: '2026-06-12', kind: 'cup', title: '뚱뚱배', p: ['a', 'z'], teams: [{ g: '랍스터', p: ['a', 'b'], place: 1 }] }] };
  assert.deepStrictEqual(W.mine(D2, 'z').cups, [{ d: '2026-06-12', title: '뚱뚱배', g: '', mates: [], x: [], place: null }]);
  assert.strictEqual(W.mine(D2, 'a').cups.length, 1, '팀에 있으면 팀 줄 하나만');
});
test('treatRank: 찬조 횟수 순위(같은 횟수는 같은 순위)', () => {
  assert.deepStrictEqual(W.treatRank(DATA), [{ p: 'b', n: 2, rank: 1 }, { p: 'a', n: 1, rank: 2 }, { p: 'c', n: 1, rank: 2 }]);
});

// 다승왕전(앱 기록) — logic.js standings와 같은 기준(공식 경기만, 공개 전 편성 제외)
const STATE = {
  settings: { countBy: 'registered', seasonStart: '2026-10-07', seasonEnd: '2026-10-21', groups: [{ id: 'A', name: '캐비어·랍스터', winners: 1 }] },
  players: [{ id: 'a', name: '가가', group: 'A' }, { id: 'b', name: '나나', group: 'A' }, { id: 'c', name: '다다', group: 'A' }, { id: 'd', name: '라라', group: 'A' }, { id: 'e', name: '마마', group: 'A' }],
  weeks: [
    { date: '2026-10-07', matches: [
      { id: 'm1', pool: 'A', a: ['a', 'b'], b: ['c', 'd'], win: 'a' },
      { id: 'm2', pool: 'A', a: ['a', 'c'], b: ['b', 'e'], win: 'a' },
      { id: 'm3', pool: 'A', a: ['b', 'd'], b: ['e', 'c'], win: 'b', off: ['b'] },
    ] },
    { date: '2026-10-14', matches: [
      { id: 'm4', pool: 'A', a: ['a', 'd'], b: ['c', 'e'], win: 'b' },
      { id: 'm5', pool: 'A', a: ['a', 'b'], b: ['c', 'd'], win: 'b' },
    ] },
    { date: '2026-10-21', published: false, matches: [{ id: 'm6', pool: 'A', a: ['a', 'b'], b: ['c', 'd'], win: null }] },
  ],
};
test('dsw: 공식 승패·순위·제일 많이 이긴 파트너·제일 많이 만난 상대·최고의 주', () => {
  const r = W.dsw(STATE, 'a');
  assert.strictEqual(r.games, 4); assert.strictEqual(r.wins, 2); assert.strictEqual(r.losses, 2);
  assert.strictEqual(r.rank, L.standings(STATE).A.filter(x => x.id === 'a')[0].rank);
  assert.strictEqual(r.weeks, 2);
  assert.deepStrictEqual(r.partner, { p: 'b', w: 1, g: 2 }, 'b와 2번 같은 편, 1번 이김 (c와도 1승 1경기 → 승 같으면 경기 많은 쪽)');
  assert.deepStrictEqual(r.rival, { p: 'c', w: 1, l: 2, g: 3 }, 'c를 3번 상대(m1 승, m4·m5 패)');
  assert.deepStrictEqual(r.bestWeek, { date: '2026-10-07', w: 2, l: 0 });
  const e = W.dsw(STATE, 'e');
  assert.strictEqual(e.games, 3, 'm2·m3·m4 (m3는 b만 기록 제외 → e는 공식)');
  assert.strictEqual(W.dsw(STATE, 'zz').games, 0);
});

test('dswPreds: 돼블스플랜 적중·보너스는 logic.predictionRecord 그대로', () => {
  const preds = [{ player_id: 'a', week_date: '2026-10-07', mode: 'safe', picks: [{ match: 'm1', side: 'a' }, { match: 'm2', side: 'a' }] }];
  assert.deepStrictEqual(W.preds(STATE, preds, 'a'), L.predictionRecord(STATE, preds, 'a'));
});

test('cards: 기록 있는 카드만, 정해진 순서 (출석 → 메이트 → 다승왕전 → 뚱뚱배 → 대회 → 행사 → 찬조 → 클럽)', () => {
  const ids = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' }).map(c => c.id);
  assert.deepStrictEqual(ids, ['intro', 'attend', 'mates', 'dsw', 'cup', 'tour', 'club', 'treat', 'club-total', 'outro']);
  const d = W.cards({ data: DATA, state: STATE, preds: [], pid: 'd' }).map(c => c.id);
  assert.ok(d.indexOf('tour') < 0 && d.indexOf('treat') < 0, '기록 없는 카드는 빠짐');
  const none = W.cards({ data: DATA, state: { settings: STATE.settings, players: STATE.players, weeks: [] }, preds: [], pid: 'zz' }).map(c => c.id);
  assert.deepStrictEqual(none, ['intro', 'club-total', 'outro'], '기록이 하나도 없으면 클럽 카드만');
});

test('cards: 숫자는 계산 결과 그대로 (출석 카드 big = 일수, 다승왕 카드 = 승패)', () => {
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' });
  const at = cs.filter(c => c.id === 'attend')[0], dw = cs.filter(c => c.id === 'dsw')[0];
  assert.strictEqual(at.big, 6); assert.strictEqual(at.rank, 1);
  assert.strictEqual(dw.w, 2); assert.strictEqual(dw.l, 2);
});

test('cards: 외부 대회 카드의 메달은 외부 대회만(뚱뚱배 순위는 빼고)', () => {
  const t = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' }).filter(c => c.id === 'tour')[0];
  assert.deepStrictEqual(t.medals, { 1: 1, 2: 0, 3: 0 });
});
test('cards: 12/18 뚱뚱배(앱 대회 결과)를 주면 뚱뚱배 카드에 같이', () => {
  const cup = { title: '아듀 뚱뚱배', d: '2026-12-18', g: '랍스터', place: 1, w: 7, l: 1, of: 5, mates: ['b'] };
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a', appCup: cup });
  const c = cs.filter(x => x.id === 'cup')[0];
  assert.strictEqual(c.list.length, 2); assert.strictEqual(c.list[1].title, '아듀 뚱뚱배');
  assert.strictEqual(c.list[1].place, 1);
});

test('appCup: 앱 대회(12/18)에서 내 팀 순위·전적·파트너(회원 pid, 게스트는 이름)', () => {
  const t = { id: 't1', name: '아듀 뚱뚱배', date: '2026-12-18', setup: {
    groups: [{ id: 'g1', name: '1시드 캐비어·랍스터' }],
    entrants: [{ id: 'e1', player_id: 'a' }, { id: 'e2', player_id: 'b' }, { id: 'e3', name: '손님' }, { id: 'e4', player_id: 'c' }],
    teams: [{ id: 't1a', group: 'g1', e: ['e1', 'e2'] }, { id: 't1b', group: 'g1', e: ['e3', 'e4'] }] } };
  const deps = { myReview: (s, live, tid) => ({ w: 3, l: 1, of: 5, group: 'g1' }), place: (s, live, tid) => (tid === 't1a' ? 2 : 4), groupName: g => '캐비어·랍스터' };
  assert.deepStrictEqual(W.appCup(t, {}, 'a', deps), { d: '2026-12-18', title: '아듀 뚱뚱배', g: '캐비어·랍스터', place: 2, w: 3, l: 1, of: 5, mates: ['b'], x: [] });
  assert.deepStrictEqual(W.appCup(t, {}, 'c', deps).x, ['손님']);
  assert.strictEqual(W.appCup(t, {}, 'zz', deps), null);
  assert.strictEqual(W.appCup(null, {}, 'a', deps), null);
});

// ---- 화면 (wrap_view.js): 문자열만 확인 ----
let V = {};
try { V = require('./wrap_view.js'); } catch (e) { }
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PM = { a: { id: 'a', name: '가가', group: 'A', grade: '랍스터' }, b: { id: 'b', name: '나나', group: 'A', grade: '소갈비' }, c: { id: 'c', name: '다<다', group: 'A' }, d: { id: 'd', name: '라라', group: 'A' }, e: { id: 'e', name: '마마', group: 'A' } };
const VCTX = { esc, md: d => (+d.slice(5, 7)) + '/' + (+d.slice(8)), pm: () => PM, gradeCh: { '랍스터': 'lb', '소갈비': 'bf' }, groups: STATE.settings.groups };
test('12/23 이전·다음 버튼은 카드 양옆 가운데: 쪽수 줄 밖, 첫 장엔 이전 없음 · 마지막 장엔 다음 없음', () => {
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' }), at = i => V.overlay(VCTX, { pid: 'a', i, cards: cs });
  const n = h => ['wr-prev', 'wr-next'].map(a => (h.match(new RegExp('<button class="wr-side ' + a + '" data-act="' + a + '"', 'g')) || []).length).join();
  assert.strictEqual(n(at(0)), '0,1'); assert.strictEqual(n(at(1)), '1,1'); assert.strictEqual(n(at(cs.length - 1)), '1,0');
  assert.ok(/<p class="wr-nav num">2 \/ \d+<\/p>/.test(at(1)), '아래에는 쪽수만');
  const css = require('fs').readFileSync(require('path').join(__dirname, 'wrap.css'), 'utf8');
  assert.ok(/\.wr-side \{[^}]*position: absolute;[^}]*top: 50%; width: 26px;/.test(css) && /\.wr-prev \{ left: -12px; \} \.wr-next \{ right: -12px; \}/.test(css));
  assert.ok(/\.wr-sheet:not\(\.wr-vs\) \{ overflow: visible; \}/.test(css), '창 밖으로 나온 부분이 안 잘림');
});
test('view.overlay: 위 진행 막대 = 카드 수, 지금 카드만 보임, 이전·다음·닫기 버튼, 가운데 대화상자', () => {
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' });
  const h = V.overlay(VCTX, { pid: 'a', i: 1, cards: cs });
  assert.strictEqual((h.match(/class="wr-seg[ "]/g) || []).length, cs.length);
  assert.ok(/role="dialog" aria-modal="true"/.test(h));
  assert.ok(/data-act="wr-prev"/.test(h) && /data-act="wr-next"/.test(h) && /data-act="wr-close"/.test(h));
  assert.ok(/wr-c-attend/.test(h) && !/wr-c-mates/.test(h), '지금(1번) 카드만');
  assert.ok(/6번/.test(h), '출석 6일');
  assert.strictEqual((h.match(/class="wr-stamp/g) || []).length, 6, '도장 하나 = 운동 하루');
  assert.ok((h.match(/class="wr-stamp face-lb"/g) || []).length === 6, '도장은 내 급수 캐릭터');
});
test('view: 이름은 이스케이프, 외부 파트너 이름도', () => {
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'c' });
  const all = cs.map((c, i) => V.overlay(VCTX, { pid: 'c', i, cards: cs })).join('');
  assert.ok(all.indexOf('다<다') < 0 && all.indexOf('다&lt;다') >= 0);
  assert.ok(all.indexOf('외부') >= 0);
});
test('view: 첫 장은 선수 카드(급수 캐릭터·이름·급수), 모든 장에 머리띠 줄', () => {
  const cs = W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' });
  const h = V.overlay(VCTX, { pid: 'a', i: 0, cards: cs });
  assert.ok(/icons\/face-lb\.webp/.test(h) && /랍스터/.test(h) && /가가/.test(h));
  assert.ok(/<b class="num">6<\/b><small>일<\/small>/.test(h), '운동 6일');
  cs.forEach((c, i) => assert.ok(/class="wr-band"/.test(V.overlay(VCTX, { pid: 'a', i, cards: cs })), c.id + ' 머리띠'));
  assert.ok(/icons\/face-bf\.webp/.test(V.overlay(Object.assign({ groupCh: { A: 'bf' } }, VCTX), { pid: 'c', i: 0, cards: W.cards({ data: DATA, state: STATE, preds: [], pid: 'c' }) })), '급수 없으면 조 캐릭터');
});
test('view: 처음 나오기 전 달은 비워 두고, 나온 뒤 쉰 달만 "쉬었어요"', () => {
  const D3 = { year: 2026, asOf: '2026-05-31', days: [{ d: '2026-03-02', t: '월요민턴', run: 1, n: 2, p: ['a', 'b'] }, { d: '2026-05-04', t: '월요민턴', run: 1, n: 2, p: ['a', 'b'] }], events: [] };
  const cs = W.cards({ data: D3, state: null, preds: [], pid: 'a' });
  const h = V.overlay(VCTX, { pid: 'a', i: cs.findIndex(c => c.id === 'attend'), cards: cs });
  assert.strictEqual((h.match(/쉬었어요/g) || []).length, 1, '4월만(1·2월은 나오기 전, 6월~은 아직)');
});
test('sheet: 주문서 줄 — 요일별 수량 합 = 합계, 제일 많은 요일 비고, 기록 있는 품목만', () => {
  const sh = W.sheet(W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' }));
  assert.strictEqual(sh.days.reduce((s, r) => s + r.n, 0), sh.total); assert.strictEqual(sh.total, 6);
  assert.deepStrictEqual(sh.days.filter(r => r.note), [{ name: '수요 민턴', n: 4, note: '제일 많이 시킴' }]);
  assert.deepStrictEqual(sh.extra.map(r => [r.name, r.n, r.note]), [['다승왕전', 4, '2승 2패'], ['뚱뚱배', 1, '최고 2위'], ['외부 대회', 1, '금 1'], ['라뚱 행사', 1, ''], ['찬조', 1, '잘 먹었습니다']]);
  const z = W.sheet(W.cards({ data: DATA, state: null, preds: [], pid: 'zz' }));
  assert.strictEqual(z.total, 0); assert.deepStrictEqual(z.extra, []);
});
test('view.picker: 다른 회원 고르기 — 조마다 이름 버튼(wr-who), 가운데 창', () => {
  const h = V.picker(VCTX, { pid: 'a' }, Object.values(PM));
  assert.ok(/role="dialog"/.test(h));
  assert.strictEqual((h.match(/data-act="wr-who"/g) || []).length, 5);
  assert.ok(/data-v="b"/.test(h));
});
test('view.homeCard: 결산 데이터가 있을 때만', () => {
  assert.strictEqual(V.homeCard(VCTX, null), '');
  assert.ok(/data-act="wr-open"/.test(V.homeCard(VCTX, DATA)));
  assert.ok(/2026/.test(V.homeCard(VCTX, DATA)));
});
test('view.homeCard 12/23 13:22 "이전처럼 클릭해서 보는거란걸 더 돋보이게": 답(일수)은 안 보여 주고 물어본 뒤 큰 버튼', () => {
  const h = V.homeCard(VCTX, DATA);
  assert.ok(/올해 나는 몇 번 나왔을까\?/.test(h.replace(/<br>/g, ' ')) && /class="wr-home-go">내 결산 열어 보기<i aria-hidden="true">›<\/i>/.test(h), h);
  assert.ok(!/\d+일/.test(h), '운동 일수는 열어야 보임');
  assert.strictEqual((h.match(/class="face face-/g) || []).length, 4);
  assert.strictEqual((h.match(/<button/g) || []).length, 1, '카드 전체가 버튼 하나');
  const css = require('fs').readFileSync(require('path').join(__dirname, 'wrap.css'), 'utf8'), rule = css.match(/\.wr-home \{[^}]*\}/)[0];
  assert.ok(!/F6B91C/i.test(rule) && /#1F7A54/i.test(rule), '13:27 노란 바탕 대신 배드민턴 코트(초록 + 흰 선)');
  assert.strictEqual((rule.match(/linear-gradient/g) || []).length, 4, '코트 선 4개');
  const pos = [...rule.matchAll(/\.5\)\) ([^/]+) \//g)].map(m => m[1].trim().split(/\s+/).length);
  assert.deepStrictEqual(pos, [4, 4, 4, 4], '위치 값이 3개면 브라우저가 배경 전체를 버림: ' + pos);
});

// ---- 결산 데이터 만들기 (tools/wrap_build.js): 밴드에서 모은 파일 → DB에 넣을 JSON. 이름은 가짜 ----
let B = {};
try { B = require('./tools/wrap_build.js'); } catch (e) { }
const PL = [{ id: 'q1', name: '가나' }, { id: 'q2', name: '다라' }, { id: 'q3', name: '마바' }];
test('build.parseDays: "월-일|제목|인원|정원|밖|번호.번호;" → 날짜·운동일 여부·pid (번호 = players 순서, 같은 날 중복 제거)', () => {
  const days = B.parseDays('01-05|월요민턴|5|24|1|0.2;01-07|적마대제전 1부|3|20|0|1;\n01-08|화요민텈|0|20|0|;02-02|마루운동|2|16|0|2.2', PL, 2026);
  assert.deepStrictEqual(days, [
    { d: '2026-01-05', t: '월요민턴', run: 1, n: 5, p: ['q1', 'q3'] },
    { d: '2026-01-07', t: '적마대제전 1부', run: 0, n: 3, p: ['q2'] },
    { d: '2026-01-08', t: '화요민텈', run: 1, n: 0, p: [] },
    { d: '2026-02-02', t: '마루운동', run: 1, n: 2, p: ['q3'] },
  ]);
});
test('build.mergeDays: 같은 날 운동 신청이 둘(투표+신청서)이면 하루로, 사람은 합치고 행사는 그대로', () => {
  const r = B.mergeDays([{ d: '2026-01-09', t: '오후민턴', run: 1, n: 10, p: ['q1', 'q2'] }, { d: '2026-01-09', t: '행사', run: 0, n: 3, p: ['q3'] }, { d: '2026-01-09', t: '금요민턴', run: 1, n: 8, p: ['q2', 'q3'] }]);
  assert.deepStrictEqual(r, [{ d: '2026-01-09', t: '오후민턴', run: 1, n: 10, p: ['q1', 'q2', 'q3'] }, { d: '2026-01-09', t: '행사', run: 0, n: 3, p: ['q3'] }]);
});
test('build.dropCancelled: 신청 2명 미만이거나 취소가 확인된 날은 운동일이 아님', () => {
  const ds = [{ d: '2026-01-05', run: 1, n: 5 }, { d: '2026-01-06', run: 1, n: 1 }, { d: '2026-01-07', run: 1, n: 0 }, { d: '2026-01-08', run: 1, n: 3 }];
  assert.deepStrictEqual(B.dropCancelled(ds, ['2026-01-08']).map(x => x.run), [1, 0, 0, 0]);
  assert.throws(() => B.dropCancelled(ds, ['2026-01-09']), /없는 날/);
});
test('build.applyFull: 20명에서 잘린 명단은 전체 명단(참가자 창)으로 바꿈, 모르는 이름은 버리고 셈', () => {
  const days = [{ d: '2026-01-05', t: '월요민턴', run: 1, n: 5, p: ['q1'] }];
  const r = B.applyFull(days, [{ d: '2026-01-05', t: '월요민턴', names: ['가나(랍스터)', '다라 (소갈비)', '외부(닭갈비)'] }], PL);
  assert.deepStrictEqual(r.days[0].p, ['q1', 'q2']);
  assert.strictEqual(r.unknown, 1);
  assert.throws(() => B.applyFull(days, [{ d: '2026-01-06', t: '월요민턴', names: [] }], PL), /없는 신청서/);
});
test('build.events: 이름 → pid, fromDay는 그날 신청 명단, 모르는 이름은 오류(x = 외부 이름은 그대로)', () => {
  const days = [{ d: '2026-01-07', t: '적마대제전 1부', run: 0, n: 3, p: ['q2', 'q3'] }];
  const ev = B.buildEvents([
    { d: '2026-01-07', kind: 'club', title: '적마', fromDay: '01-07|적마대제전 1부', win: ['다라'] },
    { d: '2026-06-12', kind: 'cup', title: '뚱뚱배', teams: [{ g: '랍', p: ['가나'], x: ['외부'], place: 1 }] },
    { d: '2026-06-21', kind: 'tour', title: '대회', entries: [{ div: '혼복', p: ['가나', '마바'], res: 1 }] },
    { d: '2026-06-22', kind: 'treat', p: ['마바'], what: '포카리', post: 1 },
  ], days, PL);
  assert.deepStrictEqual(ev[0], { d: '2026-01-07', kind: 'club', title: '적마', p: ['q2', 'q3'], win: ['q2'] });
  assert.deepStrictEqual(ev[1].teams[0], { g: '랍', p: ['q1'], x: ['외부'], place: 1 });
  assert.deepStrictEqual(ev[2].entries[0], { div: '혼복', p: ['q1', 'q3'], res: 1 });
  assert.deepStrictEqual(ev[3], { d: '2026-06-22', kind: 'treat', p: ['q3'], what: '포카리', post: 1 });
  assert.throws(() => B.buildEvents([{ d: '2026-01-01', kind: 'treat', p: ['없는사람'] }], days, PL), /없는사람/);
  assert.deepStrictEqual(B.buildEvents([{ d: '2026-06-12', kind: 'cup', title: 'x', p: ['가나', '외부(닭갈비)'], teams: [] }], days, PL, { loose: true })[0].p, ['q1'], 'cup 참가 명단: 앱 회원만(loose)');
});
test('요일 공동 1위면 다 적음 (도장판 아래·주문서 비고)', () => {
  const D4 = { year: 2026, days: ['2026-01-05', '2026-01-07', '2026-01-09'].map(d => ({ d, t: 'x', run: 1, n: 2, p: d === '2026-01-09' ? ['b'] : ['a', 'b'] })), events: [] };
  const cs = W.cards({ data: D4, state: null, preds: [], pid: 'a' });
  assert.deepStrictEqual(W.attendance(D4, 'a').topDows, [1, 3]);
  assert.strictEqual(W.sheet(cs).days.filter(r => r.note).length, 2);
  assert.ok(/월·수요일 단골/.test(V.overlay(VCTX, { pid: 'a', i: 1, cards: cs })));
});
test('주문서: 운동 0일이면 큰 합계를 안 그림', () => {
  const said = [], g = new Proxy({}, { get: (t, k) => k in t ? t[k] : (...a) => { if (k === 'fillText') said.push(a[0]); }, set: (t, k, v) => { t[k] = v; return true; } });
  V.drawSummary(g, VCTX, { pid: 'a' }, { days: [], total: 0, extra: [{ name: '다승왕전', n: 8, note: '6승 2패' }] }, null);
  assert.ok(said.indexOf('다승왕전') >= 0 && said.indexOf('올해 운동') < 0 && said.indexOf('0') < 0);
});
// ---- VS (12/22 17:58 김형준 "VS 상대(비교)도 되나?") ----
test('versus: 항목마다 두 사람 값과 앞선 쪽, 순위는 작은 쪽이 앞섬, 둘 다 기록 없으면 줄 뺌', () => {
  const v = W.versus({ data: DATA, state: STATE, a: 'a', b: 'b' });
  const r = k => v.rows.filter(x => x.k === k)[0];
  assert.deepStrictEqual(r('운동'), { k: '운동', u: '일', a: 6, b: 4, win: 'a' });
  assert.deepStrictEqual(r('최장 연속 출석'), { k: '최장 연속 출석', u: '주', a: 2, b: 2, win: null });
  assert.deepStrictEqual(r('뚱뚱배 최고'), { k: '뚱뚱배 최고', u: '위', a: 2, b: 1, win: 'b' });
  assert.deepStrictEqual(r('찬조'), { k: '찬조', u: '번', a: 1, b: 2, win: 'b' });
  const z = W.versus({ data: DATA, state: STATE, a: 'a', b: 'zz' });
  assert.deepStrictEqual(z.rows.filter(x => x.k === '뚱뚱배 최고')[0], { k: '뚱뚱배 최고', u: '위', a: 2, b: null, win: 'a' }, '기록 없는 쪽은 null');
  assert.deepStrictEqual(W.versus({ data: { days: [], events: [] }, state: null, a: 'y', b: 'zz' }).rows, []);
});
test('versus: 같이 나온 날 · 다승왕전 맞대결(a 기준 승패) · 같은 편 전적, 기록 제외 경기는 뺌', () => {
  const v = W.versus({ data: DATA, state: STATE, a: 'a', b: 'b' });
  assert.strictEqual(v.together, 4);
  assert.deepStrictEqual(v.h2h, { g: 1, w: 1, l: 0 }, 'm2만 상대');
  assert.deepStrictEqual(v.pair, { g: 2, w: 1, l: 1 }, 'm1 승, m5 패');
  const bd = W.versus({ data: DATA, state: STATE, a: 'd', b: 'b' });
  assert.deepStrictEqual(bd.pair, { g: 0, w: 0, l: 0 }, 'm3는 b가 기록 제외');
  assert.deepStrictEqual(bd.h2h, { g: 2, w: 1, l: 1 }, 'm1 패, m5 승');
  const rev = W.versus({ data: DATA, state: STATE, a: 'b', b: 'a' });
  assert.deepStrictEqual(rev.h2h, { g: 1, w: 0, l: 1 }, '뒤집으면 승패도 뒤집힘');
});
test('versus: 12/18 앱 대회 순위도 뚱뚱배 최고에 들어감', () => {
  const v = W.versus({ data: DATA, state: STATE, a: 'c', b: 'b', cupA: { d: '2026-12-18', title: 'x', place: 3 } });
  assert.strictEqual(v.rows.filter(x => x.k === '뚱뚱배 최고')[0].a, 3);
});
test('view.versus: 두 캐릭터·이름, 앞선 쪽만 강조, 맞대결 줄, 상대 바꾸기·돌아가기', () => {
  const wr = { pid: 'a', vs: 'c', me: 'a', vsData: W.versus({ data: DATA, state: STATE, a: 'a', b: 'c' }), cards: [], people: [] };
  const h = V.versus(VCTX, wr);
  assert.ok(/role="dialog" aria-modal="true"/.test(h) && /가가/.test(h) && /다&lt;다/.test(h) && h.indexOf('다<다') < 0);
  assert.strictEqual((h.match(/class="wr-vw/g) || []).length, wr.vsData.rows.filter(r => r.win).length, '앞선 쪽 표시 = 이긴 항목 수');
  assert.ok(h.indexOf('맞대결') < h.indexOf('class="wr-vrows"'), '맞대결이 항목 비교보다 위');
  assert.ok(/data-act="wr-vs-pick"/.test(h) && /data-act="wr-vs-close"/.test(h) && /data-act="wr-close"/.test(h));
  assert.ok(/data-act="wr-vs"/.test(V.overlay(VCTX, { pid: 'a', i: 0, cards: W.cards({ data: DATA, state: STATE, preds: [], pid: 'a' }) })), '결산 위에 VS 버튼');
});
test('view.picker: VS 상대 고를 땐 나를 빼고 wr-vs-who', () => {
  const h = V.picker(VCTX, { pid: 'a', me: 'a', pick: 'vs' }, Object.values(PM));
  assert.strictEqual((h.match(/data-act="wr-vs-who"/g) || []).length, 4); assert.ok(!/data-v="a"/.test(h));
});
// ---- 12/23 11:22 김형준 "내 정보에서의 출석도 업데이트했니" — 앱 신청 표는 12월 초부터 비어 있음 → 기준일까지는 결산(밴드) 기록 ----
test('monthRows: 기준일까지는 결산 운동일로 통째로 바꾸고, 그 뒤 날짜는 앱 신청 그대로', () => {
  const data = { year: 2026, asOf: '2026-12-22', days: [{ d: '2026-12-07', run: 1, p: ['a', 'b'] }, { d: '2026-12-12', run: 0, p: ['a'] }, { d: '2026-11-30', run: 1, p: ['a'] }, { d: '2026-12-21', run: 1, p: ['b'] }], events: [] };
  const app = [{ day: '2026-12-07', entries: [{ player_id: 'c', status: 'in' }] }, { day: '2026-12-11', entries: [{ player_id: 'a', status: 'in' }] }, { day: '2026-12-23', entries: [{ player_id: 'a', status: 'wait' }] }];
  const r = W.monthRows(data, '2026-12', app);
  assert.deepStrictEqual(r.map(x => x.day + ':' + x.entries.map(e => e.player_id + e.status).join()), ['2026-12-07:ain,bin', '2026-12-21:bin', '2026-12-23:await'], '취소된 12/11(앱에만 있음)·운동 아닌 행사는 뺌');
  assert.strictEqual(app.length, 3, '원본은 그대로');
  assert.strictEqual(W.monthRows(null, '2026-12', app), app, '결산이 없으면 앱 기록');
  assert.strictEqual(W.monthRows(data, '2025-12', app), app, '다른 해는 앱 기록');
  assert.strictEqual(W.monthRows(data, '2026-12', null), null, '불러오는 중');
});
test('monthRows: 달마다 더하면 결산 운동 일수와 같음', () => {
  let n = 0; for (let m = 1; m <= 12; m++) W.monthRows(DATA, '2026-' + String(m).padStart(2, '0'), []).forEach(r => { if (r.entries.some(e => e.player_id === 'a')) n++; });
  assert.strictEqual(n, W.versus({ data: DATA, state: STATE, a: 'a', b: 'b' }).rows.filter(x => x.k === '운동')[0].a);
});
test('build.sql: year_wrap upsert 한 줄, 작은따옴표는 두 번', () => {
  const sql = B.toSql({ year: 2026, asOf: '2026-12-23', days: [], events: [{ d: '2026-01-01', kind: 'treat', p: [], what: "it's" }] });
  assert.ok(/^insert into public\.year_wrap \(year, data\) values \(2026, '/.test(sql));
  assert.ok(sql.indexOf("it''s") > 0);
  assert.ok(/on conflict \(year\) do update set data = excluded\.data, updated_at = now\(\);\s*$/.test(sql));
});

// ---- 12/30 14:18 라뚱 어워드: 마지막 결과가 저장되면 저절로 열림. 상 계산 ----
const am = (id, a, b, win, off) => ({ id, pool: 'A', a, b, off: off || [], win: win || null });
const ap = (d, id, picks) => ({ week_date: d, player_id: id, mode: 'safe', picks: picks.map(x => ({ match: x[0], side: x[1] })) });
const AST = () => ({ settings: { seasonStart: '2026-01-07', seasonEnd: '2026-01-14', skipDates: [], countBy: 'registered', groups: [{ id: 'A', name: '가', winners: 1 }] },
  players: 'abcdefgh'.split('').map(id => ({ id, name: id, group: 'A' })),
  weeks: [{ date: '2026-01-07', published: true, attendees: {}, matches: [am('m1', ['a', 'b'], ['c', 'd'], 'a', ['b']), am('m2', ['a', 'c'], ['b', 'd'], 'b', ['d']), am('m3', ['e', 'f'], ['g', 'h'], 'a', ['g'])] },
    { date: '2026-01-14', published: true, attendees: {}, matches: [am('n1', ['a', 'b'], ['c', 'd'], 'a', ['b', 'd']), am('n2', ['e', 'g'], ['b', 'd'], null, ['b'])] }] });
test('extraKing 연장근무왕: 추가출전(기록 제외) 최다 승, 같으면 승률, 그래도 같으면 공동. 결과 없는 경기는 뺌', () => {
  assert.deepStrictEqual(W.extraKing(AST()), { list: ['b'], w: 2, l: 0 });
  const s = AST(); s.weeks[1].matches[0].off = ['d']; assert.deepStrictEqual(W.extraKing(s), { list: ['b'], w: 1, l: 0 }, 'b 1승0패 > d 1승1패');
  s.weeks[0].matches[1].off = ['d']; s.weeks[1].matches[0].off = []; assert.deepStrictEqual(W.extraKing(s).list, ['b', 'd'], '둘 다 1승 0패');
  assert.strictEqual(W.extraKing({ weeks: [] }), null);
});
const APR = [ap('2026-01-07', 'e', [['m1', 'b'], ['m2', 'a'], ['m3', 'a']]), ap('2026-01-07', 'f', [['m1', 'b'], ['m2', 'a'], ['m3', 'a']]), ap('2026-01-07', 'g', [['m1', 'b'], ['m2', 'a'], ['m3', 'a']]),
  ap('2026-01-07', 'h', [['m1', 'a'], ['m2', 'a']]), ap('2026-01-07', 'a', [['m1', 'a'], ['m2', 'a']]), ap('2026-01-14', 'h', [['n1', 'a'], ['n2', 'a']])];
test('upsets 이변의 경기: 이긴 팀보다 진 팀에 3명 이상 몰린 경기, 표 차이가 큰 순', () => {
  assert.deepStrictEqual(W.upsets(AST(), APR), [{ d: '2026-01-07', w: ['b', 'd'], x: ['a', 'c'], n: 0, m: 5, only: null }, { d: '2026-01-07', w: ['a', 'b'], x: ['c', 'd'], n: 2, m: 3, only: null }]);
  assert.deepStrictEqual(W.upsets(AST(), []), []); assert.deepStrictEqual(W.upsets(AST(), APR.slice(0, 2)), [], '2:0은 이변이라기엔 적음');
});
test('soloHit 나 홀로 적중: 혼자 맞힌 경기 중 틀린 사람이 제일 많은 것, 같으면 공동', () => {
  assert.deepStrictEqual(W.soloHit(AST(), APR), []);
  const ps = APR.filter(p => p.player_id !== 'a'), r = W.soloHit(AST(), ps); assert.deepStrictEqual(r.map(x => [x.only, x.m, x.w]), [['h', 3, ['a', 'b']]]);
});
test('sharp 족집게상: 고른 경기 적중률, 결과가 나온 주의 3분의 2 이상 예측한 사람만, 취소된 주는 안 셈', () => {
  assert.deepStrictEqual(W.sharp(AST(), APR), { list: ['h'], hit: 2, of: 3 });
  const wk = AST(); wk.weeks.push({ date: '2026-01-21', published: true, attendees: {}, matches: [am('k1', ['a', 'b'], ['c', 'd'], 'a')] });
  assert.strictEqual(W.sharp(wk, APR.concat(ap('2026-01-21', 'e', [['k1', 'a']]))).list.join(), 'e,h'.split(',').filter(x => x === 'h').join(), '3주 중 2주(h 2/3)는 되고');
  assert.strictEqual(W.sharp(wk, [ap('2026-01-07', 'a', [['m1', 'a']]), ap('2026-01-07', 'e', [['m1', 'b'], ['m3', 'a']]), ap('2026-01-14', 'e', [['n1', 'a']]), ap('2026-01-21', 'e', [['k1', 'b']])]).list.join(), 'e', '1주만 하고 100%인 a는 안 됨');
  wk.weeks.push({ date: '2026-01-28', published: true, attendees: {}, matches: [am('j1', ['a', 'b'], ['c', 'd'], 'a')] });
  const wks = [['2026-01-07', 'm1'], ['2026-01-14', 'n1'], ['2026-01-21', 'k1'], ['2026-01-28', 'j1']], pl = (id, n, bad) => wks.slice(0, n).map((x, i) => ap(x[0], id, [[x[1], i < bad ? 'b' : 'a']]));
  assert.strictEqual(W.sharp(wk, pl('a', 2, 0).concat(pl('e', 3, 1), pl('f', 4, 4))).list.join(), 'e', '4주 중 2주만 한 100%는 안 되고 3주는 됨');
  const two = APR.concat(ap('2026-01-14', 'a', [['n1', 'a']]), ap('2026-01-21', 'zz', [])); assert.strictEqual(W.sharp(AST(), two).list.join(), 'a,h', '2/3씩 같으면 공동');
});
test('popular 인기왕 · twins 이심전심: 본인 표는 빼고 셈, 겹친 예측이 제일 많은 둘(같으면 모두)', () => {
  assert.deepStrictEqual(W.popular(AST(), APR), { list: ['c'], n: 8 });   // m1 b쪽 3표 + m2 a쪽 5표
  assert.strictEqual(W.twins(AST(), [ap('2026-01-14', 'a', [['n2', 'a'], ['없음', 'a']]), ap('2026-01-14', 'b', [['n2', 'a'], ['없음', 'a']])]), null, '취소·미정 경기는 안 셈'); const t = W.twins(AST(), APR); assert.strictEqual(t.n, 3); assert.deepStrictEqual(t.list, [['e', 'f'], ['e', 'g'], ['f', 'g']]);
});
test('fans 나의 응원단 · trust 내가 믿은 사람: 많이 건 순 → 맞힌 순, 본인 제외, 한 번씩뿐이면 없음', () => {
  const ps = APR.concat(ap('2026-01-14', 'e', [['n1', 'a']]));
  assert.deepStrictEqual(W.fans(AST(), ps, 'a').list, [{ p: 'h', n: 3, hit: 2, rank: 1 }, { p: 'e', n: 2, hit: 1, rank: 2 }, { p: 'f', n: 1, hit: 0, rank: 3 }, { p: 'g', n: 1, hit: 0, rank: 3 }]);
  assert.deepStrictEqual(W.trust(AST(), APR, 'h').list[0], { p: 'a', n: 3, hit: 2, rank: 1 }); assert.ok(W.trust(AST(), APR, 'h').list.every(x => x.p !== 'h')); assert.strictEqual(W.trust(AST(), APR, 'a'), null, '다 한 번씩');
  assert.strictEqual(W.fans(AST(), APR, 'h'), null, '한 표도 없음'); assert.strictEqual(W.fans(AST(), [APR[0]], 'e'), null, '본인 표만');
});
test('yearAwards 출석: 출석왕·단짝·급상승(상반기 5번 이상)·개근(기준일이 있는 달까지 매달)·찬조왕, 같으면 공동', () => {
  const y = W.yearAwards(DATA); assert.deepStrictEqual(y.attend, { list: ['a'], n: 6 }); assert.deepStrictEqual(y.pair, { list: [['a', 'b']], n: 4 });
  assert.deepStrictEqual(y.every, ['a', 'b']); assert.deepStrictEqual(y.treat, { list: ['b'], n: 2 }); assert.strictEqual(y.rise, null); assert.strictEqual(y.asOf, '2026-02-04');
  const day = (d, p) => ({ d, t: '', run: 1, n: 1, p }), D2 = { year: 2026, asOf: '2026-12-22', events: [], days: [1, 2, 3, 4, 5].map(i => day('2026-03-0' + i, ['a', 'b'])).concat([1, 2, 3, 4, 5, 6, 7].map(i => day('2026-09-0' + i, i < 7 ? ['a', 'b', 'c'] : ['b', 'c']))) };
  assert.deepStrictEqual(W.yearAwards(D2).rise, { list: ['b'], from: 5, to: 7 }); assert.strictEqual(W.yearAwards(null), null);
});
test('awards 묶음: 다승왕 → 이변 → 예측 → 출석, 기록이 없는 장은 뺌', () => {
  const s = AST(); s.weeks[1].matches[1].win = 'a';
  assert.deepStrictEqual(W.awards({ state: s, preds: APR, data: DATA, date: '2026-01-14' }).map(c => c.id), ['aw-game', 'aw-upset', 'aw-pred', 'aw-year']);
  assert.deepStrictEqual(W.awards({ state: s, preds: [], data: null, date: '2026-01-14' }).map(c => c.id), ['aw-game']);
});
test('view 어워드: 홈 카드·장 4개·이름 이스케이프, 결산 머리(회원 고르기·VS)는 없음, 역배라는 말 대신 풀어 씀', () => {
  const s = AST(); s.weeks[1].matches[1].win = 'a'; s.players[7].name = '<b>h'; const cs = W.awards({ state: s, preds: APR, data: DATA, date: '2026-01-14' });
  const X = Object.assign({}, VCTX, { year: 2026, pm: () => { const o = {}; s.players.forEach(p => { o[p.id] = p; }); return o; } }), at = k => V.overlay(X, { award: true, pid: 'a', i: k, cards: cs });
  assert.ok(/data-act="aw-open"/.test(V.awardHome(X, 2026)) && /라뚱 어워드/.test(V.awardHome(X, 2026)));
  const all = cs.map((c, k) => at(k)).join(''); assert.ok(!/<b>h/.test(all) && !/undefined|NaN|역배|wr-vsb|data-act="wr-pick"/.test(all), (all.match(/.{30}(undefined|NaN|역배).{10}/) || [''])[0]);
  assert.ok(/연장근무왕/.test(at(0)) && /5명이 상대가 이긴다고 했는데, 이겼어요!/.test(at(1).replace(/<[^>]+>/g, '')) && /인기왕/.test(at(2)) && /출석왕/.test(at(3)) && /2\/4까지/.test(at(3)), at(1).slice(0, 900));
});
test('view 이심전심·단짝: 서로 다 같은 세 사람이면 한 줄로 묶고, 따로인 쌍은 하나도 빠지지 않음', () => {
  const pr = list => V.overlay(Object.assign({}, VCTX, { year: 2026 }), { award: true, i: 0, cards: [{ id: 'aw-pred', king: null, sharp: null, pop: { list: ['a'], n: 3 }, twins: { list, n: 5 } }] });
  const c = h => (h.match(/이심전심상/g) || []).length;
  const tri = pr([['a', 'b'], ['a', 'c'], ['b', 'c']]); assert.strictEqual(c(tri), 1); assert.ok(/aw-f n3/.test(tri) && /서로 똑같이 고른 예측이/.test(tri));
  assert.strictEqual(c(pr([['a', 'b'], ['a', 'c'], ['b', 'd']])), 3); assert.strictEqual(c(pr([['a', 'b']])), 1);
});
test('view 응원단: 많이 건 사람과 내가 믿은 사람, 응원단이 비면 믿은 사람만', () => {
  const f = { fans: { list: [{ p: 'b', n: 3, hit: 2, rank: 1 }, { p: 'c', n: 1, hit: 0, rank: 2 }] }, trust: { list: [{ p: 'd', n: 2, hit: 1, rank: 1 }] }, id: 'fans' };
  const h = V.card(VCTX, f, 'a'); assert.ok(/나의 응원단/.test(h) && /3번 걸어서 2번 맞힘/.test(h) && /제일 믿은 사람/.test(h));
  const e = V.card(VCTX, Object.assign({}, f, { fans: null }), 'a'); assert.ok(!/나의 응원단/.test(e) && /제일 믿은 사람/.test(e));
});
test('cards: 어워드가 열린 뒤(awards: true)에만 응원단 장이 다승왕전 다음에 들어감', () => {
  const ids = o => W.cards(Object.assign({ data: DATA, state: AST(), preds: APR, pid: 'a' }, o)).map(c => c.id);
  assert.ok(ids({}).indexOf('fans') < 0); const x = ids({ awards: true }); assert.strictEqual(x[x.indexOf('dsw') + 1], 'fans');
});

console.log(`\n${passed} passed`);
