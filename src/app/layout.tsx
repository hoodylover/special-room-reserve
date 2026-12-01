import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { NavSkeleton } from "@/components/NavSkeleton";
import { StyleGuard } from "@/components/StyleGuard";
import { Toast } from "@/components/Toast";
import { TopBar } from "@/components/TopBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "특별실 현황",
  description: "체육관·시청각실·컴퓨터실 등 특별실의 예약과 실제 사용 여부를 한곳에서 확인해요.",
  applicationName: "특별실 현황",
  // 아이폰 홈 화면에 추가했을 때 이름과 위쪽 막대
  appleWebApp: { capable: true, title: "특별실", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f8fafc",
};

// 설치 창 신호가 화면 준비보다 먼저 와도 놓치지 않게 미리 받아 둔다 (InstallApp 참고)
const INSTALL_CATCH = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__srInstall=e})`;

const STYLE_CHECK = `addEventListener("load",function(){setTimeout(function(){var p=document.getElementById("css-probe");if(!p||getComputedStyle(p).display==="none")return;try{if(sessionStorage.getItem("sr-style-reload"))return;sessionStorage.setItem("sr-style-reload","1")}catch(e){return}location.reload()},1500)})`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-blue-50/60 text-slate-900 antialiased">
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CATCH }} />
        <div className="page-wrap mx-auto max-w-4xl px-4 pb-16 pt-4">
          {/* 로그인 정보 확인을 기다리지 않고 화면 틀부터 보낸다 */}
          <Suspense fallback={<div className="mb-5 h-10" aria-hidden />}>
            <TopBar />
          </Suspense>
          <div id="page">{children}</div>
          <NavSkeleton />
        </div>
        <div id="css-probe" className="hidden" aria-hidden />
        {/* 자바스크립트 파일까지 못 불러온 경우를 위한 같은 검사 (StyleGuard 참고) */}
        <script dangerouslySetInnerHTML={{ __html: STYLE_CHECK }} />
        <Toast />
        <StyleGuard />
      </body>
    </html>
  );
}
