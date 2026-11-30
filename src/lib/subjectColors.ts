/* 지금 전담 수업 화면과 홈 위젯이 같이 쓰는 과목·학년 색 */
/* 과목마다 같은 색 (tailwind가 찾을 수 있게 전체 클래스 이름으로) */
export const SUBJECT_COLORS = [
  "bg-sky-100 text-sky-900 ring-sky-300",
  "bg-violet-100 text-violet-900 ring-violet-300",
  "bg-emerald-100 text-emerald-900 ring-emerald-300",
  "bg-amber-100 text-amber-900 ring-amber-300",
  "bg-rose-100 text-rose-900 ring-rose-300",
  "bg-teal-100 text-teal-900 ring-teal-300",
  "bg-fuchsia-100 text-fuchsia-900 ring-fuchsia-300",
  "bg-lime-100 text-lime-900 ring-lime-300",
  "bg-indigo-100 text-indigo-900 ring-indigo-300",
  "bg-cyan-100 text-cyan-900 ring-cyan-300",
];
export const SUBJECT_BAR = [
  "bg-sky-500",
  "bg-violet-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-teal-500",
  "bg-fuchsia-500",
  "bg-lime-500",
  "bg-indigo-500",
  "bg-cyan-500",
];
const KNOWN_SUBJECT: [string, number][] = [
  ["체육", 0],
  ["과학", 2],
  ["미술", 3],
  ["실과", 3],
  ["영어", 4],
  ["놀이", 5],
  ["음악", 6],
  ["도서", 7],
  ["수학", 8],
  ["정보", 9],
  ["컴퓨터", 9],
  ["코딩", 9],
];
export function colorIndex(text: string): number {
  const known = KNOWN_SUBJECT.find(([k]) => text.includes(k));
  if (known) return known[1];
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % SUBJECT_COLORS.length;
}

/** 학년별 반 배지 색 (중학교 반은 남색) */
export function gradeBadge(className: string): string {
  if (/^중|^m/i.test(className)) return "bg-indigo-700 text-white";
  const g = Number(className.match(/^(\d+)/)?.[1] ?? 0);
  return (
    ["bg-slate-700", "bg-rose-600", "bg-orange-500", "bg-amber-500", "bg-emerald-600", "bg-sky-600", "bg-violet-600"][g] ??
    "bg-slate-700"
  ) + " text-white";
}
