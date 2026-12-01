-- 운영 DB에 한 번 실행: 뚱뚱배 대회 표 3개(tournaments·t_live·t_score_log)와 RPC 3개(admin_tournament_save·admin_tournament_status·t_action)
-- + 대회 날 자리 비움: avail_attending이 그날 공개된 대회 참가자도 참석으로 봄
-- schema.sql 맨 끝 '뚱뚱배 대회' 부분과 같음. 두 번 실행해도 됨(if not exists / create or replace / drop policy if exists)
-- 앱보다 먼저 실행할 것 (표가 없으면 옛 앱 판 화면이 대회 목록을 계속 다시 읽음 — 12/1 리뷰, 앱 쪽도 고침)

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
  status text not null check (status in ('playing', 'done')),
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
  if exists (select 1 from public.t_live l where l.tournament_id = p_id and not exists (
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
  if p_status = 'draft' and exists (select 1 from public.t_live where tournament_id = p_id) then raise exception 'match_in_play'; end if;
  update public.tournaments set status = p_status, updated_at = now() where id = p_id;
  if not found then raise exception 'no_tournament'; end if;
  return p_status;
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
begin
  mgr := coalesce(role in ('admin', 'operator'), false);
  if pid is null and role is not null then select s.player_id into pid from public.admin_session s where s.token = t_action.token; end if;
  if not mgr and pid is null then raise exception 'unauthorized'; end if;
  if p_action is null or p_action not in ('start', 'cancel', 'edit', 'claim', 'release', 'point', 'finish') then raise exception 'bad_action'; end if;
  select * into t from public.tournaments where id = p_tid;
  if t.id is null then raise exception 'no_tournament'; end if;
  if t.status not in ('published', 'live') then raise exception 'not_open'; end if;
  select x into m from jsonb_array_elements(t.setup->'matches') x where x->>'id' = p_match limit 1;
  if m is null then raise exception 'no_match'; end if;
  tgt := coalesce((m->>'target')::int, 21); sa0 := coalesce((m->>'start_a')::int, 0); sb0 := coalesce((m->>'start_b')::int, 0);
  perform pg_advisory_xact_lock(hashtext('t_live:' || p_tid));
  select * into l from public.t_live where tournament_id = p_tid and match_id = p_match for update;

  if p_action = 'start' then
    if not mgr then raise exception 'unauthorized'; end if;
    if l.match_id is not null then raise exception 'already_started'; end if;
    if p_court is null or not (p_court = any(t.courts)) then raise exception 'bad_court'; end if;
    if exists (select 1 from public.t_live x where x.tournament_id = p_tid and x.status = 'playing' and x.court = p_court) then raise exception 'court_busy'; end if;
    -- 같은 선수가 다른 코트에서 뛰는 중이면 거부
    select array_agg(e) into ents from jsonb_array_elements(t.setup->'teams') tm, jsonb_array_elements_text(tm->'e') e where tm->>'id' in (m->>'a', m->>'b');
    if exists (select 1 from public.t_live x, jsonb_array_elements(t.setup->'matches') om, jsonb_array_elements(t.setup->'teams') tm, jsonb_array_elements_text(tm->'e') e
                where x.tournament_id = p_tid and x.status = 'playing' and om->>'id' = x.match_id and tm->>'id' in (om->>'a', om->>'b') and e = any(ents)) then
      raise exception 'player_busy';
    end if;
    insert into public.t_live (tournament_id, match_id, status, court, played_court, score_a, score_b) values (p_tid, p_match, 'playing', p_court, p_court, sa0, sb0) returning * into l;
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
      if not mgr and coalesce(l.referee, '') <> pid then raise exception 'not_referee'; end if;
      update public.t_live set referee = null, version = version + 1, updated_at = now() where tournament_id = p_tid and match_id = p_match returning * into l;
    else
      if not mgr and coalesce(l.referee, '') <> pid then raise exception 'not_referee'; end if;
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
  public.t_action(uuid, text, text, text, int, text, int, int, int, int) from public;
grant execute on function public.admin_tournament_save(uuid, text, text, date, text, int[], jsonb, int), public.admin_tournament_status(uuid, text, text),
  public.t_action(uuid, text, text, text, int, text, int, int, int, int) to anon, authenticated;
