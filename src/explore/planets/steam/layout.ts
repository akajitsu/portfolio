// ─── The Steam Planet's map ──────────────────────────────────────────────────
// A floating archive: stone platforms over a sea of mist, joined by bridges.
// The Observatory (the profile) at the centre; five halls around it.

export type HallId = "favorites" | "library" | "achievements" | "friends" | "recent";

export const OBSERVATORY = { x: 0, z: -8, r: 13, y: 1.2 };
export const LANDING = { x: 0, z: 22, r: 8, y: 1.0 };
export const SHIP = { x: 4, z: 24, heading: 0.3 };
export const SPAWN = { x: 0, z: 18, heading: 0 };

export const HALLS: Record<HallId, { x: number; z: number; r: number; y: number; name: string; blurb: string }> = {
  favorites: { x: -30, z: -30, r: 9, y: 1.6, name: "Favorite Games Gallery", blurb: "The games I'd recommend first" },
  library: { x: -38, z: 4, r: 10, y: 1.2, name: "Game Library Archive", blurb: "Every game in my public library" },
  achievements: { x: 0, z: -48, r: 10, y: 2.0, name: "Achievement Hall", blurb: "Achievements across my games" },
  friends: { x: 32, z: -28, r: 9, y: 1.6, name: "Friends Constellation", blurb: "My public Steam friends, as stars" },
  recent: { x: 38, z: 6, r: 9, y: 1.2, name: "Recent Activity", blurb: "What I've been playing lately" },
};

/** Below this, it's the mist between the platforms (can't be walked into). */
export const VOID = -6;
export const BRIDGE_HALF = 1.6;

/** A round platform: its middle, its radius and the height of its floor. */
export type Pad = { x: number; z: number; r: number; y: number };

export const PADS: Pad[] = [LANDING, OBSERVATORY, ...Object.values(HALLS)];
/** Bridges: from the landing to the Observatory, and from the Observatory to each hall. */
export const BRIDGES: [Pad, Pad][] = [[LANDING, OBSERVATORY], ...Object.values(HALLS).map((h) => [OBSERVATORY, h] as [Pad, Pad])];

/**
 * Where (x, z) is along a bridge: how far from a's middle (s), how far to its
 * side (v, to the left looking from a to b) and the bridge's length.
 */
export function onBridge([a, b]: [Pad, Pad], x: number, z: number) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const s = ((x - a.x) * dx + (z - a.z) * dz) / len;
  const v = ((x - a.x) * -dz + (z - a.z) * dx) / len;
  return { s, v, len };
}

/** A bridge's floor height, this far along it: level with each platform up to its rim, sloping between the rims. */
export function bridgeY([a, b]: [Pad, Pad], s: number, len: number) {
  const k = Math.max(0, Math.min(1, (s - a.r) / (len - a.r - b.r)));
  return a.y + (b.y - a.y) * k;
}

/** Height: flat on a platform or a bridge (sloping between their rims), mist elsewhere. */
export function steamHeight(x: number, z: number) {
  let h = -30;
  for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < p.r) h = Math.max(h, p.y);
  for (const br of BRIDGES) {
    const { s, v, len } = onBridge(br, x, z);
    // (Its ends are the platforms' middles, so past them is platform anyway.)
    if (s < 0 || s > len || Math.abs(v) >= BRIDGE_HALF) continue;
    h = Math.max(h, bridgeY(br, s, len));
  }
  return h;
}
