"use client";

import { useId, useState, type ReactNode } from "react";
import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import { AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const spring = { type: "spring", stiffness: 540, damping: 34, mass: 0.75 } as const;
const instant = { duration: 0 } as const;

/** Keep the keyboard path instant, including the refresh following a submission. */
export function IntentWorkspace({ children }: { children: ReactNode }) {
  const [pointer, setPointer] = useState(false);
  const reduce = useReducedMotion();
  return (
    <MotionConfig transition={pointer && !reduce ? spring : instant}>
      <main
        onPointerEnter={() => setPointer(true)}
        onPointerDownCapture={() => setPointer(true)}
        onKeyDownCapture={() => setPointer(false)}
        className="@container/workspace mx-auto max-w-[1320px] px-4 py-5 sm:px-7 sm:py-7"
      >
        {children}
      </main>
    </MotionConfig>
  );
}

export const pageTitle = "text-[28px] leading-tight font-semibold tracking-tight text-fg sm:text-3xl";
export const control = "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-base font-medium text-fg tabular-nums placeholder:text-fg-muted transition-colors hover:border-fg-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none sm:text-[15px]";
export const titleControl = cn(control, "h-13 px-4 sm:text-lg");
export const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-6 text-base font-semibold text-on-accent shadow-sm transition-colors enabled:hover:bg-accent-hover disabled:bg-ai-soft disabled:text-ai-ink disabled:shadow-none aria-busy:cursor-wait";
export const removeButton = "grid size-9 shrink-0 place-items-center rounded-[10px] text-fg-muted transition-colors pointer-coarse:size-11 enabled:hover:bg-critical-soft enabled:hover:text-critical-ink disabled:opacity-35 aria-busy:opacity-100";

export function PendingIcon() {
  return <Loader2 size={18} className="shrink-0 motion-safe:animate-spin" aria-hidden />;
}

export function IntentError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl bg-critical-soft p-3 text-sm font-medium text-critical-ink [overflow-wrap:anywhere]">
      <AlertCircle size={17} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/** One moving backdrop per group. The labels and focus targets stay in place. */
export function Choices<T extends number | string>({
  label, options, value, onChange, tone, children,
}: {
  label: string;
  options: readonly T[];
  value: T | "";
  onChange: (option: T) => void;
  tone: (option: T) => string;
  children: (option: T) => ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex max-w-full flex-wrap gap-0.5 rounded-[14px] border border-line bg-surface p-1",
        options.length === 4 && "@max-[392px]/form:grid @max-[392px]/form:grid-cols-2",
      )}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className="relative flex min-h-10 grow pointer-coarse:min-h-11 items-center justify-center rounded-[10px] px-2 text-sm font-semibold text-fg-muted transition-colors hover:text-fg sm:px-2.5 @min-[700px]/form:px-3"
        >
          {option === value && (
            <motion.span
              layoutId={id}
              className={`absolute inset-0 rounded-[10px] ring-1 ring-current/20 ring-inset ${tone(option)}`}
            />
          )}
          <span className={`relative flex items-center gap-1.5 capitalize ${option === value ? "text-fg" : ""}`}>
            {children(option)}
          </span>
        </button>
      ))}
    </div>
  );
}
