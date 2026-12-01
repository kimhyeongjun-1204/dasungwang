// 뚱뚱배 경기 날 화면(tourney_live.js) 테스트 (node tlive.test.js)
// 경기 진행·점수 고치기·심판 점수판·빔프로젝터·전자 점수판의 계산(순수 함수)과 화면 핵심(버튼·숨김 조건)
const assert = require('assert');

let passed = 0, failed = 0;
const pending = [];
let chain = Promise.resolve();   // TApp 상태를 같이 쓰니 하나씩 차례로
function test(name, fn) {
  pending.push(chain = chain.then(fn).then(
    () => { passed++; console.log('  ok  ' + name); },
    e => { failed++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); process.exitCode = 1; }));
}
global.window = global.window || {};
global.window.scrollTo = () => { };
global.document = global.document || { visibilityState: 'visible', getElementById: () => null };
global.location = global.location || { hash: '' };
global.window.Tourney = require('./tourney.js');
global.Tourney = global.window.Tourney;
global.TApp = require('./tourney_app.js');
const TA = global.TApp;
let TL = null;
try { TL = require('./tourney_live.js'); } catch (e) { console.log('  (tourney_live.js 불러오기 실패: ' + e.message + ')'); }
const NOW0 = Date.parse('2026-12-18T10:00:00Z');
if (TL) TL.clock = () => NOW0;   // 경과 분·방금 끝남은 화면 시계로
function need(name) { if (!TL || typeof TL[name] !== 'function') throw new Error(name + ' 없음'); return TL[name]; }

const NAMES = ['', '강하나', '김둘', '이셋', '박넷', '최다섯', '정여섯', '윤일곱', '장여덟', '임아홉', '한열', '오열하나', '서열둘'];
const PM = {}; NAMES.forEach((n, i) => { if (i) PM['p' + i] = { id: 'p' + i, name: n, grade: '소갈비', active: true }; });

// 진행 상태 표(ms) → 서버 줄(ISO) — refreshLive가 다시 읽을 때
const rows = live => Object.keys(live).map(k => Object.assign({ match_id: k }, live[k], {
  started_at: live[k].started_at ? new Date(live[k].started_at).toISOString() : null, finished_at: live[k].finished_at ? new Date(live[k].finished_at).toISOString() : null }));
