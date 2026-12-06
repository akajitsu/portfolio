import type { Plant } from "@/explore/planets/core/foliage";
import type { Field } from "@/explore/planets/core/ground";
import { BRIDGES, BRIDGE_HALF, LANDING, OBSERVATORY, PADS, SHIP, bridgeY, onBridge, steamHeight, type Pad } from "@/explore/planets/steam/layout";

// ─── What grows on the Steam Planet ──────────────────────────────────────────
// Each platform is paved, with a garden bed round its rim: grass and flowers,
// blossom trees and bushes, left open where a bridge comes in (the way in to
// a hall, under its arch) and round the ship. Lanterns light the bridges.

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The garden bed round each platform's rim: from this far in, to this far in (from the rim). */
export const BED = { inner: 1.75, outer: 0.4 };
/** Half the width of the paved way in, where a bridge meets a platform (the arch stands in it). */
export const MOUTH = BRIDGE_HALF + 1.0;

/** The directions (angles in x–z, atan2(dz, dx)) from a platform to the bridges that meet it. */
function bridgeAngles(p: Pad) {
  const out: number[] = [];
  for (const [a, b] of BRIDGES) {
    if (a === p) out.push(Math.atan2(b.z - a.z, b.x - a.x));
    if (b === p) out.push(Math.atan2(a.z - b.z, a.x - b.x));
  }
  return out;
}

/** How far (x, z) is from the middle line of the nearest bridge meeting this platform (its side distance). */
function fromMouth(p: Pad, x: number, z: number) {
  let best = Infinity;
  for (const br of BRIDGES) {
    if (br[0] !== p && br[1] !== p) continue;
    const { s, v, len } = onBridge(br, x, z);
    if (s > -1 && s < len + 1) best = Math.min(best, Math.abs(v));
  }
  return best;
}

const padAt = (x: number, z: number) => PADS.find((p) => Math.hypot(x - p.x, z - p.z) < p.r);

/** Where grass and flowers grow: the garden beds, not the ways in, not round the ship. */
export function steamGrass(x: number, z: number) {
  const p = padAt(x, z);
  if (!p) return 0;
  const fromRim = p.r - Math.hypot(x - p.x, z - p.z);
  let d = Math.min(clamp01((fromRim - BED.outer) / 0.25), clamp01((BED.inner - fromRim) / 0.25));
  if (d === 0) return 0;
  d = Math.min(d, clamp01((fromMouth(p, x, z) - MOUTH) / 0.6));
  d = Math.min(d, clamp01((Math.hypot(x - SHIP.x, z - SHIP.z) - 5.5) / 1.5));
  // Patchy, like a real bed: thicker here, thinner there.
  return d * (0.7 + 0.3 * Math.sin(x * 0.53 + Math.cos(z * 0.41)) * Math.cos(z * 0.47 - x * 0.2));
}

export const STEAM_FIELD: Field = { height: steamHeight, density: steamGrass, size: 136 };

/** Blossom: cherry pinks and white, with some fresh spring green among them. */
export const BLOSSOM = ["#f2a7bf", "#f7c9d7", "#e28aa8", "#fbe6ec", "#9cc47a", "#6fa77a"];

/**
 * Trees and bushes in the garden beds. A hall's trees stand behind its
 * display (seen past it, never in front); bushes fill the bed between,
 * clear of the ways in and of the ship.
 */
export function placeSteamPlants(): Plant[] {
  let seed = 4242;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const plants: Plant[] = [];
  const angleTo = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const p of PADS) {
    const mouths = bridgeAngles(p);
    const r = p.r - (BED.inner + BED.outer) / 2;
    // The way toward the Observatory (a hall's front, where it's seen from); the landing's is its bridge.
    const front = mouths[0];
    const isHall = p !== OBSERVATORY && p !== LANDING;
    const step = 2.3 / r;
    for (let a = 0; a < Math.PI * 2; a += step) {
      const ang = a + (rand() - 0.5) * step * 0.5;
      const x = p.x + Math.cos(ang) * r;
      const z = p.z + Math.sin(ang) * r;
      if (fromMouth(p, x, z) < MOUTH + 0.9) continue;
      if (Math.hypot(x - SHIP.x, z - SHIP.z) < 6.5) continue;
      const back = angleTo(ang, front);
      // Trees: behind a hall's display; in the Observatory's wide gaps (toward the landing, either side); beside the landing.
      const wide = mouths.every((m) => angleTo(ang, m) > 0.62);
      const tree = isHall ? back > 2.0 && back < 2.75 && rand() < 0.7 : p === OBSERVATORY ? wide && back > 0.55 && back < 1.3 && rand() < 0.45 : back > 1.4 && rand() < 0.4;
      if (tree) {
        const crown = 1.15 + rand() * 0.5;
        plants.push({ kind: "tree", x, z, y: p.y, height: 3.1 + rand() * 1.3, crown, color: Math.floor(rand() * 4), seed: plants.length + 1 });
        a += step * 0.6;
        continue;
      }
      // Bushes: everywhere else in the bed, but low in front of a hall (it's seen across them).
      if (rand() < 0.25) continue;
      const crown = (isHall && back < 1.2 ? 0.42 : 0.55) + rand() * 0.3;
      plants.push({ kind: "bush", x, z, y: p.y, height: crown, crown, color: Math.floor(rand() * BLOSSOM.length), seed: plants.length + 1 });
    }
  }
  return plants;
}

/** A bridge's open span (between the platforms' rims): where along it it starts and ends, and its heights there. */
export function span(br: (typeof BRIDGES)[number]) {
  const [a, b] = br;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  return { s0: a.r, s1: len - b.r, len, y0: bridgeY(br, a.r, len), y1: bridgeY(br, len - b.r, len) };
}

/** A point on a bridge: this far along, this far to the side. */
export function bridgePoint(br: (typeof BRIDGES)[number], s: number, v: number) {
  const [a, b] = br;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / len;
  const dz = (b.z - a.z) / len;
  return { x: a.x + dx * s - dz * v, z: a.z + dz * s + dx * v };
}

/** Where the lanterns stand along the balustrades (a pair at each bridge head, then every ~8 m, side to side), each turned to hang over the bridge. */
export const LANTERN_SIDE = BRIDGE_HALF - 0.14;
export function bridgeLanterns(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const br of BRIDGES) {
    const [a, b] = br;
    const { s0, s1 } = span(br);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    // The bridge's left (v > 0) is (−dz, dx); a lantern's bracket (its local +x, (cos f, −sin f)) points back across.
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    const at = (s: number, side: number) => {
      const p = bridgePoint(br, s, side * LANTERN_SIDE);
      out.push([p.x, p.z, Math.atan2(nz * side, -nx * side)]);
    };
    for (const side of [-1, 1]) {
      at(s0 + 0.5, side);
      at(s1 - 0.5, side);
    }
    const inner = s1 - s0 - 1;
    const n = Math.max(0, Math.round(inner / 8) - 1);
    for (let i = 1; i <= n; i++) at(s0 + 0.5 + (inner * i) / (n + 1), i % 2 ? 1 : -1);
  }
  return out;
}

