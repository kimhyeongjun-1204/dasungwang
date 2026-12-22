// 뚱뚱배 화면 틀(tourney_app.js) + app.js 연결 + build.js 묶기 테스트 (node tapp.test.js)
const assert = require('assert');
const fs = require('fs');
const path = require('path');

let passed = 0;
const pending = [];
let chain = Promise.resolve();   // TApp 상태를 같이 쓰니 하나씩 차례로
function test(name, fn) {
  pending.push(chain = chain.then(fn).then(
    () => { passed++; console.log('  ok  ' + name); },
    e => { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }));
}
global.window = global.window || {};
global.window.scrollTo = () => { };
global.document = global.document || { visibilityState: 'visible' };
global.location = global.location || { hash: '' };
global.window.Tourney = require('./tourney.js');
let TA = null;
try { TA = require('./tourney_app.js'); } catch (e) { }
function need() { if (!TA) throw new Error('tourney_app.js 없음'); return TA; }

// 가짜 ctx: app.js가 넘겨주는 것과 같은 모양
function fakeCtx(o) {
  o = o || {};
  const calls = [], toasts = [];
  const remote = {
    tournaments: () => Promise.resolve(o.list || []),
    tLive: tid => { calls.push(['tLive', tid]); return Promise.resolve(o.live || []); },
    availability: d => { calls.push(['availability', d]); return Promise.resolve(o.avail || []); },
    watchTourney: tid => { calls.push(['watch', tid]); return { live: () => true, stop() { calls.push(['stop', tid]); } }; },
    tPredBoard: tid => { calls.push(['tPredBoard', tid]); return o.boardFail ? Promise.reject({ code: 'network' }) : Promise.resolve(o.board === undefined ? { closed: false, n: 0, counts: {}, list: null } : o.board); },
    tPredMine: (tok, tid) => { calls.push(['tPredMine', tok, tid]); return Promise.resolve(o.mine || null); },
    tPredSubmit: (tok, tid, picks) => { calls.push(['tPredSubmit', tok, tid, picks]); return o.predFail ? Promise.reject({ code: o.predFail }) : Promise.resolve('2026-12-16T01:00:00Z'); },
    tAction: (tok, tid, mid, act, opt) => { calls.push(['tAction', tok, tid, mid, act, Object.assign({}, opt)]); return o.fail ? Promise.reject({ code: o.fail }) : Promise.resolve(o.row === undefined ? { match_id: mid, status: 'playing', court: 1, score_a: 1, score_b: 0, version: 3 } : o.row); },
  };
  const ui = Object.assign({ tab: 'ddb', admin: false, op: false, me: 'p1' }, o.ui || {});
  return {
    calls, toasts, ui,
    remote: () => remote, token: () => o.token || null, member: () => (o.noMember ? { ok: false, token: null } : { ok: true, token: 'mtok' }),
    render() { calls.push(['render']); }, toast(m) { toasts.push(m); }, adminExpired() { calls.push(['expired']); },
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    md: d => { const p = d.split('-'); return (+p[1]) + '/' + (+p[2]); }, today: () => o.today || '2026-12-10',
    pm: () => ({}), ls: { get: k => (k === 'ddw-pred' && !o.predOff ? '1' : null), set() { } },   // 12/16 예측은 기본 숨김 — 테스트는 미리보기 켠 기기로
  };
}
const SETUP = { groups: [{ id: '1', name: '1시드', format: 'league' }], entrants: [{ id: 'e1', player_id: 'p1' }, { id: 'e2', player_id: 'p2' }, { id: 'e3', player_id: 'p3' }, { id: 'e4', player_id: 'p4' }],
  teams: [{ id: 'A', group: '1', e: ['e1', 'e2'] }, { id: 'B', group: '1', e: ['e3', 'e4'] }], matches: [{ id: '1-1', group: '1', stage: 'league', no: 1, a: 'A', b: 'B', start_a: 0, start_b: 0, target: 21 }] };
const TOUR = (id, date) => ({ id, name: '송년 ' + id, date, venue: '풍덕초', courts: [1, 2, 3], status: 'published', setup: SETUP, rev: 1 });
function reset(T) { T.st.list = null; T.st.tid = null; T.st.live = {}; T.st.res = {}; T.st.away = {}; T.st.view = null; T.st.ref = null; T.st.busy = {}; T.st.err = ''; T.st.failAt = 0; T.st.liveAt = {}; T.st.back = null; if (T.st.poll) clearInterval(T.st.poll); T.st.poll = null; T.st.watch = null; }

