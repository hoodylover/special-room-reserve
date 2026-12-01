import "server-only";
import { randomUUID } from "crypto";
import { getStore } from "./store";
import { BLOCKING } from "./store/types";
import { isValidDate, isValidTime, nowTimeInSeoul, overlaps, todayInSeoul } from "./time";
import type { Reservation } from "./types";

/**
 * 대기 신청: 이미 찬 시간에 줄을 서 두면, 그 시간이 비었을 때 (취소·미사용·노쇼 해제)
 * 그 선생님 화면에 "비었어요, 바로 예약" 알림이 떠요. 먼저 누른 선생님이 예약돼요.
 * 따로 표 없이 app_settings 'waitlist' 에 JSON으로 저장해요 (SQL 실행 필요 없음).
 */
export interface WaitEntry {
  id: string;
  roomId: number;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  teacherId: number | null;
  label: string; // 신청한 선생님 이름
  createdAt: string;
}

const KEY = "waitlist";
const MAX_ENTRIES = 300;

function clean(v: unknown, today: string): WaitEntry[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (e): e is WaitEntry =>
      e &&
      typeof e.id === "string" &&
      typeof e.roomId === "number" &&
      isValidDate(e.date) &&
      e.date >= today &&
      isValidTime(e.startTime) &&
      isValidTime(e.endTime),
  );
}

export async function listWaits(): Promise<WaitEntry[]> {
  const today = todayInSeoul();
  try {
    const raw = await getStore().getSetting(KEY);
    if (raw) return clean(JSON.parse(raw), today);
  } catch (err) {
    console.error(err);
  }
  return [];
}

async function save(list: WaitEntry[]) {
  await getStore().setSetting(KEY, JSON.stringify(list.slice(-MAX_ENTRIES)));
}

export async function addWait(e: Omit<WaitEntry, "id" | "createdAt">): Promise<{ added: boolean; ahead: number }> {
  const list = await listWaits();
  const same = list.find(
    (w) => w.teacherId === e.teacherId && w.roomId === e.roomId && w.date === e.date && w.startTime === e.startTime && w.endTime === e.endTime,
  );
  const ahead = list.filter(
    (w) => w.roomId === e.roomId && w.date === e.date && overlaps(w.startTime, w.endTime, e.startTime, e.endTime) && w !== same,
  ).length;
  if (same) return { added: false, ahead };
  list.push({ ...e, id: randomUUID(), createdAt: new Date().toISOString() });
  await save(list);
  return { added: true, ahead };
}

export async function removeWait(id: string) {
  const list = await listWaits();
  await save(list.filter((w) => w.id !== id));
}

/** 그 시간에 아직 자리를 막고 있는 예약 (지난 시간이면 이미 끝난 것으로 본다) */
export function blockingFor(w: Pick<WaitEntry, "roomId" | "date" | "startTime" | "endTime">, list: Reservation[]): Reservation[] {
  return list.filter(
    (r) => r.roomId === w.roomId && r.useDate === w.date && BLOCKING.includes(r.status) && overlaps(r.startTime, r.endTime, w.startTime, w.endTime),
  );
}

export interface WaitView extends WaitEntry {
  /** 지금 그 시간이 비었는지 */
  free: boolean;
  /** 같은 시간에 먼저 줄 선 사람 수 */
  ahead: number;
}

/** 한 선생님의 대기 목록과 지금 비었는지. 지난 시간은 뺀다. */
export async function waitsFor(teacherId: number): Promise<WaitView[]> {
  const all = await listWaits();
  const mine = all.filter((w) => w.teacherId === teacherId);
  if (mine.length === 0) return [];
  const today = todayInSeoul();
  const now = nowTimeInSeoul();
  const dates = [...new Set(mine.map((w) => w.date))].sort();
  const res = await getStore().listReservationsBetween(dates[0], dates.at(-1)!);
  const views: WaitView[] = [];
  for (const w of mine) {
    if (w.date === today && w.endTime <= now) continue;
    const blocking = blockingFor(w, res);
    // 이미 내 예약으로 잡혀 있으면 (다른 화면에서 직접 예약함) 대기는 끝난 것
    if (blocking.length > 0 && blocking.every((r) => r.teacherId === teacherId)) continue;
    views.push({
      ...w,
      free: blocking.length === 0,
      ahead: all.filter(
        (o) => o.roomId === w.roomId && o.date === w.date && o.createdAt < w.createdAt && overlaps(o.startTime, o.endTime, w.startTime, w.endTime),
      ).length,
    });
  }
  return views.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
}
