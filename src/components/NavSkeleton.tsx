"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminSkeleton, FormSkeleton, HomeSkeleton, RoomSkeleton, TimetableSkeleton } from "./Skeleton";

/**
 * 다른 화면으로 넘어가는 동안 그 화면 모양의 스켈레톤을 보여 준다.
 * (Next.js loading.tsx는 저장 뒤 같은 화면으로 돌아올 때 화면이 멈추는 문제가 있어서,
 *  저장 뒤 돌아오는 화면에는 이 방식을 쓴다.)
 */
function pick(path: string) {
  if (path === "/") return <HomeSkeleton />;
  if (path.startsWith("/admin/timetable") || path.startsWith("/now")) return <TimetableSkeleton />;
  if (path.startsWith("/admin")) return <AdminSkeleton />;
  if (path.startsWith("/rooms/")) return <RoomSkeleton />;
  return <FormSkeleton />;
}

export function NavSkeleton() {
  const pathname = usePathname();
  const [target, setTarget] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  // 도착하면 끈다
  useEffect(() => {
    setTarget(null);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || url.pathname.startsWith("/api/")) return;
      setTarget(url.pathname);
    };
    const reset = () => setTarget(null);
    // 캡처 단계에서 본다 (Next.js Link가 기본 동작을 막기 전에)
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", reset);
    window.addEventListener("pageshow", reset);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", reset);
      window.removeEventListener("pageshow", reset);
    };
  }, []);

  useEffect(() => {
    if (!target) {
      setShown(false);
      return;
    }
    // 금방 넘어가면 깜빡이지 않게 잠깐 기다렸다가 보여 준다
    const show = window.setTimeout(() => setShown(true), 120);
    const giveUp = window.setTimeout(() => setTarget(null), 15_000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
    };
  }, [target]);

  useEffect(() => {
    if (shown) document.body.dataset.navPending = "1";
    else delete document.body.dataset.navPending;
  }, [shown]);

  if (!shown || !target) return null;
  return <div className="nav-skeleton">{pick(target)}</div>;
}
