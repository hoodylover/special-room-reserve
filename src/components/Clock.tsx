"use client";

import { useEffect, useState } from "react";

function fmt() {
  const d = new Date();
  const opts = { timeZone: "Asia/Seoul" } as const;
  return {
    date: new Intl.DateTimeFormat("ko-KR", { ...opts, month: "long", day: "numeric", weekday: "short" }).format(d),
    time: new Intl.DateTimeFormat("en-GB", { ...opts, hour: "2-digit", minute: "2-digit", hour12: false }).format(d),
  };
}

export function Clock({ initialDate, initialTime }: { initialDate: string; initialTime: string }) {
  const [v, setV] = useState({ date: initialDate, time: initialTime });
  useEffect(() => {
    setV(fmt());
    const id = window.setInterval(() => setV(fmt()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="text-right">
      <p className="text-sm font-semibold opacity-90">{v.date}</p>
      <p className="text-4xl font-extrabold tabular-nums">{v.time}</p>
    </div>
  );
}
