import Link from "next/link";
import { redirect } from "next/navigation";
import { SetupNotice } from "@/components/SetupNotice";
import { currentActor } from "@/lib/auth";
import { aiConfigured } from "@/lib/captureAi";
import { load } from "@/lib/store/load";
import { CaptureForm } from "./CaptureForm";

export const dynamic = "force-dynamic";
// Claude가 사진을 읽는 데 수십 초 걸릴 수 있어요
export const maxDuration = 120;

export default async function CapturePage() {
  const loaded = await load(async () => (await currentActor()).isAdmin);
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  if (!loaded.data) redirect("/admin");
  const ready = aiConfigured();

  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">캡처로 시간표 넣기</h1>
        <Link href="/admin/import" className="btn-sm text-slate-600 ring-1 ring-slate-200">
          ← 파일로 넣기
        </Link>
      </div>
      <p className="text-sm text-slate-600">
        이지에듀 같은 학교 프로그램 화면이나 전담 시간표를 캡처해 올리면, Claude가 읽고 줄마다 넣을지 뺄지 제안해요.
        확인하고 고른 줄만 기초 시간표에 더해요. 지금 시간표는 지우지 않아요.
      </p>
      {!ready && (
        <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <b className="block">아직 Claude API 키가 없어요.</b>
          Vercel 프로젝트 설정 → Environment Variables에 <code>ANTHROPIC_API_KEY</code>를 넣고 다시 배포하면 쓸 수 있어요.
        </div>
      )}
      <CaptureForm ready={ready} />
    </main>
  );
}
