import "server-only";
import ExcelJS from "exceljs";
import { AFTER_SCHOOL, afterSchoolGrade, afterSchoolInstructor, afterSchoolTarget, isAfterSchool, isRoomLesson } from "./store/types";
import { isValidTime, overlaps } from "./time";
import type { Period, Room, Schedule, ScheduleInput, SchoolClass, Teacher } from "./types";
import { classLevel, normalizeClassName, periodsFor, scheduleLevel, targetLevel, type Level } from "./level";

export { normalizeClassName };

/** 올리는 파일이 어느 학교급 시간표인지. all = 섞여 있음 (중1-1처럼 '중'을 붙인 반만 중학교) */
export type FileLevel = "all" | Level;

/**
 * 기초 시간표 파일 (엑셀 .xlsx / 구글 시트에서 내려받은 .xlsx·.csv)
 *
 * 시트 "시간표": 한 줄 = 한 칸
 *   요일 | 교시 | 장소 | 반·대상 | 교사 | 과목·메모
 * 시트 "특별실" (선택): 특별실 이름을 한 줄에 하나
 *
 * 규칙
 * - 장소에 '교실'이 들어가면 교실 수업(특별실 아님), 그 밖의 장소는 특별실로 만든다.
 * - 반·대상이 4-1처럼 학년-반이면 반 수업, 아니면(3·4학년, 중등 등) 우선 배정 안내.
 * - 중1-1처럼 '중'으로 시작하는 반은 중학교 반이라 '3교시'를 중등 시정으로 바꾼다.
 * - 교사를 비우면 담임.
 */

export const SHEET_TIMETABLE = "시간표";
export const SHEET_ROOMS = "특별실";
export const HEADERS = ["요일", "교시", "장소", "반·대상", "교사", "과목·메모"] as const;

/** 파일에서 읽은 그대로의 한 줄 */
export interface RawRow {
  line: number; // 파일의 줄 번호 (안내용)
  day: string;
  period: string;
  place: string;
  who: string;
  teacher: string;
  note: string;
}

export interface RawFile {
  rooms: string[];
  rows: RawRow[];
}

const DAY_NAMES = ["월", "화", "수", "목", "금"];
export const DAY_LABEL = ["", ...DAY_NAMES];

export const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

// ───────────── 읽기 ─────────────

function headerIndex(cells: string[]): Record<keyof Omit<RawRow, "line">, number> | null {
  const find = (...names: string[]) =>
    cells.findIndex((c) => names.some((n) => c.replace(/\s/g, "").startsWith(n)));
  const idx = {
    day: find("요일"),
    period: find("교시", "시간"),
    place: find("장소", "특별실", "교실"),
    who: find("반", "대상", "학급"),
    teacher: find("교사", "선생님", "전담", "담당"),
    note: find("과목", "메모", "활동"),
  };
  if (idx.day < 0 || idx.period < 0) return null;
  return idx;
}

function rowsFromTable(table: string[][]): RawRow[] {
  let header: ReturnType<typeof headerIndex> = null;
  let start = 0;
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    header = headerIndex(table[i].map(clean));
    if (header) {
      start = i + 1;
      break;
    }
  }
  if (!header) throw new Error("첫 줄 근처에서 '요일', '교시' 제목 칸을 찾지 못했어요. 내려받은 양식을 써 주세요.");
  const h = header;
  const at = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : "");
  const out: RawRow[] = [];
  let lastDay = "";
  for (let i = start; i < table.length; i++) {
    const r = table[i];
    const row: RawRow = {
      line: i + 1,
      day: at(r, h.day),
      period: at(r, h.period),
      place: at(r, h.place),
      who: at(r, h.who),
      teacher: at(r, h.teacher),
      note: at(r, h.note),
    };
    if (!row.period && !row.place && !row.who && !row.teacher && !row.note) continue; // 빈 줄
    if (row.day.startsWith("※") || row.day.startsWith("예시")) continue;
    // 엑셀에서 요일 칸을 합쳐 두면 첫 줄에만 값이 있다
    if (!row.day) row.day = lastDay;
    lastDay = row.day;
    out.push(row);
  }
  return out;
}

