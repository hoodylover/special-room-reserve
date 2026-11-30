import Link from "next/link";
import { changeStatus } from "./actions";
import { DatePicker } from "@/components/DatePicker";
import { LiveRefresh } from "@/components/LiveRefresh";
import { MemoBoard } from "@/components/MemoBoard";
import { MyAlerts } from "@/components/MyAlerts";
import { SharedRooms } from "@/components/SharedRooms";
import { SetupNotice } from "@/components/SetupNotice";
import { StatusBadge } from "@/components/StatusBadge";
import { SubmitButton } from "@/components/SubmitButton";
import { canManage, currentActor, type Actor } from "@/lib/auth";
import { ensureScheduled } from "@/lib/schedule";
import { getSchoolSettings, pickPeriod, sharedRooms, type PeriodState } from "@/lib/school";
import { effectiveStatus, roomNow } from "@/lib/status";
import { load } from "@/lib/store/load";
import { formatClock, formatDateKo, isValidDate, nowTimeInSeoul, shiftDate, todayInSeoul, weekdayOf } from "@/lib/time";
import type { Memo, Reservation, Room } from "@/lib/types";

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
  const [rooms, reservations, actor, periods, schedules, school, memos] = loaded.data;
  const weekday = weekdayOf(date);
  const shared = sharedRooms(school, rooms);
  const both = school.mode === "both";
  const notices = schedules.filter((s) => s.weekday === weekday && !s.classId && !s.target.startsWith("방과후") && s.roomId);
  const returnTo = isToday ? "/" : `/?date=${date}`;
  const byRoom = new Map<number, Reservation[]>();
  for (const r of reservations) byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), r]);
  const signedIn = Boolean(actor.teacher || actor.isAdmin);

  return (
    <main className="space-y-4">
      <LiveRefresh date={date} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">특별실 현황</h1>
          <p className="mt-0.5 text-sm text-slate-500">빈 특별실을 누르면 바로 쓸 수 있어요.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/now" className="btn-secondary text-violet-800 ring-violet-200 hover:bg-violet-50">
            지금 전담 수업
          </Link>
          <Link href={signedIn ? `/reservations/new?date=${date}` : `/login?next=/reservations/new?date=${date}`} className="btn-primary">
            + 예약
          </Link>
        </div>
      </header>

      {actor.teacher && <MyAlerts />}

      {isToday && weekday <= 5 && periods.length > 0 && (
        <BellStrip elem={pickPeriod(periods, now)} mid={both ? pickPeriod(school.middle, now) : null} />
      )}

      {rooms.length === 0 && (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
          등록된 특별실이 없어요. <Link href="/admin" className="font-semibold text-sky-700 underline">관리</Link>에서 추가해 주세요.
        </p>
      )}

      {/* 지금 상태: 색깔 타일 (오늘만) */}
      {isToday && rooms.length > 0 && (
        <section aria-label="지금 상태" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {rooms.map((room) => (
            <NowTile key={room.id} room={room} list={byRoom.get(room.id) ?? []} now={now} />
          ))}
        </section>
      )}

      {rooms.length > 0 && (
        <div className={`grid items-start gap-3 ${shared.length > 0 ? "md:grid-cols-2" : ""}`}>
          <SharedRooms
            rooms={shared}
            byRoom={byRoom}
            notices={notices}
            periods={periods}
            middle={both ? school.middle : []}
            date={date}
            isToday={isToday}
            now={now}
          />
          <MemoBoard memos={memos.list} rooms={rooms} actor={actor} returnTo={returnTo} broken={!memos.ok} />
        </div>
      )}

      {rooms.length > 0 && (
        <section aria-label="날짜별 일정" className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <DatePicker
            date={date}
            label={`${formatDateKo(date)}${isToday ? " · 오늘" : ""}`}
            prev={shiftDate(date, -1)}
            next={shiftDate(date, 1)}
            today={today}
          />
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {rooms.map((room) => (
              <RoomRow
                key={room.id}
                room={room}
                date={date}
                today={today}
                now={now}
                list={byRoom.get(room.id) ?? []}
                actor={actor}
              />
            ))}
          </ul>
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
            특별실 이름을 누르면 그날 예약을 자세히 보고 고칠 수 있어요.
          </p>
        </section>
      )}

      <p className="text-center text-xs text-slate-500">
        특별실 컴퓨터에서 수업 시작 때 사용 여부를 묻게 하려면{" "}
        <Link href="/pc" className="font-semibold text-sky-700 underline">
          특별실 PC 연결
        </Link>
      </p>
    </main>
  );
}

