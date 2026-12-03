"use client";

import Link from "next/link";
import { LEVEL_COOKIE, VIEW_LABEL, type ViewLevel } from "@/lib/level";

/**
 * 초등 | 중등 (| 초중등) 바꿔 보기. 고른 것은 이 기기에 기억해서(쿠키 1년)
 * 다음에 '지금 전담 수업'·홈·시간표를 열 때 먼저 보여 준다.
 * 고른 적이 없으면 들어온 선생님의 학교급으로 자동으로 맞춘다.
 */
export function LevelTabs({
  level,
  hrefs,
  suffix = "",
  className = "",
}: {
  level: ViewLevel;
  hrefs: Partial<Record<ViewLevel, string>>;
  suffix?: string;
  className?: string;
}) {
  const remember = (lv: ViewLevel) => {
    try {
      document.cookie = `${LEVEL_COOKIE}=${lv}; path=/; max-age=31536000; samesite=lax`;
    } catch {}
  };
  const items = (["elem", "mid", "all"] as const).filter((lv) => hrefs[lv]);
  return (
    <nav
      className={`grid gap-1 rounded-xl bg-slate-200/70 p-1 text-sm font-bold ${items.length === 3 ? "grid-cols-3" : "grid-cols-2"} ${className}`}
      aria-label="학교급"
    >
      {items.map((lv) => (
        <Link
          key={lv}
          href={hrefs[lv]!}
          onClick={() => remember(lv)}
          aria-current={lv === level ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-center ${
            lv === level ? (lv === "mid" ? "bg-indigo-700 text-white shadow-sm" : "bg-white text-slate-900 shadow-sm") : "text-slate-600"
          }`}
        >
          {VIEW_LABEL[lv]}
          {lv !== "all" && suffix}
        </Link>
      ))}
    </nav>
  );
}
