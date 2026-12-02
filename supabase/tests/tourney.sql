-- 뚱뚱배 대회 서버: 대회 저장(돼장) · 경기 진행(돼장·도우미) · 심판 점수판(참가자) (2026-12-01). → psql -qAt -d <db> < supabase/tests/tourney.sql
-- 줄마다 'ok 라벨' 또는 'FAIL 라벨: 받은 값 ≠ 기대값'. 전부 begin … rollback 안에서 돌아서 끝나면 아무것도 남지 않음(실제 DB에서는 돌리지 말 것)
begin;
insert into public.app_state (id, state, rev) values (1, '{}'::jsonb, 1) on conflict (id) do nothing;
update public.app_state set rev = 1, state = '{"settings":{},"weeks":[],"players":[
 {"id":"a","name":"돼장","group":"A"},{"id":"o","name":"도우미","group":"B"},
 {"id":"p1","name":"가","group":"A"},{"id":"p2","name":"나","group":"A"},{"id":"p3","name":"다","group":"B"},{"id":"p4","name":"라","group":"B"},
 {"id":"p5","name":"마","group":"C"},{"id":"p6","name":"바","group":"C"},{"id":"x","name":"밖","group":"C"}]}'::jsonb where id = 1;
insert into public.member_session (token, player_id, expires_at) values
 ('aaaaaaaa-0000-0000-0000-000000000000', 'a', now() + interval '1 day'), ('00000000-0000-0000-0000-00000000000a', 'o', now() + interval '1 day'),
 ('11111111-0000-0000-0000-000000000000', 'p1', now() + interval '1 day'), ('33333333-0000-0000-0000-000000000000', 'p3', now() + interval '1 day'),
 ('99999999-0000-0000-0000-000000000000', 'x', now() + interval '1 day');
insert into public.club_role (player_id, role) values ('a', 'admin') on conflict (player_id) do update set role = 'admin';
create temp table tok (k text primary key, t uuid) on commit drop;
insert into tok select 'adm', (public.member_role_session('aaaaaaaa-0000-0000-0000-000000000000')->>'token')::uuid;
select public.admin_set_operator((select t from tok where k = 'adm'), 'o', true);
insert into tok select 'op', (public.member_role_session('00000000-0000-0000-0000-00000000000a')->>'token')::uuid;
insert into tok values ('p1', '11111111-0000-0000-0000-000000000000'), ('p3', '33333333-0000-0000-0000-000000000000'), ('x', '99999999-0000-0000-0000-000000000000'), ('bad', '12345678-0000-0000-0000-000000000000');
create or replace function pg_temp.got(q text) returns text language plpgsql as $$
declare r text;
begin
  execute q into r; return coalesce(r, 'null');
exception when others then return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.eq(p_label text, q text, want text) returns text language plpgsql as $$
declare g text := pg_temp.got(q);
begin
  return case when g = want then 'ok ' || p_label else 'FAIL ' || p_label || ': ' || g || ' ≠ ' || want end;
end $$;
create or replace function pg_temp.t(k text) returns uuid language sql as $$ select t from tok where tok.k = $1 $$;
-- 대회 편성: 1시드(팀 A=p1·p2, B=p3·p4), 2시드(팀 C=p5·p6, D=게스트 둘). 경기 m1(A vs B, 21점), m2(C vs D, 15점, A 쪽 3:0 시작)
create temp table setup1 as select '{"groups":[{"id":"1","name":"1시드","format":"league","target":21},{"id":"2","name":"2시드","format":"league","target":21}],
 "entrants":[{"id":"e1","player_id":"p1"},{"id":"e2","player_id":"p2"},{"id":"e3","player_id":"p3"},{"id":"e4","player_id":"p4"},
             {"id":"e5","player_id":"p5"},{"id":"e6","player_id":"p6"},{"id":"g1","player_id":null,"guest":"손님1"},{"id":"g2","player_id":null,"guest":"손님2"}],
 "teams":[{"id":"A","group":"1","e":["e1","e2"]},{"id":"B","group":"1","e":["e3","e4"]},{"id":"C","group":"2","e":["e5","e6"]},{"id":"D","group":"2","e":["g1","g2"]}],
 "matches":[{"id":"m1","group":"1","stage":"league","no":1,"a":"A","b":"B","start_a":0,"start_b":0,"target":21},
            {"id":"m2","group":"2","stage":"league","no":1,"a":"C","b":"D","start_a":3,"start_b":0,"target":15},
            {"id":"m3","group":"1","stage":"league","no":2,"a":"B","b":"A","start_a":0,"start_b":0,"target":21}]}'::jsonb as s;
