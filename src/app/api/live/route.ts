import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { releaseNoResponse } from "@/lib/checkin";
import { getStore } from "@/lib/store";
import { isValidDate, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 화면이 바뀐 게 있는지 확인하는 가벼운 주소. 그날 예약 상태의 지문만 돌려준다. */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("date");
  const date = isValidDate(raw) ? raw : todayInSeoul();
  try {
    // 화면이 열려 있는 동안 휴대폰 확인 무응답 예약을 풀어 준다 (20초에 한 번)
    if (date === todayInSeoul()) await releaseNoResponse().catch((err) => console.error(err));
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
