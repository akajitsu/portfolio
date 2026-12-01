import { BRAND_ICONS, type BrandIcon, type BrandSlug } from "@/explore/lib/brandIcons";

// Which logo represents each technology or platform named in src/data.
// Names not listed here (or without a logo in simple-icons — LinkedIn, Canva,
// MangaDex, OpenAI, Java's coffee cup) fall back to the monogram in the data.
// To add one: add the slug to scripts/generate-brand-icons.mjs, run
// `npm run icons`, then map the name here.

const BY_NAME: Record<string, BrandSlug> = {
  "next.js": "nextdotjs",
  react: "react",
  typescript: "typescript",
  "tailwind css": "tailwindcss",
  supabase: "supabase",
  javascript: "javascript",
  html: "html5",
  css: "css",
  "c++": "cplusplus",
  vercel: "vercel",
  github: "github",
  facebook: "facebook",
  instagram: "instagram",
  tiktok: "tiktok",
};

export function iconFor(name: string): BrandIcon | undefined {
  const slug = BY_NAME[name.trim().toLowerCase()];
  return slug ? BRAND_ICONS[slug] : undefined;
}
