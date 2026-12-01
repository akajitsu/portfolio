"use client";

import { Map as MapIcon, Play, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useId, useRef, type ReactNode } from "react";
import { SoundSettings } from "@/explore/components/interface/SoundControl";
import Switch from "@/explore/components/interface/Switch";
import { useDialogFocus } from "@/explore/hooks/useDialogFocus";
import { useTouchUI } from "@/explore/hooks/useTouchUI";
import { EASE } from "@/explore/lib/motion";
import { cn } from "@/explore/lib/utils";
import { useWorld } from "@/explore/store/world";
import type { QualityLevel, QualityMode } from "@/explore/types/world";

const GRAPHICS: { mode: QualityMode; label: string; detail: string }[] = [
  { mode: "auto", label: "Auto", detail: "Adjusts by itself to keep the journey smooth on this device." },
  { mode: "low", label: "Low", detail: "Fewer stars and no glow. The smoothest on older phones and laptops." },
  { mode: "medium", label: "Medium", detail: "Balanced detail and glow." },
  { mode: "high", label: "High", detail: "Every star, full glow and smoothed edges." },
];
const LEVEL_NAME: Record<QualityLevel, string> = { low: "Low", medium: "Medium", high: "High" };

/**
 * The pause menu (Escape while flying, or the pause button): resume, the map,
 * back to the portfolio, and every setting — graphics, motion, sound — plus a
 * reminder of the controls. While it's open the ship holds still and the
 * universe freezes behind it (the 3D view stops drawing new frames).
 */
export default function PauseMenu() {
  const paused = useWorld((s) => s.paused);
  return <AnimatePresence>{paused && <PauseDialog key="pause" />}</AnimatePresence>;
}

function PauseDialog() {
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const trapTab = useDialogFocus(dialog, resume);
  const setPaused = useWorld((s) => s.setPaused);
  const setMapOpen = useWorld((s) => s.setMapOpen);
  const close = () => setPaused(false);

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.35, ease: EASE } }}
      exit={{ opacity: 0, transition: { duration: 0.25, ease: EASE } }}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-void/55 backdrop-blur-[3px]" onClick={close} />
      <motion.div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onKeyDown={trapTab}
        className="astra-glass astra-scroll relative max-h-[calc(100dvh-1.5rem)] w-[min(34rem,100%)] overflow-y-auto rounded-3xl"
        initial={{ y: 14, scale: 0.97 }}
        animate={{ y: 0, scale: 1, transition: { duration: 0.5, ease: EASE } }}
        exit={{ y: 8, scale: 0.98, transition: { duration: 0.25, ease: EASE } }}
      >
        <header className="relative px-6 pt-6 sm:px-8 sm:pt-8">
          <p className="astra-eyebrow flex items-center gap-2.5">
            <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45 bg-warm-yellow shadow-[0_0_10px_#f6d48a]" />
            Journey paused
          </p>
          <h2 id={`${id}-title`} className="mt-3 font-display text-[1.9rem] font-extrabold leading-none tracking-tight text-cream sm:text-[2.2rem]">
            Settings
          </h2>
          <button
            type="button"
            onClick={close}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-cream/15 text-cream/70 transition-colors hover:border-gold/60 hover:text-cream sm:right-5 sm:top-5"
          >
            <X aria-hidden="true" className="h-[18px] w-[18px]" />
            <span className="sr-only">Close settings and resume (Escape)</span>
          </button>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <button ref={resume} type="button" onClick={close} className="astra-button px-5 text-[0.75rem] uppercase tracking-[0.22em]">
              <Play aria-hidden="true" className="h-3.5 w-3.5" />
              Resume
            </button>
            <button type="button" onClick={() => setMapOpen(true)} className="astra-button astra-button--quiet">
              <MapIcon aria-hidden="true" className="h-4 w-4 text-gold" />
              Universe map
            </button>
            <Link href="/" className="astra-button astra-button--quiet">
              Back to portfolio
            </Link>
          </div>
        </header>

        <div className="divide-y divide-gold/10 px-6 pb-6 pt-2 sm:px-8 sm:pb-8">
          <Section title="Graphics">
            <GraphicsSetting />
          </Section>
          <Section title="Motion">
            <MotionSetting />
          </Section>
          <CursorSection />
          <Section title="Sound">
            <SoundSettings />
          </Section>
          <Section title="Controls">
            <ControlsReference />
          </Section>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="py-5">
      <h3 id={id} className="astra-eyebrow mb-3.5">
        {title}
      </h3>
      {children}
    </section>
  );
}

