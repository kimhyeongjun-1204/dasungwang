-- 도우미 순서 바꾸기 · 다른 코트로 보내기 (2026-12-17 김형준 "각 도우미(1시드 2시드 3시드) 맞춤형 … 도우미들 권한")
-- → psql -qAt -d <db> < supabase/tests/tourney_staff_queue.sql. 줄마다 'ok 라벨' 또는 'FAIL …'. begin … rollback(실제 DB에서는 돌리지 말 것)
begin;
insert into public.admin_session (token, expires_at, role) values
 ('aaaaaaaa-0000-0000-0000-0000000000a1', now() + interval '1 day', 'operator'), ('bbbbbbbb-0000-0000-0000-0000000000b1', now() - interval '1 day', 'operator');
create or replace function pg_temp.got(q text) returns text language plpgsql as $$
declare r text;
begin
  execute q into r; return coalesce(r, 'null');
exception when others then return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.eq(p_label text, q text, want text) returns text language plpgsql as $$
declare g text := pg_temp.got(q);
begin
  return case when g = want then 'ok ' || p_label else 'FAIL ' || p_label || ': ' || g || ' ≠ ' || want end;
end $$;
insert into public.tournaments (id, name, date, status, courts, setup, rev) values ('tq1', '시험', current_date, 'live', '{1,2}',
 '{"groups":[{"id":"a","name":"A","format":"league","target":21,"court":1},{"id":"b","name":"B","format":"league","target":21,"court":2}],
   "entrants":[],"teams":[{"id":"t1","group":"a","e":[]},{"id":"t2","group":"a","e":[]},{"id":"t3","group":"b","e":[]},{"id":"t4","group":"b","e":[]}],
   "matches":[{"id":"a-1","group":"a","no":1,"a":"t1","b":"t2"},{"id":"a-2","group":"a","no":2,"a":"t2","b":"t1"},{"id":"a-3","group":"a","no":3,"a":"t1","b":"t2"},
              {"id":"b-1","group":"b","no":1,"a":"t3","b":"t4"},{"id":"b-2","group":"b","no":2,"a":"t4","b":"t3"}],
   "order":{"1":["a-1","a-2","a-3"]}}', 5);
insert into public.t_live (tournament_id, match_id, status, court) values ('tq1', 'a-1', 'playing', 1);
select pg_temp.eq('로그인 없음', $$select public.t_staff_queue('12345678-0000-0000-0000-000000000000', 'tq1', 1, '["a-3","a-2"]', null, 5)$$, 'ERR unauthorized');
select pg_temp.eq('만료된 도우미', $$select public.t_staff_queue('bbbbbbbb-0000-0000-0000-0000000000b1', 'tq1', 1, '["a-3","a-2"]', null, 5)$$, 'ERR unauthorized');
select pg_temp.eq('rev 다르면 막음', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 1, '["a-1","a-3","a-2"]', null, 4)$$, 'ERR conflict');
select pg_temp.eq('없는 코트', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 9, '["a-1"]', null, 5)$$, 'ERR bad_court');
select pg_temp.eq('없는 경기', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 1, '["zz"]', null, 5)$$, 'ERR bad_ids');
select pg_temp.eq('순서 바꾸기 → rev 6', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 1, '["a-1","a-3","a-2"]', null, 5)::text$$, '6');
select pg_temp.eq('1코트 순서 저장', $$select setup->'order'->>'1' from public.tournaments where id = 'tq1'$$, '["a-1", "a-3", "a-2"]');
select pg_temp.eq('진행 중 경기는 못 보냄', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 2, '["a-1","b-1","b-2"]', 'a-1', 6)$$, 'ERR match_in_play');
select pg_temp.eq('보낼 경기는 목록에 있어야 함', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 2, '["b-1","b-2"]', 'a-2', 6)$$, 'ERR bad_ids');
select pg_temp.eq('a-2를 2코트로 → rev 7', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 2, '["a-2","b-1","b-2"]', 'a-2', 6)::text$$, '7');
select pg_temp.eq('a-2 court = 2', $$select m->>'court' from public.tournaments t, jsonb_array_elements(t.setup->'matches') m where t.id = 'tq1' and m->>'id' = 'a-2'$$, '2');
select pg_temp.eq('1코트 순서에서 빠짐', $$select setup->'order'->>'1' from public.tournaments where id = 'tq1'$$, '["a-1", "a-3"]');
select pg_temp.eq('2코트 순서', $$select setup->'order'->>'2' from public.tournaments where id = 'tq1'$$, '["a-2", "b-1", "b-2"]');
select pg_temp.eq('다른 경기 court는 그대로', $$select count(*)::text from public.tournaments t, jsonb_array_elements(t.setup->'matches') m where t.id = 'tq1' and m ? 'court'$$, '1');
update public.tournaments set status = 'draft' where id = 'tq1';
select pg_temp.eq('공개 전이면 막음', $$select public.t_staff_queue('aaaaaaaa-0000-0000-0000-0000000000a1', 'tq1', 1, '["a-1"]', null, 7)$$, 'ERR not_open');
select pg_temp.eq('anon이 부를 수 있음', $$select has_function_privilege('anon', 'public.t_staff_queue(uuid, text, int, jsonb, text, int)', 'execute')::text$$, 'true');
rollback;
