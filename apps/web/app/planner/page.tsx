"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Glyph, KIND_LABEL } from "@/app/components/Glyph";
import { CommandBar } from "@/app/components/CommandBar";
import { Shell } from "@/app/components/Shell";
import { api, formatDuration, PRIORITY_NAME, PRIORITY_TINT, type Plan, type FixedEvent, type EventResult } from "@/app/lib/api";
import { blocksToEvents, busyToEvents, EXTERNAL_PREFIX, FIXED_PREFIX } from "@/app/lib/calendarEvents";
import { Button } from "@/components/ui/button";
import { DayPlanner } from "./DayPlanner";
import { EventManager, type CalendarActions, type Event } from "@/components/ui/event-manager";
import Link from "next/link";
import {
  Download,
  AlertTriangle,
  Sparkles,
  Plus,
  ChevronDown,
  CalendarDays,
  Link2,
} from "lucide-react";

const COLORS = [
  { name: "Critical", value: "p1", bg: "bg-critical", text: "text-critical-ink" },
  { name: "High", value: "p2", bg: "bg-high", text: "text-high-ink" },
  { name: "Normal", value: "p3", bg: "bg-normal", text: "text-normal-ink" },
  { name: "Low", value: "p4", bg: "bg-low", text: "text-low-ink" },
  { name: "External", value: "slate", bg: "bg-fixed", text: "text-fixed-ink" },
];

function fixedPayload(event: Omit<Event, "id">): Omit<FixedEvent, "id"> {
  return {
    title: event.title.trim(),
    description: event.description ?? "",
    start: event.startTime.toISOString(),
    end: event.endTime.toISOString(),
    category: event.category ?? "Focus",
    color: event.color,
    tags: event.tags ?? [],
  };
}

