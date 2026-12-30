"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Clock, Sparkles, CalendarDays } from "lucide-react";
import { api, formatDuration, minutesBetween, type DayPreview, type EventResult, type Plan } from "@/app/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  initialDay: string;
  plan: Plan;
  onDismiss: () => void;
  onExact?: (date: string) => void;
  onSaved: (result: EventResult, date?: string) => Promise<void>;
};

function dayLabel(date: string) {
  return new Date(date + "T12:00").toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
  });
}

type SuggestedTask = DayPreview["suggestions"][number];

function dateInZone(iso: string, timeZone: string) {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone });
}

function seriesRange(task: SuggestedTask) {
  const repeat = task.repeat!;
  const zone = repeat.timezone;
  const first = new Date(task.start);
  const lastDate = new Date(dateInZone(task.start, zone) + "T00:00:00Z");
  lastDate.setUTCDate(lastDate.getUTCDate() + 7 * (repeat.count - 1));
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  const firstLabel = first.toLocaleDateString("en-US", { ...opts, timeZone: zone });
  const lastLabel = task.last_start
    ? new Date(task.last_start).toLocaleDateString("en-US", { ...opts, timeZone: zone })
    : lastDate.toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
  return `${firstLabel} – ${lastLabel} · ${repeat.count} occurrences`;
}

