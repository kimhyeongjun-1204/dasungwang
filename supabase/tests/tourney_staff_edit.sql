-- 도우미 점수 고치기(목표 점수 아래도) — begin … rollback
begin;
insert into public.admin_session (token, expires_at, role) values ('aaaaaaaa-0000-0000-0000-0000000000e1', now() + interval '1 day', 'operator');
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
insert into public.tournaments (id, name, date, status, courts, setup, rev) values ('te1', '시험', current_date, 'live', '{1}',
 '{"groups":[{"id":"g","name":"소갈비","format":"league","target":21,"court":1}],"entrants":[],"teams":[{"id":"t1","group":"g","e":[]},{"id":"t2","group":"g","e":[]}],
   "matches":[{"id":"g-1","group":"g","no":1,"a":"t1","b":"t2","target":21},{"id":"g-2","group":"g","no":2,"a":"t1","b":"t2","target":21}]}', 1);
insert into public.t_live (tournament_id, match_id, status, court, played_court, score_a, score_b, version) values ('te1', 'g-1', 'done', null, 1, 21, 14, 7), ('te1', 'g-2', 'playing', 1, 1, 3, 2, 4);
select pg_temp.eq('로그인 없음', $$select public.t_staff_edit('12345678-0000-0000-0000-000000000000', 'te1', 'g-1', 15, 14)$$, 'ERR unauthorized');
select pg_temp.eq('비기면 막음', $$select public.t_staff_edit('aaaaaaaa-0000-0000-0000-0000000000e1', 'te1', 'g-1', 14, 14)$$, 'ERR bad_score');
select pg_temp.eq('목표 넘음', $$select public.t_staff_edit('aaaaaaaa-0000-0000-0000-0000000000e1', 'te1', 'g-1', 22, 14)$$, 'ERR bad_score');
select pg_temp.eq('끝나지 않은 경기', $$select public.t_staff_edit('aaaaaaaa-0000-0000-0000-0000000000e1', 'te1', 'g-2', 15, 14)$$, 'ERR not_done');
select pg_temp.eq('15:14로 고침', $$select (r->>'status') || ' ' || (r->>'score_a') || ':' || (r->>'score_b') || ' v' || (r->>'version') from (select public.t_staff_edit('aaaaaaaa-0000-0000-0000-0000000000e1', 'te1', 'g-1', 15, 14) r) x$$, 'done 15:14 v8');
select pg_temp.eq('기록', $$select action || ' ' || score_a || ':' || score_b || ' ' || by_role from public.t_score_log where tournament_id = 'te1'$$, 'edit 15:14 operator');
rollback;
