"use client";

import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { joinWaitlist, saveReservation, type FormState } from "@/app/actions";
import { PURPOSE_MAX } from "@/lib/validation";
import { LEVEL_COOKIE, LEVEL_LABEL, type Level } from "@/lib/level";
import { formatDateKo, overlaps, shiftDate } from "@/lib/time";
import type { Period, Room } from "@/lib/types";

/** 찬 시간 한 칸 (/api/busy) */
export interface BusySlot {
  roomId: number;
  date: string;
  startTime: string;
  endTime: string;
  who: string;
  what: string;
  kind: "lesson" | "after" | "reserve";
  mine: boolean;
}

const KIND_LABEL: Record<BusySlot["kind"], string> = { lesson: "시간표", after: "방과후", reserve: "예약" };
const KIND_TONE: Record<BusySlot["kind"], string> = {
  lesson: "bg-blue-100 text-blue-800",
  after: "bg-violet-100 text-violet-800",
  reserve: "bg-slate-200 text-slate-700",
};
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const MAX_WEEKS = 30;

/** 반복 예약할 날짜들 (서버 saveReservation과 같은 방식) */
function repeatDates(date: string, repeat: string, until: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  if (repeat === "until" || repeat === "term") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < date) return [date];
    const out: string[] = [];
    for (let d = date; d <= until && out.length < MAX_WEEKS; d = shiftDate(d, 7)) out.push(d);
    return out;
  }
  const weeks = Math.max(1, Math.min(MAX_WEEKS, Number(repeat) || 1));
  return Array.from({ length: weeks }, (_, w) => shiftDate(date, 7 * w));
}

