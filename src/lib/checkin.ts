import "server-only";
import { getStore } from "./store";
import { fromMinutes, nowTimeInSeoul, todayInSeoul, toMinutes } from "./time";
import type { Reservation } from "./types";

/**
 * 특별실별 "실제 사용하십니까?" 확인 방식.
 * - pc    : 특별실 컴퓨터 팝업이 묻는다 (PC 프로그램·브라우저 확인 화면). 서버는 따로 풀지 않는다.
 * - phone : 예약한 선생님 휴대폰(웹앱 알림)과 문 앞 QR로 묻는다.
 *           시작 때 한 번, 대기 시간 뒤 한 번 더 묻고, 그래도 대답이 없으면 서버가 미사용으로 바꾼다.
 * - off   : 묻지 않는다 (예전처럼 시간이 되면 자동으로 사용 중으로 보임).
 */
export type CheckMode = "pc" | "phone" | "off";
export const CHECK_MODES: CheckMode[] = ["pc", "phone", "off"];
export const CHECK_MODE_LABEL: Record<CheckMode, string> = {
  pc: "특별실 컴퓨터",
  phone: "휴대폰",
  off: "묻지 않음",
};

export interface CheckinSettings {
  waitMinutes: number; // 한 번 물은 뒤 다시 묻기까지 (기본 5분)
  rooms: Record<string, CheckMode>; // 특별실 번호 → 방식 (없으면 off)
}

const KEY = "checkin";
export const DEFAULT_WAIT = 5;

export async function getCheckinSettings(): Promise<CheckinSettings> {
  try {
    const raw = await getStore().getSetting(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<CheckinSettings>;
      return {
        waitMinutes: clampWait(Number(v.waitMinutes)),
        rooms: v.rooms && typeof v.rooms === "object" ? v.rooms : {},
      };
    }
  } catch (err) {
    console.error(err);
  }
  return { waitMinutes: DEFAULT_WAIT, rooms: {} };
}

export async function saveCheckinSettings(s: CheckinSettings) {
  await getStore().setSetting(KEY, JSON.stringify({ waitMinutes: clampWait(s.waitMinutes), rooms: s.rooms }));
  lastRelease = 0;
}

export function clampWait(n: number): number {
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.round(n), 30) : DEFAULT_WAIT;
}

export function modeOf(s: CheckinSettings, roomId: number): CheckMode {
  const m = s.rooms[String(roomId)];
  return CHECK_MODES.includes(m) ? m : "off";
}

/** 묻기 시작하는 시각: 예약 시작, 또는 시작 뒤에 만든 예약이면 만든 시각 (HH:MM) */
function askStart(r: Reservation, today: string): string {
  const created = new Date(r.createdAt);
  if (!Number.isNaN(created.getTime()) && todayInSeoul(created) === today) {
    const c = nowTimeInSeoul(created);
    if (c > r.startTime) return c;
  }
  return r.startTime;
}

export interface CheckPlan {
  /** 첫 번째로 묻는 시각 */
  ask1: string;
  /** 두 번째로 묻는 시각 */
  ask2: string;
  /** 이때까지 대답이 없으면 미사용 */
  releaseAt: string;
}

export function checkPlan(r: Reservation, today: string, waitMinutes: number): CheckPlan {
  const a1 = toMinutes(askStart(r, today));
  return {
    ask1: fromMinutes(a1),
    ask2: fromMinutes(Math.min(a1 + waitMinutes, 24 * 60 - 1)),
    releaseAt: fromMinutes(Math.min(a1 + 2 * waitMinutes, 24 * 60 - 1)),
  };
}

let lastRelease = 0;
const RELEASE_EVERY_MS = 20_000;

/**
 * 휴대폰 방식 특별실에서, 두 번 물었는데도 대답이 없는 오늘 예약을 미사용으로 바꾼다.
 * 따로 예약 작업(cron) 없이 누군가 화면을 열거나 새로 고칠 때마다 확인한다 (20초에 한 번).
 * 바꾼 예약 수를 돌려준다.
 */
export async function releaseNoResponse(force = false, nowDate: Date = new Date()): Promise<number> {
  if (!force && Date.now() - lastRelease < RELEASE_EVERY_MS) return 0;
  lastRelease = Date.now();
  const settings = await getCheckinSettings();
  const phoneRooms = new Set(
    Object.entries(settings.rooms)
      .filter(([, m]) => m === "phone")
      .map(([id]) => Number(id)),
  );
  if (phoneRooms.size === 0) return 0;

  const store = getStore();
  const today = todayInSeoul(nowDate);
  const now = nowTimeInSeoul(nowDate);
  const list = await store.listReservations(today);
  let released = 0;
  for (const r of list) {
    if (!phoneRooms.has(r.roomId) || r.status !== "reserved" || r.confirmedAt) continue;
    if (now >= r.endTime) continue; // 이미 끝난 시간은 그대로 둔다
    const plan = checkPlan(r, today, settings.waitMinutes);
    if (now < plan.releaseAt) continue;
    const done = await store.updateReservationFields(
      r.id,
      { status: "unused", releasedReason: "no_response", checkinMisses: 2 },
      ["reserved"],
    );
    if (done) released++;
  }
  return released;
}
