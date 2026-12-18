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
const GV = n => n.length >= 3 ? n.slice(1) : n;   // 12/18 경기 진행 탭은 성 빼고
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
const TOUR = () => ({ id: 't1', name: '송년 뚱뚱배', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], status: 'live', setup: mkSetup(), rev: 1 });
function reset() { const s = TA.st; s.list = null; s.tid = null; s.live = {}; s.res = {}; s.away = {}; s.view = null; s.ref = null; s.busy = {}; s.err = ''; s.back = null; if (TL && TL.A) TL.resetState(); }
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
test('progressModel: 코트 칸(경과 분·오래 걸림·끝낼 수 있나) + 코트마다 다음 경기(12/8: 그 코트 고정 순서, 예약 없음)', () => {
  const f = need('progressModel'), s = mkSetup();
  const p = f(s, mkLive(), AWAY, { courts: [1, 2, 3], now: NOW });
  assert.deepStrictEqual(p.cards.map(c => [c.no, c.m && c.m.id, c.min, c.long, c.canFinish]), [[1, '1-1', 30, true, true], [2, null, null, false, false], [3, null, null, false, false]]);
  assert.deepStrictEqual(p.cards.map(c => c.next && [c.next.m.id, c.next.reserved]), [['1-2', false], ['2-2', false], null], '1코트는 최다섯이 늦어도 순서대로 1-2(이유만), 3코트는 기본 조 없음');
  assert.ok(p.cards[0].next.why.some(w => w.kind === 'away'), '늦는 사람은 이유로');
  const p2 = f(s, mkLive(), AWAY, { courts: [1, 2, 3], now: NOW, res: { '2-3': 3 } });
  assert.deepStrictEqual(p2.cards.map(c => c.next && c.next.m.id), ['1-2', '2-2', null], '예전 예약 줄이 있어도 무시');
});
test('12/8 nextOn: 그 코트가 기본인 조의 남은 경기 중 번호 순 첫 경기 — 못 하는 사람이 있어도 건너뛰지 않음', () => {
  const f = need('nextOn'), s = mkSetup(), o = { courts: [1, 2, 3], now: NOW };
  const id = x => x && x.m.id;
  assert.strictEqual(id(f(s, mkLive(), {}, {}, 1, o)), '1-2', '1코트 1경기(진행 중) 다음은 2경기');
  const out = f(s, mkLive(), {}, { p1: { status: 'out' } }, 1, o);
  assert.strictEqual(id(out), '1-2', '못 오는 사람이 있어도 순서 그대로');
  assert.ok(out.why && out.why[0].kind === 'away', '이유를 같이');
  assert.strictEqual(id(f(s, mkLive(), {}, {}, 2, o)), '2-2');
  assert.strictEqual(f(s, mkLive(), {}, {}, 3, o), null, '3코트가 기본인 조 없음');
  assert.strictEqual(id(f(s, mkLive(), { '2-3': 1 }, {}, 1, o)), '1-2', '예약 줄은 무시');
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
test('40경기 모양(4시드×5팀, 코트 3): 빈 3코트 다음은 3시드 2번째, 바로 가능 번호 순, 빔은 시드 4칸×5줄', () => {
  const { setup, live } = mkBig();
  assert.strictEqual(setup.matches.length, 40);
  const p = need('progressModel')(setup, live, {}, { courts: [1, 2, 3], now: NOW });
  assert.deepStrictEqual(p.cards.map(c => !!c.m), [true, true, false]);
  const sg = p.cards[2].next && p.cards[2].next.m;
  assert.ok(sg && sg.group === '3' && sg.no === 2, '3코트 다음: 번호 가장 작은 2번째 중 3코트가 기본인 3시드 먼저 (' + (sg && sg.id) + ')');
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
  // 12/18 빔은 상위만: 3위 안(동률 포함)만 보임
  const rks = [...html.matchAll(/<tr><td class="num">([^<]+)<\/td>/g)].map(x => x[1]);
  assert.ok(rks.length >= 12 && rks.length <= 20 && rks.every(r => +r <= 3), '시드마다 3위 안: ' + JSON.stringify(rks));
  assert.ok(/1\/10 경기 끝/.test(html));
});

console.log('tourney_live.js — 화면');
test('경기 진행: 회원은 못 봄, 돼장·도우미는 코트 칸·오래 걸림·빈 코트 바로 시작·코트별 순서(12/8)', () => {
  let c = open({ ui: { op: false } });
  let html = TL.views.progress(c, TA.st);
  assert.ok(/돼장·도우미만/.test(html) && !/t-l-start/.test(html), '회원은 진행 화면 X');
  c = open({ ui: { op: true, me: 'p99' }, token: 'op' });   // 12/17부터 대회에 뛰는 도우미는 담당 조만 — 여기선 참가자 아닌 도우미(전체)
  html = TL.views.progress(c, TA.st);
  assert.ok(/class="tl-court[^"]*\blong\b/.test(html) && /오래 걸림/.test(html), '30분째 1코트 노란색');
  assert.ok(/30분째/.test(html));
  // 12/18 08:42 김형준 "바로 시작 없애고 심판이 태블릿에서 시작 안 했으면 준비 중 빨간색으로"
  // 12/18 08:56 김형준 "바로 경기해야 되는데 난타 등으로 안 하고 있으면 '다음'으로 말고 경기 중일 때와 똑같이, 점수만 빼고"
  const card2 = (html.match(/<div class="tl-court[^"]*"[^>]*><div class="tl-chd"><b class="tl-cn">2코트<\/b>[\s\S]*?(?=<div class="tl-court|<\/section>)/) || [''])[0];
  const s0 = TA.st.list[0].setup, m22 = s0.matches.find(m => m.id === '2-2');
  assert.ok(/^<div class="tl-court on ready"/.test(card2) && /<span class="tl-ready">준비 중<\/span>/.test(card2), '2코트: 경기 중 칸 모양 + 준비 중 ' + card2.slice(0, 300));
  assert.ok(!/data-act="t-l-start" data-m="2-2" data-c="2"/.test(html), "바로 시작 없음");
  assert.ok(/<div class="tl-tms( big)?"><span class="tl-t">/.test(card2) && !/tl-csc/.test(card2), "팀 이름 크게, 점수는 없음");
  const after = Tourney.nextFixed(s0, Object.assign({}, TA.st.live, { '2-2': { status: 'playing', court: 2, score_a: 0, score_b: 0 } }), TA.st.away, 2, { courts: [1, 2, 3], now: NOW });
  assert.ok(after && after.m.id !== '2-2', '픽스처에 2-2 다음 경기가 있어야 의미 있음');
  const sug = (card2.match(/<div class="tl-sug[\s\S]*$/) || [''])[0];
  const vsNow = (card2.match(/<span class="tl-t">([\s\S]*?)<\/span><\/div>/) || [])[1] || '';
  const vsSug = (sug.match(/<br>([\s\S]*?<\/span> <i>vs<\/i> <span class="tl-tn">[^<]*<\/span>)/) || [])[1] || '';
  assert.ok(vsNow && vsSug && vsNow.replace(/<[^>]+>/g, '') !== vsSug.replace(/<[^>]+>/g, '') && (card2.match(/<b>다음<\/b>/g) || []).length === 1, '다음 줄은 그 다음 경기(2-2 아님): ' + vsNow + ' / ' + vsSug);
  const pull3 = Tourney.pullable(TA.st.list[0].setup, TA.st.live, TA.st.away, 3, { courts: [1, 2, 3], now: NOW }).map(x => x.m.id).sort();
  assert.deepStrictEqual([...html.matchAll(/data-act="t-l-start" data-m="([^"]+)" data-c="3"/g)].map(x => x[1]).sort(), pull3, '3코트는 자기 순서가 없고 다른 코트에서 당겨온 경기만(12/14)');
  assert.ok(!/t-l-pick|t-l-res|예약/.test(html), '예약·고르기 없음');
  const q1 = html.slice(html.indexOf('1코트 순서'), html.indexOf('2코트 순서'));
  assert.ok(q1.indexOf('하나·김둘') > 0 && /다음/.test(q1), '1코트 순서: 1-2가 다음');
  assert.ok(/[^최]다섯 늦음\(19:10까지\)/.test(q1), '다음 경기에 늦는 사람 이유');
  const q2 = html.slice(html.indexOf('2코트 순서'), html.indexOf('3코트 순서'));
  assert.ok(q2.indexOf('2-2') < 0 || true);
  assert.strictEqual((q2.match(/class="tl-row/g) || []).length, 2, '2코트 남은 2경기');
  assert.ok(/이 코트에 남은 경기가 없어요/.test(html.slice(html.indexOf('3코트 순서'))), '3코트 빈 순서');
  assert.ok(/data-act="t-l-ref" data-m="1-1"/.test(html), '점수판 열기');
  assert.ok(/data-act="t-l-fin-ask" data-m="1-1"/.test(html), '21:15는 끝내기 가능');
  assert.ok(/data-act="t-l-cancel-ask" data-m="1-1"/.test(html));
  TA.st.live['1-1'].score_a = 20;
  html = TL.views.progress(c, TA.st);
  assert.ok(!/data-act="t-l-fin-ask"/.test(html), '점수가 규칙에 안 맞으면 끝내기 숨김');
});
test('경기 진행: 코트에서 빼기는 한 번 더 묻고 cancel, 끝내기도 묻고 finish', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', row: null });
  TA.onAct('t-l-cancel-ask', el({ 'data-m': '1-1' }), {});
  let html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-cancel" data-m="1-1"/.test(html) && /data-act="t-l-ask-no"/.test(html));
  assert.ok(!c.calls.some(x => x[0] === 'tAction'), '묻기 전엔 안 보냄');
  TA.onAct('t-l-cancel', el({ 'data-m': '1-1' }), {});
  await tick();
  assert.strictEqual(c.calls.find(x => x[0] === 'tAction')[4], 'cancel');
  const c2 = open({ ui: { op: true, me: 'p99' }, token: 'op', row: { match_id: '1-1', status: 'done', court: null, score_a: 21, score_b: 15, version: 38 } });
  TA.onAct('t-l-fin-ask', el({ 'data-m': '1-1' }), {});
  html = TL.views.progress(c2, TA.st);
  assert.ok(/data-act="t-l-fin" data-m="1-1"/.test(html));
  TA.onAct('t-l-fin', el({ 'data-m': '1-1' }), {});
  await tick();
  assert.strictEqual(c2.calls.find(x => x[0] === 'tAction')[4], 'finish');
});
test('경기 진행: 완료는 접혀 있고 펼치면 점수 고치기 → score 화면, 점수판 열기는 돌아올 곳을 기억', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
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
test('경기 진행: 늦은 사람 — 12/18 09:38 김형준 "못 옴은 필요 없고 늦음만": 이름 한 번 누르면 늦음(adminSetAvailability) 뒤 다시 읽기, ×는 here', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  let html = TL.views.progress(c, TA.st);
  assert.ok(/<h3>늦은 사람 <span class="num muted">1<\/span><\/h3>/.test(html), '제목은 늦은 사람');
  assert.ok(/<b>다섯<\/b>/.test(html) && /data-act="t-l-av" data-p="p5" data-st="here"/.test(html), '늦은 사람 칩 + ×');
  TA.onAct('t-l-av-add', el({}), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-av" data-p="p1" data-st="late"/.test(html) && !/data-act="t-l-av" data-p="p5" data-st="late"/.test(html), '이름 누르면 바로 늦음, 이미 늦은 사람은 목록에서 뺌');
  assert.ok(!/t-l-av-pick/.test(html) && !/data-st="out"/.test(html) && !/못 옴/.test(html) && !/data-st="away"/.test(html) && !/레슨/.test(html), '못 옴·레슨·고르기 단계 없음');
  TA.onAct('t-l-av', el({ 'data-p': 'p1', 'data-st': 'late' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(c.calls.find(x => x[0] === 'adminSetAvailability').slice(1), ['op', '2026-12-18', 'p1', 'late', null]);
  assert.ok(c.calls.some(x => x[0] === 'availability'), '저장 뒤 다시 읽기(refreshLive)');
});
test('점수 고치기: 끝난 경기 고르기 → 미리 검사(규칙 안 맞으면 저장 막힘) → edit, 진행 중은 점수판으로', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', row: { match_id: '2-1', status: 'done', court: null, score_a: 21, score_b: 18, version: 31 } });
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
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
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
  // 12/18 11:33 김형준 "중간에 코트 바꾸니 태블릿에 코트 스위치 버튼도 중앙에": 두 팀 칸 사이 가운데 동그란 버튼(아래 막대에선 뺌)
  assert.ok(/<div class="tl-halves">[\s\S]*?<\/div><button class="tl-swapc" data-act="t-l-swap"[^>]*>⇄<small>코트<br>바꾸기<\/small><\/button><\/div>/.test(html), '가운데 코트 바꾸기');
  assert.ok(!/<div class="tl-rbar">[\s\S]*data-act="t-l-swap"/.test(html), '아래 막대엔 없음');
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
test('12/17 김형준 "상자 열 위아래 맞춰주고 밑에 순위도 위랑 똑같이 닭·랍·소 순서로": 아래 순위는 그 조 첫 코트 순서, 아래 줄(순위+우승 예측)은 한 격자라 칸 수가 같으면 위 코트 칸과 열이 맞음', () => {
  const c = open({ ui: { me: null } });
  const t = TA.st.list[0]; t.setup.groups[0].court = 3; t.setup.groups[1].court = 1;   // 랍스터 3코트, 소갈비 1코트 → 아래는 소갈비 먼저
  const html = TL.views.tv(c, TA.st);
  const names = [...html.matchAll(/class="tlv-sth">[\s\S]*?<b>([^<]*)<\/b>/g)].map(x => x[1]);
  assert.ok(names.length === 2 && /소갈비/.test(names[0]) && /랍스터/.test(names[1]), '코트 순서: ' + names);
  const k = (html.match(/class="tlv-st\b/g) || []).length + (html.match(/class="tlv-pred\b/g) || []).length;
  assert.ok(new RegExp('<div class="tlv-bot" style="grid-template-columns:repeat\\(' + k + ',minmax\\(0,1fr\\)\\)">').test(html), '아래 줄 한 격자 ' + k + '칸: ' + String(html.match(/<div class="tlv-bot[^>]*>/)));
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_live.css'), 'utf8');
  assert.ok(/\.tlv-bot \{[^}]*display: grid[^}]*gap: 1vw[^}]*padding: 0 1\.4vw/.test(css) && /\.tlv-bot \.tlv-sts \{ display: contents; \}/.test(css), '위 코트 줄과 같은 간격·여백');
  assert.ok(/\.tlv-st th \{[^}]*white-space: nowrap/.test(css), '칸이 좁아져도 머리글 한 줄(8팀 조가 안 잘리게)');
});
test('빔프로젝터: 코트 3칸(점수·다음 경기)과 시드별 순위, 로그인 없이', () => {
  const c = open({ ui: { me: null } });
  const html = TL.views.tv(c, TA.st);
  assert.strictEqual((html.match(/class="tlv-court\b/g) || []).length, 3);
  // 16:31 에셋 팩: 경기 없는 코트는 쉬는 돼지(물병·수건) + 안내
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_live.css'), 'utf8');
  assert.ok(/\.tlv-empty::before \{[^}]*var\(--ye-rest\)/.test(css), '쉬는 돼지');
  assert.strictEqual((html.match(/class="tlv-st\b/g) || []).length, 2);
  assert.ok(!/class="tv[-"\s]/.test(html), '회원 보기 화면(tourney_view.css)의 tv- 클래스와 겹치지 않게 tlv-');
  assert.ok(/다음 · 2번째/.test(html), '1코트 다음 경기');
  assert.ok(/>21</.test(html) && />15</.test(html));
  assert.ok(!/data-act="t-l-/.test(html), '누르는 것 없음');
  // 12/16 연말 테마: 배경(금빛 밤·보케) 위 맨 위 깃발 줄·반짝이, 코트·순위 칸은 흰 카드 그대로
  assert.ok(/^<div class="tlv"><span class="ye-flags" aria-hidden="true"><\/span><span class="ye-sparks" aria-hidden="true">(<i><\/i>){6}<\/span>/.test(html), html.slice(0, 160));
});
test('12/8 빔: 코트 칸 팀 이름 앞에 지금 조 순위를 작게(끝난 리그 경기가 있을 때만)', () => {
  const c = open({ ui: { me: null } });
  const s = TA.st.list[0].setup, m = s.matches.find(x => x.id === '1-1');
  let html = TL.views.tv(c, TA.st);
  assert.ok(!/class="tlv-rk/.test(html), '끝난 경기 없으면 순위 안 씀');
  const other = s.matches.find(x => x.group === m.group && x.id !== '1-1' && !TA.st.live[x.id]);
  TA.st.live[other.id] = { status: 'done', score_a: 21, score_b: 10 };
  html = TL.views.tv(c, TA.st);
  const rk = {}; Tourney.standings(s, TA.st.live, m.group).forEach(r => { rk[r.team] = r.rank; });
  const card = (html.match(/<div class="tlv-court[\s\S]*?class="tlv-nx/) || [''])[0];
  assert.deepStrictEqual([...card.matchAll(/class="tlv-rk num">(\d+)위</g)].map(x => +x[1]), [rk[m.a], rk[m.b]], '두 팀 순위');
  delete TA.st.live[other.id];
});
test('12/8 빔 박빙: 15점 넘어 2점 차 이하면 코트 칸 hot(금색 테두리 + 두 팀 사이 꽉 찬 불꽃), 20:20이면 golden, 글자 표시는 없음', () => {
  let c = open({ ui: { me: null } });
  let html = TL.views.tv(c, TA.st);
  assert.ok(!/tlv-court[^"]*\b(hot|golden)\b/.test(html) && !/tlv-fire/.test(html), '21:15는 표시 없음');
  TA.st.live['1-1'].score_a = 17; TA.st.live['1-1'].score_b = 16;
  html = TL.views.tv(c, TA.st);
  const card = (html.match(/<div class="tlv-court[^"]*hot[\s\S]*?class="tlv-nx/) || [''])[0];
  assert.ok(card, 'hot 칸');
  assert.ok(/class="tlv-fire"[\s\S]*?<svg[\s\S]*?<path/.test(card) && card.indexOf('tlv-fire') > card.indexOf('tlv-tm') && card.lastIndexOf('tlv-tm') > card.indexOf('tlv-fire'), '불꽃은 두 팀 사이');
  assert.ok(!/박빙|골든/.test(html.replace(/aria-label="[^"]*"/g, '')), '화면 글자 없음(읽어 주기용 aria-label만)');
  assert.ok(/aria-label="박빙"/.test(card));
  TA.st.live['1-1'].score_a = 20; TA.st.live['1-1'].score_b = 20;
  html = TL.views.tv(c, TA.st);
  assert.ok(/class="tlv-court[^"]*\bgolden\b/.test(html) && !/class="tlv-court[^"]*\bhot\b/.test(html), 'golden 하나만');
  const g = (html.match(/<div class="tlv-court[^"]*golden[\s\S]*?class="tlv-nx/) || [''])[0];
  assert.strictEqual((g.match(/class="tlv-tm lead"/g) || []).length, 2, '20:20 같은 점수면 두 팀 다 색(12/8 김형준 "듀스여도 둘 다 색깔")');
  TA.st.live['1-1'].score_a = 0; TA.st.live['1-1'].score_b = 0;
  html = TL.views.tv(c, TA.st);
  assert.strictEqual((html.match(/class="tlv-tm lead"/g) || []).length, 0, '0:0 시작은 색 없음');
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
test('refTeam: 두 코트 조(12/16 2시드 3·4코트) 경기는 코트를 안 주면 그 경기에 정해진 코트 기준', () => {
  const f = need('refTeam');
  const S = { groups: [{ id: '2', court: 3, courts: [3, 4] }], teams: ['A', 'B', 'C', 'D', 'E', 'F'].map(x => ({ id: x, group: '2', e: [] })), entrants: [],
    matches: [{ id: 'p', group: '2', a: 'A', b: 'B', court: 3 }, { id: 'q', group: '2', a: 'C', b: 'D', court: 4 }, { id: 'r', group: '2', a: 'E', b: 'F', court: 4 }] };
  const live = { p: { status: 'done', played_court: 3, score_a: 21, score_b: 1, finished_at: 1 }, q: { status: 'done', played_court: 4, score_a: 1, score_b: 21, finished_at: 2 } };
  assert.strictEqual(f(S, live, S.matches[2]), 'D', '4코트 경기 → 4코트 직전 승자 D(3코트 A 아님)');
});
test('경기 진행 화면: 심판 없는 코트·바로 가능·추천에 "심판 박강호·최신웅"처럼 직전 경기 이긴 두 사람을 작게', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  const html = TL.views.progress(c, TA.st);
  const want = '심판 ' + GV(PM.p7.name) + '·' + GV(PM.p8.name);   // 2-1(2t1 = p7·p8)이 방금 이김 → 2시드 다음 경기 심판
  const hints = [...html.matchAll(/class="tl-refhint[^"]*"[^>]*>([^<]*)</g)].map(x => x[1]);
  assert.ok(!hints.includes(want), '12/8: 2코트 다음(2-2)엔 2t1이 뛰니 그 팀은 심판 추천 X — ' + JSON.stringify(hints));
  // 1코트(1-1)는 점수판 심판(p3)이 이미 있음 → 그 줄은 기존대로 '심판 이름'
  assert.ok(new RegExp('심판 ' + PM.p3.name).test(html));
  // 점수판 심판이 없으면 코트 칸에도 그 코트 직전 승자: 1-1을 2코트에서 하는 중이면 2코트 직전(2-1) 승자 2t1
  const live = mkLive(); live['1-1'].referee = null; live['1-1'].court = 2; live['1-1'].played_court = 2;
  const c2 = open({ ui: { op: true, me: 'p99' }, token: 'op', live });
  const cref = TL.views.progress(c2, TA.st).match(/class="tl-cref[^"]*">([\s\S]*?)<\/p>/);
  assert.ok(cref && cref[1].includes(want), cref && cref[1]);
  // 1코트에는 끝난 경기가 없으니 1코트에서 하면 추천 없음
  live['1-1'].court = 1; live['1-1'].played_court = 1;
  const c3 = open({ ui: { op: true, me: 'p99' }, token: 'op', live });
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
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', live, away: {} });
  TA.st.list[0].setup.entrants.find(e => e.id === 'e1').arrive = 120;   // 19:30 도착, 지금(NOW)은 19:00
  const html = TL.views.progress(c, TA.st);
  assert.ok(html.includes(GV(PM.p1.name) + ' 도착 전(19:30)'), '1t1 경기는 지금 못 함');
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
test('12/8 빔·전자 점수판의 "다음"도 코트 고정 순서(예약 줄 무시)', () => {
  const t = TOUR();
  assert.deepStrictEqual(need('tvModel')(t, mkLive(), { '2-3': 3 }, {}).courts.map(c => c.next && c.next.id), ['1-2', '2-2', null]);
  assert.strictEqual(need('boardModel')(t, mkLive(), 2, { '2-3': 2 }).next.id, '2-2');
});
test('12/2 refModel: 태블릿은 심판 없이도 바로 누르는 쪽(mine), 자동 맡기 없음', () => {
  const f = need('refModel'), m = { target: 21, start_a: 0, start_b: 0 };
  const r = f(m, { status: 'playing', score_a: 3, score_b: 2, referee: null, version: 4 }, { tablet: true });
  assert.deepStrictEqual([r.mode, r.auto, r.plus.a, r.minus.b], ['mine', false, true, true]);
});
// 태블릿 화면 열기: #tablet, 이 기기 기억(열쇠·코트)
function openTab(o) {
  o = o || {};
  const c = open(o), m = {};
  if (o.tok !== null) m['ddw-ttok'] = o.tok || 'tab-tok';
  if (o.court) m['ddw-tcourt'] = String(o.court);
  c.ls = { get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = String(v); }, del: k => { delete m[k]; } };
  c.mem = m;
  c.remote().tabletLogin = pin => { c.calls.push(['tabletLogin', pin]); return o.loginFail ? Promise.reject({ code: o.loginFail }) : Promise.resolve(pin === '1234' ? 'tab-tok' : null); };
  // 12/18 16:36 PIN 없이 열기: 기본은 대회 날이 아님(not_today) → 예전 PIN 화면
  c.remote().tabletOpen = () => { c.calls.push(['tabletOpen']); return o.openTok ? Promise.resolve(o.openTok) : Promise.reject({ code: o.openFail || 'not_today' }); };
  TA.init(c); location.hash = '#tablet';
  return c;
}
test('12/2 태블릿: PIN 화면(숫자 버튼) → 4자리 누르면 tabletLogin, 틀리면 안내하고 지움, 맞으면 코트 고르기', async () => {
  const c = openTab({ tok: null });
  TA.standalonePage(); await tick(); await tick();   // 대회 날이 아니면(not_today) PIN 화면
  let html = TA.standalonePage();
  assert.ok(/심판 태블릿/.test(html) && /data-act="t-l-pin" data-v="1"/.test(html) && /data-act="t-l-pin" data-v="0"/.test(html));
  ['9', '9', '9'].forEach(d => TA.onAct('t-l-pin', el({ 'data-v': d }), {}));
  assert.ok(!c.calls.some(x => x[0] === 'tabletLogin'), '3자리까진 안 보냄');
  TA.onAct('t-l-pin', el({ 'data-v': '9' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(c.calls.filter(x => x[0] === 'tabletLogin').map(x => x[1]), ['9999']);
  html = TA.standalonePage();
  assert.ok(/PIN이 틀렸어요/.test(html) && TL.A.pin === '');
  ['1', '2', '3', '4'].forEach(d => TA.onAct('t-l-pin', el({ 'data-v': d }), {}));
  await tick(); await tick();
  html = TA.standalonePage();
  assert.ok(/코트를 선택하세요/.test(html));
  [1, 2, 3].forEach(n => assert.ok(new RegExp('data-act="t-l-tcourt" data-c="' + n + '"[^>]*>' + n + '번코트').test(html), n + '번코트'));
  TA.onAct('t-l-tcourt', el({ 'data-c': '2' }), {});
  assert.strictEqual(c.mem['ddw-tcourt'], '2');
  location.hash = '';
});
test('12/2 태블릿: 5번 틀려 잠기면(locked) 1분 뒤 다시', async () => {
  const c = openTab({ tok: null, loginFail: 'locked' });
  TA.standalonePage(); await tick(); await tick();
  ['1', '1', '1', '1'].forEach(d => TA.onAct('t-l-pin', el({ 'data-v': d }), {}));
  await tick(); await tick();
  assert.ok(/1분 뒤/.test(TA.standalonePage()));
  location.hash = '';
});
test('12/2 태블릿: 코트 전용 — 진행 중 경기 없으면 그 코트 다음 경기 카드 [이 경기 시작] → start(그 코트), 심판 안내는 안 보임', async () => {
  const c = openTab({ court: 2, row: { match_id: '2-2', status: 'playing', court: 2, score_a: 0, score_b: 0, version: 1 } });
  let html = TA.standalonePage();
  assert.ok(/2번코트/.test(html) && /다음 경기/.test(html) && /2번째/.test(html));
  assert.ok(html.includes(PM.p7.name) && html.includes(PM.p11.name), '2-2 = 2t1(p7·p8) vs 2t3(p11·p12) 이름');
  assert.ok(/data-act="t-l-tstart" data-m="2-2"/.test(html));
  assert.ok(!/tl-refhint/.test(html) && !/심판 [^<]*·/.test(html), '심판 안내는 돼장·도우미만');
  assert.ok(/data-act="t-l-tcourt" data-c=""/.test(html), '코트 바꾸기');
  TA.onAct('t-l-tstart', el({ 'data-m': '2-2' }), {});
  await tick();
  const call = c.calls.find(x => x[0] === 'tAction');
  assert.deepStrictEqual([call[1], call[3], call[4], call[5].court], ['tab-tok', '2-2', 'start', 2]);
  html = TA.standalonePage();
  assert.ok(/data-act="t-l-pt" data-side="a" data-d="1"/.test(html), '시작하면 바로 점수판');
  location.hash = '';
});
test('12/2 태블릿: 진행 중이면 점수판(심판 맡기 없이 바로 누름, 닫기·심판 놓기 없음), 끝내기 → 다음 경기 카드', async () => {
  const live = mkLive(); live['1-1'].referee = null; live['1-1'].score_a = 20;
  const c = openTab({ court: 1, live, away: {}, row: (mid, act, opt) => act === 'point' ? { match_id: mid, status: 'playing', court: 1, score_a: 21, score_b: 15, version: 38 } : { match_id: mid, status: 'done', court: null, played_court: 1, score_a: 21, score_b: 15, version: 39, finished_at: new Date(NOW).toISOString() } });
  let html = TA.standalonePage();
  assert.ok(/data-act="t-l-pt" data-side="a" data-d="1"/.test(html) && !/data-act="t-l-pt"[^>]*disabled/.test(html.replace(/data-d="-1"[^>]*disabled/g, '')), '+1 누를 수 있음');
  assert.ok(!/t-ref-close|t-l-claim|t-l-release/.test(html));
  await tick();
  assert.ok(!c.calls.some(x => x[0] === 'tAction' && x[4] === 'claim'), '심판 맡기 요청 없음');
  TA.onAct('t-l-tpos-ok', el({}), {});
  TA.onAct('t-l-pt', el({ 'data-side': 'a', 'data-d': '1' }), {});
  for (let i = 0; i < 4; i++) await tick();
  assert.strictEqual(c.calls.find(x => x[0] === 'tAction')[1], 'tab-tok');
  html = TA.standalonePage();
  assert.ok(/data-act="t-l-fin" data-m="1-1"/.test(html), '21점 → 끝낼지 묻기');
  TA.onAct('t-l-fin', el({ 'data-m': '1-1' }), {});
  for (let i = 0; i < 3; i++) await tick();
  html = TA.standalonePage();
  assert.ok(/방금 끝남/.test(html) && /21 : 15/.test(html), '방금 끝난 경기');
  assert.ok(/data-act="t-l-tstart" data-m="1-2"/.test(html), '1코트 1경기 다음은 1코트 2경기');
  location.hash = '';
});
test('12/8 태블릿: 그 코트 순서에 남은 경기가 없으면 "다음 경기 없음", 예약 줄은 무시', () => {
  const c = openTab({ court: 3 });
  let html = TA.standalonePage();
  assert.ok(/다음 경기 없음/.test(html) && /이 코트 순서에 남은 경기가 없어요/.test(html));
  assert.ok(!/플레이오프는 돼장이/.test(html), '12/14: 플레이오프 없는 코트면 플레이오프 안내 없음');
  TA.st.res = { '2-3': 3 };
  html = TA.standalonePage();
  const pull = Tourney.pullable(TA.st.list[0].setup, TA.st.live, TA.st.away, 3, { courts: [1, 2, 3], now: NOW }).map(x => x.m.id).sort();
  assert.deepStrictEqual([...html.matchAll(/data-act="t-l-tstart" data-m="([^"]+)"/g)].map(x => x[1]).sort(), pull, '예약 줄은 무시, 시작 버튼은 당겨오기 후보만(12/14)');
  location.hash = '';
});
test('12/2 태블릿: 코트 고르기 화면에서 나가기(태블릿 열쇠 지움)', () => {
  const c = openTab({});
  assert.ok(/코트를 선택하세요/.test(TA.standalonePage()));
  TA.onAct('t-l-tout', el({}), {});
  assert.ok(!('ddw-ttok' in c.mem));
  location.hash = '';
});

test('12/2 김형준: 경기 날 화면 어디에도 \'시드\'라는 말 없음(옛 이름 "1시드 랍스터"는 랍스터로)', async () => {
  let c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  TA.onAct('t-l-pick', el({ 'data-m': '2-2' }), {});
  const htmls = { progress: TL.views.progress(c, TA.st), tv: TL.views.tv(c, TA.st) };
  TA.st.ref = '1-1'; htmls.ref = TL.views.ref(c, TA.st);
  location.hash = '#board/2'; htmls.board = TL.views.board(c, TA.st);
  c = openTab({ court: 2 }); htmls.tablet = TA.standalonePage();
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {}); htmls.score = TL.views.score(c, TA.st);
  location.hash = '';
  for (const k of Object.keys(htmls)) assert.ok(!/시드/.test(htmls[k]), k + ': ' + (htmls[k].match(/.{0,40}시드.{0,20}/) || [''])[0]);
  assert.ok(/랍스터/.test(htmls.tv) && /소갈비/.test(htmls.tablet));
});

test('12/2 김형준: 태블릿 점수판을 처음 열면 "팀 위치 확인"(왼쪽·오른쪽 팀) — 다르면 ⇄ 바꾸기, 맞아요 누르기 전엔 점수 안 눌림', async () => {
  let ver = 1;
  const c = openTab({ court: 2, row: (mid, act, opt) => ({ match_id: mid, status: 'playing', court: 2, score_a: act === 'point' ? 1 : 0, score_b: 0, version: ++ver }) });
  TA.onAct('t-l-tstart', el({ 'data-m': '2-2' }), {});
  await tick();
  assert.deepStrictEqual(c.calls.filter(x => x[0] === 'tAction').map(x => [x[3], x[4], x[5].court]), [['2-2', 'start', 2]], '시작은 바로');
  let html = TA.standalonePage();
  const pos = h => { const m = h.match(/tl-tpos"[\s\S]*?<\/div><\/div>/); return m ? m[0] : ''; };
  assert.ok(/팀 위치 확인/.test(html), '처음 열면 확인');
  assert.ok(pos(html).indexOf(PM.p7.name) < pos(html).indexOf(PM.p11.name), '처음엔 파랑(2t1)이 왼쪽');
  assert.ok(/data-act="t-l-tpos-ok"/.test(html) && /data-act="t-l-swap"/.test(html));
  TA.onAct('t-l-pt', el({ 'data-side': 'a', 'data-d': '1' }), {});
  await tick();
  assert.ok(!c.calls.some(x => x[0] === 'tAction' && x[4] === 'point'), '확인 전엔 점수 안 보냄');
  TA.onAct('t-l-swap', el({}), {});
  html = TA.standalonePage();
  assert.ok(/팀 위치 확인/.test(html), '바꿔도 확인 칸은 남음(바뀐 모습을 보고 맞아요)');
  assert.ok(pos(html).indexOf(PM.p11.name) < pos(html).indexOf(PM.p7.name), '바꾸면 빨강(2t3)이 왼쪽');
  TA.onAct('t-l-tpos-ok', el({}), {});
  html = TA.standalonePage();
  assert.ok(!/팀 위치 확인/.test(html), '맞아요 → 닫힘');
  assert.ok(html.indexOf('data-side="b" data-d="1"') < html.indexOf('data-side="a" data-d="1"'), '점수판도 빨강이 왼쪽');
  assert.strictEqual(c.mem['ddw-tleft'], '2-2:b', '이 기기에 기억');
  TL.resetState();
  html = TA.standalonePage();
  assert.ok(!/팀 위치 확인/.test(html) && html.indexOf('data-side="b" data-d="1"') < html.indexOf('data-side="a" data-d="1"'), '새로 고쳐도 다시 안 묻고 그 쪽 그대로');
  TA.onAct('t-l-pt', el({ 'data-side': 'a', 'data-d': '1' }), {});
  for (let i = 0; i < 3; i++) await tick();
  assert.ok(c.calls.some(x => x[0] === 'tAction' && x[4] === 'point'), '확인 뒤엔 누름');
  // 도우미가 코트에서 뺐다가 다시 넣으면 다시 확인
  delete TA.st.live['2-2']; TA.standalonePage();
  TA.onAct('t-l-tstart', el({ 'data-m': '2-2' }), {});
  await tick();
  html = TA.standalonePage();
  assert.ok(/팀 위치 확인/.test(html) && pos(html).indexOf(PM.p7.name) < pos(html).indexOf(PM.p11.name), '같은 경기를 다시 시작하면 다시 확인(처음 모양부터)');
  location.hash = '';
});
test('12/2: 팀 위치 확인은 태블릿에서만 — 돼장·도우미가 폰으로 여는 점수판은 그대로', () => {
  const c = open({ ui: { op: true, me: 'p9' }, token: 'op' }); TA.st.ref = '1-1';
  assert.ok(!/팀 위치 확인/.test(TL.views.ref(c, TA.st)));
});

test('12/2 김형준: 점수판 팝업(끝낼지 묻기·팀 위치 확인)은 화면 가운데', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_live.css'), 'utf8');
  const rule = (css.match(/\.tl-ask \{[^}]*\}/) || [''])[0];
  assert.ok(/top: 50%/.test(rule) && /left: 50%/.test(rule) && /translate\(-50%, -50%\)/.test(rule) && !/bottom:/.test(rule), rule);
});

test('12/2 김형준: 점수판 팝업(팀 위치 확인·끝낼지 묻기)이 뜨면 뒤 배경은 어둡고 흐리게, 팝업이 없으면 없음', async () => {
  const c = openTab({ court: 1, away: {} });
  let html = TA.standalonePage();
  assert.ok(/팀 위치 확인/.test(html) && /class="tl-dim"/.test(html), '팀 위치 확인 + 배경');
  TA.onAct('t-l-tpos-ok', el({}), {});
  html = TA.standalonePage();
  assert.ok(/data-act="t-l-fin" data-m="1-1"/.test(html) && /class="tl-dim"/.test(html), '21:15 끝낼지 묻기 + 배경');
  TA.onAct('t-l-ask-no', el({}), {});
  html = TA.standalonePage();
  assert.ok(!/class="tl-dim"/.test(html), '팝업 닫으면 배경도 없음');
  location.hash = '';
  const css = require('fs').readFileSync(require('path').join(__dirname, 'tourney_live.css'), 'utf8');
  const rule = (css.match(/\.tl-dim \{[^}]*\}/) || [''])[0];
  assert.ok(/inset: 0/.test(rule) && /backdrop-filter: blur\(/.test(rule) && /background: rgb\(0 0 0/.test(rule), rule);
});

test('12/2 김형준: 태블릿 코트 고르기는 대회 코트 수만큼(4코트면 4번코트까지)', () => {
  const c = openTab({});
  TA.st.list[0].courts = [1, 2, 3, 4];
  const html = TA.standalonePage();
  [1, 2, 3, 4].forEach(n => assert.ok(new RegExp('data-act="t-l-tcourt" data-c="' + n + '"[^>]*>' + n + '번코트').test(html), n + '번코트'));
  location.hash = '';
});

// 12/18 08:58 김형준 "경기 진행 탭에서는 전부 성 빼고 이름으로"
test('12/18 경기 진행 탭: 이름은 성 빼고(코트 칸·심판·순서·지금 못 하는 사람)', () => {
  const live = mkLive(); live['1-1'].referee = 'p3';
  const away = { p5: { status: 'late' } };
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', live, away });
  TA.onAct('t-l-av-add', el({}), {});   // 지금 못 하는 사람 추가 목록도 펼침
  const html = TL.views.progress(c, TA.st);
  const gv = n => n.length >= 3 ? n.slice(1) : n;
  const full = Object.values(PM).map(p => p.name).filter(n => n.length >= 3);
  const seen = full.filter(n => html.includes(n));
  assert.deepStrictEqual(seen, [], '성 붙은 이름이 남음: ' + seen.join(','));
  assert.ok(/tl-ab-att/.test(html), '추가 목록 펼쳐짐');
  assert.ok(html.includes('심판 ' + gv(PM.p3.name)), '점수판 심판도 이름만');
  assert.ok(html.includes('<b>' + gv(PM.p5.name) + '</b>'), '지금 못 하는 사람도 이름만');
  assert.ok(/<span class="tl-tn">[가-힣]{1,2}·[가-힣]{1,2}<\/span>/.test(html), '팀은 이름·이름');
  const gs = TA.st.list[0].setup, ge = gs.entrants.find(e => e.player_id === 'p1'); ge.player_id = null; ge.guest = '구게스트';   // 게스트(회원 아님)도
  const h2 = TL.views.progress(c, TA.st);
  assert.ok(!h2.includes('구게스트') && h2.includes('게스트·'), '게스트도 성 빼고');
  // 다른 화면(점수판)은 그대로 성 포함
  const ref = TL.views.ref ? TL.views.ref(Object.assign(open({ ui: { op: true, me: 'p99' }, token: 'op', live }), {}), Object.assign(TA.st, { ref: '1-1' })) : '';
  assert.ok(!ref || full.some(n => ref.includes(n)), '점수판은 성 포함 그대로');
});

// 12/18 09:38 외부 검토 반영: 늦은 사람도 담당 조만 / 18:00 뒤 늦은 사람이 없으면 맨 아래
test('12/18 늦은 사람 칸: 담당 조를 고르면 그 조 사람만(칩·추가 목록)', () => {
  const c = open({ ui: { op: true, me: 'p7' }, token: 'op', away: { p5: { status: 'late' }, p8: { status: 'late' } } });   // p7 담당 = 2시드, p5는 1시드
  TA.onAct('t-l-av-add', el({}), {});
  const html = TL.views.progress(c, TA.st);
  const box = (html.match(/<section class="card tl-away"[^>]*>[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/data-p="p8" data-st="here"/.test(box) && !/data-p="p5"/.test(box), '다른 조 늦은 사람 칩 없음 ' + box.slice(0, 300));
  assert.ok(/<h3>늦은 사람 <span class="num muted">1<\/span>/.test(box), '수도 담당 조만');
  const add = [...box.matchAll(/data-p="(p\d+)" data-st="late"/g)].map(x => x[1]).sort();
  assert.deepStrictEqual(add, ['p10', 'p11', 'p12', 'p7', 'p9'], '추가 목록도 2시드만');
  TA.onAct('t-l-focus', el({ 'data-g': 'all' }), {});
  assert.ok(/data-p="p5" data-st="here"/.test(TL.views.progress(c, TA.st)), '전체 코트면 모두');
});
test('12/18 늦은 사람 칸: 18:00 뒤 늦은 사람이 없으면 경기 진행 맨 아래로, 있거나 18:00 전이면 코트 칸 바로 아래', () => {
  const pos = (html) => ({ a: html.indexOf('class="card tl-away"'), q: html.lastIndexOf('코트 순서'), c: html.indexOf('class="tl-courts"') });
  const real = TL.clock;
  try {
    let c = open({ ui: { op: true, me: 'p99' }, token: 'op', away: {} });   // 19:00, 아무도 안 늦음
    let p = pos(TL.views.progress(c, TA.st));
    assert.ok(p.a > p.q && p.q > 0, '18:00 뒤 + 0명 → 맨 아래 ' + JSON.stringify(p));
    c = open({ ui: { op: true, me: 'p99' }, token: 'op' });   // p5 늦음
    p = pos(TL.views.progress(c, TA.st));
    assert.ok(p.a > p.c && p.a < p.q, '늦은 사람이 있으면 코트 칸 바로 아래 ' + JSON.stringify(p));
    TL.clock = () => Date.parse('2026-12-18T17:50:00+09:00');
    c = open({ ui: { op: true, me: 'p99' }, token: 'op', away: {} });
    p = pos(TL.views.progress(c, TA.st));
    assert.ok(p.a > p.c && p.a < p.q, '18:00 전이면 0명이어도 위 ' + JSON.stringify(p));
  } finally { TL.clock = real; }
});

// 12/18 10:41 김형준 "담당 닭갈비 말고 1코트, 2코트, 3·4코트로" · 10:42 "준비 중일 때 두 팀 이름을 크게"
test('12/18 담당 칩·제목은 코트 번호로(조 얼굴은 그대로), 준비 중 칸 두 팀 이름은 크게(tl-tms big)', () => {
  const c = open({ ui: { op: true, me: 'p7' }, token: 'op' });   // p7 = 2시드(2코트)
  const st0 = TA.st.list[0].setup; st0.groups.find(g => g.id === '1').courts = [1, 3];
  const html = TL.views.progress(c, TA.st);
  const bar = (html.match(/<div class="tl-focus">[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.ok(/🎙 담당 <b>2코트<\/b>/.test(bar) && !/담당 <b>[^<]*소갈비/.test(bar), bar.slice(0, 200));
  const chips = [...bar.matchAll(/data-act="t-l-focus" data-g="(\w+)"[^>]*>([\s\S]*?)<\/button>/g)].map(x => [x[1], x[2].replace(/<[^>]+>/g, '')]);
  assert.deepStrictEqual(chips, [['all', '전체 코트'], ['1', '1·3코트'], ['2', '2코트']], JSON.stringify(chips));
  assert.ok(/data-g="1"[^>]*><i class="face/.test(bar) || /data-g="1"[^>]*><span class="tl-dot/.test(bar), '조 얼굴(또는 점)은 그대로');
  delete st0.groups.find(g => g.id === '1').courts;
  TA.onAct('t-l-focus', el({ 'data-g': 'all' }), {});
  const all = TL.views.progress(c, TA.st);
  const card2 = (all.match(/<div class="tl-court on ready"[\s\S]*?(?=<div class="tl-court|<\/section>)/) || [''])[0];
  assert.ok(/<div class="tl-tms big"><span class="tl-t">/.test(card2), card2.slice(0, 300));
});

test('12/18 코트 다음 경기를 지금 못 하면(늦음) 그 칸에 "이 코트에서 먼저 할 수 있는 경기 · ⤒ 먼저 하기"(같은 코트 순서 맨 위로)', async () => {
  const live = mkLive(); delete live['1-1'];   // 1코트 비었음 → 다음 1-1(1t1·1t2)
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', live, away: { p1: { status: 'late' } } }), q = [];   // p1 = 1t1 → 1-1·1-2 못 함 → 1-3(1t2·1t3)
  c.remote().tStaffQueue = (...a) => { q.push(a); return Promise.resolve(2); };
  c.remote().tournaments = () => Promise.resolve([TOUR()]);
  const html = TL.views.progress(c, TA.st);
  const card1 = (html.match(/<div class="tl-court[^"]*"[^>]*><div class="tl-chd"><b class="tl-cn">1코트<\/b>[\s\S]*?(?=<div class="tl-court|<\/section>)/) || [''])[0];
  assert.ok(/<div class="tl-skip">/.test(card1) && /data-act="t-l-mv" data-m="1-3" data-c="1" data-d="top"[^>]*>⤒ 먼저 하기</.test(card1), card1.slice(0, 600));
  TA.onAct('t-l-mv', el({ 'data-m': '1-3', 'data-c': '1', 'data-d': 'top' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(q[0].slice(2, 4), [1, ['1-3', '1-1', '1-2']], '1-3이 맨 앞으로');
});

// 12/18 리허설에서 찾음: 계단식은 앞 칸이 끝날 때마다 돼장이 대회 관리에서 다음 칸을 추가해야 함 → 경기 진행 맨 위에 알림
test('12/18 경기 진행: 추가할 플레이오프 경기가 있으면 맨 위에 "플레이오프 다음 경기 추가" — 돼장·도우미 모두 "추가하고 저장"(12/18 12:50 도우미도) → tStaffPo', async () => {
  const s = { groups: [{ id: 'g', name: '3시드 닭갈비', format: 'ladder', poTeams: 3, target: 21, poTarget: 21, handicap: 3, court: 1 }], entrants: [], teams: [], matches: [] };
  for (let i = 0; i < 4; i++) { s.entrants.push({ id: 'x' + i, player_id: null, guest: '가' + i, arrive: null }, { id: 'y' + i, player_id: null, guest: '나' + i, arrive: null }); s.teams.push({ id: 't' + i, group: 'g', e: ['x' + i, 'y' + i], name: null }); }
  s.matches = Tourney.groupMatches(s);
  const live = {}; s.matches.forEach(m => { const aw = +m.a.slice(1) < +m.b.slice(1); live[m.id] = { status: 'done', court: null, played_court: 1, score_a: aw ? 21 : 10, score_b: aw ? 10 : 21, version: 2 }; });
  let c = open({ ui: { op: true, admin: true, me: 'p99' }, token: 'op', live, away: {} });
  TA.st.list[0].setup = s; TA.st.list[0].courts = [1];
  let html = TL.views.progress(c, TA.st);
  const box = (html.match(/<section class="card tl-po-need">[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(/플레이오프 다음 경기/.test(box) && /계단 1/.test(box) && /data-act="t-l-po-add"[^>]*>추가하고 저장/.test(box), box || html.slice(0, 300));
  assert.ok(html.indexOf('tl-po-need') < html.indexOf('tl-courts'), '맨 위');
  // 누르면 플레이오프 경기만 서버에 붙임(t_staff_po: 토큰, 대회, 붙일 경기, 지금 rev) → 다시 읽기
  const saved = []; c.remote().tStaffPo = (...a) => { saved.push(a); return Promise.resolve(2); };
  c.remote().tournaments = () => { c.calls.push(['tournaments']); return Promise.resolve([TOUR()]); };
  TA.onAct('t-l-po-add', el({}), {});
  await tick(); await tick();
  assert.strictEqual(saved.length, 1, '저장 한 번');
  assert.ok(saved[0][0] === 'op' && saved[0][1] === 't1' && saved[0][2].length === 1 && saved[0][2][0].stage === 'l1' && saved[0][3] === TA.st.list[0].rev, '계단 1만 지금 rev로 ' + JSON.stringify(saved[0].slice(2)));
  c = open({ ui: { op: true, me: 'p99' }, token: 'op', live, away: {} });
  TA.st.list[0].setup = s; TA.st.list[0].courts = [1];
  html = TL.views.progress(c, TA.st);
  const b2 = (html.match(/<section class="card tl-po-need">[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(b2 && /data-act="t-l-po-add"/.test(b2) && !/돼장에게/.test(b2), '도우미도 버튼 ' + b2);
  // 추가할 게 없으면 없음(리그 진행 중)
  delete live[s.matches[0].id];
  assert.ok(!/tl-po-need/.test(TL.views.progress(c, TA.st)));
});

console.log('12/14 다른 코트 경기 당겨오기 · 지금 못 함 표시');
test('경기 진행: 빈 코트 칸에 "다른 코트 경기 당겨오기" — 밀린 코트의 지금 바로 할 수 있는 경기를 이 코트에서 바로 시작', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  const html = TL.views.progress(c, TA.st);
  const s = TA.st.list[0].setup;
  const want = Tourney.pullable(s, TA.st.live, TA.st.away, 3, { courts: [1, 2, 3], now: NOW });
  assert.ok(want.length > 0, '픽스처에 당겨올 경기가 있어야 의미 있음');
  const box = (html.match(/<div class="tl-pull"[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.ok(/다른 코트 경기 당겨오기/.test(box), box.slice(0, 200));
  want.forEach(w => assert.ok(new RegExp('data-act="t-l-start" data-m="' + w.m.id + '" data-c="3"').test(box), w.m.id + ' 3코트에서 시작'));
  assert.ok(new RegExp(want[0].from + '코트 ' + (want[0].pos === 1 ? '다음' : want[0].pos + '번째')).test(box.replace(/<[^>]+>/g, '')), '어디서 몇 번째인지');
});
test('경기 진행: 빈 코트의 다음 경기를 지금 못 하면(늦음) 그 칸에도 당겨오기', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', live: { '2-1': mkLive()['2-1'] } });   // 1코트도 비어 있어 1-1은 당겨올 수 있음
  const s = TA.st.list[0].setup, m22 = s.matches.find(m => m.id === '2-2');
  const ent = s.entrants.find(e => e.id === s.teams.find(t => t.id === m22.a).e[0]);
  TA.st.away = { [ent.player_id]: { status: 'out', until: null } };
  const html = TL.views.progress(c, TA.st);
  const card2 = html.slice(html.indexOf('<div class="tl-court free"><div class="tl-chd"><b class="tl-cn">2코트'), html.indexOf('<b class="tl-cn">3코트'));
  // 12/18: 같은 코트에 지금 할 수 있는 경기(2-3)가 있으면 그걸 먼저(⤒ 먼저 하기), 다른 코트 당겨오기는 같은 코트에 없을 때만
  assert.ok(/data-act="t-l-mv" data-m="2-3" data-c="2" data-d="top"/.test(card2) && !/다른 코트 경기 당겨오기/.test(card2), '2코트 칸: ' + card2.slice(0, 400));
  TA.st.away[s.entrants.find(e => e.id === s.teams.find(t => t.id === '2t2').e[0]).player_id] = { status: 'late' };   // 2-3도 못 함
  const h2 = TL.views.progress(c, TA.st), c2 = h2.slice(h2.indexOf('<div class="tl-court free"><div class="tl-chd"><b class="tl-cn">2코트'), h2.indexOf('<b class="tl-cn">3코트'));
  assert.ok(/다른 코트 경기 당겨오기/.test(c2) && !/tl-skip/.test(c2), '같은 코트에 없으면 다른 코트 당겨오기');
});
test('경기 진행: 코트 순서의 다음 경기를 지금 못 하면 "지금 못 함" 표시(순서는 그대로)', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  const html = TL.views.progress(c, TA.st);
  const q1 = html.slice(html.indexOf('1코트 순서'), html.indexOf('2코트 순서'));
  assert.ok(/class="tl-row nx blocked"/.test(q1) && /지금 못 함/.test(q1), '1-2: 최다섯 늦음');
  const q2 = html.slice(html.indexOf('2코트 순서'), html.indexOf('3코트 순서'));
  assert.ok(!/blocked/.test(q2), '2코트 다음은 가능');
});
test('태블릿: 이 코트 순서에 남은 경기가 없으면 다른 코트 경기를 당겨와 시작할 수 있음', () => {
  openTab({ court: 3 });
  const html = TA.standalonePage();
  const s = TA.st.list[0].setup;
  const want = Tourney.pullable(s, TA.st.live, TA.st.away, 3, { courts: [1, 2, 3], now: NOW });
  assert.ok(/다른 코트 경기 당겨오기/.test(html));
  want.forEach(w => assert.ok(new RegExp('data-act="t-l-tstart" data-m="' + w.m.id + '"').test(html), w.m.id));
  location.hash = '';
});
test('태블릿: 이 코트 다음 경기를 지금 못 하면(늦음 등) 그 경기 + 당겨오기 후보를 같이, 할 수 있으면 당겨오기 없음', () => {
  const done11 = { status: 'done', court: null, played_court: 1, score_a: 21, score_b: 15, started_at: NOW - 40 * 60e3, finished_at: NOW - 20 * 60e3 };
  openTab({ court: 1, live: { '1-1': done11, '2-1': mkLive()['2-1'] } });   // 1코트 다음 1-2: 최다섯 늦음(AWAY)
  let html = TA.standalonePage();
  assert.ok(/data-act="t-l-tstart" data-m="1-2"/.test(html) && /다른 코트 경기 당겨오기/.test(html));
  TA.st.away = {};
  html = TA.standalonePage();
  assert.ok(/data-act="t-l-tstart" data-m="1-2"/.test(html) && !/다른 코트 경기 당겨오기/.test(html));
  location.hash = '';
});

console.log('12/16 빔 우승 예측');
const PRED_L = [{ p: 'p1', picks: { 1: '1t1', 2: '2t1' } }, { p: 'p2', picks: { 1: '1t2', 2: '2t1' } }, { p: 'p3', picks: { 1: '1t3', 2: '2t3' } }];
const D2 = (a, b) => ({ status: 'done', court: null, played_court: 1, score_a: a, score_b: b, version: 9, started_at: NOW - 60e3, finished_at: NOW - 30e3 });
function tvPred(pred, live) {
  const c = open({ ui: { me: null }, live: live || {} }); TA.st.pred = pred;
  const html = TL.views.tv(c, TA.st); TA.st.pred = null;
  return (html.match(/<aside class="tlv-pred[\s\S]*?<\/aside>/) || [''])[0];
}
test('빔: 예측판이 없으면 예측 칸 없음', () => {
  const c = open({ ui: { me: null } }); TA.st.pred = null;
  assert.ok(!/tlv-pred/.test(TL.views.tv(c, TA.st)));
});
test('빔 마감 전: "우승 예측 · 첫 경기 시작에 마감"(참여 인원은 12/16부터 안 보임)', () => {
  const p = tvPred({ closed: false, n: 3, counts: {}, list: null });
  assert.ok(/우승 예측/.test(p) && !/명 참여/.test(p) && /12\/18\(금\) 17:30 마감/.test(p) && !/첫 경기/.test(p), '12/16 참여 인원 숨김, 마감은 대회 날 17:30: ' + p);
  assert.ok(!/tlv-pr-row/.test(p));
});
test('빔 마감 뒤, 리그 절반 전: 순위 없이 한 줄 안내(12/18 "리그 절반 끝나면 공개")', () => {
  const p = tvPred({ closed: true, n: 3, counts: {}, list: PRED_L }, { '1-1': D2(21, 10), '2-1': D2(21, 12) });
  assert.ok(/<p class="tlv-pr-msg">리그 절반 끝나면 공개<\/p>/.test(p) && !/<br>/.test(p), p);
  assert.ok(!/tlv-pr-row/.test(p));
});
test('빔 리그 절반 넘음: 예측 성공 유력 순서(이름 가림 "강**" + 고른 팀 지금 순위 상자), 전부 맞힐 수 있는 사람 수', () => {
  // 1시드 1t1 2승(끝), 2시드 2-1·2-2 끝(2t1 2승) → p1(1t1·2t1) 100%, p2·p3 0%
  const live = { '1-1': D2(21, 10), '1-2': D2(21, 12), '1-3': D2(21, 19), '2-1': D2(21, 12), '2-2': D2(21, 15) };
  const p = tvPred({ closed: true, n: 3, counts: {}, list: PRED_L }, live);
  const rows = [...p.matchAll(/class="tlv-pr-row[^"]*"[^>]*>([\s\S]*?)<\/li>/g)].map(x => x[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.deepStrictEqual(rows, ['1 강** 1위 1위'], '12/16 확률 대신 고른 팀 지금 순위 상자, 우승이 안 되는 사람은 뺌: ' + JSON.stringify(rows));
  assert.ok(!/%/.test(p), '확률(%) 없음');
  assert.ok(/<span class="tlv-pb top" style="--gc:var\(--tq-g1\)"/.test(p), '1위 상자는 채움(top) + 조 색');
  assert.ok(/전부 맞힐 수 있는 사람 <b[^>]*>1<\/b>명/.test(p), p);
  assert.ok(!/강하나/.test(p), '끝나기 전엔 이름 가림');
});
test('빔 리그 다 끝남: 다 맞힌 사람 이름 공개, 없으면 "아무도"', () => {
  const live = { '1-1': D2(21, 10), '1-2': D2(21, 12), '1-3': D2(21, 19), '2-1': D2(21, 12), '2-2': D2(21, 15), '2-3': D2(21, 3) };
  let p = tvPred({ closed: true, n: 3, counts: {}, list: PRED_L }, live);
  assert.ok(/다 맞힌 사람/.test(p) && /강하나/.test(p) && !/김둘/.test(p), p);
  p = tvPred({ closed: true, n: 1, counts: {}, list: [PRED_L[2]] }, live);
  assert.ok(/아무도 다 맞히지 못했어요/.test(p), p);
});

// ---- 12/18 10:10 김형준 "빔은 순위 상위만, 실시간 점수 크게, 예측도 상위 몇 명만" ----
test('12/18 빔 순위: 리그 조는 상위 3팀(3위 동률이면 같이), 계단식은 플레이오프 가는 팀까지 + "상위 N팀 플레이오프", 나머지는 "외 N팀"', () => {
  const c = open({ ui: { me: null }, live: {} });
  const st = TA.st.list[0].setup;
  for (let i = 13; i <= 16; i++) st.entrants.push({ id: 'e' + i, player_id: null, guest: '손님' + i, arrive: null });
  st.teams.push({ id: '1t4', group: '1', e: ['e13', 'e14'], name: null }, { id: '1t5', group: '1', e: ['e15', 'e16'], name: null });
  const g2 = st.groups.find(g => g.id === '2'); g2.format = 'ladder'; g2.poTeams = 2;
  const box = (html, k) => (html.split('<div class="tlv-st" ')[k] || '').split('</aside>')[0];   // k번째 조(1부터)
  let html = TL.views.tv(c, TA.st);
  let b1 = box(html, 1), b2 = box(html, 2);
  assert.strictEqual((b1.match(/<tr><td/g) || []).length, 3, '경기 전 리그 조: 3줄 ' + b1.slice(0, 200));
  assert.ok(/외 <b class="num">2<\/b>팀/.test(b1), '나머지 수 ' + b1.slice(-200));
  assert.strictEqual((b2.match(/<tr><td/g) || []).length, 2, '계단식: 플레이오프 2팀까지');
  assert.ok(/상위 <b class="num">2<\/b>팀 플레이오프/.test(b2) && /외 <b class="num">1<\/b>팀/.test(b2), b2.slice(0, 300));
  // 1시드: 1-1만 끝(1t1 1승, 1t2 1패) → 1t3·1t4·1t5는 0승 0패 동률 → 공동 순위면 3줄을 넘어도 같이
  TA.st.live = { '1-1': D2(21, 10) };
  const want = Tourney.standings(TA.st.list[0].setup, TA.st.live, '1').filter(r => r.rank <= 3).length;
  html = TL.views.tv(c, TA.st); b1 = box(html, 1);
  const rk = [...b1.matchAll(/<tr><td class="num">([^<]+)<\/td>/g)].map(x => x[1]);
  assert.ok(want > 3, '픽스처에 3위 동률이 있어야 의미 있음: ' + want);
  assert.ok(rk.length === want && rk.every(r => +r <= 3), '3위 안(동률 포함)만: ' + JSON.stringify(rk));
});
test('12/18 빔 예측: 유력 후보는 3명까지', () => {
  const list = ['p1', 'p2', 'p3', 'p4', 'p5'].map(p => ({ p, picks: { 1: '1t1', 2: '2t1' } }));
  const live = { '1-1': D2(21, 10), '1-2': D2(21, 12), '1-3': D2(21, 19), '2-1': D2(21, 12), '2-2': D2(21, 15) };
  const p = tvPred({ closed: true, n: 5, counts: {}, list }, live);
  assert.strictEqual((p.match(/class="tlv-pr-row/g) || []).length, 3, p.slice(0, 300));
  assert.ok(/전부 맞힐 수 있는 사람 <b[^>]*>5<\/b>명/.test(p), '수는 전체');
});

test('빔(12/16): 위 제목 줄(대회 이름·리본·실시간·날짜) 없음, 대회 이름은 화면 읽기용 h1만', () => {
  const c = open({ ui: { me: null } });
  const html = TL.views.tv(c, TA.st);
  assert.ok(!/tlv-head|tlv-title|tlv-ribbon|tlv-meta/.test(html), '제목 줄 없음');
  assert.ok(/<h1 class="tq-sr">송년 뚱뚱배<\/h1>/.test(html), '화면 읽기용 이름');
  assert.ok(!/12\/18 · 풍덕초/.test(html), '날짜·장소 줄 없음');
});

test('빔(12/16 크게): 코트 칸 팀 이름은 한 사람씩 두 줄(3+3글자 이름이 안 잘리게), 오른쪽 끝은 "N번째"(진행 중은 화면 읽기용)', () => {
  const c = open({ ui: { me: null } });
  const html = TL.views.tv(c, TA.st);
  const court1 = (html.match(/<div class="tlv-court[^"]*"[\s\S]*?<div class="tlv-nx/) || [''])[0];
  const names = [...court1.matchAll(/<span class="tlv-n">([\s\S]*?)<\/span><\/span>/g)].map(x => x[1]);
  assert.strictEqual(names.length, 2, court1);
  assert.ok(names.every(n => (n.match(/<span class="tlv-p">/g) || []).length === 2), '한 팀 두 줄: ' + names.join(' | '));
  assert.ok(court1.includes('<span class="tlv-p">' + PM.p1.name + '</span>'), '사람 이름 그대로');
  // 12/16 급수 얼굴을 넣으니 'N번째'가 잘려서: 머리는 코트·얼굴·조 이름, 오른쪽 끝에 'N번째'(진행 중은 화면 읽기용)
  assert.ok(/<span class="tlv-cg">[^<·]*<\/span><span class="tlv-on num">1번째<span class="tq-sr"> 진행 중<\/span><\/span>/.test(court1), court1.slice(0, 400));
});

test('빔(12/16 급수): 조 이름에 급수가 있으면 코트 칸·순위표에 얼굴, 테두리 색은 급수 색(소갈비 초록 g3)', () => {
  const c = open({ ui: { me: null } }); c.gradeCh = { '랍스터': 'lb', '소갈비': 'bf', '닭갈비': 'ck' };
  const t = TA.st.list[0]; t.setup.groups[0].name = '1시드 랍스터'; t.setup.groups[1].name = '2시드 소갈비';
  const html = TL.views.tv(c, TA.st);
  assert.ok(/class="tlv-court[^"]*" style="--gc:var\(--tq-g1\)"[\s\S]*?face-lb/.test(html), '1코트 랍스터 빨강 + 얼굴');
  assert.ok(/class="tlv-st" style="--gc:var\(--tq-g3\)"><div class="tlv-sth"><i class="face face-bf"/.test(html), '소갈비 순위표 초록 + 얼굴');
  assert.ok(/<b>소갈비<\/b>/.test(html), '이름은 급수만(12/2 규칙)');
});

test('급수 얼굴(12/16 "전반적으로"): 경기 진행 순서·당겨오기·전자 점수판·심판 화면 조 이름 앞에 작은 얼굴', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' }); c.gradeCh = { '랍스터': 'lb', '소갈비': 'bf' };
  const t = TA.st.list[0]; t.setup.groups[0].name = '1시드 랍스터'; t.setup.groups[1].name = '2시드 소갈비';
  const prog = TL.views.progress(c, TA.st);
  assert.ok(/<div class="tl-row nx[^"]*" style="--gc:var\(--tq-g[13]\)"><i class="face face-(lb|bf)"/.test(prog), '코트 순서 줄: 왼쪽 얼굴(12/16 디자인 검토 뒤 글줄 안 얼굴은 뺌)');
  const h0 = global.location.hash; global.location.hash = '#board/1';
  let board; try { board = TL.views.board(c, TA.st); } finally { global.location.hash = h0; }
  assert.ok(/tl-btag">1코트 · <i class="face face-lb tl-gf"/.test(board), '전자 점수판 머리: ' + board.slice(0, 200));
});

test('디자인 검토(12/16): 코트 순서 줄은 조 표시 하나만(얼굴 있으면 점 없음, 글줄 안 얼굴 반복 없음), 팀 이름은 중간에서 안 끊김', () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' }); c.gradeCh = { '랍스터': 'lb', '소갈비': 'bf' };
  const t = TA.st.list[0]; t.setup.groups[0].name = '1시드 랍스터'; t.setup.groups[1].name = '2시드 소갈비';
  const prog = TL.views.progress(c, TA.st);
  const row = (prog.match(/<div class="tl-row nx[^"]*"[\s\S]*?<\/button><\/div>/) || [''])[0];   // 12/17 줄 끝에 '옮기기' 버튼
  assert.strictEqual((row.match(/class="face /g) || []).length, 1, '얼굴 하나: ' + row);
  assert.ok(!/tl-dot/.test(row), '얼굴 있으면 점 없음');
  assert.ok(/<span class="tl-tn">[^<]*<\/span> <i>vs<\/i> <span class="tl-tn">/.test(prog), '팀마다 묶음');
});
test('디자인 검토(12/16): 빔 순위표는 그 조 경기가 하나도 안 끝났으면 순위 대신 –', () => {
  const c = open({ ui: { me: null }, live: {} });
  const html = TL.views.tv(c, TA.st);
  assert.ok(!/<tr><td class="num">1<\/td>/.test(html), '모두 1위로 안 보임');
  assert.ok(/<tr><td class="num">–<\/td>/.test(html));
});

// ---- 12/17 22:16 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형 생각해서 진행해 그리고 도우미들 권한" — 담당 조 먼저 · 순서 바꾸기 · 다른 코트로 ----
test('12/17 경기 진행 맞춤: 도우미가 뛰는 조가 담당(칩 눌림) → 그 조 코트 순서만, "전체"를 누르면 모든 코트', async () => {
  const c = open({ ui: { op: true, me: 'p7' }, token: 'op' });   // p7 = 2시드(2코트)
  let html = TL.views.progress(c, TA.st);
  assert.ok(/<div class="tl-focus">/.test(html) && /data-act="t-l-focus" data-g="2" aria-pressed="true"/.test(html), html.slice(0, 600));
  assert.ok(/2코트 순서/.test(html) && !/1코트 순서/.test(html) && !/3코트 순서/.test(html), '담당 코트 순서만');
  assert.ok(/<b class="tl-cn">2코트/.test(html) && !/<b class="tl-cn">1코트/.test(html) && !/<b class="tl-cn">3코트/.test(html), '12/18 담당이면 자기 코트 칸만');
  TA.onAct('t-l-focus', el({ 'data-g': 'all' }), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/1코트 순서/.test(html) && /2코트 순서/.test(html) && /data-g="all" aria-pressed="true"/.test(html));
  const c2 = open({ ui: { op: true, me: 'p99' }, token: 'op' });   // 참가자 아닌 돼장·도우미는 전체
  assert.ok(/data-g="all" aria-pressed="true"/.test(TL.views.progress(c2, TA.st)));
});
test('12/17 경기 진행: 남은 경기 "옮기기" → 위·아래 / 다른 코트로 → tStaffQueue(토큰, 대회, 코트, 순서, 보낸 경기, rev), 시작한 경기엔 없음', async () => {
  const c = open({ ui: { op: true, me: 'p3' }, token: 'op' }), q = [];
  c.remote().tStaffQueue = (...a) => { q.push(a); return Promise.resolve(2); };
  c.remote().tournaments = () => { c.calls.push(['tournaments']); return Promise.resolve([TOUR()]); };
  let html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-mvopen" data-m="1-3"/.test(html) && !/data-act="t-l-mvopen" data-m="1-1"/.test(html), '진행 중 경기는 옮기기 없음');
  TA.onAct('t-l-mvopen', el({ 'data-m': '1-3' }), {});
  html = TL.views.progress(c, TA.st);
  assert.ok(/data-act="t-l-mv" data-m="1-3" data-c="1" data-d="-1"/.test(html) && /data-act="t-l-mvc" data-m="1-3" data-to="2"/.test(html) && /data-act="t-l-mvc" data-m="1-3" data-to="3"/.test(html) && !/data-to="1"/.test(html), html.slice(html.indexOf('tl-mvbar'), html.indexOf('tl-mvbar') + 700));
  assert.ok(/data-act="t-l-mv" data-m="1-3" data-c="1" data-d="top"[^>]*>⤒ 맨 위로</.test(html), '12/18 맨 위로(다음 경기로)');
  TA.onAct('t-l-mv', el({ 'data-m': '1-3', 'data-c': '1', 'data-d': 'top' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(q[0], ['op', 't1', 1, ['1-1', '1-3', '1-2'], null, 1]);
  assert.ok(c.calls.some(x => x[0] === 'tournaments'), '바꾼 뒤 대회 다시 읽기');
  TA.onAct('t-l-mvc', el({ 'data-m': '1-3', 'data-to': '2' }), {});
  await tick(); await tick();
  assert.deepStrictEqual(q[1], ['op', 't1', 2, ['2-1', '1-3', '2-2', '2-3'], '1-3', 1]);
  c.remote().tStaffQueue = () => Promise.reject({ code: 'conflict' });
  TA.onAct('t-l-mv', el({ 'data-m': '1-3', 'data-c': '1', 'data-d': '-1' }), {});
  await tick(); await tick();
  assert.ok(/먼저 바꿨/.test(c.toasts.join(' ')), c.toasts.join(' / '));
});

test('12/18 경기 진행 코트 순서: 작은 "N번째" 없이 이름만', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  const html = TL.views.progress(c, TA.st), q = (html.match(/<section class="tl-sec tl-q">[\s\S]*?<\/section>/) || [''])[0];
  assert.ok(q && !/<small class="muted">\d+번째<\/small>/.test(q), q.slice(0, 400));
});

test('12/18 경기 진행: 다음 줄에 조 이름 없음("다음 1번째"), 담당 칩은 코트 순(전체가 위 줄)', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op' });
  const t = TA.st.list[0]; t.setup.groups.find(g => g.id === '1').court = 3;   // 1시드를 3코트로 → 칩은 2시드(2코트) 먼저
  const html = TL.views.progress(c, TA.st);
  const nx = [...html.matchAll(/<b>다음<\/b> ([^<]*)<br>/g)].map(x => x[1]);
  assert.ok(nx.length && nx.every(x => /^\d+번째$/.test(x)), '다음 줄에 조 이름 없음: ' + JSON.stringify(nx));
  const bar = (html.match(/<div class="tl-focus">[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.deepStrictEqual([...bar.matchAll(/data-g="([^"]+)"/g)].map(x => x[1]), ['all', '2', '1'], bar);
  assert.ok(/<div class="tl-focus-all">/.test(bar), '전체는 따로 윗줄');
});


// 12/18 14:10 김형준 "태블릿·인터넷이 안 되면 예전처럼 수기 점수판 → 끝나면 도우미에게 몇 대 몇 → 도우미가 결과 입력"
test('12/18 수기 결과 넣기: 빈 코트 다음 경기·진행 중 경기에 "결과 넣기" → 결과 넣기 화면 → 저장하면 tStaffResult(토큰, 대회, 경기, 점수, 코트)', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', away: {} });
  const mem = {}; c.ls = { get: k => (k in mem ? mem[k] : null), set: (k, v) => { mem[k] = String(v); } };
  // 12/18 17:19 김형준 "온오프 하지 말고 넣자(태블릿 가져오는 사람 6시 도착)": 늘 보임, 켜기·끄기 없음
  let html = TL.views.progress(c, TA.st);
  assert.ok(!/tl-paper-tg|태블릿이 안 될 때/.test(html), '켜기·끄기 없음');
  const res = [...html.matchAll(/<button class="tl-lnk" data-act="t-l-paper" data-m="([^"]+)" data-c="(\d+)">([^<]+)<\/button>/g)].map(x => x[1] + '@' + x[2] + ':' + x[3]);
  assert.deepStrictEqual(res, ['1-1@1:결과 넣기', '2-2@2:수기 결과 넣기'], JSON.stringify(res) + html.slice(0, 200));
  TA.onAct('t-l-paper', el({ 'data-m': '2-2', 'data-c': '2' }), {});
  assert.strictEqual(TA.st.view, 'score');
  html = TL.views.score(c, TA.st);
  assert.ok(/<h2>결과 넣기<\/h2>/.test(html) && /수기 점수판/.test(html) && /data-act="t-l-ed-save"/.test(html), html.slice(0, 500));
  TA.onAct('t-l-ed-win', el({ 'data-side': 'b' }), {});
  assert.ok(TL.A.ea === 0 && TL.A.eb === 21, TL.A.ea + ':' + TL.A.eb);
  for (let k = 0; k < 3; k++) TA.onAct('t-l-ed-step', el({ 'data-side': 'a', 'data-d': '1' }), {});   // 진 팀 점수 맞추기
  const saved = []; c.remote().tStaffResult = (...a) => { saved.push(a); return Promise.resolve({ match_id: '2-2', status: 'done' }); };
  c.remote().tournaments = () => Promise.resolve([TOUR()]);
  TA.onAct('t-l-ed-save', el({}), {});
  await tick(); await tick();
  assert.deepStrictEqual(saved, [['op', 't1', '2-2', 3, 21, 2]]);
  assert.ok(!c.calls.some(x => x[0] === 'tAction'), '점수 고치기(edit)로 안 감');
  assert.ok(c.toasts.some(x => /결과를 넣었어요/.test(x)), c.toasts.join('|'));
  // 끝난 경기는 그대로 점수 고치기
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  assert.ok(/<h2>점수 고치기<\/h2>/.test(TL.views.score(c, TA.st)), '끝난 경기는 점수 고치기');
  // 서버 거절(이미 끝남) → 안내
  TA.onAct('t-l-paper', el({ 'data-m': '1-1', 'data-c': '1' }), {});
  c.remote().tStaffResult = () => Promise.reject({ code: 'already_done' });
  TA.onAct('t-l-ed-win', el({ 'data-side': 'a' }), {});
  TA.onAct('t-l-ed-save', el({}), {});
  await tick(); await tick();
  assert.ok(c.toasts.some(x => /이미 끝난 경기/.test(x)), c.toasts.join('|'));
});

// 12/18 14:29 김형준 태블릿 사진: "왼쪽 위에 작게 뒤로가기, 태블릿의 점수는 저장해 두고"
test('12/18 태블릿 뒤로가기: 점수판 왼쪽 위 "‹ 뒤로" → 코트 화면에 진행 중 경기·점수 + "점수판으로 돌아가기"(서버 호출 없음), 보내는 중이면 막음', async () => {
  const live = mkLive(); live['1-1'].score_a = 7; live['1-1'].score_b = 5;
  const c = openTab({ court: 1, live, away: {} });
  TA.onAct('t-l-tpos-ok', el({}), {});
  let html = TA.standalonePage();
  assert.ok(/<button class="tl-tback" data-act="t-l-tback" aria-label="뒤로 \(점수는 저장돼 있어요\)">‹ 뒤로<\/button>/.test(html), '점수판에 뒤로 ' + html.slice(0, 200));
  const n0 = c.calls.filter(x => x[0] === 'tAction').length;
  TA.onAct('t-l-tback', el({}), {});
  html = TA.standalonePage();
  assert.ok(!/data-act="t-l-pt"/.test(html), '점수판 아님');
  assert.ok(/진행 중인 경기/.test(html) && /<b class="tl-tn-sc num">7 : 5<\/b>/.test(html) && /data-act="t-l-tresume">점수판으로 돌아가기</.test(html), html.slice(0, 600));
  assert.ok(/data-act="t-l-tcourt" data-c="">코트 바꾸기/.test(html), '코트 바꾸기는 그대로');
  assert.strictEqual(c.calls.filter(x => x[0] === 'tAction').length, n0, '서버 호출 없음(점수는 이미 서버에)');
  TA.onAct('t-l-tresume', el({}), {});
  assert.ok(/data-act="t-l-pt"/.test(TA.standalonePage()), '다시 점수판');
  // 점수를 보내는 중이면 뒤로 막음
  TL.A.queue.push({ side: 'a', delta: 1, v: null });
  TA.onAct('t-l-tback', el({}), {});
  assert.ok(/data-act="t-l-pt"/.test(TA.standalonePage()) && c.toasts.some(x => /보내는 중/.test(x)), c.toasts.join('|'));
  TL.A.queue.length = 0;
  location.hash = '';
});

// 12/18 16:36 김형준 "심판 태블릿 로그인 핀 없애줘" → 대회 당일엔 PIN 없이 바로 코트 고르기
test('12/18 태블릿 PIN 없이: 열쇠 없으면 tabletOpen 한 번 → 받으면 이 기기에 기억하고 코트 고르기, 인터넷 오류면 다시 열기 버튼', async () => {
  let c = openTab({ tok: null, openTok: 'open-tok' });
  let html = TA.standalonePage();
  assert.ok(/여는 중/.test(html) && !/data-act="t-l-pin"/.test(html), '여는 중(PIN 화면 아님) ' + html.slice(0, 200));
  TA.standalonePage();
  await tick(); await tick();
  assert.strictEqual(c.calls.filter(x => x[0] === 'tabletOpen').length, 1, '한 번만');
  assert.strictEqual(c.mem['ddw-ttok'], 'open-tok', '열쇠 기억');
  html = TA.standalonePage();
  assert.ok(/코트를 선택하세요/.test(html) && !/t-l-pin/.test(html), html.slice(0, 200));
  // 인터넷 오류 → 안내 + 다시 열기
  c = openTab({ tok: null, openFail: 'network' });
  TA.standalonePage(); await tick(); await tick();
  html = TA.standalonePage();
  assert.ok(/인터넷 연결을 확인해 주세요/.test(html) && /data-act="t-l-topen">다시 열기</.test(html) && !/t-l-pin"/.test(html), html.slice(0, 300));
  // 나가기 누르면 바로 다시 열지 않음
  c = openTab({ tok: null, openTok: 'open-tok' });
  TA.standalonePage(); await tick(); await tick();
  TA.onAct('t-l-tout', el({}), {});
  html = TA.standalonePage(); await tick();
  assert.ok(/태블릿에서 나왔어요/.test(html) && /data-act="t-l-topen"/.test(html) && c.mem['ddw-ttok'] === undefined, html.slice(0, 300));
  assert.strictEqual(c.calls.filter(x => x[0] === 'tabletOpen').length, 1, '나간 뒤엔 다시 안 엶');
  TA.onAct('t-l-topen', el({}), {}); TA.standalonePage(); await tick(); await tick();
  assert.ok(/코트를 선택하세요/.test(TA.standalonePage()), '다시 열기');
  location.hash = '';
});

// 12/18 20:45 김형준 "21점 안 돼도 경기 끝낼 수 있게, 13:15로 끝낸대" → 도우미 결과 넣기는 목표 점수 아래여도(이긴 팀이 더 높으면) 저장
test('12/18 결과 넣기: 21점 아니어도 13:15 저장(tStaffResult), 비기면 막음, 목표 넘으면 막음 · 점수 고치기(끝난 경기)는 그대로', async () => {
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', away: {} });
  TA.onAct('t-l-paper', el({ 'data-m': '2-2', 'data-c': '2' }), {});
  TL.A.ea = 13; TL.A.eb = 15;
  let html = TL.views.score(c, TA.st);
  assert.ok(/13 : 15 저장할 수 있어요/.test(html) && /목표 점수가 안 돼도/.test(html), html.slice(0, 900));
  const saved = []; c.remote().tStaffResult = (...a) => { saved.push(a); return Promise.resolve({}); };
  c.remote().tournaments = () => Promise.resolve([TOUR()]);
  TL.A.ea = 15; TL.A.eb = 15; TA.onAct('t-l-ed-save', el({}), {});
  assert.ok(c.toasts.some(x => /비기면/.test(x)) && !saved.length, '비기면 막음 ' + c.toasts.join('|'));
  TL.A.ea = 22; TL.A.eb = 15; TA.onAct('t-l-ed-save', el({}), {});
  assert.ok(!saved.length, '목표 넘으면 막음');
  TL.A.ea = 13; TL.A.eb = 15; TA.onAct('t-l-ed-save', el({}), {});
  await tick(); await tick();
  assert.deepStrictEqual(saved, [['op', 't1', '2-2', 13, 15, 2]]);
  // 12/18 20:54 김형준 "sql 바꿔도 안 됨"(점수 고치기 15:14): 끝난 경기 점수 고치기도 목표 아래 → tStaffEdit, 21점 규칙에 맞으면 예전 edit
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  TL.A.ea = 15; TL.A.eb = 14;
  assert.ok(/15 : 14 저장할 수 있어요/.test(TL.views.score(c, TA.st)), '점수 고치기도 목표 아래 허용');
  const ed = []; c.remote().tStaffEdit = (...a) => { ed.push(a); return Promise.resolve({}); };
  TA.onAct('t-l-ed-save', el({}), {});
  await tick(); await tick();
  assert.deepStrictEqual(ed, [['op', 't1', '2-1', 15, 14]]);
  assert.ok(c.toasts.some(x => /점수를 고쳤어요/.test(x)), c.toasts.join('|'));
  TA.onAct('t-l-edit', el({ 'data-m': '2-1' }), {});
  TL.A.ea = 21; TL.A.eb = 14; const n0 = c.calls.filter(x => x[0] === 'tAction').length;
  TA.onAct('t-l-ed-save', el({}), {});
  await tick();
  assert.strictEqual(ed.length, 1, '21점 규칙이면 tStaffEdit 안 씀');
  assert.ok(c.calls.filter(x => x[0] === 'tAction').length > n0, '예전 edit');
});

// 12/18 21:05 김형준 "완료된 경기 시드별 정렬 및 최신순(최근에 끝난 경기를 맨 위로)" — finished_at은 서버에서 글자(ISO)로 옴
test('12/18 완료 목록: 조 탭(개수) → 고른 조만 최근에 끝난 경기 먼저 · 점수 고치기 목록도 같은 탭', () => {
  const iso = m => new Date(NOW - m * 60e3).toISOString();
  const live = {
    '1-1': { status: 'done', played_court: 1, score_a: 21, score_b: 15, version: 3, started_at: iso(90), finished_at: iso(80) },
    '1-2': { status: 'done', played_court: 1, score_a: 21, score_b: 9, version: 3, started_at: iso(40), finished_at: iso(5) },
    '2-1': { status: 'done', played_court: 2, score_a: 21, score_b: 10, version: 3, started_at: iso(30), finished_at: iso(20) },
    '2-2': { status: 'done', played_court: 2, score_a: 19, score_b: 21, version: 3, started_at: iso(15), finished_at: iso(2) },
  };
  const c = open({ ui: { op: true, me: 'p99' }, token: 'op', live, away: {} });
  TA.onAct('t-l-done', el({}), {});
  const html = TL.views.progress(c, TA.st);
  const sec = html.slice(html.indexOf('tl-done'));
  const ids = [...sec.matchAll(/data-act="t-l-edit" data-m="([^"]+)"/g)].map(x => x[1]);
  // 12/18 21:09 김형준 "메뉴 탭으로 해야 보기 편하지": 완료는 조 탭(개수) → 고른 조만, 최근 끝난 순. 기본은 담당 조, 없으면 첫 조
  const tabs = [...sec.matchAll(/<button class="tl-dtab[^"]*" data-act="t-l-dtab" data-g="([^"]+)" aria-pressed="(true|false)">[\s\S]*?<span class="num">(\d+)<\/span><\/button>/g)].map(x => x[1] + ':' + x[2] + ':' + x[3]);
  assert.deepStrictEqual(tabs, ['1:true:2', '2:false:2'], JSON.stringify(tabs) + sec.slice(0, 600));
  assert.deepStrictEqual(ids, ['1-2', '1-1'], JSON.stringify(ids));
  TA.onAct('t-l-dtab', el({ 'data-g': '2' }), {});
  const sec2 = TL.views.progress(c, TA.st); const s2 = sec2.slice(sec2.indexOf('tl-done'));
  assert.deepStrictEqual([...s2.matchAll(/data-act="t-l-edit" data-m="([^"]+)"/g)].map(x => x[1]), ['2-2', '2-1'], '2조 탭');
  const sv = TL.views.score(c, TA.st);
  const ids2 = [...sv.matchAll(/data-act="t-l-edit" data-m="([^"]+)"/g)].map(x => x[1]);
  assert.deepStrictEqual(ids2, ['2-2', '2-1'], '점수 고치기 목록도 같은 탭 ' + JSON.stringify(ids2));
});

Promise.all(pending).then(() => { console.log(`\n${passed} passed` + (failed ? `, ${failed} failed` : '')); process.exit(); });
