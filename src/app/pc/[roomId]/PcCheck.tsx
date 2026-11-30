"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Reservation } from "@/lib/types";

interface Status {
  now: string;
  room: { id: number; name: string };
  current: Reservation | null;
  next: Reservation | null;
  ask: boolean;
}

const POLL_MS = 30_000;
/** 대답이 없을 때 다시 묻는 횟수. 2번째도 대답이 없으면 미사용 처리 */
const MAX_ASKS = 2;

/**
 * 특별실 PC 브라우저에 켜 두는 확인 화면.
 * 예약 시간이 시작됐는데 아직 '예약됨'이면 큰 창으로 "실제 사용하십니까?"를 묻는다.
 * waitMinutes 안에 대답이 없으면 한 번 더 묻고, 두 번 다 대답이 없으면 미사용으로 바꾼다.
 */
export function PcCheck({
  roomId,
  roomName,
  pcKey,
  waitMinutes,
}: {
  roomId: number;
  roomName: string;
  pcKey: string;
  waitMinutes: number;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: number; round: number; deadline: number } | null>(null);
  const [left, setLeft] = useState(0);
  // 예약 번호별로 이미 물어본 횟수 (같은 예약을 계속 묻지 않도록)
  const handled = useRef(new Set<number>());

  const headers = pcKey ? { "x-pc-key": pcKey } : undefined;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/pc/status?room=${roomId}`, { cache: "no-store", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "불러오지 못했어요.");
      setStatus(data);
      setError(null);
      return data as Status;
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했어요.");
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, pcKey]);

  const send = useCallback(
    async (event: "confirm" | "unused", reservationId: number) => {
      // 같은 예약에 두 번 보내지 않도록 먼저 표시
      if (handled.current.has(reservationId)) return;
      handled.current.add(reservationId);
      setAsking(null);
      try {
        const res = await fetch(`/api/pc/event`, {
          method: "POST",
          headers: { "content-type": "application/json", ...(headers ?? {}) },
          body: JSON.stringify({ room: roomId, event, reservationId }),
        });
        const data = await res.json();
        setMessage(data.message ?? data.error ?? null);
      } catch {
        setMessage("서버에 연결하지 못했어요. 특별실 현황에서 직접 바꿔 주세요.");
      }
      await refresh();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomId, pcKey, refresh],
  );

  // 주기적으로 상태 확인
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  // 물어볼 예약이 생기면 창 띄우기
  useEffect(() => {
    if (!status?.ask || !status.current || asking) return;
    const id = status.current.id;
    if (handled.current.has(id)) return;
    setAsking({ id, round: 1, deadline: Date.now() + waitMinutes * 60_000 });
    alertUser(roomName);
  }, [status, asking, waitMinutes, roomName]);

  // 남은 시간 카운트다운 + 무응답 처리
  useEffect(() => {
    if (!asking) return;
    const t = window.setInterval(() => {
      const ms = asking.deadline - Date.now();
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      if (ms > 0) return;
      if (asking.round < MAX_ASKS) {
        setAsking({ ...asking, round: asking.round + 1, deadline: Date.now() + waitMinutes * 60_000 });
        alertUser(roomName);
      } else {
        send("unused", asking.id);
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [asking, waitMinutes, roomName, send]);

  const cur = status?.current;
  const askingRes = asking && cur?.id === asking.id ? cur : null;

  return (
    <main className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-500">특별실 PC 확인 화면</p>
          <h1 className="text-3xl font-extrabold tracking-tight">{roomName}</h1>
        </div>
        <p className="text-3xl font-bold tabular-nums text-slate-700">{status?.now ?? "--:--"}</p>
      </header>

      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}
      {message && (
        <p role="status" className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-medium text-white">
          {message}
        </p>
      )}

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-sm font-semibold text-slate-500">지금</h2>
        {cur ? (
          <div className="mt-1">
            <p className="text-xl font-bold tabular-nums">
              {cur.startTime}–{cur.endTime} · {cur.roleLabel}
            </p>
            <p className="text-slate-600">{cur.purpose}</p>
            <p className="mt-1 text-sm font-semibold text-slate-700">{STATUS_TEXT[cur.status]}</p>
          </div>
        ) : (
          <p className="mt-1 text-xl font-bold text-emerald-700">비어 있음</p>
        )}
        <h2 className="mt-4 text-sm font-semibold text-slate-500">다음 예약</h2>
        <p className="mt-1 font-medium tabular-nums">
          {status?.next ? `${status.next.startTime}–${status.next.endTime} · ${status.next.roleLabel}` : "오늘 남은 예약 없음"}
        </p>
      </section>

      <p className="text-xs text-slate-400">
        이 창을 켜 두면 수업이 시작될 때 사용 여부를 물어요. {waitMinutes}분씩 두 번 대답이 없으면 미사용으로 바뀌어요.
      </p>

      {asking && askingRes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4" role="dialog" aria-modal="true" aria-labelledby="ask-title">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl">
            <p className="text-sm font-semibold text-blue-700">
              {roomName} · {askingRes.startTime}–{askingRes.endTime}
            </p>
            <h2 id="ask-title" className="mt-2 text-2xl font-extrabold">실제 사용하십니까?</h2>
            <p className="mt-1 text-slate-600">
              {askingRes.roleLabel} · {askingRes.purpose}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button className="rounded-2xl bg-blue-700 py-4 text-lg font-bold text-white hover:bg-blue-800" onClick={() => send("confirm", asking.id)}>
                네, 사용해요
              </button>
              <button className="rounded-2xl bg-slate-100 py-4 text-lg font-bold text-slate-700 hover:bg-slate-200" onClick={() => send("unused", asking.id)}>
                아니요
              </button>
            </div>
            <p className="mt-4 text-sm text-slate-500 tabular-nums">
              {asking.round === 1 ? "대답이 없으면 한 번 더 물어요" : "다시 묻는 중이에요. 대답이 없으면 미사용으로 바뀌어요"} ·{" "}
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

const STATUS_TEXT: Record<Reservation["status"], string> = {
  reserved: "예약됨 · 사용 확인 전",
  in_use: "사용 중",
  done: "사용 완료",
  unused: "미사용 · 지금 예약할 수 있어요",
};

/** 소리 + (허락된 경우) 바탕화면 알림 */
function alertUser(roomName: string) {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.15;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch {
    /* 소리를 못 내도 화면 창은 뜬다 */
  }
  try {
    if ("Notification" in window) {
      if (Notification.permission === "granted") new Notification(`${roomName}: 실제 사용하십니까?`);
      else if (Notification.permission === "default") Notification.requestPermission();
    }
  } catch {
    /* 무시 */
  }
}
