import { journey } from "@/explore/data/experience";
import { cn } from "@/explore/lib/utils";
import type { TimelineKind } from "@/explore/types/portfolio";

const KIND_LABEL: Record<TimelineKind, string> = {
  education: "Education",
  work: "Work",
  leadership: "Leadership",
  project: "Project",
  milestone: "Milestone",
  learning: "Learning",
};

type Props = {
  /** Index into `journey` to highlight (the star the visitor chose). */
  selected?: number;
  /** When given, entries become buttons (inside the 3D panel). */
  onSelect?: (index: number) => void;
};

/**
 * The journey as a vertical constellation: newest first, one star per entry.
 * Entries not yet written show as an unlit star, never as instructions.
 */
export default function ExperienceTimeline({ selected, onSelect }: Props) {
  return (
    <ol className="relative ml-2 space-y-2 border-l border-gold/20">
      {journey.map((entry, i) => {
        const isSelected = selected === i;
        const body = entry.placeholder ? (
          <>
            <p className="astra-eyebrow text-cream/35">{entry.title}</p>
            {/* The site's own words for a milestone not written yet. */}
            <p className="mt-1 text-base font-medium text-cream/40">More to come.</p>
          </>
        ) : (
          <>
            <p className="astra-eyebrow">
              {KIND_LABEL[entry.kind]}
              {entry.period && <span className="text-cream/45"> · {entry.period}</span>}
              {entry.current && <span className="ml-2 text-warm-yellow">Now</span>}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold leading-snug text-cream">{entry.title}</h3>
            {entry.org && <p className="text-sm text-cream/60">{entry.org}</p>}
            {entry.description && <p className="astra-body mt-2">{entry.description}</p>}
          </>
        );
        return (
          <li key={`${entry.title}-${i}`} className="relative pl-7">
            <span
              aria-hidden="true"
              className={cn(
                "absolute -left-[5px] top-5 h-2.5 w-2.5 rotate-45 border",
                entry.placeholder ? "border-dusty-blue/50 bg-midnight" : isSelected ? "border-warm-yellow bg-warm-yellow shadow-[0_0_12px_#f6d48a]" : "border-gold bg-gold/70",
              )}
            />
            {onSelect && !entry.placeholder ? (
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-current={isSelected ? "true" : undefined}
                className={cn("astra-entry w-full text-left", isSelected && "astra-entry--selected")}
              >
                {body}
              </button>
            ) : (
              <div className={cn("astra-entry", isSelected && "astra-entry--selected")}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
