-- 뚱뚱배 우승 예측 (2026-12-16 돼장 "그 조 우승 침", 김형준 "각 조 우승팀 1팀씩 예측하고 중복 안 되게" → 돼장 "오야")
-- → psql -qAt -d <db> < supabase/tests/tourney_pred.sql. 줄마다 'ok 라벨' 또는 'FAIL …'. begin … rollback(실제 DB에서는 돌리지 말 것)
begin;
insert into public.app_state (id, state, rev) values (1, '{}'::jsonb, 1) on conflict (id) do nothing;
update public.app_state set rev = 1, state = '{"settings":{},"weeks":[],"players":[
 {"id":"a","name":"돼장","group":"A"},{"id":"p1","name":"가","group":"A"},{"id":"p2","name":"나","group":"A"},{"id":"p3","name":"다","group":"B"},
 {"id":"p4","name":"라","group":"B","active":false}]}'::jsonb where id = 1;
insert into public.member_session (token, player_id, expires_at) values
 ('aaaaaaaa-0000-0000-0000-000000000000', 'a', now() + interval '1 day'), ('11111111-0000-0000-0000-000000000000', 'p1', now() + interval '1 day'),
 ('22222222-0000-0000-0000-000000000000', 'p2', now() + interval '1 day'), ('44444444-0000-0000-0000-000000000000', 'p4', now() + interval '1 day');
insert into public.club_role (player_id, role) values ('a', 'admin') on conflict (player_id) do update set role = 'admin';
create temp table tok (k text primary key, t uuid) on commit drop;
insert into tok select 'adm', (public.member_role_session('aaaaaaaa-0000-0000-0000-000000000000')->>'token')::uuid;
insert into tok values ('p1', '11111111-0000-0000-0000-000000000000'), ('p2', '22222222-0000-0000-0000-000000000000'),
 ('p4', '44444444-0000-0000-0000-000000000000'), ('bad', '12345678-0000-0000-0000-000000000000');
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
-- 1시드(A·B·C), 2시드(D·E), 스페셜(F·G — 예측 대상 아님)
create temp table setup1 as select '{"groups":[{"id":"1","name":"1시드","format":"league2","target":21},{"id":"2","name":"2시드","format":"league","target":21,"court":3,"courts":[3,4]},{"id":"9","name":"스페셜","format":"special","target":21}],
 "entrants":[],
 "teams":[{"id":"A","group":"1","e":[]},{"id":"B","group":"1","e":[]},{"id":"C","group":"1","e":[]},{"id":"D","group":"2","e":[]},{"id":"E","group":"2","e":[]},{"id":"F","group":"9","e":[]},{"id":"G","group":"9","e":[]}],
 "matches":[{"id":"m1","group":"1","stage":"league","no":1,"a":"A","b":"B","start_a":0,"start_b":0,"target":21},
            {"id":"m2","group":"2","stage":"league","no":1,"a":"D","b":"E","start_a":0,"start_b":0,"target":21,"court":4}]}'::jsonb as s;
select public.admin_tournament_save(pg_temp.t('adm'), 't1', '송년 뚠뚠배', '2099-12-18', '풍덕초', array[1,2,3,4], (select s from setup1), 0) is not null;
create or replace function pg_temp.sub(tk text, picks text) returns text language sql as $$
  select (public.t_pred_submit(pg_temp.t(tk), 't1', picks::jsonb) is not null)::text $$;

-- 초안(draft)에는 못 냄
select pg_temp.eq('초안 대회 not_open', $$select pg_temp.sub('p1', '{"1":"A","2":"D"}')$$, 'ERR not_open');
select public.admin_tournament_status(pg_temp.t('adm'), 't1', 'published') is not null;