/** 고른 날짜들의 찬 시간을 불러온다 (모든 특별실) */
function useBusy(dates: string[], ignoreId?: number) {
  const key = dates.join(",");
  const [state, setState] = useState<{ key: string; slots: BusySlot[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const t = setTimeout(() => {
      fetch(`/api/busy?dates=${key}${ignoreId ? `&ignore=${ignoreId}` : ""}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j: { slots: BusySlot[] }) => alive && setState({ key, slots: j.slots ?? [], failed: false }))
        .catch(() => alive && setState({ key, slots: [], failed: true }));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key, ignoreId]);
  const ready = state?.key === key;
  return { slots: ready ? state.slots : [], loading: Boolean(key) && !ready, failed: ready && state.failed };
}

/** 고른 날 그 특별실의 찬 시간 목록 */
function BusyList({
  date,
  roomName,
  slots,
  loading,
  failed,
  start,
  end,
}: {
  date: string;
  roomName: string;
  slots: BusySlot[];
  loading: boolean;
  failed: boolean;
  start: string;
  end: string;
}) {
  const timed = start && end && start < end;
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200" aria-live="polite">
      <p className="text-sm font-bold text-slate-700">
        📋 {formatDateKo(date).slice(5)} {roomName} 예약 현황
      </p>
      {loading ? (
        <p className="text-xs text-slate-500">불러오는 중…</p>
      ) : failed ? (
        <p className="text-xs text-slate-500">예약 현황을 불러오지 못했어요. 저장할 때 다시 확인해요.</p>
      ) : slots.length === 0 ? (
        <p className="text-sm font-medium text-emerald-700">✓ 이 날은 아직 빈 특별실이에요. 원하는 시간에 예약할 수 있어요.</p>
      ) : (
        <ul className="space-y-1">
          {slots.map((b, i) => {
            const hit = timed && overlaps(b.startTime, b.endTime, start, end);
            return (
              <li
                key={i}
                className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-2 py-1 text-sm ${hit ? "bg-rose-100 ring-1 ring-rose-300" : "bg-white"}`}
              >
                <span className="font-bold tabular-nums text-slate-800">
                  {b.startTime}~{b.endTime}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${KIND_TONE[b.kind]}`}>{KIND_LABEL[b.kind]}</span>
                <span className="font-semibold text-slate-700">{b.who}</span>
                {b.what && <span className="text-slate-500">· {b.what}</span>}
                {b.mine && <span className="text-xs font-bold text-blue-700">(내 예약)</span>}
                {hit && <span className="ml-auto text-xs font-bold text-rose-700">고른 시간과 겹쳐요</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export interface FormDefaults {
  id?: number;
  roomId: string;
  useDate: string;
  startTime: string;
  endTime: string;
  purpose: string;
  roleLabel?: string;
}

function SaveButton() {
  return (
    <SubmitButton className="btn-primary flex-1" doneText={null}>
      저장
    </SubmitButton>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm font-medium text-rose-600">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

/**
 * 그날 모든 특별실 × 교시 한 판. 찬 칸은 누가 쓰는지, 빈 칸은 누르면 그 특별실·교시로 채운다.
 * 같은 특별실의 다른 빈 칸을 이어서 누르면 처음~끝으로 늘린다.
 */
function DayBoard({
  date,
  rooms,
  periods,
  slots,
  loading,
  roomId,
  start,
  end,
  onPick,
  levelSwitch,
}: {
  date: string;
  rooms: Room[];
  periods: Period[];
  slots: BusySlot[];
  loading: boolean;
  roomId: number;
  start: string;
  end: string;
  onPick: (roomId: number, start: string, end: string) => void;
  levelSwitch?: React.ReactNode;
}) {
  if (periods.length === 0 || rooms.length === 0) return null;
  const day = slots.filter((b) => b.date === date);
  const takenBy = (room: number, p: Period) => day.filter((b) => b.roomId === room && overlaps(b.startTime, b.endTime, p.startTime, p.endTime));
  const chosen = (room: number, p: Period) => room === roomId && Boolean(start && end) && p.startTime >= start && p.endTime <= end;

  const pick = (room: number, p: Period) => {
    // 같은 특별실에 이미 고른 칸이 있으면 사이 교시까지 이어서 (사이에 찬 칸이 없을 때만)
    if (room === roomId && start && end && start < end) {
      const lo = periods.find((x) => x.startTime === start);
      const hi = [...periods].reverse().find((x) => x.endTime === end);
      if (lo && hi && !(p.startTime >= start && p.endTime <= end)) {
        const from = p.no < lo.no ? p : lo;
        const to = p.no > hi.no ? p : hi;
        const span = periods.filter((x) => x.no >= from.no && x.no <= to.no);
        if (span.every((x) => takenBy(room, x).length === 0)) return onPick(room, from.startTime, to.endTime);
      }
    }
    onPick(room, p.startTime, p.endTime);
  };

  return (
    <div className="space-y-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-700">🗓️ {formatDateKo(date).slice(5)} 특별실 한눈에 보기</p>
        {levelSwitch}
      </div>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <table className="w-full border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-slate-50" />
              {periods.map((p) => (
                <th key={p.no} className="min-w-11 px-0.5 font-bold text-slate-600">
                  {p.no}교시
                  <span className="block text-[10px] font-medium tabular-nums text-slate-400">{p.startTime}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <th scope="row" className={`sticky left-0 z-10 max-w-20 truncate bg-slate-50 pr-1 text-left font-bold ${r.id === roomId ? "text-blue-700" : "text-slate-700"}`}>
                  {r.name}
                </th>
                {periods.map((p) => {
                  const taken = takenBy(r.id, p);
                  const on = chosen(r.id, p);
                  if (loading)
                    return (
                      <td key={p.no}>
                        <div className="h-9 animate-pulse rounded-md bg-slate-200/70" />
                      </td>
                    );
                  if (taken.length) {
                    const b = taken[0];
                    const tip = taken.map((x) => `${x.startTime}~${x.endTime} ${x.who}${x.what ? ` · ${x.what}` : ""}`).join("\n");
                    return (
                      <td key={p.no}>
                        <div
                          title={tip}
                          aria-label={`${r.name} ${p.no}교시: 찬 칸, ${b.who}`}
                          className={`flex h-9 flex-col justify-center overflow-hidden rounded-md px-1 text-center leading-tight ${
                            on ? "bg-rose-600 text-white" : b.mine ? "bg-blue-100 text-blue-900" : "bg-rose-100 text-rose-900"
                          }`}
                        >
                          <span className="truncate text-[11px] font-bold">{b.mine ? "내 예약" : b.who}</span>
                          <span className="truncate text-[10px] opacity-75">{KIND_LABEL[b.kind]}</span>
                        </div>
                      </td>
                    );
                  }
                  return (
                    <td key={p.no}>
                      <button
                        type="button"
                        onClick={() => pick(r.id, p)}
                        aria-pressed={on}
                        aria-label={`${r.name} ${p.no}교시: 빈 칸, 눌러서 고르기`}
                        className={`h-9 w-full rounded-md text-[11px] font-bold ring-1 ${
                          on ? "bg-blue-700 text-white ring-blue-700" : "bg-white text-emerald-700 ring-slate-200 hover:bg-emerald-50 hover:ring-emerald-300"
                        }`}
                      >
                        {on ? "✓" : "빈 칸"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        빨간 칸은 이미 찬 시간이에요 (칸에 손을 올리면 자세히 보여요). <b className="text-emerald-700">빈 칸</b>을 누르면 그 특별실·교시로 아래 칸이 채워지고, 같은 줄의 다른 빈 칸을 누르면 이어서 늘어나요.
      </p>
    </div>
  );
}

/** 교시로 고르기 (초중등 모드면 초등/중등 시정 바꿔 보기) */
export interface FormPeriodPick {
  elem: Period[];
  mid: Period[];
  level: Level;
}

/**
 * 교시 칸을 누르면 시작·종료 시각을 채운다. 여러 칸을 누르면 처음~끝 (예: 3·4교시 → 3교시 시작~4교시 끝).
 * 시각 칸에 직접 적어도 된다.
 */
function PeriodChips({
  pick,
  start,
  end,
  initial,
  busy,
  onPick,
}: {
  pick: FormPeriodPick;
  initial: { start: string; end: string };
  start: React.RefObject<HTMLInputElement | null>;
  end: React.RefObject<HTMLInputElement | null>;
  /** 그 날 그 특별실의 찬 시간 (교시 칸에 표시) */
  busy: BusySlot[];
  onPick: (start: string, end: string) => void;
}) {
  const both = pick.mid.length > 0;
  // 처음 그릴 때 시각이 교시와 딱 맞으면 그 칸을 눌린 것으로 (고치기 화면)
  const match = (list: Period[]) => {
    const a = list.findIndex((p) => p.startTime === initial.start);
    const b = list.findIndex((p) => p.endTime === initial.end);
    return a >= 0 && b >= a ? list.slice(a, b + 1).map((p) => p.no) : [];
  };
  const first: Level = !both ? "elem" : match(pick[pick.level]).length ? pick.level : match(pick.mid).length ? "mid" : match(pick.elem).length ? "elem" : pick.level;
  const [level, setLevel] = useState<Level>(first);
  const list = level === "mid" ? pick.mid : pick.elem;
  const [picked, setPicked] = useState<number[]>(() => match(first === "mid" ? pick.mid : pick.elem));
  if (list.length === 0) return null;

  const apply = (nos: number[]) => {
    setPicked(nos);
    const chosen = list.filter((p) => nos.includes(p.no));
    if (chosen.length === 0 || !start.current || !end.current) return;
    start.current.value = chosen[0].startTime;
    end.current.value = chosen.at(-1)!.endTime;
    onPick(chosen[0].startTime, chosen.at(-1)!.endTime);
  };
  const toggle = (no: number) => {
    if (picked.includes(no)) return apply(picked.filter((n) => n !== no));
    // 떨어진 칸을 누르면 사이 교시까지 같이 (2교시, 4교시 → 2~4교시)
    const all = [...picked, no];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    apply(list.filter((p) => p.no >= lo && p.no <= hi).map((p) => p.no));
  };
  const switchLevel = (lv: Level) => {
    setLevel(lv);
    setPicked([]);
    try {
      document.cookie = `${LEVEL_COOKIE}=${lv}; path=/; max-age=31536000; samesite=lax`;
    } catch {}
  };
  const mid = level === "mid";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-700">교시로 고르기</p>
        {both && (
          <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-slate-100 p-0.5 text-xs font-bold" role="radiogroup" aria-label="시정">
            {(["elem", "mid"] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                role="radio"
                aria-checked={lv === level}
                onClick={() => switchLevel(lv)}
                className={`rounded-md px-2.5 py-1 ${lv === level ? (lv === "mid" ? "bg-indigo-700 text-white" : "bg-white text-slate-900 shadow-sm") : "text-slate-500"}`}
              >
                {LEVEL_LABEL[lv]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.map((p) => {
          const on = picked.includes(p.no);
          const taken = busy.filter((b) => overlaps(b.startTime, b.endTime, p.startTime, p.endTime));
          const full = taken.length > 0;
          return (
            <button
              key={p.no}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(p.no)}
              title={full ? `이미 찬 시간: ${taken.map((b) => `${b.who} ${b.startTime}~${b.endTime}`).join(", ")}` : undefined}
              aria-label={full ? `${p.no}교시, 이미 ${taken[0].who} 사용` : undefined}
              className={`flex min-w-14 flex-col items-center rounded-lg px-2 py-1 text-sm font-bold ring-1 ${
                on
                  ? full
                    ? "bg-rose-600 text-white ring-rose-600"
                    : mid
                      ? "bg-indigo-700 text-white ring-indigo-700"
                      : "bg-blue-700 text-white ring-blue-700"
                  : full
                    ? "bg-rose-50 text-rose-800 ring-rose-200 hover:bg-rose-100"
                    : "ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {p.no}교시
              <span className={`text-[10px] font-medium tabular-nums ${on ? "text-white/75" : full ? "text-rose-600" : "text-slate-400"}`}>
                {full ? "찬 칸" : p.startTime}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        여러 칸을 누르면 처음~끝으로 채워요.{busy.length > 0 ? " 빨간 '찬 칸'은 이미 예약이나 수업이 있는 교시예요." : ""}
        {both ? " 중학교 수업은 '중등'을 눌러 중등 시정으로 고르세요." : ""}
      </p>
    </div>
  );
}

/** 학사일정 (화면 안내용) */
export interface FormCalendarEvent {
  from: string;
  to: string;
  label: string;
  kind: "block" | "warn";
}

export function ReservationForm({
  rooms,
  defaults,
  cancelHref,
  events = [],
  termEnd = null,
  isAdmin = false,
  periodPick,
}: {
  rooms: Room[];
  defaults: FormDefaults;
  cancelHref: string;
  events?: FormCalendarEvent[];
  termEnd?: string | null;
  isAdmin?: boolean;
  periodPick?: FormPeriodPick;
}) {
  const startRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const [state, formAction] = useActionState<FormState, FormData>(saveReservation, { errors: {} });
  const v: FormDefaults & { repeat?: string; repeatUntil?: string } = { ...defaults, ...(state.values ?? {}) };
  const [date, setDate] = useState(v.useDate);
  const [repeat, setRepeat] = useState(v.repeat ?? "1");
  const [roomId, setRoomId] = useState(v.roomId);
  const [time, setTime] = useState({ start: v.startTime, end: v.endTime });
  const [until, setUntil] = useState(v.repeatUntil || termEnd || "");
  const roomRef = useRef<HTMLSelectElement>(null);
  // 한눈에 보기에서 칸을 누르면 교시 칸도 다시 그린다
  const [picks, setPicks] = useState(0);
  const both = Boolean(periodPick && periodPick.mid.length > 0);
  const [boardLevel, setBoardLevel] = useState<Level>(periodPick?.level ?? "elem");
  const boardPeriods = periodPick ? (boardLevel === "mid" && both ? periodPick.mid : periodPick.elem) : [];
  const pickFromBoard = (id: number, start: string, end: string) => {
    setRoomId(String(id));
    setTime({ start, end });
    if (roomRef.current) roomRef.current.value = String(id);
    if (startRef.current) startRef.current.value = start;
    if (endRef.current) endRef.current.value = end;
    setPicks((n) => n + 1);
  };
  const dates = useMemo(
    () => (defaults.id ? repeatDates(date, "1", "") : repeatDates(date, repeat, repeat === "term" ? (termEnd ?? "") : until)),
    [defaults.id, date, repeat, until, termEnd],
  );
  const busy = useBusy(dates, defaults.id);
  const room = Number(roomId);
  const timed = Boolean(time.start && time.end && time.start < time.end);
  const dayRoom = busy.slots.filter((b) => b.date === date && b.roomId === room);
  const hits = timed ? dayRoom.filter((b) => overlaps(b.startTime, b.endTime, time.start, time.end)) : [];
  // 반복이면 다른 주에 겹치는 날
  const laterHits = timed
    ? [...new Set(busy.slots.filter((b) => b.date !== date && b.roomId === room && overlaps(b.startTime, b.endTime, time.start, time.end)).map((b) => b.date))]
    : [];
  const roomBusyNow = (id: number) =>
    timed && busy.slots.some((b) => b.date === date && b.roomId === id && overlaps(b.startTime, b.endTime, time.start, time.end));
  const dayEvents = events.filter((ev) => ev.from <= date && date <= ev.to);
  const e = state.errors;
  // 서버가 돌려준 값으로 입력칸을 다시 채우기 위해 key를 바꿔 다시 그린다
  const key = JSON.stringify(state.values ?? {});

  return (
    <form action={formAction} key={key} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" noValidate>
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}

      {e.form && (
        <div role="alert" className="space-y-2 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 ring-1 ring-rose-200">
          <p>{e.form}</p>
          {state.waitable && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-3 py-2 text-slate-700">
              <span className="mr-auto text-xs font-medium">
                ⏳ 이 시간에 <b>대기 신청</b>을 해 두면, 앞 예약이 취소되거나 미사용으로 풀릴 때 홈 화면에 알림이 떠요.
              </span>
              <SubmitButton formAction={joinWaitlist} className="btn-sm bg-blue-700 text-white hover:bg-blue-800" pendingText="신청 중" doneText={null}>
                대기 신청
              </SubmitButton>
            </div>
          )}
        </div>
      )}

      <Field label="특별실" htmlFor="roomId" error={e.roomId}>
        <select
          ref={roomRef}
          id="roomId"
          name="roomId"
          defaultValue={v.roomId}
          onChange={(ev) => setRoomId(ev.target.value)}
          className="field"
          aria-invalid={!!e.roomId}
        >
          <option value="">특별실을 고르세요</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {roomBusyNow(r.id) ? " · 이 시간 찼어요" : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label="날짜" htmlFor="useDate" error={e.useDate}>
        <input
          id="useDate"
          name="useDate"
          type="date"
          defaultValue={v.useDate}
          onChange={(ev) => setDate(ev.target.value)}
          className="field"
          aria-invalid={!!e.useDate}
        />
      </Field>
      {dayEvents.map((ev) => (
        <p
          key={ev.label + ev.from}
          className={`rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${
            ev.kind === "block" ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200"
          }`}
        >
          📅 {ev.label}
          {ev.kind === "block"
            ? isAdmin
              ? " · 예약이 막힌 날이에요 (관리자는 예약할 수 있어요)"
              : " · 예약이 막힌 날이에요. 다른 날을 골라 주세요."
            : " · 학사일정이 있는 날이에요. 확인하고 예약해 주세요."}
        </p>
      ))}

      {date && (
        <DayBoard
          date={date}
          rooms={rooms}
          periods={boardPeriods}
          slots={busy.slots}
          loading={busy.loading}
          roomId={room}
          start={time.start}
          end={time.end}
          onPick={pickFromBoard}
          levelSwitch={
            both ? (
              <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-slate-100 p-0.5 text-xs font-bold" role="radiogroup" aria-label="한눈에 보기 시정">
                {(["elem", "mid"] as const).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    role="radio"
                    aria-checked={lv === boardLevel}
                    onClick={() => setBoardLevel(lv)}
                    className={`rounded-md px-2.5 py-1 ${lv === boardLevel ? (lv === "mid" ? "bg-indigo-700 text-white" : "bg-white text-slate-900 shadow-sm") : "text-slate-500"}`}
                  >
                    {LEVEL_LABEL[lv]}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        />
      )}

      {room > 0 && date && <BusyList date={date} roomName={rooms.find((r) => r.id === room)?.name ?? "특별실"} slots={dayRoom} loading={busy.loading} failed={busy.failed} start={time.start} end={time.end} />}

      {periodPick && (
        <PeriodChips
          key={`${key}-${picks}`}
          pick={picks ? { ...periodPick, level: boardLevel } : periodPick}
          start={startRef}
          end={endRef}
          initial={picks ? time : { start: v.startTime, end: v.endTime }}
          busy={dayRoom}
          onPick={(start, end) => setTime({ start, end })}
        />
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="시작 시각" htmlFor="startTime" error={e.form && e.startTime === e.form ? undefined : e.startTime}>
          <input
            ref={startRef}
            id="startTime"
            name="startTime"
            type="time"
            step={300}
            defaultValue={v.startTime}
            onChange={(ev) => {
              const start = ev.target.value;
              setTime((t) => ({ ...t, start }));
            }}
            className="field"
            aria-invalid={!!e.startTime}
          />
        </Field>
        <Field label="종료 시각" htmlFor="endTime" error={e.endTime}>
          <input
            ref={endRef}
            id="endTime"
            name="endTime"
            type="time"
            step={300}
            defaultValue={v.endTime}
            onChange={(ev) => {
              const end = ev.target.value;
              setTime((t) => ({ ...t, end }));
            }}
            className="field"
            aria-invalid={!!e.endTime || (!!e.form && e.startTime === e.form)}
          />
        </Field>
      </div>

      {hits.length > 0 && !e.form && (
        <div role="status" className="space-y-1 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-800 ring-1 ring-rose-200">
          <p className="font-bold">
            ⚠️ 고른 시간({time.start}~{time.end})에 이미 {hits.length === 1 ? "사용이 있어요" : `${hits.length}건이 있어요`}.
          </p>
          {hits.map((b, i) => (
            <p key={i}>
              {b.startTime}~{b.endTime} <b>{b.who}</b> ({KIND_LABEL[b.kind]}
              {b.what ? ` · ${b.what}` : ""}){b.mine ? " · 내 예약" : ""}
            </p>
          ))}
          <p className="text-xs text-rose-700">
            다른 시간이나 다른 특별실을 골라 주세요.{!defaults.id ? " 그래도 이 시간이 필요하면 저장을 눌러 대기 신청을 할 수 있어요." : ""}
          </p>
        </div>
      )}

      <Field label="사용 목적" htmlFor="purpose" error={e.purpose} hint="학생 이름 등 학생을 알아볼 수 있는 정보는 적지 마세요.">
        <input
          id="purpose"
          name="purpose"
          maxLength={PURPOSE_MAX}
          defaultValue={v.purpose}
          placeholder="예: 과학 영상 자료 시청"
          className="field"
          aria-invalid={!!e.purpose}
        />
      </Field>

      {!defaults.id && (
        <Field
          label="매주 반복"
          htmlFor="repeat"
          hint="같은 요일·시간으로 매주 예약해요. 다른 예약과 겹치는 주, 학사일정으로 막힌 날은 빼고 예약해요."
        >
          <select id="repeat" name="repeat" value={repeat} onChange={(ev) => setRepeat(ev.target.value)} className="field">
            <option value="1">반복 안 함 (이번 한 번)</option>
            {termEnd && termEnd > date && <option value="term">학기 끝까지 매주 ({termEnd.slice(5).replace("-", "/")}까지)</option>}
            <option value="until">정한 날까지 매주</option>
            {[2, 3, 4, 6, 8, 10, 12, 16, 20].map((n) => (
              <option key={n} value={n}>
                {n}주 동안 매주
              </option>
            ))}
          </select>
          {repeat === "until" && (
            <input
              name="repeatUntil"
              type="date"
              min={date}
              defaultValue={v.repeatUntil || termEnd || ""}
              onChange={(ev) => setUntil(ev.target.value)}
              aria-label="반복 끝나는 날"
              className="field mt-2"
            />
          )}
          {repeat === "term" && termEnd && <input type="hidden" name="repeatUntil" value={termEnd} />}
          {dates.length > 1 && room > 0 && timed && !busy.loading && (
            <p
              className={`mt-2 rounded-lg px-3 py-2 text-sm font-medium ring-1 ${
                laterHits.length ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200"
              }`}
            >
              {laterHits.length
                ? `반복하는 ${dates.length}주 중 ${laterHits.map(md).join(", ")}은 이미 찬 시간이라 빼고 예약해요.`
                : `반복하는 ${dates.length}주 모두 이 시간이 비어 있어요.`}
            </p>
          )}
        </Field>
      )}

      <div className="flex gap-2 pt-2">
        <Link href={cancelHref} className="btn-secondary flex-1">
          취소
        </Link>
        <SaveButton />
      </div>
    </form>
  );
}
