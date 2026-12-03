import { currentActor } from "@/lib/auth";
import { timeChips } from "@/lib/afterSchool";
import { buildAfterCsv, buildAfterWorkbook, exampleAfterRows, subjectsToSheetRows } from "@/lib/afterSchoolFile";
import { afterSchoolSlots, getSchoolSettings } from "@/lib/school";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** 방과후 과목 양식 내려받기. ?current=1 은 지금 과목 그대로 (관리자만), ?format=csv 는 CSV */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const csv = url.searchParams.get("format") === "csv";
  const current = url.searchParams.get("current") === "1";
  if (current && !(await currentActor()).isAdmin) return new Response("관리자로 들어와 주세요.", { status: 403 });
  const store = getStore();
  const [rooms, periods, school, schedules] = await Promise.all([
    store.listRooms().catch(() => []),
    store.listPeriods().catch(() => []),
    getSchoolSettings(),
    current ? store.listSchedules() : Promise.resolve([]),
  ]);
  const chips = timeChips(periods, afterSchoolSlots(school, periods));
  const roomNames = rooms.map((r) => r.name);
  const rows = current ? subjectsToSheetRows(schedules, rooms, chips) : exampleAfterRows(chips, roomNames);
  const name = current ? "방과후과목_현재" : "방과후과목_양식";
  const ext = csv ? "csv" : "xlsx";
  const body = csv ? buildAfterCsv(rows) : new Uint8Array(await buildAfterWorkbook(rows, roomNames, chips));
  return new Response(body, {
    headers: {
      "Content-Type": csv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="after-school.${ext}"; filename*=UTF-8''${encodeURIComponent(`${name}.${ext}`)}`,
      "Cache-Control": "no-store",
    },
  });
}
