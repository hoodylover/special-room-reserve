import { NextResponse } from "next/server";
import { currentActor } from "@/lib/auth";
import { busySlots } from "@/lib/occupancy";
import { MAX_WEEKS } from "@/lib/series";
import { isValidDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * 예약 화면용: 고른 날짜들의 찬 시간.
 * ?dates=2026-12-08,2026-12-15 (최대 30개) &room=3 (없으면 모든 특별실) &ignore=예약번호(고치는 중인 예약)
 */
export async function GET(req: Request) {
  const actor = await currentActor();
  if (!actor.teacher && !actor.isAdmin) return NextResponse.json({ slots: [] }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const dates = (sp.get("dates") ?? "").split(",").filter((d) => isValidDate(d)).slice(0, MAX_WEEKS);
  const room = Number(sp.get("room"));
  const ignore = Number(sp.get("ignore"));
  try {
    const slots = await busySlots(dates, {
      roomId: room > 0 ? room : undefined,
      ignoreId: ignore > 0 ? ignore : undefined,
      teacherId: actor.teacher?.id ?? null,
    });
    return NextResponse.json({ slots }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ slots: [], error: true }, { status: 503 });
  }
}