function timeInput(value: number) {
  const n = value === 1440 ? 0 : value;
  return [Math.floor(n / 60), n % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

function toMinutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

function overlaps(plan: Plan, task: DayPreview["suggestions"][number]) {
  // The server rechecks current Google availability for every selected date.
  // A deleted Google event can remain in the 15-minute local mirror.
  return [...plan.busy.filter(item => item.source !== "google"), ...plan.blocks].some(
    (event) => Date.parse(event.start) < Date.parse(task.end) && Date.parse(event.end) > Date.parse(task.start),
  );
}

export function DayPlanner({ initialDay, plan, onDismiss, onExact, onSaved }: Props) {
  const [date, setDate] = useState(initialDay);
  const [start, setStart] = useState(timeInput(plan.planner_start_min ?? 420));
  const [end, setEnd] = useState(timeInput(plan.planner_end_min ?? 1380));
  const startMin = toMinutes(start);
  const endMin = end === "00:00" ? 1440 : toMinutes(end);
  const validRange = !!start && !!end && startMin < endMin;
  const [goals, setGoals] = useState("");
  const [preview, setPreview] = useState<DayPreview | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [saved, setSaved] = useState<Map<number, EventResult>>(new Map());
  const [model, setModel] = useState("");
  const [planning, setPlanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void api.aiModel(controller.signal).then((cfg) => {
      if (!controller.signal.aborted) {
        setModel(cfg.provider === "ollama" ? "Ollama · " + cfg.model : cfg.model);
      }
    }).catch(() => {}); // The preview itself reports provider errors.
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, []);

  const first = plan.origin.slice(0, 10);
  const last = new Date(Date.parse(first) + ((plan.calendar_days ?? plan.horizon_days) - 1) * 86400000).toISOString().slice(0, 10);
  const inRange = date >= first && date <= last;
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: preview?.timezone, hour: "numeric", minute: "2-digit",
  });
  const choices = preview?.suggestions.filter((task, i) =>
    selected.includes(i) && !saved.has(i) && !task.conflicts?.length) ?? [];
  const series = choices.length === 1 ? choices[0]?.repeat : null;
  const firstSuggestion = preview?.suggestions[0];
  const minutes = choices.reduce((total, task) => total + minutesBetween(task.start, task.end) * (task.repeat?.count ?? 1), 0);

  async function generate() {
    if (!goals.trim() || !inRange || !validRange || planning) return;
    setError("");
    setPlanning(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      // Leaving the suggested hours untouched keeps explicit appointments outside
      // them possible. An edited range acts as a hard boundary.
      const custom = startMin !== (plan.planner_start_min ?? 420) || endMin !== (plan.planner_end_min ?? 1380);
      const next = await api.previewDay(date, goals.trim(), controller.signal,
        custom ? { start_min: startMin, end_min: endMin } : undefined);
      setPreview(next);
      setSelected(next.suggestions.flatMap((task, i) => task.conflicts?.length ? [] : [i]));
      setSaved(new Map());
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error && !(caught instanceof TypeError)
          ? caught.message : "Couldn’t reach Horolog. Check that the app is running and try again.");
      }
    } finally {
      setPlanning(false);
    }
  }

  async function save() {
    if (!preview || saving || !choices.length) return;
    setSaving(true);
    setError("");
    const completed = new Map(saved);
    let finished = false;
    try {
      // A calendar sync can change availability while the user reviews the
      // plan. Reject a stale selection before posting any of those events.
      const latest = await api.plan();
      const conflict = choices.find((task) => overlaps(latest, task));
      if (conflict) throw new Error(`The time for “${conflict.title}” is now busy. Deselect it or request a fresh plan.`);
      for (const [i, task] of preview.suggestions.entries()) {
        if (!selected.includes(i) || completed.has(i) || task.conflicts?.length) continue;
        const result = await api.createEvent({
          title: task.title, start: task.start, end: task.end,
          check_availability: true,
          ...(task.repeat ? { repeat: task.repeat } : {}),
          description: "", category: "Focus", color: "p3", tags: [],
        });
        // Pending sync means the event exists locally. Never submit it again,
        // even if another item in this batch fails.
        completed.set(i, result);
        setSaved(new Map(completed));
      }
      finished = true;
    } catch (caught) {
      setError(caught instanceof Error && !(caught instanceof TypeError)
        ? caught.message : "Couldn’t confirm the last save. Check the calendar before retrying.");
    } finally {
      const results = [...completed.values()];
      const status = results.find((event) => event.sync === "pending")
        ?? results.find((event) => event.sync === "local") ?? results[0];
      const firstSaved = preview.suggestions.find((_, i) => completed.has(i));
      if (status) await onSaved(status, finished && firstSaved ? dateInZone(firstSaved.start, preview.timezone) : undefined);
      if (finished) onDismiss();
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onDismiss(); }}>
      <DialogContent closeDisabled={saving} className="max-h-[92dvh] max-w-xl rounded-panel p-4 sm:p-6">
        <DialogHeader className="pr-5 text-left">
          <DialogTitle className="flex items-center gap-2.5 text-section font-semibold">
            <span className="grid size-9 place-items-center rounded-xl bg-ai-soft text-ai-ink"><Sparkles size={19} aria-hidden /></span> {firstSuggestion?.repeat ? "Weekly series" : preview ? dayLabel(preview.date) : "Plan with AI"}
          </DialogTitle>
          <DialogDescription className="pt-1 [overflow-wrap:anywhere]">
            {preview
              ? `${model || preview.model} · ${preview.timezone}`
              : "Describe your priorities. Review a schedule built around your existing events before saving."}
          </DialogDescription>
        </DialogHeader>
        {!preview ? (
          <form className="grid min-w-0 gap-4 tabular" onSubmit={(e) => { e.preventDefault(); void generate(); }}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <label htmlFor="plan-day" className="mb-1 flex items-center gap-1.5 text-sm font-medium"><CalendarDays size={16} className="text-accent" />Day</label>
                <Input id="plan-day" type="date" value={date} min={first} max={last} required
                  disabled={planning} onChange={(e) => { setDate(e.target.value); setError(""); }} />
              </div>
              {onExact && <Button type="button" variant="outline" className="h-9 gap-1.5 px-2 min-[360px]:px-3" disabled={planning || !inRange}
                onClick={() => onExact(date)}>
                <Clock /> Exact time
              </Button>}
            </div>
            <div className="rounded-card border border-line bg-sunk/60 p-card">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 text-sm font-medium"><Clock size={16} className="text-accent" />Planning hours</span>
                <span className="text-caption text-fg-muted">{plan.timezone}</span>
              </div>
              <div className="grid grid-cols-2 gap-related">
                <label className="min-w-0 text-caption text-fg-muted">Start
                  <Input className="mt-1 min-w-0 rounded-card-inner bg-surface px-1.5 text-fg" type="time" required value={start} disabled={planning}
                    onChange={(e) => { setStart(e.target.value); setError(""); }} />
                </label>
                <label className="min-w-0 text-caption text-fg-muted">End
                  <Input className="mt-1 min-w-0 rounded-card-inner bg-surface px-1.5 text-fg" type="time" required value={end} disabled={planning}
                    onChange={(e) => { setEnd(e.target.value); setError(""); }} />
                </label>
              </div>
              {!validRange && <p role="alert" className="mt-2 text-xs text-danger">Choose an end after the start. Midnight ends the day.</p>}
            </div>
            {!inRange && <p role="alert" className="text-sm text-danger">Choose a day from {dayLabel(first)} through {dayLabel(last)}.</p>}
            <div>
              <label htmlFor="plan-goals" className="mb-1.5 block text-sm font-medium">What do you want to get done?</label>
              <Textarea id="plan-goals" rows={4} maxLength={2000} value={goals} required autoFocus
                placeholder="Study for 90 minutes after lunch and walk for 30 minutes. Or try “Review my week every Sunday at 9 PM for 6 months.”"
                disabled={planning} onChange={(e) => { setGoals(e.target.value); setError(""); }} />
              <p className="mt-1.5 text-caption text-fg-muted">Use “after” for a flexible start or “at” for an exact time. Weekly events default to 60 minutes.</p>
            </div>
            {model && !planning && <p className="text-caption text-fg-muted [overflow-wrap:anywhere]">{model}</p>}
            {planning && <p role="status" className="rounded-xl border border-dashed border-ai/50 bg-ai-soft p-3 text-sm text-ai-ink">Finding time around your commitments. The first request can take longer while the model loads.</p>}
            <Button type="submit" disabled={!goals.trim() || !inRange || !validRange} loading={planning}>
              {!planning && <Sparkles />} {planning ? "Planning…" : "Preview plan"}
            </Button>
          </form>
        ) : (
          <>
            <div className="space-y-2.5">
              {preview.suggestions.length > 0 && (
                <p role="status" className="text-sm text-fg-muted"><strong className="text-ai-ink">Preview</strong> · Check the events to add at the times shown.</p>
              )}
              {preview.suggestions.map((task, i) => {
                const done = saved.get(i);
                const checked = selected.includes(i);
                const blocked = !!task.conflicts?.length;
                return (
                  <label key={i} className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${done ? "border-ok/40 bg-ok-soft" : blocked ? "bg-sunk" : checked ? "cursor-pointer border-dashed border-ai bg-ai-soft" : "cursor-pointer border-dashed border-line-strong bg-surface hover:bg-sunk"}`}>
                    <input className="mt-1 size-[18px] shrink-0 accent-accent" type="checkbox"
                      checked={checked} disabled={saving || !!done || blocked} onChange={() => setSelected(
                        checked ? selected.filter((n) => n !== i) : [...selected, i],
                      )} />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block text-caption font-medium text-ai-ink tabular-nums">
                        {task.repeat && <span>Every {new Date(task.start).toLocaleDateString("en-US", { weekday: "long", timeZone: task.repeat.timezone })} · </span>}
                        {!task.repeat && dateInZone(task.start, preview.timezone) !== preview.date && <span>{dayLabel(dateInZone(task.start, preview.timezone))} · </span>}
                        {clock.format(new Date(task.start))} – {clock.format(new Date(task.end))}
                      </span>
                      <span className="my-0.5 block font-semibold">{task.title}</span>
                      {task.repeat && <span className="block text-sm font-medium">{seriesRange(task)}</span>}
                      <span className="block text-sm text-fg-muted">{task.reason}</span>
                      {blocked && (
                        <span role="alert" className="mt-2 block rounded-lg bg-task-soft p-2 text-sm text-task-ink">
                          Already busy on {task.conflicts?.map((iso) => dayLabel(iso.slice(0, 10))).join(", ")}. Choose another time or resolve the conflicts before adding this series.
                        </span>
                      )}
                      {done && <span className="mt-1 flex items-center gap-1 text-xs"><Check size={12} /> {done.message}</span>}
                    </span>
                  </label>
                );
              })}
              {!!preview.unscheduled.length && (
                <div className="rounded-panel-inner bg-task-soft p-panel text-sm text-task-ink [overflow-wrap:anywhere]">
                  <p className="font-semibold">Couldn’t fit</p>
                  <ul className="ml-4 list-disc">{preview.unscheduled.map((item, i) => <li key={i}>{item}</li>)}</ul>
                </div>
              )}
              {!preview.suggestions.length && !preview.unscheduled.length && (
                <p role="status" className="text-sm text-fg-muted">No suggestions yet. Try shorter tasks or choose a different day.</p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="outline" disabled={saving} onClick={() => { setError(""); setPreview(null); }}>
                Edit request
              </Button>
              {preview.suggestions.length > 0 && (
                <Button disabled={!choices.length} loading={saving} onClick={save}>
                  {saving ? "Saving…" : series
                    ? `Add series · ${series.count} dates`
                    : choices.length
                      ? `Add ${choices.length} event${choices.length === 1 ? "" : "s"} · ${formatDuration(minutes)}`
                      : "Select events"}
                </Button>
              )}
            </div>
          </>
        )}
        {error && <p role="alert" className="break-words rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
