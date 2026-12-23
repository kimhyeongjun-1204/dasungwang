-- 다승왕 앱 DB (Supabase SQL Editor에 통째로 붙여 넣고 Run). 여러 번 실행해도 안전.
-- 읽기: anon은 app_state SELECT만. 쓰기: 아래 SECURITY DEFINER 함수로만.

create extension if not exists pgcrypto with schema extensions;

-- ---------- 테이블 ----------
create table if not exists public.app_state (
  id int primary key default 1 check (id = 1),
  state jsonb not null,
  rev int not null default 1,
  saved_at timestamptz not null default now()
);

create table if not exists public.admin_secret (
  id int primary key default 1 check (id = 1),
  pin_hash text not null
);

create table if not exists public.admin_session (
  token uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null
);
-- 진행 PIN(2026-11-20): 세션에 역할. admin=돼장(전부), operator=진행 도우미(경기 진행 화면만). 아래 admin_check가 role을 쓰므로 먼저 만듦
alter table public.admin_session add column if not exists role text not null default 'admin';
alter table public.admin_secret add column if not exists op_pin_hash text;

-- ---------- 권한 ----------
alter table public.app_state enable row level security;
alter table public.admin_secret enable row level security;
alter table public.admin_session enable row level security;

revoke all on public.app_state, public.admin_secret, public.admin_session from anon, authenticated;
grant select on public.app_state to anon, authenticated;

drop policy if exists app_state_read on public.app_state;
create policy app_state_read on public.app_state for select to anon, authenticated using (true);
-- admin_* 테이블은 정책이 없으므로 RLS가 켜진 상태에서 anon은 아무것도 못 봄 (권한도 회수)