/** 아주 단순한 CSV 읽기 (따옴표 지원) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function sheetTable(ws: ExcelJS.Worksheet): string[][] {
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const cells: string[] = [];
    for (let c = 1; c <= Math.max(ws.columnCount, 6); c++) cells.push(row.getCell(c).text ?? "");
    out[n - 1] = cells;
  });
  // 합친 칸: 위쪽 칸 값으로 채운다 (요일 칸을 합친 경우)
  for (let i = 0; i < out.length; i++) out[i] ??= [];
  return out;
}

export async function readTimetableFile(name: string, data: ArrayBuffer): Promise<RawFile> {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    let text = new TextDecoder("utf-8").decode(data);
    if (text.includes("�")) text = new TextDecoder("euc-kr").decode(data); // 엑셀에서 저장한 한글 CSV
    text = text.replace(/^﻿/, "");
    return { rooms: [], rows: rowsFromTable(parseCsv(text)) };
  }
  if (lower.endsWith(".xls")) throw new Error("옛날 엑셀(.xls)은 읽지 못해요. 엑셀에서 '다른 이름으로 저장 → .xlsx'로 바꿔 올려 주세요.");
  if (!lower.endsWith(".xlsx")) throw new Error("엑셀(.xlsx) 또는 CSV 파일만 올릴 수 있어요.");

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    throw new Error("엑셀 파일을 열지 못했어요. 파일이 깨졌거나 암호가 걸려 있을 수 있어요.");
  }
  const sheets = wb.worksheets;
  const timetable =
    sheets.find((s) => s.name.replace(/\s/g, "") === SHEET_TIMETABLE) ??
    sheets.find((s) => s.name !== SHEET_ROOMS && s.name !== "안내") ??
    sheets[0];
  if (!timetable) throw new Error("파일에 시트가 없어요.");
  const rows = rowsFromTable(sheetTable(timetable));

  const roomSheet = sheets.find((s) => s.name.replace(/\s/g, "") === SHEET_ROOMS);
  const rooms: string[] = [];
  if (roomSheet) {
    for (const r of sheetTable(roomSheet)) {
      const v = clean(r[0]);
      if (!v || v.startsWith("※") || v.includes("특별실 이름")) continue;
      rooms.push(v.slice(0, 30));
    }
  }
  return { rooms, rows };
}

// ───────────── 해석·검사 ─────────────

export interface PlannedRow {
  line: number;
  weekday: number;
  startTime: string;
  endTime: string;
  periodLabel: string;
  roomName: string | null; // 특별실이면 이름
  place: string; // 특별실이 아니면 장소
  className: string | null;
  target: string;
  teacherName: string | null;
  note: string;
}

export interface ImportPlan {
  rows: PlannedRow[];
  problems: string[]; // 넣지 못하는 줄
  newRooms: string[];
  newClasses: string[];
  newTeachers: string[];
}

export function parseDay(v: string): number {
  const s = v.replace(/\s/g, "").toLowerCase();
  if (/^[1-5]$/.test(s)) return Number(s);
  const i = DAY_NAMES.findIndex((d) => s.startsWith(d));
  if (i >= 0) return i + 1;
  const en = ["mon", "tue", "wed", "thu", "fri"].findIndex((d) => s.startsWith(d));
  return en >= 0 ? en + 1 : 0;
}

/** "1", "1교시" → 교시. "09:00~09:40" → 그 시각 */
export function parsePeriod(v: string, periods: Period[]): { startTime: string; endTime: string; label: string } | null {
  const s = v.replace(/\s/g, "");
  const times = s.match(/^(\d{1,2}):(\d{2})[~\-–](\d{1,2}):(\d{2})$/);
  if (times) {
    const a = `${times[1].padStart(2, "0")}:${times[2]}`;
    const b = `${times[3].padStart(2, "0")}:${times[4]}`;
    if (isValidTime(a) && isValidTime(b) && a < b) return { startTime: a, endTime: b, label: `${a}~${b}` };
    return null;
  }
  const m = s.match(/^(\d{1,2})(교시)?$/);
  if (!m) return null;
  const p = periods.find((x) => x.no === Number(m[1]));
  return p ? { startTime: p.startTime, endTime: p.endTime, label: p.label } : null;
}

