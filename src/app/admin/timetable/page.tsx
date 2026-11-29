import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/Notice";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { load } from "@/lib/store/load";
import { overlaps } from "@/lib/time";
import { addSchedule, deleteSchedule } from "../actions";

export const dynamic = "force-dynamic";

const DAYS = [1, 2, 3, 4, 5];
const DAY_LABEL = ["", "월", "화", "수", "목", "금"];

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; class?: string; day?: string; period?: string; notice?: string }>;
}) {
  const sp = await searchParams;
  const loaded = await load(async (store) => {
    const actor = await currentActor();
    if (!actor.isAdmin) return null;
    return Promise.all([store.listRooms(), store.listClasses(), store.listTeachers(), store.listPeriods(), store.listSchedules()]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (!loaded.data) redirect("/admin");
  const [rooms, classes, teachers, periods, schedules] = loaded.data;

  const view: "room" | "class" = sp.class ? "class" : "room";
  const roomId = Number(sp.room) || rooms[0]?.id || 0;
  const classId = Number(sp.class) || 0;
  const shown = schedules.filter((s) => (view === "room" ? s.roomId === roomId : s.classId === classId));
  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
  const selfPath = view === "room" ? `/admin/timetable?room=${roomId}` : `/admin/timetable?class=${classId}`;
  const preDay = Number(sp.day) || 0;
  const prePeriod = Number(sp.period) || 0;

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">반별 시간표</h1>
        <Link href="/admin" className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 관리로
        </Link>
      </div>
      <Notice text={sp.notice} />

      {(classes.length === 0 || periods.length === 0) && (
        <Notice text="먼저 관리 화면에서 반과 교시를 등록해 주세요." />
      )}

      {/* 보기 고르기 */}
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <p className="text-xs font-semibold text-slate-500">특별실별로 보기</p>
        <div className="flex flex-wrap gap-1.5">
          {rooms.map((r) => (
            <Link
              key={r.id}
              href={`/admin/timetable?room=${r.id}`}
              className={`btn-sm ${view === "room" && r.id === roomId ? "bg-sky-700 text-white" : "ring-1 ring-slate-200"}`}
            >
              {r.name}
            </Link>
          ))}
        </div>
        {classes.length > 0 && (
          <>
            <p className="pt-1 text-xs font-semibold text-slate-500">반별로 보기</p>
            <div className="flex flex-wrap gap-1.5">
              {classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/admin/timetable?class=${c.id}`}
                  className={`btn-sm ${view === "class" && c.id === classId ? "bg-violet-700 text-white" : "ring-1 ring-slate-200"}`}
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 시간표 표 */}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full min-w-[34rem] table-fixed text-sm">
          <thead>
            <tr className="bg-slate-50 text-slate-600">
              <th className="w-20 py-2">교시</th>
              {DAYS.map((d) => (
                <th key={d} className="py-2">
                  {DAY_LABEL[d]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.no} className="border-t border-slate-100">
                <td className="px-2 py-2 text-center">
                  <b>{p.label}</b>
                  <span className="block text-[11px] text-slate-400 tabular-nums">
                    {p.startTime}–{p.endTime}
                  </span>
                </td>
                {DAYS.map((d) => {
                  const cell = shown.filter((s) => s.weekday === d && overlaps(s.startTime, s.endTime, p.startTime, p.endTime));
                  const picked = preDay === d && prePeriod === p.no;
                  return (
                    <td key={d} className={`p-1 align-top ${picked ? "bg-sky-50" : ""}`}>
                      {cell.length === 0 ? (
                        <Link
                          href={`${selfPath}&day=${d}&period=${p.no}#add`}
                          className="flex h-12 items-center justify-center rounded-lg text-lg text-slate-300 hover:bg-sky-50 hover:text-sky-700"
                          aria-label={`${DAY_LABEL[d]} ${p.label}에 배정`}
                        >
                          +
                        </Link>
                      ) : (
                        cell.map((s) => (
                          <div key={s.id} className="mb-1 rounded-lg bg-violet-50 px-2 py-1.5 ring-1 ring-violet-200">
                            <p className="font-bold text-violet-900">
                              {view === "room" ? name(classes, s.classId) : name(rooms, s.roomId)}
                            </p>
                            {(s.note || s.teacherId) && (
                              <p className="truncate text-[11px] text-violet-700">
                                {[s.note, name(teachers, s.teacherId)].filter(Boolean).join(" · ")}
                              </p>
                            )}
                            <form action={deleteSchedule}>
                              <input type="hidden" name="id" value={s.id} />
                              <input type="hidden" name="returnTo" value={selfPath} />
                              <button className="text-[11px] font-semibold text-rose-600 hover:underline">비우기</button>
                            </form>
                          </div>
                        ))
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 배정 폼 */}
      <form id="add" action={addSchedule} className="scroll-mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">시간표 배정</h2>
        <input type="hidden" name="view" value={view} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            반
            <select name="classId" defaultValue={view === "class" ? classId : ""} className="field" required>
              <option value="">반 고르기</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            특별실
            <select name="roomId" defaultValue={view === "room" ? roomId : ""} className="field" required>
              <option value="">특별실 고르기</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">요일 (여러 개 가능)</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-1.5 rounded-lg px-3 py-2 ring-1 ring-slate-200 has-[:checked]:bg-sky-50 has-[:checked]:ring-sky-400">
                <input type="checkbox" name="weekday" value={d} defaultChecked={preDay === d} />
                {DAY_LABEL[d]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">교시 (여러 개 가능)</legend>
          <div className="flex flex-wrap gap-2">
            {periods.map((p) => (
              <label key={p.no} className="flex items-center gap-1.5 rounded-lg px-3 py-2 ring-1 ring-slate-200 has-[:checked]:bg-sky-50 has-[:checked]:ring-sky-400">
                <input type="checkbox" name="period" value={p.no} defaultChecked={prePeriod === p.no} />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            맡는 교사 (비우면 담임)
            <select name="teacherId" defaultValue="" className="field">
              <option value="">담임</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            과목·활동 (선택)
            <input name="note" maxLength={40} placeholder="예: 과학 실험, 체육" className="field" />
          </label>
        </div>
        <button className="btn-primary w-full">배정하기 (매주 반복)</button>
      </form>
    </main>
  );
}
