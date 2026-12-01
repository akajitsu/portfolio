"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { destinationById } from "@/explore/data/destinations";
import { useTouchUI } from "@/explore/hooks/useTouchUI";
import { gallery, sceneHover } from "@/explore/lib/cursor";
import { findInteractable, interactionVerb } from "@/explore/lib/interactables";
import { readSettings } from "@/explore/lib/settings";
import { useWorld } from "@/explore/store/world";

/** A mouse or trackpad (not a finger or a stylus that can't hover). */
const FINE_POINTER = "(hover: hover) and (pointer: fine)";
/** Windows High Contrast and the like: the system's own cursor stays. */
const FORCED_COLORS = "(forced-colors: active)";
/** Over these the cursor answers as for a button. */
const INTERACTIVE = 'a[href], button, [role="button"], [role="link"], [role="switch"], [role="radio"], [role="tab"], label, select, summary, input[type="radio"], input[type="checkbox"], input[type="range"]';
/** Over these the system's text cursor shows instead (see explore.css). */
const TEXT_FIELD = 'input:not([type]), input[type="text"], input[type="email"], input[type="search"], input[type="url"], input[type="tel"], input[type="password"], input[type="number"], textarea, [contenteditable="true"]';
/** How quickly the orbit and the trail catch up with the star (per second). */
const ORBIT_FOLLOW = 30;
const TRAIL_FOLLOW = 16;
const TRAIL = 3;

const media = (query: string) => ({
  subscribe: (onChange: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  },
  get: () => window.matchMedia(query).matches,
});
const fine = media(FINE_POINTER);
const forced = media(FORCED_COLORS);

/**
 * The celestial cursor of the 3D universe: a small golden star where the
 * pointer is, a thin orbit with a tiny moon following just behind, and a
 * faint trail while it moves.
 *
 *   over a button or link   the orbit draws in around the star
 *   over a destination      the orbit opens out and brightens; its name appears
 *   …close enough to open   four small marks frame it: "Explore · Welcome Star"
 *   click                   a brief golden pulse
 *
 * Only with a mouse or trackpad (touch keeps its own behaviour), not in
 * forced-colours mode, and not if the visitor turns it off in the pause menu
 * (remembered). With reduced motion it follows exactly, with no trail, orbit
 * spin or pulse. One fixed layer that never takes the pointer: clicks always
 * reach what's beneath. Positions are written directly each frame; React
 * never re-renders for it.
 */
export default function CelestialCursor() {
  const enabled = useWorld((s) => s.celestialCursor);
  const touch = useTouchUI();
  const finePointer = useSyncExternalStore(fine.subscribe, fine.get, () => false);
  const forcedColors = useSyncExternalStore(forced.subscribe, forced.get, () => false);
  const active = enabled && finePointer && !touch && !forcedColors;

  // A choice made in an earlier visit.
  useEffect(() => {
    if (readSettings().cursor === false) useWorld.getState().setCelestialCursor(false, false);
  }, []);

  // The system cursor is hidden (explore.css) only while this one is shown.
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.dataset.cursor = "celestial";
    return () => {
      delete root.dataset.cursor;
    };
  }, [active]);

  return active ? <CursorLayer /> : null;
}

