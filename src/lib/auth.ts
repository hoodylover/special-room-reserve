import "server-only";
import { createHash, randomInt } from "crypto";
import { cookies } from "next/headers";
import { getStore } from "./store";
import type { Reservation, Teacher } from "./types";

const TEACHER_COOKIE = "sr_teacher";
const ADMIN_COOKIE = "sr_admin";
const ADMIN_KEY = "admin_code_hash";
const MAX_AGE = 60 * 60 * 24 * 180; // 180일

/** 코드 해시. CODE_PEPPER를 정하면 DB가 새어도 코드를 맞히기 어려워요. */
export function hashCode(code: string): string {
  const pepper = process.env.CODE_PEPPER ?? "special-room-reserve";
  return createHash("sha256").update(`${pepper}:${code.trim()}`).digest("hex");
}

export function newTeacherCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export interface Actor {
  teacher: Teacher | null;
  /** 관리 화면을 쓸 수 있음: 최고 관리자(관리자 코드) 또는 관리자 권한을 받은 교사 */
  isAdmin: boolean;
  /** 최고 관리자 (관리자 코드로 들어옴). 관리자 권한 주기·회수는 최고 관리자만 */
  isOwner?: boolean;
}

export async function adminConfigured(): Promise<boolean> {
  if (process.env.ADMIN_CODE) return true;
  return Boolean(await getStore().getSetting(ADMIN_KEY));
}

async function adminHash(): Promise<string | null> {
  if (process.env.ADMIN_CODE) return hashCode(process.env.ADMIN_CODE);
  return getStore().getSetting(ADMIN_KEY);
}

export async function setAdminCode(code: string) {
  await getStore().setSetting(ADMIN_KEY, hashCode(code));
}

export async function isAdminCode(code: string): Promise<boolean> {
  const h = await adminHash();
  return Boolean(h && code && hashCode(code) === h);
}

/** 코드(교사 또는 관리자)로 사람 찾기. 특별실 화면처럼 여럿이 쓰는 기기에서 쓴다. */
export async function actorFromCode(code: string): Promise<Actor | null> {
  const c = code.trim();
  if (!c) return null;
  if (await isAdminCode(c)) return { teacher: null, isAdmin: true, isOwner: true };
  const teacher = await getStore().findTeacherByCodeHash(hashCode(c));
  return teacher ? { teacher, isAdmin: Boolean(teacher.isAdmin), isOwner: false } : null;
}

/** 이 브라우저에 로그인된 사람 */
export async function currentActor(): Promise<Actor> {
  const jar = await cookies();
  const t = jar.get(TEACHER_COOKIE)?.value;
  const a = jar.get(ADMIN_COOKIE)?.value;
  const [teacher, adminH] = await Promise.all([
    t ? getStore().findTeacherByCodeHash(t) : Promise.resolve(null),
    a ? adminHash() : Promise.resolve(null),
  ]);
  const isOwner = Boolean(a && adminH && a === adminH);
  return { teacher, isAdmin: isOwner || Boolean(teacher?.isAdmin), isOwner };
}

export async function signInTeacher(code: string): Promise<Teacher | null> {
  const teacher = await getStore().findTeacherByCodeHash(hashCode(code));
  if (!teacher) return null;
  (await cookies()).set(TEACHER_COOKIE, hashCode(code), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MAX_AGE,
    path: "/",
  });
  return teacher;
}

export async function signInAdmin(code: string): Promise<boolean> {
  if (!(await isAdminCode(code))) return false;
  (await cookies()).set(ADMIN_COOKIE, hashCode(code), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
    path: "/",
  });
  return true;
}

export async function signOut() {
  const jar = await cookies();
  jar.delete(TEACHER_COOKIE);
  jar.delete(ADMIN_COOKIE);
}

/** 예약을 바꿀 수 있는지: 관리자, 예약한 교사, 또는 주인 없는 예전 예약이면 로그인한 교사 누구나 */
export function canManage(r: Pick<Reservation, "teacherId">, actor: Actor | null): boolean {
  if (!actor) return false;
  if (actor.isAdmin) return true;
  if (!actor.teacher) return false;
  return r.teacherId === null || r.teacherId === actor.teacher.id;
}

export function actorLabel(actor: Actor): string {
  return actor.teacher?.name ?? (actor.isAdmin ? "관리자" : "");
}
