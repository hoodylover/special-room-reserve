import { NextResponse, type NextRequest } from "next/server";
import { getPcStatus, isAuthorized } from "@/lib/pc";
import { NotFoundError } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/pc/status?room=3  → 지금 이 특별실의 예약과 "물어볼지" 여부 */
export async function GET(req: NextRequest) {
  const key = req.headers.get("x-pc-key") ?? req.nextUrl.searchParams.get("key");
  if (!isAuthorized(key)) return NextResponse.json({ error: "PC 연결 키가 맞지 않아요." }, { status: 401 });
  const roomId = Number(req.nextUrl.searchParams.get("room"));
  if (!Number.isInteger(roomId) || roomId <= 0) {
    return NextResponse.json({ error: "room(특별실 번호)을 넣어 주세요." }, { status: 400 });
  }
  try {
    return NextResponse.json(await getPcStatus(roomId));
  } catch (err) {
    if (err instanceof NotFoundError) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error(err);
    return NextResponse.json({ error: "상태를 불러오지 못했어요." }, { status: 500 });
  }
}
