"use client";

import { SubmitButton } from "@/components/SubmitButton";
import { useEffect, useState } from "react";
import { changeStatus } from "@/app/actions";

interface Item {
  id: number;
  room: string;
  roomId: number;
  start: string;
  end: string;
  status: "reserved" | "in_use";
}

type Kind = "check" | "ending";
interface Alert {
  item: Item;
  kind: Kind;
}

function nowHM() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

function addMin(t: string, d: number) {
  const [h, m] = t.split(":").map(Number);
  const n = h * 60 + m + d;
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
}

function remember(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch {
    // 저장이 막혀도 알림은 보여 준다
  }
  return true;
}

/**
 * 로그인한 선생님에게 주는 알림.
 * - 배정 시간이 시작되면: "지금 쓰고 계신가요?" (안 쓰면 미사용으로 풀어서 다른 선생님이 쓰게)
 * - 끝나기 5분 전: "곧 끝나요. 일찍 끝났으면 종료를 눌러 주세요"
 * 화면 안 배너와, 허락한 경우 브라우저 알림으로 보낸다.
 */
export function MyAlerts() {
  const [items, setItems] = useState<Item[]>([]);
  const [now, setNow] = useState(nowHM());
  const [perm, setPerm] = useState<NotificationPermission | "none">("none");

  useEffect(() => {
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
    const load = async () => {
      try {
        const res = await fetch("/api/me/today", { cache: "no-store" });
        if (res.ok) setItems(((await res.json()) as { items: Item[] }).items);
      } catch {
        // 다음에 다시
      }
    };
    load();
    const a = window.setInterval(load, 60_000);
    const b = window.setInterval(() => setNow(nowHM()), 15_000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, []);

  const alerts: Alert[] = [];
  for (const it of items) {
    if (it.status === "reserved" && it.start <= now && now < addMin(it.start, 15) && now < it.end) {
      alerts.push({ item: it, kind: "check" });
    } else if (addMin(it.end, -5) <= now && now < it.end) {
      alerts.push({ item: it, kind: "ending" });
    }
  }

  useEffect(() => {
    if (perm !== "granted") return;
    const day = new Date().toISOString().slice(0, 10);
    for (const a of alerts) {
      if (!remember(`alert:${day}:${a.item.id}:${a.kind}`)) continue;
      const body =
        a.kind === "check"
          ? `${a.item.start}~${a.item.end} ${a.item.room} 시간이에요. 쓰지 않으면 '안 써요'를 눌러 주세요.`
          : `${a.item.room} 사용이 ${a.item.end}에 끝나요. 일찍 끝났으면 '사용 종료'를 눌러 주세요.`;
      try {
        new Notification(a.kind === "check" ? "특별실 사용 확인" : "특별실 사용 곧 끝나요", { body, tag: `${a.item.id}:${a.kind}` });
      } catch {
        // 일부 모바일 브라우저는 페이지에서 바로 알림을 못 띄움
      }
    }
  });

  return (
    <div className="space-y-2">
      {perm === "default" && items.length > 0 && (
        <button
          type="button"
          onClick={async () => setPerm(await Notification.requestPermission())}
          className="w-full rounded-xl bg-sky-50 px-4 py-2.5 text-sm font-semibold text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100"
        >
          🔔 내 특별실 시간 알림 켜기
        </button>
      )}
      {alerts.map(({ item, kind }) => (
        <div
          key={`${item.id}:${kind}`}
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-300"
        >
          <p className="mr-auto text-sm font-semibold text-amber-900">
            {kind === "check"
              ? `🔔 지금 ${item.room} 시간이에요 (${item.start}~${item.end}). 쓰고 계신가요?`
              : `⏰ ${item.room} 사용이 ${item.end}에 끝나요.`}
          </p>
          {kind === "check" ? (
            <>
              <ActionButton id={item.id} action="start" className="bg-emerald-600 text-white">
                네, 쓰는 중
              </ActionButton>
              <ActionButton id={item.id} action="unused" className="bg-white text-amber-900 ring-1 ring-amber-300">
                안 써요
              </ActionButton>
            </>
          ) : (
            <ActionButton id={item.id} action="end" className="bg-slate-800 text-white">
              사용 종료
            </ActionButton>
          )}
        </div>
      ))}
    </div>
  );
}

function ActionButton({
  id,
  action,
  className,
  children,
}: {
  id: number;
  action: "start" | "unused" | "end";
  className: string;
  children: React.ReactNode;
}) {
  return (
    <form action={changeStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="returnTo" value={typeof window === "undefined" ? "/" : location.pathname + location.search} />
      <SubmitButton className={`btn-sm ${className}`} pendingText="처리 중" doneText={null}>
        {children}
      </SubmitButton>
    </form>
  );
}
