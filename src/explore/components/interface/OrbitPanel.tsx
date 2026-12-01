"use client";

import { ArrowUpRight, Check, MapPin } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import PanelFrame from "@/explore/components/panels/PanelFrame";
import { regionById, regionKicker } from "@/explore/data/regions";
import { worldById, type Landmark } from "@/explore/data/worlds";
import { orbitView } from "@/explore/lib/orbit";
import { cn } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";

/** The id a charted landmark is stored under in the store's `found` list. */
export const siteId = (world: string, landmark: string) => `site-${world}-${landmark}`;

/**
 * Close orbit of a world: its landmarks, one card each. Choosing one swings
 * the camera round to it and charts it (an optional discovery); most lead on
 * to the portfolio content they're named for. Arrow keys or dragging turn the
 * view; Escape (or the close button) leaves orbit.
 */
export default function OrbitPanel() {
  const orbit = useWorld((s) => s.orbit);
  return <AnimatePresence>{orbit && worldById[orbit] && <OrbitDialog key={orbit} id={orbit} />}</AnimatePresence>;
}

function OrbitDialog({ id }: { id: string }) {
  const world = worldById[id];
  const region = regionById[world.region];
  const found = useWorld((s) => s.found);
  const find = useWorld((s) => s.find);
  const setOrbit = useWorld((s) => s.setOrbit);
  const openPanel = useWorld((s) => s.openPanel);
  const [selected, setSelected] = useState<Landmark | null>(null);

  const choose = (l: Landmark) => {
    setSelected(l);
    orbitView.follow = l.id;
    orbitView.selected = l.id;
    orbitView.goal = null;
    find(siteId(world.id, l.id));
  };
  const charted = world.landmarks.filter((l) => found.includes(siteId(world.id, l.id))).length;

  return (
    <PanelFrame
      eyebrow={`${regionKicker(region)} · ${region.name} · In orbit`}
      title={world.name}
      tagline={world.description}
      accent={world.look.atmosphere}
      onClose={() => setOrbit(null)}
      closeLabel="Leave orbit (Escape)"
    >
      <p className="text-sm text-cream/60">
        {charted} of {world.landmarks.length} landmarks charted. Choose one to fly over it.
      </p>
      <ul className="mt-5 grid gap-2" aria-label={`Landmarks on ${world.name}`}>
        {world.landmarks.map((l) => {
          const isCharted = found.includes(siteId(world.id, l.id));
          const isSelected = selected?.id === l.id;
          return (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => choose(l)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors",
                  isSelected ? "border-gold/60 bg-gold/10" : "border-cream/10 hover:border-gold/40 hover:bg-cream/5",
                )}
              >
                <MapPin aria-hidden="true" className={cn("h-4 w-4 shrink-0", isCharted ? "text-warm-yellow" : "text-dusty-blue")} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-cream">{l.name}</span>
                  <span className="block text-xs text-cream/50">{isCharted ? "Charted" : "Not yet charted"}</span>
                </span>
                {isCharted && <Check aria-hidden="true" className="h-4 w-4 text-gold" />}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 min-h-[7.5rem] border-t border-gold/15 pt-5" aria-live="polite">
        {selected ? (
          <>
            <p className="astra-eyebrow">Landmark</p>
            <p className="mt-2 font-display text-xl font-bold leading-tight text-cream">{selected.name}</p>
            <p className="mt-2 text-sm leading-relaxed text-cream/75">{selected.note}</p>
            {selected.link && (
              <button type="button" onClick={() => openPanel(selected.link!.panel)} className="astra-button mt-5">
                {selected.link.label}
                <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
          </>
        ) : (
          <p className="text-sm leading-relaxed text-cream/50">
            <span className="touch-ui:hidden">Arrow keys or drag to circle the world · scroll to come closer.</span>
            <span className="hidden touch-ui:inline">Drag the world to circle it.</span>
          </p>
        )}
      </div>
    </PanelFrame>
  );
}
