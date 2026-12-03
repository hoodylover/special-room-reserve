import "server-only";
import { hashCode, newTeacherCode } from "./auth";
import { getStore } from "./store";
import { DuplicateError } from "./types";
import type { SchoolLevel } from "./teacherFile";

/**
 * 교사 가입 신청 → 관리자 승인
 * - 새 표를 만들지 않고 app_settings에 JSON으로 둔다 (신청은 몇 건뿐이라 충분).
 * - 신청할 때 앱이 6자리 코드를 만들어 신청한 선생님께 한 번 보여 준다. 승인되면 그 코드로 바로 들어온다.
 *   (코드를 직접 정하게 하면 '이미 쓰는 코드' 안내로 남의 코드를 알아낼 수 있어서)
 */

const REQUESTS_KEY = "teacher_requests";
const OPEN_KEY = "teacher_signup";
export const MAX_PENDING = 30;
export const NOTE_MAX = 40;

export type { SchoolLevel };

export interface SignupRequest {
  id: string;
  name: string;
  schoolLevel: SchoolLevel | null;
  note: string; // 하는 일 (예: 5-1 담임, 과학 전담)
  codeHash: string;
  createdAt: string;
}

export async function signupOpen(): Promise<boolean> {
  return (await getStore().getSetting(OPEN_KEY)) !== "off"; // 기본은 켜짐
}

export async function setSignupOpen(open: boolean) {
  await getStore().setSetting(OPEN_KEY, open ? "on" : "off");
}

export async function listRequests(): Promise<SignupRequest[]> {
  const raw = await getStore().getSetting(REQUESTS_KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as SignupRequest[];
    return Array.isArray(list) ? list.filter((r) => r && typeof r.id === "string" && typeof r.codeHash === "string") : [];
  } catch {
    return [];
  }
}

async function saveRequests(list: SignupRequest[]) {
  await getStore().setSetting(REQUESTS_KEY, JSON.stringify(list));
}

export async function findRequestByCode(code: string): Promise<SignupRequest | null> {
  const h = hashCode(code);
  return (await listRequests()).find((r) => r.codeHash === h) ?? null;
}

export class SignupError extends Error {}

/** 신청 저장. 신청한 선생님께 보여 줄 코드를 돌려준다. */
export async function createRequest(input: { name: string; schoolLevel: SchoolLevel | null; note: string }): Promise<string> {
  if (!(await signupOpen())) throw new SignupError("지금은 가입 신청을 받지 않아요. 관리자에게 코드를 받아 주세요.");
  const list = await listRequests();
  if (list.length >= MAX_PENDING) throw new SignupError("승인을 기다리는 신청이 많아요. 관리자에게 먼저 확인해 달라고 말씀해 주세요.");
  if (list.some((r) => r.name === input.name)) {
    throw new SignupError("같은 이름으로 이미 신청했어요. 관리자 승인을 기다려 주세요. 코드를 잃어버렸다면 관리자에게 말씀해 주세요.");
  }
  const teachers = await getStore().listTeachers();
  if (teachers.some((t) => t.name === input.name)) {
    throw new SignupError("이미 등록된 이름이에요. 코드를 잊었다면 관리자에게 새 코드를 받아 주세요.");
  }
  const store = getStore();
  for (let i = 0; i < 8; i++) {
    const code = newTeacherCode();
    const h = hashCode(code);
    if (list.some((r) => r.codeHash === h)) continue;
    if (await store.findTeacherByCodeHash(h)) continue;
    list.push({
      id: crypto.randomUUID(),
      name: input.name,
      schoolLevel: input.schoolLevel,
      note: input.note,
      codeHash: h,
      createdAt: new Date().toISOString(),
    });
    await saveRequests(list);
    return code;
  }
  throw new SignupError("코드를 만들지 못했어요. 다시 시도해 주세요.");
}

/** 승인: 신청한 코드 그대로 교사로 만든다. 이름·학교급은 관리자가 고쳐서 승인할 수 있다. */
export async function approveRequest(id: string, patch: { name?: string; schoolLevel?: SchoolLevel | null }) {
  const list = await listRequests();
  const r = list.find((x) => x.id === id);
  if (!r) throw new SignupError("이미 처리된 신청이에요.");
  const name = patch.name?.trim() || r.name;
  const schoolLevel = patch.schoolLevel !== undefined ? patch.schoolLevel : r.schoolLevel;
  try {
    await getStore().createTeacher(name, r.codeHash, { schoolLevel });
  } catch (err) {
    if (err instanceof DuplicateError) {
      throw new SignupError("신청 코드가 다른 교사와 겹쳐요. 거절한 뒤 그 선생님을 직접 추가해 주세요.");
    }
    throw err;
  }
  await saveRequests((await listRequests()).filter((x) => x.id !== id));
  return name;
}

export async function rejectRequest(id: string) {
  await saveRequests((await listRequests()).filter((x) => x.id !== id));
}
