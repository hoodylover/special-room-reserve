import Link from "next/link";
import { notFound } from "next/navigation";
import { changeStatus, useNow } from "@/app/actions";
import { Clock } from "@/components/Clock";
import { CodeForm } from "@/components/CodeForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { checkPlan, getCheckinSettings, modeOf } from "@/lib/checkin";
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
  searchParams: Promise<{ kiosk?: string; notice?: string; tone?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const kiosk = sp.kiosk === "1";
  const roomId = Number(id);
  const today = todayInSeoul();
  const now = nowTimeInSeoul();

  const loaded = await load(async (store) => {
    return Promise.all([
      store.listRooms(),
      ensureScheduled(today).then(() => store.listReservations(today)),
      store.listPeriods(),
      currentActor(),
      getCheckinSettings(),
    ]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, all, periods, actor, checkin] = loaded.data;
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
    <main className={kiosk ? "kiosk-root fixed inset-0 z-50 flex flex-col overflow-y-auto bg-slate-900 text-white" : "space-y-3"}>
      <LiveRefresh date={today} />
      <div className={kiosk ? "flex min-h-full flex-1 flex-col sm:flex-row" : "overflow-hidden rounded-3xl text-white shadow-lg sm:flex"}>
        {/* 왼쪽: 지금 상태 */}
        <section className={`flex flex-1 flex-col gap-6 p-6 sm:p-8 ${kiosk ? "lg:p-12" : ""} ${panel}`}>
          <h1 className={`font-extrabold ${kiosk ? "text-4xl sm:text-5xl lg:text-6xl" : "text-3xl sm:text-4xl"}`}>{room.name}</h1>
          <div className="flex flex-1 flex-col justify-center gap-4">
            {kiosk && sp.notice && (
              <p role="status" className={`rounded-xl px-4 py-3 text-base font-semibold ${sp.tone === "error" ? "bg-white text-rose-700" : "bg-white/15"}`}>
                {sp.notice}
              </p>
            )}
            {state.kind === "free" ? (
              <>
                <div>
                  <p className={`font-extrabold ${kiosk ? "text-5xl sm:text-6xl lg:text-8xl" : "text-4xl sm:text-5xl"}`}>비어 있어요</p>
                  <p className={`mt-2 opacity-90 ${kiosk ? "text-lg lg:text-2xl" : "text-lg"}`}>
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
                      className={`min-w-24 rounded-full border-2 border-white px-6 py-3 text-xl font-bold tabular-nums hover:bg-white hover:text-blue-700 active:scale-95 ${kiosk ? "lg:px-8 lg:py-4 lg:text-2xl" : ""}`}
                    >
                      ~{end}
                    </CodeForm>
                  ))}
                </div>
              </>
            ) : (
              <BusyPanel
                r={state.current}
                confirmed={state.confirmed}
                needCode={needCode}
                self={self}
                roomName={room.name}
                big={kiosk}
                releaseAt={
                  modeOf(checkin, roomId) === "phone" ? checkPlan(state.current, today, checkin.waitMinutes).releaseAt : null
                }
              />
            )}
          </div>
        </section>

        {/* 오른쪽: 시계와 다음 일정 */}
        <aside className={`flex flex-col gap-4 p-6 sm:w-72 ${kiosk ? "lg:w-96 lg:p-8" : ""} ${busy ? "bg-rose-800" : "bg-teal-600"}`}>
          <Clock initialDate={formatDateKo(today)} initialTime={now} big={kiosk} />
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
            <a href={`/?date=${today}`} className="rounded-full border-2 border-white/80 py-2 text-center text-sm font-bold hover:bg-white/10">
              🏠 전체 현황
            </a>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                href={`/reservations/new?date=${today}&room=${roomId}`}
                className="rounded-full border-2 border-white/80 py-2 text-center text-sm font-bold hover:bg-white/10"
              >
                미리 예약하기
              </Link>
              {/* 새로 불러오기(전체 페이지)로 열어서 꾸밈 파일이 늘 새로 붙게 */}
              <a href={`${self}?kiosk=1`} className="text-center text-xs font-semibold opacity-80 hover:opacity-100">
                태블릿 전체 화면으로 보기
              </a>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

function BusyPanel({
  r,
  confirmed,
  needCode,
  self,
  roomName,
  big,
  releaseAt,
}: {
  r: Reservation;
  confirmed: boolean;
  needCode: boolean;
  self: string;
  roomName: string;
  big: boolean;
  /** 휴대폰 확인 방식이면 이 시각까지 대답이 없을 때 미사용 */
  releaseAt: string | null;
}) {
  const fields = { id: r.id, returnTo: self };
  const btn = `rounded-full px-6 py-3 text-lg font-bold active:scale-95 ${big ? "lg:px-8 lg:py-4 lg:text-2xl" : ""}`;
  return (
    <>
      <div>
        <p className={`font-extrabold ${big ? "text-5xl sm:text-6xl lg:text-8xl" : "text-4xl sm:text-5xl"}`}>사용 중</p>
        <p className={`mt-2 font-semibold ${big ? "text-xl lg:text-3xl" : "text-xl"}`}>{r.roleLabel}</p>
        <p className={`opacity-90 ${big ? "text-lg lg:text-2xl" : "text-lg"}`}>
          {r.purpose} · {r.endTime}까지
        </p>
        {!confirmed &&
          (releaseAt ? (
            <p className="mt-2 inline-block rounded-2xl bg-white px-4 py-2 text-base font-bold text-rose-700">
              실제 사용하십니까? {releaseAt}까지 &lsquo;쓰고 있어요&rsquo;를 누르지 않으면 미사용으로 바뀌어요
            </p>
          ) : (
            <p className="mt-2 inline-block rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">
              배정된 시간이라 자동으로 사용 중이에요 · 안 쓰면 &lsquo;안 써요&rsquo;를 눌러 주세요
            </p>
          ))}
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
