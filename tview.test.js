// 뚱뚱배 회원 보기 화면(tourney_view.js) 테스트 (node tview.test.js) — 구현 전에 작성
// 계산(이름·내 경기·리그 표·플레이오프 트리·순위 문구·D-day)은 순수 함수로, 화면은 핵심(data-act·숨김 조건)만 확인
const assert = require('assert');

let passed = 0;
// 12/17: async 테스트가 기다리지 않고 통과로 세던 것 → 약속(Promise)을 돌려주면 차례로 기다림
let chain = Promise.resolve();
function test(name, fn) {
  chain = chain.then(() => fn()).then(() => { passed++; console.log('  ok  ' + name); },
    e => { console.log('  FAIL ' + name + '\n       ' + (e && e.message)); process.exitCode = 1; });
}
global.window = global.window || {};
global.window.scrollTo = () => { };
global.document = global.document || { visibilityState: 'visible' };
global.location = global.location || { hash: '' };
global.Tourney = global.window.Tourney = require('./tourney.js');
global.TApp = require('./tourney_app.js');
let V = {};
try { V = require('./tourney_view.js') || {}; } catch (e) { console.log('  (tourney_view.js 읽기 실패: ' + e.message + ')'); }
const need = f => { assert.strictEqual(typeof V[f], 'function', f + ' 없음'); return V[f]; };
const TA = global.TApp, TT = global.Tourney;

// ---- 가짜 데이터 ----
const NAMES = { p01: '김하나', p02: '이두리', p03: '박세찬', p04: '최네오', p05: '정다섯', p06: '한여섯', p07: '윤일곱',
  p09: '강구', p10: '조열', p11: '서열하나', p12: '문열둘', p13: '오열셋', p14: '배열넷',
  p15: '남십오', p16: '신십육', p17: '권십칠', p18: '황십팔', p19: '송십구', p20: '안이십', p99: '구경꾼' };
const PM = {}; Object.keys(NAMES).forEach(id => { PM[id] = { id, name: NAMES[id], grade: '랍스터', active: true }; });
function mkSetup() {
  const ent = [], teams = [];
  const add = (gid, tid, a, b) => {
    const e = [a, b].map(p => { const id = 'e' + (ent.length + 1); ent.push(p.startsWith('g:') ? { id, player_id: null, guest: p.slice(2), arrive: null } : { id, player_id: p, guest: null, arrive: null }); return id; });
    teams.push({ id: tid, group: gid, e, name: null });
  };
  add('1', '1t1', 'p01', 'p02'); add('1', '1t2', 'p03', 'p04'); add('1', '1t3', 'p05', 'p06'); add('1', '1t4', 'p07', 'g:손님');
  add('2', '2t1', 'p09', 'p10'); add('2', '2t2', 'p11', 'p12'); add('2', '2t3', 'p13', 'p14');
  add('3', '3t1', 'p15', 'p16'); add('3', '3t2', 'p17', 'p18'); add('3', '3t3', 'p19', 'p20');
  const M = (id, g, no, a, b) => ({ id, group: g, stage: 'league', no, a, b, start_a: 0, start_b: 0, target: 21 });
  return {
    groups: [{ id: '1', name: '1시드 랍스터', format: 'league_po', target: 21, poTarget: 21, handicap: 3, court: 1 },
      { id: '2', name: '2시드 소갈비', format: 'league2', target: 21, court: 2 },
      { id: '3', name: '3시드 닭갈비', format: 'league', target: 21, court: 3 }],
    entrants: ent, teams,
    matches: [M('1-1', '1', 1, '1t1', '1t2'), M('1-2', '1', 2, '1t3', '1t4'), M('1-3', '1', 3, '1t1', '1t3'), M('1-4', '1', 4, '1t2', '1t4'), M('1-5', '1', 5, '1t1', '1t4'), M('1-6', '1', 6, '1t2', '1t3'),
      M('2-1', '2', 1, '2t1', '2t2'), M('2-2', '2', 2, '2t2', '2t3'), M('2-3', '2', 3, '2t3', '2t1'), M('2-4', '2', 4, '2t2', '2t1'), M('2-5', '2', 5, '2t3', '2t2'), M('2-6', '2', 6, '2t1', '2t3'),
      M('3-1', '3', 1, '3t1', '3t2'), M('3-2', '3', 2, '3t2', '3t3'), M('3-3', '3', 3, '3t3', '3t1')],
  };
}
const D = (a, b) => ({ status: 'done', court: null, score_a: a, score_b: b, version: a + b + 2, finished_at: 1 });   // version = 시작 1 + 누른 횟수 + 끝내기 1(운영과 같게)
const P = (court, a, b) => ({ status: 'playing', court, score_a: a, score_b: b, version: 3 });
// 진행 중: 1-1 끝(1t1 이김), 1-2 1코트 진행, 2-1 2코트 진행
const LIVE_MID = { '1-1': D(21, 17), '1-2': P(1, 14, 11), '2-1': P(2, 9, 12) };
// 1시드 리그 끝: 1t1 3승, 1t2 2승, 1t3 1승, 1t4 0승
const LEAGUE1 = { '1-1': D(21, 17), '1-2': D(21, 15), '1-3': D(21, 10), '1-4': D(21, 12), '1-5': D(21, 8), '1-6': D(21, 19) };
// 플레이오프까지: 4강 1t1>1t4, 1t3>1t2 → 결승 1t1>1t3, 3·4위전 1t4>1t2
function poSetup() {
  const s = mkSetup(), live = Object.assign({}, LEAGUE1);
  const sf = TT.buildPlayoff(s, live, '1'); s.matches.push(...sf);
  return { s, live, sf };
}
function poDone() {
  const { s, live, sf } = poSetup();
  live[sf[0].id] = D(21, 14); live[sf[1].id] = D(19, 21);
  const fin = TT.buildPlayoff(s, live, '1'); s.matches.push(...fin);
  const f = fin.find(m => m.stage === 'final'), t3 = fin.find(m => m.stage === 'third');
  live[f.id] = D(21, 16); live[t3.id] = D(15, 21);
  return { s, live, f, t3 };
}
const TOUR = (setup, date) => ({ id: 't1', name: '아듀 2026 뚱뚱배', date: date || '2026-12-18', venue: '풍덕초 체육관', courts: [1, 2, 3], status: 'live', setup, rev: 1 });
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fakeCtx(o) {
  o = o || {};
  const calls = [];
  const ui = Object.assign({ tab: 'ddb', admin: false, op: false, me: 'p01' }, o.ui || {});
  return { calls, ui, remote: () => ({ tournaments: () => Promise.resolve([]), watchTourney: () => ({ live: () => true, stop() { } }), tLive: () => Promise.resolve([]), availability: () => Promise.resolve([]) }),
    token: () => null, member: () => ({ ok: true, token: 'mtok' }), render() { calls.push('render'); }, toast() { }, adminExpired() { },
    esc, md: d => { const p = d.split('-'); return (+p[1]) + '/' + (+p[2]); }, today: () => o.today || '2026-12-18', pm: () => PM,
    ls: { get: k => (k === 'ddw-pred' ? '1' : null), set() { } }, gradeCh:   // 12/16 예측은 기본 숨김 — 화면 테스트는 미리보기 켠 기기로
     { '캐비어': 'cv', '랍스터': 'lb', '소갈비': 'bf', '양갈비': 'lm', '돼지갈비': 'pk', '닭갈비': 'ck' } };
}
// TApp 상태를 깔고 화면 하나 그리기
function draw(view, o) {
  o = o || {};
  const c = fakeCtx(o); TA.init(c); if (o.noMember) c.member = () => ({ ok: false, token: null });
  TA.st.list = [TOUR(o.setup || mkSetup(), o.date)]; TA.st.tid = 't1'; TA.st.live = o.live || {}; TA.st.away = o.away || {}; TA.st.err = ''; TA.st.ref = null;
  TA.st.view = view; TA.st.loading = false; TA.st.at = Date.parse('2026-12-18T09:21:00Z');
  TA.st.pred = o.pred === undefined ? null : o.pred; TA.st.predMine = o.predMine || null; TA.st.busy = {};
  if (V._state) { V._state.pk = o.pk || null; V._state.pedit = !!o.pedit; }
  if (o.g !== undefined && V._state) V._state.g = o.g;
  return { html: view === 'homeCard' ? TA.homeCard() : TA.page(), c };
}

// ================= 순수 함수 =================
console.log('이름·날짜');
test('entName·teamName: 회원은 명단 이름, 게스트는 guest, 팀 = 두 사람 "가·나"(name 있으면 그것)', () => {
  const s = mkSetup();
  assert.strictEqual(need('entName')(s, 'e1', PM), '김하나');
  assert.strictEqual(V.entName(s, 'e8', PM), '손님', '게스트');
  assert.strictEqual(need('teamName')(s, '1t1', PM), '김하나·이두리');
  assert.strictEqual(V.teamName(s, '1t4', PM), '윤일곱·손님');
  s.teams[0].name = '하나두리'; assert.strictEqual(V.teamName(s, '1t1', PM), '하나두리');
  assert.strictEqual(V.teamName(s, 'nope', PM), '?');
  const s2 = mkSetup(); assert.strictEqual(V.entName(s2, 'e1', {}), '?', '명단에 없으면 ?');
});
test('dateLabel: 12/18(금) / dday·ddayLabel: 며칠 남았나, 당일 D-DAY · 오늘', () => {
  assert.strictEqual(need('dateLabel')('2026-12-18'), '12/18(금)');
  assert.strictEqual(V.dateLabel('2026-12-01'), '12/1(화)');
  assert.strictEqual(need('dday')('2026-12-01', '2026-12-18'), 17);
  assert.strictEqual(V.dday('2026-12-18', '2026-12-18'), 0);
  assert.strictEqual(V.dday('2026-12-19', '2026-12-18'), -1);
  assert.strictEqual(V.dday('2026-11-30', '2027-01-01'), 32, '달·해 넘김');
  assert.strictEqual(need('ddayLabel')(17), 'D-17');
  assert.strictEqual(V.ddayLabel(1), 'D-1');
  assert.strictEqual(V.ddayLabel(0), 'D-DAY · 오늘');
  assert.strictEqual(V.ddayLabel(-1), '어제 끝났어요');
});
test('groupFace·splitGroupName·formatText: 시드 이름에서 급수 얼굴, "1시드"와 나머지, 방식 문구', () => {
  const gc = fakeCtx().gradeCh;
  assert.strictEqual(need('groupFace')('1시드 랍스터', gc), 'lb');
  assert.strictEqual(V.groupFace('닭갈비 조', gc), 'ck');
  assert.strictEqual(V.groupFace('돼지갈비', gc), 'pk', '돼지갈비(갈비 포함 이름 중 긴 것)');
  assert.strictEqual(V.groupFace('2시드', gc), null);
  assert.deepStrictEqual(need('splitGroupName')('1시드 랍스터'), ['1시드', '랍스터']);
  assert.deepStrictEqual(V.splitGroupName('소갈비'), ['', '소갈비']);
  assert.deepStrictEqual(V.splitGroupName('3시드'), ['3시드', '']);
  assert.strictEqual(need('formatText')({ format: 'league' }), '리그 1바퀴');
  assert.strictEqual(V.formatText({ format: 'league2' }), '리그 2바퀴');
  assert.strictEqual(V.formatText({ format: 'league_po' }), '리그 → 4강·결승');
});
test('fmtDiff·hhmm: 득실 +7 / −3 / 0, 시각은 한국 시각 HH:MM', () => {
  assert.strictEqual(need('fmtDiff')(7), '+7');
  assert.strictEqual(V.fmtDiff(-3), '−3');
  assert.strictEqual(V.fmtDiff(0), '0');
  assert.strictEqual(need('hhmm')(Date.parse('2026-12-18T09:21:00Z')), '18:21');
  assert.strictEqual(V.hhmm(Date.parse('2026-12-18T15:05:00Z')), '00:05');
  assert.strictEqual(V.hhmm(0), '', '읽은 적 없음');
});

console.log('경기 상태·내 경기');
test('mState: 줄 없으면 대기, playing이면 코트·점수, done이면 점수·이긴 쪽', () => {
  const s = mkSetup(), m = s.matches[0];
  assert.deepStrictEqual(need('mState')(m, {}), { kind: 'wait', court: null, sa: null, sb: null, win: null });
  assert.deepStrictEqual(V.mState(m, { '1-1': P(2, 5, 3) }), { kind: 'playing', court: 2, sa: 5, sb: 3, win: null });
  assert.deepStrictEqual(V.mState(m, { '1-1': D(17, 21) }), { kind: 'done', court: null, sa: 17, sb: 21, win: 'b' });
  assert.deepStrictEqual(V.mState(m, { '1-1': D(21, 3) }).win, 'a');
});
test('teamOf: 회원이 든 팀(없으면 null)', () => {
  const s = mkSetup();
  assert.strictEqual(need('teamOf')(s, 'p04').id, '1t2');
  assert.strictEqual(V.teamOf(s, 'p99'), null);
  assert.strictEqual(V.teamOf(s, null), null);
});
test('myMatches: 내 팀 경기만, 진행 중 → 대기(번호 순) → 끝(번호 순), 내 쪽·상대 팀', () => {
  const s = mkSetup();
  const live = { '1-1': D(21, 17), '1-3': P(1, 4, 2) };
  const xs = need('myMatches')(s, live, 'p02');
  assert.deepStrictEqual(xs.map(x => x.m.id), ['1-3', '1-5', '1-1']);
  assert.deepStrictEqual(xs.map(x => x.side), ['a', 'a', 'a']);
  assert.deepStrictEqual(xs.map(x => x.opp), ['1t3', '1t4', '1t2']);
  const ys = V.myMatches(s, {}, 'p04');   // 1t2: 1-1(b), 1-4(a), 1-6(a)
  assert.deepStrictEqual(ys.map(x => x.m.id + x.side), ['1-1b', '1-4a', '1-6a']);
  assert.deepStrictEqual(V.myMatches(s, live, 'p99'), [], '참가자 아니면 빈 목록');
});
test('myLine: 내 쪽 기준 문구 — 대기 / 지금 N코트 + 내 점수:상대 / 승리·패배 + 내 점수:상대 (12/2 김형준: 이김·짐 → 승리·패배)', () => {
  const s = mkSetup();
  const [x] = V.myMatches(s, { '1-1': P(3, 7, 9) }, 'p04');   // p04는 1-1의 b쪽
  assert.deepStrictEqual(need('myLine')(x), { kind: 'playing', tag: '지금 3코트', score: '9 : 7' });
  const [y] = V.myMatches(s, { '1-1': D(17, 21) }, 'p04').filter(z => z.m.id === '1-1');
  assert.deepStrictEqual(V.myLine(y), { kind: 'done', tag: '승리', score: '21 : 17', win: true });
  const [z] = V.myMatches(s, { '1-1': D(21, 17) }, 'p04').filter(q => q.m.id === '1-1');
  assert.deepStrictEqual(V.myLine(z), { kind: 'done', tag: '패배', score: '17 : 21', win: false });
  const w = V.myMatches(s, {}, 'p04')[0];
  assert.deepStrictEqual(V.myLine(w), { kind: 'wait', tag: '대기', score: '' });
});
test('stageLabel·noLabel: 리그는 "N번째", 플레이오프는 4강·결승·3·4위전', () => {
  assert.strictEqual(need('noLabel')({ stage: 'league', no: 8 }), '8번째');
  assert.strictEqual(V.noLabel({ stage: 'sf', no: 7 }), '4강');
  assert.strictEqual(V.noLabel({ stage: 'final', no: 10 }), '결승');
  assert.strictEqual(V.noLabel({ stage: 'third', no: 9 }), '3·4위전');
});
test('courtsNow: 대회 코트마다 지금 경기(없으면 null), 코트 번호 순. 대회 코트 밖 번호도 보여 줌', () => {
  const s = mkSetup();
  const c = need('courtsNow')(TOUR(s), LIVE_MID);
  assert.deepStrictEqual(c.map(x => [x.court, x.m && x.m.id]), [[1, '1-2'], [2, '2-1'], [3, null]]);
  const c2 = V.courtsNow(TOUR(s), { '3-1': P(5, 0, 0) });
  assert.deepStrictEqual(c2.map(x => [x.court, x.m && x.m.id]), [[1, null], [2, null], [3, null], [5, '3-1']]);
});
test('teamSummary: 순위·팀 수·승패·득실·남은 경기', () => {
  const s = mkSetup();
  const x = need('teamSummary')(s, LIVE_MID, '1', '1t1');
  assert.deepStrictEqual(x, { rank: 1, n: 4, w: 1, l: 0, diff: 4, left: 2 });
  const y = V.teamSummary(s, LIVE_MID, '1', '1t3');
  assert.strictEqual(y.left, 3, '진행 중인 경기도 남은 경기');
});

