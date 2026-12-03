import "server-only";
import { cookies } from "next/headers";
import { LEVEL_COOKIE, levelOfTeacher, parseLevel, type Level } from "./level";
import { getStore } from "./store";
import { isValidTime } from "./time";
import type { Period, Room } from "./types";

/**
 * 우리 학교 설정 (초중등 통합학교)
 * - mode: 초등 모드(초등 시정만) / 초중등 모드(초등·중등 시정을 나란히)
 * - middle: 중등 시정 (초등 시정은 periods 테이블 그대로)
 * - shared: 같이 쓰는 공간 (시청각실, 민원 면담실 등). 정한 적 없으면 이름으로 찾는다.
 * - after: 방과후 시간 (1부, 2부 …). 정한 적 없으면 마지막 교시 10분 뒤부터 16:00까지 한 칸.
 */
/**
 * - elem: 초등만. 시정 = periods 테이블(초등 시정)
 * - mid: 중등만. 시정 = periods 테이블에 중등 시정을 넣어 쓴다 (반 이름에 '중'이 없어도 모두 중등 시정)
 * - both: 초중등. periods 테이블 = 초등 시정, middle = 중등 시정 (중1-1처럼 '중' 반은 중등 시정)
 * 어느 모드든 middle에는 중등 시정, elemSaved에는 중등 모드일 때 잠시 빼 둔 초등 시정이 남는다.
 */
export type SchoolMode = "elem" | "mid" | "both";
export const SCHOOL_MODES: SchoolMode[] = ["elem", "mid", "both"];
export const SCHOOL_MODE_LABEL: Record<SchoolMode, string> = { elem: "초등 모드", mid: "중등 모드", both: "초중등 모드" };
export const parseMode = (v: unknown): SchoolMode => (v === "both" || v === "mid" ? v : "elem");

export interface SchoolSettings {
  mode: SchoolMode;
  middle: Period[];
  shared: number[] | null; // null = 아직 안 정함 → 기본 이름으로
  after: Period[] | null; // null = 아직 안 정함 → 기본 방과후 시간
  elemSaved: Period[] | null; // 중등 모드일 때 보관해 둔 초등 시정 (다시 초등·초중등으로 바꿀 때 씀)
}

const KEY = "school";

export const DEFAULT_SHARED_NAMES = ["시청각실", "민원 면담실"];

/** 중등 45분 수업 + 10분 쉬는 시간 기본값 (관리에서 고쳐 쓰기) */
export const DEFAULT_MIDDLE_PERIODS: Period[] = [
  { no: 1, label: "1교시", startTime: "09:00", endTime: "09:45" },
  { no: 2, label: "2교시", startTime: "09:55", endTime: "10:40" },
  { no: 3, label: "3교시", startTime: "10:50", endTime: "11:35" },
  { no: 4, label: "4교시", startTime: "11:45", endTime: "12:30" },
  { no: 5, label: "5교시", startTime: "13:20", endTime: "14:05" },
  { no: 6, label: "6교시", startTime: "14:15", endTime: "15:00" },
  { no: 7, label: "7교시", startTime: "15:10", endTime: "15:55" },
];

function cleanPeriods(v: unknown): Period[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (p): p is Period =>
        p && typeof p.no === "number" && isValidTime(p.startTime) && isValidTime(p.endTime) && p.startTime < p.endTime,
    )
    .map((p) => ({ no: p.no, label: `${p.no}교시`, startTime: p.startTime, endTime: p.endTime }))
    .sort((a, b) => a.no - b.no);
}

export async function getSchoolSettings(): Promise<SchoolSettings> {
  try {
    const raw = await getStore().getSetting(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<SchoolSettings>;
      return {
        mode: parseMode(v.mode),
        middle: v.middle ? cleanPeriods(v.middle) : DEFAULT_MIDDLE_PERIODS,
        shared: Array.isArray(v.shared) ? v.shared.filter((n) => typeof n === "number") : null,
        after: Array.isArray(v.after) ? cleanPeriods(v.after) : null,
        elemSaved: Array.isArray(v.elemSaved) ? cleanPeriods(v.elemSaved) : null,
      };
    }
  } catch (err) {
    console.error(err);
  }
  return { mode: "elem", middle: DEFAULT_MIDDLE_PERIODS, shared: null, after: null, elemSaved: null };
}

