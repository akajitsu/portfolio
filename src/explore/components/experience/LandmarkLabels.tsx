"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { worldById } from "@/explore/data/worlds";
import { director } from "@/explore/lib/director";
import { landmarkWorldPosition, orbitView, worldRuntime } from "@/explore/lib/orbit";
import { surfacePoint } from "@/explore/lib/planetBake";
import { useWorld } from "@/explore/store/world";

export type LandmarkLabelRefs = RefObject<Map<string, HTMLDivElement>>;

/**
 * Name-plates for the landmarks of the world being orbited, in the same
 * star-chart style as the destination labels. Plain HTML over the canvas,
 * moved every frame by <LandmarkLabelProjector /> (no re-renders). Purely
 * visual: the orbit panel lists the same landmarks as real buttons.
 */
export function LandmarkLabelLayer({ refs }: { refs: LandmarkLabelRefs }) {
  const orbit = useWorld((s) => s.orbit);
  const world = orbit ? worldById[orbit] : undefined;
  if (!world) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {world.landmarks.map((l) => (
        <div
          key={l.id}
          ref={(el) => {
            if (el) refs.current.set(l.id, el);
            else refs.current.delete(l.id);
          }}
          className="astra-label absolute left-0 top-0 will-change-transform"
          style={{ visibility: "hidden" }}
        >
          {l.name}
        </div>
      ))}
    </div>
  );
}

/** Inside the Canvas: places each landmark label above its marker, hiding those on the far side. */
export function LandmarkLabelProjector({ refs }: { refs: LandmarkLabelRefs }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  const n = useMemo(() => new THREE.Vector3(), []);
  const toCam = useMemo(() => new THREE.Vector3(), []);
  const shown = useRef(new Map<string, string>());

  useFrame(({ camera, size }) => {
    const orbit = useWorld.getState().orbit;
    const world = orbit ? worldById[orbit] : undefined;
    const rt = orbit ? worldRuntime[orbit] : undefined;
    if (!world || !rt || !orbit) return;
    for (const l of world.landmarks) {
      const el = refs.current.get(l.id);
      if (!el) continue;
      landmarkWorldPosition(orbit, surfacePoint(l.lat, l.lon, v).multiplyScalar(1.05), v);
      n.copy(v).sub(rt.center).normalize();
      toCam.copy(camera.position).sub(v).normalize();
      const facing = n.dot(toCam) > 0.12;
      v.project(camera);
      const visible = facing && director.orbitBlend > 0.85 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      const state = visible
        ? `translate3d(${(((v.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px, 0) translate(-50%, -160%)|${orbitView.selected === l.id}`
        : "hidden";
      if (shown.current.get(l.id) === state) continue;
      shown.current.set(l.id, state);
      if (state === "hidden") {
        el.style.visibility = "hidden";
        continue;
      }
      const [transform, selected] = state.split("|");
      el.style.visibility = "visible";
      el.style.transform = transform;
      el.classList.toggle("astra-label--selected", selected === "true");
    }
  });
  return null;
}
