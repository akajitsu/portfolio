"use client";

import { useFrame } from "@react-three/fiber";
import { useRef, type ReactNode } from "react";
import type { Group } from "three";
import { worldTime } from "@/explore/lib/time";

type Props = {
  children: ReactNode;
  /** Vertical bob amplitude in world units. */
  amplitude?: number;
  /** Bob speed (radians per second). */
  speed?: number;
  phase?: number;
};

/** Gently bobs its children up and down. */
export default function Floating({ children, amplitude = 0.35, speed = 0.5, phase = 0 }: Props) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.position.y = Math.sin(worldTime.value * speed + phase) * amplitude;
  });
  return <group ref={ref}>{children}</group>;
}
