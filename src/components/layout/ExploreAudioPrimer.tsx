"use client";

import { useEffect } from "react";
import { primeAudio } from "@/lib/sharedAudio";

const INTO_UNIVERSE = 'a[href="/explore"], a[href^="/explore?"], a[href^="/explore#"]';

/**
 * Lets the universe's sound start the moment it opens: a click on any link
 * to /explore starts the audio there and then, inside the click, which is
 * when browsers allow it (see lib/sharedAudio.ts). Renders nothing.
 */
export default function ExploreAudioPrimer() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // A plain click (not opening a new tab or window).
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.(INTO_UNIVERSE)) primeAudio();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