-- ---------- 함수 ----------
-- PIN이 맞으면 30일 토큰, 틀리면 null (로그인 실패 잠금은 운영 판단으로 쓰지 않음)
create or replace function public.admin_login(pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  h text;
  t uuid;
begin
  select pin_hash into h from public.admin_secret where id = 1;
  if h is null then raise exception 'no_pin'; end if;
  if pin is null or crypt(pin, h) <> h then return null; end if;
  delete from public.admin_session where expires_at < now();
  insert into public.admin_session (expires_at) values (now() + interval '30 days') returning token into t;
  return t;
end $$;

create or replace function public.admin_check(token uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from public.admin_session s where s.token = admin_check.token and s.expires_at > now() and s.role = 'admin');
$$;

create or replace function public.admin_logout(token uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.admin_session s where s.token = admin_logout.token;
$$;

create or replace function public.save_state(token uuid, new_state jsonb, expected_rev int) returns int
language plpgsql security definer set search_path = public as $$
declare
  cur int;
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if new_state is null or jsonb_typeof(new_state) <> 'object' then raise exception 'bad_state'; end if;
  if pg_column_size(new_state) > 1000000 then raise exception 'too_large'; end if;
  select rev into cur from public.app_state where id = 1 for update;
  if cur is null or cur <> expected_rev then raise exception 'stale_rev'; end if;
  update public.app_state
    -- 괄호 필수: '-'가 '#-'보다 우선순위가 높아서 괄호가 없으면 '{settings,pin}' - 'rev'부터 계산하려다 에러
    set state = ((new_state #- '{settings,pin}'::text[]) - 'rev'::text) - 'savedAt'::text, rev = cur + 1, saved_at = now()
    where id = 1;
  return cur + 1;
end $$;

create or replace function public.change_pin(token uuid, old_pin text, new_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  h text;
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if new_pin !~ '^[0-9]{4}$' then raise exception 'bad_new_pin'; end if;
  select pin_hash into h from public.admin_secret where id = 1 for update;
  if h is null or old_pin is null or crypt(old_pin, h) <> h then raise exception 'bad_pin'; end if;
  -- 진행 PIN과 같으면 PIN 칸에서 구분이 안 됨
  if exists (select 1 from public.admin_secret a where a.id = 1 and a.op_pin_hash is not null and crypt(new_pin, a.op_pin_hash) = a.op_pin_hash) then raise exception 'same_as_operator'; end if;
  update public.admin_secret set pin_hash = crypt(new_pin, gen_salt('bf', 8)) where id = 1;
  -- 다른 기기의 관리자 로그인은 끊고 지금 기기만 유지
  delete from public.admin_session s where s.token <> change_pin.token;
end $$;

-- SQL Editor에서만 쓰는 PIN 설정 (anon 호출 불가). 예: select public.set_admin_pin('1234');
create or replace function public.set_admin_pin(new_pin text) returns text
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new_pin !~ '^[0-9]{4}$' then raise exception 'PIN은 숫자 4자리'; end if;
  insert into public.admin_secret (id, pin_hash) values (1, crypt(new_pin, gen_salt('bf', 8)))
    on conflict (id) do update set pin_hash = excluded.pin_hash;
  delete from public.admin_session;
  return 'PIN 설정 완료';
end $$;

-- 예전 버전의 로그인 실패 잠금 테이블 정리
drop table if exists public.admin_login_guard;

-- ---------- 돼장 요청(Claude) 하루 사용 횟수 ----------
create table if not exists public.ai_usage (
  day date primary key,
  count int not null default 0
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Edge Function 'rematch'가 Claude를 부르기 전에 호출: 관리자 토큰 확인 + 오늘(한국 시간) 횟수 1 증가, 넘으면 ai_limit
create or replace function public.ai_take(token uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'Asia/Seoul')::date;
  n int;
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  insert into public.ai_usage (day, count) values (d, 1)
    on conflict (day) do update set count = public.ai_usage.count + 1
    returning count into n;
  if n > 20 then raise exception 'ai_limit'; end if;
  return n;
end $$;
revoke all on function public.ai_take(uuid) from public, anon, authenticated;
grant execute on function public.ai_take(uuid) to anon, authenticated;

revoke all on function public.admin_login(text), public.admin_check(uuid), public.admin_logout(uuid),
  public.save_state(uuid, jsonb, int), public.change_pin(uuid, text, text), public.set_admin_pin(text)
  from public, anon, authenticated;
grant execute on function public.admin_login(text), public.admin_check(uuid), public.admin_logout(uuid),
  public.save_state(uuid, jsonb, int), public.change_pin(uuid, text, text)
  to anon, authenticated;

-- ================= 돼블스플랜(승부 예측) =================
-- 예측은 app_state와 따로 저장(app_state는 읽기만). anon은 직접 쓰기 불가, 아래 RPC로만.
-- 점수는 저장하지 않음(앱이 경기 결과로 계산). 마감: 그 주 수요일 17:30 KST (prediction_deadline)
-- verify_db.js용 가짜 주는 2000년·2099년 날짜에만 만들 수 있고, 끝나면 admin_test_purge로 모두 지움

create table if not exists public.predictions (
  week_date date not null,
  player_id text not null,
  mode text not null check (mode in ('high', 'safe')),
  picks jsonb not null,                       -- [{"match":"m0101","side":"a"}, …] 4개
  updated_at timestamptz not null default now(),
  primary key (week_date, player_id)
);
-- 팀별 선택 인원(이름 없음): 인기 픽 실시간용
create table if not exists public.prediction_counts (
  week_date date not null,
  match_id text not null,
  side text not null check (side in ('a', 'b')),
  mode text not null check (mode in ('high', 'safe')),
  n int not null default 0,
  primary key (week_date, match_id, side, mode)
);
-- 체결 피드(이름 없음): 새로 고른 픽 +1, 빠진 픽 -1 (인기 픽 ▲▼ 계산용)
create table if not exists public.prediction_events (
  id bigserial primary key,
  week_date date not null,
  match_id text not null,
  side text not null,
  mode text not null,
  delta smallint not null default 1,
  at timestamptz not null default now()
);
create index if not exists prediction_events_week on public.prediction_events (week_date, id);
-- 마감 시점 비율(종가). close_snapshot이 마감 후 처음 호출될 때 한 번만 채움
create table if not exists public.prediction_close (
  week_date date not null,
  match_id text not null,
  side text not null,
  n int not null,
  total int not null,
  primary key (week_date, match_id, side)
);
-- verify_db.js 전용 가짜 주(경기 id 목록). 실제 주차와 겹치지 않게 2000년·2099년만
create table if not exists public.prediction_test_weeks (
  week_date date primary key check (extract(year from week_date) in (2000, 2099)),
  match_ids jsonb not null
);

alter table public.predictions enable row level security;
alter table public.prediction_counts enable row level security;
alter table public.prediction_events enable row level security;
alter table public.prediction_close enable row level security;
alter table public.prediction_test_weeks enable row level security;
revoke all on public.predictions, public.prediction_counts, public.prediction_events, public.prediction_close, public.prediction_test_weeks
  from anon, authenticated;
revoke all on sequence public.prediction_events_id_seq from anon, authenticated;
grant select on public.predictions, public.prediction_counts, public.prediction_events, public.prediction_close to anon, authenticated;

create or replace function public.prediction_deadline(d date) returns timestamptz
language sql stable set search_path = public as $$
  select (d + time '17:30') at time zone 'Asia/Seoul'
$$;

-- 누가 골랐는지는 마감 후에만 공개
drop policy if exists predictions_read_closed on public.predictions;
create policy predictions_read_closed on public.predictions for select to anon, authenticated
  using (now() >= public.prediction_deadline(week_date));
drop policy if exists prediction_counts_read on public.prediction_counts;
create policy prediction_counts_read on public.prediction_counts for select to anon, authenticated using (true);
drop policy if exists prediction_events_read on public.prediction_events;
create policy prediction_events_read on public.prediction_events for select to anon, authenticated using (true);
drop policy if exists prediction_close_read on public.prediction_close;
create policy prediction_close_read on public.prediction_close for select to anon, authenticated using (true);

-- 그 주 경기 id 목록 (app_state의 공개된 주, 없으면 가짜 주). 읽기만 함
create or replace function public.prediction_match_ids(d date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_agg(m->>'id')
       from public.app_state s,
            jsonb_array_elements(s.state->'weeks') w,
            jsonb_array_elements(coalesce(w->'matches', '[]'::jsonb)) m
      where s.id = 1 and w->>'date' = to_char(d, 'YYYY-MM-DD') and coalesce(w->>'published', 'true') <> 'false'),
    (select t.match_ids from public.prediction_test_weeks t where t.week_date = d));
$$;

-- 그 주 경기 → 조 {"m0101":"A", …} (app_state의 공개된 주, 없으면 가짜 주). 가짜 주가 id 배열이면 조는 ''(조별 고정 없음)
create or replace function public.prediction_match_pools(d date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_object_agg(m->>'id', coalesce(m->>'pool', ''))
       from public.app_state s,
            jsonb_array_elements(s.state->'weeks') w,
            jsonb_array_elements(coalesce(w->'matches', '[]'::jsonb)) m
      where s.id = 1 and w->>'date' = to_char(d, 'YYYY-MM-DD') and coalesce(w->>'published', 'true') <> 'false'),
    (select case when jsonb_typeof(t.match_ids) = 'object' then t.match_ids
                 else (select jsonb_object_agg(x.v, '') from jsonb_array_elements_text(t.match_ids) as x(v)) end
       from public.prediction_test_weeks t where t.week_date = d));
$$;

-- 앱 선수 명단(활동 중)에 있는지
create or replace function public.prediction_player_ok(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_state s, jsonb_array_elements(s.state->'players') p
                  where s.id = 1 and p->>'id' = pid and coalesce(p->>'active', 'true') <> 'false');
$$;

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

-- 저장 + counts 증감 (+ p_log면 바뀐 픽만 이벤트). 한 트랜잭션
create or replace function public.pred_apply(p_week date, p_player text, p_mode text, p_picks jsonb, p_log boolean) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  prev public.predictions%rowtype;
  clean jsonb;
  t timestamptz := now();
begin
  perform pg_advisory_xact_lock(hashtext('pred:' || p_week::text || ':' || p_player));
  select jsonb_agg(jsonb_build_object('match', x.e->>'match', 'side', x.e->>'side') order by x.ord) into clean
    from jsonb_array_elements(p_picks) with ordinality as x(e, ord);
  select * into prev from public.predictions p where p.week_date = p_week and p.player_id = p_player for update;
  if prev.player_id is not null then
    update public.prediction_counts c set n = c.n - 1
      from jsonb_array_elements(prev.picks) o
     where c.week_date = p_week and c.match_id = o->>'match' and c.side = o->>'side' and c.mode = prev.mode;
    if p_log then
      insert into public.prediction_events (week_date, match_id, side, mode, delta, at)
        select p_week, o->>'match', o->>'side', prev.mode, -1, t from jsonb_array_elements(prev.picks) o
         where prev.mode <> p_mode or not clean @> jsonb_build_array(o);
    end if;
  end if;
  insert into public.prediction_counts as c (week_date, match_id, side, mode, n)
    select p_week, x->>'match', x->>'side', p_mode, 1 from jsonb_array_elements(clean) x
    on conflict (week_date, match_id, side, mode) do update set n = c.n + 1;
  if p_log then
    insert into public.prediction_events (week_date, match_id, side, mode, delta, at)
      select p_week, x->>'match', x->>'side', p_mode, 1, t from jsonb_array_elements(clean) x
       where prev.player_id is null or prev.mode <> p_mode or not prev.picks @> jsonb_build_array(x);
  end if;
  insert into public.predictions as p (week_date, player_id, mode, picks, updated_at) values (p_week, p_player, p_mode, clean, t)
    on conflict (week_date, player_id) do update set mode = excluded.mode, picks = excluded.picks, updated_at = excluded.updated_at;
  return t;
end $$;

create or replace function public.pred_remove(p_week date, p_player text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  prev public.predictions%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('pred:' || p_week::text || ':' || p_player));
  select * into prev from public.predictions p where p.week_date = p_week and p.player_id = p_player for update;
  if prev.player_id is null then return false; end if;
  update public.prediction_counts c set n = c.n - 1
    from jsonb_array_elements(prev.picks) o
   where c.week_date = p_week and c.match_id = o->>'match' and c.side = o->>'side' and c.mode = prev.mode;
  delete from public.predictions p where p.week_date = p_week and p.player_id = p_player;
  return true;
end $$;

-- 회원 제출: 마감 전에만 (closed). 마감 전에는 수정 가능(같은 주·같은 사람은 덮어씀)
create or replace function public.submit_prediction(week_date date, player_id text, mode text, picks jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  if now() >= public.prediction_deadline(submit_prediction.week_date) then raise exception 'closed'; end if;
  perform public.pred_check(submit_prediction.week_date, submit_prediction.player_id, submit_prediction.mode, submit_prediction.picks);
  return public.pred_apply(submit_prediction.week_date, submit_prediction.player_id, submit_prediction.mode, submit_prediction.picks, true);
end $$;

-- 돼장: 마감과 무관하게 수정·삭제·전체 보기 (체결 피드에는 안 남김)
create or replace function public.admin_upsert_prediction(token uuid, week_date date, player_id text, mode text, picks jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(admin_upsert_prediction.token) then raise exception 'unauthorized'; end if;
  perform public.pred_check(admin_upsert_prediction.week_date, admin_upsert_prediction.player_id, admin_upsert_prediction.mode, admin_upsert_prediction.picks);
  return public.pred_apply(admin_upsert_prediction.week_date, admin_upsert_prediction.player_id, admin_upsert_prediction.mode, admin_upsert_prediction.picks, false);
end $$;

create or replace function public.admin_delete_prediction(token uuid, week_date date, player_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(admin_delete_prediction.token) then raise exception 'unauthorized'; end if;
  return public.pred_remove(admin_delete_prediction.week_date, admin_delete_prediction.player_id);
end $$;

create or replace function public.admin_list_predictions(token uuid, week_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.admin_check(admin_list_predictions.token) then raise exception 'unauthorized'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('week_date', p.week_date, 'player_id', p.player_id, 'mode', p.mode,
                                                       'picks', p.picks, 'updated_at', p.updated_at) order by p.updated_at), '[]'::jsonb)
            from public.predictions p where p.week_date = admin_list_predictions.week_date);
end $$;

-- 마감 비율 스냅숏: 마감 후 처음 호출될 때 한 번만 채움(이미 있으면 0). 반환: 넣은 행 수
create or replace function public.close_snapshot(week_date date) returns int
language plpgsql security definer set search_path = public as $$
declare
  k int;
begin
  if now() < public.prediction_deadline(close_snapshot.week_date) then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('close:' || close_snapshot.week_date::text));
  if exists (select 1 from public.prediction_close c where c.week_date = close_snapshot.week_date) then return 0; end if;
  insert into public.prediction_close (week_date, match_id, side, n, total)
    select close_snapshot.week_date, x.m, x.s, count(*), sum(count(*)) over (partition by x.m)
      from (select e->>'match' as m, e->>'side' as s
              from public.predictions p, jsonb_array_elements(p.picks) e
             where p.week_date = close_snapshot.week_date) x
     group by x.m, x.s;
  get diagnostics k = row_count;
  return k;
end $$;

-- verify_db.js 전용: 2000년·2099년 가짜 주 만들기(match_ids: id 배열 또는 {id: 조}) / 그 날짜들의 예측 관련 행 전부 지우기
create or replace function public.admin_test_week(token uuid, week_date date, match_ids jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(admin_test_week.token) then raise exception 'unauthorized'; end if;
  if extract(year from admin_test_week.week_date) not in (2000, 2099) then raise exception 'test_date_only'; end if;
  insert into public.prediction_test_weeks as t (week_date, match_ids) values (admin_test_week.week_date, admin_test_week.match_ids)
    on conflict on constraint prediction_test_weeks_pkey do update set match_ids = excluded.match_ids;
end $$;

create or replace function public.admin_test_purge(token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a int; b int; c int; d int; e int;
begin
  if not public.admin_check(admin_test_purge.token) then raise exception 'unauthorized'; end if;
  delete from public.predictions x where extract(year from x.week_date) in (2000, 2099); get diagnostics a = row_count;
  delete from public.prediction_counts x where extract(year from x.week_date) in (2000, 2099); get diagnostics b = row_count;
  delete from public.prediction_events x where extract(year from x.week_date) in (2000, 2099); get diagnostics c = row_count;
  delete from public.prediction_close x where extract(year from x.week_date) in (2000, 2099); get diagnostics d = row_count;
  delete from public.prediction_test_weeks x where extract(year from x.week_date) in (2000, 2099); get diagnostics e = row_count;
  return jsonb_build_object('predictions', a, 'prediction_counts', b, 'prediction_events', c, 'prediction_close', d, 'prediction_test_weeks', e);
end $$;

revoke all on function public.prediction_deadline(date), public.prediction_match_ids(date), public.prediction_match_pools(date), public.prediction_player_ok(text),
  public.pred_quota_of(jsonb), public.prediction_quota(date),
  public.pred_check(date, text, text, jsonb), public.pred_apply(date, text, text, jsonb, boolean), public.pred_remove(date, text),
  public.submit_prediction(date, text, text, jsonb), public.admin_upsert_prediction(uuid, date, text, text, jsonb),
  public.admin_delete_prediction(uuid, date, text), public.admin_list_predictions(uuid, date), public.close_snapshot(date),
  public.admin_test_week(uuid, date, jsonb), public.admin_test_purge(uuid)
  from public, anon, authenticated;
-- prediction_deadline은 RLS 정책(predictions_read_closed)이 anon 권한으로 계산하므로 실행 가능해야 함
grant execute on function public.prediction_deadline(date),
  public.submit_prediction(date, text, text, jsonb), public.admin_upsert_prediction(uuid, date, text, text, jsonb),
  public.admin_delete_prediction(uuid, date, text), public.admin_list_predictions(uuid, date), public.close_snapshot(date),
  public.admin_test_week(uuid, date, jsonb), public.admin_test_purge(uuid)
  to anon, authenticated;

-- Realtime: 인기 픽(counts)과 체결 피드(events) 변경 구독 (이미 등록돼 있으면 건너뜀)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'prediction_counts') then
      alter publication supabase_realtime add table public.prediction_counts;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'prediction_events') then
      alter publication supabase_realtime add table public.prediction_events;
    end if;
  end if;
end $$;

-- ---------- 경기 진행: 자리 비움 (2026-11-20) ----------
-- 늦음(late)·잠시 빠짐/레슨(away, until 지나면 앱이 자동으로 풀린 것으로 봄)·오늘 못 함(out, 돼장만).
-- 회원은 경기날 당일·그 주 참석자만, 본인 이름으로 late/away/here(해제). 이름 확인이 없어서 남이 눌러도 막을 수는 없음 →
-- 돼장이 넣은 out은 회원이 못 바꾸고, 누가 넣었는지(by_admin)·언제(updated_at)를 남김. 코트·결과는 app_state(save_state)에 저장
create table if not exists public.availability (
  week_date date not null,
  player_id text not null,
  status text not null check (status in ('late', 'away', 'out')),
  until timestamptz,
  by_admin boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (week_date, player_id)
);
alter table public.availability enable row level security;
revoke all on public.availability from anon, authenticated;
grant select on public.availability to anon, authenticated;
drop policy if exists availability_read on public.availability;
create policy availability_read on public.availability for select to anon, authenticated using (true);

create or replace function public.avail_attending(d date, pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_state s, jsonb_array_elements(s.state->'weeks') w
                  where s.id = 1 and w->>'date' = d::text and (w->'attendees') ? pid);
$$;

-- 회원(본인): late(분 0~120, 0이면 시각 없이) / away(레슨: 보통 시간 없이 '왔어요'까지, 주면 10~90분) / here(해제)
create or replace function public.set_availability(p_week date, p_player text, p_status text, p_minutes int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  cur public.availability%rowtype;
  u timestamptz;
begin
  if p_week <> (now() at time zone 'Asia/Seoul')::date then raise exception 'not_today'; end if;
  if p_status is null or p_status not in ('late', 'away', 'here') then raise exception 'bad_status'; end if;
  if not public.avail_attending(p_week, p_player) then raise exception 'not_attending'; end if;
  select * into cur from public.availability a where a.week_date = p_week and a.player_id = p_player for update;
  if found and cur.by_admin and cur.status = 'out' then raise exception 'admin_locked'; end if;
  if p_status = 'here' then
    delete from public.availability a where a.week_date = p_week and a.player_id = p_player;
    return null;
  end if;
  if p_status = 'away' and p_minutes is not null and (p_minutes < 10 or p_minutes > 90) then raise exception 'bad_minutes'; end if;   -- 레슨은 시간 없이도 됨(왔어요까지, 2026-11-22)
  if p_status = 'late' and p_minutes is not null and (p_minutes < 0 or p_minutes > 120) then raise exception 'bad_minutes'; end if;
  u := case when coalesce(p_minutes, 0) > 0 then now() + make_interval(mins => p_minutes) end;
  insert into public.availability as a (week_date, player_id, status, until, by_admin, updated_at)
    values (p_week, p_player, p_status, u, false, now())
    on conflict (week_date, player_id) do update set status = excluded.status, until = excluded.until, by_admin = false, updated_at = now();
  return u;
end $$;

-- 돼장: 날짜·상태 제한 없이 (out 포함, here는 해제)
create or replace function public.admin_set_availability(token uuid, p_week date, p_player text, p_status text, p_minutes int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  u timestamptz;
begin
  if public.live_check(admin_set_availability.token) is null then raise exception 'unauthorized'; end if;
  if p_status is null or p_status not in ('late', 'away', 'out', 'here') then raise exception 'bad_status'; end if;
  if p_status = 'here' then
    delete from public.availability a where a.week_date = p_week and a.player_id = p_player;
    return null;
  end if;
  if p_minutes is not null and (p_minutes < 0 or p_minutes > 240) then raise exception 'bad_minutes'; end if;
  u := case when coalesce(p_minutes, 0) > 0 then now() + make_interval(mins => p_minutes) end;
  insert into public.availability as a (week_date, player_id, status, until, by_admin, updated_at)
    values (p_week, p_player, p_status, u, true, now())
    on conflict (week_date, player_id) do update set status = excluded.status, until = excluded.until, by_admin = true, updated_at = now();
  return u;
end $$;

-- ---------- 진행 PIN: 경기 진행만 하는 도우미 (2026-11-20) ----------
-- 돼장이 설정에서 진행 PIN을 정함(관리 PIN과 달라야 함). 도우미 로그인은 계속 유지(365일) — 진행 PIN을 바꾸거나 끄면 모두 끊김
create or replace function public.live_check(token uuid) returns text
language sql stable security definer set search_path = public as $$
  select s.role from public.admin_session s where s.token = live_check.token and s.expires_at > now();
$$;

create or replace function public.operator_login(pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  h text;
  t uuid;
begin
  select op_pin_hash into h from public.admin_secret where id = 1;
  if h is null then raise exception 'no_op_pin'; end if;
  if pin is null or crypt(pin, h) <> h then return null; end if;
  delete from public.admin_session where expires_at < now();
  insert into public.admin_session (expires_at, role) values (now() + interval '365 days', 'operator') returning token into t;
  return t;
end $$;

-- 돼장만. new_pin이 null이면 진행 PIN 끄기. 바꾸거나 끄면 도우미 로그인은 모두 끊김
create or replace function public.set_operator_pin(token uuid, new_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  h text;
begin
  if not public.admin_check(set_operator_pin.token) then raise exception 'unauthorized'; end if;
  if new_pin is not null then
    if new_pin !~ '^[0-9]{4}$' then raise exception 'bad_new_pin'; end if;
    select pin_hash into h from public.admin_secret where id = 1;
    if h is not null and crypt(new_pin, h) = h then raise exception 'same_as_admin'; end if;
  end if;
  update public.admin_secret set op_pin_hash = case when new_pin is null then null else crypt(new_pin, gen_salt('bf', 8)) end where id = 1;
  delete from public.admin_session s where s.role = 'operator';
end $$;

-- 경기 진행 동작: 그 주의 경기 하나만 서버에서 바꿈 (돼장·도우미). logic.js startMatch/finishMatch/cancelMatch/setExtraCourt와 같은 규칙
-- start(p_court: 설정의 고정 코트 번호, 기본 5·6 / 추가 코트를 열었으면 0) / finish(p_side a|b) / cancel / extra_open·extra_close(p_match 무시). 성공하면 새 rev
create or replace function public.live_action(token uuid, p_week date, p_match text, p_action text, p_court int, p_side text) returns int
language plpgsql security definer set search_path = public as $$
declare
  st jsonb;
  cur int;
  wi int;
  mi int;
  m jsonb;
  fixed int[];
  ts text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if public.live_check(live_action.token) is null then raise exception 'unauthorized'; end if;
  if p_action is null or p_action not in ('start', 'finish', 'cancel', 'extra_open', 'extra_close') then raise exception 'bad_action'; end if;
  select state, rev into st, cur from public.app_state where id = 1 for update;
  select (w.ord - 1)::int into wi from jsonb_array_elements(st->'weeks') with ordinality as w(val, ord) where w.val->>'date' = p_week::text limit 1;
  if wi is null then raise exception 'no_week'; end if;
  -- 추가 코트 열기·닫기 (경기가 있으면 못 닫음)
  if p_action in ('extra_open', 'extra_close') then
    if p_action = 'extra_close' and exists (select 1 from jsonb_array_elements(st->'weeks'->wi->'matches') x(val)
        where coalesce(x.val->>'win', '') = '' and x.val->>'court' = '0') then raise exception 'court_busy'; end if;
    update public.app_state set state = jsonb_set(st, array['weeks', wi::text, 'extraCourt'], to_jsonb(p_action = 'extra_open')), rev = cur + 1, saved_at = now() where id = 1;
    return cur + 1;
  end if;
  select (x.ord - 1)::int, x.val into mi, m from jsonb_array_elements(st->'weeks'->wi->'matches') with ordinality as x(val, ord) where x.val->>'id' = p_match limit 1;
  if mi is null then raise exception 'no_match'; end if;
  if p_action = 'start' then
    if coalesce(m->>'win', '') <> '' then raise exception 'already_done'; end if;
    if coalesce(m->>'court', '') <> '' then raise exception 'court_busy'; end if;
    select array_agg(x::int) into fixed from jsonb_array_elements_text(coalesce(st->'settings'->'courts', '[]'::jsonb)) x where x ~ '^[1-9][0-9]?$';
    if fixed is null then fixed := array[5, 6]; end if;
    if p_court is null or not (p_court = any(fixed) or (p_court = 0 and coalesce((st->'weeks'->wi->>'extraCourt')::boolean, false))) then raise exception 'bad_court'; end if;
    if exists (select 1 from jsonb_array_elements(st->'weeks'->wi->'matches') x(val)
                where coalesce(x.val->>'win', '') = '' and (x.val->>'court')::int = p_court) then raise exception 'court_busy'; end if;
    if exists (select 1 from jsonb_array_elements(st->'weeks'->wi->'matches') x(val), jsonb_array_elements_text((x.val->'a') || (x.val->'b')) p(pid)
                where coalesce(x.val->>'win', '') = '' and coalesce(x.val->>'court', '') <> ''
                  and p.pid in (select jsonb_array_elements_text((m->'a') || (m->'b')))) then raise exception 'player_busy'; end if;
    m := m || jsonb_build_object('court', p_court, 'startedAt', ts);
  elsif p_action = 'finish' then
    if coalesce(m->>'win', '') <> '' then raise exception 'already_done'; end if;
    if coalesce(m->>'court', '') = '' then raise exception 'not_on_court'; end if;
    if p_side is null or p_side not in ('a', 'b') then raise exception 'bad_side'; end if;
    m := m || jsonb_build_object('win', p_side, 'endedAt', ts, 'court', null);
  else
    if coalesce(m->>'court', '') = '' then raise exception 'not_on_court'; end if;
    m := m || jsonb_build_object('court', null, 'startedAt', null);
  end if;
  update public.app_state set state = jsonb_set(st, array['weeks', wi::text, 'matches', mi::text], m), rev = cur + 1, saved_at = now() where id = 1;
  return cur + 1;
end $$;

revoke all on function public.live_check(uuid), public.operator_login(text), public.set_operator_pin(uuid, text),
  public.live_action(uuid, date, text, text, int, text) from public;
grant execute on function public.live_check(uuid), public.operator_login(text), public.set_operator_pin(uuid, text),
  public.live_action(uuid, date, text, text, int, text) to anon, authenticated;

revoke all on function public.avail_attending(date, text) from public, anon, authenticated;
grant execute on function public.set_availability(date, text, text, int), public.admin_set_availability(uuid, date, text, text, int)
  to anon, authenticated;

-- Realtime: 자리 비움, 그리고 돼장이 저장한 상태(app_state: 코트·결과)를 회원 화면이 새로고침 없이 받게
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'availability') then
      alter publication supabase_realtime add table public.availability;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_state') then
      alter publication supabase_realtime add table public.app_state;
    end if;
  end if;
end $$;

-- 웹 푸시 (2026-11-23): 경기가 코트에 들어가면 그 경기 4명과 그 경기를 예측한 사람에게 알림
-- push_subs: 기기마다 하나(endpoint). 기기 주소·키는 아무도 못 읽음(RLS, 권한 없음) → 보낼 때만 push_targets가 돼장·도우미 토큰으로 꺼냄
create table if not exists public.push_subs (
  endpoint text primary key,
  player_id text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;
create index if not exists push_subs_player on public.push_subs (player_id);
-- 같은 경기 같은 시작(startedAt)에는 한 번만 보냄 (두 사람이 동시에 눌러도, 다시 불러도)
create table if not exists public.push_log (
  match_id text not null,
  started_at text not null,
  sent_at timestamptz not null default now(),
  primary key (match_id, started_at)
);
alter table public.push_log enable row level security;
revoke all on public.push_log from anon, authenticated;

-- 회원: 내 이름으로 이 기기 구독(같은 기기면 이름만 바뀜)
create or replace function public.push_subscribe(p_player text, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_player is null or not public.prediction_player_ok(p_player) then raise exception 'bad_player'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'bad_endpoint'; end if;
  if p_p256dh is null or p_auth is null or length(p_p256dh) > 200 or length(p_auth) > 100 then raise exception 'bad_key'; end if;
  insert into public.push_subs as s (endpoint, player_id, p256dh, auth) values (p_endpoint, p_player, p_p256dh, p_auth)
    on conflict (endpoint) do update set player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs s where s.endpoint = p_endpoint;
$$;

-- Edge Function notify 전용: 이번 시작에 보낼 기기 목록. kind는 player(경기 4명) / predictor(그 경기를 예측한 사람, 선수 본인 제외)
create or replace function public.push_targets(token uuid, p_week date, p_match text)
returns table (endpoint text, p256dh text, auth text, kind text, court int, team_a text, team_b text)
language plpgsql security definer set search_path = public as $$
declare
  st jsonb;
  m jsonb;
  ps text[];
  nm jsonb;
  ta text;
  tb text;
  k int;
begin
  if public.live_check(push_targets.token) is null then raise exception 'unauthorized'; end if;
  select s.state into st from public.app_state s where s.id = 1;
  select x.val into m from jsonb_array_elements(st->'weeks') w(val), jsonb_array_elements(w.val->'matches') x(val)
   where w.val->>'date' = p_week::text and x.val->>'id' = p_match limit 1;
  if m is null then raise exception 'no_match'; end if;
  if coalesce(m->>'win', '') <> '' or coalesce(m->>'court', '') = '' or coalesce(m->>'startedAt', '') = '' then raise exception 'not_on_court'; end if;
  delete from public.push_log l where l.sent_at < now() - interval '30 days';
  insert into public.push_log (match_id, started_at) values (p_week::text || '/' || p_match, m->>'startedAt') on conflict do nothing;
  get diagnostics k = row_count;
  if k = 0 then return; end if;
  select coalesce(jsonb_object_agg(p->>'id', p->>'name'), '{}'::jsonb) into nm from jsonb_array_elements(st->'players') p;
  select array_agg(x) into ps from jsonb_array_elements_text((m->'a') || (m->'b')) x;
  select string_agg(coalesce(nm->>x, '?'), '·' order by o) into ta from jsonb_array_elements_text(m->'a') with ordinality t(x, o);
  select string_agg(coalesce(nm->>x, '?'), '·' order by o) into tb from jsonb_array_elements_text(m->'b') with ordinality t(x, o);
  return query
    select s.endpoint, s.p256dh, s.auth, 'player'::text, (m->>'court')::int, ta, tb
      from public.push_subs s where s.player_id = any(ps)
    union all
    select s.endpoint, s.p256dh, s.auth, 'predictor'::text, (m->>'court')::int, ta, tb
      from public.push_subs s
     where not (s.player_id = any(ps))
       and exists (select 1 from public.predictions p, jsonb_array_elements(p.picks) e
                    where p.week_date = p_week and p.player_id = s.player_id and e->>'match' = p_match);
end $$;

-- Edge Function notify 전용: 푸시 서버가 없다고 한(404·410) 기기 지우기
create or replace function public.push_gone(token uuid, p_endpoints text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  k int;
begin
  if public.live_check(push_gone.token) is null then raise exception 'unauthorized'; end if;
  delete from public.push_subs s where s.endpoint = any(p_endpoints);
  get diagnostics k = row_count;
  return k;
end $$;

revoke all on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text),
  public.push_targets(uuid, date, text), public.push_gone(uuid, text[]) from public;
grant execute on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text),
  public.push_targets(uuid, date, text), public.push_gone(uuid, text[]) to anon, authenticated;

-- ---------- 회원 로그인: 조 → 이름 → 비밀번호 4자리 (2026-11-26) ----------
-- 처음 고른 이름이면 비밀번호를 만들고(두 번 입력은 앱에서), 이미 있으면 그 비밀번호로만 들어옴. 이름 바꾸기는 없음.
-- 5번 틀리면 10분 잠금. 잊으면 돼장이 초기화(그 회원의 모든 기기 로그인도 끊김). 비밀번호는 bcrypt 해시로만 저장
create table if not exists public.member_pin (
  player_id text primary key,
  pin_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
create table if not exists public.member_session (
  token uuid primary key default gen_random_uuid(),
  player_id text not null,
  expires_at timestamptz not null
);
create index if not exists member_session_player on public.member_session (player_id);
alter table public.member_pin enable row level security;
alter table public.member_session enable row level security;
revoke all on public.member_pin, public.member_session from anon, authenticated;

create or replace function public.member_has_pin(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.member_pin m where m.player_id = pid);
$$;

create or replace function public.member_new_session(pid text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  delete from public.member_session where expires_at < now();
  insert into public.member_session (player_id, expires_at) values (pid, now() + interval '365 days') returning token into t;
  return t;
end $$;
revoke all on function public.member_new_session(text) from public, anon, authenticated;

create or replace function public.member_set_pin(pid text, pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.prediction_player_ok(pid) then raise exception 'bad_player'; end if;
  if pin is null or pin !~ '^[0-9]{4}$' then raise exception 'bad_pin'; end if;
  insert into public.member_pin (player_id, pin_hash) values (pid, crypt(pin, gen_salt('bf', 8))) on conflict (player_id) do nothing;
  if not found then raise exception 'pin_exists'; end if;
  return public.member_new_session(pid);
end $$;

-- 결과: {"token": …} / {"error":"wrong","left":남은 횟수} / {"error":"locked","until":…}. 틀린 횟수를 남겨야 해서 오류 대신 값으로 돌려줌
create or replace function public.member_login(pid text, pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r public.member_pin%rowtype;
begin
  if not public.prediction_player_ok(pid) then raise exception 'bad_player'; end if;
  select * into r from public.member_pin m where m.player_id = pid for update;
  if not found then raise exception 'no_pin'; end if;
  if r.locked_until is not null and r.locked_until > now() then return jsonb_build_object('error', 'locked', 'until', r.locked_until); end if;
  if pin is null or crypt(pin, r.pin_hash) <> r.pin_hash then
    if r.fails + 1 >= 5 then
      update public.member_pin set fails = 0, locked_until = now() + interval '10 minutes' where player_id = pid;
      return jsonb_build_object('error', 'locked', 'until', now() + interval '10 minutes');
    end if;
    update public.member_pin set fails = r.fails + 1 where player_id = pid;
    return jsonb_build_object('error', 'wrong', 'left', 5 - (r.fails + 1));
  end if;
  update public.member_pin set fails = 0, locked_until = null where player_id = pid;
  return jsonb_build_object('token', public.member_new_session(pid));
end $$;

-- 토큰 → 회원 id (만료·초기화·쉬는 회원이면 null)
create or replace function public.member_check(token uuid) returns text
language sql stable security definer set search_path = public as $$
  select s.player_id from public.member_session s
   where s.token = member_check.token and s.expires_at > now() and public.prediction_player_ok(s.player_id);
$$;

create or replace function public.member_change_pin(token uuid, old_pin text, new_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare pid text := public.member_check(token); h text;
begin
  if pid is null then raise exception 'unauthorized'; end if;
  select pin_hash into h from public.member_pin where player_id = pid;
  if h is null or old_pin is null or crypt(old_pin, h) <> h then raise exception 'wrong_pin'; end if;
  if new_pin is null or new_pin !~ '^[0-9]{4}$' then raise exception 'bad_pin'; end if;
  update public.member_pin set pin_hash = crypt(new_pin, gen_salt('bf', 8)), fails = 0, locked_until = null, updated_at = now() where player_id = pid;
end $$;

create or replace function public.member_logout(token uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.member_session s where s.token = member_logout.token;
$$;

-- 돼장(admin)만: 비밀번호를 만든 회원 id 목록 / 초기화
create or replace function public.admin_member_pins(token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  return coalesce((select jsonb_agg(player_id order by player_id) from public.member_pin), '[]'::jsonb);
end $$;

create or replace function public.admin_reset_member_pin(token uuid, pid text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  delete from public.admin_session a where a.player_id = pid;   -- 그 회원 로그인으로 받은 관리 열쇠도 끊음 (회원 역할, 2026-11-27)
  delete from public.member_session s where s.player_id = pid;
  delete from public.member_pin m where m.player_id = pid;
  return found;
end $$;

-- ---------- 회원 역할: 돼장·진행 도우미를 회원 로그인으로 (2026-11-27) ----------
-- 관리 PIN 입력을 없앰(김형준 "다승왕 관리 핀 입력 지우고"). 돼장(admin) 회원이 로그인하면 관리 열쇠(admin_session, 30일)를 받고,
-- 진행 도우미(operator)는 돼장이 회원 중에서 지정. 열쇠에 회원 id를 붙여 두고 해제·비밀번호 초기화 때 바로 끊음.
-- 예전 admin_login·operator_login(PIN) 함수는 앱에서 안 부르지만 비상용으로 남김
create table if not exists public.club_role (
  player_id text primary key,
  role text not null check (role in ('admin', 'operator')),
  updated_at timestamptz not null default now()
);
alter table public.club_role enable row level security;
revoke all on public.club_role from anon, authenticated;
insert into public.club_role (player_id, role) values ('p005', 'admin'), ('p006', 'admin') on conflict (player_id) do nothing;   -- 김성곤·김형준
alter table public.admin_session add column if not exists player_id text;

-- 로그인한 회원 → 역할이 있으면 {token, role}, 없으면 null. 아직 하루 넘게 남은 같은 열쇠가 있으면 그걸 다시 줌(앱을 열 때마다 쌓이지 않게)
create or replace function public.member_role_session(token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare pid text := public.member_check(token); r text; t uuid;
begin
  if pid is null then raise exception 'unauthorized'; end if;
  select c.role into r from public.club_role c where c.player_id = pid;
  if r is null then return null; end if;
  select a.token into t from public.admin_session a where a.player_id = pid and a.role = r and a.expires_at > now() + interval '1 day' order by a.expires_at desc limit 1;
  if t is null then
    delete from public.admin_session a where a.expires_at < now();
    insert into public.admin_session (expires_at, role, player_id) values (now() + interval '30 days', r, pid) returning admin_session.token into t;
  end if;
  return jsonb_build_object('token', t, 'role', r);
end $$;

-- 돼장만: 진행 도우미 목록 / 지정·해제 (해제하면 그 회원 열쇠 바로 끊음). 돼장 역할은 여기서 못 바꿈
create or replace function public.admin_operators(token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  return coalesce((select jsonb_agg(c.player_id order by c.player_id) from public.club_role c where c.role = 'operator'), '[]'::jsonb);
end $$;

create or replace function public.admin_set_operator(token uuid, pid text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if exists (select 1 from public.club_role c where c.player_id = pid and c.role = 'admin') then
    if p_on then raise exception 'is_admin'; end if;
  elsif p_on then
    if not public.prediction_player_ok(pid) then raise exception 'bad_player'; end if;
    insert into public.club_role (player_id, role) values (pid, 'operator') on conflict (player_id) do nothing;
  else
    delete from public.club_role c where c.player_id = pid and c.role = 'operator';
    delete from public.admin_session a where a.player_id = pid and a.role = 'operator';
  end if;
  return public.admin_operators(token);
end $$;

-- ---------- 운동 참가 신청·대기·정원 (2026-11-26) ----------
-- 월~금 운동. 기본 정원 월·수·금 24 · 화·목 18(돼장이 바꿀 수 있음), 그 주 그날만 다른 정원·메모·쉬는 날(workout_day).
-- 신청 순서(created_at)대로 정원까지 '신청 완료', 그 뒤는 '대기 n번' → 취소·정원 늘리기로 자리가 나면 대기 1번이 자동으로 들어가고 알림 대기열(signup_notice)에.
-- 신청·취소는 로그인한 회원 본인만(member_check). 오늘부터 13일 뒤(이번 주·다음 주)까지만 열림. 게스트는 데려온 회원 이름으로 같은 줄에 섬
create table if not exists public.workout_default (
  dow int primary key check (dow between 1 and 5),
  cap int not null check (cap between 1 and 99)
);
insert into public.workout_default (dow, cap) values (1, 24), (2, 18), (3, 24), (4, 18), (5, 24) on conflict (dow) do nothing;
create table if not exists public.workout_day (
  day date primary key,
  cap int check (cap between 1 and 99),
  memo text check (char_length(memo) <= 200),
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.signup (
  id bigserial primary key,
  day date not null,
  player_id text,
  guest_name text check (char_length(guest_name) between 1 and 20),
  host_id text not null,
  by_admin boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
-- 게스트(2026-11-27): 이름은 안 적어도 되고 성별(남 M·여 F)은 꼭. 회원 줄은 player_id, 게스트 줄은 성별로 구분
-- (처음 만든 표에는 '회원 또는 게스트 이름' 조건 signup_check가 있었음 → 지우고 새 조건으로. 여러 번 돌려도 같음)
alter table public.signup add column if not exists guest_gender text check (guest_gender in ('M', 'F'));
alter table public.signup drop constraint if exists signup_check;
alter table public.signup drop constraint if exists signup_who;
alter table public.signup add constraint signup_who check ((player_id is not null and guest_gender is null and guest_name is null) or (player_id is null and guest_gender is not null)) not valid;   -- not valid: 이미 들어간 옛 게스트 줄(성별 없음)은 그대로 두고 새 줄부터 확인
create unique index if not exists signup_member on public.signup (day, player_id) where player_id is not null;
create index if not exists signup_day on public.signup (day, created_at, id);
create table if not exists public.signup_notice (
  id bigserial primary key,
  day date not null,
  player_id text not null,
  kind text not null check (kind in ('in', 'guest_in')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.workout_default enable row level security;
alter table public.workout_day enable row level security;
alter table public.signup enable row level security;
alter table public.signup_notice enable row level security;
revoke all on public.workout_default, public.workout_day, public.signup, public.signup_notice from anon, authenticated;

create or replace function public.kst_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date; $$;

-- 그날 정원 (주말이면 null)
create or replace function public.workout_cap(d date) returns int
language sql stable security definer set search_path = public as $$
  select case when extract(isodow from d) between 1 and 5 then
    coalesce((select w.cap from public.workout_day w where w.day = d), (select x.cap from public.workout_default x where x.dow = extract(isodow from d)::int)) end;
$$;

create or replace function public.workout_open(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select extract(isodow from d) between 1 and 5 and d >= public.kst_today() and d <= public.kst_today() + 13
     and not coalesce((select w.closed from public.workout_day w where w.day = d), false);
$$;

-- 그날 신청 줄: 순서(pos)·상태(in/wait)·대기 번호 (반환 열이 바뀌면 replace가 안 돼서 먼저 지움)
drop function if exists public.signup_rows(date);
create or replace function public.signup_rows(d date)
returns table (id bigint, player_id text, guest_name text, guest_gender text, host_id text, by_admin boolean, created_at timestamptz, pos int, status text, no int)
language sql stable security definer set search_path = public as $$
  with o as (select s.*, row_number() over (order by s.created_at, s.id)::int as pos from public.signup s where s.day = d),
       c as (select coalesce(public.workout_cap(d), 0) as cap)
  select o.id, o.player_id, o.guest_name, o.guest_gender, o.host_id, o.by_admin, o.created_at, o.pos,
         case when o.pos <= c.cap then 'in' else 'wait' end, case when o.pos <= c.cap then o.pos else o.pos - c.cap end
    from o, c order by o.pos;
$$;
revoke all on function public.signup_rows(date) from public, anon, authenticated;

-- 바뀌기 전 '신청 완료' 목록과 비교해 새로 들어간 사람을 알림 대기열에. 돌려주는 값: 들어간 회원 id(게스트는 'g:이름')
create or replace function public.signup_promote(d date, before_in bigint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; out jsonb := '[]'::jsonb;
begin
  for r in select * from public.signup_rows(d) x where x.status = 'in' and not (x.id = any(before_in)) order by x.pos loop
    insert into public.signup_notice (day, player_id, kind) values (d, coalesce(r.player_id, r.host_id), case when r.player_id is null then 'guest_in' else 'in' end);
    out := out || to_jsonb(coalesce(r.player_id, 'g:' || coalesce(r.guest_name, '게스트')));
  end loop;
  return out;
end $$;
revoke all on function public.signup_promote(date, bigint[]) from public, anon, authenticated;

create or replace function public.signup_in_ids(d date) returns bigint[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.id), '{}') from public.signup_rows(d) x where x.status = 'in';
$$;
revoke all on function public.signup_in_ids(date) from public, anon, authenticated;

create or replace function public.signup_status_of(d date, sid bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('status', x.status, 'no', x.no) from public.signup_rows(d) x where x.id = sid;
$$;
revoke all on function public.signup_status_of(date, bigint) from public, anon, authenticated;

-- 명단: 누구나(회원 이름은 app_state에 이미 공개). 날짜마다 {day, cap, memo, closed, open, entries:[{id, player_id|guest, host_id, by_admin, pos, status, no}]}
create or replace function public.signups_list(d_from date, d_to date) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('day', g.d, 'cap', public.workout_cap(g.d), 'memo', w.memo, 'closed', coalesce(w.closed, false), 'open', public.workout_open(g.d),
           'entries', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'player_id', x.player_id, 'guest', x.guest_name, 'gender', x.guest_gender, 'host_id', x.host_id, 'by_admin', x.by_admin,
                                                   'pos', x.pos, 'status', x.status, 'no', x.no, 'at', x.created_at) order by x.pos) from public.signup_rows(g.d) x), '[]'::jsonb))
    from generate_series(d_from, least(d_to, d_from + 31), interval '1 day') as g0(t)
    cross join lateral (select g0.t::date as d) g
    left join public.workout_day w on w.day = g.d
   where extract(isodow from g.d) between 1 and 5
   order by g.d;
$$;

create or replace function public.signup_apply(token uuid, d date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); sid bigint;
begin
  if pid is null then raise exception 'unauthorized'; end if;
  if not public.workout_open(d) then raise exception 'closed_day'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  if exists (select 1 from public.signup s where s.day = d and s.player_id = pid) then raise exception 'already'; end if;
  insert into public.signup (day, player_id, host_id) values (d, pid, pid) returning id into sid;
  return public.signup_status_of(d, sid);
end $$;

-- 게스트: 이름은 선택(빈칸이면 null), 성별 M/F는 꼭 (2026-11-27, 예전 3개 인자 함수는 지움)
drop function if exists public.signup_guest(uuid, date, text);
create or replace function public.signup_guest(token uuid, d date, p_name text, p_gender text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); sid bigint; nm text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if pid is null then raise exception 'unauthorized'; end if;
  if not public.workout_open(d) then raise exception 'closed_day'; end if;
  if p_gender is null or p_gender not in ('M', 'F') then raise exception 'bad_gender'; end if;
  if nm is not null and char_length(nm) > 20 then raise exception 'bad_name'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  if (select count(*) from public.signup s where s.day = d and s.host_id = pid and s.player_id is null) >= 3 then raise exception 'too_many_guests'; end if;
  insert into public.signup (day, guest_name, guest_gender, host_id) values (d, nm, p_gender, pid) returning id into sid;
  return public.signup_status_of(d, sid);
end $$;

create or replace function public.signup_cancel(token uuid, d date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); before bigint[];
begin
  if pid is null then raise exception 'unauthorized'; end if;
  if d < public.kst_today() then raise exception 'closed_day'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  before := public.signup_in_ids(d);
  delete from public.signup s where s.day = d and s.player_id = pid;
  if not found then raise exception 'not_signed'; end if;
  return public.signup_promote(d, before);
end $$;

create or replace function public.signup_guest_cancel(token uuid, sid bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); r public.signup%rowtype; before bigint[];
begin
  if pid is null then raise exception 'unauthorized'; end if;
  select * into r from public.signup s where s.id = sid and s.player_id is null;
  if not found then raise exception 'not_signed'; end if;
  if r.host_id <> pid then raise exception 'not_yours'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || r.day));
  before := public.signup_in_ids(r.day);
  delete from public.signup s where s.id = sid;
  return public.signup_promote(r.day, before);
end $$;

-- 돼장(admin)만: 그날 정원·메모·쉬는 날 / 기본 정원 / 명단에 직접 넣기·빼기 (밴드·카톡으로 신청한 사람 정리). 날짜 제한 없음
create or replace function public.admin_set_day(token uuid, d date, p_cap int, p_memo text, p_closed boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare before bigint[];
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if extract(isodow from d) not between 1 and 5 then raise exception 'bad_day'; end if;
  if p_cap is not null and p_cap not between 1 and 99 then raise exception 'bad_cap'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  before := public.signup_in_ids(d);
  insert into public.workout_day as w (day, cap, memo, closed, updated_at) values (d, p_cap, nullif(btrim(p_memo), ''), coalesce(p_closed, false), now())
    on conflict (day) do update set cap = excluded.cap, memo = excluded.memo, closed = excluded.closed, updated_at = now();
  return public.signup_promote(d, before);
end $$;

create or replace function public.admin_set_default_cap(token uuid, p_dow int, p_cap int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if p_dow is null or p_dow not between 1 and 5 then raise exception 'bad_day'; end if;
  if p_cap is null or p_cap not between 1 and 99 then raise exception 'bad_cap'; end if;
  update public.workout_default set cap = p_cap where dow = p_dow;
end $$;

create or replace function public.admin_signup_add(token uuid, d date, pid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sid bigint;
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if extract(isodow from d) not between 1 and 5 then raise exception 'bad_day'; end if;
  if not public.prediction_player_ok(pid) then raise exception 'bad_player'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  if exists (select 1 from public.signup s where s.day = d and s.player_id = pid) then raise exception 'already'; end if;
  insert into public.signup (day, player_id, host_id, by_admin) values (d, pid, pid, true) returning id into sid;
  return public.signup_status_of(d, sid);
end $$;

create or replace function public.admin_signup_remove(token uuid, d date, sid bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare before bigint[];
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('signup:' || d));
  before := public.signup_in_ids(d);
  delete from public.signup s where s.id = sid and s.day = d;
  if not found then raise exception 'not_signed'; end if;
  return public.signup_promote(d, before);
end $$;

-- 알림 보내기(Edge Function notify, kind=signup): 아직 안 보낸 '자리 났어요'를 구독한 기기 주소와 함께 꺼내고 보낸 것으로 표시.
-- 받는 사람·내용은 DB가 정하고 한 번만 나감(누가 불러도 같은 알림이 두 번 가지 않음)
create or replace function public.signup_notices_take()
returns table (endpoint text, p256dh text, auth text, kind text, day date)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with n as (update public.signup_notice x set sent_at = now() where x.sent_at is null and x.created_at > now() - interval '1 day' returning x.player_id, x.kind, x.day)
  select p.endpoint, p.p256dh, p.auth, n.kind, n.day from n join public.push_subs p on p.player_id = n.player_id;
end $$;

-- 기본 정원 월~금 [월, 화, 수, 목, 금] (누구나 읽음, 돼장 설정 화면용)
create or replace function public.workout_defaults() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(cap order by dow), '[]'::jsonb) from public.workout_default;
$$;

-- ================= 뚱뚱배 대회 (2026-12-01) =================
-- tournaments: 대회 하나 = 한 줄. setup(jsonb) = 편성 { groups(시드·조), entrants(참가자), teams(고정 페어), matches(대진: id·group·stage·no·a·b·start_a·start_b·target) }
--   돼장만 저장(admin_tournament_save, rev로 동시 저장 막음). 초안(draft)은 밖에서 안 보임
-- t_live: 코트에 들어간 경기 한 줄씩(진행 중·끝). 코트 3개 심판이 동시에 눌러도 서로 안 덮게 경기마다 version
-- t_score_log: 끝내기·고치기·빼기 기록(누가). 밖에서 못 읽음
create table if not exists public.tournaments (
  id text primary key,
  name text not null,
  date date not null,
  venue text,
  courts int[] not null default '{1,2,3}',
  status text not null default 'draft' check (status in ('draft', 'published', 'live', 'done')),
  setup jsonb not null default '{}'::jsonb,
  rev int not null default 1,
  updated_at timestamptz not null default now()
);
create table if not exists public.t_live (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  match_id text not null,
  status text not null check (status in ('playing', 'done', 'reserved')),
  court int,
  played_court int,              -- 처음 넣은 코트. 끝나도 남김(심판 = 그 코트 직전 경기 이긴 팀)
  score_a int not null default 0,
  score_b int not null default 0,
  referee text,
  version int not null default 1,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, match_id)
);
create table if not exists public.t_score_log (
  id bigserial primary key,
  tournament_id text not null,
  match_id text not null,
  action text not null,
  score_a int,
  score_b int,
  by_player text,
  by_role text,
  at timestamptz not null default now()
);
alter table public.tournaments enable row level security;
alter table public.t_live enable row level security;
alter table public.t_score_log enable row level security;
-- 코트에서 빼기(DELETE)도 tournament_id 필터 Realtime으로 가게 (Supabase: replica identity full이 아니면 DELETE는 필터 못 함)
alter table public.t_live replica identity full;
alter table public.t_live add column if not exists played_court int;
-- 12/2: 'reserved' = 도우미가 그 코트 다음 경기로 예약(아직 시작 전). 운영 DB엔 이미 표가 있어 제약을 다시 만듦
alter table public.t_live drop constraint if exists t_live_status_check;
alter table public.t_live add constraint t_live_status_check check (status in ('playing', 'done', 'reserved'));
-- 코트 태블릿(12/2 김형준): 태블릿 3대를 PIN 하나로 로그인 → 코트 전용 화면에서 점수판. 관리 열쇠(admin_session)와 따로 둬서 다승왕 진행·자리 비움 권한은 없음
create table if not exists public.t_tablet_secret (
  id int primary key check (id = 1),
  pin_hash text,
  fails int not null default 0,
  locked_until timestamptz
);
create table if not exists public.t_tablet_session (
  token uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null
);
alter table public.t_tablet_secret enable row level security;
alter table public.t_tablet_session enable row level security;
revoke all on public.t_tablet_secret, public.t_tablet_session from anon, authenticated;
revoke all on public.tournaments, public.t_live, public.t_score_log from anon, authenticated;
grant select on public.tournaments, public.t_live to anon, authenticated;
drop policy if exists tournaments_read on public.tournaments;
create policy tournaments_read on public.tournaments for select using (status <> 'draft');
drop policy if exists t_live_read on public.t_live;
create policy t_live_read on public.t_live for select using (exists (select 1 from public.tournaments t where t.id = tournament_id and t.status <> 'draft'));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 't_live') then
      alter publication supabase_realtime add table public.t_live;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tournaments') then
      alter publication supabase_realtime add table public.tournaments;
    end if;
  end if;
end $$;

-- 대회 날 자리 비움(늦음·레슨): 그날 공개·진행 중인 대회 참가자도 '참석'으로 봄 (다승왕 주 참석 명단 + 대회 참가자)
create or replace function public.avail_attending(d date, pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_state s, jsonb_array_elements(s.state->'weeks') w
                  where s.id = 1 and w->>'date' = d::text and (w->'attendees') ? pid)
      or exists (select 1 from public.tournaments t, jsonb_array_elements(t.setup->'entrants') e
                  where t.date = d and t.status in ('published', 'live') and e->>'player_id' = pid);
$$;
revoke all on function public.avail_attending(date, text) from public, anon, authenticated;

-- 편성 모양 검사: 네 목록이 배열, 경기 id 겹침 없음, 경기 팀이 teams에 있음
create or replace function public.t_setup_ok(s jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(s) = 'object'
     and jsonb_typeof(s->'groups') = 'array' and jsonb_typeof(s->'entrants') = 'array'
     and jsonb_typeof(s->'teams') = 'array' and jsonb_typeof(s->'matches') = 'array'
     and (select count(*) = count(distinct m->>'id') and coalesce(bool_and(coalesce(m->>'id', '') <> ''), true) from jsonb_array_elements(s->'matches') m)
     and not exists (select 1 from jsonb_array_elements(s->'matches') m
                      where not exists (select 1 from jsonb_array_elements(s->'teams') t where t->>'id' = m->>'a')
                         or not exists (select 1 from jsonb_array_elements(s->'teams') t where t->>'id' = m->>'b'));
$$;

-- 돼장: 대회 저장(새로 만들 땐 expected_rev 0). 진행 중·끝난 경기를 빼거나 그 경기 팀을 바꾸면 거부
create or replace function public.admin_tournament_save(token uuid, p_id text, p_name text, p_date date, p_venue text, p_courts int[], p_setup jsonb, p_expected_rev int) returns int
language plpgsql security definer set search_path = public as $$
declare cur int;
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,40}$' or p_name is null or p_date is null then raise exception 'bad_input'; end if;
  if not public.t_setup_ok(p_setup) then raise exception 'bad_setup'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_id));   -- t_action(start)과 같은 잠금: 저장과 코트 넣기가 겹치지 않게
  select rev into cur from public.tournaments where id = p_id for update;
  if cur is null then
    if coalesce(p_expected_rev, -1) <> 0 then raise exception 'conflict'; end if;
    insert into public.tournaments (id, name, date, venue, courts, setup, rev) values (p_id, p_name, p_date, p_venue, coalesce(p_courts, '{1,2,3}'), p_setup, 1);
    return 1;
  end if;
  if cur <> p_expected_rev then raise exception 'conflict'; end if;
  -- 진행·끝난 경기: 경기(팀·목표 점수·시작 점수)와 두 팀의 사람(e)이 그대로여야 함
  if exists (select 1 from public.t_live l where l.tournament_id = p_id and l.status <> 'reserved' and not exists (
      select 1 from jsonb_array_elements(p_setup->'matches') m, jsonb_array_elements((select setup from public.tournaments where id = p_id)->'matches') o
       where m->>'id' = l.match_id and o->>'id' = l.match_id and m->>'a' = o->>'a' and m->>'b' = o->>'b'
         and m->'target' is not distinct from o->'target' and m->'start_a' is not distinct from o->'start_a' and m->'start_b' is not distinct from o->'start_b'
         and not exists (select 1 from jsonb_array_elements((select setup from public.tournaments where id = p_id)->'teams') ot
                          where ot->>'id' in (o->>'a', o->>'b')
                            and (ot->'e') is distinct from (select nt->'e' from jsonb_array_elements(p_setup->'teams') nt where nt->>'id' = ot->>'id' limit 1)))) then
    raise exception 'match_in_play';
  end if;
  update public.tournaments set name = p_name, date = p_date, venue = p_venue, courts = coalesce(p_courts, courts), setup = p_setup, rev = cur + 1, updated_at = now() where id = p_id;
  return cur + 1;
end $$;

create or replace function public.admin_tournament_status(token uuid, p_id text, p_status text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if p_status is null or p_status not in ('draft', 'published', 'live', 'done') then raise exception 'bad_status'; end if;
  -- 진행·끝난 경기가 있으면 초안(돼장에게도 안 보임)으로 못 돌림
  if p_status = 'draft' and exists (select 1 from public.t_live where tournament_id = p_id and status <> 'reserved') then raise exception 'match_in_play'; end if;
  update public.tournaments set status = p_status, updated_at = now() where id = p_id;
  if not found then raise exception 'no_tournament'; end if;
  return p_status;
end $$;

-- 태블릿 로그인: PIN이 맞으면 하루짜리 토큰. 5번 틀리면 1분 잠김(맞는 PIN도 'locked')
create or replace function public.tablet_login(p_pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r public.t_tablet_secret; t uuid;
begin
  select * into r from public.t_tablet_secret where id = 1 for update;
  if r.pin_hash is null then return null; end if;
  if r.locked_until is not null and r.locked_until > now() then raise exception 'locked'; end if;
  if p_pin is null or crypt(p_pin, r.pin_hash) <> r.pin_hash then
    update public.t_tablet_secret set fails = fails + 1, locked_until = case when fails + 1 >= 5 then now() + interval '1 minute' else null end where id = 1;
    return null;
  end if;
  update public.t_tablet_secret set fails = 0, locked_until = null where id = 1;
  delete from public.t_tablet_session where expires_at < now();
  insert into public.t_tablet_session (expires_at) values (now() + interval '1 day') returning token into t;
  return t;
end $$;
-- 돼장만: 태블릿 PIN 바꾸기(4자리 숫자). 바꾸면 태블릿 로그인 모두 끊김
create or replace function public.admin_set_tablet_pin(token uuid, new_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  if new_pin is null or new_pin !~ '^[0-9]{4}$' then raise exception 'bad_pin'; end if;
  insert into public.t_tablet_secret (id, pin_hash) values (1, crypt(new_pin, gen_salt('bf', 8)))
    on conflict (id) do update set pin_hash = excluded.pin_hash, fails = 0, locked_until = null;
  delete from public.t_tablet_session;
end $$;

-- 경기 진행 한 함수 (토큰은 관리 열쇠(돼장·도우미) 또는 회원 로그인 토큰)
--  start(코트에 넣기)·cancel(빼기)·edit(끝난 점수 고치기): 돼장·도우미
--  claim(심판 맡기): 그 대회 참가 회원(먼저 맡은 사람만) 또는 돼장·도우미 / release(심판 놓기): 그 심판 또는 돼장·도우미
--  point(±1, version 맞아야)·finish(끝내기, 점수 검사): 그 경기 심판 또는 돼장·도우미
-- 점수 규칙(tourney.js applyPoint·finalScoreError와 같게): 시작 점수 밑으로 X, 목표 점수에서 멈춤, 끝낼 땐 한쪽만 목표 점수(듀스 없음)
create or replace function public.t_action(token uuid, p_tid text, p_match text, p_action text, p_court int default null, p_side text default null,
                                           p_delta int default null, p_a int default null, p_b int default null, p_version int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  role text := public.live_check(token);
  pid text := public.member_check(token);
  mgr boolean;
  t public.tournaments;
  m jsonb;
  l public.t_live;
  tgt int;
  sa0 int;
  sb0 int;
  na int;
  nb int;
  ents text[];
  tab boolean := false;
begin
  mgr := coalesce(role in ('admin', 'operator'), false);
  if pid is null and role is not null then select s.player_id into pid from public.admin_session s where s.token = t_action.token; end if;
  -- 코트 태블릿: 시작(예약된 코트에서)·점수·끝내기만
  if role is null and pid is null and exists (select 1 from public.t_tablet_session x where x.token = t_action.token and x.expires_at > now()) then
    tab := true; role := 'tablet';
  end if;
  if not mgr and pid is null and not tab then raise exception 'unauthorized'; end if;
  if p_action is null or p_action not in ('start', 'cancel', 'edit', 'claim', 'release', 'point', 'finish', 'reserve', 'unreserve') then raise exception 'bad_action'; end if;
  if tab and p_action not in ('start', 'point', 'finish') then raise exception 'unauthorized'; end if;
  select * into t from public.tournaments where id = p_tid;
  if t.id is null then raise exception 'no_tournament'; end if;
  if t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  select x into m from jsonb_array_elements(t.setup->'matches') x where x->>'id' = p_match limit 1;
  if m is null then raise exception 'no_match'; end if;
  tgt := coalesce((m->>'target')::int, 21); sa0 := coalesce((m->>'start_a')::int, 0); sb0 := coalesce((m->>'start_b')::int, 0);
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));
  select * into l from public.t_live where tournament_id = p_tid and match_id = p_match for update;

  if p_action in ('reserve', 'unreserve') then
    -- 도우미·돼장: 그 코트 '다음 경기' 예약(시작은 태블릿에서 심판이 확인 후). 한 코트에 예약은 하나
    if not mgr then raise exception 'unauthorized'; end if;
    if l.match_id is not null and l.status <> 'reserved' then raise exception 'already_started'; end if;
    if p_action = 'unreserve' then
      delete from public.t_live where tournament_id = p_tid and match_id = p_match;
      return null;
    end if;
    if p_court is null or not (p_court = any(t.courts)) then raise exception 'bad_court'; end if;
    delete from public.t_live where tournament_id = p_tid and status = 'reserved' and court = p_court and match_id <> p_match;
    if l.match_id is null then
      insert into public.t_live (tournament_id, match_id, status, court, score_a, score_b) values (p_tid, p_match, 'reserved', p_court, sa0, sb0) returning * into l;
    else
      update public.t_live set court = p_court, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
    end if;
  elsif p_action = 'start' then
    if not mgr and not tab then raise exception 'unauthorized'; end if;
    if l.match_id is not null and l.status <> 'reserved' then raise exception 'already_started'; end if;
    if p_court is null or not (p_court = any(t.courts)) then raise exception 'bad_court'; end if;
    if l.status = 'reserved' and l.court <> p_court then raise exception 'bad_court'; end if;   -- 예약된 경기는 그 코트에서만
    if exists (select 1 from public.t_live x where x.tournament_id = p_tid and x.status = 'playing' and x.court = p_court) then raise exception 'court_busy'; end if;
    -- 같은 선수가 다른 코트에서 뛰는 중이면 거부
    select array_agg(e) into ents from jsonb_array_elements(t.setup->'teams') tm, jsonb_array_elements_text(tm->'e') e where tm->>'id' in (m->>'a', m->>'b');
    if exists (select 1 from public.t_live x, jsonb_array_elements(t.setup->'matches') om, jsonb_array_elements(t.setup->'teams') tm, jsonb_array_elements_text(tm->'e') e
                where x.tournament_id = p_tid and x.status = 'playing' and om->>'id' = x.match_id and tm->>'id' in (om->>'a', om->>'b') and e = any(ents)) then
      raise exception 'player_busy';
    end if;
    if l.match_id is null then
      insert into public.t_live (tournament_id, match_id, status, court, played_court, score_a, score_b) values (p_tid, p_match, 'playing', p_court, p_court, sa0, sb0) returning * into l;
    else
      update public.t_live set status = 'playing', court = p_court, played_court = p_court, score_a = sa0, score_b = sb0, version = version + 1, started_at = now(), updated_at = now()
       where tournament_id = p_tid and match_id = p_match returning * into l;
    end if;
    delete from public.t_live where tournament_id = p_tid and status = 'reserved' and court = p_court and match_id <> p_match;
    if t.status = 'published' then update public.tournaments set status = 'live' where id = p_tid; end if;
  elsif p_action = 'cancel' then
    if not mgr then raise exception 'unauthorized'; end if;
    if l.match_id is null or l.status <> 'playing' then raise exception 'not_playing'; end if;
    insert into public.t_score_log (tournament_id, match_id, action, score_a, score_b, by_player, by_role) values (p_tid, p_match, 'cancel', l.score_a, l.score_b, pid, role);
    delete from public.t_live where tournament_id = p_tid and match_id = p_match;
    return null;
  elsif p_action = 'edit' then
    if not mgr then raise exception 'unauthorized'; end if;
    if l.match_id is null or l.status <> 'done' then raise exception 'not_done'; end if;
    if p_a is null or p_b is null or p_a < sa0 or p_b < sb0 or p_a > tgt or p_b > tgt or (p_a = tgt) = (p_b = tgt) then raise exception 'bad_score'; end if;
    update public.t_live set score_a = p_a, score_b = p_b, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
    insert into public.t_score_log (tournament_id, match_id, action, score_a, score_b, by_player, by_role) values (p_tid, p_match, 'edit', p_a, p_b, pid, role);
  else
    if l.match_id is null or l.status <> 'playing' then raise exception 'not_playing'; end if;
    if p_action = 'claim' then
      if not mgr then
        if not exists (select 1 from jsonb_array_elements(t.setup->'entrants') e where e->>'player_id' = pid) then raise exception 'not_entrant'; end if;
        if l.referee is not null and l.referee <> pid then raise exception 'claimed'; end if;
      end if;
      update public.t_live set referee = pid, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
    elsif p_action = 'release' then
      -- 심판 놓기: 심판 본인 또는 돼장·도우미 (점수만 보려다 맡은 사람이 자리를 떠도 다른 참가자가 이어 맡게)
      if not mgr and (pid is null or coalesce(l.referee, '') <> pid) then raise exception 'not_referee'; end if;
      update public.t_live set referee = null, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
    else
      if not mgr and not tab and (pid is null or coalesce(l.referee, '') <> pid) then raise exception 'not_referee'; end if;
      if p_action = 'point' then
        if p_side is null or p_side not in ('a', 'b') then raise exception 'bad_side'; end if;
        if p_delta is null or p_delta not in (1, -1) then raise exception 'bad_delta'; end if;
        if p_version is distinct from l.version then raise exception 'stale'; end if;
        na := l.score_a; nb := l.score_b;
        if p_delta = 1 and greatest(na, nb) < tgt then if p_side = 'a' then na := na + 1; else nb := nb + 1; end if; end if;
        if p_delta = -1 then
          if p_side = 'a' and na > sa0 then na := na - 1; end if;
          if p_side = 'b' and nb > sb0 then nb := nb - 1; end if;
        end if;
        update public.t_live set score_a = na, score_b = nb, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
      else -- finish
        if (l.score_a = tgt) = (l.score_b = tgt) then raise exception 'bad_score'; end if;
        update public.t_live set status = 'done', court = null, finished_at = now(), version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
        insert into public.t_score_log (tournament_id, match_id, action, score_a, score_b, by_player, by_role) values (p_tid, p_match, 'finish', l.score_a, l.score_b, pid, role);
      end if;
    end if;
  end if;
  return to_jsonb(l);
end $$;
revoke all on function public.t_setup_ok(jsonb) from public, anon, authenticated;
revoke all on function public.admin_tournament_save(uuid, text, text, date, text, int[], jsonb, int), public.admin_tournament_status(uuid, text, text),
  public.t_action(uuid, text, text, text, int, text, int, int, int, int), public.tablet_login(text), public.admin_set_tablet_pin(uuid, text) from public;
grant execute on function public.tablet_login(text), public.admin_set_tablet_pin(uuid, text) to anon, authenticated;
grant execute on function public.admin_tournament_save(uuid, text, text, date, text, int[], jsonb, int), public.admin_tournament_status(uuid, text, text),
  public.t_action(uuid, text, text, text, int, text, int, int, int, int) to anon, authenticated;

-- ================= 뚱뚱배 우승 예측 (2026-12-16) =================
create table if not exists public.t_pred (
  tournament_id text not null references public.tournaments(id) on delete cascade,
  player_id text not null,
  picks jsonb not null,                 -- {"조 id": "팀 id", …} 리그 조마다 하나
  updated_at timestamptz not null default now(),
  primary key (tournament_id, player_id)
);
alter table public.t_pred enable row level security;
revoke all on public.t_pred from anon, authenticated;

-- 마감 = 그 대회 첫 경기 시작(진행 중·끝난 줄이 하나라도). 예약(reserved)은 시작 아님
-- 12/16 16:20 김형준 "마감을 금요일 17:30으로": 첫 경기 시작이 아니라 대회 날 17:30(KST) (migrations_2026-12-16_pred_deadline.sql)
create or replace function public.t_pred_deadline(p_tid text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select ((t.date::text || ' 17:30')::timestamp at time zone 'Asia/Seoul') from public.tournaments t where t.id = p_tid
$$;
create or replace function public.t_pred_closed(p_tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(now() >= public.t_pred_deadline(p_tid), true)
$$;

-- 예측할 조: 스페셜이 아니고 팀이 둘 이상인 조
create or replace function public.t_pred_groups(s jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(g->>'id' order by g->>'id'), '{}') from jsonb_array_elements(coalesce(s->'groups', '[]')) g
   where coalesce(g->>'format', 'league') <> 'special'
     and (select count(*) from jsonb_array_elements(coalesce(s->'teams', '[]')) t where t->>'group' = g->>'id') >= 2
$$;

create or replace function public.t_pred_submit(token uuid, p_tid text, p_picks jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare pid text := public.member_check(token); s jsonb; st text; gs text[]; k text; at timestamptz := now();
begin
  if pid is null then raise exception 'unauthorized'; end if;
  if not public.prediction_player_ok(pid) then raise exception 'bad_player'; end if;
  select t.setup, t.status into s, st from public.tournaments t where t.id = p_tid;
  if st is null or st not in ('published', 'live') then raise exception 'not_open'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));   -- t_action(start)과 같은 잠금: 시작과 제출이 겹치지 않게
  if public.t_pred_closed(p_tid) then raise exception 'closed'; end if;
  gs := public.t_pred_groups(s);
  if jsonb_typeof(p_picks) is distinct from 'object' or cardinality(gs) = 0 then raise exception 'bad_picks'; end if;
  if (select array_agg(x order by x) from jsonb_object_keys(p_picks) x) is distinct from gs then raise exception 'bad_picks'; end if;
  foreach k in array gs loop
    if jsonb_typeof(p_picks->k) is distinct from 'string' or not exists (select 1 from jsonb_array_elements(s->'teams') t where t->>'id' = p_picks->>k and t->>'group' = k)
      then raise exception 'bad_picks'; end if;
  end loop;
  -- 12/16 김형준: 같은 조합(조마다 같은 팀)은 먼저 낸 사람만. 위의 잠금으로 동시에 내도 한 사람만 들어감
  if exists (select 1 from public.t_pred p where p.tournament_id = p_tid and p.player_id <> pid and p.picks = p_picks) then raise exception 'taken'; end if;
  insert into public.t_pred (tournament_id, player_id, picks, updated_at) values (p_tid, pid, p_picks, at)
    on conflict (tournament_id, player_id) do update set picks = excluded.picks, updated_at = excluded.updated_at;
  return at;
end $$;

create or replace function public.t_pred_mine(token uuid, p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pid text := public.member_check(token);
begin
  if pid is null then raise exception 'unauthorized'; end if;
  return (select p.picks from public.t_pred p where p.tournament_id = p_tid and p.player_id = pid);
end $$;

-- 누구나: 초안·없는 대회는 null. 마감 전엔 인원(n)·조별 팀별 수(counts)만, 마감 뒤엔 list [{p, picks}]도
create or replace function public.t_pred_board(p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c boolean;
begin
  if not exists (select 1 from public.tournaments t where t.id = p_tid and t.status <> 'draft') then return null; end if;
  c := public.t_pred_closed(p_tid);
  return jsonb_build_object(
    'closed', c,
    'n', (select count(*) from public.t_pred p where p.tournament_id = p_tid),
    'counts', coalesce((select jsonb_object_agg(g, tm) from (
        select e.key as g, jsonb_object_agg(e.value, e.n) as tm from (
          select x.key, x.value #>> '{}' as value, count(*) as n from public.t_pred p, jsonb_each(p.picks) x where p.tournament_id = p_tid group by 1, 2) e group by e.key) q), '{}'::jsonb),
    'taken', case when not c then coalesce((select jsonb_agg(p.picks order by p.picks::text) from public.t_pred p where p.tournament_id = p_tid), '[]'::jsonb) end,   -- 마감 전: 이미 나온 조합(이름 없이)
    'list', case when c then coalesce((select jsonb_agg(jsonb_build_object('p', p.player_id, 'picks', p.picks) order by p.player_id) from public.t_pred p where p.tournament_id = p_tid), '[]'::jsonb) end);
end $$;

create or replace function public.admin_t_pred_delete(token uuid, p_tid text, p_pid text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_check(token) then raise exception 'unauthorized'; end if;
  delete from public.t_pred p where p.tournament_id = p_tid and p.player_id = p_pid;
  return found;
end $$;

revoke all on function public.t_pred_deadline(text), public.t_pred_closed(text), public.t_pred_groups(jsonb) from public, anon, authenticated;
revoke all on function public.t_pred_submit(uuid, text, jsonb), public.t_pred_mine(uuid, text), public.t_pred_board(text), public.admin_t_pred_delete(uuid, text, text) from public;
grant execute on function public.t_pred_submit(uuid, text, jsonb), public.t_pred_mine(uuid, text), public.t_pred_board(text), public.admin_t_pred_delete(uuid, text, text) to anon, authenticated;

-- 뚱뚱배 도우미: 코트 순서 바꾸기 · 다른 코트로 보내기 (2026-12-17 22:16 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형 생각해서 진행해 그리고 도우미들 권한 주고")
-- 돼장·진행 도우미(admin_session role admin/operator)가 한 코트의 순서(setup.order[코트])를 바꿈. p_move가 있으면 그 경기를 이 코트로 보냄(matches[].court, 다른 코트 순서에서 뺌)
-- 시작·끝난 경기는 못 보냄. p_expected_rev로 동시에 고친 것 막음(conflict). 대회 rev가 올라가서 모든 화면(태블릿·빔)이 다시 읽음. 여러 번 돌려도 같음.
create or replace function public.t_staff_queue(token uuid, p_tid text, p_court int, p_ids jsonb, p_move text, p_expected_rev int) returns int
language plpgsql security definer set search_path = public as $$
declare r text := public.live_check(token); t public.tournaments; s jsonb; ms jsonb; k text;
begin
  if r is null or r not in ('admin', 'operator') then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));   -- t_action(start)·관리 저장과 같은 잠금
  select * into t from public.tournaments where id = p_tid for update;
  if t.id is null or t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  if p_expected_rev is not null and t.rev <> p_expected_rev then raise exception 'conflict'; end if;
  if p_court is null or not (p_court = any (t.courts)) then raise exception 'bad_court'; end if;
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) > 300 then raise exception 'bad_ids'; end if;
  if exists (select 1 from jsonb_array_elements(p_ids) x
              where jsonb_typeof(x) <> 'string' or not exists (select 1 from jsonb_array_elements(t.setup->'matches') m where m->>'id' = x #>> '{}')) then
    raise exception 'bad_ids';
  end if;
  s := t.setup;
  if p_move is not null then
    if not (p_ids ? p_move) then raise exception 'bad_ids'; end if;
    if exists (select 1 from public.t_live l where l.tournament_id = p_tid and l.match_id = p_move and l.status <> 'reserved') then raise exception 'match_in_play'; end if;
    select jsonb_agg(case when e.m->>'id' = p_move then e.m || jsonb_build_object('court', p_court) else e.m end order by e.o) into ms
      from jsonb_array_elements(s->'matches') with ordinality as e(m, o);
    s := jsonb_set(s, '{matches}', ms);
    if jsonb_typeof(s->'order') = 'object' then
      for k in select jsonb_object_keys(s->'order') loop
        if k <> p_court::text and jsonb_typeof(s->'order'->k) = 'array' then
          s := jsonb_set(s, array['order', k], coalesce((select jsonb_agg(e.x order by e.o) from jsonb_array_elements(s->'order'->k) with ordinality as e(x, o) where e.x #>> '{}' <> p_move), '[]'::jsonb));
        end if;
      end loop;
    end if;
  end if;
  if jsonb_typeof(s->'order') is distinct from 'object' then s := s || '{"order":{}}'::jsonb; end if;
  s := jsonb_set(s, array['order', p_court::text], p_ids);
  if not public.t_setup_ok(s) then raise exception 'bad_setup'; end if;
  update public.tournaments set setup = s, rev = t.rev + 1, updated_at = now() where id = p_tid;
  return t.rev + 1;
end $$;
revoke all on function public.t_staff_queue(uuid, text, int, jsonb, text, int) from public;
grant execute on function public.t_staff_queue(uuid, text, int, jsonb, text, int) to anon, authenticated;

-- 뚱뚱배 도우미: 플레이오프 다음 경기 붙이기 (2026-12-18 김형준 "도우미도 플레이오프 경기 추가할 수 있게")
-- 돼장·진행 도우미(admin_session role admin/operator)가 플레이오프 경기만 대회 판(setup.matches) 끝에 붙임. 다른 건 못 바꿈.
-- 경기는 앱(tourney.js buildPlayoff)이 만든 것: id(새것)·group(플레이오프 조)·stage(플레이오프 칸)·a·b(그 조 팀)·start_a·start_b(0~15)·target(11~31)·no만 받고 나머지 키는 버림.
-- p_expected_rev로 동시에 고친 것 막음(conflict). 대회 rev가 올라가서 모든 화면이 다시 읽음.
create or replace function public.t_staff_po(token uuid, p_tid text, p_matches jsonb, p_expected_rev int) returns int
language plpgsql security definer set search_path = public as $$
declare r text := public.live_check(token); t public.tournaments; s jsonb; x jsonb; g jsonb; clean jsonb := '[]'::jsonb; ids text[] := '{}';
begin
  if r is null or r not in ('admin', 'operator') then raise exception 'unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));   -- t_action·관리 저장·순서 바꾸기와 같은 잠금
  select * into t from public.tournaments where id = p_tid for update;
  if t.id is null or t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  if p_expected_rev is not null and t.rev <> p_expected_rev then raise exception 'conflict'; end if;
  if jsonb_typeof(p_matches) is distinct from 'array' or jsonb_array_length(p_matches) < 1 or jsonb_array_length(p_matches) > 8 then raise exception 'bad_matches'; end if;
  s := t.setup;
  for x in select * from jsonb_array_elements(p_matches) loop
    select gg into g from jsonb_array_elements(s->'groups') gg where gg->>'id' = x->>'group';
    if g is null or coalesce(g->>'format', '') not in ('league_po', 'ladder', 'q6')
       or coalesce(x->>'stage', '') not in ('sf', 'final', 'third', 'l1', 'l2', 'l3', 'l4', 'l5', 'qf1', 'qf2', 'sf1', 'sf2')
       or jsonb_typeof(x->'id') is distinct from 'string' or length(x->>'id') > 40 or (x->>'id') = any (ids)
       or exists (select 1 from jsonb_array_elements(s->'matches') m where m->>'id' = x->>'id')
       or (x->>'a') is null or (x->>'b') is null or (x->>'a') = (x->>'b')
       or not exists (select 1 from jsonb_array_elements(s->'teams') tm where tm->>'id' = x->>'a' and tm->>'group' = x->>'group')
       or not exists (select 1 from jsonb_array_elements(s->'teams') tm where tm->>'id' = x->>'b' and tm->>'group' = x->>'group')
       or jsonb_typeof(x->'start_a') is distinct from 'number' or jsonb_typeof(x->'start_b') is distinct from 'number' or jsonb_typeof(x->'target') is distinct from 'number'
       or (x->>'start_a')::numeric not between 0 and 15 or (x->>'start_b')::numeric not between 0 and 15 or (x->>'target')::numeric not between 11 and 31
       or (x->>'start_a')::numeric >= (x->>'target')::numeric or (x->>'start_b')::numeric >= (x->>'target')::numeric then
      raise exception 'bad_matches';
    end if;
    ids := ids || (x->>'id');
    clean := clean || jsonb_build_array(jsonb_build_object('id', x->'id', 'group', x->'group', 'stage', x->'stage', 'no', coalesce(x->'no', '0'::jsonb),
      'a', x->'a', 'b', x->'b', 'start_a', x->'start_a', 'start_b', x->'start_b', 'target', x->'target'));
  end loop;
  s := jsonb_set(s, '{matches}', (s->'matches') || clean);
  if not public.t_setup_ok(s) then raise exception 'bad_setup'; end if;
  update public.tournaments set setup = s, rev = t.rev + 1, updated_at = now() where id = p_tid;
  return t.rev + 1;
end $$;
revoke all on function public.t_staff_po(uuid, text, jsonb, int) from public;
grant execute on function public.t_staff_po(uuid, text, jsonb, int) to anon, authenticated;

-- 뚱뚱배 도우미: 수기 점수판 결과 바로 넣기 (2026-12-18 14:10 김형준 "태블릿이 없거나 인터넷이 안 되면 수기 점수판 → 끝나면 도우미에게 몇 대 몇 → 도우미가 결과 입력")
-- 돼장·진행 도우미(admin_session role admin/operator)만. 시작 안 한 경기·진행 중·예약된 경기를 그 점수로 바로 '끝'. 이미 끝난 경기는 점수 고치기(t_action edit)로.
-- 점수 검사는 점수 고치기와 같음(시작 점수 이상, 목표 이하, 한 팀만 목표 점수 = 듀스 없음). 기록은 t_score_log 'finish'(누가·역할).
create or replace function public.t_staff_result(token uuid, p_tid text, p_match text, p_a int, p_b int, p_court int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.live_check(token); pid text; t public.tournaments; m jsonb; l public.t_live; tgt int; sa0 int; sb0 int;
begin
  if r is null or r not in ('admin', 'operator') then raise exception 'unauthorized'; end if;
  pid := public.member_check(token);   -- t_action과 같게: 회원 로그인이면 그 회원, 아니면 관리 세션의 회원
  if pid is null then select s.player_id into pid from public.admin_session s where s.token = t_staff_result.token; end if;
  select * into t from public.tournaments where id = p_tid;
  if t.id is null or t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  select x into m from jsonb_array_elements(t.setup->'matches') x where x->>'id' = p_match limit 1;
  if m is null then raise exception 'no_match'; end if;
  tgt := coalesce((m->>'target')::int, 21); sa0 := coalesce((m->>'start_a')::int, 0); sb0 := coalesce((m->>'start_b')::int, 0);
  if p_a is null or p_b is null or p_a < sa0 or p_b < sb0 or p_a > tgt or p_b > tgt or p_a = p_b then raise exception 'bad_score'; end if;   -- 12/18 20:45 목표 점수 아래도 됨(비기면 안 됨)
  if p_court is not null and not (p_court = any (t.courts)) then raise exception 'bad_court'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));   -- t_action과 같은 잠금
  select * into l from public.t_live where tournament_id = p_tid and match_id = p_match for update;
  if l.match_id is not null and l.status = 'done' then raise exception 'already_done'; end if;
  if l.match_id is null then
    insert into public.t_live (tournament_id, match_id, status, court, played_court, score_a, score_b, finished_at)
      values (p_tid, p_match, 'done', null, p_court, p_a, p_b, now()) returning * into l;
  else
    update public.t_live set status = 'done', played_court = coalesce(l.played_court, l.court, p_court), court = null, score_a = p_a, score_b = p_b,
      finished_at = now(), version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
  end if;
  insert into public.t_score_log (tournament_id, match_id, action, score_a, score_b, by_player, by_role) values (p_tid, p_match, 'finish', p_a, p_b, pid, r);
  if t.status = 'published' then update public.tournaments set status = 'live' where id = p_tid; end if;
  return to_jsonb(l);
end $$;
revoke all on function public.t_staff_result(uuid, text, text, int, int, int) from public;
grant execute on function public.t_staff_result(uuid, text, text, int, int, int) to anon, authenticated;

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

-- 도우미 점수 고치기: 목표 점수 아래 점수로도 (2026-12-18 20:54 김형준 "sql 바꿔도 안 됨" — 끝난 경기 15:14로 고치기가 막힘)
-- 끝난 경기만. 시작 점수 이상 · 목표 이하 · 비기지 않으면 저장. 기록은 t_score_log 'edit'
create or replace function public.t_staff_edit(token uuid, p_tid text, p_match text, p_a int, p_b int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := public.live_check(token); pid text; t public.tournaments; m jsonb; l public.t_live; tgt int; sa0 int; sb0 int;
begin
  if r is null or r not in ('admin', 'operator') then raise exception 'unauthorized'; end if;
  pid := public.member_check(token);
  if pid is null then select s.player_id into pid from public.admin_session s where s.token = t_staff_edit.token; end if;
  select * into t from public.tournaments where id = p_tid;
  if t.id is null or t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  select x into m from jsonb_array_elements(t.setup->'matches') x where x->>'id' = p_match limit 1;
  if m is null then raise exception 'no_match'; end if;
  tgt := coalesce((m->>'target')::int, 21); sa0 := coalesce((m->>'start_a')::int, 0); sb0 := coalesce((m->>'start_b')::int, 0);
  if p_a is null or p_b is null or p_a < sa0 or p_b < sb0 or p_a > tgt or p_b > tgt or p_a = p_b then raise exception 'bad_score'; end if;
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));
  select * into l from public.t_live where tournament_id = p_tid and match_id = p_match for update;
  if l.match_id is null or l.status <> 'done' then raise exception 'not_done'; end if;
  update public.t_live set score_a = p_a, score_b = p_b, version = version + 1, updated_at = now()
   where tournament_id = p_tid and match_id = p_match returning * into l;
  insert into public.t_score_log (tournament_id, match_id, action, score_a, score_b, by_player, by_role) values (p_tid, p_match, 'edit', p_a, p_b, pid, r);
  return to_jsonb(l);
end $$;
revoke all on function public.t_staff_edit(uuid, text, text, int, int) from public;
grant execute on function public.t_staff_edit(uuid, text, text, int, int) to anon, authenticated;

-- 라뚱 연말 결산 (2026-12-22 김형준 "각 회원 2026년을 돌아보는 기록 — 밴드 기록 이용")
-- 한 해에 한 줄: 밴드 참가신청서(운동일·명단 pid)·행사·대회·찬조. 누구나 읽기만, 쓰기는 SQL 편집기에서만
create table if not exists public.year_wrap (
  year int primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.year_wrap enable row level security;
revoke all on public.year_wrap from anon, authenticated;
grant select on public.year_wrap to anon, authenticated;
drop policy if exists year_wrap_read on public.year_wrap;
create policy year_wrap_read on public.year_wrap for select to anon, authenticated using (true);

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
