import { afterSchoolGrade, afterSchoolInstructor, isAfterSchool } from "./store/types";
import type { Schedule } from "./types";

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
