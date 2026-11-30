import Link from "next/link";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** 특별실 PC 설정용: 특별실 번호 확인 + 브라우저 확인 화면 링크 */
export default async function PcSetupPage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key = "" } = await searchParams;
  const rooms = await getStore().listRooms();
  const needsKey = Boolean(process.env.PC_AGENT_KEY);
  const keyOk = !needsKey || key === process.env.PC_AGENT_KEY;
  const withKey = (path: string) => (key ? `${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}` : path);
  return (
    <main className="space-y-4">
      <header>
        <Link href="/" className="text-sm font-semibold text-blue-700">← 특별실 현황</Link>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight">특별실 PC 연결</h1>
        <p className="mt-1 text-sm text-slate-500">
          특별실 컴퓨터에서 수업 시작 때 &ldquo;실제 사용하십니까?&rdquo;를 묻는 화면이에요. 두 번 대답이 없으면 그
          시간은 미사용으로 바뀌어 다른 선생님이 예약할 수 있어요.
        </p>
      </header>
      {!keyOk && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          이 학교는 PC 연결 키를 써요. 관리자에게 받은 주소(끝에 ?key=… 가 붙은 주소)로 다시 들어와 주세요.
        </p>
      )}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-bold">특별실 컴퓨터에 설치하기 (윈도우)</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>특별실 컴퓨터에서 이 화면을 열고, 아래에서 그 특별실의 <b>설치 파일 받기</b>를 눌러요.</li>
          <li>받은 파일을 더블클릭해요. &ldquo;Windows의 PC 보호&rdquo; 창이 뜨면 <b>추가 정보 → 실행</b>을 눌러요.</li>
          <li>&ldquo;설치가 끝났어요&rdquo; 창이 뜨면 끝이에요. 다음부터는 컴퓨터를 켜면 저절로 실행돼요.</li>
        </ol>
        <p className="mt-2 text-sm text-slate-500">
          설치가 막혀 있는 컴퓨터라면 <b>브라우저로 쓰기</b>를 눌러 그 창을 켜 두세요. 같은 확인 창이 떠요.
        </p>
        <ul className="mt-3 divide-y divide-slate-100">
          {rooms.map((room) => (
            <li key={room.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="flex shrink-0 items-center whitespace-nowrap font-medium">
                <span className="mr-2 inline-flex size-8 items-center justify-center rounded-lg bg-slate-100 font-bold tabular-nums">
                  {room.id}
                </span>
                {room.name}
              </span>
              <span className="flex flex-wrap justify-end gap-2">
                {keyOk && (
                  <a href={withKey(`/api/pc/install?room=${room.id}`)} className="btn-sm bg-blue-700 text-white hover:bg-blue-800">
                    설치 파일 받기
                  </a>
                )}
                <Link href={withKey(`/pc/${room.id}`)} className="btn-sm text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-50">
                  브라우저로 쓰기
                </Link>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-slate-500">
        지우려면 <a className="underline" href="/api/pc/install?uninstall=1">삭제 파일</a>을 받아 더블클릭해요.
      </p>
    </main>
  );
}
