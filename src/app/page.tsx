import Link from "next/link";
import { cookies } from "next/headers";
import { changeStatus } from "./actions";
import { Dashboard, type WidgetView } from "@/components/Dashboard";
import { DatePicker } from "@/components/DatePicker";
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
import { afterSchoolSlots, getSchoolSettings, pickPeriod, sharedRooms, type PeriodState } from "@/lib/school";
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
  const [rooms, reservations, actor, periods, schedules, school, memos, classes, teachers, layoutCookie, calendar] = loaded.data;
  // 학사일정: 보는 날의 일정, 없으면 2주 안의 다음 일정 한 줄
  const dayEvents = eventsOn(calendar, date);
  const nextEvent = dayEvents.length === 0 ? (upcoming(calendar, date, 14).find((e) => e.from > date) ?? null) : null;
  const weekday = weekdayOf(date);
  const shared = sharedRooms(school, rooms);
  const both = school.mode === "both";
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
          특별실 현황 <span className="text-xs font-semibold text-slate-400">{isToday ? `지금 ${now}` : "오늘 화면에서 보여요"}</span>
        </>
      ),
      node:
        rooms.length === 0 ? (
          noRooms
        ) : isToday ? (
          <FitGrid minW={110} minH={44} phoneH={76} aspect={2}>
            {rooms.map((room) => (
              <NowTile key={room.id} room={room} list={byRoom.get(room.id) ?? []} now={now} />
            ))}
          </FitGrid>
        ) : (
          <p className="grid h-full place-items-center text-center text-sm text-slate-500">
            <span>
              지금 상태는 오늘 날짜에서만 보여요.{" "}
              <Link href="/" className="font-semibold text-blue-700 underline">
                오늘로
              </Link>
            </span>
          </p>
        ),
    },
    lessons: {
      title: "지금 전담 수업",
      link: { href: "/now", label: "크게 보기 →" },
      node: (
        <NowLessons
          period={schoolDay && elemNow.state !== "after" ? elemNow.period : null}
          after={schoolDay && afterNow && afterNow.state !== "after" ? afterNow : null}
          state={elemNow.state}
          schedules={schedules.filter((s) => s.weekday === weekday)}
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
    list: {
      title: "예약 목록",
      bare: true,
      node:
        rooms.length === 0 ? (
          noRooms
        ) : (
          <div className="fit-box flex h-full flex-col">
            <div className="sticky top-0 z-10 shrink-0 border-b border-slate-100 bg-white">
              <DatePicker
                date={date}
                label={`${formatDateKo(date)}${isToday ? " · 오늘" : ""}`}
                prev={shiftDate(date, -1)}
                next={shiftDate(date, 1)}
                today={today}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-1 py-1">
              <FitGrid minW={220} minH={30} aspect={9} maxCols={3} grow gap={0} className="gap-x-3">
                {rooms.map((room) => (
                  <RoomRow key={room.id} room={room} date={date} today={today} now={now} list={byRoom.get(room.id) ?? []} actor={actor} />
                ))}
              </FitGrid>
            </div>
            <p className="hide-short shrink-0 border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              특별실 이름을 누르면 그날 예약을 자세히 보고 고칠 수 있어요. 특별실 컴퓨터에서 사용 여부를 묻게 하려면{" "}
              <Link href="/pc" className="font-semibold text-blue-700 underline">
                특별실 PC 연결
              </Link>
            </p>
          </div>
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
  after,
  state,
  schedules,
  rooms,
  classes,
  teachers,
  hasTimetable,
}: {
  period: Period | null;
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
  if (!period && after?.period) {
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
  if (!period) return empty("지금은 정규 수업 시간이 아니에요.");
  const lessons = schedules
    .filter((s) => s.classId && !isAfterSchool(s) && overlaps(s.startTime, s.endTime, period.startTime, period.endTime))
    .sort((a, b) => nameOf(classes, a.classId).localeCompare(nameOf(classes, b.classId), "ko", { numeric: true }));
  return (
    <div className="flex h-full flex-col gap-2">
      <p className="shrink-0 text-sm font-bold">
        <span className="text-blue-700">{period.label}</span>
        {state !== "in" && <span className="text-slate-500"> (다음)</span>}{" "}
        <span className="font-semibold tabular-nums text-slate-400">
          {period.startTime}–{period.endTime}
        </span>
        {lessons.length > 0 && <span className="ml-1 rounded-full bg-blue-900 px-2 py-0.5 text-xs text-white">{lessons.length}반</span>}
      </p>
      {lessons.length === 0 ? (
        <p className="text-sm text-slate-500">이 시간에는 전담 수업이 없어요.</p>
      ) : (
        <FitGrid minW={130} minH={34} phoneH={50} aspect={3.6} maxCols={4} gap={6} className="flex-1">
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

function NowTile({ room, list, now }: { room: Room; list: Reservation[]; now: string }) {
  const s = roomNow(list, now);
  const busy = s.kind === "busy";
  return (
    <Link
      href={`/rooms/${room.id}`}
      className={`fit-tile min-h-0 min-w-0 overflow-hidden rounded-xl text-white shadow-sm transition active:scale-[0.98] ${
        busy ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
      }`}
    >
      {/* 칸 크기(cqh·cqw)에 맞춘 여백은 안쪽 상자에 줘야 칸 기준으로 계산된다 */}
      <span className="flex h-full flex-col justify-center gap-[5cqh] px-[min(0.8rem,6cqw)] py-[min(0.8rem,8cqh)]">
      <span className="t-name shrink-0 truncate font-extrabold">{room.name}</span>
      {busy ? (
        <span className="min-w-0">
          <b className="t-main block truncate">사용 중 · {s.current.endTime}까지</b>
          <span className="t-sub block truncate opacity-90">{s.current.roleLabel}</span>
        </span>
      ) : (
        <span className="min-w-0">
          <b className="t-main block truncate">비어 있음 · 바로 사용</b>
          <span className="t-sub block truncate opacity-90">{s.next ? `다음 ${s.next.startTime} ${s.next.roleLabel}` : "오늘 남은 예약 없음"}</span>
        </span>
      )}
      </span>
    </Link>
  );
}

const CHIP: Record<string, string> = {
  reserved: "bg-blue-50 text-blue-800 ring-blue-200",
  in_use: "bg-rose-50 text-rose-700 ring-rose-200",
  done: "bg-slate-50 text-slate-500 ring-slate-200",
  unused: "bg-amber-50 text-amber-800 ring-amber-200 line-through",
};

/** 특별실 한 줄: 이름 + 예약 시간 칩. 누르면 펼쳐서 자세히 보고 고친다. */
function RoomRow({
  room,
  date,
  today,
  now,
  list,
  actor,
}: {
  room: Room;
  date: string;
  today: string;
  now: string;
  list: Reservation[];
  actor: Actor;
}) {
  const sorted = [...list].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const shown = sorted.slice(0, 6);
  return (
    <div className="@container/row min-w-0 border-b border-slate-100">
      <details className="group h-full">
        <summary className="flex h-full min-h-[2.1rem] cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-1 hover:bg-slate-50 group-open:h-auto group-open:py-2 [&::-webkit-details-marker]:hidden">
          <span className="w-4 shrink-0 text-slate-400 transition group-open:rotate-90" aria-hidden>
            ›
          </span>
          <span className="w-20 shrink-0 truncate font-bold @min-[24rem]/row:w-28">{room.name}</span>
          <span className="flex max-h-[1.45rem] min-w-0 flex-1 flex-wrap gap-1 overflow-hidden">
            {sorted.length === 0 ? (
              <span className="text-sm text-slate-400">예약 없음</span>
            ) : (
              <>
                {shown.map((r) => {
                  const eff = effectiveStatus(r, today, now);
                  return (
                    <span
                      key={r.id}
                      title={`${r.startTime}–${r.endTime} ${r.roleLabel} ${r.purpose}`}
                      className={`inline-flex max-w-full items-center gap-1 overflow-hidden whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${CHIP[eff.status]}`}
                    >
                      {eff.status === "in_use" && <span className="size-1.5 animate-pulse rounded-full bg-rose-500" aria-hidden />}
                      {r.startTime}–{r.endTime}
                      <span className="max-w-24 truncate font-medium opacity-80">{r.roleLabel}</span>
                    </span>
                  );
                })}
                {sorted.length > shown.length && (
                  <span className="text-xs font-semibold text-slate-500">+{sorted.length - shown.length}</span>
                )}
              </>
            )}
          </span>
          <span className="hidden shrink-0 text-xs font-semibold text-slate-400 @min-[24rem]/row:inline">{sorted.length > 0 && `${sorted.length}건`}</span>
        </summary>
        <div className="border-t border-slate-100 bg-slate-50/60">
          {sorted.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {sorted.map((r) => (
                <ReservationRow key={r.id} r={r} date={date} today={today} now={now} mine={canManage(r, actor)} />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 px-4 py-2.5">
            <Link href={`/reservations/new?date=${date}&room=${room.id}`} className="btn-sm text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-50">
              + {room.name} 예약
            </Link>
            <Link href={`/rooms/${room.id}`} className="btn-sm text-slate-600 hover:bg-slate-100">
              특별실 화면 →
            </Link>
          </div>
        </div>
      </details>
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
