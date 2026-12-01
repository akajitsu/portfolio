"use client";

import { Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type * as THREE from "three";
import type { Line2, LineMaterial } from "three-stdlib";
import { useWorld } from "@/explore/store/world";
import type { DestinationId } from "@/explore/types/world";

type Props = {
  points: THREE.Vector3[];
  /** The line draws itself in once this destination is discovered. */
  destination: DestinationId;
  color: string;
  lineWidth?: number;
  opacity?: number;
  /** Seconds to wait after discovery before drawing (for drawing in sequence). */
  delay?: number;
  duration?: number;
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * A line that draws itself from its first point to its last when a
 * destination is discovered — using the dash pattern as a reveal (one dash as
 * long as the line, slid into place), so it costs a uniform per frame.
 * Reduced motion: appears at once.
 */
export default function RevealLine({ points, destination, color, lineWidth = 1.5, opacity = 0.85, delay = 0, duration = 0.9 }: Props) {
  const line = useRef<Line2>(null);
  const clock = useRef(-1); // −1 = not started
  const length = useMemo(() => points.reduce((sum, p, i) => (i ? sum + p.distanceTo(points[i - 1]) : 0), 0), [points]);

  useFrame((_, delta) => {
    const l = line.current;
    if (!l) return;
    const s = useWorld.getState();
    if (!s.discovered.includes(destination)) {
      l.visible = false;
      return;
    }
    if (clock.current < 0) clock.current = s.reducedMotion ? delay + duration : 0;
    clock.current += Math.min(delta, 0.1);
    const t = easeInOut(Math.min(1, Math.max(0, (clock.current - delay) / duration)));
    (l.material as LineMaterial).dashOffset = length * (1 - t);
    l.visible = t > 0;
  });

  return (
    <Line
      ref={line}
      points={points}
      color={color}
      lineWidth={lineWidth}
      transparent
      opacity={opacity}
      depthWrite={false}
      dashed
      dashSize={length}
      gapSize={length}
      visible={false}
    />
  );
}
