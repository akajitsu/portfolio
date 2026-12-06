"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";
import ShipModel, { type ShipParts } from "@/explore/components/experience/ship/ShipModel";
import { warmUpShaders } from "@/explore/components/experience/ShaderWarmup";
import { selectWalking, useWorld } from "@/explore/store/world";
import ExplorerController from "@/explore/planets/core/ExplorerController";
import ExplorerModel from "@/explore/planets/core/ExplorerModel";
import { PlanetStage, type Atmosphere } from "@/explore/planets/core/PlanetStage";
import ThirdPersonCamera from "@/explore/planets/core/ThirdPersonCamera";
import {
  SURFACE_ORIGIN,
  addCollider,
  addZone,
  bounds,
  current,
  explorer,
  getZones,
  heightAt,
  mixWalk,
  placeExplorer,
  releaseWalk,
  setHeightField,
  walkInput,
  walkKeys,
} from "@/explore/planets/core/runtime";

export type SurfaceProps = {
  /** Ground height at a point (the planet's terrain). */
  height: (x: number, z: number) => number;
  atmosphere: Atmosphere;
  /** Where the ship sets down, and which way it faces. */
  ship: { x: number; z: number; heading: number };
  /** Where the explorer steps out (beside the ship), facing `heading`. */
  spawn: { x: number; z: number; heading: number };
  /** How far from the landing site one can walk. */
  radius: number;
  /** Ground lower than this is deep water (can't be walked into). */
  deep?: number;
  /** Signals that the planet is ready to be seen (everything compiled). */
  onReady: () => void;
  children?: ReactNode;
};

/**
 * Everything every planet shares: its sky and light, the explorer (control,
 * character, camera), the interaction zones, and the parked ship to leave by.
 * A planet supplies its ground and what stands on it as children.
 */
export default function Surface({ height, atmosphere, ship, spawn, radius, deep = -Infinity, onReady, children }: SurfaceProps) {
  // The ground first: everything else reads it.
  setHeightField(height);
  bounds.radius = radius;
  bounds.deep = deep;
  const placed = useRef(false);
  if (!placed.current) {
    placeExplorer(spawn.x, spawn.z, spawn.heading);
    placed.current = true;
  }

  useWalkKeys();
  useReadySignal(onReady);
  useEffect(() => () => releaseWalk(), []);

  return (
    <group position={SURFACE_ORIGIN}>
      <PlanetStage atmosphere={atmosphere} />
      {children}
      <ParkedShip {...ship} />
      <ExplorerController />
      <ExplorerModel />
      <ZoneTracker />
      <ThirdPersonCamera />
    </group>
  );
}

/** The planet tells the transition it can be shown once its shaders are compiled (behind the warm light). */
function useReadySignal(onReady: () => void) {
  const get = useThree((s) => s.get);
  const frames = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    frames.current += 1;
    if (frames.current !== 2 || done.current) return;
    done.current = true;
    const { gl, scene, camera } = get();
    void warmUpShaders(gl, scene, camera).then(() => requestAnimationFrame(() => requestAnimationFrame(() => onReady())));
  });
}

// ─── Keys ────────────────────────────────────────────────────────────────────

const NOT_TEXT = new Set(["radio", "checkbox", "range", "button", "submit", "reset", "color"]);
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t instanceof HTMLInputElement && !NOT_TEXT.has(t.type)));

/** W A S D / arrows walk, Shift runs, Space jumps — only while walking freely. */
function useWalkKeys() {
  useEffect(() => {
    const held = new Set<string>();
    const apply = () => {
      walkKeys.forward = (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0) - (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0);
      walkKeys.right = (held.has("KeyD") || held.has("ArrowRight") ? 1 : 0) - (held.has("KeyA") || held.has("ArrowLeft") ? 1 : 0);
      walkKeys.sprint = held.has("ShiftLeft") || held.has("ShiftRight");
      mixWalk();
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const walking = selectWalking(useWorld.getState());
      if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) {
        held.add(e.code);
        apply();
        if (walking && e.code.startsWith("Arrow")) e.preventDefault();
      } else if (e.code === "Space" && walking) {
        e.preventDefault();
        if (!e.repeat) walkInput.jump = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.code);
      apply();
    };
    const blur = () => {
      held.clear();
      apply();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      held.clear();
      apply();
    };
  }, []);
}

// ─── Interaction zones ───────────────────────────────────────────────────────

/** Keeps the nearest zone in reach current, and the prompt up to date. */
function ZoneTracker() {
  useFrame(() => {
    const s = useWorld.getState();
    let best: (typeof current)["zone"] = null;
    if (selectWalking(s)) {
      let bestD = Infinity;
      for (const z of getZones().values()) {
        const d = Math.hypot(explorer.x - z.x, explorer.z - z.z);
        if (d < z.radius && d < bestD) {
          bestD = d;
          best = z;
        }
      }
    }
    current.zone = best;
    s.setPlanetPrompt(best ? { id: best.id, verb: best.verb, label: best.label, description: best.description } : null);
  });
  return null;
}

/** Registers an interaction zone for as long as the component is mounted. */
export function useZone(zone: Parameters<typeof addZone>[0]) {
  const ref = useRef(zone);
  ref.current = zone;
  useEffect(
    () =>
      addZone({
        ...zone,
        act: () => ref.current.act(),
      }),
    // Re-register only if where / what it is changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zone.id, zone.x, zone.z, zone.radius, zone.verb, zone.label, zone.description],
  );
}

/** Registers solid things for as long as the component is mounted. */
export function useColliders(list: Parameters<typeof addCollider>[0][]) {
  useEffect(() => {
    const off = list.map(addCollider);
    return () => off.forEach((f) => f());
    // The list is static per planet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ─── The parked ship ─────────────────────────────────────────────────────────

/** The ship, set down beside the landing site: walk up to it to leave. */
function ParkedShip({ x, z, heading }: { x: number; z: number; heading: number }) {
  const parts = useRef<ShipParts>({}).current;
  const group = useRef<THREE.Group>(null);
  const leavePlanet = useWorld((s) => s.leavePlanet);
  const y = heightAt(x, z) + 0.55;
  useColliders([{ kind: "circle", x, z, r: 1.3, y1: y + 1 }]);
  useZone({ id: "ship", x, z, radius: 3.4, verb: "Board", label: "Your ship", description: "Take off and return to space", act: () => leavePlanet() });
  useFrame(({ clock }) => {
    if (group.current) group.current.position.y = y + Math.sin(clock.elapsedTime * 1.1) * 0.08; // hovering, engines idling
  });
  return (
    <group ref={group} position={[x, y, z]} rotation={[0, heading, 0]} scale={1.15}>
      <ShipModel parts={parts} />
    </group>
  );
}

/** Small helpers for planets placing things on the ground. */
export const groundY = (x: number, z: number) => heightAt(x, z);
export const tmpVec = new THREE.Vector3();
