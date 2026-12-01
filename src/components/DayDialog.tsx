"use client";

import { useRef } from "react";

/**
 * 누르면 가운데에 뜨는 창 (특별실 한 곳의 그날 예약 자세히 보기·고치기).
 * 내용(children)은 서버에서 그린 그대로 넣는다.
 */
export function DayDialog({
  title,
  label,
  className,
  trigger,
  children,
}: {
  title: React.ReactNode;
  /** 화면 읽기 프로그램용 버튼 이름 */
  label: string;
  className?: string;
  trigger: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label={label} title={label} className={className} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] max-h-[85dvh] overflow-hidden rounded-2xl p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/40"
        onClick={(e) => {
          // 창 바깥(어두운 곳)을 누르면 닫는다
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h3 className="min-w-0 truncate text-lg font-extrabold">{title}</h3>
            <button type="button" onClick={() => ref.current?.close()} className="btn-ghost" aria-label="닫기">
              ✕
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        </div>
      </dialog>
    </>
  );
}
