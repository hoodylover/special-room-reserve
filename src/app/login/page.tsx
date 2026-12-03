import Link from "next/link";
import { signupOpen } from "@/lib/signup";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next?.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  const canSignup = await signupOpen().catch(() => false);
  return (
    <main className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">교사 코드로 들어가기</h1>
      <p className="text-sm text-slate-600">
        관리자에게 받은 숫자 코드를 입력하세요. 들어오면 내 예약만 고치거나 취소할 수 있고, 내 특별실 시간이 되면 알림을 받아요.
      </p>
      <LoginForm next={next} />
      {canSignup && (
        <Link href="/signup" className="block rounded-2xl bg-slate-50 p-3 text-center text-sm font-semibold text-blue-700 ring-1 ring-slate-200 hover:bg-blue-50">
          코드가 없어요 → 가입 신청하기
        </Link>
      )}
      <p className="text-xs text-slate-500">함께 쓰는 컴퓨터라면 다 쓴 뒤 오른쪽 위 &lsquo;나가기&rsquo;를 눌러 주세요.</p>
    </main>
  );
}
