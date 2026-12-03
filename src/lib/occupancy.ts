import "server-only";
import { blockedOn, getCalendar } from "./calendar";
import { getStore } from "./store";
import { afterSchoolWho, BLOCKING, isAfterSchool, isRoomLesson } from "./store/types";
import { overlaps, todayInSeoul, weekdayOf } from "./time";
import { ConflictError } from "./types";

/** 찬 시간 한 칸: 예약 화면에서 "이미 누가 쓰는지" 보여 주는 용도 */
export interface BusySlot {
  roomId: number;
  date: string;
  startTime: string;
  endTime: string;
  /** 누가 (반·교사, 방과후 과목) */
  who: string;
  /** 무엇으로 (사용 목적) */
  what: string;
  /** lesson = 정규 시간표, after = 방과후, reserve = 선생님 예약 */
  kind: "lesson" | "after" | "reserve";
  /** 내 예약인지 */
  mine: boolean;
}

/**
 * 고른 날짜들의 찬 시간 (특별실을 고르면 그 특별실만).
 * - 예약됨·사용 중인 예약
 * - 아직 예약으로 만들어지지 않은 날의 시간표·방과후 고정 수업 (오늘 이후, 학사일정으로 막힌 날 제외)
 */
export async function busySlots(
  dates: string[],
  opts: { roomId?: number; ignoreId?: number; teacherId?: number | null } = {},
): Promise<BusySlot[]> {
  if (dates.length === 0) return [];
  const sorted = [...new Set(dates)].sort();
  const want = new Set(sorted);
  const store = getStore();
  const [reservations, schedules, classes, teachers, calendar] = await Promise.all([
    sorted.length === 1 ? store.listReservations(sorted[0]) : store.listReservationsBetween(sorted[0], sorted.at(-1)!),
    store.listSchedules(),
    store.listClasses(),
    store.listTeachers(),
    getCalendar(),
  ]);
  const inRoom = (id: number) => opts.roomId === undefined || id === opts.roomId;
  const out: BusySlot[] = [];

  // 이미 만들어진 시간표 예약 (상태와 상관없이): 이 칸은 아래에서 다시 만들지 않는다
  const made = new Set(reservations.filter((r) => r.scheduleId).map((r) => `${r.scheduleId}@${r.useDate}`));

  for (const r of reservations) {
    if (!want.has(r.useDate) || !inRoom(r.roomId) || r.id === opts.ignoreId || !BLOCKING.includes(r.status)) continue;
    const after = r.source === "timetable" && r.roleLabel.startsWith("방과후");
    out.push({
      roomId: r.roomId,
      date: r.useDate,
      startTime: r.startTime,
      endTime: r.endTime,
      who: r.roleLabel,
      what: r.purpose,
      kind: r.source === "timetable" ? (after ? "after" : "lesson") : "reserve",
      mine: Boolean(opts.teacherId) && r.teacherId === opts.teacherId,
    });
  }

  const today = todayInSeoul();
  const lessons = schedules.filter((s) => isRoomLesson(s) && inRoom(s.roomId!));
  for (const date of sorted) {
    if (date < today || blockedOn(calendar, date)) continue;
    const wd = weekdayOf(date);
    for (const s of lessons) {
      if (s.weekday !== wd || made.has(`${s.id}@${date}`)) continue;
      const after = isAfterSchool(s);
      const cls = classes.find((c) => c.id === s.classId);
      const teacherId = s.teacherId ?? cls?.teacherId ?? null;
      const teacher = teachers.find((t) => t.id === teacherId);
      out.push({
        roomId: s.roomId!,
        date,
        startTime: s.startTime,
        endTime: s.endTime,
        who: after ? `방과후 ${s.note}`.trim() : [cls?.name, teacher?.name].filter(Boolean).join(" ") || "시간표",
        what: after ? afterSchoolWho(s.target) || "방과후 수업" : s.note || "정규 시간표",
        kind: after ? "after" : "lesson",
        mine: Boolean(opts.teacherId) && teacherId === opts.teacherId,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

/**
 * 아직 예약으로 만들어지지 않은 고정 수업(시간표·방과후)과 겹치는지.
 * 실제 예약과의 겹침은 저장할 때 DB가 막으니, 여기서는 고정 수업만 본다.
 * 겹치는 날짜 → 겹친 칸
 */
export async function lessonClashes(
  roomId: number,
  dates: string[],
  startTime: string,
  endTime: string,
  ignoreId?: number,
): Promise<Map<string, BusySlot>> {
  const slots = await busySlots(dates, { roomId, ignoreId });
  const out = new Map<string, BusySlot>();
  for (const s of slots) {
    if (s.kind === "reserve" || out.has(s.date)) continue;
    if (overlaps(s.startTime, s.endTime, startTime, endTime)) out.set(s.date, s);
  }
  return out;
}

export function clashMessage(s: BusySlot): string {
  const label = s.kind === "after" ? "방과후 수업" : "고정 시간표 수업";
  return `같은 특별실에 ${s.startTime}~${s.endTime} ${label}(${s.who})이 있어 시간이 겹쳐요.`;
}

export function throwIfClash(clash: BusySlot | undefined) {
  if (clash) throw new ConflictError(clashMessage(clash));
}
