import { NextResponse } from "next/server";
import { currentActor } from "@/lib/auth";
import { checkPlan, getCheckinSettings, modeOf, noShowApplies, noShowAt } from "@/lib/checkin";
import { ensureScheduled } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { nowTimeInSeoul, todayInSeoul } from "@/lib/time";
import { waitsFor } from "@/lib/waitlist";

export const dynamic = "force-dynamic";

/** 로그인한 선생님의 오늘 예약과 대기 신청 (알림용) */
export async function GET() {
  const actor = await currentActor();
  if (!actor.teacher) return NextResponse.json({ items: [], waits: [] });
  const today = todayInSeoul();
  await ensureScheduled(today);
  const store = getStore();
  const [list, rooms, settings, waits] = await Promise.all([
    store.listReservations(today),
    store.listRooms(),
    getCheckinSettings(),
    waitsFor(actor.teacher.id).catch((err) => {
      console.error(err);
      return [];
    }),
  ]);
  const roomName = (id: number) => rooms.find((x) => x.id === id)?.name ?? "특별실";
  const items = list
    .filter((r) => r.teacherId === actor.teacher!.id && (r.status === "reserved" || r.status === "in_use"))
    .map((r) => ({
      id: r.id,
      room: roomName(r.roomId),
      roomId: r.roomId,
      start: r.startTime,
      end: r.endTime,
      status: r.status,
      label: r.roleLabel,
      // 사용 확인 방식: pc(특별실 컴퓨터가 물음) · phone(이 휴대폰이 물음, 대답 없으면 releaseAt에 미사용) · off
      mode: modeOf(settings, r.roomId),
      ...checkPlan(r, today, settings.waitMinutes),
      // 노쇼 자동 해제: 이 시각까지 '쓰는 중'을 누르지 않으면 미사용으로 풀려요 (해당 없으면 null)
      noShowAt: r.status === "reserved" && !r.confirmedAt && noShowApplies(settings, r) ? noShowAt(r, today, settings.noShowMinutes) : null,
    }));
  return NextResponse.json(
    {
      today,
      now: nowTimeInSeoul(),
      items,
      waits: waits.map((w) => ({
        id: w.id,
        room: roomName(w.roomId),
        date: w.date,
        start: w.startTime,
        end: w.endTime,
        free: w.free,
        ahead: w.ahead,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
