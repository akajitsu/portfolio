import type { Field } from "@/explore/planets/core/ground";
import type { Caster } from "@/explore/planets/core/ground";
import type { Plant } from "@/explore/planets/core/foliage";
import { CIRCUIT, PATHS, PLAZA, SHIP, SITES, SPAWN, WATER_LEVEL, distToPath, gameHeight } from "@/explore/planets/game/layout";

// ─── What grows on the Game Planet ───────────────────────────────────────────
// Where grass grows, and where trees and bushes stand: groves of autumn trees
// across the open meadows, bushes along the paths' edges and under the trees,
// none on a path, a court, the track, the shore or the landing site.

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** How far (x, z) is from the racing circuit's tarmac, and whether it's inside the oval. */
function fromTrack(x: number, z: number) {
  const ex = (x - CIRCUIT.x) / CIRCUIT.a;
  const ez = (z - CIRCUIT.z) / CIRCUIT.b;
  const e = Math.hypot(ex, ez);
  const off = e > 0 ? Math.abs((e - 1) * Math.hypot(x - CIRCUIT.x, z - CIRCUIT.z)) / e : CIRCUIT.b;
  return { off: off - CIRCUIT.width / 2, inside: e < 1 };
}

/** Where grass and flowers grow: everywhere green, but not on paths, the plaza, the courts, the track or the shore. */
export function grassDensity(x: number, z: number) {
  const h = gameHeight(x, z);
  let d = clamp01((h - WATER_LEVEL - 0.35) / 0.9);
  if (d === 0) return 0;
  d = Math.min(d, clamp01((Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r - 0.8) / 2));
  let path = Infinity;
  for (const p of PATHS) path = Math.min(path, distToPath(p, x, z));
  d = Math.min(d, clamp01((path - 1.7) / 1.4));
  for (const site of Object.values(SITES)) if (site.r > 0) d = Math.min(d, clamp01((Math.hypot(x - site.x, z - site.z) - site.r - 0.6) / 2));
  d = Math.min(d, clamp01((Math.hypot(x - SHIP.x, z - SHIP.z) - 5.5) / 2));
  d = Math.min(d, clamp01((fromTrack(x, z).off - 1) / 1.5));
  // Patchy, like a real meadow.
  return d * (0.72 + 0.28 * Math.sin(x * 0.31 + Math.cos(z * 0.2)) * Math.cos(z * 0.27));
}

export const FIELD: Field = { height: gameHeight, density: grassDensity, size: 300 };

/** The paths, as straight segments for the ground's paving. */
export const PATH_SEGMENTS: [number, number, number, number][] = PATHS.flatMap((p) => p.slice(0, -1).map((a, i) => [a[0], a[1], p[i + 1][0], p[i + 1][1]] as [number, number, number, number]));

/** Leaf colours: amber, ember orange, crimson, gold, and some summer green still. */
export const LEAVES = ["#e39a3a", "#d4612b", "#b53a2c", "#efc04f", "#9aa83e", "#6f8f3a"];

function nearestPath(x: number, z: number) {
  let best = Infinity;
  for (const p of PATHS) best = Math.min(best, distToPath(p, x, z));
  return best;
}

/** Is there open ground (no path, court, track, water) all round (x, z), out to r? */
function open(x: number, z: number, r: number) {
  if (grassDensity(x, z) < 0.3) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (grassDensity(x + Math.cos(a) * r, z + Math.sin(a) * r) < 0.15) return false;
  }
  return true;
}

/** Trees and bushes: the same every visit. */
export function placePlants(): Plant[] {
  let seed = 20261206;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: Plant[] = [];
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, r: number) => taken.every(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) > r + tr);
  const awayFromPlaces = (x: number, z: number, r: number) =>
    Math.hypot(x - SPAWN.x, z - SPAWN.z) > 9 + r &&
    Math.hypot(x - SHIP.x, z - SHIP.z) > 10 + r &&
    // Keep the circuit's infield clear (it's watched across).
    !fromTrack(x, z).inside &&
    Object.values(SITES).every((s) => Math.hypot(x - s.entry[0], z - s.entry[1]) > 6 + r);
  // Groves: trees gather where this is high.
  const grove = (x: number, z: number) => clamp01(0.55 + 0.45 * Math.sin(x * 0.055 + 1.3) * Math.cos(z * 0.05 - 0.4) + 0.25 * Math.sin(x * 0.13 - z * 0.11));

  // Trees.
  let trees = 0;
  for (let tries = 0; tries < 9000 && trees < 95; tries++) {
    const x = (rand() - 0.5) * 230;
    const z = (rand() - 0.5) * 230 - 30;
    if (Math.hypot(x, z + 30) > 102) continue;
    if (rand() > grove(x, z)) continue;
    const crown = 1.7 + rand() * 1.5;
    const height = crown * (2.1 + rand() * 0.7);
    if (!open(x, z, crown + 1.2) || nearestPath(x, z) < crown + 2.8 || !awayFromPlaces(x, z, crown) || !free(x, z, crown * 1.05)) continue;
    taken.push([x, z, crown * 1.05]);
    const g = grove(x, z);
    // Mostly autumn colours; a few still green, more so away from the groves' hearts.
    const color = rand() < 0.18 + (1 - g) * 0.2 ? 4 + Math.floor(rand() * 2) : Math.floor(rand() * 4);
    out.push({ kind: "tree", x, z, y: gameHeight(x, z), height, crown, color, seed: out.length + 1 });
    trees += 1;
  }
  // Bushes: along the paths' edges (like hedges), and scattered round the trees.
  for (let tries = 0; tries < 9000 && out.length < 300; tries++) {
    const byPath = rand() < 0.55;
    let x: number;
    let z: number;
    if (byPath) {
      const p = PATHS[Math.floor(rand() * PATHS.length)];
      const i = Math.floor(rand() * (p.length - 1));
      const t = rand();
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const side = rand() < 0.5 ? -1 : 1;
      const off = 3.1 + rand() * 1.6;
      x = ax + (bx - ax) * t + (-(bz - az) / len) * off * side;
      z = az + (bz - az) * t + ((bx - ax) / len) * off * side;
    } else {
      x = (rand() - 0.5) * 230;
      z = (rand() - 0.5) * 230 - 30;
      if (rand() > grove(x, z) * 0.9) continue;
    }
    if (Math.hypot(x, z + 30) > 103) continue;
    const crown = 0.55 + rand() * 0.6;
    if (!open(x, z, crown + 0.3) || nearestPath(x, z) < crown + 2.2 || !awayFromPlaces(x, z, crown) || !free(x, z, crown * 0.9)) continue;
    taken.push([x, z, crown * 0.9]);
    const color = rand() < 0.5 ? 4 + Math.floor(rand() * 2) : Math.floor(rand() * 4);
    out.push({ kind: "bush", x, z, y: gameHeight(x, z), height: 0, crown, color, seed: out.length + 1 });
  }
  return out;
}

/** What throws a soft shadow on the ground: the trees and bushes. */
export function shadeCasters(plants: Plant[]): Caster[] {
  return plants.map((p) => (p.kind === "tree" ? { x: p.x, z: p.z, r: p.crown * 1.05, h: p.height } : { x: p.x, z: p.z, r: p.crown * 1.1, h: p.crown * 1.4 }));
}
