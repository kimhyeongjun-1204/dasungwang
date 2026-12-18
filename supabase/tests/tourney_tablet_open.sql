-- 심판 태블릿 PIN 없이 열기 (2026-12-18 16:36 김형준 "심판 태블릿 로그인 핀 없애줘") — 대회 당일(한국 날짜, 공개·진행 중)에만
-- → psql -qAt -d <db> < supabase/tests/tourney_tablet_open.sql. begin … rollback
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
delete from public.tournaments where status in ('published', 'live');
insert into public.tournaments (id, name, date, status, courts, setup, rev) values
 ('to1', '어제 대회', ((now() at time zone 'Asia/Seoul')::date - 1), 'published', '{1}', '{"groups":[],"entrants":[],"teams":[],"matches":[]}', 1),
 ('to2', '오늘 초안', ((now() at time zone 'Asia/Seoul')::date), 'draft', '{1}', '{"groups":[],"entrants":[],"teams":[],"matches":[]}', 1);
select pg_temp.eq('대회 날이 아니면 막음', $$select public.tablet_open()::text$$, 'ERR not_today');
insert into public.tournaments (id, name, date, status, courts, setup, rev) values
 ('to3', '오늘 대회', ((now() at time zone 'Asia/Seoul')::date), 'published', '{1}', '{"groups":[],"entrants":[],"teams":[],"matches":[]}', 1);
select pg_temp.eq('대회 날이면 열쇠', $$select (public.tablet_open() is not null)::text$$, 'true');
select pg_temp.eq('열쇠는 하루짜리 태블릿 세션', $$select count(*)::text from public.t_tablet_session where expires_at > now() + interval '23 hours' and expires_at <= now() + interval '1 day'$$, '1');
select pg_temp.eq('익명도 부를 수 있음', $$select has_function_privilege('anon', 'public.tablet_open()', 'execute')::text$$, 'true');
rollback;
