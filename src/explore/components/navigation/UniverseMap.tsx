"use client";

import { ArrowLeft, Award, Crosshair, Navigation, ScanSearch, X, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { countByKind, discoveries } from "@/explore/data/discoveries";
import { destinationById, destinations, routeOrder, WORLD_CENTER, WORLD_RADIUS } from "@/explore/data/destinations";
import { regionById, regionKicker, regionOf, regions } from "@/explore/data/regions";
import { landmarkCount, worlds } from "@/explore/data/worlds";
import { certificates } from "@/explore/data/achievements";
import { useDialogFocus } from "@/explore/hooks/useDialogFocus";
import { ARCHIVE_ITEM } from "@/explore/lib/interactables";
import { EASE } from "@/explore/lib/motion";
import { nearestRegion } from "@/explore/lib/regionMath";
import { ship } from "@/explore/lib/ship";
import { useWorld } from "@/explore/store/world";
import type { DestinationId, Region, RegionId } from "@/explore/types/world";

// ─── Chart geometry ──────────────────────────────────────────────────────────
// Seen from above with north (−z) at the top, in an SVG viewBox of ±VIEW.
// Galaxy view: the whole universe, its rim at radius R. System view: one
// star system, magnified so its rim sits at the same radius.
const VIEW = 360;
const R = 300;
type Pt = { x: number; y: number };
type Frame = { cx: number; cz: number; scale: number };
const GALAXY: Frame = { cx: WORLD_CENTER[0], cz: WORLD_CENTER[2], scale: R / WORLD_RADIUS };
const systemFrame = (r: Region): Frame => ({ cx: r.center[0], cz: r.center[1], scale: R / (r.radius * 1.12) });
const toChart = (f: Frame, x: number, z: number): Pt => ({ x: (x - f.cx) * f.scale, y: (z - f.cz) * f.scale });
const pct = (v: number) => `${((v + VIEW) / (VIEW * 2)) * 100}%`;
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

const OPEN_TITLE: Record<DestinationId, string> = {
  welcome: "Open About me",
  projects: "Open Projects",
  experience: "Open Experience",
  knowledge: "Open Skills",
  contact: "Open Contact",
};

/** The graduated rim: a tick every 5°, a long one every 15°. */
const RIM_TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const outer = i % 3 === 0 ? R + 16 : R + 7;
  return `M ${Math.sin(a) * R} ${-Math.cos(a) * R} L ${Math.sin(a) * outer} ${-Math.cos(a) * outer}`;
}).join(" ");

/** A gently curved lane between two chart points, stopping short of both systems. */
function lanePath(a: Pt, b: Pt, gapA: number, gapB: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const s = { x: a.x + ux * gapA, y: a.y + uy * gapA };
  const e = { x: b.x - ux * gapB, y: b.y - uy * gapB };
  const c = { x: (s.x + e.x) / 2 - uy * 18, y: (s.y + e.y) / 2 + ux * 18 };
  return `M ${s.x} ${s.y} Q ${c.x} ${c.y} ${e.x} ${e.y}`;
}

/** A small emblem for each destination, echoing its landmark. */
function Glyph({ id }: { id: DestinationId }) {
  switch (id) {
    case "welcome":
      return (
        <g fill="currentColor">
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d={i % 2 ? "M -1.3 0 L 0 -9 L 1.3 0 Z" : "M -1.8 0 L 0 -16 L 1.8 0 Z"} transform={`rotate(${i * 45})`} />
          ))}
          <circle r="3.6" fill="#fff6dc" />
        </g>
      );
    case "projects":
      return (
        <g stroke="currentColor" fill="none" strokeWidth="1.4">
          <circle r="7.5" fill="currentColor" fillOpacity="0.35" />
          <ellipse rx="15" ry="4.5" transform="rotate(-18)" />
          <circle cx="13" cy="-9" r="2.4" fill="currentColor" stroke="none" />
        </g>
      );
    case "experience":
      return (
        <g fill="currentColor" stroke="currentColor" strokeWidth="1">
          <path d="M -11 7 L -2 -1 L 4 2 L 12 -9" fill="none" strokeOpacity="0.7" />
          <circle cx="-11" cy="7" r="2.4" />
          <circle cx="-2" cy="-1" r="3" />
          <circle cx="4" cy="2" r="2.2" />
          <circle cx="12" cy="-9" r="3.2" />
        </g>
      );
    case "knowledge":
      return (
        <g fill="currentColor">
          <circle r="13" fillOpacity="0.14" />
          <circle cx="5" cy="-3" r="8" fillOpacity="0.16" />
          <path d="M 0 -8 L 4.5 0 L 0 8 L -4.5 0 Z" />
        </g>
      );
    case "contact":
      return (
        <g stroke="currentColor" fill="none">
          <circle r="11" strokeWidth="2" />
          <circle r="15" strokeWidth="0.8" strokeDasharray="1.5 3" />
          <circle r="3.2" fill="currentColor" stroke="none" />
        </g>
      );
  }
}

