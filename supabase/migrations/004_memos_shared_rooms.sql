-- 004: 메모 패드, 민원 면담실
-- Supabase SQL Editor에 그대로 붙여넣어 실행하세요. 여러 번 실행해도 안전해요.
-- (시정 모드, 중등 시정, 같이 쓰는 공간, 방과후는 이미 있는 테이블에 저장해서 따로 실행할 것이 없어요.)

-- 메모 패드: 선생님들이 함께 보는 짧은 메모 (학생 개인정보는 적지 않기)
create table if not exists public.memos (
  id          bigint generated always as identity primary key,                 -- 메모 번호
  body        text not null check (char_length(body) between 1 and 300),        -- 내용
  author      text not null default '' check (char_length(author) <= 40),       -- 쓴 사람 표시
  teacher_id  bigint references public.teachers(id) on delete set null,         -- 쓴 교사 (지울 권한)
  color       text not null default 'yellow'
              check (color in ('yellow', 'pink', 'green', 'blue')),             -- 메모지 색
  pinned      boolean not null default false,                                   -- 맨 앞에 고정
  room_id     bigint references public.rooms(id) on delete set null,            -- 관련 특별실 (선택)
  created_at  timestamptz not null default now()                                -- 쓴 시각
);

create index if not exists memos_created_idx on public.memos (pinned desc, created_at desc);

alter table public.memos enable row level security;
drop policy if exists "server app" on public.memos;
create policy "server app" on public.memos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.memos to anon, authenticated;

-- 같이 쓰는 공간: 민원 면담실이 없으면 만든다
insert into public.rooms (name, created_by) values ('민원 면담실', '초기 설정')
on conflict (name) do nothing;

-- 앱이 새 테이블을 바로 알아보도록 API 캐시 새로 고침
notify pgrst, 'reload schema';
