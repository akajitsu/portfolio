// ─── The Game Planet's map ───────────────────────────────────────────────────
// Shared by the scene and the mini-games, so each game sits exactly on its
// own flat ground. Planet coordinates: x east, z south, the landing site south
// of the central plaza. Water level is 0.

export const WATER_LEVEL = 0;

export const PLAZA = { x: 0, z: -4, r: 11, y: 1.0 };
export const SHIP = { x: 7, z: 17, heading: 0.4 };
export const SPAWN = { x: 2, z: 13, heading: 0 };

export type SiteId = "chess" | "bowling" | "basketball" | "badminton" | "racing";

/** Each activity's place: centre, flat ground radius and height, and the way in (the arch). */
export const SITES: Record<SiteId, { x: number; z: number; r: number; y: number; entry: [number, number]; name: string; blurb: string }> = {
  chess: { x: -32, z: -36, r: 10, y: 1.8, entry: [-24, -28], name: "Chess Pavilion", blurb: "A game of chess against the stars (three levels)" },
  bowling: { x: -56, z: 2, r: 9, y: 1.0, entry: [-37, 2], name: "Bowling Island", blurb: "Ten pins on a lane over the water" },
  basketball: { x: 34, z: -34, r: 13, y: 0.9, entry: [25, -25], name: "Basketball Court", blurb: "Shooting practice under the sunset" },
  badminton: { x: 50, z: 6, r: 12, y: 0.9, entry: [38, 6], name: "Badminton Arena", blurb: "A rally against a quick opponent" },
  racing: { x: 0, z: -86, r: 0, y: 0.6, entry: [0, -52], name: "Racing Circuit", blurb: "Laps round a sunset circuit, against the clock" },
};

/** The racing circuit: an oval (half-axes A × B) around its centre, the track this wide. */
export const CIRCUIT = { x: 0, z: -86, a: 34, b: 18, width: 7 };

/** The bowling island's moat (water all round, but for the bridge from the east). */
export const MOAT = { inner: 10, outer: 15.5 };
export const BRIDGE = { x0: SITES.bowling.x + MOAT.inner - 1, x1: SITES.bowling.x + MOAT.outer + 1.5, z: SITES.bowling.z, half: 1.4, y: 1.15 };

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Ground height: rolling hills, flat ground where things stand, a moat, and the sea all round. */
export function gameHeight(x: number, z: number) {
  let h = 1.4 + Math.sin(x * 0.045) * 1.2 + Math.cos(z * 0.05) * 1.0 + Math.sin((x + z) * 0.08) * 0.5 + Math.sin(x * 0.13 - z * 0.09) * 0.22;
  // Flat ground: the plaza, the landing site, and each activity.
  h = mix(h, PLAZA.y, smooth(PLAZA.r + 9, PLAZA.r, Math.hypot(x - PLAZA.x, z - PLAZA.z)));
  h = mix(h, 0.9, smooth(10, 5, Math.hypot(x - SHIP.x, z - SHIP.z)));
  for (const s of Object.values(SITES)) {
    if (s.r > 0) h = mix(h, s.y, smooth(s.r + 7, s.r, Math.hypot(x - s.x, z - s.z)));
  }
  // The circuit's ground: flat inside a rounded rectangle around the oval.
  const cx = Math.abs(x - CIRCUIT.x) - (CIRCUIT.a + CIRCUIT.width + 2);
  const cz = Math.abs(z - CIRCUIT.z) - (CIRCUIT.b + CIRCUIT.width + 2);
  const outside = Math.hypot(Math.max(cx, 0), Math.max(cz, 0));
  h = mix(h, SITES.racing.y, smooth(9, 0, outside));
  // The moat round Bowling Island.
  const db = Math.hypot(x - SITES.bowling.x, z - SITES.bowling.z);
  const ring = smooth(MOAT.inner - 1.5, MOAT.inner + 0.5, db) * (1 - smooth(MOAT.outer - 0.5, MOAT.outer + 1.5, db));
  h = mix(h, -1.8, ring);
  // The sea beyond the land.
  h = mix(h, -4, smooth(104, 124, Math.hypot(x, z + 30)));
  // The bridge deck over the moat.
  if (x > BRIDGE.x0 && x < BRIDGE.x1 && Math.abs(z - BRIDGE.z) < BRIDGE.half) h = Math.max(h, BRIDGE.y);
  return h;
}

/** Paths from the plaza to each activity (for the ground's colour and the lanterns). */
export const PATHS: [number, number][][] = [
  [[PLAZA.x, PLAZA.z], SITES.chess.entry, [SITES.chess.x, SITES.chess.z]],
  [[PLAZA.x, PLAZA.z], SITES.bowling.entry, [BRIDGE.x1, BRIDGE.z]],
  [[PLAZA.x, PLAZA.z], SITES.basketball.entry, [SITES.basketball.x, SITES.basketball.z]],
  [[PLAZA.x, PLAZA.z], SITES.badminton.entry, [SITES.badminton.x, SITES.badminton.z]],
  [[PLAZA.x, PLAZA.z], SITES.racing.entry, [CIRCUIT.x, CIRCUIT.z + CIRCUIT.b]],
  [[PLAZA.x, PLAZA.z], [SPAWN.x, SPAWN.z]],
];

/** Distance from (x, z) to a polyline. */
export function distToPath(path: [number, number][], x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i];
    const [bx, bz] = path[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}
