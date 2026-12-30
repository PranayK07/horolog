"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Glyph, KIND_LABEL } from "@/app/components/Glyph";
import { PRIORITY_LABEL, RULE } from "@/app/components/Grid";
import { CommandBar } from "@/app/components/CommandBar";
import { Shell } from "@/app/components/Shell";
import { api, formatDuration, minutesBetween, type Plan, type Block, type Busy, type FixedEvent, type EventResult, type Priority } from "@/app/lib/api";
import { Button } from "@/components/ui/button";
import { DayPlanner } from "./DayPlanner";
import { EventManager, type CalendarActions, type Event } from "@/components/ui/event-manager";
import Link from "next/link";
import {
  Download,
  AlertTriangle,
  Sparkles,
  Command,
  Link2,
} from "lucide-react";

/** Map backend priority number to EventManager color-filter values.
 *  Rendering itself no longer reads these — `EventCard`/`ListView` in
 *  `event-manager.tsx` read `Event.priority` directly and paint it with
 *  `PRIORITY_TINT`/`RULE`/`FILL`, the same accent system every other view
 *  uses. `color` only still drives the toolbar's "filter by color" chips
 *  and the manual create-event dialog's swatch picker, so it still needs a
 *  distinct, named value per priority. */
const PRIORITY_COLOR: Record<number, string> = {
  1: "p1",
  2: "p2",
  3: "p3",
  4: "p4",
};

/** Stone, the same neutral hue `--color-accent` is drawn from, at
 *  descending weights — so even the secondary filter/picker UI reads as
 *  the same one-hue system instead of introducing its own palette. One
 *  extra entry for real external events, which have no priority of their
 *  own and need to read as visually distinct rather than a fifth "normal"
 *  block. */
const COLORS = [
  { name: "Critical", value: "p1", bg: "bg-stone-800", text: "text-stone-800" },
  { name: "High", value: "p2", bg: "bg-stone-600", text: "text-stone-700" },
  { name: "Normal", value: "p3", bg: "bg-stone-400", text: "text-stone-600" },
  { name: "Low", value: "p4", bg: "bg-stone-300", text: "text-stone-500" },
  { name: "External", value: "slate", bg: "bg-slate-400", text: "text-slate-700" },
];

const EXTERNAL_PREFIX = "external-";
const FIXED_PREFIX = "fixed-";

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

function kindToCategory(kind: string): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** Convert backend Block[] to EventManager Event[] */
function blocksToEvents(blocks: Block[]): Event[] {
  return blocks.map((block) => {
    const tags: string[] = [PRIORITY_LABEL[block.priority]];
    if (block.moved_from !== null && block.moved_from !== block.start) {
      tags.push("Moved");
    }
    if (block.energy) {
      tags.push(block.energy.charAt(0).toUpperCase() + block.energy.slice(1) + " Energy");
    }
    return {
      // Multiple chunks of the same occurrence (a long focus session split
      // into two sittings, say) share intent_id + occurrence — chunk has to
      // be part of the key too, or React sees duplicate ids and month view
      // (which lists several events per day cell) renders it visibly.
      id: `${block.intent_id}-${block.occurrence}-${block.chunk}`,
      title: block.title,
      description: `${KIND_LABEL[block.kind]} · Chunk ${block.chunk} · ${formatDuration(minutesBetween(block.start, block.end))}`,
      startTime: new Date(block.start),
      endTime: new Date(block.end),
      color: PRIORITY_COLOR[block.priority] || "p3",
      category: kindToCategory(block.kind),
      priority: block.priority,
      kind: block.kind,
      tags,
    };
  });
}

/** Imported commitments stay read-only. Locally created events have stable IDs
 *  and exact timestamps independent of the solver’s busy-slot boundaries. */
