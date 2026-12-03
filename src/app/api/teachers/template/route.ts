import { currentActor } from "@/lib/auth";
import { EXAMPLE_TEACHER_ROWS, buildTeacherCsv, buildTeacherWorkbook, teachersToSheetRows } from "@/lib/teacherFile";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** 교사 명단 양식 내려받기. ?current=1 은 지금 교사 그대로 (관리자만, 코드는 없음), ?format=csv 는 CSV */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const csv = url.searchParams.get("format") === "csv";
  const current = url.searchParams.get("current") === "1";
  if (current && !(await currentActor()).isAdmin) return new Response("관리자로 들어와 주세요.", { status: 403 });
  const store = getStore();
  const rows = current ? teachersToSheetRows(await store.listTeachers(), await store.listClasses()) : EXAMPLE_TEACHER_ROWS;
  const name = current ? "교사명단_현재" : "교사명단_양식";
  const ext = csv ? "csv" : "xlsx";
  const body = csv ? buildTeacherCsv(rows) : new Uint8Array(await buildTeacherWorkbook(rows));
  return new Response(body, {
    headers: {
      "Content-Type": csv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="teachers.${ext}"; filename*=UTF-8''${encodeURIComponent(`${name}.${ext}`)}`,
      "Cache-Control": "no-store",
    },
  });
}
