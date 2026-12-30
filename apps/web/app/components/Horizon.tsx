"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// Read the local clock only on the client. A sleeping tab catches up immediately.
export function Horizon() {
  const [date, setDate] = useState<Date>();
  useEffect(() => {
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const now = new Date();
      setDate(now);
      timer = window.setTimeout(tick, 60_000 - now.getTime() % 60_000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const hour = date?.getHours() ?? 10;
  const minute = date?.getMinutes() ?? 8;
  const time = date?.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <Link href="/time" className="mx-auto block w-24 rounded-full bg-surface/75 p-1 text-fg shadow-md ring-1 ring-surface/80 backdrop-blur-sm motion-safe:transition-transform motion-safe:hover:scale-105 motion-safe:active:scale-95" aria-label={time ? `Open Time, now ${time}` : "Open Time"} title={time}>
      <svg className="block w-full" viewBox="60 18 88 88" fill="none" aria-hidden>
        <g stroke="currentColor" strokeLinecap="round">
          {Array.from({ length: 60 }, (_, i) => (
            <path key={i} d={i % 5 ? "M104 21v1" : "M104 21v4"} transform={`rotate(${i * 6} 104 62)`} strokeOpacity={i % 5 ? .46 : 1} strokeWidth={i % 5 ? .8 : 1.5} />
          ))}
          <path d="M104 62V41" strokeWidth="3.5" transform={`rotate(${hour * 30 + minute / 2} 104 62)`} />
          <path d="M104 62V30" strokeWidth="2" transform={`rotate(${minute * 6} 104 62)`} />
        </g>
        <circle cx="104" cy="62" r="3" fill="#fb8b57" stroke="#fff9ea" />
      </svg>
    </Link>
  );
}
