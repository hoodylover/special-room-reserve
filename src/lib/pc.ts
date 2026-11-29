import "server-only";
import { ensureScheduled } from "./schedule";
import { getStore } from "./store";
import { nowTimeInSeoul, todayInSeoul } from "./time";
import { NotFoundError, StateError, type Reservation, type Room, type StatusAction } from "./types";

/**
 * 특별실 PC(팝업 프로그램·브라우저 확인 화면)가 쓰는 로직.
 *
 * - confirm   : "네, 사용해요" 응답        → 예약됨이면 사용 중
 * - power_on  : 특별실 PC가 켜짐            → 예약됨이면 사용 중
 * - unused    : "아니요" 또는 2번 무응답    → 예약됨이면 미사용 (그 시간이 비어 다른 선생님이 예약 가능)
 * - power_off : 특별실 PC가 꺼짐            → 오늘 사용 중인 예약을 사용 완료
 *
 * 스키마는 바꾸지 않고 기존 상태 전이(store.changeStatus)만 쓴다.
 */
export const PC_EVENTS = ["confirm", "power_on", "unused", "power_off"] as const;
export type PcEvent = (typeof PC_EVENTS)[number];

export interface PcStatus {
  now: string; // HH:MM (한국 시간)
  date: string; // YYYY-MM-DD
  room: Pick<Room, "id" | "name">;
  /** 지금 시간에 걸쳐 있는 예약 (예약됨·사용 중·사용 완료·미사용 중 하나) */
  current: Reservation | null;
  /** 오늘 남은 다음 예약 */
  next: Reservation | null;
  /** 지금 "실제 사용하십니까?"를 물어야 하면 true (현재 예약이 아직 '예약됨') */
  ask: boolean;
}

export interface PcEventResult {
  changed: boolean;
  message: string;
  reservation: Reservation | null;
}

/** 환경변수 PC_AGENT_KEY가 있으면 같은 값을 보낸 요청만 받는다. 없으면 누구나(로그인 없는 MVP와 같은 수준). */
export function isAuthorized(provided: string | null | undefined): boolean {
  const key = process.env.PC_AGENT_KEY;
  if (!key) return true;
  return provided === key;
}

async function loadRoom(roomId: number) {
  const store = getStore();
  const rooms = await store.listRooms();
  const room = rooms.find((r) => r.id === roomId);
  if (!room) throw new NotFoundError("특별실을 찾을 수 없어요. 특별실 번호를 확인해 주세요.");
  const date = todayInSeoul();
  // 반별 시간표로 생기는 오늘 예약도 팝업 대상이 되도록 먼저 만든다
  await ensureScheduled(date);
  const list = (await store.listReservations(date))
    .filter((r) => r.roomId === roomId)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  return { room, date, list };
}

export async function getPcStatus(roomId: number, nowDate: Date = new Date()): Promise<PcStatus> {
  const { room, date, list } = await loadRoom(roomId);
  const now = nowTimeInSeoul(nowDate);
  // 같은 시간에 여러 기록이 있으면(미사용 뒤 새 예약 등) 살아 있는 예약을 먼저 본다.
  const covering = list.filter((r) => r.startTime <= now && now < r.endTime);
  const current =
    covering.find((r) => r.status === "in_use") ??
    covering.find((r) => r.status === "reserved") ??
    covering[covering.length - 1] ??
    null;
  const next = list.find((r) => r.startTime > now && (r.status === "reserved" || r.status === "in_use")) ?? null;
  return {
    now,
    date,
    room: { id: room.id, name: room.name },
    current,
    next,
    ask: current?.status === "reserved",
  };
}

async function apply(id: number, action: StatusAction): Promise<Reservation | null> {
  try {
    return await getStore().changeStatus(id, action);
  } catch (err) {
    // 다른 선생님이 먼저 바꿨으면 조용히 넘어간다.
    if (err instanceof StateError) return null;
    throw err;
  }
}

export async function handlePcEvent(
  roomId: number,
  event: PcEvent,
  reservationId?: number,
): Promise<PcEventResult> {
  const status = await getPcStatus(roomId);
  const { room } = status;

  if (event === "power_off") {
    const { list } = await loadRoom(roomId);
    const inUse = list.filter((r) => r.status === "in_use");
    let last: Reservation | null = null;
    for (const r of inUse) last = (await apply(r.id, "end")) ?? last;
    return last
      ? { changed: true, message: `${room.name} 사용을 끝냈어요.`, reservation: last }
      : { changed: false, message: "사용 중인 예약이 없어요.", reservation: null };
  }

  const current = status.current;
  if (!current || current.status !== "reserved") {
    return { changed: false, message: "지금 확인할 예약이 없어요.", reservation: current };
  }
  // 팝업을 띄운 예약과 지금 예약이 다르면(그 사이 시간이 지남) 바꾸지 않는다.
  if (reservationId !== undefined && reservationId !== current.id) {
    return { changed: false, message: "예약 시간이 바뀌었어요. 다시 확인해 주세요.", reservation: current };
  }

  if (event === "unused") {
    const r = await apply(current.id, "unused");
    return r
      ? { changed: true, message: `${room.name} ${current.startTime} 예약을 미사용으로 바꿨어요. 다른 선생님이 예약할 수 있어요.`, reservation: r }
      : { changed: false, message: "다른 곳에서 먼저 상태를 바꿨어요.", reservation: current };
  }

  // confirm, power_on
  const r = await apply(current.id, "start");
  return r
    ? { changed: true, message: `${room.name} 사용을 시작했어요.`, reservation: r }
    : { changed: false, message: "다른 곳에서 먼저 상태를 바꿨어요.", reservation: current };
}
