"use client";

import { Download, FileText } from "lucide-react";
import Image from "next/image";
import { useEffect } from "react";
import GamesContent from "@/explore/components/content/GamesContent";
import { profile } from "@/explore/data/profile";
import { resumeProfile } from "@/explore/data/resume";
import { useWorld } from "@/explore/store/world";
import type { ResumeInfo } from "@/lib/resume";

/**
 * Who Jared is — shown at the Welcome Star, from the portfolio's own profile
 * (src/data/profile.ts): the introduction from the site's hero, the About
 * section (lead, blocks, quick facts), the resume, and the games he loves.
 * `showGreeting` is off where the page already greets the reader. `focus`
 * ("games", or "games:<slug>" from a game's card in the universe) opens it
 * at the games, or at that game.
 */
export default function AboutContent({ resume, showGreeting = true, focus }: { resume: ResumeInfo; showGreeting?: boolean; focus?: string }) {
  const game = focus?.startsWith("games:") ? focus.slice("games:".length) : undefined;

  useEffect(() => {
    if (!focus?.startsWith("games")) return;
    // After the panel has slid in (its layout settles first).
    const t = setTimeout(() => {
      const target = document.getElementById(game ? `game-${game}` : "about-games");
      target?.scrollIntoView({ block: game ? "center" : "start", behavior: useWorld.getState().reducedMotion ? "auto" : "smooth" });
    }, 450);
    return () => clearTimeout(t);
  }, [focus, game]);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-5">
        <div className="relative h-28 w-[5.6rem] shrink-0 overflow-hidden rounded-[2.8rem] ring-1 ring-gold/40 ring-offset-4 ring-offset-midnight">
          <Image
            src={profile.photo.src}
            alt={profile.photo.alt}
            fill
            sizes="90px"
            className="object-cover"
            style={{ objectPosition: profile.photo.position }}
          />
        </div>
        <div className="min-w-0">
          <p className="font-display text-2xl font-extrabold leading-tight tracking-tight text-cream">{showGreeting ? profile.greeting : profile.name}</p>
          <p className="astra-eyebrow mt-2">{profile.role}</p>
          {profile.motto && <p className="mt-2 text-xs italic tracking-wide text-gold/70">{profile.motto}</p>}
        </div>
      </div>

      {/* The introduction, as on the site's front page. */}
      <div>
        {profile.roles.length > 0 && (
          <ul aria-label="What I do" className="flex flex-wrap gap-2">
            {profile.roles.map((role) => (
              <li key={role} className="rounded-full border border-gold/30 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-champagne">
                {role}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-lg font-medium leading-snug text-champagne">{profile.tagline}</p>
        <p className="astra-body mt-2">{profile.intro}</p>
      </div>

      <div className="space-y-3 border-t border-gold/10 pt-7">
        <p className="text-lg font-medium leading-snug text-champagne">{profile.aboutLead}</p>
        <p className="astra-body">{profile.about}</p>
      </div>

      <dl className="space-y-5">
        {profile.aboutBlocks.map((block) => (
          <div key={block.label}>
            <dt className="astra-eyebrow">{block.label}</dt>
            <dd className={block.placeholder ? "astra-body mt-1.5 text-cream/40" : "astra-body mt-1.5"}>
              {block.placeholder || (!block.body && !block.statement) ? (
                "More soon."
              ) : (
                <>
                  {/* A stated principle, set apart on a gold rule */}
                  {block.statement && (
                    <p className="mb-3 border-l-2 border-gold/70 pl-3.5 font-display text-lg font-bold italic leading-snug text-champagne">&ldquo;{block.statement}&rdquo;</p>
                  )}
                  {block.heading && <p className="mb-1.5 font-semibold text-cream">{block.heading}</p>}
                  {block.body && <p>{block.body}</p>}
                  {block.items && block.items.length > 0 && (
                    <ul className="mt-2.5 space-y-1.5">
                      {block.items.map((item) => (
                        <li key={item} className="flex gap-3">
                          <span aria-hidden="true" className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rotate-45 bg-gold/80" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {profile.quickFacts.length > 0 && (
        <div>
          <p className="astra-eyebrow">Quick facts</p>
          <ul className="mt-3 space-y-2">
            {profile.quickFacts.map((fact) => (
              <li key={fact} className="astra-body flex gap-3">
                <span aria-hidden="true" className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rotate-45 bg-gold/80" />
                {fact}
              </li>
            ))}
          </ul>
        </div>
      )}

      {resume.available && (
        <div id="about-resume" className="rounded-2xl border border-gold/20 bg-midnight/40 p-4">
          <p className="astra-eyebrow">Resume</p>
          <p className="mt-2 font-display text-lg font-bold leading-tight text-cream">{resumeProfile.name}</p>
          <p className="mt-0.5 text-sm text-champagne">{resumeProfile.headline}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <a href={resume.href} target="_blank" rel="noopener noreferrer" className="astra-button">
              <FileText aria-hidden="true" className="h-4 w-4" />
              View resume
              <span className="sr-only">(PDF, opens in a new tab)</span>
            </a>
            <a href={resume.href} download={resume.downloadName} className="astra-button astra-button--quiet">
              <Download aria-hidden="true" className="h-4 w-4" />
              Download PDF
            </a>
          </div>
        </div>
      )}

      <div className="border-t border-gold/10 pt-7">
        <GamesContent focus={game} />
      </div>
    </div>
  );
}
