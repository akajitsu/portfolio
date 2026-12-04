import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a verification build run alongside `npm run dev` without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async redirects() {
    // The project was renamed from InkMoon to BeanZz — keep old links working.
    return [
      { source: "/projects/inkmoon", destination: "/projects/beanzz", permanent: true },
      // The resume moved to /resume.pdf: links to the old address still work.
      { source: "/documents/resume.pdf", destination: "/resume.pdf", permanent: true },
    ];
  },
};

export default nextConfig;
