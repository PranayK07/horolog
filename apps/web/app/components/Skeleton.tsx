"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import styles from "./Skeleton.module.css";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={cn(styles.placeholder, "rounded-md bg-sunk", className)} />;
}

export function IntentSkeleton({ progress = false }: { progress?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(timer);
  }, []);

  if (slow) {
    return <p role="status" className="p-5 text-sm text-fg-muted">Still loading the schedule…</p>;
  }

  return (
    <div role="status">
      <span className="sr-only">Loading schedule…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 p-4 sm:p-5">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <div className="grow space-y-2.5">
            <Skeleton className={i === 1 ? "h-4 w-2/3" : "h-4 w-1/2"} />
            <Skeleton className="h-3 w-4/5" />
            {progress && <Skeleton className="h-1.5 rounded-full" />}
          </div>
        </div>
      ))}
    </div>
  );
}
