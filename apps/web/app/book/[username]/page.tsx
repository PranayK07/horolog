"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarIcon, Check, Clock, Globe, Loader2 } from "lucide-react";
import { BrandMark } from "@/app/components/BrandMark";
import { cn } from "@/lib/utils";
import { booking, type Booked, type FreeSlot } from "@/app/lib/api";

const LENGTHS = [15, 30, 45, 60] as const;
const DAYS = 7;
const spring = { type: "spring", stiffness: 430, damping: 32 } as const;
const field = "h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-fg transition-colors focus:border-accent sm:text-sm";

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function SlotTime({ slot }: { slot: FreeSlot }) {
  return (
    <span className="tabular-nums">
      <time dateTime={slot.start}>
        {new Date(slot.start).toLocaleString(undefined, {
          weekday: "long",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}
      </time>{" "}
      <span className="whitespace-nowrap">– <time dateTime={slot.end}>{clock(slot.end)}</time></span>
    </span>
  );
}

/** A public booking link.
 *
 *  Every time shown comes from `/api/availability`, which reports *true* free
 *  time: hours currently holding flexible focus work are still offered, because
 *  accepting one pushes that work elsewhere rather than colliding with it. Only
 *  real commitments close a slot.
 */
export default function BookingPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const reduced = useReducedMotion();
  const [minutes, setMinutes] = useState<number>(30);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<FreeSlot | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmed, setConfirmed] = useState<Booked | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const confirmationRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (confirmed) confirmationRef.current?.focus();
    else if (error) errorRef.current?.focus();
  }, [confirmed, error]);

  useEffect(() => {
    let live = true;
    setSlots(null);
    setError(null);
    setChosen(null);
    booking
      .availability(minutes, DAYS)
      .then((found) => live && setSlots(found))
      .catch((cause: Error) => live && setError(cause.message));
    return () => {
      live = false;
    };
  }, [minutes]);

  // Grouped in the viewer's own zone — a guest picks a time in the timezone
  // they live in, and the API is told the absolute instant either way.
  const byDay = useMemo(() => {
    const groups = new Map<string, FreeSlot[]>();
    for (const slot of slots ?? []) {
      const day = new Date(slot.start).toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      });
      const entries = groups.get(day);
      if (entries) entries.push(slot);
      else groups.set(day, [slot]);
    }
    return [...groups];
  }, [slots]);

  async function confirm() {
    if (!chosen || !name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      setConfirmed(await booking.book({ name: name.trim(), email: email.trim(), start: chosen.start, minutes }));
    } catch (cause) {
      setError((cause as Error).message);
      // The slot may have gone while the form was open; reload what is left.
      setChosen(null);
      await booking.availability(minutes, DAYS).then(setSlots).catch(() => undefined);
    } finally {
      setSaving(false);
    }
  }

  if (confirmed) {
    return (
      <main key="confirmation" id="main" className="workspace painting grid min-h-dvh place-items-center p-4 text-fg">
        <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-7 text-center shadow-lg sm:p-10">
          <motion.div
            initial={reduced ? false : { scale: 0.5, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={spring}
            className="mx-auto mb-5 grid size-16 place-items-center rounded-full bg-ok-soft text-ok"
          >
            <Check size={32} strokeWidth={2.5} aria-hidden />
          </motion.div>
          <h1 ref={confirmationRef} tabIndex={-1} className="mb-2 text-[28px] font-semibold tracking-tight focus:outline-none">
            You&apos;re booked
          </h1>
          <p className="font-medium text-ai-ink"><SlotTime slot={confirmed} /></p>
          {confirmed.rescheduled_blocks > 0 && (
            <p className="mt-4 text-sm text-fg-muted [overflow-wrap:anywhere]">
              {confirmed.rescheduled_blocks} of {username}&apos;s flexible{" "}
              {confirmed.rescheduled_blocks === 1 ? "block" : "blocks"} moved to make room.
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="workspace painting flex min-h-dvh items-center justify-center p-3 text-fg sm:p-6">
      <div className="w-full max-w-[900px] overflow-hidden rounded-3xl border border-line bg-surface shadow-lg">
        <header className="flex items-center gap-3.5 border-b border-line px-4 py-5 sm:gap-4 sm:px-7 sm:py-6">
          <BrandMark className="size-11 shrink-0 sm:size-12" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-[28px]">
              Meet with {username}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-fg-muted sm:text-sm">
              <Globe size={15} className="shrink-0" aria-hidden /> Times shown in your own timezone
            </p>
          </div>
        </header>

        <div className="grid md:grid-cols-2">
          <section className="min-w-0 p-4 sm:p-7">
            <h2 id="available-times" className="mb-3 text-lg font-semibold tracking-tight">Available times</h2>
            <div className="mb-3 grid grid-cols-4 rounded-xl bg-sunk p-1" role="group" aria-label="Meeting length">
              {LENGTHS.map((length) => (
                <button
                  key={length}
                  type="button"
                  onClick={() => setMinutes(length)}
                  aria-pressed={minutes === length}
                  disabled={saving}
                  className="relative isolate min-h-10 rounded-lg text-sm font-semibold text-fg-muted tabular-nums transition-colors hover:text-fg aria-pressed:text-on-accent pointer-coarse:min-h-11"
                >
                  {minutes === length && (
                    <motion.span
                      aria-hidden
                      className="absolute inset-0 -z-10 rounded-lg bg-accent shadow-sm"
                      initial={false}
                      layoutId={reduced ? undefined : "meeting-length"}
                      transition={spring}
                    />
                  )}
                  {length}m
                </button>
              ))}
            </div>

            {error && (
              <p role="alert" ref={errorRef} tabIndex={-1} className="mb-3 rounded-xl bg-danger-soft p-3 text-sm text-danger [overflow-wrap:anywhere]">
                {error}
              </p>
            )}
            {slots === null && !error && (
              <p role="status" className="flex items-center gap-2 py-3 text-sm text-fg-muted">
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Reading the calendar…
              </p>
            )}
            {slots !== null && slots.length === 0 && (
              <p role="status" className="rounded-xl bg-sunk p-4 text-sm text-fg-muted">
                Nothing open in the next {DAYS} days at this length. Try a shorter meeting.
              </p>
            )}

            {byDay.length > 0 && (
              <div key={minutes} role="radiogroup" aria-labelledby="available-times"
                className="@container/times -mx-1 max-h-[min(40dvh,19rem)] space-y-2 overflow-y-auto scroll-pt-11 px-1 pb-1 md:max-h-[22rem]">
                {byDay.map(([day, entries]) => (
                  <div key={day}>
                    <h3 className="sticky top-0 z-10 bg-surface py-2.5 text-sm font-semibold text-fg-muted">
                      {day}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {entries.map((slot) => {
                        const selected = chosen?.start === slot.start;
                        return (
                          <label key={slot.start} className="relative cursor-pointer">
                            <input
                              type="radio" name="time" checked={selected} disabled={saving}
                              onChange={() => setChosen(slot)}
                              aria-label={`${day}, ${clock(slot.start)}`}
                              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                            />
                            <span className={cn(
                              "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-sm font-semibold tabular-nums transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent @min-[18rem]/times:flex-row @min-[18rem]/times:justify-between @min-[22rem]/times:px-3",
                              selected
                                ? "border-accent bg-ai-soft text-ai-ink shadow-xs ring-1 ring-accent"
                                : "border-line bg-surface peer-hover:border-accent peer-hover:bg-ai-soft/50",
                            )}>
                              {clock(slot.start)}
                              <span className={cn("flex items-center gap-1 text-xs font-medium", !selected && "text-fg-muted")}>
                                {selected && <Check size={14} className="hidden @min-[22rem]/times:block" aria-hidden />}
                                {selected ? "Selected" : "Select"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="min-w-0 border-t border-line bg-background p-4 sm:p-7 md:border-t-0 md:border-l">
            <h2 className="mb-4 text-lg font-semibold tracking-tight">Meeting details</h2>
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-meeting-soft text-meeting-ink">
                  <Clock size={18} aria-hidden />
                </span>
                <div>
                  <h3 className="font-semibold">{minutes} minute sync</h3>
                  <p className="text-sm text-fg-muted">General catch-up or introductory call.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-habit-soft text-habit-ink">
                  <CalendarIcon size={18} aria-hidden />
                </span>
                <div>
                  <h3 className="font-semibold">Fluid scheduling</h3>
                  <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">
                    Focus time still shows as bookable. Taking a slot moves {username}&apos;s
                    flexible work rather than colliding with it.
                  </p>
                </div>
              </div>
            </div>

            <form className="mt-5 space-y-3.5 border-t border-line pt-4" noValidate
              onSubmit={(event) => { event.preventDefault(); void confirm(); }}>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Your name</span>
                <input
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  className={field}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">
                  Email <span className="text-fg-muted">(optional)</span>
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={field}
                />
              </label>
              <div aria-live="polite" className="empty:hidden">
                {chosen && (
                  <motion.div
                    key={chosen.start}
                    initial={reduced ? false : { y: 4 }}
                    animate={{ y: 0 }}
                    transition={spring}
                    className="flex items-center gap-2 text-sm font-semibold text-ai-ink"
                  >
                    <Check size={17} className="shrink-0" aria-hidden />
                    <SlotTime slot={chosen} />
                  </motion.div>
                )}
              </div>
              <button
                type="submit"
                disabled={!chosen || !name.trim() || saving}
                className="flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-3 text-[15px] font-semibold text-on-accent shadow-sm transition-colors hover:bg-accent-hover disabled:bg-sunk disabled:text-fg-muted disabled:shadow-none"
              >
                {saving
                  ? "Booking…"
                  : chosen
                    ? `Book ${clock(chosen.start)}`
                    : "Pick a time first"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
