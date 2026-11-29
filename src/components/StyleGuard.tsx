"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * 화면 꾸밈(CSS)이 안 불러와진 채로 글자만 뜨는 경우를 막는다.
 * 새 버전을 배포하는 도중에 열린 화면은 예전 CSS 파일을 찾다가 실패할 수 있어서,
 * 꾸밈이 빠졌으면 새 주소로 한 번만 다시 불러온다.
 */
const KEY = "sr-style-reload";

function check() {
  const probe = document.getElementById("css-probe");
  if (!probe) return;
  // CSS가 있으면 'hidden' 클래스 때문에 display:none
  if (getComputedStyle(probe).display === "none") {
    try {
      sessionStorage.removeItem(KEY);
    } catch {}
    return;
  }
  try {
    if (sessionStorage.getItem(KEY)) return; // 이미 한 번 다시 불러왔으면 그만
    sessionStorage.setItem(KEY, "1");
  } catch {
    return;
  }
  window.location.reload();
}

export function StyleGuard() {
  const pathname = usePathname();
  useEffect(() => {
    const t = window.setTimeout(check, 1500);
    return () => window.clearTimeout(t);
  }, [pathname]);
  return null;
}
