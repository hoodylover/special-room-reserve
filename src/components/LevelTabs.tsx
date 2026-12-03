"use client";

import Link from "next/link";
import { LEVEL_COOKIE, LEVEL_LABEL, type Level } from "@/lib/level";

/**
 * 초등 | 중등 바꿔 보기. 고른 학교급은 이 기기에 기억해서(쿠키 1년)
 * 다음에 '지금 전담 수업'·시간표·예약 화면을 열 때 먼저 보여 준다.
 */
export function LevelTabs({
  level,
  hrefs,
  suffix = "",
  className = "",
}: {
  level: Level;
  hrefs: Record<Level, string>;
  suffix?: string;
  className?: string;
}) {
  const remember = (lv: Level) => {
    try {
      document.cookie = `${LEVEL_COOKIE}=${lv}; path=/; max-age=31536000; samesite=lax`;
    } catch {}
  };
  return (
    <nav className={`grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 text-sm font-bold ${className}`} aria-label="학교급">
      {(["elem", "mid"] as const).map((lv) => (
        <Link
          key={lv}
          href={hrefs[lv]}
          onClick={() => remember(lv)}
          aria-current={lv === level ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-center ${
            lv === level ? (lv === "mid" ? "bg-indigo-700 text-white shadow-sm" : "bg-white text-slate-900 shadow-sm") : "text-slate-600"
          }`}
        >
          {LEVEL_LABEL[lv]}
          {suffix}
        </Link>
      ))}
    </nav>
  );
}
