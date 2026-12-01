import "server-only";
import { getStore } from "./store";
import { shiftDate, weekdayOf } from "./time";
import type { Reservation } from "./types";

/** 반복 예약은 최대 30주 (한 학기 남짓) */
export const MAX_WEEKS = 30;

/**
 * 같은 반복 예약 묶음 중 이 예약 뒤의 것들:
 * 같은 선생님·특별실·요일·시간·목적으로 직접 한 예약 중 아직 '예약됨'인 것.
 */
export async function sameSeries(r: Reservation): Promise<Reservation[]> {
  if (r.source !== "manual" || r.teacherId === null) return [];
  const list = await getStore().listReservationsBetween(shiftDate(r.useDate, 1), shiftDate(r.useDate, 7 * MAX_WEEKS));
  return list.filter(
    (x) =>
      x.id !== r.id &&
      x.source === "manual" &&
      x.teacherId === r.teacherId &&
      x.roomId === r.roomId &&
      x.startTime === r.startTime &&
      x.endTime === r.endTime &&
      x.purpose === r.purpose &&
      x.status === "reserved" &&
      weekdayOf(x.useDate) === weekdayOf(r.useDate),
  );
}
