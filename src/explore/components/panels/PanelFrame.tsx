"use client";

import { X } from "lucide-react";
import { motion } from "motion/react";
import { useId, useRef, type ReactNode } from "react";
import { useDialogFocus } from "@/explore/hooks/useDialogFocus";
import { EASE } from "@/explore/lib/motion";

type Props = {
  /** The destination's name, shown small above the title. */
  eyebrow: string;
  title: string;
  tagline?: string;
  accent: string;
  onClose: () => void;
  /** What the close button says to screen readers. */
  closeLabel?: string;
  children: ReactNode;
};

/**
 * The shell every information panel shares: a translucent side panel on
 * larger screens, a bottom sheet on phones, so the landmark stays visible.
 *
 * Accessibility: a modal dialog labelled by its title. Focus moves to the
 * title when it opens, Tab stays inside it, and focus returns to where it
 * was when it closes. (Escape is handled globally, see useInteractionKeys.)
 */
export default function PanelFrame({ eyebrow, title, tagline, accent, onClose, closeLabel = "Close panel (Escape)", children }: Props) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trapTab = useDialogFocus(panel, heading);

  return (
    <motion.section
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      onKeyDown={trapTab}
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE, delay: 0.25 } }}
      exit={{ opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.3, ease: EASE } }}
      className="astra-glass pointer-events-auto fixed inset-x-3 bottom-3 z-40 flex max-h-[68dvh] flex-col overflow-hidden rounded-3xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-6 sm:max-h-none sm:w-[min(31rem,calc(100vw-3rem))] lg:w-[min(32rem,42vw)]"
    >
      <header className="relative shrink-0 border-b border-gold/10 px-6 pb-5 pt-6 sm:px-8 sm:pt-8">
        <p className="astra-eyebrow flex items-center gap-2.5">
          <span aria-hidden="true" className="h-1.5 w-1.5 rotate-45" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />
          {eyebrow}
        </p>
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="mt-3 pr-10 font-display text-[1.7rem] font-extrabold leading-[1.1] tracking-tight text-cream sm:text-[2rem]">
          {title}
        </h2>
        {tagline && <p className="mt-2 text-base font-medium text-cream/55">{tagline}</p>}
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-cream/15 text-cream/70 transition-colors hover:border-gold/60 hover:text-cream sm:right-5 sm:top-5"
        >
          <X aria-hidden="true" className="h-[18px] w-[18px]" />
          <span className="sr-only">{closeLabel}</span>
        </button>
      </header>
      <div className="astra-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">{children}</div>
    </motion.section>
  );
}
