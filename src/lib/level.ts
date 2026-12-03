import type { Period, Schedule, SchoolClass, Teacher } from "./types";

/**
 * 학교급 (초중등 통합학교)
 * - 반 이름이 '중'으로 시작하면 중학교 반 (예: 중1-1). DB에 따로 칸을 두지 않는다.
 * - 반이 없는 칸(우선 배정·방과후)은 대상에 '중'이 들어가면 중학교 (예: 중등, 중1·2, 방과후 / 중등)
 */
export type Level = "elem" | "mid";
export const LEVEL_LABEL: Record<Level, string> = { elem: "초등", mid: "중등" };
export const LEVEL_COOKIE = "sr-level";

export const isMidName = (name: string) => /^\s*(중|m\d)/i.test(name);

/** 반 이름의 학교급 */
export function classLevel(name: string): Level {
  return isMidName(name) ? "mid" : "elem";
}

/** 반 없는 칸의 대상 글자 (예: "중등", "3·4학년", "방과후 · 강사 / 중1~3") */
export function targetLevel(target: string): Level {
  const grade = target.includes("/") ? target.slice(target.lastIndexOf("/") + 1) : target;
  return /중/.test(grade) ? "mid" : "elem";
}

/** 시간표 한 칸의 학교급 */
export function scheduleLevel(s: Pick<Schedule, "classId" | "target">, classes: SchoolClass[]): Level {
  if (s.classId) return classLevel(classes.find((c) => c.id === s.classId)?.name ?? "");
  return targetLevel(s.target);
}

/** 학교급에 맞는 시정 (중등 시정이 비어 있으면 초등 시정) */
export function periodsFor(level: Level, elem: Period[], middle: Period[]): Period[] {
  return level === "mid" && middle.length > 0 ? middle : elem;
}

/**
 * 교사의 학교급 짐작: 중학교 반 담임이거나, 시간표에서 중학교 반 수업이 더 많으면 중등.
 * 아무 정보도 없으면 null.
 */
export function teacherLevel(teacherId: number, classes: SchoolClass[], schedules: Schedule[]): Level | null {
  const home = classes.find((c) => c.teacherId === teacherId);
  if (home) return classLevel(home.name);
  let mid = 0;
  let elem = 0;
  for (const s of schedules) {
    if (s.teacherId !== teacherId || !s.classId) continue;
    if (scheduleLevel(s, classes) === "mid") mid++;
    else elem++;
  }
  if (mid === 0 && elem === 0) return null;
  return mid > elem ? "mid" : "elem";
}

/** 쿠키 값 → 학교급 */
export function parseLevel(v: string | undefined | null): Level | null {
  return v === "mid" ? "mid" : v === "elem" ? "elem" : null;
}

/** 화면에서 볼 학교급: 초등, 중등, 또는 초중등 함께(all) */
export type ViewLevel = Level | "all";
export const VIEW_LABEL: Record<ViewLevel, string> = { elem: "초등", mid: "중등", all: "초중등" };
export function parseView(v: string | undefined | null): ViewLevel | null {
  return v === "all" ? "all" : parseLevel(v);
}

/** 선생님의 학교급: 교사 정보에 정해 둔 것(school_level), 없으면 담임 반·시간표로 짐작 */
export function levelOfTeacher(t: Teacher | null | undefined, classes: SchoolClass[], schedules: Schedule[]): Level | null {
  if (!t) return null;
  return parseLevel(t.schoolLevel ?? null) ?? teacherLevel(t.id, classes, schedules);
}

/**
 * "4-1", "4 - 1", "중1-1", "중 1-1", "중1-1반" → 반 이름. 학년-반만 반으로 본다.
 * mid가 켜져 있으면(중학교 시간표 파일) "1-1"도 "중1-1"로.
 */
export function normalizeClassName(v: string, mid = false): string | null {
  const m = v.replace(/\s/g, "").match(/^(중)?(\d{1,2})[-–](\d{1,2})(반)?$/);
  if (!m) return null;
  return `${m[1] || mid ? "중" : ""}${Number(m[2])}-${Number(m[3])}`;
}
