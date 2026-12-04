import { DrawFrame } from "@/components/celestial/Drawn";
import { Corners, EightStar, Sparkle } from "@/components/celestial/Ornaments";
import Button from "@/components/ui/Button";
import FadeIn from "@/components/ui/FadeIn";
import SectionHeading from "@/components/ui/SectionHeading";
import { Download, Eye, FileText } from "@/components/ui/Icons";
import { resumeCopy, resumeProfile } from "@/data/resume";
import { getResumeInfo } from "@/lib/resume";

/**
 * The resume: a short professional summary (who, how to reach me, soft
 * skills, achievements & extracurricular activities — from src/data/resume.ts,
 * shared with the 3D universe) beside the official PDF, which can be read in
 * place or downloaded. Plain, recruiter-friendly typography; the celestial
 * touches stay on the frame around it.
 */
export default function Resume() {
  const resume = getResumeInfo();
  const { name, headline, contact, softSkills, achievements } = resumeProfile;

  return (
    <section id="resume" aria-labelledby="resume-title" className="shell py-20 sm:py-28">
      <SectionHeading id="resume-title" index={5} eyebrow="Document" title="Resume" description="A one-page summary you can view or download." />

      <div className="mt-14 grid items-start gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <FadeIn>
            <p className="display text-[2rem] leading-tight">{name}</p>
            <p className="mt-2 font-medium text-accent">{headline}</p>
            <ul className="mt-5 space-y-1.5 border-y border-moon/25 py-4 text-[0.95rem]">
              {contact.map((c) => (
                <li key={c.label} className="flex flex-wrap items-baseline gap-x-3">
                  <span className="eyebrow w-[5.5rem] shrink-0 text-mute">{c.label}</span>
                  {c.href ? (
                    <a href={c.href} {...(c.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="link-gold text-ink">
                      {c.value}
                    </a>
                  ) : (
                    <span className="text-ink">{c.value}</span>
                  )}
                </li>
              ))}
            </ul>
          </FadeIn>

          <FadeIn delay={0.05} className="mt-7 flex flex-wrap gap-3">
            {resume.available ? (
              <>
                {/* Download is the main action; viewing stays available beside it. */}
                <Button href={resume.href} download={resume.downloadName} icon={<Download size={16} />}>
                  Download PDF
                </Button>
                <Button href={resume.href} external variant="secondary" icon={<Eye size={16} />}>
                  View resume
                </Button>
              </>
            ) : (
              <>
                <Button disabled disabledLabel="Soon">
                  View resume
                </Button>
                <Button disabled disabledLabel="Soon" variant="secondary">
                  Download PDF
                </Button>
              </>
            )}
          </FadeIn>

          {softSkills.length > 0 && (
            <FadeIn delay={0.1} className="mt-12">
              <h3 className="eyebrow">{resumeCopy.softSkillsTitle}</h3>
              <ul className="mt-4 grid gap-x-6 gap-y-2.5 text-[0.95rem] sm:grid-cols-2">
                {softSkills.map((s) => (
                  <li key={s} className="flex items-baseline gap-2.5">
                    <Sparkle size={8} className="shrink-0 translate-y-[0.5px] text-moon" />
                    {s}
                  </li>
                ))}
              </ul>
            </FadeIn>
          )}

          {achievements.length > 0 && (
            <FadeIn delay={0.15} className="mt-12">
              <h3 className="eyebrow">{resumeCopy.achievementsTitle}</h3>
              <ul className="mt-4 divide-y divide-moon/25 border-y border-moon/25">
                {achievements.map((a) => (
                  <li key={a.title} className="py-5">
                    <p className="display text-[1.3rem] leading-snug">{a.title}</p>
                    {a.detail && <p className="label mt-1">{a.detail}</p>}
                    <p className="mt-2 text-[0.95rem] leading-relaxed text-mute">{a.description}</p>
                  </li>
                ))}
              </ul>
            </FadeIn>
          )}
        </div>

        <FadeIn delay={0.1} className="lg:col-span-7">
          {resume.available ? (
            <>
              <div className="relative rounded-[18px] border border-moon/10 bg-card p-2.5 shadow-[0_40px_80px_-50px_var(--shadow-deep)]">
                <DrawFrame radius={18} delay={0.25} opacity={0.5} />
                <Corners inset="5px" />
                <div className="overflow-hidden rounded-[12px] border border-moon/20">
                  <div className="flex items-center justify-between border-b border-moon/20 bg-paper-2 px-4 py-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText size={15} className="shrink-0 text-moon" />
                      <span className="truncate">{name} · Resume</span>
                    </span>
                    <EightStar size={12} className="shrink-0 text-moon" />
                  </div>
                  {/* Inline PDF viewers are unreliable on phones — show a note there instead. */}
                  <iframe
                    src={`${resume.href}#view=FitH&toolbar=0`}
                    title={`${name}'s resume`}
                    loading="lazy"
                    className="hidden aspect-[8.5/11] w-full bg-white md:block"
                  />
                  <p className="p-5 text-sm text-mute md:hidden">Open the PDF to read it on your phone.</p>
                </div>
              </div>
              {/* Archive caption, like the label under a filed plate */}
              <p aria-hidden="true" className="mt-3 px-1 font-caps text-[0.6rem] tracking-[0.2em] text-faint uppercase">
                Plate V · Curriculum vitae
              </p>
            </>
          ) : (
            <div className="relative flex aspect-[4/3] flex-col items-center justify-center rounded-[18px] border border-dashed border-moon/40 text-center sm:aspect-[16/9]">
              <FileText size={28} className="text-moon" />
              <p className="display mt-3 text-3xl italic">Resume coming soon</p>
            </div>
          )}
        </FadeIn>
      </div>
    </section>
  );
}
