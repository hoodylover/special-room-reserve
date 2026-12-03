"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { importAfterSchool, type AfterImportState } from "./actions";

function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null;
  return (
    <details className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200" open={list.length <= 5}>
      <summary className="cursor-pointer font-semibold text-amber-900">확인할 줄 {list.length}개</summary>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-amber-900">
        {list.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </details>
  );
}

export function AfterImportForm({ hasSubjects }: { hasSubjects: boolean }) {
  const [state, action, pending] = useActionState<AfterImportState, FormData>(importAfterSchool, {});

  if (state.done) {
    const d = state.done;
    return (
      <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <p className="text-lg font-bold text-emerald-900">
          방과후 과목 {d.subjects}개 ({d.slots}칸)를 넣었어요.
        </p>
        {d.removed > 0 && <p className="text-sm">원래 있던 과목 {d.removed}개는 지웠어요.</p>}
        {d.newRooms.length > 0 && (
          <p className="text-sm">
            <b>새 특별실:</b> {d.newRooms.join(", ")}
          </p>
        )}
        <Problems list={d.problems} />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin#after" className="btn-primary">
            방과후 과목 보기
          </Link>
          <Link href="/admin/timetable" className="btn-secondary">
            기초 시간표 보기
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
        <p className="text-sm text-slate-600">{p.fileName}</p>
        <ul className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-3">
          <li className="rounded-xl bg-orange-50 p-2 ring-1 ring-orange-200">
            <b className="block text-xl">{p.subjects}</b>과목
          </li>
          <li className="rounded-xl bg-orange-50 p-2 ring-1 ring-orange-200">
            <b className="block text-xl">{p.slots}</b>요일 칸 (매주)
          </li>
          {p.skipped > 0 && (
            <li className="rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
              <b className="block text-xl">{p.skipped}</b>이미 있어 건너뜀
            </li>
          )}
        </ul>
        {p.newRooms.length > 0 && (
          <p className="text-sm">
            <b>새로 만들 특별실:</b> {p.newRooms.join(", ")}{" "}
            <span className="text-slate-500">(이름이 틀렸다면 파일에서 고쳐 다시 올려 주세요)</span>
          </p>
        )}
        <Problems list={p.problems} />
        {p.rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1">과목·프로그램</th>
                  <th>대상</th>
                  <th>강사·담당</th>
                  <th>장소</th>
                  <th>시간</th>
                  <th>요일</th>
                </tr>
              </thead>
              <tbody>
                {p.rows.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-1 font-semibold text-orange-950">{r.note}</td>
                    <td>{r.grade}</td>
                    <td>{r.instructor}</td>
                    <td>{r.place}</td>
                    <td>{r.time}</td>
                    <td>{r.days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {p.replace && p.removing > 0 && (
          <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
            지금 있는 방과후 과목 {p.removing}개는 모두 지우고 이 파일 내용으로 바꿔요. (반 수업 시간표와 지난 예약 기록은 그대로예요)
          </p>
        )}
        <form action={action} className="flex flex-wrap gap-2">
          <input type="hidden" name="step" value="apply" />
          <input type="hidden" name="raw" value={p.raw} />
          <input type="hidden" name="replace" value={p.replace ? "1" : "0"} />
          <SubmitButton className="btn-primary" pendingText="넣는 중" doneText={null} disabled={pending || (p.subjects === 0 && !(p.replace && p.removing > 0))}>
            {`${p.subjects}과목 넣기`}
          </SubmitButton>
          <Link href="/admin/after-import" className="btn-secondary">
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
          placeholder={"과목·프로그램,대상,강사·담당,장소,시간,요일\n로봇 코딩,3~6학년,코딩 강사,컴퓨터실,방과후 1부,월·수"}
          className="field mt-2 font-mono text-xs"
        />
      </details>
      {hasSubjects && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="replace" className="mt-1" />
          <span>
            <b>지금 방과후 과목을 모두 지우고 새로 넣기</b>
            <span className="block text-slate-500">학기가 바뀌어 과목이 통째로 바뀔 때 켜요. 끄면 지금 과목은 두고 파일 내용만 더해요 (똑같은 과목은 건너뛰어요).</span>
          </span>
        </label>
      )}
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="읽는 중" doneText={null} disabled={pending}>
        미리 보기
      </SubmitButton>
    </form>
  );
}
