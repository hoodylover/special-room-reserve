"use server";

import { findRequestByCode } from "@/lib/signup";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorFromCode, actorLabel, canManage, currentActor, signInTeacher, signOut, type Actor } from "@/lib/auth";
import { blockedOn, getCalendar } from "@/lib/calendar";
import { lessonClashes, throwIfClash } from "@/lib/occupancy";
import { MAX_WEEKS, sameSeries } from "@/lib/series";
import { ensureScheduled } from "@/lib/schedule";
import { roomNow } from "@/lib/status";
import { getStore } from "@/lib/store";
import { isValidDate, isValidTime, nowTimeInSeoul, shiftDate, todayInSeoul, weekdayOf } from "@/lib/time";
import { addWait, blockingFor, listWaits, removeWait } from "@/lib/waitlist";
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
  /** 시간이 겹쳐서 못 잡았을 때: 대기 신청을 할 수 있어요 */
  waitable?: boolean;
}


function shortDate(d: string) {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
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
  if (!teacher) {
    if (await findRequestByCode(code)) return { error: "아직 관리자 승인 전이에요. 승인되면 이 코드로 들어올 수 있어요." };
    return { error: "코드가 맞지 않아요. 관리자에게 받은 코드를 확인해 주세요." };
  }
  redirect(withNotice(next, `${teacher.name} 선생님, 반가워요.`));
}

export async function logout() {
  await signOut();
  redirect(withNotice("/", "로그아웃했어요."));
}

// ───────────── 예약 ─────────────

export async function saveReservation(_prev: FormState, form: FormData): Promise<FormState> {
  const { values, input, errors } = parseReservationForm(form);
  const repeat = String(form.get("repeat") ?? "1");
  const repeatUntil = String(form.get("repeatUntil") ?? "");
  Object.assign(values, { repeat, repeatUntil });
  if (!input) return { errors, values };

  const actor = await currentActor();
  if (!actor.teacher && !actor.isAdmin) {
    return { errors: { form: "예약하려면 먼저 교사 코드로 들어와 주세요." }, values };
  }
  const idRaw = String(form.get("id") ?? "");
  const store = getStore();
  const calendar = await getCalendar();
  let notice = "예약을 추가했어요.";
  try {
    // 학사일정에서 '예약 막기'인 날은 관리자만 예약할 수 있어요
    const blocked = blockedOn(calendar, input.useDate);
    const before = idRaw ? await store.getReservation(Number(idRaw)) : null;
    if (blocked && !actor.isAdmin && before?.useDate !== input.useDate) {
      return { errors: { useDate: `${blocked.label} 날이라 예약이 막혀 있어요.`, form: `${blocked.label} 날이라 예약이 막혀 있어요. 꼭 필요하면 관리자에게 말해 주세요.` }, values };
    }
    if (idRaw) {
      const current = before;
      if (!current) throw new NotFoundError();
      if (!canManage(current, actor)) throw new AuthError();
      // 아직 예약으로 안 만들어진 날의 시간표·방과후 수업 위로 옮기지 않게
      const moved = current.roomId !== input.roomId || current.useDate !== input.useDate || current.startTime !== input.startTime || current.endTime !== input.endTime;
      if (moved) throwIfClash((await lessonClashes(input.roomId, [input.useDate], input.startTime, input.endTime, current.id)).get(input.useDate));
      await store.updateReservation(Number(idRaw), { ...input, roleLabel: current.roleLabel });
      notice = "예약을 수정했어요.";
    } else {
      // 반복: 몇 주 동안 또는 정한 날(학기 끝)까지 매주 같은 요일·시간
      let dates = [input.useDate];
      if (repeat === "until" || repeat === "term") {
        if (!isValidDate(repeatUntil) || repeatUntil < input.useDate) {
          return { errors: { form: "반복이 끝나는 날을 예약 날짜 뒤로 골라 주세요." }, values };
        }
        dates = [];
        for (let d = input.useDate; d <= repeatUntil && dates.length < MAX_WEEKS; d = shiftDate(d, 7)) dates.push(d);
      } else {
        const weeks = Math.max(1, Math.min(MAX_WEEKS, Number(repeat) || 1));
        dates = Array.from({ length: weeks }, (_, w) => shiftDate(input.useDate, 7 * w));
      }
      const base = {
        ...input,
        roleLabel: actorLabel(actor),
        teacherId: actor.teacher?.id ?? null,
        source: "manual" as const,
      };
      // 시간표·방과후 고정 수업은 그날 화면을 열 때 예약으로 만들어져서, 먼 날은 아직 없을 수 있어요. 미리 확인해요.
      const lessons = await lessonClashes(input.roomId, dates, input.startTime, input.endTime);
      if (dates.length === 1) {
        throwIfClash(lessons.get(input.useDate));
        await store.createReservation(base);
      } else {
        const made: string[] = [];
        const clash: string[] = [];
        const closed: string[] = [];
        for (const d of dates) {
          if (blockedOn(calendar, d) && !actor.isAdmin) {
            closed.push(shortDate(d));
            continue;
          }
          if (lessons.has(d)) {
            clash.push(shortDate(d));
            continue;
          }
          try {
            await store.createReservation({ ...base, useDate: d });
            made.push(d);
          } catch (err) {
            if (err instanceof ConflictError) clash.push(shortDate(d));
            else throw err;
          }
        }
        if (made.length === 0) throw new ConflictError("반복할 날이 모두 겹치거나 막혀 있어서 한 번도 예약하지 못했어요.");
        notice = `매주 ${"월화수목금토일"[weekdayOf(input.useDate) - 1]}요일 ${made.length}번 예약했어요 (${shortDate(made[0])}~${shortDate(made.at(-1)!)}).`;
        if (clash.length) notice += ` 겹친 날 ${clash.join(", ")}은 빼고 했어요.`;
        if (closed.length) notice += ` 학사일정으로 막힌 날 ${closed.join(", ")}도 뺐어요.`;
      }
    }
  } catch (err) {
    const message = messageOf(err, "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    if (err instanceof ConflictError) {
      return { errors: { startTime: message, form: message }, values, waitable: !idRaw && Boolean(actor.teacher) };
    }
    return { errors: { form: message }, values };
  }
  revalidatePath("/");
  redirect(withNotice(homeFor(input.useDate), notice));
}

