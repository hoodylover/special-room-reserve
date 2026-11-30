import Link from "next/link";
import { MemoBoard } from "@/components/MemoBoard";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { load } from "@/lib/store/load";
import { MEMO_KIND_LABEL, type Memo, type MemoKind } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 공유 사항 탭: 공유 메모 / 공지사항을 모아서 본다 */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ tab?: string; room?: string }> }) {
  const sp = await searchParams;
  const tab: MemoKind = sp.tab === "notice" ? "notice" : "memo";
  const roomFilter = Number(sp.room) || 0;

  const loaded = await load(async (store) => {
    const memos = store.listMemos(300).then(
      (m) => ({ ok: true as const, list: m }),
      (err) => {
        console.error("[memos]", err);
        return { ok: false as const, list: [] as Memo[] };
      },
    );
    return Promise.all([memos, store.memoKindsReady().catch(() => false), store.listRooms(), currentActor()]);
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [memos, kindsReady, rooms, actor] = loaded.data;

  const byKind = (k: MemoKind) => memos.list.filter((m) => m.kind === k);
  const list = byKind(tab).filter((m) => !roomFilter || m.roomId === roomFilter);
  const usedRooms = rooms.filter((r) => byKind(tab).some((m) => m.roomId === r.id));
  const href = (t: MemoKind, room = 0) => `/board?tab=${t}${room ? `&room=${room}` : ""}`;
  const returnTo = href(tab, roomFilter);

  return (
    <main className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">공유 사항</h1>
        <p className="mt-0.5 text-sm text-slate-500">선생님들이 같이 보는 메모와 공지를 한곳에 모았어요.</p>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1 sm:inline-grid sm:w-96" role="tablist" aria-label="공유 사항 종류">
        {(["memo", "notice"] as const).map((k) => (
          <Link
            key={k}
            href={href(k)}
            role="tab"
            aria-selected={tab === k}
            className={`rounded-lg px-3 py-2 text-center text-sm font-bold ${
              tab === k ? "bg-white text-sky-800 shadow-sm" : "text-slate-600 hover:bg-white/60"
            }`}
          >
            {k === "memo" ? "📝" : "📢"} {MEMO_KIND_LABEL[k]}
            <span className="ml-1 text-xs font-semibold text-slate-400">{byKind(k).length}</span>
          </Link>
        ))}
      </div>

      {usedRooms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-xs font-semibold text-slate-500">특별실별</span>
          <Link href={href(tab)} className={`btn-sm ${roomFilter ? "ring-1 ring-slate-200" : "bg-slate-800 text-white"}`}>
            전체
          </Link>
          {usedRooms.map((r) => (
            <Link key={r.id} href={href(tab, r.id)} className={`btn-sm ${roomFilter === r.id ? "bg-slate-800 text-white" : "ring-1 ring-slate-200"}`}>
              {r.name}
            </Link>
          ))}
        </div>
      )}

      <MemoBoard
        wide
        kind={tab}
        memos={list}
        rooms={rooms}
        actor={actor}
        returnTo={returnTo}
        broken={!memos.ok || (tab === "notice" && !kindsReady)}
      />
    </main>
  );
}