export default function Planner() {
  const [flexibleOpen, setFlexibleOpen] = useState(false);
  const calendar = useRef<CalendarActions>(null);
  const planButton = useRef<HTMLButtonElement>(null);
  const planOpener = useRef<HTMLElement | null>(null);
  const [planningDay, setPlanningDay] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [notice, setNotice] = useState<EventResult | null>(null);
  const revision = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++revision.current;
    try {
      const next = await api.plan();
      if (requestId !== revision.current) return;
      setPlan(next);
      setError(null);
    } catch (caught) {
      if (requestId === revision.current) {
        setError(caught instanceof Error ? caught.message : "Could not load your schedule.");
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const calendarEvents = useMemo(
    () => [...blocksToEvents(plan?.blocks ?? []), ...busyToEvents(plan?.busy ?? [])],
    [plan],
  );

  const scheduledMinutes = useMemo(
    () => calendarEvents.filter((event) => !event.readOnly)
      .reduce((sum, event) => sum + (event.endTime.getTime() - event.startTime.getTime()) / 60000, 0),
    [calendarEvents],
  );
  const movedCount = useMemo(
    () =>
      plan?.blocks.filter((b) => b.moved_from !== null && b.moved_from !== b.start).length ?? 0,
    [plan],
  );

  // Let the dialog retain its draft if a mutation fails. A successful local
  // save with a pending Google push must never cause a second POST on retry.
  async function mutateEvent(save: () => Promise<EventResult | void>) {
    setNotice(null);
    setError(null);
    const result = await save();
    if (result) setNotice(result);
    await load();
  }

  function handleEventCreate(event: Omit<Event, "id">) {
    return mutateEvent(() => api.createEvent(fixedPayload(event)));
  }

  function handleEventUpdate(id: string, event: Event) {
    if (!id.startsWith(FIXED_PREFIX)) throw new Error("Only local events can be edited here.");
    return mutateEvent(() => api.updateEvent(id.slice(FIXED_PREFIX.length), fixedPayload(event)));
  }

  function handleEventDelete(id: string, series = false) {
    if (id.startsWith(FIXED_PREFIX)) {
      return mutateEvent(() => api.removeEvent(id.slice(FIXED_PREFIX.length), series));
    }
    if (id.startsWith(EXTERNAL_PREFIX)) {
      throw new Error("Remove this event from its original calendar and sync again.");
    }
    return mutateEvent(() => api.remove(id.replace(/-\d+-\d+$/, "")));
  }

  function planDay(day: string) {
    // The exact-time editor can outlive this first dialog. Keep the opener
    // outside both dialogs, including Add time and keyboard shortcut origins.
    const active = document.activeElement;
    planOpener.current = active instanceof HTMLElement && active !== document.body ? active : planButton.current;
    setPlanningDay(day);
  }
  const openPlanner = plan ? () => planDay(calendar.current?.selectedDay() ?? plan.origin.slice(0, 10)) : undefined;

  return (
    <Shell onPlanChange={load} onAddTime={openPlanner}>
      <CommandBar open={flexibleOpen} onClose={() => setFlexibleOpen(false)} onCaptured={() => void load()} />
      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-7 sm:py-7">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-page font-semibold leading-tight tracking-tight text-fg">Planner</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 tabular text-caption text-fg-muted">
              {plan ? (
                <>
                  <span className="font-medium text-fg">{calendarEvents.filter((event) => !event.readOnly).length} blocks</span>
                  <span aria-hidden>·</span>
                  <span>{formatDuration(scheduledMinutes)} scheduled</span>
                </>
              ) : error ? "Schedule unavailable" : "Loading schedule…"}
            </div>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <a
              href="/api/plan.ics"
              aria-label="Export .ics"
              title="Export .ics"
              className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-xl text-caption font-medium text-fg transition-colors hover:bg-sunk hover:text-fg sm:h-10 sm:w-auto sm:px-3"
            >
              <Download size={16} />
              <span className="hidden sm:inline">Export .ics</span>
            </a>
            <Button variant="outline" className="flex-1 px-2 min-[360px]:px-3 sm:h-10 sm:flex-none" onClick={() => setFlexibleOpen(true)}>
              <Plus /> Flexible task
            </Button>
            <Button ref={planButton} className="flex-1 px-2 min-[360px]:px-3 sm:h-10 sm:flex-none sm:px-4" disabled={!plan} onClick={openPlanner}>
              <Sparkles /> Plan with AI
            </Button>
          </div>
        </header>

        {planningDay && plan && (
          <DayPlanner
            initialDay={planningDay}
            plan={plan}
            onDismiss={() => setPlanningDay(null)}
            onExact={(day) => {
              setPlanningDay(null);
              calendar.current?.openExact(day, planOpener.current);
            }}
            onSaved={async (result, day) => {
              setNotice(result);
              if (day) calendar.current?.showDay(day);
              await load();
            }}
          />
        )}

        {error && (
          <div className="mb-6 rounded-card border border-danger/25 bg-danger-soft p-4 shadow-sm">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-danger">
              <AlertTriangle size={16} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
            </div>
            <button type="button" onClick={load} className="mt-2 text-sm underline">Reload schedule</button>
          </div>
        )}

        {notice && (
          <div role="status" className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border p-4 text-sm ${
            notice.sync === "pending" ? "border-task/40 bg-task-soft text-task-ink" : "border-line bg-surface text-fg"
          }`}>
            <span className="min-w-0 [overflow-wrap:anywhere]">{notice.message}</span>
            {notice.sync === "pending" && <Link href="/connect" className="shrink-0 underline">Calendars &amp; Sync</Link>}
            <button type="button" className="shrink-0 underline" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}

        {plan && plan.blocks.length === 0 && plan.busy.length === 0 && (
          <details className="group mb-4 rounded-xl border border-fixed/20 bg-fixed-soft text-sm text-fixed-ink">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <CalendarDays size={17} className="shrink-0" />
              <span className="font-semibold">Nothing scheduled yet</span>
              <span className="hidden sm:inline">Add your first event or connect an existing calendar.</span>
              <ChevronDown size={16} className="ml-auto transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-1.5 px-4 pb-4">
              <p className="sm:hidden">Add your first event or connect an existing calendar.</p>
              <p>Use <strong>Plan with AI</strong> to fit tasks around your day, or choose <strong>Exact time</strong> for a fixed appointment.</p>
              <p>Press <kbd className="rounded-md border border-current/20 bg-surface px-1.5 py-0.5 font-mono text-xs">⌘ K</kbd> to preview your day or a weekly series.</p>
              <Link href="/connect" className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2">
                <Link2 size={14} /> Connect a calendar to pull in what you already have
              </Link>
            </div>
          </details>
        )}

        {(movedCount > 0 || (plan && !plan.complete)) && (
          <div className="mb-4 flex flex-wrap gap-3">
            {movedCount > 0 && (
              <details className="min-w-0 flex-1 basis-60 rounded-xl border border-ai/25 bg-ai-soft px-4 py-2.5 text-sm text-ai-ink">
                <summary className="cursor-pointer font-medium">Shift Stability · {movedCount} moved</summary>
                <p className="pt-2">{movedCount} {movedCount === 1 ? "block" : "blocks"} shifted to fit new commitments. All other tasks remained untouched.</p>
              </details>
            )}
            {plan && !plan.complete && (
              <details className="min-w-0 flex-1 basis-60 rounded-xl border border-task/25 bg-task-soft px-4 py-2.5 text-sm text-task-ink">
                <summary className="cursor-pointer font-medium">Unmet Demand · {plan.unmet.length} short</summary>
                <ul className="mt-2 space-y-1.5">
                  {plan.unmet.map((item, i) => (
                    <li key={`${item.intent_id}-${i}`} className="flex items-start gap-2">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: PRIORITY_TINT[item.priority] }} aria-hidden />
                      <span className="min-w-0 break-words">
                        <strong>{item.title}</strong> · {formatDuration(item.shortfall_minutes)} short · {PRIORITY_NAME[item.priority]}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2">Widen daily windows or lower priority to fit remaining demand.</p>
              </details>
            )}
          </div>
        )}

        <section aria-label="Calendar view">
          <EventManager
            calendarRef={calendar}
            onPlanDay={plan ? planDay : undefined}
            events={calendarEvents}
            onEventCreate={handleEventCreate}
            onEventUpdate={handleEventUpdate}
            onEventDelete={handleEventDelete}
            categories={["Task", "Habit", "Focus", "Buffer", "Meeting", "External"]}
            availableTags={["Critical", "High", "Normal", "Low", "Moved", "Locked", "High Energy", "Medium Energy", "Low Energy"]}
            colors={COLORS}
            defaultView="week"
            loading={!plan && !error}
          />
        </section>

        <details className="group mt-3 text-caption text-fg-muted">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-lg py-2 hover:text-fg [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="flex -space-x-0.5">
              {(["task", "habit", "focus", "buffer", "meeting"] as const).map((kind) => (
                <span key={kind} className="size-3 rounded-full ring-2 ring-background" style={{ background: `var(--color-${kind})` }} />
              ))}
            </span>
            <span className="font-medium">Legend</span>
            <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-2">
            {(["task", "habit", "focus", "buffer", "meeting"] as const).map((kind) => (
              <span key={kind} className="inline-flex items-center gap-1.5 font-medium" style={{ color: `var(--color-${kind}-ink)` }}>
                <Glyph kind={kind} /> {KIND_LABEL[kind]}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-1 rounded bg-fixed" />Fixed event or real calendar meeting</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3.5 border-l-2 border-dashed border-fg-muted" />Moved block</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            {([1, 2, 3, 4] as const).map((priority) => (
              <span key={priority} className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: PRIORITY_TINT[priority] }} />
                {PRIORITY_NAME[priority]} Priority
              </span>
            ))}
          </div>
          {plan && <p className="mt-3 tabular-nums">Schedule calculated in {plan.solve_ms.toFixed(1)} ms</p>}
        </details>
      </main>
    </Shell>
  );
}
