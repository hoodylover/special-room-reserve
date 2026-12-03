import Link from "next/link";
import { cookies } from "next/headers";
import { LevelTabs } from "@/components/LevelTabs";
import { LEVEL_COOKIE, levelOfTeacher, parseView, periodsFor, scheduleLevel, type Level, type ViewLevel } from "@/lib/level";
import { currentActor } from "@/lib/auth";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SetupNotice } from "@/components/SetupNotice";
import { activeMiddle, afterSchoolSlots, getSchoolSettings, pickPeriod, type PeriodState } from "@/lib/school";
import { load } from "@/lib/store/load";
import { afterSchoolGrade, afterSchoolWho, isAfterSchool } from "@/lib/store/types";
import { duringSchool } from "@/lib/afterSchool";
import { nowTimeInSeoul, overlaps, todayInSeoul, toMinutes, weekdayOf } from "@/lib/time";
import { SUBJECT_BAR, SUBJECT_COLORS, colorIndex, gradeBadge } from "@/lib/subjectColors";
import type { Period, Room, Schedule, SchoolClass, Teacher } from "@/lib/types";

export const dynamic = "force-dynamic";

const DAY_LABEL = ["", "월", "화", "수", "목", "금", "토", "일"];

type Ctx = { rooms: Room[]; classes: SchoolClass[]; teachers: Teacher[] };
const nameOf = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
const subjectOf = (s: Schedule) => s.note || (s.teacherId ? "전담" : "담임 수업");

