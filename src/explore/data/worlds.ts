import { regionById } from "@/explore/data/regions";
import { journey } from "@/explore/data/experience";
import { realProjects } from "@/explore/data/projects";
import { profile } from "@/explore/data/profile";
import { skillCategories } from "@/explore/data/skills";
import type { OpenPanel, PlanetId } from "@/explore/store/world";
import type { RegionId, Vec3 } from "@/explore/types/world";

// ─────────────────────────────────────────────────────────────────────────────
//  WORLDS — the large, detailed planets you can fly up to and orbit.
//
//  One in each of the first four systems. Fly close and press E (or tap the
//  prompt) to orbit it: the camera comes in low over the surface and its
//  landmarks can be visited one by one. Landmarks point back to real
//  portfolio content (a project, a journey entry, a skill category, an About
//  fact) — they're another way in, never the only one.
//
//  `look` is purely visual and free to edit.
// ─────────────────────────────────────────────────────────────────────────────

export type WorldSurface = "terran" | "creative" | "crystal" | "constellation" | "gas";

export type WorldLook = {
  surface: WorldSurface;
  /** Ocean deep → shallow → lowland → highland → peak (gas: band colours). */
  palette: [string, string, string, string, string];
  /** Sea level 0…1 (0 = no oceans). */
  sea: number;
  /** How rugged the land is (mountain height), 0…1. */
  relief: number;
  /** Crater density, 0…1. */
  craters: number;
  /** Glowing surface features (city lights, crystal fields, light-lines): colour, or none. */
  glow?: string;
  /** Cloud cover 0…1 (0 = none), and their colour. */
  clouds: number;
  cloudColor?: string;
  atmosphere: string;
  ring?: { inner: number; outer: number; colors: [string, string]; tilt: number };
  /** Small moons circling the world: count and colour. */
  moons: { count: number; color: string };
  /** Spin, radians per second. */
  spin: number;
  axialTilt: number;
};

export type Landmark = {
  id: string;
  name: string;
  /** One or two lines shown when you visit it. */
  note: string;
  /** Position on the surface: latitude and longitude in degrees. */
  lat: number;
  lon: number;
  /** The portfolio content it leads to. */
  link?: { label: string; panel: OpenPanel };
};

export type World = {
  id: string;
  name: string;
  region: RegionId;
  /** Offset from the system's centre (x, y, z). */
  offset: Vec3;
  radius: number;
  /** One line for the approach prompt and the map. */
  description: string;
  look: WorldLook;
  landmarks: Landmark[];
  /**
   * A world you can land on and walk around (see src/explore/data/planets.ts):
   * flying close offers "Land" instead of "Orbit".
   */
  enter?: PlanetId;
};

const firstSentence = (s: string) => s.match(/^[^.!?]*[.!?]/)?.[0] ?? s;

/** Spread `n` landmarks around a world, alternating north and south of the equator. */
const spot = (i: number, n: number) => ({ lat: i % 2 ? -22 - (i % 3) * 6 : 18 + (i % 3) * 7, lon: -150 + (i * 300) / Math.max(n - 1, 1) });

const journeyEntries = journey.map((entry, index) => ({ entry, index })).filter((e) => !e.entry.placeholder);

