import Link from "next/link";
import { SetupNotice } from "@/components/SetupNotice";
import { AfterSchoolForm } from "@/components/AfterSchoolForm";
import { PeriodTimes } from "@/components/PeriodTimes";
import { afterSubjects, chipLabel, timeChips } from "@/lib/afterSchool";
import { adminConfigured, currentActor } from "@/lib/auth";
import { CALENDAR_KIND_LABEL, getCalendar, rangeLabel } from "@/lib/calendar";
import { CHECK_MODE_LABEL, CHECK_MODES, NO_SHOW_CHOICES, getCheckinSettings, modeOf } from "@/lib/checkin";
import { todayInSeoul } from "@/lib/time";
import { SCHOOL_MODES, SCHOOL_MODE_LABEL, afterSchoolSlots, afterSlotLabel, getSchoolSettings, sharedRooms } from "@/lib/school";
import { isAfterSchool } from "@/lib/store/types";
import { load } from "@/lib/store/load";
import {
  addCalendarEvent,
  addClasses,
  deleteCalendarEvent,
  saveTermEnd,
  addRooms,
  deleteAfterSchool,
  deleteClass,
  deleteRoom,
  deleteTeacher,
  renameTeacher,
  renameRoom,
  saveAfterTimes,
  saveCheckin,
  saveShared,
  savePeriods,
  setClassTeacher,
  setTeacherAdmin,
  setTeacherLevel,
  saveSignupOpen,
  approveSignup,
  rejectSignup,
} from "./actions";
import { listRequests, signupOpen } from "@/lib/signup";
import { SCHOOL_LEVEL_LABEL } from "@/lib/teacherFile";
import { SubmitButton } from "@/components/SubmitButton";
import { AdminLoginForm, ReissueButton, SetupForm, TeacherAdder } from "./forms";

export const dynamic = "force-dynamic";

/* 목록 한 줄: [입력칸][저장] ··· [다른 버튼][삭제], 좁으면 오른쪽 버튼들이 아랫줄로 */
const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5";
const ROW_FORM = "flex min-w-[15rem] flex-1 items-center gap-2";
const ROW_INPUT = "field h-9 min-w-0 flex-1 py-0";
const ROW_ACTIONS = "ml-auto flex items-center gap-1";
const SAVE = "btn-sm btn-outline min-w-[5.5rem]";
const DEL = "btn-sm min-w-[4.5rem] text-rose-700 hover:bg-rose-50";

