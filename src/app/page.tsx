import Link from "next/link";
import { changeStatus } from "./actions";
import { DatePicker } from "@/components/DatePicker";
import { LiveRefresh } from "@/components/LiveRefresh";
import { MyAlerts } from "@/components/MyAlerts";
import { Notice } from "@/components/Notice";
import { SetupNotice } from "@/components/SetupNotice";
import { StatusBadge } from "@/components/StatusBadge";
import { canManage, currentActor, type Actor } from "@/lib/auth";
import { ensureScheduled } from "@/lib/schedule";
import { effectiveStatus, roomNow } from "@/lib/status";
import { load } from "@/lib/store/load";
import { formatClock, formatDateKo, isValidDate, nowTimeInSeoul, shiftDate, todayInSeoul } from "@/lib/time";
import type { Reservation, Room } from "@/lib/types";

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
    return Promise.all([store.listRooms(), store.listReservations(date), currentActor()]);
  });
  if (!loaded.ok) {
    return (
      <main className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">특별실 현황</h1>
        <SetupNotice problem={loaded.problem} />
      </main>
    );
  }
  const [rooms, reservations, actor] = loaded.data;
  const byRoom = new Map<number, Reservation[]>();
  for (const r of reservations) byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), r]);
  const signedIn = Boolean(actor.teacher || actor.isAdmin);

  return (
    <main className="space-y-4">
      <LiveRefresh date={date} />
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">특별실 현황</h1>
          <p className="mt-1 text-sm text-slate-500">빈 특별실을 누르면 바로 쓸 수 있어요.</p>
        </div>
        <Link href={signedIn ? `/reservations/new?date=${date}` : `/login?next=/reservations/new?date=${date}`} className="btn-primary shrink-0">
          + 예약
        </Link>
      </header>

      <Notice text={sp.notice} />
      {actor.teacher && <MyAlerts />}

      <Link
        href="/now"
        className="flex items-center justify-between rounded-2xl bg-violet-700 px-4 py-3 text-white shadow-sm hover:bg-violet-800"
      >
        <span className="font-bold">지금 어느 반이 전담 수업 중일까?</span>
        <span className="text-sm">교실 수업까지 보기 →</span>
      </Link>

      {rooms.length === 0 && (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
          등록된 특별실이 없어요. <Link href="/admin" className="font-semibold text-sky-700 underline">관리</Link>에서 추가해 주세요.
        </p>
      )}

      {/* 지금 상태: 큰 타일 (오늘만) */}
      {isToday && rooms.length > 0 && (
        <section aria-label="지금 상태" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {rooms.map((room) => (
            <NowTile key={room.id} room={room} list={byRoom.get(room.id) ?? []} now={now} />
          ))}
        </section>
      )}

      <DatePicker
        date={date}
        label={`${formatDateKo(date)}${isToday ? " · 오늘" : ""}`}
        prev={shiftDate(date, -1)}
        next={shiftDate(date, 1)}
        today={today}
      />

      <ul className="space-y-3">
        {rooms.map((room) => (
          <RoomCard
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

      <p className="pt-2 text-center text-xs text-slate-500">
        특별실 컴퓨터에서 수업 시작 때 사용 여부를 묻게 하려면{" "}
        <Link href="/pc" className="font-semibold text-sky-700 underline">
          특별실 PC 연결
        </Link>
      </p>
    </main>
  );
}

function NowTile({ room, list, now }: { room: Room; list: Reservation[]; now: string }) {
  const s = roomNow(list, now);
  const busy = s.kind === "busy";
  return (
    <Link
      href={`/rooms/${room.id}`}
      className={`flex min-h-28 flex-col justify-between rounded-2xl p-4 text-white shadow-sm transition active:scale-[0.98] ${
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

function RoomCard({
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
  return (
    <li className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <Link href={`/rooms/${room.id}`} className="text-lg font-bold hover:underline">
          {room.name}
        </Link>
        <Link
          href={`/reservations/new?date=${date}&room=${room.id}`}
          className="btn-sm text-sky-700 hover:bg-sky-50"
          aria-label={`${room.name} 예약 추가`}
        >
          + 예약
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-400">이 날짜에 예약이 없어요.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((r) => (
            <ReservationRow key={r.id} r={r} date={date} today={today} now={now} mine={canManage(r, actor)} />
          ))}
        </ul>
      )}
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
      <button
        type="submit"
        className={`btn-sm ${action === "end" ? "bg-slate-800 text-white hover:bg-slate-900" : "bg-amber-100 text-amber-900 hover:bg-amber-200"}`}
      >
        {children}
      </button>
    </form>
  );
}
