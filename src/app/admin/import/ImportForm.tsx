"use client";

import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { useActionState } from "react";
import { importTimetable, type ImportState } from "./actions";

function Names({ label, list }: { label: string; list: string[] }) {
  if (list.length === 0) return null;
  return (
    <p className="text-sm">
      <b>{label}</b> {list.join(", ")}
    </p>
  );
}

function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null;
  return (
    <details className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200" open={list.length <= 5}>
      <summary className="cursor-pointer font-semibold text-amber-900">넣지 못하는 줄 {list.length}개</summary>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-amber-900">
        {list.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </details>
  );
}

const LEVEL_TEXT = { all: "초·중 섞여 있음", elem: "초등학교 시간표", mid: "중학교 시간표" } as const;

export function ImportForm({ hasSchedules, both = false }: { hasSchedules: boolean; both?: boolean }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importTimetable, {});

  if (state.done) {
    const d = state.done;
    return (
      <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <p className="text-lg font-bold text-emerald-900">기초 시간표 {d.count}칸을 넣었어요.</p>
        <Names label="새 특별실:" list={d.newRooms} />
        <Names label="새 반:" list={d.newClasses} />
        {d.issued.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-300">
            <p className="mb-2 text-sm font-bold text-amber-900">
              새로 등록한 선생님 코드예요. 이 화면을 벗어나면 다시 볼 수 없으니 지금 전해 주세요. (관리 화면에서 새로 만들 수도 있어요)
            </p>
            <table className="w-full text-sm">
              <tbody>
                {d.issued.map((x) => (
                  <tr key={x.name} className="border-t border-amber-200">
                    <td className="py-1.5 font-semibold">{x.name}</td>
                    <td className="py-1.5 text-right font-mono text-lg font-bold tracking-widest">{x.code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" onClick={() => window.print()} className="btn-sm mt-2 bg-white ring-1 ring-amber-300">
              인쇄하기
            </button>
          </div>
        )}
        <Problems list={d.problems} />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/timetable" className="btn-primary">
            기초 시간표 보기
          </Link>
          <Link href="/now" className="btn-secondary">
            지금 전담 수업 보기
          </Link>
        </div>
      </div>
    );
  }

  if (state.preview) {
    const p = state.preview;
    return (
      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">이렇게 넣을게요</h2>
        <p className="text-sm text-slate-600">
          {p.fileName}
          {both && p.level && <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-800">{LEVEL_TEXT[p.level]}</span>}
        </p>
        <ul className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
          <li className="rounded-xl bg-blue-50 p-2 ring-1 ring-blue-200">
            <b className="block text-xl">{p.lessons}</b>특별실 수업
          </li>
          <li className="rounded-xl bg-blue-50 p-2 ring-1 ring-blue-200">
            <b className="block text-xl">{p.classroom}</b>교실 수업
          </li>
          <li className="rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
            <b className="block text-xl">{p.notices}</b>우선 배정
          </li>
          <li className="rounded-xl bg-orange-50 p-2 ring-1 ring-orange-200">
            <b className="block text-xl">{p.afterSchool ?? 0}</b>방과후
          </li>
        </ul>
        <Names label="새로 만들 특별실:" list={p.newRooms} />
        <Names label="새로 만들 반:" list={p.newClasses} />
        <Names label="새로 등록할 교사:" list={p.newTeachers} />
        <Problems list={p.problems} />
        {p.sample.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1">요일</th>
                  <th>교시</th>
                  <th>장소</th>
                  <th>반·대상</th>
                  <th>교사</th>
                  <th>과목·메모</th>
                </tr>
              </thead>
              <tbody>
                {p.sample.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-1">{r.day}</td>
                    <td>{r.period}</td>
                    <td>{r.place}</td>
                    <td>{r.who}</td>
                    <td>{r.teacher}</td>
                    <td>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {p.count > p.sample.length && <p className="text-xs text-slate-500">… 외 {p.count - p.sample.length}칸</p>}
          </div>
        )}
        {p.replace && hasSchedules && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
            {p.level === "mid"
              ? "지금 있는 중학교 시간표만 지우고 이 파일 내용으로 바꿔요. 초등 시간표는 그대로예요."
              : p.level === "elem"
                ? "지금 있는 초등 시간표만 지우고 이 파일 내용으로 바꿔요. 중학교 시간표는 그대로예요."
                : "지금 있는 기초 시간표는 모두 지우고 이 파일 내용으로 바꿔요."}{" "}
            (이미 쓴 예약 기록은 남아요)
          </p>
        )}
        <form action={action} className="flex flex-wrap gap-2">
          <input type="hidden" name="step" value="apply" />
          <input type="hidden" name="raw" value={p.raw} />
          <input type="hidden" name="replace" value={p.replace ? "1" : "0"} />
          <input type="hidden" name="level" value={p.level ?? "all"} />
          <SubmitButton className="btn-primary" pendingText="넣는 중" doneText={null} disabled={pending || p.count === 0}>
            {`${p.count}칸 넣기`}
          </SubmitButton>
          <Link href="/admin/import" className="btn-secondary">
            다른 파일 고르기
          </Link>
        </form>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-lg font-bold">2. 파일 올리기</h2>
      <input type="hidden" name="step" value="preview" />
      <input
        type="file"
        name="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm"
      />
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-slate-600">파일 대신 CSV 내용 붙여넣기 (AI가 글로 보여 준 경우)</summary>
        <textarea
          name="csvText"
          rows={6}
          placeholder={"요일,교시,장소,반·대상,교사,과목·메모\n월,1,과학실,4-1,과학 전담,과학"}
          className="field mt-2 font-mono text-xs"
        />
      </details>
      {both && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold">이 파일은</legend>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-sm">
            {(["elem", "mid", "all"] as const).map((lv) => (
              <label
                key={lv}
                className="cursor-pointer rounded-lg px-2 py-2 text-center font-bold text-slate-600 has-[:checked]:bg-white has-[:checked]:text-blue-800 has-[:checked]:shadow-sm"
              >
                <input type="radio" name="level" value={lv} defaultChecked={lv === "all"} className="sr-only" />
                {LEVEL_TEXT[lv]}
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            중학교 시간표를 고르면 &lsquo;1-1&rsquo;도 중1-1로, 교시는 중등 시정으로 넣고, 새로 넣기를 해도 초등 시간표는 지우지 않아요. 섞여 있으면 중학교 반에 &lsquo;중&rsquo;을 붙여 주세요.
          </p>
        </fieldset>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="replace" defaultChecked className="mt-1" />
        <span>
          <b>지금 기초 시간표를 지우고 새로 넣기</b>
          <span className="block text-slate-500">
            끄면 지금 시간표는 두고 파일 내용만 더해요.{both ? " 초등·중학교 파일을 따로 올릴 때는 고른 학교급 시간표만 지워요." : ""}
          </span>
        </span>
      </label>
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="읽는 중" doneText={null} disabled={pending}>
        미리 보기
      </SubmitButton>
    </form>
  );
}
