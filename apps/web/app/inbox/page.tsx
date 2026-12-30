"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Glyph, KIND_LABEL } from "@/app/components/Glyph";
import { Shell } from "@/app/components/Shell";
import { AnimatePresence, motion } from "framer-motion";
import { EmptySchedule, kindTone } from "@/app/components/ActiveIntents";
import { control, IntentError, IntentWorkspace, pageTitle, PendingIcon, primary, removeButton } from "@/app/components/IntentControls";
import { PriorityLabel } from "@/app/components/PriorityPicker";
import { IntentSkeleton, Skeleton } from "@/app/components/Skeleton";
import {
  PRIORITY_NAME,
  api,
  formatDuration,
  intentToEditPayload,
  minutesBetween,
  type Block,
  type Intent,
  type Plan,
  type Priority,
} from "@/app/lib/api";
import { Trash2, AlertCircle, Clock, Check, CheckCircle, Pencil, X, Undo2 } from "lucide-react";

const progressTone = {
  task: "bg-task", habit: "bg-habit", focus: "bg-focus", meeting: "bg-meeting", buffer: "bg-buffer",
};

export default function Inbox() {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  function release(id: string) {
    setBusy(current => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [completed, setCompleted] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setCompleted(null), []);
  const revision = useRef(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMinutes, setEditMinutes] = useState(60);
  const [editPriority, setEditPriority] = useState<Priority>(3);

  const load = useCallback(async () => {
    // A plan event and a mutation response can trigger overlapping reloads.
    const requestId = ++revision.current;
    try {
      const [i, p] = await Promise.all([api.intents(), api.plan()]);
      if (requestId !== revision.current) return;
      setIntents(i);
      setPlan(p);
      setError(null);
    } catch (caught) {
      if (requestId === revision.current) setError(caught instanceof Error ? caught.message : "Could not reach the scheduler.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const blocks = plan?.blocks ?? [];
    // Repeating goals produce one shortfall per unmet period. Compare the
    // scheduled total with demand for the same horizon, not one week.
    const shortfall = new Map<string, number>();
    for (const { intent_id, shortfall_minutes } of plan?.unmet ?? []) {
      shortfall.set(intent_id, (shortfall.get(intent_id) ?? 0) + shortfall_minutes);
    }
    return intents
      .map((intent) => {
        const mine = blocks
          .filter((b) => b.intent_id === intent.id)
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
        const scheduled = mine.reduce((sum, b) => sum + minutesBetween(b.start, b.end), 0);
        const short = shortfall.get(intent.id) ?? 0;
        const demand = intent.period_days ? scheduled + short : intent.minutes_per_period;
        return {
          intent,
          blocks: mine,
          scheduled,
          short,
          demand,
          next: mine[0] ?? null,
          percent: demand ? Math.min(100, Math.round((scheduled / demand) * 100)) : 0,
        };
      })
      .sort((a, b) => {
        if (a.short !== b.short) return b.short - a.short;
        if (a.intent.priority !== b.intent.priority) return a.intent.priority - b.intent.priority;
        return (a.next ? Date.parse(a.next.start) : Infinity) -
          (b.next ? Date.parse(b.next.start) : Infinity);
      });
  }, [intents, plan]);

  async function remove(id: string) {
    setBusy(current => new Set(current).add(id));
    try {
      await api.remove(id);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not remove that.");
    } finally {
      release(id);
    }
  }

  async function toggleComplete(intent: Intent) {
    const { id } = intent;
    if (busy.has(id) || id in pending) return;
    setPending((current) => ({ ...current, [id]: !intent.completed_at }));
    if (completed === id) dismissNotice();
    try {
      const saved = intent.completed_at ? await api.uncomplete(id) : await api.complete(id);
      setIntents((current) => current.map((item) => item.id === id ? saved : item));
      if (saved.completed_at) setCompleted(id);
      void load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update that.");
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }

  function startEdit(intent: Intent) {
    setEditing(intent.id);
    setEditTitle(intent.title);
    setEditMinutes(intent.minutes_per_period);
    setEditPriority(intent.priority);
  }

  async function saveEdit(intent: Intent) {
    if (!plan) return;
    setBusy(current => new Set(current).add(intent.id));
    try {
      await api.update(intent.id, {
        ...intentToEditPayload(intent, plan.origin),
        title: editTitle.trim() || intent.title,
        minutes_per_period: editMinutes,
        priority: editPriority,
      });
      setEditing(current => current === intent.id ? null : current);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save that edit.");
    } finally {
      release(intent.id);
    }
  }

  const lastCompleted = intents.find((item) => item.id === completed && item.completed_at);

  return (
    <Shell onPlanChange={load}>
      <IntentWorkspace>
        <header className="mb-6">
          <h1 className={pageTitle}>Task inbox</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted tabular-nums">
            {plan ? (
              <>
                <span>{rows.length} {rows.length === 1 ? "item" : "items"}</span>
                <span aria-hidden>·</span>
                <span>{formatDuration(rows.reduce((s, r) => s + r.scheduled, 0))} scheduled</span>
                {!plan.complete && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-critical-soft px-2 py-0.5 text-[13px] font-medium text-critical-ink">
                    <AlertCircle size={14} /> {plan.unmet.length} did not fit
                  </span>
                )}
              </>
            ) : !error && <Skeleton className="h-5 w-52" />}
          </div>
        </header>

        {error && <div className="mb-5"><IntentError>{error}</IntentError></div>}
        {(plan || !error) && (
          <div className="rounded-2xl border border-line bg-surface shadow-sm">
            {!plan ? <IntentSkeleton progress /> : (
              <>
                {rows.length === 0 && !error && (
                  <EmptySchedule kind="task" title="Nothing scheduled yet">
                    Choose <strong className="font-semibold text-fg">Add time</strong> and describe what you need to schedule.
                  </EmptySchedule>
                )}
                <ul className="relative divide-y divide-line">
                  <AnimatePresence initial={false} mode="popLayout">
                    {rows.map(({ intent, blocks, scheduled, short, demand, percent }) => {
                      const done = pending[intent.id] ?? Boolean(intent.completed_at);
                      const working = busy.has(intent.id) || intent.id in pending;
                      return (
                        <motion.li
                          key={intent.id}
                          layout="position"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 8, pointerEvents: "none" }}
                          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-3 p-3.5 sm:gap-x-4 sm:p-5 @min-[760px]/workspace:grid-cols-[auto_minmax(0,1fr)_minmax(280px,0.9fr)_auto] @min-[760px]/workspace:items-center"
                        >
                          {intent.period_days == null ? (
                            <motion.button
                              type="button"
                              onClick={() => void toggleComplete(intent)}
                              aria-disabled={working}
                              aria-busy={intent.id in pending}
                              aria-pressed={done}
                              aria-label={done ? "Mark not done" : "Mark done"}
                              aria-describedby={`title-${intent.id}`}
                              whileTap={{ scale: 0.9 }}
                              className={`grid size-10 place-items-center rounded-xl hover:ring-2 hover:ring-current/30 aria-disabled:pointer-events-none ${done ? "bg-habit-soft text-habit-ink" : kindTone[intent.kind]}`}
                            >
                              <span className={`grid size-[22px] place-items-center rounded-full border-2 ${done ? "border-habit bg-habit text-on-accent" : "border-current"}`}>
                                <motion.span
                                  initial={false}
                                  animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.5 }}
                                >
                                  <Check size={16} strokeWidth={3} aria-hidden />
                                </motion.span>
                              </span>
                            </motion.button>
                          ) : (
                            <span className={`grid size-10 place-items-center rounded-xl ${kindTone[intent.kind]}`}>
                              <Glyph kind={intent.kind} size={22} />
                            </span>
                          )}

                          {editing === intent.id ? (
                            <form
                              className="col-start-2 -col-end-1 grid min-w-0 grid-cols-2 items-end gap-3 @min-[760px]/workspace:grid-cols-[1fr_100px_140px_auto]"
                              noValidate
                              onSubmit={(event) => {
                                event.preventDefault();
                                if (!working) void saveEdit(intent);
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") setEditing(null);
                              }}
                            >
                              <label className="col-span-2 min-w-0 text-[13px] font-medium text-fg-muted @min-[760px]/workspace:col-auto">
                                <span id={`title-${intent.id}`}>Title</span>
                                <input
                                  autoFocus
                                  disabled={working}
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  className={`${control} mt-1`}
                                />
                              </label>
                              <label className="min-w-0 text-[13px] font-medium text-fg-muted">
                                Minutes
                                <input
                                  type="number"
                                  min={15}
                                  step={15}
                                  disabled={working}
                                  value={editMinutes}
                                  onChange={(e) => setEditMinutes(Number(e.target.value))}
                                  className={`${control} mt-1`}
                                />
                              </label>
                              <label className="min-w-0 text-[13px] font-medium text-fg-muted">
                                Priority
                                <select
                                  disabled={working}
                                  value={editPriority}
                                  onChange={(e) => setEditPriority(Number(e.target.value) as Priority)}
                                  className={`${control} mt-1`}
                                >
                                  {([1, 2, 3, 4] as const).map((p) => (
                                    <option key={p} value={p}>{PRIORITY_NAME[p]}</option>
                                  ))}
                                </select>
                              </label>
                              <div className="col-span-2 flex gap-2 @min-[760px]/workspace:col-auto">
                                <motion.button type="submit" disabled={working} whileTap={{ scale: 0.97 }} aria-busy={busy.has(intent.id)} className={primary}>
                                  {busy.has(intent.id) ? <><PendingIcon /> Saving…</> : "Save"}
                                </motion.button>
                                <button
                                  type="button"
                                  onClick={() => setEditing(null)}
                                  className="rounded-xl px-3 text-sm font-medium text-fg-muted hover:bg-sunk hover:text-fg"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <h2
                                  id={`title-${intent.id}`}
                                  className={`text-[17px] font-semibold leading-snug [overflow-wrap:anywhere] sm:text-lg ${done ? "text-fg-muted line-through" : "text-fg"}`}
                                >
                                  {intent.title}
                                </h2>
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-fg-muted tabular-nums">
                                  <span>{KIND_LABEL[intent.kind]}</span>
                                  <PriorityLabel value={intent.priority} />
                                  {intent.period_days && <span>{formatDuration(intent.minutes_per_period)} {intent.period_days === 7 ? "weekly" : `every ${intent.period_days}d`}</span>}
                                </div>
                              </div>

                              <TaskSchedule
                                intent={intent}
                                done={done}
                                blocks={blocks}
                                demand={demand}
                                scheduled={scheduled}
                                percent={percent}
                              />
                              <div className="col-start-3 row-start-1 flex justify-end gap-1 @min-[760px]/workspace:col-start-4 @min-[760px]/workspace:min-w-[76px]">
                                {intent.kind !== "meeting" && (
                                  <motion.button
                                    type="button"
                                    onClick={() => startEdit(intent)}
                                    disabled={working}
                                    aria-label={`Edit ${intent.title}`}
                                    whileTap={{ scale: 0.9 }}
                                    className="grid size-9 place-items-center rounded-[10px] text-fg-muted transition-colors pointer-coarse:size-11 enabled:hover:bg-ai-soft enabled:hover:text-ai-ink disabled:opacity-40"
                                  >
                                    <Pencil size={17} />
                                  </motion.button>
                                )}
                                <motion.button
                                  type="button"
                                  onClick={() => void remove(intent.id)}
                                  disabled={working}
                                  aria-label={`Remove ${intent.title}`}
                                  whileTap={{ scale: 0.9 }}
                                  className={removeButton}
                                >
                                  <Trash2 size={17} />
                                </motion.button>
                              </div>
                              {!done && short > 0 && (
                                <div className="col-span-full flex items-start gap-2 rounded-xl bg-critical-soft px-3 py-2 text-[13px] font-medium text-critical-ink @min-[760px]/workspace:col-start-2 @min-[760px]/workspace:col-end-4">
                                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                                  {formatDuration(short)} could not be placed. Widen its window or lower priority.
                                </div>
                              )}
                            </>
                          )}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </>
            )}
          </div>
        )}

        {lastCompleted && !busy.has(lastCompleted.id) && (
          <CompletionNotice
            key={lastCompleted.id}
            title={lastCompleted.title}
            onUndo={() => void toggleComplete(lastCompleted)}
            onDismiss={dismissNotice}
          />
        )}
      </IntentWorkspace>
    </Shell>
  );
}

function TaskSchedule({ intent, done, blocks, scheduled, demand, percent }: {
  intent: Intent;
  done: boolean;
  blocks: Block[];
  scheduled: number;
  demand: number;
  percent: number;
}) {
  const next = blocks[0];
  return (
    <div className="col-span-full row-start-2 min-w-0 text-sm text-fg-muted tabular-nums @min-[760px]/workspace:col-span-1 @min-[760px]/workspace:col-start-3 @min-[760px]/workspace:row-start-1">
      {done ? (
        <span className="inline-flex items-center gap-1.5 font-semibold text-habit-ink">
          <CheckCircle size={16} /> Done
        </span>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {next ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                  <Clock size={14} className="text-fg-muted" />
                  {new Date(next.start).toLocaleString([], {
                    weekday: "short", hour: "numeric", minute: "2-digit",
                  })}
                </span>
                <span>·</span>
                <span>{blocks.length} {blocks.length === 1 ? "block" : "blocks"}</span>
                <span className="ml-auto font-semibold text-fg">
                  {formatDuration(scheduled)}{scheduled !== demand && ` of ${formatDuration(demand)}`}
                </span>
              </>
            ) : (
              <span className="font-semibold text-critical-ink">Not placed</span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={`Scheduled time for ${intent.title}`}
              aria-valuenow={percent}
              className="h-2.5 grow overflow-hidden rounded-full bg-sunk"
            >
              <motion.div
                initial={false}
                animate={{ scaleX: percent / 100 }}
                className={`h-full origin-left rounded-full ${progressTone[intent.kind]}`}
              />
            </div>
            <span className="min-w-10 text-right text-[13px] font-semibold">{percent}%</span>
          </div>
        </>
      )}
    </div>
  );
}

function CompletionNotice({ title, onUndo, onDismiss }: {
  title: string; onUndo: () => void; onDismiss: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    if (hover || focus) return;
    let timer: ReturnType<typeof setTimeout>;
    function reset() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(onDismiss, 6000);
    }
    reset();
    document.addEventListener("visibilitychange", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      clearTimeout(timer);
    };
  }, [hover, focus, onDismiss]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-line bg-surface py-1.5 pr-2 pl-4 text-sm shadow-pop lg:bottom-6"
    >
      <CheckCircle size={18} className="shrink-0 text-habit" />
      <span role="status" className="truncate font-medium text-fg">Done · {title}</span>
      <button type="button" onClick={onUndo} className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-[10px] px-2 font-semibold text-ai-ink hover:bg-ai-soft">
        <Undo2 size={15} /> Undo
      </button>
      <button type="button" aria-label="Dismiss" onClick={onDismiss} className="grid size-9 shrink-0 place-items-center rounded-[10px] text-fg-muted hover:bg-sunk">
        <X size={15} />
      </button>
    </motion.div>
  );
}
