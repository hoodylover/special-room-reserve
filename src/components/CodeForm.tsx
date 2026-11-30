"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Spinner } from "./SubmitButton";

/**
 * 여럿이 함께 쓰는 특별실 화면용 버튼.
 * needCode면 누를 때 숫자 키패드가 떠서 교사 코드를 받은 뒤 보낸다 (사진의 출입 키패드처럼).
 */
export function CodeForm({
  action,
  fields,
  needCode,
  prompt,
  className,
  children,
}: {
  action: (form: FormData) => void | Promise<void>;
  fields: Record<string, string | number>;
  needCode: boolean;
  prompt: string;
  className: string;
  children: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");

  const submit = () => {
    setOpen(false);
    // 상태 반영 뒤 보내기
    window.setTimeout(() => formRef.current?.requestSubmit(), 0);
  };

  return (
    <>
      <form ref={formRef} action={action}>
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="code" value={needCode ? code : ""} />
        <Trigger
          className={className}
          onClick={(e) => {
            if (needCode) {
              e.preventDefault();
              setCode("");
              setOpen(true);
            }
          }}
        >
          {children}
        </Trigger>
      </form>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="교사 코드 입력"
            className="w-full max-w-xs space-y-4 rounded-3xl bg-white p-5 text-slate-900 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-center text-base font-bold">{prompt}</p>
            <p className="h-12 rounded-xl bg-slate-100 text-center text-3xl font-bold leading-[3rem] tracking-[0.4em]">
              {"●".repeat(code.length) || <span className="text-base font-medium tracking-normal text-slate-400">교사 코드</span>}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "지움", "0", "확인"].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (k === "지움") setCode((c) => c.slice(0, -1));
                    else if (k === "확인") {
                      if (code.length >= 4) submit();
                    } else setCode((c) => (c.length < 8 ? c + k : c));
                  }}
                  className={`h-14 rounded-2xl text-xl font-bold active:scale-95 ${
                    k === "확인"
                      ? "bg-blue-700 text-white disabled:opacity-40"
                      : k === "지움"
                        ? "bg-slate-100 text-base text-slate-600"
                        : "bg-slate-50 ring-1 ring-slate-200"
                  }`}
                  disabled={k === "확인" && code.length < 4}
                >
                  {k}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setOpen(false)} className="w-full py-2 text-sm font-semibold text-slate-500">
              닫기
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Trigger({
  className,
  onClick,
  children,
}: {
  className: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`inline-flex items-center justify-center gap-2 ${className}`} onClick={onClick} disabled={pending} aria-busy={pending}>
      {pending ? (
        <>
          <Spinner /> 처리 중
        </>
      ) : (
        children
      )}
    </button>
  );
}