function fakeCtx(o) {
  o = o || {};
  const calls = [], toasts = [];
  const remote = {
    tournaments: () => Promise.resolve(o.list || []),
    tLive: tid => { calls.push(['tLive', tid]); return Promise.resolve(rows(o.live || mkLive())); },
    availability: d => { calls.push(['availability', d]); return Promise.resolve(o.avail || []); },
    watchTourney: tid => ({ live: () => true, stop() { } }),
    tAction: (tok, tid, mid, act, opt) => {
      calls.push(['tAction', tok, tid, mid, act, Object.assign({}, opt)]);
      if (o.fail) return Promise.reject({ code: o.fail });
      const row = typeof o.row === 'function' ? o.row(mid, act, opt) : o.row;
      return Promise.resolve(row === undefined ? { match_id: mid, status: 'playing', court: 1, score_a: 1, score_b: 0, version: 3 } : row);
    },
    adminSetAvailability: (tok, d, pid, s, min) => { calls.push(['adminSetAvailability', tok, d, pid, s, min]); return Promise.resolve(null); },
  };
  const ui = Object.assign({ tab: 'ddb', admin: false, op: false, me: 'p3' }, o.ui || {});
  return {
    calls, toasts, ui,
    remote: () => remote, token: () => o.token || null, member: () => ({ ok: true, token: 'mtok' }),
    render() { calls.push(['render']); }, toast(m) { toasts.push(m); }, adminExpired() { calls.push(['expired']); },
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    md: d => { const p = d.split('-'); return (+p[1]) + '/' + (+p[2]); }, today: () => '2026-12-18',
    pm: () => PM, ls: { get: () => null, set() { } },
    gradeCh: { '캐비어': 'cv', '랍스터': 'lb', '소갈비': 'bf', '양갈비': 'lm', '돼지갈비': 'pk', '닭갈비': 'ck' },
  };
}
const NOW = Date.parse('2026-12-18T10:00:00Z');   // KST 19:00
function mkSetup() {
  const entrants = [], teams = [];
  for (let i = 1; i <= 12; i++) entrants.push({ id: 'e' + i, player_id: 'p' + i, guest: null, arrive: null });
  [['1t1', 'e1', 'e2'], ['1t2', 'e3', 'e4'], ['1t3', 'e5', 'e6'], ['2t1', 'e7', 'e8'], ['2t2', 'e9', 'e10'], ['2t3', 'e11', 'e12']]
    .forEach(([id, a, b]) => teams.push({ id, group: id[0], e: [a, b], name: null }));
  const m = (id, g, no, a, b, x) => Object.assign({ id, group: g, stage: 'league', no, a, b, start_a: 0, start_b: 0, target: 21 }, x || {});
  return {
    groups: [{ id: '1', name: '1시드 랍스터', format: 'league', target: 21, court: 1 }, { id: '2', name: '2시드 소갈비', format: 'league', target: 21, court: 2 }],
    entrants, teams,
    matches: [m('1-1', '1', 1, '1t1', '1t2'), m('1-2', '1', 2, '1t1', '1t3'), m('1-3', '1', 3, '1t2', '1t3'),
      m('2-1', '2', 1, '2t1', '2t2'), m('2-2', '2', 2, '2t1', '2t3'), m('2-3', '2', 3, '2t2', '2t3')],
  };
}
// 1-1: 1코트 30분째 21:15(끝낼 수 있음), 2-1: 2분 전 끝남, p5 늦음(19:10까지)
function mkLive() {
  return {
    '1-1': { status: 'playing', court: 1, score_a: 21, score_b: 15, referee: 'p3', version: 37, started_at: NOW - 30 * 60e3, finished_at: null },
    '2-1': { status: 'done', court: null, played_court: 2, score_a: 21, score_b: 10, referee: null, version: 30, started_at: NOW - 25 * 60e3, finished_at: NOW - 2 * 60e3 },
  };
}
const AWAY = { p5: { status: 'late', until: NOW + 10 * 60e3 } };
const TOUR = () => ({ id: 't1', name: '송년 뚠뚠배', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', setup: mkSetup(), rev: 1 });
function reset() { const s = TA.st; s.list = null; s.tid = null; s.live = {}; s.away = {}; s.view = null; s.ref = null; s.busy = {}; s.err = ''; s.back = null; if (TL && TL.A) TL.resetState(); }
function open(o) {
  reset(); const c = fakeCtx(o); TA.init(c);
  TA.st.list = [TOUR()]; TA.st.tid = 't1'; TA.st.live = o && o.live || mkLive(); TA.st.away = o && o.away || AWAY;
  return c;
}
const el = attrs => ({ getAttribute: k => (k in attrs ? attrs[k] : null), value: attrs.value });
const tick = () => new Promise(r => setTimeout(r, 0));

console.log('tourney_live.js — 계산');
test('stageLabel: 리그는 N번째, 플레이오프는 4강·결승·3·4위전', () => {
  const f = need('stageLabel');
  assert.strictEqual(f({ stage: 'league', no: 7 }), '7번째');
  assert.strictEqual(f({ stage: 'sf', no: 13 }), '4강');
  assert.strictEqual(f({ stage: 'final' }), '결승');
  assert.strictEqual(f({ stage: 'third' }), '3·4위전');
});
test('teamName: 회원은 명단 이름, 게스트는 그 이름, 팀 이름이 있으면 그것', () => {
  const f = need('teamName'), s = mkSetup();
  assert.strictEqual(f(s, PM, '1t1'), '강하나·김둘');
  s.entrants[0] = { id: 'e1', player_id: null, guest: '손님' };
  assert.strictEqual(f(s, PM, '1t1'), '손님·김둘');
  s.teams[0].name = '번개';
  assert.strictEqual(f(s, PM, '1t1'), '번개');
});
test('elapsedMin·isLong: 시작부터 분(내림), 25분 넘으면(25분은 아님) 오래 걸림', () => {
  const e = need('elapsedMin'), L = need('isLong');
  assert.strictEqual(e({ started_at: NOW - 9.9 * 60e3 }, NOW), 9);
  assert.strictEqual(e({ started_at: null }, NOW), null);
  assert.strictEqual(e({ started_at: NOW + 60e3 }, NOW), 0, '기기 시계가 늦어도 음수 아님');
  assert.strictEqual(L({ started_at: NOW - 25 * 60e3 }, NOW), false);
  assert.strictEqual(L({ started_at: NOW - 26 * 60e3 }, NOW), true);
  assert.strictEqual(L({ started_at: null }, NOW), false);
});
test('awayText: 늦음(시각까지) · 늦음 · 레슨 · 못 옴 (시각은 KST)', () => {
  const f = need('awayText');
  assert.strictEqual(f('late', Date.parse('2026-12-18T08:50:00Z')), '늦음(17:50까지)');
  assert.strictEqual(f('late', null), '늦음');
  assert.strictEqual(f('away', null), '레슨');
  assert.strictEqual(f('out', null), '못 옴');
});
test('whyLines: 코트에서 뛰는 팀은 \'N코트에서 뛰는 중\', 자리 비움은 이름 + 이유', () => {
  const f = need('whyLines'), s = mkSetup();
  const b = Tourney.tBoard(s, mkLive(), AWAY, { courts: [1, 2, 3], now: NOW, restMs: 5 * 60e3 });
  const x = b.blocked.find(y => y.m.id === '1-2');
  assert.deepStrictEqual(f(x, s, PM), ['강하나·김둘 1코트에서 뛰는 중', '최다섯 늦음(19:10까지)']);
  const dup = { m: s.matches[0], why: [{ kind: 'away', player: 'p1', status: 'out', until: null }, { kind: 'away', player: 'p1', status: 'out', until: null }] };
  assert.deepStrictEqual(f(dup, s, PM), ['강하나 못 옴'], '같은 문구는 한 번');
});
test('progressModel: 코트 칸(경과 분·오래 걸림·끝낼 수 있나), 빈 코트 추천은 기본 코트 시드 먼저·사람 겹치면 다음', () => {
  const f = need('progressModel'), s = mkSetup();
  const p = f(s, mkLive(), AWAY, { courts: [1, 2, 3], now: NOW });
  assert.deepStrictEqual(p.cards.map(c => [c.no, c.m && c.m.id, c.min, c.long, c.canFinish]), [[1, '1-1', 30, true, true], [2, null, null, false, false], [3, null, null, false, false]]);
  assert.deepStrictEqual(p.board.ready.map(r => r.m.id), ['2-2', '2-3']);
  assert.strictEqual(p.cards[1].suggest && p.cards[1].suggest.id, '2-2', '2코트는 2시드 맨 위');
  assert.strictEqual(p.cards[2].suggest, null, '2-3은 2-2와 2t3이 겹쳐 같이 못 넣음');
  // 1코트가 비면: 1코트엔 1시드 경기(번호 같으면 기본 코트 시드), 3코트엔 나머지 맨 위
  const live2 = mkLive(); delete live2['1-1'];
  const p2 = f(s, live2, {}, { courts: [1, 2, 3], now: NOW });
  assert.strictEqual(p2.cards[0].suggest.id, '1-1');
  assert.strictEqual(p2.cards[1].suggest.id, '2-2');
  assert.strictEqual(p2.cards[2].suggest, null, '남은 경기(1-2·1-3·2-3)는 모두 1·2코트 추천과 사람이 겹침');
  const used = [p2.cards[0].suggest, p2.cards[1].suggest, p2.cards[2].suggest].filter(Boolean).map(m => m.id);
  assert.strictEqual(new Set(used).size, used.length, '같은 경기를 두 코트에 추천 안 함');
});
test('pickSuggest: 기본 코트 시드는 맨 위 번호와 같을 때만 먼저(번호가 더 크면 맨 위 경기)', () => {
  const f = need('pickSuggest'), s = mkSetup();
  const ready = [{ m: s.matches[0] }, { m: s.matches[4] }];   // 1-1(no1), 2-2(no2)
  assert.strictEqual(f(s, ready, 2, {}).id, '1-1', '2시드 경기는 번호가 커서 맨 위 1-1');
  assert.strictEqual(f(s, [{ m: s.matches[0] }, { m: s.matches[3] }], 2, {}).id, '2-1', '번호 같으면 2코트 기본 시드');
  assert.strictEqual(f(s, ready, 1, { e1: 1 }).id, '2-2', '이미 추천한 사람과 겹치면 건너뜀');
  assert.strictEqual(f(s, [], 1, {}), null);
});
test('canFinish: 한쪽만 목표 점수일 때만', () => {
  const f = need('canFinish'), m = { target: 21, start_a: 0, start_b: 0 };
  assert.strictEqual(f(m, { score_a: 21, score_b: 19 }), true);
  assert.strictEqual(f(m, { score_a: 20, score_b: 19 }), false);
  assert.strictEqual(f(m, null), false);
});
test('foldPending: 서버 점수 위에 아직 안 간 누름을 applyPoint로 (목표 넘지 않음, 시작 점수 밑으로 안 감)', () => {
  const f = need('foldPending'), m = { target: 21, start_a: 3, start_b: 0 };
  assert.deepStrictEqual(f(m, { score_a: 5, score_b: 3 }, [{ side: 'a', delta: 1 }, { side: 'b', delta: 1 }]), { score_a: 6, score_b: 4 });
  assert.deepStrictEqual(f(m, { score_a: 3, score_b: 0 }, [{ side: 'a', delta: -1 }]), { score_a: 3, score_b: 0 });
  assert.deepStrictEqual(f(m, { score_a: 20, score_b: 0 }, [{ side: 'a', delta: 1 }, { side: 'a', delta: 1 }]), { score_a: 21, score_b: 0 });
});
test('refModel: 심판 없음→claim, 내가 심판→누르기, 남이 심판→보기 전용, 목표 점수→끝낼지 묻기, 끝남→결과', () => {
  const f = need('refModel'), m = { target: 21, start_a: 0, start_b: 0 };
  const L = (o) => Object.assign({ status: 'playing', court: 1, score_a: 5, score_b: 3, referee: null }, o);
  assert.strictEqual(f(m, null, { me: 'p3', entrant: true }).mode, 'none');
  assert.strictEqual(f(m, L(), { me: 'p3', entrant: true }).mode, 'claim');
  assert.strictEqual(f(m, L(), { me: 'p3', entrant: false, staff: false }).mode, 'view', '참가자 아니면 보기만');
  assert.strictEqual(f(m, L(), { me: 'p2', staff: true }).mode, 'claim', '돼장·도우미도 맡을 수 있음');
  const mine = f(m, L({ referee: 'p3' }), { me: 'p3', entrant: true });
  assert.strictEqual(mine.mode, 'mine');
  assert.deepStrictEqual([mine.plus.a, mine.plus.b, mine.minus.a, mine.minus.b, mine.ask], [true, true, true, true, false]);
  const other = f(m, L({ referee: 'p4' }), { me: 'p3', entrant: true });
  assert.strictEqual(other.mode, 'view'); assert.strictEqual(other.referee, 'p4');
  assert.deepStrictEqual([other.plus.a, other.minus.b], [false, false]);
  const at = f(m, L({ referee: 'p3', score_a: 21, score_b: 7 }), { me: 'p3' });
  assert.deepStrictEqual([at.ask, at.plus.a, at.plus.b, at.minus.a, at.canFinish], [true, false, false, true, true]);
  assert.strictEqual(at.lead, 'a');
  assert.strictEqual(f(m, L({ referee: 'p3', score_a: 21, score_b: 7, version: 9 }), { me: 'p3', dismissed: '21:7' }).ask, false, '취소하면 같은 점수에선 다시 안 물음');
  const h = f({ target: 21, start_a: 3, start_b: 0 }, L({ referee: 'p3', score_a: 3, score_b: 0 }), { me: 'p3' });
  assert.deepStrictEqual([h.minus.a, h.minus.b], [false, false], '핸디 시작 점수 밑으로 못 내림');
  const p = f(m, L({ referee: 'p3', score_a: 20, score_b: 3 }), { me: 'p3', pending: [{ side: 'a', delta: 1 }] });
  assert.deepStrictEqual([p.a, p.b, p.ask, p.canFinish], [21, 3, true, false], '보내는 중이면 끝내기는 서버 반영 뒤');
  const p2 = f(m, L({ referee: 'p3', score_a: 21, score_b: 3 }), { me: 'p3', pending: [{ side: 'a', delta: -1 }] });
  assert.deepStrictEqual([p2.a, p2.ask, p2.canFinish], [20, false, false], '서버는 21점이어도 −1 보내는 중이면 끝내기 막힘');
  const d = f(m, L({ status: 'done', court: null, score_a: 15, score_b: 21 }), { me: 'p3' });
  assert.strictEqual(d.mode, 'done'); assert.strictEqual(d.winner, 'b');
});
test('nextFor: 그 코트가 기본인 시드의 아직 안 한 경기 중 번호가 가장 작은 것', () => {
  const f = need('nextFor'), s = mkSetup(), live = mkLive();
  assert.strictEqual(f(s, live, 1).id, '1-2');
  assert.strictEqual(f(s, live, 2).id, '2-2');
  assert.strictEqual(f(s, live, 3), null, '3코트가 기본인 시드 없음');
});
test('tvModel: 코트마다 진행 중 경기·다음 경기, 시드마다 순위·끝난 경기 수', () => {
  const f = need('tvModel'), t = TOUR();
  const v = f(t, mkLive(), NOW);
  assert.deepStrictEqual(v.courts.map(c => [c.no, c.m && c.m.id, c.next && c.next.id]), [[1, '1-1', '1-2'], [2, null, '2-2'], [3, null, null]]);
  assert.strictEqual(v.groups.length, 2);
  assert.deepStrictEqual([v.groups[1].done, v.groups[1].total], [1, 3]);
  assert.strictEqual(v.groups[1].rows[0].team, '2t1');
  assert.strictEqual(v.groups[1].rows[0].w, 1);
});
test('boardModel: 그 코트 진행 중 경기, 없으면 다음 경기', () => {
  const f = need('boardModel'), t = TOUR();
  const b1 = f(t, mkLive(), 1);
  assert.strictEqual(b1.m.id, '1-1'); assert.strictEqual(b1.L.score_a, 21);
  const b2 = f(t, mkLive(), 2);
  assert.strictEqual(b2.m, null); assert.strictEqual(b2.next.id, '2-2');
  assert.strictEqual(f(t, mkLive(), 9).next, null);
});
test('scoreErrText: finalScoreError 코드 → 문구 (목표 점수·핸디 시작 점수 넣어서)', () => {
  const f = need('scoreErrText');
  assert.ok(/듀스 없이 21점/.test(f('over_target', { target: 21 }, 22, 20)));
  assert.ok(/3점부터/.test(f('below_start', { target: 21, start_a: 3 }, 2, 21)));
  assert.ok(/한쪽만 21점/.test(f('no_winner', { target: 21 }, 20, 19)));
  assert.ok(/한쪽만 21점/.test(f('both_target', { target: 21 }, 21, 21)));
  assert.strictEqual(f(null, { target: 21 }, 21, 3), '');
});

// 12/1 바뀐 요구사항 모양: 1~4시드 각 5팀 풀리그(시드당 10경기, 총 40경기), 코트 3면(4시드는 3코트 같이 씀) — 가짜 서버 MOCK_TOURNEY=live와 같은 꼴
function mkBig() {
  const setup = { groups: [], entrants: [], teams: [], matches: [] };
  let k = 0;
  ['랍스터', '소갈비', '양갈비', '닭갈비'].forEach((nm, gi) => {
    const id = String(gi + 1);
    setup.groups.push({ id, name: id + '시드 ' + nm, format: 'league', target: 21, court: gi < 3 ? gi + 1 : 3 });
    for (let i = 0; i < 5; i++) {
      const e = [];
      for (let j = 0; j < 2; j++) { k++; setup.entrants.push({ id: 'e' + k, player_id: 'q' + k, guest: null, arrive: null }); e.push('e' + k); }
      setup.teams.push({ id: id + 't' + (i + 1), group: id, e, name: null });
    }
  });
  setup.matches = Tourney.groupMatches(setup, { slotMinutes: 15 });
  const live = {}, first = g => setup.matches.filter(m => m.group === g).sort((x, y) => x.no - y.no);
  ['1', '2', '3', '4'].forEach((g, i) => { live[first(g)[0].id] = { status: 'done', court: null, score_a: 21, score_b: 10 + i, version: 30, started_at: NOW - 40 * 60e3, finished_at: NOW - 20 * 60e3 }; });
  live[first('1')[1].id] = { status: 'playing', court: 1, score_a: 14, score_b: 11, referee: null, version: 26, started_at: NOW - 8 * 60e3 };
  live[first('2')[1].id] = { status: 'playing', court: 2, score_a: 9, score_b: 12, referee: null, version: 22, started_at: NOW - 8 * 60e3 };
  return { setup, live };
}
test('40경기 모양(4시드×5팀, 코트 3): 빈 3코트엔 3시드 2번째 추천, 바로 가능 번호 순, 빔은 시드 4칸×5줄', () => {
  const { setup, live } = mkBig();
  assert.strictEqual(setup.matches.length, 40);
  const p = need('progressModel')(setup, live, {}, { courts: [1, 2, 3], now: NOW });
  assert.deepStrictEqual(p.cards.map(c => !!c.m), [true, true, false]);
  const sg = p.cards[2].suggest;
  assert.ok(sg && sg.group === '3' && sg.no === 2, '3코트 추천: 번호 가장 작은 2번째 중 3코트가 기본인 3시드 먼저 (' + (sg && sg.id) + ')');
  const nos = p.board.ready.map(r => r.m.no);
  assert.deepStrictEqual(nos, nos.slice().sort((a, b) => a - b), '바로 가능은 번호 오름차순');
  assert.ok(p.board.blocked.every(x => x.why.length), '지금 못 함은 모두 이유가 있음');
  const T = TOUR(); T.setup = setup;
  const v = need('tvModel')(T, live);
  assert.deepStrictEqual(v.groups.map(g => [g.rows.length, g.total, g.done]), [[5, 10, 1], [5, 10, 1], [5, 10, 1], [5, 10, 1]]);
  assert.deepStrictEqual(v.courts.map(c => c.next && c.next.group), ['1', '2', '3'], '3코트 다음은 3·4시드 중 번호 작은 것(같으면 3시드)');
  reset(); const c = fakeCtx({ ui: { me: null } }); TA.init(c);
  TA.st.list = [T]; TA.st.tid = 't1'; TA.st.live = live; TA.st.away = {};
  const html = TL.views.tv(c, TA.st);
  assert.strictEqual((html.match(/class="tlv-st\b/g) || []).length, 4);
  assert.strictEqual((html.match(/<tr><td class="num">/g) || []).length, 20, '시드마다 5팀');
  assert.ok(/1\/10 경기 끝/.test(html));
});

console.log('tourney_live.js — 화면');
test('경기 진행: 회원은 못 봄, 돼장·도우미는 코트 칸·오래 걸림·빈 코트 넣기·바로 가능·지금 못 함 이유', () => {
  let c = open({ ui: { op: false } });
  let html = TL.views.progress(c, TA.st);
  assert.ok(/돼장·도우미만/.test(html) && !/t-l-start/.test(html), '회원은 진행 화면 X');
  c = open({ ui: { op: true }, token: 'op' });
  html = TL.views.progress(c, TA.st);
  assert.ok(/class="tl-court[^"]*\blong\b/.test(html) && /오래 걸림/.test(html), '30분째 1코트 노란색');
  assert.ok(/30분째/.test(html));
  assert.ok(/data-act="t-l-start" data-m="2-2" data-c="2"/.test(html), '2코트 추천 넣기');
  assert.ok(!/data-act="t-l-start"[^>]*data-c="3"/.test(html), '3코트는 추천 없음');
  assert.ok(/data-act="t-l-pick" data-m="2-2"/.test(html) && /data-act="t-l-pick" data-m="2-3"/.test(html));
  assert.ok(html.indexOf('data-m="2-2"', html.indexOf('t-l-pick')) < html.indexOf('data-act="t-l-pick" data-m="2-3"'), '번호 오름차순');
  assert.ok(/방금 끝남/.test(html), '2t1은 2분 전에 끝남 → 작은 칩');
  assert.ok(/강하나·김둘 1코트에서 뛰는 중/.test(html) && /최다섯 늦음\(19:10까지\)/.test(html));
  assert.ok(/data-act="t-l-ref" data-m="1-1"/.test(html), '점수판 열기');
  assert.ok(/data-act="t-l-fin-ask" data-m="1-1"/.test(html), '21:15는 끝내기 가능');
  assert.ok(/data-act="t-l-cancel-ask" data-m="1-1"/.test(html));
  TA.st.live['1-1'].score_a = 20;
  html = TL.views.progress(c, TA.st);
  assert.ok(!/data-act="t-l-fin-ask"/.test(html), '점수가 규칙에 안 맞으면 끝내기 숨김');
});
test('경기 진행: 경기 누르면 빈 코트 고르기(빈 코트만 누를 수 있음, 기본 코트 표시) → start', async () => {
  const c = open({ ui: { op: true }, token: 'op' });
  TA.onAct('t-l-pick', el({ 'data-m': '2-3' }), {});
  const html = TL.views.progress(c, TA.st);
  const btn = n => (html.match(new RegExp('<button[^>]*data-act="t-l-start" data-m="2-3" data-c="' + n + '"[^>]*>[\\s\\S]*?</button>')) || [''])[0];
  assert.ok(btn(1) && / disabled/.test(btn(1)), '1코트는 경기 중 → 막힘');
  assert.ok(btn(2) && !/ disabled/.test(btn(2)) && /기본/.test(btn(2)), '2코트는 2시드 기본');
  assert.ok(btn(3) && !/ disabled/.test(btn(3)) && !/기본/.test(btn(3)));
  TA.onAct('t-l-start', el({ 'data-m': '2-3', 'data-c': '3' }), {});
  await tick();
  const call = c.calls.find(x => x[0] === 'tAction');
  assert.deepStrictEqual([call[1], call[3], call[4], call[5].court], ['op', '2-3', 'start', 3]);
  assert.strictEqual(TL.A.pick, null, '넣으면 고르기 닫힘');
});
test('경기 진행: 코트에서 빼기는 한 번 더 묻고 cancel, 끝내기도 묻고 finish', async () => {
  const c = open({ ui: { op: true }, token: 'op', row: null });
  TA.onAct('t-l-cancel-ask', el({ 'data-m': '1-1' }), {});
  let html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-cancel" data-m="1-1"/.test(html) && /data-act="t-l-ask-no"/.test(html));
  assert.ok(!c.calls.some(x => x[0] === 'tAction'), '묻기 전엔 안 보냄');
  TA.onAct('t-l-cancel', el({ 'data-m': '1-1' }), {});
  await tick();
  assert.strictEqual(c.calls.find(x => x[0] === 'tAction')[4], 'cancel');
  const c2 = open({ ui: { op: true }, token: 'op', row: { match_id: '1-1', status: 'done', court: null, score_a: 21, score_b: 15, version: 38 } });
  TA.onAct('t-l-fin-ask', el({ 'data-m': '1-1' }), {});
  html = TL.views.progress(c2, TA.st);
  assert.ok(/data-act="t-l-fin" data-m="1-1"/.test(html));
  TA.onAct('t-l-fin', el({ 'data-m': '1-1' }), {});
  await tick();
  assert.strictEqual(c2.calls.find(x => x[0] === 'tAction')[4], 'finish');
});
test('경기 진행: 완료는 접혀 있고 펼치면 점수 고치기 → score 화면, 점수판 열기는 돌아올 곳을 기억', () => {
  const c = open({ ui: { op: true }, token: 'op' });
  TA.st.view = 'progress';
  let html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-done"/.test(html) && !/data-act="t-l-edit"/.test(html), '처음엔 접힘');
  TA.onAct('t-l-done', el({}), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-edit" data-m="2-1"/.test(html));
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  assert.strictEqual(TA.st.view, 'score'); assert.strictEqual(TL.A.editMatch, '2-1');
  assert.deepStrictEqual([TL.A.ea, TL.A.eb], [21, 10], '지금 점수로 채움');
  TA.st.view = 'progress';
  TA.onAct('t-l-ref', el({ 'data-m': '1-1' }), {});
  assert.strictEqual(TA.st.view, 'ref'); assert.strictEqual(TA.st.ref, '1-1'); assert.strictEqual(TA.st.back, 'progress');
});
test('경기 진행: 자리 비움 — 참가자 골라 늦음·레슨·못 옴(adminSetAvailability) 뒤 다시 읽기, ×는 here', async () => {
  const c = open({ ui: { op: true }, token: 'op' });
  let html = TL.views.progress(c, TA.st);
  assert.ok(/최다섯/.test(html) && /data-act="t-l-av" data-p="p5" data-st="here"/.test(html), '지금 비운 사람 칩 + ×');
  TA.onAct('t-l-av-add', el({}), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-av-pick" data-p="p1"/.test(html) && !/data-act="t-l-av-pick" data-p="p5"/.test(html), '이미 비운 사람은 목록에서 뺌');
  TA.onAct('t-l-av-pick', el({ 'data-p': 'p1' }), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-av" data-p="p1" data-st="late" data-min="30"/.test(html) && /data-st="away"/.test(html) && /data-st="out"/.test(html));
  TA.onAct('t-l-av', el({ 'data-p': 'p1', 'data-st': 'late', 'data-min': '30' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(c.calls.find(x => x[0] === 'adminSetAvailability').slice(1), ['op', '2026-12-18', 'p1', 'late', 30]);
  assert.ok(c.calls.some(x => x[0] === 'availability'), '저장 뒤 다시 읽기(refreshLive)');
});
test('점수 고치기: 끝난 경기 고르기 → 미리 검사(규칙 안 맞으면 저장 막힘) → edit, 진행 중은 점수판으로', async () => {
  const c = open({ ui: { op: true }, token: 'op', row: { match_id: '2-1', status: 'done', court: null, score_a: 21, score_b: 18, version: 31 } });
  let html = TL.views.score(c, TA.st);
  assert.ok(/data-act="t-l-edit" data-m="2-1"/.test(html), '끝난 경기 목록');
  assert.ok(/data-act="t-l-ref" data-m="1-1"/.test(html) && !/data-act="t-l-edit" data-m="1-1"/.test(html), '진행 중은 점수판으로 안내');
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  TL.A.ea = 22; TL.A.eb = 20;
  html = TL.views.score(c, TA.st);
  assert.ok(/듀스 없이 21점/.test(html) && /data-act="t-l-ed-save"[^>]*disabled/.test(html));
  TA.onAct('t-l-ed-save', el({}), {});   // 막힌 버튼을 어떻게든 눌러도 안 보냄
  await tick();
  assert.ok(!c.calls.some(x => x[0] === 'tAction') && /듀스 없이/.test(c.toasts.join(' ')), '규칙 안 맞으면 저장 요청 없이 안내');
  TA.onAct('t-l-ed-step', el({ 'data-side': 'a', 'data-d': '-1' }), {});
  TA.onAct('t-l-ed-step', el({ 'data-side': 'b', 'data-d': '-1' }), {});
  TA.onAct('t-l-ed-step', el({ 'data-side': 'b', 'data-d': '-1' }), {});
  assert.deepStrictEqual([TL.A.ea, TL.A.eb], [21, 18]);
  html = TL.views.score(c, TA.st);
  assert.ok(!/data-act="t-l-ed-save"[^>]*disabled/.test(html));
  TA.onAct('t-l-ed-save', el({}), {});
  await tick();
  const call = c.calls.find(x => x[0] === 'tAction');
  assert.deepStrictEqual([call[3], call[4], call[5].a, call[5].b], ['2-1', 'edit', 21, 18]);
  assert.strictEqual(TL.A.editMatch, null, '저장하면 목록으로');
});
test('점수 고치기: 이긴 팀 누르면 목표 점수로 채움, 입력칸은 상태에만 담음', () => {
  const c = open({ ui: { op: true }, token: 'op' });
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  TA.onAct('t-l-ed-win', el({ 'data-side': 'b' }), {});
  assert.deepStrictEqual([TL.A.ea, TL.A.eb], [10, 21], '진 팀 점수가 목표면 한 점 아래로');
  const n = c.calls.length;
  TA.onInput({ target: { id: 'tl-ed-a', value: '17' } });
  assert.strictEqual(TL.A.ea, 17);
  assert.ok(!c.calls.slice(n).some(x => x[0] === 'render'), '입력 중엔 다시 그리지 않음');
});
test('심판 점수판: 심판 없고 내가 참가자면 처음 열 때 claim 한 번', async () => {
  const live = mkLive(); live['1-1'].referee = null; live['1-1'].score_a = 5; live['1-1'].score_b = 3;
  const c = open({ live, ui: { me: 'p3' }, row: { match_id: '1-1', status: 'playing', court: 1, score_a: 5, score_b: 3, referee: 'p3', version: 40 } });
  TA.st.ref = '1-1'; TA.st.view = 'ref';
  TL.views.ref(c, TA.st); TL.views.ref(c, TA.st);
  await tick(); await tick();
  const claims = c.calls.filter(x => x[0] === 'tAction' && x[4] === 'claim');
  assert.strictEqual(claims.length, 1);
  assert.strictEqual(claims[0][1], 'mtok', '회원 토큰');
  const html = TL.views.ref(c, TA.st);
  assert.ok(/data-act="t-l-pt" data-side="a" data-d="1"/.test(html) && !/data-act="t-l-pt"[^>]*disabled/.test(html), '이제 누를 수 있음');
  assert.ok(/data-act="t-ref-close"/.test(html));
});
test('심판 점수판: 다른 사람이 심판이면 보기 전용(버튼 막힘, \'심판: 이름\'), 참가자 아니면 claim 안 함', async () => {
  const live = mkLive(); live['1-1'].referee = 'p4'; live['1-1'].score_a = 5;
  let c = open({ live, ui: { me: 'p3' } });
  TA.st.ref = '1-1';
  let html = TL.views.ref(c, TA.st);
  await tick();
  assert.ok(/심판: 박넷/.test(html));
  assert.ok(/data-act="t-l-pt"[^>]*disabled/.test(html) && !/data-act="t-l-pt"(?![^>]*disabled)/.test(html), '모든 점수 버튼 막힘');
  assert.ok(!c.calls.some(x => x[0] === 'tAction'));
  assert.ok(/data-act="t-ref-close"/.test(html));
  live['1-1'].referee = null;
  c = open({ live, ui: { me: 'p99' } });
  TA.st.ref = '1-1';
  TL.views.ref(c, TA.st); await tick();
  assert.ok(!c.calls.some(x => x[0] === 'tAction'), '참가자 아니면 claim 안 함');
});
test('심판 점수판: 누르면 바로 +1(낙관적), 연달아 누르면 차례로 보냄(하나도 안 버림), 이름 맨 위·−1 바깥쪽', async () => {
  const live = mkLive(); Object.assign(live['1-1'], { referee: 'p3', score_a: 5, score_b: 3, version: 10 });
  let ver = 10, sa = 5;
  const c = open({ live, ui: { me: 'p3' }, row: (mid, act, opt) => { assert.strictEqual(opt.version, ver, '그때 version'); ver++; sa += opt.delta; return { match_id: mid, status: 'playing', court: 1, score_a: sa, score_b: 3, referee: 'p3', version: ver }; } });
  TA.st.ref = '1-1';
  TA.onAct('t-l-pt', el({ 'data-side': 'a', 'data-d': '1' }), {});
  TA.onAct('t-l-pt', el({ 'data-side': 'a', 'data-d': '1' }), {});
  let html = TL.views.ref(c, TA.st);
  assert.ok(/<b class="tl-sc num"[^>]*>7<\/b>/.test(html), '서버 답 전에도 7 (5+2)');
  for (let i = 0; i < 6; i++) await tick();
  assert.strictEqual(c.calls.filter(x => x[0] === 'tAction' && x[4] === 'point').length, 2, '두 번 모두 보냄');
  assert.strictEqual(TA.st.live['1-1'].score_a, 7);
  assert.strictEqual(TL.A.queue.length, 0);
  html = TL.views.ref(c, TA.st);
  assert.ok(/class="tl-nm"[^>]*>강하나 · 김둘/.test(html));
  assert.ok(/data-act="t-l-pt" data-side="a" data-d="-1"/.test(html) && /잘못<br>눌렀을 때/.test(html));
});
test('심판 점수판: 실패하면 쌓인 누름을 버리고 서버 점수로 되돌림', async () => {
  const live = mkLive(); Object.assign(live['1-1'], { referee: 'p3', score_a: 5, score_b: 3, version: 10 });
  const c = open({ live, ui: { me: 'p3' }, fail: 'stale' });
  TA.st.ref = '1-1';
  TA.onAct('t-l-pt', el({ 'data-side': 'b', 'data-d': '1' }), {});
  TA.onAct('t-l-pt', el({ 'data-side': 'b', 'data-d': '1' }), {});
  for (let i = 0; i < 6; i++) await tick();
  assert.strictEqual(TL.A.queue.length, 0);
  assert.strictEqual(c.calls.filter(x => x[0] === 'tAction').length, 1, '첫 실패 뒤 나머지는 안 보냄');
  assert.ok(/<b class="tl-sc num"[^>]*>3<\/b>/.test(TL.views.ref(c, TA.st)));
});
test('심판 점수판: 목표 점수면 끝낼지 묻기(−1·취소·끝내기), 끝나면 \'끝났어요\' + 닫기, 코트 바꾸기는 화면만', async () => {
  const live = mkLive(); Object.assign(live['1-1'], { referee: 'p3', score_a: 21, score_b: 15, version: 40 });
  const c = open({ live, ui: { me: 'p3' }, row: { match_id: '1-1', status: 'done', court: null, score_a: 21, score_b: 15, referee: 'p3', version: 41 } });
  TA.st.ref = '1-1';
  let html = TL.views.ref(c, TA.st);
  assert.ok(/class="tl-ask/.test(html) && /data-act="t-l-fin" data-m="1-1"/.test(html) && /data-act="t-l-ask-no"/.test(html) && /data-act="t-l-pt" data-side="a" data-d="-1"[^>]*>[^<]*잘못/.test(html));
  TA.onAct('t-l-ask-no', el({}), {});
  html = TL.views.ref(c, TA.st);
  assert.ok(!/class="tl-ask/.test(html), '취소하면 묻는 줄 닫힘');
  assert.ok(/data-act="t-l-fin-ask" data-m="1-1"/.test(html), '아래 막대 경기 끝내기는 그대로');
  // 코트 바꾸기: 빨강(b)이 왼쪽으로, 서버 요청 없음
  const n = c.calls.filter(x => x[0] === 'tAction').length;
  TA.onAct('t-l-swap', el({}), {});
  html = TL.views.ref(c, TA.st);
  assert.ok(html.indexOf('data-side="b" data-d="1"') < html.indexOf('data-side="a" data-d="1"'), '좌우 바뀜');
  assert.strictEqual(c.calls.filter(x => x[0] === 'tAction').length, n);
  TA.onAct('t-l-fin', el({ 'data-m': '1-1' }), {});
  await tick();
  html = TL.views.ref(c, TA.st);
  assert.ok(/끝났어요/.test(html) && /data-act="t-ref-close"/.test(html) && !/data-act="t-l-pt"/.test(html));
});
test('심판 점수판: 핸디 경기는 시작 점수부터(−1 막힘), 없는 경기면 안내 + 닫기', () => {
  const t = TOUR(); t.setup.matches.push({ id: '1-sf1', group: '1', stage: 'sf', no: 4, a: '1t1', b: '1t2', start_a: 3, start_b: 0, target: 21 });
  const c = open({ ui: { me: 'p3' } });
  TA.st.list = [t];
  TA.st.live['1-sf1'] = { status: 'playing', court: 3, score_a: 3, score_b: 0, referee: 'p3', version: 2, started_at: NOW };
  TA.st.live['1-1'] = undefined; delete TA.st.live['1-1'];
  TA.st.ref = '1-sf1';
  let html = TL.views.ref(c, TA.st);
  assert.ok(/<button[^>]*data-act="t-l-pt" data-side="a" data-d="-1"[^>]*disabled/.test(html), '3:0에서 핸디 팀 −1 막힘');
  assert.ok(/4강/.test(html));
  TA.st.ref = 'nope';
  html = TL.views.ref(c, TA.st);
  assert.ok(/data-act="t-ref-close"/.test(html) && /코트에 들어간 경기가 아니에요/.test(html));
});
test('빔프로젝터: 코트 3칸(점수·다음 경기)과 시드별 순위, 로그인 없이', () => {
  const c = open({ ui: { me: null } });
  const html = TL.views.tv(c, TA.st);
  assert.strictEqual((html.match(/class="tlv-court\b/g) || []).length, 3);
  assert.strictEqual((html.match(/class="tlv-st\b/g) || []).length, 2);
  assert.ok(!/class="tv[-"\s]/.test(html), '회원 보기 화면(tourney_view.css)의 tv- 클래스와 겹치지 않게 tlv-');
  assert.ok(/다음 · 2번째/.test(html), '1코트 다음 경기');
  assert.ok(/>21</.test(html) && />15</.test(html));
  assert.ok(!/data-act="t-l-/.test(html), '누르는 것 없음');
});
test('전자 점수판: #board/1은 그 코트 점수만(누르는 것 없음), 경기 없으면 다음 경기', () => {
  const c = open({ ui: { me: null } });
  location.hash = '#board/1';
  let html = TL.views.board(c, TA.st);
  assert.ok(/tl-board/.test(html) && /class="tl-sc num"[^>]*>21</.test(html) && /class="tl-sc num"[^>]*>15</.test(html));
  assert.ok(!/data-act=/.test(html));
  location.hash = '#board/2';
  html = TL.views.board(c, TA.st);
  assert.ok(/다음 경기/.test(html) && /2번째/.test(html));
  location.hash = '';
});

test('refModel auto: 심판 없을 때 자동으로 맡는 건 참가 회원만, 돼장·도우미는 버튼으로(보기만 열어도 심판 되는 것 막기, 12/1)', () => {
  const f = need('refModel'), m = { target: 21, start_a: 0, start_b: 0 }, L = { status: 'playing', score_a: 3, score_b: 2, referee: null, version: 4 };
  assert.strictEqual(f(m, L, { me: 'p3', entrant: true }).auto, true, '참가 회원은 열면 자동');
  assert.strictEqual(f(m, L, { me: 'p1', staff: true }).auto, false, '도우미는 자동 X');
  assert.strictEqual(f(m, L, { me: 'p1', staff: true, entrant: true }).auto, false, '참가하는 돼장도 자동 X');
  assert.strictEqual(f(m, L, { me: 'p1', staff: true }).mode, 'claim', '맡을 수는 있음');
  assert.strictEqual(f(m, Object.assign({}, L, { referee: 'p3' }), { me: 'p3', entrant: true }).auto, false, '이미 심판 있음');
});
test('refTeam: 심판은 그 코트 직전 경기 이긴 팀(12/1 김형준 — 가장 최근에 끝난 다른 코트 아님). 이 경기 팀·지금 뛰는 팀은 건너뛰고 그 코트 그 전 경기, 코트를 안 주면 시드 기본 코트', () => {
  const f = need('refTeam');
  const S = { groups: [{ id: '1', court: 1 }], teams: ['A', 'B', 'C', 'D', 'E'].map(x => ({ id: x, group: '1', e: [] })), entrants: [],
    matches: [{ id: 'm1', group: '1', a: 'A', b: 'E' }, { id: 'm2', group: '1', a: 'C', b: 'D' }, { id: 'm4', group: '1', a: 'B', b: 'C' }, { id: 'm5', group: '1', a: 'B', b: 'E' }, { id: 'x', group: '1', a: 'A', b: 'D' }] };
  const M = id => S.matches.find(m => m.id === id);
  assert.strictEqual(f(S, {}, M('m4'), 1), null, '그 코트에 끝난 경기 없음');
  const live = { m1: { status: 'done', played_court: 1, score_a: 21, score_b: 15, finished_at: 100 }, m2: { status: 'done', played_court: 2, score_a: 12, score_b: 21, finished_at: 200 } };
  assert.strictEqual(f(S, live, M('m4'), 1), 'A', '1코트 직전(m1) 승자 A — 2코트 m2(D)가 더 최근이어도');
  assert.strictEqual(f(S, live, M('m4'), 2), 'D', '2코트에 넣으면 2코트 직전 승자 D');
  assert.strictEqual(f(S, live, M('m4')), 'A', '코트를 안 주면 시드 기본 코트(1)');
  live.m5 = { status: 'done', played_court: 1, score_a: 21, score_b: 3, finished_at: 300 };
  assert.strictEqual(f(S, live, M('m4'), 1), 'A', '1코트 직전(m5) 승자 B는 이 경기 팀 → 그 전(m1) 승자 A');
  live.x = { status: 'playing', court: 3, played_court: 3, score_a: 0, score_b: 0 };
  assert.strictEqual(f(S, live, M('m4'), 1), null, 'A는 3코트에서 뛰는 중 → 1코트에 다른 후보 없음');
});
test('경기 진행 화면: 심판 없는 코트·바로 가능·추천에 "심판 박강호·최신웅"처럼 직전 경기 이긴 두 사람을 작게', () => {
  const c = open({ ui: { op: true }, token: 'op' });
  const html = TL.views.progress(c, TA.st);
  const want = '심판 ' + PM.p7.name + '·' + PM.p8.name;   // 2-1(2t1 = p7·p8)이 방금 이김 → 2시드 다음 경기 심판
  const hints = [...html.matchAll(/class="tl-refhint[^"]*"[^>]*>([^<]*)</g)].map(x => x[1]);
  assert.ok(hints.includes(want), JSON.stringify(hints));
  // 1코트(1-1)는 점수판 심판(p3)이 이미 있음 → 그 줄은 기존대로 '심판 이름'
  assert.ok(new RegExp('심판 ' + PM.p3.name).test(html));
  // 점수판 심판이 없으면 코트 칸에도 그 코트 직전 승자: 1-1을 2코트에서 하는 중이면 2코트 직전(2-1) 승자 2t1
  const live = mkLive(); live['1-1'].referee = null; live['1-1'].court = 2; live['1-1'].played_court = 2;
  const c2 = open({ ui: { op: true }, token: 'op', live });
  const cref = TL.views.progress(c2, TA.st).match(/class="tl-cref[^"]*">([\s\S]*?)<\/p>/);
  assert.ok(cref && cref[1].includes(want), cref && cref[1]);
  // 1코트에는 끝난 경기가 없으니 1코트에서 하면 추천 없음
  live['1-1'].court = 1; live['1-1'].played_court = 1;
  const c3 = open({ ui: { op: true }, token: 'op', live });
  assert.ok(/심판 아직 없음/.test(TL.views.progress(c3, TA.st).match(/class="tl-cref[^"]*">([\s\S]*?)<\/p>/)[1]));
});
test('리뷰 반영: 빔 순위도 돼장 추첨(lots)을 반영 — 회원 순위 화면과 같게', () => {
  const t = TOUR(); const g = t.setup.groups[0];
  // 1시드 세 팀이 서로 한 번씩 21:19로 이김 → 완전 동률, 추첨 1t3 > 1t1 > 1t2
  const live = { '1-1': { status: 'done', score_a: 21, score_b: 19, finished_at: 1 }, '1-2': { status: 'done', score_a: 19, score_b: 21, finished_at: 2 }, '1-3': { status: 'done', score_a: 21, score_b: 19, finished_at: 3 } };
  g.lots = ['1t3', '1t1', '1t2'];
  const rows = need('tvModel')(t, live).groups[0].rows;
  assert.deepStrictEqual(rows.map(r => r.team + ':' + r.rank), ['1t3:1', '1t1:2', '1t2:3']);
});
test('리뷰 반영: 도착 전 사람은 지금 못 함 이유에 "도착 전(18:10)"', () => {
  const f = need('whyLines');
  const at = Date.parse('2026-12-18T18:10:00+09:00');
  assert.deepStrictEqual(f({ why: [{ kind: 'arrive', entrant: 'e5', at }] }, mkSetup(), PM), [PM.p5.name + ' 도착 전(18:10)']);
});
test('리뷰 반영: 경기 진행은 대회 시작(17:30) 기준 도착 시각을 봄', () => {
  const live = {};
  const c = open({ ui: { op: true }, token: 'op', live, away: {} });
  TA.st.list[0].setup.entrants.find(e => e.id === 'e1').arrive = 120;   // 19:30 도착, 지금(NOW)은 19:00
  const html = TL.views.progress(c, TA.st);
  assert.ok(html.includes(PM.p1.name + ' 도착 전(19:30)'), '1t1 경기는 지금 못 함');
});
test('리뷰 반영: 심판 놓기 — 내가 심판이면 "심판 놓기", 돼장·도우미는 심판이 있으면 "심판 비우기"', () => {
  let c = open({ ui: { me: 'p3' } });   // 1-1 심판 p3
  TA.st.ref = '1-1';
  let html = TL.views.ref(c, TA.st);
  assert.ok(/data-act="t-l-release" data-m="1-1"[^>]*>심판 놓기</.test(html), '내가 심판');
  c = open({ ui: { op: true, me: 'p9' }, token: 'op' }); TA.st.ref = '1-1';
  html = TL.views.ref(c, TA.st);
  assert.ok(/data-act="t-l-release" data-m="1-1"[^>]*>심판 비우기</.test(html), '도우미');
  c = open({ ui: { me: 'p1' } }); TA.st.ref = '1-1';
  assert.ok(!/t-l-release/.test(TL.views.ref(c, TA.st)), '남이 심판인 경기를 보는 회원은 X');
});
test('리뷰 반영: 심판 놓기 누르면 release 요청', async () => {
  const c = open({ ui: { me: 'p3' }, row: (mid, act) => ({ match_id: mid, status: 'playing', court: 1, score_a: 21, score_b: 15, referee: null, version: 38 }) });
  TA.st.ref = '1-1';
  TA.onAct('t-l-release', el({ 'data-m': '1-1' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(c.calls.filter(x => x[0] === 'tAction').map(x => x[4]), ['release']);
  assert.strictEqual(TA.st.live['1-1'].referee, null);
});
Promise.all(pending).then(() => { console.log(`\n${passed} passed` + (failed ? `, ${failed} failed` : '')); process.exit(); });
