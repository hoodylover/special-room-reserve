import "server-only";
import { getStore } from "./store";
import { isValidTime } from "./time";
import type { Period, Room } from "./types";

/**
 * 우리 학교 설정 (초중등 통합학교)
 * - mode: 초등 모드(초등 시정만) / 초중등 모드(초등·중등 시정을 나란히)
 * - middle: 중등 시정 (초등 시정은 periods 테이블 그대로)
 * - shared: 같이 쓰는 공간 (시청각실, 민원 면담실 등). 정한 적 없으면 이름으로 찾는다.
 */
export type SchoolMode = "elem" | "both";
export const SCHOOL_MODE_LABEL: Record<SchoolMode, string> = { elem: "초등 모드", both: "초중등 모드" };

export interface SchoolSettings {
  mode: SchoolMode;
  middle: Period[];
  shared: number[] | null; // null = 아직 안 정함 → 기본 이름으로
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
        mode: v.mode === "both" ? "both" : "elem",
        middle: v.middle ? cleanPeriods(v.middle) : DEFAULT_MIDDLE_PERIODS,
        shared: Array.isArray(v.shared) ? v.shared.filter((n) => typeof n === "number") : null,
      };
    }
  } catch (err) {
    console.error(err);
  }
  return { mode: "elem", middle: DEFAULT_MIDDLE_PERIODS, shared: null };
}

export async function saveSchoolSettings(patch: Partial<SchoolSettings>) {
  const cur = await getSchoolSettings();
  const next = { ...cur, ...patch };
  await getStore().setSetting(KEY, JSON.stringify({ mode: next.mode, middle: next.middle, shared: next.shared }));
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
export function periodsFromForm(form: FormData, prefix = ""): { periods: Period[]; bad: number[] } {
  const periods: Period[] = [];
  const bad: number[] = [];
  for (let no = 1; no <= 10; no++) {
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
