import { ExternalLink } from "lucide-react";
import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { achievements, certificatesCopy } from "@/explore/data/achievements";
import { isUsableLink } from "@/explore/lib/utils";

/**
 * Certificates, from the portfolio's own list (src/data/certificates.ts).
 * While the list is empty, the section still stands — an unlit place kept
 * for the ones to come, in the site's own words — rather than vanishing.
 */
export default function AchievementsList({ headingLevel = 3 }: { headingLevel?: 3 | 4 }) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section id="certificates" aria-labelledby="achievements-title" className="mt-10">
      <Heading id="achievements-title" className="astra-eyebrow">
        Certificates
      </Heading>
      <p className="mt-1 text-sm text-cream/55">{certificatesCopy.description}</p>
      {achievements.length === 0 ? (
        <div className="mt-4 flex items-center gap-4 rounded-2xl border border-dashed border-gold/25 px-5 py-4">
          <RayStarGlyph rays={8} className="h-10 w-10 shrink-0 text-dusty-blue/60" />
          <div>
            <p className="font-display text-base font-bold italic text-cream/80">{certificatesCopy.emptyTitle}</p>
            <p className="text-sm text-cream/55">{certificatesCopy.emptyBody}</p>
          </div>
        </div>
      ) : (
      <ul className="mt-4 space-y-3">
        {achievements.map((a) => {
          const link = isUsableLink(a.href) ? a.href : undefined;
          return (
            <li key={`${a.title}-${a.date ?? ""}`} className="astra-seal items-start">
              <span className="astra-seal__mark" aria-hidden="true">
                <span className="h-2 w-2 rotate-45 bg-gold" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-base font-bold leading-snug text-cream">{a.title}</span>
                {(a.issuer || a.date) && (
                  <span className="block text-xs text-cream/55">{[a.issuer, a.date].filter(Boolean).join(" · ")}</span>
                )}
                {a.description && <span className="astra-body mt-1 block text-sm">{a.description}</span>}
                {link && (
                  <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs text-gold underline-offset-4 hover:underline">
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                    Verify
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      )}
    </section>
  );
}
