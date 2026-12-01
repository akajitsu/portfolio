"use client";

import { cn } from "@/explore/lib/utils";

/** An on/off switch (a real `role="switch"` button). Label it with `labelledBy` or `label`. */
export default function Switch({
  checked,
  onChange,
  labelledBy,
  label,
  describedBy,
}: {
  checked: boolean;
  onChange: () => void;
  labelledBy?: string;
  label?: string;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      aria-describedby={describedBy}
      onClick={onChange}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
        checked ? "border-gold/70 bg-gold/30" : "border-cream/25 bg-cream/5",
      )}
    >
      <span className={cn("absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all duration-300", checked ? "left-[1.35rem] bg-warm-yellow" : "left-0.5 bg-cream/50")} />
    </button>
  );
}
