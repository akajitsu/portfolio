import RayStarGlyph from "@/explore/components/interface/RayStarGlyph";
import { resumeCopy, resumeProfile } from "@/explore/data/resume";

/**
 * Achievements & Extracurricular Activities, from the portfolio's professional
 * profile (src/data/resume.ts) — the same entries the site's Resume section
 * shows, as stars on the Constellation of Experience's chart.
 */
export default function AchievementsActivities({ headingLevel = 3 }: { headingLevel?: 3 | 4 }) {
  const Heading = `h${headingLevel}` as const;
  if (resumeProfile.achievements.length === 0) return null;
  return (
    <section id="achievements" aria-labelledby="achievements-activities-title" className="mt-10">
      <Heading id="achievements-activities-title" className="astra-eyebrow">
        {resumeCopy.achievementsTitle}
      </Heading>
      <ul className="mt-4 space-y-3">
        {resumeProfile.achievements.map((a) => (
          <li key={a.title} className="flex gap-3.5 rounded-2xl border border-gold/15 bg-midnight/40 p-4">
            <RayStarGlyph rays={8} className="mt-0.5 h-6 w-6 shrink-0 text-gold" />
            <div className="min-w-0">
              <p className="font-display text-base font-bold leading-snug text-cream">{a.title}</p>
              {a.detail && <p className="mt-0.5 text-xs text-cream/55">{a.detail}</p>}
              <p className="astra-body mt-2 text-sm">{a.description}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
