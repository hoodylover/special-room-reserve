"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  adminConfigured,
  currentActor,
  hashCode,
  newTeacherCode,
  setAdminCode,
  signInAdmin,
} from "@/lib/auth";
import { randomUUID } from "crypto";
import { LABEL_MAX, getCalendar, saveCalendar, type CalendarKind } from "@/lib/calendar";
import { CHECK_MODES, clampNoShow, clampWait, saveCheckinSettings, type CheckMode } from "@/lib/checkin";
import { forgetScheduled } from "@/lib/schedule";
import { chipRange, timeChips } from "@/lib/afterSchool";
import {
  DEFAULT_MIDDLE_PERIODS,
  SCHOOL_MODE_LABEL,
  afterSchoolSlots,
  activeMiddle,
  getSchoolSettings,
  parseMode,
  periodsFromForm,
  saveSchoolSettings,
} from "@/lib/school";
import { getStore } from "@/lib/store";
import { AFTER_GRADE_MAX, AFTER_INSTRUCTOR_MAX, DEFAULT_PERIODS, afterSchoolTarget, isAfterSchool } from "@/lib/store/types";
import { fromMinutes, isValidDate, isValidTime, toMinutes, todayInSeoul } from "@/lib/time";
import { ConflictError, DuplicateError, MissingColumnError, NotFoundError, type Period, type Schedule } from "@/lib/types";
import { SignupError, approveRequest, rejectRequest, setSignupOpen } from "@/lib/signup";
import { parseSchoolLevel } from "@/lib/teacherFile";
import { normalizeClassName, periodsFor, scheduleLevel, type Level } from "@/lib/level";

function back(path: string, notice: string, tone?: "error"): never {
  const url = new URL(path, "http://x");
  url.searchParams.set("notice", notice);
  if (tone) url.searchParams.set("tone", tone);
  revalidatePath("/", "layout");
  redirect(url.pathname + url.search + url.hash);
}

/** 실패 안내: 빨간 알림으로 보여 주고, 버튼에는 '저장됨' 대신 '확인 필요'가 떠요. */
function fail(path: string, notice: string): never {
  back(path, notice, "error");
}

async function requireAdmin() {
  const actor = await currentActor();
  if (!actor.isAdmin) redirect("/admin");
  return actor;
}

/** 관리자 권한을 받은 교사의 코드·이름·삭제는 최고 관리자만 바꾼다 (서로 막지 못하게) */
async function guardAdminTeacher(id: number, path = "/admin#teachers") {
  const actor = await requireAdmin();
  if (actor.isOwner) return;
  const t = (await getStore().listTeachers()).find((x) => x.id === id);
  if (t?.isAdmin) fail(path, "관리자 권한이 있는 선생님은 최고 관리자만 바꿀 수 있어요.");
}

function lines(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function errText(err: unknown) {
  if (err instanceof DuplicateError || err instanceof ConflictError || err instanceof NotFoundError) return err.message;
  if (err instanceof MissingColumnError || err instanceof SignupError) return err.message;
  console.error(err);
  return "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

// ───────────── 처음 설정 · 관리자 로그인 ─────────────

export async function setupAdmin(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (await adminConfigured()) return { error: "이미 관리자 코드가 있어요. 그 코드로 들어와 주세요." };
  const code = String(form.get("code") ?? "").trim();
  const again = String(form.get("again") ?? "").trim();
  if (code.length < 4) return { error: "관리자 코드는 4자 이상으로 정해 주세요." };
  if (code !== again) return { error: "두 번 입력한 코드가 달라요." };
  await setAdminCode(code);
  await signInAdmin(code);
  back("/admin", "관리자 코드를 만들었어요. 아래 순서대로 설정해 주세요.");
}

export async function adminLogin(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const ok = await signInAdmin(String(form.get("code") ?? "").trim());
  if (!ok) return { error: "관리자 코드가 맞지 않아요." };
  back("/admin", "관리자 화면이에요.");
}

// ───────────── 특별실 ─────────────

export async function addRooms(form: FormData) {
  await requireAdmin();
  const names = lines(form.get("names"));
  const store = getStore();
  let added = 0;
  for (const n of names) {
    try {
      await store.createRoom(n.slice(0, 30));
      added++;
    } catch (err) {
      if (!(err instanceof DuplicateError)) fail("/admin#rooms", errText(err));
    }
  }
  back("/admin#rooms", `특별실 ${added}개를 추가했어요.`);
}

export async function renameRoom(form: FormData) {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 30);
  if (!name) fail("/admin#rooms", "이름을 입력해 주세요.");
  try {
    await getStore().renameRoom(Number(form.get("id")), name);
  } catch (err) {
    fail("/admin#rooms", errText(err));
  }
  back("/admin#rooms", "특별실 이름을 바꿨어요.");
}

export async function deleteRoom(form: FormData) {
  await requireAdmin();
  await getStore().deleteRoom(Number(form.get("id")));
  forgetScheduled();
  back("/admin#rooms", "특별실을 삭제했어요. 그 특별실의 예약과 시간표도 함께 지웠어요.");
}

// ───────────── 교사 ─────────────

export interface IssuedCodes {
  issued?: { name: string; code: string }[];
  error?: string;
}

async function createWithUniqueCode(name: string, schoolLevel: "elem" | "mid" | null = null) {
  const store = getStore();
  for (let i = 0; i < 5; i++) {
    const code = newTeacherCode();
    try {
      await store.createTeacher(name, hashCode(code), schoolLevel ? { schoolLevel } : undefined);
      return code;
    } catch (err) {
      if (!(err instanceof DuplicateError)) throw err;
    }
  }
  throw new Error("코드를 만들지 못했어요.");
}

export async function addTeachers(_prev: IssuedCodes, form: FormData): Promise<IssuedCodes> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const names = lines(form.get("names")).map((n) => n.slice(0, 40));
  if (names.length === 0) return { error: "교사 이름을 한 줄에 한 명씩 적어 주세요." };
  const level = parseSchoolLevel(String(form.get("schoolLevel") ?? ""));
  const issued: { name: string; code: string }[] = [];
  try {
    for (const name of names) issued.push({ name, code: await createWithUniqueCode(name, level) });
  } catch (err) {
    return { issued, error: errText(err) };
  }
  revalidatePath("/admin");
  return { issued };
}

