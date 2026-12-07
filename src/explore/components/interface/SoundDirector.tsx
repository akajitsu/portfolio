"use client";

import { useEffect } from "react";
import { destinationById } from "@/explore/data/destinations";
import { audio, type Sfx } from "@/explore/lib/audio";
import { ship, shipOverride } from "@/explore/lib/ship";
import { SHIP } from "@/explore/lib/shipPhysics";
import { DEFAULT_SOUND, targetKey, useWorld, type SoundSettings } from "@/explore/store/world";
import { SOUND_STORAGE_KEY as STORAGE_KEY } from "@/lib/sharedAudio";

const clamp01 = (v: unknown, fallback: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : fallback);

function readSaved(): SoundSettings | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SoundSettings>;
    return { on: v.on !== false, music: clamp01(v.music, DEFAULT_SOUND.music), sfx: clamp01(v.sfx, DEFAULT_SOUND.sfx) };
  } catch {
    return null;
  }
}

/** Input that lets a page start sound (a key press other than Escape, a click, a tap). */
const GESTURES = ["pointerdown", "pointerup", "keydown", "touchend", "click"] as const;

/**
 * Connects the sound engine (lib/audio.ts) to what's happening. Renders nothing.
 *  • Sound plays from the moment the universe opens (unless the visitor has
 *    turned it off: that's remembered), and stops when the universe is left.
 *  • Where the browser holds sound back (a page opened directly, not from
 *    the portfolio), it starts at the first click, tap or key press.
 *  • Plays a chime for each event (prompt, panel, discovery, map, autopilot)
 *    and keeps the engine hum in step with the ship.
 */
export default function SoundDirector() {
  // On screen: restore saved settings (after hydration, so the page matches
  // the server) and start. Told to the engine directly: this runs before the
  // subscription below exists. Leaving the universe silences it.
  useEffect(() => {
    const saved = readSaved();
    if (saved) useWorld.getState().setSound(saved);
    const { sound } = useWorld.getState();
    audio.setVolumes(sound.music, sound.sfx);
    audio.setEnabled(sound.on);
    audio.setHidden(document.hidden);
    audio.setPresent(true);
    audio.start();
    return () => audio.setPresent(false);
  }, []);

  // Apply and remember settings; turn events into sound.
  useEffect(() => {
    let lastPrompt = 0;
    const play = (s: Sfx) => audio.play(s);
    return useWorld.subscribe((s, p) => {
      if (s.sound !== p.sound) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s.sound));
        } catch {
          // Storage blocked (private mode): settings just won't be remembered.
        }
        audio.setVolumes(s.sound.music, s.sound.sfx);
        if (s.sound.on !== p.sound.on) {
          audio.setEnabled(s.sound.on);
          // Turned on with a click: start now (still inside the click, as Safari requires).
          if (s.sound.on) audio.start();
        }
      }
      if (s.phase === "intro" && p.phase === "loading") play("travel");
      // Landing on a planet and taking off again.
      if (s.surface?.stage !== p.surface?.stage) {
        if (s.surface?.stage === "landing" || s.surface?.stage === "leaving") play("travel");
        // Out of the clouds, over the planet.
        else if (s.surface?.stage === "descending" && p.surface?.stage === "arriving") play("arrive");
      }
      if (s.phase === "exploring" && p.phase === "intro") play("arrive");
      if (s.discovered.length > p.discovered.length) play("discover");
      // Optional finds, a new star system, a world's orbit.
      if (s.found.length > p.found.length) play(s.found[s.found.length - 1].startsWith("site-") ? "prompt" : "discover");
      if (s.visited.length > p.visited.length && p.visited.length > 0) play("arrive"); // first time in a system (not the first one)
      if (s.orbit !== p.orbit) play(s.orbit ? "open" : "close");
      if (s.panel && !p.panel) play("open");
      else if (!s.panel && p.panel) play("close");
      if (s.mapOpen !== p.mapOpen) play(s.mapOpen ? "map" : "close");
      if (s.paused !== p.paused && !s.mapOpen && !s.panel) play(s.paused ? "open" : "close");
      if (s.travel && s.travel !== p.travel) play("travel");
      if (!s.travel && p.travel) {
        // Arrived (rather than stopped mid-trip)?
        const d = destinationById[p.travel.destination];
        if (Math.hypot(ship.x - d.position[0], ship.z - d.position[2]) <= d.arrivalDistance + 0.5) play("arrive");
      }
      if (s.target && targetKey(s.target) !== targetKey(p.target) && !s.panel) {
        const now = performance.now();
        if (now - lastPrompt > 1200) play("prompt");
        lastPrompt = now;
      }
    });
  }, []);

  // Held back by the browser: start at the first click, tap or key press.
  useEffect(() => {
    const wake = (e: Event) => {
      if (!audio.waitingForGesture) return;
      // The sound controls decide for themselves (a click there may mean "off").
      if ((e.target as Element | null)?.closest?.("[data-sound-control]")) return;
      // Only input the browser counts as permission (a tap counts when it
      // ends, not when it begins; Escape never does).
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
      if (ua && !ua.isActive) return;
      audio.start(true);
    };
    for (const type of GESTURES) window.addEventListener(type, wake, true);
    return () => {
      for (const type of GESTURES) window.removeEventListener(type, wake, true);
    };
  }, []);

  // A soft tick for every button press.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("button")) audio.play("click");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Quiet while the tab is hidden.
  useEffect(() => {
    const onVis = () => audio.setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // The engine hum follows the ship (only does work while sound is on).
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (audio.isEnabled) {
        const s = useWorld.getState();
        // Paused: the universe is frozen, so the engine goes quiet (the music plays on).
        const flying = s.phase === "exploring" && !s.panel && !s.mapOpen && !s.paused;
        const speed = Math.min(Math.abs(ship.speed) / SHIP.maxSpeed, 2.2);
        const thrust = shipOverride.active ? shipOverride.thrust : Math.min(speed, 1);
        audio.updateEngine(thrust, speed, ship.boosting ? 1 : 0, flying || (shipOverride.active && s.phase !== "loading"));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return null;
}
