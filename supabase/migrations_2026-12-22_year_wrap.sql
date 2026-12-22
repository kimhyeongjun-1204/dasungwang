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