-- 로그인·회원 검사
select pg_temp.eq('열쇠 없음 unauthorized', $$select pg_temp.sub('bad', '{"1":"A","2":"D"}')$$, 'ERR unauthorized');
select pg_temp.eq('쉬는 회원은 열쇠부터 안 됨(member_check)', $$select pg_temp.sub('p4', '{"1":"A","2":"D"}')$$, 'ERR unauthorized');
-- 고르는 방식: 리그 조(스페셜 빼고)마다 정확히 한 팀, 그 조 팀
select pg_temp.eq('조 하나 빠짐 bad_picks', $$select pg_temp.sub('p1', '{"1":"A"}')$$, 'ERR bad_picks');
select pg_temp.eq('다른 조 팀 bad_picks', $$select pg_temp.sub('p1', '{"1":"D","2":"E"}')$$, 'ERR bad_picks');
select pg_temp.eq('스페셜 조까지 bad_picks', $$select pg_temp.sub('p1', '{"1":"A","2":"D","9":"F"}')$$, 'ERR bad_picks');
select pg_temp.eq('없는 팀 bad_picks', $$select pg_temp.sub('p1', '{"1":"Z","2":"D"}')$$, 'ERR bad_picks');
select pg_temp.eq('배열 bad_picks', $$select pg_temp.sub('p1', '["A","D"]')$$, 'ERR bad_picks');
select pg_temp.eq('맞게 내면 됨', $$select pg_temp.sub('p1', '{"1":"A","2":"D"}')$$, 'true');
-- 한 사람 한 번(중복 없음): 다시 내면 덮어씀
select pg_temp.eq('다시 내면 덮어씀', $$select pg_temp.sub('p1', '{"1":"B","2":"D"}')$$, 'true');
select pg_temp.eq('p1 줄 하나', $$select count(*)::text from public.t_pred where tournament_id = 't1' and player_id = 'p1'$$, '1');
select pg_temp.eq('내 예측', $$select public.t_pred_mine(pg_temp.t('p1'), 't1')::text$$, '{"1": "B", "2": "D"}');
select pg_temp.eq('안 낸 사람 null', $$select public.t_pred_mine(pg_temp.t('p2'), 't1')::text$$, 'null');
select pg_temp.eq('남의 열쇠로 남의 것 못 봄(열쇠 없음)', $$select public.t_pred_mine(pg_temp.t('bad'), 't1')::text$$, 'ERR unauthorized');
-- 12/16 김형준: 같은 조합(조마다 같은 팀)은 먼저 낸 사람만 — 뒤에 내면 taken, 한 팀이라도 다르면 됨, 내 것을 다시 내는 건 됨
select pg_temp.eq('같은 조합 taken', $$select pg_temp.sub('p2', '{"1":"B","2":"D"}')$$, 'ERR taken');
select pg_temp.eq('p2 줄 없음(taken은 안 남김)', $$select count(*)::text from public.t_pred where tournament_id = 't1' and player_id = 'p2'$$, '0');
select pg_temp.eq('내 조합 다시 내기는 됨', $$select pg_temp.sub('p1', '{"1":"B","2":"D"}')$$, 'true');
select pg_temp.eq('p2 냄', $$select pg_temp.sub('p2', '{"1":"B","2":"E"}')$$, 'true');
select pg_temp.eq('p1이 p2 조합으로 바꾸려 하면 taken', $$select pg_temp.sub('p1', '{"1":"B","2":"E"}')$$, 'ERR taken');
select pg_temp.eq('마감 전 공개판: 이미 나온 조합(이름 없이, 정렬)', $$select public.t_pred_board('t1')->>'taken'$$, '[{"1": "B", "2": "D"}, {"1": "B", "2": "E"}]');

