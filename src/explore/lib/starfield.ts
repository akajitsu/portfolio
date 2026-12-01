import * as THREE from "three";
import type { StarData } from "@/explore/components/experience/primitives/StarPoints";
import { destinations, WORLD_CENTER, WORLD_RADIUS } from "@/explore/data/destinations";
import { regions } from "@/explore/data/regions";
import { PALETTE } from "@/explore/lib/constants";
import { randomOnSphere, seededRandom } from "@/explore/lib/utils";

// ─── Star layer generators ───────────────────────────────────────────────────
// Deterministic (seeded) so the sky is identical for every visitor. Each
// function returns packed arrays ready for <StarPoints />.

/** Normal of the ecliptic great circle: the sky band and the zodiac follow it. */
export const ECLIPTIC_NORMAL = new THREE.Vector3(0.85, 0.45, 0.05).normalize();

const SKY_RADIUS = 420;

function alloc(count: number): StarData {
  return {
    positions: new Float32Array(count * 3),
    colors: new Float32Array(count * 3),
    sizes: new Float32Array(count),
    rays: new Float32Array(count),
    phases: new Float32Array(count),
    rotations: new Float32Array(count),
  };
}

const tmp = new THREE.Color();
function setColor(data: StarData, i: number, hex: string, brightness: number) {
  tmp.set(hex).multiplyScalar(brightness); // THREE.Color converts sRGB hex to linear
  data.colors[i * 3] = tmp.r;
  data.colors[i * 3 + 1] = tmp.g;
  data.colors[i * 3 + 2] = tmp.b;
}

const pickRays = (r: number) => (r < 0.4 ? 4 : r < 0.72 ? 6 : 8);
const GOLDS = [PALETTE.gold, PALETTE.warmYellow, PALETTE.champagne, PALETTE.antiqueGold] as const;

/** Faint background stars on the far sky, crowding toward the ecliptic band. */
export function generateSkyStars(count: number, seed: number): StarData {
  const rand = seededRandom(seed);
  const data = alloc(count);
  const n = ECLIPTIC_NORMAL;
  for (let i = 0; i < count; i++) {
    let [x, y, z] = randomOnSphere(rand);
    if (rand() < 0.45) {
      // Pull toward the band plane so the band reads as a river of stars.
      const k = (0.6 + rand() * 0.38) * (x * n.x + y * n.y + z * n.z);
      x -= n.x * k;
      y -= n.y * k;
      z -= n.z * k;
      const len = Math.hypot(x, y, z);
      x /= len;
      y /= len;
      z /= len;
    }
    data.positions.set([x * SKY_RADIUS, y * SKY_RADIUS, z * SKY_RADIUS], i * 3);
    const r = rand();
    const hex = r < 0.72 ? PALETTE.cream : r < 0.92 ? PALETTE.warmYellow : "#b8c4ec";
    const below = y < 0 ? 0.45 : 1;
    setColor(data, i, hex, (0.3 + Math.pow(rand(), 2.2) * 0.9) * below);
    data.sizes[i] = 0.9 + Math.pow(rand(), 4) * 2.1;
    data.rays[i] = 0;
    data.phases[i] = rand() * Math.PI * 2;
    data.rotations[i] = 0;
  }
  return data;
}

/** Bright golden ray-stars scattered over the upper sky. */
export function generateSkyGoldStars(count: number, seed: number): StarData {
  const rand = seededRandom(seed);
  const data = alloc(count);
  for (let i = 0; i < count; i++) {
    const [x, , z] = randomOnSphere(rand);
    // Favour the lower half of the sky, where a following camera actually looks.
    const y = -0.05 + Math.pow(rand(), 1.6) * 0.95;
    const flat = Math.sqrt(Math.max(1 - y * y, 0)) / Math.max(Math.hypot(x, z), 1e-4);
    data.positions.set([x * flat * SKY_RADIUS * 0.96, y * SKY_RADIUS * 0.96, z * flat * SKY_RADIUS * 0.96], i * 3);
    setColor(data, i, GOLDS[Math.floor(rand() * GOLDS.length)], 0.9 + rand() * 1.5);
    data.sizes[i] = 8 + Math.pow(rand(), 3) * 24;
    data.rays[i] = pickRays(rand());
    data.phases[i] = rand() * Math.PI * 2;
    data.rotations[i] = rand() * Math.PI;
  }
  return data;
}

/**
 * Golden stars hanging in the explorable space: most gathered around the star
 * systems, the rest strewn through open space. Kept clear of destinations.
 */
export function generateFieldStars(count: number, seed: number): StarData {
  const rand = seededRandom(seed);
  const data = alloc(count);
  let i = 0;
  let guard = 0;
  while (i < count && guard++ < count * 40) {
    let x: number;
    let z: number;
    if (rand() < 0.7) {
      // Around a system, out to a little beyond its rim.
      const region = regions[Math.floor(rand() * regions.length)];
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * region.radius * 1.3;
      x = region.center[0] + Math.cos(a) * r;
      z = region.center[1] + Math.sin(a) * r;
    } else {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * WORLD_RADIUS * 1.05;
      x = WORLD_CENTER[0] + Math.cos(a) * r;
      z = WORLD_CENTER[2] + Math.sin(a) * r;
    }
    const y = -3 + Math.pow(rand(), 0.8) * 30;
    const clear = destinations.every((d) => {
      const dx = d.position[0] - x;
      const dy = d.position[1] - y;
      const dz = d.position[2] - z;
      return Math.hypot(dx, dy, dz) > d.interactionRadius + 5;
    });
    if (!clear) continue;
    data.positions.set([x, y, z], i * 3);
    setColor(data, i, GOLDS[Math.floor(rand() * GOLDS.length)], 0.9 + rand() * 1.4);
    data.sizes[i] = 0.55 + Math.pow(rand(), 2.5) * 1.5;
    data.rays[i] = pickRays(rand());
    data.phases[i] = rand() * Math.PI * 2;
    data.rotations[i] = rand() * Math.PI;
    i++;
  }
  return i === count ? data : sliceStars(data, i);
}

