"use server";

import { currentActor } from "@/lib/auth";
import { aiConfigured, CaptureError, IMAGE_TYPES, readCapture, type ImageType } from "@/lib/captureAi";
import { applyRawImport, existingTimetable, type ImportDone } from "@/lib/importApply";
import { planImport, scheduleToSheetRows, type RawRow } from "@/lib/timetableFile";

export interface CaptureItem {
  day: string;
  period: string;
  place: string;
  who: string;
  teacher: string;
  note: string;
  suggest: "add" | "skip";
  reason: string;
  /** 앱이 다시 검사한 결과. 비어 있으면 넣을 수 있음 */
  problem: string;
  /** 넣을 수는 있지만 확인이 필요함 */
  warn: string;
  /** 처음에 체크해 둘지 */
  on: boolean;
}

export interface CaptureState {
  error?: string;
  preview?: { summary: string; items: CaptureItem[]; raw: string };
  done?: ImportDone;
}

const MAX_BYTES = 4 * 1024 * 1024;

const key = (r: { day: string; period: string; place: string; who: string }) =>
  [r.day, r.period, r.place, r.who].map((v) => v.replace(/\s/g, "")).join("|");

export async function analyzeCapture(_prev: CaptureState, form: FormData): Promise<CaptureState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  if (!aiConfigured()) return { error: "아직 Claude API 키가 없어요. Vercel에 ANTHROPIC_API_KEY를 넣고 다시 배포해 주세요." };

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { error: "캡처 사진을 골라 주세요." };
  if (file.size > MAX_BYTES) return { error: "사진이 너무 커요 (4MB까지)." };
  if (!IMAGE_TYPES.includes(file.type as ImageType)) return { error: "PNG, JPG, WEBP 사진만 올릴 수 있어요." };
  const hint = String(form.get("hint") ?? "").trim().slice(0, 200);

  const ex = await existingTimetable();
  const currentRows = scheduleToSheetRows(ex.schedules, ex.rooms, ex.classes, ex.teachers, ex.periods);
  let result;
  try {
    result = await readCapture(
      { base64: Buffer.from(await file.arrayBuffer()).toString("base64"), mediaType: file.type as ImageType },
      {
        periods: ex.periods.map((p) => `${p.no}교시 ${p.startTime}~${p.endTime}`),
        rooms: ex.rooms.map((r) => r.name),
        classes: ex.classes.map((c) => c.name),
        teachers: ex.teachers.map((t) => t.name),
        current: currentRows.map((r) => [r.day, r.period, r.place, r.who, r.teacher || "담임", r.note].join(" | ")),
      },
      hint,
    );
  } catch (err) {
    return { error: err instanceof CaptureError ? err.message : "사진을 읽지 못했어요. 다시 해 주세요." };
  }
  if (result.rows.length === 0) return { error: result.summary || "사진에서 시간표 칸을 찾지 못했어요." };

  // Claude 판단과 별개로, 엑셀 가져오기와 같은 규칙으로 한 줄씩 다시 검사한다
  const already = new Set(currentRows.map(key));
  const rawRows: RawRow[] = result.rows.map((r, i) => ({
    line: i + 1,
    day: r.day,
    period: r.period,
    place: r.place,
    who: r.who,
    teacher: r.teacher,
    note: r.note,
  }));
  // 사진 안의 줄끼리 같은 특별실·같은 시간에 겹치면 뒤 줄은 체크를 꺼 두고 알려 준다
  const together = planImport({ rooms: [], rows: rawRows }, ex, false).problems;
  const tidy = (p: string) => p.replace(/^\d+번째 줄: /, "").replace("있어 뺐어요", "있어요");
  const items: CaptureItem[] = result.rows.map((r, i) => {
    let problem = already.has(key(r)) ? "이미 기초 시간표에 있어요." : "";
    if (!problem) {
      const alone = planImport({ rooms: [], rows: [rawRows[i]] }, ex, false).problems[0];
      if (alone) problem = tidy(alone);
    }
    const clash = together.find((p) => p.startsWith(`${i + 1}번째 줄: `));
    const warn = !problem && clash ? "사진 안의 다른 줄과 시간이 겹쳐요. 하나만 고르세요." : "";
    return { ...r, problem, warn, on: r.suggest === "add" && !problem && !warn };
  });

  return { preview: { summary: result.summary, items, raw: JSON.stringify(rawRows) } };
}

export async function applyCapture(_prev: CaptureState, form: FormData): Promise<CaptureState> {
  if (!(await currentActor()).isAdmin) return { error: "관리자로 들어와 주세요." };
  let rows: RawRow[];
  try {
    rows = JSON.parse(String(form.get("raw") ?? "")) as RawRow[];
    if (!Array.isArray(rows)) throw new Error();
  } catch {
    return { error: "사진을 다시 올려 주세요." };
  }
  const picked = new Set(form.getAll("pick").map(Number));
  const chosen = rows.filter((_, i) => picked.has(i));
  if (chosen.length === 0) return { error: "넣을 줄을 하나 이상 골라 주세요." };
  const res = await applyRawImport({ rooms: [], rows: chosen }, false);
  return "done" in res ? { done: res.done } : { error: res.error };
}
