import Link from "next/link";
import { logout } from "@/app/actions";
import { currentActor, type Actor } from "@/lib/auth";
import { InstallApp } from "./InstallApp";

/** 모든 화면 위에 있는 줄: 홈·공유 사항 버튼, 로그인한 선생님, 관리 */
export async function TopBar() {
  let actor: Actor = { teacher: null, isAdmin: false };
  try {
    actor = await currentActor();
  } catch {
    // 설정 전에는 로그인 정보 없이 보여 준다
  }
  const signedIn = actor.teacher || actor.isAdmin;
  return (
    <nav className="mb-5 flex flex-wrap items-center gap-1.5 sm:gap-2">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-sm font-bold sm:px-3 text-slate-800 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        <span aria-hidden>🏠</span> 홈
      </Link>
      <Link
        href="/board"
        className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-sm font-bold sm:px-3 text-slate-800 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        <span aria-hidden>📋</span> 공유<span className="hidden sm:inline"> 사항</span>
      </Link>
      <Link
        href="/stats"
        aria-label="사용 통계"
        className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-sm font-bold sm:px-3 text-slate-800 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        <span aria-hidden>📊</span> <span className="hidden sm:inline">사용 통계</span>
      </Link>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <InstallApp />
        {signedIn ? (
          <>
            <span className="hidden text-sm font-semibold text-slate-600 sm:inline">
              {actor.teacher ? `${actor.teacher.name} 선생님` : "관리자"}
            </span>
            <form action={logout}>
              <button type="submit" className="btn-sm text-slate-500 hover:bg-slate-100">
                나가기
              </button>
            </form>
          </>
        ) : (
          <Link href="/login" className="btn-sm bg-blue-700 text-white hover:bg-blue-800">
            <span className="sm:hidden">로그인</span>
            <span className="hidden sm:inline">교사 코드로 들어가기</span>
          </Link>
        )}
        <Link href="/admin" className="btn-sm text-slate-500 hover:bg-slate-100">
          관리
        </Link>
      </div>
    </nav>
  );
}
