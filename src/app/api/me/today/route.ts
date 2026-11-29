import { NextResponse } from "next/server";
import { currentActor } from "@/lib/auth";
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
  const [list, rooms] = await Promise.all([store.listReservations(today), store.listRooms()]);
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
    }));
  return NextResponse.json({ today, now: nowTimeInSeoul(), items }, { headers: { "cache-control": "no-store" } });
}
