-- 뚱뚱배 도착 예정 시각 (2026-12-17 22:14 김형준 "늦음 레슨은 => 그냥 늦음 몇 시 도착 예정인지 개인이 선택할 수 있게")
-- 대회 참가자 본인(회원 로그인)이 대회 날 도착 예정 시각을 미리(전날도) 알림.
-- availability(그 대회 날짜)에 late + until로 저장 → 경기 진행·태블릿이 그 시각까지 '지금 못 함'으로 봄(이미 있는 늦음 처리 그대로)
-- p_at: 'HH:MM'(KST, 대회 날 17:30~23:00) / null = 제때 와요(늦음 지움). 돼장이 '못 옴'으로 막은 건 못 바꿈. 여러 번 돌려도 같음.
create or replace function public.t_member_arrive(token uuid, p_tid text, p_at text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); d date; st text; s jsonb; cur public.availability%rowtype; u timestamptz;
begin
  if pid is null then raise exception 'unauthorized'; end if;
  select t.date, t.status, t.setup into d, st, s from public.tournaments t where t.id = p_tid;
  if st is null or st not in ('published', 'live') then raise exception 'not_open'; end if;
  if d < (now() at time zone 'Asia/Seoul')::date then raise exception 'past'; end if;
  if not exists (select 1 from jsonb_array_elements(s->'entrants') e where e->>'player_id' = pid) then raise exception 'not_entrant'; end if;
  select * into cur from public.availability a where a.week_date = d and a.player_id = pid for update;
  if found and cur.by_admin and cur.status = 'out' then raise exception 'admin_locked'; end if;
  if p_at is null then
    delete from public.availability a where a.week_date = d and a.player_id = pid and a.status = 'late';
    return null;
  end if;
  if p_at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad_time'; end if;
  u := (d::text || ' ' || p_at)::timestamp at time zone 'Asia/Seoul';
  if u < (d::text || ' 17:30')::timestamp at time zone 'Asia/Seoul' or u > (d::text || ' 23:00')::timestamp at time zone 'Asia/Seoul' then raise exception 'bad_time'; end if;
  insert into public.availability as a (week_date, player_id, status, until, by_admin, updated_at)
    values (d, pid, 'late', u, false, now())
    on conflict (week_date, player_id) do update set status = 'late', until = excluded.until, by_admin = false, updated_at = now();
  return u;
end $$;
revoke all on function public.t_member_arrive(uuid, text, text) from public;
grant execute on function public.t_member_arrive(uuid, text, text) to anon, authenticated;
