"use client";

import { LogOut, RotateCcw } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { EASE } from "@/explore/lib/motion";
import { useWorld } from "@/explore/store/world";

/**
 * The frame every mini-game shares: its name and status at the top, Restart
 * and Leave (Escape) beside them, and the game's own controls wherever the
 * game puts them (children). Kept to the edges so the game stays in view.
 */
export default function GameFrame({ title, status, onRestart, eyebrow = "Game Planet", leaveLabel = "Leave game", children }: { title: string; status?: ReactNode; onRestart?: () => void; eyebrow?: string; leaveLabel?: string; children: ReactNode }) {
  const setActivity = useWorld((s) => s.setActivity);
  const leave = () => setActivity(null);
  const bar = useRef<HTMLDivElement>(null);

  // How far down the bar reaches (it wraps to two rows on a phone), for the game's own boards to sit
  // under it: --game-top. Its height, not its box, so the slide-in doesn't throw it off.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--game-top", `calc(0.75rem + env(safe-area-inset-top) + ${el.offsetHeight}px)`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(el);
    // And that a game is on (the corner's way home steps aside for the bar on a phone).
    root.dataset.game = "";
    return () => {
      watch.disconnect();
      root.style.removeProperty("--game-top");
      delete root.dataset.game;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      leave();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <motion.div
        className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-40 flex justify-center px-3"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } }}
      >
        <div ref={bar} className="astra-glass pointer-events-auto flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-2.5 sm:rounded-full sm:py-2 sm:pl-5 sm:pr-2">
          <div className="min-w-0">
            <p className="text-[0.55rem] font-semibold uppercase tracking-[0.26em] text-gold/80">{eyebrow}</p>
            <p className="font-display text-base font-extrabold leading-tight text-cream">{title}</p>
          </div>
          {status && <div className="min-w-0 text-sm text-cream/85">{status}</div>}
          <div className="ml-auto flex items-center gap-2">
            {onRestart && (
              <button type="button" onClick={onRestart} className="astra-button astra-button--quiet !py-1.5 !text-xs">
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                Restart
              </button>
            )}
            <button type="button" onClick={leave} className="astra-button !py-1.5 !text-xs">
              <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
              {leaveLabel}
              <kbd className="astra-kbd ml-1 h-5 min-w-5 text-[0.55rem] touch-ui:hidden">Esc</kbd>
            </button>
          </div>
        </div>
      </motion.div>
      {children}
    </>
  );
}
