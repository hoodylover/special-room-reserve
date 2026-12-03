import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { afterSubjects, timeChips } from "@/lib/afterSchool";
import { currentActor } from "@/lib/auth";
import { afterSchoolSlots, getSchoolSettings } from "@/lib/school";
import { load } from "@/lib/store/load";
import { AiPrompt } from "../import/AiPrompt";
import { AfterImportForm } from "./AfterImportForm";

export const dynamic = "force-dynamic";

export default async function AfterImportPage() {
  const loaded = await load(async (store) => {
    if (!(await currentActor()).isAdmin) return null;
    const [schedules, rooms, periods, school] = await Promise.all([
      store.listSchedules(),
      store.listRooms(),
      store.listPeriods(),
      getSchoolSettings(),
    ]);
    return { count: afterSubjects(schedules).length, rooms: rooms.map((r) => r.name), chips: timeChips(periods, afterSchoolSlots(school, periods)) };
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (loaded.data === null) redirect("/admin");
  const { count, rooms, chips } = loaded.data;
  const afterChips = chips.filter((c) => c.after);
  const periodChips = chips.filter((c) => !c.after);
  const prompt = [
    "첨부한 방과후 안내문(가정통신문)을 보고, 첨부한 CSV 양식과 똑같은 형식으로 채워 줘.",
    "",
    "규칙",
    "- 열은 정확히 이 순서: 과목·프로그램,대상,강사·담당,장소,시간,요일 (첫 줄은 이 제목 그대로)",
    "- 한 줄 = 한 과목. 요일이 여러 개면 한 칸에 월·수처럼 같이 적어. 요일마다 시간이 다르면 줄을 나눠.",
    "- 대상: 1~2학년, 3·4학년, 중등처럼 짧게 (모르면 비워 둬)",
    "- 강사·담당: 강사 이름 (모르면 비워 둬)",
    `- 장소: 이미 있는 특별실은 이름을 이대로 써: ${rooms.join(", ") || "(컴퓨터실, 음악실 등)"}. 교실에서 하면 '교실'`,
    `- 시간: 이 칸 이름 중에서 골라: ${chips.map((c) => `${c.label}=${c.startTime}~${c.endTime}`).join(", ")}`,
    "  여러 칸에 걸치면 5~6교시, 방과후 1~2부처럼 처음~끝. 어느 칸에도 안 맞으면 15:00~16:20처럼 시각으로",
    "- 안내문에서 잘 안 보이거나 애매한 칸은 지어내지 말고, 표 아래에 따로 목록으로 알려 줘.",
    "",
    "결과는 CSV 파일로 내려받을 수 있게 주고, 안 되면 CSV 내용만 코드 블록에 그대로 보여 줘.",
  ].join("\n");

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">방과후 과목 양식으로 넣기</h1>
        <Link href="/admin#after" className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 관리로
        </Link>
      </div>
      <p className="text-sm text-slate-600">방과후 과목 목록을 엑셀(또는 구글 시트) 파일 하나로 한꺼번에 넣어요.</p>

      <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">1. 양식 내려받기</h2>
        <div className="flex flex-wrap gap-2">
          <a href="/api/after-school/template" className="btn-primary">
            빈 양식 (엑셀)
          </a>
          {count > 0 && (
            <a href="/api/after-school/template?current=1" className="btn-secondary">
              지금 과목 {count}개 그대로 (엑셀)
            </a>
          )}
          <a href="/api/after-school/template?format=csv" className="btn-secondary">
            빈 양식 (CSV)
          </a>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>한 줄에 한 과목: 과목·프로그램, 대상, 강사·담당, 장소, 시간, 요일</li>
          <li>
            <b>시간</b>은 칸 이름 그대로 적어요:{" "}
            {[...afterChips, ...periodChips].map((c, i) => (
              <span key={c.value}>
                {i > 0 && ", "}
                <b className={c.after ? "text-orange-700" : "text-blue-800"}>{c.label}</b>
              </span>
            ))}
            . 여러 칸이면 <b>5~6교시</b>, <b>6교시~방과후 1부</b>처럼 처음~끝을 적어요.
          </li>
          <li>
            <b>요일</b>은 한 칸에 <b>월·수</b>, <b>화목</b>처럼 여러 개 적어요.
          </li>
          <li>
            <b>장소</b>는 특별실 이름 그대로, 교실에서 하면 <b>교실</b>. 특별실이면 매주 그 시간이 자동으로 예약돼요.
          </li>
          <li>엑셀 양식에서는 장소·시간 칸을 눌러 목록에서 고를 수도 있어요.</li>
        </ul>
      </section>

      <AiPrompt prompt={prompt} source="방과후 안내문(가정통신문)" />

      <AfterImportForm hasSubjects={count > 0} />
    </main>
  );
}
