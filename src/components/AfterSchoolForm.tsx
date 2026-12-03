import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { addAfterSchool, updateAfterSchool } from "@/app/admin/actions";
import { chipsFor, timeChips, type AfterSubject } from "@/lib/afterSchool";
import { AFTER_GRADE_MAX, AFTER_INSTRUCTOR_MAX } from "@/lib/store/types";
import type { Period, Room } from "@/lib/types";

const DAYS = [1, 2, 3, 4, 5];
const DAY_LABEL = ["", "월", "화", "수", "목", "금"];
const CHIP =
  "flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-500";

/** 방과후 과목 넣기 / 고치기 (매주 반복). edit가 있으면 그 과목을 고친다. */
export function AfterSchoolForm({
  rooms,
  periods,
  slots,
  returnTo,
  defaultRoomId,
  edit,
  showTimesLink = true,
}: {
  rooms: Room[];
  periods: Period[];
  slots: Period[];
  returnTo: string;
  defaultRoomId?: number | null;
  edit?: AfterSubject;
  showTimesLink?: boolean;
}) {
  const chips = timeChips(periods, slots);
  // 고칠 때: 그 과목 시간을 칸으로 딱 맞게 덮을 수 있으면 칸을 골라 두고, 아니면 '다른 시각'을 펼친다
  const picked = edit ? chipsFor(chips, edit.startTime, edit.endTime) : new Set(chips.find((c) => c.after) ? [chips.find((c) => c.after)!.value] : []);
  const custom = Boolean(edit) && picked.size === 0;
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
          시간 <span className="font-normal text-slate-500">(누르기만 하면 돼요. 5·6교시처럼 여러 칸이면 다 눌러요)</span>{" "}
          {showTimesLink && (
            <Link href="/admin#after-times" className="text-xs font-semibold text-blue-700 underline">
              방과후 시간 바꾸기
            </Link>
          )}
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <label key={c.value} className={`${CHIP} ${c.after ? "has-[:checked]:bg-orange-500 has-[:checked]:ring-orange-500" : "has-[:checked]:bg-blue-700 has-[:checked]:ring-blue-700"}`} title={`${c.startTime}–${c.endTime}`}>
              <input type="checkbox" name="time" value={c.value} defaultChecked={picked.has(c.value)} className="sr-only" />
              <b>{c.label}</b>
              <span className="text-[11px] tabular-nums opacity-70">{c.startTime}</span>
            </label>
          ))}
        </div>
        <details open={custom} className="text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-500">다른 시각으로 (위 칸을 하나도 안 골랐을 때만 써요)</summary>
          <div className="mt-1.5 grid max-w-sm grid-cols-2 gap-2">
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              시작
              <input type="time" name="startTime" defaultValue={custom ? edit?.startTime : ""} className="field" />
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">
              끝
              <input type="time" name="endTime" defaultValue={custom ? edit?.endTime : ""} className="field" />
            </label>
          </div>
        </details>
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold">요일 (여러 개 가능)</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <label key={d} className={`${CHIP} min-w-11 justify-center has-[:checked]:bg-orange-500 has-[:checked]:ring-orange-500`}>
              <input type="checkbox" name="weekday" value={d} defaultChecked={edit?.weekdays.includes(d)} className="sr-only" />
              <b>{DAY_LABEL[d]}</b>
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
