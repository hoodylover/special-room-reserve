"use client";

import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { useActionState, useState } from "react";
import { joinWaitlist, saveReservation, type FormState } from "@/app/actions";
import { PURPOSE_MAX } from "@/lib/validation";
import type { Room } from "@/lib/types";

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
}: {
  rooms: Room[];
  defaults: FormDefaults;
  cancelHref: string;
  events?: FormCalendarEvent[];
  termEnd?: string | null;
  isAdmin?: boolean;
}) {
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

      <div className="grid grid-cols-2 gap-3">
        <Field label="시작 시각" htmlFor="startTime" error={e.form && e.startTime === e.form ? undefined : e.startTime}>
          <input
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
