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
import { CHECK_MODES, clampWait, saveCheckinSettings, type CheckMode } from "@/lib/checkin";
import { forgetScheduled } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { isValidTime, todayInSeoul } from "@/lib/time";
import { ConflictError, DuplicateError, NotFoundError, type Period } from "@/lib/types";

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
  if (!(await currentActor()).isAdmin) redirect("/admin");
}

function lines(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function errText(err: unknown) {
  if (err instanceof DuplicateError || err instanceof ConflictError || err instanceof NotFoundError) return err.message;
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

async function createWithUniqueCode(name: string) {
  const store = getStore();
  for (let i = 0; i < 5; i++) {
    const code = newTeacherCode();
    try {
      await store.createTeacher(name, hashCode(code));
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
  const issued: { name: string; code: string }[] = [];
  try {
    for (const name of names) issued.push({ name, code: await createWithUniqueCode(name) });
  } catch (err) {
    return { issued, error: errText(err) };
  }
  revalidatePath("/admin");
  return { issued };
}

export async function reissueCode(_prev: IssuedCodes, form: FormData): Promise<IssuedCodes> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const id = Number(form.get("id"));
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
  await requireAdmin();
  const id = Number(form.get("id"));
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
  await requireAdmin();
  await getStore().deleteTeacher(Number(form.get("id")));
  back("/admin#teachers", "교사를 삭제했어요.");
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
    const [name, ...rest] = line.split(/\s+/);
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

export async function savePeriods(form: FormData) {
  await requireAdmin();
  const periods: Period[] = [];
  for (let no = 1; no <= 10; no++) {
    const start = String(form.get(`start${no}`) ?? "");
    const end = String(form.get(`end${no}`) ?? "");
    if (!start && !end) continue;
    if (!isValidTime(start) || !isValidTime(end) || start >= end) {
      fail("/admin#periods", `${no}교시 시각을 확인해 주세요.`);
    }
    periods.push({ no, label: `${no}교시`, startTime: start, endTime: end });
  }
  await getStore().savePeriods(periods);
  back("/admin#periods", "교시 시간을 저장했어요.");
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
  const periods = await store.listPeriods();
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

/** 기초 시간표 한 칸 고치기. 오늘 이후 아직 안 쓴 예약은 새 내용으로 다시 만든다. */
export async function updateSchedule(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const ret = safeReturn(form.get("returnTo"), "/admin/timetable");
  const self = `/admin/timetable/${id}?back=${encodeURIComponent(ret)}`;
  const f = scheduleFields(form);
  const weekday = Number(form.get("weekday"));
  let startTime = String(form.get("startTime") ?? "");
  let endTime = String(form.get("endTime") ?? "");
  const periodNo = Number(form.get("period"));
  const store = getStore();
  if (periodNo) {
    const p = (await store.listPeriods()).find((x) => x.no === periodNo);
    if (p) {
      startTime = p.startTime;
      endTime = p.endTime;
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
    await saveCheckinSettings({ waitMinutes: clampWait(Number(form.get("waitMinutes"))), rooms });
  } catch (err) {
    fail("/admin#checkin", errText(err));
  }
  back("/admin#checkin", "사용 확인 방식을 저장했어요.");
}
