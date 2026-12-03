import type {
  Memo,
  MemoInput,
  Period,
  Reservation,
  ReservationInput,
  ReservationPatch,
  Room,
  Schedule,
  ScheduleInput,
  SchoolClass,
  StatusAction,
  Teacher,
} from "../types";

/** 교사 학교급·관리자 권한 (migration 006). schoolLevel null = 모름 */
export interface TeacherExtra {
  schoolLevel?: "elem" | "mid" | null;
  isAdmin?: boolean;
}

export interface Store {
  // 특별실
  listRooms(): Promise<Room[]>;
  createRoom(name: string): Promise<Room>;
  renameRoom(id: number, name: string): Promise<void>;
  deleteRoom(id: number): Promise<void>;

  // 교사 (코드는 해시)
  listTeachers(): Promise<Teacher[]>;
  createTeacher(name: string, codeHash: string, extra?: TeacherExtra): Promise<Teacher>;
  updateTeacher(id: number, patch: { name?: string; codeHash?: string } & TeacherExtra): Promise<void>;
  deleteTeacher(id: number): Promise<void>;
  /** 교사 이름을 바꾼 뒤, 그 교사 예약의 표시 이름(반·교사)에 들어간 옛 이름을 새 이름으로 바꾼다. 바뀐 예약 수 */
  relabelTeacherReservations(teacherId: number, oldName: string, newName: string): Promise<number>;
  findTeacherByCodeHash(codeHash: string): Promise<Teacher | null>;
  /** migration 006 (교사 학교급·관리자 권한 칸)을 실행했는지 */
  hasTeacherExtras(): Promise<boolean>;

  // 반
  listClasses(): Promise<SchoolClass[]>;
  createClass(name: string, teacherId: number | null): Promise<SchoolClass>;
  updateClass(id: number, patch: { name?: string; teacherId?: number | null }): Promise<void>;
  deleteClass(id: number): Promise<void>;

  // 교시
  listPeriods(): Promise<Period[]>;
  savePeriods(periods: Period[]): Promise<void>;

  // 시간표
  listSchedules(): Promise<Schedule[]>;
  /** 같은 특별실·요일·시간에 다른 반 수업이 있으면 ConflictError (반·특별실이 모두 있는 칸끼리만 검사) */
  createSchedule(input: ScheduleInput): Promise<Schedule>;
  /** 파일 가져오기용. 겹침 검사 없이 한꺼번에 넣는다 (가져오기에서 미리 검사). */
  createSchedules(inputs: ScheduleInput[]): Promise<number>;
  updateSchedule(id: number, input: ScheduleInput): Promise<void>;
  deleteSchedule(id: number): Promise<void>;
  /** 기초 시간표 전부 지우기. fromDate 이후 아직 안 쓴 시간표 예약도 지운다. */
  clearSchedules(fromDate: string): Promise<void>;

  // 예약
  listReservations(date: string): Promise<Reservation[]>;
  listReservationsBetween(from: string, to: string): Promise<Reservation[]>;
  getReservation(id: number): Promise<Reservation | null>;
  /** 같은 특별실·시간 겹침이면 ConflictError, 같은 시간표·날짜가 이미 있으면 DuplicateError */
  createReservation(input: ReservationInput): Promise<Reservation>;
  updateReservation(id: number, input: ReservationInput): Promise<Reservation>;
  /** 일부 칸만 고친다. onlyIfStatusIn이 있으면 현재 상태가 그중 하나일 때만 (동시 클릭 대비). 못 바꾸면 null */
  updateReservationFields(
    id: number,
    patch: ReservationPatch,
    onlyIfStatusIn?: Reservation["status"][],
  ): Promise<Reservation | null>;
  deleteReservation(id: number): Promise<void>;
  /** 시간표 삭제 시 오늘 이후 아직 쓰지 않은 예약 정리 */
  deleteFutureScheduled(scheduleId: number, fromDate: string): Promise<void>;
  /** 상태 변경. 현재 상태에서 할 수 없는 변경이면 StateError */
  changeStatus(id: number, action: StatusAction): Promise<Reservation>;

  // 메모 패드 (고정 먼저, 최근 순)
  listMemos(limit?: number): Promise<Memo[]>;
  getMemo(id: number): Promise<Memo | null>;
  createMemo(input: MemoInput): Promise<Memo>;
  setMemoPinned(id: number, pinned: boolean): Promise<void>;
  deleteMemo(id: number): Promise<void>;
  /** 공지사항 칸(kind)이 준비됐는지 (migration 005) */
  memoKindsReady(): Promise<boolean>;

  // 설정 (관리자 코드 해시 등)
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
}

/**
 * 방과후 수업 칸: 반 없이 대상이 '방과후'로 시작한다 (예: "방과후", "방과후 · 김코딩 강사").
 * 특별실이 있으면 반 수업처럼 매주 예약이 생긴다.
 */
