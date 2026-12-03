import { shiftDate, toMinutes, weekdayOf } from "./time";
import type { Reservation, Room, SchoolClass } from "./types";

/**
 * 사용 통계. '사용'은 미사용(취소·노쇼)이 아닌 예약이에요.
 * 지난 날짜의 '예약됨'은 시간이 지나 사용 완료로 보기 때문에 사용으로 세요.
 */
export interface Bucket {
  key: string;
  label: string;
  used: number; // 사용 횟수
  minutes: number; // 사용 시간 (분)
  unused: number; // 미사용 (취소·응답 없음·노쇼)
  noShow: number; // 그중 노쇼·응답 없음으로 자동 해제
}

export interface Stats {
  from: string;
  to: string;
  total: Bucket;
  byRoom: Bucket[];
  byGrade: Bucket[];
  byWeekday: Bucket[];
  bySource: { timetable: number; manual: number; walkin: number };
  days: number;
}

function empty(key: string, label: string): Bucket {
  return { key, label, used: 0, minutes: 0, unused: 0, noShow: 0 };
}

/** 반 이름 또는 표시 이름("4-1 과학 전담")에서 학년 찾기 */
export function gradeOf(r: Reservation, classes: SchoolClass[], allMid = false): { key: string; label: string } {
  const name = classes.find((c) => c.id === r.classId)?.name ?? r.roleLabel;
  // 중등 모드: '중'이 없어도 모든 반이 중학교 (1-1 → 중1)
  const m1 = allMid ? name.match(/^(\d)\s*[-학]/) : null;
  if (m1) return { key: `m${m1[1]}`, label: `중${m1[1]}` };
  if (/^중\s*\d|^중등|^m\d/i.test(name)) {
    const g = name.match(/(\d)/)?.[1];
    return g ? { key: `m${g}`, label: `중${g}` } : { key: "m", label: "중등" };
  }
  const m = name.match(/^(\d)\s*[-학]/);
  if (m) return { key: `e${m[1]}`, label: `${m[1]}학년` };
  if (r.roleLabel.startsWith("방과후")) return { key: "after", label: "방과후" };
  return { key: "zz", label: "교사·기타" };
}

export function computeStats(list: Reservation[], rooms: Room[], classes: SchoolClass[], from: string, to: string, allMid = false): Stats {
  const total = empty("all", "전체");
  const room = new Map<string, Bucket>(rooms.map((r) => [String(r.id), empty(String(r.id), r.name)]));
  const grade = new Map<string, Bucket>();
  const wd = new Map<string, Bucket>(["월", "화", "수", "목", "금"].map((l, i) => [String(i + 1), empty(String(i + 1), l)]));
  const bySource = { timetable: 0, manual: 0, walkin: 0 };

  for (const r of list) {
    if (r.useDate < from || r.useDate > to) continue;
    const g = gradeOf(r, classes, allMid);
    if (!grade.has(g.key)) grade.set(g.key, empty(g.key, g.label));
    const w = String(weekdayOf(r.useDate));
    if (!wd.has(w)) wd.set(w, empty(w, ["", "월", "화", "수", "목", "금", "토", "일"][Number(w)]));
    if (!room.has(String(r.roomId))) room.set(String(r.roomId), empty(String(r.roomId), "지운 특별실"));
    const targets = [total, room.get(String(r.roomId))!, grade.get(g.key)!, wd.get(w)!];
    if (r.status === "unused") {
      const auto = r.releasedReason === "no_show" || r.releasedReason === "no_response";
      for (const b of targets) {
        b.unused++;
        if (auto) b.noShow++;
      }
      continue;
    }
    // 일찍 끝낸 예약은 실제 쓴 시간만큼
    let mins = toMinutes(r.endTime) - toMinutes(r.startTime);
    if (r.actualStartAt && r.actualEndAt) {
      const real = Math.round((new Date(r.actualEndAt).getTime() - new Date(r.actualStartAt).getTime()) / 60000);
      if (real > 0 && real < mins) mins = real;
    }
    for (const b of targets) {
      b.used++;
      b.minutes += Math.max(0, mins);
    }
    bySource[r.source]++;
  }

  let days = 0;
  for (let d = from; d <= to; d = shiftDate(d, 1)) if (weekdayOf(d) <= 5) days++;

  const byUse = (a: Bucket, b: Bucket) => b.used - a.used || a.label.localeCompare(b.label, "ko");
  return {
    from,
    to,
    total,
    byRoom: [...room.values()].filter((b) => b.used + b.unused > 0 || b.label !== "지운 특별실").sort(byUse),
    byGrade: [...grade.values()].filter((b) => b.used + b.unused > 0).sort((a, b) => a.key.localeCompare(b.key)),
    byWeekday: [...wd.values()].sort((a, b) => Number(a.key) - Number(b.key)),
    bySource,
    days,
  };
}

/** 미리 정한 기간 */
export type RangeKey = "week" | "month" | "term" | "year";
export const RANGE_LABEL: Record<RangeKey, string> = { week: "최근 1주", month: "최근 30일", term: "이번 학기", year: "올해 (학년도)" };

export function rangeFor(key: RangeKey, today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const schoolYear = m >= 3 ? y : y - 1;
  if (key === "week") return { from: shiftDate(today, -6), to: today };
  if (key === "month") return { from: shiftDate(today, -29), to: today };
  if (key === "term") {
    // 1학기 3월~7월, 2학기 8월~다음 해 2월
    const from = m >= 3 && m < 8 ? `${y}-03-01` : `${schoolYear}-08-01`;
    return { from, to: today };
  }
  return { from: `${schoolYear}-03-01`, to: today };
}

export function hours(minutes: number): string {
  const h = minutes / 60;
  return h >= 10 ? `${Math.round(h)}시간` : `${Math.round(h * 10) / 10}시간`;
}