export async function reissueCode(_prev: IssuedCodes, form: FormData): Promise<IssuedCodes> {
  const actor = await currentActor();
  if (!actor.isAdmin) return { error: "관리자로 들어와 주세요." };
  const id = Number(form.get("id"));
  if (!actor.isOwner && (await getStore().listTeachers()).find((t) => t.id === id)?.isAdmin) {
    return { error: "최고 관리자만 바꿀 수 있어요." };
  }
  const name = String(form.get("name") ?? "");
  const store = getStore();
  for (let i = 0; i < 5; i++) {
    const code = newTeacherCode();
    try {
      await store.updateTeacher(id, { codeHash: hashCode(code) });
      return { issued: [{ name, code }] };
    } catch (err) {
      if (!(err instanceof DuplicateError)) return { error: errText(err) };
    }
  }
  return { error: "코드를 만들지 못했어요." };
}

/** 교사 이름 바꾸기. 시간표·지금 전담 수업은 교사 번호로 이어져 바로 바뀌고, 이미 만들어진 예약의 표시 이름도 바꾼다. */
export async function renameTeacher(form: FormData) {
  const id = Number(form.get("id"));
  await guardAdminTeacher(id);
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  if (!name) fail("/admin#teachers", "이름을 입력해 주세요.");
  const store = getStore();
  const old = (await store.listTeachers()).find((t) => t.id === id);
  if (!old) fail("/admin#teachers", "교사를 찾을 수 없어요.");
  if (old.name === name) fail("/admin#teachers", "이름이 그대로예요.");
  let n = 0;
  try {
    await store.updateTeacher(id, { name });
    n = await store.relabelTeacherReservations(id, old.name, name);
  } catch (err) {
    fail("/admin#teachers", errText(err));
  }
  forgetScheduled();
  back("/admin#teachers", `'${name}'(으)로 바꿨어요. 시간표와 예약 ${n}건에도 반영했어요.`);
}

export async function deleteTeacher(form: FormData) {
  const id = Number(form.get("id"));
  await guardAdminTeacher(id);
  await getStore().deleteTeacher(id);
  back("/admin#teachers", "교사를 삭제했어요.");
}

/** 교사 학교급 (초등·중등·모름) */
export async function setTeacherLevel(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const schoolLevel = parseSchoolLevel(String(form.get("schoolLevel") ?? ""));
  try {
    await getStore().updateTeacher(id, { schoolLevel });
  } catch (err) {
    fail("/admin#teachers", errText(err));
  }
  back("/admin#teachers", "학교급을 저장했어요.");
}

/** 관리자 권한 주기·회수 (최고 관리자만) */
export async function setTeacherAdmin(form: FormData) {
  const actor = await requireAdmin();
  if (!actor.isOwner) fail("/admin#admins", "관리자 권한은 최고 관리자(관리자 코드로 들어온 사람)만 줄 수 있어요.");
  const id = Number(form.get("id"));
  const on = form.get("on") === "1";
  const store = getStore();
  const t = (await store.listTeachers()).find((x) => x.id === id);
  if (!t) fail("/admin#admins", "교사를 찾을 수 없어요.");
  try {
    await store.updateTeacher(id, { isAdmin: on });
  } catch (err) {
    fail("/admin#admins", errText(err));
  }
  back("/admin#admins", on ? `${t.name} 선생님께 관리자 권한을 줬어요.` : `${t.name} 선생님의 관리자 권한을 거뒀어요.`);
}

// ───────────── 가입 신청 ─────────────

