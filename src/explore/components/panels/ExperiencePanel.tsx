"use client";

import { useEffect, useRef } from "react";
import AchievementsActivities from "@/explore/components/content/AchievementsActivities";
import AchievementsList from "@/explore/components/content/AchievementsList";
import ExperienceTimeline from "@/explore/components/content/ExperienceTimeline";
import { ARCHIVE_ITEM } from "@/explore/lib/interactables";
import { useWorld } from "@/explore/store/world";

/**
 * The Constellation of Experience: the whole journey, with the chosen star
 * highlighted; achievements & extracurricular activities; and the Certificate
 * Archive (opened at the archive when arriving from the archive itself, or
 * from the map).
 */
export default function ExperiencePanel({ item }: { item?: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const root = useRef<HTMLDivElement>(null);
  const archive = item === ARCHIVE_ITEM;
  const selected = item === undefined || archive ? undefined : Number(item);

  // Bring the chosen entry (or the archive) into view.
  useEffect(() => {
    root.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: archive ? "start" : "nearest", behavior: "smooth" });
  }, [selected, archive]);

  return (
    <div ref={root}>
      <ExperienceTimeline selected={selected} onSelect={(i) => openPanel({ destination: "experience", item: String(i) })} />
      <AchievementsActivities />
      <AchievementsList highlighted={archive} />
    </div>
  );
}
