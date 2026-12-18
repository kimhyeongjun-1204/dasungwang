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
