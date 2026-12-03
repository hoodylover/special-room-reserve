"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { requestSignup, type SignupState } from "./actions";

export function SignupForm() {
  const [state, action, pending] = useActionState<SignupState, FormData>(requestSignup, {});

  if (state.done) {
    return (
      <div className="space-y-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-300">
        <p className="font-bold text-amber-900">{state.done.name} 선생님, 신청했어요.</p>
        <p className="text-sm text-amber-900">아래 코드가 선생님의 교사 코드예요. 꼭 적어 두거나 사진으로 찍어 두세요. 이 화면을 벗어나면 다시 볼 수 없어요.</p>
        <p className="rounded-xl bg-white py-3 text-center font-mono text-4xl font-extrabold tracking-[0.3em] ring-1 ring-amber-200">{state.done.code}</p>
        <p className="text-sm text-slate-700">관리자가 승인하면 이 코드로 들어올 수 있어요. 승인 전에 넣으면 &lsquo;승인 대기 중&rsquo;이라고 떠요.</p>
        <Link href="/" className="btn-secondary w-full">
          처음 화면으로
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <label className="block space-y-1">
        <span className="text-sm font-semibold">이름</span>
        <input name="name" maxLength={40} required autoComplete="off" placeholder="예: 김민지 또는 과학 전담" className="field" />
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold">학교급</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["elem", "초등"],
            ["mid", "중등"],
          ].map(([v, label]) => (
            <label key={v} className="flex cursor-pointer items-center justify-center gap-2 rounded-xl py-3 font-bold ring-1 ring-slate-200 has-[:checked]:bg-blue-700 has-[:checked]:text-white">
              <input type="radio" name="schoolLevel" value={v} required className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="text-sm font-semibold">
          맡은 일 <span className="font-normal text-slate-500">(선택, 관리자가 알아보기 쉽게)</span>
        </span>
        <input name="note" maxLength={40} autoComplete="off" placeholder="예: 5-1 담임, 중등 과학" className="field" />
      </label>
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="신청 중" doneText={null} disabled={pending}>
        가입 신청하기
      </SubmitButton>
    </form>
  );
}
