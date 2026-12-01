/**
 * 홈 위젯 대시보드 배치 (기기마다 따로 저장: 쿠키 sr-dash2)
 * - 화면을 가로 12칸으로 나누고, 위젯마다 자리(x, y)와 가로 칸 수(w)·세로 줄 수(h)를 정한다.
 * - 「화면 꾸미기」에서 위젯을 끌어 옮기거나 크기를 바꾸면 나머지 위젯이 위로 당겨지며 바로 다시 자리 잡는다.
 * - 쓰인 줄 수만큼 화면 높이를 똑같이 나눠서 한 화면에 다 들어가게 한다.
 */
export const WIDGET_IDS = ["bell", "rooms", "lessons", "shared", "memos"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export const WIDGET_NAMES: Record<WidgetId, string> = {
  bell: "지금 교시",
  rooms: "특별실 현황",
  lessons: "지금 전담 수업",
  shared: "같이 쓰는 공간",
  memos: "메모 패드",
};

export interface WidgetLayout {
  id: WidgetId;
  x: number; // 왼쪽에서 몇 번째 칸 (0~11)
  y: number; // 위에서 몇 번째 줄 (0~)
  w: number; // 가로 칸 (3~12)
  h: number; // 세로 줄 (1~6)
  on: boolean;
}

export const COLS = 12;
export const MIN_W = 3;
export const MAX_H = 6;
/** 예약 목록을 특별실 현황에 합치면서 배치 저장 이름을 바꿨다 (예전 배치는 한 번 처음 배치로 돌아간다) */
export const COOKIE = "sr-dash2";

/** 처음 배치: 왼쪽에 교시·수업·메모, 오른쪽 위에 특별실 현황(날짜별), 공용 공간은 맨 아래 */
export const DEFAULT_LAYOUT: WidgetLayout[] = [
  { id: "bell", x: 0, y: 0, w: 4, h: 1, on: true },
  { id: "rooms", x: 4, y: 0, w: 8, h: 3, on: true },
  { id: "lessons", x: 0, y: 1, w: 4, h: 2, on: true },
  { id: "memos", x: 0, y: 3, w: 4, h: 2, on: true },
  { id: "shared", x: 4, y: 3, w: 8, h: 2, on: true },
];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** 저장된 값을 믿을 수 있게 고친다. 새로 생긴 위젯은 맨 아래에 기본 크기로 붙인다. */
export function parseLayout(raw: string | undefined | null): WidgetLayout[] {
  if (!raw) return DEFAULT_LAYOUT;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return DEFAULT_LAYOUT;
    const out: WidgetLayout[] = [];
    for (const x of v) {
      if (!x || typeof x !== "object") continue;
      const o = x as Record<string, unknown>;
      const id = o.id as WidgetId;
      if (!WIDGET_IDS.includes(id) || out.some((w) => w.id === id)) continue;
      const w = clamp(Number(o.w) || 4, MIN_W, COLS);
      out.push({
        id,
        w,
        h: clamp(Number(o.h) || 1, 1, MAX_H),
        x: clamp(Number(o.x) || 0, 0, COLS - w),
        y: clamp(Number(o.y) || 0, 0, 60),
        on: o.on !== false,
      });
    }
    for (const d of DEFAULT_LAYOUT) if (!out.some((w) => w.id === d.id)) out.push({ ...d, y: 99 });
    return compact(out);
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const hit = (a: WidgetLayout, b: WidgetLayout) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 켜진 위젯끼리 겹치지 않게 하고, 위에 빈 줄이 있으면 끌어 올린다 (꾸미기 화면과 같은 규칙) */
export function compact(layout: WidgetLayout[]): WidgetLayout[] {
  const on = layout.filter((w) => w.on).sort((a, b) => a.y - b.y || a.x - b.x);
  const done: WidgetLayout[] = [];
  for (const it of on) {
    const cur = { ...it, x: Math.min(it.x, COLS - it.w) };
    // 위가 비어 있는 만큼 올리고, 겹치면 아래로 민다
    while (cur.y > 0 && !done.some((d) => hit(d, { ...cur, y: cur.y - 1 }))) cur.y--;
    while (done.some((d) => hit(d, cur))) cur.y++;
    done.push(cur);
  }
  return layout.map((w) => done.find((d) => d.id === w.id) ?? w);
}

/** 쓰인 줄 수 (화면 높이를 이만큼 나눈다) */
export function usedRows(layout: WidgetLayout[]): number {
  return Math.max(1, ...layout.filter((w) => w.on).map((w) => w.y + w.h));
}
