-- 003: 기초 시간표 (전담 시간표 가져오기, 교실 수업, 우선 배정)
-- Supabase SQL Editor에 그대로 붙여넣어 실행하세요. 여러 번 실행해도 안전해요.

-- 반 없이 대상만 있는 칸(예: 3·4학년 우선 배정), 특별실이 아닌 곳(교실)도 담을 수 있게
alter table public.schedules alter column class_id drop not null;
alter table public.schedules alter column room_id drop not null;
alter table public.schedules add column if not exists target text not null default '';  -- 대상 (반이 없을 때)
alter table public.schedules add column if not exists place text not null default '';   -- 장소 (특별실이 아닐 때)

do $$ begin
  alter table public.schedules add constraint schedules_target_len check (char_length(target) <= 30);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.schedules add constraint schedules_place_len check (char_length(place) <= 30);
exception when duplicate_object then null; end $$;

create index if not exists schedules_weekday_idx on public.schedules (weekday);

grant select, insert, update, delete on public.schedules to anon, authenticated;

-- 앱이 새 칸을 바로 알아보도록 API 캐시 새로 고침
notify pgrst, 'reload schema';
