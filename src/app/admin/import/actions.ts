"use server";

import { revalidatePath } from "next/cache";
import { currentActor, hashCode, newTeacherCode } from "@/lib/auth";
import { forgetScheduled } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { todayInSeoul } from "@/lib/time";
import { activeMiddle, getSchoolSettings } from "@/lib/school";
import { inScope, planImport, readTimetableFile, toScheduleInputs, type FileLevel, type RawFile } from "@/lib/timetableFile";
import { DuplicateError } from "@/lib/types";

export interface ImportState {
  error?: string;
  /** 미리 보기: 이 내용을 확인 버튼에 숨겨 다시 보낸다 */
  preview?: {
    raw: string;
    fileName: string;
    replace: boolean;
    level: FileLevel;
    count: number;
    lessons: number; // 특별실 수업 (예약 자동 생성)
    classroom: number; // 교실 수업
    notices: number; // 우선 배정 안내
    afterSchool: number; // 방과후
    newRooms: string[];
    newClasses: string[];
    newTeachers: string[];
    problems: string[];
    sample: { day: string; period: string; place: string; who: string; teacher: string; note: string }[];
  };
  done?: {
    count: number;
    newRooms: string[];
    newClasses: string[];
    issued: { name: string; code: string }[];
    problems: string[];
  };
}

const MAX_BYTES = 4 * 1024 * 1024;
const DAY = ["", "월", "화", "수", "목", "금"];

async function existing() {
  const store = getStore();
  const [rooms, classes, teachers, periods, schedules, school] = await Promise.all([
    store.listRooms(),
    store.listClasses(),
    store.listTeachers(),
    store.listPeriods(),
    store.listSchedules(),
    getSchoolSettings(),
  ]);
  return { rooms, classes, teachers, periods, middle: activeMiddle(school), schedules };
}

export async function importTimetable(_prev: ImportState, form: FormData): Promise<ImportState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const step = String(form.get("step") ?? "preview");
  const replace = form.get("replace") === "on" || form.get("replace") === "1";
  const lv = String(form.get("level") ?? "");
  const level: FileLevel = lv === "mid" || lv === "elem" ? lv : "all";

  if (step === "preview") {
    const file = form.get("file");
    // AI가 보여 준 CSV 내용을 그대로 붙여넣은 경우 (코드 블록 ``` 줄은 뺀다)
    const pasted = String(form.get("csvText") ?? "")
      .split("\n")
      .filter((l) => !l.trim().startsWith("```"))
      .join("\n")
      .trim();
    const hasFile = file instanceof File && file.size > 0;
    if (!hasFile && !pasted) return { error: "올릴 파일을 고르거나 CSV 내용을 붙여넣어 주세요." };
    if (hasFile && file.size > MAX_BYTES) return { error: "파일이 너무 커요 (4MB까지)." };
    const fileName = hasFile ? file.name : "붙여넣은 내용.csv";
    let raw: RawFile;
    try {
      raw = hasFile
        ? await readTimetableFile(file.name, await file.arrayBuffer())
        : await readTimetableFile(fileName, new TextEncoder().encode(pasted).buffer as ArrayBuffer);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "파일을 읽지 못했어요." };
    }
    if (raw.rows.length === 0 && raw.rooms.length === 0) return { error: "파일에 시간표 줄이 없어요." };
    const ex = await existing();
    const plan = planImport(raw, ex, replace, level);
    return {
      preview: {
        raw: JSON.stringify(raw),
        fileName,
        replace,
        level,
        count: plan.rows.length,
        lessons: plan.rows.filter((r) => r.roomName && r.className).length,
        classroom: plan.rows.filter((r) => !r.roomName).length,
        notices: plan.rows.filter((r) => !r.className && !r.target.startsWith("방과후")).length,
        afterSchool: plan.rows.filter((r) => r.target.startsWith("방과후")).length,
        newRooms: plan.newRooms,
        newClasses: plan.newClasses,
        newTeachers: plan.newTeachers,
        problems: plan.problems,
        sample: plan.rows.slice(0, 8).map((r) => ({
          day: DAY[r.weekday],
          period: r.periodLabel,
          place: r.roomName ?? r.place,
          who: r.className ?? r.target,
          teacher: r.teacherName ?? (r.className ? "담임" : ""),
          note: r.note,
        })),
      },
    };
  }

  // 적용
  let raw: RawFile;
  try {
    raw = JSON.parse(String(form.get("raw") ?? "")) as RawFile;
    if (!Array.isArray(raw.rows) || !Array.isArray(raw.rooms)) throw new Error();
  } catch {
    return { error: "파일 내용을 다시 올려 주세요." };
  }
  const store = getStore();
  try {
    let ex = await existing();
    const plan = planImport(raw, ex, replace, level);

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

    ex = await existing();
    if (replace && level === "all") await store.clearSchedules(todayInSeoul());
    else if (replace) {
      // 학교급 파일: 그 학교급 칸만 지운다 (중학교 파일을 올려도 초등 시간표는 그대로)
      const today = todayInSeoul();
      const gone = ex.schedules.filter((x) => inScope(x, ex.classes, level));
      for (let i = 0; i < gone.length; i += 10) {
        await Promise.all(
          gone.slice(i, i + 10).map(async (s) => {
            await store.deleteFutureScheduled(s.id, today);
            await store.deleteSchedule(s.id);
          }),
        );
      }
    }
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