/** Size of the box of dust that repeats around the camera (see StarPoints `wrap`). */
export const DUST_BOX = 110;

/** Tiny drifting motes, in one box that repeats around the camera; they give a sense of motion. */
export function generateDust(count: number, seed: number): StarData {
  const rand = seededRandom(seed);
  const data = alloc(count);
  for (let i = 0; i < count; i++) {
    data.positions.set([(rand() - 0.5) * DUST_BOX, (rand() - 0.5) * DUST_BOX, (rand() - 0.5) * DUST_BOX], i * 3);
    setColor(data, i, rand() < 0.8 ? PALETTE.champagne : PALETTE.dustyBlue, 0.25 + rand() * 0.45);
    data.sizes[i] = 0.06 + rand() * 0.1;
    data.rays[i] = 0;
    data.phases[i] = rand() * Math.PI * 2;
    data.rotations[i] = 0;
  }
  return data;
}

function sliceStars(d: StarData, n: number): StarData {
  return {
    positions: d.positions.slice(0, n * 3),
    colors: d.colors.slice(0, n * 3),
    sizes: d.sizes.slice(0, n),
    rays: d.rays.slice(0, n),
    phases: d.phases.slice(0, n),
    rotations: d.rotations.slice(0, n),
  };
}

// ─── Zodiac figures along the ecliptic ──────────────────────────────────────
// Stylised star patterns (x along the band, y across it, roughly −1…1) —
// decorative, not astronomically exact. Brightness 1 = brightest star.
// Only the stars are drawn: no lines join them (the sky stays free of lines).

type Figure = { stars: [number, number, number][] };

const FIGURES: Figure[] = [
  {
    // Lion — a sickle and a long back.
    stars: [
      [0, 0, 1], [0.05, 0.3, 0.6], [0.15, 0.55, 0.8], [0.05, 0.8, 0.5], [-0.1, 0.92, 0.45], [-0.25, 0.84, 0.5],
      [0.95, 0.55, 0.65], [0.9, 0.2, 0.55], [1.35, 0.35, 0.8],
    ],
  },
  {
    // Scorpion — head, heart and curling tail.
    stars: [
      [0, 1, 0.6], [-0.08, 0.8, 0.7], [-0.12, 0.6, 0.55], [0.15, 0.55, 0.5], [0.25, 0.45, 1], [0.35, 0.3, 0.5],
      [0.45, 0.05, 0.6], [0.5, -0.2, 0.5], [0.55, -0.45, 0.55], [0.5, -0.65, 0.5], [0.35, -0.8, 0.65],
      [0.15, -0.82, 0.55], [0.05, -0.72, 0.5], [0.0, -0.6, 0.8],
    ],
  },
  {
    // Twins — two figures side by side.
    stars: [
      [0, 1, 0.9], [-0.05, 0.6, 0.5], [-0.15, 0.2, 0.55], [-0.2, -0.25, 0.6],
      [0.38, 0.95, 1], [0.33, 0.6, 0.5], [0.28, 0.2, 0.55], [0.3, -0.25, 0.6],
    ],
  },
  {
    // Scales — a tilted quadrilateral with a hanging pan.
    stars: [[0, 0.5, 0.8], [0.4, 0.78, 0.9], [0.62, 0.32, 0.6], [0.25, 0.02, 0.65], [0.7, -0.15, 0.45]],
  },
  {
    // Ram — a short bent arc.
    stars: [[0, 0, 0.6], [0.38, 0.18, 0.9], [0.58, 0.26, 0.75], [0.68, 0.38, 0.45]],
  },
];

/** Builds the zodiac's star sprites, on the sky sphere. */
export function generateZodiac(seed: number) {
  const rand = seededRandom(seed);
  const n = ECLIPTIC_NORMAL;
  const u = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  const radius = SKY_RADIUS * 0.94;

  // Walk around the ecliptic and keep the stretches that sit above the horizon.
  const anchors: number[] = [];
  for (let phi = 0; phi < Math.PI * 2 && anchors.length < FIGURES.length; phi += 0.05) {
    const dir = u.clone().multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi));
    if (dir.y > 0.05 && dir.y < 0.75 && (anchors.length === 0 || phi - anchors[anchors.length - 1] > 0.62)) anchors.push(phi);
  }

  const starCount = FIGURES.slice(0, anchors.length).reduce((s, f) => s + f.stars.length, 0);
  const stars = alloc(starCount);
  let si = 0;

  anchors.forEach((phi, fi) => {
    const fig = FIGURES[fi];
    const centre = u.clone().multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi));
    const along = u.clone().multiplyScalar(-Math.sin(phi)).addScaledVector(v, Math.cos(phi));
    const scale = 0.17 + rand() * 0.05;
    for (const [x, y, mag] of fig.stars) {
      const p = centre
        .clone()
        .addScaledVector(along, (x - 0.4) * scale)
        .addScaledVector(n, (y - 0.1) * scale)
        .normalize()
        .multiplyScalar(radius);
      stars.positions.set([p.x, p.y, p.z], si * 3);
      setColor(stars, si, mag > 0.85 ? PALETTE.warmYellow : PALETTE.gold, 0.8 + mag * 1.4);
      stars.sizes[si] = 5 + mag * 12;
      stars.rays[si] = mag > 0.75 ? 8 : 4;
      stars.phases[si] = rand() * Math.PI * 2;
      stars.rotations[si] = rand() * Math.PI;
      si++;
    }
  });

  return { stars };
}
