import { useEffect, useSyncExternalStore } from "react";

const COARSE = "(pointer: coarse)";

// A touch anywhere switches the touch layout on for the rest of the visit
// (a touchscreen laptop used with a finger). One listener for the whole app.
let touched = false;
const listeners = new Set<() => void>();
let installed = false;

function install() {
  if (installed) return;
  installed = true;
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "touch" || touched) return;
      touched = true;
      listeners.forEach((l) => l());
    },
    { capture: true, passive: true },
  );
}

function subscribe(onChange: () => void) {
  install();
  listeners.add(onChange);
  const mq = window.matchMedia(COARSE);
  mq.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    mq.removeEventListener("change", onChange);
  };
}

const getSnapshot = () => touched || window.matchMedia(COARSE).matches;
const getServerSnapshot = () => false;

/** True on phones and tablets, and on any device once it has been touched. */
export function useTouchUI() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Mirrors useTouchUI onto <html data-touch>, for the `touch-ui:` CSS variant. Call once. */
export function useTouchUISync() {
  const touch = useTouchUI();
  useEffect(() => {
    document.documentElement.toggleAttribute("data-touch", touch);
    return () => document.documentElement.removeAttribute("data-touch");
  }, [touch]);
  return touch;
}
