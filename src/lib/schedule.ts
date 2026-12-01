import "server-only";
import { blockedOn, getCalendar } from "./calendar";
import { releaseNoResponse } from "./checkin";
import { getStore } from "./store";
import { afterSchoolInstructor, isAfterSchool, isRoomLesson } from "./store/types";
import { todayInSeoul, weekdayOf } from "./time";
import { ConflictError, DuplicateError } from "./types";

const done = new Map<string, number>();
const TTL_MS = 60_000;

export function forgetScheduled() {
  done.clear();
}

/**
 * 반별 고정 시간표를 그 날짜의 예약으로 만든다 (매주 반복).
 * 날짜를 처음 볼 때 만들고, 이미 있거나 시간이 겹치는 예약이 있으면 건너뛴다.
 * 오늘 이전 날짜는 만들지 않는다.
 */
export async function ensureScheduled(date: string): Promise<void> {
  const today = todayInSeoul();
  if (date < today) return;
  // 시간표 → 예약 만들기와 휴대폰 무응답 확인은 서로 기다릴 필요가 없어 동시에 한다
  await Promise.all([
    createScheduled(date),
    // 휴대폰 확인 방식 특별실: 두 번 물어도 대답이 없으면 미사용으로 (20초에 한 번만 확인)
    date === today ? releaseNoResponse().catch((err) => console.error(err)) : null,
  ]);
}

async function createScheduled(date: string): Promise<void> {
  const last = done.get(date);
  if (last && Date.now() - last < TTL_MS) return;

  const store = getStore();
  const wd = weekdayOf(date);
  // 필요한 것을 한 번에 같이 불러온다 (데이터베이스 왕복 1번)
  const [calendar, allSchedules, existing, classes, teachers] = await Promise.all([
    getCalendar(),
    store.listSchedules(),
    store.listReservations(date),
    store.listClasses(),
    store.listTeachers(),
  ]);
  // 학사일정에서 '예약 막기'인 날 (시험·행사·휴업일)은 시간표 수업을 예약으로 만들지 않는다
  if (blockedOn(calendar, date)) {
    done.set(date, Date.now());
    return;
  }
  // 반 + 특별실 수업, 특별실 방과후만 예약으로 만든다 (교실 수업, 우선 배정 안내는 예약 없음)
  const have = new Set(existing.map((r) => r.scheduleId).filter(Boolean));
  const todo = allSchedules.filter((s) => s.weekday === wd && isRoomLesson(s) && !have.has(s.id));
  // 아직 없는 것만 동시에 만든다. 겹치면 DB가 막아 주므로(23P01) 순서대로 기다릴 필요가 없다.
  await Promise.all(
    todo.map(async (s) => {
      const cls = classes.find((c) => c.id === s.classId);
      const teacherId = s.teacherId ?? cls?.teacherId ?? null;
      const teacher = teachers.find((t) => t.id === teacherId);
      const after = isAfterSchool(s);
      try {
        await store.createReservation({
          roomId: s.roomId!,
          useDate: date,
          startTime: s.startTime,
          endTime: s.endTime,
          purpose: after ? [s.note, afterSchoolInstructor(s.target)].filter(Boolean).join(" · ") || "방과후 수업" : s.note || "정규 시간표",
          roleLabel: after
            ? `방과후 ${s.note}`.trim().slice(0, 40)
            : [cls?.name, teacher?.name].filter(Boolean).join(" ") || "시간표",
          teacherId,
          classId: s.classId,
          scheduleId: s.id,
          source: "timetable",
        });
      } catch (err) {
        if (!(err instanceof ConflictError || err instanceof DuplicateError)) throw err;
      }
    }),
  );
  done.set(date, Date.now());
}
