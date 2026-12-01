import { useEffect, useRef } from "react";
import { keyInput, mixInput } from "@/explore/lib/ship";

// Physical key positions (KeyboardEvent.code), so WASD works on any layout.
const FORWARD = new Set(["KeyW", "ArrowUp"]);
const BACK = new Set(["KeyS", "ArrowDown"]);
const LEFT = new Set(["KeyA", "ArrowLeft"]);
const RIGHT = new Set(["KeyD", "ArrowRight"]);
const BOOST = new Set(["Space"]);
const ALL = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...BOOST]);

/**
 * Typing in a field never flies the ship. On a focused button or link, Space
 * keeps its job (pressing it) — but WASD/arrows still fly, so clicking a
 * menu button doesn't leave the controls "dead" until you click elsewhere.
 */
function shouldIgnore(e: KeyboardEvent) {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return true;
  return BOOST.has(e.code) && /^(BUTTON|A|SUMMARY)$/.test(t.tagName);
}

/**
 * Keyboard flight controls: W/S or ↑/↓ throttle, A/D or ←/→ turn, Space boost.
 * Writes the keyboard's share of `pilotInput` (no React state).
 *
 * Keys are tracked all the time but only steer while `enabled`. So a key
 * that's already held when control returns (taking over from the autopilot,
 * closing a panel) takes effect at once instead of waiting for key-repeat.
 * While disabled, arrows and Space keep their normal jobs (e.g. scrolling a
 * panel). Keys are released when the window loses focus, so the ship never
 * keeps flying on a stuck key.
 */
export function useShipControls(enabled = true) {
  const enabledRef = useRef(enabled);
  const syncRef = useRef<() => void>(() => {});

  useEffect(() => {
    const pressed = new Set<string>();
    const any = (keys: Set<string>) => [...keys].some((k) => pressed.has(k));
    const sync = () => {
      const on = enabledRef.current;
      keyInput.throttle = on ? (any(FORWARD) ? 1 : 0) - (any(BACK) ? 1 : 0) : 0;
      keyInput.turn = on ? (any(LEFT) ? 1 : 0) - (any(RIGHT) ? 1 : 0) : 0;
      keyInput.boost = on && any(BOOST);
      mixInput();
    };
    syncRef.current = sync;
    const release = () => {
      pressed.clear();
      sync();
    };

    const onDown = (e: KeyboardEvent) => {
      if (!ALL.has(e.code) || e.ctrlKey || e.metaKey || e.altKey || shouldIgnore(e)) return;
      if (enabledRef.current) e.preventDefault(); // no page scrolling on Space / arrows while flying
      pressed.add(e.code);
      sync();
    };
    const onUp = (e: KeyboardEvent) => {
      if (!pressed.delete(e.code)) return;
      sync();
    };
    const onVisibility = () => {
      if (document.hidden) release();
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVisibility);
      release();
    };
  }, []);

  // Switching on or off re-applies whatever is held right now.
  useEffect(() => {
    enabledRef.current = enabled;
    syncRef.current();
  }, [enabled]);
}
