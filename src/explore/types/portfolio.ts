// ─── Content types for the 3D experience ─────────────────────────────────────
// The universe shows the portfolio's own content (src/data, typed in
// src/types): these are the same types, plus what only the 3D world needs —
// how each project's planet looks.
import type { Project as PortfolioProject } from "@/types";

export type { Certificate, Game, GameCategory, ProjectImage, ProjectStatus, Skill, SkillCategory, Social, TimelineEntry, TimelineKind } from "@/types";

/**
 * How a project's planet looks in the Project Nebula. Purely visual: the
 * project itself (text, links, screenshots) lives in src/data/projects.ts.
 * Colours run from the planet's darkest tone to its lightest.
 */
export type PlanetLook = {
  /** Surface pattern. */
  surface: "bands" | "marble";
  palette: [string, string, string, string];
  /** Soft rim-light colour. */
  atmosphere: string;
  /** Optional decoration orbiting the planet. */
  feature?: "ring" | "books";
  /** Planet radius in world units (around 1–2). */
  size: number;
};

/** A project as the universe shows it: the portfolio's project and its planet. */
export type Project = PortfolioProject & { planet: PlanetLook };

/** A certificate or achievement, as listed under the journey. */
export type Achievement = {
  title: string;
  issuer?: string;
  date?: string;
  description?: string;
  href?: string;
};
