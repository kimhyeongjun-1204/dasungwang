-- 2026-12-01 승부 예측 조별 경기 수를 주마다 바꾸기 (돼장 "이번주 예측 소갈3경기 닭1경기로")
-- schema.sql의 pred_quota_of · prediction_quota · pred_check와 같은 내용. 여러 번 실행해도 됨. 테이블·데이터는 안 바꿈
-- app_state 주(week)에 predQuota({"B":3,"C":1} 같은)가 있으면 그 수로, 없거나 잘못되면 기본 A1·B2·C1로 검사

-- 조별 고를 경기 수 (logic.js weekQuota와 같게, 2026-12-01 돼장 "이번주 예측 소갈3경기 닭1경기로")
-- predQuota가 객체·키는 A/B/C만·값은 0 이상 정수·합 4면 그것(빠진 조 0), 아니면 기본 A1·B2·C1
create or replace function public.pred_quota_of(q jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  d jsonb := '{"A": 1, "B": 2, "C": 1}';
  k text;
  v jsonb;
  sum int := 0;
begin
  if q is null or jsonb_typeof(q) <> 'object' then return d; end if;
  for k, v in select x.key, x.value from jsonb_each(q) x loop
    if not d ? k or jsonb_typeof(v) <> 'number' or (v::text)::numeric < 0 or (v::text)::numeric <> trunc((v::text)::numeric) then return d; end if;
    sum := sum + (v::text)::int;
  end loop;
  if sum <> 4 then return d; end if;
  return jsonb_build_object('A', coalesce((q->>'A')::int, 0), 'B', coalesce((q->>'B')::int, 0), 'C', coalesce((q->>'C')::int, 0));
end $$;

-- 그 주(app_state의 공개된 주)의 조별 경기 수. 그 주가 없거나 predQuota가 없으면 기본
create or replace function public.prediction_quota(d date) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.pred_quota_of((select w->'predQuota' from public.app_state s, jsonb_array_elements(s.state->'weeks') w
                                where s.id = 1 and w->>'date' = to_char(d, 'YYYY-MM-DD') and coalesce(w->>'published', 'true') <> 'false' limit 1));
$$;

-- 검사: bad_mode / bad_player / no_week / bad_count / bad_side / dup_match / bad_match / bad_quota
-- 조별 고정: prediction_quota(그 주 predQuota 또는 기본 캐비어·랍스터(A) 1 · 소갈비·양갈비(B) 2 · 돼지갈비·닭갈비(C) 1).
-- 그 주에 한 조라도 경기 수가 모자라 채울 수 없으면 고정 없이 아무 4경기
create or replace function public.pred_check(p_week date, p_player text, p_mode text, p_picks jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  ids jsonb;
  e jsonb;
  seen text[] := '{}';
  q jsonb := public.prediction_quota(p_week);
  pools jsonb;
  g text;
  need int;
  n int;
  fixed boolean := true;
begin
  if p_mode is null or p_mode not in ('high', 'safe') then raise exception 'bad_mode'; end if;
  if p_player is null or not public.prediction_player_ok(p_player) then raise exception 'bad_player'; end if;
  ids := public.prediction_match_ids(p_week);
  if ids is null then raise exception 'no_week'; end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'array' or jsonb_array_length(p_picks) <> 4 then raise exception 'bad_count'; end if;
  for e in select x.value from jsonb_array_elements(p_picks) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'match') is distinct from 'string' then raise exception 'bad_match'; end if;
    if (e->>'side') is null or (e->>'side') not in ('a', 'b') then raise exception 'bad_side'; end if;
    if (e->>'match') = any(seen) then raise exception 'dup_match'; end if;
    if not ids ? (e->>'match') then raise exception 'bad_match'; end if;
    seen := seen || (e->>'match');
  end loop;
  pools := coalesce(public.prediction_match_pools(p_week), '{}'::jsonb);
  for g, need in select x.key, x.value::int from jsonb_each_text(q) x loop
    select count(*) into n from jsonb_each_text(pools) y where y.value = g;
    if n < need then fixed := false; end if;
  end loop;
  if fixed then
    for g, need in select x.key, x.value::int from jsonb_each_text(q) x loop
      select count(*) into n from jsonb_array_elements(p_picks) z where pools->>(z.value->>'match') = g;
      if n <> need then raise exception 'bad_quota'; end if;
    end loop;
  end if;
end $$;

revoke all on function public.pred_quota_of(jsonb), public.prediction_quota(date), public.pred_check(date, text, text, jsonb) from public, anon, authenticated;

-- 확인: 지금 공개된 주들의 조별 경기 수(predQuota 없으면 기본)
select w->>'date' as week, public.prediction_quota((w->>'date')::date) as quota
  from public.app_state s, jsonb_array_elements(s.state->'weeks') w where s.id = 1 order by 1 desc limit 3;
