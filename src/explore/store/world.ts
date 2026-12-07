import { create } from "zustand";
import { deviceQuality, initialGraphics } from "@/explore/lib/quality";
import { saveSettings } from "@/explore/lib/settings";
import type { DestinationId, MotionPreference, QualityLevel, QualityMode, RegionId } from "@/explore/types/world";

// ─── World store ─────────────────────────────────────────────────────────────
// The single source of truth shared by the 3D scene and the HTML interface.
// Everything that opens a panel or moves the story forward (keyboard, the
// interaction prompt, clicking a landmark, and later the map and menu) goes
// through these actions, so the views can never drift out of sync.
//
// Per-frame values (ship position, velocity) are NOT stored here — they live
// in plain objects (src/lib/ship.ts) and are read inside useFrame, so React
// never re-renders per frame.

/**
 * Where the visitor is in the experience:
 *  loading   → navy screen, golden stars appear while the world loads
 *  intro     → the camera reveals the universe and the ship flies in
 *  title     → name, introduction and "Start exploring"
 *  exploring → free flight
 */
export type JourneyPhase = "loading" | "intro" | "exploring";

/** Something the ship can interact with: a whole destination or one item in it. */
export type InteractionTarget = {
  destination: DestinationId;
  /** e.g. a project slug, a journey index or a skill-category id. */
  item?: string;
  /** What the prompt names, e.g. "BeanZz" or "The Planet of Projects". */
  label: string;
};

export type OpenPanel = { destination: DestinationId; item?: string };

/** An autopilot trip in progress. */
export type Travel = {
  destination: DestinationId;
  /** Open this panel on arrival (menu choices do; the map's "Travel here" doesn't). */
  open?: OpenPanel;
  /**
   * Fast travel: a short hyperspace jump instead of the flight across open
   * space. Like the arrival, it plays through: the map, sections and pause
   * wait until it lands (Escape hurries it along, see HyperspaceJump).
   */
  jump?: boolean;
};

/** A world you can fly close to and orbit (see src/data/worlds.ts). */
export type WorldId = string;

/** A planet you can land on and walk around (see src/explore/data/planets.ts). */
export type PlanetId = "game" | "steam";

/**
 * On a planet (null while flying in space):
 *  landing    → in space: the ship swings into orbit and dives into the clouds
 *  arriving   → the planet loads behind the clouds; the universe is put away
 *  descending → on the planet: out of the clouds, the ship comes down and lands, the explorer steps out
 *  exploring  → walking on the surface as the explorer
 *  leaving    → back aboard: the ship lifts off and climbs into the clouds
 *  departing  → in space: out of the clouds, the ship climbs away from the planet
 */
export type SurfaceStage = "landing" | "arriving" | "descending" | "exploring" | "leaving" | "departing";
export type Surface = { planet: PlanetId; stage: SurfaceStage };

/** Something on a planet the explorer can interact with right now (shown in the prompt). */
export type PlanetPrompt = { id: string; verb: string; label: string; description?: string };

/** Sound preferences (remembered between visits). Volumes are 0…1. */
export type SoundSettings = { on: boolean; music: number; sfx: number };
export const DEFAULT_SOUND: SoundSettings = { on: true, music: 0.5, sfx: 0.7 };

export const targetKey = (t: Pick<InteractionTarget, "destination" | "item"> | null) => (t ? `${t.destination}:${t.item ?? ""}` : "");