function CursorLayer() {
  const layer = useRef<HTMLDivElement>(null);
  const star = useRef<HTMLDivElement>(null);
  const orbit = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const labelText = useRef<HTMLSpanElement>(null);
  const pulse = useRef<HTMLDivElement>(null);
  const trail = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const p = { x: -100, y: -100 }; // the pointer (the star sits exactly here)
    const o = { x: -100, y: -100 }; // the orbit, just behind
    const dots = Array.from({ length: TRAIL }, () => ({ x: -100, y: -100 }));
    const written = { star: "", orbit: "", label: "", state: "", text: "", flip: false, dots: [] as string[] };
    let over: "canvas" | "button" | "text" | "other" = "other";
    let raf = 0;
    let last = performance.now();

    const set = (key: string, value: string) => {
      if (el.dataset[key] !== value) el.dataset[key] = value;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (el.dataset.shown !== "true") {
        // Appearing (first move, or back into the window): everything starts here.
        o.x = p.x;
        o.y = p.y;
        for (const d of dots) Object.assign(d, p);
        set("shown", "true");
        // The first time: paint the hover look once, unseen, so the browser
        // prepares its glows now rather than stalling on the first real hover.
        if (!el.dataset.warmed) {
          set("warmed", "warming");
          window.setTimeout(() => set("warmed", "true"), 1200);
        }
      }
      const t = e.target instanceof Element ? e.target : null;
      over = !t ? "other" : t.closest(TEXT_FIELD) ? "text" : t.closest(INTERACTIVE) ? "button" : t.tagName === "CANVAS" ? "canvas" : "other";
    };
    const onOut = (e: MouseEvent) => {
      if (!e.relatedTarget) set("shown", "false"); // left the window
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      set("pressed", "true");
      const ring = pulse.current;
      if (!ring) return;
      ring.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      const still = useWorld.getState().reducedMotion;
      ring.firstElementChild?.animate(
        still
          ? [{ opacity: 0.6 }, { opacity: 0 }]
          : [
              { transform: "scale(0.35)", opacity: 0.85 },
              { transform: "scale(1.9)", opacity: 0 },
            ],
        { duration: still ? 220 : 480, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
      );
    };
    const onUp = () => set("pressed", "false");

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const world = useWorld.getState();
      const still = world.reducedMotion;
      set("still", still ? "true" : "false");

      // ── What the cursor is over ──
      let state = "default";
      let text = "";
      if (over === "button") state = "button";
      else if (over === "text") state = "text";
      else if (over === "canvas" && sceneHover.current) {
        const hover = sceneHover.current;
        const free = world.phase === "exploring" && world.panel === null;
        if (hover.kind === "game") {
          // A game's card: named from afar; near the Creative World, a click opens it.
          const ready = free && gallery.near;
          state = ready ? "ready" : "destination";
          text = ready ? `View · ${hover.name}` : `${hover.name} · ${hover.genre}`;
        } else {
          const { destination, item } = hover;
          const name = (item !== undefined ? findInteractable(destination, item)?.label : undefined) ?? destinationById[destination].label;
          // Close enough that a click opens it (the same rule as pressing E).
          const ready = free && world.nearDestination === destination;
          state = ready ? "ready" : "destination";
          text = ready ? `${interactionVerb(destination, item)} · ${name}` : name;
        }
      }
      if (written.state !== state) {
        written.state = state;
        el.dataset.state = state;
      }
      if (written.text !== text && labelText.current) {
        written.text = text;
        labelText.current.textContent = text;
      }

      // ── Where everything is ──
      const k = still ? 1 : 1 - Math.exp(-ORBIT_FOLLOW * dt);
      o.x += (p.x - o.x) * k;
      o.y += (p.y - o.y) * k;
      const starT = `translate3d(${p.x}px, ${p.y}px, 0)`;
      if (written.star !== starT && star.current) {
        written.star = starT;
        star.current.style.transform = starT;
      }
      const orbitT = `translate3d(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px, 0)`;
      if (written.orbit !== orbitT && orbit.current) {
        written.orbit = orbitT;
        orbit.current.style.transform = orbitT;
      }
      // The label sits beside the orbit, on the left near the right-hand edge.
      if (label.current && text) {
        const flip = o.x > window.innerWidth - label.current.offsetWidth - 48;
        if (flip !== written.flip) {
          written.flip = flip;
          label.current.dataset.flip = flip ? "true" : "false";
        }
        const labelT = `translate3d(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px, 0)`;
        if (written.label !== labelT) {
          written.label = labelT;
          label.current.style.transform = labelT;
        }
      }
      // A faint trail, only while moving (none with reduced motion).
      const kt = 1 - Math.exp(-TRAIL_FOLLOW * dt);
      dots.forEach((d, i) => {
        const lead = i === 0 ? p : dots[i - 1];
        d.x += (lead.x - d.x) * kt;
        d.y += (lead.y - d.y) * kt;
        const node = trail.current[i];
        if (!node) return;
        const gap = Math.hypot(d.x - p.x, d.y - p.y);
        const opacity = still ? 0 : Math.min(1, gap / 24) * (0.55 - i * 0.15);
        const t = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0)|${opacity.toFixed(2)}`;
        if (written.dots[i] === t) return;
        written.dots[i] = t;
        node.style.transform = t.split("|")[0];
        node.style.opacity = opacity.toFixed(2);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("mouseout", onOut);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("mouseout", onOut);
    };
  }, []);

  return (
    <div ref={layer} className="astra-cursor" aria-hidden="true" data-shown="false" data-state="default">
      {Array.from({ length: TRAIL }, (_, i) => (
        <span
          key={i}
          ref={(n) => {
            trail.current[i] = n;
          }}
          className="astra-cursor__trail"
        />
      ))}
      <div ref={orbit} className="astra-cursor__at">
        <div className="astra-cursor__orbit">
          <div className="astra-cursor__spin">
            <span className="astra-cursor__moon" />
          </div>
          <svg className="astra-cursor__marks" viewBox="-20 -20 40 40">
            {[45, 135, 225, 315].map((a) => (
              <line key={a} x1="0" y1="-13.5" x2="0" y2="-17.5" transform={`rotate(${a})`} />
            ))}
          </svg>
        </div>
      </div>
      <div ref={star} className="astra-cursor__at">
        <RayStarGlyph rays={4} className="astra-cursor__star" />
      </div>
      <div ref={label} className="astra-cursor__at" data-flip="false">
        <span ref={labelText} className="astra-cursor__label" />
      </div>
      <div ref={pulse} className="astra-cursor__at">
        <span className="astra-cursor__pulse" />
      </div>
      {/* The hover look, painted once at the start and never seen (see onMove). */}
      <div className="astra-cursor__warm" data-state="ready">
        <RayStarGlyph rays={4} className="astra-cursor__star" />
        <div className="astra-cursor__orbit" />
        <span className="astra-cursor__label">Explore · Welcome Star</span>
      </div>
    </div>
  );
}