export async function saveSignupOpen(form: FormData) {
  await requireAdmin();
  const open = form.get("open") === "1";
  await setSignupOpen(open);
  back("/admin#signup", open ? "가입 신청을 받아요." : "가입 신청을 닫았어요.");
}

export async function approveSignup(form: FormData) {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const level = String(form.get("schoolLevel") ?? "");
  let saved = "";
  try {
    saved = await approveRequest(String(form.get("id") ?? ""), { name, schoolLevel: parseSchoolLevel(level) });
  } catch (err) {
    fail("/admin#signup", errText(err));
  }
  back("/admin#signup", `${saved} 선생님을 승인했어요. 신청할 때 받은 코드로 바로 들어올 수 있어요.`);
}

export async function rejectSignup(form: FormData) {
  await requireAdmin();
  await rejectRequest(String(form.get("id") ?? ""));
  back("/admin#signup", "신청을 거절했어요.");
}

// ───────────── 반 ─────────────

/** 한 줄에 "5-1 김민지" (반 이름, 담임 이름). 담임은 빼도 돼요. */
export async function addClasses(form: FormData) {
  await requireAdmin();
  const store = getStore();
  const teachers = await store.listTeachers();
  let added = 0;
  const unknown: string[] = [];
  for (const line of String(form.get("lines") ?? "").split("\n").map((s) => s.trim()).filter(Boolean)) {
    // "중 1-1 이하은"처럼 띄어 써도 중1-1로
    const parts = line.split(/\s+/);
    if (parts[0] === "중" && parts.length > 1) parts.splice(0, 2, `중${parts[1]}`);
    const [raw, ...rest] = parts;
    const name = normalizeClassName(raw) ?? raw;
    const tName = rest.join(" ");
    const teacher = tName ? teachers.find((t) => t.name === tName || t.name.includes(tName)) : undefined;
    if (tName && !teacher) unknown.push(tName);
    try {
      await store.createClass(name.slice(0, 20), teacher?.id ?? null);
      added++;
    } catch (err) {
      if (!(err instanceof DuplicateError)) fail("/admin#classes", errText(err));
    }
  }
  back(
    "/admin#classes",
    `반 ${added}개를 추가했어요.` + (unknown.length ? ` 등록되지 않은 교사: ${unknown.join(", ")}` : ""),
  );
}

export async function setClassTeacher(form: FormData) {
  await requireAdmin();
  const t = String(form.get("teacherId") ?? "");
  await getStore().updateClass(Number(form.get("id")), { teacherId: t ? Number(t) : null });
  forgetScheduled();
  back("/admin#classes", "담임을 바꿨어요. 이미 만들어진 오늘 이후 예약에는 반영되지 않을 수 있어요.");
}

export async function deleteClass(form: FormData) {
  await requireAdmin();
  const store = getStore();
  const id = Number(form.get("id"));
  const today = todayInSeoul();
  for (const s of (await store.listSchedules()).filter((x) => x.classId === id)) {
    await store.deleteFutureScheduled(s.id, today);
  }
  await store.deleteClass(id);
  forgetScheduled();
  back("/admin#classes", "반과 그 반의 시간표를 삭제했어요.");
}

// ───────────── 교시 ─────────────

/**
 * 시정 저장: 초등/중등 교시 시간 + 모드(초등·중등·초중등). preset 버튼이면 그 쪽을 기본값으로 채운다.
 * periods 테이블에는 이 학교의 '기본 시정'을 둔다: 초등·초중등 모드면 초등 시정, 중등 모드면 중등 시정.
 */
