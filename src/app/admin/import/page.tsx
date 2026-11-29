import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { load } from "@/lib/store/load";
import { ImportForm } from "./ImportForm";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const loaded = await load(async (store) => {
    if (!(await currentActor()).isAdmin) return null;
    return (await store.listSchedules()).length;
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (loaded.data === null) redirect("/admin");
  const count = loaded.data;

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">시간표 파일로 세팅</h1>
        <Link href="/admin" className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 관리로
        </Link>
      </div>
      <p className="text-sm text-slate-600">
        특별실과 전담 시간표를 엑셀(또는 구글 시트) 파일 하나로 한 번에 넣어요.
      </p>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">1. 양식 내려받기</h2>
        <div className="flex flex-wrap gap-2">
          <a href="/api/timetable/template" className="btn-primary">
            빈 양식 (엑셀)
          </a>
          {count > 0 && (
            <a href="/api/timetable/template?current=1" className="btn-secondary">
              지금 시간표 그대로 (엑셀)
            </a>
          )}
          <a href="/api/timetable/template?format=csv" className="btn-secondary">
            빈 양식 (CSV)
          </a>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>한 줄에 한 칸: 요일, 교시, 장소, 반·대상, 교사, 과목·메모</li>
          <li>교실에서 하는 전담 수업은 장소에 <b>교실</b>이라고 적어요. 다른 장소는 특별실로 만들어져요.</li>
          <li>반 대신 <b>3·4학년</b>, <b>중등</b>처럼 적으면 &lsquo;우선 배정&rsquo; 안내로 들어가요 (예약은 만들지 않아요).</li>
          <li>구글 시트: 파일 → 가져오기로 열고, 다 고치면 파일 → 다운로드 → Microsoft Excel(.xlsx)로 받아 올려요.</li>
        </ul>
      </section>

      <ImportForm hasSchedules={count > 0} />

      <Link
        href="/admin/import/capture"
        className="block rounded-2xl bg-violet-700 p-4 text-white shadow-sm hover:bg-violet-800"
      >
        <b className="block text-lg">캡처로 넣기 (Claude) →</b>
        <span className="text-sm">이지에듀 화면이나 전담 시간표 사진을 올리면 Claude가 읽고 넣을 줄을 골라 줘요.</span>
      </Link>
    </main>
  );
}
