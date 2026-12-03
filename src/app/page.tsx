import Link from "next/link";
import { cookies } from "next/headers";
import { changeStatus } from "./actions";
import { Dashboard, type WidgetView } from "@/components/Dashboard";
import { DatePicker } from "@/components/DatePicker";
import { DayDialog } from "@/components/DayDialog";
import { FitGrid } from "@/components/FitGrid";
import { LiveRefresh } from "@/components/LiveRefresh";
import { MemoBoard } from "@/components/MemoBoard";
import { MyAlerts } from "@/components/MyAlerts";
import { SharedRooms } from "@/components/SharedRooms";
import { SetupNotice } from "@/components/SetupNotice";
import { StatusBadge } from "@/components/StatusBadge";
import { SubmitButton } from "@/components/SubmitButton";
import { COOKIE, parseLayout, type WidgetId } from "@/lib/dashboard";
import { canManage, currentActor, type Actor } from "@/lib/auth";
import { eventsOn, getCalendar, rangeLabel, upcoming, type CalendarEvent } from "@/lib/calendar";
import { ensureScheduled } from "@/lib/schedule";
import { activeMiddle, afterSchoolSlots, getSchoolSettings, pickPeriod, sharedRooms, type PeriodState } from "@/lib/school";
import { LEVEL_COOKIE, levelOfTeacher, parseView, scheduleLevel } from "@/lib/level";
import { effectiveStatus, roomNow } from "@/lib/status";
import { load } from "@/lib/store/load";
import { afterSchoolWho, isAfterSchool } from "@/lib/store/types";
import { SUBJECT_COLORS, colorIndex, gradeBadge } from "@/lib/subjectColors";
import { formatClock, formatDateKo, isValidDate, nowTimeInSeoul, overlaps, shiftDate, todayInSeoul, toMinutes, weekdayOf } from "@/lib/time";
import type { Memo, Period, Reservation, Room, Schedule, SchoolClass, Teacher } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; notice?: string }>;
}) {
  const sp = await searchParams;
  const today = todayInSeoul();
  const date = isValidDate(sp.date) ? sp.date : today;
  const isToday = date === today;
  const now = nowTimeInSeoul();

  const loaded = await load(async (store) => {
    await ensureScheduled(date);
    // 메모 테이블이 아직 없어도(마이그레이션 전) 홈은 그대로 보이게
    const memos = store.listMemos(40).then(
      (m) => ({ ok: true as const, list: m }),
      (err) => {
        console.error("[memos]", err);
        return { ok: false as const, list: [] as Memo[] };
      },
    );
    return Promise.all([
      store.listRooms(),
      store.listReservations(date),
      currentActor(),
      store.listPeriods(),
      store.listSchedules(),
      getSchoolSettings(),
      memos,
      store.listClasses(),
      store.listTeachers(),
      cookies().then((c) => c.get(COOKIE)?.value),
      getCalendar(),
      cookies().then((c) => c.get(LEVEL_COOKIE)?.value),
    ]);
  });
  if (!loaded.ok) {
    return (
      <main className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">특별실 현황</h1>
        <SetupNotice problem={loaded.problem} />
      </main>
    );
  }
  const [rooms, reservations, actor, periods, schedules, school, memos, classes, teachers, layoutCookie, calendar, levelCookie] = loaded.data;
  // 학사일정: 보는 날의 일정, 없으면 2주 안의 다음 일정 한 줄
  const dayEvents = eventsOn(calendar, date);
  const nextEvent = dayEvents.length === 0 ? (upcoming(calendar, date, 14).find((e) => e.from > date) ?? null) : null;
  const weekday = weekdayOf(date);
  const shared = sharedRooms(school, rooms);
  const both = school.mode === "both";
  // 초중등 모드: '지금 전담 수업' 위젯은 이 기기에서 고른 학교급 → 들어온 선생님의 학교급 → 둘 다
  const view = both ? (parseView(levelCookie) ?? levelOfTeacher(actor.teacher, classes, schedules) ?? "all") : "elem";
  const notices = schedules.filter((s) => s.weekday === weekday && !s.classId && !s.target.startsWith("방과후") && s.roomId);
  const returnTo = isToday ? "/" : `/?date=${date}`;
  const byRoom = new Map<number, Reservation[]>();
  for (const r of reservations) byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), r]);
  const signedIn = Boolean(actor.teacher || actor.isAdmin);
  const schoolDay = isToday && weekday <= 5;
  const elemNow = pickPeriod(periods, now);
  // 정규 수업이 끝나면 방과후 시간(관리에서 정한 1부·2부)으로 본다
  const afterNow = elemNow.state === "after" ? pickPeriod(afterSchoolSlots(school, periods), now) : null;
  // 홈 메모 패드에는 공유 메모만 (공지사항은 공유 사항 탭에, 홈에는 최근 공지 한 줄)
  const memoList = memos.list.filter((m) => m.kind !== "notice");
  // 특별실 칸의 교시 막대: 정규 교시 + 방과후(마지막 교시 뒤 ~ 밤까지 한 칸)
  const slots: Slot[] = [
    ...periods.map((p) => ({ label: String(p.no), start: p.startTime, end: p.endTime })),
    ...(periods.length > 0 ? [{ label: "방과후", start: periods.at(-1)!.endTime, end: "23:59", wide: true }] : []),
  ];

  const noRooms = (
    <p className="grid h-full place-items-center p-4 text-center text-sm text-slate-500">
      <span>
        등록된 특별실이 없어요. <Link href="/admin" className="font-semibold text-blue-700 underline">관리</Link>에서 추가해 주세요.
      </span>
    </p>
  );

  const widgets: Record<WidgetId, WidgetView> = {
    bell: {
      title: "지금 교시",
      bare: true,
      node: schoolDay && periods.length > 0 ? (
        <BellCard
          elem={elemNow}
          after={afterNow}
          afterNames={
            afterNow?.period
              ? schedules
                  .filter((s) => s.weekday === weekday && isAfterSchool(s) && overlaps(s.startTime, s.endTime, afterNow.period!.startTime, afterNow.period!.endTime))
                  .map((s) => s.note || "방과후")
              : []
          }
          mid={both ? pickPeriod(school.middle, now) : null}
          now={now}
        />
      ) : (
        <Link href="/now" className="flex h-full flex-col justify-center bg-gradient-to-br from-blue-600 to-blue-800 px-4 py-3 text-white">
          <span className="text-xs font-bold text-white/70">{isToday ? `지금 ${now}` : formatDateKo(date)}</span>
          <b className="text-xl font-black">{isToday ? "오늘은 수업 없는 날" : "다른 날을 보는 중"}</b>
          <span className="text-xs font-semibold text-white/80">지금 전담 수업 →</span>
        </Link>
      ),
    },
    rooms: {
      title: (
        <>
          특별실 현황 {isToday && <span className="text-xs font-semibold text-slate-400">지금 {now}</span>}
        </>
      ),
      aside: (
        <DatePicker
          date={date}
          label={`${formatDateKo(date)}${isToday ? " · 오늘" : ""}`}
          prev={shiftDate(date, -1)}
          next={shiftDate(date, 1)}
          today={today}
        />
      ),
      node:
        rooms.length === 0 ? (
          noRooms
        ) : (
          <FitGrid minW={120} minH={56} phoneH={96} aspect={1.9}>
            {rooms.map((room) => (
              <RoomDayTile
                key={room.id}
                room={room}
                list={byRoom.get(room.id) ?? []}
                date={date}
                today={today}
                now={now}
                isToday={isToday}
                slots={slots}
                actor={actor}
              />
            ))}
          </FitGrid>
        ),
    },
    lessons: {
      title: "지금 전담 수업",
      link: { href: "/now", label: "크게 보기 →" },
      node: (
        <NowLessons
          period={schoolDay && view !== "mid" && elemNow.state !== "after" ? elemNow.period : null}
          mid={schoolDay && both && view !== "elem" ? pickPeriod(activeMiddle(school), now) : null}
          after={schoolDay && afterNow && afterNow.state !== "after" ? afterNow : null}
          state={elemNow.state}
          schedules={schedules.filter(
            (s) => s.weekday === weekday && (view === "all" || isAfterSchool(s) || scheduleLevel(s, classes) === view),
          )}
          rooms={rooms}
          classes={classes}
          teachers={teachers}
          hasTimetable={schedules.length > 0}
        />
      ),
    },
    shared: {
      title: (
        <>
          <span className="rounded-md bg-amber-500 px-1.5 py-0.5 text-xs text-white">공용</span>
          같이 쓰는 공간 {isToday ? "오늘" : ""}
        </>
      ),
      tone: "ring-amber-200",
      node:
        shared.length === 0 ? (
          <p className="grid h-full place-items-center text-center text-sm text-slate-500">
            <span>
              같이 쓰는 공간이 정해지지 않았어요. <Link href="/admin" className="font-semibold text-blue-700 underline">관리</Link>에서 고를 수 있어요.
            </span>
          </p>
        ) : (
          <SharedRooms
            bare
            rooms={shared}
            byRoom={byRoom}
            notices={notices}
            periods={periods}
            middle={both ? school.middle : []}
            date={date}
            isToday={isToday}
            now={now}
          />
        ),
    },
    memos: {
      title: (
        <>
          📝 메모 패드 <span className="text-xs font-semibold text-slate-400">{memoList.length > 0 && `${memoList.length}장`}</span>
        </>
      ),
      link: { href: "/board", label: "공유 사항 →" },
      node: (
        <MemoBoard
          bare
          memos={memoList}
          latestNotice={memos.list.find((m) => m.kind === "notice") ?? null}
          rooms={rooms}
          actor={actor}
          returnTo={returnTo}
          broken={!memos.ok}
        />
      ),
    },
  };

  return (
    <main>
      <LiveRefresh date={date} />
      {actor.teacher && (
        <div className="mb-3">
          <MyAlerts />
        </div>
      )}
      <Dashboard
        initial={parseLayout(layoutCookie)}
        widgets={widgets}
        head={
          <>
            <h1 className="text-2xl font-extrabold tracking-tight">특별실 현황</h1>
            {dayEvents.length > 0 || nextEvent ? (
              <CalendarLine events={dayEvents} next={nextEvent} isToday={isToday} />
            ) : (
              <p className="mt-0.5 hidden text-sm text-slate-500 sm:block">빈 특별실을 누르면 바로 쓸 수 있어요.</p>
            )}
          </>
        }
        actions={
          <>
            <Link href="/now" className="btn-secondary text-blue-800 ring-blue-200 hover:bg-blue-50">
              지금 전담 수업
            </Link>
            <Link href={signedIn ? `/reservations/new?date=${date}` : `/login?next=/reservations/new?date=${date}`} className="btn-primary">
              + 예약
            </Link>
          </>
        }
      />
    </main>
  );
}