type WorldState = {
  /** The graphics preset in use right now. */
  quality: QualityLevel;
  /** The visitor's choice: a fixed preset, or "auto" (QualityGovernor adjusts `quality`). */
  qualityMode: QualityMode;
  /** Set when even the lowest preset can't keep up (auto mode): offers the portfolio's own pages. */
  slowDevice: boolean;
  /** The device's own reduced-motion setting. */
  systemReducedMotion: boolean;
  /** The visitor's override from the pause menu ("system" follows the device). */
  motionPreference: MotionPreference;
  /** The effective setting everything reads: calmer camera, no flights, ambient motion near a stop. */
  reducedMotion: boolean;
  /** The celestial cursor (mouse and trackpad only); off brings back the system's own pointer. */
  celestialCursor: boolean;
  phase: JourneyPhase;
  /** The destination whose interaction radius the ship is inside, if any. */
  nearDestination: DestinationId | null;
  /** What pressing E would open right now. */
  target: InteractionTarget | null;
  /** Destinations discovered so far, in the order they were found. */
  discovered: DestinationId[];
  /** The star system the ship is in (null in open space). */
  region: RegionId | null;
  /** Systems entered so far, in order: fast travel can take you back to any of them. */
  visited: RegionId[];
  /** Optional discoveries found (hidden stars, rare objects, secret landmarks). */
  found: string[];
  /** A world close enough to orbit, and the one being orbited (close exploration). */
  nearWorld: WorldId | null;
  orbit: WorldId | null;
  panel: OpenPanel | null;
  /** The autopilot trip under way, if any. */
  travel: Travel | null;
  /** A destination marked on the map to fly to by hand (shows a waypoint). */
  course: DestinationId | null;
  mapOpen: boolean;
  /** The pause menu is open: the ship holds still and the universe freezes. */
  paused: boolean;
  /** On unless the visitor turns it off (remembered). Plays only while the universe is on screen. */
  sound: SoundSettings;
  /** On a planet's surface (or landing / taking off); null while flying in space. */
  surface: Surface | null;
  /** On a planet: what pressing E would do right now. */
  planetPrompt: PlanetPrompt | null;
  /** On a planet: the activity (a mini-game, an archive) in progress, if any. */
  activity: string | null;

  /** Used by the governor in auto mode. */
  setQuality: (quality: QualityLevel) => void;
  /** The visitor's choice from the pause menu (remembered). */
  setQualityMode: (mode: QualityMode) => void;
  setSlowDevice: (slow: boolean) => void;
  setSound: (patch: Partial<SoundSettings>) => void;
  setSystemReducedMotion: (reduced: boolean) => void;
  /** `remember: false` when restoring a saved choice. */
  setMotionPreference: (preference: MotionPreference, remember?: boolean) => void;
  /** `remember: false` when restoring a saved choice. */
  setCelestialCursor: (on: boolean, remember?: boolean) => void;
  /** Pausing works only while flying freely (no panel, map or autopilot). */
  setPaused: (paused: boolean) => void;
  setPhase: (phase: JourneyPhase) => void;
  /**
   * Coming into the universe (again): back to the start of the arrival, with
   * nothing open. What's been discovered and visited is kept.
   */
  startVisit: () => void;
  setNearDestination: (id: DestinationId | null) => void;
  setTarget: (target: InteractionTarget | null) => void;
  discover: (id: DestinationId) => void;
  setRegion: (id: RegionId | null) => void;
  /** Marks a system as visited (fast travel can then return to it). */
  visit: (id: RegionId) => void;
  /** Marks an optional discovery found (no-op if it already was). */
  find: (id: string) => void;
  setNearWorld: (id: WorldId | null) => void;
  /** Start or end the close orbit of a world. */
  setOrbit: (id: WorldId | null) => void;
  openPanel: (panel: OpenPanel) => void;
  closePanel: () => void;
  /**
   * Go to a destination — the action behind the map's travel buttons.
   * Only while exploring (not during loading or the arrival). Closes
   * whatever is open, and either flies there on autopilot or, if the ship is
   * already there, opens the panel straight away.
   */
  goTo: (destination: DestinationId, open?: OpenPanel, options?: { jump?: boolean }) => void;
  /** Called by the autopilot when the ship has arrived. */
  arrive: () => void;
  /** Hand the controls back mid-trip (any flight key). Not during a jump. */
  cancelTravel: () => void;
  setCourse: (id: DestinationId | null) => void;
  setMapOpen: (open: boolean) => void;
  /** Land on a planet (from free flight, close to it). Exploration progress is kept. */
  enterPlanet: (planet: PlanetId) => void;
  /** Move the landing / leaving sequence on (see PlanetTransition). */
  setSurfaceStage: (stage: SurfaceStage) => void;
  /** Board the ship and take off (from the surface, not mid-activity). */
  leavePlanet: () => void;
  /** Back in space: the sequence is over. */
  returnToSpace: () => void;
  setPlanetPrompt: (prompt: PlanetPrompt | null) => void;
  setActivity: (activity: string | null) => void;
};

const effectiveMotion = (preference: MotionPreference, system: boolean) => (preference === "system" ? system : preference === "reduce");

// Graphics are only read by the 3D world and the pause menu, which never
// render on the server — so reading the URL and saved settings here is safe.
const graphics = initialGraphics();

