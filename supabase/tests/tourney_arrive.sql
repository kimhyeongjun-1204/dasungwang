-- 뚱뚱배 도착 예정 시각(2026-12-17 22:14 김형준 "늦음 몇 시 도착 예정인지 개인이 선택할 수 있게")
-- → psql -qAt -d <db> < supabase/tests/tourney_arrive.sql. 줄마다 'ok 라벨' 또는 'FAIL …'. begin … rollback(실제 DB에서는 돌리지 말 것)
begin;
insert into public.app_state (id, state, rev) values (1, '{}'::jsonb, 1) on conflict (id) do nothing;
update public.app_state set state = jsonb_set(coalesce(state, '{}'::jsonb), '{players}', coalesce(state->'players', '[]'::jsonb) || '[{"id":"q1","name":"큐일","group":"A"},{"id":"q2","name":"큐이","group":"A"}]'::jsonb) where id = 1;
insert into public.member_session (token, player_id, expires_at) values
 ('11111111-0000-0000-0000-0000000000a1', 'q1', now() + interval '1 day'), ('22222222-0000-0000-0000-0000000000a2', 'q2', now() + interval '1 day');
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
-- 내일 대회(q1 참가, q2 아님), 어제 대회(q1 참가)
insert into public.tournaments (id, name, date, status, setup, rev) values
 ('ta1', '내일', ((now() at time zone 'Asia/Seoul')::date + 1), 'published', '{"groups":[],"entrants":[{"id":"e1","player_id":"q1"}],"teams":[],"matches":[]}', 1),
 ('ta0', '어제', ((now() at time zone 'Asia/Seoul')::date - 1), 'published', '{"groups":[],"entrants":[{"id":"e1","player_id":"q1"}],"teams":[],"matches":[]}', 1),
 ('ta2', '초안', ((now() at time zone 'Asia/Seoul')::date + 1), 'draft', '{"groups":[],"entrants":[{"id":"e1","player_id":"q1"}],"teams":[],"matches":[]}', 1);
select pg_temp.eq('로그인 안 함', $$select public.t_member_arrive('12345678-0000-0000-0000-000000000000', 'ta1', '19:00')$$, 'ERR unauthorized');
select pg_temp.eq('참가자 아님', $$select public.t_member_arrive('22222222-0000-0000-0000-0000000000a2', 'ta1', '19:00')$$, 'ERR not_entrant');
select pg_temp.eq('지난 대회', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta0', '19:00')$$, 'ERR past');
select pg_temp.eq('공개 전 대회', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta2', '19:00')$$, 'ERR not_open');
select pg_temp.eq('시각 모양', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '7pm')$$, 'ERR bad_time');
select pg_temp.eq('17:30 전은 안 됨', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '17:00')$$, 'ERR bad_time');
select pg_temp.eq('23:00 뒤는 안 됨', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '23:30')$$, 'ERR bad_time');
select pg_temp.eq('전날에도 알림 → 대회 날 19:00(KST)',
  $$select to_char(public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '19:00') at time zone 'Asia/Seoul', 'HH24:MI')$$, '19:00');
select pg_temp.eq('대회 날짜로 late 저장(본인)', $$select status || ' ' || by_admin || ' ' || to_char(until at time zone 'Asia/Seoul', 'HH24:MI') from public.availability where player_id = 'q1' and week_date = (now() at time zone 'Asia/Seoul')::date + 1$$, 'late false 19:00');
select pg_temp.eq('바꾸기', $$select to_char(public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '20:30') at time zone 'Asia/Seoul', 'HH24:MI')$$, '20:30');
select pg_temp.eq('한 줄만', $$select count(*)::text from public.availability where player_id = 'q1'$$, '1');
select pg_temp.eq('null = 제때 와요(지움)', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', null)::text$$, 'null');
select pg_temp.eq('지워짐', $$select count(*)::text from public.availability where player_id = 'q1'$$, '0');
insert into public.availability (week_date, player_id, status, until, by_admin) values ((now() at time zone 'Asia/Seoul')::date + 1, 'q1', 'out', null, true);
select pg_temp.eq('돼장이 못 옴으로 막으면 본인이 못 바꿈', $$select public.t_member_arrive('11111111-0000-0000-0000-0000000000a1', 'ta1', '19:00')$$, 'ERR admin_locked');
select pg_temp.eq('anon이 부를 수 있음', $$select has_function_privilege('anon', 'public.t_member_arrive(uuid, text, text)', 'execute')::text$$, 'true');
rollback;