function GraphicsSetting() {
  const id = useId();
  const mode = useWorld((s) => s.qualityMode);
  const quality = useWorld((s) => s.quality);
  const slow = useWorld((s) => s.slowDevice);
  const setQualityMode = useWorld((s) => s.setQualityMode);
  const current = GRAPHICS.find((g) => g.mode === mode) ?? GRAPHICS[0];

  return (
    <fieldset aria-describedby={`${id}-detail`}>
      <legend className="sr-only">Graphics quality</legend>
      <div className="grid grid-cols-4 gap-1 rounded-full border border-gold/20 p-1">
        {GRAPHICS.map((g) => {
          const checked = mode === g.mode;
          return (
            <label
              key={g.mode}
              className={cn(
                "relative cursor-pointer rounded-full py-2 text-center text-[0.66rem] font-medium uppercase tracking-[0.2em] transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-warm-yellow",
                checked ? "bg-gold/20 text-warm-yellow" : "text-cream/65 hover:text-cream",
              )}
            >
              <input type="radio" name={`${id}-graphics`} value={g.mode} checked={checked} onChange={() => setQualityMode(g.mode)} className="sr-only" />
              {g.label}
            </label>
          );
        })}
      </div>
      <p id={`${id}-detail`} className="mt-3 text-[0.8rem] leading-relaxed text-cream/55" aria-live="polite">
        {current.detail}
        {mode === "auto" && (
          <>
            {" "}
            Now: <span className="text-cream/85">{LEVEL_NAME[quality]}</span>.
          </>
        )}
        {mode === "auto" && slow && (
          <>
            {" "}
            This device is finding even Low hard going: the{" "}
            <Link href="/" className="text-warm-yellow underline decoration-gold/40 underline-offset-4">
              portfolio
            </Link>{" "}
            has everything, without the 3D.
          </>
        )}
      </p>
    </fieldset>
  );
}

/** The celestial cursor, on or off (only offered where there's a mouse or trackpad to have a cursor). */
function CursorSection() {
  const id = useId();
  const touch = useTouchUI();
  const on = useWorld((s) => s.celestialCursor);
  const setCelestialCursor = useWorld((s) => s.setCelestialCursor);
  if (touch) return null;
  return (
    <Section title="Cursor">
      <div className="flex items-start justify-between gap-5">
        <div>
          <p id={`${id}-label`} className="text-sm text-cream">
            Celestial cursor
          </p>
          <p id={`${id}-detail`} className="mt-1 text-[0.8rem] leading-relaxed text-cream/55">
            A small golden star in place of the usual pointer. Turn it off to use your system&apos;s cursor.
          </p>
        </div>
        <div className="pt-0.5">
          <Switch checked={on} onChange={() => setCelestialCursor(!on)} labelledBy={`${id}-label`} describedBy={`${id}-detail`} />
        </div>
      </div>
    </Section>
  );
}

function MotionSetting() {
  const id = useId();
  const reduced = useWorld((s) => s.reducedMotion);
  const system = useWorld((s) => s.systemReducedMotion);
  const preference = useWorld((s) => s.motionPreference);
  const setMotionPreference = useWorld((s) => s.setMotionPreference);
  // Choosing what the device already asks for goes back to following the device.
  const toggle = () => {
    const next = !reduced;
    setMotionPreference(next === system ? "system" : next ? "reduce" : "full");
  };
  return (
    <div className="flex items-start justify-between gap-5">
      <div>
        <p id={`${id}-label`} className="text-sm text-cream">
          Reduce motion
        </p>
        <p id={`${id}-detail`} className="mt-1 text-[0.8rem] leading-relaxed text-cream/55">
          Camera cuts instead of flights, no shooting stars, and a stiller sky.
          {preference === "system" ? " Following your device's setting." : ""}
        </p>
      </div>
      <div className="pt-0.5">
        <Switch checked={reduced} onChange={toggle} labelledBy={`${id}-label`} describedBy={`${id}-detail`} />
      </div>
    </div>
  );
}

const KEYS: [string[], string][] = [
  [["W", "A", "S", "D"], "Fly (or the arrow keys)"],
  [["Space"], "Boost, for as long as you hold it"],
  [["E"], "Interact (or Enter)"],
  [["M"], "Universe map"],
  [["Esc"], "Pause, or close what's open"],
];
const TOUCH: [string, string][] = [
  ["Stick", "Drag to fly: up goes forward (further is faster), down brakes, sideways turns"],
  ["Boost", "Hold to boost, for as long as you like"],
  ["Name", "Tap the name above Boost to explore what you're next to"],
  ["Pinch", "On the universe, to bring the camera closer or further"],
];

function ControlsReference() {
  const touch = useTouchUI();
  if (touch) {
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-[0.82rem]">
        {TOUCH.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-[0.62rem] uppercase leading-5 tracking-[0.22em] text-gold">{k}</dt>
            <dd className="text-cream/70">{v}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-[0.82rem]">
      {KEYS.map(([keys, v]) => (
        <div key={v} className="contents">
          <dt className="flex gap-1">
            {keys.map((k) => (
              <kbd key={k} className="astra-kbd">
                {k}
              </kbd>
            ))}
          </dt>
          <dd className="text-cream/70">{v}</dd>
        </div>
      ))}
      <div className="contents">
        <dt className="text-[0.62rem] uppercase tracking-[0.22em] text-gold">Scroll</dt>
        <dd className="text-cream/70">Camera distance</dd>
      </div>
    </dl>
  );
}
