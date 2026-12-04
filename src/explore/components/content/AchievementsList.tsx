"use client";

import { ExternalLink, Maximize2 } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import CertificateDialog from "@/components/certificates/CertificateDialog";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { certificates, certificatesCopy } from "@/explore/data/achievements";
import { isUsableLink } from "@/explore/lib/utils";
import type { Certificate } from "@/explore/types/portfolio";

/**
 * The Certificate Archive: the portfolio's own certificates
 * (src/data/certificates.ts), newest first, each as a small plate with the
 * original certificate on it. A plate opens the whole certificate in a window
 * (the same one the site uses), with its verification link where there is
 * one. Thumbnails are small and load only when the panel opens; the full
 * image only when a certificate is opened.
 * While the list is empty the section still stands — an unlit place kept for
 * the ones to come, in the site's own words — rather than vanishing.
 */
export default function AchievementsList({ headingLevel = 3, highlighted = false }: { headingLevel?: 3 | 4; highlighted?: boolean }) {
  const Heading = `h${headingLevel}` as const;
  const [open, setOpen] = useState<Certificate | null>(null);
  return (
    <section
      id="certificates"
      aria-labelledby="achievements-title"
      aria-current={highlighted ? "true" : undefined}
      className={highlighted ? "-mx-3 mt-10 scroll-mt-4 rounded-2xl border border-gold/30 bg-gold/[0.05] px-3 py-4" : "mt-10 scroll-mt-4"}
    >
      <Heading id="achievements-title" className="astra-eyebrow">
        Certificate Archive
      </Heading>
      <p className="mt-1 text-sm text-cream/55">{certificatesCopy.description}</p>
      {certificates.length === 0 ? (
        <div className="mt-4 flex items-center gap-4 rounded-2xl border border-dashed border-gold/25 px-5 py-4">
          <RayStarGlyph rays={8} className="h-10 w-10 shrink-0 text-dusty-blue/60" />
          <div>
            <p className="font-display text-base font-bold italic text-cream/80">{certificatesCopy.emptyTitle}</p>
            <p className="text-sm text-cream/55">{certificatesCopy.emptyBody}</p>
          </div>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {certificates.map((c) => {
            const link = isUsableLink(c.href) ? c.href : undefined;
            return (
              <li key={`${c.title}-${c.issuer}`} className="group flex gap-4 rounded-2xl border border-gold/15 bg-midnight/40 p-3 transition-colors hover:border-gold/40">
                {c.image ? (
                  <button
                    type="button"
                    onClick={() => setOpen(c)}
                    aria-label={`View the ${c.title} certificate`}
                    className="relative aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-lg border border-gold/20 bg-[#0b1024] sm:w-32"
                  >
                    <Image src={c.image} alt="" fill sizes="128px" className="object-contain p-1.5 transition-transform duration-500 group-hover:scale-[1.04]" />
                  </button>
                ) : (
                  <span className="grid aspect-[4/3] w-28 shrink-0 place-items-center rounded-lg border border-dashed border-gold/25 sm:w-32" aria-hidden="true">
                    <RayStarGlyph rays={8} className="h-8 w-8 text-gold/60" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-gold/90">{c.issuer}</p>
                  <p className="mt-0.5 font-display text-base font-bold leading-snug text-cream">{c.title}</p>
                  {c.course && c.course !== c.title && <p className="text-xs italic text-cream/70">{c.course}</p>}
                  <p className="mt-1 text-xs text-cream/55">
                    {c.dateLabel ?? "Issued"} {c.date}
                    {c.credential ? ` · ${c.credential}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    {c.image && (
                      <button type="button" onClick={() => setOpen(c)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold underline-offset-4 hover:underline">
                        <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
                        View certificate
                      </button>
                    )}
                    {link && (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-gold underline-offset-4 hover:underline">
                        <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                        Verify
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {open && <CertificateDialog certificate={open} variant="astra" onClose={() => setOpen(null)} />}
    </section>
  );
}