// ───────────── 대기 신청 ─────────────

/** 이미 찬 시간에 줄 서기. 비면 홈 화면 알림으로 알려 줘요. */
export async function joinWaitlist(form: FormData) {
  const { input } = parseReservationForm(form);
  let notice: string;
  let failed = false;
  try {
    const actor = await currentActor();
    if (!actor.teacher) throw new AuthError("대기 신청은 교사 코드로 들어와야 할 수 있어요.");
    if (!input) throw new StateError("특별실·날짜·시간을 다시 확인해 주세요.");
    if (input.useDate < todayInSeoul()) throw new StateError("지난 날짜에는 대기 신청을 할 수 없어요.");
    const r = await addWait({
      roomId: input.roomId,
      date: input.useDate,
      startTime: input.startTime,
      endTime: input.endTime,
      purpose: input.purpose,
      teacherId: actor.teacher.id,
      label: actor.teacher.name,
    });
    notice = r.added
      ? `대기 신청했어요${r.ahead > 0 ? ` (앞에 ${r.ahead}명)` : ""}. 그 시간이 비면 홈 화면에 알림이 떠요.`
      : "이미 대기 신청한 시간이에요. 비면 홈 화면에 알림이 떠요.";
  } catch (err) {
    notice = messageOf(err, "대기 신청을 하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    failed = true;
  }
  revalidatePath("/");
  redirect(withNotice(homeFor(input?.useDate ?? ""), notice, failed));
}

export async function cancelWait(form: FormData) {
  const id = String(form.get("id") ?? "");
  const back = safeReturn(form.get("returnTo"), "/");
  const actor = await currentActor();
  const w = (await listWaits()).find((x) => x.id === id);
  if (w && (actor.isAdmin || (actor.teacher && w.teacherId === actor.teacher.id))) await removeWait(id);
  revalidatePath("/");
  redirect(withNotice(back, "대기 신청을 취소했어요."));
}

/** 대기하던 시간이 비었을 때 '바로 예약' */
export async function claimWait(form: FormData) {
  const id = String(form.get("id") ?? "");
  const back = safeReturn(form.get("returnTo"), "/");
  let notice: string;
  let failed = false;
  try {
    const actor = await currentActor();
    const w = (await listWaits()).find((x) => x.id === id);
    if (!w) throw new NotFoundError("대기 신청을 찾을 수 없어요. 이미 예약했거나 취소했을 수 있어요.");
    if (!actor.teacher || w.teacherId !== actor.teacher.id) throw new AuthError("대기 신청한 선생님만 예약할 수 있어요.");
    const store = getStore();
    const list = await store.listReservations(w.date);
    const today = todayInSeoul();
    // 오늘 이미 시작한 시간이면 지금부터 예약
    const start = w.date === today && nowTimeInSeoul() > w.startTime ? nowTimeInSeoul() : w.startTime;
    if (start >= w.endTime) throw new StateError("그 시간이 이미 지났어요.");
    if (blockingFor({ ...w, startTime: start }, list).length > 0) {
      throw new ConflictError("아쉽게도 다른 선생님이 먼저 예약했어요. 대기는 그대로 두었어요.");
    }
    throwIfClash((await lessonClashes(w.roomId, [w.date], start, w.endTime)).get(w.date));
    await store.createReservation({
      roomId: w.roomId,
      useDate: w.date,
      startTime: start,
      endTime: w.endTime,
      purpose: w.purpose || "대기 후 예약",
      roleLabel: actorLabel(actor),
      teacherId: actor.teacher.id,
      source: "manual",
    });
    await removeWait(id);
    notice = `대기하던 시간을 예약했어요 (${shortDate(w.date)} ${start}–${w.endTime}).`;
  } catch (err) {
    notice = messageOf(err, "예약하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    failed = true;
  }
  revalidatePath("/");
  redirect(withNotice(back, notice, failed));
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
      const rest = form.get("series") === "1" ? await sameSeries(r) : [];
      await store.deleteReservation(id);
      for (const x of rest) await store.deleteReservation(x.id);
      if (rest.length) notice = `반복 예약 ${rest.length + 1}개를 삭제했어요.`;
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
