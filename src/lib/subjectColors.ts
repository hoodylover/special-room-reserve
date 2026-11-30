/* 지금 전담 수업 화면과 홈 위젯이 같이 쓰는 과목·학년 색
 * - 과목(전담)만 서로 다른 색으로 구분한다.
 * - 반은 한 가지 색(남회색)의 명암으로: 1학년이 가장 옅고 학년이 올라갈수록 진해진다.
 * - 과목이 비어 있는 '전담', '담임 수업'은 과목이 아니라서 회색.
 */
/* 과목마다 같은 색 (tailwind가 찾을 수 있게 전체 클래스 이름으로). 맨 끝(10번)은 과목 없음 회색 */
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
  "bg-slate-100 text-slate-700 ring-slate-300",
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
  "bg-slate-300",
];
const PALETTE = 10; // 과목 색 개수 (회색 제외)
const NEUTRAL = 10;
/** 과목이 아닌 표시 (과목 칸이 비어 있을 때) */
const NOT_SUBJECT = ["전담", "담임 수업", "담임", "수업"];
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
  ["정보", 1],
  ["컴퓨터", 1],
  ["코딩", 1],
];
export function colorIndex(text: string): number {
  if (!text.trim() || NOT_SUBJECT.includes(text.trim())) return NEUTRAL;
  const known = KNOWN_SUBJECT.find(([k]) => text.includes(k));
  if (known) return known[1];
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % PALETTE;
}

/** 반 배지 색: 한 가지 색의 명암 (1학년 옅게 → 6학년 진하게, 중학교 반은 가장 진하게) */
const GRADE_SHADE = [
  "bg-slate-600 text-white", // 학년을 모를 때
  "bg-slate-200 text-slate-800 ring-1 ring-inset ring-slate-300",
  "bg-slate-300 text-slate-900",
  "bg-slate-400 text-slate-950",
  "bg-slate-500 text-white",
  "bg-slate-600 text-white",
  "bg-slate-700 text-white",
];
export function gradeBadge(className: string): string {
  if (/^중|^m/i.test(className)) return "bg-slate-900 text-white";
  const g = Number(className.match(/^(\d+)/)?.[1] ?? 0);
  return GRADE_SHADE[g] ?? GRADE_SHADE[0];
}
