import Link from "next/link";
import { addMemo, deleteMemo, togglePinMemo } from "@/app/memoActions";
import { SubmitButton } from "@/components/SubmitButton";
import type { Actor } from "@/lib/auth";
import { TIME_ZONE } from "@/lib/time";
import { MEMO_COLORS, type Memo, type MemoColor, type Room } from "@/lib/types";

const PAPER: Record<MemoColor, string> = {
  yellow: "bg-yellow-100 ring-yellow-300",
  pink: "bg-pink-100 ring-pink-300",
  green: "bg-lime-100 ring-lime-300",
  blue: "bg-sky-100 ring-sky-300",
};
const DOT: Record<MemoColor, string> = {
  yellow: "bg-yellow-300",
  pink: "bg-pink-300",
  green: "bg-lime-300",
  blue: "bg-sky-300",
};
const COLOR_LABEL: Record<MemoColor, string> = { yellow: "노랑", pink: "분홍", green: "연두", blue: "하늘" };

function when(iso: string): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: TIME_ZONE,
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/** 선생님들이 같이 보는 메모 패드 (홈) */
export function MemoBoard({
  memos,
  rooms,
  actor,
  returnTo,
  broken,
  bare = false,
}: {
  bare?: boolean; // 홈 위젯 안: 카드 테두리와 제목 없이
  memos: Memo[];
  rooms: Room[];
  actor: Actor;
  returnTo: string;
  broken: boolean; // 메모 테이블이 아직 없음
}) {
  const signedIn = Boolean(actor.teacher || actor.isAdmin);
  const canEdit = (m: Memo) => actor.isAdmin || (actor.teacher !== null && (m.teacherId === null || m.teacherId === actor.teacher.id));
  const roomName = (id: number | null) => rooms.find((r) => r.id === id)?.name ?? "";

  return (
    <section
      id="memos"
      aria-label="메모 패드"
      className={bare ? "scroll-mt-4 space-y-2.5" : "scroll-mt-4 space-y-2.5 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200"}
    >
      {!bare && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold">📝 메모 패드</h2>
          <span className="text-xs text-slate-400">{memos.length > 0 && `${memos.length}장`}</span>
        </div>
      )}

      {broken ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          메모를 저장할 곳이 아직 없어요. 관리자가 Supabase SQL Editor에서 <b>supabase/migrations/004_memos_shared_rooms.sql</b>을 한 번 실행하면 바로 쓸 수 있어요.
        </p>
      ) : signedIn ? (
        <details className="group rounded-xl bg-slate-50 ring-1 ring-slate-200" open={memos.length === 0}>
          <summary className="cursor-pointer list-none px-3 py-2 text-sm font-bold text-sky-700 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">+ 메모 남기기</span>
            <span className="hidden group-open:inline">새 메모</span>
          </summary>
          <form action={addMemo} className="space-y-2 px-3 pb-3">
            <input type="hidden" name="returnTo" value={returnTo} />
            <textarea
              name="body"
              required
              maxLength={300}
              rows={3}
              placeholder={"예: 시청각실 빔프로젝터 리모컨은 교무실에 있어요.\n학생 이름 등 개인정보는 적지 말아 주세요."}
              className="field bg-white"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex gap-1" role="radiogroup" aria-label="메모지 색">
                {MEMO_COLORS.map((c, i) => (
                  <label key={c} className="cursor-pointer rounded-full p-0.5 ring-2 ring-transparent has-[:checked]:ring-slate-700" title={COLOR_LABEL[c]}>
                    <input type="radio" name="color" value={c} defaultChecked={i === 0} className="sr-only" />
                    <span className={`block size-6 rounded-full ${DOT[c]}`} />
                    <span className="sr-only">{COLOR_LABEL[c]}</span>
                  </label>
                ))}
              </span>
              <select name="roomId" defaultValue="" className="field h-9 w-auto flex-1 bg-white py-0 text-sm" aria-label="관련 특별실">
                <option value="">특별실 상관없음</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <SubmitButton className="btn-primary" pendingText="붙이는 중" doneText="붙임">
                붙이기
              </SubmitButton>
            </div>
          </form>
        </details>
      ) : (
        <p className="text-xs text-slate-500">
          <Link href={`/login?next=${encodeURIComponent(returnTo)}`} className="font-semibold text-sky-700 underline">
            교사 코드로 들어오면
          </Link>{" "}
          메모를 남길 수 있어요.
        </p>
      )}

      {memos.length > 0 && (
        <ul className={bare ? "grid grid-cols-1 gap-2 @sm:grid-cols-2 @3xl:grid-cols-3" : "grid grid-cols-1 gap-2 min-[420px]:grid-cols-2"}>
          {memos.map((m, i) => (
            <li
              key={m.id}
              className={`relative flex flex-col rounded-lg p-3 shadow-sm ring-1 ring-inset ${PAPER[m.color] ?? PAPER.yellow} ${
                i % 2 ? "rotate-[0.4deg]" : "-rotate-[0.4deg]"
              }`}
            >
              {m.pinned && (
                <span className="absolute -top-1.5 right-2 text-base" aria-label="고정됨">
                  📌
                </span>
              )}
              {m.roomId && roomName(m.roomId) && (
                <span className="mb-1 self-start rounded bg-white/70 px-1.5 py-0.5 text-[11px] font-bold text-slate-700">{roomName(m.roomId)}</span>
              )}
              <p className="whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-slate-800">{m.body}</p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 pt-2 text-[11px] text-slate-500">
                <span>
                  {m.author || "선생님"} · {when(m.createdAt)}
                </span>
                {canEdit(m) && (
                  <span className="ml-auto flex shrink-0 gap-1">
                    <form action={togglePinMemo}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SubmitButton className="rounded px-1.5 py-0.5 font-semibold text-slate-600 hover:bg-white/70" pendingText="…" doneText={null}>
                        {m.pinned ? "고정 풀기" : "고정"}
                      </SubmitButton>
                    </form>
                    <form action={deleteMemo}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <SubmitButton className="rounded px-1.5 py-0.5 font-semibold text-rose-600 hover:bg-white/70" pendingText="…" doneText={null}>
                        떼기
                      </SubmitButton>
                    </form>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
