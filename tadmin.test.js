// 뚱뚱배 관리(돼장) 화면 테스트 (node tadmin.test.js) — tourney_admin.js 순수 함수 + 화면 핵심(버튼·숨김 조건) + 저장·공개 동작
const assert = require('assert');

let passed = 0;
const pending = [];
let chain = Promise.resolve();   // 화면 상태(A)를 같이 쓰니 하나씩 차례로
function test(name, fn) {
  pending.push(chain = chain.then(fn).then(
    () => { passed++; console.log('  ok  ' + name); },
    e => { console.log('  FAIL ' + name + '\n       ' + (e && e.message)); process.exitCode = 1; }));
}
global.window = global.window || {};
global.window.scrollTo = () => { };
global.document = global.document || { visibilityState: 'visible' };
global.location = global.location || { hash: '' };
global.Tourney = global.window.Tourney = require('./tourney.js');
global.TApp = require('./tourney_app.js');
let TA = null;
try { TA = require('./tourney_admin.js'); } catch (e) { console.log('  (tourney_admin.js 불러오기 실패: ' + e.message + ')'); }
function need(name) { if (!TA || typeof TA[name] !== 'function') throw new Error('tourney_admin.js에 ' + name + ' 없음'); return TA[name]; }
const T = global.TApp;

const PM = {
  p001: { id: 'p001', name: '유성준', grade: '캐비어', active: true },
  p002: { id: 'p002', name: '이제영', grade: '랍스터', active: true },
  p003: { id: 'p003', name: '최신웅', grade: '소갈비', active: true },
  p004: { id: 'p004', name: '김건율', grade: '양갈비', active: true },
  p005: { id: 'p005', name: '김성곤', grade: '닭갈비', active: true },
  p006: { id: 'p006', name: '박강호', grade: '돼지갈비', active: false },
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fakeCtx(o) {
  o = o || {};
  const calls = [], toasts = [], store = Object.assign({}, o.store || {}), db = {};
  // 가짜 서버: 저장한 대회는 db에, 목록은 초안 빼고(RLS)
  const remote = {
    tournaments: () => { calls.push(['tournaments']); return Promise.resolve((o.list || []).concat(Object.values(db).filter(t => t.status !== 'draft'))); },
    tLive: () => Promise.resolve(o.live || []),
    availability: () => Promise.resolve([]),
    watchTourney: () => ({ live: () => true, stop() { } }),
    tSave: (tok, t, rev) => {
      calls.push(['tSave', tok, t.id, rev, JSON.parse(JSON.stringify(t.setup))]);
      if (o.saveFail) return Promise.reject({ code: o.saveFail });
      db[t.id] = Object.assign({ status: 'draft' }, db[t.id], JSON.parse(JSON.stringify(t)), { rev: rev + 1, status: (db[t.id] || {}).status || 'draft' });
      return Promise.resolve(rev + 1);
    },
    tStatus: (tok, id, s) => { calls.push(['tStatus', tok, id, s]); if (o.statusFail) return Promise.reject({ code: o.statusFail }); if (db[id]) db[id].status = s; return Promise.resolve(s); },
  };
  const ui = Object.assign({ tab: 'ddb', admin: true, op: false, me: 'p001' }, o.ui || {});
  return {
    calls, toasts, store, ui,
    remote: () => remote, token: () => (o.token === undefined ? 'adm' : o.token), member: () => ({ ok: true, token: 'mtok' }),
    render() { calls.push(['render']); }, toast(m) { toasts.push(m); }, adminExpired() { calls.push(['expired']); },
    esc, md: d => { const p = d.split('-'); return (+p[1]) + '/' + (+p[2]); }, today: () => o.today || '2026-12-01',
    pm: () => PM, gradeCh: { '캐비어': 'cv', '랍스터': 'lb', '소갈비': 'bf', '양갈비': 'lm', '돼지갈비': 'pk', '닭갈비': 'ck' },
    ls: { get: k => (k in store ? store[k] : null), set: (k, v) => { store[k] = String(v); }, del: k => { delete store[k]; } },
  };
}
function resetT() { T.st.list = []; T.st.tid = null; T.st.live = {}; T.st.away = {}; T.st.view = 'admin'; T.st.err = ''; T.st.loading = false; if (T.st.poll) clearInterval(T.st.poll); T.st.poll = null; T.st.watch = null; }
const el = (attrs) => ({ getAttribute: k => (attrs && k in attrs ? attrs[k] : null) });
function act(name, attrs) { return T.onAct(name, el(attrs), {}); }
const tick = () => new Promise(r => setTimeout(r, 0));

// 짧은 편성: 시드 1·2, 참가자 e1~e8, 1시드 2팀·2시드 2팀
function SETUP() {
  return {
    groups: [{ id: '1', name: '1시드 랍스터', format: 'league', target: 21, poTarget: 21, handicap: 3, court: 1 }, { id: '2', name: '2시드', format: 'league', target: 21, poTarget: 21, handicap: 3, court: 2 }],
    entrants: [1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ id: 'e' + i, player_id: i <= 5 ? 'p00' + i : null, guest: i <= 5 ? null : '게스트' + i, arrive: null })),
    teams: [{ id: '1t1', group: '1', e: ['e1', 'e2'], name: null }, { id: '1t2', group: '1', e: ['e3', 'e4'], name: null },
      { id: '2t1', group: '2', e: ['e5', 'e6'], name: null }, { id: '2t2', group: '2', e: ['e7', 'e8'], name: null }],
    matches: [],
  };
}

