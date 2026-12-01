"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactGridLayout, { type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import {
  COLS,
  COOKIE,
  DEFAULT_LAYOUT,
  MAX_H,
  MIN_W,
  PRESETS,
  WIDGET_NAMES,
  compact,
  fill,
  usedRows,
  type Shrunk,
  type WidgetId,
  type WidgetLayout,
} from "@/lib/dashboard";

export interface WidgetView {
  title: React.ReactNode;
  link?: { href: string; label: string };
  /** 제목 줄 오른쪽에 붙는 조작 (특별실 현황의 날짜 고르기) */
  aside?: React.ReactNode;
  /** 제목 줄 없이 내용만 (지금 교시처럼 작은 위젯) */
  bare?: boolean;
  tone?: string; // 테두리 색 등
  node: React.ReactNode;
}

/** 위젯 사이 간격(px). 보기 화면(CSS 그리드)과 꾸미기 화면(끌어 옮기기)이 똑같아야 자리가 맞는다. */
const GAP = 12;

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
 * 「화면 꾸미기」를 누르면 위젯을 끌어서 옮기고, 모서리를 끌어서 크기를 바꾼다.
 * 그동안 다른 위젯은 자리를 비켜 주거나 빈 곳으로 올라와 바로 다시 배치된다. 배치는 이 기기에만 저장된다.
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
  const [width, setWidth] = useState(0);
  // 끌고 있는 동안에는 줄 높이를 고정한다 (줄 수가 바뀔 때마다 높이가 출렁이지 않게). 놓으면 다시 화면에 맞춘다.
  const [frozenRows, setFrozenRows] = useState<number | null>(null);

  const update = useCallback((next: WidgetLayout[], shrunk?: Shrunk | null) => {
    const fixed = fill(compact(next), shrunk);
    setLayout(fixed);
    save(fixed);
  }, []);
  const patch = (id: WidgetId, p: Partial<WidgetLayout>) => update(layout.map((w) => (w.id === id ? { ...w, ...p } : w)));

  // 화면 아래 끝까지 꽉 채우기
  useEffect(() => {
    const fit = () => {
      const el = gridRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(420, window.innerHeight - top - 12));
      setWidth(el.clientWidth);
    };
    fit();
    window.addEventListener("resize", fit);
    const ro = new ResizeObserver(fit);
    if (gridRef.current) ro.observe(gridRef.current);
    if (gridRef.current?.parentElement) ro.observe(gridRef.current.parentElement);
    // 위에 알림 배너가 나중에 생기거나 사라져도 다시 맞춘다
    const main = gridRef.current?.closest("main");
    if (main) for (const c of main.children) if (!c.contains(gridRef.current)) ro.observe(c);
    return () => {
      window.removeEventListener("resize", fit);
      ro.disconnect();
    };
  }, [edit]);

  const placed = layout.filter((w) => w.on).sort((a, b) => a.y - b.y || a.x - b.x);
  const off = layout.filter((w) => !w.on);
  const rows = frozenRows ?? usedRows(layout);
  const rowH = height ? Math.max(40, (height - GAP * (rows - 1)) / rows) : 120;

  // 끌어 옮기는 판의 배치 ↔ 저장하는 배치
  const rglLayout: Layout = placed.map((w) => ({ i: w.id, x: w.x, y: w.y, w: w.w, h: w.h, minW: MIN_W, maxW: COLS, minH: 1, maxH: MAX_H }));
  const fromRgl = (l: Layout) =>
    layout.map((w) => {
      const g = l.find((x) => x.i === w.id);
      return g ? { ...w, x: g.x, y: g.y, w: g.w, h: g.h } : w;
    });
  const startMove = () => setFrozenRows(usedRows(layout));
  // 놓으면 빈자리를 이웃 위젯이 넓어져서 채운다. 줄인 위젯은 줄인 쪽으로 다시 커지지 않는다.
  const endMove = (l: Layout, before?: { i: string; w: number; h: number } | null, after?: { w: number; h: number } | null) => {
    setFrozenRows(null);
    const shrunk =
      before && after && (after.w < before.w || after.h < before.h)
        ? { id: before.i as WidgetId, w: after.w < before.w, h: after.h < before.h }
        : null;
    update(fromRgl(l), shrunk);
  };

  const card = (it: WidgetLayout, editing: boolean) => {
    const v = widgets[it.id];
    return (
      <section
        aria-label={WIDGET_NAMES[it.id]}
        className={`relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ${
          editing ? "cursor-grab ring-2 ring-blue-400 active:cursor-grabbing" : (v.tone ?? "ring-blue-100")
        }`}
      >
        {!v.bare && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 px-3 pb-1.5 pt-2.5">
            <h2 className={`flex items-center gap-2 truncate text-base font-extrabold ${v.aside ? "shrink-0" : "min-w-0"}`}>{v.title}</h2>
            {v.aside && !editing && <div className="no-drag ml-auto min-w-0">{v.aside}</div>}
            {v.link && !editing && (
              <Link href={v.link.href} className="shrink-0 text-xs font-bold text-blue-700 hover:underline">
                {v.link.label}
              </Link>
            )}
          </div>
        )}
        <div
          className={`@container min-h-0 flex-1 overflow-auto ${v.bare ? "" : "px-3 pb-3"} ${editing ? "pointer-events-none select-none opacity-35" : ""}`}
        >
          {v.node}
        </div>

        {editing && (
          <>
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-2">
              <span className="rounded-xl bg-white/95 px-3 py-1.5 text-center shadow ring-1 ring-blue-200">
                <b className="block text-base text-slate-800">✥ {WIDGET_NAMES[it.id]}</b>
                <span className="block text-xs font-semibold text-slate-500">끌어서 옮기기</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => patch(it.id, { on: false })}
              className="no-drag absolute right-2 top-2 inline-flex h-8 items-center rounded-lg bg-rose-50 px-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              끄기
            </button>
            <span className="pointer-events-none absolute bottom-2 left-3 rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white">
              가로 {it.w}/12 · 세로 {it.h}줄
            </span>
          </>
        )}
      </section>
    );
  };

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
                onClick={() => patch(w.id, { on: true, y: 99 })}
                className="btn-sm bg-white text-blue-800 ring-1 ring-inset ring-blue-300 hover:bg-blue-100"
              >
                + {WIDGET_NAMES[w.id]}
              </button>
            ))
          )}
          <span className="ml-auto hidden text-xs text-blue-800/80 lg:inline">
            위젯을 끌어서 옮기고, 오른쪽 아래 ◢를 끌어서 크기를 바꿔요. 다른 위젯은 알아서 자리를 바꿔요. 이 기기에만 저장돼요.
          </span>
          <button type="button" onClick={() => update(DEFAULT_LAYOUT)} className="btn-sm text-blue-800 hover:bg-blue-100">
            처음 배치로
          </button>
          <div className="flex w-full flex-wrap items-center gap-2 border-t border-blue-200/70 pt-2">
            <span className="font-bold text-blue-900">추천 배치</span>
            {PRESETS.map((p) => {
              const same = p.layout.every((d) => {
                const w = layout.find((x) => x.id === d.id);
                return w && w.on === d.on && (!d.on || (w.x === d.x && w.y === d.y && w.w === d.w && w.h === d.h));
              });
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => update(p.layout.map((w) => ({ ...w })))}
                  aria-pressed={same}
                  title={`${p.name}: ${p.desc}`}
                  className={`flex items-center gap-2 rounded-xl bg-white px-2 py-1.5 text-left ring-1 ring-inset hover:bg-blue-100 ${
                    same ? "ring-2 ring-blue-600" : "ring-blue-200"
                  }`}
                >
                  <MiniMap layout={p.layout} />
                  <span className="leading-tight">
                    <b className="block text-sm text-slate-800">{p.name}</b>
                    <span className="block text-[11px] text-slate-500">{p.desc}</span>
                  </span>
                </button>
              );
            })}
            <span className="text-xs text-blue-800/70">누르면 바로 바뀌고, 그다음 끌어서 더 고칠 수 있어요.</span>
          </div>
        </div>
      )}

      <div ref={gridRef} className="dash-grid">
        {edit && width > 0 ? (
          <ReactGridLayout
            layout={rglLayout}
            width={width}
            gridConfig={{ cols: COLS, rowHeight: rowH, margin: [GAP, GAP], containerPadding: [0, 0] }}
            dragConfig={{ enabled: true, cancel: ".no-drag", threshold: 4 }}
            resizeConfig={{
              enabled: true,
              handles: ["se"],
              handleComponent: (_axis, ref) => (
                <span
                  ref={ref as React.Ref<HTMLSpanElement>}
                  aria-label="끌어서 크기 바꾸기"
                  className="react-resizable-handle dash-resize absolute bottom-0 right-0 z-10 flex size-9 cursor-nwse-resize touch-none items-end justify-end rounded-tl-xl bg-blue-600 p-1.5 text-sm leading-none text-white"
                >
                  ◢
                </span>
              ),
            }}
            onDragStart={startMove}
            onResizeStart={startMove}
            onDragStop={(l) => endMove(l)}
            onResizeStop={(l, oldItem, newItem) => endMove(l, oldItem, newItem)}
          >
            {placed.map((it) => (
              <div key={it.id}>{card(it, true)}</div>
            ))}
          </ReactGridLayout>
        ) : (
          <div
            className="flex flex-col gap-3 md:grid md:grid-cols-12 md:gap-[var(--gap)] md:[grid-template-rows:var(--rows)] md:[height:var(--dash-h)]"
            style={
              {
                "--gap": `${GAP}px`,
                "--rows": `repeat(${rows}, minmax(0, 1fr))`,
                "--dash-h": height ? `${height}px` : "calc(100dvh - 9rem)",
              } as React.CSSProperties
            }
          >
            {placed.map((it) => (
              <div
                key={it.id}
                className="min-h-0 md:[grid-column:var(--c)] md:[grid-row:var(--r)]"
                style={{ "--c": `${it.x + 1} / span ${it.w}`, "--r": `${it.y + 1} / span ${it.h}` } as React.CSSProperties}
              >
                {card(it, false)}
              </div>
            ))}
            {placed.length === 0 && (
              <p className="col-span-12 row-span-full grid place-items-center rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
                켜 둔 위젯이 없어요. 「화면 꾸미기」 → 「꺼 둔 위젯」에서 다시 켜 주세요.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** 추천 배치 버튼 안의 작은 미리보기 (위젯 자리를 색 상자로) */
const MINI_COLOR: Record<WidgetId, string> = {
  bell: "bg-blue-600",
  rooms: "bg-emerald-500",
  lessons: "bg-sky-300",
  shared: "bg-amber-400",
  memos: "bg-yellow-200",
};
function MiniMap({ layout }: { layout: WidgetLayout[] }) {
  const on = layout.filter((w) => w.on);
  const rows = usedRows(on);
  return (
    <span
      aria-hidden
      className="grid h-9 w-14 shrink-0 gap-[2px] rounded-md bg-slate-100 p-[2px]"
      style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {on.map((w) => (
        <span
          key={w.id}
          className={`rounded-[2px] ${MINI_COLOR[w.id]}`}
          style={{ gridColumn: `${w.x + 1} / span ${w.w}`, gridRow: `${w.y + 1} / span ${w.h}` }}
        />
      ))}
    </span>
  );
}