export const useWorld = create<WorldState>()((set, get) => ({
  quality: graphics.quality,
  qualityMode: graphics.mode,
  slowDevice: false,
  // Motion settings are restored after hydration (useReducedMotionSync).
  systemReducedMotion: false,
  motionPreference: "system",
  reducedMotion: false,
  // Restored after hydration too (see CelestialCursor).
  celestialCursor: true,
  // Everything the server renders must start identical on the client, or
  // hydration fails — so no URL-dependent initial values here (the `?focus=`
  // shortcut is applied after hydration, in Experience.tsx).
  phase: "loading",
  nearDestination: null,
  target: null,
  discovered: [],
  region: null,
  visited: [],
  found: [],
  nearWorld: null,
  orbit: null,
  panel: null,
  travel: null,
  course: null,
  mapOpen: false,
  paused: false,
  sound: DEFAULT_SOUND,
  surface: null,
  planetPrompt: null,
  activity: null,

  setQuality: (quality) => {
    if (quality !== get().quality) set({ quality });
  },
  setQualityMode: (qualityMode) => {
    // Auto starts over from the device's best guess; a fixed preset applies at once.
    set({ qualityMode, quality: qualityMode === "auto" ? deviceQuality() : qualityMode, slowDevice: false });
    saveSettings({ graphics: qualityMode });
  },
  setSlowDevice: (slowDevice) => set({ slowDevice }),
  setSound: (patch) => set({ sound: { ...get().sound, ...patch } }),
  setSystemReducedMotion: (systemReducedMotion) =>
    set({ systemReducedMotion, reducedMotion: effectiveMotion(get().motionPreference, systemReducedMotion) }),
  setMotionPreference: (motionPreference, remember = true) => {
    set({ motionPreference, reducedMotion: effectiveMotion(motionPreference, get().systemReducedMotion) });
    if (remember) saveSettings({ motion: motionPreference });
  },
  setCelestialCursor: (celestialCursor, remember = true) => {
    set({ celestialCursor });
    if (remember) saveSettings({ cursor: celestialCursor });
  },
  setPaused: (paused) => {
    const s = get();
    if (paused && (s.phase !== "exploring" || s.panel || s.mapOpen || s.travel || s.orbit)) return;
    // On a planet: only while walking freely (not while landing, leaving or mid-activity).
    if (paused && s.surface && (s.surface.stage !== "exploring" || s.activity)) return;
    if (paused !== s.paused) set({ paused });
  },
  setPhase: (phase) => set({ phase }),
  startVisit: () =>
    set({ phase: "loading", panel: null, travel: null, mapOpen: false, paused: false, orbit: null, course: null, target: null, surface: null, planetPrompt: null, activity: null }),
  setNearDestination: (nearDestination) => set({ nearDestination }),
  setTarget: (target) => {
    if (targetKey(target) !== targetKey(get().target)) set({ target });
  },
  discover: (id) => {
    if (!get().discovered.includes(id)) set({ discovered: [...get().discovered, id] });
  },
  setRegion: (region) => {
    if (region !== get().region) set({ region });
  },
  visit: (id) => {
    if (!get().visited.includes(id)) set({ visited: [...get().visited, id] });
  },
  find: (id) => {
    if (!get().found.includes(id)) set({ found: [...get().found, id] });
  },
  setNearWorld: (nearWorld) => {
    if (nearWorld !== get().nearWorld) set({ nearWorld });
  },
  setOrbit: (orbit) => {
    const s = get();
    if (orbit && (s.phase !== "exploring" || s.travel || s.panel)) return;
    if (orbit !== s.orbit) set({ orbit, paused: false, mapOpen: false });
  },
  openPanel: (panel) => {
    if (get().travel?.jump) return;
    set({ panel, paused: false, orbit: null });
  },
  closePanel: () => set({ panel: null }),

  goTo: (destination, open, options) => {
    const s = get();
    if (s.phase !== "exploring" || s.travel?.jump) return; // not during loading, the hyperspace arrival or a jump
    const here = get().nearDestination === destination;
    set({ mapOpen: false, course: null, paused: false, orbit: null });
    if (here) {
      set({ travel: null, panel: open ?? (s.panel?.destination === destination ? s.panel : null) });
    } else {
      set({ panel: null, travel: { destination, open, jump: options?.jump || undefined } });
    }
  },
  arrive: () => {
    const t = get().travel;
    if (!t) return;
    set({ travel: null, panel: t.open ?? null });
  },
  cancelTravel: () => {
    if (!get().travel?.jump) set({ travel: null });
  },
  setCourse: (course) => set({ course }),
  setMapOpen: (mapOpen) => {
    if (mapOpen && (get().travel?.jump || get().surface)) return;
    set(mapOpen ? { mapOpen, paused: false } : { mapOpen });
  },
  enterPlanet: (planet) => {
    const s = get();
    if (s.phase !== "exploring" || s.surface || s.travel || s.panel || s.mapOpen || s.paused) return;
    set({ surface: { planet, stage: "landing" }, orbit: null, course: null, target: null, planetPrompt: null, activity: null });
  },
  setSurfaceStage: (stage) => {
    const s = get().surface;
    if (s && s.stage !== stage) set({ surface: { ...s, stage }, ...(stage === "exploring" ? {} : { planetPrompt: null }) });
  },
  leavePlanet: () => {
    const s = get();
    if (s.surface?.stage !== "exploring" || s.activity) return;
    set({ surface: { ...s.surface, stage: "leaving" }, planetPrompt: null, paused: false });
  },
  returnToSpace: () => set({ surface: null, planetPrompt: null, activity: null }),
  setPlanetPrompt: (planetPrompt) => {
    const cur = get().planetPrompt;
    if (cur?.id !== planetPrompt?.id || cur?.label !== planetPrompt?.label) set({ planetPrompt });
  },
  setActivity: (activity) => {
    if (activity !== get().activity) set({ activity, planetPrompt: null, paused: false });
  },
}));

/** Ship controls are live only while freely exploring: no panel, map, autopilot, pause menu or close orbit. */
export const selectPiloting = (s: WorldState) =>
  s.phase === "exploring" && s.panel === null && s.travel === null && !s.mapOpen && !s.paused && s.orbit === null && s.surface === null;

/** The explorer can walk: on a planet's surface, nothing open, no activity, not paused. */
export const selectWalking = (s: WorldState) => s.surface?.stage === "exploring" && !s.activity && !s.paused && !s.mapOpen && s.panel === null;
