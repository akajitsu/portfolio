import type { Certificate } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
//  CERTIFICATES — shown in the Certificates section, at /Certificates, and in
//  the 3D universe's Certificate Archive: this one list feeds all three.
//  Add one by copying the template below. Only title, issuer and date are
//  required: without an image a decorative seal is shown; without `href`
//  there's no verification link. Put images in /public/images/certificates/.
//
//  {
//    title: "Course or certificate name",
//    issuer: "Issuing organization",
//    date: "Month Year",
//    isoDate: "2026-03-01",          // for ordering, newest first
//    image: "/images/certificates/my-certificate.webp",
//    imageSize: { width: 2048, height: 1536 },
//    href: "https://verification-link",
//  },
// ─────────────────────────────────────────────────────────────────────────────

const list: Certificate[] = [
  {
    title: "API Integration, Design, & Development",
    issuer: "CodeSignal",
    course: "Next.js API Routes: The First Step",
    path: "Introduction to Backend Development with Next.js",
    recipient: "Jared Lo",
    date: "December 04, 2026",
    isoDate: "2026-12-04",
    dateLabel: "Completed",
    description: 'Completed the course Next.js API Routes: The First Step, as part of the "Introduction to Backend Development with Next.js" learning path.',
    image: "/images/certificates/codesignal-nextjs-api-routes.png",
    imageSize: { width: 2048, height: 1536 },
    href: "https://codesignal.com/learn/certificates/cmx7k2pdj001v08liu3a74u78/courses/1801",
  },
  {
    title: "Introduction to Modern AI",
    issuer: "Cisco Networking Academy",
    date: "04 Dec 2026",
    isoDate: "2026-12-04",
    dateLabel: "Completed",
    description: "Completed Introduction to Modern AI, offered by Networking Academy through the Cisco Networking Academy program.",
    credentialId: "f37f7128-424f-45b1-9b2a-8c8a14f84c22",
    image: "/images/certificates/cisco-introduction-to-modern-ai.png",
    imageSize: { width: 1156, height: 776 },
  },
  {
    title: "JavaScript Essentials 1",
    issuer: "Cisco Networking Academy",
    partner: "OpenEDG JavaScript Institute",
    credential: "Student Level Credential",
    recipient: "Jared Seth Lo",
    date: "May 19, 2026",
    isoDate: "2026-05-19",
    dateLabel: "Issued",
    description:
      "Student level credential for completing the JavaScript Essentials 1 course, provided by Cisco Networking Academy in collaboration with OpenEDG JavaScript Institute.",
    skills: [
      "Understanding JavaScript syntax",
      "Variables and operators",
      "Flow control and functions",
      "Primitive and complex data types",
      "Algorithmic thinking",
      "Problem analysis",
      "Choosing appropriate data types",
      "Developing and improving simple JavaScript programs",
      "Basic exception handling",
      "Understanding software development tools",
      "Understanding program interpretation and execution",
    ],
    image: "/images/certificates/cisco-javascript-essentials-1.png",
    imageSize: { width: 895, height: 686 },
  },
];

/** Newest first (entries without an isoDate keep their place after the dated ones). */
export const certificates: Certificate[] = [...list].sort((a, b) => (b.isoDate ?? "").localeCompare(a.isoDate ?? ""));

/** How the section introduces itself, and what it says while the list is empty (on the site and in the 3D universe). */
export const certificatesCopy = {
  description: "Courses and certifications I have completed.",
  emptyTitle: "None yet",
  emptyBody: "They'll be listed here as I complete them.",
};
