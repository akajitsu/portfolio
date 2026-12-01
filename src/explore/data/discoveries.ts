import { regionById } from "@/explore/data/regions";
import type { Discovery, RegionId, Vec3 } from "@/explore/types/world";

// ─────────────────────────────────────────────────────────────────────────────
//  OPTIONAL DISCOVERIES — things to find for the fun of it.
//
//  Hidden golden stars (three in every system), rare objects drifting through
//  open space, and secret landmarks near the edge of the chart. Fly close to
//  one to find it. None of them is needed for anything: every part of the
//  portfolio is reachable without them (menu, map, and the portfolio itself).
//
//  Purely scenery: the names and notes describe the universe, not the
//  portfolio, so they're free to edit.
// ─────────────────────────────────────────────────────────────────────────────

/** A hidden star at an offset (dx, y, dz) from its system's centre. */
const star = (region: RegionId, n: number, [dx, y, dz]: Vec3): Discovery => {
  const r = regionById[region];
  return {
    id: `star-${region}-${n}`,
    kind: "star",
    region,
    name: "Hidden star",
    note: `One of the golden stars tucked away in the ${r.name}.`,
    position: [r.center[0] + dx, y, r.center[1] + dz],
  };
};

export const discoveries: Discovery[] = [
  star("origin", 1, [-48, 3, 18]),
  star("origin", 2, [44, 2.5, -40]),
  star("origin", 3, [-22, 4, -56]),
  star("nebula", 1, [54, 3, 30]),
  star("nebula", 2, [-58, 2.5, -14]),
  star("nebula", 3, [12, 4, 60]),
  star("frontier", 1, [-52, 3, -34]),
  star("frontier", 2, [46, 2.5, 42]),
  star("frontier", 3, [-14, 4, 58]),
  star("knowledge", 1, [50, 3, -36]),
  star("knowledge", 2, [-60, 2.5, -12]),
  star("knowledge", 3, [12, 4, 60]),
  star("outer", 1, [-56, 3, 4]),
  star("outer", 2, [52, 2.5, 34]),
  star("outer", 3, [26, 4, -60]),

  {
    id: "rare-comet",
    kind: "rare",
    region: null,
    name: "The wandering comet",
    note: "It never stays in one place for long. You caught it.",
    // The centre of its slow loop through open space (it moves; see Discoveries.tsx).
    position: [-40, 3, -60],
  },
  {
    id: "rare-probe",
    kind: "rare",
    region: null,
    name: "A derelict probe",
    note: "Someone else's explorer, long since gone quiet.",
    position: [250, 2, -150],
  },
  {
    id: "rare-moon",
    kind: "rare",
    region: null,
    name: "A rogue moon",
    note: "A small, frozen moon that wandered away from its planet.",
    position: [-260, 3, -380],
  },
  {
    id: "landmark-lanterns",
    kind: "landmark",
    region: null,
    name: "The Lantern Ring",
    note: "Twelve lanterns, hung in a circle where no one would look.",
    position: [-70, 2, -640],
  },
  {
    id: "landmark-observatory",
    kind: "landmark",
    region: null,
    name: "The Old Observatory",
    note: "A great armillary sphere at the edge of the chart.",
    position: [300, 4, -520],
  },
];

export const discoveryById = Object.fromEntries(discoveries.map((d) => [d.id, d])) as Record<string, Discovery>;

/** How close the ship must come (horizontally) to find each kind. */
export const FIND_RADIUS: Record<Discovery["kind"], number> = { star: 4, rare: 9, landmark: 11 };

export const DISCOVERY_LABEL: Record<Discovery["kind"], { one: string; many: string }> = {
  star: { one: "Hidden star", many: "Hidden stars" },
  rare: { one: "Rare object", many: "Rare objects" },
  landmark: { one: "Secret landmark", many: "Secret landmarks" },
};

export const countByKind = (kind: Discovery["kind"]) => discoveries.filter((d) => d.kind === kind).length;
