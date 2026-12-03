-- 006: 교사 학교급(초등/중등)과 관리자 권한
-- Supabase SQL Editor에 그대로 붙여넣어 실행하세요. 여러 번 실행해도 안전해요.
-- (가입 신청 목록은 이미 있는 app_settings에 저장해서 새 표가 필요 없어요)

alter table public.teachers add column if not exists school_level text;
alter table public.teachers add column if not exists is_admin boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'teachers_school_level_check') then
    alter table public.teachers
      add constraint teachers_school_level_check check (school_level is null or school_level in ('elem', 'mid'));
  end if;
end $$;

-- 앱(anon 키)이 새 칸을 읽고 쓸 수 있게
grant select, insert, update, delete on public.teachers to anon, authenticated;
grant select, insert, update on public.app_settings to anon, authenticated;

-- Supabase가 새 칸을 바로 알아보게
notify pgrst, 'reload schema';
