import { redirect } from "next/navigation";
import { ReservationForm } from "@/components/ReservationForm";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { getCalendar } from "@/lib/calendar";
import { periodPickFor } from "@/lib/school";
import { load } from "@/lib/store/load";
import { isValidDate, todayInSeoul } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function NewReservationPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; room?: string }>;
}) {
  const sp = await searchParams;
  const date = isValidDate(sp.date) ? sp.date : todayInSeoul();
  const loaded = await load((store) => Promise.all([store.listRooms(), currentActor(), getCalendar()]));
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const [rooms, actor, calendar] = loaded.data;
  if (!actor.teacher && !actor.isAdmin) {
    redirect(`/login?next=${encodeURIComponent(`/reservations/new?date=${date}${sp.room ? `&room=${sp.room}` : ""}`)}`);
  }
  const pick = await periodPickFor(actor.teacher?.id ?? null);
  const roomId = rooms.some((r) => String(r.id) === sp.room) ? String(sp.room) : "";

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">예약 추가</h1>
      <p className="text-sm text-slate-500">{actor.teacher ? `${actor.teacher.name} 선생님` : "관리자"} 이름으로 예약돼요.</p>
      <ReservationForm
        rooms={rooms}
        cancelHref={`/?date=${date}`}
        events={calendar.events}
        termEnd={calendar.termEnd}
        isAdmin={actor.isAdmin}
        periodPick={pick}
        defaults={{ roomId, useDate: date, startTime: "", endTime: "", purpose: "" }}
      />
    </main>
  );
}
