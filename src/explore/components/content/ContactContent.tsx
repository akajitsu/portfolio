import { Download, Mail } from "lucide-react";
import CopyEmailButton from "@/explore/components/content/CopyEmailButton";
import TechMark from "@/explore/components/content/TechMark";
import { profile, socials } from "@/explore/data/profile";
import type { ResumeInfo } from "@/lib/resume";
import { isUsableLink } from "@/explore/lib/utils";

/** The closing message, every way to reach Jared, and the resume. */
export default function ContactContent({ resume }: { resume: ResumeInfo }) {
  return (
    <div className="space-y-8">
      <div>
        <p className="font-display text-xl font-bold leading-snug text-champagne">The universe is vast. This is only the beginning.</p>
        <p className="astra-body mt-2">{profile.contactNote}</p>
      </div>

      <div>
        <p className="astra-eyebrow">Email</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a href={`mailto:${profile.email}`} className="astra-button">
            <Mail aria-hidden="true" className="h-4 w-4" />
            {profile.email}
          </a>
          <CopyEmailButton email={profile.email} />
        </div>
      </div>

      <div>
        <p className="astra-eyebrow">Elsewhere</p>
        <ul className="mt-3 divide-y divide-gold/10 border-y border-gold/10">
          {socials.map((s) => {
            const href = isUsableLink(s.href) ? s.href : undefined;
            const inner = (
              <>
                <span className="astra-seal__mark">
                  <TechMark name={s.platform} monogram={s.platform === "LinkedIn" ? "in" : undefined} className="h-4 w-4 text-[0.7rem]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-cream">
                    {s.platform}
                    {s.handle && <span className="text-cream/50"> · {s.handle}</span>}
                  </span>
                  {s.note && <span className="block text-xs text-cream/45">{s.note}</span>}
                </span>
                {!href && <span className="text-[0.65rem] uppercase tracking-[0.2em] text-cream/35">Soon</span>}
              </>
            );
            return (
              <li key={s.platform}>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="astra-row">
                    {inner}
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <div className="astra-row opacity-70">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {resume.available && (
        <a href={resume.href} download={resume.downloadName} className="astra-button">
          <Download aria-hidden="true" className="h-4 w-4" />
          Download my resume
        </a>
      )}
    </div>
  );
}
