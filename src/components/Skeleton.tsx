/** 불러오는 동안 보여 주는 회색 반짝이 판 (globals.css의 .skeleton) */
export function Sk({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** 화면 읽기 프로그램용 안내 + 스켈레톤 묶음 */
export function SkeletonPage({ children, label = "불러오는 중" }: { children: React.ReactNode; label?: string }) {
  return (
    <main aria-busy="true" className="space-y-4">
      <span className="sr-only" role="status">
        {label}…
      </span>
      {children}
    </main>
  );
}

/** 카드 안에 줄 여러 개 */
export function SkCard({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>
      <Sk className="h-5 w-28" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-2">
          <Sk className="h-9 flex-1 rounded-xl" />
          <Sk className="h-9 w-16" />
          <Sk className="h-9 w-16" />
        </div>
      ))}
    </div>
  );
}

/* 화면별 스켈레톤. 화면을 옮길 때(NavSkeleton)와 loading.tsx에서 함께 쓴다. */

export function HomeSkeleton() {
  return (
    <SkeletonPage label="특별실 현황 불러오는 중">
      <div className="flex items-end justify-between">
        <div className="space-y-2">
          <Sk className="h-7 w-36" />
          <Sk className="h-4 w-52" />
        </div>
        <Sk className="h-10 w-20 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Sk key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Sk className="h-12 rounded-2xl" />
      <div className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Sk className="h-5 w-20" />
            <Sk className="h-6 w-28 rounded-full" />
            <Sk className="h-6 w-24 rounded-full" />
          </div>
        ))}
      </div>
    </SkeletonPage>
  );
}

export function AdminSkeleton() {
  return (
    <SkeletonPage label="관리 화면 불러오는 중">
      <Sk className="h-7 w-20" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Sk key={i} className="h-9 rounded-xl" />
        ))}
      </div>
      <SkCard rows={5} />
      <SkCard rows={3} />
    </SkeletonPage>
  );
}

export function TimetableSkeleton() {
  return (
    <SkeletonPage label="시간표 불러오는 중">
      <Sk className="h-7 w-40" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Sk key={i} className="h-9 w-20 rounded-full" />
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1.5 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        {Array.from({ length: 42 }, (_, i) => (
          <Sk key={i} className="h-12" />
        ))}
      </div>
    </SkeletonPage>
  );
}

export function FormSkeleton() {
  return (
    <SkeletonPage label="예약 화면 불러오는 중">
      <Sk className="h-7 w-32" />
      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Sk className="h-4 w-20" />
            <Sk className="h-11 rounded-xl" />
          </div>
        ))}
        <Sk className="h-11 rounded-xl" />
      </div>
    </SkeletonPage>
  );
}

export function RoomSkeleton() {
  return (
    <main aria-busy="true" className="overflow-hidden rounded-3xl bg-slate-800 shadow-lg sm:flex">
      <span className="sr-only" role="status">
        특별실 화면 불러오는 중…
      </span>
      <div className="flex flex-1 flex-col gap-6 p-6 sm:p-8">
        <Sk className="h-9 w-32 bg-white/15" />
        <Sk className="mt-10 h-12 w-56 bg-white/15" />
        <div className="flex gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Sk key={i} className="h-12 w-24 rounded-full bg-white/15" />
          ))}
        </div>
      </div>
      <div className="space-y-3 bg-slate-700 p-6 sm:w-72">
        <Sk className="ml-auto h-10 w-28 bg-white/15" />
        <Sk className="h-14 bg-white/15" />
        <Sk className="h-14 bg-white/15" />
      </div>
    </main>
  );
}