export async function savePeriods(form: FormData) {
  await requireAdmin();
  const preset = String(form.get("preset") ?? "");
  const mode = parseMode(form.get("mode"));
  const elem = periodsFromForm(form);
  const middle = periodsFromForm(form, "m");
  const store = getStore();
  if (preset === "elem") {
    if (mode === "mid") await saveSchoolSettings({ mode, elemSaved: DEFAULT_PERIODS });
    else {
      await store.savePeriods(DEFAULT_PERIODS);
      await saveSchoolSettings({ mode });
    }
    back("/admin#periods", "초등 시정을 40분 기본값으로 채웠어요. 우리 학교 시각에 맞게 고쳐 주세요.");
  }
  if (preset === "middle") {
    if (mode === "mid") await store.savePeriods(DEFAULT_MIDDLE_PERIODS);
    await saveSchoolSettings({ mode, middle: DEFAULT_MIDDLE_PERIODS });
    back("/admin#periods", "중등 시정을 45분 기본값으로 채웠어요. 우리 학교 시각에 맞게 고쳐 주세요.");
  }
  if (mode !== "mid" && elem.bad.length) fail("/admin#periods", `초등 ${elem.bad[0]}교시 시각을 확인해 주세요.`);
  if (mode !== "elem" && middle.bad.length) fail("/admin#periods", `중등 ${middle.bad[0]}교시 시각을 확인해 주세요.`);
  const [oldPeriods, cur] = await Promise.all([store.listPeriods(), getSchoolSettings()]);
  // 이 모드의 기본 시정 (periods 테이블에 들어갈 것)
  const main = mode === "mid" ? middle.periods : elem.periods;
  // 중등 → 초중등: 반 이름에 '중'이 없으면 어느 학교급인지 몰라 넣어 둔 수업을 옮기지 않는다.
  // 초등·초중등 → 중등, 중등 → 초등은 1교시는 1교시로 (예전 기본 시정 → 새 기본 시정) 옮긴다.
  const switched = cur.mode === "mid" && mode === "both";
  // 방과후 1부·2부도 마지막 교시 끝이 움직인 만큼 같이 민다 (수업 길이는 그대로)
  const lastOld = oldPeriods.at(-1)?.endTime;
  const lastNew = main.at(-1)?.endTime;
  const follow = Boolean(form.get("follow")) && !switched;
  const delta = lastOld && lastNew ? toMinutes(lastNew) - toMinutes(lastOld) : 0;
  const after =
    follow && delta !== 0
      ? afterSchoolSlots(cur, oldPeriods).map((p) => ({ ...p, startTime: addMinutes(p.startTime, delta), endTime: addMinutes(p.endTime, delta) }))
      : cur.after;
  await store.savePeriods(main);
  await saveSchoolSettings({
    mode,
    middle: middle.periods.length || mode === "mid" ? middle.periods : cur.middle,
    after,
    // 중등 모드에서는 초등 시정을 따로 보관 (다시 바꾸면 되살림)
    elemSaved: mode === "mid" ? (elem.periods.length ? elem.periods : cur.mode === "mid" ? cur.elemSaved : oldPeriods) : null,
  });
  let note = "";
  if (switched) note += " 중학교 반은 중1-1처럼 이름 앞에 '중'을 붙여야 중등 시정을 따라요. 이미 넣은 시간표 시각은 그대로예요.";
  else if (mode === "mid" && cur.mode !== "mid") note += " 이제 반 이름에 '중'이 없어도 모든 반이 중등 시정을 따라요.";
  if (follow) {
    const classes = await store.listClasses();
    // 초중등 모드: 초등 시정은 초등 반(과 방과후)만, 중등 시정은 중학교 반만 따라 옮긴다
    const isMid = (s: Schedule) => !isAfterSchool(s) && scheduleLevel(s, classes) === "mid";
    const midOn = cur.mode === "both" && mode === "both";
    const r = await moveToNewPeriods(
      [...oldPeriods, ...afterSchoolSlots(cur, oldPeriods)],
      [...main, ...afterSchoolSlots({ ...cur, after }, main)],
      oldPeriods.length,
      (s) => !(midOn && isMid(s)),
    );
    const m = midOn ? await moveToNewPeriods(cur.middle, middle.periods, cur.middle.length, isMid) : { moved: 0, stuck: [] };
    const moved = r.moved + m.moved;
    const stuck = [...r.stuck, ...m.stuck];
    if (moved) note += ` 시간표·방과후 ${moved}칸도 새 시각으로 옮겼어요.`;
    if (stuck.length) note += ` 겹쳐서 못 옮긴 칸: ${stuck.slice(0, 5).join(", ")}${stuck.length > 5 ? " 외" : ""}`;
  }
  back("/admin#periods", `시정을 저장했어요. 지금은 ${SCHOOL_MODE_LABEL[mode]}예요.` + note);
}

const addMinutes = (t: string, d: number) => fromMinutes(Math.max(0, Math.min(23 * 60 + 59, toMinutes(t) + d)));

/**
 * 시정이 바뀌면, 예전 교시 시각에 맞춰 넣어 둔 시간표 칸(반 수업·방과후)을 새 시각으로 옮긴다.
 * 시작이 예전 어떤 칸의 시작과, 끝이 예전 어떤 칸의 끝과 똑같은 칸만 옮긴다 (5~6교시 → 새 5교시 시작~새 6교시 끝).
 * oldList/newList는 같은 순서(1교시…, 방과후 1부…)로 짝지어진 칸이다. 정규 교시 수가 다르면 방과후 칸은 뒤에서부터 짝짓는다.
 */
