import { currentActor } from "@/lib/auth";
import { activeMiddle, getSchoolSettings } from "@/lib/school";
import { getStore } from "@/lib/store";
import { EXAMPLE_ROWS, buildCsv, buildWorkbook, scheduleToSheetRows } from "@/lib/timetableFile";

export const dynamic = "force-dynamic";

function fileResponse(body: BodyInit, name: string, type: string) {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="timetable.${name.split(".").pop()}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}

/** 기초 시간표 양식 내려받기. ?current=1 은 지금 시간표 (관리자만), ?format=csv 는 CSV */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const csv = url.searchParams.get("format") === "csv";
  const store = getStore();

  let rows = EXAMPLE_ROWS;
  let rooms = (await store.listRooms().catch(() => [])).map((r) => r.name);
  let name = "기초시간표_양식";
  if (url.searchParams.get("current") === "1") {
    if (!(await currentActor()).isAdmin) return new Response("관리자로 들어와 주세요.", { status: 403 });
    const [roomList, classes, teachers, periods, schedules, school] = await Promise.all([
      store.listRooms(),
      store.listClasses(),
      store.listTeachers(),
      store.listPeriods(),
      store.listSchedules(),
      getSchoolSettings(),
    ]);
    rows = scheduleToSheetRows(schedules, roomList, classes, teachers, periods, activeMiddle(school));
    rooms = roomList.map((r) => r.name);
    name = "기초시간표_현재";
  }

  if (csv) return fileResponse(buildCsv(rows), `${name}.csv`, "text/csv; charset=utf-8");
  const buf = await buildWorkbook(rooms, rows);
  return fileResponse(new Uint8Array(buf), `${name}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
