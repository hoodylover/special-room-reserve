import { NextResponse } from "next/server";
import { currentActor } from "@/lib/auth";
import { checkPlan, getCheckinSettings, modeOf } from "@/lib/checkin";
import { ensureScheduled } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { nowTimeInSeoul, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 로그인한 선생님의 오늘 예약 (알림용) */
export async function GET() {
  const actor = await currentActor();
  if (!actor.teacher) return NextResponse.json({ items: [] });
  const today = todayInSeoul();
  await ensureScheduled(today);
  const store = getStore();
  const [list, rooms, settings] = await Promise.all([store.listReservations(today), store.listRooms(), getCheckinSettings()]);
  const items = list
    .filter((r) => r.teacherId === actor.teacher!.id && (r.status === "reserved" || r.status === "in_use"))
    .map((r) => ({
      id: r.id,
      room: rooms.find((x) => x.id === r.roomId)?.name ?? "특별실",
      roomId: r.roomId,
      start: r.startTime,
      end: r.endTime,
      status: r.status,
      label: r.roleLabel,
      // 사용 확인 방식: pc(특별실 컴퓨터가 물음) · phone(이 휴대폰이 물음, 대답 없으면 releaseAt에 미사용) · off
      mode: modeOf(settings, r.roomId),
      ...checkPlan(r, today, settings.waitMinutes),
    }));
  return NextResponse.json({ today, now: nowTimeInSeoul(), items }, { headers: { "cache-control": "no-store" } });
}
