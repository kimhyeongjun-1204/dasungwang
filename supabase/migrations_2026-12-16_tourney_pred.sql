-- 운영 DB에 한 번 실행 (12/16): 뚱뚱배 우승 예측
--   돼장 12/16 카톡 "뚱뚱배도 예측 진행 → 그 조 우승 침", 김형준 "각 조 우승팀 1팀씩 예측하고 중복 안 되게" → 돼장 "오야"
--   t_pred 표(대회·회원마다 한 줄, 밖에서 직접 못 읽음)
--   t_pred_submit(회원 열쇠): 공개·진행 중 대회, 첫 경기 시작 전까지. 리그 조(스페셜 빼고)마다 그 조 팀 하나. 다시 내면 덮어씀.
--     같은 조합(조마다 같은 팀)은 먼저 낸 사람만(taken)
--   t_pred_mine(회원 열쇠) · t_pred_board(누구나: 마감 전엔 인원·팀별 수·이미 나온 조합(이름 없이)만, 마감 뒤엔 누가 뭘 골랐는지) · admin_t_pred_delete(돼장)
-- schema.sql 맨 끝 '뚱뚱배 우승 예측' 부분과 같음. 두 번 실행해도 됨. 앱보다 먼저 실행할 것(새 앱이 t_pred_board를 부름)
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
create or replace function public.t_pred_closed(p_tid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.t_live l where l.tournament_id = p_tid and l.status in ('playing', 'done'))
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

revoke all on function public.t_pred_closed(text), public.t_pred_groups(jsonb) from public, anon, authenticated;
revoke all on function public.t_pred_submit(uuid, text, jsonb), public.t_pred_mine(uuid, text), public.t_pred_board(text), public.admin_t_pred_delete(uuid, text, text) from public;
grant execute on function public.t_pred_submit(uuid, text, jsonb), public.t_pred_mine(uuid, text), public.t_pred_board(text), public.admin_t_pred_delete(uuid, text, text) to anon, authenticated;
