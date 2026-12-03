import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { activeMiddle, afterSchoolSlots, getSchoolSettings } from "@/lib/school";
import { periodsFor, scheduleLevel } from "@/lib/level";
import { load } from "@/lib/store/load";
import { AFTER_GRADE_MAX, AFTER_INSTRUCTOR_MAX, afterSchoolGrade, afterSchoolInstructor, isAfterSchool } from "@/lib/store/types";
import { deleteSchedule, updateSchedule } from "../../actions";

export const dynamic = "force-dynamic";

const DAY_LABEL = ["", "월", "화", "수", "목", "금"];

export default async function EditSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ back?: string; notice?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const loaded = await load(async (store) => {
    if (!(await currentActor()).isAdmin) return null;
    return Promise.all([
      store.listRooms(),
      store.listClasses(),
      store.listTeachers(),
      store.listPeriods(),
      store.listSchedules(),
      getSchoolSettings(),
    ]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (!loaded.data) redirect("/admin");
  const [rooms, classes, teachers, periods, schedules, school] = loaded.data;
  const s = schedules.find((x) => x.id === Number(id));
  if (!s) notFound();
  const back = sp.back?.startsWith("/admin") ? sp.back : "/admin/timetable";
  // 중학교 반(중1-1) 칸은 중등 시정으로 고른다
  const mid = activeMiddle(school).length > 0 && scheduleLevel(s, classes) === "mid";
  const own = periodsFor(mid ? "mid" : "elem", periods, activeMiddle(school));
  const period = own.find((p) => p.startTime === s.startTime && p.endTime === s.endTime);
  const afterSlots = afterSchoolSlots(school, periods);
  const afterSlot = afterSlots.find((p) => p.startTime === s.startTime && p.endTime === s.endTime);
  const after = isAfterSchool(s);

  return (
    <main className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">시간표 칸 고치기</h1>
        <Link href={back} className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 시간표로
        </Link>
      </div>

      <form action={updateSchedule} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="returnTo" value={back} />
        {mid && <input type="hidden" name="level" value="mid" />}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            요일
            <select name="weekday" defaultValue={s.weekday} className="field">
              {[1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>
                  {DAY_LABEL[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            {after ? "방과후 시간" : "교시"}
            <select name="period" defaultValue={after ? (afterSlot ? `a${afterSlot.no}` : "") : (period?.no ?? "")} className="field">
              <option value="">아래 시각 그대로</option>
              <optgroup label={mid ? "중등 교시" : "정규 교시"}>
                {own.map((p) => (
                  <option key={p.no} value={p.no}>
                    {p.label} ({p.startTime}–{p.endTime})
                  </option>
                ))}
              </optgroup>
              <optgroup label="방과후">
                {afterSlots.map((p) => (
                  <option key={`a${p.no}`} value={`a${p.no}`}>
                    {p.label} ({p.startTime}–{p.endTime})
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            시작
            <input type="time" name="startTime" defaultValue={s.startTime} className="field" />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            끝
            <input type="time" name="endTime" defaultValue={s.endTime} className="field" />
          </label>
          {after ? (
            <>
              <input type="hidden" name="afterSchool" value="1" />
          <label className="space-y-1 text-sm font-semibold">
            대상 (선택)
            <input name="grade" defaultValue={afterSchoolGrade(s.target)} maxLength={AFTER_GRADE_MAX} placeholder="예: 1~2학년, 중등" className="field" />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            강사·담당 (선택)
            <input name="instructor" defaultValue={afterSchoolInstructor(s.target)} maxLength={AFTER_INSTRUCTOR_MAX} className="field" />
          </label>
            </>
          ) : (
            <>
          <label className="space-y-1 text-sm font-semibold">
            반
            <select name="classId" defaultValue={s.classId ?? ""} className="field">
              <option value="">반 없음 (아래 대상)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            반이 아니면 대상
            <input name="target" defaultValue={s.target} maxLength={30} placeholder="예: 3·4학년, 중등" className="field" />
          </label>
            </>
          )}
          <label className="space-y-1 text-sm font-semibold">
            장소
            <select name="roomId" defaultValue={s.roomId ?? ""} className="field">
              <option value="">교실 등 (특별실 아님)</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            특별실이 아니면 장소 이름
            <input name="place" defaultValue={s.place || "교실"} maxLength={30} className="field" />
          </label>
          {!after && (
            <>
          <label className="space-y-1 text-sm font-semibold">
            맡는 교사
            <select name="teacherId" defaultValue={s.teacherId ?? ""} className="field">
              <option value="">담임</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
            </>
          )}
          <label className="space-y-1 text-sm font-semibold">
            {after ? "과목·프로그램" : "과목·메모"}
            <input name="note" defaultValue={s.note} maxLength={40} className="field" />
          </label>
        </div>
        <p className="text-xs text-slate-500">
          교시나 방과후 시간을 고르면 그 시각으로 저장돼요. &lsquo;아래 시각 그대로&rsquo;를 고르면 시작·끝에 적은 시각으로 저장돼요. 고치면 오늘부터 아직 쓰지 않은 예약도 새 내용으로 바뀌어요.
        </p>
        <SubmitButton className="btn-primary w-full">저장</SubmitButton>
      </form>

      <form action={deleteSchedule} className="text-right">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="returnTo" value={back} />
        <SubmitButton className="btn-sm text-rose-700 hover:bg-rose-50" pendingText="비우는 중" doneText={null}>
          이 칸 비우기
        </SubmitButton>
      </form>
    </main>
  );
}
