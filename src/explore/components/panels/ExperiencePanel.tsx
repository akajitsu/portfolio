"use client";

import { useEffect, useRef } from "react";
import AchievementsList from "@/explore/components/content/AchievementsList";
import ExperienceTimeline from "@/explore/components/content/ExperienceTimeline";
import { useWorld } from "@/explore/store/world";

/** The Constellation of Experience: the whole journey, with the chosen star highlighted. */
export default function ExperiencePanel({ item }: { item?: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const root = useRef<HTMLDivElement>(null);
  const selected = item === undefined ? undefined : Number(item);

  // Bring the chosen entry into view when arriving from a particular star.
  useEffect(() => {
    root.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  return (
    <div ref={root}>
      <ExperienceTimeline selected={selected} onSelect={(i) => openPanel({ destination: "experience", item: String(i) })} />
      <AchievementsList />
    </div>
  );
}
