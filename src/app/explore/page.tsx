import type { Metadata, Viewport } from "next";
import Link from "next/link";
import Experience from "@/explore/components/experience/Experience";
import CelestialCursor from "@/explore/components/interface/CelestialCursor";
import ReturnHome from "@/explore/components/interface/ReturnHome";
import { profile } from "@/explore/data/profile";
import { getResumeInfo } from "@/lib/resume";

export const metadata: Metadata = {
  title: "Explore the universe",
  description: `${profile.name}'s portfolio as a universe to explore: fly a small ship between star systems to discover projects, skills, experience and more.`,
  alternates: { canonical: "/explore" },
};

export const viewport: Viewport = {
  themeColor: "#070c1d",
  colorScheme: "dark",
};

/**
 * The 3D exploration of the portfolio. Server component: the shell and text
 * render on the server; only <Experience /> (the universe and its interface)
 * runs in the browser. Everything in it is also on the portfolio's own pages.
 */
export default function ExplorePage() {
  const resume = getResumeInfo();

  return (
    <main className="astra-root relative h-dvh w-full overflow-hidden">
      {/* First stop for keyboard and screen-reader users. */}
      <Link
        href="/"
        className="sr-only z-[70] rounded-full bg-midnight px-4 py-2 text-sm text-cream focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-2 focus:ring-warm-yellow"
      >
        Skip to the portfolio&apos;s pages
      </Link>

      <h1 className="sr-only">
        {profile.name} — {profile.role} The portfolio as a universe to explore.
      </h1>

      <noscript>
        <div className="absolute inset-0 z-[80] grid place-items-center bg-midnight p-8 text-center">
          <p className="max-w-sm text-cream/80">
            The universe needs JavaScript.{" "}
            <a href="/" className="text-warm-yellow underline">
              Read the portfolio instead.
            </a>
          </p>
        </div>
      </noscript>

      <Experience resume={resume} />
      <ReturnHome />
      {/* Mouse and trackpad only; off in the pause menu. */}
      <CelestialCursor />
    </main>
  );
}
