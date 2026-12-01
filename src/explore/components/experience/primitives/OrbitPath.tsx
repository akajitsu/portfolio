"use client";

import { Line } from "@react-three/drei";
import { useMemo } from "react";

type Props = {
  radius: number;
  color?: string;
  opacity?: number;
  lineWidth?: number;
  dashed?: boolean;
  segments?: number;
};

/** A thin engraved circle in the XZ plane — orbits, chart rings, gate rims. */
export default function OrbitPath({ radius, color = "#e2b866", opacity = 0.4, lineWidth = 1, dashed = false, segments = 160 }: Props) {
  const points = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push([Math.cos(a) * radius, 0, Math.sin(a) * radius]);
    }
    return pts;
  }, [radius, segments]);

  return (
    <Line
      points={points}
      color={color}
      lineWidth={lineWidth}
      transparent
      opacity={opacity}
      depthWrite={false}
      dashed={dashed}
      dashSize={radius * 0.06}
      gapSize={radius * 0.045}
    />
  );
}
