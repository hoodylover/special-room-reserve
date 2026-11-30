import type { Metadata, Viewport } from "next";
import { NavSkeleton } from "@/components/NavSkeleton";
import { StyleGuard } from "@/components/StyleGuard";
import { Toast } from "@/components/Toast";
import { TopBar } from "@/components/TopBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "특별실 현황",
  description: "체육관·시청각실·컴퓨터실 등 특별실의 예약과 실제 사용 여부를 한곳에서 확인해요.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f8fafc",
};

const STYLE_CHECK = `addEventListener("load",function(){setTimeout(function(){var p=document.getElementById("css-probe");if(!p||getComputedStyle(p).display==="none")return;try{if(sessionStorage.getItem("sr-style-reload"))return;sessionStorage.setItem("sr-style-reload","1")}catch(e){return}location.reload()},1500)})`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="min-h-dvh bg-blue-50/60 text-slate-900 antialiased">
        <div className="page-wrap mx-auto max-w-4xl px-4 pb-16 pt-4">
          <TopBar />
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
