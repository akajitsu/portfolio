import Link from "next/link";
import { CertificateArchiveEmpty, CertificateGrid } from "@/components/ui/CertificateCard";
import FadeIn from "@/components/ui/FadeIn";
import SectionHeading from "@/components/ui/SectionHeading";
import { ArrowRight } from "@/components/ui/Icons";
import { certificates, certificatesCopy } from "@/data/certificates";

/** Home-page archive of certificates, training and completed courses. */
export default function Certificates() {
  const shown = certificates.slice(0, 6);

  return (
    <section id="certificates" aria-labelledby="certificates-title" className="texture-archive shell py-20 sm:py-28">
      <SectionHeading
        id="certificates-title"
        index={2}
        eyebrow="Archive"
        title="Certificates"
        description={certificatesCopy.description}
        aside={
          certificates.length > 0 ? (
            <Link href="/Certificates" className="link-gold group inline-flex items-center gap-1.5 text-sm text-mute transition-colors hover:text-accent">
              All certificates
              <ArrowRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          ) : undefined
        }
      />

      {shown.length > 0 ? (
        <div className="mt-14">
          <CertificateGrid certificates={shown} />
        </div>
      ) : (
        <FadeIn className="mt-14">
          <CertificateArchiveEmpty />
        </FadeIn>
      )}
    </section>
  );
}