/** 홈 제목 밑 한 줄: 학사일정 (시험·행사) */
function CalendarLine({ events, next, isToday }: { events: CalendarEvent[]; next: CalendarEvent | null; isToday: boolean }) {
  if (events.length > 0) {
    const e = events[0];
    return (
      <p
        className={`mt-1 inline-flex max-w-full items-center gap-1.5 truncate rounded-lg px-2 py-0.5 text-sm font-bold ring-1 ${
          e.kind === "block" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200"
        }`}
      >
        📅 {isToday ? "오늘" : "이날"} {events.map((x) => x.label).join(", ")}
        <span className="font-semibold opacity-80">· {e.kind === "block" ? "새 예약 막힘" : "예약 전 확인"}</span>
      </p>
    );
  }
  if (!next) return null;
  return (
    <p className="mt-1 truncate text-sm font-semibold text-slate-500">
      📅 다가오는 일정: {next.label} {rangeLabel(next)}
      {next.kind === "block" && <span className="text-rose-700"> · 예약 막힘</span>}
    </p>
  );
}

/** 지금 몇 교시인지 크게 (초중등 모드면 중등도 나란히) */
function BellCard({
  elem,
  after,
  afterNames,
  mid,
  now,
}: {
  elem: PeriodState;
  after: PeriodState | null;
  afterNames: string[];
  mid: PeriodState | null;
  now: string;
}) {
  // 초등 정규 수업이 끝났고 방과후 시간이 남았으면 방과후로 보여 준다
  const afterTime = after && after.state !== "after";
  const items = [
    {
      label: mid ? "초등" : "지금",
      st: after && after.state !== "after" ? after : elem,
      isAfter: Boolean(afterTime),
      bg: afterTime ? "from-orange-600 to-amber-700" : "from-blue-600 to-blue-800",
    },
    ...(mid ? [{ label: "중등", st: mid, isAfter: false, bg: "from-slate-700 to-slate-900" }] : []),
  ];
  return (
    <Link href="/now" className="flex h-full">
      {items.map(({ label, st, isAfter, bg }) => {
        const p = st.period;
        let big = "수업 끝";
        let sub = after && !isAfter && label !== "중등" ? "오늘 방과후까지 끝났어요" : "오늘 정규 수업이 끝났어요";
        let pct = 0;
        if (st.state === "in" && p) {
          big = p.label;
          sub = `${st.left}분 남음 · ${p.startTime}–${p.endTime}`;
          // 방과후 시간이면 시간 대신 하는 과목 이름을 먼저
          if (isAfter && afterNames.length) sub = `${afterNames.slice(0, 2).join(", ")}${afterNames.length > 2 ? ` 외 ${afterNames.length - 2}` : ""} · ${st.left}분 남음`;
          const len = toMinutes(p.endTime) - toMinutes(p.startTime);
          pct = Math.round(((len - st.left) / len) * 100);
        } else if ((st.state === "break" || st.state === "before") && p) {
          big = st.state === "break" || isAfter ? "쉬는 시간" : "수업 전";
          sub = `${st.left}분 뒤 ${p.label}` + (isAfter && afterNames.length ? ` · ${afterNames[0]}${afterNames.length > 1 ? ` 외 ${afterNames.length - 1}` : ""}` : "");
        }
        return (
          <span key={label} className={`flex min-w-0 flex-1 flex-col justify-center bg-gradient-to-br px-3 py-2 text-white @md:px-4 ${bg}`}>
            <span className="text-xs font-bold text-white/70">
              {label} · {now}
            </span>
            <b className="truncate text-lg font-black tracking-tight @xs:text-xl @md:text-2xl">{big}</b>
            <span className="truncate text-xs font-semibold text-white/85">{sub}</span>
            {st.state === "in" && (
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
                <span className="block h-full rounded-full bg-emerald-300" style={{ width: `${pct}%` }} />
              </span>
            )}
          </span>
        );
      })}
    </Link>
  );
}

