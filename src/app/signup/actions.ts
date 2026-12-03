"use server";

import { revalidatePath } from "next/cache";
import { NOTE_MAX, SignupError, createRequest } from "@/lib/signup";
import { parseSchoolLevel } from "@/lib/teacherFile";

export interface SignupState {
  error?: string;
  done?: { name: string; code: string };
}

export async function requestSignup(_prev: SignupState, form: FormData): Promise<SignupState> {
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  const schoolLevel = parseSchoolLevel(String(form.get("schoolLevel") ?? ""));
  const note = String(form.get("note") ?? "").trim().slice(0, NOTE_MAX);
  if (!name) return { error: "이름을 적어 주세요." };
  if (!schoolLevel) return { error: "초등인지 중등인지 골라 주세요." };
  try {
    const code = await createRequest({ name, schoolLevel, note });
    revalidatePath("/admin");
    return { done: { name, code } };
  } catch (err) {
    if (err instanceof SignupError) return { error: err.message };
    console.error("[signup]", err);
    return { error: "신청하지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  }
}
