import "server-only";
import { revalidatePath } from "next/cache";
import { hashCode, newTeacherCode } from "./auth";
import { forgetScheduled } from "./schedule";
import { getStore } from "./store";
import { todayInSeoul } from "./time";
import { planImport, toScheduleInputs, type RawFile } from "./timetableFile";
import { DuplicateError } from "./types";

export interface ImportDone {
  count: number;
  newRooms: string[];
  newClasses: string[];
  issued: { name: string; code: string }[];
  problems: string[];
}

/** 지금 저장된 특별실·반·교사·교시·시간표 */
export async function existingTimetable() {
  const store = getStore();
  const [rooms, classes, teachers, periods, schedules] = await Promise.all([
    store.listRooms(),
    store.listClasses(),
    store.listTeachers(),
    store.listPeriods(),
    store.listSchedules(),
  ]);
  return { rooms, classes, teachers, periods, schedules };
}

/** 확인한 시간표 줄을 실제로 저장한다 (엑셀 가져오기·캡처 가져오기 공용) */
export async function applyRawImport(raw: RawFile, replace: boolean): Promise<{ done: ImportDone } | { error: string }> {
  const store = getStore();
  try {
    let ex = await existingTimetable();
    const plan = planImport(raw, ex, replace);

    for (const name of plan.newRooms) {
      try {
        await store.createRoom(name);
      } catch (err) {
        if (!(err instanceof DuplicateError)) throw err;
      }
    }
    for (const name of plan.newClasses) {
      try {
        await store.createClass(name, null);
      } catch (err) {
        if (!(err instanceof DuplicateError)) throw err;
      }
    }
    const issued: { name: string; code: string }[] = [];
    for (const name of plan.newTeachers) {
      for (let i = 0; i < 5; i++) {
        const code = newTeacherCode();
        try {
          await store.createTeacher(name, hashCode(code));
          issued.push({ name, code });
          break;
        } catch (err) {
          if (!(err instanceof DuplicateError)) throw err;
        }
      }
    }

    ex = await existingTimetable();
    if (replace) await store.clearSchedules(todayInSeoul());
    const inputs = toScheduleInputs(plan, ex.rooms, ex.classes, ex.teachers);
    await store.createSchedules(inputs);
    forgetScheduled();
    revalidatePath("/", "layout");
    return {
      done: {
        count: inputs.length,
        newRooms: plan.newRooms,
        newClasses: plan.newClasses,
        issued,
        problems: plan.problems,
      },
    };
  } catch (err) {
    console.error("[import]", err);
    const msg = err instanceof Error ? err.message : "";
    if (/target|place|null value|not-null/i.test(msg)) {
      return { error: "Supabase에 새 칸이 아직 없어요. README의 003 SQL을 먼저 실행해 주세요." };
    }
    return { error: "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }
}
