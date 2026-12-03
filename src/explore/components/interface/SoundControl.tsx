"use client";

import { Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Switch from "@/explore/components/interface/Switch";
import { audio } from "@/explore/lib/audio";
import { EASE } from "@/explore/lib/motion";
import { cn } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";

/**
 * Turn sound on or off. Turning it on is a click, so the browser lets audio
 * start (SoundDirector starts it). `waiting`: sound is on, but the browser
 * is still holding it back until a click or key press.
 */
export function useSoundToggle() {
  const on = useWorld((s) => s.sound.on);
  const setSound = useWorld((s) => s.setSound);
  const waiting = useSyncExternalStore(
    (l) => audio.subscribe(l),
    () => audio.waitingForGesture,
    () => false,
  );
  return { on, waiting, toggle: () => setSound({ on: !on }) };
}

/**
 * Sound on/off plus separate music and effects volumes. Used by the speaker
 * button's panel and by the pause menu.
 */
export function SoundSettings() {
  const id = useId();
  const { on, toggle } = useSoundToggle();
  const music = useWorld((s) => s.sound.music);
  const sfx = useWorld((s) => s.sound.sfx);
  const setSound = useWorld((s) => s.setSound);
  return (
    <>
      <div data-sound-control className="flex items-center justify-between">
        <span id={`${id}-label`} className="text-sm text-cream">
          Sound
        </span>
        <Switch checked={on} onChange={toggle} labelledBy={`${id}-label`} />
      </div>
      <label className={cn("mt-4 block text-xs uppercase tracking-[0.2em]", on ? "text-cream/60" : "text-cream/30")}>
        Music
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={music}
          disabled={!on}
          onChange={(e) => setSound({ music: Number(e.target.value) })}
          className="astra-range mt-2 block w-full"
        />
      </label>
      <label className={cn("mt-3 block text-xs uppercase tracking-[0.2em]", on ? "text-cream/60" : "text-cream/30")}>
        Effects
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={sfx}
          disabled={!on}
          onChange={(e) => setSound({ sfx: Number(e.target.value) })}
          className="astra-range mt-2 block w-full"
        />
      </label>
      <p className="mt-4 text-[0.7rem] leading-relaxed text-cream/45">Composed live in your browser. Turned off, it stays off on your next visit.</p>
    </>
  );
}

/**
 * The sound button in the exploration status bar: a speaker that opens a
 * small panel with the sound settings.
 */
export default function SoundControl() {
  const id = useId();
  const on = useWorld((s) => s.sound.on);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Close on an outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    // Escape closes the panel, whether focus is in it or still on the speaker
    // button that opened it (it would otherwise go on to open the pause menu).
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((o) => !o)}
        className="astra-glass grid h-10 w-10 place-items-center rounded-full text-cream/80 transition-colors hover:text-cream"
      >
        {on ? <Volume2 aria-hidden="true" className="h-4 w-4 text-gold" /> : <VolumeX aria-hidden="true" className="h-4 w-4" />}
        <span className="sr-only">Sound settings (sound is {on ? "on" : "off"})</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={`${id}-panel`}
            role="group"
            aria-label="Sound"
            className="astra-glass absolute bottom-12 right-0 w-64 rounded-2xl p-4"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.3, ease: EASE } }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.15 } }}
          >
            <SoundSettings />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
