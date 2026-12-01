import { projects as portfolioProjects } from "@/data/projects";
import type { PlanetLook, Project } from "@/explore/types/portfolio";

// The universe reads the portfolio's projects (src/data/projects.ts): edit
// them there and both experiences update. Only each project's planet — how it
// looks in the Project Nebula — is set here.

const PLANETS: Record<string, PlanetLook> = {
  beanzz: { surface: "bands", palette: ["#2a1810", "#5e3820", "#a8703e", "#e6c48e"], atmosphere: "#e0a860", feature: "ring", size: 1.7 },
  "memory-shelf": { surface: "marble", palette: ["#56607e", "#9aa6c4", "#d9d2c0", "#f6efdd"], atmosphere: "#b9c6ea", feature: "books", size: 1.35 },
};

/** A project added later gets a planet of its own until it's given one above. */
const DEFAULT_PALETTES: PlanetLook["palette"][] = [
  ["#1f2a44", "#3d5a80", "#98c1d9", "#e0fbfc"],
  ["#2d1b3d", "#5e3a6e", "#b07aa8", "#f3d9e8"],
  ["#1b2d24", "#3f6b55", "#9cc5a1", "#e8f3e1"],
];
function defaultPlanet(slug: string): PlanetLook {
  const h = [...slug].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return { surface: h % 2 ? "bands" : "marble", palette: DEFAULT_PALETTES[h % DEFAULT_PALETTES.length], atmosphere: "#b9c6ea", size: 1.2 + (h % 4) * 0.1 };
}

export const projects: Project[] = portfolioProjects.map((p) => ({ ...p, planet: PLANETS[p.slug] ?? defaultPlanet(p.slug) }));
export const realProjects = projects.filter((p) => !p.placeholder);
