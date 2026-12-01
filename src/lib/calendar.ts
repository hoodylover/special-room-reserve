import "server-only";
import { getStore } from "./store";
import { isValidDate, shiftDate, weekdayOf } from "./time";

/**
 * 학사일정 (시험·행사·휴업일).
 * - block: 그날은 새 예약을 막고, 시간표 수업도 예약으로 만들지 않아요 (관리자는 예약 가능).
 * - warn : 예약은 되지만 홈·예약 화면에 안내를 띄워요.
 * 따로 표를 만들지 않고 app_settings 'calendar' 에 JSON으로 저장해요 (SQL 실행 필요 없음).
 */
export type CalendarKind = "block" | "warn";
export const CALENDAR_KIND_LABEL: Record<CalendarKind, string> = { block: "예약 막기", warn: "안내만" };

export interface CalendarEvent {
  id: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD (하루면 from과 같음)
  label: string;
  kind: CalendarKind;
}

export interface CalendarSettings {
  events: CalendarEvent[];
  /** 학기 끝나는 날: 반복 예약 '학기 끝까지'에 써요 */
  termEnd: string | null;
}

const KEY = "calendar";
export const LABEL_MAX = 30;

function clean(v: unknown): CalendarEvent[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (e): e is CalendarEvent =>
        e && typeof e.id === "string" && isValidDate(e.from) && isValidDate(e.to) && typeof e.label === "string",
    )
    .map((e) => ({
      id: e.id,
      from: e.from <= e.to ? e.from : e.to,
      to: e.from <= e.to ? e.to : e.from,
      label: e.label.slice(0, LABEL_MAX),
      kind: e.kind === "block" ? ("block" as const) : ("warn" as const),
    }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

export async function getCalendar(): Promise<CalendarSettings> {
  try {
    const raw = await getStore().getSetting(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<CalendarSettings>;
      return { events: clean(v.events), termEnd: isValidDate(v.termEnd) ? v.termEnd : null };
    }
  } catch (err) {
    console.error(err);
  }
  return { events: [], termEnd: null };
}

export async function saveCalendar(c: CalendarSettings) {
  await getStore().setSetting(KEY, JSON.stringify({ events: clean(c.events), termEnd: c.termEnd }));
}

/** 그날에 걸친 일정들 (막기 먼저) */
export function eventsOn(c: CalendarSettings, date: string): CalendarEvent[] {
  return c.events
    .filter((e) => e.from <= date && date <= e.to)
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "block" ? -1 : 1));
}

export function blockedOn(c: CalendarSettings, date: string): CalendarEvent | null {
  return eventsOn(c, date).find((e) => e.kind === "block") ?? null;
}

/** 2026-12-14 ~ 2026-12-16 → "12/14~12/16", 하루면 "12/14 (월)" */
export function rangeLabel(e: Pick<CalendarEvent, "from" | "to">): string {
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const wd = (d: string) => ["", "월", "화", "수", "목", "금", "토", "일"][weekdayOf(d)];
  return e.from === e.to ? `${md(e.from)} (${wd(e.from)})` : `${md(e.from)}~${md(e.to)}`;
}

/** 오늘부터 days일 안에 시작하거나 걸친 일정 */
export function upcoming(c: CalendarSettings, today: string, days = 14): CalendarEvent[] {
  const until = shiftDate(today, days);
  return c.events.filter((e) => e.to >= today && e.from <= until);
}
