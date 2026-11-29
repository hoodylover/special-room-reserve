import type { SetupProblem } from "@/lib/store/diagnose";

export function SetupNotice({ problem }: { problem: SetupProblem }) {
  return (
    <section role="alert" className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-amber-300">
      <p className="text-sm font-semibold text-amber-700">설정 확인 필요</p>
      <h2 className="text-lg font-bold">{problem.title}</h2>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
        {problem.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="text-xs text-slate-400">오류 코드: {problem.code}</p>
    </section>
  );
}
