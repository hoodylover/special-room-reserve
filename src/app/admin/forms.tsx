"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { addTeachers, adminLogin, reissueCode, setupAdmin, type IssuedCodes } from "./actions";

export function SetupForm() {
  const [state, action, pending] = useActionState(setupAdmin, {});
  return (
    <form action={action} className="space-y-3">
      <input name="code" type="password" autoComplete="new-password" placeholder="관리자 코드 (4자 이상)" className="field" />
      <input name="again" type="password" autoComplete="new-password" placeholder="한 번 더 입력" className="field" />
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" doneText={null} disabled={pending}>
        관리자 코드 만들기
      </SubmitButton>
    </form>
  );
}

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLogin, {});
  return (
    <form action={action} className="space-y-3">
      <input name="code" type="password" autoFocus placeholder="관리자 코드" className="field" />
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="확인 중" doneText={null} disabled={pending}>
        관리자로 들어가기
      </SubmitButton>
    </form>
  );
}

function IssuedList({ state }: { state: IssuedCodes }) {
  return (
    <>
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      {state.issued && state.issued.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-300">
          <p className="mb-2 text-sm font-bold text-amber-900">
            새 교사 코드예요. 이 화면을 벗어나면 다시 볼 수 없으니 지금 선생님들께 전해 주세요.
          </p>
          <table className="w-full text-sm">
            <tbody>
              {state.issued.map((x) => (
                <tr key={x.name + x.code} className="border-t border-amber-200">
                  <td className="py-1.5 font-semibold">{x.name}</td>
                  <td className="py-1.5 text-right font-mono text-lg font-bold tracking-widest">{x.code}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" onClick={() => window.print()} className="btn-sm mt-2 bg-white ring-1 ring-amber-300">
            인쇄하기
          </button>
        </div>
      )}
    </>
  );
}

export function TeacherAdder() {
  const [state, action, pending] = useActionState(addTeachers, {});
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-2">
        <textarea
          name="names"
          rows={4}
          placeholder={"한 줄에 한 명씩\n김민지\n박서준"}
          className="field"
        />
        <div className="flex flex-wrap items-center gap-2">
          <select name="schoolLevel" defaultValue="" className="field h-10 w-32" aria-label="학교급">
            <option value="">학교급 모름</option>
            <option value="elem">모두 초등</option>
            <option value="mid">모두 중등</option>
          </select>
          <SubmitButton className="btn-primary" pendingText="만드는 중" doneText={null} disabled={pending}>
            교사 추가하고 코드 만들기
          </SubmitButton>
        </div>
      </form>
      <IssuedList state={state} />
    </div>
  );
}

export function ReissueButton({ id, name }: { id: number; name: string }) {
  const [state, action, pending] = useActionState(reissueCode, {});
  return (
    <form action={action} className="contents">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="name" value={name} />
      {state.issued?.[0] ? (
        <span className="px-3 font-mono text-base font-bold tracking-widest text-amber-800">{state.issued[0].code}</span>
      ) : (
        <SubmitButton className="btn-sm text-blue-700 hover:bg-blue-50" pendingText="만드는 중" doneText={null} disabled={pending}>
          코드 새로 만들기
        </SubmitButton>
      )}
      {state.error && <span className="text-xs text-rose-600">{state.error}</span>}
    </form>
  );
}