console.log('tourney_app.js');
test('pick: 오늘 이후 가장 가까운 대회, 없으면 가장 최근 대회', () => {
  const T = need();
  const list = [TOUR('a', '2026-06-12'), TOUR('b', '2026-12-18'), TOUR('c', '2027-06-01')];
  assert.strictEqual(T.pick(list, '2026-12-10').id, 'b');
  assert.strictEqual(T.pick(list, '2026-12-18').id, 'b', '대회 당일');
  assert.strictEqual(T.pick(list.slice(0, 2), '2026-12-19').id, 'b', '끝난 뒤엔 최근');
  assert.strictEqual(T.pick([], '2026-12-10'), null);
});
test('liveMap·awayMap: 줄 → 경기 id·선수 id 표, 시각은 ms', () => {
  const T = need();
  const m = T.liveMap([{ match_id: 'm1', status: 'done', court: null, played_court: 2, score_a: 21, score_b: 3, referee: 'p3', version: 9, started_at: '2026-12-18T10:00:00Z', finished_at: '2026-12-18T10:20:00Z' }]);
  assert.deepStrictEqual(m.m1, { status: 'done', court: null, played_court: 2, score_a: 21, score_b: 3, referee: 'p3', version: 9, started_at: Date.parse('2026-12-18T10:00:00Z'), finished_at: Date.parse('2026-12-18T10:20:00Z') });
  assert.deepStrictEqual(T.awayMap([{ player_id: 'p1', status: 'late', until: null }]), { p1: { status: 'late', until: null } });
});
test('load: 대회 고르고 그 대회 진행 상태·그날 자리 비움을 읽고 구독', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('t1', '2026-12-18')], live: [{ match_id: '1-1', status: 'playing', court: 2, score_a: 3, score_b: 1, version: 5 }], avail: [{ player_id: 'p2', status: 'away', until: null }] });
  T.init(c); await T.load();
  assert.strictEqual(T.cur().id, 't1');
  assert.strictEqual(T.st.live['1-1'].court, 2);
  assert.strictEqual(T.st.away.p2.status, 'away');
  assert.deepStrictEqual(c.calls.filter(x => x[0] !== 'render').map(x => x.join(':')), ['watch:t1', 'tLive:t1', 'availability:2026-12-18', 'tPredBoard:t1', 'tPredMine:mtok:t1'], '12/16 예측판·내 예측도');
  reset(T);
});
test('navOn: 대회가 오늘~30일 안이거나 어제면 하단 탭에 뚱뚱배', () => {
  const T = need(); reset(T); T.init(fakeCtx());
  T.st.list = [TOUR('t1', '2026-12-18')];
  assert.strictEqual(T.navOn('2026-12-01'), true);
  assert.strictEqual(T.navOn('2026-12-19'), true, '다음 날까지');
  assert.strictEqual(T.navOn('2026-12-20'), false);
  assert.strictEqual(T.navOn('2026-11-17'), false, '31일 전');
  T.st.list = []; assert.strictEqual(T.navOn('2026-12-01'), false);
});
test('action: 돼장·도우미는 관리 열쇠, 회원(심판)은 회원 토큰, point는 지금 version을 실어 보냄, 결과로 진행 상태 갱신', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ token: 'adm', ui: { admin: true } }); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1'; T.st.live = { '1-1': { status: 'playing', version: 2, score_a: 0, score_b: 0 } };
  await T.action('start', '1-1', { court: 1 });
  assert.deepStrictEqual(c.calls.find(x => x[0] === 'tAction').slice(1, 5), ['adm', 't1', '1-1', 'start']);
  c = fakeCtx({ token: 'old-op', ui: { op: false, admin: false } }); T.init(c);
  await T.action('claim', '1-1');
  assert.strictEqual(c.calls.find(x => x[0] === 'tAction')[1], 'mtok', '관리 열쇠가 남아 있어도 역할이 없으면 회원 토큰');
  c = fakeCtx({ token: null }); T.init(c); T.st.live['1-1'].version = 2;
  await T.action('point', '1-1', { side: 'a', delta: 1 });
  const call = c.calls.find(x => x[0] === 'tAction');
  assert.strictEqual(call[1], 'mtok', '회원 토큰');
  assert.deepStrictEqual(call[5], { side: 'a', delta: 1, version: 2 });
  assert.strictEqual(T.st.live['1-1'].version, 3, '서버가 준 줄로 바꿈');
  c = fakeCtx({ token: 'op', ui: { op: true }, row: null }); T.init(c);
  await T.action('cancel', '1-1');
  assert.ok(!('1-1' in T.st.live), 'cancel(null)이면 진행 상태에서 뺌');
  reset(T);
});
test('action 실패: 오류 문구, stale이면 다시 읽기, 관리 열쇠 만료면 관리 모드 끔, 같은 경기 두 번 동시 요청 막음', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ fail: 'stale' }); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1'; T.st.live = { '1-1': { status: 'playing', version: 2 } };
  await T.action('point', '1-1', { side: 'b', delta: 1 }).catch(() => { });
  assert.strictEqual(c.toasts[0], T.ERR.stale);
  assert.ok(c.calls.some(x => x[0] === 'tLive'), 'stale이면 최신 점수 다시 읽음');
  c = fakeCtx({ fail: 'unauthorized', token: 'op', ui: { op: true } }); T.init(c);
  await T.action('start', '1-1', { court: 1 }).catch(() => { });
  assert.ok(c.calls.some(x => x[0] === 'expired'));
  c = fakeCtx({}); T.init(c);
  const p1 = T.action('point', '1-1', { side: 'a', delta: 1 });
  await T.action('point', '1-1', { side: 'a', delta: 1 }).then(() => assert.fail('두 번째가 통과함'), e => assert.strictEqual(e.code, 'busy'));
  await p1;
  assert.strictEqual(c.calls.filter(x => x[0] === 'tAction').length, 1);
  reset(T);
});
test('화면: 탭은 누구나 홈·대진·순위·예측(12/18), 도우미는 경기 진행, 돼장은 관리까지. 등록 안 된 화면은 준비 중, 등록한 화면은 (ctx, st)로 부름', () => {
  const T = need(); reset(T);
  let c = fakeCtx(); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1';
  let html = T.page();
  assert.deepStrictEqual([...html.matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings', 'pred']);
  c = fakeCtx({ ui: { op: true } }); T.init(c);
  assert.deepStrictEqual([...T.page().matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings', 'pred', 'progress'], '도우미는 관리 X');
  c = fakeCtx({ ui: { admin: true } }); T.init(c);
  html = T.page();
  // 12/16 김형준 "관리탭은 없어도 됨": 돼장도 탭줄엔 관리 없음 — 다승왕 관리 화면의 '🏆 뚱뚱배 대회 관리'(t-admin)로 들어감
  assert.deepStrictEqual([...html.matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings', 'pred', 'progress']);
  T.st.view = 'admin';
  assert.ok(/admin 화면 준비 중/.test(T.page()), '탭줄엔 없어도 돼장은 관리 화면이 열림');
  c.ui.admin = false; assert.ok(!/admin 화면 준비 중/.test(T.page()), '돼장이 아니면 관리 화면 X'); c.ui.admin = true;
  T.st.view = 'standings';
  assert.ok(/standings 화면 준비 중/.test(T.page()));
  let got = null; T.view('standings', (cx, st) => { got = [cx, st]; return '<p>순위표</p>'; });
  assert.ok(/<p>순위표<\/p>/.test(T.page()));
  assert.strictEqual(got[0], c); assert.strictEqual(got[1], T.st);
  T.st.view = 'admin'; c.ui.admin = false;
  assert.ok(!/관리/.test(T.page().match(/<nav[\s\S]*<\/nav>/)[0]), '돼장이 아니면 관리 탭 X');
  reset(T);
});
test('동작 등록: t- 로 시작해야 하고, onAct가 등록된 함수를 (el, ev, ctx, st)로 부름. 모르는 동작은 false', () => {
  const T = need(); reset(T); const c = fakeCtx(); T.init(c);
  assert.throws(() => T.act('save', () => { }));
  let got = null; T.act('t-x-test', (el, ev, cx, st) => { got = [el, cx, st]; });
  const el = { getAttribute: () => null };
  assert.strictEqual(T.onAct('t-x-test', el, {}), true);
  assert.strictEqual(got[0], el); assert.strictEqual(got[1], c);
  assert.strictEqual(T.onAct('t-nope', el, {}), false);
  T.onAct('t-go', { getAttribute: () => 'bracket' }, {});
  assert.strictEqual(T.st.view, 'bracket');
  reset(T);
});
test('t-admin: 어디서 눌러도 뚱뚱배 탭의 관리 화면으로(공개된 대회가 없어도 돼장이 들어갈 길)', () => {
  const T = need(); reset(T); const c = fakeCtx({ ui: { tab: 'admin', admin: true } }); T.init(c);
  assert.strictEqual(T.onAct('t-admin', { getAttribute: () => null }, {}), true);
  assert.strictEqual(c.ui.tab, 'ddb'); assert.strictEqual(T.st.view, 'admin');
  reset(T);
});
test('app.js 관리 화면(돼장)에 뚱뚱배 대회 관리 버튼', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const va = app.slice(app.indexOf('function viewAdmin() {'), app.indexOf('function viewShift('));
  const i = va.indexOf("if (!ui.admin) return"), j = va.indexOf('data-act="t-admin"');
  assert.ok(j > i && i > 0, '돼장 확인 뒤에 버튼');
});
test('리뷰 반영: 대회 목록 읽기가 실패하면 30초 동안 다시 안 읽음(그리기마다 다시 읽는 고리 막기)', async () => {
  const T = need(); reset(T);
  const c = fakeCtx(); let n = 0;
  c.remote().tournaments = () => { n++; return Promise.reject({ code: 'network' }); };
  T.init(c);
  T.homeCard(); await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  T.homeCard(); T.page(); T.homeCard();
  assert.strictEqual(n, 1, '실패 뒤 바로 또 읽음: ' + n);
  T.st.failAt = Date.now() - 31000;
  T.page(); await new Promise(r => setTimeout(r, 0));
  assert.strictEqual(n, 2, '30초 지나면 다시');
  reset(T);
});
test('리뷰 반영: 다시 읽기가 늦게 도착해도 내가 방금 받은 더 새 줄(version 큼)을 옛 줄로 덮지 않음, 지워진 줄은 지움', async () => {
  const T = need(); reset(T);
  let release; const slow = new Promise(r => { release = r; });
  const c = fakeCtx({ row: { match_id: 'm1', status: 'playing', court: 1, score_a: 5, score_b: 3, version: 9 } });
  c.remote().tLive = () => slow.then(() => [{ match_id: 'm1', status: 'playing', court: 1, score_a: 4, score_b: 3, version: 8 }]);
  T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1'; T.st.live = { m1: { status: 'playing', version: 8, score_a: 4, score_b: 3 }, m2: { status: 'playing', version: 2 } };
  const p = T.refreshLive();                  // 다시 읽기 출발(옛 판)
  await T.action('point', 'm1', { side: 'a', delta: 1 });   // 그사이 내 +1이 version 9로 반영
  release(); await p;
  assert.strictEqual(T.st.live.m1.version, 9, '옛 판(8)으로 되돌아감');
  assert.strictEqual(T.st.live.m1.score_a, 5);
  assert.ok(!('m2' in T.st.live), '서버에 없는 줄(빼기)은 지움');
  // 다시 읽기 도중 내가 코트에 넣은 경기(서버 판엔 아직 없음)는 남김
  let rel2; const slow2 = new Promise(r => { rel2 = r; });
  c.remote().tLive = () => slow2.then(() => [{ match_id: 'm1', status: 'playing', court: 1, score_a: 6, score_b: 3, version: 12 }]);
  const p2 = T.refreshLive();
  T.st.busy = {}; await T.action('start', 'm9', { court: 2 });
  rel2(); await p2;
  assert.ok('m9' in T.st.live, '방금 넣은 경기가 사라짐');
  assert.strictEqual(T.st.live.m1.version, 12, '서버 판이 더 새것이면 서버 판');
  // 빼고 다시 넣어 version이 1부터 다시 시작한 경기: 내가 최근에 받은 줄이 아니면 서버 판(옛 큰 version을 붙들지 않음)
  T.st.liveAt = {}; T.st.live.m1 = { status: 'playing', version: 30, score_a: 9, score_b: 9 };
  c.remote().tLive = () => Promise.resolve([{ match_id: 'm1', status: 'playing', court: 1, score_a: 0, score_b: 0, version: 1 }]);
  await T.refreshLive();
  assert.strictEqual(T.st.live.m1.version, 1);
  reset(T);
});
test('리뷰 반영: 점수판을 열 때 지금 화면을 기억했다가 닫으면 거기로', () => {
  const T = need(); reset(T); const c = fakeCtx({ ui: { op: true } }); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1';
  T.st.view = 'bracket'; T.st.back = 'score';
  T.onAct('t-ref', { getAttribute: k => (k === 'data-m' ? '1-1' : null) }, {});
  assert.strictEqual(T.st.view, 'ref');
  T.onAct('t-ref-close', { getAttribute: () => null }, {});
  assert.strictEqual(T.st.view, 'bracket');
  reset(T);
});
test('12/1 김형준: 머리는 포스터 그림(연하게) + 대회 이름은 화면 읽기용, 날짜·장소 줄. 아래 돼지 그림은 대회 홈에만', () => {
  const T = need(); reset(T); const c = fakeCtx(); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1';
  T.st.view = 'home';
  let html = T.page();
  assert.ok(/<header class="tq-head art"/.test(html), '포스터 그림 머리');
  // 16:31 에셋 팩(RAT.zip): 대회 홈 배너(글자 없음) 가운데 빈 곳에 앱이 대회 이름을 실제 데이터로 씀
  assert.ok(/<div class="tq-art"><h1 class="tq-title">송년 t1<\/h1><\/div>/.test(html), '배너 위 대회 이름: ' + String(html.match(/tq-art[^]{0,120}/)));
  // 12/16 돼장 "연말 반짝반짝 + 공지(포스터) 느낌": 날짜·장소 줄 → 포스터처럼 칠판(일시·장소), 그림 위 깃발·반짝이(장식만)
  // 12/17 15:05 김형준 (뚱뚱배 홈 머리 스크린샷) "이거 밑에 일시는 필요없음": 칠판(일시·장소) 없이 배너 + 대회 이름만, 아래 여백 없음
  assert.ok(!/tq-board|일시와 장소/.test(html) && /<header class="tq-head art">[\s\S]*?<div class="tq-art"><h1 class="tq-title">송년 t1<\/h1><\/div><\/header>/.test(html), String(html.match(/<header[\s\S]*?<\/header>/)).slice(0, 300));
  assert.ok(/\.tq-head\.art \{[^}]*padding: 0;/.test(fs.readFileSync(path.join(__dirname, 'tourney.css'), 'utf8')), '머리 아래 여백 없음');
  // 14:43 김형준이 새 포스터 원본(960×1280)을 줌 → 머리 그림은 새 포스터 위쪽(제목·리본·깃발·전구가 그림 안에 있어 코드 깃발은 뺌), 반짝이만 위에
  assert.ok(!/ye-flags/.test(html.match(/<header[\s\S]*?<\/header>/)[0]) && /<header class="tq-head art"><span class="ye-sparks" aria-hidden="true">(<i><\/i>){6}<\/span>/.test(html), '반짝이만(화면 읽기엔 안 읽힘)');
  const qcss = fs.readFileSync(path.join(__dirname, 'tourney.css'), 'utf8');
  assert.ok(/\.tq-art \{[^}]*aspect-ratio: 1200 \/ 407[^}]*var\(--ye-banner\)/.test(qcss), '에셋 팩 배너(1800×900 안쪽 그림 1686×572 → 1200×407)');
  assert.ok(!/--ye-pig:/.test(qcss), '포스터에서 잘라낸 그림(글자 뚠뚠배 포함)은 안 씀');
  assert.ok(/class="tq-foot"/.test(html), '대회 홈 아래 돼지 그림');
  T.st.view = 'standings';
  assert.ok(!/class="tq-foot"/.test(T.page()), '순위·대진은 장식 없이');
  reset(T);
});
test('로그인 없이 여는 화면: #tv, #board/2 만', () => {
  const T = need();
  location.hash = '#tv'; assert.deepStrictEqual(T.standalone(), { kind: 'tv', court: null });
  location.hash = '#board/2'; assert.deepStrictEqual(T.standalone(), { kind: 'board', court: 2 });
  location.hash = '#admin'; assert.strictEqual(T.standalone(), null);
  location.hash = '';
});
test('isEntrant: 대회 참가자(회원)만 심판', () => {
  const T = need(); const t = TOUR('t1', '2026-12-18');
  assert.strictEqual(T.isEntrant(t, 'p3'), true);
  assert.strictEqual(T.isEntrant(t, 'p9'), false);
  assert.strictEqual(T.isEntrant(t, null), false);
});

console.log('app.js 연결 · build.js');
const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
const build = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
test('app.js: 뚱뚱배 탭(ddb)·하단 탭 자리·홈 카드·동작·입력·로그인 없는 화면을 TApp으로 넘김', () => {
  assert.ok(/ui\.tab === 'ddb' \? TApp\.page\(\)/.test(app), 'mainView에서 ddb → TApp.page()');
  assert.ok(/TApp\.navOn\(/.test(app) && /\['ddb', TApp\.LABEL, '🏆'\]/.test(app), '하단 탭: 대회 기간엔 기록 자리에 뚱뚱배');
  assert.ok(/TApp\.homeCard\(\)/.test(app), '홈 대회 카드');
  assert.ok(/act\.indexOf\('t-'\) === 0 && TApp\.onAct\(act, el, ev\)/.test(app), '클릭 동작 넘김');
  assert.ok(/TApp\.onInput\(ev\)/.test(app), '입력 넘김');
  assert.ok(/TApp\.standalone\(\)[\s\S]{0,120}TApp\.standalonePage\(\)/.test(app), '#tv·#board는 로그인 없이');
  assert.ok(/TApp\.init\(\{/.test(app), 'ctx 넘김');
  assert.ok(/'hashchange'/.test(app), '#tv로 바꾸면 다시 그림');
});
test('build.js: tourney.js·tourney_app.js·화면 파일 3개·css를 묶음', () => {
  for (const f of ['tourney.js', 'tourney_app.js', 'tourney_admin.js', 'tourney_view.js', 'tourney_live.js', 'tourney.css', 'tourney_admin.css', 'tourney_view.css', 'tourney_live.css'])
    assert.ok(build.includes("'" + f + "'"), f + ' 안 묶음');
  const order = ['app-logic', 'app-tourney', 'app-tapp', 'app-tadmin', 'app-tview', 'app-tlive', 'app-js'].map(id => build.indexOf("id=\"" + id + "\""));
  assert.ok(order.every(x => x > 0), 'script id');
  assert.deepStrictEqual(order.slice().sort((a, b) => a - b), order, 'app.js보다 먼저');
});


// ---- 12/2 김형준: 태블릿 심판 · 다음 경기 예약 ----
function memLs() { const m = {}; return { m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = String(v); }, del: k => { delete m[k]; } }; }
test('12/2 예약: 예약 줄(reserved)은 진행 상태(live)에 안 넣고 st.res(경기 → 코트)로 따로', async () => {
  const T = need(); reset(T);
  assert.deepStrictEqual(Object.keys(T.liveMap([{ match_id: 'm1', status: 'reserved', court: 2, version: 1 }, { match_id: 'm2', status: 'playing', court: 1, version: 1 }])), ['m2']);
  assert.deepStrictEqual(T.resMap([{ match_id: 'm1', status: 'reserved', court: 2 }, { match_id: 'm2', status: 'playing', court: 1 }]), { m1: 2 });
  const c = fakeCtx({ list: [TOUR('t1', '2026-12-18')], live: [{ match_id: '1-1', status: 'reserved', court: 3, score_a: 0, score_b: 0, version: 1 }] }); T.init(c);
  await T.load();
  assert.deepStrictEqual(T.st.res, { '1-1': 3 }); assert.deepStrictEqual(T.st.live, {});
  reset(T);
});
test('12/2 예약: reserve 결과는 st.res로(같은 코트 다른 예약은 지움), unreserve(null)면 빼고, start면 live로 옮기고 그 코트 예약을 지움', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ token: 'op', ui: { op: true }, row: { match_id: '1-1', status: 'reserved', court: 2, score_a: 0, score_b: 0, version: 1 } }); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1'; T.st.live = {}; T.st.res = { x: 2, y: 1 };
  await T.action('reserve', '1-1', { court: 2 });
  assert.deepStrictEqual(c.calls.find(x => x[0] === 'tAction').slice(1, 6), ['op', 't1', '1-1', 'reserve', { court: 2 }]);
  assert.deepStrictEqual(T.st.res, { y: 1, '1-1': 2 }, '2코트 예약은 하나만');
  assert.ok(!('1-1' in T.st.live));
  c = fakeCtx({ token: 'op', ui: { op: true }, row: null }); T.init(c);
  await T.action('unreserve', '1-1');
  assert.deepStrictEqual(T.st.res, { y: 1 });
  T.st.res = { '1-1': 1, z: 1 };
  c = fakeCtx({ token: 'op', ui: { op: true }, row: { match_id: '1-1', status: 'playing', court: 1, score_a: 0, score_b: 0, version: 2 } }); T.init(c);
  await T.action('start', '1-1', { court: 1 });
  assert.deepStrictEqual(T.st.res, {}, '시작하면 그 코트 예약 없음');
  assert.strictEqual(T.st.live['1-1'].status, 'playing');
  reset(T);
});
test('12/2 태블릿: #tablet 은 로그인 없는 화면, 태블릿 열쇠·코트는 이 기기에 기억, 태블릿 화면의 요청은 태블릿 열쇠로', async () => {
  const T = need(); reset(T);
  location.hash = '#tablet'; assert.deepStrictEqual(T.standalone(), { kind: 'tablet', court: null });
  const ls = memLs(), calls = [];
  const c = fakeCtx({ list: [TOUR('t1', '2026-12-18')] }); c.ls = ls;
  c.remote().tabletLogin = pin => { calls.push(pin); return Promise.resolve(pin === '1234' ? 'tab-tok' : null); };
  T.init(c);
  assert.deepStrictEqual(T.tablet(), { tok: null, court: null });
  assert.strictEqual(await T.tabletLogin('9999'), false); assert.strictEqual(ls.get('ddw-ttok'), null);
  assert.strictEqual(await T.tabletLogin('1234'), true);
  assert.deepStrictEqual(T.tablet(), { tok: 'tab-tok', court: null });
  T.tabletCourt(2); assert.deepStrictEqual(T.tablet(), { tok: 'tab-tok', court: 2 });
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1';
  await T.action('start', '1-1', { court: 2 });
  assert.strictEqual(c.calls.find(x => x[0] === 'tAction')[1], 'tab-tok', '태블릿 열쇠');
  T.tabletCourt(null); assert.strictEqual(T.tablet().court, null, '코트 바꾸기');
  location.hash = ''; assert.strictEqual(T.tablet(), null, '#tablet 밖에선 태블릿 아님');
  location.hash = '#board/2'; assert.strictEqual(T.tablet(), null, '#board·#tv(로그인 없는 다른 화면)도 태블릿 아님');
  location.hash = '';
  reset(T);
});
test('12/2 태블릿: 열쇠가 만료(unauthorized)면 열쇠를 지워 PIN 화면으로', async () => {
  const T = need(); reset(T);
  location.hash = '#tablet';
  const ls = memLs(); ls.set('ddw-ttok', 'old'); ls.set('ddw-tcourt', '1');
  const c = fakeCtx({ fail: 'unauthorized' }); c.ls = ls; T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1'; T.st.live = { '1-1': { status: 'playing', version: 2 } };
  await T.action('point', '1-1', { side: 'a', delta: 1 }).catch(() => { });
  assert.strictEqual(T.tablet().tok, null);
  assert.ok(!c.calls.some(x => x[0] === 'expired'), '관리 열쇠 만료 처리 아님');
  location.hash = ''; reset(T);
});
test('12/2 태블릿: app.js 로그인 화면에 태블릿 들어가기(#tablet)', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const lg = app.slice(app.indexOf('function viewLogin'), app.indexOf('function lgPick'));
  assert.ok(/href="#tablet"/.test(lg), '로그인 화면에 #tablet 링크');
});
test('12/2 태블릿: remote.js tabletLogin(PIN) · adminSetTabletPin, 오류 코드 locked', () => {
  const r = fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8');
  assert.ok(/tabletLogin: function \(pin\) \{ return rpc\('tablet_login', \{ p_pin: pin \}\)/.test(r));
  assert.ok(/adminSetTabletPin: function \(token, pin\) \{ return rpc\('admin_set_tablet_pin', \{ token: token, new_pin: pin \}\)/.test(r));
  assert.ok(/CODES = \[[^\]]*'locked'/.test(r));
});

test('12/2 발견: remote.js tLive가 played_court를 읽어야 심판 안내(그 코트 직전 경기 승자)가 실제 서버에서도 나옴', () => {
  const r = fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8');
  const sel = (/from\('t_live'\)\.select\('([^']+)'\)/.exec(r) || [])[1] || '';
  assert.ok(sel.split(',').indexOf('played_court') >= 0, 'select: ' + sel);
});

console.log('12/16 우승 예측');
test('load: 대회를 읽을 때 예측판(누구나)과 내 예측(회원 로그인만)도 읽음', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ list: [TOUR('a', '2026-12-18')], board: { closed: false, n: 3, counts: { 1: { A: 2, B: 1 } }, list: null }, mine: { 1: 'A' } });
  T.init(c); await T.load();
  assert.deepStrictEqual(T.st.pred, { closed: false, n: 3, counts: { 1: { A: 2, B: 1 } }, list: null });
  assert.deepStrictEqual(T.st.predMine, { 1: 'A' });
  assert.ok(c.calls.some(x => x[0] === 'tPredMine' && x[1] === 'mtok' && x[2] === 'a'));
  reset(T); c = fakeCtx({ list: [TOUR('a', '2026-12-18')], noMember: true }); T.init(c); await T.load();
  assert.ok(!c.calls.some(x => x[0] === 'tPredMine'), '로그인 안 했으면 내 예측 안 읽음');
  assert.strictEqual(T.st.predMine, null);
  reset(T); c = fakeCtx({ list: [TOUR('a', '2026-12-18')], boardFail: true }); T.init(c); await T.load();
  assert.strictEqual(T.st.err, '', '예측판을 못 읽어도 대회 화면은 뜸');
  assert.strictEqual(T.st.pred, null);
});
test('predSubmit: 회원 열쇠로 내고 내 예측·인원 갱신, 실패하면 이유 알림(closed·bad_picks)', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ list: [TOUR('a', '2026-12-18')] }); T.init(c); await T.load();
  await need().predSubmit({ 1: 'B' });
  const call = c.calls.find(x => x[0] === 'tPredSubmit');
  assert.deepStrictEqual(call, ['tPredSubmit', 'mtok', 'a', { 1: 'B' }]);
  assert.deepStrictEqual(T.st.predMine, { 1: 'B' });
  assert.ok(c.calls.filter(x => x[0] === 'tPredBoard').length >= 2, '낸 뒤 인원 다시 읽음');
  reset(T); c = fakeCtx({ list: [TOUR('a', '2026-12-18')], predFail: 'closed' }); T.init(c); await T.load();
  await T.predSubmit({ 1: 'B' }).catch(() => {});
  assert.ok(/마감/.test(c.toasts.join()), c.toasts.join());
  assert.strictEqual(T.st.predMine, null, '실패하면 그대로');
  reset(T); c = fakeCtx({ list: [TOUR('a', '2026-12-18')], noMember: true }); T.init(c); await T.load();
  await T.predSubmit({ 1: 'B' }).catch(() => {});
  assert.ok(!c.calls.some(x => x[0] === 'tPredSubmit'), '로그인 안 했으면 안 보냄');
  assert.ok(/로그인/.test(c.toasts.join()), c.toasts.join());
});
test('refreshLive: 예측이 아직 안 닫혔는데 경기가 시작됐으면 예측판을 다시 읽음(닫힌 뒤 이름 목록)', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ list: [TOUR('a', '2026-12-18')] }); T.init(c); await T.load();
  const n0 = c.calls.filter(x => x[0] === 'tPredBoard').length;
  await T.refreshLive();
  assert.strictEqual(c.calls.filter(x => x[0] === 'tPredBoard').length, n0, '경기 시작 전엔 안 읽음');
  c = fakeCtx({ list: [TOUR('a', '2026-12-18')], live: [{ match_id: '1-1', status: 'playing', court: 1, score_a: 0, score_b: 0, version: 1 }] }); T.init(c);
  await T.refreshLive(); await new Promise(r => setTimeout(r, 0));
  assert.ok(c.calls.some(x => x[0] === 'tPredBoard'), '시작됐으면 다시 읽음');
});

