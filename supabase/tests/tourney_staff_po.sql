-- 도우미 플레이오프 다음 경기 추가 (2026-12-18 김형준 "도우미도 플레이오프 경기 추가할 수 있게")
-- → psql -qAt -d <db> < supabase/tests/tourney_staff_po.sql. 줄마다 'ok 라벨' 또는 'FAIL …'. begin … rollback(실제 DB에서는 돌리지 말 것)
begin;
insert into public.admin_session (token, expires_at, role) values
 ('aaaaaaaa-0000-0000-0000-0000000000a2', now() + interval '1 day', 'operator'), ('bbbbbbbb-0000-0000-0000-0000000000b2', now() - interval '1 day', 'operator');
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
insert into public.tournaments (id, name, date, status, courts, setup, rev) values ('tp1', '시험', current_date, 'live', '{1,2}',
 '{"groups":[{"id":"g","name":"닭갈비","format":"ladder","target":25,"poTarget":25,"handicap":3,"poTeams":3,"court":1},{"id":"h","name":"랍스터","format":"league","target":21,"court":2}],
   "entrants":[],"teams":[{"id":"t1","group":"g","e":[]},{"id":"t2","group":"g","e":[]},{"id":"t3","group":"g","e":[]},{"id":"u1","group":"h","e":[]},{"id":"u2","group":"h","e":[]}],
   "matches":[{"id":"g-1","group":"g","no":1,"a":"t1","b":"t2"},{"id":"g-2","group":"g","no":2,"a":"t2","b":"t3"},{"id":"g-3","group":"g","no":3,"a":"t1","b":"t3"},{"id":"h-1","group":"h","no":1,"a":"u1","b":"u2"}]}', 7);
select pg_temp.eq('로그인 없음', $$select public.t_staff_po('12345678-0000-0000-0000-000000000000', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 7)$$, 'ERR unauthorized');
select pg_temp.eq('만료된 도우미', $$select public.t_staff_po('bbbbbbbb-0000-0000-0000-0000000000b2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 7)$$, 'ERR unauthorized');
select pg_temp.eq('rev 다르면 막음', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 6)$$, 'ERR conflict');
select pg_temp.eq('빈 목록', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('리그 경기는 못 붙임', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-9","group":"g","stage":"league","no":9,"a":"t2","b":"t3","start_a":0,"start_b":0,"target":25}]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('플레이오프 없는 조', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"h-l1","group":"h","stage":"l1","no":1,"a":"u1","b":"u2","start_a":3,"start_b":0,"target":21}]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('다른 조 팀', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"u1","start_a":3,"start_b":0,"target":25}]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('이미 있는 id', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('시작 점수 이상', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":30,"start_b":0,"target":25}]', 7)$$, 'ERR bad_matches');
select pg_temp.eq('계단 1 붙이기 → rev 8', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 7)::text$$, '8');
select pg_temp.eq('경기 5개', $$select jsonb_array_length(setup->'matches')::text from public.tournaments where id = 'tp1'$$, '5');
select pg_temp.eq('붙인 경기 그대로', $$select (setup->'matches'->4->>'id') || ' ' || (setup->'matches'->4->>'stage') || ' ' || (setup->'matches'->4->>'start_a') from public.tournaments where id = 'tp1'$$, 'g-l1 l1 3');
select pg_temp.eq('같은 경기 또 붙이면 막음', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l1","group":"g","stage":"l1","no":1,"a":"t2","b":"t3","start_a":3,"start_b":0,"target":25}]', 8)$$, 'ERR bad_matches');
select pg_temp.eq('다른 키는 버림 → rev 9', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l2","group":"g","stage":"l2","no":2,"a":"t1","b":"t2","start_a":3,"start_b":0,"target":25,"court":2,"evil":"x"}]', 8)::text$$, '9');
select pg_temp.eq('다른 키 없음', $$select ((setup->'matches'->5) ? 'evil')::text || ' ' || ((setup->'matches'->5) ? 'court')::text from public.tournaments where id = 'tp1'$$, 'false false');
update public.tournaments set status = 'draft' where id = 'tp1';
select pg_temp.eq('공개 안 된 대회', $$select public.t_staff_po('aaaaaaaa-0000-0000-0000-0000000000a2', 'tp1', '[{"id":"g-l3","group":"g","stage":"l3","no":3,"a":"t1","b":"t2","start_a":3,"start_b":0,"target":25}]', 9)$$, 'ERR not_open');
rollback;
