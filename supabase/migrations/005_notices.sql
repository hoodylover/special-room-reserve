-- 005: 공유 사항 탭 (공유 메모 / 공지사항)
-- Supabase SQL Editor에 그대로 붙여넣어 실행하세요. 여러 번 실행해도 안전해요.
-- (004를 아직 실행하지 않았다면 004를 먼저 실행해 주세요.)
-- 방과후 시간은 이미 있는 설정 표(app_settings)에 저장해서 따로 실행할 것이 없어요.

-- 메모 종류: memo = 공유 메모(메모지), notice = 공지사항
alter table public.memos add column if not exists kind text not null default 'memo';
alter table public.memos drop constraint if exists memos_kind_check;
alter table public.memos add constraint memos_kind_check check (kind in ('memo', 'notice'));

-- 공지사항은 조금 길게 쓸 수 있게 (메모 300자 → 1000자까지)
alter table public.memos drop constraint if exists memos_body_check;
alter table public.memos add constraint memos_body_check check (char_length(body) between 1 and 1000);

create index if not exists memos_kind_idx on public.memos (kind, pinned desc, created_at desc);

grant select, insert, update, delete on public.memos to anon, authenticated;

-- 앱이 새 칸을 바로 알아보도록 API 캐시 새로 고침
notify pgrst, 'reload schema';
