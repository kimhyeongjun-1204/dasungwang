-- 뚱뚱배 우승 예측 마감 = 대회 날 17:30(KST) (2026-12-16 16:20 김형준 "마감을 금요일 17:30으로 설정")
-- 전에는 첫 경기 시작(t_live playing/done)이 마감이라, 대회 전 점수판을 시험해 보면 예측이 닫혔음.
-- t_pred_closed를 쓰는 t_pred_submit·t_pred_board는 그대로(함수 하나만 바뀜). 여러 번 돌려도 같음.
create or replace function public.t_pred_deadline(p_tid text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select ((t.date::text || ' 17:30')::timestamp at time zone 'Asia/Seoul') from public.tournaments t where t.id = p_tid
$$;
create or replace function public.t_pred_closed(p_tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(now() >= public.t_pred_deadline(p_tid), true)
$$;
revoke all on function public.t_pred_deadline(text), public.t_pred_closed(text) from public, anon, authenticated;
