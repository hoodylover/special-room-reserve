import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { activeMiddle, getSchoolSettings } from "@/lib/school";
import { load } from "@/lib/store/load";
import { AiPrompt } from "./AiPrompt";
import { ImportForm } from "./ImportForm";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const loaded = await load(async (store) => {
    if (!(await currentActor()).isAdmin) return null;
    const [schedules, rooms, periods, school] = await Promise.all([
      store.listSchedules(),
      store.listRooms(),
      store.listPeriods(),
      getSchoolSettings(),
    ]);
    return { count: schedules.length, rooms: rooms.map((r) => r.name), periods, middle: activeMiddle(school), mode: school.mode };
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (loaded.data === null) redirect("/admin");
  const { count, rooms, periods, middle, mode } = loaded.data;
  const both = middle.length > 0;
  const times = (list: typeof periods) => list.map((p) => `${p.no}=${p.startTime}~${p.endTime}`).join(", ");
  const prompt = [
    "첨부한 시간표 캡처 화면을 보고, 첨부한 CSV 양식과 똑같은 형식으로 채워 줘.",
    "",
    "규칙",
    "- 열은 정확히 이 순서: 요일,교시,장소,반·대상,교사,과목·메모 (첫 줄은 이 제목 그대로)",
    "- 한 줄 = 한 수업 칸. 요일과 교시가 여러 개면 줄을 나눠서 적어.",
    "- 요일: 월, 화, 수, 목, 금 중 하나",
    both
      ? `- 교시: 숫자만 (초등 ${times(periods) || "1, 2, 3 …"} / 중학교 ${times(middle)}). 교시가 아니면 09:00~09:40처럼 시각으로`
      : `- 교시: 숫자만 (${times(periods) || "1, 2, 3 …"}). 교시가 아니면 09:00~09:40처럼 시각으로`,
    `- 장소: 이미 있는 특별실은 이름을 이대로 써: ${rooms.join(", ") || "(과학실, 강당 등)"}. 목록에 없는 특별실은 캡처의 이름 그대로. 교실에서 하는 수업은 '교실'`,
    "- 반·대상: 4-1처럼 학년-반. 중학교 반이면 앞에 '중'을 붙여 중1-1처럼. 반이 아니라 학년·학교급 배정이면 '3·4학년', '중등'처럼",
    "- 방과후 수업이면 반·대상에 '방과후', 교시에 15:00~16:20처럼 시각, 교사에 강사 이름, 과목·메모에 프로그램 이름",
    "- 교사: 전담(중학교는 교과) 선생님 이름. 담임 수업이면 비워 둬",
    "- 과목·메모: 과목 이름 (모르면 비워 둬)",
    "- 빈 칸(수업 없음)은 줄을 만들지 마.",
    "- 캡처에서 잘 안 보이거나 애매한 칸은 지어내지 말고, 표 아래에 따로 목록으로 알려 줘.",
    "",
    "결과는 CSV 파일로 내려받을 수 있게 주고, 안 되면 CSV 내용만 코드 블록에 그대로 보여 줘.",
  ].join("\n");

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
          {mode === "mid" ? (
            <li>
              지금 <b>중등 모드</b>라 반은 <b>1-1</b>처럼 적으면 되고, 교시는 모두 중등 시정 시각으로 들어가요.
            </li>
          ) : (
            <li>
              중학교 반은 <b>중1-1</b>처럼 앞에 &lsquo;중&rsquo;을 붙여요.{" "}
              {both ? "그 줄의 '3교시'는 중등 시정 시각으로 들어가요." : "관리 → 시정에서 중등·초중등 모드를 고르면 중등 시정 시각으로 들어가요."}
            </li>
          )}
          <li>반 대신 <b>3·4학년</b>, <b>중등</b>처럼 적으면 &lsquo;우선 배정&rsquo; 안내로 들어가요 (예약은 만들지 않아요).</li>
          <li>
            <b>방과후 수업</b>은 반·대상에 <b>방과후</b>, 교시에 <b>15:00~16:20</b>처럼 시각, 교사에 강사 이름, 과목에 프로그램 이름을 적어요. 특별실이면 매주 그 시간이 예약돼요.
          </li>
          <li>구글 시트: 파일 → 가져오기로 열고, 다 고치면 파일 → 다운로드 → Microsoft Excel(.xlsx)로 받아 올려요.</li>
        </ul>
      </section>

      <AiPrompt prompt={prompt} />

      <ImportForm hasSchedules={count > 0} both={both} />
    </main>
  );
}
