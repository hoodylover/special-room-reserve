import Link from "next/link";
import { SetupNotice } from "@/components/SetupNotice";
import { signupOpen } from "@/lib/signup";
import { load } from "@/lib/store/load";
import { SignupForm } from "./SignupForm";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const loaded = await load(() => signupOpen());
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  return (
    <main className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">교사 가입 신청</h1>
      {loaded.data ? (
        <>
          <p className="text-sm text-slate-600">
            신청하면 바로 교사 코드가 나와요. 관리자가 승인하면 그 코드로 들어와 특별실을 예약할 수 있어요.
          </p>
          <SignupForm />
          <p className="text-xs text-slate-500">실명 대신 &lsquo;과학 전담&rsquo;처럼 적어도 돼요. 학생 정보는 적지 마세요.</p>
        </>
      ) : (
        <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700 ring-1 ring-slate-200">
          지금은 가입 신청을 받지 않아요. 관리자에게 교사 코드를 받아 주세요.
        </p>
      )}
      <Link href="/login" className="block text-center text-sm font-semibold text-blue-700">
        이미 코드가 있어요 → 들어가기
      </Link>
    </main>
  );
}