export const isClassroomPlace = (place: string) => !place || place.includes("교실");

export function planImport(
  raw: RawFile,
  existing: { rooms: Room[]; classes: SchoolClass[]; teachers: Teacher[]; periods: Period[]; middle: Period[]; schedules: Schedule[] },
  replace: boolean,
  fileLevel: FileLevel = "all",
): ImportPlan {
  const problems: string[] = [];
  const rows: PlannedRow[] = [];
  const roomNames = new Set(existing.rooms.map((r) => r.name));
  const classNames = new Set(existing.classes.map((c) => c.name));
  const teacherNames = new Set(existing.teachers.map((t) => t.name));
  const newRooms = new Set<string>();
  const newClasses = new Set<string>();
  const newTeachers = new Set<string>();

  for (const n of raw.rooms) if (!roomNames.has(n)) newRooms.add(n);

  for (const r of raw.rows) {
    const where = `${r.line}번째 줄`;
    const weekday = parseDay(r.day);
    if (!weekday) {
      problems.push(`${where}: 요일 '${r.day || "(빈칸)"}'을 알 수 없어요. 월~금으로 적어 주세요.`);
      continue;
    }
    // 반 이름을 먼저 본다: 중학교 반이면 '3교시'를 중등 시정으로
    const asMid = fileLevel === "mid";
    const cls = normalizeClassName(r.who, asMid) ?? (classNames.has(r.who) ? r.who : null);
    const level: Level = cls ? classLevel(cls) : asMid ? "mid" : fileLevel === "elem" ? "elem" : targetLevel(r.who);
    const time = parsePeriod(r.period, periodsFor(level, existing.periods, existing.middle));
    if (!time) {
      problems.push(`${where}: 교시 '${r.period || "(빈칸)"}'를 알 수 없어요. 1, 2교시처럼 적거나 09:00~09:40처럼 적어 주세요.`);
      continue;
    }
    const place = r.place.slice(0, 30);
    // 이미 있는 특별실 이름이면 '교실'이 들어가도 특별실로 본다
    const isRoom = roomNames.has(place) || newRooms.has(place) || !isClassroomPlace(place);
    // 방과후: 교사 칸은 외부 강사일 수 있어 교사로 등록하지 않고 대상에 같이 적는다
    const after = !cls && r.who.replace(/\s/g, "").startsWith(AFTER_SCHOOL);
    // "방과후 3~4학년"처럼 적으면 뒤쪽을 대상 학년으로 본다
    let grade = r.who.replace(/^\s*방과후\s*[·:\-]?\s*/, "");
    if (after && asMid && !/중/.test(grade)) grade = grade ? `중${grade}` : "중등"; // 중학교 파일의 방과후는 대상에 '중'
    let target = cls ? "" : after ? afterSchoolTarget(r.teacher, grade) : r.who.slice(0, 30);
    if (!cls && !after && asMid && target && !/중/.test(target)) target = `중등 ${target}`.slice(0, 30);
    if (!cls && !target) {
      problems.push(`${where}: 반·대상 칸이 비어 있어요.`);
      continue;
    }
    const teacher = after ? null : r.teacher.slice(0, 40) || null;
    if (isRoom && !roomNames.has(place)) newRooms.add(place);
    if (cls && !classNames.has(cls)) newClasses.add(cls);
    if (teacher && !teacherNames.has(teacher)) newTeachers.add(teacher);
    rows.push({
      line: r.line,
      weekday,
      startTime: time.startTime,
      endTime: time.endTime,
      periodLabel: level === "mid" && existing.middle.length ? `중등 ${time.label}` : time.label,
      roomName: isRoom ? place : null,
      place: isRoom ? "" : place || "교실",
      className: cls,
      target,
      teacherName: teacher,
      note: r.note.slice(0, 40),
    });
  }

  // 같은 특별실·같은 시간에 두 반이 겹치면 뒤쪽 줄은 뺀다
  const kept: PlannedRow[] = [];
  const roomById = new Map(existing.rooms.map((r) => [r.id, r.name]));
  // 새로 넣기: 이 파일의 학교급 칸만 지우므로, 다른 학교급 칸과 겹치는지는 그대로 본다
  const old = existing.schedules
    .filter((s) => isRoomLesson(s) && !(replace && inScope(s, existing.classes, fileLevel)))
    .map((s) => ({ ...s, roomName: roomById.get(s.roomId!) ?? "" }));
  for (const row of rows) {
    const occupies = (x: { className: string | null; target: string }) => Boolean(x.className) || x.target.startsWith(AFTER_SCHOOL);
    if (row.roomName && occupies(row)) {
      const clash =
        kept.find(
          (k) =>
            k.roomName === row.roomName &&
            occupies(k) &&
            k.weekday === row.weekday &&
            overlaps(k.startTime, k.endTime, row.startTime, row.endTime),
        ) ??
        old.find(
          (o) => o.roomName === row.roomName && o.weekday === row.weekday && overlaps(o.startTime, o.endTime, row.startTime, row.endTime),
        );
      if (clash) {
        problems.push(
          `${row.line}번째 줄: ${DAY_LABEL[row.weekday]} ${row.periodLabel} ${row.roomName}에 이미 다른 수업이 있어 뺐어요.`,
        );
        continue;
      }
    }
    kept.push(row);
  }

  return {
    rows: kept,
    problems,
    newRooms: [...newRooms],
    newClasses: [...newClasses].sort((a, b) => a.localeCompare(b, "ko", { numeric: true })),
    newTeachers: [...newTeachers],
  };
}

