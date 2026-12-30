"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Glyph } from "@/app/components/Glyph";
import { PriorityPicker } from "@/app/components/PriorityPicker";
import { Shell } from "@/app/components/Shell";
import { motion } from "framer-motion";
import { ActiveIntents, EmptySchedule, kindTone } from "@/app/components/ActiveIntents";
import { Choices, control, IntentError, IntentWorkspace, pageTitle, PendingIcon, primary, titleControl } from "@/app/components/IntentControls";
import {
  api,
  createIntent,
  formatDuration,
  type EnergyLevel,
  type Intent,
  type Plan,
  type Priority,
} from "@/app/lib/api";
import { Plus, Zap, Dumbbell, Target, Utensils, Inbox } from "lucide-react";

/** Focus needs a >=90m minimum sitting (see docs/ARCHITECTURE.md's model
 *  table: `kind=focus, weekly, >=90m chunks`), enforced with a floor rather
 *  than by mutating the visible Duration input the user is controlling. */
const FOCUS_MIN_CHUNK = 90;

const PRESETS = [
  { title: "Gym", icon: Dumbbell, tone: "text-habit-ink", kind: "habit", times: 3, weeklyHours: 5, minutes: 60, from: 600, to: 960, priority: 4 },
  { title: "Deep work", icon: Target, tone: "text-focus-ink", kind: "focus", times: 5, weeklyHours: 10, minutes: 120, from: 540, to: 720, priority: 2 },
  { title: "Lunch", icon: Utensils, tone: "text-buffer-ink", kind: "habit", times: 5, weeklyHours: 5, minutes: 45, from: 720, to: 840, priority: 3 },
  { title: "Inbox & admin", icon: Inbox, tone: "text-task-ink", kind: "habit", times: 5, weeklyHours: 5, minutes: 30, from: 960, to: 1080, priority: 4 },
] as const;

function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function toMinutes(value: string): number {
  const [h = "0", m = "0"] = value.split(":");
  return Number(h) * 60 + Number(m);
}

