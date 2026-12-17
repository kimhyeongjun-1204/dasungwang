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
