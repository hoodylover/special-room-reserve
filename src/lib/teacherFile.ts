import "server-only";
import ExcelJS from "exceljs";
import { normalizeClassName } from "./level";
import { clean, parseCsv, sheetTable } from "./timetableFile";
import type { SchoolClass, Teacher } from "./types";

/**
 * 교사 명단 양식 (엑셀 .xlsx / CSV)
 *
 * 시트 "교사 명단": 한 줄 = 교사 한 명
 *   이름 | 학교급 | 담임 반
 *
 * 이름: 실명 대신 "과학 전담", "5-1 담임"처럼 적어도 된다.
 * 학교급: 초등 / 중등. 비워 두면 담임 반으로 짐작 (중1-1이면 중등).
 * 담임 반: 5-1, 중1-1처럼. 비워 두면 담임 없음(전담·교과 교사 등).
 */

export const SHEET_TEACHERS = "교사 명단";
export const TEACHER_HEADERS = ["이름", "학교급", "담임 반"] as const;
export type SchoolLevel = "elem" | "mid";
export const SCHOOL_LEVEL_LABEL: Record<SchoolLevel, string> = { elem: "초등", mid: "중등" };

/** "초등", "초", "중등", "중학교", "중" → 학교급. 빈칸이나 모르는 값은 null */
export function parseSchoolLevel(v: string): SchoolLevel | null {
  const s = v.replace(/\s/g, "");
  if (!s) return null;
  if (/^(초|초등|초등학교|elem)/i.test(s)) return "elem";
  if (/^(중|중등|중학교|mid)/i.test(s)) return "mid";
  return null;
}
export const NAME_MAX = 40;

export interface TeacherRawRow {
  line: number;
  name: string;
  level: string;
  className: string;
}

function headerIndex(cells: string[]) {
  const find = (...names: string[]) => cells.findIndex((c) => names.some((n) => c.replace(/\s/g, "").startsWith(n)));
  const idx = {
    name: find("이름", "교사", "성명", "선생님"),
    level: find("학교급", "급", "초중", "초등/중등"),
    className: find("담임", "반", "학급"),
  };
  if (idx.name < 0) return null;
  return idx;
}

function rowsFromTable(table: string[][]): TeacherRawRow[] {
  let h: ReturnType<typeof headerIndex> = null;
  let start = 0;
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    h = headerIndex((table[i] ?? []).map(clean));
    if (h) {
      start = i + 1;
      break;
    }
  }
  if (!h) throw new Error("첫 줄 근처에서 '이름' 제목 칸을 찾지 못했어요. 내려받은 교사 명단 양식을 써 주세요.");
  const idx = h;
  const at = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : "");
  const out: TeacherRawRow[] = [];
  for (let i = start; i < table.length; i++) {
    const r = table[i] ?? [];
    const row = { line: i + 1, name: at(r, idx.name), level: at(r, idx.level), className: at(r, idx.className) };
    if (!row.name && !row.className && !row.level) continue;
    if (row.name.startsWith("※")) continue;
    out.push(row);
  }
  return out;
}

export async function readTeacherFile(name: string, data: ArrayBuffer): Promise<TeacherRawRow[]> {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    let text = new TextDecoder("utf-8").decode(data);
    if (text.includes("�")) text = new TextDecoder("euc-kr").decode(data); // 엑셀에서 저장한 한글 CSV
    text = text.replace(/^﻿/, "");
    return rowsFromTable(parseCsv(text));
  }
  if (lower.endsWith(".xls")) throw new Error("옛날 엑셀(.xls)은 읽지 못해요. 엑셀에서 '다른 이름으로 저장 → .xlsx'로 바꿔 올려 주세요.");
  if (!lower.endsWith(".xlsx")) throw new Error("엑셀(.xlsx) 또는 CSV 파일만 올릴 수 있어요.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    throw new Error("엑셀 파일을 열지 못했어요. 파일이 깨졌거나 암호가 걸려 있을 수 있어요.");
  }
  const ws =
    wb.worksheets.find((s) => s.name.replace(/\s/g, "") === SHEET_TEACHERS.replace(/\s/g, "")) ??
    wb.worksheets.find((s) => s.name !== "안내") ??
    wb.worksheets[0];
  if (!ws) throw new Error("파일에 시트가 없어요.");
  return rowsFromTable(sheetTable(ws));
}

// ───────────── 해석 ─────────────

export interface TeacherPlanRow {
  name: string;
  className: string; // 정리된 반 이름 (없으면 "")
  schoolLevel: SchoolLevel | null;
  newClass: boolean; // 반이 없어 새로 만든다
  exists: boolean; // 같은 이름 교사가 이미 있다 → 코드 새로 만들지 않고 담임만 연결
}

export interface TeacherPlan {
  rows: TeacherPlanRow[];
  problems: string[];
}

