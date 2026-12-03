import { getSchoolSettings } from "@/lib/school";
import { getStore } from "@/lib/store";
import { computeStats, hours, type Bucket } from "@/lib/stats";
import { isValidDate, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 사용 통계를 CSV로 (엑셀에서 열기) */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const today = todayInSeoul();
  const from = isValidDate(url.searchParams.get("from")) ? url.searchParams.get("from")! : today;
  const toRaw = isValidDate(url.searchParams.get("to")) ? url.searchParams.get("to")! : today;
  const to = toRaw > today ? today : toRaw;
  const store = getStore();
  const [list, rooms, classes, school] = await Promise.all([
    from <= to ? store.listReservationsBetween(from, to) : Promise.resolve([]),
    store.listRooms(),
    store.listClasses(),
    getSchoolSettings(),
  ]);
  const s = computeStats(list, rooms, classes, from, to, school.mode === "mid");
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines: string[] = [`${esc("기간")},${esc(`${from} ~ ${to}`)}`, ""];
  const block = (title: string, rows: Bucket[]) => {
    lines.push([title, "사용 횟수", "사용 시간(분)", "사용 시간", "미사용", "노쇼·무응답"].map(esc).join(","));
    for (const r of rows) lines.push([r.label, r.used, r.minutes, hours(r.minutes), r.unused, r.noShow].map(esc).join(","));
    lines.push("");
  };
  block("특별실", s.byRoom);
  block("학년", s.byGrade);
  block("요일", s.byWeekday);
  block("합계", [s.total]);
  // 엑셀이 한글을 바로 읽도록 BOM을 붙인다
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="special-room-stats-${from}_${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
