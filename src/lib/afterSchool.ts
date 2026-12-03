import { afterSchoolGrade, afterSchoolInstructor, isAfterSchool } from "./store/types";
import type { Period, Schedule } from "./types";

/** 방과후 과목 하나 (같은 이름·대상·장소·시간을 여러 요일에 넣은 것을 한 줄로) */
export interface AfterSubject {
  key: string;
  note: string;
  instructor: string;
  grade: string;
  roomId: number | null;
  place: string;
  startTime: string;
  endTime: string;
  ids: number[];
  weekdays: number[];
}

export function afterSubjects(schedules: Schedule[]): AfterSubject[] {
  const map = new Map<string, AfterSubject>();
  for (const s of schedules) {
    if (!isAfterSchool(s)) continue;
    const key = [s.note, s.target, s.roomId ?? "", s.roomId ? "" : s.place, s.startTime, s.endTime].join("|");
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        note: s.note,
        instructor: afterSchoolInstructor(s.target),
        grade: afterSchoolGrade(s.target),
        roomId: s.roomId,
        place: s.place,
        startTime: s.startTime,
        endTime: s.endTime,
        ids: [],
        weekdays: [],
      };
      map.set(key, g);
    }
    g.ids.push(s.id);
    g.weekdays.push(s.weekday);
  }
  const list = [...map.values()];
  for (const g of list) g.weekdays.sort((a, b) => a - b);
  return list.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.weekdays[0] - b.weekdays[0] || a.note.localeCompare(b.note, "ko"));
}

/** 방과후 시간 고르기 칸: 정규 교시(1~N교시) + 방과후 1부·2부 */
export interface TimeChip {
  value: string; // "p5" = 5교시, "a1" = 방과후 1부
  label: string;
  startTime: string;
  endTime: string;
  after: boolean;
}

export function timeChips(periods: Period[], slots: Period[]): TimeChip[] {
  return [
    ...periods.map((p) => ({ value: `p${p.no}`, label: p.label || `${p.no}교시`, startTime: p.startTime, endTime: p.endTime, after: false })),
    ...slots.map((p) => ({ value: `a${p.no}`, label: p.label, startTime: p.startTime, endTime: p.endTime, after: true })),
  ];
}

/** 고른 칸들의 처음 시작 ~ 마지막 끝 (5·6교시를 고르면 5교시 시작 ~ 6교시 끝). 하나도 없으면 null */
export function chipRange(chips: TimeChip[], values: string[]): { startTime: string; endTime: string } | null {
  const sel = chips.filter((c) => values.includes(c.value));
  if (sel.length === 0) return null;
  return {
    startTime: sel.reduce((m, c) => (c.startTime < m ? c.startTime : m), sel[0].startTime),
    endTime: sel.reduce((m, c) => (c.endTime > m ? c.endTime : m), sel[0].endTime),
  };
}

/** 이 시간에 딱 맞는 칸들 (처음과 끝이 칸 경계와 같을 때만). 안 맞으면 빈 집합 */
export function chipsFor(chips: TimeChip[], startTime: string, endTime: string): Set<string> {
  // 정규 교시와 방과후 칸이 겹칠 수 있으니 한쪽씩 따로 맞춰 본다
  for (const group of [chips.filter((c) => !c.after), chips.filter((c) => c.after), chips]) {
    const inside = group.filter((c) => c.startTime >= startTime && c.endTime <= endTime);
    const r = chipRange(inside, inside.map((c) => c.value));
    if (r && r.startTime === startTime && r.endTime === endTime) return new Set(inside.map((c) => c.value));
  }
  return new Set();
}

/** 정규 교시 시간과 겹치는 방과후인지 (예: 5~6교시에 하는 방과후) */
export function duringSchool(s: Pick<Schedule, "startTime" | "endTime">, periods: Period[]): boolean {
  return periods.some((p) => s.startTime < p.endTime && p.startTime < s.endTime);
}

/** 칸 이름으로 짧게: "5~6교시", "방과후 1부", 안 맞으면 "" */
export function chipLabel(chips: TimeChip[], startTime: string, endTime: string): string {
  const set = chipsFor(chips, startTime, endTime);
  const sel = chips.filter((c) => set.has(c.value));
  if (sel.length === 0) return "";
  if (sel.length === 1) return sel[0].label;
  const first = sel[0].label;
  const last = sel.at(-1)!.label;
  const tail = /교시$/.test(first) && /교시$/.test(last) ? `${first.replace(/교시$/, "")}~${last}` : `${first}~${last}`;
  return tail;
}
