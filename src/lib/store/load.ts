import "server-only";
import { diagnose, type SetupProblem } from "./diagnose";
import { getStore, missingSupabaseOnServerless } from "./index";
import type { Store } from "./types";

export type Loaded<T> = { ok: true; data: T } | { ok: false; problem: SetupProblem };

/** 페이지 데이터를 불러오고, 설정 문제면 화면을 깨뜨리지 않고 안내로 바꾼다. */
export async function load<T>(fn: (store: Store) => Promise<T>): Promise<Loaded<T>> {
  if (missingSupabaseOnServerless()) {
    return {
      ok: false,
      problem: {
        code: "ENV_MISSING",
        title: "Supabase 환경변수가 이 배포에 없어요.",
        steps: [
          "Vercel → 프로젝트 → Settings → Environment Variables에 SUPABASE_URL과 SUPABASE_ANON_KEY가 있는지, 이름 철자가 정확한지 확인해요.",
          "각 변수의 Environment에 Production이 체크되어 있는지 확인해요.",
          "Deployments에서 가장 최근 배포의 ⋯ → Redeploy를 눌러요. 환경변수는 다시 배포해야 반영돼요.",
        ],
      },
    };
  }
  try {
    return { ok: true, data: await fn(getStore()) };
  } catch (err) {
    console.error("[store]", err);
    return { ok: false, problem: diagnose(err) };
  }
}
