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
  h: number; // 세로 줄 (1~12)
  on: boolean;
}

export const COLS = 12;
export const MIN_W = 3;
export const MAX_H = 12;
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

/** 화면 꾸미기의 「추천 배치」 (누르면 한 번에 바뀌고, 그 뒤로도 끌어서 고칠 수 있다) */
export interface Preset {
  id: string;
  name: string;
  desc: string;
  layout: WidgetLayout[];
}

const L = (id: WidgetId, x: number, y: number, w: number, h: number, on = true): WidgetLayout => ({ id, x, y, w, h, on });

export const PRESETS: Preset[] = [
  { id: "basic", name: "기본", desc: "다 골고루", layout: DEFAULT_LAYOUT },
  {
    id: "rooms",
    name: "특별실 중심",
    desc: "특별실 현황을 크게",
    layout: [L("rooms", 0, 0, 9, 4), L("bell", 9, 0, 3, 1), L("lessons", 9, 1, 3, 3), L("shared", 0, 4, 12, 2), L("memos", 0, 6, 4, 2, false)],
  },
  {
    id: "office",
    name: "교무실 PC",
    desc: "메모까지 한눈에",
    layout: [L("bell", 0, 0, 3, 1), L("lessons", 0, 1, 3, 3), L("rooms", 3, 0, 6, 4), L("memos", 9, 0, 3, 4), L("shared", 0, 4, 12, 2)],
  },
  {
    id: "teacher",
    name: "전담 교사용",
    desc: "지금 수업을 크게",
    layout: [L("bell", 0, 0, 5, 1), L("lessons", 0, 1, 5, 4), L("rooms", 5, 0, 7, 3), L("shared", 5, 3, 7, 2), L("memos", 0, 5, 4, 2, false)],
  },
  {
    id: "kiosk",
    name: "큰 화면·복도",
    desc: "교시와 특별실만",
    layout: [L("bell", 0, 0, 12, 1), L("rooms", 0, 1, 12, 5), L("lessons", 0, 6, 4, 2, false), L("memos", 0, 6, 4, 2, false), L("shared", 0, 6, 4, 2, false)],
  },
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
    return fill(compact(out));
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

/** 어떤 위젯을 방금 줄였는지 (줄인 쪽으로 다시 커지지 않게) */
export interface Shrunk {
  id: WidgetId;
  w: boolean; // 가로를 줄였다
  h: boolean; // 세로를 줄였다
}

/**
 * 빈자리 채우기: 위젯을 줄이거나 옮겨서 생긴 빈 칸을 옆·위아래 위젯이 넓어져서 채운다.
 * - 가로 빈칸은 오른쪽 위젯이 왼쪽으로 넓어져서 먼저 채우고, 안 되면 왼쪽 위젯이 오른쪽으로 넓어진다.
 * - 세로 빈칸(아래가 빈 곳)은 그 위 위젯이 아래로 길어져서 채운다.
 * - 방금 줄인 위젯은 줄인 쪽으로 다시 커지지 않는다. 오른쪽(아래)이 끝까지 비면 끝으로 붙어서 이웃이 그 자리를 갖는다.
 *   (한 칸만 줄여서 아직 이웃이 못 채우는 빈칸은 남는다. 같은 줄 위젯을 다 줄이면 그때 옆 위젯이 넓어진다)
 */
export function fill(layout: WidgetLayout[], shrunk?: Shrunk | null): WidgetLayout[] {
  const items = layout.filter((w) => w.on).map((w) => ({ ...w }));
  if (items.length === 0) return layout;
  const rows = usedRows(items);
  const taken = (x: number, y: number, self: WidgetLayout) =>
    items.some((o) => o !== self && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h);
  const colFree = (it: WidgetLayout, x: number) => {
    for (let y = it.y; y < it.y + it.h; y++) if (taken(x, y, it)) return false;
    return true;
  };
  const rowFree = (it: WidgetLayout, y: number) => {
    for (let x = it.x; x < it.x + it.w; x++) if (taken(x, y, it)) return false;
    return true;
  };

  // 줄인 위젯의 오른쪽(아래)이 끝까지 비어 있으면 끝으로 붙여서, 비운 자리가 이웃 쪽에 생기게 한다
  const k = shrunk ? items.find((w) => w.id === shrunk.id) : undefined;
  if (k && shrunk?.w) {
    let clear = true;
    for (let x = k.x + k.w; x < COLS && clear; x++) clear = colFree(k, x);
    if (clear) k.x = COLS - k.w;
  }
  if (k && shrunk?.h) {
    let clear = true;
    for (let y = k.y + k.h; y < rows && clear; y++) clear = rowFree(k, y);
    if (clear) k.y = rows - k.h;
  }

  const grow = (skip: (it: WidgetLayout, dir: "w" | "h") => boolean) => {
    for (let changed = true; changed; ) {
      changed = false;
      // 왼쪽으로 (오른쪽 이웃이 빈칸을 먼저 갖는다)
      for (const it of items) {
        if (skip(it, "w")) continue;
        while (it.x > 0 && colFree(it, it.x - 1)) {
          it.x--;
          it.w++;
          changed = true;
        }
      }
      for (const it of items) {
        if (skip(it, "w")) continue;
        while (it.x + it.w < COLS && colFree(it, it.x + it.w)) {
          it.w++;
          changed = true;
        }
      }
      for (const it of items) {
        if (skip(it, "h")) continue;
        while (it.y > 0 && rowFree(it, it.y - 1)) {
          it.y--;
          it.h++;
          changed = true;
        }
        while (it.y + it.h < rows && rowFree(it, it.y + it.h)) {
          it.h++;
          changed = true;
        }
      }
    }
  };
  grow((it, dir) => Boolean(k && it === k && shrunk?.[dir]));

  return layout.map((w) => items.find((d) => d.id === w.id) ?? w);
}
