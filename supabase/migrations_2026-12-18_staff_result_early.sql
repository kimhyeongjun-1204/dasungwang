-- 도우미 결과 넣기: 목표 점수가 안 돼도 끝내기 (2026-12-18 20:45 김형준 "21점 안 되어도 경기 끝낼 수 있게, 13:15로 끝낸대")
-- t_staff_result만 바꿈: 시작 점수 이상 · 목표 점수 이하 · 비기지 않으면(이긴 팀 점수가 더 높으면) 저장. 태블릿 끝내기·점수 고치기(t_action)는 그대로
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
