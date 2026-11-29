"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorFromCode, actorLabel, canManage, currentActor, signInTeacher, signOut, type Actor } from "@/lib/auth";
import { ensureScheduled } from "@/lib/schedule";
import { roomNow } from "@/lib/status";
import { getStore } from "@/lib/store";
import { isValidDate, isValidTime, nowTimeInSeoul, shiftDate, todayInSeoul } from "@/lib/time";
import {
  AuthError,
  ConflictError,
  DuplicateError,
  NotFoundError,
  StateError,
  type StatusAction,
} from "@/lib/types";
import { parseReservationForm, type FieldErrors } from "@/lib/validation";

export interface FormState {
  errors: FieldErrors;
  values?: Record<string, string>;
}

/** 돌아갈 주소. 우리 앱 안의 경로만 허용 */
function safeReturn(raw: FormDataEntryValue | null, fallback: string): string {
  const s = String(raw ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

function withNotice(path: string, notice?: string, failed = false): string {
  if (!notice) return path;
  const url = new URL(path, "http://x");
  url.searchParams.set("notice", notice);
  if (failed) url.searchParams.set("tone", "error");
  else url.searchParams.delete("tone");
  return url.pathname + url.search + url.hash;
}

function homeFor(date: string) {
  return isValidDate(date) ? `/?date=${date}` : "/";
}

function messageOf(err: unknown, fallback: string): string {
  if (
    err instanceof ConflictError ||
    err instanceof NotFoundError ||
    err instanceof StateError ||
    err instanceof AuthError ||
    err instanceof DuplicateError
  ) {
    return err.message;
  }
  console.error(err);
  return fallback;
}

/** 폼에 코드가 있으면 그 코드로(특별실 화면), 없으면 이 브라우저 로그인으로 사람을 확인 */
async function resolveActor(form: FormData): Promise<Actor | null> {
  const code = String(form.get("code") ?? "").trim();
  if (code) {
    const a = await actorFromCode(code);
    if (!a) throw new AuthError("코드가 맞지 않아요. 다시 입력해 주세요.");
    return a;
  }
  const a = await currentActor();
  return a.teacher || a.isAdmin ? a : null;
}

// ───────────── 로그인 ─────────────

export async function login(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const code = String(form.get("code") ?? "").trim();
  const next = safeReturn(form.get("next"), "/");
  if (!/^\d{4,8}$/.test(code)) return { error: "숫자 코드를 입력해 주세요." };
  const teacher = await signInTeacher(code);
  if (!teacher) return { error: "코드가 맞지 않아요. 관리자에게 받은 코드를 확인해 주세요." };
  redirect(withNotice(next, `${teacher.name} 선생님, 반가워요.`));
}

export async function logout() {
  await signOut();
  redirect(withNotice("/", "로그아웃했어요."));
}

// ───────────── 예약 ─────────────

export async function saveReservation(_prev: FormState, form: FormData): Promise<FormState> {
  const { values, input, errors } = parseReservationForm(form);
  if (!input) return { errors, values };

  const actor = await currentActor();
  if (!actor.teacher && !actor.isAdmin) {
    return { errors: { form: "예약하려면 먼저 교사 코드로 들어와 주세요." }, values };
  }
  const idRaw = String(form.get("id") ?? "");
  const weeks = Math.max(1, Math.min(20, Number(form.get("repeatWeeks") ?? 1) || 1));
  const store = getStore();
  let notice = "예약을 추가했어요.";
  try {
    if (idRaw) {
      const current = await store.getReservation(Number(idRaw));
      if (!current) throw new NotFoundError();
      if (!canManage(current, actor)) throw new AuthError();
      await store.updateReservation(Number(idRaw), { ...input, roleLabel: current.roleLabel });
      notice = "예약을 수정했어요.";
    } else {
      const base = {
        ...input,
        roleLabel: actorLabel(actor),
        teacherId: actor.teacher?.id ?? null,
        source: "manual" as const,
      };
      await store.createReservation(base);
      const skipped: string[] = [];
      for (let w = 1; w < weeks; w++) {
        const d = shiftDate(input.useDate, 7 * w);
        try {
          await store.createReservation({ ...base, useDate: d });
        } catch (err) {
          if (err instanceof ConflictError) skipped.push(d.slice(5).replace("-", "/"));
          else throw err;
        }
      }
      if (weeks > 1) {
        notice = `매주 ${weeks}번 예약했어요.`;
        if (skipped.length) notice += ` (${skipped.join(", ")}은 겹쳐서 빼고)`;
      }
    }
  } catch (err) {
    const message = messageOf(err, "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    if (err instanceof ConflictError) return { errors: { startTime: message, form: message }, values };
    return { errors: { form: message }, values };
  }
  revalidatePath("/");
  redirect(withNotice(homeFor(input.useDate), notice));
}

const ACTION_DONE: Record<StatusAction, string> = {
  start: "사용을 확인했어요.",
  end: "사용을 마쳤어요. 남은 시간은 다른 선생님이 쓸 수 있어요.",
  unused: "미사용으로 바꿨어요. 이 시간은 다른 선생님이 쓸 수 있어요.",
};

export async function changeStatus(form: FormData) {
  const id = Number(form.get("id"));
  const action = String(form.get("action")) as StatusAction;
  const back = safeReturn(form.get("returnTo"), homeFor(String(form.get("date") ?? "")));
  let notice: string;
  let failed = false;
  try {
    if (!["start", "unused", "end"].includes(action)) throw new StateError("알 수 없는 동작이에요.");
    const store = getStore();
    const r = await store.getReservation(id);
    if (!r) throw new NotFoundError();
    const actor = await resolveActor(form);
    if (!canManage(r, actor)) throw new AuthError();
    await store.changeStatus(id, action);
    notice = ACTION_DONE[action];
  } catch (err) {
    notice = messageOf(err, "상태를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    failed = true;
  }
  revalidatePath("/");
  redirect(withNotice(back, notice, failed));
}

export async function deleteReservation(form: FormData) {
  const id = Number(form.get("id"));
  const date = String(form.get("date") ?? "");
  let notice = "예약을 삭제했어요.";
  let failed = false;
  try {
    const store = getStore();
    const r = await store.getReservation(id);
    if (!r) throw new NotFoundError();
    if (!canManage(r, await currentActor())) throw new AuthError();
    if (r.scheduleId) {
      // 시간표 예약은 지우면 다시 생기므로 미사용으로 바꾼다
      await store.changeStatus(id, "unused");
      notice = "시간표 예약이라 삭제 대신 미사용으로 바꿨어요.";
    } else {
      await store.deleteReservation(id);
    }
  } catch (err) {
    notice = messageOf(err, "삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    failed = true;
  }
  revalidatePath("/");
  redirect(withNotice(homeFor(date), notice, failed));
}

/** 비어 있는 특별실을 지금 바로 사용 (사진의 "Room Available" 버튼) */
export async function useNow(form: FormData) {
  const roomId = Number(form.get("roomId"));
  const end = String(form.get("end") ?? "");
  const purpose = String(form.get("purpose") ?? "").trim().slice(0, 100) || "바로 사용";
  const back = safeReturn(form.get("returnTo"), `/rooms/${roomId}`);
  let notice: string;
  let failed = false;
  try {
    if (!isValidTime(end)) throw new StateError("끝나는 시각을 골라 주세요.");
    const actor = await resolveActor(form);
    if (!actor) throw new AuthError("교사 코드를 입력해야 바로 쓸 수 있어요.");
    const store = getStore();
    const today = todayInSeoul();
    const now = nowTimeInSeoul();
    if (end <= now) throw new StateError("끝나는 시각이 이미 지났어요.");
    await ensureScheduled(today);
    const state = roomNow(
      (await store.listReservations(today)).filter((r) => r.roomId === roomId),
      now,
    );
    if (state.kind === "busy") throw new ConflictError("방금 다른 선생님이 사용을 시작했어요.");
    const nowIso = new Date().toISOString();
    await store.createReservation({
      roomId,
      useDate: today,
      startTime: now,
      endTime: end,
      purpose,
      roleLabel: actorLabel(actor),
      teacherId: actor.teacher?.id ?? null,
      source: "walkin",
      status: "in_use",
      actualStartAt: nowIso,
      confirmedAt: nowIso,
    });
    notice = `${end}까지 사용으로 표시했어요.`;
  } catch (err) {
    notice = messageOf(err, "사용으로 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    failed = true;
  }
  revalidatePath("/");
  redirect(withNotice(back, notice, failed));
}
