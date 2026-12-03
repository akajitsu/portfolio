import Intro from "@/components/celestial/Intro";
import PauseOffscreen from "@/components/celestial/PauseOffscreen";
import SparkleTrail from "@/components/celestial/SparkleTrail";
import StarBurst from "@/components/celestial/StarBurst";
import Starfield from "@/components/celestial/Starfield";
import ExploreAudioPrimer from "@/components/layout/ExploreAudioPrimer";
import Footer from "@/components/layout/Footer";
import Navbar from "@/components/layout/Navbar";
import BackToTop from "@/components/ui/BackToTop";

/**
 * Everything around the portfolio's pages: the opening animation, the
 * pointer sparkles, the starfield, the navbar and footer. Wraps the
 * portfolio's own pages (app/(site)/layout.tsx) and the 404 page — but not
 * the 3D exploration at /explore, which has its own interface.
 */
export default function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Intro />
      <SparkleTrail />
      <StarBurst />
      <PauseOffscreen />
      <ExploreAudioPrimer />
      {/* `isolate` keeps the fixed starfield behind content but above the page background. */}
      <div className="relative isolate">
        <Starfield />
        <Navbar />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <Footer />
        <BackToTop />
      </div>
    </>
  );
}
