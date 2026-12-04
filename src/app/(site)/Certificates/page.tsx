import type { Metadata } from "next";
import { CertificateArchiveEmpty, CertificateGrid } from "@/components/ui/CertificateCard";
import FadeIn from "@/components/ui/FadeIn";
import SectionHeading from "@/components/ui/SectionHeading";
import { certificates, certificatesCopy } from "@/data/certificates";

export const metadata: Metadata = { title: "Certificates" };

export default function CertificatesPage() {
  return (
    <div className="shell pb-24 pt-32">
      <SectionHeading level="h1" eyebrow="Archive" title="Certificates" description={certificatesCopy.description} />
      <FadeIn className="mt-14">
        {certificates.length > 0 ? (
          <CertificateGrid certificates={certificates} heading="h2" />
        ) : (
          <CertificateArchiveEmpty />
        )}
      </FadeIn>
    </div>
  );
}
