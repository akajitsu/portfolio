"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { cn } from "@/explore/lib/utils";

export type FallbackReason = "unsupported" | "error" | "lost";

const COPY: Record<FallbackReason, { title: string; body: string }> = {
  unsupported: {
    title: "The universe needs WebGL",
    body: "This browser can't draw the 3D universe, but everything in it is in the portfolio: pages you can simply read.",
  },
  error: {
    title: "The universe couldn't start",
    body: "Something went wrong while drawing the 3D view. You can try again, or read everything in the portfolio.",
  },
  lost: {
    title: "The view went dark",
    body: "Your device reset its graphics, which can happen when it's short of memory or another app needs them. Your place in the journey is kept.",
  },
};

const SECTIONS = [
  // Section ids on the portfolio's home page.
  { id: "about", label: "About" },
  { id: "work", label: "Projects" },
  { id: "stack", label: "Skills" },
  { id: "journey", label: "Experience" },
  { id: "contact", label: "Contact" },
];

/**
 * What visitors see when the 3D universe can't be shown: the browser has no
 * WebGL, the 3D view failed to start, or the graphics driver reset it. The
 * portfolio is never out of reach: each section is one link away in the
 * portfolio, and the last two cases can simply try again.
 */
export default function WorldFallback({ reason, onRetry }: { reason: FallbackReason; onRetry?: () => void }) {
  const { title, body } = COPY[reason];
  const first = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  useEffect(() => {
    if (reason !== "unsupported") first.current?.focus({ preventScroll: true });
  }, [reason]);

  return (
    <div
      role={reason === "unsupported" ? undefined : "alert"}
      className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-[radial-gradient(ellipse_at_50%_40%,#0d1530_0%,#070c1d_55%,#03050c_100%)] p-8 text-center"
    >
      <div className="max-w-md">
        <RayStarGlyph rays={8} className="mx-auto h-10 w-10 text-gold" />
        <h2 className="mt-5 font-display text-3xl font-extrabold leading-tight tracking-tight text-cream">{title}</h2>
        <p className="astra-body mt-3">{body}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {onRetry && (
            <button ref={first as React.Ref<HTMLButtonElement>} type="button" onClick={onRetry} className="astra-button">
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              Restart the universe
            </button>
          )}
          <Link ref={onRetry ? undefined : (first as React.Ref<HTMLAnchorElement>)} href="/" className={cn("astra-button", onRetry && "astra-button--quiet")}>
            Open the portfolio
          </Link>
        </div>
        <nav aria-label="Sections of the portfolio" className="mt-9">
          <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-[0.66rem] uppercase tracking-[0.26em] text-cream/55">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <Link href={`/#${s.id}`} className="transition-colors hover:text-cream">
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
