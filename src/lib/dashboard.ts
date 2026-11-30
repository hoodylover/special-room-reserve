/**
 * 홈 위젯 대시보드 배치 (기기마다 따로 저장: 쿠키 sr-dash)
 * - 화면을 가로 12칸으로 나누고, 위젯마다 가로 칸 수(w)와 세로 줄 수(h)를 정한다.
 * - 순서대로 빈자리에 채워 넣고, 쓰인 줄 수만큼 화면 높이를 똑같이 나눠서 한 화면에 다 들어가게 한다.
 */
export const WIDGET_IDS = ["bell", "rooms", "lessons", "shared", "memos", "list"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export const WIDGET_NAMES: Record<WidgetId, string> = {
  bell: "지금 교시",
  rooms: "특별실 현황",
  lessons: "지금 전담 수업",
  shared: "같이 쓰는 공간",
  memos: "메모 패드",
  list: "예약 목록",
};

export interface WidgetLayout {
  id: WidgetId;
  w: number; // 가로 칸 (3~12)
  h: number; // 세로 줄 (1~6)
  on: boolean;
}

export const COLS = 12;
export const MIN_W = 3;
export const MAX_H = 6;
export const COOKIE = "sr-dash";

export const DEFAULT_LAYOUT: WidgetLayout[] = [
  { id: "bell", w: 4, h: 1, on: true },
  { id: "rooms", w: 8, h: 2, on: true },
  { id: "lessons", w: 4, h: 3, on: true },
  { id: "shared", w: 8, h: 2, on: true },
  { id: "memos", w: 6, h: 2, on: true },
  { id: "list", w: 6, h: 2, on: true },
];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** 저장된 값을 믿을 수 있게 고친다. 새로 생긴 위젯은 뒤에 기본값으로 붙인다. */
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
      out.push({ id, w: clamp(Number(o.w) || 4, MIN_W, COLS), h: clamp(Number(o.h) || 1, 1, MAX_H), on: o.on !== false });
    }
    for (const d of DEFAULT_LAYOUT) if (!out.some((w) => w.id === d.id)) out.push({ ...d });
    return out;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export interface Placed extends WidgetLayout {
  x: number;
  y: number;
}

/** 켜진 위젯을 순서대로 맨 위·왼쪽 빈자리부터 채운다. rows = 쓰인 줄 수 */
export function pack(layout: WidgetLayout[]): { placed: Placed[]; rows: number } {
  const used: boolean[][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (used[r]?.[c]) return false;
    return true;
  };
  const placed: Placed[] = [];
  let rows = 0;
  for (const it of layout) {
    if (!it.on) continue;
    const w = Math.min(it.w, COLS);
    let done = false;
    for (let y = 0; !done; y++) {
      for (let x = 0; x + w <= COLS; x++) {
        if (!free(x, y, w, it.h)) continue;
        for (let r = y; r < y + it.h; r++) {
          used[r] ??= [];
          for (let c = x; c < x + w; c++) used[r][c] = true;
        }
        placed.push({ ...it, w, x, y });
        rows = Math.max(rows, y + it.h);
        done = true;
        break;
      }
    }
  }
  return { placed, rows: Math.max(rows, 1) };
}
