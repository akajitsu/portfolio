import { certificates, certificatesCopy } from "@/data/certificates";
import type { Achievement } from "@/explore/types/portfolio";

// The universe reads the portfolio's certificates (src/data/certificates.ts):
// add one there and it appears in both experiences.
export const achievements: Achievement[] = certificates.map((c) => ({ title: c.title, issuer: c.issuer, date: c.date, href: c.href }));

/** The section's own words (also used on the site), including its empty state. */
export { certificatesCopy };
