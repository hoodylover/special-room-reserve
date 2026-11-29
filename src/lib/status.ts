import { fromMinutes, toMinutes } from "./time";
import type { Period, Reservation, ReservationStatus } from "./types";
import { BLOCKING } from "./store/types";

export interface Effective {
  status: ReservationStatus;
  /** 버튼을 누르지 않았는데 시간에 따라 자동으로 보이는 상태인지 */
  auto: boolean;
  /** 지금 이 예약 시간 안인지 */
  live: boolean;
}

/**
 * 화면에 보일 상태.
 * - 배정·예약된 시간이 되면 버튼을 누르지 않아도 '사용 중'으로 보여요.
 * - 시간이 지나면 '사용 완료'로 보여요.
 * - '미사용'(취소)이나 '사용 완료'(일찍 종료)는 누른 그대로예요.
 */
export function effectiveStatus(r: Reservation, today: string, now: string): Effective {
  if (r.status === "unused" || r.status === "done") return { status: r.status, auto: false, live: false };
  if (r.useDate < today) return { status: "done", auto: true, live: false };
  if (r.useDate > today) return { status: r.status, auto: false, live: false };
  if (now >= r.endTime) return { status: "done", auto: true, live: false };
  if (now >= r.startTime) return { status: "in_use", auto: r.status === "reserved", live: true };
  return { status: r.status, auto: false, live: false };
}

export type RoomNow =
  | { kind: "busy"; current: Reservation; confirmed: boolean; next: Reservation | null }
  | { kind: "free"; next: Reservation | null; freeUntil: string | null };

/** 특별실의 지금 상태. list는 그 특별실·오늘 예약 */
export function roomNow(list: Reservation[], now: string): RoomNow {
  const active = list
    .filter((r) => BLOCKING.includes(r.status))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const current = active.find((r) => r.startTime <= now && now < r.endTime);
  const next = active.find((r) => r.startTime > now) ?? null;
  if (current) {
    const after = active.find((r) => r.startTime >= current.endTime) ?? null;
    return { kind: "busy", current, confirmed: current.status === "in_use", next: after };
  }
  return { kind: "free", next, freeUntil: next?.startTime ?? null };
}

/**
 * '지금 바로 사용'에서 고를 수 있는 종료 시각 (사진의 14:30 · 15:00 … 버튼).
 * 교시 끝나는 시각과 30분 단위 시각 중, 다음 예약 전까지 최대 4개.
 */
export function endOptionsForNow(now: string, freeUntil: string | null, periods: Period[]): string[] {
  const start = toMinutes(now);
  const limit = Math.min(freeUntil ? toMinutes(freeUntil) : 24 * 60 - 1, start + 4 * 60, 23 * 60 + 59);
  const set = new Set<number>();
  for (const p of periods) {
    const e = toMinutes(p.endTime);
    if (e >= start + 10 && e <= limit) set.add(e);
  }
  for (let m = Math.ceil((start + 10) / 30) * 30; m <= limit; m += 30) set.add(m);
  const sorted = [...set].sort((a, b) => a - b).slice(0, 4);
  if (sorted.length === 0 && limit > start) sorted.push(limit);
  return sorted.map(fromMinutes);
}