console.log('tourney_admin.js — 순수 함수');
test('tourId·newTour: 기본값 2026 아듀 뚱뚱배(12/16 이름 통일) · 2026-12-18 · 풍덕초 · 코트 1~4 · 12/14 돼장 대진(3개 시드, 코트 고정)', () => {
  assert.strictEqual(need('tourId')('2026-12-18'), 'ddb20261218');
  assert.strictEqual(TA.tourId('2027-01-05'), 'ddb20270105');
  const t = need('newTour')();
  assert.deepStrictEqual([t.id, t.name, t.date, t.venue, t.courts, t.status, t.rev], ['ddb20261218', '2026 아듀 뚱뚱배', '2026-12-18', '풍덕초', [1, 2, 3, 4], 'draft', 0]);
  assert.deepStrictEqual(Object.keys(t.setup).sort(), ['entrants', 'groups', 'matches', 'teams']);
  // 12/14 밴드 공지 + 카톡: 1시드 2바퀴 21점 2코트 / 2시드 1바퀴 21점 3코트(남복·여복·혼복 핸디) / 3시드 1바퀴 25점 1코트
  assert.deepStrictEqual(t.setup.groups.map(g => [g.name, g.format, g.target, g.court]), [['1시드 랍스터', 'league2', 21, 2], ['2시드 소갈비', 'league', 21, 3], ['3시드 닭갈비', 'league', 25, 1]], '12/16 김형준: 1조 랍스터 2조 소갈비 3조 닭갈비');
  assert.deepStrictEqual(t.setup.groups[1].kindH, { MW: 0, MX: 0, XW: 3 }, '12/16 돼장: 박복균·황용담(남복) 핸디 삭제');
  assert.deepStrictEqual(t.setup.groups[1].courts, [3, 4], '12/16 돼장: 2시드 3·4코트');
  assert.deepStrictEqual(t.setup.groups.map(g => g.id), ['1', '2', '3']);
});
test('cleanRoster: 밴드 목록 머리표(-, •, ·, 이모지 번호) 떼기, 이름(급수)는 그대로', () => {
  const s = need('cleanRoster')('- 유성준(캐비어)\n• 이제영\n· 최신웅 (소갈비)\n3) 김건율');
  const r = Tourney.parseRoster(s, Object.values(PM));
  assert.deepStrictEqual(r.entrants.map(e => e.name), ['유성준', '이제영', '최신웅', '김건율']);
  assert.strictEqual(r.entrants[2].grade, '소갈비');
});
test('mergeEntrants: 회원은 player_id, 못 맞춘 이름은 게스트(급수 기억), id e1…, 다시 붙여넣어도 같은 사람은 id·도착 시각 유지', () => {
  const parsed = Tourney.parseRoster('유성준(캐비어), 홍길동(소갈비), 이제영, 박강호', Object.values(PM)).entrants;
  const r1 = need('mergeEntrants')([], parsed);
  assert.deepStrictEqual(r1.entrants, [
    { id: 'e1', player_id: 'p001', guest: null, arrive: null },
    { id: 'e2', player_id: null, guest: '홍길동', arrive: null, grade: '소갈비' },
    { id: 'e3', player_id: 'p002', guest: null, arrive: null },
    { id: 'e4', player_id: null, guest: '박강호', arrive: null },   // 쉬는 회원은 게스트로
  ]);
  const prev = r1.entrants.map(e => e.id === 'e3' ? Object.assign({}, e, { arrive: 40 }) : e);
  const r2 = TA.mergeEntrants(prev, Tourney.parseRoster('이제영\n최신웅\n홍길동', Object.values(PM)).entrants);
  assert.deepStrictEqual(r2.entrants.map(e => e.id), ['e3', 'e5', 'e2'], '남은 사람은 그 id, 새 사람은 가장 큰 번호 다음');
  assert.strictEqual(r2.entrants[0].arrive, 40, '도착 시각 유지');
  assert.deepStrictEqual(r2.removed.sort(), ['e1', 'e4']);
  assert.strictEqual(r2.added, 1);
});
test('rosterReport: 회원 수·게스트 이름·중복 이름', () => {
  const r = Tourney.parseRoster('유성준, 홍길동, 유성준, 이제영(랍스터), 홍길동', Object.values(PM));
  assert.deepStrictEqual(need('rosterReport')(r), { members: 2, guests: ['홍길동'], dup: ['유성준', '홍길동'] });
});
test('pruneTeams: 명단에서 빠진 사람이 든 팀은 지움(그 팀 경기도)', () => {
  const s = SETUP(); s.entrants = s.entrants.filter(e => e.id !== 'e3');
  s.matches = [{ id: '1-1', group: '1', a: '1t1', b: '1t2' }, { id: '2-1', group: '2', a: '2t1', b: '2t2' }];
  const out = need('pruneTeams')(s);
  assert.deepStrictEqual(out.teams.map(t => t.id), ['1t1', '2t1', '2t2']);
  assert.deepStrictEqual(out.matches.map(m => m.id), ['2-1']);
  assert.strictEqual(s.teams.length, 4, '원본은 그대로');
});
test('setGroupCount: 1~4로 늘리고 줄이기. 줄이면 그 시드 팀·경기도 지움, 범위 밖은 1~4로', () => {
  const s = SETUP();
  const s3 = need('setGroupCount')(s, 3, [1, 2, 3]);
  assert.deepStrictEqual(s3.groups.map(g => g.id), ['1', '2', '3']);
  assert.strictEqual(s3.groups[0].name, '1시드 랍스터', '있던 시드는 그대로');
  assert.strictEqual(s3.groups[2].court, 3);
  const s1 = TA.setGroupCount(s, 1, [1, 2, 3]);
  assert.deepStrictEqual(s1.groups.map(g => g.id), ['1']);
  assert.deepStrictEqual(s1.teams.map(t => t.id), ['1t1', '1t2'], '2시드 팀 지움');
  assert.strictEqual(TA.setGroupCount(s, 9, [1]).groups.length, 6, '12/8: 최대 6(4개 조 + 스페셜)');
  assert.strictEqual(TA.setGroupCount(s, 0, [1]).groups.length, 1);
  assert.strictEqual(TA.setGroupCount(s, 4, [1]).groups[3].court, 1, '코트가 하나면 1');
});
test('setGroup: 방식·목표 점수·핸디·코트는 숫자로, 이름은 앞뒤 공백 정리, 모르는 값은 무시', () => {
  const f = need('setGroup');
  let s = f(SETUP(), '1', 'format', 'league_po');
  assert.strictEqual(s.groups[0].format, 'league_po');
  s = f(s, '1', 'target', '25'); assert.strictEqual(s.groups[0].target, 25);
  s = f(s, '1', 'poTarget', '15'); assert.strictEqual(s.groups[0].poTarget, 15);
  s = f(s, '1', 'handicap', '5'); assert.strictEqual(s.groups[0].handicap, 5);
  s = f(s, '1', 'court', '3'); assert.strictEqual(s.groups[0].court, 3);
  s = f(s, '2', 'name', '  2시드 소갈비 '); assert.strictEqual(s.groups[1].name, '2시드 소갈비');
  assert.strictEqual(f(s, '1', 'format', 'knockout').groups[0].format, 'league_po', '없는 방식 무시');
  assert.strictEqual(f(s, '1', 'target', '30').groups[0].target, 25, '목표 점수는 21/25만');
  assert.strictEqual(f(s, '1', 'poTarget', '11').groups[0].poTarget, 15, '플레이오프는 15/21만');
  assert.strictEqual(f(s, '1', 'handicap', '-2').groups[0].handicap, 5, '핸디 음수 무시');
});
test('pairTap: 첫 번째 누르면 고름, 두 번째 누르면 한 팀, 같은 사람 다시 누르면 취소, 이미 팀인 사람은 못 넣음', () => {
  const f = need('pairTap');
  const s = SETUP(); s.teams = [];
  let r = f(s, '1', null, 'e1');
  assert.strictEqual(r.pick, 'e1'); assert.strictEqual(r.setup.teams.length, 0);
  r = f(r.setup, '1', 'e1', 'e1'); assert.strictEqual(r.pick, null, '같은 사람 다시 → 취소');
  r = f(r.setup, '1', 'e1', 'e2');
  assert.deepStrictEqual(r.setup.teams, [{ id: '1t1', group: '1', e: ['e1', 'e2'], name: null }]);
  assert.strictEqual(r.pick, null);
  const r2 = f(r.setup, '2', null, 'e2');
  assert.strictEqual(r2.err, 'taken'); assert.strictEqual(r2.setup.teams.length, 1);
  const r3 = f(r.setup, '2', 'e3', 'e1');
  assert.strictEqual(r3.err, 'taken', '두 번째 사람이 이미 팀');
  assert.strictEqual(r3.setup.teams.length, 1);
  const r4 = f(r.setup, '1', 'e9', 'e3');
  assert.strictEqual(r4.err, 'no_entrant');
});
test('nextTeamId·unpair: 팀 id는 그 시드에서 쓴 적 없는 번호(경기에 남은 id도 피함), 풀면 그 팀 경기도 지움', () => {
  const s = SETUP(); s.matches = [{ id: '1-1', group: '1', stage: 'league', a: '1t1', b: '1t5' }];
  assert.strictEqual(need('nextTeamId')(s, '1'), '1t6');
  assert.strictEqual(TA.nextTeamId(s, '3'), '3t1');
  const u = need('unpair')(s, '1t1');
  assert.deepStrictEqual(u.teams.map(t => t.id), ['1t2', '2t1', '2t2']);
  assert.deepStrictEqual(u.matches, []);
});
test('freeEntrants: 아직 팀이 없는 참가자(명단 순서)', () => {
  const s = SETUP(); s.teams = s.teams.slice(1);
  assert.deepStrictEqual(need('freeEntrants')(s).map(e => e.id), ['e1', 'e2']);
});
test('parseArrive·fmtArrive: 17:30 기준 분, 비우거나 17:30 이전이면 처음부터(null), 이상한 값은 undefined', () => {
  const p = need('parseArrive'), f = need('fmtArrive');
  assert.strictEqual(p('18:10'), 40); assert.strictEqual(p('17:30'), null); assert.strictEqual(p('17:00'), null);
  assert.strictEqual(p(''), null); assert.strictEqual(p(null), null); assert.strictEqual(p('19:05'), 95);
  assert.strictEqual(p('abc'), undefined); assert.strictEqual(p('25:00'), undefined);
  assert.strictEqual(f(40), '18:10'); assert.strictEqual(f(null), ''); assert.strictEqual(f(150), '20:00');
});
test('inPlay: 진행 중·끝난 경기 중 이 편성에 있는 것', () => {
  const s = SETUP(); s.matches = [{ id: '1-1' }, { id: '2-1' }];
  assert.deepStrictEqual(need('inPlay')(s, { '1-1': { status: 'done' }, 'x-9': { status: 'playing' } }), ['1-1']);
  assert.deepStrictEqual(TA.inPlay(s, {}), []);
  assert.deepStrictEqual(TA.inPlay(s, null), []);
});
test('warnings: 팀 2개 미만 시드, 4강인데 4팀 미만, 짝 없는 참가자, 홀수 참가자 — 홀수 팀(쉬는 팀)은 경고 아님', () => {
  const w = need('warnings');
  assert.deepStrictEqual(w(SETUP()), [], '문제 없음');
  const s = SETUP();
  for (let i = 9; i <= 11; i++) s.entrants.push({ id: 'e' + i, player_id: null, guest: 'g' + i, arrive: null });   // 11명(홀수)
  s.groups[0].format = 'league_po';
  s.groups.push({ id: '3', name: '3시드', format: 'league', target: 21, poTarget: 21, handicap: 3, court: 3 });
  s.teams = [{ id: '1t1', group: '1', e: ['e1', 'e2'], name: null }, { id: '1t2', group: '1', e: ['e4', 'e5'], name: null },
    { id: '3t1', group: '3', e: ['e6', 'e7'], name: null }, { id: '3t2', group: '3', e: ['e8', 'e9'], name: null }, { id: '3t3', group: '3', e: ['e10', 'e11'], name: null }];
  const kinds = w(s).map(x => x.kind + (x.gid ? ':' + x.gid : ''));
  assert.ok(kinds.includes('po_teams:1'), '4강인데 2팀');
  assert.ok(kinds.includes('few_teams:2'), '2시드 팀 0');
  assert.ok(!kinds.some(k => k.indexOf('odd_teams') === 0), '3시드 3팀(라운드마다 한 팀 쉼)은 정상 — 경고 X');
  assert.ok(kinds.includes('odd_entrants'), '9명');
  const un = w(s).find(x => x.kind === 'unpaired');
  assert.deepStrictEqual(un.ids, ['e3'], '짝 없는 참가자');
  assert.ok(!kinds.includes('few_teams:1'), '2팀이면 리그 가능');
  const s2 = SETUP(); s2.teams[1] = Object.assign({}, s2.teams[1], { e: ['e3', 'e1'] });
  assert.deepStrictEqual(w(s2).find(x => x.kind === 'double').ids, ['e1'], '한 사람이 두 팀(옛 저장본)');
});
test('matchesStale: 대진이 없거나, 팀이 바뀌어 경기에 없는 팀·없는 팀을 가리키는 경기가 있으면 다시 만들어야 함', () => {
  const f = need('matchesStale');
  const s = SETUP();
  assert.strictEqual(f(s), true, '대진 없음');
  s.matches = Tourney.groupMatches(s, { slotMinutes: 15 });
  assert.strictEqual(f(s), false);
  const s2 = JSON.parse(JSON.stringify(s)); s2.teams.push({ id: '1t3', group: '1', e: ['e9', 'e10'], name: null });
  assert.strictEqual(f(s2), true, '경기 없는 새 팀');
  const s3 = JSON.parse(JSON.stringify(s)); s3.teams = s3.teams.filter(t => t.id !== '2t2');
  assert.strictEqual(f(s3), true, '없는 팀을 가리킴');
  const s4 = JSON.parse(JSON.stringify(s)); s4.groups[1].format = 'league2';
  assert.strictEqual(f(s4), true, '2바퀴로 바꿨는데 1바퀴 대진');
  const s5 = JSON.parse(JSON.stringify(s)); s5.groups[0].target = 25;
  assert.strictEqual(f(s5), true, '목표 점수를 바꿨는데 경기는 21점');
});
test('buildBracket: groupMatches로 대진(15분 박자), 진행·끝난 경기가 있으면 막고 이유', () => {
  const f = need('buildBracket');
  const s = SETUP();
  const r = f(s, {});
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.setup.matches, Tourney.groupMatches(s, { slotMinutes: 15 }));
  assert.strictEqual(r.setup.matches.length, 2);
  assert.deepStrictEqual(s.matches, [], '원본 그대로');
  const s2 = r.setup;
  const b = f(s2, { '1-1': { status: 'done' } });
  assert.strictEqual(b.ok, false); assert.strictEqual(b.reason, 'in_play'); assert.deepStrictEqual(b.ids, ['1-1']);
  const c = f(Object.assign(SETUP(), { teams: [] }), {});
  assert.strictEqual(c.ok, false); assert.strictEqual(c.reason, 'no_teams');
});
test('steps: 1 정보 → 2 명단 → 3 시드 → 4 페어 → 5 대진, 확인 눌렀고 값이 맞아야 끝(접힘), 첫 미완료가 지금 단계', () => {
  const f = need('steps');
  const t = TA.newTour();
  let s = f(t, {});
  assert.deepStrictEqual(s.map(x => x.k), [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(s.map(x => x.done), [false, false, false, false, false, false]);
  assert.strictEqual(s.find(x => x.cur).k, 1);
  s = f(t, { 1: true });
  assert.strictEqual(s[0].done, true); assert.strictEqual(s.find(x => x.cur).k, 2);
  const t2 = Object.assign(TA.newTour(), { name: ' ' });
  assert.strictEqual(f(t2, { 1: true })[0].done, false, '이름 없으면 확인해도 안 끝남');
  const t3 = TA.newTour(); t3.setup = SETUP();
  s = f(t3, { 1: true, 2: true, 3: true, 4: true });
  assert.deepStrictEqual(s.map(x => x.done), [true, true, true, true, false, false], '대진 없으면 5 미완료');
  t3.setup.matches = Tourney.groupMatches(t3.setup, { slotMinutes: 15 });
  s = f(t3, { 1: true, 2: true, 3: true, 4: true });
  assert.strictEqual(s[4].done, true, '대진이 최신이면 5 끝(확인 버튼 없음)');
  assert.strictEqual(s[5].done, false, '6 공개는 접지 않음');
  t3.setup.entrants = [];
  assert.strictEqual(f(t3, { 1: true, 2: true })[1].done, false, '명단 0명');
});
test('summary: 끝난 단계 요약 한 줄', () => {
  const f = need('summary');
  const t = TA.newTour(); t.setup = SETUP();
  assert.strictEqual(f(1, t, PM), '2026 아듀 뚱뚱배 · 12/18 · 풍덕초 · 코트 1·2·3·4');
  assert.strictEqual(f(2, t, PM), '참가 8명 (게스트 3)');
  assert.strictEqual(f(3, t, PM), '2개 조 · 1시드 랍스터 · 2시드', '요약 문구도 조 (이름은 돼장이 넣은 그대로)');
  assert.strictEqual(f(4, t, PM), '4팀 · 짝 없음 0');
  t.setup.matches = Tourney.groupMatches(t.setup, { slotMinutes: 15 });
  assert.strictEqual(f(5, t, PM), '2경기');
});
test('entName·teamName: 회원 이름 / 게스트 이름, 팀은 가운뎃점', () => {
  const s = SETUP();
  assert.strictEqual(need('entName')(s.entrants[0], PM), '유성준');
  assert.strictEqual(TA.entName(s.entrants[6], PM), '게스트7');
  assert.strictEqual(TA.entName({ id: 'x', player_id: 'p999' }, PM), '(없는 회원)');
  assert.strictEqual(need('teamName')(s.teams[0], s, PM), '유성준·이제영');
});
test('lotBlocks·moveLot·lotsFrom: 추첨 동률 묶음, 순서 바꾸기, standings opt.lots로 넘길 순서', () => {
  const rows = [{ team: 'a', w: 2, diff: 5, pf: 40, tie: null }, { team: 'b', w: 1, diff: 0, pf: 30, tie: 'lot' }, { team: 'c', w: 1, diff: 0, pf: 30, tie: 'lot' }, { team: 'd', w: 0, diff: -5, pf: 20, tie: null }];
  assert.deepStrictEqual(need('lotBlocks')(rows), [['b', 'c']]);
  assert.deepStrictEqual(need('moveLot')(['b', 'c', 'd'], 'c', -1), ['c', 'b', 'd']);
  assert.deepStrictEqual(TA.moveLot(['b', 'c'], 'b', -1), ['b', 'c'], '맨 위는 그대로');
  assert.deepStrictEqual(TA.moveLot(['b', 'c'], 'b', 1), ['c', 'b']);
  // 실제 standings: 3팀 모두 1승1패 득실·다득점 같음 → 추첨, lots 순서대로
  const s = SETUP(); s.teams.push({ id: '1t3', group: '1', e: ['e5', 'e6'], name: null }); s.teams = s.teams.filter(t => t.group === '1');
  s.matches = [{ id: 'x1', group: '1', stage: 'league', a: '1t1', b: '1t2' }, { id: 'x2', group: '1', stage: 'league', a: '1t2', b: '1t3' }, { id: 'x3', group: '1', stage: 'league', a: '1t3', b: '1t1' }];
  const live = { x1: { status: 'done', score_a: 21, score_b: 15 }, x2: { status: 'done', score_a: 21, score_b: 15 }, x3: { status: 'done', score_a: 21, score_b: 15 } };
  const st0 = Tourney.standings(s, live, '1');
  assert.deepStrictEqual(TA.lotBlocks(st0), [['1t1', '1t2', '1t3']]);
  assert.deepStrictEqual(st0.map(r => r.rank), [1, 1, 1], '추첨 전엔 같은 순위');
  s.groups[0].lots = ['1t3', '1t1', '1t2'];
  const st1 = Tourney.standings(s, live, '1', need('lotsOpt')(s, '1'));
  assert.deepStrictEqual(st1.map(r => r.team), ['1t3', '1t1', '1t2']);
  assert.deepStrictEqual(st1.map(r => r.rank), [1, 2, 3]);
  assert.deepStrictEqual(TA.lotsOpt(SETUP(), '1'), { lots: [] });
});
test('poNew: league_po 시드 리그가 다 끝나면 buildPlayoff 4강(그 시드 lots 써서), 다른 방식·덜 끝난 시드는 없음', () => {
  const f = need('poNew');
  const s = SETUP(); s.groups[0].format = 'league_po';
  s.entrants = []; s.teams = [];
  for (let i = 1; i <= 8; i++) s.entrants.push({ id: 'e' + i, player_id: null, guest: 'g' + i, arrive: null });
  for (let i = 0; i < 4; i++) s.teams.push({ id: '1t' + (i + 1), group: '1', e: ['e' + (2 * i + 1), 'e' + (2 * i + 2)], name: null });
  s.matches = Tourney.groupMatches(s, { slotMinutes: 15 });
  const live = {};
  assert.deepStrictEqual(f(s, live), [], '리그 덜 끝남');
  // 1t1 > 1t2 > 1t3 > 1t4 가 되도록 점수
  const rank = { '1t1': 4, '1t2': 3, '1t3': 2, '1t4': 1 };
  s.matches.forEach(m => { live[m.id] = { status: 'done', score_a: rank[m.a] > rank[m.b] ? 21 : 10, score_b: rank[m.a] > rank[m.b] ? 10 : 21 }; });
  const out = f(s, live);
  assert.deepStrictEqual(out.map(m => [m.stage, m.a, m.b, m.start_a]), [['sf', '1t1', '1t4', 3], ['sf', '1t2', '1t3', 3]]);
  s.groups[0].format = 'league';
  assert.deepStrictEqual(f(s, live), [], 'league는 플레이오프 없음');
});
// 12/1 돼장: 1~4시드 각 5팀 풀리그 = 시드당 10경기, 팀당 4경기, 총 40경기
function FIVE(nGroups) {
  const s = { groups: [], entrants: [], teams: [], matches: [] };
  let e = 0;
  for (let g = 1; g <= nGroups; g++) {
    s.groups.push({ id: String(g), name: g + '시드', format: 'league', target: 21, poTarget: 21, handicap: 0, court: Math.min(g, 3) });
    for (let k = 1; k <= 5; k++) {
      s.entrants.push({ id: 'e' + (++e), player_id: null, guest: 'g' + e, arrive: null }, { id: 'e' + (++e), player_id: null, guest: 'g' + e, arrive: null });
      s.teams.push({ id: g + 't' + k, group: String(g), e: ['e' + (e - 1), 'e' + e], name: null });
    }
  }
  return s;
}
test('groupInfo: 시드마다 팀 수·경기 수·팀당 경기·쉬는 팀 있음(5팀 1바퀴 = 10경기·팀당 4, 2바퀴 = 20·8)', () => {
  const f = need('groupInfo');
  const s = FIVE(4);
  assert.deepStrictEqual(f(s, '1'), { teams: 5, matches: 10, perTeam: 4, rest: true });
  s.groups[1].format = 'league2';
  assert.deepStrictEqual(f(s, '2'), { teams: 5, matches: 20, perTeam: 8, rest: true });
  const s2 = SETUP();
  assert.deepStrictEqual(f(s2, '1'), { teams: 2, matches: 1, perTeam: 1, rest: false });
  assert.deepStrictEqual(f(FIVE(1), '9'), { teams: 0, matches: 0, perTeam: 0, rest: false }, '없는 시드');
  // 실제 대진도 그 수
  const ms = Tourney.groupMatches(s, { slotMinutes: 15 });
  assert.strictEqual(ms.filter(m => m.group === '1').length, 10);
  assert.strictEqual(need('warnings')(FIVE(4)).length, 0, '4시드 × 5팀(40명)은 경고 없음');
});
test('lotNeeds: 리그가 다 끝난 시드 중 추첨 동률이 있는 시드(방식 상관없이 — 플레이오프 없는 리그도 1~3위 가려야 함)', () => {
  const f = need('lotNeeds');
  const s = SETUP(); s.teams.push({ id: '1t3', group: '1', e: ['e5', 'e6'], name: null }); s.teams = s.teams.filter(t => t.group === '1'); s.groups = [s.groups[0]];
  s.matches = [{ id: 'x1', group: '1', stage: 'league', no: 1, a: '1t1', b: '1t2' }, { id: 'x2', group: '1', stage: 'league', no: 2, a: '1t2', b: '1t3' }, { id: 'x3', group: '1', stage: 'league', no: 3, a: '1t3', b: '1t1' }];
  const live = { x1: { status: 'done', score_a: 21, score_b: 15 }, x2: { status: 'done', score_a: 21, score_b: 15 } };
  assert.deepStrictEqual(f(s, live), [], '리그 덜 끝남');
  assert.ok(Tourney.standings(s, {}, '1').every(r => r.tie === 'lot'), '(전제) 경기 전엔 모두 0승이라 standings가 추첨 동률로 봄');
  assert.deepStrictEqual(f(s, {}), [], '경기 전 0승 동률은 추첨 칸 X');
  assert.deepStrictEqual(f(s, { x1: { status: 'done', score_a: 21, score_b: 15 }, x2: { status: 'playing', score_a: 3, score_b: 2 } }), [], '진행 중 경기가 남으면 X');
  live.x3 = { status: 'done', score_a: 21, score_b: 15 };
  const r = f(s, live);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].gid, '1'); assert.deepStrictEqual(r[0].blocks, [['1t1', '1t2', '1t3']]); assert.strictEqual(r[0].decided, false);
  s.groups[0].lots = ['1t2', '1t3', '1t1'];
  const r2 = f(s, live);
  assert.strictEqual(r2[0].decided, true, '추첨 순서를 넣으면 정해짐');
  assert.deepStrictEqual(r2[0].blocks, [['1t2', '1t3', '1t1']], '정한 순서대로 보여 줌');
  const live2 = { x1: { status: 'done', score_a: 21, score_b: 10 }, x2: { status: 'done', score_a: 21, score_b: 15 }, x3: { status: 'done', score_a: 21, score_b: 18 } };
  assert.deepStrictEqual(f(s, live2), [], '득실로 갈리면 추첨 필요 없음');
});
test('readDraft: 이 기기 임시 저장 읽기(깨졌으면 null)', () => {
  const f = need('readDraft');
  assert.strictEqual(f(null), null); assert.strictEqual(f('{깨짐'), null); assert.strictEqual(f('{"x":1}'), null, 't 없으면 null');
  const t = TA.newTour();
  assert.deepStrictEqual(f(JSON.stringify({ t, done: { 1: true }, dirty: true })), { t, done: { 1: true }, dirty: true });
});

