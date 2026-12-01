import type { Certificate } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
//  CERTIFICATES — shown in the Certificates section and at /Certificates.
//  Add one by copying the template below. `image` and `href` are optional:
//  without an image a decorative seal is shown; without `href` the card is
//  not a link. Put images in /public/images/certificates/.
//
//  {
//    title: "Course or certificate name",
//    issuer: "Issuing organization",
//    date: "Month Year",
//    image: "/images/certificates/my-certificate.webp",
//    href: "https://verification-link",
//  },
// ─────────────────────────────────────────────────────────────────────────────

export const certificates: Certificate[] = [];

/** How the section introduces itself, and what it says while the list is empty (on the site and in the 3D universe). */
export const certificatesCopy = {
  description: "Courses and certifications I have completed.",
  emptyTitle: "None yet",
  emptyBody: "They'll be listed here as I complete them.",
};
