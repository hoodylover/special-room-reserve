"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="space-y-3 rounded-2xl bg-white p-6 text-center ring-1 ring-slate-200">
      <p className="font-semibold">화면을 불러오지 못했어요.</p>
      <p className="text-sm text-slate-500">잠시 뒤 다시 시도해 주세요. 계속되면 관리자에게 아래 코드를 알려 주세요.</p>
      {error.digest && <p className="text-xs text-slate-400">오류 코드: {error.digest}</p>}
      <button type="button" onClick={reset} className="btn-primary">
        다시 시도
      </button>
    </main>
  );
}