/** 지금 몇 교시인지 한 줄 (초중등 모드면 중등도) */
function BellStrip({ elem, mid }: { elem: PeriodState; mid: PeriodState | null }) {
  const text = (st: PeriodState) => {
    if (st.state === "in" && st.period) return { big: st.period.label, small: `${st.left}분 남음` };
    if ((st.state === "break" || st.state === "before") && st.period)
      return { big: st.state === "break" ? "쉬는 시간" : "수업 전", small: `${st.left}분 뒤 ${st.period.label}` };
    return { big: "수업 끝", small: "" };
  };
  const items = [{ label: mid ? "초등" : "지금", st: elem, cls: "text-violet-700" }, ...(mid ? [{ label: "중등", st: mid, cls: "text-indigo-700" }] : [])];
  return (
    <Link
      href="/now"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-white px-4 py-2.5 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
    >
      {items.map(({ label, st, cls }) => {
        const t = text(st);
        return (
          <span key={label} className="flex items-baseline gap-1.5">
            <span className="text-xs font-bold text-slate-500">{label}</span>
            <b className={`text-lg font-extrabold ${cls}`}>{t.big}</b>
            {st.period && st.state === "in" && (
              <span className="text-xs tabular-nums text-slate-500">
                {st.period.startTime}–{st.period.endTime}
              </span>
            )}
            {t.small && <span className="text-xs font-semibold text-slate-600">· {t.small}</span>}
          </span>
        );
      })}
      <span className="ml-auto text-xs font-bold text-violet-700">지금 전담 수업 →</span>
    </Link>
  );
}

function NowTile({ room, list, now }: { room: Room; list: Reservation[]; now: string }) {
  const s = roomNow(list, now);
  const busy = s.kind === "busy";
  return (
    <Link
      href={`/rooms/${room.id}`}
      className={`flex min-h-24 flex-col justify-between gap-2 rounded-2xl p-3.5 text-white shadow-sm transition active:scale-[0.98] ${
        busy ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
      }`}
    >
      <span className="text-lg font-extrabold">{room.name}</span>
      {busy ? (
        <span className="text-sm leading-snug">
          <b className="block text-base">사용 중 · {s.current.endTime}까지</b>
          {s.current.roleLabel}
        </span>
      ) : (
        <span className="text-sm leading-snug">
          <b className="block text-base">비어 있음 · 바로 사용</b>
          {s.next ? `다음 ${s.next.startTime} ${s.next.roleLabel}` : "오늘 남은 예약 없음"}
        </span>
      )}
    </Link>
  );
}

const CHIP: Record<string, string> = {
  reserved: "bg-sky-50 text-sky-800 ring-sky-200",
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
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <span className="w-4 shrink-0 text-slate-400 transition group-open:rotate-90" aria-hidden>
            ›
          </span>
          <span className="w-24 shrink-0 truncate font-bold sm:w-28">{room.name}</span>
          <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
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
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${CHIP[eff.status]}`}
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
          <span className="shrink-0 text-xs font-semibold text-slate-400">{sorted.length > 0 && `${sorted.length}건`}</span>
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
            <Link href={`/reservations/new?date=${date}&room=${room.id}`} className="btn-sm text-sky-700 ring-1 ring-inset ring-sky-200 hover:bg-sky-50">
              + {room.name} 예약
            </Link>
            <Link href={`/rooms/${room.id}`} className="btn-sm text-slate-600 hover:bg-slate-100">
              특별실 화면 →
            </Link>
          </div>
        </div>
      </details>
    </li>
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
        {r.source === "timetable" && <span className="text-xs font-semibold text-violet-700">시간표</span>}
        <span className="text-sm font-medium text-slate-700">{r.roleLabel}</span>
        <span className="text-sm text-slate-500">{r.purpose}</span>
      </div>
      {(r.actualStartAt || r.actualEndAt || r.releasedReason) && (
        <p className="mt-1 text-xs text-slate-500 tabular-nums">
          {r.actualStartAt && `실제 ${formatClock(r.actualStartAt)} 시작`}
          {r.actualEndAt && ` · ${formatClock(r.actualEndAt)} 종료`}
          {r.releasedReason === "no_response" && "사용 확인에 응답이 없어 미사용으로 바뀌었어요"}
        </p>
      )}
      {mine && open && eff.status !== "done" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {eff.live ? (
            <StatusButton id={r.id} date={date} action={r.status === "in_use" ? "end" : "unused"}>
              {r.status === "in_use" ? "사용 종료" : "안 써요 (비우기)"}
            </StatusButton>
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
  action: "unused" | "end";
  children: React.ReactNode;
}) {
  return (
    <form action={changeStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="action" value={action} />
      <SubmitButton
        className={`btn-sm ${action === "end" ? "bg-slate-800 text-white hover:bg-slate-900" : "bg-amber-100 text-amber-900 hover:bg-amber-200"}`}
        pendingText="처리 중"
        doneText={null}
      >
        {children}
      </SubmitButton>
    </form>
  );
}
