"use client";

import { useRef } from "react";
import type { Period } from "@/lib/types";

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const fromMin = (n: number) => {
  const v = Math.max(0, Math.min(23 * 60 + 59, n));
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};

/**
 * 시정 입력 칸 (초등·중등). '뒤 시간도 같이 밀기'가 켜져 있으면
 * 한 칸을 바꿀 때 그 뒤 칸들이 같은 만큼 같이 움직인다 (수업 길이·쉬는 시간은 그대로).
 * 예: 1교시 시작을 09:00 → 08:50 으로 바꾸면 모든 교시가 10분 당겨진다.
 */
export function PeriodTimes({ elem, middle }: { elem: (Period | null)[]; middle: Period[] }) {
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef<HTMLInputElement>(null);
  const before = useRef(new Map<string, string>());

  // 그룹(초등 "" / 중등 "m")의 칸을 순서대로: 1교시 시작, 1교시 끝, 2교시 시작 …
  const fields = (prefix: string) => {
    const list: HTMLInputElement[] = [];
    for (let no = 1; no <= elem.length; no++) {
      for (const k of ["start", "end"]) {
        const el = box.current?.querySelector<HTMLInputElement>(`input[name="${prefix}${k}${no}"]`);
        if (el) list.push(el);
      }
    }
    return list;
  };

  const remember = (e: React.FocusEvent<HTMLInputElement>) => before.current.set(e.target.name, e.target.value);
  const shift = (e: React.ChangeEvent<HTMLInputElement>, prefix: string) => {
    const el = e.target;
    const old = before.current.get(el.name) ?? "";
    before.current.set(el.name, el.value);
    if (!follow.current?.checked || !old || !el.value) return;
    const d = toMin(el.value) - toMin(old);
    if (d === 0) return;
    const list = fields(prefix);
    for (const f of list.slice(list.indexOf(el) + 1)) {
      if (f.value) {
        f.value = fromMin(toMin(f.value) + d);
        before.current.set(f.name, f.value);
      }
    }
  };

  // 고른 모드에서 안 쓰는 쪽은 흐리게 (form.group 안의 .mode-elem / .mode-mid 라디오)
  const dim = (prefix: string) =>
    prefix === "m" ? "group-has-[.mode-elem:checked]:opacity-35" : "group-has-[.mode-mid:checked]:opacity-35";
  const cell = (prefix: string, k: "start" | "end", no: number, value: string, label: string) => (
    <input
      type="time"
      name={`${prefix}${k}${no}`}
      defaultValue={value}
      onFocus={remember}
      onChange={(e) => shift(e, prefix)}
      className={`field px-1.5 py-1.5 ${dim(prefix)}`}
      aria-label={label}
    />
  );

  return (
    <div ref={box} className="space-y-2">
      <label className="flex items-start gap-2 rounded-xl bg-blue-50 p-2.5 text-sm ring-1 ring-blue-200">
        <input ref={follow} type="checkbox" defaultChecked className="mt-1" />
        <span>
          <b>뒤 시간도 같이 밀기</b>
          <span className="block text-xs text-slate-600">
            한 칸만 바꾸면 그 뒤 교시가 같은 만큼 따라 움직여요. 예: 1교시 시작을 10분 늦추면 모든 교시가 10분씩 늦춰져요.
          </span>
        </span>
      </label>
      <div className="overflow-x-auto">
        <div className="grid min-w-[22rem] grid-cols-[3.5rem_1fr_1fr_1fr_1fr] items-center gap-x-1.5 gap-y-1.5 text-sm">
          <span />
          <span className={`col-span-2 rounded-md bg-blue-50 py-1 text-center text-xs font-bold text-blue-800 ${dim("")}`}>초등</span>
          <span className={`col-span-2 rounded-md bg-indigo-50 py-1 text-center text-xs font-bold text-indigo-800 ${dim("m")}`}>중등</span>
          {elem.map((p, i) => {
            const no = i + 1;
            const m = middle.find((x) => x.no === no);
            return (
              <div key={no} className="contents">
                <span className="font-semibold">{no}교시</span>
                {cell("", "start", no, p?.startTime ?? "", `초등 ${no}교시 시작`)}
                {cell("", "end", no, p?.endTime ?? "", `초등 ${no}교시 끝`)}
                {cell("m", "start", no, m?.startTime ?? "", `중등 ${no}교시 시작`)}
                {cell("m", "end", no, m?.endTime ?? "", `중등 ${no}교시 끝`)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