/** 새로 넣기에서 지울 칸인지: 섞인 파일이면 전부, 학교급 파일이면 그 학교급 칸만 */
export function inScope(s: Schedule, classes: SchoolClass[], fileLevel: FileLevel): boolean {
  return fileLevel === "all" || scheduleLevel(s, classes) === fileLevel;
}

/** 계획을 실제 id로 바꾼다 (특별실·반·교사를 만든 뒤) */
export function toScheduleInputs(
  plan: ImportPlan,
  rooms: Room[],
  classes: SchoolClass[],
  teachers: Teacher[],
): ScheduleInput[] {
  const roomId = new Map(rooms.map((r) => [r.name, r.id]));
  const classId = new Map(classes.map((c) => [c.name, c.id]));
  const teacherId = new Map(teachers.map((t) => [t.name, t.id]));
  return plan.rows.map((r) => ({
    classId: r.className ? (classId.get(r.className) ?? null) : null,
    roomId: r.roomName ? (roomId.get(r.roomName) ?? null) : null,
    teacherId: r.teacherName ? (teacherId.get(r.teacherName) ?? null) : null,
    weekday: r.weekday,
    startTime: r.startTime,
    endTime: r.endTime,
    note: r.note,
    target: r.className ? "" : r.target,
    place: r.roomName ? "" : r.place,
  }));
}

// ───────────── 양식 만들기 ─────────────

export interface SheetRow {
  day: string;
  period: string;
  place: string;
  who: string;
  teacher: string;
  note: string;
}

export const EXAMPLE_ROWS: SheetRow[] = [
  { day: "월", period: "1", place: "과학실", who: "4-1", teacher: "홍길동", note: "과학" },
  { day: "월", period: "2", place: "과학실", who: "4-2", teacher: "홍길동", note: "과학" },
  { day: "월", period: "1", place: "교실", who: "5-1", teacher: "김영희", note: "영어" },
  { day: "월", period: "3", place: "강당", who: "6-1", teacher: "이철수", note: "체육" },
  { day: "월", period: "4", place: "도서관", who: "2-2", teacher: "", note: "도서관 수업" },
  { day: "월", period: "1", place: "컴퓨터실", who: "3·4학년", teacher: "", note: "우선 배정" },
  { day: "월", period: "2", place: "시청각실", who: "중1-1", teacher: "국어 교사", note: "국어" },
  { day: "화", period: "15:00~16:20", place: "컴퓨터실", who: "방과후", teacher: "코딩 강사", note: "로봇 코딩" },
];