export default async function NowPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string; period?: string; view?: string; lv?: string }>;
}) {
  const sp = await searchParams;
  const today = todayInSeoul();
  const now = nowTimeInSeoul();
  const todayWd = weekdayOf(today);
  const isSchoolDay = todayWd <= 5;

  const loaded = await load((store) =>
    Promise.all([
      store.listRooms(),
      store.listClasses(),
      store.listTeachers(),
      store.listPeriods(),
      store.listSchedules(),
      getSchoolSettings(),
      cookies().then((c) => c.get(LEVEL_COOKIE)?.value),
      currentActor(),
    ]),
  );
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, classes, teachers, elemPeriods, allSchedules, school, levelCookie, actor] = loaded.data;
  const ctx: Ctx = { rooms, classes, teachers };
  const middle = activeMiddle(school);
  const both = middle.length > 0;
  // 초중등 모드: 초등 | 중등 중 고른 쪽 반·시정으로 본다 (이 기기에서 마지막에 고른 것 기억)
  // 처음엔 들어온 선생님의 학교급(초등·중등)으로, 고른 적이 있으면 그것(쿠키)으로. 초중등(all)은 둘 다 초등 교시 칸에 같이
  const shown: ViewLevel = both
    ? (parseView(sp.lv) ?? parseView(levelCookie) ?? levelOfTeacher(actor.teacher, classes, allSchedules) ?? "elem")
    : "elem";
  const level: Level = shown === "mid" ? "mid" : "elem";
  const periods = periodsFor(level, elemPeriods, middle);
  const schedules =
    both && shown !== "all" ? allSchedules.filter((s) => isAfterSchool(s) || scheduleLevel(s, classes) === level) : allSchedules;

  const elemNow = pickPeriod(elemPeriods, now);
  const midNow = pickPeriod(middle, now);
  const levelNow = level === "mid" ? midNow : elemNow;
  const view = sp.view === "day" ? "day" : "now";
  const chosenDay = Number(sp.day) || (isSchoolDay ? todayWd : 1);
  const wantAfter = sp.period === "after";
  const chosenNo = Number(sp.period) || 0;
  const isLive = !sp.day && !sp.period && isSchoolDay;

  const daySchedules = schedules.filter((s) => s.weekday === chosenDay);
  const afterToday = daySchedules.filter(isAfterSchool).sort((a, b) => a.startTime.localeCompare(b.startTime));
  // 지금 보는 교시 (방과후를 고르면 null)
  const schoolOver = isLive && levelNow.state === "after";
  // 정규 수업이 끝난 뒤: 관리에서 정한 방과후 시간(1부·2부) 중 지금 / 다음
  const afterSt = isLive && elemNow.state === "after" ? pickPeriod(afterSchoolSlots(school, elemPeriods), now) : null;
  const period: Period | null = wantAfter
    ? null
    : (periods.find((p) => p.no === chosenNo) ??
      (isLive && !schoolOver ? levelNow.period : null) ??
      (isLive && schoolOver && afterToday.length ? null : periods[0]) ??
      null);
  const showingAfter = period === null;

  const active = period
    ? daySchedules.filter((s) => !isAfterSchool(s) && overlaps(s.startTime, s.endTime, period.startTime, period.endTime))
    : [];
  const lessons = active
    .filter((s) => s.classId)
    .sort((a, b) => nameOf(classes, a.classId).localeCompare(nameOf(classes, b.classId), "ko", { numeric: true }));
  const notices = active.filter((s) => !s.classId);
  // 방과후: 교시를 보고 있으면 그 시간과 겹치는 것, 방과후를 보고 있으면 그날 전부
  const after = period ? afterToday.filter((s) => overlaps(s.startTime, s.endTime, period.startTime, period.endTime)) : afterToday;

  const qs = (o: { day?: number; period?: number | "after"; view?: string; lv?: ViewLevel }) => {
    const p = new URLSearchParams();
    if (o.day) p.set("day", String(o.day));
    if (o.period) p.set("period", String(o.period));
    if (o.view === "day") p.set("view", "day");
    if (both && sp.lv && !o.lv) p.set("lv", shown);
    if (o.lv) p.set("lv", o.lv);
    const s = p.toString();
    return s ? `/now?${s}` : "/now";
  };

  const inRoom = lessons.filter((s) => s.roomId).length;

  return (
    <main className="space-y-4">
      <LiveRefresh date={today} seconds={60} />
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">지금 전담 수업</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            기초 시간표 기준이에요. 목록에 없는 반은 {level === "mid" ? "교실 수업" : "담임 수업"}이에요.
          </p>
        </div>
        {both && (
          <LevelTabs
            level={shown}
            hrefs={{
              elem: qs({ day: sp.day ? chosenDay : undefined, view, lv: "elem" }),
              mid: qs({ day: sp.day ? chosenDay : undefined, view, lv: "mid" }),
              all: qs({ day: sp.day ? chosenDay : undefined, view, lv: "all" }),
            }}
            className="ml-auto"
          />
        )}
        <nav className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 text-sm font-bold" aria-label="보기 방식">
          <Link
            href={qs({ day: sp.day ? chosenDay : undefined, period: sp.period ? (wantAfter ? "after" : chosenNo) : undefined })}
            className={`rounded-lg px-3 py-1.5 text-center ${view === "now" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
          >
            교시별 카드
          </Link>
          <Link
            href={qs({ day: sp.day ? chosenDay : undefined, view: "day" })}
            className={`rounded-lg px-3 py-1.5 text-center ${view === "day" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
          >
            하루 한눈에
          </Link>
        </nav>
      </header>

      {/* 지금 몇 교시인지 크게 */}
      {isSchoolDay ? (
        <section className={`grid gap-2 ${both ? "grid-cols-2" : ""}`} aria-label="지금 교시">
          <NowBanner label={both ? "초등" : null} st={elemNow} now={now} tone="elem" afterSt={afterSt} afterNow={afterSt ? afterToday.filter((s) => s.startTime <= now && now < s.endTime) : []} />
          {both && <NowBanner label="중등" st={midNow} now={now} tone="mid" afterNow={[]} />}
        </section>
      ) : (
        <p className="rounded-2xl bg-blue-900 px-4 py-3 text-sm font-medium text-white">
          오늘은 수업이 없는 날이에요. 아래에서 요일과 교시를 골라 볼 수 있어요.
        </p>
      )}

      {/* 요일·교시 고르기 */}
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((d) => (
            <Link
              key={d}
              href={qs({ day: d, period: view === "now" ? (showingAfter ? "after" : period?.no) : undefined, view })}
              className={`btn-sm min-w-11 ${d === chosenDay ? "bg-blue-900 text-white" : "ring-1 ring-slate-200"}`}
            >
              {DAY_LABEL[d]}
              {d === todayWd && <span className="ml-1 size-1.5 rounded-full bg-emerald-400" aria-label="오늘" />}
            </Link>
          ))}
          {!isLive && isSchoolDay && (
            <Link href={view === "day" ? "/now?view=day" : "/now"} className="btn-sm ml-auto bg-emerald-600 text-white">
              지금으로
            </Link>
          )}
        </div>
        {view === "now" && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {periods.map((p) => {
              const on = p.no === period?.no;
              const mid = level === "mid";
              const live = isLive && levelNow.state === "in" && levelNow.period?.no === p.no && chosenDay === todayWd;
              return (
                <Link
                  key={p.no}
                  href={qs({ day: chosenDay, period: p.no })}
                  className={`flex min-w-16 shrink-0 flex-col items-center rounded-xl px-2.5 py-1.5 text-sm font-bold ring-1 ${
                    on ? (mid ? "bg-indigo-700 text-white ring-indigo-700" : "bg-blue-700 text-white ring-blue-700") : "ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <span>
                    {p.no}교시{live && <span className="ml-1 text-[10px] text-emerald-300">●</span>}
                  </span>
                  <span className={`text-[11px] font-medium tabular-nums ${on ? "text-white/75" : "text-slate-400"}`}>{p.startTime}</span>
                </Link>
              );
            })}
            {afterToday.length > 0 && (
              <Link
                href={qs({ day: chosenDay, period: "after" })}
                className={`flex min-w-16 shrink-0 flex-col items-center rounded-xl px-2.5 py-1.5 text-sm font-bold ring-1 ${
                  showingAfter ? "bg-orange-500 text-white ring-orange-500" : "text-orange-700 ring-orange-200 hover:bg-orange-50"
                }`}
              >
                <span>방과후</span>
                <span className={`text-[11px] font-medium ${showingAfter ? "text-orange-100" : "text-orange-400"}`}>{afterToday.length}개</span>
              </Link>
            )}
          </div>
        )}
      </div>

      {schedules.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
          아직 기초 시간표가 없어요. 관리 → 시간표 파일로 세팅에서 올려 주세요.
        </p>
      ) : view === "day" ? (
        <DayGrid
          day={chosenDay}
          periods={periods}
          middle={both && level === "elem" ? middle : []}
          all={shown === "all"}
          level={level}
          list={daySchedules}
          after={afterToday}
          ctx={ctx}
          livePeriod={isLive && chosenDay === todayWd && levelNow.state === "in" ? levelNow.period?.no ?? null : null}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-extrabold">
              {showingAfter ? (
                <>
                  {DAY_LABEL[chosenDay]}요일 <span className="text-orange-600">방과후</span>
                </>
              ) : (
                period && (
                  <>
                    {DAY_LABEL[chosenDay]}요일 {both && shown !== "all" && <span className="text-slate-500">{level === "mid" ? "중등" : "초등"}</span>}{" "}
                    <span className={level === "mid" ? "text-indigo-700" : "text-blue-700"}>{period.label}</span>{" "}
                    <span className="text-base font-semibold text-slate-500 tabular-nums">
                      {period.startTime}–{period.endTime}
                    </span>
                  </>
                )
              )}
            </h2>
            {!showingAfter && lessons.length > 0 && (
              <p className="flex gap-1.5 text-xs font-bold">
                <span className="rounded-full bg-blue-900 px-2.5 py-1 text-white">{level === "mid" ? "수업" : "전담"} {lessons.length}반</span>
                <span className="rounded-full bg-blue-100 px-2.5 py-1 text-blue-800">특별실 {inRoom}</span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">교실 {lessons.length - inRoom}</span>
              </p>
            )}
          </div>

          {notices.length > 0 && (
            <ul className="flex flex-wrap gap-2 rounded-2xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200">
              <li className="font-bold text-amber-800">우선 배정</li>
              {notices.map((s) => (
                <li key={s.id} className="rounded-lg bg-white px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200">
                  {s.roomId ? nameOf(rooms, s.roomId) : s.place} → {s.target}
                  {s.note && s.note !== "우선 배정" ? <span className="font-normal text-amber-700"> ({s.note})</span> : ""}
                </li>
              ))}
            </ul>
          )}

          {!showingAfter && lessons.length === 0 && notices.length === 0 && after.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">이 시간에는 전담 수업이 없어요.</p>
          )}

          {lessons.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:gap-2.5 md:grid-cols-3">
              {lessons.map((s) => (
                <LessonCard key={s.id} s={s} ctx={ctx} />
              ))}
            </ul>
          )}

          {after.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-orange-700">방과후 ({after.length})</h3>
              <ul className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 md:grid-cols-3">
                {after.map((s) => (
                  <AfterCard key={s.id} s={s} ctx={ctx} live={isLive && chosenDay === todayWd && s.startTime <= now && now < s.endTime} />
                ))}
              </ul>
            </section>
          )}
          {showingAfter && after.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">이 요일에는 방과후 수업이 없어요.</p>
          )}
        </>
      )}
    </main>
  );
}

/** 지금 교시를 큰 글씨로. 수업 중이면 남은 시간 막대 */
function NowBanner({
  label,
  st,
  now,
  tone,
  afterNow,
  afterSt = null,
}: {
  label: string | null;
  st: PeriodState;
  now: string;
  tone: "elem" | "mid";
  afterNow: Schedule[];
  afterSt?: PeriodState | null;
}) {
  const bg =
    tone === "mid"
      ? "bg-gradient-to-br from-slate-700 to-slate-900"
      : afterSt?.period
        ? "bg-gradient-to-br from-orange-600 to-amber-700"
        : "bg-gradient-to-br from-blue-600 to-blue-800";
  const p = st.period;
  let big = "";
  let sub = "";
  let pct = 0;
  if (st.state === "in" && p) {
    big = p.label;
    sub = `수업 중 · ${st.left}분 남음`;
    const len = toMinutes(p.endTime) - toMinutes(p.startTime);
    pct = Math.round(((len - st.left) / len) * 100);
  } else if ((st.state === "break" || st.state === "before") && p) {
    big = st.state === "break" ? "쉬는 시간" : "수업 전";
    sub = `${st.left}분 뒤 ${p.label} 시작`;
  } else if (afterSt?.period && afterSt.state === "in") {
    const ap = afterSt.period;
    big = ap.label;
    sub = `${ap.startTime}–${ap.endTime} · ${afterSt.left}분 남음` + (afterNow.length ? ` · ${afterNames(afterNow)}` : "");
    const len = toMinutes(ap.endTime) - toMinutes(ap.startTime);
    pct = Math.round(((len - afterSt.left) / len) * 100);
  } else if (afterSt?.period) {
    big = "쉬는 시간";
    sub = `${afterSt.left}분 뒤 ${afterSt.period.label} 시작`;
  } else {
    big = afterNow.length ? "방과후" : "수업 끝";
    sub = afterNow.length ? `지금 ${afterNames(afterNow)}` : "오늘 정규 수업이 끝났어요";
  }
  return (
    <div className={`rounded-2xl px-4 py-3 text-white shadow-sm ${bg}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold tracking-wide text-white/70">
          {label ? `${label} · ` : ""}
          <span className={label ? "hidden sm:inline" : ""}>지금 </span>
          {now}
        </p>
        {p && (
          <p className="hidden text-sm font-semibold tabular-nums text-white/80 min-[480px]:block">
            {p.startTime}–{p.endTime}
          </p>
        )}
      </div>
      <p className="mt-0.5 text-2xl font-black tracking-tight sm:text-3xl">{big}</p>
      <p className="text-xs font-semibold text-white/85 sm:text-sm">{sub}</p>
      {(st.state === "in" || afterSt?.state === "in") && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
          <div className="h-full rounded-full bg-emerald-300" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function LessonCard({ s, ctx }: { s: Schedule; ctx: Ctx }) {
  const cls = nameOf(ctx.classes, s.classId);
  const teacher = nameOf(ctx.teachers, s.teacherId);
  const subject = subjectOf(s);
  const ci = colorIndex(subject);
  const room = s.roomId ? nameOf(ctx.rooms, s.roomId) : s.place || "교실";
  return (
    <li className="relative overflow-hidden rounded-2xl bg-white p-3 pl-4 shadow-sm ring-1 ring-slate-200">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${SUBJECT_BAR[ci]}`} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <span className={`shrink-0 rounded-lg px-2 py-1 text-lg font-black leading-none sm:px-2.5 sm:text-xl ${gradeBadge(cls)}`}>{cls}</span>
        <span
          className={`min-w-0 truncate rounded-full px-2 py-1 text-xs font-bold sm:px-2.5 sm:text-sm ${
            s.roomId ? "bg-blue-900 text-white" : "bg-blue-50 text-blue-900"
          }`}
          title={room}
        >
          {s.roomId ? "📍 " : "🏫 "}
          {room}
        </span>
      </div>
      <p className={`mt-2 inline-block max-w-full truncate rounded-lg px-2 py-0.5 text-base font-extrabold sm:text-lg ring-1 ring-inset ${SUBJECT_COLORS[ci]}`}>{subject}</p>
      <p className="mt-1 truncate text-xs font-medium text-slate-600 sm:text-sm">{teacher ? `${teacher} 선생님` : "담임 선생님"}</p>
    </li>
  );
}

/** 방과후 과목 이름 몇 개 ("로봇 코딩, 바이올린 외 1") */
function afterNames(list: Schedule[]) {
  const names = [...new Set(list.map((s) => s.note || "방과후"))];
  return names.slice(0, 2).join(", ") + (names.length > 2 ? ` 외 ${names.length - 2}` : "");
}

function AfterCard({ s, ctx, live }: { s: Schedule; ctx: Ctx; live: boolean }) {
  const room = s.roomId ? nameOf(ctx.rooms, s.roomId) : s.place || "교실";
  const who = afterSchoolWho(s.target);
  return (
    <li className="rounded-2xl bg-orange-50 p-3 shadow-sm ring-1 ring-orange-200">
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-lg bg-orange-500 px-2 py-1 text-xs font-black text-white">방과후{live ? " · 지금" : ""}</span>
        <span className="truncate rounded-full bg-white px-2.5 py-1 text-sm font-bold text-orange-800 ring-1 ring-orange-200">📍 {room}</span>
      </div>
      <p className="mt-2 text-lg font-extrabold text-orange-950">{s.note || "방과후 수업"}</p>
      <p className="text-sm font-semibold tabular-nums text-orange-800">
        {s.startTime}–{s.endTime}
        {who ? <span className="font-medium text-orange-700"> · {who}</span> : null}
      </p>
    </li>
  );
}

/** 하루 한눈에: 줄 = 교시, 칸 = 장소 (그날 쓰는 특별실 + 교실) */
function DayGrid({
  day,
  periods,
  middle,
  level,
  all = false,
  list,
  after,
  ctx,
  livePeriod,
}: {
  day: number;
  periods: Period[];
  middle: Period[];
  level: Level;
  all?: boolean;
  list: Schedule[];
  after: Schedule[];
  ctx: Ctx;
  livePeriod: number | null;
}) {
  // 5·6교시처럼 정규 교시에 하는 방과후는 표 안에, 정규 수업이 끝난 뒤 방과후는 표 아래에
  const regular = list.filter((s) => !isAfterSchool(s) || duringSchool(s, periods));
  const afterOnly = after.filter((s) => !duringSchool(s, periods));
  const usedRooms = ctx.rooms.filter((r) => regular.some((s) => s.roomId === r.id));
  const hasClassroom = regular.some((s) => (s.classId || isAfterSchool(s)) && !s.roomId);
  const cols: { key: string; label: string; match: (s: Schedule) => boolean }[] = [
    ...usedRooms.map((r) => ({ key: `r${r.id}`, label: r.name, match: (s: Schedule) => s.roomId === r.id })),
    ...(hasClassroom ? [{ key: "class", label: "교실", match: (s: Schedule) => !s.roomId && (s.classId !== null || isAfterSchool(s)) }] : []),
  ];
  if (cols.length === 0 && after.length === 0)
    return <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">{DAY_LABEL[day]}요일에는 전담 수업이 없어요.</p>;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: `${6 + cols.length * 6.25}rem` }}>
          <colgroup>
            <col style={{ width: "6rem" }} />
            {cols.map((c) => (
              <col key={c.key} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-600">
              <th className="sticky left-0 z-10 w-24 bg-slate-50 px-2 py-2 text-left">{DAY_LABEL[day]}요일</th>
              {cols.map((c) => (
                <th key={c.key} className="truncate px-1 py-2 font-bold">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => {
              const live = p.no === livePeriod;
              const mid = middle.find((m) => m.no === p.no);
              return (
                <tr key={p.no} className={`border-t border-slate-100 ${live ? "bg-blue-50" : ""}`}>
                  <th className={`sticky left-0 z-10 px-2 py-1.5 text-left align-top ${live ? "bg-blue-100" : "bg-white"}`}>
                    <Link href={`/now?day=${day}&period=${p.no}${all ? "&lv=all" : level === "mid" ? "&lv=mid" : ""}`} className="block hover:underline">
                      <span className="flex items-center gap-1 font-extrabold">
                        {p.label}
                        {live && <span className="rounded bg-blue-700 px-1 text-[10px] text-white">지금</span>}
                      </span>
                      <span className="block text-[11px] font-medium tabular-nums text-slate-500">
                        {p.startTime}–{p.endTime}
                      </span>
                      {mid && (
                        <span className="block text-[10px] font-medium tabular-nums text-indigo-500">
                          중 {mid.startTime}–{mid.endTime}
                        </span>
                      )}
                    </Link>
                  </th>
                  {cols.map((c) => {
                    const cell = regular
                      .filter((s) => c.match(s) && overlaps(s.startTime, s.endTime, p.startTime, p.endTime))
                      .sort((a, b) => nameOf(ctx.classes, a.classId).localeCompare(nameOf(ctx.classes, b.classId), "ko", { numeric: true }));
                    return (
                      <td key={c.key} className="p-1 align-top">
                        {cell.map((s) => {
                          if (isAfterSchool(s))
                            return (
                              <p key={s.id} className="mb-1 rounded-md bg-orange-100 px-1.5 py-1 ring-1 ring-inset ring-orange-300">
                                <b className="block truncate text-[13px] leading-tight text-orange-900">{s.note || "방과후"}</b>
                                <span className="block truncate text-[11px] font-semibold leading-tight text-orange-700">방과후{afterSchoolGrade(s.target) && ` · ${afterSchoolGrade(s.target)}`}</span>
                              </p>
                            );
                          if (!s.classId)
                            return (
                              <p key={s.id} className="mb-1 truncate rounded-md bg-amber-50 px-1.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                                우선 {s.target}
                              </p>
                            );
                          const subject = subjectOf(s);
                          return (
                            <p key={s.id} className={`mb-1 rounded-md px-1.5 py-1 ring-1 ring-inset ${SUBJECT_COLORS[colorIndex(subject)]}`}>
                              <b className="block text-[13px] leading-tight">{nameOf(ctx.classes, s.classId)}</b>
                              <span className="block truncate text-[11px] font-semibold leading-tight">{subject}</span>
                            </p>
                          );
                        })}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {afterOnly.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-orange-700">방과후 ({afterOnly.length})</h3>
          <ul className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 md:grid-cols-3">
            {afterOnly.map((s) => (
              <AfterCard key={s.id} s={s} ctx={ctx} live={false} />
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-slate-500">교시를 누르면 그 교시 카드로 크게 볼 수 있어요. 같은 과목은 같은 색이에요.</p>
    </div>
  );
}
