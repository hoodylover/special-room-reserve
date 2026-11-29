import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { handlePcEvent, isAuthorized, PC_EVENTS, type PcEvent } from "@/lib/pc";
import { NotFoundError } from "@/lib/types";

/**
 * POST /api/pc/event
 * body: { "room": 3, "event": "confirm" | "unused" | "power_on" | "power_off", "reservationId"?: 12 }
 */
export async function POST(req: NextRequest) {
  const key = req.headers.get("x-pc-key") ?? req.nextUrl.searchParams.get("key");
  if (!isAuthorized(key)) return NextResponse.json({ error: "PC 연결 키가 맞지 않아요." }, { status: 401 });

  let body: { room?: unknown; event?: unknown; reservationId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON 형식으로 보내 주세요." }, { status: 400 });
  }
  const roomId = Number(body.room);
  const event = String(body.event) as PcEvent;
  const reservationId =
    body.reservationId === undefined || body.reservationId === null ? undefined : Number(body.reservationId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return NextResponse.json({ error: "room(특별실 번호)을 넣어 주세요." }, { status: 400 });
  }
  if (!PC_EVENTS.includes(event)) {
    return NextResponse.json({ error: `event는 ${PC_EVENTS.join(", ")} 중 하나예요.` }, { status: 400 });
  }
  if (reservationId !== undefined && !Number.isInteger(reservationId)) {
    return NextResponse.json({ error: "reservationId가 올바르지 않아요." }, { status: 400 });
  }

  try {
    const result = await handlePcEvent(roomId, event, reservationId);
    if (result.changed) revalidatePath("/");
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof NotFoundError) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error(err);
    return NextResponse.json({ error: "상태를 바꾸지 못했어요." }, { status: 500 });
  }
}
