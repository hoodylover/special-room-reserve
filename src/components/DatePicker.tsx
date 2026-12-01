"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/** 홈 특별실 현황 위의 날짜 고르기: ‹ 날짜 › 와 달력, 다른 날이면 「오늘」 */
export function DatePicker({
  date,
  label,
  prev,
  next,
  today,
}: {
  date: string;
  label: string;
  prev: string;
  next: string;
  today: string;
}) {
  const router = useRouter();
  const go = (d: string) => router.push(d === today ? "/" : `/?date=${d}`, { scroll: false });

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Link href={`/?date=${prev}`} scroll={false} className="btn-ghost !px-2 !py-1" aria-label="이전 날짜">
        ‹
      </Link>
      <label className="relative min-w-0 cursor-pointer truncate rounded-lg px-2 py-1 text-sm font-bold hover:bg-slate-50">
        {label}
        <span className="ml-1 text-xs font-semibold text-blue-700">📅</span>
        <input
          type="date"
          value={date}
          aria-label="날짜 고르기"
          onChange={(e) => e.target.value && go(e.target.value)}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              // showPicker가 없는 브라우저는 그냥 입력칸으로
            }
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
      <Link href={`/?date=${next}`} scroll={false} className="btn-ghost !px-2 !py-1" aria-label="다음 날짜">
        ›
      </Link>
      {date !== today && (
        <Link href="/" scroll={false} className="btn-sm shrink-0 bg-blue-600 text-white hover:bg-blue-700">
          오늘
        </Link>
      )}
    </div>
  );
}
