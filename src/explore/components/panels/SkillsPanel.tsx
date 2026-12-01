"use client";

import { useEffect, useRef } from "react";
import SkillsContent from "@/explore/components/content/SkillsContent";
import { useWorld } from "@/explore/store/world";

/** The Nebula of Knowledge: every skill, with the chosen crystal's category highlighted. */
export default function SkillsPanel({ item }: { item?: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [item]);

  return (
    <div ref={root}>
      <SkillsContent selected={item} onSelect={(id) => openPanel({ destination: "knowledge", item: id })} />
    </div>
  );
}
