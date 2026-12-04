import type { TimelineEntry } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
//  JOURNEY — education, work, leadership, projects and milestones.
//  Newest first. `period` and `org` are optional. Add an entry by copying one.
//  kind: "education" | "work" | "leadership" | "project" | "milestone" | "learning"
//  Roles, schools and dates follow the official resume (public/resume.pdf),
//  written exactly as it gives them.
// ─────────────────────────────────────────────────────────────────────────────

export const journey: TimelineEntry[] = [
  {
    title: "Online ESL Teacher",
    org: "Engoo Tutoring · Remote",
    period: "Nov 21 – Present",
    description:
      "Taught one-on-one English lessons to international students, focusing on fluency and pronunciation. Tailored lessons to each learner's goals and gave clear, constructive feedback after each session.",
    kind: "work",
  },
  {
    title: "Public Information Officer – CETSO",
    org: "Holy Cross of Davao College · Davao City",
    period: "Nov 21 – Present",
    description:
      "Managed official announcements, social media updates, and public communications for events. Coordinated with fellow officers to drive engagement and deliver timely updates.",
    kind: "leadership",
  },
  {
    title: "Shipped BeanZz",
    org: "Personal project",
    description: "My first full web app: a manhwa reader built with Next.js on the MangaDex API.",
    kind: "project",
  },
  {
    title: "Bachelor of Science in Information Technology",
    org: "Holy Cross of Davao College · Davao City",
    period: "Aug 2025 – Dec 2026",
    description: "Learning programming and web development.",
    kind: "education",
    current: true,
  },
  {
    title: "Public Information Officer – ITS Club",
    org: "Notre Dame of Midsayap College · Midsayap, Cotabato",
    description:
      "Handled club announcements and information drives to keep members updated on activities. Worked with fellow officers to promote events and encourage member participation.",
    kind: "leadership",
  },
  {
    title: "Basic Education (Grades 1–12)",
    org: "Notre Dame of Midsayap College · Midsayap, Cotabato",
    period: "Jan 2014 – Dec 2024",
    description: "Graduated with Honors.",
    kind: "education",
  },
  {
    title: "Small Business Owner",
    org: "Laptop seller, Facebook Marketplace",
    period: "4 years",
    description: "Sold laptops and handled listings and customer support.",
    kind: "work",
  },
  {
    title: "Next milestone",
    description: "Add your school, past roles, or achievements in src/data/experience.ts.",
    kind: "milestone",
    placeholder: true,
  },
];
