import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { currentActor } from "@/lib/auth";
import { CHECK_MODE_LABEL, getCheckinSettings, modeOf } from "@/lib/checkin";
import { getStore } from "@/lib/store";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

/** 특별실 문 앞에 붙일 QR. 휴대폰으로 찍으면 그 특별실 화면에서 '쓰고 있어요'·'안 써요'를 누를 수 있어요. */
export default async function QrPage() {
  if (!(await currentActor()).isAdmin) redirect("/admin");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const [rooms, settings] = await Promise.all([getStore().listRooms(), getCheckinSettings()]);
  const cards = await Promise.all(
    rooms.map(async (r) => {
      const url = `${origin}/rooms/${r.id}`;
      const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
      return { room: r, url, svg, mode: modeOf(settings, r.id) };
    }),
  );
  return (
    <main className="space-y-4">
      <div className="space-y-2 print:hidden">
        <Link href="/admin#checkin" className="text-sm font-semibold text-blue-700">
          ← 관리
        </Link>
        <h1 className="text-2xl font-extrabold tracking-tight">문 앞 QR 인쇄</h1>
        <p className="text-sm text-slate-600">
          특별실 문 앞에 붙여 두면, 선생님이 휴대폰 카메라로 찍어 바로 &lsquo;쓰고 있어요&rsquo; 또는 &lsquo;안 써요&rsquo;를 누를 수 있어요.
          교사 코드로 한 번 들어온 휴대폰은 코드를 다시 묻지 않아요. 비어 있으면 그 자리에서 바로 사용도 할 수 있어요.
        </p>
        <PrintButton />
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
        {cards.map(({ room, url, svg, mode }) => (
          <li key={room.id} className="break-inside-avoid rounded-2xl bg-white p-5 text-center ring-1 ring-slate-300">
            <p className="text-2xl font-extrabold">{room.name}</p>
            <p className="mt-1 text-sm font-semibold text-slate-600">수업 시작 때 휴대폰으로 찍어 주세요</p>
            <div className="mx-auto mt-3 w-48 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-2 text-sm text-slate-700">실제 사용하십니까? → 쓰고 있어요 / 안 써요</p>
            <p className="mt-1 break-all text-xs text-slate-400">{url}</p>
            <p className="mt-1 text-xs text-slate-400 print:hidden">확인 방식: {CHECK_MODE_LABEL[mode]}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