async function moveToNewPeriods(oldList: Period[], newList: Period[], oldRegular: number, only: (s: Schedule) => boolean = () => true) {
  const starts = new Map<string, string>();
  const ends = new Map<string, string>();
  const newRegular = newList.length - (oldList.length - oldRegular);
  const pair = (i: number) => (i < oldRegular ? (i < newRegular ? newList[i] : null) : newList[newRegular + (i - oldRegular)] ?? null);
  oldList.forEach((o, i) => {
    const n = pair(i);
    if (!n) return;
    if (!starts.has(o.startTime)) starts.set(o.startTime, n.startTime);
    if (!ends.has(o.endTime)) ends.set(o.endTime, n.endTime);
  });
  const store = getStore();
  const today = todayInSeoul();
  const todo = (await store.listSchedules()).filter((s) => {
    if (!only(s)) return false;
    const ns = starts.get(s.startTime);
    const ne = ends.get(s.endTime);
    return ns && ne && ns < ne && (ns !== s.startTime || ne !== s.endTime);
  });
  // 늦춰지면 뒤 칸부터, 당겨지면 앞 칸부터 옮겨야 서로 안 겹친다
  const later = todo.some((s) => starts.get(s.startTime)! > s.startTime);
  todo.sort((a, b) => (later ? b.startTime.localeCompare(a.startTime) : a.startTime.localeCompare(b.startTime)));
  let moved = 0;
  let left = todo;
  for (let round = 0; round < 2 && left.length; round++) {
    const next: typeof todo = [];
    for (const { id, ...s } of left) {
      try {
        await store.updateSchedule(id, { ...s, startTime: starts.get(s.startTime)!, endTime: ends.get(s.endTime)! });
        await store.deleteFutureScheduled(id, today);
        moved++;
      } catch (err) {
        if (err instanceof ConflictError) next.push({ id, ...s });
        else throw err;
      }
    }
    left = next;
  }
  forgetScheduled();
  return { moved, stuck: left.map((s) => `${"월화수목금"[s.weekday - 1]} ${s.startTime}`) };
}

/** 같이 쓰는 공간 고르기 */
export async function saveShared(form: FormData) {
  await requireAdmin();
  const ids = form.getAll("shared").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  await saveSchoolSettings({ shared: ids });
  back("/admin#shared", ids.length ? `같이 쓰는 공간 ${ids.length}곳을 저장했어요.` : "같이 쓰는 공간을 모두 뺐어요.");
}

/**
 * 방과후 시간 저장 (1부~4부). 다 비우면 기본값(마지막 교시 뒤 ~ 16:00)으로.
 * move가 켜져 있으면, 예전 시간과 똑같이 넣어 둔 방과후 수업도 새 시간으로 옮긴다.
 */
export async function saveAfterTimes(form: FormData) {
  await requireAdmin();
  const path = "/admin#after-times";
  const { periods: slots, bad } = periodsFromForm(form, "a", 4);
  if (bad.length) fail(path, `방과후 ${bad[0]}부 시작·끝 시각을 확인해 주세요.`);
  for (let i = 1; i < slots.length; i++) {
    if (slots[i].startTime < slots[i - 1].endTime) fail(path, `방과후 ${slots[i].no}부가 앞 시간과 겹쳐요. 시각을 확인해 주세요.`);
  }
  const store = getStore();
  const [cur, periods, schedules] = await Promise.all([getSchoolSettings(), store.listPeriods(), store.listSchedules()]);
  const before = afterSchoolSlots(cur, periods);
  const nextSettings = { ...cur, after: slots.length ? slots : null };
  const after = afterSchoolSlots(nextSettings, periods);

  let moved = 0;
  const stuck: string[] = [];
  if (form.get("move")) {
    const today = todayInSeoul();
    for (let i = 0; i < Math.min(before.length, after.length); i++) {
      const o = before[i];
      const n = after[i];
      if (o.startTime === n.startTime && o.endTime === n.endTime) continue;
      for (const { id, ...s } of schedules.filter((x) => isAfterSchool(x) && x.startTime === o.startTime && x.endTime === o.endTime)) {
        try {
          await store.updateSchedule(id, { ...s, startTime: n.startTime, endTime: n.endTime });
          await store.deleteFutureScheduled(id, today);
          moved++;
        } catch (err) {
          if (err instanceof ConflictError) stuck.push(`${"월화수목금"[s.weekday - 1]} ${s.note || "방과후"}`);
          else fail(path, errText(err));
        }
      }
    }
  }
  await saveSchoolSettings({ after: nextSettings.after });
  forgetScheduled();
  back(
    path,
    (slots.length ? `방과후 시간을 ${slots.length}칸으로 저장했어요.` : "방과후 시간을 기본값으로 돌렸어요.") +
      (moved ? ` 넣어 둔 방과후 수업 ${moved}칸도 새 시간으로 옮겼어요.` : "") +
      (stuck.length ? ` 다른 수업과 겹쳐서 못 옮긴 칸: ${stuck.join(", ")}` : ""),
  );
}

// ───────────── 시간표 ─────────────

/** 시간표 폼에서 공통 칸 읽기. 특별실 칸이 비면 교실(특별실 아님) */
function scheduleFields(form: FormData) {
  const roomRaw = String(form.get("roomId") ?? "");
  const classRaw = String(form.get("classId") ?? "");
  const teacherRaw = String(form.get("teacherId") ?? "");
  const roomId = roomRaw ? Number(roomRaw) : null;
  const classId = classRaw ? Number(classRaw) : null;
  return {
    roomId,
    classId,
    teacherId: teacherRaw ? Number(teacherRaw) : null,
    note: String(form.get("note") ?? "").trim().slice(0, 40),
    target: classId ? "" : String(form.get("target") ?? "").trim().slice(0, 30),
    place: roomId ? "" : String(form.get("place") ?? "").trim().slice(0, 30) || "교실",
  };
}