export default function Habits() {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"habit" | "focus">("habit");
  const [times, setTimes] = useState(3);
  const [weeklyHours, setWeeklyHours] = useState(5);
  const [minutes, setMinutes] = useState(60);
  const [from, setFrom] = useState(600);
  const [to, setTo] = useState(960);
  const [priority, setPriority] = useState<Priority>(4);
  const [energy, setEnergy] = useState<EnergyLevel | "">("");

  const load = useCallback(async () => {
    try {
      const [i, p] = await Promise.all([api.intents(), api.plan()]);
      setIntents(i);
      setPlan(p);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reach the scheduler.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const habits = useMemo(
    () => intents.filter((i) => i.period_days !== null),
    [intents],
  );

  const chunkMinutes = kind === "focus" ? Math.max(minutes, FOCUS_MIN_CHUNK) : minutes;
  const windowTooSmall = to - from < chunkMinutes;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || windowTooSmall || saving) return;
    setSaving(true);
    setError(null);
    try {
      await createIntent({
        title: title.trim(),
        kind,
        priority,
        energy: energy || undefined,
        minutes_per_period: kind === "focus" ? weeklyHours * 60 : times * minutes,
        period_days: 7,
        min_chunk_minutes: chunkMinutes,
        max_chunk_minutes: chunkMinutes,
        max_per_day: kind === "focus" ? undefined : 1,
        window_start_min: from,
        window_end_min: to,
      });
      setTitle("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save that routine.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Shell onPlanChange={load}>
      <IntentWorkspace>
        <header className="mb-6">
          <h1 className={pageTitle}>Habits &amp; focus time</h1>
          <p className="mt-1 text-[15px] text-fg-muted">
            Horolog moves recurring sessions around your calendar as it changes.
          </p>
        </header>
        {error && <div className="mb-5"><IntentError>{error}</IntentError></div>}

        <div className="grid items-start gap-6 @min-[940px]/workspace:grid-cols-[minmax(0,1.7fr)_minmax(330px,1fr)]">
          <form onSubmit={save} className="@container/form min-w-0 rounded-2xl border border-line bg-surface shadow-sm">
            <div className="p-4 pb-0 sm:p-6 sm:pb-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="habit-title" className="text-lg font-semibold tracking-tight">Routine name</label>
                <Choices
                  label="Routine type"
                  options={["habit", "focus"] as const}
                  value={kind}
                  onChange={(k) => {
                    setKind(k);
                    // Keep the current duration within the next mode's options.
                    setMinutes(k === "focus" ? Math.max(FOCUS_MIN_CHUNK, minutes) : Math.min(120, minutes));
                  }}
                  tone={(k) => kindTone[k]}
                >
                  {(k) => <><Glyph kind={k} size={17} />{k}</>}
                </Choices>
              </div>
              <input
                id="habit-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === "focus" ? "What needs your focus?" : "What do you want to repeat?"}
                className={titleControl}
              />
              <div role="group" aria-label="Quick presets" className="mt-3 grid grid-cols-2 gap-2 @min-[500px]/form:flex @min-[500px]/form:flex-wrap">
                {PRESETS.map((preset) => {
                  const Icon = preset.icon;
                  const selected = title === preset.title && kind === preset.kind && minutes === preset.minutes
                    && from === preset.from && to === preset.to && priority === preset.priority
                    && (kind === "focus" ? weeklyHours === preset.weeklyHours : times === preset.times);
                  return (
                    <motion.button
                      key={preset.title}
                      type="button"
                      onClick={() => {
                        setTitle(preset.title);
                        setKind(preset.kind);
                        setTimes(preset.times);
                        setWeeklyHours(preset.weeklyHours);
                        setMinutes(preset.minutes);
                        setFrom(preset.from);
                        setTo(preset.to);
                        setPriority(preset.priority);
                      }}
                      aria-pressed={selected}
                      whileTap={{ scale: 0.96 }}
                      className="inline-flex min-h-9 items-center gap-2 rounded-[10px] bg-sunk px-2 @min-[350px]/form:px-3 text-sm font-medium text-fg transition-colors hover:bg-ai-soft aria-pressed:bg-ai-soft aria-pressed:text-ai-ink aria-pressed:ring-1 aria-pressed:ring-accent pointer-coarse:min-h-11"
                    >
                      <Icon size={16} className={preset.tone} aria-hidden />
                      {preset.title}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-5 p-4 sm:p-6">
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 @max-[318px]/form:grid-cols-1 @min-[648px]/form:grid-cols-4">
                {kind === "focus" ? (
                  <Field label="Hours per week">
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={weeklyHours}
                      onChange={(e) => setWeeklyHours(Math.max(1, Number(e.target.value)))}
                      className={control}
                    />
                  </Field>
                ) : (
                  <Field label="Times per week">
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={times}
                      onChange={(e) => setTimes(Math.max(1, Number(e.target.value)))}
                      className={control}
                    />
                  </Field>
                )}
                <Field label={kind === "focus" ? "Focus block" : "Session length"}>
                  <select
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                    className={control}
                  >
                    {(kind === "focus" ? [90, 120, 150, 180] : [15, 30, 45, 60, 90, 120]).map((m) => (
                      <option key={m} value={m}>{m} min</option>
                    ))}
                  </select>
                </Field>
                <Field label="Earliest start">
                  <input type="time" value={clock(from)} onChange={(e) => setFrom(toMinutes(e.target.value))} className={control} />
                </Field>
                <Field label="Latest end">
                  <input type="time" value={clock(to)} onChange={(e) => setTo(toMinutes(e.target.value))} className={control} />
                </Field>
              </div>
              <div aria-hidden>
                <div className="relative h-4 overflow-hidden rounded-full bg-sunk">
                  <motion.div
                    initial={false}
                    animate={{ x: `${from / 1440 * 100}%`, scaleX: Math.max(0, to - from) / 1440 }}
                    className={`absolute inset-0 origin-left ${windowTooSmall ? "bg-critical" : kind === "focus" ? "bg-focus" : "bg-habit"}`}
                  />
                  <div className="absolute inset-0 flex justify-evenly">
                    {Array.from({ length: 23 }, (_, i) => <span key={i} className="w-px bg-surface/75" />)}
                  </div>
                </div>
                <div className="mt-1.5 flex justify-between text-[13px] font-medium text-fg-muted tabular-nums">
                  <span>12 am</span><span>6 am</span><span>Noon</span><span>6 pm</span><span>12 am</span>
                </div>
              </div>
              {windowTooSmall && (
                <IntentError>
                  Allow at least {formatDuration(chunkMinutes)} between the earliest start and latest end.
                </IntentError>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-4 border-t border-line pt-5 @min-[700px]/form:gap-x-6">
                <div className="min-w-0">
                  <div className="mb-2 text-sm font-semibold text-fg">Priority</div>
                  <PriorityPicker value={priority} onChange={setPriority} />
                </div>
                <div className="min-w-0">
                  <div className="mb-2 text-sm font-semibold text-fg">Energy</div>
                  <Choices
                    label="Energy"
                    options={["high", "medium", "low"] as const}
                    value={energy}
                    onChange={(level) => setEnergy(energy === level ? "" : level)}
                    tone={() => "bg-buffer-soft text-buffer-ink"}
                  >
                    {(level) => <><Zap size={15} className={energy === level ? "fill-buffer text-buffer-ink" : ""} />{level}</>}
                  </Choices>
                </div>
              </div>
            </div>
            <div className="flex justify-end border-t border-line p-4 sm:px-6">
              <motion.button
                type="submit"
                disabled={!title.trim() || windowTooSmall || saving}
                whileTap={{ scale: 0.97 }}
                aria-busy={saving}
                className={`${primary} w-full sm:w-auto`}
              >
                {saving ? <PendingIcon /> : <Plus size={19} aria-hidden />}
                {saving ? "Scheduling…" : "Add routine"}
              </motion.button>
            </div>
          </form>

          <ActiveIntents
            title="Active routines"
            items={habits}
            loading={!plan && !error}
            onRemoved={load}
            onError={setError}
            empty={!error && (
              <EmptySchedule kind="habit" title="No active routines">
                Choose a preset or enter a routine name to get started.
              </EmptySchedule>
            )}
          >
            {(habit) => {
              const blocks = plan?.blocks.filter((b) => b.intent_id === habit.id) ?? [];
              const fixed = habit.min_chunk_minutes === habit.max_chunk_minutes;
              const cadence = fixed
                ? `${Math.round(habit.minutes_per_period / habit.min_chunk_minutes)}× weekly · ${formatDuration(habit.min_chunk_minutes)} each`
                : `${formatDuration(habit.minutes_per_period)} weekly · ${formatDuration(habit.min_chunk_minutes)}–${formatDuration(habit.max_chunk_minutes)} blocks`;
              return (
                <>
                  <span className="block">{cadence}</span>
                  <span className={`font-semibold ${habit.kind === "focus" ? "text-focus-ink" : "text-habit-ink"}`}>{blocks.length} scheduled</span>
                </>
              );
            }}
          </ActiveIntents>
        </div>
      </IntentWorkspace>
    </Shell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col">
      <span className="mb-2 grow text-sm font-semibold text-fg">
        {label}
      </span>
      {children}
    </label>
  );
}
