import type { Destination, DestinationId, Vec3 } from "@/explore/types/world";

// ─────────────────────────────────────────────────────────────────────────────
//  WORLD LAYOUT — the five destinations of ASTRA.
//
//  The universe is laid out on a gentle plane (y ≈ 0) like a star chart, with
//  north toward −z. Each destination is the heart of its own star system — a
//  region (src/data/regions.ts) a few hundred units from the next. The ship
//  starts just south of the Welcome Star, in the Origin System; the route
//  zig-zags north, and every system's sun can be seen from the others.
//
//  This file is the single source of truth for positions: the scene, the
//  labels and the universe map all read it.
// ─────────────────────────────────────────────────────────────────────────────

export const destinations: Destination[] = [
  {
    id: "welcome",
    name: "The Welcome Star",
    section: "Home",
    label: "Welcome Star",
    position: [0, 0, 46],
    interactionRadius: 10,
    accent: "#f2cf86",
    tagline: "Where every journey begins — who I am.",
    focusOffset: [0, 0.5, 0],
    frameRadius: 7,
    arrivalDistance: 9, // star collider 5.4 + ship 1.1
  },
  {
    id: "projects",
    name: "The Planet of Projects",
    section: "Projects",
    label: "Planet of Projects",
    position: [-170, 0, -170],
    interactionRadius: 18,
    accent: "#e0a860",
    tagline: "Worlds I have built.",
    focusOffset: [0, 0, 0],
    frameRadius: 12,
    arrivalDistance: 16.5, // just beyond the outer planet's orbit (12.3 + 2 + ship 1.1)
  },
  {
    id: "experience",
    name: "The Constellation of Experience",
    section: "Experience",
    label: "Constellation of Experience",
    position: [120, 3, -320],
    interactionRadius: 16,
    accent: "#f6e2b0",
    tagline: "The path so far, star by star.",
    focusOffset: [0, 3.5, 0],
    frameRadius: 11,
    arrivalDistance: 13, // clear of the constellation's lowest stars
  },
  {
    id: "knowledge",
    name: "The Nebula of Knowledge",
    section: "Skills",
    label: "Nebula of Knowledge",
    position: [-130, 2, -520],
    interactionRadius: 15,
    accent: "#a9b6e0",
    tagline: "The tools and languages I work with.",
    focusOffset: [0, 0.5, 0],
    frameRadius: 8,
    arrivalDistance: 10.5, // outside the crystal ring (5 + 1 + ship 1.1)
  },
  {
    id: "contact",
    name: "The Final Destination",
    section: "Contact",
    label: "Final Destination",
    // Centred at flight altitude so the ship can fly through the gate.
    position: [30, 1.5, -705],
    interactionRadius: 12,
    accent: "#ffd98a",
    tagline: "Where to find me.",
    focusOffset: [0, 0, 0],
    frameRadius: 8,
    arrivalDistance: 8,
    approach: [0, 1], // always arrive in front of the gate, facing it
  },
];

/** The suggested journey, in order. Constellation route lines follow it. */
export const routeOrder: DestinationId[] = ["welcome", "projects", "experience", "knowledge", "contact"];

export const destinationById = Object.fromEntries(destinations.map((d) => [d.id, d])) as Record<DestinationId, Destination>;

/** Centre of the explorable area, and its radius (the galactic chart's rim). */
export const WORLD_CENTER: Vec3 = [0, 0, -330];
export const WORLD_RADIUS = 500;

/** The height the ship flies at. */
export const FLIGHT_ALTITUDE = 1.5;

/**
 * Where the ship is eased back (soft) and stopped (hard), inside the chart
 * rim. The cushion is wide: in open space the ship cruises fast.
 */
export const WORLD_BOUNDS = {
  cx: WORLD_CENTER[0],
  cz: WORLD_CENTER[2],
  soft: WORLD_RADIUS - 40,
  hard: WORLD_RADIUS - 2,
};
