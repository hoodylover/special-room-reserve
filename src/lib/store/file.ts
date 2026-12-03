import { promises as fs } from "fs";
import path from "path";
import { overlaps } from "../time";
import {
  ConflictError,
  DuplicateError,
  NotFoundError,
  StateError,
  type Memo,
  type Period,
  type Reservation,
  type Room,
  type Schedule,
  type ScheduleInput,
  type SchoolClass,
} from "../types";
import { BLOCKING, DEFAULT_PERIODS, DEFAULT_ROOMS, TRANSITIONS, isRoomLesson, relabel, statusPatchFor, type Store } from "./types";

/**
 * 로컬 개발용 저장소. Supabase 환경변수가 없을 때만 쓰인다.
 * 서버리스(Vercel)에서는 파일이 유지되지 않으므로 배포에는 Supabase를 쓴다.
 */
interface TeacherRow {
  id: number;
  name: string;
  codeHash: string;
  schoolLevel?: "elem" | "mid" | null;
  isAdmin?: boolean;
  createdAt: string;
}

interface Db {
  seq: Record<"room" | "reservation" | "teacher" | "class" | "schedule" | "memo", number>;
  rooms: Room[];
  reservations: Reservation[];
  teachers: TeacherRow[];
  classes: SchoolClass[];
  periods: Period[];
  schedules: Schedule[];
  settings: Record<string, string>;
  memos: Memo[];
}

const DB_PATH = process.env.LOCAL_DB_PATH ?? path.join(process.cwd(), ".data", "dev-db.json");

let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

const RES_DEFAULTS = {
  teacherId: null,
  classId: null,
  scheduleId: null,
  source: "manual" as const,
  confirmedAt: null,
  checkinMisses: 0,
  releasedReason: null,
};

async function load(): Promise<Db> {
  let db: Db;
  try {
    db = JSON.parse(await fs.readFile(DB_PATH, "utf8")) as Db;
  } catch {
    const now = new Date().toISOString();
    const rooms = DEFAULT_ROOMS.map((name, i) => ({
      id: i + 1,
      name,
      createdBy: "초기 설정",
      createdAt: now,
      updatedAt: now,
    }));
    db = {
      seq: { room: rooms.length, reservation: 0, teacher: 0, class: 0, schedule: 0, memo: 0 },
      rooms,
      reservations: [],
      teachers: [],
      classes: [],
      periods: DEFAULT_PERIODS,
      schedules: [],
      settings: {},
      memos: [],
    };
    await save(db);
  }
  // 예전 파일 형식 보정
  db.seq = Object.assign({ room: 0, reservation: 0, teacher: 0, class: 0, schedule: 0, memo: 0 }, db.seq);
  db.memos ??= [];
  for (const m of db.memos) m.kind ??= "memo";
  db.teachers ??= [];
  db.classes ??= [];
  db.periods ??= DEFAULT_PERIODS;
  db.schedules = (db.schedules ?? []).map((x) => ({ ...x, target: x.target ?? "", place: x.place ?? "" }));
  db.settings ??= {};
  db.reservations = db.reservations.map((r) => ({ ...RES_DEFAULTS, ...r }));
  return db;
}

function assertNoScheduleClash(db: Db, input: ScheduleInput, ignoreId?: number) {
  if (!isRoomLesson(input)) return;
  const clash = db.schedules.find(
    (s) =>
      s.id !== ignoreId &&
      isRoomLesson(s) &&
      s.roomId === input.roomId &&
      s.weekday === input.weekday &&
      overlaps(s.startTime, s.endTime, input.startTime, input.endTime),
  );
  if (clash) throw new ConflictError("같은 특별실·요일에 시간이 겹치는 시간표가 있어요.");
}

async function save(db: Db) {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  // 읽는 도중 반쯤 쓴 파일을 보지 않도록 임시 파일에 쓰고 바꿔치기
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, DB_PATH);
}