/** 지금(또는 다음) 교시의 전담 수업을 작은 카드로 */
function NowLessons({
  period,
  mid,
  after,
  state,
  schedules,
  rooms,
  classes,
  teachers,
  hasTimetable,
}: {
  period: Period | null;
  mid: PeriodState | null; // 초중등 모드: 중등 시정의 지금 교시 (중학교 반은 이 교시로)
  after: PeriodState | null; // 정규 수업이 끝난 뒤 방과후 시간
  state: PeriodState["state"];
  schedules: Schedule[];
  rooms: Room[];
  classes: SchoolClass[];
  teachers: Teacher[];
  hasTimetable: boolean;
}) {
  const nameOf = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
  const empty = (text: string) => <p className="grid h-full place-items-center text-center text-sm text-slate-500">{text}</p>;
  if (!hasTimetable) return empty("아직 기초 시간표가 없어요. 관리 → 시간표 파일로 세팅에서 올려 주세요.");
  const midPeriod = mid && mid.state !== "after" ? mid.period : null;
  if (!period && !midPeriod && after?.period) {
    // 방과후 시간: 그 시간에 하는 방과후 수업
    const slot = after.period;
    const list = schedules
      .filter((s) => isAfterSchool(s) && overlaps(s.startTime, s.endTime, slot.startTime, slot.endTime))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return (
      <div className="flex h-full flex-col gap-2">
        <p className="shrink-0 text-sm font-bold">
          <span className="text-orange-700">{slot.label}</span>
          {after.state !== "in" && <span className="text-slate-500"> (다음)</span>}{" "}
          <span className="font-semibold tabular-nums text-slate-400">
            {slot.startTime}–{slot.endTime}
          </span>
        </p>
        {list.length === 0 ? (
          <p className="text-sm text-slate-500">
            이 시간에는 방과후 과목이 없어요.{" "}
            <Link href="/admin#after" className="font-semibold text-orange-700 underline">
              방과후 과목 넣기
            </Link>
          </p>
        ) : (
          <FitGrid minW={130} minH={34} phoneH={50} aspect={3.6} maxCols={4} gap={6} className="flex-1">
            {list.map((s) => (
              <div key={s.id} className="fit-row flex items-center gap-2 overflow-hidden rounded-xl bg-orange-50 px-1.5 ring-1 ring-orange-200">
                <span className="shrink-0 rounded-lg bg-orange-500 px-1.5 py-1 text-xs font-black leading-none text-white">방과후</span>
                <span className="min-w-0 flex-1">
                  <b className="t-keep block truncate text-orange-950">{s.note || "방과후 수업"}</b>
                  <span className="t-sub block truncate text-slate-500">
                    {s.roomId ? "📍" : "🏫"} {s.roomId ? nameOf(rooms, s.roomId) : s.place || "교실"}
                    {afterSchoolWho(s.target) && ` · ${afterSchoolWho(s.target)}`} · {s.startTime}–{s.endTime}
                  </span>
                </span>
              </div>
            ))}
          </FitGrid>
        )}
      </div>
    );
  }
  if (!period && !midPeriod) return empty("지금은 정규 수업 시간이 아니에요.");
  // 5·6교시처럼 정규 교시에 하는 방과후
  const slot = period ?? midPeriod!;
  const afterIn = schedules.filter((s) => isAfterSchool(s) && overlaps(s.startTime, s.endTime, slot.startTime, slot.endTime));
  // 초중등 모드: 초등 반은 초등 교시, 중학교 반은 중등 교시와 겹치는 수업
  const lessons = schedules
    .filter((s) => {
      if (!s.classId || isAfterSchool(s)) return false;
      const p = mid && scheduleLevel(s, classes) === "mid" ? midPeriod : period;
      return p ? overlaps(s.startTime, s.endTime, p.startTime, p.endTime) : false;
    })
    .sort((a, b) => nameOf(classes, a.classId).localeCompare(nameOf(classes, b.classId), "ko", { numeric: true }));
  return (
    <div className="flex h-full flex-col gap-2">
      <p className="shrink-0 text-sm font-bold">
        {period && (
          <>
            {mid && <span className="text-slate-500">초 </span>}
            <span className="text-blue-700">{period.label}</span>
            {state !== "in" && <span className="text-slate-500"> (다음)</span>}{" "}
            <span className="font-semibold tabular-nums text-slate-400">
              {period.startTime}–{period.endTime}
            </span>
          </>
        )}
        {midPeriod && (
          <>
            {period && <span className="text-slate-300"> · </span>}
            <span className="text-slate-500">중 </span>
            <span className="text-indigo-700">{midPeriod.label}</span>
            {mid!.state !== "in" && <span className="text-slate-500"> (다음)</span>}{" "}
            <span className="font-semibold tabular-nums text-slate-400">
              {midPeriod.startTime}–{midPeriod.endTime}
            </span>
          </>
        )}
        {lessons.length > 0 && <span className="ml-1 rounded-full bg-blue-900 px-2 py-0.5 text-xs text-white">{lessons.length}반</span>}
      </p>
      {lessons.length === 0 && afterIn.length === 0 ? (
        <p className="text-sm text-slate-500">이 시간에는 전담 수업이 없어요.</p>
      ) : (
        <FitGrid minW={130} minH={34} phoneH={50} aspect={3.6} maxCols={4} gap={6} className="flex-1">
          {afterIn.map((s) => (
            <div key={s.id} className="fit-row flex items-center gap-2 overflow-hidden rounded-xl bg-orange-50 px-1.5 ring-1 ring-orange-200">
              <span className="shrink-0 rounded-lg bg-orange-500 px-1.5 py-1 text-xs font-black leading-none text-white">방과후</span>
              <span className="min-w-0 flex-1">
                <b className="t-keep block truncate text-orange-950">{s.note || "방과후 수업"}</b>
                <span className="t-sub block truncate text-slate-500">
                  {s.roomId ? "📍" : "🏫"} {s.roomId ? nameOf(rooms, s.roomId) : s.place || "교실"}
                  {afterSchoolWho(s.target) && ` · ${afterSchoolWho(s.target)}`}
                </span>
              </span>
            </div>
          ))}
          {lessons.map((s) => {
            const cls = nameOf(classes, s.classId);
            const subject = s.note || (s.teacherId ? "전담" : "담임 수업");
            const room = s.roomId ? nameOf(rooms, s.roomId) : s.place || "교실";
            const teacher = nameOf(teachers, s.teacherId);
            return (
              <div key={s.id} className="fit-row flex items-center gap-2 overflow-hidden rounded-xl bg-slate-50 px-1.5 ring-1 ring-slate-200">
                <span className={`t-keep shrink-0 rounded-lg px-1.5 py-1 font-black !leading-none ${gradeBadge(cls)}`}>{cls}</span>
                <span className="min-w-0 flex-1">
                  <b className={`t-keep inline-block max-w-full truncate rounded px-1.5 ring-1 ring-inset ${SUBJECT_COLORS[colorIndex(subject)]}`}>
                    {subject}
                  </b>
                  <span className="t-sub block truncate text-slate-500">
                    {s.roomId ? "📍" : "🏫"} {room}
                    {teacher && ` · ${teacher}`}
                  </span>
                </span>
              </div>
            );
          })}
        </FitGrid>
      )}
    </div>
  );
}