test('predMineLoad(12/16): 로그인이 늦게 확인되거나 새로 로그인하면 내 예측을 다시 읽음, 로그아웃이면 비움', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ list: [TOUR('a', '2026-12-18')], noMember: true, mine: { 1: 'B' } }); T.init(c); await T.load();
  assert.strictEqual(T.st.predMine, null, '처음엔 로그인 전');
  c.member = () => ({ ok: true, token: 'mtok' });
  await need().predMineLoad();
  assert.deepStrictEqual(T.st.predMine, { 1: 'B' });
  c.member = () => ({ ok: false, token: null });
  await T.predMineLoad();
  assert.strictEqual(T.st.predMine, null, '로그아웃');
});
test('app.js: 로그인(memberIn)·로그인 확인(memberCheck)·로그아웃(memberOut) 뒤에 TApp.predMineLoad()', () => {
  const src = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const body = name => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n  }\n', i)); };
  assert.ok(/TApp\.predMineLoad\(\)/.test(body('memberIn')), 'memberIn');
  assert.ok(/TApp\.predMineLoad\(\)/.test(body('memberOut')), 'memberOut');
  assert.ok(/memberCheck\(member\.token\)\.then\(function \(pid\) \{[\s\S]{0,300}TApp\.predMineLoad\(\)/.test(src), 'memberCheck');
});

test('12/16 t-pred(앱 홈 예측 상자): 하단 탭을 뚱뚱배로 + 예측 화면, 같은 조합 taken은 이유 알림', async () => {
  const T = need(); reset(T);
  let c = fakeCtx({ list: [TOUR('a', '2026-12-18')], ui: { tab: 'home' } }); T.init(c); await T.load();
  global.window.scrollTo = () => { };
  assert.strictEqual(T.onAct('t-pred', { getAttribute: () => null }, {}), true);
  assert.strictEqual(c.ui.tab, 'ddb'); assert.strictEqual(T.st.view, 'pred');
  reset(T); c = fakeCtx({ list: [TOUR('a', '2026-12-18')], predFail: 'taken' }); T.init(c); await T.load();
  await T.predSubmit({ 1: 'B' }).catch(() => {});
  assert.ok(/같은 조합/.test(c.toasts.join()), c.toasts.join());
});

test('12/16 예측 켜기(김형준 12:43 "예측 기능도 다시 활성화"): 미리보기 저장값이 없는 기기도 예측판·내 예측을 읽음, 예측 화면 열림', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('a', '2026-12-18')], predOff: true }); T.init(c); await T.load();
  assert.strictEqual(need().predOn(), true, 'PRED_ON = true');
  assert.ok(c.calls.some(x => x[0] === 'tPredBoard') && c.calls.some(x => x[0] === 'tPredMine'), '예측판·내 예측 읽음');
  T.st.view = 'pred'; assert.ok(/pred 화면 준비 중/.test(T.page()), '예측 화면 열림');
});