/**
 * 이 칸에 쓸 시정: 중학교 반(중1-1)이거나 대상에 '중'이 있으면 중등 시정, 아니면 초등 시정.
 * 반도 대상도 학교급을 모르면 폼의 level(보던 화면)을 따른다.
 */
async function periodsForFields(f: { classId: number | null; target: string }, form: FormData): Promise<Period[]> {
  const store = getStore();
  const [periods, school, classes] = await Promise.all([store.listPeriods(), getSchoolSettings(), store.listClasses()]);
  const middle = activeMiddle(school);
  let level: Level = scheduleLevel(f, classes);
  if (!f.classId && level === "elem" && form.get("level") === "mid") level = "mid";
  return periodsFor(level, periods, middle);
}

function safeReturn(raw: FormDataEntryValue | null, fallback: string) {
  const ret = String(raw ?? "");
  return ret.startsWith("/admin") ? ret : fallback;
}

export async function addSchedule(form: FormData) {
  await requireAdmin();
  const f = scheduleFields(form);
  const path = safeReturn(form.get("returnTo"), "/admin/timetable");
  const weekdays = form.getAll("weekday").map(Number).filter((n) => n >= 1 && n <= 5);
  const periodNos = form.getAll("period").map(Number);
  if (!f.classId && !f.target) fail(path, "반을 고르거나 대상(예: 3·4학년)을 적어 주세요.");
  if (weekdays.length === 0 || periodNos.length === 0) fail(path, "요일과 교시를 하나 이상 골라 주세요.");

  const store = getStore();
  const periods = await periodsForFields(f, form);
  let added = 0;
  const clashes: string[] = [];
  for (const wd of weekdays) {
    for (const no of periodNos) {
      const p = periods.find((x) => x.no === no);
      if (!p) continue;
      try {
        await store.createSchedule({ ...f, weekday: wd, startTime: p.startTime, endTime: p.endTime });
        added++;
      } catch (err) {
        if (err instanceof ConflictError) clashes.push(`${"월화수목금"[wd - 1]} ${no}교시`);
        else fail(path, errText(err));
      }
    }
  }
  forgetScheduled();
  back(path, `시간표 ${added}칸을 배정했어요.` + (clashes.length ? ` 이미 찬 칸: ${clashes.join(", ")}` : ""));
}

/** 방과후 과목 입력 칸 읽기 (넣기·고치기 공용). 잘못되면 path로 돌려보낸다. */
async function afterSchoolFields(form: FormData, path: string) {
  const note = String(form.get("note") ?? "").trim().slice(0, 40);
  const instructor = String(form.get("instructor") ?? "").trim().slice(0, AFTER_INSTRUCTOR_MAX);
  const grade = String(form.get("grade") ?? "").trim().slice(0, AFTER_GRADE_MAX);
  const roomRaw = String(form.get("roomId") ?? "");
  const roomId = roomRaw ? Number(roomRaw) : null;
  let startTime = String(form.get("startTime") ?? "");
  let endTime = String(form.get("endTime") ?? "");
  const weekdays = [...new Set(form.getAll("weekday").map(Number).filter((n) => n >= 1 && n <= 5))];
  // 교시·방과후 칸을 고르면 고른 칸의 처음~끝 (5·6교시 → 5교시 시작~6교시 끝), 안 고르면 '다른 시각'에 적은 시각
  const picked = form.getAll("time").map(String);
  if (picked.length > 0) {
    const [school, periods] = await Promise.all([getSchoolSettings(), getStore().listPeriods()]);
    const r = chipRange(timeChips(periods, afterSchoolSlots(school, periods)), picked);
    if (r) ({ startTime, endTime } = r);
  }
  if (!startTime && !endTime) fail(path, "시간 칸(교시나 방과후)을 하나 이상 눌러 주세요.");
  if (!note) fail(path, "과목(프로그램) 이름을 적어 주세요.");
  if (weekdays.length === 0) fail(path, "요일을 하나 이상 골라 주세요.");
  if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) fail(path, "시작·끝 시각을 확인해 주세요.");
  return {
    note,
    weekdays,
    input: (weekday: number) => ({
      classId: null,
      roomId,
      teacherId: null,
      weekday,
      startTime,
      endTime,
      note,
      target: afterSchoolTarget(instructor, grade),
      place: roomId ? "" : "교실",
    }),
  };
}

const dayList = (days: number[]) => days.map((d) => "월화수목금"[d - 1]).join(", ");