export function planTeacherImport(raw: TeacherRawRow[], teachers: Teacher[], classes: SchoolClass[]): TeacherPlan {
  const problems: string[] = [];
  const rows: TeacherPlanRow[] = [];
  const seen = new Set<string>();
  const known = new Set(teachers.map((t) => t.name));
  const classNames = new Set(classes.map((c) => c.name));
  const homeroom = new Map<string, string>(); // 반 → 이 파일에서 맡은 교사
  for (const r of raw) {
    const name = r.name.slice(0, NAME_MAX);
    if (!name) {
      problems.push(`${r.line}번째 줄: 이름이 비어 있어 건너뛰었어요.`);
      continue;
    }
    if (seen.has(name)) {
      problems.push(`${r.line}번째 줄: '${name}'이(가) 파일에 두 번 있어 한 번만 넣어요.`);
      continue;
    }
    seen.add(name);
    let className = "";
    if (r.className) {
      const c = normalizeClassName(r.className);
      if (!c) problems.push(`${r.line}번째 줄: 담임 반 '${r.className}'을(를) 알아보지 못해 담임 없이 넣어요. 5-1, 중1-1처럼 적어 주세요.`);
      else if (homeroom.has(c)) problems.push(`${r.line}번째 줄: ${c} 담임이 '${homeroom.get(c)}'과(와) 겹쳐 '${name}'은(는) 담임 없이 넣어요.`);
      else {
        className = c;
        homeroom.set(c, name);
      }
    }
    let schoolLevel = parseSchoolLevel(r.level);
    if (r.level && !schoolLevel) problems.push(`${r.line}번째 줄: 학교급 '${r.level}'을(를) 알아보지 못했어요. 초등 또는 중등으로 적어 주세요.`);
    if (!schoolLevel && className) schoolLevel = className.startsWith("중") ? "mid" : "elem";
    rows.push({ name, className, schoolLevel, newClass: Boolean(className) && !classNames.has(className), exists: known.has(name) });
  }
  return { rows, problems };
}

// ───────────── 양식 만들기 ─────────────

export interface TeacherSheetRow {
  name: string;
  level: string;
  className: string;
}

export const EXAMPLE_TEACHER_ROWS: TeacherSheetRow[] = [
  { name: "5-1 담임", level: "초등", className: "5-1" },
  { name: "김민지", level: "초등", className: "5-2" },
  { name: "과학 전담", level: "초등", className: "" },
  { name: "중1-1 담임", level: "중등", className: "중1-1" },
  { name: "중등 수학", level: "중등", className: "" },
];

export function teachersToSheetRows(teachers: Teacher[], classes: SchoolClass[]): TeacherSheetRow[] {
  return teachers.map((t) => ({
    name: t.name,
    level: t.schoolLevel ? SCHOOL_LEVEL_LABEL[t.schoolLevel] : "",
    className: classes.find((c) => c.teacherId === t.id)?.name ?? "",
  }));
}

export async function buildTeacherWorkbook(rows: TeacherSheetRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "특별실 현황";
  const ws = wb.addWorksheet(SHEET_TEACHERS, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: TEACHER_HEADERS[0], key: "name", width: 20 },
    { header: TEACHER_HEADERS[1], key: "level", width: 10 },
    { header: TEACHER_HEADERS[2], key: "className", width: 12 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  head.alignment = { horizontal: "center" };
  for (const r of rows) ws.addRow(r);
  ws.getColumn(3).numFmt = "@"; // 5-1이 날짜로 바뀌지 않게
  for (let i = 2; i <= Math.max(rows.length + 1, 300); i++) {
    ws.getCell(`B${i}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"초등,중등"'] };
  }

  const g = wb.addWorksheet("안내");
  g.getColumn(1).width = 95;
  [
    "교사 명단 양식 쓰는 법",
    "",
    "1. '교사 명단' 시트에 한 줄에 한 명씩 적어요.",
    "2. 이름: 실명 대신 '과학 전담', '5-1 담임'처럼 적어도 돼요 (40자까지, 꼭 적어요).",
    "3. 학교급: 초등 또는 중등 (칸을 눌러 고를 수 있어요). 선생님이 들어오면 이 학교급에 맞는 시정·화면이 먼저 보여요.",
    "   비워 두면 담임 반으로 짐작해요 (중1-1 담임이면 중등).",
    "4. 담임 반: 5-1, 중1-1처럼. 담임이 아니면 비워 둬요. 없는 반이면 새로 만들어져요.",
    "5. 다 적었으면 사이트 관리 → 교사와 교사 코드 → 양식으로 한꺼번에 등록에서 이 파일을 올려요.",
    "",
    "올리면 새 교사마다 6자리 교사 코드가 생겨요. 코드 목록을 인쇄하거나 파일로 받아 선생님들께 나눠 주세요.",
    "이미 있는 이름은 새로 만들지 않고 (코드도 그대로) 학교급과 담임 반만 바꿔요.",
    "엑셀에서 5-1이 날짜(5월 1일)로 바뀌면 칸 앞에 ' 를 붙여 '5-1 처럼 적어요.",
    "예시 줄은 지우고 쓰세요. 그대로 올리면 예시도 들어가요.",
  ].forEach((t, i) => {
    const c = g.getCell(`A${i + 1}`);
    c.value = t;
    if (i === 0) c.font = { bold: true, size: 14 };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildTeacherCsv(rows: TeacherSheetRow[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [TEACHER_HEADERS.join(",")];
  for (const r of rows) lines.push([r.name, r.level, r.className].map(esc).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
