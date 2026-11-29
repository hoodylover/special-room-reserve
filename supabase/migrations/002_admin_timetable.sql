-- 002: 관리자·교사 코드·반·교시·반별 시간표·사용 확인
-- Supabase SQL Editor에 그대로 붙여넣어 실행하세요. 여러 번 실행해도 안전해요.

-- 교사 (코드는 해시로만 저장)
create table if not exists public.teachers (
  id          bigint generated always as identity primary key,
  name        text not null check (char_length(name) between 1 and 40),
  code_hash   text not null unique,
  created_at  timestamptz not null default now()
);

-- 반
create table if not exists public.classes (
  id          bigint generated always as identity primary key,
  name        text not null unique check (char_length(name) between 1 and 20),
  teacher_id  bigint references public.teachers(id) on delete set null,  -- 담임
  created_at  timestamptz not null default now()
);

-- 교시
create table if not exists public.periods (
  no          int primary key,
  label       text not null,
  start_time  time not null,
  end_time    time not null,
  check (start_time < end_time)
);

-- 반별 고정 시간표 (매주 반복)
create table if not exists public.schedules (
  id          bigint generated always as identity primary key,
  class_id    bigint not null references public.classes(id) on delete cascade,
  room_id     bigint not null references public.rooms(id) on delete cascade,
  teacher_id  bigint references public.teachers(id) on delete set null,  -- 비어 있으면 담임
  weekday     int not null check (weekday between 1 and 7),               -- 1=월 … 5=금
  start_time  time not null,
  end_time    time not null,
  note        text not null default '' check (char_length(note) <= 40),  -- 과목·활동
  created_at  timestamptz not null default now(),
  check (start_time < end_time)
);

-- 앱 설정 (관리자 코드 해시 등)
create table if not exists public.app_settings (
  key    text primary key,
  value  text not null
);

-- 예약에 칸 추가
alter table public.reservations add column if not exists teacher_id bigint references public.teachers(id) on delete set null;
alter table public.reservations add column if not exists class_id bigint references public.classes(id) on delete set null;
alter table public.reservations add column if not exists schedule_id bigint references public.schedules(id) on delete set null;
alter table public.reservations add column if not exists source text not null default 'manual';
alter table public.reservations add column if not exists confirmed_at timestamptz;          -- 실제 사용 확인 시각
alter table public.reservations add column if not exists checkin_misses int not null default 0; -- 사용 확인 무응답 횟수
alter table public.reservations add column if not exists released_reason text;              -- 미사용 처리 이유 (no_response 등)

-- 같은 시간표가 같은 날짜에 두 번 생기지 않게
create unique index if not exists reservations_schedule_date_uq
  on public.reservations (schedule_id, use_date) where schedule_id is not null;

-- 접근 권한: 서버만 키를 가지고 있고, 앱이 교사 코드로 권한을 확인해요
alter table public.teachers enable row level security;
alter table public.classes enable row level security;
alter table public.periods enable row level security;
alter table public.schedules enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "server app" on public.teachers;
create policy "server app" on public.teachers for all to anon, authenticated using (true) with check (true);
drop policy if exists "server app" on public.classes;
create policy "server app" on public.classes for all to anon, authenticated using (true) with check (true);
drop policy if exists "server app" on public.periods;
create policy "server app" on public.periods for all to anon, authenticated using (true) with check (true);
drop policy if exists "server app" on public.schedules;
create policy "server app" on public.schedules for all to anon, authenticated using (true) with check (true);
drop policy if exists "server app" on public.app_settings;
create policy "server app" on public.app_settings for all to anon, authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.rooms, public.reservations, public.teachers, public.classes,
  public.periods, public.schedules, public.app_settings
  to anon, authenticated;

-- 기본 교시 (초등 40분 기준, 관리자 화면에서 바꿀 수 있어요)
insert into public.periods (no, label, start_time, end_time) values
  (1, '1교시', '09:00', '09:40'),
  (2, '2교시', '09:50', '10:30'),
  (3, '3교시', '10:40', '11:20'),
  (4, '4교시', '11:30', '12:10'),
  (5, '5교시', '13:00', '13:40'),
  (6, '6교시', '13:50', '14:30'),
  (7, '7교시', '14:40', '15:20')
on conflict (no) do nothing;