console.log('대진: 리그 표·경기 목록·플레이오프 트리');
test('matrix: 칸은 가로 팀 기준 점수(이김 w / 짐 l), 진행 중 "지금", 안 한 경기 "N번째", 자기 칸 self', () => {
  const s = mkSetup();
  const mx = need('matrix')(s, LIVE_MID, '1');
  assert.deepStrictEqual(mx.teams, ['1t1', '1t2', '1t3', '1t4']);
  const cell = (r, c) => mx.rows[r].cells[c];
  assert.strictEqual(cell(0, 0).self, true);
  assert.deepStrictEqual(cell(0, 1).items, [{ id: '1-1', txt: '21:17', cls: 'w' }]);
  assert.deepStrictEqual(cell(1, 0).items, [{ id: '1-1', txt: '17:21', cls: 'l' }], '세로 쪽에서 보면 반대');
  assert.deepStrictEqual(cell(2, 3).items, [{ id: '1-2', txt: '지금', cls: 'now' }]);
  assert.deepStrictEqual(cell(0, 2).items, [{ id: '1-3', txt: '3번째', cls: 'todo' }]);
});
test('matrix league2: 두 번 만나니 칸에 두 경기(번호 순)', () => {
  const s = mkSetup();
  const mx = V.matrix(s, { '2-4': D(18, 21) }, '2');
  const c = mx.rows[0].cells[1];   // 2t1 vs 2t2: 2-1(1번째), 2-4(2t2가 a, 18:21 → 2t1 이김)
  assert.deepStrictEqual(c.items, [{ id: '2-1', txt: '1번째', cls: 'todo' }, { id: '2-4', txt: '21:18', cls: 'w' }]);
});
test('matrix: 플레이오프 경기는 표에 안 넣음', () => {
  const { s, live } = poSetup();
  const mx = V.matrix(s, live, '1');
  assert.ok(mx.rows.every(r => r.cells.every(c => c.self || c.items.length === 1)));
});
test('leagueList: 리그 경기만 번호 순', () => {
  const { s, live } = poSetup();
  const xs = need('leagueList')(s, live, '1');
  assert.deepStrictEqual(xs.map(m => m.no), [1, 2, 3, 4, 5, 6]);
  const s2 = mkSetup(); s2.matches.reverse();
  assert.deepStrictEqual(V.leagueList(s2, {}, '2').map(m => m.id), ['2-1', '2-2', '2-3', '2-4', '2-5', '2-6']);
});
test('poTree: 플레이오프 경기가 없으면 null, 4강 2개 번호 순 + 리그 순위(시드) + 시작 점수 + 이긴 쪽', () => {
  assert.strictEqual(need('poTree')(mkSetup(), LIVE_MID, '1'), null);
  const { s, live, sf } = poSetup();
  live[sf[0].id] = D(21, 14);
  const tr = V.poTree(s, live, '1');
  assert.deepStrictEqual(tr.sf.map(b => b.m.id), [sf[0].id, sf[1].id]);
  assert.deepStrictEqual(tr.sf[0].rows.map(r => [r.team, r.seed, r.start, r.score, r.win]), [['1t1', 1, 3, 21, true], ['1t4', 4, 0, 14, false]]);
  assert.deepStrictEqual(tr.sf[1].rows.map(r => [r.team, r.seed, r.win]), [['1t2', 2, false], ['1t3', 3, false]], '안 끝났으면 이긴 쪽 없음');
  assert.strictEqual(tr.sf[1].st.kind, 'wait');
  assert.strictEqual(tr.final, null); assert.strictEqual(tr.third, null);
});
test('poTree: 결승·3·4위전까지', () => {
  const { s, live, f, t3 } = poDone();
  const tr = V.poTree(s, live, '1');
  assert.strictEqual(tr.final.m.id, f.id); assert.strictEqual(tr.third.m.id, t3.id);
  assert.deepStrictEqual(tr.final.rows.map(r => [r.team, r.win]), [['1t1', true], ['1t3', false]]);
  assert.deepStrictEqual(tr.third.rows.map(r => [r.team, r.win]), [['1t2', false], ['1t4', true]]);
});

console.log('순위 문구·확정');
test('tieLabel: h2h → 승자승, pf → 다득점, 추첨으로 갈렸으면 추첨, 같은 순위가 남았으면 추첨 필요', () => {
  const rows = [{ team: 'a', rank: 1, tie: 'h2h' }, { team: 'b', rank: 2, tie: null }, { team: 'c', rank: 3, tie: 'pf' }, { team: 'd', rank: 4, tie: 'lot' }, { team: 'e', rank: 5, tie: 'lot' }];
  const L = need('tieLabel');
  assert.deepStrictEqual(rows.map(r => L(r, rows)), ['승자승', '', '다득점', '추첨', '추첨']);
  const rows2 = [{ team: 'd', rank: 1, tie: 'lot' }, { team: 'e', rank: 1, tie: 'lot' }];
  assert.deepStrictEqual(rows2.map(r => L(r, rows2)), ['추첨 필요', '추첨 필요']);
  assert.deepStrictEqual(rows2.map(r => L(r, rows2, false)), ['', ''], '리그 중(0승 0패끼리 같은 것 등)엔 추첨 필요를 안 띄움');
  assert.deepStrictEqual(rows.map(r => L(r, rows, false)), ['승자승', '', '다득점', '추첨', '추첨'], '리그 중이라도 승자승·다득점·추첨 결과는 보임');
});
test('tieLabel + tourney.standings: 세 팀 1승 1패·득실·득점 같으면 추첨 필요, group.lots가 있으면 추첨', () => {
  const s = mkSetup(), live = { '3-1': D(21, 19), '3-2': D(21, 19), '3-3': D(21, 19) };
  let st = TT.standings(s, live, '3', {});
  assert.deepStrictEqual(st.map(r => V.tieLabel(r, st)), ['추첨 필요', '추첨 필요', '추첨 필요']);
  st = TT.standings(s, live, '3', { lots: ['3t2', '3t1', '3t3'] });
  assert.deepStrictEqual(st.map(r => r.team + V.tieLabel(r, st)), ['3t2추첨', '3t1추첨', '3t3추첨']);
});
test('podium: 리그 진행 중이면 running, 끝나면 1~3위 확정, 추첨이 남으면 lots', () => {
  const s = mkSetup();
  assert.deepStrictEqual(need('podium')(s, LIVE_MID, '3'), { state: 'running', top: [] });
  const live3 = { '3-1': D(21, 10), '3-2': D(21, 19), '3-3': D(21, 18) };   // 3t1 1-1, 3t2 1-1, 3t3 1-1 → 득실로 갈림
  const p = V.podium(s, live3, '3');
  assert.strictEqual(p.state, 'final');
  assert.strictEqual(p.top.length, 3);
  assert.deepStrictEqual(p.top, TT.standings(s, live3, '3').slice(0, 3).map(r => r.team));
  const tie = { '3-1': D(21, 19), '3-2': D(21, 19), '3-3': D(21, 19) };
  assert.strictEqual(V.podium(s, tie, '3').state, 'lots');
  s.groups[2].lots = ['3t3', '3t1', '3t2'];
  assert.deepStrictEqual(V.podium(s, tie, '3', s.groups[2].lots), { state: 'final', top: ['3t3', '3t1', '3t2'] });
});
test('podium league_po: 리그 끝 → po(4강 진출 1~4위), 결승·3·4위전 끝 → 결승 승자 1위·패자 2위·3·4위전 승자 3위·패자 4위', () => {
  const s = mkSetup();
  assert.deepStrictEqual(V.podium(s, LEAGUE1, '1'), { state: 'po', top: ['1t1', '1t2', '1t3', '1t4'] });
  const a = poSetup();
  assert.strictEqual(V.podium(a.s, a.live, '1').state, 'po', '4강만 있으면 아직 po');
  const { s: s2, live } = poDone();
  assert.deepStrictEqual(V.podium(s2, live, '1'), { state: 'po_done', top: ['1t1', '1t3', '1t4', '1t2'] });
  const b = poDone(); delete b.live[b.t3.id];
  assert.strictEqual(V.podium(b.s, b.live, '1').state, 'po', '3·4위전 안 끝났으면 아직');
});
test('pickGroup: 고른 시드 → 내 시드 → 첫 시드', () => {
  const s = mkSetup();
  assert.strictEqual(need('pickGroup')(s, '3', '2'), '3');
  assert.strictEqual(V.pickGroup(s, 'zz', '2'), '2', '없는 시드는 무시');
  assert.strictEqual(V.pickGroup(s, null, null), '1');
  assert.strictEqual(V.pickGroup({ groups: [] }, null, null), null);
});

// ================= 화면 =================
console.log('화면: 대회 홈');
test('home(참가자): 내 팀 → 실시간(코트) → 내 경기 (12/2 김형준: \'지금 코트\' → \'실시간\', 내 경기 위로). 회원 폰 심판 하기는 없앰(태블릿)', () => {
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p03' } });   // p03 = 1t2
  assert.ok(/<section class="card tv-me"/.test(html), '내 팀 칸(12/18 "내 팀 · 조" 글자는 뺌)');
  assert.ok(html.includes('<u class="tv-meu">박세찬</u>·최네오'), '내 팀 이름(12/16 내 이름 밑줄)');
  assert.ok(html.includes('내 경기'));
  assert.ok(!html.includes('지금 코트') && /<h2>실시간<\/h2>/.test(html), '실시간');
  // 12/17 22:34: 남은 내 경기는 '내 뚱뚱배 경기' 카드(내 정보 탭에서 옮김), 끝난 경기는 '끝난 내 경기'
  assert.ok(html.indexOf('<h2>실시간</h2>') < html.indexOf('<h2>남은 내 경기</h2>') && /<h2>끝난 내 경기<\/h2>/.test(html), '실시간이 내 경기보다 먼저');
  assert.ok(html.indexOf('내 팀') < html.indexOf('<h2>실시간</h2>'), '내 팀 칸은 맨 위 그대로');
  assert.ok(!html.includes('data-act="t-ref"') && !html.includes('심판 하기'), '심판 하기 없음');
  assert.ok(/class="num tv-pa">14<\/b>[\s\S]*?class="num tv-pb">11<\/b>/.test(html), '진행 중 점수(코트 카드)');
  assert.ok(html.includes('패배') && html.includes('17 : 21'), '내 끝난 경기(1-1 b쪽) 패배 17:21');
  // 12/17 16:59 김형준 "대회 정보는 필요 없어" → 시작 시각·장소 줄(대회 정보 카드)은 뺐음(장소·일시는 앱 홈 바로 가기 상자에 있음). 새 테스트에서 카드 없음을 확인
});
test('home(참가자 아님): 내 팀 칸 대신 안내, 코트 카드는 보기만(t-ref 없음)', () => {
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p99' } });
  assert.ok(!html.includes('data-act="t-ref"'), '심판 버튼 없음');
  assert.ok(!html.includes('심판 하기'));
  assert.ok(html.includes('참가자가 아니에요'), '안내');
  assert.ok(/class="num tv-pa">14<\/b>/.test(html), '진행 중 경기는 보임');
});
test('home: 이름은 esc로', () => {
  const s = mkSetup(); s.entrants[7].guest = '<b>손님</b>';
  const { html } = draw('home', { setup: s, live: { '1-2': P(1, 1, 0) }, ui: { me: 'p99' } });
  assert.ok(!html.includes('<b>손님</b>') && html.includes('&lt;b&gt;손님'));
});

test('12/2 김형준: \'시드\'라는 말은 화면 어디에도 없음(이름 앞 "1시드"도 떼고 랍스터·소갈비처럼만) — 12/16부터 조 칩만 예외', () => {
  for (const v of ['home', 'bracket', 'standings']) for (const me of ['p03', 'p99']) {
    const { html: raw } = draw(v, { live: LIVE_MID, ui: { me }, g: '1' });
    const html = raw.replace(/<div class="tv-gs"[\s\S]*?<\/div>/, '');   // 12/16 김형준: 조 칩만 '1시드·2시드'(예외)
    assert.ok(!/시드/.test(html), v + '/' + me + ': ' + (html.match(/.{0,40}시드.{0,20}/) || [''])[0]);
  }
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p03' } });
  assert.ok(html.includes('랍스터'), '이름은 그대로');
});
console.log('화면: 대진');
test('bracket: 시드 칩(t-v-g), 팀 목록, 리그 표, 경기 목록. 고른 시드만', () => {
  const { html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '2' });
  assert.deepStrictEqual([...html.matchAll(/data-act="t-v-g" data-v="(\w+)"/g)].map(x => x[1]), ['1', '2', '3']);
  assert.ok(/data-v="2" aria-pressed="true"/.test(html), '고른 시드 눌림');
  assert.ok(html.includes('강구·조열') && html.includes('서열하나·문열둘'), '2시드 팀 이름');
  assert.ok(!html.includes('김하나·이두리'), '다른 시드 팀 없음');
  assert.ok(html.includes('class="tv-mx"'), '리그 표');
  assert.ok(html.includes('리그 2바퀴'));
  assert.ok(!html.includes('플레이오프'), 'league2는 플레이오프 칸 없음');
});
test('bracket: 두 코트 조는 머리에 "3·4코트"(12/16)', () => {
  const { html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '2', setup: (() => { const s = mkSetup(); s.groups[1].court = 3; s.groups[1].courts = [3, 4]; return s; })() });
  assert.ok(html.includes('3·4코트'), '머리 코트');
});
test('bracket: 처음엔 내 시드', () => {
  const { html } = draw('bracket', { ui: { me: 'p15' }, g: null });
  assert.ok(/data-v="3" aria-pressed="true"/.test(html));
});
test('bracket league_po: 플레이오프 칸(트리), 이긴 팀 굵게(win), 결승 전엔 자리만', () => {
  const { s, live, sf } = poSetup(); live[sf[0].id] = D(21, 14);
  let { html } = draw('bracket', { setup: s, live, g: '1' });
  assert.ok(html.includes('플레이오프'));
  assert.ok(/class="tv-po"/.test(html));
  assert.strictEqual((html.match(/class="t win"/g) || []).length, 1, '끝난 4강 하나의 이긴 팀만 굵게');
  assert.ok(html.includes('4강 승자'), '결승 자리');
  const d = poDone();
  html = draw('bracket', { setup: d.s, live: d.live, g: '1' }).html;
  assert.strictEqual((html.match(/class="t win"/g) || []).length, 4, '4강 2 + 결승 1 + 3·4위전 1');
  assert.ok(html.includes('3·4위전'));
});
test('bracket league_po, 리그 중: 플레이오프 안내만', () => {
  const { html } = draw('bracket', { live: LIVE_MID, g: '1' });
  assert.ok(html.includes('플레이오프') && html.includes('1위-4위'));
  assert.ok(!/class="tv-po"/.test(html));
});

