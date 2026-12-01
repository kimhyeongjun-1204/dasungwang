-- 승부 예측 조별 경기 수: 주마다 바꿀 수 있게 (2026-12-01 돼장 "이번주 예측 소갈3경기 닭1경기로"). → psql -qAt -d <db> < supabase/tests/pred_quota.sql
-- 줄마다 'ok 라벨' 또는 'FAIL 라벨: 받은 값 ≠ 기대값'. 전부 begin … rollback 안에서 돌아서 끝나면 아무것도 남지 않음(실제 DB에서는 돌리지 말 것)
begin;
insert into public.app_state (id, state, rev) values (1, '{}'::jsonb, 1) on conflict (id) do nothing;
-- 2099-12-02: 기본(조 고정 A1·B2·C1) / 2099-12-09: predQuota B3·C1 / 2099-12-16: 잘못된 predQuota(합 5) → 기본 / 2099-12-23: 캐비어·랍스터 경기 없음
update public.app_state set rev = 1, state = jsonb_build_object('settings', '{}'::jsonb,
  'players', '[{"id":"u1","name":"가가","group":"A"}]'::jsonb,
  'weeks', (select jsonb_agg(w) from (values
    (jsonb_build_object('date', '2099-12-02', 'published', true, 'matches', '[{"id":"a1","pool":"A"},{"id":"a2","pool":"A"},{"id":"b1","pool":"B"},{"id":"b2","pool":"B"},{"id":"b3","pool":"B"},{"id":"c1","pool":"C"},{"id":"c2","pool":"C"}]'::jsonb)),
    (jsonb_build_object('date', '2099-12-09', 'published', true, 'predQuota', '{"B":3,"C":1}'::jsonb, 'matches', '[{"id":"a1","pool":"A"},{"id":"b1","pool":"B"},{"id":"b2","pool":"B"},{"id":"b3","pool":"B"},{"id":"c1","pool":"C"},{"id":"c2","pool":"C"}]'::jsonb)),
    (jsonb_build_object('date', '2099-12-16', 'published', true, 'predQuota', '{"A":1,"B":3,"C":1}'::jsonb, 'matches', '[{"id":"a1","pool":"A"},{"id":"b1","pool":"B"},{"id":"b2","pool":"B"},{"id":"b3","pool":"B"},{"id":"c1","pool":"C"},{"id":"c2","pool":"C"}]'::jsonb)),
    (jsonb_build_object('date', '2099-12-23', 'published', true, 'matches', '[{"id":"b1","pool":"B"},{"id":"b2","pool":"B"},{"id":"b3","pool":"B"},{"id":"c1","pool":"C"},{"id":"c2","pool":"C"}]'::jsonb)),
    (jsonb_build_object('date', '2099-12-30', 'published', false, 'predQuota', '{"B":3,"C":1}'::jsonb, 'matches', '[{"id":"b1","pool":"B"},{"id":"b2","pool":"B"},{"id":"b3","pool":"B"},{"id":"c1","pool":"C"}]'::jsonb))
  ) as t(w))) where id = 1;
create or replace function pg_temp.chk(d date, picks text) returns text language plpgsql as $$
declare j jsonb := (select jsonb_agg(jsonb_build_object('match', x, 'side', 'a')) from unnest(string_to_array(picks, ' ')) x);
begin
  perform public.pred_check(d, 'u1', 'safe', j); return 'pass';
exception when others then return sqlerrm;
end $$;
create or replace function pg_temp.eq(p_label text, got text, want text) returns text language sql as $$
  select case when got = want then 'ok ' || p_label else 'FAIL ' || p_label || ': ' || got || ' ≠ ' || want end $$;

select pg_temp.eq('기본 주 quota', public.prediction_quota('2099-12-02')::text, '{"A": 1, "B": 2, "C": 1}');
select pg_temp.eq('기본 주 A1·B2·C1 통과', pg_temp.chk('2099-12-02', 'a1 b1 b2 c1'), 'pass');
select pg_temp.eq('기본 주 B3·C1 거부', pg_temp.chk('2099-12-02', 'b1 b2 b3 c1'), 'bad_quota');
select pg_temp.eq('predQuota 주 quota(빠진 조는 0)', public.prediction_quota('2099-12-09')::text, '{"A": 0, "B": 3, "C": 1}');
select pg_temp.eq('predQuota 주 B3·C1 통과', pg_temp.chk('2099-12-09', 'b1 b2 b3 c1'), 'pass');
select pg_temp.eq('predQuota 주 A1·B2·C1 거부', pg_temp.chk('2099-12-09', 'a1 b1 b2 c1'), 'bad_quota');
select pg_temp.eq('잘못된 predQuota(합 5)는 기본', public.prediction_quota('2099-12-16')::text, '{"A": 1, "B": 2, "C": 1}');
select pg_temp.eq('잘못된 predQuota 주는 기본대로 검사', pg_temp.chk('2099-12-16', 'a1 b1 b2 c1'), 'pass');
select pg_temp.eq('공개 전 주의 predQuota는 안 읽음(기본)', public.prediction_quota('2099-12-30')::text, '{"A": 1, "B": 2, "C": 1}');
select pg_temp.eq('A 경기 없는 주(기본) → 고정 없이 아무 4경기', pg_temp.chk('2099-12-23', 'b1 b2 b3 c1'), 'pass');
select pg_temp.eq('잘못된 값들 → 기본', (select string_agg(public.pred_quota_of(q)::text, '|') from (values ('{"B":3}'::jsonb), ('{"A":-1,"B":4,"C":1}'), ('{"A":0.5,"B":2.5,"C":1}'), ('{"B":"3","C":1}'), ('{"B":3,"D":1}'), ('{"B":3,"C":1,"D":0}'), ('[1,2,1]'), ('"B3C1"'), (null)) t(q)),
  repeat('{"A": 1, "B": 2, "C": 1}|', 8) || '{"A": 1, "B": 2, "C": 1}');
select pg_temp.eq('quota 함수는 내부용(익명·로그인 실행 불가, 다른 예측 내부 함수와 같게)', has_function_privilege('anon', 'public.prediction_quota(date)', 'execute')::text || has_function_privilege('authenticated', 'public.pred_quota_of(jsonb)', 'execute')::text, 'falsefalse');
rollback;
