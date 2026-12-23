-- 접속 기록 (2026-12-23 11:58 김형준 "나만, 오늘 몇명 접속했는지, 어떤 화면 봤는지")
-- → psql -qAt -d <db> < supabase/tests/visits.sql. begin … rollback
begin;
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
delete from public.app_visit;
insert into public.app_state (id, state) values (1, '{"players":[]}') on conflict (id) do nothing;
update public.app_state set state = jsonb_set(state, '{players}', '[{"id":"p006","name":"가"},{"id":"p005","name":"나"},{"id":"p007","name":"다"}]') where id = 1;
insert into public.member_session (token, player_id, expires_at) values
 ('00000000-0000-0000-0000-000000000006', 'p006', now() + interval '1 day'), ('00000000-0000-0000-0000-000000000005', 'p005', now() + interval '1 day'), ('00000000-0000-0000-0000-000000000007', 'p007', now() + interval '1 day');
select pg_temp.eq('로그인 안 하면 안 남김', $$select public.visit_log('00000000-0000-0000-0000-0000000000ff', 'home')::text$$, 'ERR unauthorized');
select pg_temp.eq('모르는 화면 이름은 거절', $$select public.visit_log('00000000-0000-0000-0000-000000000005', 'x<script>')::text$$, 'ERR bad_screen');
select pg_temp.got($$select public.visit_log('00000000-0000-0000-0000-000000000005', 'home')::text$$) where false;
do $$ begin
  perform public.visit_log('00000000-0000-0000-0000-000000000005', 'home');
  perform public.visit_log('00000000-0000-0000-0000-000000000005', 'home');
  perform public.visit_log('00000000-0000-0000-0000-000000000005', 'wrap');
  perform public.visit_log('00000000-0000-0000-0000-000000000007', 'home');
end $$;
select pg_temp.eq('같은 날 같은 화면은 한 줄, 횟수만 늘림', $$select count(*) || '/' || sum(n) from public.app_visit$$, '3/4');
insert into public.app_visit (day, player_id, screen, n, first_at, last_at) values (public.kst_today() - 1, 'p006', 'home', 1, now(), now()), (public.kst_today() - 91, 'p006', 'home', 1, now(), now()), (public.kst_today() - 90, 'p006', 'home', 1, now(), now());
do $$ begin perform public.visit_log('00000000-0000-0000-0000-000000000007', 'my'); end $$;
select pg_temp.eq('90일 지난 줄은 지움', $$select string_agg((public.kst_today() - day)::text, ',' order by day) from public.app_visit where player_id = 'p006'$$, '90,1');
select pg_temp.eq('돼장도 못 봄', $$select public.visit_report('00000000-0000-0000-0000-000000000005', public.kst_today())::text$$, 'ERR forbidden');
select pg_temp.eq('로그인 없이 못 봄', $$select public.visit_report(null, public.kst_today())::text$$, 'ERR forbidden');
select pg_temp.eq('오늘 인원', $$select public.visit_report('00000000-0000-0000-0000-000000000006', public.kst_today()) ->> 'people'$$, '2');
select pg_temp.eq('화면은 인원수만(많은 순), 이름 없음', $$select public.visit_report('00000000-0000-0000-0000-000000000006', public.kst_today()) ->> 'screens'$$, '[{"s": "home", "people": 2}, {"s": "my", "people": 1}, {"s": "wrap", "people": 1}]');
select pg_temp.eq('명단은 회원과 처음·마지막 시각만', $$select string_agg(distinct k, ',' order by k) from jsonb_array_elements(public.visit_report('00000000-0000-0000-0000-000000000006', public.kst_today()) -> 'list') x, jsonb_object_keys(x) k$$, 'first,last,p');
select pg_temp.eq('최근 7일은 빈 날도 0', $$select jsonb_path_query_array(public.visit_report('00000000-0000-0000-0000-000000000006', public.kst_today()), '$.days[*].people')::text$$, '[0, 0, 0, 0, 0, 1, 2]');
select pg_temp.eq('표는 밖에서 못 읽음', $$select has_table_privilege('anon', 'public.app_visit', 'select') || '/' || has_table_privilege('authenticated', 'public.app_visit', 'select')$$, 'false/false');
rollback;
