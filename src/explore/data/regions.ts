import type { DestinationId, Region, RegionId } from "@/explore/types/world";

// ─────────────────────────────────────────────────────────────────────────────
//  THE FIVE REGIONS — separate star systems, a few hundred units apart.
//
//  North is −z. The journey runs from the Origin System in the south up a
//  winding lane to the Outer Reach. Each system has a portfolio destination at
//  its heart; the open space between them is fast to cross (the ship cruises
//  much faster there) and hides optional discoveries.
//
//                              ✦ 05 Outer Reach          (contact)
//                            ╱
//        ✧ 04 Knowledge System                           (skills)
//                    ╲
//                      ╲─────── ✧ 03 Constellation Frontier   (experience)
//                              ╱
//        ◉ 02 Project Nebula ╱                           (projects)
//                 ╲
//                   ╲
//                     ✦ 01 Origin System                 (about, start)
//
//  Destination positions (src/data/destinations.ts) sit at these centres.
// ─────────────────────────────────────────────────────────────────────────────

export const regions: Region[] = [
  {
    id: "origin",
    number: 1,
    name: "Origin System",
    description: "The first system, where every journey begins.",
    center: [0, 46],
    radius: 72,
    destination: "welcome",
    accent: "#f2cf86",
    ambience: "#0b1330",
    light: { color: "#f6d48a", intensity: 220, distance: 60, offset: [0, 0, 0] },
  },
  {
    id: "nebula",
    number: 2,
    name: "Project Nebula",
    description: "Worlds built, orbiting in a warm drift of gas and rock.",
    center: [-170, -170],
    radius: 80,
    destination: "projects",
    accent: "#e0a860",
    ambience: "#1a1430",
    light: { color: "#f3c98a", intensity: 120, distance: 50, offset: [0, 6, 0] },
  },
  {
    id: "frontier",
    number: 3,
    name: "Constellation Frontier",
    description: "Milestone stars, strung across the dark.",
    center: [120, -320],
    radius: 76,
    destination: "experience",
    accent: "#f6e2b0",
    ambience: "#0a1228",
    light: { color: "#f6e2b0", intensity: 90, distance: 45, offset: [0, 6, 0] },
  },
  {
    id: "knowledge",
    number: 4,
    name: "Knowledge System",
    description: "A violet nebula of crystals and the tools behind them.",
    center: [-130, -520],
    radius: 76,
    destination: "knowledge",
    accent: "#a9b6e0",
    ambience: "#121335",
    light: { color: "#a9b6e0", intensity: 70, distance: 34, offset: [0, 0, 0] },
  },
  {
    id: "outer",
    number: 5,
    name: "Outer Reach",
    description: "The edge of the chart, and a gate to the rest of the sky.",
    center: [30, -705],
    radius: 80,
    destination: "contact",
    accent: "#ffd98a",
    ambience: "#170f2c",
    light: { color: "#f6d48a", intensity: 140, distance: 46, offset: [0, 0, 2] },
  },
];

export const regionById = Object.fromEntries(regions.map((r) => [r.id, r])) as Record<RegionId, Region>;

/** The region whose heart is a destination. */
export const regionOf = Object.fromEntries(regions.map((r) => [r.destination, r])) as Record<DestinationId, Region>;

/** "Region 02" */
export const regionKicker = (r: Region) => `Region ${String(r.number).padStart(2, "0")}`;
