-- 심판 태블릿 PIN 없이 열기 (2026-12-18 16:36 김형준 "심판 태블릿 로그인 핀 없애줘")
-- 대회 당일(한국 날짜에 공개·진행 중인 대회가 있을 때)만 PIN 없이 태블릿 열쇠(하루짜리)를 줌. 다른 날은 not_today → 앱이 예전 PIN 화면을 보여 줌
-- 열쇠로 할 수 있는 건 tablet_login과 같음(t_action의 시작·점수·끝내기만)
create or replace function public.tablet_open() returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if not exists (select 1 from public.tournaments x where x.status in ('published', 'live') and x.date = (now() at time zone 'Asia/Seoul')::date) then
    raise exception 'not_today';
  end if;
  delete from public.t_tablet_session where expires_at < now();
  insert into public.t_tablet_session (expires_at) values (now() + interval '1 day') returning token into t;
  return t;
end $$;
revoke all on function public.tablet_open() from public;
grant execute on function public.tablet_open() to anon, authenticated;
