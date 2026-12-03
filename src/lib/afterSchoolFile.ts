import "server-only";
import ExcelJS from "exceljs";
import { afterSubjects, chipLabel, chipRange, type TimeChip } from "./afterSchool";
import { AFTER_GRADE_MAX, AFTER_INSTRUCTOR_MAX, afterSchoolTarget, isAfterSchool, isRoomLesson } from "./store/types";
import { isValidTime, overlaps } from "./time";
import { clean, isClassroomPlace, parseCsv, sheetTable } from "./timetableFile";
import type { Room, Schedule } from "./types";

/**
 * 방과후 과목 양식 (엑셀 .xlsx / CSV)
 *
 * 시트 "방과후 과목": 한 줄 = 한 과목 (요일은 한 칸에 여러 개)
 *   과목·프로그램 | 대상 | 강사·담당 | 장소 | 시간 | 요일
 *
 * 시간: 관리 화면의 칸 이름 그대로 — "방과후", "방과후 1부", "5교시", "5~6교시", "6교시~방과후 1부".
 *       칸에 안 맞으면 "15:00~16:20"처럼 시각.
 * 요일: "월·수", "월수금", "화, 목", "월~금", "매일"
 */

export const SHEET_AFTER = "방과후 과목";
export const AFTER_HEADERS = ["과목·프로그램", "대상", "강사·담당", "장소", "시간", "요일"] as const;

export interface AfterRawRow {
  line: number;
  note: string;
  grade: string;
  instructor: string;
  place: string;
  time: string;
  days: string;
}

const DAY_CHARS = "월화수목금";

// ───────────── 읽기 ─────────────

function headerIndex(cells: string[]) {
  const find = (...names: string[]) => cells.findIndex((c) => names.some((n) => c.replace(/\s/g, "").startsWith(n)));
  const idx = {
    note: find("과목", "프로그램", "강좌"),
    grade: find("대상", "학년"),
    instructor: find("강사", "담당", "교사", "선생님"),
    place: find("장소", "특별실", "교실"),
    time: find("시간", "교시"),
    days: find("요일"),
  };
  if (idx.note < 0 || idx.time < 0 || idx.days < 0) return null;
  return idx;
}

function rowsFromTable(table: string[][]): AfterRawRow[] {
  let h: ReturnType<typeof headerIndex> = null;
  let start = 0;
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    h = headerIndex((table[i] ?? []).map(clean));
    if (h) {
      start = i + 1;
      break;
    }
  }
  if (!h) throw new Error("첫 줄 근처에서 '과목·프로그램', '시간', '요일' 제목 칸을 찾지 못했어요. 내려받은 방과후 양식을 써 주세요.");
  const idx = h;
  const at = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : "");
  const out: AfterRawRow[] = [];
  for (let i = start; i < table.length; i++) {
    const r = table[i] ?? [];
    const row: AfterRawRow = {
      line: i + 1,
      note: at(r, idx.note),
      grade: at(r, idx.grade),
      instructor: at(r, idx.instructor),
      place: at(r, idx.place),
      time: at(r, idx.time),
      days: at(r, idx.days),
    };
    if (!row.note && !row.time && !row.days && !row.place && !row.instructor && !row.grade) continue; // 빈 줄
    if (row.note.startsWith("※")) continue;
    out.push(row);
  }
  return out;
}

export async function readAfterSchoolFile(name: string, data: ArrayBuffer): Promise<AfterRawRow[]> {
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
  const sheets = wb.worksheets;
  const ws =
    sheets.find((s) => s.name.replace(/\s/g, "") === SHEET_AFTER.replace(/\s/g, "")) ??
    sheets.find((s) => !["안내", "고를 수 있는 값"].includes(s.name)) ??
    sheets[0];
  if (!ws) throw new Error("파일에 시트가 없어요.");
  return rowsFromTable(sheetTable(ws));
}

// ───────────── 해석 ─────────────

/** "월·수", "월수금", "화, 목", "월~금", "매일" → [1,3] … */
export function parseDays(v: string): number[] {
  const s = v.replace(/\s/g, "").replace(/요일/g, "");
  if (!s) return [];
  if (s === "매일" || s === "평일") return [1, 2, 3, 4, 5];
  const range = s.match(/^([월화수목금])[~\-–]([월화수목금])$/);
  if (range) {
    const a = DAY_CHARS.indexOf(range[1]) + 1;
    const b = DAY_CHARS.indexOf(range[2]) + 1;
    return a <= b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [];
  }
  // 월~금 글자만 남기고, 다른 글자가 있으면 알 수 없는 값
  const rest = s.replace(/[월화수목금·,./|+]/g, "");
  if (rest) return [];
  return [...new Set([...s].map((c) => DAY_CHARS.indexOf(c) + 1).filter((n) => n > 0))].sort((a, b) => a - b);
}