/** 방과후 과목 넣기 (매주 반복). 특별실이면 반 수업처럼 예약이 생긴다. */
export async function addAfterSchool(form: FormData) {
  await requireAdmin();
  const path = safeReturn(form.get("returnTo"), "/admin/timetable") + "#after";
  const f = await afterSchoolFields(form, path);
  const store = getStore();
  let added = 0;
  const clashes: number[] = [];
  for (const wd of f.weekdays) {
    try {
      await store.createSchedule(f.input(wd));
      added++;
    } catch (err) {
      if (err instanceof ConflictError) clashes.push(wd);
      else fail(path, errText(err));
    }
  }
  forgetScheduled();
  back(path, `방과후 ${f.note} ${added}칸을 넣었어요.` + (clashes.length ? ` 그 시간에 이미 수업이 있는 요일: ${dayList(clashes)}` : ""));
}

/** 방과후 과목 고치기: 요일을 빼면 그 요일 칸을 지우고, 더하면 새로 넣는다. */
export async function updateAfterSchool(form: FormData) {
  await requireAdmin();
  const path = safeReturn(form.get("returnTo"), "/admin") + "#after";
  const ids = form.getAll("id").map(Number).filter(Boolean);
  const f = await afterSchoolFields(form, path);
  const store = getStore();
  const rows = (await store.listSchedules()).filter((s) => ids.includes(s.id) && isAfterSchool(s));
  if (rows.length === 0) fail(path, "고칠 과목을 찾지 못했어요. 새로고침해 주세요.");
  const today = todayInSeoul();
  const clashes: number[] = [];
  const keep = new Set<number>();
  // 같은 요일이 두 칸이면 하나만 남긴다
  for (const s of rows) {
    if (f.weekdays.includes(s.weekday) && !keep.has(s.weekday)) {
      keep.add(s.weekday);
      try {
        await store.updateSchedule(s.id, f.input(s.weekday));
        await store.deleteFutureScheduled(s.id, today);
      } catch (err) {
        if (err instanceof ConflictError) clashes.push(s.weekday);
        else fail(path, errText(err));
      }
    } else {
      await store.deleteFutureScheduled(s.id, today);
      await store.deleteSchedule(s.id);
    }
  }
  for (const wd of f.weekdays.filter((d) => !keep.has(d))) {
    try {
      await store.createSchedule(f.input(wd));
    } catch (err) {
      if (err instanceof ConflictError) clashes.push(wd);
      else fail(path, errText(err));
    }
  }
  forgetScheduled();
  back(path, `방과후 '${f.note}' 과목을 고쳤어요.` + (clashes.length ? ` 그 시간에 이미 수업이 있어 못 바꾼 요일: ${dayList(clashes)}` : ""));
}

/** 방과후 과목 통째로 빼기 (모든 요일) */
export async function deleteAfterSchool(form: FormData) {
  await requireAdmin();
  const path = safeReturn(form.get("returnTo"), "/admin") + "#after";
  const ids = form.getAll("id").map(Number).filter(Boolean);
  const store = getStore();
  const rows = (await store.listSchedules()).filter((s) => ids.includes(s.id) && isAfterSchool(s));
  const today = todayInSeoul();
  for (const s of rows) {
    await store.deleteFutureScheduled(s.id, today);
    await store.deleteSchedule(s.id);
  }
  forgetScheduled();
  back(path, `방과후 '${rows[0]?.note ?? ""}' 과목을 뺐어요.`);
}

/** 기초 시간표 한 칸 고치기. 오늘 이후 아직 안 쓴 예약은 새 내용으로 다시 만든다. */
export async function updateSchedule(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const ret = safeReturn(form.get("returnTo"), "/admin/timetable");
  const self = `/admin/timetable/${id}?back=${encodeURIComponent(ret)}`;
  const f = scheduleFields(form);
  if (form.get("afterSchool")) {
    // 방과후 칸: 반·교사 없이 강사·대상을 대상 칸에 같이 적는다
    f.classId = null;
    f.teacherId = null;
    f.target = afterSchoolTarget(
      String(form.get("instructor") ?? "").slice(0, AFTER_INSTRUCTOR_MAX),
      String(form.get("grade") ?? "").slice(0, AFTER_GRADE_MAX),
    );
  }
  const weekday = Number(form.get("weekday"));
  let startTime = String(form.get("startTime") ?? "");
  let endTime = String(form.get("endTime") ?? "");
  const periodRaw = String(form.get("period") ?? "");
  const periodNo = Number(periodRaw);
  const store = getStore();
  if (periodNo) {
    const p = (await periodsForFields(f, form)).find((x) => x.no === periodNo);
    if (p) {
      startTime = p.startTime;
      endTime = p.endTime;
    }
  } else if (/^a\d$/.test(periodRaw)) {
    // 방과후 시간 (a1 = 방과후 1부)
    const [school, periods] = await Promise.all([getSchoolSettings(), store.listPeriods()]);
    const slot = afterSchoolSlots(school, periods).find((x) => x.no === Number(periodRaw.slice(1)));
    if (slot) {
      startTime = slot.startTime;
      endTime = slot.endTime;
    }
  }
  if (!f.classId && !f.target) fail(self, "반을 고르거나 대상(예: 3·4학년)을 적어 주세요.");
  if (!(weekday >= 1 && weekday <= 5)) fail(self, "요일을 골라 주세요.");
  if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) fail(self, "시각을 확인해 주세요.");
  try {
    await store.updateSchedule(id, { ...f, weekday, startTime, endTime });
    await store.deleteFutureScheduled(id, todayInSeoul());
  } catch (err) {
    fail(self, errText(err));
  }
  forgetScheduled();
  back(ret, "시간표 칸을 고쳤어요.");
}

