"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PriorityPicker } from "@/app/components/PriorityPicker";
import { Shell } from "@/app/components/Shell";
import { ActiveIntents, EmptySchedule } from "@/app/components/ActiveIntents";
import { control, IntentError, IntentWorkspace, pageTitle, PendingIcon, primary, removeButton, titleControl } from "@/app/components/IntentControls";
import {
  api,
  createIntent,
  formatDuration,
  type AttendeeBusy,
  type Intent,
  type Priority,
} from "@/app/lib/api";
import { Plus, Trash2, Video } from "lucide-react";

interface BusyRow {
  id: number;
  start: string;
  end: string;
  attendee: string;
}

const EMPTY_ROW: BusyRow = { id: 0, start: "", end: "", attendee: "" };

/** Smart Meeting creation - the one intent kind whose scheduling engine
 *  (attendee free/busy intersection, `Intent.blocked_slots`) already exists
 *  and is tested server-side but had no way to reach it from the app. */
export default function Meetings() {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [priority, setPriority] = useState<Priority>(2);
  const [rows, setRows] = useState<BusyRow[]>([{ ...EMPTY_ROW }]);
  const nextRange = useRef(1);

  const load = useCallback(async () => {
    try {
      setIntents(await api.intents());
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reach the scheduler.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const meetings = intents.filter((i) => i.kind === "meeting");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const attendee_busy: AttendeeBusy[] = rows
        .filter((r) => r.start && r.end)
        .map((r) => ({
          start: new Date(r.start).toISOString(),
          end: new Date(r.end).toISOString(),
          ...(r.attendee.trim() ? { attendee: r.attendee.trim() } : {}),
        }));

      await createIntent({
        title: title.trim(),
        kind: "meeting",
        priority,
        minutes_per_period: minutes,
        min_chunk_minutes: minutes,
        max_chunk_minutes: minutes,
        attendee_busy,
      });
      setTitle("");
      setRows([{ ...EMPTY_ROW }]);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save that meeting.");
    } finally {
      setSaving(false);
    }
  }

  function updateRow(id: number, patch: Partial<BusyRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  return (
    <Shell onPlanChange={load}>
      <IntentWorkspace>
        <header className="mb-6">
          <h1 className={pageTitle}>Meetings</h1>
          <p className="mt-1 text-[15px] text-fg-muted">
            Block out times when attendees are busy. These times stay off your calendar.
          </p>
        </header>
        {error && <div className="mb-5"><IntentError>{error}</IntentError></div>}

        <div className="grid items-start gap-6 @min-[940px]/workspace:grid-cols-[minmax(0,1.7fr)_minmax(330px,1fr)]">
          <form onSubmit={save} className="@container/form min-w-0 rounded-2xl border border-line bg-surface shadow-sm">
            <div className="grid gap-4 border-b border-line p-4 sm:p-6 @min-[440px]/form:grid-cols-[1fr_140px]">
              <label className="min-w-0">
                <span className="mb-2 block text-lg font-semibold tracking-tight">Meeting title</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Weekly sync"
                  className={titleControl}
                />
              </label>
              <label>
                <span className="mb-2 block text-lg font-semibold tracking-tight">Duration</span>
                <select
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  className={titleControl}
                >
                  {[15, 30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>{m} min</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="p-4 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-fg">
                  Attendee busy times
                </h2>
                <motion.button
                  type="button"
                  onClick={() => {
                    const id = nextRange.current++;
                    setRows((prev) => [...prev, { ...EMPTY_ROW, id }]);
                  }}
                  whileTap={{ scale: 0.96 }}
                  className="inline-flex min-h-9 items-center gap-1.5 pointer-coarse:min-h-11 rounded-[10px] bg-ai-soft px-3 text-sm font-semibold text-ai-ink transition-colors hover:ring-1 hover:ring-accent/40"
                >
                  <Plus size={16} /> Add range
                </motion.button>
              </div>
              <div className="relative divide-y divide-line">
                <AnimatePresence initial={false} mode="popLayout">
                  {rows.map((row, index) => (
                    <motion.div
                      key={row.id}
                      role="group"
                      aria-label={`Busy range ${index + 1}`}
                      layout="position"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 8, pointerEvents: "none" }}
                      className="grid grid-cols-1 items-end gap-3 py-4 first:pt-0 last:pb-0 @min-[540px]/form:grid-cols-2"
                    >
                      <label className="min-w-0">
                        <span className="mb-1.5 block text-sm font-semibold text-fg">Start</span>
                        <input
                          type="datetime-local"
                          value={row.start}
                          onChange={(e) => updateRow(row.id, { start: e.target.value })}
                          className={control}
                        />
                      </label>
                      <label className="min-w-0">
                        <span className="mb-1.5 block text-sm font-semibold text-fg">End</span>
                        <input
                          type="datetime-local"
                          value={row.end}
                          onChange={(e) => updateRow(row.id, { end: e.target.value })}
                          className={control}
                        />
                      </label>
                      <div className="col-span-full flex items-end gap-3">
                        <label className="min-w-0 grow">
                          <span className="mb-1.5 block text-sm font-semibold text-fg">Attendee <span className="font-normal text-fg-muted">(optional)</span></span>
                          <input
                            value={row.attendee}
                            onChange={(e) => updateRow(row.id, { attendee: e.target.value })}
                            placeholder="Name or email"
                            className={control}
                          />
                        </label>
                        {rows.length > 1 && (
                          <motion.button
                            type="button"
                            onClick={() => setRows((prev) => prev.filter((range) => range.id !== row.id))}
                            disabled={rows.length === 1}
                            aria-label="Remove range"
                            whileTap={{ scale: 0.9 }}
                            className={`${removeButton} mb-1 justify-self-end pointer-coarse:mb-0`}
                          >
                            <Trash2 size={17} aria-hidden />
                          </motion.button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {rows.every((r) => !r.start || !r.end) && (
                <p className="mt-3 text-sm text-fg-muted">
                  Leave the times blank to use only your calendar.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line p-4 sm:px-6 sm:py-5">
              <div className="min-w-0">
                <div className="mb-2 text-sm font-semibold text-fg">Priority</div>
                <PriorityPicker value={priority} onChange={setPriority} />
              </div>
              <motion.button
                type="submit"
                disabled={!title.trim() || saving}
                whileTap={{ scale: 0.97 }}
                aria-busy={saving}
                className={`${primary} w-full sm:w-auto`}
              >
                {saving ? <PendingIcon /> : <Plus size={19} aria-hidden />}
                {saving ? "Scheduling…" : "Add meeting"}
              </motion.button>
            </div>
          </form>

          <ActiveIntents
            title="Active meetings"
            items={meetings}
            loading={!loaded}
            onRemoved={load}
            onError={setError}
            empty={!error && (
              <EmptySchedule kind="meeting" title="No meetings yet">
                Add a title and duration to find a time.
              </EmptySchedule>
            )}
          >
            {(meeting) => {
              const ranges = meeting.blocked_slots?.length ?? 0;
              return (
                <>
                  {formatDuration(meeting.minutes_per_period)}
                  {ranges > 0 && ` · ${ranges} busy range${ranges === 1 ? "" : "s"} avoided`}
                  {meeting.zoom_join_url && (
                    <div>
                      <a
                        href={meeting.zoom_join_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-xl bg-fixed-soft px-3 text-[13px] font-semibold text-fixed-ink hover:underline"
                      >
                        <Video size={16} /> Join Zoom
                      </a>
                    </div>
                  )}
                </>
              );
            }}
          </ActiveIntents>
        </div>
      </IntentWorkspace>
    </Shell>
  );
}