export async function saveSchoolSettings(patch: Partial<SchoolSettings>) {
  const cur = await getSchoolSettings();
  const next = { ...cur, ...patch };
  await getStore().setSetting(KEY, JSON.stringify({ mode: next.mode, middle: next.middle, shared: next.shared, after: next.after, elemSaved: next.elemSaved }));
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/**
 * 중학교 반에 쓸 중등 시정. 초중등 모드일 때만 쓰고, 초등 모드면 빈 목록(= 모두 초등 시정).
 * 중1-1처럼 '중'으로 시작하는 반의 '3교시'는 이 시정으로 바뀐다. (lib/level.ts periodsFor)
 */
export function activeMiddle(s: SchoolSettings): Period[] {
  return s.mode === "both" ? s.middle : [];
}

/** 방과후 시간 이름: 한 칸이면 "방과후", 여러 칸이면 "방과후 1부", "방과후 2부" … */
export function afterSlotLabel(no: number, count: number): string {
  return count > 1 ? `방과후 ${no}부` : "방과후";
}

/** 방과후 시간 기본값: 마지막 교시 10분 뒤부터 16:00까지 (이미 늦으면 80분) */
export function defaultAfterSlots(periods: Period[]): Period[] {
  const start = toMin(periods.at(-1)?.endTime ?? "14:30") + 10;
  const end = start + 30 <= 16 * 60 ? 16 * 60 : Math.min(start + 80, 23 * 60);
  return [{ no: 1, label: "방과후", startTime: hhmm(start), endTime: hhmm(end) }];
}

/** 이 학교의 방과후 시간 (관리에서 정한 것, 없으면 기본값). 이름은 1부·2부로 붙인다. */
export function afterSchoolSlots(s: SchoolSettings, periods: Period[]): Period[] {
  const list = s.after && s.after.length > 0 ? s.after : defaultAfterSlots(periods);
  return list.map((p, i) => ({ ...p, no: i + 1, label: afterSlotLabel(i + 1, list.length) }));
}

/** 같이 쓰는 공간 목록 (특별실 순서대로) */
export function sharedRooms(s: SchoolSettings, rooms: Room[]): Room[] {
  if (s.shared) return rooms.filter((r) => s.shared!.includes(r.id));
  const norm = (n: string) => n.replace(/\s/g, "");
  const names = DEFAULT_SHARED_NAMES.map(norm);
  return rooms.filter((r) => names.includes(norm(r.name)));
}

export type PeriodState = { period: Period | null; state: "in" | "break" | "before" | "after"; left: number };

/** 지금 시각이 어느 교시인지. 쉬는 시간이면 다음 교시, 끝났으면 null. left = 남은 분(수업 중) 또는 시작까지 분 */
export function pickPeriod(periods: Period[], now: string): PeriodState {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  if (periods.length === 0) return { period: null, state: "after", left: 0 };
  const inside = periods.find((p) => p.startTime <= now && now < p.endTime);
  if (inside) return { period: inside, state: "in", left: mins(inside.endTime) - mins(now) };
  const next = periods.find((p) => now < p.startTime);
  if (!next) return { period: null, state: "after", left: 0 };
  return { period: next, state: next.no === periods[0].no ? "before" : "break", left: mins(next.startTime) - mins(now) };
}

/** 폼에서 start1..end10 읽기 */
export function periodsFromForm(form: FormData, prefix = "", max = 10): { periods: Period[]; bad: number[] } {
  const periods: Period[] = [];
  const bad: number[] = [];
  for (let no = 1; no <= max; no++) {
    const s = String(form.get(`${prefix}start${no}`) ?? "");
    const e = String(form.get(`${prefix}end${no}`) ?? "");
    if (!s && !e) continue;
    if (!isValidTime(s) || !isValidTime(e) || s >= e) {
      bad.push(no);
      continue;
    }
    periods.push({ no, label: `${no}교시`, startTime: s, endTime: e });
  }
  return { periods, bad };
}

/** 예약 폼의 '교시로 고르기' 칸: 초등 시정, (초중등 모드면) 중등 시정, 먼저 보여 줄 학교급 */
export interface PeriodPick {
  elem: Period[];
  mid: Period[];
  level: Level;
}

/** 먼저 보여 줄 학교급: 그 선생님의 학교급(교사 정보, 없으면 담임 반·시간표로 짐작), 모르면 이 기기에서 마지막에 고른 학교급 */
export async function periodPickFor(teacherId: number | null): Promise<PeriodPick> {
  const store = getStore();
  const [elem, school, jar] = await Promise.all([store.listPeriods(), getSchoolSettings(), cookies()]);
  const mid = activeMiddle(school);
  if (mid.length === 0) return { elem, mid: [], level: "elem" };
  let level: Level | null = null;
  if (teacherId) {
    const [classes, schedules, teachers] = await Promise.all([store.listClasses(), store.listSchedules(), store.listTeachers()]);
    level = levelOfTeacher(teachers.find((t) => t.id === teacherId), classes, schedules);
  }
  return { elem, mid, level: level ?? parseLevel(jar.get(LEVEL_COOKIE)?.value) ?? "elem" };
}
