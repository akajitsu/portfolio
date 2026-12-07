import { useEffect } from "react";
import { cutsceneControls } from "@/explore/lib/cine";
import { arrivalControls, jumpControls } from "@/explore/lib/director";
import { worldById } from "@/explore/data/worlds";
import { interact } from "@/explore/planets/core/runtime";
import { useWorld } from "@/explore/store/world";

const FLIGHT_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** Not text: a radio, checkbox or slider still lets Escape and M through. */
const NOT_TEXT = new Set(["radio", "checkbox", "range", "button", "submit", "reset", "color"]);
const isTyping = (t: HTMLElement) =>
  t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t instanceof HTMLInputElement && !NOT_TEXT.has(t.type));

/**
 * The non-flight keys:
 *  E / Enter  interact with what the ship is next to (or orbit a world)
 *  M          open / close the universe map
 *  Escape     close the map, else the panel, else stop the autopilot,
 *             else leave a world's orbit, else pause (or resume) — the
 *             pause menu holds the settings
 *  W A S D / arrows during autopilot: take the controls back
 * Typing in a field is never intercepted, and Enter keeps its normal job on a
 * focused button or link.
 */
export function useInteractionKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useWorld.getState();
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && isTyping(t)) return;

      // During the hyperspace arrival: Escape, Enter or Space hurries it along.
      if (s.phase === "intro") {
        if (e.key === "Escape" || e.key === "Enter" || e.code === "Space") {
          e.preventDefault();
          arrivalControls.skip();
        }
        return;
      }

      // A fast-travel jump plays through the same way (nothing else: no
      // flying, map or pause until it lands). Enter and Space keep their job
      // on a focused button — the one that started the jump, for a start.
      if (s.travel?.jump) {
        const onControl = !!t && /^(BUTTON|A|SUMMARY|INPUT)$/.test(t.tagName);
        if (e.key === "Escape" || ((e.key === "Enter" || e.code === "Space") && !onControl)) {
          e.preventDefault();
          jumpControls.skip();
        }
        return;
      }

      // On a planet: E (or Enter) uses what the explorer is next to; Escape
      // pauses and resumes (an activity handles its own Escape first).
      if (s.surface) {
        // The landing or take-off playing: Escape, Enter or Space skips it.
        if (s.surface.stage !== "exploring") {
          const onControl = !!t && /^(BUTTON|A|SUMMARY|INPUT)$/.test(t.tagName);
          if (!e.repeat && (e.key === "Escape" || ((e.key === "Enter" || e.code === "Space") && !onControl))) {
            e.preventDefault();
            cutsceneControls.request();
          }
          return;
        }
        if (e.key === "Escape") {
          if (s.activity) return;
          if (s.panel) s.closePanel();
          else s.setPaused(!s.paused);
          e.preventDefault();
          return;
        }
        if (e.repeat || s.paused || s.activity || s.panel) return;
        const onControl = !!t && /^(BUTTON|A|SUMMARY|INPUT)$/.test(t.tagName);
        if (e.code === "KeyE" || (e.key === "Enter" && !onControl)) {
          e.preventDefault();
          interact();
        }
        return;
      }

      if (e.key === "Escape") {
        if (s.mapOpen) s.setMapOpen(false);
        else if (s.panel) s.closePanel();
        else if (s.travel) s.cancelTravel();
        else if (s.orbit) s.setOrbit(null);
        else if (s.paused) s.setPaused(false);
        else if (s.phase === "exploring") s.setPaused(true);
        else return;
        e.preventDefault();
        return;
      }
      if (e.repeat) return;

      if (e.code === "KeyM" && s.phase === "exploring") {
        e.preventDefault();
        if (!s.mapOpen && s.panel) s.closePanel();
        s.setMapOpen(!s.mapOpen);
        return;
      }

      // (Not on a slider or radio: there the arrow keys have a job.)
      if (s.travel && !s.mapOpen && !s.panel && FLIGHT_KEYS.has(e.code) && !(t instanceof HTMLInputElement)) {
        s.cancelTravel();
        return; // the flight controls take it from here
      }

      if (s.phase !== "exploring" || s.panel || s.mapOpen || s.travel || s.paused || s.orbit) return;
      const onControl = !!t && /^(BUTTON|A|SUMMARY|INPUT)$/.test(t.tagName);
      if (e.code === "KeyE" || (e.key === "Enter" && !onControl)) {
        // A destination or item comes first; otherwise a world close enough to orbit.
        if (s.target) {
          e.preventDefault();
          s.openPanel({ destination: s.target.destination, item: s.target.item });
        } else if (s.nearWorld) {
          e.preventDefault();
          // A world you can land on lands; the others are orbited.
          const enter = worldById[s.nearWorld]?.enter;
          if (enter) s.enterPlanet(enter);
          else s.setOrbit(s.nearWorld);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
