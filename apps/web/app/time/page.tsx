"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, X } from "lucide-react";
import { motion } from "framer-motion";
import { CalendarViews, dateKey, shiftDay } from "@/components/ui/calendar-views";
import type { Event } from "@/components/ui/event-manager";
import { Glyph } from "@/app/components/Glyph";
import { Shell } from "@/app/components/Shell";
import { Skeleton } from "@/app/components/Skeleton";
import { api, formatDuration, type Plan } from "@/app/lib/api";
import { blocksToEvents, busyToEvents, tone } from "@/app/lib/calendarEvents";
import { DayRing } from "./DayRing";

const clock = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" });

export default function TimePage() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const timeline = useRef<HTMLElement>(null);
  const [now, setNow] = useState<Date | null>(null);

  function closeDetails() {
    // The close control unmounts with the details. Move focus before removing
    // it, even when the event was opened with a pointer on a touch screen.
    const event = timeline.current?.querySelector<HTMLButtonElement>('[data-calendar-event][aria-pressed="true"]');
    setSelected(null);
    if (event) {
      event.focus({ preventScroll: true });
      requestAnimationFrame(() => event.scrollIntoView({ block: "nearest" }));
    }
  }

  const load = useCallback(async () => {
    try {
      setPlan(await api.plan());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the schedule.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const local = new Date();
      setNow(local);
      timer = window.setTimeout(tick, 60_000 - local.getTime() % 60_000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const events = useMemo(() => {
    if (!plan || !now) return [];
    const start = shiftDay(now, 0);
    const end = shiftDay(now, 1);
    return [...blocksToEvents(plan.blocks), ...busyToEvents(plan.busy)]
      .filter(e => e.startTime < end && e.endTime > start)
      .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  }, [plan, now]);
  const current = events.find(e => now && e.startTime <= now && now < e.endTime);
  const next = events.find(e => now && e.startTime > now);
  const detail = events.find(e => e.id === selected);
  const tracker = detail?.kind && ["Linear", "GitHub", "Todoist"].filter(name => detail.title.toLowerCase().includes(name.toLowerCase()));

  return (
    <Shell onPlanChange={load}>
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-7 sm:py-7">
        <header className="mb-5">
          <h1 className="text-[28px] font-semibold tracking-tight text-fg">Time</h1>
          <p className="min-h-5 text-sm text-fg-muted">{now?.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</p>
        </header>
        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-critical/25 bg-danger-soft p-4 text-sm text-danger">
            {error} <button type="button" onClick={load} className="ml-2 underline">Reload schedule</button>
          </div>
        )}
        {now && plan ? (
          <div className="grid items-start gap-5 md:grid-cols-[minmax(260px,32%)_minmax(0,1fr)]">
            <section className="flex flex-wrap items-center gap-2 rounded-panel border border-line bg-surface p-panel shadow-md md:flex-col">
              <DayRing now={now} events={events} selected={selected} />
              <div className="grid min-w-0 flex-1 basis-36 gap-2 md:w-full md:basis-auto">
                <Status label="Right now" event={current} empty="This time is open." />
                <Status label="Up next" event={next} empty="Nothing else scheduled for today." now={now} />
              </div>
            </section>
            <section ref={timeline} className="min-w-0 overflow-hidden rounded-panel border border-line bg-surface shadow-md"
              aria-label="Today's timeline" onKeyDown={e => {
                if (detail && e.key === "Escape" && !e.defaultPrevented) closeDetails();
              }}>
              {detail && (
                <motion.div key={detail.id} initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.14}}
                  role="status" className="flex items-center justify-between gap-2 border-b border-line bg-sunk px-4 py-2 text-sm">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <div className="font-semibold">{detail.title}</div>
                    <p className="text-fg-muted">
                      {[clock.format(detail.startTime) + " – " + clock.format(detail.endTime), detail.description, ...detail.tags ?? [], ...tracker ?? []].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <button aria-label="Close event details" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-surface" onClick={closeDetails}><X size={17} /></button>
                </motion.div>
              )}
              <CalendarViews key={dateKey(now)} view="day" currentDate={now} now={now} events={events}
                selectedId={selected} onEventClick={event => setSelected(selected === event.id ? null : event.id)} />
            </section>
          </div>
        ) : !error && (
          <div role="status" className="grid gap-5 md:grid-cols-[minmax(260px,32%)_minmax(0,1fr)]">
            <span className="sr-only">Loading today’s schedule…</span>
            <Skeleton className="h-44 rounded-panel md:h-[26rem]" />
            <Skeleton className="h-[60vh] rounded-panel" />
          </div>
        )}
      </main>
    </Shell>
  );
}

function Status({ label, event, empty, now }: { label: string; event?: Event; empty: string; now?: Date }) {
  const color = event ? tone(event) : "ai";
  return (
    <div className="min-w-0 rounded-panel-inner p-3 md:p-4" style={{background: `var(--color-${color}-soft)`, color: `var(--color-${color}-ink)`}}>
      <h2 className="flex items-center gap-2 text-caption font-semibold">
        {event?.kind ? <Glyph kind={event.kind} /> : event ? <Lock size={14} /> : null}{label}
      </h2>
      {event ? (
        <>
          <p className="mt-1 text-lg font-semibold leading-tight [overflow-wrap:anywhere]">{event.title}</p>
          <p className="mt-1 text-[13px] tabular-nums">
            <span className="inline-block">{clock.format(event.startTime)} – {clock.format(event.endTime)}</span>
            {now && <span className="block">In {formatDuration(Math.ceil((event.startTime.getTime() - now.getTime()) / 60000))}</span>}
          </p>
        </>
      ) : <p className="mt-1 text-sm">{empty}</p>}
    </div>
  );
}
