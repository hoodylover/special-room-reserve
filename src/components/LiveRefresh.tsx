"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * 실시간 반영: 몇 초마다 바뀐 게 있는지만 가볍게 묻고, 바뀌었을 때만 화면을 새로 그린다.
 * 다른 선생님이 예약하거나 상태를 바꾸면 곧바로 보인다. 1분마다는 시간 흐름(자동 사용 중 등)을 위해 새로 그린다.
 */
export function LiveRefresh({ date, seconds = 5 }: { date: string; seconds?: number }) {
  const router = useRouter();
  const last = useRef<string | null>(null);
  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/live?date=${date}`, { cache: "no-store" });
        if (!res.ok) return;
        const { v } = (await res.json()) as { v: string };
        if (last.current !== null && last.current !== v && !stop) router.refresh();
        last.current = v;
      } catch {
        // 네트워크가 잠깐 끊겨도 다음 번에 다시 확인
      }
    };
    check();
    const fast = window.setInterval(check, seconds * 1000);
    const minute = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      window.clearInterval(fast);
      window.clearInterval(minute);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, date, seconds]);
  return null;
}
