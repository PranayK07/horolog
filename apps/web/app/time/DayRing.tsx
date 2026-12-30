"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import type { Event } from "@/components/ui/event-manager";
import { tone } from "@/app/lib/calendarEvents";

const minute = (date: Date) => date.getHours() * 60 + date.getMinutes();

// Mirror the local day grid with midnight at the top, noon at the bottom.
// Use wall-clock positions so DST changes don't move the noon mark.
export function DayRing({ events, now, selected }: {events: Event[]; now: Date; selected: string | null}) {
  const reduce = useReducedMotion();
  const [time, setTime] = useState(now);
  useEffect(() => {
    setTime(now);
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [now]);

  return (
    <div className="relative mx-auto w-[min(39vw,166px)] shrink-0 sm:w-52 md:w-full md:max-w-[280px]">
      <svg viewBox="-120 -120 240 240" fill="none" aria-hidden>
        {Array.from({length: 96}, (_, i) => (
          <path key={i} transform={`rotate(${i * 3.75})`} d={i % 4 ? "M0 -99v2" : "M0 -100v5"}
            stroke={i % 4 ? "var(--color-line-strong)" : "var(--color-fg-muted)"} />
        ))}
        <circle r="85" stroke="var(--color-sunk)" strokeWidth="12" />
        <g fill="var(--color-fg-muted)" className="text-[10px] font-medium tabular-nums" textAnchor="middle">
          <text y="-106">00</text><text x="110" y="4">06</text>
          <text y="115">12</text><text x="-110" y="4">18</text>
        </g>
        {events.map(event => {
          const start = event.startTime.toDateString() === now.toDateString() ? minute(event.startTime) : 0;
          const end = event.endTime.toDateString() === now.toDateString() ? minute(event.endTime) : 1440;
          const span = Math.max(1, end - start - 3);
          return (
            <motion.circle r="85" key={event.id} transform={`rotate(${start / 4 - 90})`}
              pathLength={1440} stroke={`var(--color-${tone(event)})`}
              initial={false}
              animate={{ strokeWidth: event.id === selected ? 20 : 12 }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 19 }}
              strokeDasharray={`${span} 1440`} />
          );
        })}
        <g transform={`rotate(${minute(time) / 4})`}>
          <circle cy="-85" r="7" stroke="var(--color-surface)" strokeWidth="3" fill="var(--color-accent)" />
        </g>
      </svg>
      <time dateTime={time.toISOString()} className="absolute inset-0 grid place-items-center text-[clamp(12px,3.6vw,16px)] font-semibold tracking-tight text-fg tabular-nums sm:text-xl md:text-2xl">
        {time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}
      </time>
    </div>
  );
}