/** A four-pointed star: a found discovery. */
const FoundStar = ({ size = 5 }: { size?: number }) => (
  <path
    d={`M 0 ${-size} L ${size * 0.28} ${-size * 0.28} L ${size} 0 L ${size * 0.28} ${size * 0.28} L 0 ${size} L ${-size * 0.28} ${size * 0.28} L ${-size} 0 L ${-size * 0.28} ${-size * 0.28} Z`}
    fill="#f6d48a"
  />
);

/** Opens with M (or the Map button); the global keys close it with M or Escape. */
export default function UniverseMap() {
  const open = useWorld((s) => s.mapOpen);
  return <AnimatePresence>{open && <MapDialog key="map" />}</AnimatePresence>;
}

/**
 * The universe as an astrolabe-like star chart, in two levels:
 *  • Galaxy — every star system (gold once visited), the lanes between them
 *    (lit as you discover their destinations), what you've found, and your
 *    ship, live, as a small arrow.
 *  • System — one system up close: its destination, its world, and the
 *    discoveries you've made there.
 * Choose a system to travel there on autopilot, fast travel (systems you've
 * already visited), or set a course and fly there yourself.
 */
function MapDialog() {
  const titleId = useId();
  const discovered = useWorld((s) => s.discovered);
  const visited = useWorld((s) => s.visited);
  const found = useWorld((s) => s.found);
  const near = useWorld((s) => s.nearDestination);
  const currentRegion = useWorld((s) => s.region);
  const travel = useWorld((s) => s.travel);
  const course = useWorld((s) => s.course);
  const goTo = useWorld((s) => s.goTo);
  const setCourse = useWorld((s) => s.setCourse);
  const setMapOpen = useWorld((s) => s.setMapOpen);

  // Start on the course or trip in progress, else the system you're in (or nearest).
  const [selected, setSelected] = useState<RegionId>(() => {
    if (course) return regionOf[course].id;
    if (travel) return regionOf[travel.destination].id;
    return currentRegion ?? nearestRegion(regions, ship.x, ship.z).region.id;
  });
  const [firstSelected] = useState(selected);
  /** null = galaxy view; otherwise the system shown up close. */
  const [zoomed, setZoomed] = useState<RegionId | null>(null);

  const dialog = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<HTMLButtonElement>(null);
  const onKeyDown = useDialogFocus(dialog, initialFocus);

  const region = regionById[selected];
  const frame = zoomed ? systemFrame(regionById[zoomed]) : GALAXY;

  const shipMarker = useRef<SVGGElement>(null);
  const courseLine = useRef<SVGLineElement>(null);
  const centres = useMemo(() => Object.fromEntries(regions.map((r) => [r.id, toChart(frame, r.center[0], r.center[1])])) as Record<RegionId, Pt>, [frame]);

  // Live ship position and the line from it to the chosen system's destination.
  useEffect(() => {
    let raf = 0;
    let last = "";
    const tick = () => {
      // Only touch the chart when something moved: any change redraws the whole SVG.
      const p = toChart(frame, ship.x, ship.z);
      const marker = `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${((-ship.heading * 180) / Math.PI).toFixed(1)})`;
      if (marker !== last) {
        last = marker;
        shipMarker.current?.setAttribute("transform", marker);
        const d = destinationById[region.destination];
        const t = toChart(frame, d.position[0], d.position[2]);
        if (courseLine.current) {
          courseLine.current.setAttribute("x1", p.x.toFixed(1));
          courseLine.current.setAttribute("y1", p.y.toFixed(1));
          courseLine.current.setAttribute("x2", t.x.toFixed(1));
          courseLine.current.setAttribute("y2", t.y.toFixed(1));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [frame, region]);

  const dest = destinationById[region.destination];
  const isFound = discovered.includes(dest.id);
  const isVisited = visited.includes(region.id);
  const here = near === dest.id;
  const inRegion = currentRegion === region.id;
  const distance = Math.round(Math.hypot(dest.position[0] - ship.x, dest.position[2] - ship.z));
  const secretsHere = discoveries.filter((d) => d.region === region.id);
  const secretsFoundHere = secretsHere.filter((d) => found.includes(d.id)).length;
  const canJump = isVisited && !inRegion;

  // The Certificate Archive, a short cut from anywhere: open it if the ship is
  // there, otherwise go there (jumping, if its system has been visited) and
  // open it on arrival.
  const archiveRegion = regionOf.experience;
  const archiveHere = near === "experience";
  const archiveJump = visited.includes(archiveRegion.id) && currentRegion !== archiveRegion.id;
  const openArchive = () => goTo("experience", { destination: "experience", item: ARCHIVE_ITEM }, archiveJump ? { jump: true } : undefined);

  const zoomTo = (id: RegionId | null) => {
    setZoomed(id);
    if (id) setSelected(id);
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 overflow-y-auto bg-void/75 backdrop-blur-[3px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.4 } }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setMapOpen(false);
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="mx-auto flex min-h-full max-w-6xl flex-col items-center justify-center gap-6 px-4 pb-10 pt-24 lg:flex-row lg:gap-14 lg:py-10"
      >
        <button
          type="button"
          onClick={() => setMapOpen(false)}
          className="fixed right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full border border-cream/20 bg-midnight/60 text-cream/75 transition-colors hover:border-gold/60 hover:text-cream sm:right-6 sm:top-6"
        >
          <X aria-hidden="true" className="h-5 w-5" />
          <span className="sr-only">Close map (Escape or M)</span>
        </button>

        {/* The chart */}
        <motion.div
          className="relative aspect-square w-[min(92vw,72vh,640px)] shrink-0"
          initial={{ opacity: 0, scale: 0.94, rotate: -8 }}
          animate={{ opacity: 1, scale: 1, rotate: 0, transition: { duration: 1, ease: EASE } }}
          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.25 } }}
        >
          <svg viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`} className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              {/* Fixed ids are fine: only one map is ever open. */}
              <radialGradient id="astra-map-plate">
                <stop offset="0" stopColor="#16214a" stopOpacity="0.9" />
                <stop offset="1" stopColor="#070c1d" stopOpacity="0.95" />
              </radialGradient>
              <clipPath id="astra-map-clip">
                <circle r={R + 2} />
              </clipPath>
            </defs>

            {/* Plate, rim and graduations */}
            <circle r={R + 22} fill="url(#astra-map-plate)" stroke="#c39a4e" strokeOpacity="0.5" strokeWidth="1.2" />
            <circle r={R} fill="none" stroke="#e2b866" strokeOpacity="0.55" strokeWidth="1" />
            <path d={RIM_TICKS} stroke="#e2b866" strokeOpacity="0.55" strokeWidth="1" />
            {ROMAN.map((n, i) => {
              const a = (i / 12) * Math.PI * 2;
              return (
                <text
                  key={n}
                  x={Math.sin(a) * (R + 38)}
                  y={-Math.cos(a) * (R + 38)}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#e2b866"
                  fillOpacity="0.6"
                  style={{ font: "500 11px var(--font-sans)", letterSpacing: "0.1em" }}
                >
                  {n}
                </text>
              );
            })}
            {Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * Math.PI * 2;
              return <line key={i} x1={Math.sin(a) * 36} y1={-Math.cos(a) * 36} x2={Math.sin(a) * R} y2={-Math.cos(a) * R} stroke="#e2b866" strokeOpacity="0.08" />;
            })}
            {[100, 200].map((r) => (
              <circle key={r} r={r} fill="none" stroke="#e2b866" strokeOpacity="0.1" strokeDasharray="2 6" />
            ))}

            <AnimatePresence mode="wait" initial={false}>
              <motion.g
                key={zoomed ?? "galaxy"}
                clipPath="url(#astra-map-clip)"
                // Zoom about the chart's centre, not this group's own bounding box.
                style={{ transformBox: "view-box", transformOrigin: "50% 50%" }}
                initial={{ opacity: 0, scale: zoomed ? 0.55 : 1.6 }}
                animate={{ opacity: 1, scale: 1, transition: { duration: 0.6, ease: EASE } }}
                exit={{ opacity: 0, scale: zoomed ? 0.7 : 1.4, transition: { duration: 0.25 } }}
              >
                {zoomed ? (
                  <SystemView region={regionById[zoomed]} frame={frame} found={found} discovered={discovered} />
                ) : (
                  <GalaxyView centres={centres} frame={frame} selected={selected} visited={visited} discovered={discovered} found={found} />
                )}

                {/* The line from the ship to the chosen destination */}
                <line ref={courseLine} stroke="#f6d48a" strokeOpacity="0.75" strokeWidth="1.2" strokeDasharray="5 5" />

                {/* The ship */}
                <g ref={shipMarker}>
                  <circle r="11" fill="#f3e3bd" fillOpacity="0.12" />
                  <path d="M 0 -10 L 6.5 7 L 0 3.5 L -6.5 7 Z" fill="#f6efdd" />
                </g>
              </motion.g>
            </AnimatePresence>
          </svg>

          {/* Real buttons over each system, for mouse, touch, keyboard and screen readers */}
          {!zoomed &&
            regions.map((r) => {
              const p = centres[r.id];
              const d = destinationById[r.destination];
              const lit = visited.includes(r.id);
              return (
                <button
                  key={r.id}
                  ref={r.id === firstSelected ? initialFocus : undefined}
                  type="button"
                  aria-pressed={selected === r.id}
                  aria-label={`${regionKicker(r)}, ${r.name}: ${d.name}${lit ? "" : " (not yet visited)"}${currentRegion === r.id ? " — you are here" : ""}`}
                  onClick={() => setSelected(r.id)}
                  onDoubleClick={() => zoomTo(r.id)}
                  className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ left: pct(p.x), top: pct(p.y) }}
                />
              );
            })}
        </motion.div>

        {/* The chosen system */}
        <motion.aside
          className="astra-glass w-full max-w-sm rounded-3xl p-6 sm:p-7"
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.7, delay: 0.25, ease: EASE } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
          <p className="astra-eyebrow">{zoomed ? "System chart" : "Star chart"}</p>
          <h2 id={titleId} className="mt-2 font-display text-[1.75rem] font-extrabold tracking-tight text-cream">
            Universe map
          </h2>
          <p className="mt-1 text-sm text-cream/55">
            {discovered.length} of {destinations.length} destinations discovered · {found.length} of {discoveries.length + landmarkCount} secrets found
          </p>

          <div className="mt-6 border-t border-gold/15 pt-6" aria-live="polite">
            <p className="astra-eyebrow text-cream/50">
              {regionKicker(region)} · Destination {ROMAN[routeOrder.indexOf(dest.id)]}
            </p>
            <p className="mt-2 font-display text-xl font-bold leading-tight text-cream">{region.name}</p>
            <p className="mt-1 text-sm text-cream/60">{region.description}</p>
            <p className="mt-3 text-sm text-cream/80">
              Home of <span className="font-semibold text-cream">{dest.name}</span>
            </p>
            <p className="mt-2 text-xs font-medium uppercase tracking-[0.2em]">
              <span className={isFound ? "text-gold" : "text-dusty-blue"}>{isFound ? "Discovered" : "Not yet discovered"}</span>
              {inRegion ? <span className="ml-2 text-warm-yellow">· You are here</span> : <span className="ml-2 text-cream/45">· {distance} units away</span>}
            </p>
            <p className="mt-1 text-xs text-cream/45">
              {secretsFoundHere} of {secretsHere.length} hidden stars found here
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              {here ? (
                <button type="button" onClick={() => goTo(dest.id, { destination: dest.id })} className="astra-button">
                  {OPEN_TITLE[dest.id]}
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => goTo(dest.id)} className="astra-button">
                    <Navigation aria-hidden="true" className="h-4 w-4" />
                    {travel?.destination === dest.id ? "On the way" : "Travel here"}
                  </button>
                  {canJump && (
                    <button type="button" onClick={() => goTo(dest.id, undefined, { jump: true })} className="astra-button">
                      <Zap aria-hidden="true" className="h-4 w-4" />
                      Fast travel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCourse(dest.id);
                      setMapOpen(false);
                    }}
                    className="astra-button astra-button--quiet"
                  >
                    <Crosshair aria-hidden="true" className="h-4 w-4" />
                    {course === dest.id ? "Course set" : "Set course"}
                  </button>
                </>
              )}
              {zoomed ? (
                <button type="button" onClick={() => zoomTo(null)} className="astra-button astra-button--quiet">
                  <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                  All systems
                </button>
              ) : (
                <button type="button" onClick={() => zoomTo(selected)} className="astra-button astra-button--quiet">
                  <ScanSearch aria-hidden="true" className="h-4 w-4" />
                  View system
                </button>
              )}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-cream/45">
              {here
                ? ""
                : canJump
                  ? "Travel here flies you there on autopilot. Fast travel jumps straight there. Set course marks it, so you can fly there yourself."
                  : "Travel here flies you there on autopilot. Set course marks it, so you can fly there yourself. Once you've visited a system, you can fast travel back to it."}
            </p>
          </div>
          <div className="mt-6 border-t border-gold/15 pt-5">
            <p className="astra-eyebrow text-cream/50">Certificate Archive</p>
            <p className="mt-1 text-sm text-cream/60">
              {certificates.length === 1 ? "1 certificate" : `${certificates.length} certificates`}, kept in a floating observatory beside the Constellation of Experience.
            </p>
            <button type="button" onClick={openArchive} className="astra-button mt-3">
              <Award aria-hidden="true" className="h-4 w-4" />
              {archiveHere ? "Open the archive" : archiveJump ? "Jump to the archive" : "Take me to the archive"}
            </button>
          </div>
          <JourneyTally found={found} visited={visited.length} />
        </motion.aside>
      </div>
    </motion.div>
  );
}

/** What there is to find, and how much of it you have. */
function JourneyTally({ found, visited }: { found: string[]; visited: number }) {
  const rows: [string, number, number][] = [
    ["Systems visited", visited, regions.length],
    ["Hidden stars", found.filter((id) => id.startsWith("star-")).length, countByKind("star")],
    ["Rare objects", found.filter((id) => id.startsWith("rare-")).length, countByKind("rare")],
    ["Secret landmarks", found.filter((id) => id.startsWith("landmark-")).length, countByKind("landmark")],
    ["World landmarks charted", found.filter((id) => id.startsWith("site-")).length, landmarkCount],
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-gold/15 pt-5 text-xs">
      {rows.map(([label, n, total]) => (
        <div key={label} className="contents">
          <dt className="text-cream/50">{label}</dt>
          <dd className="text-right font-medium tabular-nums text-cream/80">
            {n} / {total}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type GalaxyProps = {
  centres: Record<RegionId, Pt>;
  frame: Frame;
  selected: RegionId;
  visited: RegionId[];
  discovered: DestinationId[];
  found: string[];
};

/** The whole universe: five systems, the lanes between them, and what you've found. */
function GalaxyView({ centres, frame, selected, visited, discovered, found }: GalaxyProps) {
  return (
    <g>
      {/* Lanes: lit where both destinations are discovered */}
      {routeOrder.slice(0, -1).map((id, i) => {
        const next = routeOrder[i + 1];
        const a = regionOf[id];
        const b = regionOf[next];
        const path = lanePath(centres[a.id], centres[b.id], a.radius * frame.scale * 0.8, b.radius * frame.scale * 0.8);
        const lit = discovered.includes(id) && discovered.includes(next);
        return lit ? (
          <motion.path
            key={`${id}-${next}`}
            d={path}
            fill="none"
            stroke="#f6d48a"
            strokeWidth="1.6"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1, transition: { duration: 1.4, delay: 0.3 + i * 0.25, ease: EASE } }}
          />
        ) : (
          <path key={`${id}-${next}`} d={path} fill="none" stroke="#7d90bf" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 5" />
        );
      })}

      {/* Found discoveries out in open space and inside systems */}
      {discoveries
        .filter((d) => found.includes(d.id))
        .map((d) => {
          const p = toChart(frame, d.position[0], d.position[2]);
          return (
            <g key={d.id} transform={`translate(${p.x} ${p.y})`}>
              <FoundStar size={d.kind === "star" ? 3 : 5} />
            </g>
          );
        })}

      {/* Systems */}
      {regions.map((r) => {
        const p = centres[r.id];
        const lit = visited.includes(r.id);
        const found = discovered.includes(r.destination);
        const radius = r.radius * frame.scale;
        return (
          <g key={r.id} transform={`translate(${p.x} ${p.y})`} className={lit || found ? "text-warm-yellow" : "text-dusty-blue"} opacity={lit || found ? 1 : 0.65}>
            <circle r={radius} fill="currentColor" fillOpacity="0.05" stroke="currentColor" strokeOpacity="0.45" strokeDasharray={lit ? undefined : "2 4"} />
            {selected === r.id && <circle r={radius + 6} fill="none" stroke="#f6d48a" strokeWidth="1.2" className="astra-ping" />}
            <g transform="scale(0.85)">
              <Glyph id={r.destination} />
            </g>
            <text y={radius + 16} textAnchor="middle" fill="currentColor" style={{ font: "500 9px var(--font-sans)", letterSpacing: "0.2em" }}>
              {String(r.number).padStart(2, "0")} · {r.name.toUpperCase()}
            </text>
            <text y={radius + 29} textAnchor="middle" fill="currentColor" fillOpacity="0.7" style={{ font: "500 8.5px var(--font-sans)", letterSpacing: "0.16em" }}>
              {lit ? destinationById[r.destination].label.toUpperCase() : "UNCHARTED"}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** One system up close: rings, its destination, its world, and the hidden stars you've found in it. */
function SystemView({ region, frame, found, discovered }: { region: Region; frame: Frame; found: string[]; discovered: DestinationId[] }) {
  const d = destinationById[region.destination];
  const dp = toChart(frame, d.position[0], d.position[2]);
  const lit = discovered.includes(d.id);
  const rings = [0.25, 0.5, 0.75].map((k) => region.radius * k * frame.scale);
  return (
    <g>
      <circle r={region.radius * frame.scale} fill="#f6d48a" fillOpacity="0.03" stroke="#e2b866" strokeOpacity="0.4" />
      {rings.map((r) => (
        <circle key={r} r={r} fill="none" stroke="#e2b866" strokeOpacity="0.12" strokeDasharray="2 5" />
      ))}

      {/* Worlds in this system */}
      {worlds
        .filter((w) => w.region === region.id)
        .map((w) => {
          const p = toChart(frame, region.center[0] + w.offset[0], region.center[1] + w.offset[2]);
          const r = w.radius * frame.scale;
          return (
            <g key={w.id} transform={`translate(${p.x} ${p.y})`} className="text-champagne">
              <circle r={r} fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeOpacity="0.7" />
              <path d={`M ${-r} 0 A ${r} ${r * 0.35} 0 0 0 ${r} 0`} fill="none" stroke="currentColor" strokeOpacity="0.4" />
              <text y={r + 16} textAnchor="middle" fill="currentColor" style={{ font: "500 9px var(--font-sans)", letterSpacing: "0.2em" }}>
                {w.name.toUpperCase()}
              </text>
            </g>
          );
        })}

      {/* The destination */}
      <g transform={`translate(${dp.x} ${dp.y})`} className={lit ? "text-warm-yellow" : "text-dusty-blue"}>
        <g transform="scale(1.9)">
          <Glyph id={d.id} />
        </g>
        <text y={46} textAnchor="middle" fill="currentColor" style={{ font: "500 9.5px var(--font-sans)", letterSpacing: "0.2em" }}>
          {d.label.toUpperCase()}
        </text>
      </g>

      {/* Hidden stars found here */}
      {discoveries
        .filter((q) => q.region === region.id && found.includes(q.id))
        .map((q) => {
          const p = toChart(frame, q.position[0], q.position[2]);
          return (
            <g key={q.id} transform={`translate(${p.x} ${p.y})`}>
              <FoundStar size={7} />
            </g>
          );
        })}
    </g>
  );
}
