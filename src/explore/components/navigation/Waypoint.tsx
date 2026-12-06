"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { destinationById } from "@/explore/data/destinations";
import { ship } from "@/explore/lib/ship";
import { useWorld } from "@/explore/store/world";

/** Keep the off-screen arrow this far from the screen edges (px). */
const MARGIN = 56;

export type WaypointRefs = RefObject<{ root: HTMLDivElement | null; label: HTMLSpanElement | null; arrow: HTMLSpanElement | null }>;

/**
 * Where you're headed: a gold marker on the destination with its name and
 * distance — or, when it's off-screen, an arrow at the screen's edge pointing
 * the way. Shown for a course set on the map or an autopilot trip, until you
 * arrive. Plain HTML over the canvas; <WaypointProjector /> moves it.
 */
export function WaypointLayer({ refs }: { refs: WaypointRefs }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div
        ref={(el) => {
          refs.current.root = el;
        }}
        className="astra-waypoint absolute left-0 top-0 will-change-transform"
        style={{ visibility: "hidden" }}
      >
        <span className="astra-waypoint__mark" />
        <span
          ref={(el) => {
            refs.current.arrow = el;
          }}
          className="astra-waypoint__arrow"
        />
        <span
          ref={(el) => {
            refs.current.label = el;
          }}
          className="astra-waypoint__label"
        />
      </div>
    </div>
  );
}

/** Inside the Canvas: projects the waypoint every frame (direct DOM writes, no re-renders). */
export function WaypointProjector({ refs }: { refs: WaypointRefs }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  const last = useRef({ text: "", visible: false, state: "" });

  useFrame(({ camera, size }) => {
    const { root, label, arrow } = refs.current;
    if (!root || !label || !arrow) return;
    const s = useWorld.getState();
    const id = s.travel?.destination ?? s.course;
    // (Not in a fast-travel jump: hyperspace has nothing to point at.)
    const show = !!id && s.phase === "exploring" && !s.panel && !s.mapOpen && s.nearDestination !== id && !s.travel?.jump && !s.surface;

    if (!show || !id) {
      if (last.current.visible) {
        root.style.visibility = "hidden";
        last.current.visible = false;
      }
      return;
    }

    const d = destinationById[id];
    v.set(d.position[0] + d.focusOffset[0], d.position[1] + d.focusOffset[1], d.position[2] + d.focusOffset[2]).project(camera);
    const behind = v.z > 1;
    // Behind the camera, the projection is mirrored: flip it so the arrow points the right way.
    const x = behind ? -v.x : v.x;
    const y = behind ? -v.y : v.y;
    const onScreen = !behind && Math.abs(x) <= 1 && Math.abs(y) <= 1;

    const w = size.width;
    const h = size.height;
    let px = ((x + 1) / 2) * w;
    let py = ((1 - y) / 2) * h;
    let angle = 0;
    if (!onScreen) {
      // Push the point out along its direction from the centre, then clamp to the edge band.
      const cx = w / 2;
      const cy = h / 2;
      const dx = px - cx;
      let dy = py - cy;
      if (Math.hypot(dx, dy) < 1) dy = -1;
      const k = Math.min((cx - MARGIN) / Math.abs(dx || 1e-6), (cy - MARGIN) / Math.abs(dy || 1e-6));
      px = cx + dx * k;
      py = cy + dy * k;
      angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    }

    const distance = Math.round(Math.hypot(d.position[0] - ship.x, d.position[2] - ship.z));
    // On screen the landmark's own label already names it: just the distance.
    const text = onScreen ? `${distance} units` : `${d.label} · ${distance}`;
    if (text !== last.current.text) {
      label.textContent = text;
      last.current.text = text;
    }
    const state = onScreen ? "on" : "off";
    if (state !== last.current.state) {
      root.dataset.state = state;
      last.current.state = state;
    }
    root.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
    arrow.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(1)}deg)`;
    if (!last.current.visible) {
      root.style.visibility = "visible";
      last.current.visible = true;
    }
  });

  return null;
}
