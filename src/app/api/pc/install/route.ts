import { NextResponse, type NextRequest } from "next/server";
import { isAuthorized } from "@/lib/pc";
import { batFile } from "@/lib/pcInstall";

export const dynamic = "force-dynamic";

/**
 * GET /api/pc/install?room=3        → 설치 파일 (special-room-popup-3.bat)
 * GET /api/pc/install?uninstall=1   → 삭제 파일
 * PC_AGENT_KEY를 쓰면 &key=... 도 붙여요.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const key = sp.get("key") ?? "";
  if (!isAuthorized(key)) return NextResponse.json({ error: "PC 연결 키가 맞지 않아요." }, { status: 401 });

  const script = new URL("/api/pc/install/script", req.nextUrl.origin);
  let filename: string;
  let title: string;
  if (sp.get("uninstall")) {
    script.searchParams.set("uninstall", "1");
    filename = "special-room-popup-uninstall.bat";
    title = "Removing special room popup";
  } else {
    const room = Number(sp.get("room"));
    if (!Number.isInteger(room) || room <= 0) {
      return NextResponse.json({ error: "room(특별실 번호)을 넣어 주세요." }, { status: 400 });
    }
    script.searchParams.set("room", String(room));
    if (key) script.searchParams.set("key", key);
    const wait = sp.get("wait");
    if (wait) script.searchParams.set("wait", wait);
    filename = `special-room-popup-${room}.bat`;
    title = `Installing special room popup (room ${room})`;
  }
  return new NextResponse(batFile(script.toString(), title), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