function mutate<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
  return serialized(async () => {
    const db = await load();
    const out = await fn(db);
    await save(db);
    return out;
  });
}

function assertNoOverlap(
  db: Db,
  input: Pick<Reservation, "roomId" | "useDate" | "startTime" | "endTime">,
  ignoreId?: number,
) {
  const clash = db.reservations.find(
    (r) =>
      r.id !== ignoreId &&
      r.roomId === input.roomId &&
      r.useDate === input.useDate &&
      BLOCKING.includes(r.status) &&
      overlaps(r.startTime, r.endTime, input.startTime, input.endTime),
  );
  if (clash) {
    throw new ConflictError(
      `같은 특별실에 ${clash.startTime}~${clash.endTime} 예약(${clash.roleLabel})이 있어 시간이 겹쳐요.`,
    );
  }
}

const byTime = (a: Reservation, b: Reservation) => a.startTime.localeCompare(b.startTime);
const publicTeacher = ({ id, name, createdAt, schoolLevel, isAdmin }: TeacherRow) => ({
  id,
  name,
  createdAt,
  schoolLevel: schoolLevel ?? null,
  isAdmin: Boolean(isAdmin),
});

export const fileStore: Store = {
  async listRooms() {
    return (await load()).rooms.sort((a, b) => a.id - b.id);
  },
  createRoom(name) {
    return mutate((db) => {
      if (db.rooms.some((r) => r.name === name)) throw new DuplicateError("같은 이름의 특별실이 있어요.");
      const now = new Date().toISOString();
      const room = { id: ++db.seq.room, name, createdBy: "관리자", createdAt: now, updatedAt: now };
      db.rooms.push(room);
      return room;
    });
  },
  renameRoom(id, name) {
    return mutate((db) => {
      if (db.rooms.some((r) => r.name === name && r.id !== id)) throw new DuplicateError("같은 이름의 특별실이 있어요.");
      const room = db.rooms.find((r) => r.id === id);
      if (!room) throw new NotFoundError("특별실을 찾을 수 없어요.");
      room.name = name;
      room.updatedAt = new Date().toISOString();
    });
  },
  deleteRoom(id) {
    return mutate((db) => {
      db.rooms = db.rooms.filter((r) => r.id !== id);
      db.reservations = db.reservations.filter((r) => r.roomId !== id);
      db.schedules = db.schedules.filter((s) => s.roomId !== id);
    });
  },

  async listTeachers() {
    return (await load()).teachers.map(publicTeacher).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  },
  createTeacher(name, codeHash, extra) {
    return mutate((db) => {
      if (db.teachers.some((t) => t.codeHash === codeHash)) throw new DuplicateError("코드가 겹쳐요.");
      const row = { id: ++db.seq.teacher, name, codeHash, createdAt: new Date().toISOString(), ...extra };
      db.teachers.push(row);
      return publicTeacher(row);
    });
  },
  updateTeacher(id, patch) {
    return mutate((db) => {
      const t = db.teachers.find((x) => x.id === id);
      if (!t) throw new NotFoundError("교사를 찾을 수 없어요.");
      if (patch.codeHash && db.teachers.some((x) => x.codeHash === patch.codeHash && x.id !== id)) {
        throw new DuplicateError("코드가 겹쳐요.");
      }
      Object.assign(t, patch);
    });
  },
  async hasTeacherExtras() {
    return true;
  },
  relabelTeacherReservations(teacherId, oldName, newName) {
    return mutate((db) => {
      let n = 0;
      for (const r of db.reservations) {
        if (r.teacherId !== teacherId) continue;
        if (r.roleLabel.includes(oldName)) {
          r.roleLabel = relabel(r.roleLabel, oldName, newName);
          n++;
        }
        if (r.createdBy === oldName) r.createdBy = newName;
      }
      return n;
    });
  },
  deleteTeacher(id) {
    return mutate((db) => {
      db.teachers = db.teachers.filter((t) => t.id !== id);
      for (const c of db.classes) if (c.teacherId === id) c.teacherId = null;
      for (const s of db.schedules) if (s.teacherId === id) s.teacherId = null;
      for (const r of db.reservations) if (r.teacherId === id) r.teacherId = null;
    });
  },
  async findTeacherByCodeHash(codeHash) {
    const t = (await load()).teachers.find((x) => x.codeHash === codeHash);
    return t ? publicTeacher(t) : null;
  },

  async listClasses() {
    return (await load()).classes.sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
  },
  createClass(name, teacherId) {
    return mutate((db) => {
      if (db.classes.some((c) => c.name === name)) throw new DuplicateError("같은 이름의 반이 있어요.");
      const row = { id: ++db.seq.class, name, teacherId };
      db.classes.push(row);
      return row;
    });
  },
  updateClass(id, patch) {
    return mutate((db) => {
      const c = db.classes.find((x) => x.id === id);
      if (!c) throw new NotFoundError("반을 찾을 수 없어요.");
      Object.assign(c, patch);
    });
  },
  deleteClass(id) {
    return mutate((db) => {
      db.classes = db.classes.filter((c) => c.id !== id);
      const gone = new Set(db.schedules.filter((s) => s.classId === id).map((s) => s.id));
      db.schedules = db.schedules.filter((s) => s.classId !== id);
      for (const r of db.reservations) if (r.classId === id) r.classId = null;
      for (const r of db.reservations) if (r.scheduleId && gone.has(r.scheduleId)) r.scheduleId = null;
    });
  },

  async listPeriods() {
    return (await load()).periods.sort((a, b) => a.no - b.no);
  },
  savePeriods(periods) {
    return mutate((db) => {
      db.periods = periods;
    });
  },

  async listSchedules() {
    return (await load()).schedules;
  },
  createSchedule(input) {
    return mutate((db) => {
      assertNoScheduleClash(db, input);
      const row = { id: ++db.seq.schedule, ...input };
      db.schedules.push(row);
      return row;
    });
  },
  createSchedules(inputs) {
    return mutate((db) => {
      for (const input of inputs) db.schedules.push({ id: ++db.seq.schedule, ...input });
      return inputs.length;
    });
  },
  updateSchedule(id, input) {
    return mutate((db) => {
      const row = db.schedules.find((s) => s.id === id);
      if (!row) throw new NotFoundError("시간표 칸을 찾을 수 없어요.");
      assertNoScheduleClash(db, input, id);
      Object.assign(row, input);
    });
  },
  clearSchedules(fromDate) {
    return mutate((db) => {
      db.reservations = db.reservations.filter(
        (r) => !(r.scheduleId && r.useDate >= fromDate && r.status === "reserved"),
      );
      for (const r of db.reservations) r.scheduleId = null;
      db.schedules = [];
    });
  },
  deleteSchedule(id) {
    return mutate((db) => {
      db.schedules = db.schedules.filter((s) => s.id !== id);
      for (const r of db.reservations) if (r.scheduleId === id) r.scheduleId = null;
    });
  },

  async listReservations(date) {
    return (await load()).reservations.filter((r) => r.useDate === date).sort(byTime);
  },
  async listReservationsBetween(from, to) {
    return (await load()).reservations
      .filter((r) => r.useDate >= from && r.useDate <= to)
      .sort((a, b) => a.useDate.localeCompare(b.useDate) || byTime(a, b));
  },
  async getReservation(id) {
    return (await load()).reservations.find((r) => r.id === id) ?? null;
  },
  createReservation(input) {
    return mutate((db) => {
      if (!db.rooms.some((r) => r.id === input.roomId)) throw new NotFoundError("특별실을 찾을 수 없어요.");
      if (input.scheduleId && db.reservations.some((r) => r.scheduleId === input.scheduleId && r.useDate === input.useDate)) {
        throw new DuplicateError();
      }
      const status = input.status ?? "reserved";
      if (BLOCKING.includes(status)) assertNoOverlap(db, input);
      const now = new Date().toISOString();
      const rec: Reservation = {
        ...RES_DEFAULTS,
        id: ++db.seq.reservation,
        roomId: input.roomId,
        useDate: input.useDate,
        startTime: input.startTime,
        endTime: input.endTime,
        purpose: input.purpose,
        roleLabel: input.roleLabel,
        teacherId: input.teacherId ?? null,
        classId: input.classId ?? null,
        scheduleId: input.scheduleId ?? null,
        source: input.source ?? "manual",
        status,
        actualStartAt: input.actualStartAt ?? null,
        actualEndAt: null,
        confirmedAt: input.confirmedAt ?? null,
        createdBy: input.roleLabel,
        createdAt: now,
        updatedAt: now,
      };
      db.reservations.push(rec);
      return rec;
    });
  },
  updateReservation(id, input) {
    return mutate((db) => {
      const rec = db.reservations.find((r) => r.id === id);
      if (!rec) throw new NotFoundError();
      if (BLOCKING.includes(rec.status)) assertNoOverlap(db, input, id);
      const { roomId, useDate, startTime, endTime, purpose, roleLabel } = input;
      Object.assign(rec, { roomId, useDate, startTime, endTime, purpose, roleLabel, updatedAt: new Date().toISOString() });
      return rec;
    });
  },
  updateReservationFields(id, patch, onlyIfStatusIn) {
    return mutate((db) => {
      const rec = db.reservations.find((r) => r.id === id);
      if (!rec) return null;
      if (onlyIfStatusIn && !onlyIfStatusIn.includes(rec.status)) return null;
      const next = { ...rec, ...patch };
      if (BLOCKING.includes(next.status) && (patch.startTime || patch.endTime || patch.useDate || patch.roomId || patch.status)) {
        assertNoOverlap(db, next, id);
      }
      Object.assign(rec, patch, { updatedAt: new Date().toISOString() });
      return rec;
    });
  },
  deleteReservation(id) {
    return mutate((db) => {
      const before = db.reservations.length;
      db.reservations = db.reservations.filter((r) => r.id !== id);
      if (db.reservations.length === before) throw new NotFoundError();
    });
  },
  deleteFutureScheduled(scheduleId, fromDate) {
    return mutate((db) => {
      db.reservations = db.reservations.filter(
        (r) => !(r.scheduleId === scheduleId && r.useDate >= fromDate && r.status === "reserved"),
      );
    });
  },
  changeStatus(id, action) {
    return mutate((db) => {
      const rec = db.reservations.find((r) => r.id === id);
      if (!rec) throw new NotFoundError();
      if (!TRANSITIONS[action].from.includes(rec.status)) {
        throw new StateError("다른 선생님이 먼저 상태를 바꿨어요. 화면을 새로 고쳤어요.");
      }
      const now = new Date().toISOString();
      Object.assign(rec, statusPatchFor(action, now), { updatedAt: now });
      return rec;
    });
  },

  async listMemos(limit = 40) {
    return (await load()).memos
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },
  async getMemo(id) {
    return (await load()).memos.find((m) => m.id === id) ?? null;
  },
  createMemo(input) {
    return mutate((db) => {
      const memo: Memo = { id: ++db.seq.memo, ...input, pinned: false, createdAt: new Date().toISOString() };
      db.memos.push(memo);
      return memo;
    });
  },
  setMemoPinned(id, pinned) {
    return mutate((db) => {
      const m = db.memos.find((x) => x.id === id);
      if (m) m.pinned = pinned;
    });
  },
  deleteMemo(id) {
    return mutate((db) => {
      db.memos = db.memos.filter((m) => m.id !== id);
    });
  },
  async memoKindsReady() {
    return true;
  },

  async getSetting(key) {
    return (await load()).settings[key] ?? null;
  },
  setSetting(key, value) {
    return mutate((db) => {
      db.settings[key] = value;
    });
  },
};
