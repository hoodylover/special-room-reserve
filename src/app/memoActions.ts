"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorLabel, currentActor } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { MEMO_COLORS, type MemoColor, type MemoKind } from "@/lib/types";

function back(raw: FormDataEntryValue | null, notice: string, failed = false): never {
  const s = String(raw ?? "");
  const url = new URL(s.startsWith("/") && !s.startsWith("//") ? s : "/", "http://x");
  url.searchParams.set("notice", notice);
  if (failed) url.searchParams.set("tone", "error");
  else url.searchParams.delete("tone");
  // 홈에서는 메모 위젯으로, 공유 사항 탭에서는 그 자리 그대로
  url.hash = url.pathname === "/" ? "memos" : "";
  revalidatePath("/", "layout");
  redirect(url.pathname + url.search + url.hash);
}

/** 메모 붙이기: 교사 코드나 관리자로 들어온 사람만 (아무나 링크로 쓰지 못하게) */
export async function addMemo(form: FormData) {
  const ret = form.get("returnTo");
  const actor = await currentActor();
  if (!actor.teacher && !actor.isAdmin) back(ret, "메모는 교사 코드로 들어온 뒤 남길 수 있어요.", true);
  const kind: MemoKind = form.get("kind") === "notice" ? "notice" : "memo";
  const body = String(form.get("body") ?? "").trim().slice(0, kind === "notice" ? 1000 : 300);
  if (!body) back(ret, kind === "notice" ? "공지 내용을 적어 주세요." : "메모 내용을 적어 주세요.", true);
  const c = String(form.get("color") ?? "yellow") as MemoColor;
  const roomRaw = Number(form.get("roomId"));
  try {
    await getStore().createMemo({
      kind,
      body,
      author: actorLabel(actor).slice(0, 40),
      teacherId: actor.teacher?.id ?? null,
      color: MEMO_COLORS.includes(c) ? c : "yellow",
      roomId: Number.isInteger(roomRaw) && roomRaw > 0 ? roomRaw : null,
    });
  } catch (err) {
    console.error(err);
    back(
      ret,
      kind === "notice"
        ? "공지를 저장하지 못했어요. 관리자에게 supabase/migrations/005_notices.sql 실행을 부탁해 주세요."
        : "메모를 저장하지 못했어요. 관리자에게 supabase/migrations/004 실행을 부탁해 주세요.",
      true,
    );
  }
  back(ret, kind === "notice" ? "공지를 올렸어요." : "메모를 붙였어요.");
}

async function ownMemo(form: FormData) {
  const id = Number(form.get("id"));
  const [actor, memo] = await Promise.all([currentActor(), getStore().getMemo(id)]);
  if (!memo) back(form.get("returnTo"), "이미 지운 메모예요.", true);
  const mine = actor.isAdmin || (actor.teacher !== null && (memo.teacherId === null || memo.teacherId === actor.teacher.id));
  if (!mine) back(form.get("returnTo"), "쓴 선생님이나 관리자만 바꿀 수 있어요.", true);
  return memo;
}

export async function deleteMemo(form: FormData) {
  const memo = await ownMemo(form);
  await getStore().deleteMemo(memo.id);
  back(form.get("returnTo"), memo.kind === "notice" ? "공지를 내렸어요." : "메모를 뗐어요.");
}

export async function togglePinMemo(form: FormData) {
  const memo = await ownMemo(form);
  await getStore().setMemoPinned(memo.id, !memo.pinned);
  back(form.get("returnTo"), memo.pinned ? "고정을 풀었어요." : "맨 앞에 고정했어요.");
}
