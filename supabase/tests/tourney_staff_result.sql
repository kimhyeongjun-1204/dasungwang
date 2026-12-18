-- 도우미 수기 결과 바로 넣기 (2026-12-18 14:10 김형준 "수기 점수판 → 도우미에게 몇 대 몇 → 도우미가 결과 입력")
-- → psql -qAt -d <db> < supabase/tests/tourney_staff_result.sql. 줄마다 'ok 라벨' 또는 'FAIL …'. begin … rollback(실제 DB에서는 돌리지 말 것)
begin;
insert into public.admin_session (token, expires_at, role) values
 ('aaaaaaaa-0000-0000-0000-0000000000a3', now() + interval '1 day', 'operator'), ('bbbbbbbb-0000-0000-0000-0000000000b3', now() - interval '1 day', 'operator');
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
insert into public.tournaments (id, name, date, status, courts, setup, rev) values ('tr1', '시험', current_date, 'published', '{1,2}',
 '{"groups":[{"id":"g","name":"닭갈비","format":"league","target":25,"court":1}],
   "entrants":[],"teams":[{"id":"t1","group":"g","e":[]},{"id":"t2","group":"g","e":[]},{"id":"t3","group":"g","e":[]}],
   "matches":[{"id":"g-1","group":"g","no":1,"a":"t1","b":"t2","start_a":0,"start_b":3,"target":25},{"id":"g-2","group":"g","no":2,"a":"t2","b":"t3","target":25},{"id":"g-3","group":"g","no":3,"a":"t1","b":"t3","target":25}]}', 3);
select pg_temp.eq('로그인 없음', $$select public.t_staff_result('12345678-0000-0000-0000-000000000000', 'tr1', 'g-2', 25, 20, 1)$$, 'ERR unauthorized');
select pg_temp.eq('만료된 도우미', $$select public.t_staff_result('bbbbbbbb-0000-0000-0000-0000000000b3', 'tr1', 'g-2', 25, 20, 1)$$, 'ERR unauthorized');
select pg_temp.eq('없는 경기', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-9', 25, 20, 1)$$, 'ERR no_match');
select pg_temp.eq('둘 다 목표 점수', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 25, 25, 1)$$, 'ERR bad_score');
select pg_temp.eq('비기면 막음', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 15, 15, 1)$$, 'ERR bad_score');
select pg_temp.eq('목표 넘음(듀스 없음)', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 27, 25, 1)$$, 'ERR bad_score');
select pg_temp.eq('핸디 팀이 시작 점수 아래', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-1', 25, 2, 1)$$, 'ERR bad_score');
select pg_temp.eq('없는 코트', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 25, 20, 9)$$, 'ERR bad_court');
-- 시작 안 한 경기 → 바로 끝(완료)
select pg_temp.eq('시작 안 한 경기 결과', $$select (r->>'status') || ' ' || (r->>'score_a') || ':' || (r->>'score_b') || ' ' || coalesce(r->>'court', '-') || ' ' || (r->>'played_court') from (select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 25, 20, 1) r) x$$, 'done 25:20 - 1');
select pg_temp.eq('끝난 시각 있음', $$select (finished_at is not null)::text from public.t_live where tournament_id = 'tr1' and match_id = 'g-2'$$, 'true');
select pg_temp.eq('기록 남음(도우미)', $$select action || ' ' || score_a || ':' || score_b || ' ' || by_role from public.t_score_log where tournament_id = 'tr1' and match_id = 'g-2'$$, 'finish 25:20 operator');
select pg_temp.eq('대회 진행 중으로', $$select status from public.tournaments where id = 'tr1'$$, 'live');
select pg_temp.eq('이미 끝난 경기는 점수 고치기로', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 25, 10, 1)$$, 'ERR already_done');
-- 12/18 20:45 목표 점수 아래로 끝냄(13:15) — 이긴 팀이 더 높으면 됨
select pg_temp.eq('목표 아래 13:15로 끝', $$select (r->>'status') || ' ' || (r->>'score_a') || ':' || (r->>'score_b') from (select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-1', 13, 15, 2) r) x$$, 'done 13:15');
delete from public.t_live where tournament_id = 'tr1' and match_id = 'g-1';
-- 진행 중(태블릿이 꺼짐) → 그 점수로 끝, 코트는 처음 코트 그대로
insert into public.t_live (tournament_id, match_id, status, court, played_court, score_a, score_b, version) values ('tr1', 'g-1', 'playing', 2, 2, 8, 9, 5);
select pg_temp.eq('진행 중 경기 결과', $$select (r->>'status') || ' ' || (r->>'score_a') || ':' || (r->>'score_b') || ' ' || coalesce(r->>'court', '-') || ' ' || (r->>'played_court') || ' v' || (r->>'version') from (select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-1', 18, 25, 1) r) x$$, 'done 18:25 - 2 v6');
-- 예약만 된 경기 → 예약 코트가 경기 코트
insert into public.t_live (tournament_id, match_id, status, court, score_a, score_b) values ('tr1', 'g-3', 'reserved', 2, 0, 0);
select pg_temp.eq('예약된 경기 결과', $$select (r->>'status') || ' ' || coalesce(r->>'court', '-') || ' ' || (r->>'played_court') from (select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-3', 25, 0, null) r) x$$, 'done - 2');
update public.tournaments set status = 'draft' where id = 'tr1';
select pg_temp.eq('공개 안 된 대회', $$select public.t_staff_result('aaaaaaaa-0000-0000-0000-0000000000a3', 'tr1', 'g-2', 25, 20, 1)$$, 'ERR not_open');
rollback;
