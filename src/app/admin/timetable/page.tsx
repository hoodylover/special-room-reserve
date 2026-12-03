import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/Notice";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { cookies } from "next/headers";
import { activeMiddle, afterSchoolSlots, getSchoolSettings } from "@/lib/school";
import { LEVEL_COOKIE, classLevel, parseLevel, periodsFor, scheduleLevel, teacherLevel, type Level } from "@/lib/level";
import { LevelTabs } from "@/components/LevelTabs";
import { load } from "@/lib/store/load";
import { overlaps } from "@/lib/time";
import { afterSchoolWho, isAfterSchool } from "@/lib/store/types";
import type { Schedule } from "@/lib/types";
import { AfterSchoolForm } from "@/components/AfterSchoolForm";
import { duringSchool } from "@/lib/afterSchool";
import { addSchedule, deleteSchedule } from "../actions";

export const dynamic = "force-dynamic";

const DAYS = [1, 2, 3, 4, 5];
const DAY_LABEL = ["", "월", "화", "수", "목", "금"];

type View = { kind: "room"; id: number } | { kind: "classroom" } | { kind: "class"; id: number } | { kind: "teacher"; id: number };

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; class?: string; teacher?: string; day?: string; period?: string; notice?: string; lv?: string }>;
}) {
  const sp = await searchParams;
  const loaded = await load(async (store) => {
    const actor = await currentActor();
    if (!actor.isAdmin) return null;
    return Promise.all([
      store.listRooms(),
      store.listClasses(),
      store.listTeachers(),
      store.listPeriods(),
      store.listSchedules(),
      getSchoolSettings(),
      cookies().then((c) => c.get(LEVEL_COOKIE)?.value),
    ]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (!loaded.data) redirect("/admin");
  const [rooms, classes, teachers, elemPeriods, schedules, school, levelCookie] = loaded.data;
  const middle = activeMiddle(school);
  const both = middle.length > 0;

  const view: View = sp.class
    ? { kind: "class", id: Number(sp.class) }
    : sp.teacher
      ? { kind: "teacher", id: Number(sp.teacher) }
      : sp.room === "0"
        ? { kind: "classroom" }
        : { kind: "room", id: Number(sp.room) || rooms[0]?.id || 0 };

  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
  // 초중등 모드: 반 화면은 그 반의 학교급, 나머지는 고른 학교급(없으면 교사 짐작 → 이 기기에서 마지막에 본 것)
  const level: Level = !both
    ? "elem"
    : view.kind === "class"
      ? classLevel(name(classes, view.id))
      : (parseLevel(sp.lv) ?? (view.kind === "teacher" ? teacherLevel(view.id, classes, schedules) : null) ?? parseLevel(levelCookie) ?? "elem");
  const periods = periodsFor(level, elemPeriods, middle);
  // 다른 학교급 수업은 시정이 달라 칸이 어긋나므로 빼고 본다 (방과후는 둘 다)
  const sameLevel = (s: Schedule) => !both || isAfterSchool(s) || scheduleLevel(s, classes) === level;

  const shown = schedules.filter((s) => {
    if (!sameLevel(s)) return false;
    if (view.kind === "room") return s.roomId === view.id;
    if (view.kind === "classroom") return s.roomId === null;
    if (view.kind === "class") return s.classId === view.id;
    return s.teacherId === view.id;
  });
  const basePath =
    view.kind === "room"
      ? `/admin/timetable?room=${view.id}`
      : view.kind === "classroom"
        ? `/admin/timetable?room=0`
        : `/admin/timetable?${view.kind}=${view.id}`;
  const selfPath = both && view.kind !== "class" ? `${basePath}&lv=${level}` : basePath;
  const otherCount = both && view.kind !== "class" ? schedules.filter((s) => !sameLevel(s) && (view.kind === "room" ? s.roomId === view.id : view.kind === "classroom" ? s.roomId === null : s.teacherId === view.id)).length : 0;
  const preDay = Number(sp.day) || 0;
  const prePeriod = Number(sp.period) || 0;
  const teacherIds = new Set(schedules.map((s) => s.teacherId).filter(Boolean));
  const specialists = teachers.filter((t) => teacherIds.has(t.id));
  const hasClassroom = schedules.some((s) => s.roomId === null);
  // 방과후 시간 (관리 → 방과후 시간에서 정한 1부·2부, 없으면 기본값)
  const afterSlots = afterSchoolSlots(school, elemPeriods);

  const who = (s: Schedule) => (s.classId ? name(classes, s.classId) : s.target);
  const where = (s: Schedule) => (s.roomId ? name(rooms, s.roomId) : s.place || "교실");
  const title = (s: Schedule) => {
    if (view.kind === "room" || view.kind === "classroom") return who(s);
    if (view.kind === "class") return where(s);
    return `${who(s)} · ${where(s)}`;
  };
  const sub = (s: Schedule) =>
    [view.kind === "classroom" && s.place && s.place !== "교실" ? s.place : "", s.note, view.kind !== "teacher" ? name(teachers, s.teacherId) : ""]
      .filter(Boolean)
      .join(" · ");

  const chip = (active: boolean, color = "bg-blue-700") =>
    `btn-sm ${active ? `${color} text-white` : "ring-1 ring-slate-200"}`;

  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight">기초 시간표</h1>
        <div className="flex gap-2">
          <Link href="/admin/import" className="btn-sm bg-blue-700 text-white">
            파일로 세팅
          </Link>
          <Link href="/admin" className="btn-sm text-slate-600 ring-1 ring-slate-200">
            ← 관리로
          </Link>
        </div>
      </div>

      {(classes.length === 0 || elemPeriods.length === 0) && schedules.length === 0 && (
        <Notice text="시간표 파일을 올리면 특별실·반·교사가 한 번에 만들어져요. 위의 '파일로 세팅'을 눌러 주세요." />
      )}

      {/* 보기 고르기 */}
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <p className="text-xs font-semibold text-slate-500">장소별로 보기</p>
        <div className="flex flex-wrap gap-1.5">
          {rooms.map((r) => (
            <Link key={r.id} href={`/admin/timetable?room=${r.id}`} className={chip(view.kind === "room" && r.id === view.id)}>
              {r.name}
            </Link>
          ))}
          <Link href="/admin/timetable?room=0" className={chip(view.kind === "classroom", "bg-emerald-700")}>
            교실 {hasClassroom ? "" : "(없음)"}
          </Link>
        </div>
        {specialists.length > 0 && (
          <>
            <p className="pt-1 text-xs font-semibold text-slate-500">{both ? "전담·교과 교사별로 보기" : "전담 교사별로 보기"}</p>
            <div className="flex flex-wrap gap-1.5">
              {specialists.map((t) => (
                <Link key={t.id} href={`/admin/timetable?teacher=${t.id}`} className={chip(view.kind === "teacher" && t.id === view.id, "bg-amber-600")}>
                  {t.name}
                </Link>
              ))}
            </div>
          </>
        )}
        {classes.length > 0 && (
          <>
            <p className="pt-1 text-xs font-semibold text-slate-500">반별로 보기</p>
            <div className="flex flex-wrap gap-1.5">
              {classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/admin/timetable?class=${c.id}`}
                  className={chip(view.kind === "class" && c.id === view.id, classLevel(c.name) === "mid" ? "bg-indigo-700" : "bg-blue-700")}
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      {both && (
        <div className="flex flex-wrap items-center gap-2">
          {view.kind === "class" ? (
            <p className={`rounded-lg px-2.5 py-1 text-sm font-bold ${level === "mid" ? "bg-indigo-50 text-indigo-800" : "bg-blue-50 text-blue-800"}`}>
              {level === "mid" ? "중학교 반 · 중등 시정" : "초등 반 · 초등 시정"}
            </p>
          ) : (
            <LevelTabs level={level} hrefs={{ elem: `${basePath}&lv=elem`, mid: `${basePath}&lv=mid` }} suffix=" 시간표" />
          )}
          {otherCount > 0 && (
            <span className="text-xs text-slate-500">
              {level === "mid" ? "초등" : "중등"} 수업 {otherCount}칸은 {level === "mid" ? "초등" : "중등"} 시간표에서 보여요.
            </span>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">칸을 누르면 고칠 수 있어요. 회색 칸은 &lsquo;우선 배정&rsquo; 안내라 예약이 생기지 않아요. 맨 아래 주황 줄은 방과후 수업이에요.</p>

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
                  const cell = shown.filter(
                    (s) => (!isAfterSchool(s) || duringSchool(s, periods)) && s.weekday === d && overlaps(s.startTime, s.endTime, p.startTime, p.endTime),
                  );
                  const picked = preDay === d && prePeriod === p.no;
                  return (
                    <td key={d} className={`p-1 align-top ${picked ? "bg-blue-50" : ""}`}>
                      {cell.map((s) => {
                        if (isAfterSchool(s))
                          return (
                            <div key={s.id} className="mb-1 rounded-lg bg-orange-100 px-2 py-1.5 ring-1 ring-orange-300">
                              <Link href={`/admin/timetable/${s.id}?back=${encodeURIComponent(selfPath)}`} className="block hover:underline">
                                <p className="truncate font-bold text-orange-900">
                                  <span className="mr-1 rounded bg-orange-500 px-1 text-[10px] text-white">방과후</span>
                                  {s.note || "방과후"}
                                </p>
                                <p className="truncate text-[11px] text-slate-600">
                                  {view.kind !== "room" && s.roomId ? `${name(rooms, s.roomId)} · ` : ""}
                                  {afterSchoolWho(s.target)}
                                </p>
                              </Link>
                            </div>
                          );
                        const notice = !s.classId;
                        return (
                          <div
                            key={s.id}
                            className={`mb-1 rounded-lg px-2 py-1.5 ring-1 ${
                              notice ? "bg-slate-50 ring-slate-200" : s.roomId ? "bg-blue-50 ring-blue-200" : "bg-emerald-50 ring-emerald-200"
                            }`}
                          >
                            <Link href={`/admin/timetable/${s.id}?back=${encodeURIComponent(selfPath)}`} className="block hover:underline">
                              <p className={`truncate font-bold ${notice ? "text-slate-600" : "text-blue-900"}`}>{title(s)}</p>
                              {sub(s) && <p className="truncate text-[11px] text-slate-600">{sub(s)}</p>}
                            </Link>
                            <form action={deleteSchedule}>
                              <input type="hidden" name="id" value={s.id} />
                              <input type="hidden" name="returnTo" value={selfPath} />
                              <SubmitButton className="inline-flex items-center text-[11px] font-semibold text-rose-600 hover:underline" pendingText="…" doneText={null}>
                                비우기
                              </SubmitButton>
                            </form>
                          </div>
                        );
                      })}
                      <Link
                        href={`${selfPath}&day=${d}&period=${p.no}#add`}
                        className={`flex items-center justify-center rounded-lg text-slate-300 hover:bg-blue-50 hover:text-blue-700 ${cell.length ? "h-5 text-sm" : "h-12 text-lg"}`}
                        aria-label={`${DAY_LABEL[d]} ${p.label}에 배정`}
                      >
                        +
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t-2 border-orange-200 bg-orange-50/40">
              <td className="px-2 py-2 text-center">
                <b className="text-orange-800">방과후</b>
                <span className="block text-[11px] tabular-nums text-slate-400">
                  {afterSlots[0].startTime}–{afterSlots.at(-1)!.endTime}
                </span>
              </td>
              {DAYS.map((d) => {
                const cell = shown
                  .filter((s) => isAfterSchool(s) && s.weekday === d && !duringSchool(s, periods))
                  .sort((a, b) => a.startTime.localeCompare(b.startTime));
                return (
                  <td key={d} className="p-1 align-top">
                    {cell.map((s) => (
                      <div key={s.id} className="mb-1 rounded-lg bg-orange-100 px-2 py-1.5 ring-1 ring-orange-300">
                        <Link href={`/admin/timetable/${s.id}?back=${encodeURIComponent(selfPath)}`} className="block hover:underline">
                          <p className="truncate font-bold text-orange-900">{s.note || "방과후"}</p>
                          <p className="truncate text-[11px] tabular-nums text-slate-600">
                            {s.startTime}–{s.endTime}
                            {view.kind !== "room" && s.roomId ? ` · ${name(rooms, s.roomId)}` : ""}
                          </p>
                          {afterSchoolWho(s.target) && <p className="truncate text-[11px] text-slate-600">{afterSchoolWho(s.target)}</p>}
                        </Link>
                        <form action={deleteSchedule}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="returnTo" value={selfPath} />
                          <SubmitButton className="inline-flex items-center text-[11px] font-semibold text-rose-600 hover:underline" pendingText="…" doneText={null}>
                            비우기
                          </SubmitButton>
                        </form>
                      </div>
                    ))}
                    <a
                      href="#after"
                      className={`flex items-center justify-center rounded-lg text-orange-300 hover:bg-orange-100 hover:text-orange-700 ${cell.length ? "h-5 text-sm" : "h-12 text-lg"}`}
                      aria-label={`${DAY_LABEL[d]} 방과후 추가`}
                    >
                      +
                    </a>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {/* 배정 폼 */}
      <form key={selfPath} id="add" action={addSchedule} className="scroll-mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">시간표 배정</h2>
        <input type="hidden" name="returnTo" value={selfPath} />
        <input type="hidden" name="level" value={level} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold">
            반
            <select name="classId" defaultValue={view.kind === "class" ? view.id : ""} className="field">
              <option value="">반 없음 (아래 대상 적기)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            반이 아니면 대상
            <input name="target" maxLength={30} placeholder="예: 3·4학년, 중등" className="field" />
          </label>
          <label className="space-y-1 text-sm font-semibold">
            장소
            <select name="roomId" defaultValue={view.kind === "room" ? view.id : ""} className="field">
              <option value="">교실 (특별실 아님)</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-semibold">
            맡는 교사 (비우면 담임)
            <select name="teacherId" defaultValue={view.kind === "teacher" ? view.id : ""} className="field">
              <option value="">담임</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">요일 (여러 개 가능)</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-1.5 rounded-lg px-3 py-2 ring-1 ring-slate-200 has-[:checked]:bg-blue-50 has-[:checked]:ring-blue-400">
                <input type="checkbox" name="weekday" value={d} defaultChecked={preDay === d} />
                {DAY_LABEL[d]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">
            교시 (여러 개 가능){both && <span className="ml-1 font-normal text-slate-500">· 중학교 반을 고르면 중등 시정, 초등 반이면 초등 시정으로 들어가요</span>}
          </legend>
          <div className="flex flex-wrap gap-2">
            {periods.map((p) => (
              <label key={p.no} className="flex items-center gap-1.5 rounded-lg px-3 py-2 ring-1 ring-slate-200 has-[:checked]:bg-blue-50 has-[:checked]:ring-blue-400">
                <input type="checkbox" name="period" value={p.no} defaultChecked={prePeriod === p.no} />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block space-y-1 text-sm font-semibold">
          과목·활동 (선택)
          <input name="note" maxLength={40} placeholder="예: 과학, 체육, 영어" className="field" />
        </label>
        <SubmitButton className="btn-primary w-full" pendingText="배정하는 중" doneText="배정됨">
          배정하기 (매주 반복)
        </SubmitButton>
      </form>

      {/* 방과후 */}
      <section id="after" className="scroll-mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-orange-200">
        <h2 className="text-lg font-bold">
          <span className="mr-2 rounded-md bg-orange-100 px-2 py-0.5 text-sm text-orange-800">방과후</span>방과후 과목 넣기
        </h2>
        <p className="text-sm text-slate-600">
          특별실을 고르면 매주 그 시간이 예약돼서 홈과 특별실 화면에 &lsquo;방과후&rsquo;로 보여요. 넣은 과목 목록은{" "}
          <Link href="/admin#after" className="font-semibold text-blue-700 underline">
            관리 → 방과후 과목
          </Link>
          에서 한눈에 보고 고칠 수 있어요.
        </p>
        <AfterSchoolForm rooms={rooms} periods={elemPeriods} slots={afterSlots} returnTo={selfPath} defaultRoomId={view.kind === "room" ? view.id : null} />
      </section>
    </main>
  );
}