export const worlds: World[] = [
  {
    id: "creative",
    name: "Creative World",
    region: "origin",
    // The first planet a visitor sees: up and to the right of the line of
    // arrival, behind the Welcome Star — the backdrop of the opening view.
    offset: [30, 10, -50],
    radius: 11,
    description: "A bright little world of coral coasts and glass peaks, circled by the games I love.",
    look: {
      surface: "creative",
      palette: ["#2a1a5c", "#4b3a9a", "#e58fa8", "#f3c27a", "#fff1d6"],
      sea: 0.46,
      relief: 0.55,
      craters: 0,
      glow: "#ffd98a",
      clouds: 0.45,
      cloudColor: "#fff4f0",
      atmosphere: "#f2a3c8",
      ring: { inner: 1.45, outer: 2.2, colors: ["#e58fa8", "#f3c27a"], tilt: 0.38 },
      moons: { count: 2, color: "#d9c6f0" },
      spin: 0.05,
      axialTilt: 0.3,
    },
    landmarks: [
      {
        id: "story-coast",
        name: "The Story Coast",
        note: `For the games that fill the hours outside school: "${firstSentence(profile.about.replace(/^Outside of school, /, ""))}"`,
        ...spot(0, 3),
        link: { label: "Open Games I love", panel: { destination: "welcome", item: "games" } },
      },
      {
        id: "marketplace-rings",
        name: "Marketplace Rings",
        note: "Four rings in the rock, one for each year of the laptop-selling business.",
        ...spot(1, 3),
        link: { label: "Open About me", panel: { destination: "welcome" } },
      },
      {
        id: "aurora-ridge",
        name: "Aurora Ridge",
        note: "Ribbons of light over a range of glass peaks. Nothing here but the view.",
        ...spot(2, 3),
      },
    ],
  },
  {
    id: "project",
    name: "Project World",
    region: "nebula",
    offset: [-42, 0, -38],
    radius: 10,
    description: "A built world of oceans, mountains and city lights.",
    look: {
      surface: "terran",
      palette: ["#0b2a5a", "#1f6c9c", "#5e8a52", "#a08560", "#f1ece0"],
      sea: 0.52,
      relief: 0.7,
      craters: 0,
      glow: "#ffcf7a",
      clouds: 0.55,
      cloudColor: "#ffffff",
      atmosphere: "#7fb4ff",
      moons: { count: 2, color: "#c9c3b6" },
      spin: 0.04,
      axialTilt: 0.41,
    },
    landmarks: [
      ...realProjects.map((p, i) => ({
        id: `project-${p.slug}`,
        name: `${p.name} Harbour`,
        note: firstSentence(p.description),
        ...spot(i, realProjects.length + 1),
        link: { label: `Open ${p.name}`, panel: { destination: "projects" as const, item: p.slug } },
      })),
      {
        id: "workshop-ridge",
        name: "Workshop Ridge",
        note: "The highlands where the next world is still being shaped.",
        ...spot(realProjects.length, realProjects.length + 1),
        link: { label: "Open Projects", panel: { destination: "projects" } },
      },
    ],
  },
  {
    id: "constellation",
    name: "Constellation World",
    region: "frontier",
    offset: [40, 0, -40],
    radius: 9,
    description: "A dark world laced with lines of golden light.",
    look: {
      surface: "constellation",
      palette: ["#05081a", "#0d1530", "#1b2348", "#3a3d62", "#c9cbe0"],
      sea: 0,
      relief: 0.45,
      craters: 0.7,
      glow: "#f6d48a",
      clouds: 0,
      atmosphere: "#9d93c4",
      ring: { inner: 1.5, outer: 2.4, colors: ["#c39a4e", "#f3e3bd"], tilt: 0.42 },
      moons: { count: 1, color: "#9aa3c4" },
      spin: 0.03,
      axialTilt: 0.2,
    },
    landmarks: journeyEntries.slice(0, 4).map(({ entry, index }, i, all) => ({
      id: `journey-${index}`,
      name: entry.title,
      note: [entry.org, entry.period].filter(Boolean).join(" · ") || "A milestone on the path so far.",
      ...spot(i, all.length),
      link: { label: "Open Experience", panel: { destination: "experience" as const, item: String(index) } },
    })),
  },
  {
    id: "knowledge",
    name: "Knowledge World",
    region: "knowledge",
    offset: [-44, 0, 34],
    radius: 9,
    description: "An ice world grown over with crystal, circled by its tools.",
    look: {
      surface: "crystal",
      palette: ["#1a1d4a", "#3c4a8c", "#9fb0e0", "#c9d4f2", "#f4f6ff"],
      sea: 0.3,
      relief: 0.6,
      craters: 0.15,
      glow: "#9ad8ff",
      clouds: 0.25,
      cloudColor: "#e6ecff",
      atmosphere: "#a9b6ff",
      moons: { count: 0, color: "#ffffff" },
      spin: 0.045,
      axialTilt: 0.15,
    },
    landmarks: skillCategories.map((c, i, all) => ({
      id: `skills-${c.id}`,
      name: `${c.title} Field`,
      note: c.skills.map((s) => s.name).join(" · "),
      ...spot(i, all.length),
      link: { label: `Open ${c.title}`, panel: { destination: "knowledge" as const, item: c.id } },
    })),
  },
];