create or replace function pg_temp.save(tk text, exp int) returns text language sql as $$
  select public.admin_tournament_save(pg_temp.t(tk), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], (select s from setup1), exp)::text $$;
create or replace function pg_temp.act(tk text, m text, a text, c int default null, sd text default null, d int default null, sa int default null, sb int default null, v int default null) returns text language sql as $$
  select (public.t_action(pg_temp.t(tk), 't1', m, a, c, sd, d, sa, sb, v) - 'updated_at' - 'started_at' - 'finished_at')::text $$;

-- 저장 · 공개
select pg_temp.eq('도우미는 대회 저장 못 함', $q$select pg_temp.save('op', 0)$q$, 'ERR unauthorized');
select pg_temp.eq('회원도 못 함', $q$select pg_temp.save('p1', 0)$q$, 'ERR unauthorized');
select pg_temp.eq('돼장이 새로 저장 → rev 1', $q$select pg_temp.save('adm', 0)$q$, '1');
select pg_temp.eq('같은 rev로 다시 저장 → rev 2', $q$select pg_temp.save('adm', 1)$q$, '2');
select pg_temp.eq('옛 rev로 저장하면 충돌', $q$select pg_temp.save('adm', 1)$q$, 'ERR conflict');
select pg_temp.eq('새 대회인데 rev가 0이 아니면 충돌', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't2', 'x', '2099-01-01', null, array[1], (select s from setup1), 5)::text$q$, 'ERR conflict');
select pg_temp.eq('설정 모양이 틀리면 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't3', 'x', '2099-01-01', null, array[1], '{"groups":1}'::jsonb, 0)::text$q$, 'ERR bad_setup');
select pg_temp.eq('경기 id가 겹치면 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't4', 'x', '2099-01-01', null, array[1], jsonb_set((select s from setup1), '{matches,1,id}', '"m1"'), 0)::text$q$, 'ERR bad_setup');
set local role anon;
select pg_temp.eq('초안은 익명이 못 봄(정책)', $q$select count(*)::text from public.tournaments where id = 't1'$q$, '0');
reset role;
insert into public.t_live (tournament_id, match_id, status, score_a, score_b) values ('t1', 'tmp', 'done', 0, 0);
set local role anon;
select pg_temp.eq('초안 대회의 진행 상태도 익명이 못 봄(정책)', $q$select count(*)::text from public.t_live where tournament_id = 't1'$q$, '0');
reset role;
delete from public.t_live where match_id = 'tmp';
select pg_temp.eq('익명 표 읽기 권한(초안은 정책이 거름)', $q$select has_table_privilege('anon', 'public.tournaments', 'select')::text || has_table_privilege('anon', 'public.tournaments', 'insert')::text || has_table_privilege('anon', 'public.t_live', 'update')::text$q$, 'truefalsefalse');
select pg_temp.eq('공개 전엔 진행 못 함', $q$select pg_temp.act('op', 'm1', 'start', 1)$q$, 'ERR not_open');
select pg_temp.eq('도우미는 공개 못 함', $q$select public.admin_tournament_status(pg_temp.t('op'), 't1', 'published')::text$q$, 'ERR unauthorized');
select pg_temp.eq('돼장 공개', $q$select public.admin_tournament_status(pg_temp.t('adm'), 't1', 'published')::text$q$, 'published');
select pg_temp.eq('없는 상태값 거부', $q$select public.admin_tournament_status(pg_temp.t('adm'), 't1', 'open')::text$q$, 'ERR bad_status');

-- 코트에 넣기(돼장·도우미)
select pg_temp.eq('회원은 코트에 못 넣음', $q$select pg_temp.act('p1', 'm1', 'start', 1)$q$, 'ERR unauthorized');
select pg_temp.eq('로그인 안 한 토큰', $q$select pg_temp.act('bad', 'm1', 'start', 1)$q$, 'ERR unauthorized');
select pg_temp.eq('없는 코트', $q$select pg_temp.act('op', 'm1', 'start', 9)$q$, 'ERR bad_court');
select pg_temp.eq('없는 경기', $q$select pg_temp.act('op', 'zz', 'start', 1)$q$, 'ERR no_match');
select pg_temp.eq('도우미가 1코트에 m1 → 시작 점수로', $q$select pg_temp.act('op', 'm1', 'start', 1)$q$, '{"court": 1, "status": "playing", "referee": null, "score_a": 0, "score_b": 0, "version": 1, "match_id": "m1", "played_court": 1, "tournament_id": "t1"}');
select pg_temp.eq('같은 경기 두 번 시작 X', $q$select pg_temp.act('op', 'm1', 'start', 2)$q$, 'ERR already_started');
select pg_temp.eq('같은 선수가 다른 코트 X (m3에 A·B)', $q$select pg_temp.act('op', 'm3', 'start', 2)$q$, 'ERR player_busy');
select pg_temp.eq('쓰는 코트에 또 X', $q$select pg_temp.act('adm', 'm2', 'start', 1)$q$, 'ERR court_busy');
select pg_temp.eq('돼장이 2코트에 m2 → 3:0으로 시작', $q$select (pg_temp.act('adm', 'm2', 'start', 2)::jsonb->>'score_a')$q$, '3');
select pg_temp.eq('m2 b쪽은 0', $q$select score_b::text from public.t_live where match_id = 'm2'$q$, '0');
select pg_temp.eq('핸디 쪽 −1은 시작 점수(3) 밑으로 안 감', $q$select pg_temp.act('adm', 'm2', 'point', null, 'a', -1, null, null, 1)::jsonb->>'score_a'$q$, '3');

-- 심판 점수판(참가자)
select pg_temp.eq('대회 참가자가 아니면 심판 못 함', $q$select pg_temp.act('x', 'm1', 'claim')$q$, 'ERR not_entrant');
select pg_temp.eq('참가자 p3이 m1 심판', $q$select pg_temp.act('p3', 'm1', 'claim')::jsonb->>'referee'$q$, 'p3');
select pg_temp.eq('다른 참가자는 이미 심판 있음', $q$select pg_temp.act('p1', 'm1', 'claim')$q$, 'ERR claimed');
select pg_temp.eq('심판이 아니면 점수 못 누름', $q$select pg_temp.act('p1', 'm1', 'point', null, 'a', 1, null, null, 2)$q$, 'ERR not_referee');
select pg_temp.eq('심판 +1 (version 맞음)', $q$select pg_temp.act('p3', 'm1', 'point', null, 'a', 1, null, null, 2)::jsonb->>'score_a'$q$, '1');
select pg_temp.eq('옛 version이면 거부(두 기기 동시)', $q$select pg_temp.act('p3', 'm1', 'point', null, 'a', 1, null, null, 2)$q$, 'ERR stale');
select pg_temp.eq('잘못된 쪽·값', $q$select pg_temp.got($x$select pg_temp.act('p3', 'm1', 'point', null, 'c', 1, null, null, 3)$x$) || ' / ' || pg_temp.got($x$select pg_temp.act('p3', 'm1', 'point', null, 'a', 5, null, null, 3)$x$)$q$, 'ERR bad_side / ERR bad_delta');
select pg_temp.eq('−1은 0 밑으로 안 감', $q$select (pg_temp.act('p3', 'm1', 'point', null, 'b', -1, null, null, 3)::jsonb->>'score_b')$q$, '0');
select pg_temp.eq('돼장은 심판이 아니어도 누를 수 있음', $q$select (pg_temp.act('adm', 'm1', 'point', null, 'b', 1, null, null, 4)::jsonb->>'score_b')$q$, '1');
update public.t_live set score_a = 20, score_b = 20 where tournament_id = 't1' and match_id = 'm1';
select pg_temp.eq('20:20에서 +1 → 21 (듀스 없음)', $q$select pg_temp.act('p3', 'm1', 'point', null, 'b', 1, null, null, 5)::jsonb->>'score_b'$q$, '21');
select pg_temp.eq('21점이 된 뒤엔 더 안 올라감', $q$select pg_temp.act('p3', 'm1', 'point', null, 'a', 1, null, null, 6)::jsonb->>'score_a'$q$, '20');
select pg_temp.eq('끝내기 전 21점 아닌 점수는 거부(m2 3:0)', $q$select pg_temp.act('adm', 'm2', 'finish')$q$, 'ERR bad_score');
select pg_temp.eq('심판이 끝내기 → done, 코트 비움', $q$select (pg_temp.act('p3', 'm1', 'finish')::jsonb - 'version')::text$q$, '{"court": null, "status": "done", "referee": "p3", "score_a": 20, "score_b": 21, "match_id": "m1", "played_court": 1, "tournament_id": "t1"}');
-- 12/1 김형준: 심판은 '그 코트 직전 경기' 이긴 팀 → 끝난 경기도 어느 코트였는지 남김(played_court)
select pg_temp.eq('끝난 경기엔 점수 못 누름', $q$select pg_temp.act('p3', 'm1', 'point', null, 'a', 1, null, null, 8)$q$, 'ERR not_playing');
select pg_temp.eq('이제 m3 시작 가능(선수 비었음)', $q$select pg_temp.act('op', 'm3', 'start', 1)::jsonb->>'status'$q$, 'playing');

-- 코트에서 빼기 · 점수 고치기(돼장·도우미)
select pg_temp.eq('참가자는 코트에서 못 뺌', $q$select pg_temp.act('p3', 'm3', 'cancel')$q$, 'ERR unauthorized');
select pg_temp.eq('도우미가 m3 빼기 → null', $q$select pg_temp.act('op', 'm3', 'cancel')$q$, 'null');
select pg_temp.eq('m3는 다시 안 한 경기', $q$select count(*)::text from public.t_live where match_id = 'm3'$q$, '0');
select pg_temp.eq('참가자는 점수 못 고침', $q$select pg_temp.act('p3', 'm1', 'edit', null, null, null, 21, 18)$q$, 'ERR unauthorized');
select pg_temp.eq('규칙에 안 맞는 고침 거부(22:20)', $q$select pg_temp.act('op', 'm1', 'edit', null, null, null, 22, 20)$q$, 'ERR bad_score');
select pg_temp.eq('목표 점수 넘는 고침 거부(22:21)', $q$select pg_temp.act('op', 'm1', 'edit', null, null, null, 22, 21)$q$, 'ERR bad_score');
select pg_temp.eq('도우미가 21:18로 고침', $q$select (select (j->>'score_a') || ':' || (j->>'score_b') from (select pg_temp.act('op', 'm1', 'edit', null, null, null, 21, 18)::jsonb j) z)$q$, '21:18');
select pg_temp.eq('진행 중 경기는 고치기 대신 점수판', $q$select pg_temp.act('op', 'm2', 'edit', null, null, null, 15, 3)$q$, 'ERR not_done');
select pg_temp.eq('누가 넣었는지 기록(끝내기·고치기·빼기)', $q$select string_agg(action || ':' || coalesce(by_player, '-'), ',' order by id) from public.t_score_log where tournament_id = 't1'$q$, 'finish:p3,cancel:o,edit:o');
select pg_temp.eq('기록은 익명이 못 읽음', $q$select has_table_privilege('anon', 'public.t_score_log', 'select')::text$q$, 'false');
select pg_temp.eq('없는 동작', $q$select pg_temp.act('op', 'm1', 'jump')$q$, 'ERR bad_action');

-- 진행 중 경기를 편성에서 빼거나 팀을 바꾸면 거부
select pg_temp.eq('진행 중 m2를 빼고 저장 → 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], (select s - 'matches' || '{"matches":[]}'::jsonb from setup1), 2)::text$q$, 'ERR match_in_play');
select pg_temp.eq('끝난 m1 팀을 바꿔 저장 → 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], jsonb_set((select s from setup1), '{matches,0,b}', '"C"'), 2)::text$q$, 'ERR match_in_play');
select pg_temp.eq('플레이오프 경기 추가 저장은 됨 → rev 3 (공개·진행은 rev 안 올림)', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], jsonb_set((select s from setup1), '{matches,3}', '{"id":"sf1","group":"1","stage":"sf","no":3,"a":"A","b":"B","start_a":3,"start_b":0,"target":15}'), 2)::text$q$, '3');
set local role anon;
select pg_temp.eq('공개 뒤 익명도 대회·진행 상태를 읽음(정책)', $q$select (select count(*) from public.tournaments where id = 't1')::text || '/' || (select count(*) from public.t_live where tournament_id = 't1')::text$q$, '1/2');
reset role;
-- 대회 날 자리 비움: 그날 공개된 대회 참가자도 본인이 늦음·레슨 표시 가능(다승왕 참석 명단이 아니어도)
update public.tournaments set date = (now() at time zone 'Asia/Seoul')::date where id = 't1';
select pg_temp.eq('대회 참가자는 대회 날 늦음 표시 가능', $q$select (public.set_availability((now() at time zone 'Asia/Seoul')::date, 'p1', 'late', 0) is null)::text$q$, 'true');
select pg_temp.eq('표시가 들어감', $q$select status from public.availability where player_id = 'p1' and week_date = (now() at time zone 'Asia/Seoul')::date$q$, 'late');
select pg_temp.eq('대회에 없는 회원은 not_attending', $q$select public.set_availability((now() at time zone 'Asia/Seoul')::date, 'x', 'late', 0)::text$q$, 'ERR not_attending');
update public.tournaments set date = (now() at time zone 'Asia/Seoul')::date + 1 where id = 't1';
select pg_temp.eq('다른 날 대회 참가자는 오늘 안 됨', $q$select public.set_availability((now() at time zone 'Asia/Seoul')::date, 'p3', 'late', 0)::text$q$, 'ERR not_attending');
update public.tournaments set date = (now() at time zone 'Asia/Seoul')::date where id = 't1';
update public.tournaments set status = 'draft' where id = 't1';
select pg_temp.eq('초안 대회 참가자는 안 됨', $q$select public.set_availability((now() at time zone 'Asia/Seoul')::date, 'p3', 'late', 0)::text$q$, 'ERR not_attending');
-- 리뷰 반영(12/1): 심판 놓기 · 진행 중 대회 초안으로 못 돌림 · 진행 중 경기 팀원·점수 규칙 변경 거부 · 경기 0개 저장 · DELETE Realtime
update public.tournaments set status = 'live' where id = 't1';
select pg_temp.eq('참가자 p3이 m2 심판', $q$select pg_temp.act('p3', 'm2', 'claim')::jsonb->>'referee'$q$, 'p3');
select pg_temp.eq('심판 아닌 회원은 놓기 못 함', $q$select pg_temp.act('p1', 'm2', 'release')$q$, 'ERR not_referee');
select pg_temp.eq('심판 본인이 놓기 → 심판 비움', $q$select coalesce(pg_temp.act('p3', 'm2', 'release')::jsonb->>'referee', 'none')$q$, 'none');
select pg_temp.eq('다른 참가자가 이어서 맡음', $q$select pg_temp.act('p1', 'm2', 'claim')::jsonb->>'referee'$q$, 'p1');
select pg_temp.eq('도우미가 심판 비우기', $q$select coalesce(pg_temp.act('op', 'm2', 'release')::jsonb->>'referee', 'none')$q$, 'none');
select pg_temp.eq('진행·끝난 경기가 있는 대회는 초안으로 못 돌림', $q$select public.admin_tournament_status(pg_temp.t('adm'), 't1', 'draft')::text$q$, 'ERR match_in_play');
select pg_temp.eq('진행 중 m2 팀원 바꿔 저장 → 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], jsonb_set((select s from setup1), '{teams,3,e}', '["g1","e1"]'), 3)::text$q$, 'ERR match_in_play');
select pg_temp.eq('끝난 m1 목표 점수 바꿔 저장 → 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], jsonb_set((select s from setup1), '{matches,0,target}', '11'), 3)::text$q$, 'ERR match_in_play');
select pg_temp.eq('진행 중 m2 시작 점수 바꿔 저장 → 거부', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3], jsonb_set((select s from setup1), '{matches,1,start_a}', '0'), 3)::text$q$, 'ERR match_in_play');
select pg_temp.eq('대진 만들기 전(경기 0개) 저장은 됨', $q$select public.admin_tournament_save(pg_temp.t('adm'), 't5', 'x', '2099-01-01', null, array[1], (select s - 'matches' || '{"matches":[]}'::jsonb from setup1), 0)::text$q$, '1');
select pg_temp.eq('코트에서 빼기(DELETE)도 Realtime 필터에 걸리게 replica identity full', $q$select relreplident::text from pg_class where oid = 'public.t_live'::regclass$q$, 'f');
-- 12/2 김형준: 코트 태블릿(PIN으로 로그인, 코트 전용) + 도우미가 '다음 경기' 예약 → 태블릿에서 심판이 확인 후 시작
insert into public.t_tablet_secret (id, pin_hash) values (1, extensions.crypt('1234', extensions.gen_salt('bf'))) on conflict (id) do update set pin_hash = excluded.pin_hash;
select pg_temp.eq('태블릿 PIN 틀림 → null', $q$select coalesce(public.tablet_login('0000')::text, 'null')$q$, 'null');
insert into tok values ('tab', public.tablet_login('1234'));
select pg_temp.eq('태블릿 PIN 맞음 → 토큰', $q$select (pg_temp.t('tab') is not null)::text$q$, 'true');
select pg_temp.eq('태블릿 토큰은 다승왕 관리 열쇠가 아님(live_check null)', $q$select coalesce(public.live_check(pg_temp.t('tab')), 'null')$q$, 'null');
select pg_temp.eq('태블릿은 예약 못 함', $q$select pg_temp.act('tab', 'm3', 'reserve', 3)$q$, 'ERR unauthorized');
select pg_temp.eq('회원도 예약 못 함', $q$select pg_temp.act('p1', 'm3', 'reserve', 3)$q$, 'ERR unauthorized');
select pg_temp.eq('끝난 경기는 예약 못 함', $q$select pg_temp.act('op', 'm1', 'reserve', 3)$q$, 'ERR already_started');
select pg_temp.eq('도우미가 m3를 3코트 다음 경기로 예약', $q$select (j->>'status') || ':' || (j->>'court') from (select pg_temp.act('op', 'm3', 'reserve', 3)::jsonb j) z$q$, 'reserved:3');
select pg_temp.eq('다시 예약하면 코트만 옮김(1코트)', $q$select (j->>'status') || ':' || (j->>'court') from (select pg_temp.act('op', 'm3', 'reserve', 1)::jsonb j) z$q$, 'reserved:1');
select pg_temp.eq('예약 풀기', $q$select pg_temp.act('op', 'm3', 'unreserve')$q$, 'null');
select pg_temp.eq('풀면 진행 줄 없음', $q$select count(*)::text from public.t_live where match_id = 'm3'$q$, '0');
select pg_temp.eq('다시 1코트 예약', $q$select pg_temp.act('adm', 'm3', 'reserve', 1)::jsonb->>'status'$q$, 'reserved');
select pg_temp.eq('예약만 된 경기는 점수 못 누름', $q$select pg_temp.act('tab', 'm3', 'point', null, 'a', 1, null, null, 1)$q$, 'ERR not_playing');
select pg_temp.eq('예약된 코트가 아닌 곳에서 시작 거부', $q$select pg_temp.act('tab', 'm3', 'start', 3)$q$, 'ERR bad_court');
select pg_temp.eq('태블릿이 예약된 1코트에서 시작 → 진행 중, 처음 넣은 코트 1', $q$select (j->>'status') || ':' || (j->>'court') || ':' || (j->>'played_court') || ':v' || (j->>'version') from (select pg_temp.act('tab', 'm3', 'start', 1)::jsonb j) z$q$, 'playing:1:1:v2');
select pg_temp.eq('태블릿이 점수 누름(심판 맡기 없이)', $q$select pg_temp.act('tab', 'm3', 'point', null, 'a', 1, null, null, 2)::jsonb->>'score_a'$q$, '1');
select pg_temp.eq('태블릿은 심판 맡기 못 함(점수판은 맡기 없이)', $q$select pg_temp.act('tab', 'm3', 'claim')$q$, 'ERR unauthorized');
select pg_temp.eq('태블릿은 심판 놓기 못 함', $q$select pg_temp.act('tab', 'm3', 'release')$q$, 'ERR unauthorized');
select pg_temp.eq('태블릿은 점수 고치기 못 함', $q$select pg_temp.act('tab', 'm1', 'edit', null, null, null, 21, 5)$q$, 'ERR unauthorized');
select pg_temp.eq('태블릿은 코트에서 빼기 못 함', $q$select pg_temp.act('tab', 'm3', 'cancel')$q$, 'ERR unauthorized');
select pg_temp.eq('태블릿은 아직 규칙에 안 맞으면 끝내기 거부', $q$select pg_temp.act('tab', 'm3', 'finish')$q$, 'ERR bad_score');
update public.t_live set score_a = 21 where match_id = 'm3';
select pg_temp.eq('태블릿이 끝내기 → 끝', $q$select pg_temp.act('tab', 'm3', 'finish')::jsonb->>'status'$q$, 'done');
select pg_temp.eq('끝내기 기록은 tablet', $q$select by_role from public.t_score_log where match_id = 'm3' and action = 'finish'$q$, 'tablet');
update public.t_tablet_session set expires_at = now() - interval '1 minute';
select pg_temp.eq('만료된 태블릿 토큰은 거부', $q$select pg_temp.act('tab', 'm2', 'point', null, 'a', 1, null, null, 99)$q$, 'ERR unauthorized');
select pg_temp.eq('도우미는 태블릿 PIN 못 바꿈', $q$select coalesce(public.admin_set_tablet_pin(pg_temp.t('op'), '5678')::text, 'ok')$q$, 'ERR unauthorized');
select pg_temp.eq('4자리 숫자만', $q$select coalesce(public.admin_set_tablet_pin(pg_temp.t('adm'), '12a4')::text, 'ok')$q$, 'ERR bad_pin');
update public.t_tablet_session set expires_at = now() + interval '1 day';
select pg_temp.eq('돼장이 PIN 바꿈', $q$select coalesce(nullif(public.admin_set_tablet_pin(pg_temp.t('adm'), '5678')::text, ''), 'ok')$q$, 'ok');
select pg_temp.eq('바꾸면 기존 태블릿 로그인 끊김', $q$select count(*)::text from public.t_tablet_session$q$, '0');
select pg_temp.eq('옛 PIN 안 됨', $q$select coalesce(public.tablet_login('1234')::text, 'null')$q$, 'null');
select pg_temp.eq('새 PIN 됨', $q$select (public.tablet_login('5678') is not null)::text$q$, 'true');
select pg_temp.eq('틀린 PIN 연속 5번', $q$select string_agg(coalesce(public.tablet_login('0000')::text, 'n'), '') from generate_series(1, 5)$q$, 'nnnnn');
select pg_temp.eq('5번 틀리면 잠깐 잠김(맞는 PIN도)', $q$select coalesce(public.tablet_login('5678')::text, 'null')$q$, 'ERR locked');
select pg_temp.eq('익명은 태블릿 표 못 읽음', $q$select (has_table_privilege('anon', 'public.t_tablet_session', 'select') or has_table_privilege('anon', 'public.t_tablet_secret', 'select'))::text$q$, 'false');
rollback;