/**
 * 시간 칸 해석. 칸 이름("방과후 1부", "5~6교시", "6교시~방과후 1부") 또는 시각("15:00~16:20").
 * 숫자만 적은 칸은 뒤에 붙은 말(교시/부)을 따른다: "5~6교시" = 5교시~6교시, "1~2부" = 방과후 1부~2부.
 */
export function parseAfterTime(v: string, chips: TimeChip[]): { startTime: string; endTime: string } | null {
  const s = v.replace(/\s/g, "");
  if (!s) return null;
  const times = s.match(/^(\d{1,2}):(\d{2})[~\-–](\d{1,2}):(\d{2})$/);
  if (times) {
    const a = `${times[1].padStart(2, "0")}:${times[2]}`;
    const b = `${times[3].padStart(2, "0")}:${times[4]}`;
    return isValidTime(a) && isValidTime(b) && a < b ? { startTime: a, endTime: b } : null;
  }
  const tokens = s.split(/[~\-–,·+/]/).filter(Boolean);
  if (tokens.length === 0) return null;
  const kind = (t: string): "a" | "p" | null => (/부$|방과후/.test(t) ? "a" : /교시$/.test(t) ? "p" : null);
  const lastKind = [...tokens].reverse().map(kind).find(Boolean) ?? "p";
  const values: string[] = [];
  for (const t of tokens) {
    const k = kind(t) ?? lastKind;
    const n = t.match(/\d+/)?.[0];
    if (!n && !(k === "a" && /^방과후$/.test(t))) return null;
    if (!/^(방과후)?\d*(교시|부)?$/.test(t)) return null;
    const value = `${k}${n ? Number(n) : 1}`;
    if (!chips.some((c) => c.value === value)) return null;
    values.push(value);
  }
  return chipRange(chips, values);
}

export interface AfterPlanRow {
  line: number;
  note: string;
  grade: string;
  instructor: string;
  roomName: string | null; // 특별실이면 이름
  place: string; // 특별실이 아니면 "교실"
  startTime: string;
  endTime: string;
  timeLabel: string;
  weekdays: number[];
}

export interface AfterPlan {
  rows: AfterPlanRow[];
  problems: string[];
  newRooms: string[];
  skipped: number; // 이미 똑같이 있는 과목·요일 칸
  removing: number; // 지우고 새로 넣을 때 지울 과목 수
}

const norm = (v: string) => v.replace(/\s/g, "");