export const AFTER_SCHOOL = "방과후";
export function isAfterSchool(s: Pick<ScheduleInput, "classId" | "target">): boolean {
  return s.classId === null && (s.target ?? "").replace(/\s/g, "").startsWith(AFTER_SCHOOL);
}
/**
 * 방과후 칸의 대상 칸에는 강사와 대상 학년을 같이 적는다.
 * "방과후 · 김코딩 강사 / 3~6학년" (강사 없으면 "방과후 / 3~6학년")
 */
function afterSchoolParts(target: string): { instructor: string; grade: string } {
  const rest = target.replace(/^\s*방과후\s*[·:\-]?\s*/, "");
  const i = rest.indexOf("/");
  return i < 0 ? { instructor: rest.trim(), grade: "" } : { instructor: rest.slice(0, i).trim(), grade: rest.slice(i + 1).trim() };
}
/** 방과후 칸의 강사 이름 ("방과후 · 김코딩 강사 / 3~6학년" → "김코딩 강사") */
export function afterSchoolInstructor(target: string): string {
  return afterSchoolParts(target).instructor;
}
/** 방과후 칸의 대상 학년 ("방과후 · 김코딩 강사 / 3~6학년" → "3~6학년") */
export function afterSchoolGrade(target: string): string {
  return afterSchoolParts(target).grade;
}
/** 강사·대상 칸 글자 수 (대상 칸 전체가 30자 안에 들어가게) */
export const AFTER_INSTRUCTOR_MAX = 12;
export const AFTER_GRADE_MAX = 9;
export function afterSchoolTarget(instructor: string, grade = ""): string {
  const t = instructor.replace(/\//g, " ").trim();
  const g = grade.replace(/\//g, " ").trim().slice(0, AFTER_GRADE_MAX);
  const head = t ? `${AFTER_SCHOOL} · ${t}` : AFTER_SCHOOL;
  if (!g) return head.slice(0, 30);
  return `${head.slice(0, 30 - g.length - 3)} / ${g}`;
}
/** 화면에 보일 한 줄: "3~6학년 · 김코딩 강사" */
export function afterSchoolWho(target: string): string {
  const { instructor, grade } = afterSchoolParts(target);
  return [grade, instructor].filter(Boolean).join(" · ");
}

/** 특별실을 실제로 차지하는 칸인지 (겹침 검사·매주 예약 대상): 반 수업 또는 방과후 + 특별실 */
export function isRoomLesson(s: Pick<ScheduleInput, "classId" | "roomId"> & { target?: string }): boolean {
  if (s.roomId === null) return false;
  return s.classId !== null || isAfterSchool({ classId: s.classId, target: s.target ?? "" });
}

/** "4-1 김예린" → "4-1 과학 전담" (표시 이름 40자 제한) */
export function relabel(label: string, oldName: string, newName: string): string {
  return label.split(oldName).join(newName).slice(0, 40) || newName.slice(0, 40);
}

export const DEFAULT_ROOMS = ["체육관", "시청각실", "컴퓨터실", "과학실", "음악실", "놀이실", "민원 면담실"];

export const DEFAULT_PERIODS: Period[] = [
  { no: 1, label: "1교시", startTime: "09:00", endTime: "09:40" },
  { no: 2, label: "2교시", startTime: "09:50", endTime: "10:30" },
  { no: 3, label: "3교시", startTime: "10:40", endTime: "11:20" },
  { no: 4, label: "4교시", startTime: "11:30", endTime: "12:10" },
  { no: 5, label: "5교시", startTime: "13:00", endTime: "13:40" },
  { no: 6, label: "6교시", startTime: "13:50", endTime: "14:30" },
  { no: 7, label: "7교시", startTime: "14:40", endTime: "15:20" },
];

/**
 * 상태 전이 규칙.
 * 예약 시간 안의 '예약됨'은 화면에서 자동으로 '사용 중'으로 보이므로,
 * 종료·미사용은 예약됨/사용 중 어느 쪽에서도 누를 수 있다.
 */
export const TRANSITIONS: Record<StatusAction, { from: Reservation["status"][]; to: Reservation["status"] }> = {
  start: { from: ["reserved"], to: "in_use" },
  unused: { from: ["reserved", "in_use"], to: "unused" },
  end: { from: ["reserved", "in_use"], to: "done" },
};

/**
 * 시간 겹침 검사에 포함하는 상태. '미사용'과 '사용 완료'는 그 시간이 비었다는 뜻이라
 * 다른 교사가 같은 시간(남은 시간)을 새로 예약할 수 있다.
 */
export const BLOCKING: Reservation["status"][] = ["reserved", "in_use"];

export function statusPatchFor(action: StatusAction, nowIso: string): ReservationPatch {
  const patch: ReservationPatch = { status: TRANSITIONS[action].to };
  if (action === "start") {
    patch.actualStartAt = nowIso;
    patch.confirmedAt = nowIso;
  }
  if (action === "end") patch.actualEndAt = nowIso;
  return patch;
}
