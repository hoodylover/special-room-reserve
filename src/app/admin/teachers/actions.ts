"use server";

import { revalidatePath } from "next/cache";
import { currentActor, hashCode, newTeacherCode } from "@/lib/auth";
import { forgetScheduled } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { SCHOOL_LEVEL_LABEL, planTeacherImport, readTeacherFile, type TeacherRawRow } from "@/lib/teacherFile";
import { DuplicateError, MissingColumnError } from "@/lib/types";

export interface TeacherImportState {
  error?: string;
  preview?: {
    raw: string;
    fileName: string;
    adding: number;
    updating: number;
    newClasses: string[];
    problems: string[];
    rows: { name: string; level: string; className: string; exists: boolean }[];
  };
  done?: {
    issued: { name: string; level: string; className: string; code: string }[];
    updated: number;
    newClasses: string[];
    problems: string[];
  };
}

const MAX_BYTES = 2 * 1024 * 1024;

export async function importTeachers(_prev: TeacherImportState, form: FormData): Promise<TeacherImportState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  const store = getStore();
  const step = String(form.get("step") ?? "preview");

  if (step === "preview") {
    const file = form.get("file");
    const pasted = String(form.get("csvText") ?? "")
      .split("\n")
      .filter((l) => !l.trim().startsWith("```"))
      .join("\n")
      .trim();
    const hasFile = file instanceof File && file.size > 0;
    if (!hasFile && !pasted) return { error: "올릴 파일을 고르거나 CSV 내용을 붙여넣어 주세요." };
    if (hasFile && file.size > MAX_BYTES) return { error: "파일이 너무 커요 (2MB까지)." };
    const fileName = hasFile ? file.name : "붙여넣은 내용.csv";
    let raw: TeacherRawRow[];
    try {
      raw = hasFile
        ? await readTeacherFile(file.name, await file.arrayBuffer())
        : await readTeacherFile(fileName, new TextEncoder().encode(pasted).buffer as ArrayBuffer);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "파일을 읽지 못했어요." };
    }
    if (raw.length === 0) return { error: "파일에 교사 줄이 없어요." };
    const [teachers, classes] = await Promise.all([store.listTeachers(), store.listClasses()]);
    const plan = planTeacherImport(raw, teachers, classes);
    return {
      preview: {
        raw: JSON.stringify(raw),
        fileName,
        adding: plan.rows.filter((r) => !r.exists).length,
        updating: plan.rows.filter((r) => r.exists).length,
        newClasses: [...new Set(plan.rows.filter((r) => r.newClass).map((r) => r.className))],
        problems: plan.problems,
        rows: plan.rows.map((r) => ({
          name: r.name,
          level: r.schoolLevel ? SCHOOL_LEVEL_LABEL[r.schoolLevel] : "",
          className: r.className,
          exists: r.exists,
        })),
      },
    };
  }

  // 등록하기
  let raw: TeacherRawRow[];
  try {
    raw = JSON.parse(String(form.get("raw") ?? "")) as TeacherRawRow[];
    if (!Array.isArray(raw)) throw new Error();
  } catch {
    return { error: "파일 내용을 다시 올려 주세요." };
  }
  try {
    const [teachers, classes] = await Promise.all([store.listTeachers(), store.listClasses()]);
    const plan = planTeacherImport(raw, teachers, classes);
    const problems = [...plan.problems];
    const issued: { name: string; level: string; className: string; code: string }[] = [];
    let updated = 0;
    let levelSkipped = false;
    const teacherId = new Map(teachers.map((t) => [t.name, t.id]));

    for (const r of plan.rows) {
      if (r.exists) {
        if (r.schoolLevel) {
          try {
            await store.updateTeacher(teacherId.get(r.name)!, { schoolLevel: r.schoolLevel });
          } catch (err) {
            if (err instanceof MissingColumnError) levelSkipped = true;
            else throw err;
          }
        }
        updated++;
        continue;
      }
      let made = false;
      for (let i = 0; i < 5 && !made; i++) {
        const code = newTeacherCode();
        try {
          const t = await store.createTeacher(r.name, hashCode(code), r.schoolLevel ? { schoolLevel: r.schoolLevel } : undefined);
          if (r.schoolLevel && !t.schoolLevel) levelSkipped = true;
          teacherId.set(r.name, t.id);
          issued.push({ name: r.name, level: r.schoolLevel ? SCHOOL_LEVEL_LABEL[r.schoolLevel] : "", className: r.className, code });
          made = true;
        } catch (err) {
          if (!(err instanceof DuplicateError)) throw err;
        }
      }
      if (!made) problems.push(`'${r.name}': 코드를 만들지 못했어요. 관리 화면에서 다시 추가해 주세요.`);
    }

    // 담임 반 연결 (없는 반은 만든다)
    const newClasses: string[] = [];
    let classList = classes;
    for (const r of plan.rows.filter((x) => x.className)) {
      const tid = teacherId.get(r.name);
      if (!tid) continue;
      const c = classList.find((x) => x.name === r.className);
      if (c) {
        if (c.teacherId !== tid) await store.updateClass(c.id, { teacherId: tid });
      } else {
        try {
          const made = await store.createClass(r.className, tid);
          classList = [...classList, made];
          newClasses.push(r.className);
        } catch (err) {
          if (!(err instanceof DuplicateError)) throw err;
        }
      }
    }
    if (levelSkipped) problems.push("학교급은 저장하지 못했어요. 관리 화면 안내대로 SQL을 먼저 실행한 뒤 이 파일을 한 번 더 올려 주세요 (교사는 다시 생기지 않아요).");
    forgetScheduled();
    revalidatePath("/", "layout");
    return { done: { issued, updated, newClasses, problems } };
  } catch (err) {
    console.error("[teacher-import]", err);
    return { error: "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }
}
