import Link from "next/link";
import { notFound } from "next/navigation";
import { changeStatus, useNow } from "@/app/actions";
import { Clock } from "@/components/Clock";
import { CodeForm } from "@/components/CodeForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { ensureScheduled } from "@/lib/schedule";
import { roomNow, endOptionsForNow } from "@/lib/status";
import { load } from "@/lib/store/load";
import { formatDateKo, nowTimeInSeoul, todayInSeoul } from "@/lib/time";
import type { Reservation } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * 특별실 앞 태블릿·특별실 PC용 화면 (사진처럼).
 * 비어 있으면 끝나는 시각을 눌러 지금 바로 쓰고, 쓰는 중이면 종료·미사용을 누른다.
 * ?kiosk=1 이면 화면 전체를 쓰고, 누를 때마다 교사 코드를 묻는다 (여럿이 쓰는 기기).
 */
export default async function RoomScreen({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kiosk?: string; notice?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const kiosk = sp.kiosk === "1";
  const roomId = Number(id);
  const today = todayInSeoul();
  const now = nowTimeInSeoul();

  const loaded = await load(async (store) => {
    await ensureScheduled(today);
    return Promise.all([store.listRooms(), store.listReservations(today), store.listPeriods(), currentActor()]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, all, periods, actor] = loaded.data;
  const room = rooms.find((r) => r.id === roomId);
  if (!room) notFound();

  const list = all.filter((r) => r.roomId === roomId);
  const state = roomNow(list, now);
  const needCode = kiosk || !(actor.teacher || actor.isAdmin);
  const self = `/rooms/${roomId}${kiosk ? "?kiosk=1" : ""}`;
  const upcoming = list.filter(
    (r) => (r.status === "reserved" || r.status === "in_use") && r.endTime > now && r !== (state.kind === "busy" ? state.current : null),
  );

  const busy = state.kind === "busy";
  const panel = busy ? "bg-rose-600" : "bg-blue-700";

  return (
    <main className={kiosk ? "fixed inset-0 z-50 flex flex-col bg-slate-900 text-white sm:flex-row" : "space-y-3"}>
      <LiveRefresh date={today} />
      {!kiosk && sp.notice && <Notice text={sp.notice} />}
      <div className={kiosk ? "flex flex-1 flex-col sm:flex-row" : "overflow-hidden rounded-3xl text-white shadow-lg sm:flex"}>
        {/* 왼쪽: 지금 상태 */}
        <section className={`flex flex-1 flex-col gap-6 p-6 sm:p-8 ${panel}`}>
          <h1 className="text-3xl font-extrabold sm:text-4xl">{room.name}</h1>
          <div className="flex flex-1 flex-col justify-center gap-4">
            {kiosk && sp.notice && (
              <p role="status" className="rounded-xl bg-white/15 px-4 py-3 text-base font-semibold">
                {sp.notice}
              </p>
            )}
            {state.kind === "free" ? (
              <>
                <div>
                  <p className="text-4xl font-extrabold sm:text-5xl">비어 있어요</p>
                  <p className="mt-2 text-lg opacity-90">
                    {state.freeUntil ? `${state.freeUntil}까지 쓸 수 있어요.` : "오늘 남은 예약이 없어요."} 끝나는 시각을 눌러 바로 쓰세요.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {endOptionsForNow(now, state.freeUntil, periods).map((end) => (
                    <CodeForm
                      key={end}
                      action={useNow}
                      fields={{ roomId, end, returnTo: self }}
                      needCode={needCode}
                      prompt={`${end}까지 ${room.name} 사용`}
                      className="min-w-24 rounded-full border-2 border-white px-6 py-3 text-xl font-bold tabular-nums hover:bg-white hover:text-blue-700 active:scale-95"
                    >
                      ~{end}
                    </CodeForm>
                  ))}
                </div>
              </>
            ) : (
              <BusyPanel r={state.current} confirmed={state.confirmed} needCode={needCode} self={self} roomName={room.name} />
            )}
          </div>
        </section>

        {/* 오른쪽: 시계와 다음 일정 */}
        <aside className={`flex flex-col gap-4 p-6 sm:w-72 ${busy ? "bg-rose-800" : "bg-teal-500"}`}>
          <Clock initialDate={formatDateKo(today)} initialTime={now} />
          <div className="flex-1">
            <p className="text-sm font-bold uppercase tracking-wide opacity-90">다음 일정</p>
            {upcoming.length === 0 ? (
              <p className="mt-2 text-sm opacity-90">오늘 남은 예약이 없어요.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {upcoming.slice(0, 5).map((r) => (
                  <li key={r.id} className="rounded-xl bg-white/15 px-3 py-2">
                    <p className="font-bold tabular-nums">
                      {r.startTime}–{r.endTime}
                    </p>
                    <p className="text-sm opacity-90">{r.roleLabel}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {kiosk ? (
            <Link href={`/?date=${today}`} className="rounded-full border-2 border-white/80 py-2 text-center text-sm font-bold">
              🏠 전체 현황
            </Link>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                href={`/reservations/new?date=${today}&room=${roomId}`}
                className="rounded-full border-2 border-white/80 py-2 text-center text-sm font-bold hover:bg-white/10"
              >
                미리 예약하기
              </Link>
              <Link href={`${self}?kiosk=1`} className="text-center text-xs font-semibold opacity-80 hover:opacity-100">
                태블릿 전체 화면으로 보기
              </Link>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-medium text-white">
      {text}
    </p>
  );
}

function BusyPanel({
  r,
  confirmed,
  needCode,
  self,
  roomName,
}: {
  r: Reservation;
  confirmed: boolean;
  needCode: boolean;
  self: string;
  roomName: string;
}) {
  const fields = { id: r.id, returnTo: self };
  const btn = "rounded-full px-6 py-3 text-lg font-bold active:scale-95";
  return (
    <>
      <div>
        <p className="text-4xl font-extrabold sm:text-5xl">사용 중</p>
        <p className="mt-2 text-xl font-semibold">{r.roleLabel}</p>
        <p className="text-lg opacity-90">
          {r.purpose} · {r.endTime}까지
        </p>
        {!confirmed && (
          <p className="mt-2 inline-block rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">
            배정된 시간이라 자동으로 사용 중이에요 · 안 쓰면 &lsquo;안 써요&rsquo;를 눌러 주세요
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {!confirmed && (
          <CodeForm
            action={changeStatus}
            fields={{ ...fields, action: "start" }}
            needCode={needCode}
            prompt="쓰고 있다고 확인"
            className={`${btn} bg-white text-rose-700`}
          >
            쓰고 있어요
          </CodeForm>
        )}
        <CodeForm
          action={changeStatus}
          fields={{ ...fields, action: confirmed ? "end" : "unused" }}
          needCode={needCode}
          prompt={confirmed ? `${roomName} 사용 종료` : `${roomName} 이번 시간 안 써요`}
          className={`${btn} border-2 border-white`}
        >
          {confirmed ? "사용 종료" : "안 써요"}
        </CodeForm>
      </div>
    </>
  );
}
