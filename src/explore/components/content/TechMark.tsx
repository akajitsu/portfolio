import { skillCategories } from "@/explore/data/skills";
import { iconFor } from "@/explore/lib/techIcons";
import { cn } from "@/explore/lib/utils";

const MONOGRAMS = new Map(skillCategories.flatMap((c) => c.skills.filter((s) => s.monogram).map((s) => [s.name.toLowerCase(), s.monogram!] as const)));

type Props = {
  /** Technology or platform name, e.g. "React" or "GitHub". */
  name: string;
  /** Shown when there's no logo for this name. */
  monogram?: string;
  className?: string;
};

/**
 * A technology's logo drawn in the current text colour (so it takes the
 * interface's gold), or its monogram when no logo is available. Decorative:
 * the name is always written next to it.
 */
export default function TechMark({ name, monogram, className }: Props) {
  const icon = iconFor(name);
  if (icon) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("h-4 w-4 shrink-0 fill-current", className)}>
        <path d={icon.path} />
      </svg>
    );
  }
  // Prefer the monogram you chose in src/data/skills.ts, so a technology looks the same everywhere.
  const text = monogram ?? MONOGRAMS.get(name.trim().toLowerCase()) ?? name.replace(/[^A-Za-z0-9+#]/g, "").slice(0, 2);
  return (
    <span aria-hidden="true" className={cn("inline-grid h-4 min-w-4 shrink-0 place-items-center text-[0.6rem] font-semibold leading-none tracking-tight", className)}>
      {text}
    </span>
  );
}