function Card({ id, title, step, children }: { id: string; title: string; step?: number; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-lg font-bold">
        {step && <span className="mr-2 text-blue-700">{step}.</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function AdminPage() {
  const loaded = await load(async (store) => {
    const [configured, actor] = await Promise.all([adminConfigured(), currentActor()]);
    if (!configured || !actor.isAdmin) return { configured, isAdmin: false as const };
    const [rooms, teachers, classes, periods, schedules, checkin, school, calendar, requests, signup, extras] = await Promise.all([
      store.listRooms(),
      store.listTeachers(),
      store.listClasses(),
      store.listPeriods(),
      store.listSchedules(),
      getCheckinSettings(),
      getSchoolSettings(),
      getCalendar(),
      listRequests(),
      signupOpen(),
      store.hasTeacherExtras(),
    ]);
    return {
      configured,
      isAdmin: true as const,
      isOwner: Boolean(actor.isOwner),
      rooms,
      teachers,
      classes,
      periods,
      schedules,
      checkin,
      school,
      calendar,
      requests,
      signup,
      extras,
    };
  });
  if (!loaded.ok) return <SetupNotice problem={loaded.problem} />;
  const d = loaded.data;

  if (!d.configured) {
    return (
      <main className="mx-auto max-w-sm space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">처음 설정</h1>
        <p className="text-sm text-slate-600">
          관리자 코드를 먼저 정해요. 이 코드로 특별실, 교사, 반, 시간표를 관리하고, 어떤 예약이든 고칠 수 있어요.
        </p>
        <SetupForm />
      </main>
    );
  }
  if (!d.isAdmin) {
    return (
      <main className="mx-auto max-w-sm space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight">관리</h1>

        <AdminLoginForm />
        <p className="text-xs text-slate-500">
          최고 관리자에게 관리자 권한을 받은 선생님은 관리자 코드 없이 <Link href="/login?next=/admin" className="font-semibold text-blue-700">교사 코드로 들어오면</Link> 이 화면을 쓸 수 있어요.
        </p>
      </main>
    );
  }

  const { rooms, teachers, classes, periods, schedules, checkin, school, calendar, requests, signup, extras, isOwner } = d;
  const admins = teachers.filter((t) => t.isAdmin);
  const today = todayInSeoul();
  const futureEvents = calendar.events.filter((e) => e.to >= today);
  const pastEvents = calendar.events.length - futureEvents.length;
  const sharedIds = new Set(sharedRooms(school, rooms).map((r) => r.id));
  const steps = [
    { ok: rooms.length > 0, text: `특별실 ${rooms.length}개`, href: "#rooms" },
    { ok: teachers.length > 0, text: `교사 ${teachers.length}명`, href: "#teachers" },
    { ok: classes.length > 0, text: `반 ${classes.length}개`, href: "#classes" },
    { ok: periods.length > 0, text: `시정 ${periods.length}교시`, href: "#periods" },
    { ok: schedules.length > 0, text: `시간표 ${schedules.length}칸`, href: "/admin/timetable" },
  ];
  // 중등 모드면 periods 테이블에 중등 시정이 있으므로, 초등 칸에는 보관해 둔 초등 시정을 보여 준다
  const elemList = school.mode === "mid" ? (school.elemSaved ?? []) : periods;
  const periodRows = Array.from({ length: 10 }, (_, i) => elemList.find((p) => p.no === i + 1) ?? null);
  // 방과후 시간: 정한 적 없으면 기본값을 첫 줄에 보여 준다
  const afterSlots = afterSchoolSlots(school, periods);
  const afterRows = Array.from({ length: 4 }, (_, i) => afterSlots[i] ?? null);
  const afterLessons = schedules.filter(isAfterSchool);
  const subjects = afterSubjects(schedules);
  const chips = timeChips(periods, afterSlots);

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight">관리</h1>

      {!extras && (
        <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-300">
          <b className="block">교사 학교급·관리자 권한을 쓰려면 SQL을 한 번 실행해 주세요.</b>
          Supabase → SQL Editor에 저장소의 <code>supabase/migrations/006_teacher_level_admin.sql</code> 내용을 붙여넣고 Run을 눌러요. 그 전에도 교사 등록과 가입 승인은 돼요.
        </div>
      )}

      {requests.length > 0 && (
        <a href="#signup" className="block rounded-2xl bg-amber-100 p-4 font-bold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200">
          승인을 기다리는 가입 신청 {requests.length}건 →
        </a>
      )}

      {schedules.length === 0 && (
        <Link href="/admin/import" className="block rounded-2xl bg-blue-700 p-4 text-white shadow-sm hover:bg-blue-800">
          <b className="block text-lg">엑셀 파일 하나로 한 번에 세팅하기 →</b>
          <span className="text-sm">특별실, 반, 전담 교사, 기초 시간표를 양식 파일로 올려요.</span>
        </Link>
      )}

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s.href}>
            <a
              href={s.href}
              className={`block rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${
                s.ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-white text-slate-600 ring-slate-200"
              }`}
            >
              {s.ok ? "✓" : `${i + 1}.`} {s.text}
            </a>
          </li>
        ))}
      </ol>

      <Card id="rooms" title="특별실" step={1}>
        <ul className="divide-y divide-slate-100">
          {rooms.map((r) => (
            <li key={r.id} className={ROW}>
              <form action={renameRoom} className={ROW_FORM}>
                <input type="hidden" name="id" value={r.id} />
                <input name="name" defaultValue={r.name} className={ROW_INPUT} aria-label="특별실 이름" />
                <SubmitButton className={SAVE}>저장</SubmitButton>
              </form>
              <div className={ROW_ACTIONS}>
                {/* 새로 불러오기(전체 페이지)로 열어서 꾸밈 파일이 늘 새로 붙게 */}
                <a href={`/rooms/${r.id}?kiosk=1`} className="btn-sm text-blue-700 hover:bg-blue-50">
                  태블릿 화면
                </a>
                <form action={deleteRoom}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton className={DEL} pendingText="삭제 중" doneText={null}>
                    삭제
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
        <form action={addRooms} className="flex items-center gap-2">
          <input name="names" placeholder="새 특별실 (쉼표로 여러 개)" className="field" />
          <SubmitButton className="btn-primary min-w-20" pendingText="추가 중" doneText="추가됨">
            추가
          </SubmitButton>
        </form>
        <p className="text-xs text-slate-500">
          &lsquo;태블릿 화면&rsquo; 주소를 특별실 앞 태블릿이나 특별실 PC 브라우저에 띄워 두면, 지나가던 선생님이 코드를 눌러 바로 쓸 수 있어요.
        </p>
      </Card>

      <Card id="teachers" title="교사와 교사 코드" step={2}>
        <p className="text-sm text-slate-600">
          교사마다 6자리 코드가 생겨요. 선생님은 이 코드로 들어와 자기 예약만 고치거나 취소할 수 있어요.
        </p>
        <Link href="/admin/teachers" className="block rounded-xl bg-blue-700 p-3 text-white hover:bg-blue-800">
          <b className="block">양식 파일로 한꺼번에 등록 →</b>
          <span className="text-sm">엑셀에 이름·학교급·담임 반을 적어 올리면 코드가 한 번에 만들어져요.</span>
        </Link>
        <details className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">몇 명만 직접 추가하기</summary>
          <div className="mt-2">
            <TeacherAdder />
          </div>
        </details>
        <p className="text-xs text-slate-500">
          개인정보가 걱정되면 실명 대신 &lsquo;과학 전담&rsquo;, &lsquo;5-1 담임&rsquo;처럼 바꿔 저장해도 돼요. 시간표, 지금 전담 수업, 이미 만든 예약에 모두 반영돼요.
          교사 코드는 그대로예요. 예전 시간표 파일을 다시 올리면 파일 속 이름으로 교사가 새로 생기니, 파일 속 이름도 같이 바꿔 주세요.
          학교급을 정해 두면 그 선생님이 들어왔을 때 초등·중등 화면이 알맞게 먼저 보여요.
        </p>
        <ul className="divide-y divide-slate-100">
          {teachers.map((t) => {
            const locked = Boolean(t.isAdmin) && !isOwner;
            return (
              <li key={t.id} className={ROW}>
                <form action={renameTeacher} className={ROW_FORM}>
                  <input type="hidden" name="id" value={t.id} />
                  <input name="name" defaultValue={t.name} maxLength={40} className={ROW_INPUT} aria-label="교사 이름" disabled={locked} />
                  {!locked && <SubmitButton className={SAVE}>저장</SubmitButton>}
                </form>
                <div className={ROW_ACTIONS}>
                  {t.isAdmin && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">관리자</span>}
                  {extras && (
                    <form action={setTeacherLevel} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={t.id} />
                      <select
                        name="schoolLevel"
                        defaultValue={t.schoolLevel ?? ""}
                        className="field h-9 w-24 py-0 text-sm"
                        aria-label={`${t.name} 학교급`}
                      >
                        <option value="">학교급?</option>
                        <option value="elem">초등</option>
                        <option value="mid">중등</option>
                      </select>
                      <SubmitButton className="btn-sm btn-outline" pendingText="…" doneText="✓">
                        저장
                      </SubmitButton>
                    </form>
                  )}
                  {!locked && <ReissueButton id={t.id} name={t.name} />}
                  {!locked && (
                    <form action={deleteTeacher}>
                      <input type="hidden" name="id" value={t.id} />
                      <SubmitButton className={DEL} pendingText="삭제 중" doneText={null}>
                        삭제
                      </SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card id="signup" title="교사 가입 신청">
        <form action={saveSignupOpen} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="open" value={signup ? "0" : "1"} />
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${signup ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
            {signup ? "신청 받는 중" : "신청 닫힘"}
          </span>
          <SubmitButton className="btn-sm btn-outline" pendingText="바꾸는 중" doneText={null}>
            {signup ? "신청 닫기" : "신청 받기"}
          </SubmitButton>
        </form>
        <p className="text-sm text-slate-600">
          명단에 없는 선생님은 로그인 화면의 <b>&lsquo;가입 신청하기&rsquo;</b>(주소 <code>/signup</code>)에서 이름과 학교급을 적어 신청해요.
          신청하면 바로 코드가 나오고, 여기서 승인해야 그 코드로 들어올 수 있어요. 명단을 다 올렸다면 신청을 닫아 둬도 돼요.
        </p>
        {requests.length === 0 ? (
          <p className="text-sm text-slate-500">기다리는 신청이 없어요.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {requests.map((r) => (
              <li key={r.id} className={ROW}>
                <form action={approveSignup} className="flex min-w-[15rem] flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  <input name="name" defaultValue={r.name} maxLength={40} className={ROW_INPUT} aria-label="이름 (고쳐서 승인할 수 있어요)" />
                  <select name="schoolLevel" defaultValue={r.schoolLevel ?? ""} className="field h-9 w-24 py-0 text-sm" aria-label="학교급">
                    <option value="">학교급?</option>
                    <option value="elem">초등</option>
                    <option value="mid">중등</option>
                  </select>
                  {r.note && <span className="text-sm text-slate-600">{r.note}</span>}
                  <span className="text-xs text-slate-400">{r.createdAt.slice(5, 10).replace("-", "/")} 신청</span>
                  <SubmitButton className="btn-sm bg-emerald-600 text-white hover:bg-emerald-700" pendingText="승인 중" doneText={null}>
                    승인
                  </SubmitButton>
                </form>
                <form action={rejectSignup} className={ROW_ACTIONS}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton className={DEL} pendingText="거절 중" doneText={null}>
                    거절
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card id="admins" title="관리자 권한">
        <p className="text-sm text-slate-600">
          최고 관리자(관리자 코드를 가진 사람)는 그대로이고, 등록된 선생님 몇 분께 관리자 권한을 줄 수 있어요. 권한을 받은 선생님은 자기 교사 코드로 들어와 이 관리 화면을 함께 써요 (가입 승인, 교사 등록, 시간표 등).
          관리자 권한을 주고 거두는 일과 다른 관리자 선생님의 코드·이름 바꾸기는 최고 관리자만 해요.
        </p>
        {!extras ? (
          <p className="text-sm text-amber-800">위 안내대로 SQL을 먼저 실행하면 쓸 수 있어요.</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {admins.length === 0 && <li className="py-2 text-sm text-slate-500">아직 관리자 권한을 받은 선생님이 없어요.</li>}
              {admins.map((t) => (
                <li key={t.id} className={ROW}>
                  <span className="flex-1 font-semibold">
                    {t.name}
                    {t.schoolLevel && <span className="ml-2 text-xs font-normal text-slate-500">{SCHOOL_LEVEL_LABEL[t.schoolLevel]}</span>}
                  </span>
                  {isOwner && (
                    <form action={setTeacherAdmin}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="on" value="0" />
                      <SubmitButton className={DEL} pendingText="거두는 중" doneText={null}>
                        권한 거두기
                      </SubmitButton>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {isOwner ? (
              teachers.some((t) => !t.isAdmin) && (
                <form action={setTeacherAdmin} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="on" value="1" />
                  <select name="id" className="field h-10 max-w-xs flex-1" aria-label="관리자 권한을 줄 선생님" required defaultValue="">
                    <option value="" disabled>
                      선생님 고르기
                    </option>
                    {teachers
                      .filter((t) => !t.isAdmin)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                  <SubmitButton className="btn-primary" pendingText="주는 중" doneText={null}>
                    관리자 권한 주기
                  </SubmitButton>
                </form>
              )
            ) : (
              <p className="text-xs text-slate-500">권한을 주고 거두려면 관리자 코드로 들어와 주세요.</p>
            )}
          </>
        )}
      </Card>

      <Card id="classes" title="반과 담임" step={3}>
        <form action={addClasses} className="space-y-2">
          <textarea
            name="lines"
            rows={4}
            placeholder={"한 줄에 '반 담임' 순서로\n5-1 김민지\n5-2 박서준\n중1-1 이하은"}
            className="field"
          />
          {school.mode === "both" && (
            <p className="text-xs text-slate-500">중학교 반은 <b>중1-1</b>처럼 앞에 &lsquo;중&rsquo;을 붙여요. 초등 1-1과 헷갈리지 않고, 시간표가 중등 시정으로 들어가요.</p>
          )}
          <SubmitButton className="btn-primary" pendingText="추가 중" doneText="추가됨">
            반 추가
          </SubmitButton>
        </form>
        <ul className="divide-y divide-slate-100">
          {classes.map((c) => (
            <li key={c.id} className={ROW}>
              <form action={setClassTeacher} className={ROW_FORM}>
                <span className="w-16 shrink-0 font-bold">{c.name}</span>
                <input type="hidden" name="id" value={c.id} />
                <select name="teacherId" defaultValue={c.teacherId ?? ""} className={ROW_INPUT} aria-label={`${c.name} 담임`}>
                  <option value="">담임 없음</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <SubmitButton className={SAVE}>저장</SubmitButton>
              </form>
              <div className={ROW_ACTIONS}>
                <Link href={`/admin/timetable?class=${c.id}`} className="btn-sm text-blue-700 hover:bg-blue-50">
                  시간표
                </Link>
                <form action={deleteClass}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton className={DEL} pendingText="삭제 중" doneText={null}>
                    삭제
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
        {classes.some((c) => !c.teacherId) && (
          <p className="text-xs text-amber-700">
            담임이 없는 반: {classes.filter((c) => !c.teacherId).map((c) => c.name).join(", ")} · 담임이 있어야 그 반 시간표 예약을 선생님이 직접 취소할 수 있어요.
          </p>
        )}
      </Card>

      <Card id="periods" title="시정 (교시 시간)" step={4}>
        <p className="text-sm text-slate-600">
          초등(40분)과 중등(45분) 시정이 달라요. 학교에 맞게 고르세요. <b>초중등 모드</b>면 중1-1처럼 &lsquo;중&rsquo;으로 시작하는 반만 중등 시정을 따르고, &lsquo;지금 전담 수업&rsquo;·기초 시간표에서 초등 | 중등을 바꿔 볼 수 있어요.
        </p>
        <form action={savePeriods} className="group space-y-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="시정 모드">
            {SCHOOL_MODES.map((m) => (
              <label
                key={m}
                className="cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-bold text-slate-600 has-[:checked]:bg-white has-[:checked]:text-blue-800 has-[:checked]:shadow-sm"
              >
                <input type="radio" name="mode" value={m} defaultChecked={school.mode === m} className={`sr-only mode-${m}`} />
                {SCHOOL_MODE_LABEL[m]}
                <span className="block text-xs font-medium text-slate-500">
                  {m === "elem" ? "초등학교만" : m === "mid" ? "중학교만 · 모든 반이 중등 시정" : "초·중 함께 · 중1-1 반은 중등 시정"}
                </span>
              </label>
            ))}
          </div>
          <PeriodTimes elem={periodRows} middle={school.middle} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="follow" defaultChecked className="mt-1" />
            <span>
              이미 넣은 시간표·방과후 수업도 새 시정으로 같이 옮기기
              <span className="block text-xs text-slate-500">교시 시각에 맞춰 넣은 수업(예: 5~6교시 방과후)과 방과후 1부·2부 시간이 바뀐 시정을 따라가요. 초등 시정은 초등 반만, 중등 시정은 중학교 반만 옮겨요.</span>
            </span>
          </label>
          <p className="text-xs text-slate-500">
            안 쓰는 교시는 비워 두세요. 기초 시간표의 &lsquo;1교시, 2교시&rsquo;는 초등 모드면 초등 시정, 중등 모드면 중등 시정, 초중등 모드면 반에 따라(중1-1은 중등) 바뀌어요. 고른 모드에서 쓰지 않는 쪽 시정은 흐리게 보여요.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton className="btn-primary">시정 저장</SubmitButton>
            <SubmitButton name="preset" value="elem" className="btn-sm btn-outline" pendingText="채우는 중" doneText={null}>
              초등 40분 기본값
            </SubmitButton>
            <SubmitButton name="preset" value="middle" className="btn-sm btn-outline" pendingText="채우는 중" doneText={null}>
              중등 45분 기본값
            </SubmitButton>
          </div>
        </form>
      </Card>

      <Card id="after-times" title="방과후 시간">
        <p className="text-sm text-slate-600">
          정규 수업이 끝난 뒤 방과후 시간을 적어 두면 홈과 &lsquo;지금 전담 수업&rsquo;에서 그 시간에 <b>방과후</b>로 보여요. 과목은 바로 아래 &lsquo;방과후 과목&rsquo;에서 넣어요.
          {!school.after && <span className="text-amber-700"> 아직 정하지 않아서 기본값(마지막 교시 뒤 ~ 16:00)이 들어가 있어요.</span>}
        </p>
        <form action={saveAfterTimes} className="space-y-3">
          <div className="grid max-w-md grid-cols-[4.5rem_1fr_1fr_auto] items-center gap-x-1.5 gap-y-1.5 text-sm">
            <span />
            <span className="text-center text-xs font-bold text-slate-500">시작</span>
            <span className="text-center text-xs font-bold text-slate-500">끝</span>
            <span />
            {afterRows.map((p, i) => {
              const n = p ? afterLessons.filter((s) => s.startTime === p.startTime && s.endTime === p.endTime).length : 0;
              return (
                <div key={i} className="contents">
                  <span className="font-semibold text-orange-800">{afterSlotLabel(i + 1, 2)}</span>
                  <input type="time" name={`astart${i + 1}`} defaultValue={p?.startTime ?? ""} className="field px-1.5 py-1.5" aria-label={`방과후 ${i + 1}부 시작`} />
                  <input type="time" name={`aend${i + 1}`} defaultValue={p?.endTime ?? ""} className="field px-1.5 py-1.5" aria-label={`방과후 ${i + 1}부 끝`} />
                  <span className="w-14 text-xs text-slate-500">{n > 0 && `수업 ${n}칸`}</span>
                </div>
              );
            })}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="move" defaultChecked className="mt-1" />
            <span>
              이미 넣은 방과후 수업도 바뀐 시간으로 같이 옮기기
              <span className="block text-xs text-slate-500">예전 시간과 똑같이 넣은 수업만 옮겨요. 따로 시각을 적어 넣은 수업은 그대로예요.</span>
            </span>
          </label>
          <p className="text-xs text-slate-500">한 칸만 쓰면 &lsquo;방과후&rsquo;, 여러 칸이면 &lsquo;방과후 1부·2부&rsquo;로 보여요. 안 쓰는 칸은 비워 두세요. 다 비우고 저장하면 기본값으로 돌아가요.</p>
          <SubmitButton className="btn-primary">방과후 시간 저장</SubmitButton>
        </form>
      </Card>

      <Card id="after" title="방과후 과목">
        <p className="text-sm text-slate-600">
          방과후 과목을 넣으면 홈·&lsquo;지금 전담 수업&rsquo;·시간표에 시간 대신 <b>과목 이름, 대상, 장소</b>가 보여요. 특별실을 고르면 매주 그 시간이 자동으로 예약돼요.
        </p>
        <Link
          href="/admin/after-import"
          className="flex items-center justify-between gap-2 rounded-xl bg-orange-50 px-3 py-2.5 text-sm ring-1 ring-orange-200 hover:bg-orange-100"
        >
          <span>
            <b className="text-orange-900">📄 양식으로 한꺼번에 넣기</b>
            <span className="block text-xs text-orange-800">엑셀 양식을 내려받아 채운 뒤 올리면 과목이 한 번에 들어가요.</span>
          </span>
          <span className="font-bold text-orange-900">→</span>
        </Link>
        {subjects.length === 0 ? (
          <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-900 ring-1 ring-orange-200">아직 넣은 방과후 과목이 없어요. 아래에서 넣어 주세요.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {subjects.map((g) => (
              <li key={g.key} className="p-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <b className="text-orange-950">{g.note || "방과후"}</b>
                  {g.grade && <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-xs font-bold text-orange-800">{g.grade}</span>}
                  <span className="text-sm text-slate-600">
                    {g.weekdays.map((d) => "월화수목금"[d - 1]).join("·")} {chipLabel(chips, g.startTime, g.endTime) && <b className="text-slate-800">{chipLabel(chips, g.startTime, g.endTime)} </b>}
                    <span className="tabular-nums">{g.startTime}–{g.endTime}</span> · {g.roomId ? `📍 ${rooms.find((r) => r.id === g.roomId)?.name ?? ""}` : `🏫 ${g.place || "교실"}`}
                    {g.instructor && ` · ${g.instructor}`}
                  </span>
                </div>
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs font-semibold text-blue-700">고치기 · 빼기</summary>
                  <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                    <AfterSchoolForm rooms={rooms} periods={periods} slots={afterSlots} returnTo="/admin" edit={g} showTimesLink={false} />
                    <form action={deleteAfterSchool} className="text-right">
                      <input type="hidden" name="returnTo" value="/admin" />
                      {g.ids.map((id) => (
                        <input key={id} type="hidden" name="id" value={id} />
                      ))}
                      <SubmitButton className="btn-sm text-rose-700 hover:bg-rose-50" pendingText="빼는 중" doneText={null}>
                        이 과목 빼기 (모든 요일)
                      </SubmitButton>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <details open={subjects.length === 0} className="rounded-xl ring-1 ring-orange-200">
          <summary className="cursor-pointer rounded-xl bg-orange-50 px-3 py-2 text-sm font-bold text-orange-900">+ 새 방과후 과목 넣기</summary>
          <div className="p-3">
            <AfterSchoolForm rooms={rooms} periods={periods} slots={afterSlots} returnTo="/admin" showTimesLink={false} />
          </div>
        </details>
      </Card>

      <Card id="shared" title="같이 쓰는 공간">
        <p className="text-sm text-slate-600">
          중학교와 같이 쓰는 시청각실, 민원 면담실처럼 여럿이 나눠 쓰는 곳을 고르면 홈 맨 위에 오늘 사용 시간이 따로 보여요.
        </p>
        <form action={saveShared} className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {rooms.map((r) => (
              <label
                key={r.id}
                className="cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 has-[:checked]:bg-amber-500 has-[:checked]:text-white has-[:checked]:ring-amber-500"
              >
                <input type="checkbox" name="shared" value={r.id} defaultChecked={sharedIds.has(r.id)} className="sr-only" />
                {r.name}
              </label>
            ))}
          </div>
          {!rooms.some((r) => r.name.replace(/\s/g, "") === "민원면담실") && (
            <p className="text-xs text-amber-700">민원 면담실이 아직 없어요. 위 1. 특별실에서 &lsquo;민원 면담실&rsquo;을 추가하면 여기서 고를 수 있어요.</p>
          )}
          <SubmitButton className="btn-primary">같이 쓰는 공간 저장</SubmitButton>
        </form>
      </Card>

      <Card id="checkin" title="사용 확인 방식 (실제 사용하십니까?)">
        <p className="text-sm text-slate-600">
          수업이 시작되면 실제로 쓰는지 물어요. 두 번 물어도 대답이 없으면 미사용으로 바뀌어 다른 선생님이 바로 예약할 수 있어요.
          특별실마다 어디로 물을지 골라 주세요.
        </p>
        <ul className="space-y-1 text-xs text-slate-500">
          <li>
            <b className="text-slate-700">특별실 컴퓨터</b>: 컴퓨터가 있는 특별실. <Link href="/pc" className="text-blue-700 underline">특별실 PC 연결</Link>에서 그 컴퓨터에 프로그램을 깔아요. 컴퓨터를 켜면 사용 중, 끄면 사용 완료.
          </li>
          <li>
            <b className="text-slate-700">휴대폰</b>: 컴퓨터가 없는 특별실. 예약한 선생님 휴대폰(웹앱)에 알림이 가고, 문 앞 QR을 찍어서도 대답할 수 있어요. 대답이 없으면 서버가 미사용으로 바꿔요.
          </li>
          <li>
            <b className="text-slate-700">묻지 않음</b>: 예전처럼 시간이 되면 자동으로 사용 중으로 보여요.
          </li>
        </ul>
        <form action={saveCheckin} className="space-y-3">
          <ul className="divide-y divide-slate-100">
            {rooms.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-semibold">{r.name}</span>
                <span className="flex gap-1" role="radiogroup" aria-label={`${r.name} 확인 방식`}>
                  {CHECK_MODES.map((m) => (
                    <label
                      key={m}
                      className="cursor-pointer rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 has-[:checked]:bg-blue-700 has-[:checked]:text-white has-[:checked]:ring-blue-700"
                    >
                      <input type="radio" name={`mode:${r.id}`} value={m} defaultChecked={modeOf(checkin, r.id) === m} className="sr-only" />
                      {CHECK_MODE_LABEL[m]}
                    </label>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            다시 묻기까지
            <input
              type="number"
              name="waitMinutes"
              min={1}
              max={30}
              defaultValue={checkin.waitMinutes}
              className="field h-9 w-20 py-0"
            />
            분 (두 번째도 대답이 없으면 그만큼 뒤에 미사용)
          </label>
          <fieldset className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-sm font-bold">노쇼 자동 해제</legend>
            <p className="text-xs text-slate-600">
              예약해 놓고 시작 뒤 정한 시간 안에 <b>사용 시작(체크인)</b>이 없으면 자동으로 미사용으로 풀어서 다른 선생님이 쓸 수 있게 해요.
              체크인은 홈 알림의 &lsquo;네, 쓰는 중&rsquo;, 예약 목록의 &lsquo;사용 시작&rsquo;, 문 앞 QR, 특별실 컴퓨터 켜기 중 아무거나로 돼요.
              휴대폰 방식 특별실은 위의 &lsquo;두 번 묻기&rsquo;가 먼저 적용돼요.
            </p>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="노쇼 자동 해제 시간">
              {NO_SHOW_CHOICES.map((m) => (
                <label
                  key={m}
                  className="cursor-pointer rounded-lg bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 has-[:checked]:bg-blue-700 has-[:checked]:text-white has-[:checked]:ring-blue-700"
                >
                  <input type="radio" name="noShowMinutes" value={m} defaultChecked={checkin.noShowMinutes === m} className="sr-only" />
                  {m === 0 ? "끄기" : `${m}분 뒤 해제`}
                </label>
              ))}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="noShowTimetable" defaultChecked={checkin.noShowTimetable} className="mt-1" />
              <span>
                기초 시간표 수업도 포함
                <span className="block text-xs text-slate-500">끄면 선생님이 직접 한 예약만 풀어요. 정규 수업은 그대로 둬요.</span>
              </span>
            </label>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <SubmitButton className="btn-primary">확인 방식 저장</SubmitButton>
            <a href="/admin/qr" className="btn-secondary">
              문 앞 QR 인쇄
            </a>
          </div>
        </form>
      </Card>

      <Card id="calendar" title="학사일정 (시험·행사 날)">
        <p className="text-sm text-slate-600">
          시험·행사·재량휴업일을 넣어 두면 그날은 <b>새 예약을 막거나</b>(시간표 수업도 쉬어요), 예약할 때 <b>안내만</b> 띄울 수 있어요. 홈 제목 밑에도 보여요.
        </p>
        {futureEvents.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {futureEvents.map((e) => (
              <li key={e.id} className={ROW}>
                <span className="w-28 shrink-0 font-semibold tabular-nums">{rangeLabel(e)}</span>
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                    e.kind === "block" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {CALENDAR_KIND_LABEL[e.kind]}
                </span>
                <form action={deleteCalendarEvent}>
                  <input type="hidden" name="id" value={e.id} />
                  <SubmitButton className={DEL} pendingText="삭제 중" doneText={null}>
                    삭제
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">앞으로 있는 학사일정이 없어요.</p>
        )}
        {pastEvents > 0 && <p className="text-xs text-slate-400">지난 일정 {pastEvents}개는 숨겼어요.</p>}
        <form action={addCalendarEvent} className="grid gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_1fr_2fr]">
          <label className="text-xs font-bold text-slate-500">
            시작하는 날
            <input type="date" name="from" required min={today} className="field mt-1" />
          </label>
          <label className="text-xs font-bold text-slate-500">
            끝나는 날 <span className="font-medium">(하루면 비워 두기)</span>
            <input type="date" name="to" min={today} className="field mt-1" />
          </label>
          <label className="text-xs font-bold text-slate-500">
            일정 이름
            <input name="label" required maxLength={30} placeholder="예: 2학기 기말고사, 학예회" className="field mt-1" />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
            <span className="flex gap-1" role="radiogroup" aria-label="그날 예약">
              {(["block", "warn"] as const).map((k) => (
                <label
                  key={k}
                  className="cursor-pointer rounded-lg bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 has-[:checked]:bg-blue-700 has-[:checked]:text-white has-[:checked]:ring-blue-700"
                >
                  <input type="radio" name="kind" value={k} defaultChecked={k === "block"} className="sr-only" />
                  {k === "block" ? "그날 예약 막기" : "안내만 띄우기"}
                </label>
              ))}
            </span>
            <SubmitButton className="btn-primary ml-auto">일정 넣기</SubmitButton>
          </div>
        </form>
        <form action={saveTermEnd} className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="termEnd" className="font-semibold">
            학기 끝나는 날
          </label>
          <input id="termEnd" type="date" name="termEnd" defaultValue={calendar.termEnd ?? ""} className="field h-9 w-44 py-0" />
          <SubmitButton className={SAVE}>저장</SubmitButton>
          <span className="basis-full text-xs text-slate-500">정해 두면 예약할 때 &lsquo;학기 끝까지 매주&rsquo;를 고를 수 있어요.</span>
        </form>
      </Card>

      <Card id="timetable" title="기초 시간표 (전담·특별실)" step={5}>
        <p className="text-sm text-slate-600">
          특별실 수업은 매주 자동으로 예약되고, 교실 전담 수업은 &lsquo;지금 전담 수업&rsquo; 화면에 보여요. 안 쓰는 날만 &lsquo;안 써요&rsquo;를 누르면 다른 선생님이 쓸 수 있어요.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/import" className="btn-primary">
            엑셀 파일로 한 번에 세팅 →
          </Link>
          <Link href="/admin/timetable" className="btn-secondary">
            기초 시간표 보기·고치기
          </Link>
        </div>
      </Card>
    </main>
  );
}
