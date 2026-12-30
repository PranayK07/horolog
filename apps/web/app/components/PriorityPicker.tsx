"use client";

import { Flag } from "lucide-react";
import { Choices } from "@/app/components/IntentControls";
import { PRIORITY_NAME, PRIORITY_TINT, type Priority } from "@/app/lib/api";

const tones = {
  1: "bg-critical-soft text-critical-ink",
  2: "bg-high-soft text-high-ink",
  3: "bg-normal-soft text-normal-ink",
  4: "bg-low-soft text-low-ink",
};

export function PriorityLabel({ value }: { value: Priority }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Flag size={13} strokeWidth={2.25} fill="currentColor" style={{ color: PRIORITY_TINT[value] }} aria-hidden />
      {PRIORITY_NAME[value]}
    </span>
  );
}

export function PriorityPicker({
  value,
  onChange,
}: {
  value: Priority;
  onChange: (priority: Priority) => void;
}) {
  return (
    <Choices
      label="Priority"
      options={[1, 2, 3, 4] as const}
      value={value}
      onChange={onChange}
      tone={(p) => tones[p]}
    >
      {(p) => <PriorityLabel value={p} />}
    </Choices>
  );
}