-- 마감 전 공개판: 인원·팀별 수만, 이름 없음
select pg_temp.eq('마감 전 closed false', $$select public.t_pred_board('t1')->>'closed'$$, 'false');
select pg_temp.eq('마감 전 인원 2', $$select public.t_pred_board('t1')->>'n'$$, '2');
select pg_temp.eq('마감 전 1시드 B 2명', $$select public.t_pred_board('t1')#>>'{counts,1,B}'$$, '2');
select pg_temp.eq('마감 전 이름 목록 없음', $$select public.t_pred_board('t1')->>'list'$$, 'null');
-- 표는 밖에서 직접 못 읽음
set local role anon;
select pg_temp.eq('anon 표 직접 읽기 막힘', $$select count(*)::text from public.t_pred$$, 'ERR permission denied for table t_pred');
select pg_temp.eq('anon 공개판은 됨', $$select public.t_pred_board('t1')->>'n'$$, '2');
select pg_temp.eq('anon 초안·없는 대회 공개판 null', $$select public.t_pred_board('nope')::text$$, 'null');
reset role;

-- 예약(reserved)은 시작이 아님 → 아직 낼 수 있음
insert into public.t_live (tournament_id, match_id, status, court) values ('t1', 'm2', 'reserved', 4);
select pg_temp.eq('예약만 있으면 아직 열림', $$select pg_temp.sub('p2', '{"1":"C","2":"E"}')$$, 'true');
select pg_temp.eq('p2가 바꾸면 옛 조합은 다시 빈 조합', $$select public.t_pred_board('t1')->>'taken'$$, '[{"1": "B", "2": "D"}, {"1": "C", "2": "E"}]');
-- 12/16 16:20 김형준 "마감을 금요일 17:30으로": 경기 시작과 상관없이 대회 날 17:30(KST)에 마감
select pg_temp.eq('마감 시각 = 대회 날 17:30 KST', $$select to_char(public.t_pred_deadline('t1') at time zone 'UTC', 'YYYY-MM-DD HH24:MI')$$, '2099-12-18 08:30');
update public.t_live set status = 'playing' where tournament_id = 't1' and match_id = 'm2';
select pg_temp.eq('경기가 시작돼도 17:30 전이면 열림', $$select public.t_pred_board('t1')->>'closed'$$, 'false');
select pg_temp.eq('경기 중에도 바꾸기 됨(마감 전)', $$select pg_temp.sub('p2', '{"1":"C","2":"E"}')$$, 'true');
-- 대회 날 17:30이 지나면 마감
update public.tournaments set date = current_date - 1 where id = 't1';
select pg_temp.eq('17:30 지나면 closed', $$select pg_temp.sub('p1', '{"1":"A","2":"D"}')$$, 'ERR closed');
select pg_temp.eq('마감 뒤 내 예측 그대로', $$select public.t_pred_mine(pg_temp.t('p1'), 't1')::text$$, '{"1": "B", "2": "D"}');
select pg_temp.eq('마감 뒤 공개판 closed', $$select public.t_pred_board('t1')->>'closed'$$, 'true');
select pg_temp.eq('마감 뒤엔 조합 목록 대신 이름 목록', $$select public.t_pred_board('t1')->>'taken'$$, 'null');
select pg_temp.eq('마감 뒤 이름 목록(id 순)', $$select (select string_agg(x->>'p' || ':' || (x->'picks')::text, ' ' order by x->>'p') from jsonb_array_elements(public.t_pred_board('t1')->'list') x)$$,
  'p1:{"1": "B", "2": "D"} p2:{"1": "C", "2": "E"}');

-- 돼장: 마감과 무관하게 지우기
select pg_temp.eq('도우미·회원은 못 지움', $$select public.admin_t_pred_delete(pg_temp.t('p1'), 't1', 'p2')::text$$, 'ERR unauthorized');
select pg_temp.eq('돼장 지움', $$select public.admin_t_pred_delete(pg_temp.t('adm'), 't1', 'p2')::text$$, 'true');
select pg_temp.eq('지운 뒤 인원 1', $$select public.t_pred_board('t1')->>'n'$$, '1');
-- 대회를 지우면 예측도 같이
delete from public.t_live where tournament_id = 't1';
delete from public.tournaments where id = 't1';
select pg_temp.eq('대회 지우면 예측도', $$select count(*)::text from public.t_pred where tournament_id = 't1'$$, '0');
rollback;
