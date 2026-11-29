"use server";

import { currentActor } from "@/lib/auth";
import { applyRawImport, existingTimetable, type ImportDone } from "@/lib/importApply";
import { planImport, readTimetableFile, type RawFile } from "@/lib/timetableFile";

export interface ImportState {
  error?: string;
  /** 미리 보기: 이 내용을 확인 버튼에 숨겨 다시 보낸다 */
  preview?: {
    raw: string;
    fileName: string;
    replace: boolean;
    count: number;
    lessons: number; // 특별실 수업 (예약 자동 생성)
    classroom: number; // 교실 수업
    notices: number; // 우선 배정 안내
    newRooms: string[];
    newClasses: string[];
    newTeachers: string[];
    problems: string[];
    sample: { day: string; period: string; place: string; who: string; teacher: string; note: string }[];
  };
  done?: ImportDone;
}

const MAX_BYTES = 4 * 1024 * 1024;
const DAY = ["", "월", "화", "수", "목", "금"];

export async function importTimetable(_prev: ImportState, form: FormData): Promise<ImportState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const step = String(form.get("step") ?? "preview");
  const replace = form.get("replace") === "on" || form.get("replace") === "1";

  if (step === "preview") {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "올릴 파일을 골라 주세요." };
    if (file.size > MAX_BYTES) return { error: "파일이 너무 커요 (4MB까지)." };
    let raw: RawFile;
    try {
      raw = await readTimetableFile(file.name, await file.arrayBuffer());
    } catch (err) {
      return { error: err instanceof Error ? err.message : "파일을 읽지 못했어요." };
    }
    if (raw.rows.length === 0 && raw.rooms.length === 0) return { error: "파일에 시간표 줄이 없어요." };
    const ex = await existingTimetable();
    const plan = planImport(raw, ex, replace);
    return {
      preview: {
        raw: JSON.stringify(raw),
        fileName: file.name,
        replace,
        count: plan.rows.length,
        lessons: plan.rows.filter((r) => r.roomName && r.className).length,
        classroom: plan.rows.filter((r) => !r.roomName).length,
        notices: plan.rows.filter((r) => !r.className).length,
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
  return applyRawImport(raw, replace);
}
