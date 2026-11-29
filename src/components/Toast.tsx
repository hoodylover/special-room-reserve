"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 저장·삭제 뒤 결과 알림. 화면 아래에 잠깐 떠서, 스크롤 위치와 상관없이 보인다.
 * 주소의 ?notice=…&tone=error 를 읽는다. tone=error면 빨간색으로 오래 남는다.
 * (useSearchParams를 쓰면 레이아웃에 Suspense가 필요하고, 그러면 저장 뒤 화면 이동이 멈춰서
 *  주소를 직접 살핀다.)
 */
export function Toast() {
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const seen = useRef("");

  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(window.location.search);
      const text = q.get("kiosk") === "1" ? "" : (q.get("notice") ?? "");
      const key = window.location.search;
      if (key === seen.current) return;
      seen.current = key;
      setMsg(text ? { text, error: q.get("tone") === "error" } : null);
    };
    read();
    const id = window.setInterval(read, 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), msg.error ? 8000 : 4000);
    return () => window.clearTimeout(t);
  }, [msg]);

  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex justify-center px-4">
      <p
        role={msg.error ? "alert" : "status"}
        className={`toast-in pointer-events-auto flex max-w-lg items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${
          msg.error ? "bg-rose-600" : "bg-slate-800"
        }`}
      >
        <span aria-hidden>{msg.error ? "!" : "✓"}</span>
        <span className="flex-1">{msg.text}</span>
        <button type="button" onClick={() => setMsg(null)} className="-my-1 -mr-1 rounded-lg px-2 py-1 opacity-80 hover:bg-white/10" aria-label="알림 닫기">
          ✕
        </button>
      </p>
    </div>
  );
}