/** 시간표 → 파일에 쓸 줄 */
export function scheduleToSheetRows(
  schedules: Schedule[],
  rooms: Room[],
  classes: SchoolClass[],
  teachers: Teacher[],
  periods: Period[],
  middle: Period[] = [],
): SheetRow[] {
  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
  return [...schedules]
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
    .map((s) => {
      const own = periodsFor(scheduleLevel(s, classes), periods, middle);
      const p = own.find((x) => x.startTime === s.startTime && x.endTime === s.endTime);
      return {
        day: DAY_LABEL[s.weekday] ?? String(s.weekday),
        period: p ? String(p.no) : `${s.startTime}~${s.endTime}`,
        place: s.roomId ? name(rooms, s.roomId) : s.place || "교실",
        who: s.classId ? name(classes, s.classId) : isAfterSchool(s) ? [AFTER_SCHOOL, afterSchoolGrade(s.target)].filter(Boolean).join(" ") : s.target,
        teacher: isAfterSchool(s) ? afterSchoolInstructor(s.target) : name(teachers, s.teacherId),
        note: s.note,
      };
    });
}

export async function buildWorkbook(rooms: string[], rows: SheetRow[], withGuide = true): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "특별실 현황";

  const ws = wb.addWorksheet(SHEET_TIMETABLE, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: HEADERS[0], key: "day", width: 8 },
    { header: HEADERS[1], key: "period", width: 8 },
    { header: HEADERS[2], key: "place", width: 14 },
    { header: HEADERS[3], key: "who", width: 14 },
    { header: HEADERS[4], key: "teacher", width: 12 },
    { header: HEADERS[5], key: "note", width: 20 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0369A1" } };
  head.alignment = { horizontal: "center" };
  for (const r of rows) ws.addRow(r);
  const last = Math.max(rows.length + 1, 400);
  for (let i = 2; i <= last; i++) {
    ws.getCell(`A${i}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"월,화,수,목,금"'],
    };
  }

  const rs = wb.addWorksheet(SHEET_ROOMS);
  rs.columns = [{ header: "특별실 이름", key: "name", width: 20 }];
  rs.getRow(1).font = { bold: true };
  for (const n of rooms) rs.addRow({ name: n });

  if (withGuide) {
    const g = wb.addWorksheet("안내");
    g.getColumn(1).width = 90;
    [
      "기초 시간표 양식 쓰는 법",
      "",
      "1. '시간표' 시트에 한 줄에 한 칸씩 적어요. (요일, 교시, 장소, 반·대상, 교사, 과목·메모)",
      "2. 요일: 월~금 / 교시: 1, 2 … 또는 09:00~09:40",
      "3. 장소: 특별실 이름(과학실, 강당A, 운동장 …). 교실에서 하는 전담 수업은 '교실'이라고 적어요.",
      "4. 반·대상: 4-1처럼 학년-반. 중학교 반은 중1-1처럼 앞에 '중'을 붙여요 (교시가 중등 시정으로 바뀌어요). 반이 아니라 '3·4학년', '중등'처럼 적으면 우선 배정 안내로 들어가요.",
      "   방과후 수업은 반·대상에 '방과후', 교시에 '15:00~16:20'처럼 시각, 교사에 강사 이름(선택), 과목에 프로그램 이름을 적어요. 특별실이면 매주 그 시간이 예약돼요.",
      "5. 교사: 전담(중학교는 교과) 선생님 이름. 비우면 담임 수업으로 봐요. 처음 보는 이름은 교사로 새로 등록돼요.",
      "6. '특별실' 시트에는 시간표에 없어도 만들어 둘 특별실 이름을 적어요. (선택)",
      "7. 다 적었으면 사이트 관리 → 시간표 파일로 올리기에서 이 파일을 올려요.",
      "",
      "구글 시트: 파일 → 가져오기로 이 파일을 열고, 다 고치면 파일 → 다운로드 → Microsoft Excel(.xlsx)로 받아 올리면 돼요.",
      "예시 줄은 지우고 쓰세요. 그대로 올리면 예시도 들어가요.",
    ].forEach((t, i) => {
      const c = g.getCell(`A${i + 1}`);
      c.value = t;
      if (i === 0) c.font = { bold: true, size: 14 };
    });
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildCsv(rows: SheetRow[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [HEADERS.join(",")];
  for (const r of rows) lines.push([r.day, r.period, r.place, r.who, r.teacher, r.note].map(esc).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
