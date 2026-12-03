"use client";

import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { joinWaitlist, saveReservation, type FormState } from "@/app/actions";
import { PURPOSE_MAX } from "@/lib/validation";
import { LEVEL_COOKIE, LEVEL_LABEL, type Level } from "@/lib/level";
import type { Period, Room } from "@/lib/types";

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
}: {
  pick: FormPeriodPick;
  initial: { start: string; end: string };
  start: React.RefObject<HTMLInputElement | null>;
  end: React.RefObject<HTMLInputElement | null>;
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
          return (
            <button
              key={p.no}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(p.no)}
              className={`flex min-w-14 flex-col items-center rounded-lg px-2 py-1 text-sm font-bold ring-1 ${
                on ? (mid ? "bg-indigo-700 text-white ring-indigo-700" : "bg-blue-700 text-white ring-blue-700") : "ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {p.no}교시
              <span className={`text-[10px] font-medium tabular-nums ${on ? "text-white/75" : "text-slate-400"}`}>{p.startTime}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        여러 칸을 누르면 처음~끝으로 채워요.{both ? " 중학교 수업은 '중등'을 눌러 중등 시정으로 고르세요." : ""}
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
        <select id="roomId" name="roomId" defaultValue={v.roomId} className="field" aria-invalid={!!e.roomId}>
          <option value="">특별실을 고르세요</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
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

      {periodPick && <PeriodChips key={key} pick={periodPick} start={startRef} end={endRef} initial={{ start: v.startTime, end: v.endTime }} />}

      <div className="grid grid-cols-2 gap-3">
        <Field label="시작 시각" htmlFor="startTime" error={e.form && e.startTime === e.form ? undefined : e.startTime}>
          <input
            ref={startRef}
            id="startTime"
            name="startTime"
            type="time"
            step={300}
            defaultValue={v.startTime}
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
            className="field"
            aria-invalid={!!e.endTime || (!!e.form && e.startTime === e.form)}
          />
        </Field>
      </div>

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
              aria-label="반복 끝나는 날"
              className="field mt-2"
            />
          )}
          {repeat === "term" && termEnd && <input type="hidden" name="repeatUntil" value={termEnd} />}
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
