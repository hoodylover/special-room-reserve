"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { importTeachers, type TeacherImportState } from "./actions";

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

/** 새 코드 목록을 CSV로 내려받기 (서버에 코드를 남기지 않으려고 브라우저에서 만든다) */
function downloadCodes(rows: { name: string; level: string; className: string; code: string }[]) {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ["이름,학교급,담임 반,교사 코드", ...rows.map((r) => [r.name, r.level, r.className, `="${r.code}"`].map(esc).join(","))];
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "교사코드.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function TeacherImportForm() {
  const [state, action, pending] = useActionState<TeacherImportState, FormData>(importTeachers, {});

  if (state.done) {
    const d = state.done;
    return (
      <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <p className="text-lg font-bold text-emerald-900">
          교사 {d.issued.length}명을 새로 등록했어요.
          {d.updated > 0 && ` 이미 있던 ${d.updated}명은 학교급·담임 반만 맞췄어요.`}
        </p>
        {d.newClasses.length > 0 && (
          <p className="text-sm">
            <b>새로 만든 반:</b> {d.newClasses.join(", ")}
          </p>
        )}
        <Problems list={d.problems} />
        {d.issued.length > 0 && (
          <div className="rounded-xl bg-white p-3 ring-1 ring-amber-300 print:ring-0">
            <p className="mb-2 text-sm font-bold text-amber-900 print:hidden">
              새 교사 코드예요. 이 화면을 벗어나면 다시 볼 수 없으니 지금 인쇄하거나 파일로 받아 두세요.
            </p>
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1">이름</th>
                  <th>학교급</th>
                  <th>담임 반</th>
                  <th className="text-right">교사 코드</th>
                </tr>
              </thead>
              <tbody>
                {d.issued.map((x) => (
                  <tr key={x.name} className="border-t border-amber-200">
                    <td className="py-1.5 font-semibold">{x.name}</td>
                    <td>{x.level}</td>
                    <td>{x.className}</td>
                    <td className="py-1.5 text-right font-mono text-lg font-bold tracking-widest">{x.code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 flex flex-wrap gap-2 print:hidden">
              <button type="button" onClick={() => window.print()} className="btn-sm bg-white ring-1 ring-amber-300">
                인쇄하기
              </button>
              <button type="button" onClick={() => downloadCodes(d.issued)} className="btn-sm bg-white ring-1 ring-amber-300">
                코드 목록 파일로 받기 (CSV)
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href="/admin#teachers" className="btn-primary">
            교사 목록 보기
          </Link>
        </div>
      </div>
    );
  }

  if (state.preview) {
    const p = state.preview;
    return (
      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">이렇게 등록할게요</h2>
        <p className="text-sm text-slate-600">{p.fileName}</p>
        <ul className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-3">
          <li className="rounded-xl bg-blue-50 p-2 ring-1 ring-blue-200">
            <b className="block text-xl">{p.adding}</b>새 교사 (코드 새로 만듦)
          </li>
          {p.updating > 0 && (
            <li className="rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
              <b className="block text-xl">{p.updating}</b>이미 있음 (코드 그대로)
            </li>
          )}
        </ul>
        {p.newClasses.length > 0 && (
          <p className="text-sm">
            <b>새로 만들 반:</b> {p.newClasses.join(", ")}
          </p>
        )}
        <Problems list={p.problems} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[20rem] text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-1">이름</th>
                <th>학교급</th>
                <th>담임 반</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.name} className="border-t border-slate-100">
                  <td className="py-1 font-semibold">{r.name}</td>
                  <td>{r.level || <span className="text-slate-400">모름</span>}</td>
                  <td>{r.className}</td>
                  <td className="text-xs text-slate-500">{r.exists ? "이미 있음" : "새로"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form action={action} className="flex flex-wrap gap-2">
          <input type="hidden" name="step" value="apply" />
          <input type="hidden" name="raw" value={p.raw} />
          <SubmitButton className="btn-primary" pendingText="등록 중" doneText={null} disabled={pending || p.rows.length === 0}>
            {p.adding > 0 ? `${p.adding}명 등록하고 코드 만들기` : "학교급·담임 반 맞추기"}
          </SubmitButton>
          <Link href="/admin/teachers" className="btn-secondary">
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
        <summary className="cursor-pointer font-semibold text-slate-600">파일 대신 내용 붙여넣기</summary>
        <textarea
          name="csvText"
          rows={6}
          placeholder={"이름,학교급,담임 반\n5-1 담임,초등,5-1\n과학 전담,초등,\n중1-1 담임,중등,중1-1"}
          className="field mt-2 font-mono text-xs"
        />
      </details>
      {state.error && <p className="text-sm font-medium text-rose-600">{state.error}</p>}
      <SubmitButton className="btn-primary w-full" pendingText="읽는 중" doneText={null} disabled={pending}>
        미리 보기
      </SubmitButton>
    </form>
  );
}
