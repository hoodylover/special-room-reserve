"use client";

import { SubmitButton } from "@/components/SubmitButton";
import { useEffect, useState } from "react";
import { cancelWait, changeStatus, claimWait } from "@/app/actions";

interface Item {
  id: number;
  room: string;
  roomId: number;
  start: string;
  end: string;
  status: "reserved" | "in_use";
  /** 사용 확인 방식: pc(특별실 컴퓨터가 물음) · phone(이 휴대폰이 물음) · off */
  mode: "pc" | "phone" | "off";
  ask1: string;
  ask2: string;
  releaseAt: string;
  /** 노쇼 자동 해제 시각 (해당 없으면 null) */
  noShowAt: string | null;
}

/** 대기 신청 (free = 지금 그 시간이 비었음) */
interface Wait {
  id: string;
  room: string;
  date: string;
  start: string;
  end: string;
  free: boolean;
  ahead: number;
}

function md(d: string) {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
}

/** check2 = 휴대폰 방식에서 두 번째로 묻기 */
type Kind = "check" | "check2" | "ending";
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

/** 알림 띄우기: 서비스 워커가 있으면 그걸로(휴대폰), 없으면 페이지에서 */
async function notify(title: string, body: string, tag: string) {
  const options = { body, tag, icon: "/icon-192.png", badge: "/icon-192.png", requireInteraction: true } as NotificationOptions;
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      await reg.showNotification(title, { ...options, data: { url: location.href } });
      return;
    }
    new Notification(title, options);
  } catch {
    // 알림이 막혀도 화면 배너는 보인다
  }
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // 무시
  }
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
  const [waits, setWaits] = useState<Wait[]>([]);
  const [now, setNow] = useState(nowHM());
  const [perm, setPerm] = useState<NotificationPermission | "none">("none");

  useEffect(() => {
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
    // 휴대폰(안드로이드 크롬 등)은 페이지에서 바로 알림을 못 띄워서 서비스 워커로 띄운다
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const load = async () => {
      try {
        const res = await fetch("/api/me/today", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { items: Item[]; waits?: Wait[] };
          setItems(data.items);
          setWaits(data.waits ?? []);
        }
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
    const checking =
      it.status === "reserved" &&
      now < it.end &&
      (it.mode === "phone"
        ? it.ask1 <= now && now < it.releaseAt
        : // 특별실 컴퓨터가 묻는 곳은 휴대폰에서 따로 묻지 않음
          // 노쇼 자동 해제가 켜져 있으면 풀리는 시각까지 계속 물어요
          it.mode !== "pc" && it.start <= now && now < (it.noShowAt ?? addMin(it.start, 15)));
    if (checking) {
      alerts.push({ item: it, kind: it.mode === "phone" && now >= it.ask2 ? "check2" : "check" });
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
        a.kind === "ending"
          ? `${a.item.room} 사용이 ${a.item.end}에 끝나요. 일찍 끝났으면 '사용 종료'를 눌러 주세요.`
          : a.item.mode === "phone"
            ? `${a.item.start}~${a.item.end} ${a.item.room}, 실제 사용하십니까? ${a.item.releaseAt}까지 대답이 없으면 미사용으로 바뀌어요.`
            : `${a.item.start}~${a.item.end} ${a.item.room} 시간이에요. 쓰지 않으면 '안 써요'를 눌러 주세요.`;
      const title =
        a.kind === "ending" ? "특별실 사용 곧 끝나요" : a.kind === "check2" ? "특별실 사용 확인 (다시 물어요)" : "특별실 사용 확인";
      notify(title, a.item.noShowAt && a.kind !== "ending" ? `${body} ${a.item.noShowAt}까지 누르지 않으면 자동으로 풀려요.` : body, `${a.item.id}:${a.kind}`);
    }
    for (const w of waits) {
      if (!w.free || !remember(`alert:wait:${w.id}`)) continue;
      notify("대기하던 특별실이 비었어요", `${w.room} ${md(w.date)} ${w.start}~${w.end}. 먼저 누르는 선생님이 예약돼요.`, `wait:${w.id}`);
    }
  });

  const freeWaits = waits.filter((w) => w.free);
  const waiting = waits.filter((w) => !w.free);
  const here = typeof window === "undefined" ? "/" : location.pathname + location.search;

  return (
    <div className="space-y-2">
      {perm === "default" && (items.length > 0 || waits.length > 0) && (
        <button
          type="button"
          onClick={async () => setPerm(await Notification.requestPermission())}
          className="w-full rounded-xl bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 ring-1 ring-blue-200 hover:bg-blue-100"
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
            {kind === "ending"
              ? `⏰ ${item.room} 사용이 ${item.end}에 끝나요.`
              : `🔔 지금 ${item.room} 시간이에요 (${item.start}~${item.end}). ${item.mode === "phone" ? "실제 사용하십니까?" : "쓰고 계신가요?"}`}
            {kind !== "ending" && item.mode === "phone" && (
              <span className="mt-0.5 block text-xs font-medium text-amber-800">
                {kind === "check2" ? "다시 묻는 중이에요. " : ""}
                {item.releaseAt}까지 대답이 없으면 미사용으로 바뀌어 다른 선생님이 쓸 수 있어요.
              </span>
            )}
            {kind !== "ending" && item.mode !== "phone" && item.noShowAt && (
              <span className="mt-0.5 block text-xs font-medium text-amber-800">
                {item.noShowAt}까지 &lsquo;네, 쓰는 중&rsquo;을 누르지 않으면 노쇼로 보고 자동으로 풀려요.
              </span>
            )}
          </p>
          {kind !== "ending" ? (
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
      {freeWaits.map((w) => (
        <div key={w.id} role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-300">
          <p className="mr-auto text-sm font-semibold text-emerald-900">
            🎉 대기하던 {w.room} {md(w.date)} {w.start}~{w.end}이 비었어요.
            <span className="mt-0.5 block text-xs font-medium text-emerald-800">먼저 누르는 선생님이 예약돼요.</span>
          </p>
          <WaitButton action={claimWait} id={w.id} here={here} className="bg-emerald-600 text-white hover:bg-emerald-700">
            바로 예약
          </WaitButton>
          <WaitButton action={cancelWait} id={w.id} here={here} className="bg-white text-emerald-900 ring-1 ring-emerald-300">
            괜찮아요
          </WaitButton>
        </div>
      ))}
      {waiting.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs ring-1 ring-slate-200">
          <b className="text-slate-600">⏳ 대기 중</b>
          {waiting.map((w) => (
            <span key={w.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1 font-semibold text-slate-700">
              {w.room} {md(w.date)} {w.start}
              {w.ahead > 0 && <span className="font-medium text-slate-500">(앞 {w.ahead}명)</span>}
              <WaitButton action={cancelWait} id={w.id} here={here} className="!min-h-0 rounded-full px-1.5 py-0 text-slate-500 hover:bg-slate-200" label="대기 취소">
                ×
              </WaitButton>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WaitButton({
  action,
  id,
  here,
  className,
  label,
  children,
}: {
  action: (form: FormData) => Promise<void>;
  id: string;
  here: string;
  className: string;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <form action={action} aria-label={label}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="returnTo" value={here} />
      <SubmitButton className={`btn-sm ${className}`} pendingText="처리 중" doneText={null}>
        {children}
      </SubmitButton>
    </form>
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
