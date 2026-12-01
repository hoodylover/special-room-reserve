"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

/** 마지막으로 누른 버튼. 저장 뒤 화면이 다시 그려진 다음 그 버튼에 '저장됨'을 보여 준다. */
let lastSubmit: { id: string; at: number; until?: number } | null = null;

/**
 * 저장·삭제 버튼. 누르면 바로 '저장 중' 표시와 함께 같은 줄 입력칸이 스켈레톤으로 반짝이고,
 * 끝나면 잠깐 '저장됨 ✓' (실패하면 '확인 필요')을 보여 준다.
 * 같은 <form> 안에 있어야 한다.
 */
export function SubmitButton({
  children,
  className = "",
  pendingText = "저장 중",
  doneText = "저장됨",
  disabled,
  name,
  value,
  formAction,
}: {
  /** 같은 폼을 다른 동작으로 보낼 때 (예: 예약 폼의 '대기 신청') */
  formAction?: (form: FormData) => void | Promise<void>;
  name?: string;
  value?: string;
  children: React.ReactNode;
  className?: string;
  pendingText?: string;
  /** null이면 끝난 뒤 표시를 하지 않는다 (삭제처럼 줄이 사라지는 경우) */
  doneText?: string | null;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  const ref = useRef<HTMLButtonElement>(null);
  const [flash, setFlash] = useState<"done" | "fail" | null>(null);

  useEffect(() => {
    if (pending) {
      lastSubmit = { id: keyOf(ref.current), at: Date.now() };
      setFlash(null);
      return;
    }
    const now = Date.now();
    if (!lastSubmit || lastSubmit.id !== keyOf(ref.current) || now - lastSubmit.at > 20_000) return;
    if (doneText === null) return;
    // 화면이 두어 번 다시 그려질 수 있어서, 처음 보여 준 때부터 2초 남짓 계속 보여 준다
    lastSubmit.until ??= now + 2200;
    if (now >= lastSubmit.until) return;
    // 서버가 실패를 알리면 주소에 tone=error가 붙어 돌아온다
    const failed = new URLSearchParams(window.location.search).get("tone") === "error";
    setFlash(failed ? "fail" : "done");
    const t = window.setTimeout(() => setFlash(null), lastSubmit.until - now);
    return () => window.clearTimeout(t);
  }, [pending, doneText]);

  const label = pending ? (
    <>
      <Spinner />
      {pendingText}
    </>
  ) : flash === "done" ? (
    <>✓ {doneText}</>
  ) : flash === "fail" ? (
    <>! 확인 필요</>
  ) : (
    children
  );

  return (
    <button
      ref={ref}
      type="submit"
      name={name}
      value={value}
      formAction={formAction}
      disabled={pending || disabled}
      aria-busy={pending}
      data-pending={pending ? "true" : undefined}
      data-flash={flash ?? undefined}
      data-label={typeof children === "string" ? children : undefined}
      className={`relative gap-1.5 whitespace-nowrap ${className}`}
    >
      {label}
    </button>
  );
}

/**
 * 저장 뒤 화면이 새로 그려지면 버튼도 새로 만들어진다. 같은 버튼인지는
 * 화면 주소 + 같은 폼의 숨은 값(id 등) + 버튼 이름으로 알아본다.
 */
function keyOf(btn: HTMLButtonElement | null): string {
  if (!btn) return "";
  const hidden = btn.form
    ? [...btn.form.querySelectorAll<HTMLInputElement>("input[type=hidden]")]
        .filter((i) => !i.name.startsWith("$")) // React가 넣는 내부 값은 빼고
        .map((i) => `${i.name}=${i.value}`).join("&")
    : "";
  return `${location.pathname}|${hidden}|${btn.dataset.label ?? ""}`;
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}