console.log('화면: 순위');
test('standings: 열 순서 순위·팀·승·패·득실, 내 팀 표시, 진행 중이면 코트', () => {
  const { html } = draw('standings', { live: LIVE_MID, ui: { me: 'p03' }, g: '1' });
  const th = [...html.match(/<thead>[\s\S]*?<\/thead>/)[0].matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(x => x[1]);
  assert.deepStrictEqual(th, ['순위', '팀', '승', '패', '득실']);
  assert.ok(html.includes('내 팀'));
  assert.ok(!html.includes('코트 경기 중'), '12/18 외부 검토: 순위엔 지금 경기 중 줄 없음(실시간·내 팀 카드가 맡음)');
  assert.ok(html.includes('실시간 · 18:21'));
  assert.ok(!html.includes('추첨 필요'), '리그 중 0승 0패끼리 같은 순위여도 추첨 필요 X');
});
test('standings: 추첨 필요 표시 / 리그 끝 1~3위 확정 / league_po 최종 순위', () => {
  const s = mkSetup(), tie = { '3-1': D(21, 19), '3-2': D(21, 19), '3-3': D(21, 19) };
  let html = draw('standings', { setup: s, live: tie, g: '3' }).html;
  assert.ok(html.includes('추첨 필요'));
  assert.ok(!html.includes('확정'), '추첨 남으면 확정 아님');
  html = draw('standings', { live: { '3-1': D(21, 10), '3-2': D(21, 19), '3-3': D(21, 18) }, g: '3' }).html;
  assert.ok(html.includes('1~3위 확정'));
  const d = poDone();
  html = draw('standings', { setup: d.s, live: d.live, g: '1' }).html;
  assert.ok(html.includes('최종 순위'));
  // 16:31 에셋 팩: 최종 순위가 정해지면 트로피 든 돼지(장식) — 리그만 끝난 '1~3위 확정'도 같음
  assert.ok(/<section class="card tv-final win"><span class="tv-win-pig" aria-hidden="true"><\/span>/.test(html), '우승 돼지');
  const css2 = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  assert.ok(/\.tv-win-pig \{[^}]*var\(--ye-trophy\)/.test(css2) && /\.tv-rk\.r2 \{[^}]*#C9D1DC/.test(css2) && /\.tv-rk\.r3 \{[^}]*#D9A77A/.test(css2), '1위 금 · 2위 은 · 3위 동');
  const fin = html.slice(html.indexOf('최종 순위'));
  assert.ok(fin.indexOf('김하나·이두리') < fin.indexOf('정다섯·한여섯') && fin.indexOf('정다섯·한여섯') < fin.indexOf('윤일곱·손님'), '1위 결승 승자, 2위 결승 패자, 3위 3·4위전 승자');
  html = draw('standings', { live: LEAGUE1, g: '1' }).html;
  assert.ok(html.includes('4강 진출'));
});

console.log('화면: 홈 카드');
test('homeCard: 12/16 김형준 "뚱뚱배 링크를 빼라" — 앱 홈에 뚱뚱배 대회 카드 없음(하단 뚱뚱배 탭으로), 예측 상자만', () => {
  const PB = { closed: false, n: 0, counts: {}, list: null };   // OPEN은 아래에서 정의돼서 여기선 따로
  let { html } = draw('homeCard', { today: '2026-12-01', ui: { me: 'p01' } });
  // 12/17 15:00 김형준 "뚱뚱배 바로 가기 상자도 홈에 띄우고": 대회 기간엔 바로 가기 상자가 맨 앞, 예측판 없으면 그것만
  assert.ok(/^<button class="ev-card tv-hgo" data-act="t-open">/.test(html) && !/t-pred/.test(html), '바로 가기만: ' + html.slice(0, 120));
  ({ html } = draw('homeCard', { today: '2026-12-18', live: LIVE_MID, ui: { me: 'p01' }, pred: PB }));
  assert.ok(!/tv-hc\b|D-DAY/.test(html), '예전 대회 카드(D-day·내 팀)는 없음: ' + html.slice(0, 200));
  assert.ok(/^<button class="ev-card tv-hgo" data-act="t-open">[\s\S]*?<\/button>(<div class="(card )?tv-late[\s\S]*?<\/div>)?<button class="ev-card tv-hpred" data-act="t-pred">/.test(html), '바로 가기 → 예측 상자');
  assert.ok(/<span class="tv-hgo-t">아듀 2026 뚱뚱배<\/span>/.test(html) && /지금 <b class="num">2<\/b>경기 진행 중/.test(html), '대회 이름 + 진행 중 경기 수');
  // 12/16 김형준 "다승왕전 디자인 왜 저래 됐니": 예측 상자가 다승왕전 카드와 같은 빨강·파랑이라 쌍둥이처럼 보임 → 뚱뚱배 포스터(밤 보라·금빛 전구)
  assert.ok(/<span class="ye-flags" aria-hidden="true"><\/span><span class="ye-sparks" aria-hidden="true">(<i><\/i>){6}<\/span>/.test(html), '12/16 연말: 깃발·반짝이');
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  // 14:32 김형준 시안 "포스터 활용": 오른쪽에 트로피 든 돼지(포스터에서 잘라냄), 왼쪽은 어둡게 글씨, 흰 '예측 보기' 줄은 돼지를 안 가리게 왼쪽만
  assert.ok(/\.ev-card\.tv-hpred \{[^}]*background: var\(--ye-sky\)/.test(css) && /\.tv-hpred::before \{[^}]*right: [^}]*var\(--ye-think\)/.test(css), '16:31 에셋 팩: 예측 상자엔 고민하는 돼지(돋보기·물음표)');
  assert.ok(/\.tv-hpred \.ev-act \{[^}]*max-width: 62%/.test(css), '흰 줄은 왼쪽 62%까지');
  assert.strictEqual(draw('homeCard', { today: '2026-11-01', pred: PB }).html, '', '대회 기간 전이면 안 보임');
  const html2 = draw('homeCard', { today: '2026-12-16', ui: { me: 'p01' }, pred: PB }).html;
  assert.ok(/12\/18\(금\) 17:30 · 풍덕초 체육관/.test(html2), '경기 전엔 일시·장소');
  assert.ok(/\.ev-card\.tv-hgo \{[^}]*var\(--ye-banner\)/.test(css), '배너 그림');
});

console.log('동작');
test('t-v-g: 시드 고르면 상태에 담고 다시 그림', () => {
  const c = fakeCtx(); TA.init(c);
  assert.ok(V._state, '_state 내보냄');
  V._state.g = null;
  assert.strictEqual(TA.onAct('t-v-g', { getAttribute: k => (k === 'data-v' ? '3' : null) }, {}), true);
  assert.strictEqual(V._state.g, '3');
  assert.ok(c.calls.includes('render'));
});

console.log('12/8 계단식·6강·스페셜 (회원 화면)');
function poSetup2(fmt, n) {
  const groups = [{ id: 'g', name: '소갈비', format: fmt, target: 21, poTarget: 21, handicap: 3, court: 4 }], entrants = [], teams = [];
  for (let i = 0; i < n; i++) { entrants.push({ id: 'x' + i, player_id: null, guest: 'A' + i, arrive: null }, { id: 'y' + i, player_id: null, guest: 'B' + i, arrive: null }); teams.push({ id: 't' + i, group: 'g', e: ['x' + i, 'y' + i] }); }
  const s = { groups, entrants, teams, matches: [] };
  s.matches = TT.groupMatches(s);
  const live = {}; s.matches.forEach(m => { const aw = +m.a.slice(1) < +m.b.slice(1); live[m.id] = { status: 'done', score_a: aw ? 21 : 10, score_b: aw ? 10 : 21 }; });
  return { s, live };
}
const runPo = (s, live, winA) => { for (let k = 0; k < 9; k++) { const po = TT.buildPlayoff(s, live, 'g'); if (!po.length) break; s.matches.push(...po); po.forEach(m => { live[m.id] = { status: 'done', score_a: winA(m) ? 21 : 15, score_b: winA(m) ? 15 : 21 }; }); } };
test('podium 계단식: 리그 끝·계단 중엔 po(리그 순위 전부), 계단 끝나면 최종 = 마지막 승자 → 진 팀을 뒤 칸부터', () => {
  const { s, live } = poSetup2('ladder', 5);
  const p1 = V.podium(s, live, 'g');
  assert.deepStrictEqual([p1.state, p1.top], ['po', ['t0', 't1', 't2', 't3', 't4']]);
  runPo(s, live, m => m.stage !== 'l1');   // l1은 5위가 이기고, 그 뒤는 기다린 팀이 이김
  const p2 = V.podium(s, live, 'g');
  assert.deepStrictEqual([p2.state, p2.top], ['po_done', ['t0', 't1', 't2', 't4', 't3']]);
});
test('podium 6강: 결승 끝나면 1·2위, 준결승 진 팀은 공동 3위', () => {
  const { s, live } = poSetup2('q6', 6);
  runPo(s, live, () => true);
  const p = V.podium(s, live, 'g');
  assert.deepStrictEqual([p.state, p.top], ['po_done', ['t0', 't1', 't2', 't3']]);
  assert.deepStrictEqual(p.sub, ['결승 승자', '결승 패자', '준결승 패자', '준결승 패자']);
});
test('대진 화면: 계단식은 플레이오프 칸 목록(계단 1~4), 스페셜은 리그 표·순위 없이 경기 목록만', () => {
  const { s, live } = poSetup2('ladder', 5);
  runPo(s, live, () => true);
  assert.deepStrictEqual(s.matches.filter(m => TT.isPo(m)).map(m => V.noLabel(m)), ['계단 1', '계단 2', '계단 3', '계단 4']);
  assert.strictEqual(V.formatText({ format: 'ladder' }), '리그 → 계단식');
  assert.strictEqual(V.formatText({ format: 'special' }), '스페셜(순위 없음)');
  const sp = poSetup2('special', 4);
  assert.deepStrictEqual(V.podium(sp.s, sp.live, 'g'), { state: 'special', top: [] });
});

test('화면: 계단식 대진은 플레이오프 칸 목록, 스페셜 대진은 경기 목록만(리그 표 X)·순위는 "순위 없는 경기"', () => {
  const lad = poSetup2('ladder', 5); runPo(lad.s, lad.live, () => true);
  let { html } = draw('bracket', { setup: lad.s, live: lad.live, g: 'g' });
  assert.ok(/꼴찌 두 팀부터/.test(html) && /계단 4/.test(html), '계단식 안내 + 칸');
  const sp = poSetup2('special', 4);
  html = draw('bracket', { setup: sp.s, live: sp.live, g: 'g' }).html;
  assert.ok(!/class="tv-mx"/.test(html) && /순위 없음/.test(html) && (html.match(/class="tv-lrow/g) || []).length === 2, '스페셜 2경기 목록');
  html = draw('standings', { setup: sp.s, live: sp.live, g: 'g' }).html;
  assert.ok(/순위 없는 경기/.test(html) && !/class="tv-tb"/.test(html));
});

test('home 12/8: 내 팀 칸에 다음 경기 — 몇 코트 · 몇 경기 뒤 · 약 몇 분 뒤(평균 기준 예상), 뛰는 중이면 지금 N코트', () => {
  let { html } = draw('home', { live: LIVE_MID, ui: { me: 'p03' } });   // 1t2: 1코트 순서 1-1 끝 · 1-2 진행 · 1-3 대기 · 1-4 내 경기
  const box = ((html.match(/<div class="tv-next[\s\S]*?<\/div><\/div>/) || [''])[0]).replace(/<[^>]+>/g, '');
  assert.ok(/1코트/.test(box) && /2경기 뒤/.test(box) && !/약|분|쯤/.test(box), '12/18 외부 검토 "예상 시각은 전부 빼고 N경기 뒤만": ' + box);
  assert.ok(!/평균/.test(box), '12/18 김형준 "한 경기 15분 예상도 지우고" → 평균 문구 없음');
  html = draw('home', { live: LIVE_MID, ui: { me: 'p05' } }).html;   // 1t3는 1-2(1코트) 뛰는 중
  assert.ok(/class="tv-next now"/.test(html) && /지금 1코트에서 경기 중/.test(html));
  html = draw('home', { live: {}, ui: { me: 'p01' } }).html;   // 1t1은 1코트 맨 앞, 대회 시작 전
  const t = ((html.match(/<div class="tv-next[\s\S]*?<\/div><\/div>/) || [''])[0]).replace(/<[^>]+>/g, '');
  assert.ok(/1코트 · 1번째 경기/.test(t), '시작 전엔 몇 번째 경기: ' + t);
  html = draw('home', { live: { '1-1': D(21, 17) }, ui: { me: 'p03' } }).html;   // 1t2: 1-1 끝, 다음 1-2(1t1·1t3) 뒤 → 1코트 1경기 뒤
  html = draw('home', { live: { '1-1': D(21, 17) }, ui: { me: 'p05' } }).html;   // 1t3: 1-2가 바로 다음
  assert.ok(/곧 내 차례/.test(html.replace(/<[^>]+>/g, '')) && /1코트로/.test(html.replace(/<[^>]+>/g, '')), '시작 뒤 바로 다음이면 곧 내 차례');
});

console.log('12/16 우승 예측 카드');
const OPEN = n => ({ closed: false, n: n || 0, counts: { 1: { '1t1': 2 }, 2: {}, 3: {} }, list: null });
test('홈: 예측판이 없으면(서버 준비 전·못 읽음) 예측 카드 없음', () => {
  const { html } = draw('home', { live: {}, ui: { me: 'p99' } });
  assert.ok(!html.includes('tv-pred'));
});
test('홈 마감 전: 조마다 팀 버튼, 참여 인원, 다 고르기 전엔 "예측 내기" 못 누름', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(5) });
  assert.ok(html.includes('class="card tv-pred'), '카드');
  // 12/16 14:04 김형준 "맨 위 오른쪽 상단에 N명 참여로 표시": 예측 화면 카드 머리 오른쪽에만(팀 버튼·앱 홈 상자엔 없음)
  assert.ok(/<div class="tv-h"><h2>우승 예측<\/h2><span class="tv-pn"><b class="num">5<\/b>명 참여<\/span><\/div>/.test(html), html.slice(0, 300));
  const btns = [...html.matchAll(/data-act="t-v-pk" data-g="(\w+)" data-t="(\w+)"/g)].map(x => x[1] + ':' + x[2]);
  assert.deepStrictEqual(btns, ['1:1t1', '1:1t2', '1:1t3', '1:1t4', '2:2t1', '2:2t2', '2:2t3', '3:3t1', '3:3t2', '3:3t3']);
  assert.ok(/data-act="t-v-psub"[^>]*disabled/.test(html), '다 안 골랐으면 못 냄');
  assert.ok(html.includes('김하나·이두리'), '팀 이름');
  // 12/16 16:20 김형준 "마감을 금요일 17:30으로": 첫 경기 시작이 아니라 대회 날 17:30
  assert.ok(/12\/18\(금\) 17:30까지 바꿀 수 있어요/.test(html) && !/첫 경기/.test(html), '마감 안내: ' + String(html.match(/[^>]*바꿀 수 있어요/)));
});
test('t-v-pk로 고르면 눌림 표시, 다 고르면 "예측 내기" → TApp.predSubmit(고른 것)', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(), pk: { 1: '1t2', 2: '2t1', 3: '3t3' } });
  assert.ok(/data-g="1" data-t="1t2" aria-pressed="true"/.test(html));
  assert.ok(/data-g="1" data-t="1t1" aria-pressed="false"/.test(html));
  assert.ok(/data-act="t-v-psub"/.test(html) && !/data-act="t-v-psub"[^>]*disabled/.test(html), '다 골랐으면 누를 수 있음');
  const el = (g, t) => ({ getAttribute: k => ({ 'data-g': g, 'data-t': t })[k] || null });
  TA.onAct('t-v-pk', el('1', '1t3'), {});
  assert.deepStrictEqual(V._state.pk, { 1: '1t3', 2: '2t1', 3: '3t3' });
  let got = null; const orig = TA.predSubmit; TA.predSubmit = p => { got = p; return Promise.resolve(); };
  try { TA.onAct('t-v-psub', el(), {}); } finally { TA.predSubmit = orig; }
  assert.deepStrictEqual(got, { 1: '1t3', 2: '2t1', 3: '3t3' });
});
test('홈 마감 전, 이미 냈고 "바꾸기"를 눌렀으면 낸 팀이 눌려 있고 "냈어요", 바꾸지 않았으면 버튼은 "바꾸기"로 못 누름', () => {
  const mine = { 1: '1t1', 2: '2t2', 3: '3t1' };
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(1), predMine: mine, pedit: true });
  assert.ok(/data-g="2" data-t="2t2" aria-pressed="true"/.test(html));
  assert.ok(/냈어요/.test(html));
  assert.ok(/data-act="t-v-psub"[^>]*disabled[^>]*>바꾸기/.test(html), String(html.match(/<button[^>]*t-v-psub[^<]*/)));
});
test('홈 마감 전, 로그인 안 했으면 버튼 대신 로그인 안내', () => {
  const { html } = draw('pred', { live: {}, ui: { me: null }, pred: OPEN(), noMember: true });
  assert.ok(/로그인하면 예측할 수 있어요/.test(html));
  assert.ok(!/data-act="t-v-psub"/.test(html) && !/data-act="t-v-pk"/.test(html));
});
test('홈 마감 뒤: 내 예측 팀마다 지금 순위 상자, "지금 순위로 3개 중 N개 맞는 중", 안 냈으면 "예측 마감 · N명 참여"', () => {
  const mine = { 1: '1t1', 2: '2t2', 3: '3t1' };
  const closed = { closed: true, n: 2, counts: {}, list: [{ p: 'p99', picks: mine }, { p: 'p01', picks: { 1: '1t2', 2: '2t1', 3: '3t2' } }] };
  let { html } = draw('pred', { live: LEAGUE1, ui: { me: 'p99' }, pred: closed, predMine: mine });
  const card = (html.match(/tv-pred[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/%/.test(card), '12/16 확률 없음: ' + card);
  assert.ok(/지금 순위로 <b[^>]*>3<\/b>개 중 <b[^>]*>1<\/b>개 맞는 중/.test(card), card);
  assert.ok(/김하나·이두리<\/b><span class="tv-pr-rk top">1위<\/span>/.test(card), '1시드 1t1 1위 상자');
  assert.strictEqual((card.match(/<span class="tv-pr-rk">–<\/span>/g) || []).length, 2, '끝난 경기가 없는 조(소갈비·닭갈비)는 순위 대신 –');
  assert.ok(!/data-act="t-v-pk"/.test(html), '마감 뒤엔 못 고름');
  ({ html } = draw('pred', { live: LEAGUE1, ui: { me: 'p98' }, pred: closed }));
  assert.ok(/예측 마감/.test(html) && /<span class="tv-pn"><b class="num">\d+<\/b>명 참여<\/span>/.test(html), '마감 뒤에도 머리 오른쪽 N명 참여');
});

test('홈 예측 카드(12/16 급수): 조 제목에 급수 얼굴과 급수 색', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(), pk: {} });
  const card = (html.match(/tv-pred[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/<div class="tv-pg" style="--g:var\(--tq-g1\)"><b class="tv-pg-h"><i class="face face-lb"/.test(card), card.slice(0, 600));
  assert.ok(/<div class="tv-pg" style="--g:var\(--tq-g3\)"><b class="tv-pg-h"><i class="face face-bf"/.test(card), '소갈비 초록');
});

test('홈(12/16 급수): 실시간 코트·내 경기의 조 표시에 작은 얼굴, 색은 급수 색', () => {
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(/<span class="tv-sd hf" style="--g:var\(--tq-g1\)"><i class="face face-lb tv-sdf" aria-hidden="true"><\/i>랍스터<\/span>/.test(html), String(html.match(/<span class="tv-sd[^]{0,120}/)));
  assert.ok(/<span class="tv-sd hf" style="--g:var\(--tq-g3\)"><i class="face face-bf tv-sdf"/.test(html), '소갈비 초록');
});

test('12/16 김형준 "내 이름에 밑줄": 회원 화면 팀 이름에서 내 이름만 <u class="tv-meu">, 다른 사람 이름은 그대로', () => {
  let { html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(html.includes('<u class="tv-meu">김하나</u>·이두리'), '내 팀 카드·실시간·내 경기');
  assert.ok(!/<u class="tv-meu"[^>]*>이두리/.test(html), '같은 팀 다른 사람은 밑줄 없음');
  assert.ok(!/<u class="tv-meu"[^>]*>(?!김하나)/.test(html), '밑줄은 내 이름만');
  ({ html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p03' }, g: '1' }));
  assert.ok(html.includes('<u class="tv-meu">박세찬</u>'), '대진 화면도');
  assert.ok(/<span class="tv-lt">B<\/span><span><u class="tv-meu">박세찬<\/u>·최네오<\/span>/.test(html), '팀 목록 줄(flex)에서도 이름 한 덩어리');
  ({ html } = draw('standings', { live: LIVE_MID, ui: { me: 'p03' }, g: '1' }));
  assert.ok(html.includes('<u class="tv-meu">박세찬</u>'), '순위 화면도');
  ({ html } = draw('pred', { live: {}, ui: { me: 'p01' }, pred: OPEN(), pk: {} }));
  assert.ok(/data-t="1t1"[^>]*><span class="tv-pk-n">김하나·이두리<\/span><span class="tv-mytag">내 팀<\/span>/.test(html), '12/16 14:19 예측 버튼은 밑줄·색 대신 내 팀 표시');
  ({ html } = draw('home', { live: LIVE_MID, ui: { me: 'p99' } }));
  assert.ok(!html.includes('tv-meu'), '대회에 없는 사람은 밑줄 없음');
});

test('디자인 검토(12/16): 조 경기가 하나도 안 끝났으면 내 팀 순위·조 순위·순위표에 "1위" 대신 – / "경기 전"', () => {
  let { html } = draw('home', { live: {}, ui: { me: 'p01' } });
  assert.ok(/<div class="tv-me-rk"><b class="num">–<\/b><small>경기 전<\/small><\/div>/.test(html), String(html.match(/tv-me-rk[\s\S]{0,80}/)));
  assert.ok(!/class="tv-rk r1 num">1</.test(html), '조 순위 요약도 1 아님');
  ({ html } = draw('standings', { live: {}, ui: { me: 'p01' }, g: '1' }));
  assert.ok(!/class="tv-rk r1 num">1</.test(html), '순위 화면도');
  ({ html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } }));
  assert.ok(/<div class="tv-me-rk"><b class="num">1위<\/b>/.test(html), '경기가 끝나면 그대로');
});
test('디자인 검토(12/16): 조 표시에 얼굴이 있으면 색 점은 안 붙음(hf)', () => {
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(/<span class="tv-sd hf" style="--g:var\(--tq-g1\)"><i class="face face-lb tv-sdf"/.test(html));
});

test('12/16 예측 낸 뒤엔 접기: 팀 버튼 없이 "냈어요 ✓" + 조마다 얼굴·고른 팀 요약 + [바꾸기](t-v-pedit)', () => {
  const mine = { 1: '1t1', 2: '2t2', 3: '3t1' };
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(1), predMine: mine });
  const card = (html.match(/tv-pred[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/data-act="t-v-pk"/.test(card) && !/data-act="t-v-psub"/.test(card), '접힘: ' + card);
  assert.ok(/냈어요/.test(card));
  const sum = [...card.matchAll(/<div class="tv-ps" style="--g:([^"]+)"><i class="face face-(\w+)"[^>]*><\/i><b>([^<]*(?:<u[^>]*>[^<]*<\/u>[^<]*)*)<\/b><\/div>/g)].map(x => x[2] + ':' + x[3].replace(/<[^>]+>/g, ''));
  assert.deepStrictEqual(sum, ['lb:김하나·이두리', 'bf:서열하나·문열둘', 'ck:남십오·신십육']);
  assert.ok(/<button type="button" class="btn sm tv-pedit" data-act="t-v-pedit">바꾸기<\/button>/.test(card));
});
test('t-v-pedit 누르면 펼쳐서 다시 고르기, "취소"(t-v-pedit-no)는 접고 고른 것 버림, 내면 다시 접힘', () => {
  const mine = { 1: '1t1', 2: '2t2', 3: '3t1' };
  draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(1), predMine: mine });
  const el = (g, t) => ({ getAttribute: k => ({ 'data-g': g, 'data-t': t })[k] || null });
  TA.onAct('t-v-pedit', el(), { render() { } });
  assert.strictEqual(V._state.pedit, true);
  let html = TA.page();
  assert.ok(/data-act="t-v-pk"/.test(html) && /data-act="t-v-pedit-no"/.test(html), '펼침 + 취소');
  TA.onAct('t-v-pk', el('1', '1t2'), { render() { } });
  TA.onAct('t-v-pedit-no', el(), { render() { } });
  assert.strictEqual(V._state.pedit, false); assert.strictEqual(V._state.pk, null, '고른 것 버림');
  TA.onAct('t-v-pedit', el(), { render() { } }); TA.onAct('t-v-pk', el('1', '1t2'), { render() { } });
  const orig = TA.predSubmit; TA.predSubmit = () => ({ then(ok) { ok(); return this; } });   // 바로 성공(동기)
  try { TA.onAct('t-v-psub', el(), {}); } finally { TA.predSubmit = orig; }
  assert.strictEqual(V._state.pedit, false, '내면 접힘');
});

test('디자인 검토(12/16): 대진 리그 표는 가로로 밀 수 있는 틀 안(8팀 소갈비는 폰에서 점수가 겹쳐서), 팀 수를 --n으로', () => {
  const { html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '1' });
  assert.ok(/<div class="tv-mx-w"><table class="tv-mx" style="--n:4" aria-label=/.test(html), String(html.match(/.{0,40}<table class="tv-mx[^>]*>/)));
  assert.ok(/<\/table><\/div><div class="tv-legend">/.test(html));
});

test('12/16 조 칩: 이름은 "1시드·2시드·3시드"(조 이름 앞부분), 오른쪽 위에 코트("2코트" / 두 코트면 "3·4코트"), 얼굴·색은 그대로', () => {
  const setup = mkSetup(); setup.groups[1].court = 3; setup.groups[1].courts = [3, 4];
  const { html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '1', setup });
  const chips = [...html.matchAll(/<button class="tv-g" data-act="t-v-g" data-v="(\w+)"[^>]*>([\s\S]*?)<\/button>/g)].map(x => x[1] + ':' + x[2].replace(/<i[^>]*><\/i>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'));
  assert.deepStrictEqual(chips, ['1:|1코트|1시드|', '2:|3·4코트|2시드|', '3:|3코트|3시드|'], JSON.stringify(chips));
  assert.ok(/<span class="tv-gct num">3·4코트<\/span>/.test(html));
  assert.ok(/data-v="2"[^>]*><span class="tv-gct num">3·4코트<\/span><i class="face face-bf"/.test(html), '얼굴 그대로');
});
test('12/16 14:19 김형준 "우승 예측 페이지: 나한테 속한 팀은 테두리(각 조 색) + 우측 위에 작게 내 팀(형광펜)"', () => {
  let { html } = draw('home', { live: LIVE_MID, ui: { me: 'p11' } });
  assert.ok(html.includes('<u class="tv-meu">서열하나</u>·문열둘'), '다른 화면은 그대로 밑줄');
  ({ html } = draw('pred', { live: {}, ui: { me: 'p11' }, pred: OPEN(), pedit: true }));
  const card = (html.match(/tv-pred[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/tv-meu|--mc/.test(card), '예측 화면엔 이름 밑줄·이름 색 없음');
  const mineBtn = [...card.matchAll(/<button type="button" class="([^"]*)"[^>]*data-t="(\w+)"[^>]*>([\s\S]*?)<\/button>/g)].filter(x => /tv-pk-me/.test(x[1]));
  assert.strictEqual(mineBtn.length, 1, '내 팀 버튼 하나');
  assert.strictEqual(mineBtn[0][2], '2t2', '서열하나·문열둘 = 2시드(소갈비) 2t2');
  assert.ok(/<span class="tv-pk-n">서열하나·문열둘<\/span><span class="tv-mytag">내 팀<\/span>/.test(mineBtn[0][3]), mineBtn[0][3]);
  assert.strictEqual((card.match(/tv-mytag/g) || []).length, 1, '내 팀 표시는 내 팀에만');
  // 낸 뒤 접힌 요약·마감 뒤 순위 줄도 내가 고른 팀이 내 팀이면 같은 표시
  ({ html } = draw('pred', { live: {}, ui: { me: 'p11' }, pred: OPEN(), predMine: { 1: '1t1', 2: '2t2', 3: '3t1' } }));
  assert.ok(/<b>서열하나·문열둘<\/b><span class="tv-mytag">내 팀<\/span>/.test(html), '접힌 요약');
  ({ html } = draw('pred', { live: {}, ui: { me: 'p11' }, pred: { closed: true, n: 1, counts: {}, list: [] }, predMine: { 1: '1t1', 2: '2t2', 3: '3t1' } }));
  assert.ok(/<b class="tv-pr-t">서열하나·문열둘<span class="tv-mytag">내 팀<\/span><\/b>/.test(html), '마감 뒤 순위 줄: ' + String(html.match(/tv-pr-t[^]{0,120}/)));
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  assert.ok(/\.tv-pk\.tv-pk-me \{[^}]*border: 2px solid var\(--g/.test(css), '테두리는 조 색(--g)');
  assert.ok(/\.tv-mytag \{[^}]*position: absolute[^}]*\}/.test(css) || /\.tv-pk \.tv-mytag \{[^}]*position: absolute/.test(css), '버튼 우측 위');
  assert.ok(/\.tv-mytag \{[^}]*linear-gradient\([^}]*#FFE45C/.test(css), '형광펜');
});

test('12/16 대회 홈엔 예측 카드 대신 작은 상자(누르면 예측 화면): 마감 전 안 냄/냄, 마감 뒤', () => {
  let { html } = draw('home', { live: {}, ui: { me: 'p99' }, pred: OPEN(3) });
  assert.ok(!/data-act="t-v-pk"/.test(html), '홈엔 팀 버튼 없음');
  assert.ok(/<button class="card tv-pbox" data-act="t-go" data-v="pred">/.test(html));
  assert.ok(/조마다 우승 팀 고르기/.test(html) && !/명 참여/.test(html));
  ({ html } = draw('home', { live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: { 1: '1t1', 2: '2t1', 3: '3t1' } }));
  assert.ok(/냈어요/.test(html.match(/tv-pbox[\s\S]*?<\/button>/)[0]));
  ({ html } = draw('home', { live: LEAGUE1, ui: { me: 'p99' }, pred: { closed: true, n: 2, counts: {}, list: [] }, predMine: { 1: '1t1', 2: '2t1', 3: '3t1' } }));
  assert.ok(/3개 중 <b[^>]*>1<\/b>개 맞는 중/.test(html.match(/tv-pbox[\s\S]*?<\/button>/)[0]));
});
// 12/18 09:19 김형준 "예측 순위 탭 — 하단 탭 말고 뚱뚱배의 홈·대진 같은 탭에" → 탭줄에 '예측'(순위 다음), 예측 화면에서도 탭줄 보임
test('12/18 예측 화면(pred): 뚱뚱배 탭줄에 예측 탭(순위 다음), 뚱뚱배로 가는 링크 없음', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(1) });
  const nav = (html.match(/<nav class="tabs tq-tabs"[\s\S]*?<\/nav>/) || [''])[0];
  assert.deepStrictEqual([...nav.matchAll(/data-v="([^"]+)"/g)].map(x => x[1]).slice(0, 4), ['home', 'bracket', 'standings', 'pred'], nav);
  assert.ok(/data-v="pred" aria-selected="true">예측</.test(nav), '예측 탭 선택됨');
  assert.ok(!/‹ 뚱뚱배/.test(html), '12/16 "뚱뚱배 탭은 없애줘": 뚱뚱배로 가는 링크 없음(돌아가기는 맨 위 ‹ 라켓뚱보단)');
  assert.ok(/class="card tv-pred/.test(html) && /data-act="t-v-pk"/.test(html));
  assert.ok(!/<h2>실시간<\/h2>/.test(html), '다른 카드 없음');
});
test('12/16 앱 홈 "뚱뚱배 우승 예측" 상자(t-pred), 예측판이 없으면 없음', () => {
  let { html } = draw('homeCard', { today: '2026-12-16', ui: { me: 'p99' }, pred: OPEN(4) });
  assert.ok(/<button class="ev-card tv-hpred" data-act="t-pred">/.test(html), html.slice(-400));
  assert.ok(/우승 예측/.test(html) && !/명 참여/.test(html));
  ({ html } = draw('homeCard', { today: '2026-12-16', ui: { me: 'p99' } }));
  assert.ok(!/t-pred/.test(html));
});
test('12/16 같은 조합 막기: 고른 조합이 이미 누가 낸 조합이면 안내 + 못 냄, 내 것은 괜찮음', () => {
  const b = Object.assign(OPEN(2), { taken: [{ 1: '1t2', 2: '2t1', 3: '3t3' }, { 1: '1t1', 2: '2t1', 3: '3t1' }] });
  let { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: b, pk: { 1: '1t2', 2: '2t1', 3: '3t3' } });
  assert.ok(/이미 다른 사람이 고른 조합이에요/.test(html));
  assert.ok(/data-act="t-v-psub"[^>]*disabled/.test(html));
  ({ html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: b, pk: { 1: '1t2', 2: '2t1', 3: '3t1' } }));
  assert.ok(!/이미 다른 사람이/.test(html) && !/data-act="t-v-psub"[^>]*disabled/.test(html), '한 팀만 달라도 됨');
  ({ html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: b, predMine: { 1: '1t1', 2: '2t1', 3: '3t1' }, pedit: true, pk: { 1: '1t1', 2: '2t1', 3: '3t1' } }));
  assert.ok(!/이미 다른 사람이/.test(html), '내가 낸 조합은 막지 않음');
});

test('12/16 김형준 "예측한 명수 안 보이게": 예측 화면 팀 버튼에 고른 인원(N명) 없음', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(5), pk: {} });
  assert.ok(/data-act="t-v-pk"/.test(html));
  const btns = (html.match(/<button type="button" class="tv-pk"[\s\S]*?<\/button>/g) || []).join('');
  assert.ok(btns && !/\d+명/.test(btns), '팀 버튼에 숫자+명 없음');
});

test('12/16 연말 테마: 예측 화면 카드 맨 위에 깃발 줄(장식만), 팀 버튼·제출 버튼은 그대로', () => {
  const { html } = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(2), pk: {} });
  assert.ok(/<section class="card tv-pred"><span class="ye-flags" aria-hidden="true"><\/span><div class="tv-h">/.test(html), html.slice(0, 200));
  assert.ok(/data-act="t-v-pk"/.test(html) && /data-act="t-v-psub"/.test(html));
});

test('12/16 16:41 김형준 "우승 예측 페이지 가운데 정렬 + 테마에 맞게 캐릭터·디자인": 머리는 금빛 밤 + 고민 돼지, 팀 버튼은 2칸 꽉 찬 격자(가운데), 예측 내기는 아래 붙음', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  const rule = sel => (css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&') + ' \\{[^}]*\\}', 'g')) || []).join(' ');
  assert.ok(/background: var\(--ye-sky\)/.test(rule('.tv-pred > .tv-h')) && /text-align: center/.test(rule('.tv-pred > .tv-h')), '머리: 금빛 밤, 가운데: ' + rule('.tv-pred > .tv-h'));
  assert.ok(/var\(--ye-think\)/.test(rule('.tv-pred > .tv-h::after')), '고민 돼지');
  assert.ok(/display: grid/.test(rule('.tv-pg-l')) && /repeat\(2, minmax\(0, 1fr\)\)/.test(rule('.tv-pg-l')), '팀 버튼 2칸 격자: ' + rule('.tv-pg-l'));
  assert.ok(/justify-content: center/.test(rule('.tv-pred .tv-pk')) && /text-align: center/.test(rule('.tv-pred .tv-pk')), '버튼 글자 가운데');
  assert.ok(/justify-self: center/.test(rule('.tv-pred .tv-pg-h')), '조 이름 가운데');
  assert.ok(/position: sticky/.test(rule('.tv-pred .tv-pbtns')), '예측 내기 버튼은 아래 붙음');
});

test('12/16 마감 = 대회 날 17:30: 로그인 안 한 화면에도 "첫 경기"가 아니라 그 시각', () => {
  const { html } = draw('pred', { live: {}, ui: { me: null }, pred: OPEN(0), noMember: true });
  assert.ok(/로그인하면 예측할 수 있어요/.test(html), '로그인 안 한 화면');
  assert.ok(/12\/18\(금\) 17:30까지/.test(html) && !/첫 경기/.test(html), String(html.match(/로그인하면[^<]*/)));
});

test('12/17 김형준 "아직 본 사람 없음" → 웃는 돼지·환호 돼지도 씀: 다음 경기(기다림) = 웃는 돼지, 지금 경기 중 = 라켓 환호 돼지, 참가 안 한 사람 카드 = 웃는 돼지', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  const q = require('fs').readFileSync(require('path').join(__dirname, 'tourney.css'), 'utf8');
  assert.ok(/--ye-smile: url\(data:image\/webp;base64,/.test(q) && /--ye-cheer: url\(data:image\/webp;base64,/.test(q), '그림 두 장');
  assert.ok(/\.tv-next::after \{[^}]*var\(--ye-smile\)/.test(css), '기다릴 땐 웃는 돼지');
  assert.ok(/\.tv-next\.now::after \{[^}]*var\(--ye-cheer\)/.test(css), '경기 중엔 환호 돼지');
  assert.ok(/\.tv-guest::after \{[^}]*var\(--ye-smile\)/.test(css), '참가 안 한 사람');
  assert.ok(/\.tv-next \{[^}]*padding-right: 7\dpx/.test(css), '글자가 돼지 밑으로 안 들어가게 오른쪽 여백');
});

test('12/17 계단식 상위 5팀(poTeams): 시상대는 마지막 칸(l4) 끝나면 확정, 6위는 시상대에 없음', () => {
  const s = mkSetup(); s.groups[2].format = 'ladder'; s.groups[2].poTeams = 5; s.groups[2].handicap = 3;
  ['3t4', '3t5', '3t6'].forEach(id => s.teams.push({ id, group: '3', e: [], name: id }));
  s.matches = s.matches.filter(m => m.group !== '3');
  const ids = ['3t1', '3t2', '3t3', '3t4', '3t5', '3t6'], live = {}; let n = 0;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const id = 'x' + (n++); s.matches.push({ id, group: '3', stage: 'league', no: n, a: ids[i], b: ids[j], start_a: 0, start_b: 0, target: 25 }); live[id] = { status: 'done', score_a: 25, score_b: 10 + j }; }
  for (let k = 1; k <= 4; k++) { const po = TT.buildPlayoff(s, live, '3'); assert.strictEqual(po.length, 1, 'l' + k); s.matches.push(...po); live[po[0].id] = { status: 'done', score_a: 25, score_b: 12 }; }
  const pd = V.podium(s, live, '3');
  assert.strictEqual(pd.state, 'po_done'); assert.deepStrictEqual(pd.top, ['3t1', '3t2', '3t3', '3t4', '3t5'], '위 순위 팀이 다 이기면 리그 순서, 6위 없음');
});

// ---- 12/17 대회 리뷰 화면 ----
function fullDone() {
  const p = poDone(), s = p.s, live = JSON.parse(JSON.stringify(p.live));   // 테스트끼리 점수를 바꿔도 안 섞이게 복사
  const T0 = Date.parse('2026-12-18T08:30:00Z');
  const sc = { '2-1': [21, 15], '2-2': [21, 19], '2-3': [12, 21], '2-4': [21, 20], '2-5': [21, 9], '2-6': [21, 18], '3-1': [21, 5], '3-2': [21, 17], '3-3': [16, 21] };
  Object.keys(sc).forEach((id, i) => { live[id] = { status: 'done', court: null, played_court: id[0] === '2' ? 2 : 3, score_a: sc[id][0], score_b: sc[id][1], version: sc[id][0] + sc[id][1] + 2,
    started_at: new Date(T0 + i * 15 * 60000).toISOString(), finished_at: new Date(T0 + (i * 15 + 12 + i) * 60000).toISOString() }; });
  return { s, live };
}
test('12/17 김형준 "대회 리뷰는 경기 다 끝나면 바로": 끝나기 전엔 리뷰 탭·배너 없음, 다 끝나면(플레이오프 포함) 탭줄에 "리뷰" + 홈 맨 위 배너', () => {
  let { html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(!/data-v="review"/.test(html) && !/tv-rvban/.test(html), '진행 중엔 없음');
  const { s, live } = poSetup();   // 1시드 리그만 끝, 플레이오프 전 + 다른 조 안 함
  ({ html } = draw('home', { setup: s, live, ui: { me: 'p01' } }));
  assert.ok(!/data-v="review"/.test(html), '플레이오프 남으면 없음');
  // 모든 리그는 끝났지만 1시드 플레이오프는 아직 안 만든 때(경기 목록엔 플레이오프가 없음) → 아직 아님
  const f0 = fullDone(), s0 = mkSetup(), l0 = Object.assign({}, LEAGUE1);
  Object.keys(f0.live).filter(k => /^[23]-/.test(k)).forEach(k => { l0[k] = f0.live[k]; });
  ({ html } = draw('home', { setup: s0, live: l0, ui: { me: 'p01' } }));
  assert.ok(!/data-v="review"/.test(html), '플레이오프 만들기 전이면 없음');
  const f = fullDone();
  ({ html } = draw('home', { setup: f.s, live: f.live, ui: { me: 'p01' } }));
  assert.ok(/<button role="tab" data-act="t-go" data-v="review" aria-selected="false">리뷰<\/button>/.test(html), '리뷰 탭');
  assert.ok(/<button class="card tv-rvban" data-act="t-go" data-v="review">/.test(html), '홈 맨 위 배너');
  assert.ok(html.indexOf('tv-rvban') < html.indexOf('tv-me'), '배너가 내 팀 카드보다 위');
});
test('12/17 리뷰 화면: 머리(금빛 밤·트로피 돼지·숫자) → 헤드라인(12/18) → 조별 시상대(금·은·동) → 명장면(12/18, 예전 오늘의 상) → 숫자 → 결과 글 복사', () => {
  const f = fullDone();
  const { html } = draw('review', { setup: f.s, live: f.live, ui: { me: 'p01' } });
  assert.ok(/<section class="card tv-rv-hero">/.test(html) && /대회 리뷰/.test(html), '머리');
  assert.ok(/<b class="num">\d+<\/b>경기/.test(html) && /<b class="num">[\d,]+<\/b>점/.test(html), '경기 수·점수 합');
  const order = ['tv-rv-hero', 'tv-rv-heads', 'tv-rv-pods', 'tv-rv-scenes', 'tv-rv-nums', 'data-act="t-v-rvcopy"'].map(k => html.indexOf(k));
  assert.ok(order.every(x => x >= 0) && order.every((x, i) => !i || x > order[i - 1]), '순서: ' + order);
  assert.strictEqual((html.match(/class="tv-rv-pod"/g) || []).length, 3, '조 3개 시상대');
  assert.ok(/class="tv-rk r1"/.test(html) && /class="tv-rk r2"/.test(html) && /class="tv-rk r3"/.test(html), '금·은·동');
  assert.ok(!/tv-rv-me/.test(html), '내 대회는 12/22부터 내 뚱뚱배 탭에만');
  assert.ok(/대승/.test(html) && /(한 점 차 혈투|점 차 접전)/.test(html) && /분 마라톤/.test(html), '명장면');
});
test('12/17 리뷰: 다 안 끝났는데 view=review면 홈으로, 참가 안 한 사람은 "내 대회" 없이', () => {
  let { html } = draw('review', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(!/tv-rv-hero/.test(html) && /tv-me/.test(html), '홈으로');
  const f = fullDone();
  ({ html } = draw('review', { setup: f.s, live: f.live, ui: { me: 'p99' } }));
  assert.ok(/tv-rv-hero/.test(html) && !/tv-rv-me/.test(html));
});
test('12/17 앱 홈 상자: 다 끝나면 예측 상자 대신 "뚱뚱배 리뷰" 상자(트로피 돼지) → 리뷰 화면', () => {
  const f = fullDone();
  const { html } = draw('homeCard', { setup: f.s, live: f.live, today: '2026-12-18', ui: { me: 'p01' }, pred: { closed: true, n: 0, counts: {}, list: [] } });
  assert.ok(/<\/button>(<div class="(card )?tv-late[\s\S]*?<\/div>)?<button class="ev-card tv-hpred tv-hrev" data-act="t-review">/.test(html) && /뚱뚱배 리뷰/.test(html), html.slice(0, 160));
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_view.css'), 'utf8');
  assert.ok(/\.tv-hrev::before \{[^}]*var\(--ye-trophy\)/.test(css), '트로피 돼지');
});
test('12/17 결과 글(밴드 붙여넣기): 대회 이름 · 조마다 🥇🥈🥉 팀(전적·득실) · 상 · 숫자', () => {
  const f = fullDone();
  const txt = need('reviewText')(f.s, f.live, PM, '아듀 2026 뚱뚱배');
  assert.ok(/^🏆 아듀 2026 뚱뚱배 결과/.test(txt), txt.slice(0, 40));
  assert.ok(/\[랍스터\]\n🥇 김하나·이두리/.test(txt), '1시드 우승 = 결승 승자 1t1: ' + txt.slice(0, 200));
  assert.ok(/🥈 /.test(txt) && /🥉 /.test(txt) && /\[소갈비\]/.test(txt) && /\[닭갈비\]/.test(txt));
  assert.ok(/경기 · [\d,]+점/.test(txt), '숫자 줄');
});

// ---- 12/17 15:15 김형준 "대진 전체로 나와 있는 거 보기 힘들어, 내가 몇 번째고 몇 경기 뒤에 하겠구나 한눈에" ----
test('12/17 대진 탭: 내 조면 맨 위 "내 경기"(코트·몇 경기 뒤·약 몇 시), 리그 표·전체 경기 순서는 접어 둠(눌러서 펼침)', () => {
  const { html } = draw('bracket', { live: {}, ui: { me: 'p01' } });
  assert.ok(!/tv-bmine/.test(html), '12/18 외부 검토: 대진의 내 경기는 뺌(홈 남은 내 경기와 같음)');
  assert.ok(/<details class="tv-fold tv-mxd"><summary>리그 표 보기/.test(html), '리그 표 접힘');
  assert.ok(/<details class="tv-fold tv-ordd"><summary>전체 경기 순서 <span class="num">\d+<\/span>경기/.test(html), '전체 순서 접힘');
  assert.ok(html.indexOf('tv-gnext') < html.indexOf('tv-mxd'), '이 조 다음 경기가 위');
});
test('12/17 내 정보 탭 "내 뚱뚱배 경기" 카드(TApp.myCard): 다음 경기 + 남은 경기 한 줄씩(번째·코트·몇 경기 뒤·약 몇 시), 참가자 아니면 없음', () => {
  const c = fakeCtx({ today: '2026-12-18', ui: { me: 'p01' } }); TA.init(c);
  TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = {}; TA.st.view = 'home';
  const html = TA.myCard();
  assert.ok(/^<section class="card tv-mycard"/.test(html), html.slice(0, 120));
  assert.ok(/다음 경기/.test(html) && /<button class="btn tv-mycard-go" data-act="t-open">/.test(html));
  const rows = html.match(/<li class="tv-mq/g) || []; assert.strictEqual(rows.length, 3, '1t1 남은 경기 3개');
  assert.ok(/번째/.test(html) && /코트/.test(html) && !/쯤|예상/.test(html), '12/18 시각 없음');
  const c2 = fakeCtx({ today: '2026-12-18', ui: { me: 'p99' } }); TA.init(c2); TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = {};
  assert.strictEqual(TA.myCard(), '', '참가자 아니면 없음');
  const app = require('fs').readFileSync(require('path').join(__dirname, 'app.js'), 'utf8');
  // 12/17 22:34 김형준 "내 정보 => 다승왕 탭에" → 하단 내 정보 탭을 빼면서 이 카드는 뚱뚱배 대회 홈으로(내 정보엔 없음)
  assert.ok(!/TApp\.myCard\(\)/.test(app.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/)[0]), '내 정보엔 없음');
  const c3 = fakeCtx({ today: '2026-12-18', ui: { me: 'p01' } }); TA.init(c3); TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = {}; TA.st.view = 'home';
  assert.ok(/<section class="card tv-mycard"/.test(TA.page()) && !/tv-mycard-go/.test(TA.page()), '대회 홈에 (뚱뚱배 열기 버튼 없이)');
});
test('12/17 앱 홈 바로 가기 상자: 참가자면 "내 다음 경기 · N코트 · M경기 뒤"', () => {
  const { html } = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p01' } });
  // 12/18 08:48 김형준 "다음 경기 제거, 경기 시작 전이니 몇 번째 경기로, 몇 시쯤도 빼"
  assert.ok(/<span class="tv-hgo-me"><b class="num">1<\/b>코트 · <b class="num">\d+<\/b>번째 경기 · <span class="tv-nw">vs /.test(html), html.slice(0, 400));
  assert.ok(!/내 다음 경기|쯤|경기 뒤/.test(html), '대회 시작 전: 다음 경기·N경기 뒤·시각 없음');
  const p07 = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p07' } }).html;
  const k = +((p07.match(/<b class="num">(\d+)<\/b>번째 경기/) || [])[1]);
  assert.ok(k >= 2, 'p07 첫 경기는 그 코트 2번째 이후여야 의미 있음: ' + p07.slice(0, 300));
  const mid = draw('homeCard', { today: '2026-12-18', live: { '1-1': Object.assign(P(1, 21, 15), { status: 'done', finished_at: Date.now() }) }, ui: { me: 'p01' } }).html;
  assert.ok(/tv-hgo-me"><b class="num">1<\/b>코트 · (곧 내 차례|<b class="num">\d+<\/b>경기 뒤) · <span class="tv-nw">/.test(mid) && !/쯤/.test(mid), '대회 시작 뒤엔 N경기 뒤(시각 없음) ' + mid.slice(0, 400));
  assert.ok(/<span class="tv-hgo-l">12\/18\(금\) 17:30/.test(html), '일시·장소 줄은 그대로');
  assert.ok(/tv-hgo-a/.test(draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p99' } }).html), '참가자 아니면 원래 안내');
});

// ---- 12/17 16:47 두 팀에 든 사람(운영: 한 사람이 1시드·3시드 두 팀) — '내 팀'이 첫 팀만 잡던 것 ----
function twoTeams() { const s = mkSetup(); const e = s.entrants.find(x => x.player_id === 'p15'); e.player_id = 'p01'; return s; }   // p01 = 1t1 + 3t1
test('12/17 두 팀: 내 정보 카드에 두 팀 경기를 시각 순으로 합치고 조 표시, 같은 시각이면 겹침 경고', () => {
  const c = fakeCtx({ today: '2026-12-18', ui: { me: 'p01' } }); TA.init(c);
  TA.st.list = [TOUR(twoTeams())]; TA.st.tid = 't1'; TA.st.live = {}; TA.st.view = 'home';
  const html = TA.myCard();
  assert.strictEqual((html.match(/<li class="tv-mq/g) || []).length, 5, '1t1 3경기 + 3t1 2경기');
  assert.ok(/랍스터/.test(html) && /닭갈비/.test(html), '어느 조 경기인지');
  assert.ok(/tv-mq-clash/.test(html), '1코트·3코트 첫 경기가 둘 다 17:30 → 겹침 경고');
  const one = fakeCtx({ today: '2026-12-18', ui: { me: 'p01' } }); TA.init(one); TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = {};
  assert.ok(!/tv-mq-clash/.test(TA.myCard()), '한 팀이면 경고 없음');
});
test('12/17 두 팀: 대회 홈에 내 팀 카드 둘, 내 경기 목록도 두 팀 다', () => {
  const { html } = draw('home', { live: {}, ui: { me: 'p01' }, setup: twoTeams() });
  assert.strictEqual((html.match(/<section class="card tv-me"/g) || []).length, 2, '내 팀 카드 2');
  const my = (html.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0];   // 12/17 22:34 남은 경기는 '내 뚱뚱배 경기' 카드
  assert.strictEqual((my.match(/<li class="tv-mq/g) || []).length, 5, my.slice(0, 200));
});
test('12/17 두 팀: 대진 탭 두 번째 팀 조에서도 내 경기·내 팀 표시, 예측 화면 내 팀 표시 둘', () => {
  let { html } = draw('bracket', { live: {}, ui: { me: 'p01' }, setup: twoTeams(), g: '3' });
  assert.ok(!/tv-bmine/.test(html), '12/18 대진엔 내 경기 없음');
  assert.ok(/<li class="me">/.test(html), '3시드 팀 목록에 내 팀');
  ({ html } = draw('pred', { live: {}, ui: { me: 'p01' }, setup: twoTeams(), pred: OPEN(), pedit: true }));
  const card = (html.match(/tv-pred[\s\S]*?<\/section>/) || [''])[0];
  assert.strictEqual((card.match(/tv-mytag/g) || []).length, 2, '내 팀 표시 2');
});
test('12/17 두 팀: 앱 홈 상자는 두 팀 중 더 먼저 할 경기', () => {
  const live = { '3-1': P(3, 3, 2) }; live['3-1'].started_at = Date.now();   // 두 번째 팀(3t1)이 뛰는 중
  const { html } = draw('homeCard', { today: '2026-12-18', live, ui: { me: 'p01' }, setup: twoTeams() });
  assert.ok(/tv-hgo-me">지금 <b class="num">3<\/b>코트에서 경기 중 · <span class="tv-nw">/.test(html), html.slice(0, 400));
});

test('12/17 16:59 김형준 "대회 정보는 필요 없어": 뚱뚱배 홈에 대회 정보 카드 없음', () => {
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p01' } });
  assert.ok(!/tv-info/.test(html) && !/대회 정보/.test(html));
});

test('12/17 20:10 김형준 "대진 탭 더 간단하게"(참가자가 아니어도): 조마다 "다음 경기" 몇 개(코트·몇 경기 뒤·약 몇 시)를 위에, 리그 표·전체 순서는 누구에게나 접어 둠', () => {
  const { html } = draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '1' });
  assert.ok(!/tv-bmine/.test(html), '참가자 아님 → 내 경기 칸 없음');
  assert.ok(/<section class="card tv-gnext"/.test(html), '이 조 다음 경기');
  const nx = (html.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/지금/.test(nx) && /경기 뒤|다음/.test(nx) && !/쯤/.test(nx), nx.slice(0, 300));
  assert.ok(/<details class="tv-fold tv-mxd"><summary>/.test(html), '리그 표 접힘(open 없음)');
  assert.ok(/<details class="tv-fold tv-ordd"><summary>/.test(html), '전체 순서 접힘(open 없음)');
  assert.ok(html.indexOf('tv-gnext') < html.indexOf('tv-grp'), '다음 경기가 팀 목록보다 위');
  const mine = draw('bracket', { live: LIVE_MID, ui: { me: 'p01' }, g: '1' }).html;
  assert.ok(mine.indexOf('tv-bmine') < mine.indexOf('tv-gnext'), '참가자는 내 경기 → 이 조 다음 경기');
  assert.ok(!/곧 내 차례/.test((mine.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0]) && !/곧 내 차례/.test(nx), '이 조 다음 경기엔 "곧 내 차례" 대신 "곧 시작"');
  const pre = draw('bracket', { live: {}, ui: { me: 'p99' }, g: '1' }).html;
  assert.ok(/<b class="num">1<\/b>번째/.test(pre) && !/곧 내 차례/.test(pre), '시작 전 첫 경기: 1번째(12/18)');

});

// ---- 12/17 22:22 김형준 "그냥 늦음을 도우미와 각 개인이 누를 수 있게 하고 도착하면 x표로 제거" ----
function lateCtx(today, away) {
  const c = fakeCtx({ today, ui: { me: 'p01' } }); TA.init(c);
  TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = {}; TA.st.away = away || {}; TA.st.view = 'home';
  return c;
}
test('12/17 늦음(본인): 대회 날 내 정보 카드에 "늦어요", 누른 뒤엔 "× 도착했어요", 전날엔 없음', () => {
  const realNow = Date.now; Date.now = () => Date.parse('2026-12-18T17:00:00+09:00');
  try {
  lateCtx('2026-12-18');
  let html = TA.myCard();
  assert.ok(/data-act="t-late" data-v="late">🕖 늦어요</.test(html), html.slice(-500));
  lateCtx('2026-12-18', { p01: { status: 'late', until: null } });
  html = TA.myCard();
  assert.ok(/<b>늦음<\/b>으로 표시했어요/.test(html) && /data-act="t-late" data-v="here">× 도착했어요</.test(html) && !/data-v="late"/.test(html));
  lateCtx('2026-12-18', { p01: { status: 'out', until: null } });   // 12/18 '못 옴'은 없앰 — 예전 값이 있어도 늦음처럼
  html = TA.myCard();
  assert.ok(!/못 옴/.test(html) && /data-act="t-late" data-v="here">× 도착했어요</.test(html));
  lateCtx('2026-12-17');
  assert.ok(!/data-act="t-late"/.test(TA.myCard()), '전날엔 없음(서버가 당일만 받음)');
  const home = draw('home', { today: '2026-12-18', live: {}, ui: { me: 'p01' }, setup: (() => { const x = mkSetup(); x.entrants.find(e => e.player_id === 'p15').player_id = 'p01'; return x; })() }).html;
  assert.strictEqual((home.match(/data-act="t-late"/g) || []).length, 1, '대회 홈에도(두 팀이어도 한 번)');
  } finally { Date.now = realNow; }
});
test('12/17 늦음(본인): 누르면 setAvailability(대회 날, 나, late) → 다시 읽기, ×는 here', async () => {
  const c = lateCtx('2026-12-18'), calls = [];
  c.remote = () => ({ setAvailability: (...a) => { calls.push(['set', ...a]); return Promise.resolve(null); }, availability: d => { calls.push(['availability', d]); return Promise.resolve([{ player_id: 'p01', status: 'late', until: null }]); }, tLive: () => Promise.resolve([]) });
  let toast = ''; c.toast = m => { toast = m; };
  TA.onAct('t-late', { getAttribute: k => (k === 'data-v' ? 'late' : null) }, {});
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(calls[0], ['set', '2026-12-18', 'p01', 'late', null]);
  assert.ok(calls.some(x => x[0] === 'availability' && x[1] === '2026-12-18'), '다시 읽기');
  assert.strictEqual(TA.st.away.p01.status, 'late'); assert.ok(/늦음/.test(toast), toast);
  TA.onAct('t-late', { getAttribute: k => (k === 'data-v' ? 'here' : null) }, {});
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r));
  assert.deepStrictEqual(calls.filter(x => x[0] === 'set')[1], ['set', '2026-12-18', 'p01', 'here', null]);
});

// ---- 12/17 22:21 김형준 "내 예측 각 몇 등인지(빔프처럼 상자로 작게 1등처럼 3개), 내 예측 경기가 어디서 진행 중인지" ----
test('12/17 예측 상자: 낸 사람은 조마다 작은 상자(조 얼굴 · 이름(성 빼고) · 지금 순위), 그 팀이 뛰는 중이면 "N코트 경기 중"', () => {
  const pick = { 1: '1t1', 2: '2t1', 3: '3t1' }, setup = mkSetup();
  const { html } = draw('home', { live: LIVE_MID, ui: { me: 'p99' }, pred: OPEN(3), predMine: pick });
  const box = html.match(/<button class="card tv-pbox[\s\S]*?<\/button>/)[0];
  const bx = box.match(/<span class="tv-pbx[ "][\s\S]*?<\/span><\/span>/g) || [];
  assert.strictEqual(bx.length, 3, box);
  const rk = Tourney.predRanks(setup, LIVE_MID, [{ p: 'me', picks: pick }])[0].ranks;
  ['1', '2', '3'].forEach((g, i) => assert.ok(rk[g] ? new RegExp('>' + rk[g] + '위<').test(bx[i]) : /경기 전/.test(bx[i]), g + ': ' + bx[i]));
  ['1', '2', '3'].forEach((g, i) => {
    const m = setup.matches.find(x => (x.a === pick[g] || x.b === pick[g]) && LIVE_MID[x.id] && LIVE_MID[x.id].status === 'playing');
    assert.strictEqual(new RegExp((m ? LIVE_MID[m.id].court : 'X') + '코트 경기 중').test(bx[i]), !!m, g + ' 경기 중 표시: ' + bx[i]);
  });
  const nm = bx[0].match(/<b class="tv-pbx-n">([^<]*)<\/b>/);
  assert.ok(nm && !/[가-힣]{3}/.test(nm[1]) && /·/.test(nm[1]), '이름은 성 빼고: ' + bx[0]);
  const none = draw('home', { live: LIVE_MID, ui: { me: 'p99' }, pred: OPEN(3) }).html;
  assert.ok(!/tv-pbx/.test(none), '안 냈으면 상자 없음');
  const closed = draw('pred', { live: LIVE_MID, ui: { me: 'p99' }, pred: { closed: true, n: 2, counts: {}, list: [] }, predMine: pick }).html;
  assert.ok(/<div class="tv-pr"[^>]*>[\s\S]*?코트 경기 중<\/span><\/div>/.test(closed), '마감 뒤 예측 화면 줄에도 경기 중 코트');
});

test('12/17 겹침 표시 고침: 한 팀이 지금 경기 중이면 그 팀 다음 경기는 겹침 아님(순서대로 함), 두 팀이면 다른 팀 경기가 곧이면 겹침', () => {
  const c = fakeCtx({ today: '2026-12-18', ui: { me: 'p01' } }); TA.init(c);
  TA.st.list = [TOUR(mkSetup())]; TA.st.tid = 't1'; TA.st.live = { '1-1': P(1, 3, 2) }; TA.st.live['1-1'].started_at = Date.now(); TA.st.view = 'home';
  assert.ok(!/tv-mq-clash|겹칠 수/.test(TA.myCard()), '한 팀: 겹침 없음');
  const two = mkSetup(); two.entrants.find(e => e.player_id === 'p15').player_id = 'p01';   // p01 = 1t1 + 3t1
  TA.st.list = [TOUR(two)];
  assert.ok(/tv-mq-clash/.test(TA.myCard()), '두 팀: 1t1 경기 중 + 3t1 첫 경기 곧 → 겹침');
});

test('12/18 08:15 김형준 "2코트 반복 제거, 이 조 다음 경기 옆에 붙여": 코트 하나인 조는 제목 옆에 N코트, 줄에는 코트 없음. 두 코트 조는 줄마다 코트', () => {
  const one = draw('bracket', { live: {}, ui: { me: 'p99' }, g: '1' }).html;
  const nx = (one.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/<h2>이 조 다음 경기 <span class="tv-gn-ct"><b class="num">1<\/b>코트<\/span><\/h2>/.test(nx), nx.slice(0, 300));
  assert.ok(!/<b class="num">1<\/b>코트(?!<\/span><\/h2>)/.test(nx.replace(/<h2>[\s\S]*?<\/h2>/, '')) && /<b class="num">1<\/b>번째/.test(nx) && /<b class="num">2<\/b>번째/.test(nx), '줄엔 코트 없이 시작 전엔 몇 번째(12/18)');
  const mid1 = (draw('bracket', { live: { '1-1': D(21, 17) }, ui: { me: 'p99' }, g: '1' }).html.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/<b>다음<\/b>/.test(mid1) && /<b class="num">1<\/b>경기 뒤/.test(mid1), '시작 뒤엔 다음 · N경기 뒤 ' + mid1.slice(0, 300));
  const s2 = mkSetup(); s2.groups.find(g => g.id === '2').courts = [2, 3]; s2.matches.filter(m => m.group === '2').forEach((m, i) => { m.court = i % 2 ? 3 : 2; });
  const two = draw('bracket', { live: {}, ui: { me: 'p99' }, g: '2', setup: s2 }).html;
  const nx2 = (two.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/tv-gn-ct/.test(nx2) && /<span class="tv-mq-b"><b><b class="num">[23]<\/b>코트<\/b>/.test(nx2), '두 코트 조는 줄마다 코트: ' + nx2.slice(0, 400));
});

// ---- 12/18 09:38 김형준 "늦음은 17:40 전에는 이용자도 쉽게" + 외부 검토(예상 시각 전부 빼기, 홈은 내 다음 경기 → 내 팀 → 예측, 다음 경기 중복 빼기) ----
test('12/18 늦어요: 17:40 전엔 대회 홈 맨 위·앱 홈 상자 밑에 "늦어요", 17:40 뒤엔 안 보임(늦음으로 표시된 사람의 × 도착했어요는 계속)', () => {
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse('2026-12-18T17:30:00+09:00');
    let home = draw('home', { today: '2026-12-18', live: {}, ui: { me: 'p01' } }).html;
    assert.ok(/data-act="t-late" data-v="late"/.test(home) && home.indexOf('data-v="late"') < home.indexOf('class="card tv-me"'), '17:40 전: 대회 홈 맨 위');
    let app = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p01' } }).html;
    assert.ok(/data-act="t-late" data-v="late"/.test(app) && app.indexOf('data-v="late"') > app.indexOf('tv-hgo'), '17:40 전: 앱 홈 상자 밑');
    assert.ok(!/data-act="t-late"/.test(draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p99' } }).html), '참가자 아니면 없음');
    Date.now = () => Date.parse('2026-12-18T17:45:00+09:00');
    home = draw('home', { today: '2026-12-18', live: {}, ui: { me: 'p01' } }).html;
    app = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p01' } }).html;
    assert.ok(!/data-act="t-late"/.test(home) && !/data-act="t-late"/.test(app), '17:40 뒤: 늦어요 없음');
    home = draw('home', { today: '2026-12-18', live: {}, ui: { me: 'p01' }, away: { p01: { status: 'late' } } }).html;
    assert.ok(/data-act="t-late" data-v="here">× 도착했어요</.test(home), '늦음으로 표시돼 있으면 17:40 뒤에도 × 도착했어요');
  } finally { Date.now = realNow; }
});
test('12/18 예상 시각 전부 없음: 대회 홈·대진·내 경기 카드·조 다음 경기에 "쯤"·"약 N분"·"예상" 없음', () => {
  const views = [draw('home', { live: {}, ui: { me: 'p01' } }).html, draw('home', { live: LIVE_MID, ui: { me: 'p03' } }).html,
    draw('bracket', { live: {}, ui: { me: 'p01' } }).html, draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '1' }).html];
  views.forEach((h, i) => assert.ok(!/쯤|약 <span class="num">|약 \d+분|예상/.test(h), i + ': ' + (h.match(/.{0,80}(쯤|약 |예상).{0,40}/) || [''])[0]));
  const pre = (draw('home', { live: {}, ui: { me: 'p01' } }).html.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0];   // 12/18 대진 내 경기 뺌 → 홈 남은 내 경기로
  const at = [...pre.matchAll(/<span class="tv-mq-at">([\s\S]*?)<\/span>/g)].map(x => x[1].replace(/<[^>]+>/g, ''));
  assert.ok(at.length >= 2 && at.every(x => /^\d+번째$/.test(x)) && at[0] === '1번째', '시작 전 왼쪽 칸은 그 코트 몇 번째 ' + JSON.stringify(at));
  const mid = draw('home', { live: LIVE_MID, ui: { me: 'p03' } }).html;
  const at2 = [...mid.matchAll(/<section class="card tv-mycard"[\s\S]*?<\/section>/g)].map(x => x[0])[0] || '';
  assert.ok(/<span class="tv-mq-at"><b class="num">\d+<\/b>경기 뒤<\/span>/.test(at2) && !/번째<\/span>/.test(at2.replace(/<small>[\s\S]*?<\/small>/g, '')), '시작 뒤엔 몇 경기 뒤 ' + at2.slice(0, 400));
});
test('12/18 대회 홈 순서: 내 팀(다음 경기 먼저) → 예측 → 실시간 → 남은 내 경기(다음 경기 큰 글씨 중복 없음)', () => {
  const html = draw('home', { live: LIVE_MID, ui: { me: 'p03' }, pred: OPEN(3) }).html;
  const i = k => html.indexOf(k);
  assert.ok(i('class="card tv-me"') < i('tv-pbox') && i('tv-pbox') < i('class="card tv-courts"') && i('class="card tv-courts"') < i('class="card tv-mycard"'), [i('class="card tv-me"'), i('tv-pbox'), i('class="card tv-courts"'), i('class="card tv-mycard"')].join(','));   // 실시간은 내 경기 위(12/2 김형준)
  const me = (html.match(/<section class="card tv-me"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(me.indexOf('class="tv-next') > 0 && me.indexOf('class="tv-next') < me.indexOf('class="tv-stats"'), '내 팀 카드 안에서 다음 경기가 전적보다 위');
  const my = (html.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/tv-mycard-top/.test(my) && /남은 내 경기/.test(my), '홈에선 다음 경기 큰 글씨 중복 없음 ' + my.slice(0, 200));
});

// ---- 12/18 09:54 김형준 "1시드 팀 바꾼 거 — 예측은 고른 팀 그대로 두고, 그 팀 예측하던 사람에게 바꾸고 싶으면 바꾸라고" ----
test('12/18 팀 구성이 바뀐 팀을 고른 사람: 예측 칸·홈 상자·앱 홈 상자에 "팀 구성이 바뀌었어요", 안 고른 사람·마감 뒤엔 없음', () => {
  V.TEAM_CHANGED.t1 = ['1t1', '1t4'];
  try {
    const picked = { 1: '1t1', 2: '2t1', 3: '3t1' };
    let html = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: picked }).html;
    const note = (html.match(/<p class="tv-pchg">[\s\S]*?<\/p>/) || [''])[0];
    assert.ok(/팀 구성이 바뀌었어요/.test(note) && note.includes(V.teamName(mkSetup(), '1t1', PM).split('·')[0]) && /바꾸기/.test(note), '고른 팀 이름 + 바꾸기 안내 ' + note);
    html = draw('home', { live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: picked }).html;
    assert.ok(/<span class="tv-pbox-l">🔄 고른 팀 구성이 바뀌었어요/.test(html), '대회 홈 예측 상자');
    html = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: picked }).html;
    assert.ok(/<span class="tv-hpred-l">🔄 고른 팀 구성이 바뀌었어요/.test(html), '앱 홈 예측 상자');
    html = draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: { 1: '1t2', 2: '2t1', 3: '3t1' } }).html;
    assert.ok(!/tv-pchg|구성이 바뀌었어요/.test(html), '다른 팀 고른 사람은 없음');
    html = draw('pred', { live: {}, ui: { me: 'p99' }, pred: { closed: true, n: 1, counts: {}, list: [] }, predMine: picked }).html;
    html += draw('home', { live: {}, ui: { me: 'p99' }, pred: { closed: true, n: 1, counts: {}, list: [] }, predMine: picked }).html;
    assert.ok(!/구성이 바뀌었어요/.test(html), '마감 뒤엔 없음(예측 칸·홈 상자)');
  } finally { delete V.TEAM_CHANGED.t1; }
  assert.ok(!/구성이 바뀌었어요/.test(draw('pred', { live: {}, ui: { me: 'p99' }, pred: OPEN(3), predMine: { 1: '1t1', 2: '2t1', 3: '3t1' } }).html), '바뀐 팀 목록에 없는 대회면 없음');
});

// ---- 12/18 10:10 김형준 "청백전 리뷰처럼 '랍스터 압도, 경기를 지배했다' — 사람들이 궁금해하고 흥미진진한 아이템으로" ----
// 4팀 리그를 결과표로 만듦: res[i][j] = [i팀 점수, j팀 점수] (i<j)
function story4(res) {
  const { s } = poSetup2('league', 4), live = {};
  s.matches.forEach(m => { const i = +m.a.slice(1), j = +m.b.slice(1), r = i < j ? res[i][j] : res[j][i].slice().reverse(); live[m.id] = { status: 'done', score_a: r[0], score_b: r[1] }; });
  return { s, live };
}
test('12/18 리뷰 헤드라인(groupStory): 전승 → "전승 우승", 진 적 있어도 득점 60%↑ → "압도", 1·2위 승수 같으면 "끝까지 몰랐다", 그 밖엔 "정상"', () => {
  const W = [21, 10], L = [10, 21];
  let x = story4({ 0: { 1: W, 2: W, 3: W }, 1: { 2: W, 3: W }, 2: { 3: W } });
  let st = V.groupStory(x.s, x.live, 'g');
  assert.strictEqual(st.kind, 'perfect'); assert.strictEqual(st.champ, 't0');
  assert.ok(/전승 우승/.test(st.head) && /3승 0패/.test(st.lead), JSON.stringify(st));
  // t0: t1·t2를 21:5로 이기고 t3에 19:21 → 2승 1패, 득점 61:31(66%). t1도 2승 1패지만 t0에 짐
  x = story4({ 0: { 1: [21, 5], 2: [21, 5], 3: [19, 21] }, 1: { 2: W, 3: W }, 2: { 3: W } });
  st = V.groupStory(x.s, x.live, 'g');
  assert.strictEqual(st.kind, 'dominant', JSON.stringify(st)); assert.ok(/압도/.test(st.head) && /66%/.test(st.lead), st.lead);
  // t0·t1 2승 1패(서로 한 번씩 이기고 짐 없음 — t0>t1, t1>t2, t2>t0), 점수는 다 21:19
  const C = [21, 19], c = [19, 21];
  x = story4({ 0: { 1: C, 2: c, 3: C }, 1: { 2: C, 3: C }, 2: { 3: c } });
  st = V.groupStory(x.s, x.live, 'g');
  assert.strictEqual(st.kind, 'close', JSON.stringify(st)); assert.ok(/끝까지 몰랐다/.test(st.head) && /같은 2승/.test(st.lead), st.lead);
  // t0 3승이지만 2위와 1승 차, 득점 비율 낮음 → 정상
  x = story4({ 0: { 1: [21, 19], 2: [21, 19], 3: [19, 21] }, 1: { 2: [21, 19], 3: [21, 19] }, 2: { 3: [21, 19] } });
  st = V.groupStory(x.s, x.live, 'g');
  assert.ok(['normal', 'close'].includes(st.kind) && st.head, JSON.stringify(st));
  // 아직 안 끝났으면 없음
  delete x.live[x.s.matches[0].id];
  assert.strictEqual(V.groupStory(x.s, x.live, 'g'), null);
});
test('12/18 리뷰 헤드라인: 계단식에서 리그 1위가 아닌 팀이 우승하면 "대반전", 1위가 지키면 반전 아님', () => {
  const kinds = [true, false].map(aw => { const { s, live } = poSetup2('ladder', 5); runPo(s, live, () => aw); return V.groupStory(s, live, 'g'); });
  assert.ok(kinds.every(Boolean), JSON.stringify(kinds));
  const up = kinds.filter(k => k.kind === 'upset');
  assert.strictEqual(up.length, 1, '한쪽만 반전: ' + kinds.map(k => k.kind + ':' + k.champ).join(','));
  assert.ok(/대반전/.test(up[0].head) && /리그 \d위/.test(up[0].lead), up[0].lead);
});
test('12/18 리뷰 헤드라인: 우승 예측 몇 명이 맞혔나(0명이면 "아무도 예상 못 한 우승"), 화면엔 조마다 헤드라인 카드(조 얼굴·돼지)', () => {
  const x = story4({ 0: { 1: [21, 10], 2: [21, 10], 3: [21, 10] }, 1: { 2: [21, 10], 3: [21, 10] }, 2: { 3: [21, 10] } });
  let st = V.groupStory(x.s, x.live, 'g', { n: 7, counts: { g: { t0: 3, t1: 4 } } });
  assert.ok(/우승 예측 <b class="num">3<\/b>명/.test(st.chip), st.chip);
  st = V.groupStory(x.s, x.live, 'g', { n: 7, counts: { g: { t1: 7 } } });
  assert.ok(/아무도 예상 못 한 우승/.test(st.chip), st.chip);
  const f = fullDone();
  const html = draw('review', { setup: f.s, live: f.live, ui: { me: 'p01' } }).html;
  const sec = (html.match(/<section class="tv-rv-heads">[\s\S]*?<\/section>/) || [''])[0];
  assert.strictEqual((sec.match(/<article class="tv-rv-story/g) || []).length, 3, '조 3개: ' + sec.slice(0, 300));
  assert.ok(/<i class="face face-/.test(sec) && /class="tv-rv-story [a-z]+ pig-[a-z]+"/.test(sec), '조 얼굴 + 돼지 그림 클래스');
  assert.ok(html.indexOf('tv-rv-heads') < html.indexOf('tv-rv-pods') && html.indexOf('tv-rv-hero') < html.indexOf('tv-rv-heads'), '대회 리뷰 머리 바로 아래');
});
test('12/18 리뷰 명장면: 접전·대승·골든 포인트(20:20 뒤 21:20)·연승을 한 줄 제목 카드로, 오늘의 상 칸 대신', () => {
  const f = fullDone();
  const html = draw('review', { setup: f.s, live: f.live, ui: { me: 'p01' } }).html;
  const sec = (html.match(/<section class="card tv-rv-scenes">[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/<h2>명장면<\/h2>/.test(sec), sec.slice(0, 200));
  assert.ok(/한 점 차|점 차 접전/.test(sec) && /대승/.test(sec), sec.replace(/<[^>]+>/g, ' ').slice(0, 400));
  const gold = Object.values(f.live).filter(L => L.status === 'done' && Math.max(L.score_a, L.score_b) === 21 && Math.min(L.score_a, L.score_b) === 20).length;
  assert.ok(gold > 0 && new RegExp('골든 포인트 <b class="num">' + gold + '</b>번').test(sec), '골든 포인트 수 ' + gold);
  assert.ok(!/<h2>오늘의 상<\/h2>/.test(html), '오늘의 상 칸은 명장면으로 바뀜');
});

// ---- 12/18 10:41 김형준 "코트는 작게, 중요한 정보인 상대 누군지와 상대 현재 순위를 크게, 작은 글자 몇 번째는 지워(왼쪽에 있으니)" ----
test('12/18 내 경기 줄: 굵은 줄 = vs 상대(+ 상대 지금 순위), 작은 줄 = 코트만(N번째 없음). 조 경기 전엔 순위 없음', () => {
  let html = draw('home', { live: {}, ui: { me: 'p01' } }).html;   // 12/18 대진 내 경기 뺌 → 홈 남은 내 경기
  let row = ((html.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0].match(/<li class="tv-mq [^"]*"[^>]*>[\s\S]*?<\/li>/) || [''])[0];
  assert.ok(/<span class="tv-mq-b"><b>vs [\s\S]*?<\/b><small><b class="num">\d<\/b>코트<\/small><\/span>/.test(row), row);
  assert.ok(!/번째<\/small>/.test(row) && !/tv-mq-rk/.test(row), '경기 전: 순위 칩 없음 · 작은 줄에 번째 없음');
  html = draw('home', { live: LIVE_MID, ui: { me: 'p03' } }).html;   // 1-1 끝남 → 1시드 순위 있음
  const mine = (html.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0];
  row = (mine.match(/<li class="tv-mq (?!playing)[^"]*"[^>]*>[\s\S]*?<\/li>/) || [''])[0];
  assert.ok(/<b>vs [\s\S]*?<span class="tv-mq-rk num">\d위<\/span><\/b>/.test(row), '상대 지금 순위 ' + row);
  const gnx = (draw('bracket', { live: LIVE_MID, ui: { me: 'p99' }, g: '1' }).html.match(/<section class="card tv-gnext"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(!/ · \d+번째<\/small>/.test(gnx), '이 조 다음 경기도 작은 줄에 번째 없음');
});

// ---- 12/18 11:17 외부 검토 2건 중 오늘 할 것(지우기만): 같은 정보는 한 곳에만 ----
test('12/18 중복 정리: 홈 맨 아래 조 순위·남은 경기 머리 숫자·끝난 경기 조/번째 없음, 대진 "내 경기" 없음, 순위 "지금 N코트 경기 중" 없음, 시드별 예측 "N명 참여" 없음', () => {
  const home = draw('home', { live: LIVE_MID, ui: { me: 'p03' }, pred: OPEN(3) }).html;
  assert.ok(!/class="card tv-mini"/.test(home), '홈 맨 아래 조 순위 없음(내 순위는 내 팀 카드에)');
  const my = (home.match(/<section class="card tv-mycard"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(my && !/경기 끝<\/span>/.test(my), '남은 내 경기 머리 숫자 없음 ' + my.slice(0, 200));
  const f = fullDone();
  const h2 = draw('home', { setup: f.s, live: Object.assign({}, f.live), ui: { me: 'p11' } }).html;   // 2t2: 끝난 경기 있음
  const done = (h2.match(/<section class="card tv-my"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(done && !/번호 = 몇 번째/.test(done) && !/tv-mm-meta/.test(done), '끝난 내 경기: 조·번째 없음 ' + done.slice(0, 300));
  const br = draw('bracket', { live: LIVE_MID, ui: { me: 'p01' } }).html;
  assert.ok(!/tv-bmine/.test(br) && /tv-gnext/.test(br), '대진엔 내 경기 없음(홈에 있음), 이 조 다음 경기는 그대로');
  const stn = draw('standings', { live: LIVE_MID, ui: { me: 'p01' } }).html;
  assert.ok(!/코트 경기 중/.test(stn), '순위엔 지금 경기 중 줄 없음');
  const pr = draw('pred', { live: {}, ui: { me: 'p99' }, pred: Object.assign(OPEN(3), { counts: { 1: { '1t1': 2 } } }) }).html;
  const pc = (pr.match(/<section class="card tv-pcnt"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(pc && /<b class="num">\d+<\/b>명 참여/.test(pc), '12/18 11:31 김형준 "N명 참여는 넣어": 시드별 예측에도');
});

// ---- 12/18 08:35 김형준 "상대 간단히 형준·진호 / 내 팀 랍스터 문구 필요없, 색 줄이고 형광펜 없어도 됨, 한 경기 15분 예상 지우고" ----
test('12/18 내 팀 카드: "내 팀 · 조" 글자 없음, 한 경기 평균 문구 없음, 시작 전이면 17:30부터 셈', () => {
  const realNow = Date.now; Date.now = () => Date.parse('2026-12-18T08:35:00+09:00');
  try {
    const { html } = draw('home', { today: '2026-12-18', live: {}, ui: { me: 'p07' } });   // 1t4: 첫 경기가 뒤쪽
    const card = (html.match(/<section class="card tv-me"[\s\S]*?<\/section>/) || [''])[0];
    assert.ok(card && !/내 팀 · /.test(card) && !/한 경기 평균/.test(card), card.slice(0, 400));
    const tx = card.replace(/<[^>]+>/g, '');
    assert.ok(/\d코트 · \d+번째 경기/.test(tx) && !/쯤/.test(tx), '12/18 시작 전엔 몇 번째 경기(시각 없음): ' + tx.slice(0, 300));
  } finally { Date.now = realNow; }
});
test('12/18 앱 홈 상자: 내 다음 경기 뒤에 상대 이름(성 빼고) "vs 하나·두리"', () => {
  const { html } = draw('homeCard', { today: '2026-12-18', live: {}, ui: { me: 'p03' } });
  const me = (html.match(/<span class="tv-hgo-me">[\s\S]*?<\/span><\/span>/) || [''])[0];
  assert.ok(/ · <span class="tv-nw">vs [가-힣]{1,3}·[가-힣]{1,3} /.test(me) && !/vs [가-힣]{3}·/.test(me), me);   // 이름이 줄 중간에서 안 끊기게
});

// ---- 12/18 08:35 김형준 "내 팀을 몇 명이 예측했나, 다승왕처럼 예측 순위 전체, 시드별" ----
const BOARD = () => ({ closed: true, n: 3, counts: { 1: { '1t1': 2, '1t2': 1 }, 2: { '2t1': 3 }, 3: { '3t1': 1, '3t2': 2 } },
  list: [{ p: 'p01', picks: { 1: '1t1', 2: '2t1', 3: '3t2' } }, { p: 'p03', picks: { 1: '1t2', 2: '2t1', 3: '3t1' } }, { p: 'p99', picks: { 1: '1t1', 2: '2t1', 3: '3t2' } }] });
test('12/18 예측 화면: 시드별로 팀마다 몇 명이 골랐는지(많은 순, 내 선택 표시), 마감 전에도', () => {
  const open = draw('pred', { live: {}, ui: { me: 'p99' }, pred: Object.assign(OPEN(3), { counts: BOARD().counts }), predMine: { 1: '1t1', 2: '2t1', 3: '3t2' } }).html;
  const sec = (open.match(/<section class="card tv-pcnt"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(sec, '시드별 칸');
  assert.ok(/<b class="num">2<\/b>명/.test(sec) && /<b class="num">3<\/b>명/.test(sec), sec.slice(0, 400));
  const g3 = sec.split('class="tv-pcnt-g"')[3] || '';   // 3조: 3t1 1명 · 3t2 2명 → 3t2가 먼저
  assert.ok(g3 && g3.indexOf('<b class="num">2</b>명') >= 0 && g3.indexOf('<b class="num">2</b>명') < g3.indexOf('<b class="num">1</b>명'), '많은 순: ' + g3.slice(0, 300));
  assert.ok(/tv-pcnt-row mine/.test(sec), '내가 고른 팀 표시');
});
test('12/18 예측 화면(마감 뒤): 예측 순위 전체 — 지금 1위 맞힌 수 많은 순, 이름 · 고른 팀 순위, 내 줄 표시', () => {
  const { html } = draw('pred', { live: LIVE_MID, ui: { me: 'p99' }, pred: BOARD(), predMine: { 1: '1t1', 2: '2t1', 3: '3t2' } });
  const sec = (html.match(/<section class="card tv-plb"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(sec, '예측 순위 칸');
  const rows = sec.match(/<li class="tv-plb-row[\s\S]*?<\/li>/g) || [];
  assert.strictEqual(rows.length, 3);
  const want = Tourney.predRanks(mkSetup(), LIVE_MID, BOARD().list).map(x => x.p);
  assert.deepStrictEqual(rows.map(r => (r.match(/data-p="([^"]+)"/) || [])[1]), want, '순서는 predRanks');
  assert.ok(rows.some(r => /tv-plb-row mine/.test(r) && /data-p="p99"/.test(r)), '내 줄');
  const pre = draw('pred', { live: {}, ui: { me: 'p99' }, pred: Object.assign(BOARD(), { closed: false }), predMine: { 1: '1t1', 2: '2t1', 3: '3t2' } }).html;
  assert.ok(!/tv-plb/.test(pre), '마감 전엔 순위 없음(누가 뭘 골랐는지 비공개)');
});
test('12/18 내 팀 카드: 우리 팀을 우승으로 고른 사람 수', () => {
  const { html } = draw('home', { live: {}, ui: { me: 'p01' }, pred: Object.assign(OPEN(3), { counts: BOARD().counts }) });
  const card = (html.match(/<section class="card tv-me"[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/🏆 <b class="num">2<\/b>명이 우리 팀 우승을 예측했어요/.test(card), card.slice(0, 600));
  const none = draw('home', { live: {}, ui: { me: 'p05' }, pred: Object.assign(OPEN(3), { counts: BOARD().counts }) }).html;
  assert.ok(!/우승을 예측했어요/.test((none.match(/<section class="card tv-me"[\s\S]*?<\/section>/) || [''])[0]), '0명이면 없음');
});

chain.then(() => console.log(`\n${passed} passed`));

// ---- 12/18 13:12 김형준 "밴드 단톡에 보내게 대진표 사진": 두 코트 쓰는 조(소갈비 3·4)는 전체 순서 줄마다 몇 코트인지 ----
test('12/18 대진 전체 순서: 코트가 둘인 조는 대기 줄에 "N코트"(경기 court, 없으면 조 첫 코트), 한 코트 조는 그대로 "대기"', () => {
  const s = mkSetup(); s.groups[1].court = 3; s.groups[1].courts = [3, 4];   // 운영 모양(court + courts)
  s.matches.filter(m => m.group === '2').forEach((m, i) => { m.court = i % 2 ? 4 : 3; });
  delete s.matches.find(m => m.id === '2-6').court;   // court 없으면 조 첫 코트(3)
  const { html } = draw('bracket', { setup: s, live: { '2-2': P(4, 5, 3) }, g: '2' });
  const rows = [...html.matchAll(/<div class="tv-lrow (\w+)">[\s\S]*?<span class="tv-ls [^"]*">([\s\S]*?)<\/span><\/div>/g)].map(x => x[1] + ':' + x[2].replace(/<[^>]+>/g, ''));
  assert.deepStrictEqual(rows, ['wait:3코트 대기', 'playing:지금 4코트 5:3', 'wait:3코트 대기', 'wait:4코트 대기', 'wait:3코트 대기', 'wait:3코트 대기'], JSON.stringify(rows));
  const one = draw('bracket', { live: {}, g: '1' }).html;
  assert.ok(/<span class="tv-ls wait">대기<\/span>/.test(one) && !/코트 대기/.test(one), '한 코트 조는 그대로');
});

// ---- 12/22 18:26 김형준 "홈 화면에 뚱뚱배 리뷰 카드 → 전체 리뷰 및 내 뚱뚱배 탭 두 개" ----
test('12/22 홈 리뷰 카드: 대회가 지나 뚱뚱배 탭이 없어져도 남음(대회 상자·늦음 버튼은 없음), 덜 끝난 대회면 없음', () => {
  const f = fullDone();
  const after = draw('homeCard', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' } }).html;
  assert.ok(/^<button class="ev-card tv-hpred tv-hrev" data-act="t-review">/.test(after), after.slice(0, 200));
  assert.ok(/12\/18/.test(after) && /전체 리뷰/.test(after) && /내 뚱뚱배/.test(after), '언제 대회인지 + 탭 두 개 안내');
  assert.ok(!/tv-hgo|tv-late/.test(after));
  assert.strictEqual(draw('homeCard', { live: LIVE_MID, today: '2026-12-22', ui: { me: 'p01' } }).html, '');
});
test('12/22 리뷰 화면: 탭 두 개(전체 리뷰 | 내 뚱뚱배), 대회가 지나면 대진·순위 탭줄은 없고 대회 중엔 그대로', () => {
  const f = fullDone(), o = { setup: f.s, live: f.live, ui: { me: 'p01' } };
  const sw = h => (h.match(/<nav class="tabs tq-tabs tv-rvtabs"[\s\S]*?<\/nav>/) || [''])[0];
  const all = draw('review', Object.assign({ today: '2026-12-22' }, o)).html;
  assert.ok(/data-v="review" aria-selected="true">전체 리뷰<\/button><button role="tab" data-act="t-go" data-v="myreview" aria-selected="false">내 뚱뚱배</.test(sw(all)), sw(all));
  assert.ok(!/data-v="bracket"|data-v="standings"/.test(all), '지난 대회엔 두 탭만');
  const me = draw('myreview', Object.assign({ today: '2026-12-22' }, o)).html;
  assert.ok(/data-v="myreview" aria-selected="true"/.test(sw(me)) && !/tv-rv-hero|tv-rv-pods/.test(me) && /tv-rv-me/.test(me));
  const during = draw('myreview', Object.assign({ today: '2026-12-18' }, o)).html;
  assert.ok(/data-v="bracket"/.test(during) && /data-v="review" aria-selected="true">리뷰</.test(during) && sw(during), '대회 중엔 큰 탭줄의 리뷰가 켜진 채 + 두 탭');
  assert.ok(!/tv-rvtabs/.test(draw('myreview', { live: LIVE_MID, ui: { me: 'p01' } }).html), '덜 끝났으면 못 들어감');
});
test('12/22 내 뚱뚱배: 순위·전적 + 내 경기 전부(내 점수가 앞, 승패) + 내 우승 예측 조별 적중(최종 우승 기준)', () => {
  const f = fullDone();
  const html = draw('myreview', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' }, predMine: { '1': '1t1', '2': '2t3', '3': '3t1' } }).html;
  assert.ok(/<section class="card tv-rv-me"[^>]*>[\s\S]*?<b class="num">1위<\/b>/.test(html), '플레이오프 결승 이김 = 1위');
  const mine = f.s.matches.filter(m => m.a === '1t1' || m.b === '1t1');
  const rows = html.match(/<li class="tv-rv-gm (win|lose)">[\s\S]*?<\/li>/g) || [];
  assert.strictEqual(rows.length, mine.length, '내 경기 전부');
  const wins = mine.filter(m => { const L = f.live[m.id]; return (L.score_a > L.score_b) === (m.a === '1t1'); }).length;
  assert.strictEqual(rows.filter(r => /tv-rv-gm win/.test(r)).length, wins);
  rows.forEach(r => { const x = r.match(/<b class="num">(\d+):(\d+)<\/b>/); assert.strictEqual(+x[1] > +x[2], /gm win/.test(r), '내 점수가 앞: ' + r); });
  assert.ok(/결승/.test(rows[rows.length - 1]), '순서: 리그 → 플레이오프');
  // 내 팀이 오른쪽(b)인 경기가 섞인 팀으로도: 내 점수가 앞
  const h7 = draw('myreview', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p07' } }).html, r7 = h7.match(/<li class="tv-rv-gm (win|lose)">[\s\S]*?<\/li>/g) || [];
  const m7 = f.s.matches.filter(m => m.a === '1t4' || m.b === '1t4'); assert.ok(m7.some(m => m.b === '1t4') && r7.length === m7.length);
  const w7 = m7.filter(m => { const L = f.live[m.id]; return (L.score_a > L.score_b) === (m.a === '1t4'); }).length;
  assert.strictEqual(r7.filter(r => /gm win/.test(r)).length, w7, '승 수 ' + w7);
  const pr = (html.match(/<section class="card tv-rv-mypred">[\s\S]*?<\/section>/) || [''])[0];
  const champ = g => need('podium')(f.s, f.live, g).top[0], hit = [['1', '1t1'], ['2', '2t3'], ['3', '3t1']].filter(x => champ(x[0]) === x[1]).length;
  assert.ok(hit > 0 && hit < 3 && new RegExp('3개 조 중 <b class="num">' + hit + '</b>개 적중').test(pr), pr);
  assert.strictEqual((pr.match(/class="tv-rv-hit"/g) || []).length, hit);
});
test('12/22 내 뚱뚱배: 두 팀으로 나간 사람은 팀마다, 안 나간 사람은 안내(예측은 냈으면 보임)', () => {
  const f = fullDone();
  f.s.entrants.filter(e => e.player_id === 'p15')[0].player_id = 'p01';
  let html = draw('myreview', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' } }).html;
  assert.strictEqual((html.match(/<section class="card tv-rv-me"/g) || []).length, 2);
  html = draw('myreview', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p99' }, pred: { closed: true, n: 1, counts: {}, list: [{ p: 'p99', picks: { '1': '1t1', '2': '2t1', '3': '3t1' } }] } }).html;
  assert.ok(!/tv-rv-me"/.test(html) && /이번 대회에는 안 나갔어요/.test(html) && /tv-rv-mypred/.test(html), '마감 뒤 공개된 예측 목록에서도 찾음');
});
test('12/22 예측왕: 리그 순위가 아니라 최종 우승(플레이오프 포함)을 맞힌 사람 — 헤드라인 칩과 같은 기준', () => {
  const f = fullDone(), champ = need('podium')(f.s, f.live, '1').top[0];
  // 결승을 뒤집어 리그 1위가 아닌 팀이 우승하게
  const L = f.live[f.s.matches.filter(m => m.stage === 'final')[0].id], t = L.score_a; L.score_a = L.score_b; L.score_b = t;
  const champ2 = need('podium')(f.s, f.live, '1').top[0]; assert.notStrictEqual(champ2, champ);
  const list = [{ p: 'p01', picks: { '1': champ, '2': 'x', '3': 'x' } }, { p: 'p03', picks: { '1': champ2, '2': 'x', '3': 'x' } }];
  const html = draw('review', { setup: f.s, live: f.live, ui: { me: 'p01' }, pred: { closed: true, n: 2, counts: { '1': { [champ]: 1, [champ2]: 1 } }, list } }).html;
  const king = (html.match(/예측왕 ([^<]*)</) || [])[1];
  assert.strictEqual(king.trim(), PM.p03.name, king);
});
test('12/22 최종 순위(placeOf): 6강 준결승 진 두 팀은 둘 다 3위', () => {
  const s = { groups: [{ id: 'q', name: '소갈비', format: 'q6', target: 21 }], entrants: [], teams: [1, 2, 3, 4, 5, 6].map(i => ({ id: 'q' + i, group: 'q', e: [], name: '팀' + i })), matches: [] }, live = {};
  let no = 0; const put = (id, stage, a, b) => { s.matches.push({ id, group: 'q', stage, no: ++no, a, b, start_a: 0, start_b: 0, target: 21 }); live[id] = D(21, 10 + no % 5); };
  for (let i = 1; i <= 6; i++) for (let j = i + 1; j <= 6; j++) put('m' + i + j, 'league', 'q' + i, 'q' + j);
  put('a', 'qf1', 'q4', 'q5'); put('b', 'qf2', 'q3', 'q6'); put('c', 'sf1', 'q1', 'q4'); put('d', 'sf2', 'q2', 'q3'); put('e', 'final', 'q1', 'q2');
  const pd = need('podium')(s, live, 'q'); assert.strictEqual(pd.state, 'po_done', JSON.stringify(pd));
  assert.deepStrictEqual(pd.top.map(id => need('placeOf')(s, live, id)), [1, 2, 3, 3]);
});
// ---- 12/23 실제 12/18 대회: 랍스터 2경기가 결과 없이 남아(하나는 0:0 진행 중) 리뷰가 한 번도 안 열렸음 ----
test('12/23 안 치른 경기가 남은 대회: 당일엔 그대로 기다리고, 날짜가 지나면 치른 경기만으로 마감', () => {
  const f = fullDone(), g3 = f.s.groups.filter(g => g.format !== 'special' && !f.s.matches.some(m => m.group === g.id && m.stage && m.stage !== 'league'))[0].id;
  const lg = f.s.matches.filter(m => m.group === g3), a = lg[lg.length - 1], b = lg[lg.length - 2];
  delete f.live[a.id]; Object.assign(f.live[b.id], { status: 'playing', score_a: 0, score_b: 0, finished_at: null });
  const o = { setup: f.s, live: f.live, ui: { me: 'p01' } }, total = f.s.matches.length;
  assert.ok(!/tv-hrev/.test(draw('homeCard', Object.assign({ today: '2026-12-18' }, o)).html), '당일엔 아직');
  assert.ok(/tv-hrev/.test(draw('homeCard', Object.assign({ today: '2026-12-22' }, o)).html), '지난 뒤엔 리뷰 카드');
  const html = draw('review', Object.assign({ today: '2026-12-22' }, o)).html;
  assert.ok(new RegExp('안 치른 경기[\\s\\S]{0,60}2경기').test(html), '뺀 경기 수를 밝힘');
  assert.ok(html.indexOf((total - 2) + '') > 0);
  assert.strictEqual(f.s.matches.length, total, '원래 대진은 안 건드림');
  assert.ok(!/안 치른 경기/.test(draw('review', { setup: fullDone().s, live: fullDone().live, today: '2026-12-22', ui: { me: 'p01' } }).html));
});
test('12/23 rvSetup: 절반보다 적게 치렀으면 마감 안 함, 딱 절반이면 마감', () => {
  const ms = [1, 2, 3, 4].map(i => ({ id: 'm' + i, group: 'g' })), t = { date: '2026-12-18', setup: { groups: [], teams: [], matches: ms } }, d = n => Object.fromEntries(ms.slice(0, n).map(m => [m.id, { status: 'done' }]));
  const f = need('rvSetup');
  assert.strictEqual(f(t, d(1), '2026-12-22'), t.setup);
  assert.deepStrictEqual(f(t, d(2), '2026-12-22').matches.map(m => m.id), ['m1', 'm2']);
});
test('12/23 날짜가 지나도 절반도 못 치렀거나 플레이오프 결승이 없으면 리뷰를 안 엶', () => {
  assert.strictEqual(draw('homeCard', { live: LIVE_MID, today: '2026-12-22', ui: { me: 'p01' } }).html, '');
  const f = fullDone(); f.s.matches.filter(m => m.stage === 'final').forEach(m => { delete f.live[m.id]; });
  assert.strictEqual(draw('homeCard', { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' } }).html, '');
});
test('12/23 리뷰 화면: 임의로 채운 경기는 골든 포인트에서 빠지고, 몇 경기를 뺐는지 밝힘', () => {
  const f = fullDone(), lg = f.s.matches.filter(m => m.stage !== 'final');
  const x = lg[0], tg = x.target || 21, L = f.live[x.id];
  const gold = h => +((h.match(/골든 포인트 <b class="num">(\d+)</) || [])[1] || 0), o = { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' } };
  const w = L.score_a > L.score_b; L.score_a = w ? tg : tg - 1; L.score_b = w ? tg - 1 : tg; L.version = tg * 2 + 1;
  const n1 = gold(draw('review', o).html); assert.ok(n1 >= 1);
  L.version = 5;   // 누른 횟수보다 점수가 큼
  const h = draw('review', o).html;
  assert.strictEqual(gold(h), n1 - 1);
  assert.ok(/점수를 간단히 넣은 경기[\s\S]{0,40}1경기/.test(h) && /승패만 세고 점수는 뺐어요/.test(h));
});
test('12/23 10:03 김형준 "이상한 경기들은 그냥 리뷰에 넣지 말고": 내 경기 목록에 승패는 두고 점수는 안 보임 + 이유 한 줄', () => {
  const f = fullDone(), o = { setup: f.s, live: f.live, today: '2026-12-22', ui: { me: 'p01' } };
  const rows = h => h.match(/<li class="tv-rv-gm (win|lose)">[\s\S]*?<\/li>/g) || [];
  const before = draw('myreview', o).html; assert.ok(!/간단히 넣은 경기/.test(before));
  const m = f.s.matches.filter(x => (x.a === '1t1' || x.b === '1t1') && x.stage === 'league')[0], L = f.live[m.id]; L.version = 5;
  const h = draw('myreview', o).html, sc = m.a === '1t1' ? L.score_a + ':' + L.score_b : L.score_b + ':' + L.score_a;
  assert.strictEqual(rows(h).length, rows(before).length, '경기는 그대로');
  assert.strictEqual(rows(h).filter(r => /<b class="muted">–<\/b>/.test(r)).length, 1);
  assert.strictEqual(rows(h).filter(r => r.includes('>' + sc + '<')).length, rows(before).filter(r => r.includes('>' + sc + '<')).length - 1);
  assert.ok(/막바지에 점수를 간단히 넣은 경기라 점수를 안 적었어요/.test(h));
});
