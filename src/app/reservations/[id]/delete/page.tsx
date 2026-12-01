import { SubmitButton } from "@/components/SubmitButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteReservation } from "@/app/actions";
import { StatusBadge } from "@/components/StatusBadge";
import { SetupNotice } from "@/components/SetupNotice";
import { load } from "@/lib/store/load";
import { canManage, currentActor } from "@/lib/auth";
import { Notice } from "@/components/Notice";
import { sameSeries } from "@/lib/series";
import { formatDateKo } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function DeleteReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await load((store) => Promise.all([store.listRooms(), store.getReservation(Number(id)), currentActor()]));
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, r, actor] = loaded.data;
  if (!r) notFound();
  if (!canManage(r, actor)) {
    return (
      <main className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">예약 삭제</h1>
        <Notice text="예약한 선생님만 지울 수 있어요. 오른쪽 위에서 교사 코드로 들어와 주세요." />
      </main>
    );
  }
  const room = rooms.find((x) => x.id === r.roomId);
  const series = await sameSeries(r).catch(() => []);

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">예약 삭제</h1>
      <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <p className="text-base font-semibold">이 예약을 삭제할까요?</p>
        <dl className="grid grid-cols-[5.5rem_1fr] gap-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          <dt className="text-slate-500">특별실</dt>
          <dd className="font-semibold">{room?.name ?? "알 수 없음"}</dd>
          <dt className="text-slate-500">날짜</dt>
          <dd>{formatDateKo(r.useDate)}</dd>
          <dt className="text-slate-500">시간</dt>
          <dd className="tabular-nums">
            {r.startTime}–{r.endTime}
          </dd>
          <dt className="text-slate-500">예약한 사람</dt>
          <dd>{r.roleLabel}</dd>
          <dt className="text-slate-500">상태</dt>
          <dd>
            <StatusBadge status={r.status} />
          </dd>
        </dl>
        <form action={deleteReservation} className="flex flex-wrap gap-2">
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="date" value={r.useDate} />
          {series.length > 0 && (
            <label className="flex basis-full items-start gap-2 rounded-xl bg-blue-50 px-3 py-2.5 text-sm ring-1 ring-blue-200">
              <input type="checkbox" name="series" value="1" className="mt-1" />
              <span>
                <b>같은 반복 예약 {series.length}개도 함께 삭제</b>
                <span className="block text-xs text-slate-600">
                  {series
                    .slice(0, 6)
                    .map((x) => `${Number(x.useDate.slice(5, 7))}/${Number(x.useDate.slice(8, 10))}`)
                    .join(", ")}
                  {series.length > 6 && ` 외 ${series.length - 6}개`} · 이 날 뒤의 같은 요일·시간 예약
                </span>
              </span>
            </label>
          )}
          <Link href={`/?date=${r.useDate}`} className="btn-secondary flex-1">
            취소
          </Link>
          <SubmitButton className="btn-danger flex-1" pendingText="삭제 중" doneText={null}>
            삭제
          </SubmitButton>
        </form>
      </section>
    </main>
  );
}