test('12/16 김형준 "통일": 화면 이름은 뚱뚱배(LABEL·예측 화면 돌아가기·클럽 홈 행사), 화면 코드에 "뚠뚠배" 없음', () => {
  assert.strictEqual(need().LABEL, '뚱뚱배');
  for (const f of ['tourney_app.js', 'tourney_view.js', 'tourney_live.js', 'tourney_admin.js', 'club.js', 'app.js'])
    assert.ok(!/뚠뚠배/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f + '에 뚠뚠배');
});

test('12/16 앱 맨 위 오른쪽 이름: 예측 화면이면 "🏆 우승 예측", 나머지 뚱뚱배 화면은 "🏆 뚱뚱배"', () => {
  const src = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.ok(/ddb: TApp\.st\.view === 'pred' \? '🏆 우승 예측' : '🏆 ' \+ TApp\.LABEL/.test(src), String(src.match(/ddb: [^}]*/)));
});

test('12/16 t-pred·t-admin: 앱이 준 tabTo로 탭을 바꿈(뒤로 가기 기록이 남아 폰 뒤로 가기가 앱 홈으로), 없으면 ui.tab만', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('a', '2026-12-18')], ui: { tab: 'home' } }); const got = []; c.tabTo = v => { got.push(v); c.ui.tab = v; };
  T.init(c); await T.load(); global.window.scrollTo = () => { };
  T.onAct('t-pred', { getAttribute: () => null }, {});
  assert.deepStrictEqual(got, ['ddb']); assert.strictEqual(T.st.view, 'pred');
  const src = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.ok(/tabTo: function \(v\) \{ if \(v !== 'home' && ui\.tab === 'home'\) navPush\('tab'\); ui\.tab = v; saveTab\(v\); \}/.test(src), 'app.js ctx.tabTo = 탭 버튼과 같은 기록(12/22 saveTab)');
});

test('12/17 t-review(앱 홈 리뷰 상자): 뚱뚱배 탭으로 바꾸고 리뷰 화면', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('a', '2026-12-18')], ui: { tab: 'home' } }); const got = []; c.tabTo = v => { got.push(v); c.ui.tab = v; };
  T.init(c); await T.load(); global.window.scrollTo = () => { };
  T.onAct('t-review', { getAttribute: () => null }, {});
  assert.deepStrictEqual(got, ['ddb']); assert.strictEqual(T.st.view, 'review');
});

test('12/17 t-open(앱 홈 뚱뚱배 바로 가기): 뚱뚱배 탭 홈으로', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('a', '2026-12-18')], ui: { tab: 'home' } }); const got = []; c.tabTo = v => { got.push(v); c.ui.tab = v; };
  T.init(c); await T.load(); global.window.scrollTo = () => { }; T.st.view = 'pred';
  T.onAct('t-open', { getAttribute: () => null }, {});
  assert.deepStrictEqual(got, ['ddb']); assert.strictEqual(T.st.view, 'home');
});

Promise.all(pending).then(() => { console.log(`\n${passed} passed`); process.exit(); });
