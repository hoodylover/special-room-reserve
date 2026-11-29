import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { isValidDate, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 화면이 바뀐 게 있는지 확인하는 가벼운 주소. 그날 예약 상태의 지문만 돌려준다. */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("date");
  const date = isValidDate(raw) ? raw : todayInSeoul();
  try {
    const list = await getStore().listReservations(date);
    const v = createHash("sha1")
      .update(list.map((r) => `${r.id}:${r.status}:${r.updatedAt}`).join("|"))
      .digest("hex")
      .slice(0, 16);
    return NextResponse.json({ v }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ v: "error" }, { status: 503 });
  }
}
