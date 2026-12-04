import type { Social } from "@/types";

/** One note in the About section (see `aboutBlocks`). */
export type AboutBlock = {
  label: string;
  body: string;
  placeholder?: boolean;
  /** A line set apart and emphasised (shown exactly as written). */
  statement?: string;
  /** What the block is about, shown above the body. */
  heading?: string;
  /** A short list shown after the body. */
  items?: string[];
};

// ─────────────────────────────────────────────────────────────────────────────
//  YOUR PROFILE — edit everything about you here. Components only read this.
// ─────────────────────────────────────────────────────────────────────────────

export const profile = {
  name: "Jared",
  /** Used in the logo, footer and page titles. */
  shortName: "Jared",
  /** Small line above the hero greeting. Leave "" to hide it. */
  title: "",

  /** Hero copy. `headline` lines are rendered as separate lines in the hero. */
  greeting: "Hi, I'm Jared.",
  headline: ["Developer, creator", "& problem solver."],
  tagline: "Building digital experiences through code, creativity, and experimentation.",
  intro:
    "I'm learning programming and web development. I know the basics of C++, Java, JavaScript, TypeScript, HTML and CSS, and I'm building my first projects.",

  /**
   * Engraved along the top of the hero arch (from the reference illustration):
   * "through hardship to the stars". Change it to anything, or "" to hide it.
   */
  motto: "Per ardua ad astra",

  /** Rotating words after "I'm a / an …" in the hero. */
  roles: ["Web Developer", "Frontend Developer", "Creative Developer", "Problem Solver"],

  /**
   * Profile photo. Put your image in /public/images/profile/ and set `src`,
   * e.g. src: "/images/profile/jared.jpg". Leave src empty to show the placeholder.
   * Portrait images (around 4:5) look best. The original proportions are kept.
   */
  photo: {
    src: "/images/profile/jared.webp",
    alt: "Jared leaning against a softly lit tiled wall, looking up and to the side",
    /** Which part of the photo stays in frame, e.g. "50% 20%" keeps a face near the top. */
    position: "40% 30%",
  },

  email: "rekillers4@gmail.com",
  /** The invitation in the Contact section (on the site and in the 3D universe). */
  contactNote: "Have an interesting project in mind? Let's build something.",

  // About section ────────────────────────────────────────────────────────────
  about:
    "Outside of school, I game a lot. I have played everything from big popular titles to small indie games, and I enjoy story-heavy games, tough bosses, and games made with RPG Maker.",

  /** Opening sentence of the About section, shown larger. */
  aboutLead: "I'm learning to build for the web. I'm also a lifelong gamer.",

  /** Short true facts shown as a list in the About section. */
  quickFacts: [
    "Ran a laptop-selling business for 4 years",
    "Online ESL Teacher, Engoo Tutoring (Nov 21 – Present)",
    "Public Information Officer, CETSO (Nov 21 – Present)",
    "Former TikTok creator in a gaming niche",
  ],

  /**
   * About blocks. Set `placeholder: true` on any block you haven't written yet —
   * visitors see a subtle "more soon" state instead of instructions or fake text.
   * When you're ready, write the `body` and remove `placeholder`.
   * Optional: `statement` (a line set apart and emphasised, e.g. a philosophy),
   * `heading` (the block's subject) and `items` (a short list after the body).
   */
  aboutBlocks: [
    {
      label: "Background",
      body: "I'm currently learning programming and web development. Before and alongside school, I ran a small laptop-selling business on Facebook Marketplace for four years.",
    },
    {
      label: "Interests",
      body: "Gaming is a big part of my life, from big titles to small indie games. I love story-heavy games, tough bosses, and strange little RPG Maker games.",
    },
    {
      label: "What I enjoy building",
      body: "Websites that people actually use. My first real project, BeanZz, is a manhwa reader built on the MangaDex API.",
    },
    {
      label: "Development philosophy",
      statement: "AI Accelerates Execution; Humans Own the Judgment",
      body: "I use AI to move faster: to research, try ideas, and get to working code sooner. But deciding what to build, and whether a solution is right, stays with me. I want to understand every piece I ship rather than trust output I can't explain. Creativity, critical thinking, problem-solving and responsibility for the result are still human work. AI should extend what I can do, not replace my understanding of it.",
    },
    {
      label: "Currently learning",
      heading: "Large Language Models (LLMs) and Prompting Techniques",
      body: "An ongoing part of my studies, one step at a time:",
      items: [
        "Understanding how Large Language Models work",
        "Exploring practical applications of LLMs",
        "Learning effective prompting techniques",
        "Improving AI-assisted development workflows",
        "Learning to communicate instructions to AI systems effectively",
        "Understanding the strengths and limitations of AI tools",
      ],
    },
  ] as AboutBlock[],

  // Resume ───────────────────────────────────────────────────────────────────
  resume: {
    /**
     * The official resume: the PDF exported from Canva, at /public/resume.pdf.
     * The site detects it automatically and enables the View / Download
     * buttons and the preview, here and in the 3D universe. To update it,
     * replace that file (same name). The old /documents/resume.pdf address
     * redirects here (next.config.ts).
     */
    path: "/resume.pdf",
    /** File name used when someone downloads it. */
    downloadName: "Jared-Lo-Resume.pdf",
  },

  // SEO ──────────────────────────────────────────────────────────────────────
  /** Your deployed URL, used for Open Graph links. e.g. "https://jared.vercel.app" */
  siteUrl: "",
};

/**
 * Social / contact links. Leave `href` empty for platforms you haven't added yet —
 * they render as muted "soon" items instead of broken links.
 */
export const socials: Social[] = [
  { platform: "GitHub", handle: "akajitsu", href: "https://github.com/akajitsu", note: "Code & experiments." },
  { platform: "LinkedIn", href: "", note: "Professional profile." },
  { platform: "Facebook", handle: "Jredsethlo", href: "https://www.facebook.com/Jredsethlo", note: "Where I sell laptops and post updates." },
  { platform: "Instagram", handle: "@jredseth", href: "https://www.instagram.com/jredseth/", note: "Photos and everyday posts." },
  { platform: "TikTok", handle: "@wuthering.fire", href: "https://www.tiktok.com/@wuthering.fire", note: "My former content creator account, built around one gaming niche." },
];
