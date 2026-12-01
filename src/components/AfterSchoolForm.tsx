import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { addAfterSchool, updateAfterSchool } from "@/app/admin/actions";
import type { AfterSubject } from "@/lib/afterSchool";
import { AFTER_GRADE_MAX, AFTER_INSTRUCTOR_MAX } from "@/lib/store/types";
import type { Period, Room } from "@/lib/types";

const DAYS = [1, 2, 3, 4, 5];
const DAY_LABEL = ["", "월", "화", "수", "목", "금"];

/** 방과후 과목 넣기 / 고치기 (매주 반복). edit가 있으면 그 과목을 고친다. */
export function AfterSchoolForm({
  rooms,
  slots,
  returnTo,
  defaultRoomId,
  edit,
  showTimesLink = true,
}: {
  rooms: Room[];
  slots: Period[];
  returnTo: string;
  defaultRoomId?: number | null;
  edit?: AfterSubject;
  showTimesLink?: boolean;
}) {
  const slotNo = edit ? (slots.find((p) => p.startTime === edit.startTime && p.endTime === edit.endTime)?.no ?? 0) : (slots[0]?.no ?? 0);
  const start = edit?.startTime ?? slots[0]?.startTime ?? "15:00";
  const end = edit?.endTime ?? slots[0]?.endTime ?? "16:00";
  const f = edit ? `e${edit.ids[0]}` : "new";
  return (
    <form key={`${f}-${returnTo}`} action={edit ? updateAfterSchool : addAfterSchool} className="space-y-3">
      <input type="hidden" name="returnTo" value={returnTo} />
      {edit?.ids.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-semibold">
          과목·프로그램
          <input name="note" required maxLength={40} defaultValue={edit?.note} placeholder="예: 로봇 코딩, 바이올린" className="field" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          대상 (선택)
          <input name="grade" maxLength={AFTER_GRADE_MAX} defaultValue={edit?.grade} placeholder="예: 1~2학년, 3·4학년, 중등" className="field" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          강사·담당 (선택)
          <input name="instructor" maxLength={AFTER_INSTRUCTOR_MAX} defaultValue={edit?.instructor} placeholder="예: 코딩 강사" className="field" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          장소
          <select name="roomId" defaultValue={edit ? (edit.roomId ?? "") : (defaultRoomId ?? "")} className="field">
            <option value="">교실 (특별실 아님)</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-semibold">
          시간{" "}
          {showTimesLink && (
            <Link href="/admin#after-times" className="text-xs font-semibold text-blue-700 underline">
              방과후 시간 바꾸기
            </Link>
          )}
        </legend>
        <div className="flex flex-wrap gap-2">
          {slots.map((p) => (
            <label
              key={p.no}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-sm ring-1 ring-slate-200 has-[:checked]:bg-orange-50 has-[:checked]:ring-orange-400"
            >
              <input type="radio" name="slot" value={p.no} defaultChecked={p.no === slotNo} />
              <b>{p.label}</b>
              <span className="tabular-nums text-slate-500">
                {p.startTime}–{p.endTime}
              </span>
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-sm ring-1 ring-slate-200 has-[:checked]:bg-orange-50 has-[:checked]:ring-orange-400">
            <input type="radio" name="slot" value="" defaultChecked={slotNo === 0} />
            <b>직접 입력</b>
          </label>
        </div>
        <div className="grid max-w-sm grid-cols-2 gap-2">
          <label className="space-y-1 text-xs font-semibold text-slate-600">
            시작 (직접 입력할 때)
            <input type="time" name="startTime" defaultValue={start} className="field" />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-600">
            끝 (직접 입력할 때)
            <input type="time" name="endTime" defaultValue={end} className="field" />
          </label>
        </div>
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold">요일 (여러 개 가능)</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d} className="flex items-center gap-1.5 rounded-lg px-3 py-2 ring-1 ring-slate-200 has-[:checked]:bg-orange-50 has-[:checked]:ring-orange-400">
              <input type="checkbox" name="weekday" value={d} defaultChecked={edit?.weekdays.includes(d)} />
              {DAY_LABEL[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton className="btn-primary w-full" pendingText={edit ? "저장 중" : "넣는 중"} doneText={edit ? "저장됨" : "넣음"}>
        {edit ? "이 과목 저장" : "방과후 과목 넣기 (매주 반복)"}
      </SubmitButton>
    </form>
  );
}
