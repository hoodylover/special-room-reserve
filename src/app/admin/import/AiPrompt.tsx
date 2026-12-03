"use client";

import { useState } from "react";

/** 다른 AI 채팅(Claude, ChatGPT 등)에 붙여넣을 안내 문구. 캡처 화면 + 빈 양식과 함께 쓴다. */
export function AiPrompt({ prompt, source = "시간표 캡처 화면" }: { prompt: string; source?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // 복사 권한이 없으면 글상자를 선택해 직접 복사하게 둔다
      const el = document.getElementById("ai-prompt") as HTMLTextAreaElement | null;
      el?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };
  return (
    <details className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <summary className="cursor-pointer text-lg font-bold">AI에게 양식 채우기 맡기기 (선택)</summary>
      <div className="mt-3 space-y-3 text-sm">
        <ol className="list-decimal space-y-1 pl-5 text-slate-700">
          <li>위에서 <b>빈 양식 (CSV)</b>를 내려받아요.</li>
          <li>쓰시는 AI 채팅(Claude, ChatGPT 등)을 열고, {source}과 빈 양식을 같이 올려요.</li>
          <li>아래 <b>문구 복사</b>를 눌러 붙여넣고 보내요.</li>
          <li>AI가 준 CSV 파일을 아래 <b>2. 파일 올리기</b>에 올려요. 글로만 보여 주면 &lsquo;CSV 내용 붙여넣기&rsquo;에 그대로 붙여넣어요.</li>
          <li>미리 보기에서 칸 수와 &lsquo;넣지 못하는 줄&rsquo;을 꼭 확인한 뒤 넣어요. AI는 가끔 잘못 읽어요.</li>
        </ol>
        <textarea id="ai-prompt" readOnly value={prompt} rows={10} className="field font-mono text-xs" />
        <button type="button" onClick={copy} className="btn-primary">
          {copied ? "복사했어요 ✓" : "문구 복사"}
        </button>
        <p className="text-xs text-slate-500">
          개인정보가 걱정되면 캡처에서 선생님 이름을 가리거나, AI에게 &lsquo;과학 전담&rsquo;처럼 바꿔 적어 달라고 해요. 이름은 관리 화면에서 나중에 바꿀 수도 있어요.
        </p>
      </div>
    </details>
  );
}
