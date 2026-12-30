// 외부 배포(Supabase + GitHub Pages) 테스트 (node deploy.test.js) — 구현 전에 작성
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let passed = 0;
const pending = [];
function test(name, fn) {
  pending.push(Promise.resolve().then(fn).then(
    () => { passed++; console.log('  ok  ' + name); },
    e => { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }));
}

let R = null;
try { R = require('./remote.js'); } catch (e) { }
function need() { if (!R) throw new Error('remote.js 없음'); return R; }

function memStore() {
  const m = {};
  return { m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = String(v); }, del: k => { delete m[k]; } };
}
// supabase-js 클라이언트 흉내: rpc(name, args) → { data, error }
function fakeClient(handlers, row) {
  const calls = [];
  return {
    calls,
    rpc(name, args) { calls.push([name, args]); return Promise.resolve(handlers[name](args)); },
    from(t) {
      const q = { select() { return q; }, eq() { return q; }, single() { calls.push(['select', t]); return Promise.resolve(row()); } };
      return q;
    },
  };
}
const SAMPLE = { v: 1, rev: 7, savedAt: '2026-10-17T16:34:24.102Z', settings: { club: 'x', pin: { salt: 's', hash: 'h' }, groups: [] }, players: [], weeks: [] };

console.log('remote.js');
test('publicState: settings.pin·rev·savedAt을 빼고 원본은 그대로', () => {
  const p = need().publicState(SAMPLE);
  assert.strictEqual(p.settings.pin, undefined);
  assert.strictEqual(p.rev, undefined);
  assert.strictEqual(p.savedAt, undefined);
  assert.strictEqual(p.settings.club, 'x');
  assert.ok(SAMPLE.settings.pin, '원본 변경 금지');
});
test('fromRow: DB 행을 앱 state로 (rev, savedAt 채우고 pin 제거)', () => {
  const s = need().fromRow({ state: { settings: { club: 'x', pin: { hash: 'h' } }, players: [], weeks: [] }, rev: 8, saved_at: '2026-10-19T00:00:00Z' });
  assert.strictEqual(s.rev, 8);
  assert.strictEqual(s.savedAt, '2026-10-19T00:00:00Z');
  assert.strictEqual(s.settings.pin, undefined);
});
test('errorCode: 서버 에러를 구분', () => {
  const E = need().errorCode;
  assert.strictEqual(E({ message: 'stale_rev', code: 'P0001' }).code, 'stale_rev');
  assert.strictEqual(E({ message: 'unauthorized', code: 'P0001' }).code, 'unauthorized');
  assert.strictEqual(E({ message: 'no_pin', code: 'P0001' }).code, 'no_pin');
  assert.strictEqual(E({ message: 'TypeError: Failed to fetch', code: '' }).code, 'network');
  assert.strictEqual(E({ message: 'something else' }).code, 'error');
  assert.strictEqual(E(null).code, 'error');
});
test('토큰: 30일 보관, 만료되면 없음, 지우기', () => {
  const r = need(), ls = memStore(), now = Date.UTC(2026, 9, 19);
  r.saveToken(ls, 'tok-1', now);
  assert.strictEqual(r.loadToken(ls, now + 29 * 864e5), 'tok-1');
  assert.strictEqual(r.loadToken(ls, now + 31 * 864e5), null);
  r.saveToken(ls, 'tok-2', now);
  r.clearToken(ls);
  assert.strictEqual(r.loadToken(ls, now), null);
});
test('토큰: 저장소가 깨져 있어도 예외 없이 null', () => {
  const r = need(), ls = memStore();
  ls.set(r.TOKEN_KEY, '{not json');
  assert.strictEqual(r.loadToken(ls, Date.now()), null);
  const broken = { get() { throw new Error('blocked'); }, set() { throw new Error('blocked'); }, del() { throw new Error('blocked'); } };
  assert.strictEqual(r.loadToken(broken, Date.now()), null);
  r.saveToken(broken, 't', Date.now());
  r.clearToken(broken);
});
test('api.load: app_state 1행을 읽어 앱 state로', async () => {
  const c = fakeClient({}, () => ({ data: { state: { settings: {}, players: [], weeks: [] }, rev: 7, saved_at: 't' }, error: null }));
  const s = await need().api(c).load();
  assert.strictEqual(s.rev, 7);
  assert.deepStrictEqual(c.calls[0], ['select', 'app_state']);
});
test('api.save: pin 뺀 state와 expected_rev를 보내고 새 rev를 돌려받음', async () => {
  const c = fakeClient({ save_state: () => ({ data: 8, error: null }) });
  const rev = await need().api(c).save('tok', SAMPLE, 7);
  assert.strictEqual(rev, 8);
  const [name, args] = c.calls[0];
  assert.strictEqual(name, 'save_state');
  assert.strictEqual(args.token, 'tok');
  assert.strictEqual(args.expected_rev, 7);
  assert.strictEqual(args.new_state.settings.pin, undefined);
  assert.strictEqual(args.new_state.rev, undefined);
});
test('api.save: stale_rev는 code로 구분돼 reject', async () => {
  const c = fakeClient({ save_state: () => ({ data: null, error: { message: 'stale_rev', code: 'P0001' } }) });
  await assert.rejects(need().api(c).save('tok', SAMPLE, 6), e => e.code === 'stale_rev');
});
test('api.login: 맞으면 토큰, 틀리면 null, PIN 미설정이면 no_pin', async () => {
  const r = need();
  assert.strictEqual(await r.api(fakeClient({ admin_login: a => ({ data: a.pin === '1234' ? 'tok' : null, error: null }) })).login('1234'), 'tok');
  assert.strictEqual(await r.api(fakeClient({ admin_login: () => ({ data: null, error: null }) })).login('0000'), null);
  await assert.rejects(r.api(fakeClient({ admin_login: () => ({ data: null, error: { message: 'no_pin' } }) })).login('1'), e => e.code === 'no_pin');
});
test('api.check / changePin / logout: RPC 이름과 인자', async () => {
  const c = fakeClient({ admin_check: () => ({ data: true, error: null }), change_pin: () => ({ data: null, error: null }), admin_logout: () => ({ data: null, error: null }) });
  const a = need().api(c);
  assert.strictEqual(await a.check('tok'), true);
  await a.changePin('tok', '1111', '2222');
  await a.logout('tok');
  assert.deepStrictEqual(c.calls.map(x => x[0]), ['admin_check', 'change_pin', 'admin_logout']);
  assert.deepStrictEqual(c.calls[1][1], { token: 'tok', old_pin: '1111', new_pin: '2222' });
});

// 돼블스플랜: 표 읽기 흉내 (select·eq·order·limit 기록)
function tableClient(rows, handlers) {
  const calls = [];
  return {
    calls,
    rpc(name, args) { calls.push(['rpc', name, args]); return Promise.resolve(handlers[name](args)); },
    from(t) {
      const c = ['from', t];
      calls.push(c);
      const q = {
        select(s) { c.push('select:' + s); return q; }, eq(k, v) { c.push(k + '=' + v); return q; },
        order(k, o) { c.push('order:' + k + (o && o.ascending === false ? ' desc' : '')); return q; }, limit(n) { c.push('limit:' + n); return q; },
        then(res, rej) { return Promise.resolve({ data: rows[t] || [], error: null }).then(res, rej); },
      };
      return q;
    },
  };
}
test('api 예측: counts·events·close·predictions를 그 주 기준으로 읽음', async () => {
  const c = tableClient({ prediction_counts: [{ match_id: 'm1', side: 'a', mode: 'high', n: 2 }] }, {});
  const a = need().api(c);
  assert.deepStrictEqual(await a.predCounts('2026-11-18'), [{ match_id: 'm1', side: 'a', mode: 'high', n: 2 }]);
  await a.predEvents('2026-11-18');
  await a.predClose('2026-11-18');
  await a.predictions();
  assert.deepStrictEqual(c.calls[0].slice(0, 2), ['from', 'prediction_counts']);
  assert.ok(c.calls[0].includes('week_date=2026-11-18'));
  assert.ok(c.calls[1].includes('order:id desc') && c.calls[1].some(x => /^limit:\d+$/.test(x)), '이벤트는 최신순 일부만');
  assert.deepStrictEqual(c.calls.map(x => x[1]), ['prediction_counts', 'prediction_events', 'prediction_close', 'predictions']);
});
test('api.submitPrediction: RPC 이름·인자, 마감 후는 closed 코드', async () => {
  const picks = [{ match: 'm1', side: 'a' }];
  const c = tableClient({}, { submit_prediction: () => ({ data: 't', error: null }) });
  await need().api(c).submitPrediction('2026-11-18', 'p001', 'high', picks);
  assert.deepStrictEqual(c.calls[0], ['rpc', 'submit_prediction', { week_date: '2026-11-18', player_id: 'p001', mode: 'high', picks }]);
  const bad = tableClient({}, { submit_prediction: () => ({ data: null, error: { message: 'closed', code: 'P0001' } }) });
  await assert.rejects(need().api(bad).submitPrediction('2026-11-18', 'p001', 'high', picks), e => e.code === 'closed');
  for (const m of ['bad_player', 'dup_match', 'bad_match', 'bad_count', 'bad_side', 'no_week', 'bad_quota']) assert.strictEqual(need().errorCode({ message: m }).code, m);
});
test('api 예측 관리: 토큰과 함께 목록·수정·삭제, 마감 스냅숏', async () => {
  const ok = () => ({ data: [], error: null });
  const c = tableClient({}, { admin_list_predictions: ok, admin_upsert_prediction: ok, admin_delete_prediction: ok, close_snapshot: ok });
  const a = need().api(c);
  await a.adminListPredictions('tok', '2026-11-18');
  await a.adminUpsertPrediction('tok', '2026-11-18', 'p001', 'safe', []);
  await a.adminDeletePrediction('tok', '2026-11-18', 'p001');
  await a.closeSnapshot('2026-11-18');
  assert.deepStrictEqual(c.calls.map(x => x[1]), ['admin_list_predictions', 'admin_upsert_prediction', 'admin_delete_prediction', 'close_snapshot']);
  assert.deepStrictEqual(c.calls[1][2], { token: 'tok', week_date: '2026-11-18', player_id: 'p001', mode: 'safe', picks: [] });
  assert.deepStrictEqual(c.calls[2][2], { token: 'tok', week_date: '2026-11-18', player_id: 'p001' });
});
test('api.watchPredictions: Realtime이 없거나 꺼져 있으면 구독 안 하고 live=false', () => {
  const r = need();
  const w = r.api(tableClient({}, {})).watchPredictions('2026-11-18', () => { });
  assert.strictEqual(w.live(), false);
  w.stop();
  const subs = [];
  const rt = { channel(n) { const ch = { on(ev, f, cb) { subs.push(f); return ch; }, subscribe(cb) { cb('SUBSCRIBED'); return ch; } }; return ch; }, removeChannel() { } };
  const off = r.api(rt, { realtime: false }).watchPredictions('2026-11-18', () => { });
  assert.strictEqual(off.live(), false);
  assert.strictEqual(subs.length, 0);
  const on = r.api(rt).watchPredictions('2026-11-18', () => { });
  assert.strictEqual(on.live(), true);
  assert.deepStrictEqual(subs.map(f => f.table).sort(), ['prediction_counts', 'prediction_events']);
  assert.ok(subs.every(f => f.filter === 'week_date=eq.2026-11-18'));
});

// 돼장 요청 → Edge Function 'rematch'
function fnClient(reply) {
  const calls = [];
  return { calls, functions: { invoke(name, opts) { calls.push([name, opts]); return Promise.resolve(reply); } } };
}
test('api.rematch: 토큰과 요청을 rematch 함수로 보내고 plan·설명을 돌려받음', async () => {
  const c = fnClient({ data: { ok: true, plan: { edits: [] }, explanation: '바꿨어요', usage: { input_tokens: 10, output_tokens: 5 } }, error: null });
  const r = await need().api(c).rematch('tok', { request: '철수랑 영희 떼어줘', date: '2026-10-21' });
  assert.strictEqual(c.calls[0][0], 'rematch');
  assert.strictEqual(c.calls[0][1].body.token, 'tok');
  assert.strictEqual(c.calls[0][1].body.request, '철수랑 영희 떼어줘');
  assert.deepStrictEqual(r.plan, { edits: [] });
  assert.strictEqual(r.explanation, '바꿨어요');
});
test('api.rematch: 함수가 ok:false면 code로 reject (unauthorized, ai_limit …)', async () => {
  const r = need();
  await assert.rejects(r.api(fnClient({ data: { ok: false, code: 'ai_limit' }, error: null })).rematch('t', {}), e => e.code === 'ai_limit');
  await assert.rejects(r.api(fnClient({ data: null, error: { message: 'Failed to send a request to the Edge Function' } })).rematch('t', {}), e => e.code === 'network');
});

