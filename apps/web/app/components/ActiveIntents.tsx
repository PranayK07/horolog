"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trash2 } from "lucide-react";
import { Glyph } from "@/app/components/Glyph";
import { PendingIcon, removeButton } from "@/app/components/IntentControls";
import { PriorityLabel } from "@/app/components/PriorityPicker";
import { IntentSkeleton } from "@/app/components/Skeleton";
import { api, type Intent, type IntentKind } from "@/app/lib/api";

export const kindTone = {
  task: "bg-task-soft text-task-ink",
  habit: "bg-habit-soft text-habit-ink",
  focus: "bg-focus-soft text-focus-ink",
  meeting: "bg-meeting-soft text-meeting-ink",
  buffer: "bg-buffer-soft text-buffer-ink",
};

export function EmptySchedule({ kind, title, children }: {
  kind: IntentKind;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="px-5 py-10 text-center">
      <div className={`mx-auto mb-3 grid size-12 place-items-center rounded-2xl ${kindTone[kind]}`}>
        <Glyph kind={kind} size={26} />
      </div>
      <h3 className="font-semibold text-fg">{title}</h3>
      <div className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-fg-muted">{children}</div>
    </div>
  );
}

export function ActiveIntents({
  title, items, loading, empty, children, onRemoved, onError,
}: {
  title: string;
  items: Intent[];
  loading: boolean;
  empty: ReactNode;
  children: (intent: Intent) => ReactNode;
  onRemoved: () => Promise<void>;
  onError: (error: string) => void;
}) {
  const [removing, setRemoving] = useState<string | null>(null);

  async function remove(id: string) {
    setRemoving(id);
    try {
      await api.remove(id);
      await onRemoved();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not remove that.");
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-sm">
      <h2 className="border-b border-line px-5 py-4 text-xl font-semibold tracking-tight text-fg">
        {title}
      </h2>
      {loading ? <IntentSkeleton /> : (
        <>
          {items.length === 0 && empty}
          <ul className="relative divide-y divide-line">
            <AnimatePresence initial={false} mode="popLayout">
              {items.map((item) => (
                <motion.li
                  key={item.id}
                  layout="position"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 8, pointerEvents: "none" }}
                  className="flex items-start gap-3 px-4 py-5 sm:px-5"
                >
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${kindTone[item.kind]}`}>
                    <Glyph kind={item.kind} size={22} />
                  </span>
                  <div className="min-w-0 grow [overflow-wrap:anywhere]">
                    <h3 className="text-[17px] font-semibold leading-snug text-fg">{item.title}</h3>
                    <div className="mt-1 text-sm leading-relaxed text-fg-muted tabular-nums">{children(item)}</div>
                    <div className="mt-2 flex text-[13px] font-medium text-fg-muted">
                      <PriorityLabel value={item.priority} />
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    onClick={() => void remove(item.id)}
                    disabled={removing !== null}
                    aria-busy={removing === item.id}
                    aria-label={`Remove ${item.title}`}
                    whileTap={{ scale: 0.9 }}
                    className={removeButton}
                  >
                    {removing === item.id ? <PendingIcon /> : <Trash2 size={17} aria-hidden />}
                  </motion.button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
    </section>
  );
}