console.log('tourney_admin.js — 화면');
function view(c) { resetT(); T.init(c); TA._reset(); return T.page(); }
test('돼장만: 돼장이 아니면 관리 화면 내용 없음', () => {
  const c = fakeCtx({ ui: { admin: false } }); resetT(); T.init(c); TA._reset();
  T.st.view = 'admin';
  const html = TA.render(c, T.st);
  assert.ok(!/data-act="t-a-/.test(html), '돼장 아닌데 관리 버튼');
});
test('처음: 새 대회 만들기 버튼 + 공개된 대회 이어서 고치기 목록', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset();
  T.st.list = [{ id: 'ddb2026', name: '여름 뚱뚱배', date: '2026-07-01', venue: 'x', courts: [1], status: 'published', rev: 3, setup: SETUP() }];
  const html = TA.render(c, T.st);
  assert.ok(/data-act="t-a-new"/.test(html));
  assert.ok(/data-act="t-a-open" data-v="ddb2026"/.test(html));
  assert.ok(/여름 뚱뚱배/.test(html));
});
test('새 대회 만들기 → 단계 1~6, 이 기기에 임시 저장(ddw-tdraft)', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset();
  act('t-a-new');
  const A = TA._A();
  assert.strictEqual(A.t.id, 'ddb20261218');
  const saved = JSON.parse(c.store['ddw-tdraft']);
  assert.strictEqual(saved.t.id, 'ddb20261218');
  const html = TA.render(c, T.st);
  for (let k = 1; k <= 6; k++) assert.ok(new RegExp('data-step="' + k + '"').test(html), k + '단계');
  assert.ok(/id="ta-name"/.test(html) && /id="ta-date"/.test(html) && /id="ta-venue"/.test(html));
  assert.ok(!/id="ta-gname-1"/.test(html), '아직 안 온 단계(3)는 제목만');
  assert.ok(/data-act="t-a-edit" data-v="3"/.test(html), '눌러서 미리 보기');
  assert.ok(/data-act="t-a-status" data-v="published"/.test(html), '6 공개는 늘 펼침');
});
test('임시 저장이 있으면 그 대회를 다시 염(닫아도 안 날아감)', () => {
  const t = TA.newTour(); t.name = '임시 대회';
  const c = fakeCtx({ store: { 'ddw-tdraft': JSON.stringify({ t, done: { 1: true }, dirty: true }) } });
  resetT(); T.init(c); TA._reset();
  const html = TA.render(c, T.st);
  assert.ok(/임시 대회/.test(html));
  assert.ok(/저장 안 됨/.test(html), '저장 안 된 표시');
});
test('입력칸: 대회 이름·날짜를 바꾸면 상태에만 담고 render 안 함, 날짜를 바꾸면 새 대회 id도 바뀜(rev 0일 때만)', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const n = c.calls.filter(x => x[0] === 'render').length;
  T.onInput({ target: { id: 'ta-name', value: '아듀 2026 뚱뚱배' } });
  T.onInput({ target: { id: 'ta-date', value: '2026-12-19' } });
  const A = TA._A();
  assert.strictEqual(A.t.name, '아듀 2026 뚱뚱배'); assert.strictEqual(A.t.date, '2026-12-19'); assert.strictEqual(A.t.id, 'ddb20261219');
  assert.strictEqual(c.calls.filter(x => x[0] === 'render').length, n, 'render 안 함');
  A.t.rev = 2;
  T.onInput({ target: { id: 'ta-date', value: '2026-12-20' } });
  assert.strictEqual(A.t.id, 'ddb20261219', '저장한 뒤엔 id 고정');
  assert.ok(JSON.parse(c.store['ddw-tdraft']).t.name === '아듀 2026 뚱뚱배', '입력도 임시 저장');
});
test('명단 붙여넣기 → 회원 맞추기·게스트·중복 표시, 단계 2 확정', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new'); act('t-a-ok', { 'data-v': '1' });
  T.onInput({ target: { id: 'ta-roster', value: '유성준(캐비어)\n이제영(랍스터)\n홍길동(소갈비)\n이제영' } });
  act('t-a-roster');
  const A = TA._A();
  assert.deepStrictEqual(A.t.setup.entrants.map(e => e.player_id || e.guest), ['p001', 'p002', '홍길동']);
  const html = TA.render(c, T.st);
  assert.ok(/게스트/.test(html) && /홍길동/.test(html));
  assert.ok(/중복/.test(html) && /이제영/.test(html), '중복 표시');
  assert.ok(/class="face face-cv"/.test(html), '급수 얼굴');
});
test('페어: 시드 고르고 칩 두 번 → 한 팀, 팀 풀기 버튼, 묶인 사람은 칩에서 빠짐', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.t.setup = SETUP(); A.t.setup.teams = []; A.done = { 1: true, 2: true, 3: true };
  act('t-a-gsel', { 'data-v': '2' });
  act('t-a-pair', { 'data-v': 'e1' });
  let html = TA.render(c, T.st);
  assert.ok(/data-act="t-a-pair" data-v="e1" aria-pressed="true"/.test(html), '첫 번째 고름 표시');
  act('t-a-pair', { 'data-v': 'e3' });
  assert.deepStrictEqual(A.t.setup.teams, [{ id: '2t1', group: '2', e: ['e1', 'e3'], name: null }]);
  html = TA.render(c, T.st);
  assert.ok(/data-act="t-a-unpair" data-v="2t1"/.test(html));
  assert.ok(!/data-act="t-a-pair" data-v="e1"/.test(html), '묶인 사람 칩 없음');
  act('t-a-unpair', { 'data-v': '2t1' });
  assert.deepStrictEqual(A.t.setup.teams, []);
});
test('대진 만들기: 경고 표시, 진행 중 경기가 있으면 버튼 막고 이유', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.t.setup = SETUP(); A.t.setup.teams.pop(); A.done = { 1: true, 2: true, 3: true, 4: true };
  let html = TA.render(c, T.st);
  assert.ok(/팀이 2개보다 적어요/.test(html), '경고');
  assert.ok(/짝이 없어요/.test(html));
  act('t-a-build');
  assert.strictEqual(A.t.setup.matches.length, 1);
  // 공개된 같은 대회에 진행 중 경기
  A.t.status = 'live'; A.t.rev = 2;
  T.st.list = [Object.assign({}, A.t)]; T.st.tid = A.t.id; T.st.live = { '1-1': { status: 'playing', court: 1 } };
  A.open = { 4: true, 5: true };   // 접힌 페어·대진 단계 펼쳐 보기
  html = TA.render(c, T.st);
  assert.ok(/data-step="4"/.test(html));
  assert.ok(/data-act="t-a-build"[^>]*disabled/.test(html), '버튼 막힘');
  assert.ok(/진행 중이거나 끝난 경기가 있어 대진을 다시 만들 수 없어요/.test(html));
  const before = JSON.stringify(A.t.setup.matches);
  act('t-a-build');
  assert.strictEqual(JSON.stringify(A.t.setup.matches), before, '눌러도 안 바뀜');
  assert.ok(!/data-act="t-a-pair"/.test(html), '진행 중이면 페어 못 바꿈');
});
test("12/2 김형준: 관리 화면(새 대회 조 단계)에도 '시드'라는 말 없음", () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.done = { 1: true, 2: true }; A.t.setup.entrants = SETUP().entrants;
  const html = TA.render(c, T.st);
  assert.ok(/id="ta-gname-1"[^>]*value="1시드 랍스터"/.test(html), '조 이름 칸(12/14 돼장 공지 1시드 + 12/16 김형준 랍스터)');
  const noNames = html.replace(/value="[123]시드[^"]*"/g, '').replace(/>[123]시드[^<]*</g, '><');
  assert.ok(!/시드/.test(noNames), '조 이름(데이터) 말고 앱 글자엔 시드 없음: ' + (noNames.match(/.{0,40}시드.{0,20}/) || [''])[0]);
});
test('조 화면: 플레이오프 핸디 칸은 플레이오프 방식일 때만(12/14 기본 대진은 셋 다 리그라 없음), 바꾸면 +3', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.done = { 1: true, 2: true }; A.t.setup.entrants = SETUP().entrants;
  let html = TA.render(c, T.st);
  assert.ok(/id="ta-gname-1"/.test(html), '조 단계 열림');
  assert.ok(!/id="ta-hcap-/.test(html), '리그만이라 플레이오프 핸디 칸 없음');
  assert.ok(/data-act="t-a-g" data-g="1" data-k="format" data-v="league2" aria-pressed="true"/.test(html), '1시드 리그 2바퀴');
  assert.ok(/id="ta-kh-2-XW"[^>]*value="3"/.test(html), '2시드 종류 핸디 칸');
  act('t-a-g', { 'data-g': '1', 'data-k': 'format', 'data-v': 'league_po' });
  html = TA.render(c, T.st);
  assert.ok(/id="ta-hcap-1"[^>]*value="3"/.test(html), '4강으로 바꾸면 핸디 칸(+3)');
});
test('대진 화면: 5팀 리그는 경고 없이 "10경기 · 팀당 4경기 · 라운드마다 한 팀 쉬어요" 안내, 총 경기 수', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.t.setup = FIVE(4); A.done = { 1: true, 2: true, 3: true, 4: true };
  act('t-a-build');
  assert.strictEqual(A.t.setup.matches.length, 40, '총 40경기');
  A.open = { 5: true };
  const html = TA.render(c, T.st);
  assert.ok(!/class="ta-warns"/.test(html), '경고 목록 없음');
  assert.ok(/경고 없음/.test(html));
  assert.ok(/라운드마다 한 팀 쉬어요/.test(html), '쉬는 팀 안내');
  assert.ok(/팀당 <b class="num">4<\/b>경기/.test(html), '팀당 4경기');
  assert.ok(/총 <b class="num">40<\/b>경기/.test(html), '총 40경기');
});
test('순위 추첨: 플레이오프 없는 리그 대회도 리그가 끝나 동률이면 추첨 칸, 플레이오프 버튼은 league_po 시드가 있을 때만', () => {
  const s3 = SETUP(); s3.groups = [s3.groups[0]];
  s3.teams = [{ id: '1t1', group: '1', e: ['e1', 'e2'] }, { id: '1t2', group: '1', e: ['e3', 'e4'] }, { id: '1t3', group: '1', e: ['e5', 'e6'] }];
  s3.matches = [{ id: 'x1', group: '1', stage: 'league', no: 1, a: '1t1', b: '1t2' }, { id: 'x2', group: '1', stage: 'league', no: 2, a: '1t2', b: '1t3' }, { id: 'x3', group: '1', stage: 'league', no: 3, a: '1t3', b: '1t1' }];
  const tour = { id: 'ddbL', name: '리그 대회', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', rev: 4, setup: s3 };
  const c = fakeCtx(); resetT(); T.init(c); TA._reset();
  T.st.list = [tour]; T.st.tid = 'ddbL';
  T.st.live = { x1: { status: 'done', score_a: 21, score_b: 15 }, x2: { status: 'done', score_a: 21, score_b: 15 } };
  act('t-a-open', { 'data-v': 'ddbL' });
  let html = TA.render(c, T.st);
  assert.ok(!/data-act="t-a-lot"/.test(html), '리그 덜 끝남 → 추첨 칸 없음');
  assert.ok(!/data-act="t-a-po"/.test(html), '리그만 → 플레이오프 버튼 없음');
  T.st.live.x3 = { status: 'done', score_a: 21, score_b: 15 };
  html = TA.render(c, T.st);
  assert.ok(/추첨이 필요해요/.test(html) && /data-act="t-a-lot"/.test(html), '추첨 칸');
  assert.ok(!/data-act="t-a-po"/.test(html), '여전히 플레이오프 버튼 없음');
  assert.ok(!/플레이오프/.test(html), '플레이오프 문구 없음');
  act('t-a-lot', { 'data-v': '1t2', 'data-g': '1', 'data-d': '-1' });
  act('t-a-lot-ok', { 'data-g': '1' });
  assert.deepStrictEqual(TA._A().t.setup.groups[0].lots, ['1t2', '1t1', '1t3']);
  const rows = Tourney.standings(TA._A().t.setup, T.st.live, '1', TA.lotsOpt(TA._A().t.setup, '1'));
  assert.deepStrictEqual(rows.map(r => r.rank), [1, 2, 3], 'standings opt.lots 형식으로 순위가 갈림');
  // 공개 전(draft)엔 추첨 칸 안 보임
  TA._A().t.status = 'draft';
  assert.ok(!/data-act="t-a-lot"/.test(TA.render(c, T.st)));
});
test('저장: 새 대회 expectedRev 0 → 1, 다음 저장 1 → 2, 관리 열쇠로', async () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  act('t-a-save'); await tick(); await tick();
  const A = TA._A();
  let s = c.calls.filter(x => x[0] === 'tSave');
  assert.deepStrictEqual(s[0].slice(1, 4), ['adm', 'ddb20261218', 0]);
  assert.strictEqual(A.t.rev, 1); assert.strictEqual(A.dirty, false);
  act('t-a-save'); await tick(); await tick();
  s = c.calls.filter(x => x[0] === 'tSave');
  assert.strictEqual(s[1][3], 1); assert.strictEqual(A.t.rev, 2);
});
test('저장 실패: conflict면 오류 문구 + 다시 불러오기 안내, unauthorized면 관리 모드 끔', async () => {
  let c = fakeCtx({ saveFail: 'conflict' }); resetT(); T.init(c); TA._reset(); act('t-a-new');
  act('t-a-save'); await tick(); await tick();
  assert.strictEqual(c.toasts[0], T.ERR.conflict);
  assert.ok(/data-act="t-a-reopen"/.test(TA.render(c, T.st)), '다시 불러오기 버튼');
  c = fakeCtx({ saveFail: 'unauthorized' }); resetT(); T.init(c); TA._reset(); act('t-a-new');
  act('t-a-save'); await tick(); await tick();
  assert.ok(c.calls.some(x => x[0] === 'expired'));
});
test('공개: 저장 안 됐으면 먼저 저장 → tStatus published → 목록 다시 읽기(TApp.load), 공개 취소·대회 끝은 확인 줄 뒤', async () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.t.setup = SETUP(); A.t.setup.matches = Tourney.groupMatches(A.t.setup, { slotMinutes: 15 });
  act('t-a-status', { 'data-v': 'published' }); for (let i = 0; i < 6; i++) await tick();
  assert.ok(c.calls.findIndex(x => x[0] === 'tSave') < c.calls.findIndex(x => x[0] === 'tStatus'), '저장 먼저');
  assert.deepStrictEqual(c.calls.find(x => x[0] === 'tStatus').slice(1), ['adm', 'ddb20261218', 'published']);
  assert.strictEqual(A.t.status, 'published');
  assert.ok(c.calls.some(x => x[0] === 'tournaments'), '목록 새로');
  assert.strictEqual(T.st.tid, 'ddb20261218', '그 대회를 보게');
  // 공개 취소: 확인 줄
  act('t-a-status', { 'data-v': 'draft' });
  assert.strictEqual(c.calls.filter(x => x[0] === 'tStatus').length, 1, '바로 안 보냄');
  assert.ok(/data-act="t-a-status-ok" data-v="draft"/.test(TA.render(c, T.st)));
  act('t-a-status-ok', { 'data-v': 'draft' }); for (let i = 0; i < 4; i++) await tick();
  assert.strictEqual(c.calls.filter(x => x[0] === 'tStatus').pop()[3], 'draft');
  assert.strictEqual(A.t.status, 'draft');
});
test('공개 버튼: 대진이 없거나 오래됐으면 막음', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const html = TA.render(c, T.st);
  assert.ok(/data-act="t-a-status" data-v="published"[^>]*disabled/.test(html));
});
test('공개된 대회 열기: 그 rev로 이어서 고침, 플레이오프 추가 버튼과 추첨 칸', async () => {
  const s = SETUP(); s.groups[0].format = 'league_po';
  s.entrants = []; s.teams = [];
  for (let i = 1; i <= 8; i++) s.entrants.push({ id: 'e' + i, player_id: null, guest: 'g' + i, arrive: null });
  for (let i = 0; i < 4; i++) s.teams.push({ id: '1t' + (i + 1), group: '1', e: ['e' + (2 * i + 1), 'e' + (2 * i + 2)], name: null });
  s.matches = Tourney.groupMatches(s, { slotMinutes: 15 });
  s.groups = [s.groups[0]];
  const tour = { id: 'ddbX', name: '공개 대회', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', rev: 5, setup: s };
  const c = fakeCtx(); resetT(); T.init(c); TA._reset();
  T.st.list = [tour]; T.st.tid = 'ddbX';
  // 모든 리그 경기를 21:15로 끝냄 → 1t1·1t2·1t3·1t4 승수 같게 되지 않도록 순위 점수
  const rank = { '1t1': 4, '1t2': 3, '1t3': 2, '1t4': 1 };
  T.st.live = {}; s.matches.forEach(m => { T.st.live[m.id] = { status: 'done', score_a: rank[m.a] > rank[m.b] ? 21 : 10, score_b: rank[m.a] > rank[m.b] ? 10 : 21 }; });
  act('t-a-open', { 'data-v': 'ddbX' });
  const A = TA._A();
  assert.strictEqual(A.t.rev, 5);
  let html = TA.render(c, T.st);
  assert.ok(/data-act="t-a-po"/.test(html), '플레이오프 추가 버튼');
  act('t-a-po'); await tick(); await tick();
  const sv = c.calls.find(x => x[0] === 'tSave');
  assert.strictEqual(sv[3], 5, '그 rev로');
  assert.deepStrictEqual(sv[4].matches.filter(m => m.stage === 'sf').map(m => m.id), ['1-sf1', '1-sf2']);
  assert.strictEqual(A.t.rev, 6);
  // 12/8 플레이오프 칸 고치기: 아직 안 한 칸은 팀 고르기·시작 점수
  html = TA.render(c, T.st);
  assert.ok(/id="ta-slot-a-1-sf1"/.test(html) && /id="ta-sst-a-1-sf1"[^>]*value="3"/.test(html), '칸마다 팀 고르기·시작 점수');
  T.onInput({ target: { id: 'ta-slot-b-1-sf1', value: '1t3' } });
  assert.strictEqual(A.t.setup.matches.find(m => m.id === '1-sf1').b, '1t3', '팀 바꿈');
  T.onInput({ target: { id: 'ta-sst-a-1-sf1', value: '0' } });
  assert.strictEqual(A.t.setup.matches.find(m => m.id === '1-sf1').start_a, 0, '시작 점수 바꿈');
  T.onInput({ target: { id: 'ta-slot-a-1-sf1', value: '1t3' } });
  assert.strictEqual(A.t.setup.matches.find(m => m.id === '1-sf1').a, '1t1', '같은 팀 두 번은 안 바뀜');
  assert.ok(/같은 팀이 양쪽에 있어요/.test(TA.render(c, T.st)));
  T.st.live['1-sf2'] = { status: 'playing', court: 1, score_a: 3, score_b: 0 };
  html = TA.render(c, T.st);
  assert.ok(!/id="ta-slot-a-1-sf2"/.test(html) && /진행 중/.test(html), '시작한 칸은 못 고침');
  delete T.st.live['1-sf2'];
  act('t-a-save'); await tick(); await tick();
  assert.strictEqual(c.calls.filter(x => x[0] === 'tSave').pop()[4].matches.find(m => m.id === '1-sf1').b, '1t3', '고친 칸 저장');
  // 추첨 칸: 모두 21:15 같은 점수로 바꾸면 동률(4팀 각 1.5승은 안 되니 3팀 리그로)
  const s3 = JSON.parse(JSON.stringify(SETUP())); s3.groups = [Object.assign(s3.groups[0], { format: 'league_po' })];
  s3.teams = [{ id: '1t1', group: '1', e: ['e1', 'e2'] }, { id: '1t2', group: '1', e: ['e3', 'e4'] }, { id: '1t3', group: '1', e: ['e5', 'e6'] }];
  s3.matches = [{ id: 'x1', group: '1', stage: 'league', no: 1, a: '1t1', b: '1t2' }, { id: 'x2', group: '1', stage: 'league', no: 2, a: '1t2', b: '1t3' }, { id: 'x3', group: '1', stage: 'league', no: 3, a: '1t3', b: '1t1' }];
  T.st.list = [Object.assign({}, tour, { id: 'ddbY', setup: s3 })]; T.st.tid = 'ddbY';
  T.st.live = { x1: { status: 'done', score_a: 21, score_b: 15 }, x2: { status: 'done', score_a: 21, score_b: 15 }, x3: { status: 'done', score_a: 21, score_b: 15 } };
  act('t-a-open', { 'data-v': 'ddbY' });
  html = TA.render(c, T.st);
  assert.ok(/추첨/.test(html) && /data-act="t-a-lot"/.test(html), '추첨 칸');
  act('t-a-lot', { 'data-v': '1t3', 'data-g': '1', 'data-d': '-1' });
  act('t-a-lot-ok', { 'data-g': '1' });
  assert.deepStrictEqual(TA._A().t.setup.groups[0].lots, ['1t1', '1t3', '1t2']);
});

console.log('12/8 계단식·6강·스페셜');
function SP() {   // 소갈비(계단식 3팀) + 스페셜: e1이 두 스페셜 팀에, e2는 소갈비 팀에도
  const s = SETUP();
  s.groups = [{ id: '1', name: '소갈비', format: 'ladder', target: 21, poTarget: 21, handicap: 3, court: 1 }, { id: '2', name: '스페셜', format: 'special', target: 21, poTarget: 21, handicap: 0, court: 1 }];
  s.teams = [{ id: '1t1', group: '1', e: ['e1', 'e2'], name: null }, { id: '1t2', group: '1', e: ['e3', 'e4'], name: null }, { id: '1t3', group: '1', e: ['e5', 'e6'], name: null }];
  return s;
}
test('setGroup: 계단식·6강·스페셜 방식을 고를 수 있고, 플레이오프 방식으로 바꿀 때 핸디가 0이면 3으로', () => {
  let s = SETUP(); s.groups[0].handicap = 0;
  s = TA.setGroup(s, '1', 'format', 'ladder');
  assert.deepStrictEqual([s.groups[0].format, s.groups[0].handicap], ['ladder', 3]);
  s = TA.setGroup(s, '1', 'handicap', '0'); s = TA.setGroup(s, '1', 'format', 'q6');
  assert.deepStrictEqual([s.groups[0].format, s.groups[0].handicap], ['q6', 3]);
  s = TA.setGroup(s, '1', 'handicap', '5'); s = TA.setGroup(s, '1', 'format', 'ladder');
  assert.strictEqual(s.groups[0].handicap, 5, '돼장이 넣은 핸디는 그대로');
  assert.strictEqual(TA.setGroup(s, '1', 'format', 'special').groups[0].format, 'special');
  assert.strictEqual(TA.setGroup(TA.setGroup(s, '1', 'format', 'special'), '1', 'format', 'bogus').groups[0].format, 'special', '모르는 방식은 무시');
  assert.strictEqual(TA.setGroupCount(SETUP(), 5, [1, 2, 3, 4]).groups.length, 5, '스페셜까지 5개 조');
  assert.strictEqual(TA.setGroupCount(SETUP(), 9, [1]).groups.length, 6, '최대 6');
});
test('스페셜 조 페어: 다른 조 팀에 있는 사람도, 다른 스페셜 팀에 있는 사람도 넣을 수 있음. 일반 조는 일반 팀에 있는 사람만 막음', () => {
  let s = SP();
  let r = TA.pairTap(s, '2', null, 'e2'); r = TA.pairTap(r.setup, '2', r.pick, 'e7');
  assert.ok(!r.err && r.setup.teams.some(t => t.group === '2' && t.e.join() === 'e2,e7'), '소갈비 팀 e2 + 게스트 e7');
  r = TA.pairTap(r.setup, '2', null, 'e2'); r = TA.pairTap(r.setup, '2', r.pick, 'e8');
  assert.ok(!r.err && r.setup.teams.filter(t => t.group === '2').length === 2, 'e2가 스페셜 두 팀에');
  const s2 = r.setup;
  r = TA.pairTap(s2, '1', null, 'e7');
  assert.ok(!r.err && r.pick === 'e7', '스페셜에만 있는 e7은 일반 조에 넣을 수 있음');
  r = TA.pairTap(s2, '1', null, 'e2');
  assert.strictEqual(r.err, 'taken', '일반 팀에 있는 e2는 일반 조에 또 못 넣음');
  const ws = TA.warnings(s2).map(w => w.kind);
  assert.ok(!ws.includes('double'), '스페셜 겹침은 두 팀 경고 아님');
  assert.ok(!ws.includes('unpaired'), '스페셜에만 있는 사람은 짝 없음 아님 — ' + ws);
  assert.deepStrictEqual(TA.groupInfo(s2, '2'), { teams: 2, matches: 1, perTeam: 1, rest: false });
  const s3 = TA.pairTap(TA.pairTap(s2, '2', null, 'e1').setup, '2', 'e1', 'e3').setup;
  assert.ok(TA.warnings(s3).some(w => w.kind === 'special_odd' && w.gid === '2' && w.n === 3), '스페셜 팀이 홀수면 경고');
  const b = TA.buildBracket(s2, {});
  assert.ok(b.ok && b.setup.matches.filter(m => m.group === '2').length === 1);
  assert.strictEqual(TA.matchesStale(b.setup), false, '스페셜 포함 대진은 최신');
});
test('poNew: 계단식 조도 리그가 끝나면 첫 칸', () => {
  const s = TA.buildBracket(SP(), {}).setup, live = {};
  s.matches.forEach(m => { live[m.id] = { status: 'done', score_a: m.a < m.b ? 21 : 10, score_b: m.a < m.b ? 10 : 21 }; });
  const po = TA.poNew(s, live);
  assert.deepStrictEqual(po.map(m => [m.stage, m.a, m.b, m.start_a]), [['l1', '1t2', '1t3', 3]]);
});
test('setPoSlot: 플레이오프 칸의 팀·시작 점수만 바꿈(돼장 "플옵은 명단만 수정"), 시작한 경기·리그 경기·다른 조 팀·같은 팀 두 번은 안 됨', () => {
  const s = TA.buildBracket(SP(), {}).setup;
  s.matches.push({ id: '1-l1', group: '1', stage: 'l1', no: 4, a: '1t2', b: '1t3', start_a: 3, start_b: 0, target: 21 });
  const f = need('setPoSlot');
  const n = f(s, {}, '1-l1', { a: '1t1', b: '1t3', start_a: 0, start_b: 3 });
  assert.deepStrictEqual(['a', 'b', 'start_a', 'start_b'].map(k => n.setup.matches.find(m => m.id === '1-l1')[k]), ['1t1', '1t3', 0, 3]);
  assert.strictEqual(s.matches.find(m => m.id === '1-l1').a, '1t2', '원본은 그대로');
  assert.strictEqual(f(s, { '1-l1': { status: 'playing' } }, '1-l1', { a: '1t1' }).err, 'in_play');
  assert.strictEqual(f(s, {}, s.matches[0].id, { a: '1t1' }).err, 'not_po');
  assert.strictEqual(f(s, {}, '1-l1', { a: '1t3' }).err, 'same_team');
  assert.strictEqual(f(s, {}, '1-l1', { a: 'zz' }).err, 'bad_team');
  assert.strictEqual(f(s, {}, '1-l1', { start_a: 30 }).err, 'bad_start');
});

console.log('12/14 코트 안 순서 바꾸기');
test('대진 만들기 단계: 코트별 순서 목록, 아직 안 한 경기마다 ▲▼ — 누르면 setup.order가 바뀌고 저장할 게 생김, 시작한 경기는 버튼 없음', () => {
  const s = SETUP(); s.entrants = []; s.teams = [];
  for (let i = 1; i <= 8; i++) s.entrants.push({ id: 'e' + i, player_id: null, guest: 'g' + i, arrive: null });
  for (let i = 0; i < 4; i++) s.teams.push({ id: '1t' + (i + 1), group: '1', e: ['e' + (2 * i + 1), 'e' + (2 * i + 2)], name: null });
  s.groups = [s.groups[0]]; s.matches = Tourney.groupMatches(s, { slotMinutes: 15 });
  const tour = { id: 'ddbO', name: '순서', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', rev: 2, setup: s };
  const c = fakeCtx(); resetT(); T.init(c); TA._reset();
  T.st.list = [tour]; T.st.tid = 'ddbO';
  const q = Tourney.courtQueue(s, 1).map(m => m.id);
  T.st.live = { [q[0]]: { status: 'playing', court: 1, score_a: 1, score_b: 0 } };
  act('t-a-open', { 'data-v': 'ddbO' });
  const A = TA._A();
  let html = TA.render(c, T.st);
  assert.ok(/1코트 순서/.test(html), '코트별 순서');
  assert.ok(!new RegExp('data-act="t-a-ord" data-c="1" data-m="' + q[0] + '"').test(html), '진행 중 경기는 못 옮김');
  assert.ok(new RegExp('data-act="t-a-ord" data-c="1" data-m="' + q[2] + '" data-v="-1"').test(html));
  act('t-a-ord', { 'data-c': '1', 'data-m': q[2], 'data-v': '-1' });
  assert.deepStrictEqual(Tourney.courtQueue(A.t.setup, 1).map(m => m.id), [q[0], q[2], q[1], ...q.slice(3)]);
  assert.strictEqual(A.dirty, true, '저장할 게 생김');
  assert.ok(/data-act="t-a-save"[^>]*>순서 저장</.test(TA.render(c, T.st)), '진행 중 대회에서도 바로 저장 버튼');
  act('t-a-ord', { 'data-c': '1', 'data-m': q[2], 'data-v': '-1' });
  assert.ok(/진행 중이거나 끝난 경기 위로는/.test(c.toasts.join(' ')), '시작한 경기 위로는 못 감: ' + c.toasts.join('|'));
});
test('대진 다시 만들기를 하면 손으로 바꾼 순서는 지움', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.t.setup = Object.assign(SETUP(), { order: { 1: ['x'] } });
  act('t-a-build');
  assert.strictEqual(A.t.setup.order, undefined);
});

test('12/14 코트별 순서 목록: 코트마다 나뉘어 있으니 조 이름 안 씀(다른 조·플옵만 작은 표시), 진행 중은 색으로 맨 위, 끝난 경기는 맨 아래, 못 오는 사람은 이름 옆 빨간 "불가", 바로 할 수 있는 경기는 빈 코트로 보내기 버튼', () => {
  const s = SETUP(); s.entrants = []; s.teams = [];
  for (let i = 1; i <= 12; i++) s.entrants.push({ id: 'e' + i, player_id: 'p' + i, guest: null, arrive: null });
  for (let i = 0; i < 6; i++) s.teams.push({ id: '1t' + (i + 1), group: '1', e: ['e' + (2 * i + 1), 'e' + (2 * i + 2)], name: null });
  s.groups = [s.groups[0]]; s.matches = Tourney.groupMatches(s, { slotMinutes: 15 });
  s.groups[0].name = '양갈비·닭갈비';
  const tour = { id: 'ddbL', name: '목록', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', rev: 2, setup: s };
  const c = fakeCtx({ pm: { p1: { name: '가람' }, p2: { name: '나래' }, p3: { name: '다온' }, p4: { name: '라온' }, p5: { name: '마루' }, p6: { name: '바다' }, p7: { name: '사랑' }, p8: { name: '아라' } } });
  resetT(); T.init(c); TA._reset();
  T.st.list = [tour]; T.st.tid = 'ddbL';
  const q = Tourney.courtQueue(s, 1).map(m => m.id);
  T.st.live = { [q[0]]: { status: 'done', court: null, played_court: 1, score_a: 21, score_b: 9 }, [q[1]]: { status: 'playing', court: 1, score_a: 5, score_b: 3 } };
  const pm1 = s.matches.find(m => m.id === q[1]);
  const lateTeam = s.teams.find(t => t.id !== pm1.a && t.id !== pm1.b), late = lateTeam.e[0];
  const lateRow = q.slice(2).find(id => { const m = s.matches.find(x => x.id === id); return m.a === lateTeam.id || m.b === lateTeam.id; });
  T.st.away = { ['p' + late.slice(1)]: { status: 'out', until: null }, ['p' + lateTeam.e[1].slice(1)]: { status: 'late', until: null } };
  act('t-a-open', { 'data-v': 'ddbL' });
  const html = TA.render(c, T.st);
  const box = html.slice(html.indexOf('1코트 순서'));
  assert.ok(!/양갈비·닭갈비/.test(box.split('</ol>')[0]), '조 이름 없음');
  const rows = [...box.split('</ol>')[0].matchAll(/<li class="([^"]*)"[^>]*data-m="([^"]+)"/g)].map(x => [x[2], x[1]]);
  assert.deepStrictEqual(rows.map(r => r[0]), [q[1], ...q.slice(2), q[0]], '진행 중 맨 위 · 남은 경기 · 끝난 경기 맨 아래');
  assert.ok(/\bplaying\b/.test(rows[0][1]) && /\bdone\b/.test(rows[rows.length - 1][1]));
  const r2 = box.slice(box.indexOf('data-m="' + lateRow + '"'), box.indexOf('</li>', box.indexOf('data-m="' + lateRow + '"')));
  assert.ok(/<b class="ta-x out">불가<\/b>/.test(r2), '못 오는 사람 옆 빨간 불가');
  assert.ok(/<b class="ta-x late">불가<\/b>/.test(r2), '늦는 사람도 불가');
  assert.ok(!/바로 가능/.test(r2) && !/data-act="t-l-start"/.test(r2), '못 하는 경기는 바로 가능·보내기 없음');
  const rp = box.slice(box.indexOf('data-m="' + q[1] + '"'), box.indexOf('</li>', box.indexOf('data-m="' + q[1] + '"')));
  assert.ok(!/class="ta-x/.test(rp), '진행 중인 줄엔 사람 표시 없음');
  assert.ok(!/class="ta-x playing">1코트/.test(box.split('</ol>')[0]), '같은 코트에서 뛰는 사람은 표시 안 함');
  const ready = s.matches.filter(m => q.slice(2).includes(m.id) && ![m.a, m.b].some(t => [s.matches.find(x => x.id === q[1]).a, s.matches.find(x => x.id === q[1]).b].includes(t)) && ![m.a, m.b].some(t => s.teams.find(x => x.id === t).e.includes(late)));
  assert.ok(ready.length > 0, '픽스처에 바로 가능한 경기가 있어야 함');
  ready.forEach(m => {
    const r = box.slice(box.indexOf('data-m="' + m.id + '"'), box.indexOf('</li>', box.indexOf('data-m="' + m.id + '"')));
    assert.ok(/바로 가능/.test(r) && new RegExp('data-act="t-l-start" data-m="' + m.id + '" data-c="2"').test(r) && /data-c="3"/.test(r), m.id + ' 빈 2·3코트로 시작');
  });
});

console.log('12/14 리그 핸디');
function HC() {
  const s = SETUP();
  s.groups = [{ id: '1', name: '2시드', format: 'league', target: 21, poTarget: 21, handicap: 0, court: 3, kindH: { MW: 5, MX: 3, XW: 3 } }];
  s.teams = [{ id: '1t1', group: '1', e: ['e1', 'e2'], name: null }, { id: '1t2', group: '1', e: ['e3', 'e4'], name: null }, { id: '1t3', group: '1', e: ['e5', 'e6'], name: null }];
  s.matches = Tourney.groupMatches(s);
  return s;
}
const mOf = (s, x, y) => s.matches.find(m => (m.a === x && m.b === y) || (m.a === y && m.b === x));
const startOf = (m, tid) => m.a === tid ? m.start_a : m.start_b;
test('setTeamOpt: 팀 종류(남복·여복·혼복)·고정 핸디(-15~+15)를 바꾸면 아직 안 한 리그 경기 시작 점수가 다시 계산됨, 잘못된 값은 무시', () => {
  const f = need('setTeamOpt');
  let s = HC();
  s = f(s, {}, '1t1', 'kind', 'M'); s = f(s, {}, '1t2', 'kind', 'W');
  assert.strictEqual(startOf(mOf(s, '1t1', '1t2'), '1t2'), 5, '남복 vs 여복 → 여복 5점');
  s = f(s, {}, '1t3', 'hcap', '-3');
  assert.strictEqual(startOf(mOf(s, '1t3', '1t1'), '1t1'), 3, '-3 팀의 상대가 3점');
  const live = { [mOf(s, '1t1', '1t2').id]: { status: 'playing' } };
  const s2 = f(s, live, '1t2', 'kind', 'X');
  assert.strictEqual(startOf(mOf(s2, '1t1', '1t2'), '1t2'), 5, '시작한 경기는 그대로');
  assert.strictEqual(f(s, {}, '1t1', 'kind', 'Z').teams[0].kind, 'M', '모르는 종류 무시');
  assert.strictEqual(f(s, {}, '1t1', 'hcap', '20').teams[0].hcap || 0, 0, '범위 밖 무시');
  assert.strictEqual(f(s, {}, '1t1', 'hcap', '+9').teams[0].hcap, 9);
  assert.strictEqual(f(s, {}, '1t1', 'kind', '').teams[0].kind, null, '종류 지우기');
});
test('setGroup: 종류 핸디(kh_MW·kh_MX·kh_XW, 0~15)를 바꾸면 시작 점수 다시 계산', () => {
  let s = HC();
  s = TA.setTeamOpt(s, {}, '1t1', 'kind', 'M'); s = TA.setTeamOpt(s, {}, '1t2', 'kind', 'W');
  s = TA.setGroup(s, '1', 'kh_MW', '7', {});
  assert.strictEqual(s.groups[0].kindH.MW, 7);
  assert.strictEqual(startOf(mOf(s, '1t1', '1t2'), '1t2'), 7);
  assert.strictEqual(TA.setGroup(s, '1', 'kh_MW', '99', {}).groups[0].kindH.MW, 7, '범위 밖 무시');
});
test('화면: 페어 단계 팀마다 종류·핸디 칸, 조 단계 종류 핸디 칸, 대진 목록에 "5:0 시작"', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.done = { 1: true, 2: true, 3: true, 4: true }; A.t.setup = TA.setTeamOpt(TA.setTeamOpt(Object.assign(HC(), { entrants: SETUP().entrants }), {}, '1t1', 'kind', 'M'), {}, '1t2', 'kind', 'W');
  A.open = { 3: true, 4: true, 5: true }; A.gsel = '1'; A.showM = { 1: true };
  const html = TA.render(c, T.st);
  assert.ok(/id="ta-tk-1t1"/.test(html) && /id="ta-th-1t1"/.test(html), '팀 종류·핸디 칸');
  assert.ok(/id="ta-kh-1-MW"[^>]*value="5"/.test(html), '종류 핸디 칸');
  assert.ok(/5:0 시작|0:5 시작/.test(html), '대진 목록 시작 점수');
  T.onInput({ target: { id: 'ta-th-1t3', value: '-3' } });
  assert.strictEqual(A.t.setup.teams.find(t => t.id === '1t3').hcap, -3);
  T.onInput({ target: { id: 'ta-tk-1t3', value: 'X' } });
  assert.strictEqual(A.t.setup.teams.find(t => t.id === '1t3').kind, 'X');
  T.onInput({ target: { id: 'ta-kh-1-XW', value: '4' } });
  assert.strictEqual(A.t.setup.groups[0].kindH.XW, 4);
  assert.strictEqual(A.dirty, true);
});

console.log('12/16 두 코트 조');
test('setGroup court2: 같이 쓰는 코트를 켜고 끔(기본 코트는 늘 첫째), 기본 코트를 바꾸면 목록에서 정리', () => {
  let s = SETUP(); s.groups[0].court = 3;
  s = TA.setGroup(s, '1', 'court2', '4');
  assert.deepStrictEqual(s.groups[0].courts, [3, 4]);
  s = TA.setGroup(s, '1', 'court2', '4');
  assert.strictEqual(s.groups[0].courts, undefined, '하나만 남으면 courts 지움');
  s = TA.setGroup(TA.setGroup(s, '1', 'court2', '4'), '1', 'court', '4');
  assert.strictEqual(s.groups[0].courts, undefined, '기본 코트를 4로 → 4만');
  assert.strictEqual(TA.setGroup(s, '1', 'court2', '4').groups[0].courts, undefined, '기본 코트는 못 끔');
  s = TA.setGroup(s, '1', 'court2', '1');
  assert.deepStrictEqual(TA.setGroup(s, '1', 'court2', '4').groups[0].courts, [4, 1], '[4,1]에서 기본 코트 4를 눌러도 그대로');
});
test('matchesStale: 두 코트로 바꾸고 대진을 다시 안 만들었으면 다시 만들라고 함', () => {
  let s = TA.buildBracket(SETUP(), {}).setup;
  assert.strictEqual(TA.matchesStale(s), false);
  s = TA.setGroup(s, '1', 'court2', String(s.groups[0].court === 1 ? 2 : 1));
  assert.strictEqual(TA.matchesStale(s), true, '코트가 안 정해진 경기');
  s = TA.buildBracket(s, {}).setup;
  assert.strictEqual(TA.matchesStale(s), false);
});
test('화면: 조 단계 "같이 쓰는 코트" 버튼(2시드 3·4코트), 기본 코트는 못 끔', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.done = { 1: true, 2: true }; A.t.setup.entrants = SETUP().entrants;
  let html = TA.render(c, T.st);
  const hit = html.match(/data-g="2" data-k="court2"[^>]*>/g) || [];
  assert.ok(/data-act="t-a-g" data-g="2" data-k="court2" data-v="4" aria-pressed="true"/.test(html), '2시드 4코트 켜짐: ' + hit.join(' | '));
  assert.ok(/data-act="t-a-g" data-g="2" data-k="court2" data-v="3"[^>]*disabled/.test(html), '기본 코트 버튼은 못 끔');
});

test('관리 화면 조 색은 급수 색(소갈비 초록 g3, 닭갈비 분홍 g4)', () => {
  const c = fakeCtx(); resetT(); T.init(c); TA._reset(); act('t-a-new');
  const A = TA._A(); A.done = { 1: true, 2: true }; A.t.setup.entrants = SETUP().entrants;
  const html = TA.render(c, T.st);
  assert.ok(/class="ta-g" style="--gc: var\(--tq-g3\)"[\s\S]*?id="ta-gname-2"/.test(html), '2번째 조(소갈비) 초록');
  assert.ok(/class="ta-g" style="--gc: var\(--tq-g4\)"[\s\S]*?id="ta-gname-3"/.test(html), '3번째 조(닭갈비) 분홍');
});

Promise.all(pending).then(() => { console.log(`\n${passed} passed`); process.exit(); });
