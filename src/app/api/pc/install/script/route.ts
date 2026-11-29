import { NextResponse, type NextRequest } from "next/server";
import { getStore } from "@/lib/store";
import { isAuthorized } from "@/lib/pc";
import { installScript, uninstallScript } from "@/lib/pcInstall";

export const dynamic = "force-dynamic";

const text = (body: string, status = 200) =>
  new NextResponse(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

/** 설치 파일(.bat)이 내려받아 실행하는 PowerShell 스크립트 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  if (sp.get("uninstall")) return text(uninstallScript());

  const key = sp.get("key") ?? "";
  if (!isAuthorized(key)) return NextResponse.json({ error: "PC 연결 키가 맞지 않아요." }, { status: 401 });
  const room = Number(sp.get("room"));
  const found = Number.isInteger(room) ? (await getStore().listRooms()).find((r) => r.id === room) : undefined;
  if (!found) {
    return text(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('특별실 ${Number.isInteger(room) ? room : "?"}번을 찾을 수 없어요. 특별실 PC 연결 화면에서 설치 파일을 다시 받아 주세요.', '특별실 사용 확인') | Out-Null; exit 1`,
    );
  }
  const waitMinutes = Math.min(Math.max(Number(sp.get("wait")) || 5, 1), 30);
  return text(
    installScript({ server: req.nextUrl.origin, room: found.id, roomName: found.name, key, waitMinutes }),
  );
}
