export type DestinationId = "welcome" | "projects" | "experience" | "knowledge" | "contact";

export type Vec3 = [number, number, number];

export type Destination = {
  id: DestinationId;
  /** Full celestial name, e.g. "The Planet of Projects". */
  name: string;
  /** Plain section name used by the traditional menu, e.g. "Projects". */
  section: string;
  /** Small uppercase label shown in the world and on the map. */
  label: string;
  /** World position of the landmark's centre. */
  position: Vec3;
  /** Distance at which the ship counts as "near" (Phase 2+). */
  interactionRadius: number;
  /** Accent colour used for this destination's glow and map marker. */
  accent: string;
  /** One short line shown when the destination is discovered. */
  tagline: string;
  /** Where the camera looks when this destination's panel opens (offset from `position`). */
  focusOffset: Vec3;
  /** Rough radius of the landmark, so the camera can frame all of it. */
  frameRadius: number;
  /**
   * Where the autopilot parks the ship: this far from the centre — inside
   * `interactionRadius`, outside every collider (orbiting planets included).
   */
  arrivalDistance: number;
  /** Always arrive from this side (unit x, z), e.g. in front of the gate. Default: the side the ship comes from. */
  approach?: [number, number];
};

/** The five regions of the universe, one star system each. */
export type RegionId = "origin" | "nebula" | "frontier" | "knowledge" | "outer";

export type Region = {
  id: RegionId;
  /** 1…5, in journey order ("Region 01"). */
  number: number;
  /** e.g. "Project Nebula". */
  name: string;
  /** One line for the map and the arrival banner. */
  description: string;
  /** Centre of the system on the chart plane (x, z). */
  center: [number, number];
  /** Radius of the system: inside it, the ship flies at normal (landmark) speed. */
  radius: number;
  /** The portfolio destination at the heart of this system. */
  destination: DestinationId;
  accent: string;
  /** Tint of the fog and the sky's horizon while inside this system. */
  ambience: string;
  /** The system's own star light: colour, strength and reach, placed at `lightOffset` from the centre. */
  light: { color: string; intensity: number; distance: number; offset: Vec3 };
};

/** Optional things to find: none of them is ever needed to reach any portfolio content. */
export type DiscoveryKind = "star" | "rare" | "landmark";

export type Discovery = {
  id: string;
  kind: DiscoveryKind;
  region: RegionId | null;
  name: string;
  /** One line shown when it's found. */
  note: string;
  position: Vec3;
};

export type QualityLevel = "low" | "medium" | "high";

/** The visitor's graphics choice: a fixed preset, or "auto" (adapts to the measured frame rate). */
export type QualityMode = "auto" | QualityLevel;

/** "system" follows the device's reduced-motion setting; the others override it. */
export type MotionPreference = "system" | "reduce" | "full";

export type QualityPreset = {
  /** Device-pixel-ratio range passed to the canvas. */
  dpr: [number, number];
  /** Background stars on the far sky sphere. */
  skyStars: number;
  /** Bright golden ray-stars on the far sky. */
  skyGoldStars: number;
  /** Golden stars scattered through the explorable space. */
  fieldStars: number;
  /** Drifting dust motes near the play area (motion parallax). */
  dust: number;
  /** Nebula cloud sprites per cloud. */
  cloudLayers: number;
  /** Bloom glow (the costly part of post-processing). */
  bloom: boolean;
  /** MSAA samples inside the effect composer (0 = off). */
  multisampling: number;
  /** Drifting asteroids (one instanced draw call). */
  asteroids: number;
  /** Seconds between shooting stars: [min, max]. */
  meteorEvery: [number, number];
  /** Width of generated planet surface textures (height is half). */
  planetTexture: number;
  /** Rocks in each system's asteroid belt (one instanced draw call per belt). */
  beltRocks: number;
  /** Sphere segments for the closest planet level of detail. */
  planetSegments: number;
  /** Distant galaxies painted on the sky. */
  galaxies: number;
};
