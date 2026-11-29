"use client";

import { SubmitButton } from "@/components/SubmitButton";
import { useActionState } from "react";
import { login } from "@/app/actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <input type="hidden" name="next" value={next} />
      <input
        name="code"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        autoFocus
        maxLength={8}
        placeholder="교사 코드 6자리"
        className="field text-center text-2xl font-bold tracking-[0.3em]"
        aria-invalid={!!state.error}
      />
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="확인 중" doneText={null} disabled={pending}>
        들어가기
      </SubmitButton>
    </form>
  );
}
