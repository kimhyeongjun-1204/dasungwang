// Supabase 저장소: 읽기는 app_state SELECT, 쓰기·관리자 인증은 RPC(SECURITY DEFINER)만
var Remote = (function () {
  'use strict';
  var TOKEN_KEY = 'ddw-admin-token', TOKEN_DAYS = 30, OP_DAYS = 365;   // 진행 도우미는 계속 유지 (PIN 바꾸거나 끄면 서버에서 끊김)
  var CODES = ['unauthorized', 'locked', 'stale_rev', 'no_pin', 'bad_pin', 'bad_new_pin', 'too_large', 'bad_state', 'ai_limit', 'ai_failed', 'ai_refused', 'bad_request',
    // 돼블스플랜 제출 검사 (schema.sql pred_check / submit_prediction)
    'closed', 'bad_mode', 'bad_player', 'no_week', 'bad_count', 'bad_side', 'dup_match', 'bad_match', 'bad_quota',
    // 경기 진행 자리 비움 (schema.sql set_availability)
    'not_today', 'not_attending', 'admin_locked', 'bad_status', 'bad_minutes',
    // 진행 PIN·코트 동작 (schema.sql operator_login / set_operator_pin / change_pin / live_action)
    // 회원 로그인 (schema.sql member_*)
    'pin_exists', 'wrong_pin',
    // 운동 신청 (schema.sql signup_*)
    'closed_day', 'already', 'not_signed', 'not_yours', 'bad_name', 'bad_gender', 'too_many_guests', 'bad_cap', 'bad_day',
    'is_admin', 'no_op_pin', 'same_as_admin', 'same_as_operator', 'no_week', 'no_match', 'bad_court', 'court_busy', 'player_busy', 'already_done', 'not_on_court', 'bad_action',
    // 뚱뚱배 대회 (schema.sql admin_tournament_save / admin_tournament_status / t_action)
    'bad_input', 'conflict', 'bad_setup', 'match_in_play', 'no_tournament', 'not_open', 'already_started', 'not_entrant', 'claimed', 'not_referee', 'stale', 'bad_delta', 'not_playing', 'not_done', 'bad_score'];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  // 서버로 보내는 state: PIN 해시와 서버가 관리하는 rev/savedAt은 뺀다
  function publicState(state) {
    var s = clone(state);
    delete s.rev; delete s.savedAt;
    if (s.settings) delete s.settings.pin;
    return s;
  }
  function fromRow(row) {
    var s = publicState(row.state);
    s.rev = row.rev; s.savedAt = row.saved_at;
    return s;
  }
  function errorCode(err) {
    var msg = String(err && err.message || '');
    if (CODES.indexOf(msg) >= 0) return { code: msg };
    if (/fetch|network|load failed|send a request/i.test(msg)) return { code: 'network' };
    return { code: 'error', message: msg };
  }

  // 관리 토큰: 이 기기 localStorage에. 돼장(admin)은 30일, 진행 도우미(operator)는 until(OP_DAYS)까지
  // (store는 get/set/del, 각 호출 예외는 여기서 막음)
  function saveToken(ls, token, now, role, until) {
    try { ls.set(TOKEN_KEY, JSON.stringify({ token: token, until: until || now + TOKEN_DAYS * 864e5, role: role || 'admin' })); } catch (e) { }
  }
  function loadSession(ls, now) {
    try {
      var r = JSON.parse(ls.get(TOKEN_KEY) || 'null');
      return r && r.token && r.until > now ? { token: r.token, role: r.role === 'operator' ? 'operator' : 'admin' } : null;
    } catch (e) { return null; }
  }
  function loadToken(ls, now) {
    try {
      var r = JSON.parse(ls.get(TOKEN_KEY) || 'null');
      return r && r.token && r.until > now ? r.token : null;
    } catch (e) { return null; }
  }
  function clearToken(ls) { try { ls.del(TOKEN_KEY); } catch (e) { } }

  // client: supabase-js 클라이언트 (테스트에서는 흉내 객체)
  // opts.realtime === false: Realtime 구독 안 함 (로컬 가짜 서버)
  function api(client, opts) {
    opts = opts || {};
    function call(p) {
      return Promise.resolve(p).then(function (r) {
        if (r.error) { var e = errorCode(r.error); throw e; }
        return r.data;
      }, function (err) { throw errorCode(err); });
    }
    function rpc(name, args) { return call(client.rpc(name, args)); }
    return {
      load: function () { return call(client.from('app_state').select('state,rev,saved_at').eq('id', 1).single()).then(fromRow); },
      login: function (pin) { return rpc('admin_login', { pin: pin }).then(function (t) { return t || null; }); },
      operatorLogin: function (pin) { return rpc('operator_login', { pin: pin }).then(function (t) { return t || null; }); },
      liveCheck: function (token) { return rpc('live_check', { token: token }).then(function (r) { return r === 'admin' || r === 'operator' ? r : null; }); },
      setOperatorPin: function (token, pin) { return rpc('set_operator_pin', { token: token, new_pin: pin }); },
      // 경기 진행: start(court) / finish(side) / cancel — 서버가 그 경기 하나만 바꾸고 새 rev
      liveAction: function (token, d, matchId, action, court, side) { return rpc('live_action', { token: token, p_week: d, p_match: matchId, p_action: action, p_court: court, p_side: side }); },
      check: function (token) { return rpc('admin_check', { token: token }).then(function (ok) { return ok === true; }); },
      logout: function (token) { return rpc('admin_logout', { token: token }); },
      save: function (token, state, expectedRev) { return rpc('save_state', { token: token, new_state: publicState(state), expected_rev: expectedRev }); },
      changePin: function (token, oldPin, newPin) { return rpc('change_pin', { token: token, old_pin: oldPin, new_pin: newPin }); },
      // 돼장 요청을 Edge Function 'rematch'(Claude)로 보내 편성 수정 계획을 받음. 함수는 항상 {ok, code|plan, explanation}
      rematch: function (token, payload) {
        var body = Object.assign({}, payload, { token: token });
        return call(client.functions.invoke('rematch', { body: body })).then(function (d) {
          if (!d || !d.ok) throw { code: (d && d.code) || 'ai_failed' };
          return { plan: d.plan || {}, explanation: d.explanation || '', usage: d.usage || null };
        });
      },

      // ---- 회원 로그인 (조 → 이름 → 비밀번호) ----
      memberHasPin: function (pid) { return rpc('member_has_pin', { pid: pid }).then(function (r) { return r === true; }); },
      memberSetPin: function (pid, pin) { return rpc('member_set_pin', { pid: pid, pin: pin }); },
      // {token} / {error:'wrong', left} / {error:'locked', until}
      memberLogin: function (pid, pin) { return rpc('member_login', { pid: pid, pin: pin }); },
      visitLog: function (token, screen) { return rpc('visit_log', { token: token, p_screen: screen }); },   // 12/23 접속 기록
      visitReport: function (token, d) { return rpc('visit_report', { token: token, d: d }); },
      memberCheck: function (token) { return rpc('member_check', { token: token }).then(function (r) { return r || null; }); },
      memberChangePin: function (token, oldPin, newPin) { return rpc('member_change_pin', { token: token, old_pin: oldPin, new_pin: newPin }); },
      memberLogout: function (token) { return rpc('member_logout', { token: token }); },
      adminMemberPins: function (token) { return rpc('admin_member_pins', { token: token }).then(function (r) { return r || []; }); },
      adminResetMemberPin: function (token, pid) { return rpc('admin_reset_member_pin', { token: token, pid: pid }).then(function (r) { return r === true; }); },

      // ---- 운동 참가 신청·대기·정원 ----
      signupsList: function (from, to) { return rpc('signups_list', { d_from: from, d_to: to }).then(function (r) { return r || []; }); },
      signupApply: function (token, d) { return rpc('signup_apply', { token: token, d: d }); },
      signupCancel: function (token, d) { return rpc('signup_cancel', { token: token, d: d }); },
      signupGuest: function (token, d, name, gender) { return rpc('signup_guest', { token: token, d: d, p_name: name, p_gender: gender }); },
      signupGuestCancel: function (token, sid) { return rpc('signup_guest_cancel', { token: token, sid: sid }); },
      adminSetDay: function (token, d, cap, memo, closed) { return rpc('admin_set_day', { token: token, d: d, p_cap: cap, p_memo: memo, p_closed: closed }); },
      workoutDefaults: function () { return rpc('workout_defaults', {}).then(function (r) { return r || []; }); },
      adminSetDefaultCap: function (token, dow, cap) { return rpc('admin_set_default_cap', { token: token, p_dow: dow, p_cap: cap }); },
      adminSignupAdd: function (token, d, pid) { return rpc('admin_signup_add', { token: token, d: d, pid: pid }); },
      adminSignupRemove: function (token, d, sid) { return rpc('admin_signup_remove', { token: token, d: d, sid: sid }); },
      // 회원 역할(2026-11-27): 돼장·진행 도우미는 PIN 대신 회원 로그인으로 관리 열쇠를 받음. 역할 없으면 null
      memberRoleSession: function (token) { return rpc('member_role_session', { token: token }).then(function (r) { return r && r.token ? r : null; }); },
      adminOperators: function (token) { return rpc('admin_operators', { token: token }).then(function (r) { return r || []; }); },
      adminSetOperator: function (token, pid, on) { return rpc('admin_set_operator', { token: token, pid: pid, p_on: on }).then(function (r) { return r || []; }); },
      // 자리 나서 자동으로 들어간 사람에게 알림 (Edge Function notify kind=signup, 대상은 DB가 한 번만 꺼내 줌)
      notifySignup: function () { return call(client.functions.invoke('notify', { body: { kind: 'signup' } })); },

      // ---- 돼블스플랜 ----
      // 이름 없는 집계·피드·마감 비율은 누구나, 누가 골랐는지(predictions)는 DB가 마감된 주만 돌려줌
      predCounts: function (d) { return call(client.from('prediction_counts').select('match_id,side,mode,n').eq('week_date', d)); },
      predEvents: function (d) { return call(client.from('prediction_events').select('id,match_id,side,mode,delta,at').eq('week_date', d).order('id', { ascending: false }).limit(300)); },
      predClose: function (d) { return call(client.from('prediction_close').select('match_id,side,n,total').eq('week_date', d)); },
      predictions: function () { return call(client.from('predictions').select('week_date,player_id,mode,picks,updated_at')); },
      submitPrediction: function (d, pid, mode, picks) { return rpc('submit_prediction', { week_date: d, player_id: pid, mode: mode, picks: picks }); },
      closeSnapshot: function (d) { return rpc('close_snapshot', { week_date: d }); },
      adminListPredictions: function (token, d) { return rpc('admin_list_predictions', { token: token, week_date: d }); },
      adminUpsertPrediction: function (token, d, pid, mode, picks) { return rpc('admin_upsert_prediction', { token: token, week_date: d, player_id: pid, mode: mode, picks: picks }); },
      adminDeletePrediction: function (token, d, pid) { return rpc('admin_delete_prediction', { token: token, week_date: d, player_id: pid }); },
      // ---- 뚱뚱배 대회 (schema.sql tournaments / t_live / admin_tournament_save / admin_tournament_status / t_action) ----
      // 초안은 DB가 숨김. 진행 상태(t_live)는 공개된 대회만
      // 12/22 라뚱 연말 결산 (schema.sql year_wrap, 읽기만). 없으면 null
      yearWrap: function (year) { return call(client.from('year_wrap').select('data').eq('year', year)).then(function (rows) { return rows && rows[0] ? rows[0].data : null; }); },
      tournaments: function () { return call(client.from('tournaments').select('id,name,date,venue,courts,status,setup,rev,updated_at').order('date', { ascending: false })); },
      tLive: function (tid) { return call(client.from('t_live').select('match_id,status,court,played_court,score_a,score_b,referee,version,started_at,finished_at,updated_at').eq('tournament_id', tid)); },
      // 돼장만. 새 대회는 expectedRev 0 → 1, 그다음부터 rev+1 (옛 rev면 conflict, 진행 중·끝난 경기를 빼거나 팀을 바꾸면 match_in_play)
      tSave: function (token, t, expectedRev) { return rpc('admin_tournament_save', { token: token, p_id: t.id, p_name: t.name, p_date: t.date, p_venue: t.venue || null, p_courts: t.courts, p_setup: t.setup, p_expected_rev: expectedRev }); },
      tStatus: function (token, tid, status) { return rpc('admin_tournament_status', { token: token, p_id: tid, p_status: status }); },
      // 경기 진행 한 함수: start(court)·cancel·edit(a,b)는 돼장·도우미 / claim·point(side, delta, version)·finish는 심판(참가 회원) 또는 돼장·도우미
      // 토큰은 관리 열쇠 또는 회원 로그인 토큰. 결과는 그 경기 진행 줄(cancel은 null)
      tAction: function (token, tid, matchId, action, o) {
        o = o || {};
        return rpc('t_action', { token: token, p_tid: tid, p_match: matchId, p_action: action, p_court: o.court == null ? null : o.court, p_side: o.side || null,
          p_delta: o.delta == null ? null : o.delta, p_a: o.a == null ? null : o.a, p_b: o.b == null ? null : o.b, p_version: o.version == null ? null : o.version });
      },
      // 심판 태블릿(12/2): PIN 4자리 → 태블릿 열쇠(하루, 틀리면 null, 5번 틀리면 1분 잠김 locked). 열쇠로는 start·point·finish만
      tabletLogin: function (pin) { return rpc('tablet_login', { p_pin: pin }); },
      tabletOpen: function () { return rpc('tablet_open', {}); },   // 12/18 대회 당일엔 PIN 없이
      // 우승 예측(12/16, migrations_2026-12-16_tourney_pred.sql): 회원 열쇠로 내기·내 것 보기, 공개판은 누구나(마감 전엔 수만)
      tPredSubmit: function (token, tid, picks) { return rpc('t_pred_submit', { token: token, p_tid: tid, p_picks: picks }); },
      tStaffEdit: function (token, tid, match, a, b) { return rpc('t_staff_edit', { token: token, p_tid: tid, p_match: match, p_a: a, p_b: b }); },   // 12/18 20:54 목표 점수 아래로 고치기
      tStaffResult: function (token, tid, match, a, b, court) { return rpc('t_staff_result', { token: token, p_tid: tid, p_match: match, p_a: a, p_b: b, p_court: court == null ? null : court }); },   // 12/18 수기 점수판 결과 바로 넣기
      tStaffPo: function (token, tid, matches, rev) { return rpc('t_staff_po', { token: token, p_tid: tid, p_matches: matches, p_expected_rev: rev }); },   // 12/18 도우미도 플레이오프 다음 경기 붙이기
      tStaffQueue: function (token, tid, court, ids, move, rev) { return rpc('t_staff_queue', { token: token, p_tid: tid, p_court: court, p_ids: ids, p_move: move, p_expected_rev: rev }); },   // 12/17 도우미 순서·코트 옮기기
      tPredMine: function (token, tid) { return rpc('t_pred_mine', { token: token, p_tid: tid }); },
      tPredBoard: function (tid) { return rpc('t_pred_board', { p_tid: tid }); },
      adminTPredDelete: function (token, tid, pid) { return rpc('admin_t_pred_delete', { token: token, p_tid: tid, p_pid: pid }); },
      // 돼장만: 태블릿 PIN 바꾸기(숫자 4자리, 아니면 bad_pin) — 바꾸면 모든 태블릿이 다시 PIN을 넣어야 함
      adminSetTabletPin: function (token, pin) { return rpc('admin_set_tablet_pin', { token: token, new_pin: pin }); },
      // 그 대회 진행 상태·대회 줄이 바뀌면 onChange(table). live(): 구독 중인지(아니면 앱이 주기적으로 다시 읽음)
      watchTourney: function (tid, onChange) {
        var live = false, ch = null;
        if (opts.realtime !== false && client.channel) {
          ch = client.channel('tourney-' + tid)
            .on('postgres_changes', { event: '*', schema: 'public', table: 't_live', filter: 'tournament_id=eq.' + tid }, function () { onChange('t_live'); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter: 'id=eq.' + tid }, function () { onChange('tournaments'); });
          ch.subscribe(function (status) { live = status === 'SUBSCRIBED'; });
        }
        return {
          live: function () { return live; },
          stop: function () { live = false; if (ch && client.removeChannel) { try { client.removeChannel(ch); } catch (e) { } } ch = null; },
        };
      },
      // ---- 경기 진행 ----
      // 웹 푸시: 이 기기를 내 이름으로 구독 / 해제 (기기 주소는 DB에서 아무도 못 읽음)
      pushSubscribe: function (pid, sub) { var k = (sub && sub.keys) || {}; return rpc('push_subscribe', { p_player: pid, p_endpoint: sub && sub.endpoint, p_p256dh: k.p256dh, p_auth: k.auth }); },
      pushUnsubscribe: function (endpoint) { return rpc('push_unsubscribe', { p_endpoint: endpoint }); },
      // 코트에 넣은 뒤 Edge Function notify가 그 경기 4명·예측한 사람에게 보냄. 결과 {ok, sent, gone, failed} 또는 {ok:false, code}
      notifyCourt: function (token, d, matchId) { return call(client.functions.invoke('notify', { body: { token: token, week: d, match: matchId } })); },
      availability: function (d) { return call(client.from('availability').select('player_id,status,until,by_admin,updated_at').eq('week_date', d)); },
      setAvailability: function (d, pid, status, minutes) { return rpc('set_availability', { p_week: d, p_player: pid, p_status: status, p_minutes: minutes }); },
      adminSetAvailability: function (token, d, pid, status, minutes) { return rpc('admin_set_availability', { token: token, p_week: d, p_player: pid, p_status: status, p_minutes: minutes }); },
      // 12/22 돼장 저장(app_state)이 바뀌면 onChange() — 경기 날이 아니어도 늘(새로고침 안 해도 반영)
      watchState: function (onChange) {
        var live = false, ch = null;
        if (opts.realtime !== false && client.channel) {
          ch = client.channel('state').on('postgres_changes', { event: '*', schema: 'public', table: 'app_state' }, function () { onChange(); });
          ch.subscribe(function (status) { live = status === 'SUBSCRIBED'; });
        }
        return { live: function () { return live; }, stop: function () { if (ch && client.removeChannel) { try { client.removeChannel(ch); } catch (e) { } } ch = null; live = false; } };
      },
      // 돼장 저장(app_state)과 그 주 자리 비움이 바뀌면 onChange(table). live(): 구독 중인지(아니면 앱이 주기적으로 다시 읽음)
      watchLive: function (d, onChange) {
        var live = false, ch = null;
        if (opts.realtime !== false && client.channel) {
          ch = client.channel('live-' + d)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'app_state' }, function () { onChange('app_state'); })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'availability', filter: 'week_date=eq.' + d }, function () { onChange('availability'); });
          ch.subscribe(function (status) { live = status === 'SUBSCRIBED'; });
        }
        return {
          live: function () { return live; },
          stop: function () { live = false; if (ch && client.removeChannel) { try { client.removeChannel(ch); } catch (e) { } } ch = null; },
        };
      },
      // counts·events가 바뀌면 onChange(). live(): 구독 중인지(아니면 앱이 주기적으로 다시 읽음)
      watchPredictions: function (d, onChange) {
        var live = false, ch = null;
        if (opts.realtime !== false && client.channel) {
          ch = client.channel('daebles-' + d);
          ['prediction_counts', 'prediction_events'].forEach(function (t) {
            ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: 'week_date=eq.' + d }, function () { onChange(); });
          });
          ch.subscribe(function (status) { live = status === 'SUBSCRIBED'; });
        }
        return {
          live: function () { return live; },
          stop: function () { live = false; if (ch && client.removeChannel) { try { client.removeChannel(ch); } catch (e) { } } ch = null; },
        };
      },
    };
  }
  function connect(cfg, lib) {
    if (!cfg || !cfg.url || /YOUR-/.test(cfg.url + cfg.anonKey)) throw { code: 'config' };
    if (!lib || !lib.createClient) throw { code: 'network' };
    return api(lib.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false } }), { realtime: cfg.realtime });
  }

  return {
    TOKEN_KEY: TOKEN_KEY, publicState: publicState, fromRow: fromRow, errorCode: errorCode,
    saveToken: saveToken, loadToken: loadToken, loadSession: loadSession, OP_DAYS: OP_DAYS, clearToken: clearToken, api: api, connect: connect,
  };
})();
if (typeof module !== 'undefined') module.exports = Remote;
