"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { SUN_Y } from "@/explore/components/experience/Regions";
import { destinations } from "@/explore/data/destinations";
import { regionOf } from "@/explore/data/regions";
import { ship } from "@/explore/lib/ship";
import { cn } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

/** Height of each label above its landmark's centre. */
const LABEL_HEIGHT: Record<DestinationId, number> = {
  welcome: 8.5,
  projects: 5.2,
  experience: 10.5,
  knowledge: 7.5,
  contact: 9,
};

/** Seen from another system, a label sits this far below that system's sun (clear of its glow). */
const BELOW_SUN = 9;

/** Breathing room between labels before one gives way (px). */
const GAP = 10;
/** A label must fit this far inside the screen's edges, or it fades rather than show half a name (px). */
const EDGE = 6;

/** Beyond this distance a label is at its faintest and smallest. */
const FAINTEST = 560;
const MIN_OPACITY = 0.42;
const MIN_SCALE = 0.86;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

export type LabelRefs = RefObject<(HTMLDivElement | null)[]>;

/**
 * The name of each destination, floating near it in small uppercase letters
 * — no lines or markers pointing the way. From another system, the label
 * names the system ("Project Nebula") just under its sun, faint and a little
 * smaller; flying closer it brightens and grows, and inside the system it
 * names the landmark itself ("Planet of Projects"). Once the ship is close
 * enough to interact, the label gives way to the interaction prompt.
 *
 * Plain HTML in one layer over the canvas (no React root per label);
 * <LabelProjector /> moves and fades them every frame by writing styles
 * directly — React never re-renders for it. Purely visual (aria-hidden):
 * the map lists every destination, and the prompt is a real button.
 */
export function LabelLayer({ refs }: { refs: LabelRefs }) {
  // Hidden until the ship is out of hyperspace (the arrival, or a fast-travel jump), and while reading a panel or orbiting.
  const reading = useWorld((s) => s.phase !== "exploring" || s.panel !== null || s.orbit !== null || !!s.travel?.jump || s.surface !== null);
  return (
    <div
      className={cn("pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700", reading && "opacity-0")}
      aria-hidden="true"
    >
      {destinations.map((d, i) => (
        <div
          key={d.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="astra-label absolute left-0 top-0 will-change-transform"
          data-far="true"
          style={{ visibility: "hidden", opacity: 0 }}
        >
          <span data-system>{regionOf[d.id].name}</span>
          <span data-place>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

type Placed = { i: number; x: number; y: number; w: number; h: number; dist: number };

/**
 * Lives inside the Canvas: anchors each label to its destination on screen,
 * fades and scales it with the ship's distance, and declutters — when two
 * labels would overlap, the nearer one stays and the other fades out; a label
 * also fades rather than overlap the interface or run off the screen's edge.
 */
export function LabelProjector({ refs }: { refs: LabelRefs }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  const far = useRef<boolean[]>(destinations.map(() => true));
  const last = useRef<{ transform: string; opacity: string; far: boolean | null }[]>(destinations.map(() => ({ transform: "", opacity: "", far: null })));

  useFrame(({ camera, size }) => {
    const target = useWorld.getState().target;

    // Read phase (layout reads only: no style writes in between).
    const items: Placed[] = [];
    const scale: number[] = [];
    const fade: number[] = [];
    destinations.forEach((d, i) => {
      const el = refs.current[i];
      if (!el) return;
      const radius = regionOf[d.id].radius;
      const shipDist = Math.hypot(ship.x - d.position[0], ship.z - d.position[2]);
      // Names the system from outside it, the landmark from inside (a little hysteresis at the rim).
      far.current[i] = far.current[i] ? shipDist > radius : shipDist > radius * 1.1;
      // From the landmark up to just under its system's sun, gliding as the ship leaves.
      const lift = smoothstep(radius * 0.8, radius * 1.6, shipDist);
      const nearY = d.position[1] + LABEL_HEIGHT[d.id];
      v.set(d.position[0], nearY + (SUN_Y - BELOW_SUN - nearY) * lift, d.position[2]);
      const closeness = 1 - smoothstep(radius * 1.2, FAINTEST, shipDist);
      fade[i] = MIN_OPACITY + (1 - MIN_OPACITY) * closeness;
      scale[i] = MIN_SCALE + (1 - MIN_SCALE) * closeness;
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      if (!(v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2)) return;
      items.push({ i, x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, w: el.offsetWidth * scale[i], h: el.offsetHeight * scale[i], dist });
    });

    // The interface over the universe (a system's name, a discovery, the
    // prompt, the controls) is taken space: labels give way to it.
    const kept: Placed[] = [];
    document.querySelectorAll<HTMLElement>("[data-label-avoid]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) kept.push({ i: -1, x: r.left - size.left + r.width / 2, y: r.top - size.top + r.height / 2, w: r.width, h: r.height, dist: 0 });
    });

    // Decide: nearest to the camera first; never half off the screen.
    items.sort((a, b) => a.dist - b.dist);
    const shown = new Array<boolean>(destinations.length).fill(false);
    for (const it of items) {
      const inside = it.x - it.w / 2 >= EDGE && it.x + it.w / 2 <= size.width - EDGE && it.y - it.h / 2 >= EDGE && it.y + it.h / 2 <= size.height - EDGE;
      const clash = kept.some((k) => Math.abs(k.x - it.x) * 2 < k.w + it.w + GAP && Math.abs(k.y - it.y) * 2 < k.h + it.h + GAP);
      if (inside && !clash) {
        kept.push(it);
        shown[it.i] = true;
      }
    }

    // Write phase: only what changed.
    destinations.forEach((d, i) => {
      const el = refs.current[i];
      if (!el) return;
      const prev = last.current[i];
      if (prev.far !== far.current[i]) {
        prev.far = far.current[i];
        el.dataset.far = far.current[i] ? "true" : "false";
      }
      const it = items.find((p) => p.i === i);
      if (!it) {
        if (prev.transform !== "hidden") {
          prev.transform = "hidden";
          el.style.visibility = "hidden";
        }
        return;
      }
      const transform = `translate3d(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale[i].toFixed(3)})`;
      if (prev.transform !== transform) {
        if (prev.transform === "" || prev.transform === "hidden") el.style.visibility = "visible";
        prev.transform = transform;
        el.style.transform = transform;
      }
      // Within reach, the interaction prompt names it instead.
      const handedOver = target?.destination === d.id;
      const opacity = shown[i] && !handedOver ? fade[i].toFixed(2) : "0";
      if (prev.opacity !== opacity) {
        prev.opacity = opacity;
        el.style.opacity = opacity;
      }
    });
  });

  return null;
}
