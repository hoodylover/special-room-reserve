import { notFound } from "next/navigation";
import { Notice } from "@/components/Notice";
import { ReservationForm } from "@/components/ReservationForm";
import { SetupNotice } from "@/components/SetupNotice";
import { canManage, currentActor } from "@/lib/auth";
import { getCalendar } from "@/lib/calendar";
import { periodPickFor } from "@/lib/school";
import { load } from "@/lib/store/load";

export const dynamic = "force-dynamic";

export default async function EditReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await load((store) =>
    Promise.all([store.listRooms(), store.getReservation(Number(id)), currentActor(), getCalendar()]),
  );
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, r, actor, calendar] = loaded.data;
  if (!r) notFound();
  const pick = await periodPickFor(r.teacherId ?? actor.teacher?.id ?? null);

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">예약 수정</h1>
      {canManage(r, actor) ? (
        <ReservationForm
          rooms={rooms}
          cancelHref={`/?date=${r.useDate}`}
          events={calendar.events}
          isAdmin={actor.isAdmin}
          periodPick={pick}
          defaults={{
            id: r.id,
            roomId: String(r.roomId),
            useDate: r.useDate,
            startTime: r.startTime,
            endTime: r.endTime,
            purpose: r.purpose,
          }}
        />
      ) : (
        <Notice text="예약한 선생님만 고칠 수 있어요. 오른쪽 위에서 교사 코드로 들어와 주세요." />
      )}
    </main>
  );
}
