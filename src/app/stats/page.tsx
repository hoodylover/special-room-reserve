import Link from "next/link";
import { SetupNotice } from "@/components/SetupNotice";
import { getSchoolSettings } from "@/lib/school";
import { load } from "@/lib/store/load";
import { RANGE_LABEL, computeStats, hours, rangeFor, type Bucket, type RangeKey } from "@/lib/stats";
import { isValidDate, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

const RANGES = Object.keys(RANGE_LABEL) as RangeKey[];

function md(d: string) {
  return `${d.slice(0, 4)}.${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const today = todayInSeoul();
  const custom = isValidDate(sp.from) && isValidDate(sp.to) && sp.from <= sp.to;
  const rangeKey: RangeKey | null = custom ? null : RANGES.includes(sp.range as RangeKey) ? (sp.range as RangeKey) : "month";
  const { from, to } = custom ? { from: sp.from!, to: sp.to! } : rangeFor(rangeKey!, today);
  // 앞으로의 예약은 아직 쓰지 않았으니 오늘까지만 센다
  const until = to > today ? today : to;

  const loaded = await load((store) =>
    Promise.all([store.listReservationsBetween(from, until < from ? from : until), store.listRooms(), store.listClasses(), getSchoolSettings()]),
  );
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [list, rooms, classes, school] = loaded.data;
  const s = computeStats(list, rooms, classes, from, until, school.mode === "mid");
  const top = s.byRoom.find((b) => b.used > 0);
  const unusedRate = s.total.used + s.total.unused > 0 ? Math.round((s.total.unused / (s.total.used + s.total.unused)) * 100) : 0;
  const csv = `/api/stats?from=${from}&to=${until}`;

  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h1 className="text-2xl font-extrabold tracking-tight">사용 통계</h1>
          <p className="text-sm text-slate-500">
            {md(from)} ~ {md(until)} · 평일 {s.days}일 · 예산·시설 요청 근거로 쓸 수 있어요.
          </p>
        </div>
        <a href={csv} className="btn-secondary" download>
          엑셀용 CSV 받기
        </a>
      </div>

      <form className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-200">
        {RANGES.map((k) => (
          <Link
            key={k}
            href={`/stats?range=${k}`}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              rangeKey === k ? "bg-blue-700 text-white" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {RANGE_LABEL[k]}
          </Link>
        ))}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-sm">
          <input type="date" name="from" defaultValue={from} aria-label="시작 날짜" className="field h-9 w-40 py-0" />
          ~
          <input type="date" name="to" defaultValue={to} aria-label="끝 날짜" className="field h-9 w-40 py-0" />
          <button type="submit" className="btn-sm btn-outline">
            보기
          </button>
        </span>
      </form>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="사용 횟수" value={`${s.total.used}회`} sub={`하루 평균 ${s.days ? Math.round((s.total.used / s.days) * 10) / 10 : 0}회`} />
        <Tile label="사용 시간" value={hours(s.total.minutes)} sub={`시간표 ${s.bySource.timetable} · 직접 ${s.bySource.manual} · 바로 ${s.bySource.walkin}`} />
        <Tile label="가장 많이 쓴 곳" value={top?.label ?? "-"} sub={top ? `${top.used}회 · ${hours(top.minutes)}` : "기록 없음"} />
        <Tile
          label="미사용 비율"
          value={`${unusedRate}%`}
          sub={`미사용 ${s.total.unused}회${s.total.noShow ? ` (노쇼·무응답 ${s.total.noShow})` : ""}`}
        />
      </section>

      {s.total.used + s.total.unused === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-200">이 기간에는 사용 기록이 없어요.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Chart title="특별실별 사용" rows={s.byRoom} showUnused />
          <Chart title="학년별 사용" rows={s.byGrade} hint="반 이름(예: 4-1, 중2)으로 학년을 나눠요. 반이 없는 교사 예약은 '교사·기타'." />
          <Chart title="요일별 사용" rows={s.byWeekday} />
          <section className="space-y-2 rounded-2xl bg-white p-4 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-lg font-bold text-slate-900">이렇게 세요</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>미사용(취소·노쇼)이 아닌 예약을 &lsquo;사용&rsquo;으로 세요. 일찍 끝낸 예약은 실제로 쓴 시간만 더해요.</li>
              <li>기초 시간표 수업은 누군가 앱에서 그날을 열었을 때 기록돼요. 매일 홈을 열어 두면 빠짐없이 쌓여요.</li>
              <li>오늘 뒤의 예약은 아직 쓰지 않았으니 세지 않아요.</li>
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className="truncate text-2xl font-black tracking-tight text-slate-900">{value}</p>
      <p className="truncate text-xs text-slate-500">{sub}</p>
    </div>
  );
}

/** 가로 막대: 한 가지 값(사용 횟수)만 파란색으로. 숫자는 막대 옆 글자로 */
function Chart({ title, rows, hint, showUnused }: { title: string; rows: Bucket[]; hint?: string; showUnused?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.used));
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      <table className="w-full border-separate border-spacing-y-1.5 text-sm">
        <thead className="sr-only">
          <tr>
            <th>구분</th>
            <th>사용 횟수</th>
            <th>사용 시간</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} title={`${r.label}: ${r.used}회 · ${hours(r.minutes)}${r.unused ? ` · 미사용 ${r.unused}회` : ""}`}>
              <th scope="row" className="w-24 truncate pr-2 text-left font-semibold text-slate-700">
                {r.label}
              </th>
              <td className="w-full">
                <span className="flex items-center gap-2">
                  <span className="h-5 flex-1">
                    <span
                      className="block h-full rounded-r bg-blue-600"
                      style={{ width: `${(r.used / max) * 100}%`, minWidth: r.used ? 4 : 0 }}
                    />
                  </span>
                </span>
              </td>
              <td className="whitespace-nowrap pl-2 text-right tabular-nums">
                <b className="text-slate-900">{r.used}회</b>
                <span className="ml-1 text-xs text-slate-500">{hours(r.minutes)}</span>
                {showUnused && r.unused > 0 && <span className="ml-1 text-xs text-amber-700">미사용 {r.unused}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