export function planAfterImport(
  raw: AfterRawRow[],
  existing: { rooms: Room[]; schedules: Schedule[]; chips: TimeChip[] },
  replace: boolean,
): AfterPlan {
  const problems: string[] = [];
  const rows: AfterPlanRow[] = [];
  const roomByNorm = new Map(existing.rooms.map((r) => [norm(r.name), r.name]));
  const newRooms = new Set<string>();
  let skipped = 0;

  const roomNameById = new Map(existing.rooms.map((r) => [r.id, r.name]));
  const old = existing.schedules.filter((s) => !(replace && isAfterSchool(s)));
  // 특별실을 차지하는 칸 (겹침 검사)
  const busy = old.filter(isRoomLesson).map((s) => ({ ...s, roomName: roomNameById.get(s.roomId!) ?? "", from: "old" as const }));
  const taken: { roomName: string; weekday: number; startTime: string; endTime: string; line: number }[] = [];

  for (const r of raw) {
    const where = `${r.line}번째 줄`;
    if (!r.note) {
      problems.push(`${where}: 과목·프로그램 이름이 비어 있어요.`);
      continue;
    }
    const time = parseAfterTime(r.time, existing.chips);
    if (!time) {
      problems.push(
        `${where} (${r.note}): 시간 '${r.time || "(빈칸)"}'을 알 수 없어요. '방과후 1부', '5~6교시'처럼 칸 이름이나 15:00~16:20처럼 적어 주세요.`,
      );
      continue;
    }
    const days = parseDays(r.days);
    if (days.length === 0) {
      problems.push(`${where} (${r.note}): 요일 '${r.days || "(빈칸)"}'을 알 수 없어요. 월·수처럼 적어 주세요.`);
      continue;
    }
    const placeRaw = r.place.slice(0, 30);
    const known = roomByNorm.get(norm(placeRaw));
    const isRoom = Boolean(known) || !isClassroomPlace(placeRaw);
    const roomName = known ?? (isRoom ? placeRaw : null);
    if (roomName && !known) newRooms.add(roomName);

    const note = r.note.slice(0, 40);
    const instructor = r.instructor.slice(0, AFTER_INSTRUCTOR_MAX);
    const grade = r.grade.slice(0, AFTER_GRADE_MAX);
    const target = afterSchoolTarget(instructor, grade);

    const weekdays: number[] = [];
    const clash: string[] = [];
    for (const wd of days) {
      const same = old.find(
        (s) =>
          isAfterSchool(s) &&
          s.weekday === wd &&
          s.note === note &&
          s.target === target &&
          s.startTime === time.startTime &&
          s.endTime === time.endTime &&
          (roomName ? roomNameById.get(s.roomId ?? -1) === roomName : s.roomId === null),
      );
      if (same) {
        skipped++;
        continue;
      }
      if (roomName) {
        const hit =
          busy.find((b) => b.roomName === roomName && b.weekday === wd && overlaps(b.startTime, b.endTime, time.startTime, time.endTime)) ??
          taken.find((t) => t.roomName === roomName && t.weekday === wd && overlaps(t.startTime, t.endTime, time.startTime, time.endTime));
        if (hit) {
          clash.push(DAY_CHARS[wd - 1]);
          continue;
        }
        taken.push({ roomName, weekday: wd, ...time, line: r.line });
      }
      weekdays.push(wd);
    }
    if (clash.length) problems.push(`${where} (${note}): ${clash.join("·")}요일 그 시간에 ${roomName}에 이미 다른 수업이 있어 그 요일은 뺐어요.`);
    if (weekdays.length === 0) continue;
    rows.push({
      line: r.line,
      note,
      grade,
      instructor,
      roomName,
      place: roomName ? "" : "교실",
      ...time,
      timeLabel: chipLabel(existing.chips, time.startTime, time.endTime) || `${time.startTime}~${time.endTime}`,
      weekdays,
    });
  }

  return {
    rows,
    problems,
    newRooms: [...newRooms],
    skipped,
    removing: replace ? afterSubjects(existing.schedules).length : 0,
  };
}

// ───────────── 양식 만들기 ─────────────

export interface AfterSheetRow {
  note: string;
  grade: string;
  instructor: string;
  place: string;
  time: string;
  days: string;
}

export function exampleAfterRows(chips: TimeChip[], rooms: string[]): AfterSheetRow[] {
  const after = chips.filter((c) => c.after);
  const periods = chips.filter((c) => !c.after);
  const first = after[0]?.label ?? "방과후";
  const second = after[1]?.label ?? first;
  const lastTwo = periods.length >= 2 ? `${periods.at(-2)!.label.replace(/교시$/, "")}~${periods.at(-1)!.label}` : "5~6교시";
  const room = (want: string[], i: number) => rooms.find((r) => want.some((w) => r.includes(w))) ?? rooms[i] ?? want[0];
  return [
    { note: "로봇 코딩", grade: "3~6학년", instructor: "코딩 강사", place: room(["컴퓨터"], 0), time: first, days: "월·수" },
    { note: "바이올린", grade: "1~2학년", instructor: "", place: room(["음악"], 1), time: second, days: "화·목" },
    { note: "주산 암산", grade: "", instructor: "김주산", place: "교실", time: first, days: "금" },
    { note: "중등 스포츠클럽", grade: "중등", instructor: "", place: room(["강당", "체육"], 2), time: lastTwo, days: "수" },
  ];
}

export function subjectsToSheetRows(schedules: Schedule[], rooms: Room[], chips: TimeChip[]): AfterSheetRow[] {
  return afterSubjects(schedules).map((g) => ({
    note: g.note,
    grade: g.grade,
    instructor: g.instructor,
    place: g.roomId ? (rooms.find((r) => r.id === g.roomId)?.name ?? "") : g.place || "교실",
    time: chipLabel(chips, g.startTime, g.endTime) || `${g.startTime}~${g.endTime}`,
    days: g.weekdays.map((d) => DAY_CHARS[d - 1]).join("·"),
  }));
}

