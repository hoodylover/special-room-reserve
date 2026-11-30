import Link from "next/link";
import { roomNow } from "@/lib/status";
import { toMinutes } from "@/lib/time";
import type { Period, Reservation, Room, Schedule } from "@/lib/types";

/**
 * 같이 쓰는 공간 (시청각실, 민원 면담실 등): 오늘 사용 시간을 시간 막대로 보여 준다.
 * 막대 위에는 초등 교시(초중등 모드면 중등 교시도)를 옅게 깔아서 몇 교시쯤인지 바로 알 수 있게 한다.
 */
export function SharedRooms({
  rooms,
  byRoom,
  notices,
  periods,
  middle,
  date,
  isToday,
  now,
  bare = false,
}: {
  bare?: boolean; // 홈 위젯 안: 카드 테두리와 제목 없이
  rooms: Room[];
  byRoom: Map<number, Reservation[]>;
  notices: Schedule[]; // 그 요일 우선 배정 안내 (예: 시청각실 → 중학교와 협의)
  periods: Period[];
  middle: Period[]; // 초중등 모드일 때만
  date: string;
  isToday: boolean;
  now: string;
}) {
  if (rooms.length === 0) return null;
  const all = [...periods, ...middle];
  const used = rooms.flatMap((r) => byRoom.get(r.id) ?? []);
  const startMin = Math.min(8 * 60 + 30, ...all.map((p) => toMinutes(p.startTime)), ...used.map((r) => toMinutes(r.startTime)));
  const endMin = Math.max(16 * 60 + 30, ...all.map((p) => toMinutes(p.endTime)), ...used.map((r) => toMinutes(r.endTime)));
  const span = endMin - startMin;
  const pos = (t: string) => `${((toMinutes(t) - startMin) / span) * 100}%`;
  const width = (a: string, b: string) => `${((toMinutes(b) - toMinutes(a)) / span) * 100}%`;
  const hours: number[] = [];
  for (let h = Math.ceil(startMin / 60); h * 60 <= endMin; h++) hours.push(h);
  const nowIn = isToday && toMinutes(now) >= startMin && toMinutes(now) <= endMin;

  return (
    <section aria-label="같이 쓰는 공간" className={bare ? "space-y-2" : "space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-amber-200"}>
      {!bare && (
        <h2 className="flex items-center gap-2 text-base font-extrabold">
          <span className="rounded-md bg-amber-500 px-1.5 py-0.5 text-xs text-white">공용</span>
          같이 쓰는 공간 {isToday ? "오늘" : ""} 사용 시간
        </h2>
      )}
      <ul className="space-y-3">
        {rooms.map((room) => {
          const list = (byRoom.get(room.id) ?? [])
            .filter((r) => r.status !== "unused")
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          const s = isToday ? roomNow(list, now) : null;
          const roomNotices = notices.filter((n) => n.roomId === room.id);
          return (
            <li key={room.id} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/rooms/${room.id}`} className="font-bold hover:underline">
                  {room.name}
                </Link>
                <span className="flex items-center gap-1.5">
                  {s &&
                    (s.kind === "busy" ? (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
                        사용 중 · {s.current.endTime}까지
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
                        비어 있음{s.next ? ` · ${s.next.startTime}부터 사용` : ""}
                      </span>
                    ))}
                  <Link
                    href={`/reservations/new?date=${date}&room=${room.id}`}
                    className="btn-sm px-2 py-0.5 text-xs text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-50"
                  >
                    + 예약
                  </Link>
                </span>
              </div>

              {/* 시간 막대 */}
              <div
                className={`relative overflow-hidden rounded-lg bg-slate-50 ring-1 ring-inset ring-slate-200 ${middle.length ? "h-16" : "h-12"}`}
              >
                {periods.map((p) => (
                  <span
                    key={`e${p.no}`}
                    className="absolute top-0 h-4 border-x-2 border-slate-50 bg-blue-200 text-center text-[10px] font-bold leading-4 text-blue-800"
                    style={{ left: pos(p.startTime), width: width(p.startTime, p.endTime) }}
                    title={`${middle.length ? "초등 " : ""}${p.label} ${p.startTime}–${p.endTime}`}
                  >
                    {p.no}
                  </span>
                ))}
                {middle.map((p) => (
                  <span
                    key={`m${p.no}`}
                    className="absolute top-4 h-4 border-x-2 border-slate-50 bg-indigo-200 text-center text-[10px] font-bold leading-4 text-indigo-800"
                    style={{ left: pos(p.startTime), width: width(p.startTime, p.endTime) }}
                    title={`중등 ${p.label} ${p.startTime}–${p.endTime}`}
                  >
                    중{p.no}
                  </span>
                ))}
                {list.map((r) => (
                  <span
                    key={r.id}
                    className={`absolute bottom-1 flex items-center overflow-hidden rounded-md px-1 text-[11px] font-bold text-white shadow-sm ${
                      middle.length ? "top-9" : "top-5"
                    } ${
                      r.status === "done" ? "bg-slate-400" : r.source === "timetable" && r.roleLabel.startsWith("방과후") ? "bg-orange-500" : "bg-rose-500"
                    }`}
                    style={{ left: pos(r.startTime), width: width(r.startTime, r.endTime) }}
                    title={`${r.startTime}–${r.endTime} ${r.roleLabel} ${r.purpose}`}
                  >
                    <span className="truncate">{r.roleLabel}</span>
                  </span>
                ))}
                {nowIn && (
                  <span className="absolute inset-y-0 w-0.5 bg-slate-900" style={{ left: pos(now) }} aria-label={`지금 ${now}`} />
                )}
              </div>
              <div className="relative h-3 text-[10px] tabular-nums text-slate-400" aria-hidden>
                {hours.map((h) => (
                  <span key={h} className="absolute -translate-x-1/2" style={{ left: pos(`${String(h).padStart(2, "0")}:00`) }}>
                    {h}시
                  </span>
                ))}
              </div>

              {/* 글로 된 목록 */}
              <p className="flex flex-wrap gap-1.5 text-xs">
                {list.length === 0 ? (
                  <span className="text-slate-400">예약 없음</span>
                ) : (
                  list.map((r) => (
                    <span key={r.id} className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold tabular-nums text-slate-700">
                      {r.startTime}–{r.endTime} <span className="font-medium text-slate-500">{r.roleLabel}</span>
                    </span>
                  ))
                )}
                {roomNotices.map((n) => (
                  <span key={`n${n.id}`} className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">
                    {n.startTime}–{n.endTime} {n.target}
                    {n.note && n.note !== "우선 배정" ? ` (${n.note})` : ""}
                  </span>
                ))}
              </p>
            </li>
          );
        })}
      </ul>
      {middle.length > 0 && (
        <p className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-blue-200" /> 초등 교시
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-indigo-200" /> 중등 교시
          </span>
        </p>
      )}
    </section>
  );
}
