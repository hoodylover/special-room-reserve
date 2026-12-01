"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __srInstall?: InstallEvent | null;
  }
}

/** 이미 앱으로 설치해서 연 상태인지 */
function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** 아이폰·아이패드 (아이패드는 PC처럼 보이기도 해서 터치로 한 번 더 확인) */
function isIOS() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/**
 * "앱 설치" 버튼.
 * - 안드로이드·PC 크롬/엣지: 브라우저의 설치 창을 바로 띄운다
 * - 아이폰·아이패드: 사파리는 버튼으로 설치할 수 없어서 "홈 화면에 추가" 방법을 보여 준다
 * - 이미 설치한 앱 안에서 열었거나, 설치할 수 없는 브라우저면 버튼을 숨긴다
 */
export function InstallApp() {
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios">("hidden");
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    if (isStandalone()) return;
    if (window.__srInstall) setMode("prompt");
    else if (isIOS()) setMode("ios");

    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__srInstall = e as InstallEvent;
      setMode("prompt");
    };
    const onInstalled = () => {
      window.__srInstall = null;
      setMode("hidden");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  const onClick = async () => {
    if (mode === "ios") {
      setGuide(true);
      return;
    }
    const ev = window.__srInstall;
    if (!ev) return;
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    window.__srInstall = null;
    if (outcome === "accepted") setMode("hidden");
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label="휴대폰·PC에 앱으로 설치"
        className="btn-sm gap-1 bg-white text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
      >
        <span aria-hidden>📲</span>
        <span className="hidden sm:inline">앱 설치</span>
      </button>
      {guide && <IOSGuide onClose={() => setGuide(false)} />}
    </>
  );
}

function IOSGuide({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-guide-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
          <h2 id="ios-guide-title" className="text-lg font-bold text-slate-900">
            홈 화면에 앱으로 추가하기
          </h2>
        </div>
        <ol className="mt-4 space-y-3 text-[15px] leading-relaxed text-slate-700">
          <li className="flex gap-2">
            <Step n={1} />
            <span>
              화면 아래(아이패드는 위)의 <b>공유 버튼</b> <ShareIcon /> 을 눌러요.
            </span>
          </li>
          <li className="flex gap-2">
            <Step n={2} />
            <span>
              목록을 올려서 <b>홈 화면에 추가</b>를 눌러요.
            </span>
          </li>
          <li className="flex gap-2">
            <Step n={3} />
            <span>
              오른쪽 위 <b>추가</b>를 누르면 홈 화면에 <b>특별실</b> 아이콘이 생겨요.
            </span>
          </li>
        </ol>
        <p className="mt-3 text-sm text-slate-500">공유 버튼이 안 보이면 사파리에서 이 주소를 열어 주세요.</p>
        <button type="button" onClick={onClose} className="mt-4 h-11 w-full rounded-xl bg-blue-700 font-bold text-white hover:bg-blue-800">
          알겠어요
        </button>
      </div>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
      {n}
    </span>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-5 w-5 -translate-y-0.5 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2" aria-label="공유">
      <path d="M12 3v12M8 7l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" strokeLinecap="round" />
    </svg>
  );
}
