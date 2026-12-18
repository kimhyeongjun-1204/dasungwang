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
