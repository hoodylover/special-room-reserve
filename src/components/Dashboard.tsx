"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COLS,
  COOKIE,
  DEFAULT_LAYOUT,
  MAX_H,
  MIN_W,
  WIDGET_NAMES,
  pack,
  type WidgetId,
  type WidgetLayout,
} from "@/lib/dashboard";

export interface WidgetView {
  title: React.ReactNode;
  link?: { href: string; label: string };
  /** 제목 줄 없이 내용만 (지금 교시처럼 작은 위젯) */
  bare?: boolean;
  tone?: string; // 테두리 색 등
  node: React.ReactNode;
}

const W_STEPS = [3, 4, 6, 8, 12];

function save(layout: WidgetLayout[]) {
  try {
    document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(layout))}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // 쿠키가 막혀도 지금 화면에서는 그대로 쓴다
  }
}

/**
 * 홈 위젯 대시보드.
 * 태블릿·컴퓨터(가로 768px 이상)에서는 스크롤 없이 한 화면에 꽉 차게, 휴대폰에서는 위에서 아래로 쌓는다.
 * 「화면 꾸미기」를 누르면 위젯을 켜고 끄고, 크기와 순서를 바꿀 수 있다. 배치는 이 기기에만 저장된다.
 */
export function Dashboard({
  initial,
  widgets,
  head,
  actions,
}: {
  initial: WidgetLayout[];
  widgets: Record<WidgetId, WidgetView>;
  head: React.ReactNode;
  actions: React.ReactNode;
}) {
  const [layout, setLayout] = useState(initial);
  const [edit, setEdit] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  const update = useCallback((next: WidgetLayout[]) => {
    setLayout(next);
    save(next);
  }, []);
  const patch = (id: WidgetId, p: Partial<WidgetLayout>) => update(layout.map((w) => (w.id === id ? { ...w, ...p } : w)));

  // 화면 아래 끝까지 꽉 채우기
  useEffect(() => {
    const fit = () => {
      const el = gridRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(420, window.innerHeight - top - 12));
    };
    fit();
    window.addEventListener("resize", fit);
    const ro = new ResizeObserver(fit);
    if (gridRef.current?.parentElement) ro.observe(gridRef.current.parentElement);
    // 위에 알림 배너가 나중에 생기거나 사라져도 다시 맞춘다
    const main = gridRef.current?.closest("main");
    if (main) for (const c of main.children) if (!c.contains(gridRef.current)) ro.observe(c);
    return () => {
      window.removeEventListener("resize", fit);
      ro.disconnect();
    };
  }, [edit]);

  const { placed, rows } = pack(layout);
  const off = layout.filter((w) => !w.on);

  const move = (id: WidgetId, dir: -1 | 1) => {
    const on = layout.filter((w) => w.on);
    const i = on.findIndex((w) => w.id === id);
    const j = i + dir;
    if (j < 0 || j >= on.length) return;
    const a = layout.indexOf(on[i]);
    const b = layout.indexOf(on[j]);
    const next = [...layout];
    [next[a], next[b]] = [next[b], next[a]];
    update(next);
  };

  // 오른쪽 아래 모서리를 끌어서 크기 바꾸기
  const startResize = (e: React.PointerEvent, it: WidgetLayout) => {
    const grid = gridRef.current;
    if (!grid) return;
    e.preventDefault();
    const rect = grid.getBoundingClientRect();
    const colW = rect.width / COLS;
    const rowH = rect.height / rows;
    const sx = e.clientX;
    const sy = e.clientY;
    let cur = layout;
    const onMove = (ev: PointerEvent) => {
      const w = Math.min(COLS, Math.max(MIN_W, it.w + Math.round((ev.clientX - sx) / colW)));
      const h = Math.min(MAX_H, Math.max(1, it.h + Math.round((ev.clientY - sy) / rowH)));
      cur = cur.map((x) => (x.id === it.id ? { ...x, w, h } : x));
      setLayout(cur);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      save(cur);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const stepW = (w: number, dir: -1 | 1) =>
    dir > 0 ? (W_STEPS.find((s) => s > w) ?? COLS) : ([...W_STEPS].reverse().find((s) => s < w) ?? MIN_W);

  return (
    <div className="dash-root space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">{head}</div>
        <div className="flex items-center gap-2">
          {!edit && actions}
          <button
            type="button"
            onClick={() => setEdit((v) => !v)}
            className={edit ? "btn-primary bg-emerald-600 hover:bg-emerald-700" : "btn-secondary hidden md:inline-flex"}
            aria-pressed={edit}
          >
            {edit ? "✓ 다 했어요" : "⚙︎ 화면 꾸미기"}
          </button>
        </div>
      </header>

      {edit && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-50 px-3 py-2 text-sm ring-1 ring-blue-200">
          <span className="font-bold text-blue-900">꺼 둔 위젯</span>
          {off.length === 0 ? (
            <span className="text-blue-700/70">없음</span>
          ) : (
            off.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => patch(w.id, { on: true })}
                className="btn-sm bg-white text-blue-800 ring-1 ring-inset ring-blue-300 hover:bg-blue-100"
              >
                + {WIDGET_NAMES[w.id]}
              </button>
            ))
          )}
          <span className="ml-auto hidden text-xs text-blue-800/80 lg:inline">
            모서리 ◢를 끌거나 버튼으로 크기를 바꿔요. 이 기기에만 저장돼요.
          </span>
          <button type="button" onClick={() => update(DEFAULT_LAYOUT)} className="btn-sm text-blue-800 hover:bg-blue-100">
            처음 배치로
          </button>
        </div>
      )}

      <div
        ref={gridRef}
        className="flex flex-col gap-3 md:grid md:grid-cols-12 md:[grid-template-rows:var(--rows)] md:[height:var(--dash-h)]"
        style={
          {
            "--rows": `repeat(${rows}, minmax(0, 1fr))`,
            "--dash-h": height ? `${height}px` : "calc(100dvh - 9rem)",
          } as React.CSSProperties
        }
      >
        {placed.map((it, i) => {
          const v = widgets[it.id];
          return (
            <section
              key={it.id}
              aria-label={WIDGET_NAMES[it.id]}
              className={`relative flex min-h-0 flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 md:[grid-column:var(--c)] md:[grid-row:var(--r)] ${
                edit ? "ring-2 ring-blue-400" : (v.tone ?? "ring-blue-100")
              }`}
              style={{ "--c": `${it.x + 1} / span ${it.w}`, "--r": `${it.y + 1} / span ${it.h}` } as React.CSSProperties}
            >
              {!v.bare && (
                <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-1.5 pt-2.5">
                  <h2 className="flex min-w-0 items-center gap-2 truncate text-base font-extrabold">{v.title}</h2>
                  {v.link && !edit && (
                    <Link href={v.link.href} className="shrink-0 text-xs font-bold text-blue-700 hover:underline">
                      {v.link.label}
                    </Link>
                  )}
                </div>
              )}
              <div className={`@container min-h-0 flex-1 overflow-auto ${v.bare ? "" : "px-3 pb-3"} ${edit ? "pointer-events-none select-none opacity-40" : ""}`}>
                {v.node}
              </div>

              {edit && (
                <>
                  <div className="absolute inset-x-2 top-2 flex flex-wrap items-center gap-1 rounded-xl bg-white/95 p-1.5 shadow ring-1 ring-blue-200">
                    <b className="mr-auto truncate px-1 text-sm text-slate-800">{WIDGET_NAMES[it.id]}</b>
                    <Ctl label="앞으로" onClick={() => move(it.id, -1)} disabled={i === 0}>
                      ◀
                    </Ctl>
                    <Ctl label="뒤로" onClick={() => move(it.id, 1)} disabled={i === placed.length - 1}>
                      ▶
                    </Ctl>
                    <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden />
                    <Ctl label="좁게" onClick={() => patch(it.id, { w: stepW(it.w, -1) })} disabled={it.w <= MIN_W}>
                      ↔−
                    </Ctl>
                    <Ctl label="넓게" onClick={() => patch(it.id, { w: stepW(it.w, 1) })} disabled={it.w >= COLS}>
                      ↔+
                    </Ctl>
                    <Ctl label="낮게" onClick={() => patch(it.id, { h: it.h - 1 })} disabled={it.h <= 1}>
                      ↕−
                    </Ctl>
                    <Ctl label="높게" onClick={() => patch(it.id, { h: it.h + 1 })} disabled={it.h >= MAX_H}>
                      ↕+
                    </Ctl>
                    <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden />
                    <Ctl label="끄기" onClick={() => patch(it.id, { on: false })} danger>
                      끄기
                    </Ctl>
                  </div>
                  <span className="pointer-events-none absolute bottom-2 left-3 rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white">
                    가로 {it.w}/12 · 세로 {it.h}줄
                  </span>
                  <button
                    type="button"
                    aria-label="끌어서 크기 바꾸기"
                    onPointerDown={(e) => startResize(e, it)}
                    className="absolute bottom-0 right-0 flex size-9 cursor-nwse-resize touch-none items-end justify-end rounded-tl-xl bg-blue-600 p-1.5 text-sm leading-none text-white"
                  >
                    ◢
                  </button>
                </>
              )}
            </section>
          );
        })}
        {placed.length === 0 && (
          <p className="col-span-12 row-span-full grid place-items-center rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
            켜 둔 위젯이 없어요. 위 「꺼 둔 위젯」에서 다시 켜 주세요.
          </p>
        )}
      </div>
    </div>
  );
}

function Ctl({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-xs font-bold disabled:opacity-30 ${
        danger ? "bg-rose-50 text-rose-700 hover:bg-rose-100" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {children}
    </button>
  );
}
