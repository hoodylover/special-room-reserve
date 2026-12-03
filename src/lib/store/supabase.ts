import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeTime } from "../time";
import {
  ConflictError,
  MissingColumnError,
  DuplicateError,
  NotFoundError,
  StateError,
  type Memo,
  type Period,
  type Reservation,
  type ReservationInput,
  type ReservationPatch,
  type Room,
  type Schedule,
  type ScheduleInput,
  type SchoolClass,
  type Teacher,
} from "../types";
import { BLOCKING, TRANSITIONS, isRoomLesson, relabel, statusPatchFor, type Store } from "./types";

type RoomRow = { id: number; name: string; created_by: string | null; created_at: string; updated_at: string };
type TeacherRow = { id: number; name: string; created_at: string; school_level?: string | null; is_admin?: boolean | null };
type ClassRow = { id: number; name: string; teacher_id: number | null };
type PeriodRow = { no: number; label: string; start_time: string; end_time: string };
type ScheduleRow = {
  id: number;
  class_id: number | null;
  room_id: number | null;
  teacher_id: number | null;
  weekday: number;
  start_time: string;
  end_time: string;
  note: string;
  target?: string | null;
  place?: string | null;
};
type ReservationRow = {
  id: number;
  room_id: number;
  use_date: string;
  start_time: string;
  end_time: string;
  purpose: string;
  role_label: string;
  status: Reservation["status"];
  actual_start_at: string | null;
  actual_end_at: string | null;
  teacher_id: number | null;
  class_id: number | null;
  schedule_id: number | null;
  source: Reservation["source"] | null;
  confirmed_at: string | null;
  checkin_misses: number | null;
  released_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

type MemoRow = {
  id: number;
  kind?: string | null; // 005 실행 전에는 없음
  body: string;
  author: string;
  teacher_id: number | null;
  color: Memo["color"];
  pinned: boolean;
  room_id: number | null;
  created_at: string;
};
const toMemo = (r: MemoRow): Memo => ({
  id: r.id,
  kind: r.kind === "notice" ? "notice" : "memo",
  body: r.body,
  author: r.author,
  teacherId: r.teacher_id,
  color: r.color,
  pinned: r.pinned,
  roomId: r.room_id,
  createdAt: r.created_at,
});

/** 겹침 후보 중 특별실을 실제로 차지하는 칸 (반 수업, 방과후) */
const roomLessons = (rows: unknown) =>
  ((rows ?? []) as { class_id: number | null; room_id: number | null; target: string | null }[]).filter((r) =>
    isRoomLesson({ classId: r.class_id, roomId: r.room_id, target: r.target ?? "" }),
  );

const toRoom = (r: RoomRow): Room => ({
  id: r.id,
  name: r.name,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toTeacher = (r: TeacherRow): Teacher => ({
  id: r.id,
  name: r.name,
  createdAt: r.created_at,
  schoolLevel: r.school_level === "elem" || r.school_level === "mid" ? r.school_level : null,
  isAdmin: Boolean(r.is_admin),
});
/** migration 006 칸 (school_level, is_admin). 아직 SQL을 안 돌렸으면 이 칸은 빼고 저장한다. */
function teacherExtraRow(extra: { schoolLevel?: "elem" | "mid" | null; isAdmin?: boolean } | undefined) {
  const row: Record<string, unknown> = {};
  if (extra?.schoolLevel !== undefined) row.school_level = extra.schoolLevel;
  if (extra?.isAdmin !== undefined) row.is_admin = extra.isAdmin;
  return row;
}
const TEACHER_COLS = "*"; // code_hash도 오지만 toTeacher에서 버린다. 006 전후 모두 동작
const toClass = (r: ClassRow): SchoolClass => ({ id: r.id, name: r.name, teacherId: r.teacher_id });
const toPeriod = (r: PeriodRow): Period => ({
  no: r.no,
  label: r.label,
  startTime: normalizeTime(r.start_time),
  endTime: normalizeTime(r.end_time),
});
const toSchedule = (r: ScheduleRow): Schedule => ({
  id: r.id,
  classId: r.class_id,
  roomId: r.room_id,
  teacherId: r.teacher_id,
  weekday: r.weekday,
  startTime: normalizeTime(r.start_time),
  endTime: normalizeTime(r.end_time),
  note: r.note ?? "",
  target: r.target ?? "",
  place: r.place ?? "",
});
const scheduleRow = (input: ScheduleInput) => ({
  class_id: input.classId,
  room_id: input.roomId,
  teacher_id: input.teacherId,
  weekday: input.weekday,
  start_time: input.startTime,
  end_time: input.endTime,
  note: input.note,
  target: input.target,
  place: input.place,
});
const toReservation = (r: ReservationRow): Reservation => ({
  id: r.id,
  roomId: r.room_id,
  useDate: r.use_date,
  startTime: normalizeTime(r.start_time),
  endTime: normalizeTime(r.end_time),
  purpose: r.purpose,
  roleLabel: r.role_label,
  status: r.status,
  actualStartAt: r.actual_start_at,
  actualEndAt: r.actual_end_at,
  teacherId: r.teacher_id ?? null,
  classId: r.class_id ?? null,
  scheduleId: r.schedule_id ?? null,
  source: r.source ?? "manual",
  confirmedAt: r.confirmed_at ?? null,
  checkinMisses: r.checkin_misses ?? 0,
  releasedReason: r.released_reason ?? null,
  createdBy: r.created_by,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const PATCH_COLUMNS: Record<keyof ReservationPatch, string> = {
  roomId: "room_id",
  useDate: "use_date",
  startTime: "start_time",
  endTime: "end_time",
  purpose: "purpose",
  roleLabel: "role_label",
  status: "status",
  actualStartAt: "actual_start_at",
  actualEndAt: "actual_end_at",
  confirmedAt: "confirmed_at",
  checkinMisses: "checkin_misses",
  releasedReason: "released_reason",
};

function toRow(patch: ReservationPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) out[PATCH_COLUMNS[k as keyof ReservationPatch]] = v;
  }
  return out;
}

/** Postgres 오류를 앱 오류로 바꾼다. 23P01 = exclusion constraint(시간 겹침), 23505 = unique */
/** 아직 없는 칸 (SQL 파일을 안 돌린 경우) */
function isMissingColumn(error: { code?: string; message: string }) {
  return error.code === "42703" || error.code === "PGRST204";
}

function raise(error: { code?: string; message: string }): never {
  if (isMissingColumn(error)) throw new MissingColumnError();
  if (error.code === "23P01") throw new ConflictError();
  if (error.code === "23505") throw new DuplicateError();
  throw Object.assign(new Error(error.message), { code: error.code });
}

export function createSupabaseStore(url: string, key: string): Store {
  const db: SupabaseClient = createClient(url, key, { auth: { persistSession: false } });

  /** 친절한 안내용 사전 검사. 동시에 저장하는 경우는 DB 제약(23P01)이 막는다. */
  async function assertNoOverlap(
    input: Pick<Reservation, "roomId" | "useDate" | "startTime" | "endTime">,
    ignoreId?: number,
  ) {
    let q = db
      .from("reservations")
      .select("*")
      .eq("room_id", input.roomId)
      .eq("use_date", input.useDate)
      .in("status", BLOCKING)
      .lt("start_time", input.endTime)
      .gt("end_time", input.startTime)
      .limit(1);
    if (ignoreId) q = q.neq("id", ignoreId);
    const { data, error } = await q;
    if (error) raise(error);
    const clash = (data as ReservationRow[])[0];
    if (clash) {
      const c = toReservation(clash);
      throw new ConflictError(`같은 특별실에 ${c.startTime}~${c.endTime} 예약(${c.roleLabel})이 있어 시간이 겹쳐요.`);
    }
  }

  async function ok(p: PromiseLike<{ error: { code?: string; message: string } | null }>) {
    const { error } = await p;
    if (error) raise(error);
  }

  const store: Store = {
    async listRooms() {
      const { data, error } = await db.from("rooms").select("*").order("id");
      if (error) raise(error);
      return (data as RoomRow[]).map(toRoom);
    },
    async createRoom(name) {
      const { data, error } = await db.from("rooms").insert({ name, created_by: "관리자" }).select().single();
      if (error) raise(error);
      return toRoom(data as RoomRow);
    },
    renameRoom: (id, name) => ok(db.from("rooms").update({ name }).eq("id", id)),
    deleteRoom: (id) => ok(db.from("rooms").delete().eq("id", id)),

    async listTeachers() {
      const { data, error } = await db.from("teachers").select(TEACHER_COLS).order("name");
      if (error) raise(error);
      return (data as TeacherRow[]).map(toTeacher);
    },
    async createTeacher(name, codeHash, extra) {
      const insert = (row: Record<string, unknown>) => db.from("teachers").insert(row).select(TEACHER_COLS).single();
      const extraRow = teacherExtraRow(extra);
      let { data, error } = await insert({ name, code_hash: codeHash, ...extraRow });
      if (error && isMissingColumn(error) && Object.keys(extraRow).length) ({ data, error } = await insert({ name, code_hash: codeHash }));
      if (error) raise(error);
      return toTeacher(data as TeacherRow);
    },
    updateTeacher(id, patch) {
      const row: Record<string, unknown> = teacherExtraRow(patch);
      if (patch.name) row.name = patch.name;
      if (patch.codeHash) row.code_hash = patch.codeHash;
      return ok(db.from("teachers").update(row).eq("id", id));
    },
    deleteTeacher: (id) => ok(db.from("teachers").delete().eq("id", id)),
    async relabelTeacherReservations(teacherId, oldName, newName) {
      const { data, error } = await db
        .from("reservations")
        .select("id,role_label,created_by")
        .eq("teacher_id", teacherId);
      if (error) raise(error);
      // 같은 표시 이름끼리 묶어 한 번에 바꾼다
      const groups = new Map<string, number[]>();
      for (const r of (data ?? []) as { id: number; role_label: string; created_by: string | null }[]) {
        if (!r.role_label.includes(oldName)) continue;
        const label = relabel(r.role_label, oldName, newName);
        groups.set(label, [...(groups.get(label) ?? []), r.id]);
      }
      let n = 0;
      for (const [label, ids] of groups) {
        for (let i = 0; i < ids.length; i += 200) {
          const part = ids.slice(i, i + 200);
          await ok(db.from("reservations").update({ role_label: label }).in("id", part));
          n += part.length;
        }
      }
      // 만든 사람 표시도 옛 이름이면 바꾼다
      await ok(db.from("reservations").update({ created_by: newName }).eq("teacher_id", teacherId).eq("created_by", oldName));
      return n;
    },
    async hasTeacherExtras() {
      const { error } = await db.from("teachers").select("school_level,is_admin").limit(1);
      if (error && isMissingColumn(error)) return false;
      if (error) raise(error);
      return true;
    },
    async findTeacherByCodeHash(codeHash) {
      const { data, error } = await db
        .from("teachers")
        .select(TEACHER_COLS)
        .eq("code_hash", codeHash)
        .maybeSingle();
      if (error) raise(error);
      return data ? toTeacher(data as TeacherRow) : null;
    },

    async listClasses() {
      const { data, error } = await db.from("classes").select("*");
      if (error) raise(error);
      return (data as ClassRow[])
        .map(toClass)
        .sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
    },
    async createClass(name, teacherId) {
      const { data, error } = await db.from("classes").insert({ name, teacher_id: teacherId }).select().single();
      if (error) raise(error);
      return toClass(data as ClassRow);
    },
    updateClass(id, patch) {
      const row: Record<string, unknown> = {};
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.teacherId !== undefined) row.teacher_id = patch.teacherId;
      return ok(db.from("classes").update(row).eq("id", id));
    },
    deleteClass: (id) => ok(db.from("classes").delete().eq("id", id)),

    async listPeriods() {
      const { data, error } = await db.from("periods").select("*").order("no");
      if (error) raise(error);
      return (data as PeriodRow[]).map(toPeriod);
    },
    async savePeriods(periods) {
      await ok(db.from("periods").delete().gte("no", 0));
      if (periods.length === 0) return;
      await ok(
        db.from("periods").insert(
          periods.map((p) => ({ no: p.no, label: p.label, start_time: p.startTime, end_time: p.endTime })),
        ),
      );
    },

    async listSchedules() {
      const { data, error } = await db.from("schedules").select("*").order("weekday").order("start_time");
      if (error) raise(error);
      return (data as ScheduleRow[]).map(toSchedule);
    },
    async createSchedule(input) {
      if (isRoomLesson(input)) {
        const { data: clash, error: e1 } = await db
          .from("schedules")
          .select("id, class_id, room_id, target")
          .eq("room_id", input.roomId!)
          .eq("weekday", input.weekday)
          .lt("start_time", input.endTime)
          .gt("end_time", input.startTime);
        if (e1) raise(e1);
        if (roomLessons(clash).length > 0) throw new ConflictError("같은 특별실·요일에 시간이 겹치는 시간표가 있어요.");
      }
      const { data, error } = await db.from("schedules").insert(scheduleRow(input)).select().single();
      if (error) raise(error);
      return toSchedule(data as ScheduleRow);
    },
    async createSchedules(inputs) {
      for (let i = 0; i < inputs.length; i += 200) {
        await ok(db.from("schedules").insert(inputs.slice(i, i + 200).map(scheduleRow)));
      }
      return inputs.length;
    },
    async updateSchedule(id, input) {
      if (isRoomLesson(input)) {
        const { data: clash, error: e1 } = await db
          .from("schedules")
          .select("id, class_id, room_id, target")
          .eq("room_id", input.roomId!)
          .eq("weekday", input.weekday)
          .neq("id", id)
          .lt("start_time", input.endTime)
          .gt("end_time", input.startTime);
        if (e1) raise(e1);
        if (roomLessons(clash).length > 0) throw new ConflictError("같은 특별실·요일에 시간이 겹치는 다른 반 수업이 있어요.");
      }
      const { data, error } = await db.from("schedules").update(scheduleRow(input)).eq("id", id).select("id");
      if (error) raise(error);
      if (!data || data.length === 0) throw new NotFoundError("시간표 칸을 찾을 수 없어요.");
    },
    async clearSchedules(fromDate) {
      await ok(
        db
          .from("reservations")
          .delete()
          .not("schedule_id", "is", null)
          .gte("use_date", fromDate)
          .eq("status", "reserved"),
      );
      await ok(db.from("schedules").delete().gte("id", 0));
    },
    deleteSchedule: (id) => ok(db.from("schedules").delete().eq("id", id)),

    async listReservations(date) {
      const { data, error } = await db.from("reservations").select("*").eq("use_date", date).order("start_time");
      if (error) raise(error);
      return (data as ReservationRow[]).map(toReservation);
    },
    async listReservationsBetween(from, to) {
      const { data, error } = await db
        .from("reservations")
        .select("*")
        .gte("use_date", from)
        .lte("use_date", to)
        .order("use_date")
        .order("start_time");
      if (error) raise(error);
      return (data as ReservationRow[]).map(toReservation);
    },
    async getReservation(id) {
      const { data, error } = await db.from("reservations").select("*").eq("id", id).maybeSingle();
      if (error) raise(error);
      return data ? toReservation(data as ReservationRow) : null;
    },
    async createReservation(input: ReservationInput) {
      const status = input.status ?? "reserved";
      if (BLOCKING.includes(status)) await assertNoOverlap(input);
      const { data, error } = await db
        .from("reservations")
        .insert({
          room_id: input.roomId,
          use_date: input.useDate,
          start_time: input.startTime,
          end_time: input.endTime,
          purpose: input.purpose,
          role_label: input.roleLabel,
          teacher_id: input.teacherId ?? null,
          class_id: input.classId ?? null,
          schedule_id: input.scheduleId ?? null,
          source: input.source ?? "manual",
          status,
          actual_start_at: input.actualStartAt ?? null,
          confirmed_at: input.confirmedAt ?? null,
          created_by: input.roleLabel,
        })
        .select()
        .single();
      if (error) raise(error);
      return toReservation(data as ReservationRow);
    },
    async updateReservation(id, input) {
      const current = await store.getReservation(id);
      if (!current) throw new NotFoundError();
      if (BLOCKING.includes(current.status)) await assertNoOverlap(input, id);
      const { data, error } = await db
        .from("reservations")
        .update({
          room_id: input.roomId,
          use_date: input.useDate,
          start_time: input.startTime,
          end_time: input.endTime,
          purpose: input.purpose,
          role_label: input.roleLabel,
        })
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) raise(error);
      if (!data) throw new NotFoundError();
      return toReservation(data as ReservationRow);
    },
    async updateReservationFields(id, patch, onlyIfStatusIn) {
      let q = db.from("reservations").update(toRow(patch)).eq("id", id);
      if (onlyIfStatusIn) q = q.in("status", onlyIfStatusIn);
      const { data, error } = await q.select().maybeSingle();
      if (error) raise(error);
      return data ? toReservation(data as ReservationRow) : null;
    },
    async deleteReservation(id) {
      const { data, error } = await db.from("reservations").delete().eq("id", id).select("id");
      if (error) raise(error);
      if (!data || data.length === 0) throw new NotFoundError();
    },
    deleteFutureScheduled: (scheduleId, fromDate) =>
      ok(
        db
          .from("reservations")
          .delete()
          .eq("schedule_id", scheduleId)
          .gte("use_date", fromDate)
          .eq("status", "reserved"),
      ),
    async changeStatus(id, action) {
      const t = TRANSITIONS[action];
      const updated = await store.updateReservationFields(id, statusPatchFor(action, new Date().toISOString()), t.from);
      if (!updated) {
        const exists = await store.getReservation(id);
        if (!exists) throw new NotFoundError();
        throw new StateError("다른 선생님이 먼저 상태를 바꿨어요. 화면을 새로 고쳤어요.");
      }
      return updated;
    },

    async listMemos(limit = 40) {
      const { data, error } = await db
        .from("memos")
        .select("*")
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) raise(error);
      return (data as MemoRow[]).map(toMemo);
    },
    async getMemo(id) {
      const { data, error } = await db.from("memos").select("*").eq("id", id).maybeSingle();
      if (error) raise(error);
      return data ? toMemo(data as MemoRow) : null;
    },
    async createMemo(input) {
      const { data, error } = await db
        .from("memos")
        .insert({
          body: input.body,
          author: input.author,
          teacher_id: input.teacherId,
          color: input.color,
          room_id: input.roomId,
          // 공유 메모는 kind 없이도 저장되게 (005 실행 전에도 메모는 그대로 쓰도록)
          ...(input.kind === "notice" ? { kind: "notice" } : {}),
        })
        .select()
        .single();
      if (error) raise(error);
      return toMemo(data as MemoRow);
    },
    setMemoPinned: (id, pinned) => ok(db.from("memos").update({ pinned }).eq("id", id)),
    deleteMemo: (id) => ok(db.from("memos").delete().eq("id", id)),
    async memoKindsReady() {
      const { error } = await db.from("memos").select("kind").limit(1);
      return !error;
    },

    async getSetting(key) {
      const { data, error } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
      if (error) raise(error);
      return (data as { value: string } | null)?.value ?? null;
    },
    setSetting: (key, value) => ok(db.from("app_settings").upsert({ key, value })),
  };
  return store;
}
