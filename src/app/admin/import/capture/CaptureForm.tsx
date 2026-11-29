"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { analyzeCapture, applyCapture, type CaptureState } from "./actions";

const MAX_SIDE = 2000;

/** 큰 캡처는 브라우저에서 줄여 보낸다 (빠르고, 사진 원본이 그대로 나가지 않게) */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024 && file.type !== "image/gif") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88));
    return blob ? new File([blob], "capture.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function CaptureForm({ ready }: { ready: boolean }) {
  const [read, readAction, reading] = useActionState<CaptureState, FormData>(analyzeCapture, {});
  const [saved, saveAction, saving] = useActionState<CaptureState, FormData>(applyCapture, {});
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [, start] = useTransition();

  // 미리 보기 사진
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // 캡처 후 Ctrl+V로 바로 붙여넣기
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) setFile(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // Claude 제안대로 체크해 둔다
  useEffect(() => {
    if (read.preview) setPicked(new Set(read.preview.items.flatMap((it, i) => (it.on ? [i] : []))));
  }, [read.preview]);

  function submitRead() {
    if (!file) return;
    start(async () => {
      const fd = new FormData();
      fd.set("image", await shrink(file));
      fd.set("hint", hint);
      readAction(fd);
    });
  }

  if (saved.done) {
    const d = saved.done;
    return (
      <div className="space-y-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <p className="text-lg font-bold text-emerald-900">기초 시간표에 {d.count}칸을 더했어요.</p>
        {d.newRooms.length > 0 && <p className="text-sm"><b>새 특별실:</b> {d.newRooms.join(", ")}</p>}
        {d.newClasses.length > 0 && <p className="text-sm"><b>새 반:</b> {d.newClasses.join(", ")}</p>}
        {d.issued.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-300">
            <p className="mb-1 font-bold text-amber-900">새로 등록한 선생님 코드 (이 화면을 벗어나면 다시 볼 수 없어요)</p>
            {d.issued.map((x) => (
              <p key={x.name}>
                {x.name} <b className="font-mono tracking-widest">{x.code}</b>
              </p>
            ))}
          </div>
        )}
        {d.problems.length > 0 && <p className="text-sm text-amber-900">넣지 못한 줄: {d.problems.join(" / ")}</p>}
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/timetable" className="btn-primary">기초 시간표 보기</Link>
          <a href="/admin/import/capture" className="btn-secondary">다른 캡처 넣기</a>
        </div>
      </div>
    );
  }

  if (read.preview) {
    const p = read.preview;
    const toggle = (i: number) =>
      setPicked((s) => {
        const n = new Set(s);
        if (n.has(i)) n.delete(i);
        else n.add(i);
        return n;
      });
    return (
      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold">Claude가 읽은 내용</h2>
        {p.summary && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">{p.summary}</p>}
        <p className="text-sm text-slate-600">
          체크한 줄만 기초 시간표에 더해요. Claude가 넣자고 한 줄은 미리 체크해 두었어요. 아직 아무것도 저장되지 않았어요.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="w-8 py-1"></th>
                <th>요일</th>
                <th>교시</th>
                <th>장소</th>
                <th>반·대상</th>
                <th>교사</th>
                <th>과목</th>
                <th>판단</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((it, i) => {
                const blocked = Boolean(it.problem);
                return (
                  <tr key={i} className={`border-t border-slate-100 ${picked.has(i) ? "" : "text-slate-400"}`}>
                    <td className="py-1.5">
                      <input
                        type="checkbox"
                        aria-label={`${i + 1}번째 줄 넣기`}
                        checked={picked.has(i)}
                        disabled={blocked}
                        onChange={() => toggle(i)}
                        className="h-4 w-4"
                      />
                    </td>
                    <td>{it.day}</td>
                    <td>{it.period}</td>
                    <td>{it.place}</td>
                    <td>{it.who}</td>
                    <td>{it.teacher || "담임"}</td>
                    <td>{it.note}</td>
                    <td className="text-xs">
                      <span
                        className={`mr-1 rounded-full px-1.5 py-0.5 font-semibold ${
                          it.suggest === "add" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {it.suggest === "add" ? "넣기" : "빼기"}
                      </span>
                      {it.reason}
                      {blocked && <span className="block text-amber-700">{it.problem}</span>}
                      {it.warn && <span className="block text-rose-600">{it.warn}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {saved.error && <p className="text-sm font-medium text-rose-600">{saved.error}</p>}
        <form action={saveAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="raw" value={p.raw} />
          {[...picked].map((i) => (
            <input key={i} type="hidden" name="pick" value={i} />
          ))}
          <button className="btn-primary" disabled={saving || picked.size === 0}>
            {saving ? "넣는 중…" : `${picked.size}칸 넣기`}
          </button>
          <a href="/admin/import/capture" className="btn-secondary">다른 캡처 고르기</a>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-lg font-bold">캡처 올리기</h2>
      <label className="block cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm text-slate-600">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="올릴 캡처" className="mx-auto max-h-72 rounded-lg" />
        ) : (
          <>
            <b className="block text-base text-slate-800">사진 고르기</b>
            또는 화면을 캡처한 뒤 이 페이지에서 <b>Ctrl+V</b>
          </>
        )}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <input
        value={hint}
        onChange={(e) => setHint(e.target.value.slice(0, 200))}
        placeholder="메모 (선택) 예: 3월 둘째 주 이지에듀 특별실 배정표, 5·6학년만"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
      />
      {read.error && <p className="text-sm font-medium text-rose-600">{read.error}</p>}
      <button type="button" onClick={submitRead} className="btn-primary w-full" disabled={!ready || !file || reading}>
        {reading ? "Claude가 읽는 중… (10~40초)" : "Claude로 읽어 보기"}
      </button>
      <p className="text-xs text-slate-500">
        사진은 읽는 데만 쓰고 저장하지 않아요. 앱의 특별실·반·교사 이름과 지금 기초 시간표가 함께 Claude에게 보내져요.
      </p>
    </div>
  );
}
