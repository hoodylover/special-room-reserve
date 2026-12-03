import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { load } from "@/lib/store/load";
import { TeacherImportForm } from "./TeacherImportForm";

export const dynamic = "force-dynamic";

export default async function TeacherImportPage() {
  const loaded = await load(async (store) => {
    if (!(await currentActor()).isAdmin) return null;
    return { count: (await store.listTeachers()).length };
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (loaded.data === null) redirect("/admin");
  const { count } = loaded.data;

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <h1 className="text-2xl font-extrabold tracking-tight">교사 한꺼번에 등록</h1>
        <Link href="/admin#teachers" className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 관리로
        </Link>
      </div>
      <p className="text-sm text-slate-600 print:hidden">
        교사 명단을 엑셀(또는 구글 시트) 파일 하나로 올리면, 선생님마다 6자리 교사 코드가 한 번에 만들어져요.
      </p>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 print:hidden">
        <h2 className="text-lg font-bold">1. 양식 내려받기</h2>
        <div className="flex flex-wrap gap-2">
          <a href="/api/teachers/template" className="btn-primary">
            빈 양식 (엑셀)
          </a>
          {count > 0 && (
            <a href="/api/teachers/template?current=1" className="btn-secondary">
              지금 교사 {count}명 그대로 (엑셀)
            </a>
          )}
          <a href="/api/teachers/template?format=csv" className="btn-secondary">
            빈 양식 (CSV)
          </a>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>한 줄에 한 명: <b>이름</b>, <b>학교급</b>(초등/중등), <b>담임 반</b>(5-1, 중1-1처럼, 담임이 아니면 비워 둬요)</li>
          <li>이름은 실명 대신 &lsquo;과학 전담&rsquo;, &lsquo;5-1 담임&rsquo;처럼 적어도 돼요.</li>
          <li>학교급을 정해 두면 선생님이 들어왔을 때 그 학교급 시정·화면이 먼저 보여요. 비워 두면 담임 반으로 짐작해요.</li>
          <li>이미 있는 이름은 새로 만들지 않아요. 코드는 그대로 두고 학교급·담임 반만 맞춰요.</li>
        </ul>
      </section>

      <TeacherImportForm />
    </main>
  );
}
