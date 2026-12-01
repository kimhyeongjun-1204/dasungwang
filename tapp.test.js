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
    tAction: (tok, tid, mid, act, opt) => { calls.push(['tAction', tok, tid, mid, act, Object.assign({}, opt)]); return o.fail ? Promise.reject({ code: o.fail }) : Promise.resolve(o.row === undefined ? { match_id: mid, status: 'playing', court: 1, score_a: 1, score_b: 0, version: 3 } : o.row); },
  };
  const ui = Object.assign({ tab: 'ddb', admin: false, op: false, me: 'p1' }, o.ui || {});
  return {
    calls, toasts, ui,
    remote: () => remote, token: () => o.token || null, member: () => ({ ok: true, token: 'mtok' }),
    render() { calls.push(['render']); }, toast(m) { toasts.push(m); }, adminExpired() { calls.push(['expired']); },
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    md: d => { const p = d.split('-'); return (+p[1]) + '/' + (+p[2]); }, today: () => o.today || '2026-12-10',
    pm: () => ({}), ls: { get: () => null, set() { } },
  };
}
const SETUP = { groups: [{ id: '1', name: '1시드', format: 'league' }], entrants: [{ id: 'e1', player_id: 'p1' }, { id: 'e2', player_id: 'p2' }, { id: 'e3', player_id: 'p3' }, { id: 'e4', player_id: 'p4' }],
  teams: [{ id: 'A', group: '1', e: ['e1', 'e2'] }, { id: 'B', group: '1', e: ['e3', 'e4'] }], matches: [{ id: '1-1', group: '1', stage: 'league', no: 1, a: 'A', b: 'B', start_a: 0, start_b: 0, target: 21 }] };
const TOUR = (id, date) => ({ id, name: '송년 ' + id, date, venue: '풍덕초', courts: [1, 2, 3], status: 'published', setup: SETUP, rev: 1 });
function reset(T) { T.st.list = null; T.st.tid = null; T.st.live = {}; T.st.away = {}; T.st.view = null; T.st.ref = null; T.st.busy = {}; T.st.err = ''; if (T.st.poll) clearInterval(T.st.poll); T.st.poll = null; T.st.watch = null; }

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
  const m = T.liveMap([{ match_id: 'm1', status: 'done', court: null, score_a: 21, score_b: 3, referee: 'p3', version: 9, started_at: '2026-12-18T10:00:00Z', finished_at: '2026-12-18T10:20:00Z' }]);
  assert.deepStrictEqual(m.m1, { status: 'done', court: null, score_a: 21, score_b: 3, referee: 'p3', version: 9, started_at: Date.parse('2026-12-18T10:00:00Z'), finished_at: Date.parse('2026-12-18T10:20:00Z') });
  assert.deepStrictEqual(T.awayMap([{ player_id: 'p1', status: 'late', until: null }]), { p1: { status: 'late', until: null } });
});
test('load: 대회 고르고 그 대회 진행 상태·그날 자리 비움을 읽고 구독', async () => {
  const T = need(); reset(T);
  const c = fakeCtx({ list: [TOUR('t1', '2026-12-18')], live: [{ match_id: '1-1', status: 'playing', court: 2, score_a: 3, score_b: 1, version: 5 }], avail: [{ player_id: 'p2', status: 'away', until: null }] });
  T.init(c); await T.load();
  assert.strictEqual(T.cur().id, 't1');
  assert.strictEqual(T.st.live['1-1'].court, 2);
  assert.strictEqual(T.st.away.p2.status, 'away');
  assert.deepStrictEqual(c.calls.filter(x => x[0] !== 'render').map(x => x.join(':')), ['watch:t1', 'tLive:t1', 'availability:2026-12-18']);
  reset(T);
});
test('navOn: 대회가 오늘~30일 안이거나 어제면 하단 탭에 뚠뚠배', () => {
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
test('화면: 탭은 누구나 홈·대진·순위, 도우미는 경기 진행, 돼장은 관리까지. 등록 안 된 화면은 준비 중, 등록한 화면은 (ctx, st)로 부름', () => {
  const T = need(); reset(T);
  let c = fakeCtx(); T.init(c);
  T.st.list = [TOUR('t1', '2026-12-18')]; T.st.tid = 't1';
  let html = T.page();
  assert.deepStrictEqual([...html.matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings']);
  c = fakeCtx({ ui: { op: true } }); T.init(c);
  assert.deepStrictEqual([...T.page().matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings', 'progress'], '도우미는 관리 X');
  c = fakeCtx({ ui: { admin: true } }); T.init(c);
  html = T.page();
  assert.deepStrictEqual([...html.matchAll(/data-act="t-go" data-v="(\w+)"/g)].map(x => x[1]), ['home', 'bracket', 'standings', 'progress', 'admin']);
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
test('t-admin: 어디서 눌러도 뚠뚠배 탭의 관리 화면으로(공개된 대회가 없어도 돼장이 들어갈 길)', () => {
  const T = need(); reset(T); const c = fakeCtx({ ui: { tab: 'admin', admin: true } }); T.init(c);
  assert.strictEqual(T.onAct('t-admin', { getAttribute: () => null }, {}), true);
  assert.strictEqual(c.ui.tab, 'ddb'); assert.strictEqual(T.st.view, 'admin');
  reset(T);
});
test('app.js 관리 화면(돼장)에 뚠뚠배 대회 관리 버튼', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const va = app.slice(app.indexOf('function viewAdmin() {'), app.indexOf('function viewShift('));
  const i = va.indexOf("if (!ui.admin) return"), j = va.indexOf('data-act="t-admin"');
  assert.ok(j > i && i > 0, '돼장 확인 뒤에 버튼');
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
test('app.js: 뚠뚠배 탭(ddb)·하단 탭 자리·홈 카드·동작·입력·로그인 없는 화면을 TApp으로 넘김', () => {
  assert.ok(/ui\.tab === 'ddb' \? TApp\.page\(\)/.test(app), 'mainView에서 ddb → TApp.page()');
  assert.ok(/TApp\.navOn\(/.test(app) && /\['ddb', TApp\.LABEL, '🏆'\]/.test(app), '하단 탭: 대회 기간엔 기록 자리에 뚠뚠배');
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

Promise.all(pending).then(() => { console.log(`\n${passed} passed`); process.exit(); });
