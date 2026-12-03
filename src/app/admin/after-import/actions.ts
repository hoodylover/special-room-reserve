"use server";

import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/auth";
import { timeChips } from "@/lib/afterSchool";
import { planAfterImport, readAfterSchoolFile, type AfterRawRow } from "@/lib/afterSchoolFile";
import { forgetScheduled } from "@/lib/schedule";
import { afterSchoolSlots, getSchoolSettings } from "@/lib/school";
import { getStore } from "@/lib/store";
import { afterSchoolTarget, isAfterSchool } from "@/lib/store/types";
import { todayInSeoul } from "@/lib/time";
import { ConflictError, DuplicateError } from "@/lib/types";

export interface AfterImportState {
  error?: string;
  preview?: {
    raw: string;
    fileName: string;
    replace: boolean;
    subjects: number;
    slots: number; // 요일 칸 수
    removing: number;
    skipped: number;
    newRooms: string[];
    problems: string[];
    rows: { note: string; grade: string; instructor: string; place: string; time: string; days: string }[];
  };
  done?: { subjects: number; slots: number; removed: number; newRooms: string[]; problems: string[] };
}

const MAX_BYTES = 4 * 1024 * 1024;
const DAY = "월화수목금";

async function existing() {
  const store = getStore();
  const [rooms, periods, schedules, school] = await Promise.all([
    store.listRooms(),
    store.listPeriods(),
    store.listSchedules(),
    getSchoolSettings(),
  ]);
  return { rooms, schedules, chips: timeChips(periods, afterSchoolSlots(school, periods)) };
}

export async function importAfterSchool(_prev: AfterImportState, form: FormData): Promise<AfterImportState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const step = String(form.get("step") ?? "preview");
  const replace = form.get("replace") === "on" || form.get("replace") === "1";

  if (step === "preview") {
    const file = form.get("file");
    const pasted = String(form.get("csvText") ?? "")
      .split("\n")
      .filter((l) => !l.trim().startsWith("```"))
      .join("\n")
      .trim();
    const hasFile = file instanceof File && file.size > 0;
    if (!hasFile && !pasted) return { error: "올릴 파일을 고르거나 CSV 내용을 붙여넣어 주세요." };
    if (hasFile && file.size > MAX_BYTES) return { error: "파일이 너무 커요 (4MB까지)." };
    const fileName = hasFile ? file.name : "붙여넣은 내용.csv";
    let raw: AfterRawRow[];
    try {
      raw = hasFile
        ? await readAfterSchoolFile(file.name, await file.arrayBuffer())
        : await readAfterSchoolFile(fileName, new TextEncoder().encode(pasted).buffer as ArrayBuffer);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "파일을 읽지 못했어요." };
    }
    if (raw.length === 0) return { error: "파일에 방과후 과목 줄이 없어요." };
    const plan = planAfterImport(raw, await existing(), replace);
    return {
      preview: {
        raw: JSON.stringify(raw),
        fileName,
        replace,
        subjects: plan.rows.length,
        slots: plan.rows.reduce((n, r) => n + r.weekdays.length, 0),
        removing: plan.removing,
        skipped: plan.skipped,
        newRooms: plan.newRooms,
        problems: plan.problems,
        rows: plan.rows.map((r) => ({
          note: r.note,
          grade: r.grade,
          instructor: r.instructor,
          place: r.roomName ?? r.place,
          time: r.timeLabel,
          days: r.weekdays.map((d) => DAY[d - 1]).join("·"),
        })),
      },
    };
  }

  // 넣기
  let raw: AfterRawRow[];
  try {
    raw = JSON.parse(String(form.get("raw") ?? "")) as AfterRawRow[];
    if (!Array.isArray(raw)) throw new Error();
  } catch {
    return { error: "파일 내용을 다시 올려 주세요." };
  }
  const store = getStore();
  try {
    let ex = await existing();
    const plan = planAfterImport(raw, ex, replace);
    for (const name of plan.newRooms) {
      try {
        await store.createRoom(name);
      } catch (err) {
        if (!(err instanceof DuplicateError)) throw err;
      }
    }
    let removed = 0;
    if (replace) {
      const today = todayInSeoul();
      for (const s of ex.schedules.filter(isAfterSchool)) {
        await store.deleteFutureScheduled(s.id, today);
        await store.deleteSchedule(s.id);
      }
      removed = plan.removing;
    }
    ex = await existing();
    const roomId = new Map(ex.rooms.map((r) => [r.name, r.id]));
    const problems = [...plan.problems];
    let slots = 0;
    let subjects = 0;
    for (const r of plan.rows) {
      const failed: number[] = [];
      for (const wd of r.weekdays) {
        try {
          await store.createSchedule({
            classId: null,
            roomId: r.roomName ? (roomId.get(r.roomName) ?? null) : null,
            teacherId: null,
            weekday: wd,
            startTime: r.startTime,
            endTime: r.endTime,
            note: r.note,
            target: afterSchoolTarget(r.instructor, r.grade),
            place: r.roomName ? "" : "교실",
          });
          slots++;
        } catch (err) {
          if (err instanceof ConflictError) failed.push(wd);
          else throw err;
        }
      }
      if (failed.length < r.weekdays.length) subjects++;
      if (failed.length) problems.push(`${r.note}: ${failed.map((d) => DAY[d - 1]).join("·")}요일은 그 시간에 이미 수업이 있어 못 넣었어요.`);
    }
    forgetScheduled();
    revalidatePath("/", "layout");
    return { done: { subjects, slots, removed, newRooms: plan.newRooms, problems } };
  } catch (err) {
    console.error("[after-import]", err);
    return { error: "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }
}
