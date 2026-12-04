import { profile, socials } from "@/data/profile";

// ─────────────────────────────────────────────────────────────────────────────
//  RESUME & PROFESSIONAL PROFILE — shown in the Resume section and in the 3D
//  universe (Soft skills at the Nebula of Knowledge, Achievements at the
//  Constellation of Experience). The official resume itself is the PDF set in
//  profile.resume (public/resume.pdf, exported from Canva): both experiences
//  preview and download that same file.
//
//  Only what's true: no proficiency ratings, no invented details. The extra
//  details on the achievements come from the resume PDF itself.
// ─────────────────────────────────────────────────────────────────────────────

const github = socials.find((s) => s.platform === "GitHub");

export const resumeProfile = {
  /** As printed on the resume. */
  name: "Jared Lo",
  /** The resume's professional headline. */
  headline: "IT Professional | Web Development | Communication",
  /** Contact lines for the resume summary (the phone number stays in the PDF only). */
  contact: [
    { label: "Email", value: profile.email, href: `mailto:${profile.email}` },
    ...(github?.href ? [{ label: "GitHub", value: github.href.replace(/^https?:\/\//, ""), href: github.href }] : []),
    { label: "Location", value: "Davao City" },
  ] as { label: string; value: string; href?: string }[],

  /** Interpersonal strengths that complement the technical ones — listed, not rated. */
  softSkills: [
    "Communication",
    "Public Speaking",
    "Critical Thinking",
    "Analytical Thinking",
    "Problem-Solving",
    "Adaptability",
    "Research and Information Analysis",
    "Teamwork",
    "Persuasive Communication",
    "Time Management",
  ],

  /** "Achievements & Extracurricular Activities". */
  achievements: [
    {
      title: "Debate Participation",
      description:
        "Participated in competitive debate activities, developing skills in critical thinking, argumentation, research, and persuasive communication. Gained experience evaluating opposing viewpoints, constructing logical arguments, and defending positions under pressure.",
      /** From the resume. */
      detail: "Cross Blazer Debate, Intramurals · 4th place · Cross Debaters Club",
    },
    {
      title: "Extemporaneous Speech Competition Winner",
      description:
        "Won an extemporaneous speaking competition, demonstrating effective communication, quick thinking, and the ability to organize and deliver structured speeches under time constraints.",
      /** From the resume. */
      detail: "1st place · 2026 Intramurals",
    },
  ] as { title: string; description: string; detail?: string }[],
};

/** Section titles, shared by both experiences. */
export const resumeCopy = {
  softSkillsTitle: "Soft Skills",
  achievementsTitle: "Achievements & Extracurricular Activities",
};