export async function buildAfterWorkbook(rows: AfterSheetRow[], rooms: string[], chips: TimeChip[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "특별실 현황";

  const ws = wb.addWorksheet(SHEET_AFTER, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: AFTER_HEADERS[0], key: "note", width: 18 },
    { header: AFTER_HEADERS[1], key: "grade", width: 11 },
    { header: AFTER_HEADERS[2], key: "instructor", width: 13 },
    { header: AFTER_HEADERS[3], key: "place", width: 13 },
    { header: AFTER_HEADERS[4], key: "time", width: 16 },
    { header: AFTER_HEADERS[5], key: "days", width: 12 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEA580C" } };
  head.alignment = { horizontal: "center" };
  for (const r of rows) ws.addRow(r);

  // 고를 수 있는 값 시트 (장소·시간 목록에서 고르기)
  const vs = wb.addWorksheet("고를 수 있는 값");
  vs.columns = [
    { header: "장소", key: "place", width: 16 },
    { header: "시간 (칸 이름)", key: "time", width: 18 },
    { header: "실제 시각", key: "clock", width: 14 },
  ];
  vs.getRow(1).font = { bold: true };
  const places = ["교실", ...rooms];
  const times = [
    ...chips.filter((c) => c.after).map((c) => ({ label: c.label, clock: `${c.startTime}~${c.endTime}` })),
    ...chips.filter((c) => !c.after).map((c) => ({ label: c.label, clock: `${c.startTime}~${c.endTime}` })),
  ];
  for (let i = 0; i < Math.max(places.length, times.length); i++) {
    vs.addRow({ place: places[i] ?? "", time: times[i]?.label ?? "", clock: times[i]?.clock ?? "" });
  }
  const last = Math.max(rows.length + 1, 200);
  for (let i = 2; i <= last; i++) {
    if (places.length > 0) {
      ws.getCell(`D${i}`).dataValidation = {
        type: "list",
        allowBlank: true,
        showErrorMessage: false, // 새 특별실 이름도 적을 수 있게
        formulae: [`'고를 수 있는 값'!$A$2:$A$${places.length + 1}`],
      };
    }
    if (times.length > 0) {
      ws.getCell(`E${i}`).dataValidation = {
        type: "list",
        allowBlank: true,
        showErrorMessage: false, // 5~6교시, 15:00~16:20처럼 직접 적어도 된다
        formulae: [`'고를 수 있는 값'!$B$2:$B$${times.length + 1}`],
      };
    }
  }

  const g = wb.addWorksheet("안내");
  g.getColumn(1).width = 95;
  [
    "방과후 과목 양식 쓰는 법",
    "",
    "1. '방과후 과목' 시트에 한 줄에 한 과목씩 적어요. 요일이 여러 개여도 한 줄이에요.",
    "2. 과목·프로그램: 로봇 코딩, 바이올린처럼 (꼭 적어요)",
    "3. 대상: 1~2학년, 3·4학년, 중등처럼 (선택, 9자까지)",
    "4. 강사·담당: 강사 이름이나 담당 (선택, 12자까지)",
    "5. 장소: 특별실 이름 그대로. 교실에서 하면 '교실'. 처음 보는 이름은 특별실로 새로 만들어져요.",
    `6. 시간: 관리 화면의 칸 이름 그대로 — ${times.map((t) => t.label).join(", ") || "방과후, 5교시"}`,
    "   여러 칸이면 '5~6교시', '방과후 1~2부', '6교시~방과후 1부'처럼 처음~끝을 적어요.",
    "   칸에 딱 맞지 않으면 15:00~16:20처럼 시각을 적어도 돼요.",
    "   칸 이름마다 실제 시각은 '고를 수 있는 값' 시트에 있어요.",
    "7. 요일: 월·수, 화목, 월~금처럼 한 칸에 여러 개 적어요.",
    "8. 다 적었으면 사이트 관리 → 방과후 과목 → 양식으로 한꺼번에 넣기에서 이 파일을 올려요.",
    "",
    "특별실을 고른 과목은 매주 그 시간이 자동으로 예약돼요. 그 시간에 이미 다른 수업이 있으면 그 요일만 빼고 알려 드려요.",
    "구글 시트: 파일 → 가져오기로 이 파일을 열고, 다 고치면 파일 → 다운로드 → Microsoft Excel(.xlsx)로 받아 올리면 돼요.",
    "예시 줄은 지우고 쓰세요. 그대로 올리면 예시도 들어가요.",
  ].forEach((t, i) => {
    const c = g.getCell(`A${i + 1}`);
    c.value = t;
    if (i === 0) c.font = { bold: true, size: 14 };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildAfterCsv(rows: AfterSheetRow[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [AFTER_HEADERS.join(",")];
  for (const r of rows) lines.push([r.note, r.grade, r.instructor, r.place, r.time, r.days].map(esc).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
