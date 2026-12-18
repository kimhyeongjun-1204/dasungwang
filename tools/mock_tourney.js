// 가짜 Supabase의 뚱뚱배 부분 (개발 전용): schema.sql tournaments / t_live / admin_tournament_save / admin_tournament_status / t_action 흉내
// 점수 규칙은 tourney.js(applyPoint·finalScoreError)를 그대로 써서 서버(SQL)와 같은 결과가 나오게 함
// MOCK_TOURNEY=1 → seed 명단으로 가짜 대회(1~4시드, 공개) 하나. MOCK_TOURNEY=live → 그 대회에 끝난 경기 몇 개 + 코트 1·2 진행 중
const T = require('../tourney.js');

function create(ctx) {
  // ctx: { players(), roleOf(token) → 'admin'|'operator'|null, staffPid(token), memberOf(token), now(), send, fail }
  const S = { tournaments: [], live: [], log: [] };
  // 심판 태블릿(12/2): 가짜 서버 PIN은 MOCK_TABLET_PIN(기본 1234 — 개발용 가짜). 5번 틀리면 1분 잠김, 열쇠는 하루
  const TB = { pin: process.env.MOCK_TABLET_PIN || '1234', fails: 0, lockedUntil: 0, sessions: new Map() };
  const tabletOk = tok => { const x = TB.sessions.get(tok); return !!x && x > ctx.now(); };
  const iso = () => new Date(ctx.now()).toISOString();
  const tour = id => S.tournaments.find(t => t.id === id);
  const liveOf = (tid, mid) => S.live.find(l => l.tournament_id === tid && l.match_id === mid);
  const row = l => Object.assign({}, l);

  function setupOk(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
    if (!['groups', 'entrants', 'teams', 'matches'].every(k => Array.isArray(s[k]))) return false;
    const ids = s.matches.map(m => m && m.id);
    if (ids.some(x => !x) || new Set(ids).size !== ids.length) return false;
    const teams = new Set(s.teams.map(t => t.id));
    return s.matches.every(m => teams.has(m.a) && teams.has(m.b));
  }

  // 우승 예측(12/16) — supabase migrations_2026-12-16_tourney_pred.sql 흉내
  const preds = new Map();   // tid → Map(pid → picks)
  // 12/16: 마감 = 대회 날 17:30 KST(t_pred_deadline). MOCK_PRED_CLOSED=1이면 마감된 것으로
  const predClosed = tid => { const t = tour(tid); return process.env.MOCK_PRED_CLOSED === '1' || !t || Date.now() >= Date.parse(t.date + 'T17:30:00+09:00'); };
  const rpc = {
    t_pred_submit: (a, res) => {
      const pid = ctx.memberOf(a.token); if (!pid) return ctx.fail(res, 'unauthorized');
      if (!ctx.players().some(p => p.id === pid && p.active !== false)) return ctx.fail(res, 'bad_player');
      const t = tour(a.p_tid); if (!t || !['published', 'live'].includes(t.status)) return ctx.fail(res, 'not_open');
      if (predClosed(t.id)) return ctx.fail(res, 'closed');
      const gs = T.predGroups(t.setup), pk = a.p_picks;
      if (!pk || typeof pk !== 'object' || Array.isArray(pk) || !gs.length || Object.keys(pk).sort().join() !== gs.join() ||
        gs.some(g => !t.setup.teams.some(x => x.id === pk[g] && x.group === g))) return ctx.fail(res, 'bad_picks');
      if (!preds.has(t.id)) preds.set(t.id, new Map());
      const key = o => gs.map(g => o[g]).join('|');   // 12/16 같은 조합은 먼저 낸 사람만
      if ([...preds.get(t.id)].some(([q, o]) => q !== pid && key(o) === key(pk))) return ctx.fail(res, 'taken');
      preds.get(t.id).set(pid, pk); ctx.send(res, 200, JSON.stringify(iso()));
    },
    // 12/17 도우미 순서 바꾸기 · 다른 코트로 — supabase migrations_2026-12-17_staff_queue.sql 흉내
    // 12/18 schema.sql t_staff_po 흉내: 플레이오프 경기만 붙임
    t_staff_po: (a, res) => {
      const role = ctx.roleOf(a.token); if (!role) return ctx.fail(res, 'unauthorized');
      const t = tour(a.p_tid); if (!t || !['published', 'live'].includes(t.status)) return ctx.fail(res, 'not_open');
      if (a.p_expected_rev != null && t.rev !== a.p_expected_rev) return ctx.fail(res, 'conflict');
      const xs = a.p_matches; if (!Array.isArray(xs) || !xs.length || xs.length > 8) return ctx.fail(res, 'bad_matches');
      const PO = ['league_po', 'ladder', 'q6'], ST = ['sf', 'final', 'third', 'l1', 'l2', 'l3', 'l4', 'l5', 'qf1', 'qf2', 'sf1', 'sf2'];
      for (const x of xs) {
        const g = t.setup.groups.find(y => y.id === x.group), inG = id => t.setup.teams.some(tm => tm.id === id && tm.group === x.group);
        if (!g || !PO.includes(g.format) || !ST.includes(x.stage) || t.setup.matches.some(m => m.id === x.id) || !inG(x.a) || !inG(x.b) || x.a === x.b) return ctx.fail(res, 'bad_matches');
      }
      t.setup.matches = t.setup.matches.concat(xs.map(x => ({ id: x.id, group: x.group, stage: x.stage, no: x.no || 0, a: x.a, b: x.b, start_a: x.start_a, start_b: x.start_b, target: x.target })));
      t.rev += 1; t.updated_at = iso();
      ctx.send(res, 200, JSON.stringify(t.rev));
    },
    // 12/18 schema.sql t_staff_result 흉내: 도우미가 수기 점수판 결과를 바로 '끝'으로
    t_staff_result: (a, res) => {
      const role = ctx.roleOf(a.token); if (role !== 'admin' && role !== 'operator') return ctx.fail(res, 'unauthorized');
      const t = tour(a.p_tid); if (!t || !['published', 'live'].includes(t.status)) return ctx.fail(res, 'not_open');
      const m = t.setup.matches.find(x => x.id === a.p_match); if (!m) return ctx.fail(res, 'no_match');
      if (T.earlyScoreError(m, a.p_a, a.p_b)) return ctx.fail(res, 'bad_score');   // 12/18 20:45 목표 점수 아래도
      if (a.p_court != null && !t.courts.includes(a.p_court)) return ctx.fail(res, 'bad_court');
      let l = liveOf(t.id, m.id); if (l && l.status === 'done') return ctx.fail(res, 'already_done');
      if (!l) { l = { tournament_id: t.id, match_id: m.id, status: 'done', court: null, played_court: a.p_court == null ? null : a.p_court, score_a: a.p_a, score_b: a.p_b, referee: null, version: 1, started_at: iso(), finished_at: iso(), updated_at: iso() }; S.live.push(l); }
      else Object.assign(l, { status: 'done', played_court: l.played_court || l.court || a.p_court, court: null, score_a: a.p_a, score_b: a.p_b, finished_at: iso(), version: l.version + 1, updated_at: iso() });
      S.log.push({ tournament_id: t.id, match_id: m.id, action: 'finish', score_a: a.p_a, score_b: a.p_b, by_player: ctx.memberOf(a.token) || ctx.staffPid(a.token), by_role: role, at: iso() });
      if (t.status === 'published') t.status = 'live';
      ctx.send(res, 200, JSON.stringify(row(l)));
    },
    t_staff_queue: (a, res) => {
      const role = ctx.roleOf(a.token); if (!role) return ctx.fail(res, 'unauthorized');
      const t = tour(a.p_tid); if (!t || !['published', 'live'].includes(t.status)) return ctx.fail(res, 'not_open');
      if (a.p_expected_rev != null && t.rev !== a.p_expected_rev) return ctx.fail(res, 'conflict');
      if (!(t.courts || []).includes(+a.p_court)) return ctx.fail(res, 'bad_court');
      const ids = a.p_ids; if (!Array.isArray(ids) || ids.some(x => !t.setup.matches.some(m => m.id === x))) return ctx.fail(res, 'bad_ids');
      if (a.p_move) {
        if (!ids.includes(a.p_move)) return ctx.fail(res, 'bad_ids');
        if (S.live.some(l => l.tournament_id === t.id && l.match_id === a.p_move && l.status !== 'reserved')) return ctx.fail(res, 'match_in_play');
        t.setup.matches.find(m => m.id === a.p_move).court = +a.p_court;
        Object.keys(t.setup.order || {}).forEach(k => { if (k !== String(a.p_court)) t.setup.order[k] = t.setup.order[k].filter(x => x !== a.p_move); });
      }
      t.setup.order = Object.assign({}, t.setup.order || {}, { [a.p_court]: ids });
      t.rev += 1; t.updated_at = iso();
      ctx.send(res, 200, JSON.stringify(t.rev));
    },
    t_pred_mine: (a, res) => {
      const pid = ctx.memberOf(a.token); if (!pid) return ctx.fail(res, 'unauthorized');
      const m = preds.get(a.p_tid); ctx.send(res, 200, JSON.stringify((m && m.get(pid)) || null));
    },
    t_pred_board: (a, res) => {
      const t = tour(a.p_tid); if (!t || t.status === 'draft') return ctx.send(res, 200, 'null');
      const m = preds.get(t.id) || new Map(), c = predClosed(t.id), counts = {};
      m.forEach(pk => Object.keys(pk).forEach(g => { counts[g] = counts[g] || {}; counts[g][pk[g]] = (counts[g][pk[g]] || 0) + 1; }));
      const list = c ? [...m.keys()].sort().map(p => ({ p, picks: m.get(p) })) : null;
      const taken = c ? null : [...m.values()];
      ctx.send(res, 200, JSON.stringify({ closed: c, n: m.size, counts, taken, list }));
    },
    admin_t_pred_delete: (a, res) => {
      if (ctx.roleOf(a.token) !== 'admin') return ctx.fail(res, 'unauthorized');
      const m = preds.get(a.p_tid); ctx.send(res, 200, JSON.stringify(!!(m && m.delete(a.p_pid))));
    },
    // 12/18 schema.sql tablet_open 흉내: 대회 날(MOCK_TDATE 또는 오늘)에 공개·진행 중 대회가 있으면 PIN 없이 열쇠
    tablet_open: (a, res) => {
      const day = new Date(ctx.now() + 9 * 3600e3).toISOString().slice(0, 10);
      if (!S.tournaments.some(t => ['published', 'live'].includes(t.status) && t.date === day)) return ctx.fail(res, 'not_today');
      const tok = 'tab-' + Math.random().toString(36).slice(2); TB.sessions.set(tok, ctx.now() + 86400e3);
      ctx.send(res, 200, JSON.stringify(tok));
    },
    tablet_login: (a, res) => {
      if (TB.lockedUntil > ctx.now()) return ctx.fail(res, 'locked');
      if (String(a.p_pin || '') !== TB.pin) {
        if (++TB.fails >= 5) { TB.fails = 0; TB.lockedUntil = ctx.now() + 60e3; }
        return ctx.send(res, 200, 'null');
      }
      TB.fails = 0;
      const tok = require('crypto').randomUUID();
      TB.sessions.set(tok, ctx.now() + 864e5);
      ctx.send(res, 200, JSON.stringify(tok));
    },
    admin_set_tablet_pin: (a, res) => {
      if (ctx.roleOf(a.token) !== 'admin') return ctx.fail(res, 'unauthorized');
      if (!/^\d{4}$/.test(String(a.new_pin || ''))) return ctx.fail(res, 'bad_pin');
      TB.pin = a.new_pin; TB.sessions.clear(); ctx.send(res, 200, 'null');
    },
    admin_tournament_save: (a, res) => {
      if (ctx.roleOf(a.token) !== 'admin') return ctx.fail(res, 'unauthorized');
      if (!a.p_id || !/^[A-Za-z0-9_-]{1,40}$/.test(a.p_id) || !a.p_name || !a.p_date) return ctx.fail(res, 'bad_input');
      if (!setupOk(a.p_setup)) return ctx.fail(res, 'bad_setup');
      const cur = tour(a.p_id);
      if (!cur) {
        if (a.p_expected_rev !== 0) return ctx.fail(res, 'conflict');
        S.tournaments.push({ id: a.p_id, name: a.p_name, date: a.p_date, venue: a.p_venue || null, courts: a.p_courts || [1, 2, 3], status: 'draft', setup: a.p_setup, rev: 1, updated_at: iso() });
        return ctx.send(res, 200, '1');
      }
      if (cur.rev !== a.p_expected_rev) return ctx.fail(res, 'conflict');
      const inPlay = S.live.filter(l => l.tournament_id === cur.id && l.status !== 'reserved').some(l => {
        const o = cur.setup.matches.find(m => m.id === l.match_id), n = a.p_setup.matches.find(m => m.id === l.match_id);
        if (!o || !n || o.a !== n.a || o.b !== n.b) return true;
        if (o.target !== n.target || o.start_a !== n.start_a || o.start_b !== n.start_b) return true;
        // 두 팀의 사람(e)도 그대로여야 (schema.sql과 같게)
        const te = (setup, id) => JSON.stringify(((setup.teams || []).find(t => t.id === id) || {}).e);
        return [o.a, o.b].some(id => te(cur.setup, id) !== te(a.p_setup, id));
      });
      if (inPlay) return ctx.fail(res, 'match_in_play');
      S.live = S.live.filter(l => !(l.tournament_id === cur.id && l.status === 'reserved' && !a.p_setup.matches.some(m => m.id === l.match_id)));   // 빠진 경기 예약은 지움
      Object.assign(cur, { name: a.p_name, date: a.p_date, venue: a.p_venue || null, courts: a.p_courts || cur.courts, setup: a.p_setup, rev: cur.rev + 1, updated_at: iso() });
      ctx.send(res, 200, String(cur.rev));
    },
    admin_tournament_status: (a, res) => {
      if (ctx.roleOf(a.token) !== 'admin') return ctx.fail(res, 'unauthorized');
      if (!['draft', 'published', 'live', 'done'].includes(a.p_status)) return ctx.fail(res, 'bad_status');
      const t = tour(a.p_id); if (!t) return ctx.fail(res, 'no_tournament');
      if (a.p_status === 'draft' && S.live.some(l => l.tournament_id === t.id && l.status !== 'reserved')) return ctx.fail(res, 'match_in_play');
      t.status = a.p_status; t.updated_at = iso(); ctx.send(res, 200, JSON.stringify(a.p_status));
    },
    t_action: (a, res) => {
      let role = ctx.roleOf(a.token);
      const mgr = role === 'admin' || role === 'operator';
      const pid = ctx.memberOf(a.token) || (role ? ctx.staffPid(a.token) : null);
      const tab = !role && !pid && tabletOk(a.token);
      if (tab) role = 'tablet';
      if (!mgr && !pid && !tab) return ctx.fail(res, 'unauthorized');
      if (!['start', 'cancel', 'edit', 'claim', 'release', 'point', 'finish', 'reserve', 'unreserve'].includes(a.p_action)) return ctx.fail(res, 'bad_action');
      if (tab && !['start', 'point', 'finish'].includes(a.p_action)) return ctx.fail(res, 'unauthorized');
      const t = tour(a.p_tid); if (!t) return ctx.fail(res, 'no_tournament');
      if (!['published', 'live'].includes(t.status)) return ctx.fail(res, 'not_open');
      const m = t.setup.matches.find(x => x.id === a.p_match); if (!m) return ctx.fail(res, 'no_match');
      const sa0 = m.start_a || 0, sb0 = m.start_b || 0;
      let l = liveOf(t.id, m.id);
      const logIt = (action, x) => S.log.push({ tournament_id: t.id, match_id: m.id, action, score_a: x.score_a, score_b: x.score_b, by_player: pid, by_role: role, at: iso() });
      const ok = () => ctx.send(res, 200, JSON.stringify(row(l)));
      const dropRes = (court, keep) => { S.live = S.live.filter(x => !(x.tournament_id === t.id && x.status === 'reserved' && x.court === court && x.match_id !== keep)); };
      if (a.p_action === 'reserve' || a.p_action === 'unreserve') {
        if (!mgr) return ctx.fail(res, 'unauthorized');
        if (l && l.status !== 'reserved') return ctx.fail(res, 'already_started');
        if (a.p_action === 'unreserve') { if (l) S.live.splice(S.live.indexOf(l), 1); return ctx.send(res, 200, 'null'); }
        if (a.p_court == null || !t.courts.includes(a.p_court)) return ctx.fail(res, 'bad_court');
        dropRes(a.p_court, m.id);
        if (!l) { l = { tournament_id: t.id, match_id: m.id, status: 'reserved', court: a.p_court, played_court: null, score_a: sa0, score_b: sb0, referee: null, version: 1, started_at: iso(), finished_at: null, updated_at: iso() }; S.live.push(l); }
        else Object.assign(l, { court: a.p_court, version: l.version + 1, updated_at: iso() });
        return ok();
      }
      if (a.p_action === 'start') {
        if (!mgr && !tab) return ctx.fail(res, 'unauthorized');
        if (l && l.status !== 'reserved') return ctx.fail(res, 'already_started');
        if (a.p_court == null || !t.courts.includes(a.p_court)) return ctx.fail(res, 'bad_court');
        if (l && l.court !== a.p_court) return ctx.fail(res, 'bad_court');
        const playing = S.live.filter(x => x.tournament_id === t.id && x.status === 'playing');
        if (playing.some(x => x.court === a.p_court)) return ctx.fail(res, 'court_busy');
        const ents = tm => ((t.setup.teams.find(x => x.id === tm) || {}).e || []);
        const mine = new Set([...ents(m.a), ...ents(m.b)]);
        const busy = playing.some(x => { const om = t.setup.matches.find(y => y.id === x.match_id); return om && [...ents(om.a), ...ents(om.b)].some(e => mine.has(e)); });
        if (busy) return ctx.fail(res, 'player_busy');
        if (l) Object.assign(l, { status: 'playing', court: a.p_court, played_court: a.p_court, score_a: sa0, score_b: sb0, version: l.version + 1, started_at: iso(), updated_at: iso() });
        else { l = { tournament_id: t.id, match_id: m.id, status: 'playing', court: a.p_court, played_court: a.p_court, score_a: sa0, score_b: sb0, referee: null, version: 1, started_at: iso(), finished_at: null, updated_at: iso() }; S.live.push(l); }
        dropRes(a.p_court, m.id);
        if (t.status === 'published') t.status = 'live';
        return ok();
      }
      if (a.p_action === 'cancel') {
        if (!mgr) return ctx.fail(res, 'unauthorized');
        if (!l || l.status !== 'playing') return ctx.fail(res, 'not_playing');
        logIt('cancel', l); S.live.splice(S.live.indexOf(l), 1);
        return ctx.send(res, 200, 'null');
      }
      if (a.p_action === 'edit') {
        if (!mgr) return ctx.fail(res, 'unauthorized');
        if (!l || l.status !== 'done') return ctx.fail(res, 'not_done');
        if (T.earlyScoreError(m, a.p_a, a.p_b)) return ctx.fail(res, 'bad_score');   // 12/18 20:45 목표 점수 아래도
        Object.assign(l, { score_a: a.p_a, score_b: a.p_b, version: l.version + 1, updated_at: iso() }); logIt('edit', l);
        return ok();
      }
      if (!l || l.status !== 'playing') return ctx.fail(res, 'not_playing');
      if (a.p_action === 'claim') {
        if (!mgr) {
          if (!t.setup.entrants.some(e => e.player_id === pid)) return ctx.fail(res, 'not_entrant');
          if (l.referee && l.referee !== pid) return ctx.fail(res, 'claimed');
        }
        Object.assign(l, { referee: pid, version: l.version + 1, updated_at: iso() });
        return ok();
      }
      if (!mgr && !tab && (pid == null || (l.referee || '') !== pid)) return ctx.fail(res, 'not_referee');
      if (a.p_action === 'release') { Object.assign(l, { referee: null, version: l.version + 1, updated_at: iso() }); return ok(); }
      if (a.p_action === 'point') {
        if (a.p_side !== 'a' && a.p_side !== 'b') return ctx.fail(res, 'bad_side');
        if (a.p_delta !== 1 && a.p_delta !== -1) return ctx.fail(res, 'bad_delta');
        if (a.p_version !== l.version) return ctx.fail(res, 'stale');
        const n = T.applyPoint(m, l, a.p_side, a.p_delta);
        Object.assign(l, { score_a: n.score_a, score_b: n.score_b, version: l.version + 1, updated_at: iso() });
        return ok();
      }
      // finish
      const tgt = m.target || 21;
      if ((l.score_a === tgt) === (l.score_b === tgt)) return ctx.fail(res, 'bad_score');
      Object.assign(l, { status: 'done', court: null, finished_at: iso(), version: l.version + 1, updated_at: iso() }); logIt('finish', l);
      return ok();
    },
  };

  // REST 읽기 (RLS: 초안 대회와 그 진행 상태는 안 보임). t_score_log는 밖에서 못 읽음
  const tables = {
    tournaments: () => S.tournaments.filter(t => t.status !== 'draft'),
    t_live: () => S.live.filter(l => { const t = tour(l.tournament_id); return t && t.status !== 'draft'; }),
  };

  // 가짜 대회: 활성 회원 앞에서부터 시드마다 10명(5팀), 모두 풀리그 1바퀴(12/18 돼장 방식: 40명, 플레이오프 없음)
  // MOCK_TOURNEY=1218 → 12/7 돼장 대진 모양(캐비어 4팀 2바퀴 25점 3코트 · 소갈비 5팀 계단식 4코트 · 퀸데이 6팀 6강 2코트 · 양닭 5팀 계단식 1코트 · 스페셜 4경기 1코트)
  // 이름은 모두 가짜(게스트 이름). 리그 몇 경기 끝 + 코트 1·2·3 진행 중(1코트 17:16 박빙, 3코트 캐비어 24:24 골든 포인트)
  function seed1218() {
    const FAKE = '가람 나래 다온 라온 마루 바다 사랑 아라 자람 차오 카이 타래 파랑 하늘 한결 그루 노을 두리 마음 별하 새봄 솔빛 아름 여울 은솔 조아 지음 초롱 푸름 해솔 가온 누리 단비 미르 보라 슬기 온새 이든 찬솔 한울 하랑 다솜 라희 미소 빛나 서아 윤슬 하린 도담 소담'.split(' ');
    const G = [['1', '캐비어', 'league2', 25, 3, 4, 0], ['2', '소갈비', 'ladder', 21, 4, 5, 3], ['3', '퀸데이', 'q6', 21, 2, 6, 3], ['4', '양갈비·닭갈비', 'ladder', 21, 1, 5, 3], ['5', '스페셜', 'special', 21, 1, 0, 0]];
    const setup = { groups: [], entrants: [], teams: [], matches: [] };
    let k = 0;
    // MOCK_ME=p001 → 소갈비 2번 팀 한 자리를 그 회원으로(내 팀·다음 경기 화면 확인용). 나머지는 가짜 게스트 이름
    const ent = () => { const id = 'e' + (++k); setup.entrants.push(id === 'e11' && process.env.MOCK_ME ? { id, player_id: process.env.MOCK_ME, guest: null, arrive: null } : { id, player_id: null, guest: FAKE[(k - 1) % FAKE.length], arrive: null }); return id; };
    G.forEach(([id, name, format, target, court, n, h]) => {
      setup.groups.push({ id, name, format, target, poTarget: 21, handicap: h, court });
      for (let i = 0; i < n; i++) setup.teams.push({ id: id + 't' + (i + 1), group: id, e: [ent(), ent()], name: null });
    });
    // 스페셜: 다른 조 사람 + 새 사람(가짜) — 두 팀씩 한 경기
    const extra = ent();
    [['e1', extra], ['e30', 'e31'], ['e3', extra], ['e40', 'e41'], ['e5', extra], ['e10', 'e11'], ['e7', extra], ['e20', 'e21']].forEach((e, i) => setup.teams.push({ id: '5t' + (i + 1), group: '5', e, name: null }));
    setup.matches = T.groupMatches(setup, { slotMinutes: 15 });
    const day = process.env.MOCK_TDATE || new Date(ctx.now() + 9 * 3600e3).toISOString().slice(0, 10);   // MOCK_TDATE=2026-12-18 로 대회 날짜 고정(화면 확인용)
    S.tournaments.push({ id: 'ddb2026', name: '송년 뚱뚱배', date: day, venue: '풍덕초 체육관', courts: [1, 2, 3, 4], status: 'live', setup, rev: 1, updated_at: iso() });
    const t = S.tournaments[0], at = n => new Date(ctx.now() - n * 60e3).toISOString();
    // MOCK_SCENE=pull → 4코트(소갈비) 리그를 다 끝낸 상태: 플레이오프 추가 전이라 4코트가 비어 '다른 코트 경기 당겨오기'가 보임
    [[4, 1, 3], [3, 2, 2], [1, 3, 2], [2, 4, process.env.MOCK_SCENE === 'pull' ? 99 : 3]].forEach(([g, court, nDone]) => {
      const q = T.courtQueue(t.setup, court);
      q.slice(0, nDone).forEach((m, i) => S.live.push({ tournament_id: t.id, match_id: m.id, status: 'done', court: null, played_court: court, score_a: i % 2 ? 17 : m.target, score_b: i % 2 ? m.target : 15, referee: null, version: 30, started_at: at(60 - i * 15), finished_at: at(46 - i * 15), updated_at: at(46 - i * 15) }));
      if (court <= 3 && q[nDone]) { const m = q[nDone]; S.live.push({ tournament_id: t.id, match_id: m.id, status: 'playing', court, played_court: court, score_a: [17, 13, 24][court - 1], score_b: [16, 9, 24][court - 1], referee: null, version: 21, started_at: at(7), finished_at: null, updated_at: at(1) }); }
    });
  }
  // MOCK_TOURNEY=1214 → 12/14 돼장 대진 모양(1시드 5팀 2바퀴 2코트 · 2시드 8팀 1바퀴 3·4코트 혼복→여복 핸디(12/16) · 3시드 6팀 25점 1코트 팀 핸디 +9/-3). 이름 모두 가짜
  function seed1214() {
    const FAKE = '가람 나래 다온 라온 마루 바다 사랑 아라 자람 차오 카이 타래 파랑 하늘 한결 그루 노을 두리 마음 별하 새봄 솔빛 아름 여울 은솔 조아 지음 초롱 푸름 해솔 가온 누리 단비 미르 보라 슬기 온새 이든'.split(' ');
    const setup = { groups: [
      { id: '1', name: '1시드 랍스터', format: 'league2', target: 21, poTarget: 21, handicap: 0, court: 2 },
      { id: '2', name: '2시드 소갈비', format: 'league', target: 21, poTarget: 21, handicap: 0, court: 3, courts: [3, 4], kindH: { MW: 0, MX: 0, XW: 3 } },
      { id: '3', name: '3시드 닭갈비', format: 'league', target: 25, poTarget: 21, handicap: 0, court: 1 }], entrants: [], teams: [], matches: [] };
    let k = 0;
    const SUR = '김이박최정강조윤장임한오서신권황';   // 실제 이름 길이(3글자)처럼 — 모두 가짜
    // MOCK_ME=p001 → 2시드(소갈비) 첫 팀 한 자리를 그 회원으로(내 팀·밑줄·다음 경기 화면 확인용)
    const ent = () => { const id = 'e' + (++k); setup.entrants.push(id === 'e11' && process.env.MOCK_ME ? { id, player_id: process.env.MOCK_ME, guest: null, arrive: null } : { id, player_id: null, guest: SUR[(k - 1) % SUR.length] + FAKE[(k - 1) % FAKE.length], arrive: null }); return id; };
    for (let i = 0; i < 5; i++) setup.teams.push({ id: '1t' + (i + 1), group: '1', e: [ent(), ent()], name: null });
    ['W', 'W', 'W', 'M', 'W', 'X', 'X', 'X'].forEach((kind, i) => setup.teams.push({ id: '2t' + (i + 1), group: '2', e: [ent(), ent()], name: null, kind }));
    [0, 0, -3, 0, 0, 9].forEach((h, i) => setup.teams.push({ id: '3t' + (i + 1), group: '3', e: [ent(), ent()], name: null, hcap: h }));
    setup.matches = T.groupMatches(setup, { slotMinutes: 15 });
    const day = process.env.MOCK_TDATE || new Date(ctx.now() + 9 * 3600e3).toISOString().slice(0, 10);   // MOCK_TDATE=2026-12-18 로 대회 날짜 고정(화면 확인용)
    S.tournaments.push({ id: 'ddb2026', name: '송년 뚱뚱배', date: day, venue: '풍덕초 체육관', courts: [1, 2, 3, 4], status: 'live', setup, rev: 1, updated_at: iso() });
    const t = S.tournaments[0], at = n => new Date(ctx.now() - n * 60e3).toISOString();
    // 예측(가짜 회원 id로): 조마다 팀을 돌려 가며
    const pm = new Map(), gs = T.predGroups(setup);
    ctx.players().slice(0, 14).forEach((p, i) => pm.set(p.id, Object.fromEntries(gs.map((g, j) => { const ts = setup.teams.filter(x => x.group === g); return [g, ts[(i + j) % ts.length].id]; }))));
    preds.set(t.id, pm);
    // MOCK_SCENE=pre → 대회 전(공개만, 경기 없음 — 예측 고르기 화면), half → 리그 절반 넘게 끝(빔 '예측 성공 유력' 보기)
    if (process.env.MOCK_SCENE === 'pre') { t.status = 'published'; preds.get(t.id).delete(process.env.MOCK_ME || ''); return; }
    // MOCK_SCENE=done → 모든 경기 끝(12/17 대회 리뷰 화면 보기). 점수·시간은 고정 규칙으로 만든 가짜. 예측 마감도 같이 보려면 MOCK_PRED_CLOSED=1
    if (process.env.MOCK_SCENE === 'done') {
      const T0 = Date.parse(t.date + 'T08:30:00Z');
      [1, 2, 3, 4].forEach(court => {
        let clock = T0 + court * 60000;
        T.courtQueue(t.setup, court).forEach((m, i) => {
          const k = (i * 7 + court * 3) % 11, lose = [5, 9, 12, 14, 15, 17, 18, 19, 19, 20, 16][k], dur = 9 + ((i * 5 + court) % 9), aWin = (i + court) % 3 !== 0;
          S.live.push({ tournament_id: t.id, match_id: m.id, status: 'done', court: null, played_court: court, score_a: aWin ? m.target : Math.max(lose, m.start_a), score_b: aWin ? Math.max(lose, m.start_b) : m.target, referee: null, version: 30,
            started_at: new Date(clock).toISOString(), finished_at: new Date(clock + dur * 60000).toISOString(), updated_at: new Date(clock + dur * 60000).toISOString() });
          clock += (dur + 2) * 60000;
        });
      });
      return;
    }
    (process.env.MOCK_SCENE === 'half' ? [[1, 9], [2, 12], [3, 9], [4, 9]] : [[1, 2], [2, 3], [3, 3], [4, 2]]).forEach(([court, nDone]) => {
      const q = T.courtQueue(t.setup, court);
      q.slice(0, nDone).forEach((m, i) => S.live.push({ tournament_id: t.id, match_id: m.id, status: 'done', court: null, played_court: court, score_a: i % 2 ? 17 : m.target, score_b: i % 2 ? m.target : 15, referee: null, version: 30, started_at: at(60 - i * 15), finished_at: at(46 - i * 15), updated_at: at(46 - i * 15) }));
      const m = q[nDone]; S.live.push({ tournament_id: t.id, match_id: m.id, status: 'playing', court, played_court: court, score_a: m.start_a + 6, score_b: m.start_b + 4, referee: null, version: 21, started_at: at(7), finished_at: null, updated_at: at(1) });
    });
  }
  function seed(mode) {
    if (!mode) return;
    // MOCK_TOURNEY=file MOCK_SETUP=경로 → 그 대회 편성(JSON)을 공개 상태로 (운영 데이터 미리보기용 — 파일은 저장소 밖에 둘 것)
    if (mode === 'file') {
      const setup = JSON.parse(require('fs').readFileSync(process.env.MOCK_SETUP, 'utf8'));
      S.tournaments.push({ id: 'ddb20261218', name: process.env.MOCK_TNAME || '대회', date: process.env.MOCK_TDATE || new Date(ctx.now() + 9 * 3600e3).toISOString().slice(0, 10), venue: '풍덕초', courts: [1, 2, 3, 4], status: 'published', setup, rev: 2, updated_at: iso() });
      return;
    }
    if (mode === '1214') return seed1214();
    if (mode === '1218') return seed1218();
    const ps = ctx.players().filter(p => p.active !== false);
    const G = [['1', '랍스터', 'league'], ['2', '소갈비', 'league'], ['3', '양갈비', 'league'], ['4', '닭갈비', 'league']];
    const setup = { groups: [], entrants: [], teams: [], matches: [] };
    let k = 0;
    G.forEach(([id, name, format], gi) => {
      setup.groups.push({ id, name: name, format, target: 21, poTarget: 21, handicap: 3, court: gi + 1 });
      for (let i = 0; i < 5; i++) {
        const e = [];
        for (let j = 0; j < 2; j++) {
          const p = ps[k % Math.max(ps.length, 1)]; k++;
          const eid = 'e' + k;
          setup.entrants.push(p ? { id: eid, player_id: p.id, guest: null, arrive: id === '4' && i === 4 && j === 0 ? 40 : null } : { id: eid, player_id: null, guest: '게스트' + k, arrive: null });
          e.push(eid);
        }
        setup.teams.push({ id: id + 't' + (i + 1), group: id, e, name: null });
      }
    });
    setup.matches = T.groupMatches(setup, { slotMinutes: 15 });
    const day = process.env.MOCK_TDATE || new Date(ctx.now() + 9 * 3600e3).toISOString().slice(0, 10);   // MOCK_TDATE=2026-12-18 로 대회 날짜 고정(화면 확인용)
    S.tournaments.push({ id: 'ddb2026', name: '송년 뚱뚱배', date: day, venue: '풍덕초 체육관', courts: [1, 2, 3, 4], status: 'published', setup, rev: 1, updated_at: iso() });
    if (mode !== 'live') return;
    const t = S.tournaments[0], at = n => new Date(ctx.now() - n * 60e3).toISOString();
    // 조마다 1번 경기는 끝, 1시드 2번은 1코트 진행 중, 2시드 2번은 2코트 진행 중
    const done = [['1-', 21, 17], ['2-', 15, 21], ['3-', 21, 19], ['4-', 21, 12]];
    done.forEach(([g, a, b], i) => {
      const m = t.setup.matches.filter(x => x.id.startsWith(g)).sort((x, y) => x.no - y.no)[0];
      if (m) S.live.push({ tournament_id: t.id, match_id: m.id, status: 'done', court: null, played_court: Math.min(i + 1, 3), score_a: a, score_b: b, referee: null, version: 30, started_at: at(40 + i), finished_at: at(20 + i), updated_at: at(20 + i) });
    });
    [['1', 1, 14, 11], ['2', 2, 9, 12]].forEach(([g, court, a, b]) => {
      const m = t.setup.matches.filter(x => x.group === g).sort((x, y) => x.no - y.no)[1];
      if (m) S.live.push({ tournament_id: t.id, match_id: m.id, status: 'playing', court, played_court: court, score_a: a, score_b: b, referee: null, version: a + b + 1, started_at: at(8), finished_at: null, updated_at: at(1) });
    });
    t.status = 'live';
  }

  return { S, rpc, tables, seed };
}

module.exports = { create };
