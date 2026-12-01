"use client";

import { Children, useLayoutEffect, useRef, useState } from "react";

/**
 * 위젯 안의 칸(특별실 카드, 수업 카드, 예약 목록 줄)을 스크롤 없이 위젯 크기에 맞춰 나눈다.
 * 위젯의 가로·세로를 재서, 칸이 가장 크게 보이도록 몇 줄·몇 칸으로 나눌지 고른다.
 * 칸이 너무 작아질 만큼 많으면 최소 크기를 지키고 그때만 스크롤된다.
 */
export function FitGrid({
  children,
  minW = 140, // 한 칸의 가장 좁은 너비(px)
  minH = 48, // 한 칸의 가장 낮은 높이(px)
  aspect = 2.2, // 보기 좋은 칸 모양 (가로 ÷ 세로)
  maxCols = 8,
  grow = false, // true면 칸 내용이 커질 때(펼치기 등) 그 줄이 늘어난다
  phoneH,
  gap = 8,
  className = "",
}: {
  children: React.ReactNode;
  minW?: number;
  minH?: number;
  aspect?: number;
  maxCols?: number;
  grow?: boolean;
  /** 휴대폰(가로 768px 미만): 위젯이 내용만큼 길어지므로 칸을 넉넉한 높이로 쌓는다 */
  phoneH?: number;
  gap?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const n = Children.count(children);
  const [cols, setCols] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (window.innerWidth < 768) return setCols(null);
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !H || n === 0) return;
      let best = 1;
      let bestScore = -Infinity;
      for (let c = 1; c <= Math.min(n, maxCols); c++) {
        const rows = Math.ceil(n / c);
        const tw = (W - gap * (c - 1)) / c;
        const th = (H - gap * (rows - 1)) / rows;
        if (c > 1 && tw < minW) break;
        // 칸이 보기 좋은 모양에 가까울수록, 그리고 클수록 점수가 높다. 너무 낮아지면 크게 깎는다.
        let score = Math.min(tw, th * aspect);
        if (th < minH) score -= (minH - th) * 20;
        score -= (rows * c - n) * 0.5; // 빈칸은 조금만 손해
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
      setCols(best);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n, minW, minH, aspect, maxCols, gap]);

  const rows = cols ? Math.ceil(n / cols) : 1;
  return (
    <div
      ref={ref}
      className={`grid min-h-0 md:h-full ${className}`}
      style={{
        gap,
        gridTemplateColumns: cols ? `repeat(${cols}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(${Math.max(minW, 140)}px, 1fr))`,
        gridTemplateRows: cols ? `repeat(${rows}, minmax(${grow ? "auto" : `${minH}px`}, 1fr))` : undefined,
        gridAutoRows: cols ? undefined : grow ? "auto" : `minmax(${phoneH ?? minH}px, auto)`,
      }}
    >
      {children}
    </div>
  );
}
