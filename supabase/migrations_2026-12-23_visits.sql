-- 접속 기록 (2026-12-23 김형준 "나만, 오늘 몇명 접속했는지, 어떤 화면 봤는지")
-- 하루 · 회원 · 화면마다 한 줄. 표는 밖에서 못 읽고, 보기(visit_report)는 앱 만든 사람(p006)만. 화면은 인원수로만 돌려줌. 90일 지나면 지움
create table if not exists public.app_visit (
  day date not null,
  player_id text not null,
  screen text not null,
  n int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, player_id, screen)
);
alter table public.app_visit enable row level security;
revoke all on public.app_visit from anon, authenticated;

create or replace function public.visit_log(token uuid, p_screen text) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token);
begin
  if pid is null then raise exception 'unauthorized'; end if;
  if p_screen is null or p_screen not in ('home', 'week', 'rank', 'plan', 'me', 'admin', 'records', 'my', 'ddb', 'ddb_review', 'ddb_myreview', 'wrap', 'wrap_vs') then raise exception 'bad_screen'; end if;
  insert into public.app_visit as v (day, player_id, screen) values (public.kst_today(), pid, p_screen)
    on conflict (day, player_id, screen) do update set n = v.n + 1, last_at = now();
  delete from public.app_visit where day < public.kst_today() - 90;
end $$;

create or replace function public.visit_report(token uuid, d date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.member_check(token) is distinct from 'p006' then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'day', d,
    'people', (select count(distinct v.player_id) from public.app_visit v where v.day = d),
    'list', coalesce((select jsonb_agg(jsonb_build_object('p', x.player_id, 'first', x.f, 'last', x.l) order by x.l desc, x.player_id)
                        from (select v.player_id, min(v.first_at) f, max(v.last_at) l from public.app_visit v where v.day = d group by v.player_id) x), '[]'::jsonb),
    'screens', coalesce((select jsonb_agg(jsonb_build_object('s', x.screen, 'people', x.c) order by x.c desc, x.screen)
                           from (select v.screen, count(*) c from public.app_visit v where v.day = d group by v.screen) x), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object('d', g.t::date, 'people', (select count(distinct v.player_id) from public.app_visit v where v.day = g.t::date)) order by g.t)
               from generate_series(d - 6, d, interval '1 day') g(t)));
end $$;

revoke all on function public.visit_log(uuid, text), public.visit_report(uuid, date) from public;
grant execute on function public.visit_log(uuid, text), public.visit_report(uuid, date) to anon, authenticated;