function busyToEvents(busy: Busy[]): Event[] {
  return busy.map((event, index) => {
    const fixed = event.fixed;
    if (event.source === "fixed" && fixed) {
      const priority = ([1, 2, 3, 4] as Priority[]).find((p) => PRIORITY_COLOR[p] === fixed.color);
      return {
        id: FIXED_PREFIX + fixed.id + (fixed.repeat ? "@" + fixed.start : ""),
        editable: !fixed.repeat,
        series: fixed.repeat ? { ...fixed.repeat, masterId: FIXED_PREFIX + fixed.id } : undefined,
        title: fixed.title,
        description: fixed.description,
        startTime: new Date(fixed.start),
        endTime: new Date(fixed.end),
        category: fixed.category,
        color: fixed.color,
        tags: fixed.tags,
        priority,
      };
    }
    return {
      id: EXTERNAL_PREFIX + index,
      title: event.label || "Busy",
      description: `External · ${event.source}`,
      startTime: new Date(event.start),
      endTime: new Date(event.end),
      color: "slate",
      category: "External",
      tags: ["Locked"],
      readOnly: true,
    };
  });
}

export default function Planner() {
  const [flexibleOpen, setFlexibleOpen] = useState(false);
  const calendar = useRef<CalendarActions>(null);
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

  return (
    <Shell onPlanChange={load} onAddTime={() => plan && setPlanningDay(plan.origin.slice(0, 10))}>
      <CommandBar open={flexibleOpen} onClose={() => setFlexibleOpen(false)} onCaptured={() => void load()} />
      <main className="mx-auto max-w-[1440px] px-6 py-8">
        {/* Header */}
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold text-fg">Planner</h1>
            <p className="mt-1 text-[13.5px] text-fg-muted">
              {plan ? (
                <span className="inline-flex items-center gap-2">
                  <span className="font-semibold text-fg">{calendarEvents.filter((event) => !event.readOnly).length} blocks</span>
                  <span>·</span>
                  <span>{formatDuration(scheduledMinutes)} scheduled</span>
                  <span>·</span>
                  <span className="tabular text-accent font-medium">solved in {plan.solve_ms.toFixed(1)}ms</span>
                </span>
              ) : (
                "Loading schedule..."
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="h-9.5" onClick={() => setFlexibleOpen(true)}>
              Flexible task
            </Button>
            <Button className="h-9.5" disabled={!plan} onClick={() => plan && setPlanningDay(plan.origin.slice(0, 10))}>
              <Sparkles size={16} /> Plan with AI
            </Button>
            <a
              href="/api/plan.ics"
              className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-black/[0.08] bg-surface px-4 text-[13px] font-semibold text-fg shadow-sm transition-all duration-150 hover:bg-sunk hover:shadow-md"
            >
              <Download size={14} className="text-fg-muted" />
              Export .ics
            </a>
          </div>
        </header>

        {planningDay && plan && (
          <DayPlanner
            initialDay={planningDay}
            plan={plan}
            onDismiss={() => setPlanningDay(null)}
            onExact={(day) => {
              setPlanningDay(null);
              calendar.current?.openExact(day);
            }}
            onSaved={async (result, day) => {
              setNotice(result);
              if (day) calendar.current?.showDay(day);
              await load();
            }}
          />
        )}

        {error && (
          <div className="mb-6 rounded-card border border-red-200/80 bg-red-50/60 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-danger">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
            <button type="button" onClick={load} className="mt-2 text-sm underline">Reload schedule</button>
          </div>
        )}

        {notice && (
          <div role="status" className={`mb-5 flex items-center justify-between gap-3 rounded-card border p-4 text-sm ${
            notice.sync === "pending" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-black/10 bg-surface text-fg"
          }`}>
            <span>{notice.message}</span>
            {notice.sync === "pending" && <Link href="/connect" className="shrink-0 underline">Calendars &amp; Sync</Link>}
            <button type="button" className="shrink-0 underline" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}

        {plan && plan.blocks.length === 0 && plan.busy.length === 0 && (
          <div className="mb-6 rounded-card border border-black/[0.08] bg-surface p-5 shadow-sm">
            <h2 className="text-[14px] font-semibold text-fg">Nothing scheduled yet</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">
              Add your first event or connect an existing calendar.
            </p>
            <ul className="mt-3 space-y-2 text-[13px] text-fg-muted">
              <li>Use <strong>Plan with AI</strong> to fit tasks around your day, or choose <strong>Exact time</strong> for a fixed appointment.</li>
              <li className="flex items-center gap-2">
                <kbd className="tabular inline-flex items-center gap-0.5 rounded-md border border-black/[0.08] bg-sunk px-1.5 py-0.5 text-[10.5px] font-mono">
                  <Command size={10} />K
                </kbd>
                preview your day or a weekly series
              </li>
              <li className="flex items-center gap-2">
                <Link2 size={13} className="text-accent" />
                <Link href="/connect" className="font-medium text-accent hover:underline">
                  Connect a calendar
                </Link>
                {" "}to pull in what you already have
              </li>
            </ul>
          </div>
        )}

        {/* Calendar + Sidebar */}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_250px]">
          <section aria-label="Calendar view" className="min-w-0">
            <EventManager
              calendarRef={calendar}
              onPlanDay={setPlanningDay}
              events={calendarEvents}
              onEventCreate={handleEventCreate}
              onEventUpdate={handleEventUpdate}
              onEventDelete={handleEventDelete}
              categories={["Task", "Habit", "Focus", "Buffer", "Meeting", "External"]}
              availableTags={["Critical", "High", "Normal", "Low", "Moved", "Locked", "High Energy", "Medium Energy", "Low Energy"]}
              colors={COLORS}
              defaultView="month"
              className="min-h-[600px]"
            />
          </section>

          <aside className="space-y-4">
            {movedCount > 0 && (
              <Panel title="Shift Stability">
                <div className="flex items-start gap-2.5">
                  <Sparkles size={16} className="mt-0.5 shrink-0 text-accent" />
                  <p className="text-[13px] leading-relaxed text-fg-muted">
                    <span className="font-semibold text-fg">{movedCount} {movedCount === 1 ? "block" : "blocks"}</span> shifted to fit new commitments. All other tasks remained untouched.
                  </p>
                </div>
              </Panel>
            )}

            {plan && !plan.complete && (
              <Panel title="Unmet Demand">
                <ul className="space-y-3">
                  {plan.unmet.map((item) => (
                    <li key={`${item.intent_id}-${item.title}`} className="flex gap-2.5">
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                        style={{ background: RULE[item.priority] }}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-fg">{item.title}</span>
                        <span className="tabular text-[11.5px] text-danger font-medium">
                          {formatDuration(item.shortfall_minutes)} short · {PRIORITY_LABEL[item.priority]}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-3.5 border-t border-black/[0.06] pt-3 text-[12px] text-fg-muted">
                  Widen daily windows or lower priority to fit remaining demand.
                </p>
              </Panel>
            )}

            <Panel title="Legend">
              <ul className="space-y-2.5">
                {(["task", "habit", "focus", "buffer", "meeting"] as const).map((kind) => (
                  <li key={kind} className="flex items-center gap-2.5 text-[13px] text-fg font-medium">
                    <span className="text-accent">
                      <Glyph kind={kind} size={15} />
                    </span>
                    {KIND_LABEL[kind]}
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-2.5 border-t border-black/[0.06] pt-3.5">
                {([1, 2, 3, 4] as const).map((priority) => (
                  <div key={priority} className="flex items-center gap-2.5 text-[12.5px] text-fg-muted font-medium">
                    <span
                      className="h-3.5 w-1 rounded-full"
                      style={{ background: RULE[priority] }}
                      aria-hidden
                    />
                    {PRIORITY_LABEL[priority]} Priority
                  </div>
                ))}
                <div className="flex items-center gap-2.5 pt-1 text-[12px] text-fg-muted">
                  <span
                    className="h-3.5 border-l-2 border-dashed"
                    style={{ borderColor: RULE[3] }}
                    aria-hidden
                  />
                  Moved block
                </div>
                <div className="flex items-center gap-2.5 text-[12px] text-fg-muted">
                  <span className="h-3.5 w-1 rounded-full bg-slate-300" aria-hidden />
                  Real calendar meeting
                </div>
              </div>
            </Panel>
          </aside>
        </div>
      </main>
    </Shell>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-black/[0.06] bg-surface p-4.5 shadow-sm">
      <h2 className="mb-3 text-[11px] font-semibold tracking-wider uppercase text-fg-muted">
        {title}
      </h2>
      {children}
    </div>
  );
}