test('schema.sql pred_check: 조별 고정(bad_quota)이 logic.js PREDICT.quota와 같음', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  // 2026-12-01: 기본값은 pred_quota_of(그 주 predQuota가 없거나 잘못됐을 때)로 옮김
  const fq = sql.match(/function public\.pred_quota_of\(q jsonb\)[\s\S]*?end \$\$;/);
  const m = fq && fq[0].match(/d jsonb := '(\{[^']*\})'/);
  assert.ok(m, 'pred_quota_of에 조별 고정 기본값이 없음');
  assert.deepStrictEqual(JSON.parse(m[1]), require('./logic.js').PREDICT.quota);
  assert.ok(/raise exception 'bad_quota'/.test(sql), 'bad_quota 오류 없음');
  assert.ok(/function public\.prediction_match_pools\(d date\)/.test(sql), '경기→조 함수 없음');
});
test('schema.sql 경기 진행: availability 테이블(읽기만 공개)·본인/돼장 RPC·Realtime (2026-11-20)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(/create table if not exists public\.availability \(/.test(sql), 'availability 테이블 없음');
  assert.ok(/check \(status in \('late', 'away', 'out'\)\)/.test(sql), '상태 값 제한 없음');
  assert.ok(/alter table public\.availability enable row level security/.test(sql), 'RLS 안 켬');
  assert.ok(/revoke all on public\.availability from anon, authenticated/.test(sql) && /grant select on public\.availability to anon, authenticated/.test(sql), '읽기만 공개가 아님');
  const self = sql.match(/function public\.set_availability\([\s\S]*?end \$\$;/);
  assert.ok(self, '본인용 set_availability 없음');
  for (const code of ['not_today', 'not_attending', 'admin_locked', 'bad_status', 'bad_minutes']) assert.ok(self[0].includes("'" + code + "'"), 'set_availability에 ' + code + ' 검사 없음');
  assert.ok(/p_status not in \('late', 'away', 'here'\)/.test(self[0]), '회원이 오늘 못 함(out)을 직접 넣을 수 있음');
  const adm = sql.match(/function public\.admin_set_availability\([\s\S]*?end \$\$;/);
  assert.ok(adm && /live_check\(/.test(adm[0]), '돼장용 admin_set_availability가 토큰을 확인하지 않음');  // 진행 PIN 뒤로 돼장·도우미 둘 다
  assert.ok(/public\.set_availability\(date, text, text, int\)/.test(sql) && /public\.admin_set_availability\(uuid, date, text, text, int\)/.test(sql), 'RPC 실행 권한(grant execute) 없음');
  for (const t of ['availability', 'app_state']) assert.ok(new RegExp("tablename = '" + t + "'[\\s\\S]*?add table public\\." + t).test(sql), t + ' Realtime 등록 없음');
});
test('api 경기 진행: 자리 비움 읽기·본인/돼장 저장, 상태(app_state)·자리 비움 Realtime 구독', async () => {
  const ok = () => ({ data: 't', error: null });
  const c = tableClient({ availability: [{ player_id: 'p1', status: 'away' }] }, { set_availability: ok, admin_set_availability: ok });
  const a = need().api(c);
  assert.deepStrictEqual(await a.availability('2026-11-25'), [{ player_id: 'p1', status: 'away' }]);
  assert.ok(c.calls[0].includes('week_date=2026-11-25'));
  await a.setAvailability('2026-11-25', 'p1', 'away', 30);
  await a.adminSetAvailability('tok', '2026-11-25', 'p2', 'out', null);
  assert.deepStrictEqual(c.calls[1], ['rpc', 'set_availability', { p_week: '2026-11-25', p_player: 'p1', p_status: 'away', p_minutes: 30 }]);
  assert.deepStrictEqual(c.calls[2], ['rpc', 'admin_set_availability', { token: 'tok', p_week: '2026-11-25', p_player: 'p2', p_status: 'out', p_minutes: null }]);
  for (const m of ['not_today', 'not_attending', 'admin_locked', 'bad_status', 'bad_minutes']) assert.strictEqual(need().errorCode({ message: m }).code, m);
  const subs = [];
  const rt = { channel(n) { const ch = { on(ev, f, cb) { subs.push(f); return ch; }, subscribe(cb) { cb('SUBSCRIBED'); return ch; } }; return ch; }, removeChannel() { } };
  const w = need().api(rt).watchLive('2026-11-25', () => { });
  assert.strictEqual(w.live(), true);
  assert.deepStrictEqual(subs.map(f => f.table + ':' + (f.filter || '')).sort(), ['app_state:', 'availability:week_date=eq.2026-11-25']);
  const off = need().api(rt, { realtime: false }).watchLive('2026-11-25', () => { });
  assert.strictEqual(off.live(), false);
});
test('schema.sql 진행 PIN: 역할(role) 세션, admin_check는 돼장만, 진행 동작은 서버에서 경기 하나만 바꿈 (2026-11-20)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const iRole = sql.indexOf("alter table public.admin_session add column if not exists role text not null default 'admin'");
  assert.ok(iRole > 0, 'admin_session.role 없음');
  assert.ok(iRole < sql.indexOf('create or replace function public.admin_check'), 'role 열을 admin_check보다 먼저 만들어야 함(sql 함수는 만들 때 열을 확인)');
  assert.ok(/function public\.admin_check\(token uuid\)[\s\S]*?s\.role = 'admin'/.test(sql), 'admin_check가 진행 도우미 토큰도 돼장으로 인정함');
  assert.ok(/alter table public\.admin_secret add column if not exists op_pin_hash text/.test(sql), '진행 PIN 저장 칸 없음');
  const login = sql.match(/function public\.operator_login\([\s\S]*?end \$\$;/);
  assert.ok(login && /'operator'/.test(login[0]) && /interval '365 days'/.test(login[0]), '진행 로그인이 operator 역할·계속 유지(365일, PIN 바꾸거나 끄면 끊김)가 아님 (사용자 결정 2026-11-20)');
  const setp = sql.match(/function public\.set_operator_pin\([\s\S]*?end \$\$;/);
  assert.ok(setp && /admin_check\(/.test(setp[0]) && /'same_as_admin'/.test(setp[0]), '진행 PIN 설정이 돼장 확인·관리 PIN과 같은지 확인을 안 함');
  assert.ok(/function public\.change_pin[\s\S]*?'same_as_operator'[\s\S]*?end \$\$;/.test(sql), '관리 PIN을 진행 PIN과 같게 바꾸는 걸 안 막음');
  const act = sql.match(/function public\.live_action\([\s\S]*?end \$\$;/);
  assert.ok(act, 'live_action 없음');
  for (const c of ['unauthorized', 'no_week', 'no_match', 'bad_court', 'court_busy', 'player_busy', 'already_done', 'not_on_court', 'bad_side', 'bad_action']) assert.ok(act[0].includes("'" + c + "'"), 'live_action에 ' + c + ' 없음');
  assert.ok(/for update/.test(act[0]) && /rev = cur \+ 1/.test(act[0]), 'live_action이 잠금·rev 올리기를 안 함');
  assert.ok(/function public\.admin_set_availability[\s\S]*?public\.live_check\(/.test(sql), '자리 비움 관리가 진행 도우미를 안 받음');
  for (const f of ['operator_login(text)', 'live_check(uuid)', 'set_operator_pin(uuid, text)', 'live_action(uuid, date, text, text, int, text)'])
    assert.ok(sql.includes('public.' + f), f + ' 실행 권한 없음');
});
test('api 진행 PIN: 로그인·역할 확인·진행 동작·PIN 설정, 토큰에 역할 저장', async () => {
  const ok = v => () => ({ data: v, error: null });
  const c = tableClient({}, { operator_login: ok('otok'), live_check: ok('operator'), live_action: ok(9), set_operator_pin: ok(null) });
  const a = need().api(c);
  assert.strictEqual(await a.operatorLogin('5678'), 'otok');
  assert.strictEqual(await a.liveCheck('otok'), 'operator');
  assert.strictEqual(await a.liveAction('otok', '2026-11-25', 'm1', 'start', 2, null), 9);
  await a.setOperatorPin('tok', '5678');
  assert.deepStrictEqual(c.calls.map(x => x[1]), ['operator_login', 'live_check', 'live_action', 'set_operator_pin']);
  assert.deepStrictEqual(c.calls[2][2], { token: 'otok', p_week: '2026-11-25', p_match: 'm1', p_action: 'start', p_court: 2, p_side: null });
  for (const m of ['court_busy', 'player_busy', 'already_done', 'not_on_court', 'no_match', 'same_as_admin', 'same_as_operator', 'no_op_pin']) assert.strictEqual(need().errorCode({ message: m }).code, m);
  const r = need(), ls = memStore(), now = Date.parse('2026-11-25T19:00:00+09:00');
  r.saveToken(ls, 'otok', now, 'operator', now + r.OP_DAYS * 864e5);
  assert.strictEqual(r.OP_DAYS, 365, '도우미 로그인은 계속 유지(365일)');
  assert.deepStrictEqual(r.loadSession(ls, now + 300 * 864e5), { token: 'otok', role: 'operator' });
  assert.strictEqual(r.loadSession(ls, now + 366 * 864e5), null);
  r.saveToken(ls, 'atok', now);
  assert.deepStrictEqual(r.loadSession(ls, now), { token: 'atok', role: 'admin' }, '예전처럼 저장하면 돼장');
});
test('api 회원 역할: member_role_session · admin_operators · admin_set_operator (2026-11-27)', async () => {
  const ok = v => () => ({ data: v, error: null });
  const c = tableClient({}, { member_role_session: ok({ token: 'rt', role: 'admin' }), admin_operators: ok(['p1']), admin_set_operator: ok([]) });
  const a = need().api(c);
  assert.deepStrictEqual(await a.memberRoleSession('MT'), { token: 'rt', role: 'admin' });
  assert.deepStrictEqual(await a.adminOperators('A'), ['p1']);
  assert.deepStrictEqual(await a.adminSetOperator('A', 'p1', false), []);
  assert.deepStrictEqual(c.calls.map(x => x[1] + ' ' + JSON.stringify(x[2])), ['member_role_session {"token":"MT"}', 'admin_operators {"token":"A"}', 'admin_set_operator {"token":"A","pid":"p1","p_on":false}']);
  assert.strictEqual(need().errorCode({ message: 'is_admin' }).code, 'is_admin');
});
test('schema.sql 웹 푸시: 구독은 아무도 못 읽고, 보낼 대상은 돼장·도우미 토큰으로만·코트에 있는 경기만·한 번만 (2026-11-23)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(/create table if not exists public\.push_subs \(/.test(sql) && /alter table public\.push_subs enable row level security/.test(sql), 'push_subs 테이블·RLS 없음');
  assert.ok(/revoke all on public\.push_subs from anon, authenticated/.test(sql) && !/grant select on public\.push_subs/.test(sql), '구독(기기 주소)이 공개 읽기 가능');
  assert.ok(/create table if not exists public\.push_log \(/.test(sql), '중복 전송 막는 기록 없음');
  const sub = sql.match(/function public\.push_subscribe\([\s\S]*?end \$\$;/);
  assert.ok(sub && /'bad_player'/.test(sub[0]) && /'bad_endpoint'/.test(sub[0]) && /\^https:\/\//.test(sub[0]), 'push_subscribe가 이름·주소를 확인하지 않음');
  const tg = sql.match(/function public\.push_targets\([\s\S]*?end \$\$;/);
  assert.ok(tg, 'push_targets 없음');
  assert.ok(/live_check\(/.test(tg[0]) && /'unauthorized'/.test(tg[0]) && /'not_on_court'/.test(tg[0]), 'push_targets가 토큰·코트 확인을 안 함');
  assert.ok(/insert into public\.push_log[\s\S]*on conflict do nothing/.test(tg[0]), '같은 시작에 두 번 보내는 걸 안 막음');
  assert.ok(/'player'/.test(tg[0]) && /'predictor'/.test(tg[0]) && /public\.predictions/.test(tg[0]), '경기 4명·예측한 사람 둘 다 대상이어야 함');
  assert.ok(/function public\.push_gone\([\s\S]*?live_check\(/.test(sql), '죽은 구독 지우기에 토큰 확인 없음');
  for (const f of ['push_subscribe(text, text, text, text)', 'push_unsubscribe(text)', 'push_targets(uuid, date, text)', 'push_gone(uuid, text[])'])
    assert.ok(new RegExp('grant execute on function[^;]*public\\.' + f.replace(/[()[\]]/g, '\\$&')).test(sql), f + ' 실행 권한 없음');
});
test('웹 푸시 화면·API: 알림 받기(내 이름으로 구독), 서비스 워커 push·클릭, 코트에 넣으면 notify 호출', async () => {
  assert.ok(/data-act="push-on"/.test(appSrc) && /data-act="push-off"/.test(appSrc), '알림 켜기·끄기 버튼 없음');
  assert.ok(/pushManager\.subscribe\(/.test(appSrc) && /applicationServerKey/.test(appSrc) && /userVisibleOnly: true/.test(appSrc), '구독 코드 없음');
  assert.ok(/action === 'start'[\s\S]{0,200}remote\.notifyCourt\(/.test(appSrc), '코트에 넣은 뒤 알림 보내기 없음');
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  assert.ok(/addEventListener\('push'/.test(sw) && /showNotification\(/.test(sw) && /addEventListener\('notificationclick'/.test(sw), '서비스 워커에 push·notificationclick 없음');
  const c = tableClient({}, { push_subscribe: () => ({ data: null, error: null }), push_unsubscribe: () => ({ data: null, error: null }) });
  const a = need().api(c);
  await a.pushSubscribe('p1', { endpoint: 'https://e', keys: { p256dh: 'k', auth: 'a' } });
  await a.pushUnsubscribe('https://e');
  assert.deepStrictEqual(c.calls[0], ['rpc', 'push_subscribe', { p_player: 'p1', p_endpoint: 'https://e', p_p256dh: 'k', p_auth: 'a' }]);
  assert.deepStrictEqual(c.calls[1], ['rpc', 'push_unsubscribe', { p_endpoint: 'https://e' }]);
  const wf = fs.readFileSync(path.join(__dirname, '.github', 'workflows', fs.readdirSync(path.join(__dirname, '.github', 'workflows'))[0]), 'utf8');
  assert.ok(/node --experimental-strip-types push\.test\.mjs/.test(wf), 'CI에서 push.test.mjs를 안 돌림');
});
test('알림 받기 카드: 돼장·도우미로 로그인한 기기에서도 보여야 함 (그 사람도 선수, 2026-11-23)', () => {
  const g = appSrc.match(/function pushCard\(short\) \{\n\s*if \(([^)]*)\) return '';/);
  assert.ok(g, 'pushCard 첫 줄 모양을 못 찾음');
  assert.ok(!/ui\.admin|ui\.op/.test(g[1]), '돼장·도우미 로그인이면 알림 카드를 숨김: ' + g[1]);
});
test('알림 켠 뒤 팝업 설정 안내: 시험 알림을 바로 보내고, 길게 눌러 팝업으로 표시 켜는 방법·다시 보내기 버튼 (2026-11-23)', () => {
  const on = appSrc.match(/function pushOn\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(on && /pushTest\(\)/.test(on[0]), '알림을 켜면 시험 알림을 바로 보내야 함');
  const t = appSrc.match(/function pushTest\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(t && /showNotification\(/.test(t[0]) && /tag: 'ddw-test'/.test(t[0]), 'pushTest가 서비스 워커로 시험 알림을 띄워야 함(안드로이드는 new Notification 불가)');
  assert.ok(/data-act="push-test"/.test(appSrc) && /case 'push-test'/.test(appSrc), '시험 알림 다시 보내기 버튼 없음');
  assert.ok(/data-act="push-help"/.test(appSrc) && /case 'push-help'/.test(appSrc), '안내 다시 보기 없음');
  assert.ok(/길게/.test(appSrc) && /팝업으로 표시/.test(appSrc) && /알림 스타일/.test(appSrc), '안드로이드(길게 눌러 팝업으로 표시)·아이폰(알림 스타일) 안내 문구 없음');
});
test('이번 주 · 내 경기 보기 맨 위에 알림 카드 (안 켠 사람만, 경기날 아니어도) (2026-11-23)', () => {
  const i = appSrc.indexOf("var mine = ui.me && !ui.admin");
  const j = appSrc.indexOf('courtsStrip(w, board, P, pickOf)', i);
  assert.ok(i > 0 && j > i, '이번 주 화면 구조를 못 찾음');
  const top = appSrc.slice(i, j);
  assert.ok(/if \(mine && \(pushNeeded\(\)[^\n]*\) out \+= pushCard\(true\);/.test(top), '내 경기 보기에서 지금 코트보다 위에 알림 카드가 없음');
  assert.ok(/function pushNeeded\(\) \{ return push\.st === 'default' \|\| push\.st === 'ios' \|\| push\.st === 'denied'; \}/.test(appSrc), '켜짐·지원 안 함·키 없음일 때는 안 보여야 함');
  assert.ok(!/today && push\.st === 'default' \? pushCard\(true\)/.test(appSrc), '맨 아래 카드가 남아 있으면 두 번 보임');
});
test('내 경기 화면에서 알림 받기를 눌러도 팝업 안내가 그 자리에 남고, "다 했어요"로 닫음 (2026-11-23)', () => {
  assert.ok(/if \(mine && \(pushNeeded\(\) \|\| \(push\.st === 'on' && push\.help\)\)\) out \+= pushCard\(true\);/.test(appSrc), '켜자마자 카드가 사라져 안내를 못 봄');
  assert.ok(/data-act="push-done"/.test(appSrc) && /case 'push-done': push\.help = false;/.test(appSrc), '안내 닫기(다 했어요) 없음');
});
test('경기 진행: 경기를 누르면 빈 코트 고르는 창, 이김·코트에서 빼기는 확인 창을 거침 (2026-11-23)', () => {
  const v = appSrc.match(/function viewLive\(w, P\) \{[\s\S]*?\n  \}\n/);
  assert.ok(v, 'viewLive 없음');
  // 바로 가능 목록에는 "코트 N에 넣기" 버튼을 반복하지 않고, 경기 자체를 누르면 고르는 창
  assert.ok(!/data-act="lv-start"/.test(v[0]), '바로 가능 목록이나 코트 카드에서 바로 코트에 넣음(고르는 창 없이)');
  assert.ok(/data-act="lv-ask-start"/.test(v[0]), '경기를 눌러 코트 고르기 창을 여는 버튼 없음');
  assert.ok(!/data-act="lv-win"/.test(v[0]) && /data-act="lv-ask-win"/.test(v[0]), '이김이 확인 없이 바로 저장됨');
  assert.ok(!/data-act="lv-cancel"/.test(v[0]) && /data-act="lv-ask-cancel"/.test(v[0]), '코트에서 빼기가 확인 없이 바로 실행됨');
  const sh = appSrc.match(/function lvSheet\(w, b, P\) \{[\s\S]*?\n  \}\n/);
  assert.ok(sh, '확인 창(lvSheet) 없음');
  assert.ok(/b\.freeCourts\.map\(/.test(sh[0]) && /data-act="lv-start"/.test(sh[0]), '코트 고르기 창에 빈 코트마다 버튼이 있어야 함');
  assert.ok(/data-act="lv-win"/.test(sh[0]) && /data-act="lv-cancel"/.test(sh[0]) && /data-act="lv-close"/.test(sh[0]), '확인 창에 실행·취소 버튼이 있어야 함');
  assert.ok(/case 'lv-ask-start'/.test(appSrc) && /case 'lv-ask-win'/.test(appSrc) && /case 'lv-ask-cancel'/.test(appSrc) && /case 'lv-close'/.test(appSrc), '창 열고 닫는 동작 없음');
});
test('경기 진행 확인 창: 화면 가운데, 확인 버튼이 왼쪽·취소가 오른쪽 (사용자 요청 2026-11-24)', () => {
  const sh = appSrc.match(/function lvSheet\(w, b, P\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(!/data-act="lv-close">취소<\/button><button class="btn (primary|danger)"/.test(sh), '취소가 확인보다 왼쪽에 있음');
  assert.ok(/data-act="lv-win"[^>]*>네, 저장<\/button><button class="btn" data-act="lv-close">취소/.test(sh), '이김 확인: [네, 저장][취소] 순서가 아님');
  assert.ok(/data-act="lv-cancel"[^>]*>네, 빼기<\/button><button class="btn" data-act="lv-close">취소/.test(sh), '빼기 확인: [네, 빼기][취소] 순서가 아님');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.pc-sheet\.lv-sheet \{[^}]*top: 50%[^}]*bottom: auto/.test(css), '확인 창이 화면 가운데가 아님');
});
test('갤럭시 팝업 안내: 숨은 카테고리 켜기 → 일반 글자 → 팝업으로 표시 (실제 갤럭시에서 확인한 순서, 2026-11-23)', () => {
  const g = appSrc.match(/function pushGuide\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(g, 'pushGuide 없음');
  for (const w of ['앱별 알림 카테고리 관리', '알림 카테고리', '일반', '팝업으로 표시'])
    assert.ok(g[0].includes(w), '안드로이드 안내에 "' + w + '" 없음');
  assert.ok(/스위치 말고/.test(g[0]), '"일반" 스위치를 누르는 실수를 막는 문구 없음');
});
test('CI: 뚱뚱배 순수 함수 테스트(tourney.test.js)도 통과해야 배포 (2026-11-24)', () => {
  const wf = fs.readFileSync(path.join(__dirname, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.ok(/run: node tourney\.test\.js/.test(wf), 'CI에서 tourney.test.js를 안 돌림');
});
test('클럽 홈 틀: 하단 탭 홈·참가·다승왕·기록(2026-11-26 참가 추가), 다승왕전 안쪽 탭은 예전처럼 이번 주·순위·예측·내 기록·관리 (2026-11-24, 2026-11-25 사용자 요청으로 내 기록·관리 되돌림)', () => {
  const nav = appSrc.match(/function bottomNav\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(nav, '하단 탭(bottomNav) 없음');
  // 다섯 번째 자리(fifth)는 평소 기록, 뚱뚱배 대회 기간엔 뚱뚱배 (2026-12-01)
  // 12/16 김형준 "운동 참가 메뉴는 안 쓰니 없애줘": 참가 탭 뺌 → 홈·다승왕·기록(대회 기간엔 뚱뚱배)·내 정보
  // 12/17 22:34 김형준 "내 정보 => 다승왕 탭에 넣어" → 하단 탭은 홈·다승왕·기록(대회 기간엔 뚱뚱배) 세 칸
  // 12/18 14:38 김형준 "하단에 내 정보 탭 있던 거 사라졌어" → 하단 네 칸: 홈·다승왕·기록(대회 기간엔 뚱뚱배)·내 정보
  assert.ok(/\[\['home', '홈', [^\]]*\], \['week', '다승왕', [^\]]*\], fifth, \['my', '내 정보', [^\]]*\]\]/.test(nav[0]) && !/'signup'/.test(nav[0]) &&
    /var fifth = TApp\.navOn\(todayKST\(\)\) \? \['ddb', TApp\.LABEL, '🏆'\] : \['records', '기록', '🏆'\];/.test(nav[0]), '하단 탭은 홈·참가·다승왕·기록(대회 기간엔 뚱뚱배)');
  assert.ok(!/\['me', '내 기록'/.test(nav[0]) && !/\['admin', '관리'/.test(nav[0]), '내 기록·관리는 하단 탭이 아니라 다승왕 안쪽 탭');
  const hd = appSrc.match(/function header\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/\[\['week', '이번 주'\], \['rank', '순위'\], \['plan', '예측'\], \['me', '내 기록'\], \['admin', '관리'\]\]/.test(hd), '다승왕전 안쪽 탭은 이번 주·순위·예측·내 기록·관리(12/18 내 정보는 다시 하단)');
  assert.ok(/var DSW_TABS = \['week', 'rank', 'plan', 'me', 'admin'\];/.test(appSrc), '내 정보는 다승왕 틀 밖(하단 내 정보 칸이 켜짐)');
  assert.ok(/t\[0\] !== 'admin' \|\| ui\.admin \|\| ui\.op/.test(hd), '관리 탭은 돼장·도우미에게만 (2026-11-27, 예전엔 PIN 표시)');
  assert.ok(/var DSW_TABS = \['week', 'rank', 'plan', 'me', 'admin'\];/.test(appSrc), '내 기록·관리는 다승왕 화면(헤더) 안');
  assert.ok(/data-act="tab" data-v="home"[^>]*>‹ 홈/.test(hd), '다승왕전 화면에서 홈으로 돌아가는 버튼 없음');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.tabs \{[^}]*grid-template-columns: repeat\(5, 1fr\)/.test(css), '안쪽 탭 5칸');
  const home = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(home && /L\.homeSummary\(/.test(home[0]) && /data-act="tab" data-v="week"/.test(home[0]), '홈에 다승왕전 카드(→ 이번 주) 없음');
  assert.ok(/function viewRecords\(\) \{/.test(appSrc), '기록 탭 화면 없음');
  assert.ok(/ui\.tab === 'home' \? viewHome\(\)/.test(appSrc) && /ui\.tab === 'records' \? viewRecords\(\)/.test(appSrc), 'render가 홈·기록을 그리지 않음');
  assert.ok(/tab: LS\.get\(KEY\.tab\) \|\| 'home'/.test(appSrc), '처음 여는 사람은 홈부터');
});
test('render: 데이터를 받기 전에는 그리지 않음 (알림 초기화가 먼저 render를 불러 TypeError 나던 것, #15부터)', () => {
  const r = appSrc.match(/function render\(\) \{\n([^\n]*\n){0,3}/)[0];
  assert.ok(/if \(!work\) return;/.test(r), 'render 맨 앞에 work 확인 없음');
});
test('Edge Function rematch: 조건 종류가 logic.js와 같고, 모델·폴백·키 처리가 맞음', () => {
  const src = fs.readFileSync(path.join(__dirname, 'supabase', 'functions', 'rematch', 'index.ts'), 'utf8');
  const types = JSON.parse(src.match(/const RULE_TYPES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.deepStrictEqual(types.slice().sort(), Object.keys(require('./logic.js').RULE_ARITY).sort());
  assert.ok(/model: "claude-opus-5-5"/.test(src), '모델');
  assert.ok(/fallbacks: "default"/.test(src) && /server-side-fallback-2026-07-01/.test(src), '거절 폴백');
  assert.ok(!/sk-ant-/.test(src), 'API 키가 코드에 들어 있음');
  assert.ok(/rpc\("ai_take"/.test(src), '관리자 토큰·횟수 확인');
});

console.log('app.js');
const appSrc = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
test('app.js: 아티팩트 자기 재게시·브라우저 PIN 해시·내장 state를 쓰지 않음', () => {
  assert.ok(!/artifact\.publish|buildDoc/.test(appSrc), 'publish/buildDoc 남아 있음');
  assert.ok(!/pinHash/.test(appSrc), 'pinHash 남아 있음');
  assert.ok(!/getElementById\('state'\)/.test(appSrc), '<script id="state"> 읽기 남아 있음');
});
test('app.js 화면 문구에 주식 용어를 쓰지 않음 (사용자 요청 2026-11-16, 주석은 제외)', () => {
  const code = appSrc.split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/\s\/\/ .*$/, '')).join('\n');
  const words = ['체결', '매수', '매도', '장 마감', '상한가', '폭락', '수익', '종가', '시세', '작전주', '포트폴리오', '투자'];
  const found = words.filter(w => code.includes(w));
  assert.deepStrictEqual(found, [], '남은 주식 용어: ' + found.join(', '));
});
test('순위표 열: 순위·이름·총합·승·보너스·패 (사용자 요청 2026-11-19, 순위 기준인 총합을 맨 앞에)', () => {
  const m = appSrc.match(/<div class="rrow rhead"[^>]*>((?:<span>[^<]*<\/span>)+)<\/div>/);
  assert.ok(m, '순위표 머리줄 없음');
  const cols = [...m[1].matchAll(/<span>([^<]*)<\/span>/g)].map(x => x[1]);
  assert.deepStrictEqual(cols, ['순위', '이름', '총합', '승', '보너스', '패']);
});
test('다승왕권·동률 추첨: 글자 배지 없이 왕관 아이콘만 (사용자 요청 2026-11-20)', () => {
  assert.ok(!/chip (king|lot)">(다승왕권|동률 추첨)</.test(appSrc), '다승왕권·동률 추첨 글자 배지가 남아 있음');
  assert.ok(/function crown\(/.test(appSrc), 'crown() 아이콘 함수 없음');
  assert.ok(/<svg class="crown"[^>]*role="img"[^>]*aria-label=/.test(appSrc), '왕관 svg에 role=img·aria-label 없음(화면 읽기용 이름)');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.chip\.king \{/.test(css) && /\.chip\.lot \{/.test(css), '다른 곳(마감·바뀜·승 표시)에서 쓰는 배지 스타일이 지워짐');
  assert.ok(/\.crown \{/.test(css), '.crown 스타일 없음');
});
test('화면 문구: "결과 미입력" 대신 "결과 대기", 순위 계산에 now 전달 (사용자 요청 2026-11-20)', () => {
  assert.ok(!/결과 미입력/.test(appSrc), '"결과 미입력" 문구가 남아 있음');
  const calls = appSrc.match(/L\.standings\([^;]*\)/g) || [];
  assert.ok(calls.length >= 2 && calls.every(c => /now:/.test(c)), 'standings 호출에 now가 빠짐: ' + calls.join(' / '));
});
test('이번 주 탭: 내 경기 | 전체 전환, 기본은 내 경기 (사용자 요청 2026-11-20)', () => {
  assert.ok(/data-act="wview"/.test(appSrc), '전환 버튼(data-act=wview) 없음');
  assert.ok(/wview: 'ddw-wview'/.test(appSrc), '마지막 선택 기억용 키 없음');
  assert.ok(/LS\.get\(KEY\.wview\) \|\| 'mine'/.test(appSrc), '기본값이 내 경기가 아님');
  assert.ok(/L\.livePrediction\(/.test(appSrc), '내 예측 실시간 상태를 logic.livePrediction으로 계산하지 않음');
  assert.ok(/내 픽/.test(appSrc), '전체 보기에서 내가 고른 경기 표시 없음');
});
test('내 예측 카드: 글자 대신 조 색 테두리로 구분 (사용자 요청 2026-11-20)', () => {
  assert.ok(/function pickCells\(w, s, P, small, grp\)/.test(appSrc), 'pickCells에 grp(조 색 테두리) 옵션 없음');
  assert.ok(!/class="pk-body"/.test(appSrc), '조·경기 글자 라벨이 남아 있음');
  // 내 예측 카드 3곳(이번 주 탭, 돼블스플랜 마감 전·후)만, 전원 공개 목록은 그대로
  assert.strictEqual((appSrc.match(/P, (true|false), true\)/g) || []).length, 3, '조 색 테두리 pickCells 호출이 3곳이 아님');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.pick4\.grp \.pk \{[^}]*border:[^}]*var\(--gc[,)]/.test(css), '조 색(--gc) 테두리 스타일 없음');
});
test('내 예측 카드: 점 대신 조 캐릭터 얼굴 아이콘 (사용자 요청 2026-11-20)', () => {
  const img = fs.readFileSync(path.join(__dirname, 'images.css'), 'utf8');
  ['cv', 'lb', 'bf', 'lm', 'pk', 'ck'].forEach(k => assert.ok(new RegExp('--face-' + k + ': url\\(data:image/webp;base64,').test(img), '--face-' + k + ' 없음'));
  assert.ok(/GROUP_FACE = \{ A: '\w\w', B: '\w\w', C: '\w\w' \}/.test(appSrc), '조 → 얼굴 아이콘 표(GROUP_FACE) 없음');
  assert.ok(/<i class="face face-' \+ [^>]*role="img" aria-label=/.test(appSrc), '얼굴 아이콘에 role=img·aria-label(조 이름) 없음');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.face \{[^}]*width: 24px; height: 24px/.test(css), '.face 24px 스타일 없음');
});
test('경기 진행 화면: 돼장 경기 진행|결과 표, 코트 넣기·결과·빼기는 바로 저장, 자리 비움은 RPC (2026-11-20)', () => {
  assert.ok(/data-act="awv" data-v="live"/.test(appSrc) && /data-act="awv" data-v="table"/.test(appSrc), '경기 진행 | 결과 표 전환 없음');
  for (const a of ['lv-start', 'lv-win', 'lv-cancel', 'lv-set', 'my-avail']) assert.ok(new RegExp("case '" + a + "'").test(appSrc), a + ' 동작 없음');
  assert.ok(/function liveEdit\(fn, action[\s\S]{0,900}remote\.liveAction\(/.test(appSrc), '코트 동작이 바로 저장되지 않음');
  assert.ok(/L\.startMatch\(/.test(appSrc) && /L\.finishMatch\(/.test(appSrc) && /L\.cancelMatch\(/.test(appSrc), '코트 동작이 logic 함수를 안 씀');
  assert.ok(/remote\.watchLive\(/.test(appSrc), '돼장 저장·자리 비움 Realtime 구독 없음');
  assert.ok(/function reloadState\(\)[\s\S]{0,200}if \(dirty\(\) \|\| ui\.busy\) return/.test(appSrc), '저장 안 한 변경이 있을 때 덮어쓰지 않는 확인 없음');
});
test('진행 도우미: PIN 대신 돼장이 회원 중에서 지정, 코트 동작은 live_action으로 (전체 저장 아님) (2026-11-27 바꿈)', () => {
  assert.ok(/function liveEdit\(fn, action[\s\S]{0,900}remote\.liveAction\(/.test(appSrc), '코트 동작이 live_action RPC를 안 씀');
  assert.ok(!/function liveEdit\(fn, action[^]*?\n  \}/.exec(appSrc) || !/\bsave\(\)/.test(/function liveEdit\(fn, action[^]*?\n  \}/.exec(appSrc)[0]), '코트 동작이 아직 전체 저장(save)을 부름');
  assert.ok(/ui\.op/.test(appSrc), '진행 도우미 상태(ui.op) 없음');
  assert.ok(/remote\.adminSetOperator\(token, /.test(appSrc) && /remote\.adminOperators\(token\)/.test(appSrc), '설정에 진행 도우미 지정 없음');
});
test('관리 PIN 입력 없앰: 돼장·도우미는 회원 로그인으로 관리 열쇠를 받음 (2026-11-27 김형준 "다승왕 관리 핀 입력 지우고")', () => {
  ['id="pin-form"', 'id="op-pin-form"', 'id="pin-change"', 'function viewLock', 'data-act="lock"', 'remote.login(', 'remote.operatorLogin(', 'remote.setOperatorPin(', 'remote.changePin('].forEach(k => assert.ok(appSrc.indexOf(k) < 0, k + ' 남아 있음'));
  const ui = appSrc.split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/\/\/.*$/, '')).filter(l => /PIN/.test(l));
  assert.deepStrictEqual(ui, [], '화면 문구에 PIN이 남음');
  assert.ok(/function roleSync\(\) \{[\s\S]*?remote\.memberRoleSession\(member\.token\)/.test(appSrc), '회원 로그인으로 역할 받기');
  const mi = appSrc.match(/function memberIn\([^)]*\) \{[\s\S]*?\n  \}\n/), mo = appSrc.match(/function memberOut\([^)]*\) \{[\s\S]*?\n  \}\n/);
  assert.ok(mi && /roleSync\(\)/.test(mi[0]), '로그인하면 역할 받기');
  assert.ok(mo && /dropAdmin\(\)/.test(mo[0]), '로그아웃·초기화되면 관리 열쇠도 버림(함수 안에서)');
  assert.ok(/remote\.memberCheck\(member\.token\)\.then\(function \(pid\) \{[\s\S]{0,400}roleSync\(\)/.test(appSrc), '앱 열 때 역할 다시 확인');
  assert.ok(/function memberOut\([\s\S]*?dropAdmin\(\)/.test(appSrc), '로그아웃·초기화되면 관리 열쇠도 버림');
  assert.ok(/\['admin', '관리'\]\]\.filter\(function \(t\) \{ return t\[0\] !== 'admin' \|\| ui\.admin \|\| ui\.op; \}\)/.test(appSrc), '관리 탭은 돼장·도우미에게만');
});
test('이름: 내 예측 카드만 이름만, 나머지는 성까지·가운데 / 조는 얼굴 아이콘 / "N경기" 없음 / 모래시계 없음 / 내 예측에 진행 코트 (사용자 요청 2026-11-22)', () => {
  assert.ok(/L\.shortNames\(work\.players\)/.test(appSrc), '짧은 이름 표 없음');
  assert.ok(/function teamText\(m, side, P\) \{[^\n]*P\[p\]\.name/.test(appSrc) && !/function teamText\(m, side, P\) \{[^\n]*sname\(/.test(appSrc), '예측 화면(내 예측 말고)은 성까지 써야 함');
  assert.ok(/function teamNames\(m, side, P\) \{[^\n]*pname\(/.test(appSrc), '경기 진행은 성까지 써야 함');
  assert.ok(/var nm = p \? p\.name : '빈 자리';/.test(appSrc), '경기 카드는 성까지 써야 함');
  const pick = appSrc.slice(appSrc.indexOf('function pickCells('), appSrc.indexOf('function pickCells(') + 1800);
  assert.ok(/grp \? shortTeam\(/.test(pick), '내 예측 카드(grp)는 이름만이어야 함');
  assert.ok(!/pk-court/.test(pick), '내 예측 칸의 코트 배지는 빼기로 함(맨 위 코트에 표시)');
  assert.ok(/face \+ '<span>' \+ esc\([^;]*\) \+ '<\/span>' \+ icon/.test(pick), '✓·✕가 이름 오른쪽에 있어야 함');
  const strip = appSrc.slice(appSrc.indexOf('function courtsStrip('), appSrc.indexOf('function myLiveCard('));
  assert.ok(/pickOf/.test(strip) && /내 픽/.test(strip), '맨 위 코트에 내 예측 경기 표시 없음');
  const wk = appSrc.slice(appSrc.indexOf('if (mine) {\n      var my = [];'), appSrc.indexOf('    out += legend();'));
  assert.ok(/my-matches[\s\S]*myPredCard\(/.test(wk), '내 경기 보기에서 내 경기가 내 예측보다 먼저여야 함');
  assert.ok(!/gdot/.test(pick) && /gface\(/.test(pick), '예측 칸이 아직 점(gdot)을 씀');
  assert.ok(/pending: ''/.test(appSrc) && !/⏳/.test(appSrc), '모래시계가 남아 있음');
  const live = appSrc.slice(appSrc.indexOf('function viewLive('), appSrc.indexOf('function myLiveCard('));
  assert.ok(!/matchLabel\(/.test(live) && /gface\(m\.pool\)/.test(live), '경기 진행 화면 조 표시가 얼굴 아이콘이 아님');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.gdot\.gA::before \{[^}]*--face-lb/.test(css), '조 점(gdot)이 얼굴 아이콘으로 안 바뀜');
  assert.ok(/\.team \{[^}]*justify-content: center/.test(css), '경기 카드 이름이 가운데가 아님');
});
test('회원 내 차례 문구는 빼고 늦어요·레슨·왔어요 버튼만 (사용자 요청 2026-11-22)', () => {
  const card = appSrc.slice(appSrc.indexOf('function myLiveCard('), appSrc.indexOf('// ---- 서버에서 읽기 ----'));
  assert.ok(!/곧 내 차례|대기 ' \+ st\.rank|에서 경기 중|오늘 남은 내 경기/.test(card), '내 차례 문구가 남아 있음');
  assert.ok(/data-st="late"/.test(card) && /data-st="away">레슨</.test(card) && /data-st="here"/.test(card), '늦어요·레슨·왔어요 버튼이 없음');
  // 레슨은 30분 자동 복귀 없이 '왔어요'를 누를 때까지 (사용자 요청 2026-11-22)
  assert.ok(!/data-min/.test(appSrc) && !/레슨 30분/.test(appSrc), '레슨 30분(자동 복귀)이 남아 있음');
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(/if p_status = 'away' and p_minutes is not null and \(p_minutes < 10 or p_minutes > 90\)/.test(sql), '서버가 시간 없는 레슨(away)을 거절함');
});
test('코트: 고정 5·6번(설정) + 번호 없는 추가 코트, 실제 번호로 표시 (사용자 결정 2026-11-23)', () => {
  const calls = appSrc.match(/L\.liveBoard\(w, liveRows\(\), Date\.now\(\)[^;]*/g) || [];
  assert.ok(calls.length >= 2 && calls.every(c => /slots: L\.courtSlots\(work\.settings, w\)/.test(c)), 'liveBoard에 설정 코트(slots)를 안 넘김: ' + calls.join(' / '));
  assert.ok(/L\.courtLabel\(/.test(appSrc) && !/'코트 ' \+ \(k \+ 1\)/.test(appSrc), '코트 이름을 1·2·3 순번으로 씀');
  assert.ok(/'extra_open'/.test(appSrc) && /'extra_close'/.test(appSrc) && /L\.setExtraCourt\(/.test(appSrc), '추가 코트 열기·닫기 없음');
  assert.ok(!/m\.court \?/.test(appSrc), '추가 코트(0)를 m.court 참/거짓으로 판단함');
  assert.ok(/id="court-form"/.test(appSrc) && /work\.settings\.courts = /.test(appSrc), '설정에 고정 코트 번호 칸 없음');
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const act = sql.match(/function public\.live_action\([\s\S]*?end \$\$;/)[0];
  assert.ok(/'extra_open', 'extra_close'/.test(act) && /settings'->'courts'/.test(act) && /p_court = 0 and/.test(act), 'live_action이 설정 코트·추가 코트를 모름');
  // jsonb의 -> 와 || 는 우선순위가 같아서 괄호가 없으면 (x->'a' || x)->'b'가 됨 → 선수 겹침 검사가 늘 비어 있었음(오답 노트 22)
  assert.ok(!/->'a' \|\| [a-z.]+->'b'/.test(sql), "jsonb ->'a' || ->'b'에 괄호 없음");
});
test('내 경기 보기 순서: 지금 코트 → 내 경기 → 늦어요·레슨 → 내 예측 (사용자 요청 2026-11-23)', () => {
  const wk = appSrc.slice(appSrc.indexOf('if (mine) {\n      var my = [];'), appSrc.indexOf('    out += legend();'));
  assert.ok(/my-matches[\s\S]*myLiveCard\([\s\S]*myPredCard\(/.test(wk), '내 경기 보기에서 내 경기 → 늦어요·레슨 → 내 예측 순서가 아님');
});
test('코트에 진행 시간·남은 시간 짐작 (돼장·회원 둘 다), 1분마다 다시 그림 (사용자 요청 2026-11-23)', () => {
  assert.ok(/L\.typicalMinutes\(work\.weeks\)/.test(appSrc), '보통 경기 시간 계산 없음');
  assert.ok((appSrc.match(/etaText\(/g) || []).length >= 3, '돼장 코트·회원 지금 코트에 남은 시간 표시 없음');
  assert.ok(/분 남음/.test(appSrc) && /곧 끝나요/.test(appSrc), '남은 시간 문구 없음');
  assert.ok(/live\.minute/.test(appSrc), '1분마다 다시 그리는 장치 없음');
});
test('경기 진행: 바로 가능·못 함·완료를 조 탭(전체·조별 얼굴 + 개수)으로 나눔 (사용자 요청 2026-11-23)', () => {
  const live = appSrc.slice(appSrc.indexOf('function viewLive('), appSrc.indexOf('function courtsStrip('));
  assert.ok(/data-act="lv-grp"/.test(live), '조 탭 없음');
  assert.ok(/ui\.lvGroup/.test(live) && /var inGrp = /.test(live), '조 탭으로 목록을 거르지 않음');
  assert.ok(/b\.ready\.filter\(inGrp\)/.test(live) && /b\.blocked\.filter\(inGrp\)/.test(live) && /b\.done\.filter\(inGrp\)/.test(live), '바로 가능·못 함·완료 셋 다 걸러야 함');
});
test('app.js: 기존 충돌 UI·저장 실패 배너·임시저장 유지', () => {
  for (const s of ['draftConflict', 'ui.saveError', 'KEY.draft', 'draft-load', 'draft-drop']) assert.ok(appSrc.includes(s), s + ' 없음');
});

console.log('build');
test('build.js: dist/index.html 완전한 문서 + PWA 파일', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'pipe' });
  const dist = p => path.join(__dirname, 'dist', p);
  const html = fs.readFileSync(dist('index.html'), 'utf8');
  assert.ok(/^<!doctype html>/i.test(html), 'doctype');
  assert.ok(/<meta charset="utf-8">/i.test(html), 'charset');
  assert.ok(/name="viewport"/.test(html), 'viewport');
  assert.ok(/name="theme-color"/.test(html), 'theme-color');
  assert.ok(/rel="manifest" href="manifest.webmanifest"/.test(html), 'manifest link');
  assert.ok(/rel="apple-touch-icon"/.test(html), 'apple-touch-icon');
  assert.ok(/apple-mobile-web-app-capable|mobile-web-app-capable/.test(html), 'standalone meta');
  assert.ok(!/id="state"/.test(html), '내장 state가 남아 있음');
  assert.ok(!/"pin":\{/.test(html), 'PIN 해시가 들어 있음');
  assert.ok(/@supabase\/supabase-js@\d+\.\d+\.\d+\//.test(html), 'supabase-js 버전 고정');
  assert.ok(/<script src="config.js">/.test(html), 'config.js 분리');
  assert.ok(/불러오는 중/.test(html), '로딩 표시');
  assert.ok(/serviceWorker/.test(html), 'service worker 등록');
  const man = JSON.parse(fs.readFileSync(dist('manifest.webmanifest'), 'utf8'));
  assert.strictEqual(man.name, '라켓뚱보단', '앱 이름은 라켓뚱보단 (2026-11-27, 다승왕전에서 바뀜)');
  assert.strictEqual(man.short_name, '라켓뚱보단');
  assert.ok(/<title>라켓뚱보단<\/title>/.test(html) && /apple-mobile-web-app-title" content="라켓뚱보단"/.test(html), '창 제목·아이폰 홈 화면 이름');
  assert.ok(/d\.title \|\| '라켓뚱보단'/.test(fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8')), '알림 기본 제목');
  assert.strictEqual(man.display, 'standalone');
  assert.ok(man.start_url && man.theme_color && man.background_color);
  for (const s of [192, 512]) {
    const ic = man.icons.find(i => i.sizes === s + 'x' + s);
    assert.ok(ic, s + ' 아이콘 항목');
    const png = fs.readFileSync(dist(ic.src));
    assert.strictEqual(png.toString('hex', 1, 4), '504e47', s + ' PNG 아님');
    assert.strictEqual(png.readUInt32BE(16), s, s + ' 폭');
    assert.strictEqual(png.readUInt32BE(20), s, s + ' 높이');
  }
  assert.ok(fs.existsSync(dist('config.js')), 'dist/config.js');
  const sw = fs.readFileSync(dist('sw.js'), 'utf8');
  assert.ok(/supabase/.test(sw), 'sw: supabase 요청 예외 처리');
});
test('갤럭시 알림 사진 안내 guide.html: 파트 1·2, 사진 파일이 dist에 다 있고, 개인정보 없음 (2026-11-25)', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'pipe' });
  const dist = p => path.join(__dirname, 'dist', p);
  assert.ok(fs.existsSync(dist('guide.html')), 'dist/guide.html 없음');
  const g = fs.readFileSync(dist('guide.html'), 'utf8');
  assert.ok(/^<!doctype html>/i.test(g) && /<meta charset="utf-8">/i.test(g) && /name="viewport"/.test(g), '완전한 문서가 아님');
  assert.ok(/id="part1"[\s\S]*?<h2>파트 1[^<]*<\/h2>/.test(g) && /id="part2"[\s\S]*?<h2>파트 2[^<]*<\/h2>/.test(g), '파트 1·파트 2 제목 없음');
  for (const w of ['앱별 알림 카테고리 관리', '고급 설정', '길게', '알림 카테고리', '일반', '팝업으로 표시']) assert.ok(g.includes(w), '단계 문구 없음: ' + w);
  const imgs = [...g.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(imgs.length >= 8, '사진이 8장보다 적음: ' + imgs.length);
  imgs.forEach(s => assert.ok(fs.existsSync(dist(s)), 'dist에 사진 없음: ' + s));
  assert.ok([...g.matchAll(/<img[^>]*>/g)].every(m => /alt="[^"]+"/.test(m[0])), 'alt 없는 사진');
  assert.ok(!/김형준|Kim's|kimhyeo/i.test(g), '개인정보 문자열');
  assert.ok(/href="\.\/"/.test(g), '앱으로 돌아가기 링크 없음');
});
test('앱 알림 안내(안드로이드)에서 사진 안내 guide.html로 가는 링크 (2026-11-25)', () => {
  const gd = appSrc.match(/function pushGuide\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(gd && /href="guide\.html"/.test(gd[0]), 'pushGuide에 guide.html 링크 없음');
});
test('알림 카드 "카톡처럼 화면 위에 뜨게 하려면?" → 안드로이드는 사진 안내 guide.html을 바로 엶, 아이폰만 앱 안 글 안내 (2026-11-25)', () => {
  const c = appSrc.match(/function pushCard\(short\) \{[\s\S]*?\n  \}\n/);
  assert.ok(c, 'pushCard 없음');
  assert.ok(/<a [^>]*href="guide\.html"[^>]*>카톡처럼 화면 위에 뜨게 하려면\?<\/a>/.test(c[0]), '안드로이드 링크가 guide.html로 바로 가지 않음');
  assert.ok(/push\.ios \? '<button[^']*data-act="push-help"/.test(c[0]), '아이폰은 앱 안 안내(push-help)로');
});
test('앱을 열 때: 늘 홈(2026-11-27), 경기날이면 다승왕 들어갔을 때 그날 주가 보이게, 다승왕 왼쪽 위 ‹ 홈', () => {
  const st = appSrc.match(/function start\(state\) \{[\s\S]*?\n  \}\n/);
  assert.ok(st, 'start 없음');
  assert.ok(/ui\.tab = L\.startTab\(LS\.get\(KEY\.tab\), todayKST\(\), seasonDates\(\), SS\.get\(KEY\.tabS\)\)/.test(st[0]), 'start에서 첫 화면을 startTab으로 정하지 않음');
  assert.ok(/if \(seasonDates\(\)\.indexOf\(todayKST\(\)\) >= 0\) ui\.week = todayKST\(\)/.test(st[0]), '경기날 다승왕 주가 오늘 날짜가 아님');
  assert.ok(/class="back-home" data-act="tab" data-v="home"/.test(appSrc), '다승왕 화면 왼쪽 위 ‹ 홈 없음');
});
test('하단 탭(.bnav)에 가려지는 고정 버튼 없음: 예측 하기(.plan-cta)·저장 막대는 탭 위에 (2026-11-25 회귀)', () => {
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  const rule = sel => (css.match(new RegExp('\\n' + sel.replace('.', '\\.') + ' \\{([^}]*)\\}')) || [])[1] || '';
  const nav = rule('.bnav');
  assert.ok(/bottom: 0/.test(nav) && /height: 60px/.test(rule('.bnav button')), '하단 탭 높이 60px 가정이 바뀜');
  for (const sel of ['.plan-cta', '.savebar']) {
    const r = rule(sel);
    assert.ok(/position: fixed/.test(r), sel + ' 규칙 없음');
    assert.ok(/bottom: calc\(60px \+ env\(safe-area-inset-bottom, 0px\)\)/.test(r), sel + '가 하단 탭 뒤(bottom: 0)에 깔림');
  }
});
test('클럽 홈: 참가 카드는 앱 신청 현황(2026-11-26, 예시+밴드 안내에서 바뀜), 진행 중 공지·행사(청백전·뚱뚱배)·일정은 club.js에서 (2026-11-25)', () => {
  execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'pipe' });
  const html = fs.readFileSync(path.join(__dirname, 'dist', 'index.html'), 'utf8');
  const ic = html.indexOf('<script id="app-club">'), ia = html.indexOf('<script id="app-js">');
  assert.ok(ic > 0 && ic < ia, 'club.js가 app.js보다 먼저 들어가야 함');
  const home = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(home, 'viewHome 없음');
  const h = home[0];
  assert.ok(/Club\.activeNotices\(/.test(h) && /Club\.upcoming\(/.test(h) && /Club\.EVENTS/.test(h), 'club.js 데이터를 안 씀');
  assert.ok(!/예시/.test(h) && !/L\.signupDay\(/.test(h), '12/16 홈 참가 카드 없앰(김형준 "운동 참가 메뉴는 안 쓰니 없애줘")');
  const bl = appSrc.match(/function bandLink\([^)]*\) \{[^\n]*\}/);
  assert.ok(bl && /target="_blank" rel="noopener"/.test(bl[0]) && /bandLink\(/.test(h), '밴드 링크는 새 창(bandLink)으로');
  assert.ok(/data-act="tab" data-v="week"/.test(h), '다승왕전 카드(→ 이번 주) 그대로');
});
test('schema.sql 회원 로그인: 비밀번호·세션 표는 아무도 못 읽고, 함수로만 (2026-11-26)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(/revoke all on public\.member_pin, public\.member_session from anon, authenticated/.test(sql));
  ['member_has_pin', 'member_set_pin', 'member_login', 'member_check', 'member_change_pin', 'member_logout', 'admin_member_pins', 'admin_reset_member_pin'].forEach(f => {
    assert.ok(new RegExp('create or replace function public\\.' + f + '\\(').test(sql), f + ' 없음');
  });
  assert.ok(/crypt\(pin, gen_salt\('bf', 8\)\)/.test(sql), 'bcrypt 해시');
  assert.ok(/revoke all on function public\.member_new_session/.test(sql), '세션 만들기는 직접 못 부름');
});
test('api 회원 로그인: RPC 이름·인자, 결과 모양 (2026-11-26)', async () => {
  const calls = [];
  const h = name => a => { calls.push(name + ' ' + JSON.stringify(a)); return { data: { member_has_pin: true, member_set_pin: 'T1', member_login: { token: 'T2' }, member_check: 'p1', admin_member_pins: ['p1'], admin_reset_member_pin: true }[name] || null, error: null }; };
  const names = ['member_has_pin', 'member_set_pin', 'member_login', 'member_check', 'member_change_pin', 'member_logout', 'admin_member_pins', 'admin_reset_member_pin'];
  const c = fakeClient(Object.fromEntries(names.map(n => [n, h(n)])));
  const a = need().api(c);
  assert.strictEqual(await a.memberHasPin('p1'), true);
  assert.strictEqual(await a.memberSetPin('p1', '0000'), 'T1');
  assert.deepStrictEqual(await a.memberLogin('p1', '0000'), { token: 'T2' });
  assert.strictEqual(await a.memberCheck('T2'), 'p1');
  await a.memberChangePin('T2', '0000', '1111'); await a.memberLogout('T2');
  assert.deepStrictEqual(await a.adminMemberPins('A'), ['p1']);
  assert.strictEqual(await a.adminResetMemberPin('A', 'p1'), true);
  assert.deepStrictEqual(calls, ['member_has_pin {"pid":"p1"}', 'member_set_pin {"pid":"p1","pin":"0000"}', 'member_login {"pid":"p1","pin":"0000"}', 'member_check {"token":"T2"}',
    'member_change_pin {"token":"T2","old_pin":"0000","new_pin":"1111"}', 'member_logout {"token":"T2"}', 'admin_member_pins {"token":"A"}', 'admin_reset_member_pin {"token":"A","pid":"p1"}']);
  await assert.rejects(need().api(fakeClient({ member_set_pin: () => ({ data: null, error: { message: 'pin_exists' } }) })).memberSetPin('p1', '1'), e => e.code === 'pin_exists');
  await assert.rejects(need().api(fakeClient({ member_login: () => ({ data: null, error: { message: 'no_pin' } }) })).memberLogin('p1', '1'), e => e.code === 'no_pin');
});
test('로그인 화면: 내 이름이 없으면 조 → 이름 → 비밀번호, 게스트 없음, 이름 바꾸기 없음 (2026-11-26)', () => {
  const login = appSrc.match(/function viewLogin\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(login, 'viewLogin 없음');
  const v = login[0];
  assert.ok(/L\.loginGroups\(/.test(v) && /data-act="lg-group"/.test(v) && /data-act="lg-name"/.test(v), '조 → 이름 단계');
  assert.ok(/lg-pin2/.test(v) && /비밀번호 만들기/.test(v), '처음이면 두 번 입력해서 만들기');
  assert.ok(!/게스트/.test(v), '게스트는 로그인 화면에 없음');
  assert.ok(/MKEY\s*=\s*'ddw-mtok'/.test(appSrc), '회원 토큰은 ddw-mtok');
  assert.ok(/if \(!member\.ok\) return viewLogin\(\)|member\.ok \? [^:]+ : viewLogin\(\)/.test(appSrc), '로그인 전에는 로그인 화면');
  assert.ok(!/data-act="me"/.test(appSrc) && !/function mePicker/.test(appSrc), '이름 고르기(바꾸기) 없음');
});
test('돼장 회원 관리: 관리 메뉴에 회원, 새 회원·급수·조(따로)·쉬는 회원·비밀번호 초기화 (2026-11-26, 조 따로 11-27)', () => {
  assert.ok(/\['members', '회원'\]/.test(appSrc), '관리 메뉴에 회원');
  const v = appSrc.match(/function viewMembers\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(v, 'viewMembers 없음');
  assert.ok(/L\.GRADES/.test(v[0]) && /mb-save/.test(v[0]) && /mb-reset/.test(v[0]) && /mb-active/.test(v[0]), '급수·저장·초기화·쉬는 회원');
  assert.ok(/data-act="mb-gsel"/.test(v[0]) && /급수와 조는 따로/.test(v[0]), '조는 급수와 따로 고름 (2026-11-27)');
  assert.ok(!/급수 → 조는 자동/.test(v[0]), '급수로 조가 자동으로 정해진다는 안내 없음');
  assert.ok(/remote\.adminResetMemberPin\(/.test(appSrc) && /remote\.adminMemberPins\(/.test(appSrc));
  assert.ok(/L\.memberEdit\(/.test(appSrc));
});
test('api 운동 신청: RPC 이름·인자 (2026-11-26)', async () => {
  const calls = [];
  const names = ['signups_list', 'signup_apply', 'signup_cancel', 'signup_guest', 'signup_guest_cancel', 'admin_set_day', 'admin_set_default_cap', 'admin_signup_add', 'admin_signup_remove'];
  const c = fakeClient(Object.fromEntries(names.map(n => [n, a => { calls.push(n + ' ' + JSON.stringify(a)); return { data: n === 'signups_list' ? [] : n.endsWith('apply') ? { status: 'in', no: 1 } : [], error: null }; }])));
  const a = need().api(c);
  await a.signupsList('2026-11-30', '2026-12-04'); await a.signupApply('T', '2026-11-30'); await a.signupCancel('T', '2026-11-30');
  await a.signupGuest('T', '2026-11-30', '손님', 'M'); await a.signupGuestCancel('T', 7);
  await a.adminSetDay('A', '2026-11-30', 20, '메모', false); await a.adminSetDefaultCap('A', 1, 22); await a.adminSignupAdd('A', '2026-11-30', 'p1'); await a.adminSignupRemove('A', '2026-11-30', 7);
  assert.deepStrictEqual(calls, ['signups_list {"d_from":"2026-11-30","d_to":"2026-12-04"}', 'signup_apply {"token":"T","d":"2026-11-30"}', 'signup_cancel {"token":"T","d":"2026-11-30"}',
    'signup_guest {"token":"T","d":"2026-11-30","p_name":"손님","p_gender":"M"}', 'signup_guest_cancel {"token":"T","sid":7}', 'admin_set_day {"token":"A","d":"2026-11-30","p_cap":20,"p_memo":"메모","p_closed":false}',
    'admin_set_default_cap {"token":"A","p_dow":1,"p_cap":22}', 'admin_signup_add {"token":"A","d":"2026-11-30","pid":"p1"}', 'admin_signup_remove {"token":"A","d":"2026-11-30","sid":7}']);
  await assert.rejects(need().api(fakeClient({ signup_apply: () => ({ data: null, error: { message: 'closed_day' } }) })).signupApply('T', 'x'), e => e.code === 'closed_day');
});
test('운동 신청 화면: 하단 탭 참가, 요일 카드(신청·대기·취소·게스트·명단), 돼장 정원·명단 고치기, 자리 나면 알림 (2026-11-26)', () => {
  assert.ok(!/\['signup', '참가', /.test(appSrc), '12/16 김형준 "운동 참가 메뉴는 안 쓰니 없애줘": 하단 탭에 참가 없음(화면 코드는 남겨 둠 — 다시 쓰면 탭만 되살림)');
  const v0 = appSrc.match(/function viewSignup\(\) \{[\s\S]*?\n  \}\n/), card = appSrc.match(/function sgCard\([^)]*\) \{[\s\S]*?\n  \}\n/);
  assert.ok(v0 && card, 'viewSignup·sgCard 없음');
  const v = [v0[0] + card[0]];
  ['sg-apply', 'sg-cancel', 'sg-guest', 'sg-list', 'sg-week'].forEach(a => assert.ok(v[0].indexOf('data-act="' + a) >= 0 || v[0].indexOf(a) >= 0, a + ' 없음'));
  assert.ok(/L\.signupDay\(/.test(v[0]) && /L\.signupWeeks\(/.test(appSrc));
  assert.ok(/sg-day-save/.test(appSrc) && /sg-adm-add/.test(appSrc) && /sg-adm-rm/.test(appSrc), '돼장: 그날 정원·메모·쉬는 날, 명단 넣기·빼기');
  assert.ok(/remote\.notifySignup\(/.test(appSrc), '자리 난 사람 알림(Edge Function notify kind=signup)');
  const home = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(!/data-v="signup"/.test(home) && !/hm-join/.test(home) && !/loadSignups\(\)/.test(home), '12/16 홈에 운동 참가 카드 없음(명단도 안 불러옴)');
  const my = appSrc.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(!/data-v="signup"/.test(my) && !/다가오는 운동/.test(my), '12/16 내 정보에 참가 신청 바로가기·다가오는 운동 없음');
  assert.ok(!/data-v="signup"/.test(appSrc), '앱 어디에도 참가 탭으로 가는 버튼 없음');
});
test('schema.sql 운동 신청: 표는 아무도 못 읽고 명단은 signups_list로만, 기본 정원 월수금 24·화목 18 (2026-11-26)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  assert.ok(/revoke all on public\.workout_default, public\.workout_day, public\.signup, public\.signup_notice from anon, authenticated/.test(sql));
  assert.ok(/values \(1, 24\), \(2, 18\), \(3, 24\), \(4, 18\), \(5, 24\)/.test(sql));
  assert.ok(/pg_advisory_xact_lock\(hashtext\('signup:' \|\| d\)\)/.test(sql), '같은 날 동시 신청은 차례대로');
});
test('클럽 홈 행사 카드: live 링크가 있으면 "실시간 점수판" 새 창 + 밴드 공지 링크 따로 (2026-11-27)', () => {
  const h = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/e\.live/.test(h) && /href="' \+ esc\(e\.live\) \+ '" target="_blank" rel="noopener"/.test(h), '실시간 점수판 새 창 링크');
  assert.ok(/청백전 바로가기/.test(h), '버튼 글자는 "청백전" (2026-11-27, "실시간 점수판"에서 바뀜)');
  assert.ok(/if \(e\.live\) return '<div class="ev-mini ev-live">'/.test(h), 'live 있는 행사만 링크 두 개를 담는 div (a 안에 a 금지)');
});
test('12/18 도우미 플레이오프 붙이기: schema.sql에 t_staff_po(운영자·돼장, 잠금·rev·플레이오프 조·칸·그 조 팀만), 앱 remote.tStaffPo', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const f = (sql.match(/create or replace function public\.t_staff_po\([\s\S]*?\nend \$\$;/) || [''])[0];
  assert.ok(/r not in \('admin', 'operator'\)/.test(f) && /pg_advisory_xact_lock\(hashtext\('t_live:' \|\| p_tid\)\)/.test(f) && /raise exception 'conflict'/.test(f), '권한·잠금·rev');
  assert.ok(/not in \('league_po', 'ladder', 'q6'\)/.test(f) && /tm->>'group' = x->>'group'/.test(f) && /t_setup_ok/.test(f), '플레이오프 조·그 조 팀·판 검사');
  assert.ok(/grant execute on function public\.t_staff_po\(uuid, text, jsonb, int\) to anon, authenticated/.test(sql));
  assert.ok(/tStaffPo: function \(token, tid, matches, rev\) \{ return rpc\('t_staff_po'/.test(fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8')));
});
// 12/22 15:43 김형준 "연말정산 느낌으로 각 회원 2026년을 돌아보는 기록 — 밴드 기록 이용"
test('12/22 연말 결산: year_wrap(읽기만) · remote.yearWrap · 빌드 · 홈 카드/내 정보/가운데 창 · 다른 회원 · 이미지 저장 · 폰 뒤로 가기', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8'), mig = fs.readFileSync(path.join(__dirname, 'supabase', 'migrations_2026-12-22_year_wrap.sql'), 'utf8');
  assert.ok(sql.indexOf(mig.trim()) >= 0, '마이그레이션 = schema.sql 그대로');
  assert.ok(/create table if not exists public\.year_wrap/.test(mig) && /grant select on public\.year_wrap to anon, authenticated/.test(mig) && /for select to anon, authenticated using \(true\)/.test(mig), '읽기만 공개');
  assert.ok(!/grant (insert|update|delete)[^;]*year_wrap/.test(mig), '쓰기 권한 없음');
  const rem = fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8'), bld = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
  assert.ok(/yearWrap: function \(year\) \{ return call\(client\.from\('year_wrap'\)\.select\('data'\)\.eq\('year', year\)\)/.test(rem));
  assert.ok(/read\('wrap\.js'\)/.test(bld) && /read\('wrap_view\.js'\)/.test(bld) && /read\('wrap\.css'\)/.test(bld) && /id="app-wrap"/.test(bld));
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.ok(/remote\.yearWrap\(WRAP_YEAR\)/.test(app), '앱 시작 때 결산 데이터 읽기');
  assert.ok(/WrapView\.homeCard\(wrapCtx\(\), wr\.data\)/.test(app) && /WrapView\.myRow\(wrapCtx\(\), wr\.data\)/.test(app), '홈 카드·내 정보 줄');
  assert.ok(/if \(wr\.open\) html \+= wr\.vs \? WrapView\.versus\(wrapCtx\(\), wr\) : WrapView\.overlay\(wrapCtx\(\), wr\)/.test(app), '열면 가운데 창');
  ['wr-open', 'wr-next', 'wr-prev', 'wr-close', 'wr-pick', 'wr-pick-close', 'wr-who', 'wr-save', 'wr-vs', 'wr-vs-pick', 'wr-vs-who', 'wr-vs-close'].forEach(a => assert.ok(app.indexOf("case '" + a + "'") >= 0, a));
  assert.ok(/Wrap\.cards\(\{ data: wr\.data, state: work, preds: pred\.all, pid: wr\.pid, appCup: wrapCup\(wr\.pid\), awards: awardsOpen\(\) \}\)/.test(app), '카드 = wrap.js cards');
  assert.ok(/if \(wr\.open\) \{ wr\.open = false; wr\.pick = false; render\(\); return; \}/.test(app), '폰 뒤로 가기 = 결산 닫기');
  assert.ok(/Wrap\.versus\(\{ data: wr\.data, state: work, a: ui\.me, b: pid, cupA: wrapCup\(ui\.me\), cupB: wrapCup\(pid\) \}\)/.test(app) && /if \(wr\.vs\) \{ wr\.vs = null; wr\.pick = false; navPush\('wr'\); render\(\); return; \}/.test(app), 'VS: 늘 나와 비교, 폰 뒤로 가기는 결산으로');
  assert.ok(/WrapView\.drawSummary\(/.test(app) && /toBlob/.test(app), '이미지 저장 = canvas');
  const tv = fs.readFileSync(path.join(__dirname, 'tourney_view.js'), 'utf8');
  assert.ok(/placeOf: placeOf/.test(tv) && /groupLabel: function/.test(tv), 'TView가 순위·조 이름을 내줌');
  const mock = fs.readFileSync(path.join(__dirname, 'tools', 'mock_supabase.js'), 'utf8');
  assert.ok(/MOCK_WRAP/.test(mock) && /year_wrap/.test(mock), '가짜 서버에 결산 데이터');
});
// 12/22 15:33 김형준 "새로고침하면 홈으로 튕김 · 새로고침 안 해도 반영될 방법? 아님 새로고침 알림"
test('12/22 새로고침해도 보던 탭 · 돼장 저장 바로 반영 · 새 버전 알림', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), rem = fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8'), bld = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
  assert.ok(/ui\.tab = L\.startTab\(LS\.get\(KEY\.tab\), todayKST\(\), seasonDates\(\), SS\.get\(KEY\.tabS\)\);/.test(app), '시작 탭에 세션 탭');
  assert.ok((app.match(/LS\.set\(KEY\.tab, /g) || []).length === 1 && /function saveTab\(v\) \{ LS\.set\(KEY\.tab, v\); SS\.set\(KEY\.tabS, v\); \}/.test(app) && (app.match(/saveTab\(/g) || []).length >= 4, '탭 바꿀 때 saveTab(로컬+세션)');
  assert.ok(/watchState: function \(onChange\)[\s\S]{0,300}table: 'app_state'/.test(rem), 'remote.watchState: app_state 구독');
  assert.ok(/remote\.watchState\(function \(\)/.test(app) && /visibilitychange[\s\S]{0,200}reloadState\(\)/.test(app), '앱: 늘 구독 + 다시 볼 때 다시 읽기');
  assert.ok(/version\.json/.test(bld) && /window\.DDW_BUILD = /.test(bld), '빌드: version.json + DDW_BUILD');
  assert.ok(/createHash\('sha1'\)\.update\(\[[^\]]*\bwrap, wrapv\b[^\]]*\]/.test(bld), '결산 파일이 바뀌어도 새 버전');
  ['cv', 'lb', 'bf', 'lm', 'pk', 'ck'].forEach(g => assert.ok(fs.existsSync(path.join(__dirname, 'icons', 'face-' + g + '.webp')), 'icons/face-' + g));
  assert.ok(/fetch\('version\.json\?t=' \+ Date\.now\(\), \{ cache: 'no-store' \}\)/.test(app) && /j\.v === window\.DDW_BUILD\) return;/.test(app) && /!ui\.newVer\) \{ ui\.newVer = true; render\(\); \}/.test(app) && /새 버전이 나왔어요/.test(app) && /data-act="ver-reload"/.test(app), '앱: 새 버전 알림');
});
test('12/18 수기 결과 넣기: schema.sql에 t_staff_result(운영자·돼장, 잠금, 점수 규칙, 끝난 경기는 막음, 기록), 앱 remote.tStaffResult', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const f = (sql.match(/create or replace function public\.t_staff_result\([\s\S]*?\nend \$\$;/) || [''])[0];
  assert.ok(/r not in \('admin', 'operator'\)/.test(f) && /pg_advisory_xact_lock\(hashtext\('t_live:' \|\| p_tid\)\)/.test(f), '권한·잠금');
  assert.ok(/or p_a = p_b then raise exception 'bad_score'/.test(f) && /raise exception 'already_done'/.test(f) && /insert into public\.t_score_log/.test(f), '점수 규칙·끝난 경기·기록');
  assert.ok(/grant execute on function public\.t_staff_result\(uuid, text, text, int, int, int\) to anon, authenticated/.test(sql));
  assert.ok(/tStaffResult: function \(token, tid, match, a, b, court\) \{ return rpc\('t_staff_result'/.test(fs.readFileSync(path.join(__dirname, 'remote.js'), 'utf8')));
});
test('12/18 외부 검토 "당일엔 뚱뚱배가 4번 나옴": 대회 상자가 뜨는 날엔 그날 행사 카드·다가오는 일정에서 대회 날을 뺌', () => {
  const h = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/var hc = TApp\.homeCard\(\), tday = hc && TApp\.cur\(\) && TApp\.cur\(\)\.date === t \? t : null;/.test(h), '대회 상자가 뜨고 오늘이 대회 날이면 tday');
  assert.ok(/Club\.EVENTS\.filter\(function \(e\) \{ return e\.date >= t && e !== hero && e\.date !== tday; \}\)/.test(h), '행사 작은 카드에서 뺌');
  assert.ok(/Club\.upcoming\(t, L\.seasonDays\(work\.settings\), Club\.EVENTS\.filter\(function \(e\) \{ return e\.date !== tday; \}\), 4\)/.test(h), '다가오는 일정에서 뺌');
});
test('클럽 홈: 행사 당일(heroEvent)엔 그 행사가 맨 위 큰 카드, 다승왕은 작은 카드로 자리 바꿈, 글씨는 "청백전" (2026-11-27)', () => {
  const h = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/Club\.heroEvent\(t\)/.test(h), '오늘의 큰 행사 확인');
  assert.ok(/<a class="ev-card cb" href="' \+ esc\(hero\.live\) \+ '" target="_blank" rel="noopener">/.test(h), '큰 카드는 행사 페이지 새 창');
  assert.ok(/ev-mini dsw-mini" data-act="tab" data-v="week"/.test(h), '다승왕은 작은 카드로');
  assert.ok(!/실시간 점수판/.test(h), '"실시간 점수판" 글씨 없음, "청백전"으로만');
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.ev-card\.cb \{/.test(css), '청백전 카드 꾸밈');
});
test('클럽 홈: 12/17 다승왕 쉬는 동안(Club.dswPaused) 다승왕 큰 상자·작은 상자 없음, 뚱뚱배 상자가 맨 위', () => {
  const h = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/dswOff = Club\.dswPaused\(t\);/.test(h), '쉬는 기간 확인');
  assert.ok(/else if \(!dswOff\) out \+= '<button class="ev-card dsw"/.test(h), '큰 상자');
  assert.ok(/var dswMini = hero && !dswOff \?/.test(h), '작은 상자');
  assert.ok(h.indexOf('TApp.homeCard()') < h.indexOf('ev-card dsw'), '뚱뚱배 상자가 위');
});
test('로그인: 12/17 16:59 김형준 "로그인에서 빔프 들어갈 수 있게 빔프 버튼" — #tv 버튼(로그인 없이 여는 빔 화면), 심판 태블릿과 나란히', () => {
  const h = appSrc.match(/function viewLogin\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/<div class="lg-dev"><a class="btn lg-devbtn" href="#tv">📽️ 빔프로젝터<\/a><a class="btn lg-devbtn" href="#tablet">🏸 심판 태블릿<\/a><\/div>/.test(h), h.slice(0, 200));
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  assert.ok(/\.lg-dev \{[^}]*grid-template-columns: 1fr 1fr/.test(css), '두 버튼 나란히');
});
test('앱 시작: "불러오는 중"에서 멈추지 않음 — 그리다 오류 나면 오류 내용 + 다시 시도·처음 상태로, 15초 넘게 못 받으면 다시 시도 (2026-11-27 폰에서 멈춤)', () => {
  assert.ok(/remote\.load\(\)\.then\(function \(s\) \{ clearTimeout\(bootTimer\); try \{ start\(s\); \} catch \(e\) \{ bootError\(e\); \} \}/.test(appSrc), 'start 오류를 잡아서 보여 줌');
  assert.ok(/var bootTimer = setTimeout\(function \(\) \{[^}]*bootView\('불러오는 데 오래 걸려요/.test(appSrc), '오래 걸리면 다시 시도');
  const be = appSrc.match(/function bootError\(e\) \{[\s\S]*?\n  \}\n/);
  assert.ok(be && /data-act="retry"/.test(be[0]) && /data-act="boot-reset"/.test(be[0]) && /esc\(/.test(be[0]), '오류 화면: 다시 시도·처음 상태로, 오류 글자는 esc');
  assert.ok(/act === 'boot-reset'/.test(appSrc), '처음 상태로 열기');
});
test('운영 DB용 SQL 묶음(회원 로그인 + 운동 신청)은 schema.sql 그 부분과 글자까지 같음 (2026-11-27)', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const mig = fs.readFileSync(path.join(__dirname, 'supabase', 'migrations_2026-11-27_member_signups.sql'), 'utf8');
  const body = mig.split('\n').slice(3).join('\n').trim();
  assert.ok(body.length > 5000 && sql.indexOf(body) >= 0, '묶음이 schema.sql과 다름');
  ['member_login', 'signup_apply', 'signup_notices_take', 'workout_defaults'].forEach(f => assert.ok(mig.indexOf('function public.' + f + '(') >= 0, f));
  // 회원 역할(2026-11-27): 운영에는 작은 묶음만 넣음. 그 묶음도 schema.sql과 같아야 함
  const rm = fs.readFileSync(path.join(__dirname, 'supabase', 'migrations_2026-11-27b_member_roles.sql'), 'utf8');
  const rparts = rm.split('\n').slice(3).join('\n').split('\n-- 비밀번호 초기화하면 그 회원 로그인으로 받은 관리 열쇠도 끊음 (schema.sql 회원 로그인 부분과 같음)\n');
  assert.ok(rparts.length === 2 && sql.indexOf(rparts[0].trim()) >= 0 && sql.indexOf(rparts[1].trim()) >= 0, '역할 묶음이 schema.sql과 다름');
  ['member_role_session', 'admin_operators', 'admin_set_operator', 'admin_reset_member_pin'].forEach(f => assert.ok(rm.indexOf('function public.' + f + '(') >= 0, f));
  assert.ok(!/drop table|delete from public\.app_state|truncate/i.test(rm), '역할 묶음에 지우는 SQL 없음');
  assert.ok(!/drop table|delete from public\.app_state|truncate/i.test(mig), '지우는 SQL 없음');
});
test('참가 명단·게스트: 가운데 팝업(밴드처럼), 급수 아이콘 + 이름(급수) + 신청 일시, 게스트는 이름 선택·성별 남/여 (2026-11-27)', () => {
  const pl = appSrc.match(/function sgListModal\([^)]*\) \{[\s\S]*?\n  \}\n/), gm = appSrc.match(/function sgGuestModal\([^)]*\) \{[\s\S]*?\n  \}\n/);
  assert.ok(pl && gm, '명단 팝업·게스트 팝업 함수');
  assert.ok(/class="sg-modal"/.test(pl[0]) && /role="dialog"/.test(pl[0]) && /참가자/.test(pl[0]) && /확인/.test(pl[0]), '밴드 참가자 팝업처럼 제목·확인');
  assert.ok(/GRADE_CH\[/.test(pl[0]) && /L\.bandTime\(e\.at\)/.test(pl[0]), '급수 아이콘 + 신청 일시');
  assert.ok(/class="sg-modal[ "]/.test(gm[0]) && /data-act="sg-gender"/.test(gm[0]) && /\['M', 'F'\]/.test(gm[0]), '성별 남/여 고르기');
  assert.ok(/이름 \(선택\)|이름은 안 적어도/.test(gm[0]), '이름은 선택');
  assert.ok(/remote\.signupGuest\(member\.token, [^)]*ui\.sgGender\)/.test(appSrc), '성별을 같이 보냄');
  const at = appSrc.indexOf('remote.signupGuest(member.token'), sub = appSrc.slice(at - 400, at);
  assert.ok(/if \(!ui\.sgGender\) \{[^}]*return;/.test(sub), '성별 안 고르면 보내기 전에 막음');
  assert.ok(!/<ol class="sg-list">/.test(appSrc.match(/function sgCard\([^)]*\) \{[\s\S]*?\n  \}\n/)[0]), '카드 안에 펼치던 명단은 팝업으로');
});
test('참가 취소 확인: "다시 신청하면 맨 뒤로 가요" 문구 뺌 (2026-11-27 김형준)', () => {
  assert.ok(!/다시 신청하면 맨 뒤로/.test(appSrc), '문구 없음');
  assert.ok(!/을 취소할까요\?/.test(appSrc) && !/sgAsk/.test(appSrc), '체크 해제하면 확인 없이 바로 취소 (14:08)');
  assert.ok(/case 'sg-cancel':[^\n]*\n\s*remote\.signupCancel\(member\.token, v\)/.test(appSrc), 'sg-cancel이 바로 취소 요청');
});
test('참가 카드: 밴드처럼 체크 버튼으로 신청, "15/22 ›" 누르면 명단 / 참가자 창에 급수 탭 (2026-11-27 김형준)', () => {
  const card = appSrc.match(/function sgCard\([^)]*\) \{[\s\S]*?\n  \}\n/)[0], pl = appSrc.match(/function sgListModal\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/class="sg-check/.test(card) && /role="checkbox"/.test(card) && /aria-checked="/.test(card), '체크 버튼');
  assert.ok(/data-act="' \+ \(mine \? 'sg-cancel' : 'sg-apply'\)/.test(card), '체크 = 신청, 체크 해제 = 취소 확인');
  assert.ok(/class="sg-count"[^>]*data-act="sg-list"/.test(card) && /sd\.inCount \+ '<\/em>\/' \+ row\.cap/.test(card) && /›/.test(card), '"15/22 ›" 누르면 명단');
  assert.ok(!/명단 ' \+/.test(card) && !/sg-main/.test(card) && !/sg-bar/.test(card), '예전 신청 큰 버튼·명단 버튼·막대 뺌');
  assert.ok(/L\.SG_TABS\.map/.test(pl) && /data-act="sg-ltab"/.test(pl) && /L\.sgFilter\(/.test(pl), '참가자 창 급수 탭');
  assert.ok(/t\.faces\.map\(/.test(pl) && /class="face face-' \+ f/.test(pl), '묶음 탭은 두 급수 얼굴 아이콘 (14:24)');
  assert.ok(!/sgListModal\(|sgGuestModal\(/.test(card), '팝업은 카드 밖에서 그림(흐린 카드 안이면 다음 카드에 깔림)');
  assert.ok(/class="face face-' \+ ch/.test(pl) && !/class="ch ch-/.test(pl), '프로필 자리는 얼굴만 나오는 아이콘');
  assert.ok(!/체크하면/.test(card), '"체크하면 신청" 문구 없음');
  assert.ok(!/동그라미를 체크하면|대기 순서대로 자동으로/.test(appSrc), '참가 탭 맨 위 안내문 없음 (14:06)');
  assert.ok(/case 'sg-ltab':/.test(appSrc) && /case 'sg-list': ui\.sgList = v; ui\.sgTab = 'all'/.test(appSrc), '탭 바꾸기, 열 때는 전체');
});
test('참가자 창 게스트 줄: "남게스트 · 김형준 추가" 식 (2026-11-27 김형준 14:17)', () => {
  const pl = appSrc.match(/function sgListModal\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(!/데려옴/.test(appSrc) && !/\(게스트·/.test(pl), '예전 "(게스트·남 · 데려옴)" 없음');
  assert.ok(/'남게스트'|게스트' \+|\+ '게스트/.test(pl) && /' 추가/.test(pl), '남/여게스트 · 데려온 사람 추가');
});
test('뒤로 가기: 홈 아닌 화면·팝업마다 기록을 쌓고 popstate로 한 단계씩, 참가·기록 화면에 ‹ 홈 (2026-11-27 김형준 14:18)', () => {
  assert.ok(/addEventListener\('popstate'/.test(appSrc) && /L\.backStep\(ui\)/.test(appSrc), '폰 뒤로 가기 처리');
  assert.ok(/history\.pushState\(/.test(appSrc) && /history\.replaceState\(/.test(appSrc), '기록 쌓기');
  const tabCase = appSrc.slice(appSrc.indexOf("case 'tab':"), appSrc.indexOf('break;', appSrc.indexOf("case 'tab':")));
  assert.ok(/navPush\('tab'\)/.test(tabCase) && /navBack\(/.test(tabCase), '홈→다른 화면은 기록, 홈 버튼은 기록 하나 되돌림');
  assert.ok(/case 'sg-list':[^\n]*navPush\('modal'\)/.test(appSrc) && /case 'sg-guest':[^\n]*navPush\('modal'\)/.test(appSrc), '팝업 열 때 기록');
  assert.ok(/case 'sg-list-close':[^\n]*closeModal\(\)/.test(appSrc) && /case 'sg-guest-close':[^\n]*closeModal\(\)/.test(appSrc), '팝업 닫을 때 기록도 정리');
  const cb = appSrc.match(/function clubBar\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/data-act="tab" data-v="home"/.test(cb), '참가·기록 화면 맨 위에 홈으로 버튼');
  assert.ok(/<button class="club-logo" data-act="tab" data-v="home"/.test(cb), '왼쪽 위 라켓뚱보단 누르면 홈 (14:20)');
});
test('로그인: 토큰 없는 기기는 예전에 고른 이름으로 바로 가지 않고 조 고르기부터 (2026-11-27 김형준 "로그인하면 바로 주성모님으로 뜸")', () => {
  const boot = appSrc.slice(appSrc.indexOf('member.token = LS.get(MKEY);'), appSrc.indexOf('remote.memberCheck(member.token)'));
  assert.ok(boot.length > 0 && !/lgPick\(/.test(boot) && !/ui\.lg\.step = 'name'/.test(boot), '처음 열 때 남의 비밀번호 단계로 안 감');
  assert.ok(/function memberOut\([\s\S]*?lgPick\(p\.id/.test(appSrc), '로그인했던 사람이 풀렸을 때(초기화·만료)만 그 이름 비밀번호 단계로');
});
test('참가 4가지 (2026-11-27 15:55): 끝난 주는 탭에서 빼기 · 명단 이름 옆 (급수) 없음 · 오른쪽 순서 번호 없음(대기만) · 꽉 차면 대기 신청 버튼', () => {
  const card = appSrc.match(/function sgCard\([^)]*\) \{[\s\S]*?\n  \}\n/)[0], pl = appSrc.match(/function sgListModal\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  const vs = appSrc.match(/function viewSignup\(\) \{[\s\S]*?\n  \}\n/)[0], vh = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  const sw = appSrc.match(/function sgShownWeeks\(t\) \{[\s\S]*?\n  \}\n/)[0];   // 2026-11-30: 보이는 주 계산을 sgShownWeeks로 모음
  assert.ok(/L\.signupOpenWeeks\(/.test(sw) && /sgShownWeeks\(t\)/.test(vs) && !/sgShownWeeks\(t\)/.test(vh), '참가 탭은 끝난 주 빼기(12/16 홈 참가 카드는 없앰)');
  assert.ok(!/esc\(p\.grade\)/.test(pl), '이름 옆 (급수) 없음');
  assert.ok(!/e\.status === 'in' \? e\.no/.test(pl) && /e\.status === 'in' \? '' : '<span class="sgm-no num">대기 ' \+ e\.no/.test(pl), '신청 순서 번호 없음, 대기만');
  const cb = appSrc.match(/function clubBar\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/ui\.tab === 'home'/.test(cb) && /class="cb-me"/.test(cb) && /class="face face-' \+ GRADE_CH\[/.test(cb), '홈 맨 위 오른쪽에 내 급수 얼굴 + 내 이름 (15:55)');
  assert.ok(/var waitCta = sd\.full && row\.open && !mine;/.test(card) && /\(waitCta \? '<button class="btn sg-waitcta" data-act="sg-apply" data-v="' \+ d \+ '">대기 신청하기<\/button>'/.test(card), '꽉 차면 대기 신청 버튼(꽉 찬 날·열린 날·내가 아직 없을 때)');
});
test('내 정보 탭: 하단 탭 다섯 번째, 달력(운동함·신청·대기)·다가오는 신청·다승왕전 기록 (2026-11-27 김형준)', () => {
  const nav = appSrc.match(/function bottomNav\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/\['my', '내 정보'/.test(nav), '12/18 14:38 다시 하단 탭');
  // 12/18 14:38 "모든 계정에 로그아웃": 명단에서 내 이름을 못 찾아도 로그아웃은 보임
  const vm = appSrc.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/if \(!me\) return '<div class="card empty">[^\n]*' \+ myOutCard\(\);/.test(vm) && /out \+= mePinCard\(\) \+ myOutCard\(\);/.test(vm), '이름 없어도 로그아웃 카드');
  const v = appSrc.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(v, 'viewMy 없음');
  assert.ok(/L\.monthGrid\(/.test(v[0]) && /L\.myDays\(/.test(v[0]) && /L\.myDsw\(work, ui\.me\)/.test(v[0]), '달력·내 운동 날·다승왕전 기록');
  assert.ok(/data-act="my-month"/.test(v[0]), '달 넘기기');
  assert.ok(/remote\.signupsList\(/.test(appSrc.match(/function loadMyMonth\([^)]*\) \{[\s\S]*?\n  \}\n/)[0]), '그 달 명단 불러오기');
  assert.ok(/ui\.tab === 'my' \? viewMy\(\)/.test(appSrc), '탭 연결');
  assert.ok(/my: '[^']*내 정보'/.test(appSrc), '맨 위 제목');
});
test('내 정보 맨 아래: 비밀번호 바꾸기 + 로그아웃(한 번 더 묻고, 서버 세션 지우고, 조 고르기 화면으로) (2026-11-27 김형준)', () => {
  const vm = appSrc.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/mePinCard\(\)/.test(vm), '내 정보에 비밀번호 바꾸기');
  const oc = appSrc.match(/function myOutCard\(\) \{[\s\S]*?\n  \}\n/)[0];   // 12/18 로그아웃 카드를 따로 뺌(이름 없을 때도)
  assert.ok(/myOutCard\(\)/.test(vm) && /data-act="my-logout"/.test(oc), '로그아웃 버튼');
  assert.ok(/ui\.myOut \?/.test(oc) && /data-act="my-logout-ok"/.test(oc), '한 번 더 묻기');
  const c = appSrc.match(/case 'my-logout-ok':[\s\S]*?break;/);
  assert.ok(c, '로그아웃 확인 처리 없음');
  assert.ok(/remote\.memberLogout\(/.test(c[0]) && /memberLeave\(\)/.test(c[0]), '서버 세션 지우고 나가기');
  const f = appSrc.match(/function memberLeave\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(f, 'memberLeave 없음');
  assert.ok(/LS\.del\(MKEY\)/.test(f[0]) && /member\.ok = false/.test(f[0]) && /dropAdmin\(\)/.test(f[0]) && /step: 'group'/.test(f[0]), '토큰·관리 열쇠 지우고 조 고르기부터');
});
test('참가 탭·홈: 다음 주 탭 잠시 숨김(보이는 주는 SG_SHOW_WEEKS개), 명단은 두 주 다 불러옴 (2026-11-30 김형준 "다음주 참가신청탭은 숨겨놔 신청 데이터는 그대로")', () => {
  assert.ok(/var SG_SHOW_WEEKS = 1;/.test(appSrc), '보이는 주 1개');
  const f = appSrc.match(/function sgShownWeeks\(t\) \{[\s\S]*?\n  \}\n/);
  assert.ok(f && /L\.signupWeeks\(t\)\.slice\(0, SG_SHOW_WEEKS\)/.test(f[0]) && /L\.signupOpenWeeks\(/.test(f[0]), 'sgShownWeeks');
  const v = appSrc.match(/function viewSignup\(\) \{[\s\S]*?\n  \}\n/)[0], home = appSrc.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/sgShownWeeks\(t\)/.test(v) && !/L\.signupWeeks\(/.test(v), '참가 탭은 보이는 주만');
  assert.ok(!/L\.signupWeeks\(/.test(home), '홈엔 주 목록 안 씀(12/16 홈 참가 카드 없앰)');
  assert.ok(/ws\.length > 1 \?/.test(v), '주가 하나면 주 고르기 버튼 없음');
  const ld = appSrc.match(/function loadSignups\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/ws\[1\]\.to/.test(ld), '명단은 다음 주까지 불러옴(내 정보 다가오는 운동)');
});
test('관리 › 주 편성: 승부 예측 조별 경기 수를 그 주만 바꾸기(공개 전에만, 합 4 안내, 기본으로 되돌리기) (2026-12-01 돼장 "이번주 예측 소갈3경기 닭1경기로")', () => {
  const f = appSrc.match(/function predQuotaCard\(w\) \{[\s\S]*?\n  \}\n/);
  assert.ok(f, 'predQuotaCard 없음');
  assert.ok(/data-act="pq-step"/.test(f[0]) && /data-act="pq-reset"/.test(f[0]), '- / + 와 기본으로');
  assert.ok(/w\.published \? ' disabled' : ''/.test(f[0]), '공개 중엔 못 바꿈');
  assert.ok(/L\.PREDICT\.picks/.test(f[0]) && /L\.pickQuota\(w\)/.test(f[0]), '합 4 안내·채울 수 없는 주 안내');
  assert.ok(/predQuotaCard\(w\)/.test(appSrc.match(/var w = getWeek\(ui\.week\) \|\| \{ date: ui\.week[\s\S]*?return out;\n  \}/)[0]), '주 편성 관리 화면에 붙음');
  const c = appSrc.match(/case 'pq-step':[\s\S]*?break;/), r = appSrc.match(/case 'pq-reset':[\s\S]*?break;/);
  assert.ok(c && /w\.published\) return/.test(c[0]) && /delete w\.predQuota/.test(c[0]) && /commit\(\)/.test(c[0]), '공개 중이면 무시, 기본과 같아지면 지움, 저장 대기');
  assert.ok(r && /delete w\.predQuota/.test(r[0]) && /w\.published\) return/.test(r[0]), '기본으로 되돌리기');
  const mock = fs.readFileSync(__dirname + '/tools/mock_supabase.js', 'utf8'), pc = mock.match(/function predCheck\([^)]*\) \{[\s\S]*?\n\}\n/);
  assert.ok(/require\('\.\.\/logic\.js'\)\.weekQuota\(/.test(mock) && pc && /QUOTA = weekQuota\(d\)/.test(pc[0]) && !/PREDICT\.quota/.test(pc[0]), '가짜 서버 predCheck도 그 주 수로 검사');
  assert.ok(/return qs\[g\.id\] && qs\[g\.id\]\.need;/.test(appSrc) && /q && !q\.need \? \['이번 주는 예측 없음'\]/.test(appSrc), '고르기 화면: 0경기인 조는 안내에서 빼고, 그 조 칸엔 "이번 주는 예측 없음"');
  assert.ok(/q jsonb := public\.prediction_quota\(p_week\);/.test(fs.readFileSync(__dirname + '/supabase/schema.sql', 'utf8')), '서버 pred_check도 그 주 수로 검사');
});
test('이달의 출석왕: 기록 탭에 달별 순위(얼굴·이름·횟수, 내 줄 강조), 내 정보에 내 출석·순위 (2026-11-27 김형준)', () => {
  const vr = appSrc.match(/function viewRecords\(\) \{[\s\S]*?\n  \}\n/)[0], vm = appSrc.match(/function viewMy\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/attendCard\(\)/.test(vr), '기록 탭에 출석왕 카드');
  const ac = appSrc.match(/function attendCard\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/L\.attendRank\(/.test(ac) && /data-act="rec-month"/.test(ac) && /loadMyMonth\(/.test(ac) && /ui\.me/.test(ac), '달별 순위·달 넘기기·내 줄');
  assert.ok(/L\.attendRank\(/.test(vm), '내 정보에 내 출석 순위');
  assert.ok(/case 'rec-month':/.test(appSrc));
});
test('홈 오른쪽 위 내 프로필(얼굴·이름)을 누르면 내 정보로 (2026-11-27 김형준 16:27)', () => {
  const cb = appSrc.match(/function clubBar\([^)]*\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/<button class="cb-me" data-act="tab" data-v="my"/.test(cb), '내 프로필 = 내 정보 버튼');
});
test('회원 관리 성별: 고치기 창에 남/여, 목록에 남·여 표시 (2026-11-27 김형준)', () => {
  const vm = appSrc.match(/function viewMembers\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/data-act="mb-sex"/.test(vm) && /role="radiogroup" aria-label="성별"/.test(vm), '고치기 창 성별');
  assert.ok(/p\.gender === 'F' \? '여' : p\.gender === 'M' \? '남'/.test(vm), '목록에 성별');
  assert.ok(/case 'mb-sex':/.test(appSrc) && /ed\.gender = /.test(appSrc), '저장할 때 성별');
});
test('로그인 이름 고르기: 조 안에서 남자·여자 탭 (2026-11-27 김형준 17:51)', () => {
  const v = appSrc.match(/function viewLogin\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/data-act="lg-sex"/.test(v) && /role="tablist" aria-label="성별"/.test(v), '남자·여자 탭');
  assert.ok(/m\.gender === sex|\(m\.gender \|\| 'X'\) === sex/.test(v), '탭에 맞는 이름만');
  assert.ok(/case 'lg-sex':/.test(appSrc) && /case 'lg-group': [^\n]*ui\.lg\.sex = /.test(appSrc), '탭 바꾸기, 조 고르면 처음 탭');
  assert.ok(!/그 밖/.test(v) && /\[\['M', '남자'\], \['F', '여자'\]\]/.test(v), "'그 밖' 탭 없음, 성별 없는 회원은 로그인 목록에 안 보임 (17:56)");
});
test('service worker: index.html network-first, supabase는 캐시 안 함', () => {
  const sw = fs.readFileSync(path.join(__dirname, 'dist', 'sw.js'), 'utf8');
  const cached = [];
  const ctx = {
    self: { location: { origin: 'https://me.github.io' }, addEventListener: (t, f) => { ctx['on' + t] = f; }, skipWaiting() { }, clients: { claim() { } } },
    caches: { open: () => Promise.resolve({ put: (r) => { cached.push(String(r.url || r)); }, addAll: () => Promise.resolve() }), match: () => Promise.resolve(undefined), keys: () => Promise.resolve([]) },
    fetch: (r) => Promise.resolve({ ok: true, clone() { return this; } }),
  };
  new Function('self', 'caches', 'fetch', sw)(ctx.self, ctx.caches, ctx.fetch);
  let responded = null;
  const ev = url => ({ request: { url, method: 'GET', mode: url.endsWith('/') ? 'navigate' : 'cors' }, respondWith: p => { responded = p; } });
  ctx.onfetch(ev('https://abc.supabase.co/rest/v1/app_state'));
  assert.strictEqual(responded, null, 'supabase 요청을 가로챔');
  ctx.onfetch(ev('https://me.github.io/rest/v1/app_state'));
  assert.strictEqual(responded, null, '같은 출처의 /rest/v1/ 요청을 가로챔');
  ctx.onfetch(ev('https://me.github.io/badminton/'));
  assert.ok(responded, 'index.html을 처리 안 함');
  return responded.then(() => assert.ok(cached.some(u => u.includes('github.io')), 'network 응답을 캐시에 안 넣음'));
});

// ---- 뚱뚱배 대회 (2026-12-01) ----
// schema.sql 함수 인자 이름을 읽어 remote.js가 보내는 키와 같은지 확인 (이름이 어긋나면 Supabase가 함수를 못 찾음)
function sqlParams(sql, fn) {
  const m = new RegExp('create or replace function public\\.' + fn + '\\(([^)]*)\\)').exec(sql);
  if (!m) throw new Error(fn + ' 함수 없음');
  return m[1].split(',').map(x => x.trim().split(/\s+/)[0]).filter(Boolean);
}
test('api 뚱뚱배: 대회·진행 읽기, 저장·상태·경기 진행 RPC 인자가 schema.sql과 같음, 오류 코드', async () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  const ok = () => ({ data: 1, error: null });
  const c = tableClient({ tournaments: [{ id: 't1' }], t_live: [{ match_id: 'm1' }] }, { admin_tournament_save: ok, admin_tournament_status: ok, t_action: ok });
  const a = need().api(c);
  assert.deepStrictEqual(await a.tournaments(), [{ id: 't1' }]);
  assert.deepStrictEqual(await a.tLive('t1'), [{ match_id: 'm1' }]);
  assert.ok(c.calls[1].includes('tournament_id=t1'), '그 대회 진행 상태만');
  const t = { id: 't1', name: '송년', date: '2026-12-18', venue: '풍덕초', courts: [1, 2, 3], setup: { groups: [] } };
  await a.tSave('tok', t, 0);
  await a.tStatus('tok', 't1', 'published');
  await a.tAction('tok', 't1', 'm1', 'point', { side: 'a', delta: -1, version: 4 });
  await a.tAction('tok', 't1', 'm1', 'start', { court: 2 });
  const rpcs = c.calls.filter(x => x[0] === 'rpc');
  assert.deepStrictEqual(rpcs[0][2], { token: 'tok', p_id: 't1', p_name: '송년', p_date: '2026-12-18', p_venue: '풍덕초', p_courts: [1, 2, 3], p_setup: { groups: [] }, p_expected_rev: 0 });
  assert.deepStrictEqual(rpcs[2][2], { token: 'tok', p_tid: 't1', p_match: 'm1', p_action: 'point', p_court: null, p_side: 'a', p_delta: -1, p_a: null, p_b: null, p_version: 4 });
  assert.strictEqual(rpcs[3][2].p_court, 2);
  rpcs.forEach(([, name, args]) => assert.deepStrictEqual(Object.keys(args), sqlParams(sql, name), name + ' 인자 이름·순서가 schema.sql과 다름'));
  for (const m of ['conflict', 'bad_setup', 'match_in_play', 'not_open', 'already_started', 'court_busy', 'player_busy', 'not_entrant', 'claimed', 'not_referee', 'stale', 'not_playing', 'not_done', 'bad_score'])
    assert.strictEqual(need().errorCode({ message: m }).code, m, m + ' 코드');
  const subs = [];
  const rt = { channel(n) { const ch = { on(ev, f, cb) { subs.push(f); return ch; }, subscribe(cb) { cb('SUBSCRIBED'); return ch; } }; return ch; }, removeChannel() { } };
  const w = need().api(Object.assign(c, rt)).watchTourney('t1', () => { });
  assert.ok(w.live());
  assert.deepStrictEqual(subs.map(f => f.table + ':' + f.filter), ['t_live:tournament_id=eq.t1', 'tournaments:id=eq.t1']);
});
test('schema.sql 뚱뚱배: 표 3개 RLS, 익명은 읽기만(초안 숨김)·기록은 못 읽음, RPC 실행 권한, Realtime', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'supabase', 'schema.sql'), 'utf8');
  for (const t of ['tournaments', 't_live', 't_score_log']) assert.ok(new RegExp('alter table public\\.' + t + ' enable row level security').test(sql), t + ' RLS');
  assert.ok(/grant select on public\.tournaments, public\.t_live to anon, authenticated;/.test(sql));
  assert.ok(!/grant[^;]*t_score_log[^;]*to anon/.test(sql), '기록은 익명 X');
  assert.ok(/grant execute on function public\.admin_tournament_save\([^)]*\), public\.admin_tournament_status\([^)]*\),\s*public\.t_action\([^)]*\) to anon, authenticated;/.test(sql), 'RPC 실행 권한');
  for (const t of ['t_live', 'tournaments']) assert.ok(new RegExp("tablename = '" + t + "'[\\s\\S]*?add table public\\." + t).test(sql), t + ' Realtime 등록 없음');
});

test('12/16 연말 테마(돼장 "연말 반짝반짝 + 공지 느낌", 김형준 "직관성은 해치지 않게"): 장식은 누를 수 없고, 움직임 줄이기면 멈춤', () => {
  const css = fs.readFileSync(path.join(__dirname, 'tourney.css'), 'utf8');
  assert.ok(/--ye-sky:/.test(css), '공통 배경 토큰');
  assert.ok(/\.ye-flags \{[^}]*pointer-events: none/.test(css) && /\.ye-sparks \{[^}]*pointer-events: none/.test(css), '장식은 누르는 데 방해 안 함');
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^@]*\.ye-sparks i \{ animation: none/.test(css), '움직임 줄이기면 반짝임 멈춤');
  // 16:37 김형준 "우승 예측 위 커튼(삼각 깃발)은 안 예뻐" → 16:38 "전구로": 늘어진 줄 + 따뜻한 전구(SVG 한 칸 반복), 삼각 깃발 없음
  const fl = css.match(/\.ye-flags \{[^}]*\}/)[0];
  assert.ok(/data:image\/svg\+xml/.test(fl) && /FFF1C4/.test(decodeURIComponent(fl)) && !/conic-gradient/.test(fl), '전구 줄: ' + fl.slice(0, 120));
  const live = fs.readFileSync(path.join(__dirname, 'tourney_live.css'), 'utf8');
  assert.ok(/\.tlv \{[^}]*background: var\(--ye-sky\)/.test(live), '빔 배경');
  assert.ok(/\.tlv-court, \.tlv-st \{[^}]*background: #fff/.test(live), '코트·순위 칸은 흰 카드 그대로');
});

test('12/16 하단 탭이 4개가 되자(참가 뺌) 5칸 격자에 왼쪽으로 몰림 → 탭 수만큼 같은 폭', () => {
  const css = fs.readFileSync(path.join(__dirname, 'app.css'), 'utf8');
  const r = css.match(/\.bnav \.in \{[^}]*\}/)[0];
  assert.ok(!/repeat\(5, 1fr\)/.test(r) && /grid-auto-flow: column/.test(r) && /grid-auto-columns: minmax\(0, 1fr\)/.test(r), r);
});

test('12/23 자동 새로고침: 돌아올 때만 checkVersion(true), 되면 시도한 버전을 적고 새로고침, 아니면 알림 창', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), cv = app.match(/function checkVersion\(back\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/L\.autoReloadOk\(/.test(cv) && /SS\.set\(KEY\.autoV, j\.v\); location\.reload\(\); return;/.test(cv), cv);
  assert.ok(/reloadState\(\)\.then\(function \(ch\) \{ if \(ch\) render\(\); \}\); checkVersion\(true\);/.test(app));
  assert.ok(/=== 'visible'\) checkVersion\(\); \}, 5 \* 60000\)/.test(app) && /setTimeout\(function \(\) \{ checkVersion\(\); \}, 15000\)/.test(app), '켜 둔 채 확인할 땐 알림만');
  assert.ok(/ui\.verWait = L\.verWait\(o\);\s*if \(!ui\.verWait && !ui\.newVer\) \{ ui\.newVer = true; render\(\); \}/.test(cv), '하는 중이면 다시 그리지 않고 미룸(적던 글자가 지워짐)');
  assert.ok(/if \(ui\.verWait && document\.visibilityState === 'visible'\) checkVersion\(\); \}, 20000\)/.test(app), '미룬 알림은 20초마다 다시 봄');
});

test('12/30 예측왕: 레이스 카드와 발표 카드에 같이 나오고 공동 수상으로 적음', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), k = app.match(/function kingBox\(P\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok((app.match(/kingBox\(P\)/g) || []).length === 3 && /race\.king = race\.r \? L\.predKing\(work, d, pred\.all, known,/.test(app));
  assert.ok(/공동 예측왕/.test(k) && /k\.locked/.test(k), k);
});
test('12/30 경기가 다 끝나도 오늘 예측을 읽기 전엔 수상자를 발표하지 않음, 앱으로 돌아오면 바로 다시 읽음', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.ok(/if \(r\.done && !race\.known\) return '<section class="cr-card done"[^;]*결과를 모으는 중/.test(app) && !/race\.known \|\| r\.done/.test(app));
  assert.ok(/visitMark\(\); raceTick\(\);/.test(app));
});
test('12/30 다승왕 동률은 추첨이 아니라 공동 다승왕: 순위표·내 기록·레이스 카드에 추첨이라는 말이 없음', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(!/추첨/.test(app), (app.match(/.{0,30}추첨.{0,20}/) || [''])[0]);
  assert.ok(/최종 동률이면 공동 다승왕이에요/.test(app) && /g\.shared \? '공동 다승왕'/.test(app) && /1승만 더 하면/.test(app));
});
test('12/30 라뚱 어워드: 마지막 날 결과가 다 저장되고 오늘 예측까지 읽은 뒤에만 저절로 열림, 결산 창을 같이 씀', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), f = app.match(/function awardsOpen\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/raceKnown\(d\)/.test(f) && /t > d \|\| w\.matches\.every\(function \(m\) \{ return m\.win; \}\)/.test(f) && /catch/.test(f), f);
  assert.ok(/if \(awardsOpen\(\)\) out \+= WrapView\.awardHome\(/.test(app) && /awards: awardsOpen\(\)/.test(app));
  assert.ok(/case 'aw-open': wr\.award = true;/.test(app) && /case 'wr-open': wr\.award = false;/.test(app) && /if \(wr\.award\) \{ wr\.cards = Wrap\.awards\(/.test(app));
  assert.ok(/마지막 결과가 저장되면 여기에 라뚱 어워드가 열려요/.test(app));
});
test('12/30 레이스 카드 오른쪽 위 다승왕 바로가기 → 이번 주 탭', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.ok(/<div class="cr-top"><p class="cr-sub">오늘 시즌 마지막 날<\/p><button class="cr-go" data-act="tab" data-v="week">다승왕 바로가기/.test(app));
});
test('12/30 앱이 부르는 L.함수가 모두 logic.js에서 나옴(하나라도 없으면 앱 전체가 안 뜸)', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), L = require('./logic.js');
  const miss = [...new Set([...app.matchAll(/(?<![\w.$])L\.([A-Za-z_]\w*)/g)].map(x => x[1]))].filter(k => L[k] === undefined);
  assert.deepStrictEqual(miss, []);
  assert.ok(/try \{ return raceData0\(\); \} catch \(e\) \{/.test(app), '레이스 계산이 깨져도 앱은 뜸');
});
test('12/30 다승왕 경쟁: 홈·이번 주 카드, 경기 카드·진행 화면 표시, 마감 뒤 예측을 읽기 전엔 확정이라고 안 씀', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), rc = app.match(/function raceCard\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/L\.crownRace\(work, d, pred\.all, known, \{ past: d < todayKST\(\) \}\)/.test(app) && /if \(!pred\.allOk\) return null;/.test(app), '보너스를 못 읽었으면 안 보임');
  assert.ok((app.match(/raceCard\(\)/g) || []).length === 3 && /if \(w\.date === lastDay\(\)\) out \+= raceMini\(\);/.test(app) && /function raceMini\(\) \{[^\n]*\n\s*var r = raceData\(\); if \(!r\) return ''; if \(r\.done\) return raceCard\(\);/.test(app), '홈 카드, 다승왕 탭은 짧게(끝나면 발표 카드)');
  assert.ok(/known \? '확정' : '사실상 확정'/.test(rc) && /돼블스플랜은 빼고 계산했어요/.test(rc) && /isClosed\(race\.date\) \? '돼블스플랜 결과를 읽는 중/.test(rc), rc);
  assert.ok(/gap = g\.rows\[g\.seats\] \? g\.rows\[g\.seats - 1\]\.total - g\.rows\[g\.seats\]\.total : 0/.test(rc), '차이는 마지막 자리와 그다음 사람 사이');
  assert.ok((app.match(/crownTag\(m, P\)/g) || []).length >= 5, '경기 카드 + 진행 화면(코트·바로 가능·못 함) + 회원 코트');
  assert.ok(/w\.matches\.some\(function \(x\) \{ return x\.id === m\.id && x\.a\.join\(\) === m\.a\.join\(\); \}\)/.test(app), '진행 화면은 경기를 복사해 쓰므로 id로 찾음');
  assert.ok(/raceKnown\(/.test(app) && /raceTick\(\);/.test(app), '홈만 켜 둔 사람도 마감 뒤 예측을 다시 읽음');
});
test('12/23 접속 기록: 로그인한 회원만 보내고 실패해도 조용함, 카드는 나(p006)만, 서버 화면 목록 = 앱 목록', () => {
  const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), app = rd('app.js'), sql = rd('supabase/migrations_2026-12-23_visits.sql');
  const vm = app.match(/function visitMark\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/if \(!member\.ok \|\| !member\.token/.test(vm) && /visitDue\(/.test(vm) && /, function \(\) \{/.test(vm), vm);
  assert.ok(/if \(ui\.me !== 'p006' \|\| !member\.ok\) return '';/.test(app.match(/function visitCard\(\) \{[\s\S]*?\n  \}\n/)[0]));
  assert.ok(!/visitNote|90일 동안 저장/.test(app), '안내 문구는 앱에 안 넣음(12/23 12:04 김형준이 단톡에 직접 알림)');
  assert.ok(rd('supabase/schema.sql').indexOf(sql.trim()) >= 0, 'schema.sql에도 같은 내용');
  const list = sql.match(/not in \(([^)]*)\)/)[1].match(/'([a-z_]+)'/g).map(x => x.replace(/'/g, '')).sort();
  assert.deepStrictEqual(list, Object.keys(require('./logic.js').VISIT_NAMES).sort());
});

test('12/23 내 정보 달력·기록 출석왕: 둘 다 monthRows(결산 기록 우선)로 읽고 기준을 적음', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  assert.strictEqual((app.match(/rows = Wrap\.monthRows\(wr\.data, ym, my\.rows\[ym\]\)/g) || []).length, 2);
  assert.strictEqual((app.match(/bandNote\(ym\)/g) || []).length, 3, '함수 + 두 화면');
});

test('12/22 홈: 대회 중엔 뚱뚱배 상자가 맨 위, 지나면 리뷰 카드가 다승왕 카드 아래. 하단 메뉴는 리뷰를 볼 때 홈에 불', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), h = app.match(/function viewHome\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/var past = hc && !TApp\.navOn\(t\);/.test(h) && /if \(!past\) out \+= hc;/.test(h));
  assert.ok(h.indexOf('if (past) out += hc;') > h.indexOf('돼지지옥 다승왕전</span>') && h.indexOf('if (past) out += hc;') < h.indexOf("var evs = "));
  const nav = app.match(/function bottomNav\(\) \{[\s\S]*?\n  \}\n/)[0];
  assert.ok(/ui\.tab === 'ddb' && !TApp\.navOn\(todayKST\(\)\) \? 'home'/.test(nav), nav.slice(0, 300));
});

Promise.all(pending).then(() => console.log(`\n${passed} passed`));
