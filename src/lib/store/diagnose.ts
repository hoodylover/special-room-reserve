/**
 * 저장소 연결 오류를 교사·관리자가 이해할 수 있는 안내로 바꾼다.
 * 비밀값(키)은 절대 화면에 내보내지 않는다.
 */
export interface SetupProblem {
  title: string;
  steps: string[];
  code: string;
}

function textOf(err: unknown): { code: string; message: string } {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; message?: unknown; cause?: unknown };
    const cause = e.cause as { code?: unknown; message?: unknown } | undefined;
    return {
      code: String(e.code ?? cause?.code ?? ""),
      message: `${String(e.message ?? "")} ${String(cause?.message ?? "")}`,
    };
  }
  return { code: "", message: String(err) };
}

export function diagnose(err: unknown): SetupProblem {
  const { code, message } = textOf(err);
  const m = message.toLowerCase();

  if (code === "PGRST205" || code === "42P01" || m.includes("could not find the table") || m.includes("does not exist")) {
    return {
      code: code || "TABLE_MISSING",
      title: "Supabase에 테이블이 아직 없어요.",
      steps: [
        "Supabase 대시보드에서 이 앱에 연결한 프로젝트를 열어요.",
        "왼쪽 메뉴 SQL Editor → New query를 누르고, 저장소의 supabase/schema.sql 내용을 전부 붙여넣어 Run을 눌러요.",
        "Table Editor에 rooms, reservations 테이블이 보이면 이 페이지를 새로 고쳐요.",
      ],
    };
  }
  if (code === "42501" || m.includes("permission denied")) {
    return {
      code: code || "PERMISSION",
      title: "Supabase 테이블에 접근 권한이 없어요.",
      steps: [
        "저장소의 최신 supabase/schema.sql을 SQL Editor에서 한 번 더 실행해요. 여러 번 실행해도 안전해요.",
        "그래도 같으면 Project Settings → Data API에서 public 스키마가 노출되어 있는지 확인해요.",
      ],
    };
  }
  if (m.includes("invalid api key") || m.includes("no api key") || code === "401" || m.includes("jwt")) {
    return {
      code: code || "INVALID_KEY",
      title: "Supabase 키가 맞지 않아요.",
      steps: [
        "Supabase Project Settings → API Keys에서 Publishable key(sb_publishable_…) 또는 legacy anon key를 다시 복사해요.",
        "Vercel → 프로젝트 → Settings → Environment Variables의 SUPABASE_ANON_KEY 값을 앞뒤 공백 없이 바꿔요.",
        "Deployments에서 가장 최근 배포의 ⋯ → Redeploy를 눌러요. 환경변수는 다시 배포해야 반영돼요.",
      ],
    };
  }
  if (
    m.includes("fetch failed") ||
    m.includes("enotfound") ||
    m.includes("invalid url") ||
    m.includes("invalid supabaseurl") ||
    code === "ENOTFOUND"
  ) {
    return {
      code: code || "URL",
      title: "Supabase 주소(SUPABASE_URL)에 연결할 수 없어요.",
      steps: [
        "Supabase Project Settings → API(또는 Data API)에서 Project URL을 복사해요. https://xxxx.supabase.co 형태예요.",
        "Vercel 환경변수 SUPABASE_URL에 그 주소를 넣고 Redeploy해요.",
        "Supabase 무료 프로젝트가 일시 중지(Paused)되어 있으면 대시보드에서 Restore를 눌러요.",
      ],
    };
  }
  return {
    code: code || "UNKNOWN",
    title: "데이터를 불러오지 못했어요.",
    steps: [
      "잠시 뒤 새로 고쳐 보세요.",
      "계속되면 Vercel → 프로젝트 → Logs에서 빨간 오류 줄의 내용을 확인해 주세요.",
    ],
  };
}
