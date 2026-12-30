"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { pageTitle } from "@/app/components/IntentControls";
import { Shell } from "@/app/components/Shell";
import { Skeleton } from "@/app/components/Skeleton";
import { analytics, formatDuration, PRIORITY_NAME, type Analytics, type Priority } from "@/app/lib/api";
import { motion, useReducedMotion } from "framer-motion";
import {
  CalendarCheck, ChevronLeft, ChevronRight, Clock, Focus, Timer, Users, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const spring = { type: "spring", stiffness: 310, damping: 29 } as const;
const panel = "rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6";
const fills: Record<string, string> = {
  task: "bg-task", focus: "bg-focus", habit: "bg-habit", meeting: "bg-meeting", buffer: "bg-buffer",
  P1: "bg-critical", P2: "bg-high", P3: "bg-normal", P4: "bg-low",
};

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await analytics.get());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load analytics.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Shell onPlanChange={load}>
      <main className="mx-auto max-w-[1260px] px-4 py-5 text-fg sm:px-7 sm:py-7">
        <header className="mb-6">
          <h1 className={pageTitle}>Analytics</h1>
          {data ? (
            <p className="mt-1 text-[15px] text-fg-muted tabular-nums">
              Next {data.horizon_days} days · {formatDuration(data.window_minutes_per_day)} workday
            </p>
          ) : !error && <Skeleton className="mt-1 h-6 w-56" />}
        </header>

        {error && (
          <div role="alert" className="mb-5 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
            {error}
          </div>
        )}

        {!data && !error && <AnalyticsSkeleton />}

        {data && (
          <div className="space-y-5">
            <section className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm md:grid-cols-4">
              <Stat
                value={data.focus_minutes}
                format={(n) => formatDuration(Math.round(n))}
                label="Deep work"
                icon={Focus}
                tone="text-focus-ink"
                note="Blocks of 1h or more"
              />
              <Stat
                value={data.meeting_load * 100}
                format={(n) => `${Math.round(n)}%`}
                label="Meeting load"
                icon={Users}
                tone="text-meeting-ink"
                note={`${formatDuration(data.meeting_minutes)} in meetings`}
                warn={data.meeting_load > 0.4}
                sparkline={data.days.slice(0, 14).map((d) => d.meeting_minutes)}
              />
              <Stat
                value={data.fragmentation}
                format={(n) => formatDuration(Math.round(n))}
                label="Average block"
                icon={Timer}
                tone="text-task-ink"
                note={`${formatDuration(data.scheduled_minutes)} in total`}
                warn={data.fragmentation > 0 && data.fragmentation < 45}
              />
              <Stat
                value={data.unmet_minutes}
                format={(n) => (n > 0 ? formatDuration(Math.round(n)) : "0m")}
                label="Unscheduled"
                icon={CalendarCheck}
                tone="text-ok"
                note={data.unmet_minutes ? "Needs more time" : data.scheduled_minutes ? "Everything fits" : "No requests yet"}
                warn={data.unmet_minutes > 0}
              />
            </section>

            <DayChart data={data} />

            <div className="grid gap-5 md:grid-cols-2">
              <section className={panel}>
                <h2 className="mb-5 text-xl font-semibold tracking-tight">Time by activity</h2>
                <Breakdown rows={data.by_kind} />
              </section>

              <section className={panel}>
                <h2 className="mb-5 text-xl font-semibold tracking-tight">Time by priority</h2>
                <Breakdown rows={data.by_priority} />
              </section>
            </div>

            {data.after_hours_minutes > 0 && (
              <section className="flex gap-3 rounded-2xl bg-meeting-soft p-5 text-meeting-ink">
                <Clock size={20} className="mt-0.5 shrink-0" aria-hidden />
                <div>
                  <h2 className="font-semibold">After-hours meetings</h2>
                  <p className="mt-1 text-sm leading-relaxed text-fg">
                    <span className="font-semibold tabular-nums">{formatDuration(data.after_hours_minutes)}</span> of meetings fall outside your configured workday window.
                  </p>
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </Shell>
  );
}

/** Animates toward `target`, easing out over `durationMs` — skipped entirely
 *  under prefers-reduced-motion, which jumps straight to the final value.
 *
 *  Anchors each new animation to the value actually on screen right now
 *  (`shown`, updated every tick), not to the previous `target` — two
 *  re-solves landing within one `durationMs` of each other would otherwise
 *  make the number visibly jump to the stale midpoint before continuing. */
function useCountUp(target: number, durationMs = 400): number {
  const [display, setDisplay] = useState(target);
  const shown = useRef(target);

  useEffect(() => {
    const start = shown.current;
    if (start === target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      shown.current = target;
      setDisplay(target);
      return;
    }
    const startTime = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - (1 - t) ** 3; // ease-out-cubic
      const value = start + (target - start) * eased;
      shown.current = value;
      setDisplay(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return display;
}

function Stat({
  value,
  format,
  label,
  note,
  warn = false,
  sparkline,
  icon: Icon,
  tone,
}: {
  value: number;
  format: (n: number) => string;
  label: string;
  note: string;
  warn?: boolean;
  sparkline?: number[];
  icon: LucideIcon;
  tone: string;
}) {
  const animated = useCountUp(value);
  return (
    <div className={cn(
      "min-w-0 border-line p-3.5 even:border-l nth-[n+3]:border-t sm:p-5 md:not-first:border-l md:nth-[n+3]:border-t-0",
      warn && "bg-danger-soft text-danger",
    )}>
      <div className="flex items-center gap-2 text-sm font-semibold leading-tight sm:text-[15px]">
        <Icon size={18} className={cn("shrink-0", !warn && tone)} aria-hidden />
        {label}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className={cn("text-[26px] font-semibold leading-tight tracking-tight tabular-nums sm:text-[34px]", !warn && "text-fg")}>
          {format(animated)}
        </span>
        {sparkline && sparkline.length > 1 && sparkline.some((value) => value > 0) && <Sparkline values={sparkline} />}
      </div>
      <div className={cn("mt-1 text-[13px] leading-5 tabular-nums sm:text-sm", !warn && "text-fg-muted")}>{note}</div>
    </div>
  );
}

/** A minimal trend line — only ever passed data the API actually provides
 *  per-day; never fabricated for stats without a real series behind them. */
function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const w = 100;
  const h = 22;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * h}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="h-5 w-1/3 max-w-24 overflow-visible sm:h-6"
      aria-hidden
    >
      <polygon points={`0,${h} ${points} ${w},${h}`} fill="currentColor" opacity="0.12" />
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-5" role="status">
      <span className="sr-only">Loading analytics…</span>
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-32 rounded-none" />)}
      </div>
      <Skeleton className="h-[420px] rounded-2xl" />
      <div className="grid gap-5 md:grid-cols-2">
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    </div>
  );
}

const work = "bg-accent";
// Stripes keep the two stacked series distinguishable without relying on hue.
const meetings = "bg-meeting bg-[repeating-linear-gradient(135deg,transparent_0_4px,var(--stripe)_4px_5px)] [--stripe:color-mix(in_srgb,var(--color-surface)_40%,transparent)]";
const free = "rounded-full border-[3px] border-ok bg-surface ring-2 ring-surface";

function LegendKey({ mark, children }: { mark: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-2.5 shrink-0 rounded-sm", mark)} aria-hidden />
      {children}
    </span>
  );
}

function dayDate(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date;
}

function shortDate(date: Date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function DayChart({ data }: { data: Analytics }) {
  const reduced = useReducedMotion();
  const group = useId();
  const [pageSize, setPageSize] = useState(14);
  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 767px)");
    const resize = () => setPageSize(narrow.matches ? 7 : 14);
    resize();
    narrow.addEventListener("change", resize);
    return () => narrow.removeEventListener("change", resize);
  }, []);

  const current = Math.min(selected, data.days.length - 1);
  const start = Math.floor(current / pageSize) * pageSize;
  const days = data.days.slice(start, start + pageSize);
  const first = days.at(0);
  const last = days.at(-1);
  const detail = days[hovered ?? -1] ?? data.days[current];
  if (!first || !last || !detail) return null;

  // Keep the vertical scale constant when paging through the horizon.
  const peak = Math.max(data.window_minutes_per_day, ...data.days.map((day) => day.scheduled_minutes + day.meeting_minutes));
  const step = Math.max(1, Math.ceil(peak / (4 * 60)));
  const ceiling = step * 4 * 60;
  const arrow = "grid size-9 place-items-center rounded-lg text-fg hover:bg-sunk disabled:text-fg-muted/40 disabled:hover:bg-transparent pointer-coarse:size-11";
  const range = `${shortDate(dayDate(first.day))} – ${shortDate(dayDate(last.day))}`;

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Daily schedule</h2>
        <div className="flex items-center gap-2 rounded-xl border border-line p-1">
          <button type="button" className={arrow} aria-label="Previous days" disabled={start === 0}
            onClick={() => setSelected(start - pageSize)}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <span aria-live="polite" className="text-sm font-semibold tabular-nums">{range}</span>
          <button type="button" className={arrow} aria-label="Next days" disabled={start + pageSize >= data.days.length}
            onClick={() => setSelected(start + pageSize)}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-medium text-fg-muted sm:text-sm">
        <LegendKey mark={work}>Scheduled work</LegendKey>
        <LegendKey mark={meetings}>Meetings</LegendKey>
        <LegendKey mark={free}>Longest free block</LegendKey>
      </div>

      <div className="relative mt-7 pl-8">
        <div className="absolute inset-x-0 top-0 h-44 sm:h-56" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="absolute inset-x-0 flex translate-y-1/2 items-center" style={{ bottom: `${i * 25}%` }}>
              <span className="w-8 text-xs text-fg-muted tabular-nums">{i * step}h</span>
              <span className={cn("grow border-t border-line", i !== 0 && "border-dashed")} />
            </div>
          ))}
        </div>
        <div role="radiogroup" aria-label="Daily schedule" className="relative flex" onPointerLeave={() => setHovered(null)}>
          {days.map((day, i) => {
            const date = dayDate(day.day);
            const total = day.scheduled_minutes + day.meeting_minutes;
            const checked = current === start + i;
            const active = detail === day;
            return (
              <label key={day.day} className="relative min-w-0 flex-1 cursor-pointer"
                onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(i); }}>
                <input
                  type="radio" className="peer sr-only" name={group} checked={checked}
                  onFocus={() => setHovered(null)}
                  onChange={() => { setSelected(start + i); setHovered(null); }}
                  aria-label={`${shortDate(date)}, ${formatDuration(day.scheduled_minutes)} work, ${formatDuration(day.meeting_minutes)} meetings, free run: ${formatDuration(day.longest_free_run_minutes)}`}
                />
                <span className="flex flex-col items-center rounded-lg peer-focus-visible:outline-2 peer-focus-visible:outline-accent" aria-hidden>
                  <span className={cn("relative flex h-44 w-[72%] max-w-14 flex-col justify-end rounded-t-lg transition-colors sm:h-56", active && "bg-ai-soft")}>
                    {total > 0 ? (
                      <motion.span
                        className="flex origin-bottom flex-col overflow-hidden rounded-t-[6px] motion-safe:transition-[height] motion-safe:duration-300"
                        style={{ height: `${total / ceiling * 100}%` }}
                        initial={reduced ? false : { scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{ ...spring, delay: i * 0.018 }}
                      >
                        <span className={meetings} style={{ flexGrow: day.meeting_minutes }} />
                        <span className={work} style={{ flexGrow: day.scheduled_minutes }} />
                      </motion.span>
                    ) : (
                      <span className="h-1 rounded-full bg-line" />
                    )}
                    <span className={cn("absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2", free)}
                      style={{ bottom: `${day.longest_free_run_minutes / ceiling * 100}%` }} />
                  </span>
                  <span className={cn("mt-2 text-xs font-medium", active ? "text-ai-ink" : "text-fg-muted")}>
                    {date.toLocaleDateString(undefined, { weekday: "short" })}
                  </span>
                  <span className={cn("mt-0.5 grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums",
                    checked ? "bg-accent text-on-accent" : active && "bg-ai-soft text-ai-ink")}>
                    {date.getDate()}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-sunk px-3 py-3 text-[13px] font-medium tabular-nums sm:flex sm:flex-wrap sm:items-center sm:gap-x-6 sm:px-4 sm:text-sm">
        <span className="font-semibold">{dayDate(detail.day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
        <LegendKey mark={work}>{formatDuration(detail.scheduled_minutes)} work</LegendKey>
        <LegendKey mark={meetings}>{formatDuration(detail.meeting_minutes)} meetings</LegendKey>
        <LegendKey mark={free}>{formatDuration(detail.longest_free_run_minutes)} free block</LegendKey>
      </div>
    </section>
  );
}

function Breakdown({ rows }: { rows: Analytics["by_kind"] }) {
  const reduced = useReducedMotion();
  if (!rows.length) {
    return <p className="text-sm text-fg-muted">Nothing scheduled yet.</p>;
  }
  return (
    <ul className="space-y-4">
      {rows.map((row, i) => (
        <li key={row.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium">
            <span className="capitalize">{/^P[1-4]$/.test(row.label) ? PRIORITY_NAME[Number(row.label[1]) as Priority] : row.label}</span>
            <span className="text-fg-muted tabular-nums">
              {formatDuration(row.minutes)}
              <span className="ml-3 inline-block min-w-10 text-right font-semibold text-fg">{Math.round(row.share * 100)}%</span>
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-sunk" aria-hidden>
            <motion.div
              className={cn("h-full origin-left rounded-full motion-safe:transition-[width] motion-safe:duration-300", fills[row.label] ?? "bg-accent")}
              style={{ width: `${row.share * 100}%` }}
              initial={reduced ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ ...spring, delay: i * 0.04 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
