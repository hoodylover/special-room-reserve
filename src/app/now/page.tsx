import Link from "next/link";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SetupNotice } from "@/components/SetupNotice";
import { load } from "@/lib/store/load";
import { nowTimeInSeoul, overlaps, todayInSeoul, weekdayOf } from "@/lib/time";
import type { Period, Schedule } from "@/lib/types";

export const dynamic = "force-dynamic";

const DAY_LABEL = ["", "월", "화", "수", "목", "금", "토", "일"];

/** 지금 시각이 어느 교시인지. 쉬는 시간이면 다음 교시, 끝났으면 null */
function pickPeriod(periods: Period[], now: string): { period: Period | null; state: "in" | "break" | "before" | "after" } {
  if (periods.length === 0) return { period: null, state: "after" };
  const inside = periods.find((p) => p.startTime <= now && now < p.endTime);
  if (inside) return { period: inside, state: "in" };
  const next = periods.find((p) => now < p.startTime);
  if (!next) return { period: null, state: "after" };
  return { period: next, state: next.no === periods[0].no ? "before" : "break" };
}

export default async function NowPage({ searchParams }: { searchParams: Promise<{ day?: string; period?: string }> }) {
  const sp = await searchParams;
  const today = todayInSeoul();
  const now = nowTimeInSeoul();
  const todayWd = weekdayOf(today);

  const loaded = await load((store) =>
    Promise.all([store.listRooms(), store.listClasses(), store.listTeachers(), store.listPeriods(), store.listSchedules()]),
  );
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, classes, teachers, periods, schedules] = loaded.data;

  const auto = pickPeriod(periods, now);
  const chosenDay = Number(sp.day) || (todayWd <= 5 ? todayWd : 1);
  const chosenNo = Number(sp.period) || 0;
  const isLive = !sp.day && !sp.period && todayWd <= 5 && auto.period !== null;
  const period = periods.find((p) => p.no === chosenNo) ?? (todayWd <= 5 ? auto.period : null) ?? periods[0] ?? null;

  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? "";
  const active = period
    ? schedules.filter((s) => s.weekday === chosenDay && overlaps(s.startTime, s.endTime, period.startTime, period.endTime))
    : [];
  const lessons = active
    .filter((s) => s.classId)
    .sort((a, b) => name(classes, a.classId).localeCompare(name(classes, b.classId), "ko", { numeric: true }));
  const notices = active.filter((s) => !s.classId);
  const inRooms = lessons.filter((s) => s.roomId);
  const inClass = lessons.filter((s) => !s.roomId);

  let heading = "";
  if (isLive && period) {
    heading =
      auto.state === "in"
        ? `지금 ${period.label} (${period.startTime}–${period.endTime})`
        : auto.state === "break"
          ? `쉬는 시간 · 곧 ${period.label} (${period.startTime})`
          : `수업 전 · 곧 ${period.label} (${period.startTime})`;
  } else if (period) {
    heading = `${DAY_LABEL[chosenDay]}요일 ${period.label} (${period.startTime}–${period.endTime})`;
  }
  const afterSchool = !sp.day && !sp.period && (todayWd > 5 || auto.state === "after");

  const Card = ({ s }: { s: Schedule }) => {
    const teacher = name(teachers, s.teacherId);
    return (
      <li className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <p className="text-lg font-extrabold">{name(classes, s.classId)}</p>
        <p className="text-sm font-semibold text-slate-700">{[s.note, teacher ? `${teacher} 선생님` : "담임"].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-slate-500">{s.roomId ? name(rooms, s.roomId) : s.place || "교실"}</p>
      </li>
    );
  };

  return (
    <main className="space-y-4">
      <LiveRefresh date={today} seconds={60} />
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">지금 전담 수업</h1>
        <p className="mt-1 text-sm text-slate-500">기초 시간표 기준이라 실제와 조금 다를 수 있어요. 목록에 없는 반은 담임 수업이에요.</p>
      </header>

      {afterSchool && (
        <p className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-medium text-white">
          {todayWd > 5 ? "오늘은 수업이 없는 날이에요." : "오늘 수업이 끝났어요."} 아래에서 요일과 교시를 골라 볼 수 있어요.
        </p>
      )}

      {/* 요일·교시 고르기 */}
      <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4, 5].map((d) => (
            <Link
              key={d}
              href={`/now?day=${d}${period ? `&period=${period.no}` : ""}`}
              className={`btn-sm ${d === chosenDay ? "bg-sky-700 text-white" : "ring-1 ring-slate-200"}`}
            >
              {DAY_LABEL[d]}
              {d === todayWd ? " (오늘)" : ""}
            </Link>
          ))}
          {!isLive && todayWd <= 5 && (
            <Link href="/now" className="btn-sm ml-auto bg-emerald-600 text-white">
              지금으로
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {periods.map((p) => (
            <Link
              key={p.no}
              href={`/now?day=${chosenDay}&period=${p.no}`}
              className={`btn-sm ${p.no === period?.no ? "bg-violet-700 text-white" : "ring-1 ring-slate-200"}`}
            >
              {p.label}
            </Link>
          ))}
        </div>
      </div>

      {heading && <h2 className="text-xl font-bold">{heading}</h2>}

      {schedules.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
          아직 기초 시간표가 없어요. 관리 → 시간표 파일로 세팅에서 올려 주세요.
        </p>
      ) : lessons.length === 0 && notices.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">이 시간에는 전담 수업이 없어요.</p>
      ) : (
        <>
          {inRooms.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-slate-600">특별실에서 ({inRooms.length})</h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {inRooms.map((s) => (
                  <Card key={s.id} s={s} />
                ))}
              </ul>
            </section>
          )}
          {inClass.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-slate-600">교실에서 ({inClass.length})</h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {inClass.map((s) => (
                  <Card key={s.id} s={s} />
                ))}
              </ul>
            </section>
          )}
          {notices.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-bold text-slate-600">우선 배정</h3>
              <ul className="space-y-1 rounded-2xl bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
                {notices.map((s) => (
                  <li key={s.id}>
                    <b>{s.roomId ? name(rooms, s.roomId) : s.place}</b> · {s.target}
                    {s.note && s.note !== "우선 배정" ? ` (${s.note})` : ""}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