// ─── Planets you can land on ─────────────────────────────────────────────────
// Both in the Origin System, in view as you arrive: fly close, press E (or
// tap the prompt) and the ship lands. Their surfaces are separate places,
// loaded only when you land (src/explore/planets/).
worlds.push(
  {
    id: "game-planet",
    name: "Game Planet",
    region: "origin",
    // West of the Welcome Star, ahead and to the left as the ship arrives.
    offset: [-48, 4, -24],
    radius: 9.5,
    description: "A sunset world of games: chess, bowling, basketball, badminton and racing.",
    enter: "game",
    look: {
      surface: "terran",
      palette: ["#2b2a6e", "#3f7fa6", "#e0a36a", "#f0c98b", "#fff3dc"],
      sea: 0.44,
      relief: 0.5,
      craters: 0,
      glow: "#ffcf7a",
      clouds: 0.35,
      cloudColor: "#ffe9d6",
      atmosphere: "#ffb27a",
      ring: { inner: 1.5, outer: 2.05, colors: ["#f0c98b", "#e58fa8"], tilt: 0.3 },
      moons: { count: 1, color: "#f3d9b5" },
      spin: 0.05,
      axialTilt: 0.24,
    },
    landmarks: [],
  },
  {
    id: "steam-planet",
    name: "Steam Planet",
    region: "origin",
    // Further north-west, beyond the Game Planet: a cooler, quieter archive.
    offset: [-30, 12, -88],
    radius: 9,
    description: "A floating archive of my gaming life: my Steam profile, library, achievements and friends.",
    enter: "steam",
    look: {
      surface: "crystal",
      palette: ["#0e1626", "#1b2838", "#2a475e", "#66c0f4", "#e6f4ff"],
      sea: 0.28,
      relief: 0.55,
      craters: 0.1,
      glow: "#66c0f4",
      clouds: 0.2,
      cloudColor: "#d8eefc",
      atmosphere: "#66c0f4",
      ring: { inner: 1.4, outer: 2.2, colors: ["#66c0f4", "#c7d5e0"], tilt: 0.46 },
      moons: { count: 0, color: "#ffffff" },
      spin: 0.035,
      axialTilt: 0.18,
    },
    landmarks: [],
  },
);

export const worldById = Object.fromEntries(worlds.map((w) => [w.id, w])) as Record<string, World>;

/** Every landmark on every world (charting them is an optional discovery). */
export const landmarkCount = worlds.reduce((n, w) => n + w.landmarks.length, 0);

/** World-space centre of a world. */
export const worldCenter = (w: World): Vec3 => {
  const r = regionById[w.region];
  return [r.center[0] + w.offset[0], w.offset[1], r.center[1] + w.offset[2]];
};

/** Fly within this distance of a world's centre to be offered its orbit. */
export const approachRadius = (w: World) => w.radius * 2.4 + 6;

/**
 * Not explorable — scenery for the Outer Reach: a vast ringed giant hanging
 * high over the edge of the chart.
 */
export const outerGiant = {
  region: "outer" as RegionId,
  offset: [-62, 36, -74] as Vec3,
  radius: 26,
  look: {
    surface: "gas" as WorldSurface,
    palette: ["#2b1d4a", "#5b3f78", "#b07aa8", "#e7b98a", "#f6e2c8"] as [string, string, string, string, string],
    atmosphere: "#c99ad6",
    ring: { inner: 1.35, outer: 2.3, colors: ["#9d93c4", "#f3e3bd"] as [string, string], tilt: 0.5 },
    spin: 0.02,
    axialTilt: 0.35,
  },
};

/** Every Knowledge World moon is one technology from src/data/skills.ts. */
export const technologyMoons = skillCategories.flatMap((c) => c.skills.map((s) => ({ name: s.name, category: c.id })));
