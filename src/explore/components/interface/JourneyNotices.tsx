"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { countByKind, discoveryById, DISCOVERY_LABEL } from "@/explore/data/discoveries";
import { regionById, regionKicker } from "@/explore/data/regions";
import { director } from "@/explore/lib/director";
import { EASE } from "@/explore/lib/motion";
import { useWorld } from "@/explore/store/world";
import type { RegionId } from "@/explore/types/world";

const BANNER_MS = 3800;
const FIND_MS = 4200;

/**
 * "Region 02 · Project Nebula" — announced briefly, in small spaced capitals,
 * each time the ship crosses into a star system while exploring (not during
 * the arrival, not while a panel or the map is open). Screen readers hear it too.
 */
export function RegionBanner() {
  const region = useWorld((s) => s.region);
  const active = useWorld((s) => s.phase === "exploring" && !s.panel && !s.mapOpen);
  const [shown, setShown] = useState<RegionId | null>(null);
  const last = useRef<RegionId | null>(null);

  useEffect(() => {
    if (region === last.current) return;
    last.current = region;
    if (!region || !active) return;
    setShown(region);
    // Only a change of region announces; opening a panel just hides it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);

  // Each announcement fades on its own clock — leaving the system before it's
  // over (easy at boost speed) mustn't leave it on screen.
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), BANNER_MS);
    return () => clearTimeout(t);
  }, [shown]);

  useEffect(() => {
    if (!active) setShown(null);
  }, [active]);

  const r = shown ? regionById[shown] : null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[18%] z-20 flex justify-center px-6">
      <AnimatePresence>
        {r && (
          <motion.div
            key={r.id}
            data-label-avoid
            // A soft pool of night behind the words, so they read over bright nebulae.
            className="flex flex-col items-center rounded-[50%] bg-[radial-gradient(closest-side,rgba(7,12,29,0.7),rgba(7,12,29,0.4)_60%,transparent)] px-12 py-6 text-center"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 1.1, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.7 } }}
          >
            <span className="text-[0.58rem] font-semibold uppercase tracking-[0.36em] text-gold/90">{regionKicker(r)}</span>
            <span className="mt-1.5 font-display text-lg font-bold uppercase tracking-[0.18em] text-cream [text-shadow:0_0_20px_rgba(7,12,29,0.9)] sm:text-xl">
              {r.name}
            </span>
            <span className="mt-1.5 max-w-sm text-xs text-cream/60 [text-shadow:0_0_12px_rgba(7,12,29,0.9)]">{r.description}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** "Hidden star · 3 of 15" — a small card for each optional discovery, then it fades. */
export function FindToast() {
  const found = useWorld((s) => s.found);
  const panelOpen = useWorld((s) => s.panel !== null);
  const seen = useRef(found.length);
  const [current, setCurrent] = useState<{ id: string; count: number } | null>(null);

  useEffect(() => {
    if (panelOpen) setCurrent(null);
  }, [panelOpen]);

  useEffect(() => {
    if (found.length <= seen.current) return;
    seen.current = found.length;
    const id = found[found.length - 1];
    // World landmarks are charted in the orbit panel, which shows it there.
    if (!discoveryById[id]) return;
    const kind = discoveryById[id].kind;
    setCurrent({ id, count: found.filter((f) => discoveryById[f]?.kind === kind).length });
  }, [found]);

  // Each card fades on its own clock (charting a world landmark meanwhile mustn't keep it up).
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setCurrent(null), FIND_MS);
    return () => clearTimeout(t);
  }, [current]);

  const d = current ? discoveryById[current.id] : null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[12.5rem] z-30 flex justify-center px-4 sm:top-28">
      <AnimatePresence>
        {d && current && (
          <motion.div
            key={d.id}
            data-label-avoid
            className="astra-glass flex items-center gap-3 rounded-2xl py-2.5 pl-3 pr-5"
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE } }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.45 } }}
          >
            <RayStarGlyph rays={d.kind === "star" ? 4 : 8} className="h-7 w-7 shrink-0 text-warm-yellow" />
            <div>
              <p className="text-[0.58rem] font-semibold uppercase tracking-[0.3em] text-gold">
                {DISCOVERY_LABEL[d.kind].one} found · {current.count} of {countByKind(d.kind)}
              </p>
              <p className="text-sm font-semibold leading-tight text-cream">{d.name}</p>
              <p className="text-xs text-cream/60">{d.note}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The flash of a fast-travel jump: a golden-white bloom that peaks as the
 * ship leaves and fades as it arrives. Follows director.warp every frame
 * (written directly; nothing re-renders).
 */
export function WarpFlash() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const tick = () => {
      const w = director.warp;
      const o = Math.round(Math.pow(Math.max(0, (w - 0.35) / 0.65), 1.6) * 100) / 100;
      if (o !== last && el.current) {
        last = o;
        el.current.style.opacity = String(o);
        el.current.style.visibility = o > 0 ? "visible" : "hidden";
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={el}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40"
      style={{
        opacity: 0,
        visibility: "hidden",
        background: "radial-gradient(ellipse at center, rgba(255,248,230,0.98) 0%, rgba(246,212,138,0.85) 32%, rgba(120,80,160,0.55) 70%, rgba(7,12,29,0.4) 100%)",
      }}
    />
  );
}
