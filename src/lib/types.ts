export type ReservationStatus = "reserved" | "in_use" | "done" | "unused";
export type ReservationSource = "manual" | "timetable" | "walkin";

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  reserved: "예약됨",
  in_use: "사용 중",
  done: "사용 완료",
  unused: "미사용",
};

/** 특별실 */
export interface Room {
  id: number;
  name: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 교사. 코드는 해시로만 저장한다. */
export interface Teacher {
  id: number;
  name: string;
  schoolLevel?: "elem" | "mid" | null; // 초등·중등 선생님 (teachers.school_level). 없으면 담임 반·시간표로 짐작
  createdAt: string;
  /** 학교급: 초등(elem)·중등(mid). null이면 모름 (담임 반·시간표로 짐작) */
  schoolLevel?: "elem" | "mid" | null;
  /** 최고 관리자가 준 관리자 권한 */
  isAdmin?: boolean;
}

/** 반 */
export interface SchoolClass {
  id: number;
  name: string;
  teacherId: number | null; // 담임
}

/** 교시 */
export interface Period {
  no: number;
  label: string;
  startTime: string;
  endTime: string;
}

/**
 * 기초 시간표 한 칸 (매주 반복).
 * - 반 + 특별실: 그 날짜에 예약이 자동으로 생겨요.
 * - 반 + 교실(특별실 없음): 예약은 없고 "지금 전담 수업"에만 보여요.
 * - 반 없이 대상만 (예: 3·4학년, 중등): 우선 배정 안내. 예약은 만들지 않아요.
 */
export interface Schedule {
  id: number;
  classId: number | null;
  roomId: number | null; // 비어 있으면 특별실이 아닌 곳 (교실 등)
  teacherId: number | null; // 비어 있으면 담임
  weekday: number; // 1=월 … 5=금
  startTime: string;
  endTime: string;
  note: string; // 과목·활동
  target: string; // 반이 없을 때 대상 (예: 3·4학년, 중등)
  place: string; // 특별실이 아닐 때 장소 (예: 교실)
}

export type ScheduleInput = Omit<Schedule, "id">;

/** 메모 패드 한 장 */
export type MemoColor = "yellow" | "pink" | "green" | "blue";
export const MEMO_COLORS: MemoColor[] = ["yellow", "pink", "green", "blue"];
/** 공유 사항 종류: 공유 메모(메모지) / 공지사항 */
export type MemoKind = "memo" | "notice";
export const MEMO_KIND_LABEL: Record<MemoKind, string> = { memo: "공유 메모", notice: "공지사항" };
export interface Memo {
  id: number;
  kind: MemoKind;
  body: string;
  author: string;
  teacherId: number | null;
  color: MemoColor;
  pinned: boolean;
  roomId: number | null;
  createdAt: string;
}
export type MemoInput = Pick<Memo, "kind" | "body" | "author" | "teacherId" | "color" | "roomId">;

/** 예약 및 사용 기록 */
export interface Reservation {
  id: number;
  roomId: number;
  useDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  purpose: string;
  roleLabel: string; // 화면에 보이는 이름 (반·교사)
  status: ReservationStatus;
  actualStartAt: string | null; // ISO
  actualEndAt: string | null; // ISO
  teacherId: number | null;
  classId: number | null;
  scheduleId: number | null;
  source: ReservationSource;
  confirmedAt: string | null; // 실제 사용 확인 시각
  checkinMisses: number; // 사용 확인 무응답 횟수
  releasedReason: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReservationInput {
  roomId: number;
  useDate: string;
  startTime: string;
  endTime: string;
  purpose: string;
  roleLabel: string;
  teacherId?: number | null;
  classId?: number | null;
  scheduleId?: number | null;
  source?: ReservationSource;
  status?: ReservationStatus;
  actualStartAt?: string | null;
  confirmedAt?: string | null;
}

export type ReservationPatch = Partial<
  Pick<
    Reservation,
    | "roomId"
    | "useDate"
    | "startTime"
    | "endTime"
    | "purpose"
    | "roleLabel"
    | "status"
    | "actualStartAt"
    | "actualEndAt"
    | "confirmedAt"
    | "checkinMisses"
    | "releasedReason"
  >
>;

export type StatusAction = "start" | "unused" | "end";

export class ConflictError extends Error {
  constructor(message = "같은 특별실에 시간이 겹치는 예약이 있어요.") {
    super(message);
    this.name = "ConflictError";
  }
}

/** 새 SQL(migration)을 아직 실행하지 않아 DB에 칸이 없다 */
export class MissingColumnError extends Error {
  constructor(message = "DB에 새 칸이 아직 없어요. 관리 화면 안내대로 SQL을 먼저 실행해 주세요.") {
    super(message);
    this.name = "MissingColumnError";
  }
}

export class DuplicateError extends Error {
  constructor(message = "이미 있는 항목이에요.") {
    super(message);
    this.name = "DuplicateError";
  }
}

export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "예약을 찾을 수 없어요. 이미 삭제되었을 수 있어요.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class AuthError extends Error {
  constructor(message = "이 예약을 바꿀 권한이 없어요. 예약한 선생님의 코드가 필요해요.") {
    super(message);
    this.name = "AuthError";
  }
}