export async function deleteSchedule(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const store = getStore();
  await store.deleteFutureScheduled(id, todayInSeoul());
  await store.deleteSchedule(id);
  forgetScheduled();
  back(safeReturn(form.get("returnTo"), "/admin/timetable"), "시간표 칸을 비웠어요.");
}

// ───────────── 사용 확인 방식 (특별실 컴퓨터 / 휴대폰) ─────────────

export async function saveCheckin(form: FormData) {
  await requireAdmin();
  const rooms: Record<string, CheckMode> = {};
  for (const [k, v] of form.entries()) {
    const m = /^mode:(\d+)$/.exec(k);
    if (m && (CHECK_MODES as string[]).includes(String(v))) rooms[m[1]] = String(v) as CheckMode;
  }
  try {
    await saveCheckinSettings({
      waitMinutes: clampWait(Number(form.get("waitMinutes"))),
      rooms,
      noShowMinutes: clampNoShow(Number(form.get("noShowMinutes"))),
      noShowTimetable: form.get("noShowTimetable") === "on",
    });
  } catch (err) {
    fail("/admin#checkin", errText(err));
  }
  back("/admin#checkin", "사용 확인 방식을 저장했어요.");
}

// ───────────── 학사일정 (시험·행사 날 예약 막기·안내) ─────────────

export async function addCalendarEvent(form: FormData) {
  await requireAdmin();
  const from = String(form.get("from") ?? "");
  const toRaw = String(form.get("to") ?? "");
  const to = isValidDate(toRaw) ? toRaw : from;
  const label = String(form.get("label") ?? "").trim().slice(0, LABEL_MAX);
  const kind: CalendarKind = form.get("kind") === "block" ? "block" : "warn";
  if (!isValidDate(from)) fail("/admin#calendar", "날짜를 골라 주세요.");
  if (!label) fail("/admin#calendar", "일정 이름을 적어 주세요. (예: 2학기 기말고사)");
  if (to < from) fail("/admin#calendar", "끝나는 날이 시작하는 날보다 빨라요.");
  let removed = 0;
  let kept = 0;
  try {
    const cal = await getCalendar();
    cal.events.push({ id: randomUUID(), from, to, label, kind });
    await saveCalendar(cal);
    if (kind === "block") {
      // 이미 만들어 둔 시간표 예약은 정리하고, 직접 한 예약은 그대로 두고 알려 준다
      const store = getStore();
      const start = from < todayInSeoul() ? todayInSeoul() : from;
      if (start <= to) {
        for (const r of await store.listReservationsBetween(start, to)) {
          if (r.status !== "reserved") continue;
          if (r.source === "timetable") {
            await store.deleteReservation(r.id);
            removed++;
          } else kept++;
        }
      }
      forgetScheduled();
    }
  } catch (err) {
    fail("/admin#calendar", errText(err));
  }
  let msg = `학사일정 '${label}'을 넣었어요.`;
  if (removed) msg += ` 그날 시간표 예약 ${removed}건은 쉬는 것으로 정리했어요.`;
  if (kept) msg += ` 직접 한 예약 ${kept}건은 그대로 있어요. 필요하면 예약한 선생님께 알려 주세요.`;
  back("/admin#calendar", msg);
}

export async function deleteCalendarEvent(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") ?? "");
  try {
    const cal = await getCalendar();
    await saveCalendar({ ...cal, events: cal.events.filter((e) => e.id !== id) });
    forgetScheduled(); // 막았던 날의 시간표 예약이 다시 생기게
  } catch (err) {
    fail("/admin#calendar", errText(err));
  }
  back("/admin#calendar", "학사일정을 지웠어요.");
}

export async function saveTermEnd(form: FormData) {
  await requireAdmin();
  const raw = String(form.get("termEnd") ?? "");
  try {
    const cal = await getCalendar();
    await saveCalendar({ ...cal, termEnd: isValidDate(raw) ? raw : null });
  } catch (err) {
    fail("/admin#calendar", errText(err));
  }
  back("/admin#calendar", isValidDate(raw) ? "학기 끝나는 날을 저장했어요. 예약할 때 '학기 끝까지 매주'를 고를 수 있어요." : "학기 끝나는 날을 비웠어요.");
}