interface Slot {
  label: string;
  start: string;
  end: string;
  wide?: boolean;
}

/**
 * 특별실 한 칸 (고른 날짜 기준).
 * - 오늘: 지금 사용 중(빨강)·비어 있음(초록)을 크게. 누르면 특별실 화면에서 바로 사용.
 * - 다른 날: 그날 예약 수. 누르면 그날 예약을 자세히 보고 고친다.
 * - 아래 교시 막대: 예약이 있는 교시가 칠해진다.
 */
function RoomDayTile({
  room,
  list,
  date,
  today,
  now,
  isToday,
  slots,
  actor,
}: {
  room: Room;
  list: Reservation[];
  date: string;
  today: string;
  now: string;
  isToday: boolean;
  slots: Slot[];
  actor: Actor;
}) {
  const sorted = [...list].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const taken = sorted.filter((r) => r.status !== "unused");
  const s = roomNow(list, now);
  const busy = isToday && s.kind === "busy";
  const past = date < today;

  const tone = isToday
    ? busy
      ? "bg-rose-600 text-white hover:bg-rose-700"
      : "bg-emerald-600 text-white hover:bg-emerald-700"
    : "bg-white text-slate-900 ring-1 ring-inset ring-slate-200 hover:bg-blue-50";

  let main: string;
  let sub: string;
  if (isToday && s.kind === "busy") {
    main = `사용 중 · ${s.current.endTime}까지`;
    sub = s.current.roleLabel + (s.next ? ` · 다음 ${s.next.startTime}` : "");
  } else if (isToday) {
    main = "비어 있음 · 바로 사용";
    sub = s.next ? `다음 ${s.next.startTime} ${s.next.roleLabel}` : "오늘 남은 예약 없음";
  } else {
    main = taken.length > 0 ? `예약 ${taken.length}건` : past ? "예약 없었음" : "예약 없음 · 비어 있음";
    sub = taken.map((r) => `${r.startTime} ${r.roleLabel}`).join(" · ");
  }

  const strip = slots.length > 0 && (
    <span className="t-strip flex w-full shrink-0 gap-[2px]" aria-hidden>
      {slots.map((sl) => {
        const hit = taken.some((r) => overlaps(r.startTime, r.endTime, sl.start, sl.end));
        const gone = isToday && sl.end <= now;
        const cell = isToday
          ? hit
            ? `bg-white ${busy ? "text-rose-700" : "text-emerald-700"}`
            : "bg-white/20 text-white/80"
          : hit
            ? "bg-blue-600 text-white"
            : "bg-slate-100 text-slate-400";
        return (
          <span
            key={sl.label}
            className={`grid min-w-0 place-items-center overflow-hidden rounded-[4px] font-bold tabular-nums ${sl.wide ? "flex-[2.2]" : "flex-1"} ${cell} ${gone ? "opacity-50" : ""}`}
          >
            {sl.label}
          </span>
        );
      })}
    </span>
  );

  const body = (
    <span className="flex h-full flex-col justify-center gap-[4cqh] px-[min(0.8rem,6cqw)] py-[min(0.7rem,7cqh)] text-left">
      <span className="t-name block shrink-0 truncate pr-7 font-extrabold">{room.name}</span>
      <b className="t-main block min-w-0 truncate">{main}</b>
      {strip}
      {sub && <span className={`t-sub block min-w-0 truncate ${isToday ? "opacity-90" : "text-slate-500"}`}>{sub}</span>}
    </span>
  );

  const detail = (
    <>
      {sorted.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500">이날은 예약이 없어요.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {sorted.map((r) => (
            <ReservationRow key={r.id} r={r} date={date} today={today} now={now} mine={canManage(r, actor)} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-3">
        {!past && (
          <Link href={`/reservations/new?date=${date}&room=${room.id}`} className="btn-sm bg-blue-600 text-white hover:bg-blue-700">
            + {room.name} 예약
          </Link>
        )}
        <Link href={`/rooms/${room.id}`} className="btn-sm text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100">
          특별실 화면 (지금 바로 사용) →
        </Link>
      </div>
    </>
  );
  const title = `${room.name} · ${formatDateKo(date)}`;

  return (
    <div className={`fit-tile relative min-h-0 min-w-0 overflow-hidden rounded-xl shadow-sm transition active:scale-[0.98] ${tone}`}>
      {isToday ? (
        <>
          <Link href={`/rooms/${room.id}`} className="block h-full">
            {body}
          </Link>
          {taken.length > 0 && (
          <DayDialog
            title={title}
            label={`${room.name} 오늘 예약 ${taken.length}건 자세히`}
            className="absolute right-1.5 top-1.5 rounded-lg bg-white/20 px-1.5 py-0.5 text-xs font-bold text-white hover:bg-white/35"
            trigger={<>≡ {taken.length}</>}
          >
            {detail}
          </DayDialog>
          )}
        </>
      ) : (
        <DayDialog title={title} label={`${room.name} ${formatDateKo(date)} 예약 자세히`} className="block h-full w-full" trigger={body}>
          {detail}
        </DayDialog>
      )}
    </div>
  );
}

function ReservationRow({
  r,
  date,
  today,
  now,
  mine,
}: {
  r: Reservation;
  date: string;
  today: string;
  now: string;
  mine: boolean;
}) {
  const eff = effectiveStatus(r, today, now);
  const faded = eff.status === "unused" || eff.status === "done";
  const open = r.status === "reserved" || r.status === "in_use";
  return (
    <li className="px-4 py-3">
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${faded ? "opacity-60" : ""}`}>
        <span className={`text-base font-bold tabular-nums ${r.status === "unused" ? "line-through" : ""}`}>
          {r.startTime}–{r.endTime}
        </span>
        <StatusBadge status={eff.status} />
        {r.source === "timetable" && <span className="text-xs font-semibold text-blue-700">시간표</span>}
        <span className="text-sm font-medium text-slate-700">{r.roleLabel}</span>
        <span className="text-sm text-slate-500">{r.purpose}</span>
      </div>
      {(r.actualStartAt || r.actualEndAt || r.releasedReason) && (
        <p className="mt-1 text-xs text-slate-500 tabular-nums">
          {r.actualStartAt && `실제 ${formatClock(r.actualStartAt)} 시작`}
          {r.actualEndAt && ` · ${formatClock(r.actualEndAt)} 종료`}
          {r.releasedReason === "no_response" && "사용 확인에 응답이 없어 미사용으로 바뀌었어요"}
          {r.releasedReason === "no_show" && "체크인이 없어 노쇼로 자동 해제됐어요"}
        </p>
      )}
      {mine && open && eff.status !== "done" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {eff.live ? (
            <>
              {r.status === "reserved" && (
                <StatusButton id={r.id} date={date} action="start">
                  사용 시작 (체크인)
                </StatusButton>
              )}
              <StatusButton id={r.id} date={date} action={r.status === "in_use" ? "end" : "unused"}>
                {r.status === "in_use" ? "사용 종료" : "안 써요 (비우기)"}
              </StatusButton>
            </>
          ) : (
            <StatusButton id={r.id} date={date} action="unused">
              취소 (미사용)
            </StatusButton>
          )}
          {!r.scheduleId && (
            <>
              <Link href={`/reservations/${r.id}/edit`} className="btn-sm text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50">
                수정
              </Link>
              <Link href={`/reservations/${r.id}/delete`} className="btn-sm text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-50">
                삭제
              </Link>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function StatusButton({
  id,
  date,
  action,
  children,
}: {
  id: number;
  date: string;
  action: "start" | "unused" | "end";
  children: React.ReactNode;
}) {
  const tone =
    action === "end"
      ? "bg-slate-800 text-white hover:bg-slate-900"
      : action === "start"
        ? "bg-emerald-600 text-white hover:bg-emerald-700"
        : "bg-amber-100 text-amber-900 hover:bg-amber-200";
  return (
    <form action={changeStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="action" value={action} />
      <SubmitButton
        className={`btn-sm ${tone}`}
        pendingText="처리 중"
        doneText={null}
      >
        {children}
      </SubmitButton>
    </form>
  );
}
