"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { PlanetSceneProps } from "@/explore/data/planets";
import { FloatingIsland, Motes, type Atmosphere } from "@/explore/planets/core/PlanetStage";
import { Foliage } from "@/explore/planets/core/foliage";
import { CloudSea, CloudTowers, LightBirds, Meadow, Wildflowers } from "@/explore/planets/core/nature";
import Surface, { useZone } from "@/explore/planets/core/Surface";
import { Arch, Lanterns } from "@/explore/planets/core/props";
import { explorer } from "@/explore/planets/core/runtime";
import { useGameCamera, useGameSession, type Shot } from "@/explore/planets/game/kit";
import { Archive } from "@/explore/planets/steam/archive";
import { injectSteam, loadSteam } from "@/explore/planets/steam/data";
import HallDisplays from "@/explore/planets/steam/displays";
import { STEAM_HALLS, isSteamHall, type SteamHall } from "@/explore/planets/steam/halls";
import { HALLS, LANDING, OBSERVATORY, SHIP, SPAWN, VOID, steamHeight, type HallId } from "@/explore/planets/steam/layout";
import { BLOSSOM, STEAM_FIELD, bridgeLanterns, placeSteamPlants } from "@/explore/planets/steam/scenery";
import { useWorld } from "@/explore/store/world";

const SUN: [number, number, number] = [-0.6, 0.18, -0.78];
const CLOUD_WALLS: [number, number] = [150, 300];
const BIRD_HEIGHT: [number, number] = [8, 30];
const BIRD_RADIUS: [number, number] = [35, 90];

/** High above a sea of cloud: a clear blue sky, cloud walls rising all round, one low warm sun. */
const ATMOSPHERE: Atmosphere = {
  skyTop: "#2f5fae",
  skyHorizon: "#cfe2f6",
  skyBottom: "#a9bfe0",
  sunDir: SUN,
  sunColor: "#ffe0b8",
  fog: "#b9cfea",
  fogDensity: 0.0045,
  hemiSky: "#e4f0ff",
  hemiGround: "#6a78a8",
  hemiIntensity: 1.25,
  key: "#ffe4c4",
  keyIntensity: 1.9,
  fill: "#8fc6f4",
  fillIntensity: 0.6,
};

/**
 * The Steam Planet: a floating archive over a sea of mist. The Observatory
 * (the Steam profile) stands at the centre; bridges lead to five halls — the
 * favourite games, the full library, the achievements, the friends and the
 * recent activity.
 */
export default function SteamPlanet({ onReady }: PlanetSceneProps) {
  // What the halls show, asked for on arrival (the server and the CDN keep it, so this is cheap).
  useEffect(() => {
    for (const part of ["profile", "library", "recent", "friends", "achievements", "badges", "reviews", "screenshots"]) loadSteam(part);
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    const w = window as unknown as { __steam?: unknown };
    w.__steam = { inject: injectSteam };
    return () => void delete w.__steam;
  }, []);
  return (
    <Surface height={steamHeight} atmosphere={ATMOSPHERE} ship={SHIP} spawn={SPAWN} radius={80} deep={VOID} flight={{ ceiling: 26, cushion: VOID + 1.5 }} onReady={onReady}>
      <CloudSea level={VOID - 3} lit="#f6f9ff" shade="#8e98cf" glow="#ffd7a8" sunDir={SUN} />
      <Archive />
      <Gardens />
      {(Object.keys(HALLS) as HallId[]).map((id) => (
        <HallEntrance key={id} id={id} />
      ))}
      <ObservatoryCore />
      <ObservatoryZone />
      <HallDisplays />
      <ActiveHall />
      {[
        { p: [-70, 18, -60] as [number, number, number], s: 1.3 },
        { p: [64, 26, -70] as [number, number, number], s: 1.0 },
        { p: [80, 14, 30] as [number, number, number], s: 0.8 },
        { p: [-80, 30, 40] as [number, number, number], s: 1.5 },
      ].map((it, i) => (
        <FloatingIsland key={i} position={it.p} scale={it.s} top="#86a860" rock="#a4a2c8" phase={i * 1.4} atmosphere={ATMOSPHERE} palette={BLOSSOM} trees={2 + (i % 2)} />
      ))}
      <CloudTowers sunDir={SUN} radius={CLOUD_WALLS} towers={12} base={VOID - 6} lit="#f7fbff" warm="#ffd6a8" shade="#8f9ad0" />
      <LightBirds height={BIRD_HEIGHT} radius={BIRD_RADIUS} flocks={4} perFlock={6} color="#f4fbff" />
      <Motes count={260} area={70} height={20} color="#dff1ff" />
    </Surface>
  );
}

