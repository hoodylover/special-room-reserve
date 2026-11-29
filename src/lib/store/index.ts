import "server-only";
import { fileStore } from "./file";
import { createSupabaseStore } from "./supabase";
import type { Store } from "./types";

let store: Store | null = null;

/** 흔한 입력 실수 정리: 앞뒤 공백, 끝의 / 나 /rest/v1 */
function cleanUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
}

function supabaseEnv() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  return url && key ? { url: cleanUrl(url), key } : null;
}

export function isUsingSupabase(): boolean {
  return supabaseEnv() !== null;
}

/** 배포 환경인데 Supabase 설정이 없으면 파일 저장(서버리스에서 동작 안 함) 대신 안내를 띄운다. */
export function missingSupabaseOnServerless(): boolean {
  return !isUsingSupabase() && Boolean(process.env.VERCEL);
}

export function getStore(): Store {
  if (store) return store;
  const env = supabaseEnv();
  store = env ? createSupabaseStore(env.url, env.key) : fileStore;
  return store;
}