/** The garden beds round the platforms: grass and flowers, blossom trees and bushes; and lanterns along the bridges. */
function Gardens() {
  const plants = useMemo(() => placeSteamPlants(), []);
  const lanterns = useMemo(() => bridgeLanterns(), []);
  return (
    <>
      <Foliage plants={plants} palette={BLOSSOM} atmosphere={ATMOSPHERE} solid wind={0.8} />
      <Meadow field={STEAM_FIELD} base="#2c4a26" tip="#b4d06a" dry="#d6cf7e" sunDir={SUN} />
      <Wildflowers field={STEAM_FIELD} palette={["#fff6f8", "#ffd9e6", "#f7a8c8", "#c9b8ff", "#fff3b0"]} />
      <Lanterns points={lanterns} />
    </>
  );
}

/** The Observatory's heart: a slowly turning ring of light over the centre platform (the profile, in Phase C). */
function ObservatoryCore() {
  const ring = useRef<THREE.Group>(null);
  const reduce = useWorld((s) => s.reducedMotion);
  useFrame((_, delta) => {
    if (ring.current && !reduce) ring.current.rotation.y += Math.min(delta, 0.1) * 0.25;
  });
  return (
    <group position={[OBSERVATORY.x, OBSERVATORY.y, OBSERVATORY.z]}>
      <group ref={ring} position={[0, 5, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[4, 0.06, 8, 96]} />
          <meshBasicMaterial color="#66c0f4" toneMapped={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2.6, 0.4, 0]}>
          <torusGeometry args={[3.4, 0.04, 8, 96]} />
          <meshBasicMaterial color="#c7d5e0" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** Where a hall's arch stands: at its edge, facing the Observatory. */
export function hallArch(id: HallId) {
  const h = HALLS[id];
  const a = Math.atan2(OBSERVATORY.x - h.x, OBSERVATORY.z - h.z);
  return { x: h.x + Math.sin(a) * (h.r - 1.2), z: h.z + Math.cos(a) * (h.r - 1.2), facing: a };
}

/** A hall's arch, and its way in: at the arch, or anywhere on the hall's floor. */
function HallEntrance({ id }: { id: HallId }) {
  const h = HALLS[id];
  const arch = hallArch(id);
  const setActivity = useWorld((s) => s.setActivity);
  useZone({ id: `hall-${id}`, x: arch.x, z: arch.z, radius: 3.2, verb: "Open", label: h.name, description: h.blurb, act: () => setActivity(id) });
  useZone({ id: `hall-${id}-floor`, x: h.x, z: h.z, radius: h.r - 2.6, verb: "Open", label: h.name, description: h.blurb, act: () => setActivity(id) });
  return <Arch x={arch.x} z={arch.z} facing={arch.facing} name={h.name} color="#66c0f4" />;
}

function ObservatoryZone() {
  const setActivity = useWorld((s) => s.setActivity);
  useZone({ id: "hall-observatory", x: OBSERVATORY.x, z: OBSERVATORY.z, radius: 5.5, verb: "View", label: STEAM_HALLS.observatory.name, description: STEAM_HALLS.observatory.blurb, act: () => setActivity("observatory") });
  return null;
}

/** The hall that's open, if any: the camera frames it (beside the panel on a wide screen, above it on a phone). */
function ActiveHall() {
  const activity = useWorld((s) => s.activity);
  return isSteamHall(activity) ? <HallCamera key={activity} hall={activity} /> : null;
}

/**
 * Where to stand to see each hall's display, and what to look at: back from
 * its middle toward the way in (inside the arch, which stands r − 1.2 out),
 * up, and on a wide screen `side` of the way to the right (so the display
 * sits left of the panel).
 */
const VIEWS: Record<SteamHall, { back: number; up: number; at: number; look: number; side: number; middle: number; lift: number }> = {
  observatory: { back: 11, up: 4.6, at: 0, look: 4.2, side: 0.3, middle: 4, lift: 3 },
  favorites: { back: 7.4, up: 3.8, at: -3.6, look: 1.9, side: 0.2, middle: 2, lift: 3 },
  library: { back: 6, up: 3.2, at: -3.6, look: 1.7, side: 0.3, middle: 1.7, lift: 3 },
  achievements: { back: 7.5, up: 4.2, at: -1.5, look: 2.0, side: 0.3, middle: 1.8, lift: 3 },
  friends: { back: 7, up: 2.4, at: 0, look: 3.6, side: 0.3, middle: 5, lift: 3 },
  // The carousel is seen level with its banners on a phone (from above, they swing out of the narrow view).
  recent: { back: 7.6, up: 3.6, at: -1, look: 2.0, side: 0.3, middle: 2.2, lift: 0 },
};

/**
 * On a phone the panel is a sheet over the lower half, so the display is
 * framed above it: seen from higher, (inside the arch, so its name board
 * isn't in the way; `lift` higher), its `middle` this far up the screen (of
 * the half-screen).
 */
const PHONE_RISE = 0.38;

/** Where the explorer stands while a hall is open on a wide screen: low and to the left (as a fraction of the half-screen). */
const STAND = { x: -0.62, y: -0.86 };

const ray = new THREE.Vector3();
const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function HallCamera({ hall }: { hall: SteamHall }) {
  // The explorer is set down where it watches the display, not in front of it (and goes back on leaving).
  useGameSession({ puppet: true });
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useGameCamera((shot, ctx) => {
    aimHall(hall, shot, ctx.aspect, camera.fov);
    standBeside(hall, shot, ctx.aspect, camera.fov);
  }, 3.2);
  return null;
}

/**
 * Puts the explorer where the floor meets the screen's lower left (inside the
 * hall), facing the display. On a phone there's no room beside it: the
 * explorer steps out of sight until the hall is closed.
 */
function standBeside(hall: SteamHall, shot: Shot, aspect: number, fov: number) {
  const { c, dx, dz } = hallAxis(hall);
  explorer.fade = aspect > 1.1 ? 0 : 1;
  const spot = STAND;
  const v = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  fwd.copy(shot.look).sub(shot.pos).normalize();
  right.crossVectors(fwd, UP).normalize();
  up.crossVectors(right, fwd);
  ray.copy(fwd).addScaledVector(right, spot.x * v * aspect).addScaledVector(up, spot.y * v);
  // Where that ray meets the hall's floor; nearer the middle if it would be off the edge.
  const t = ray.y < -0.01 ? (c.y - shot.pos.y) / ray.y : 6;
  let x = shot.pos.x + ray.x * t - c.x;
  let z = shot.pos.z + ray.z * t - c.z;
  const d = Math.hypot(x, z);
  const most = c.r - 1.4;
  if (d > most) {
    x *= most / d;
    z *= most / d;
  }
  explorer.x = c.x + x;
  explorer.z = c.z + z;
  explorer.y = c.y;
  explorer.floor = c.y;
  // Facing the display.
  const at = VIEWS[hall].at;
  explorer.heading = Math.atan2(-(c.x + dx * at - explorer.x), -(c.z + dz * at - explorer.z));
  explorer.speed = 0;
  explorer.grounded = true;
}

/** A hall's middle, and the way toward its way in (the Observatory; the landing, for the Observatory itself). */
function hallAxis(hall: SteamHall) {
  const c = hall === "observatory" ? OBSERVATORY : HALLS[hall];
  const toward = hall === "observatory" ? { x: LANDING.x - c.x, z: LANDING.z - c.z } : { x: OBSERVATORY.x - c.x, z: OBSERVATORY.z - c.z };
  const d = Math.hypot(toward.x, toward.z);
  return { c, dx: toward.x / d, dz: toward.z / d };
}

/** The hall's shot: from the way in, back and up from its middle. */
function aimHall(hall: SteamHall, shot: Shot, aspect: number, fov: number) {
  const { c, dx, dz } = hallAxis(hall);
  const v = VIEWS[hall];
  if (aspect > 1.1) {
    shot.pos.set(c.x + dx * v.back, c.y + v.up, c.z + dz * v.back);
    // A little to the side, so the display sits left of the panel.
    const side = (v.back - v.at) * v.side;
    shot.look.set(c.x + dx * v.at + dz * side, c.y + v.look, c.z + dz * v.at - dx * side);
    return;
  }
  // A phone: higher, as far back as the arch allows (the Observatory has none), then tipped down so the display sits above the sheet.
  const back = hall === "observatory" ? v.back + 5 : Math.min(v.back + 1.5, c.r - 2);
  shot.pos.set(c.x + dx * back, c.y + v.up + v.lift, c.z + dz * back);
  const run = back - v.at;
  const pitch = Math.atan2(v.middle - v.up - v.lift, run) - Math.atan(PHONE_RISE * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  shot.look.set(shot.pos.x - dx * run, shot.pos.y + Math.tan(pitch) * run, shot.pos.z - dz * run);
}
