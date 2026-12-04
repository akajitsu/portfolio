"use client";

import Image from "next/image";
import { useState } from "react";
import CertificateDialog from "@/components/certificates/CertificateDialog";
import { DrawFrame } from "@/components/celestial/Drawn";
import { Corners, Sparkle, SunBurst, roman } from "@/components/celestial/Ornaments";
import FadeIn from "@/components/ui/FadeIn";
import { ArrowUpRight } from "@/components/ui/Icons";
import { certificatesCopy } from "@/data/certificates";
import type { Certificate } from "@/types";
import { cn } from "@/lib/utils";

/** Decorative seal shown when a certificate has no image yet. */
function Seal() {
  return (
    <div aria-hidden="true" className="hatch absolute inset-0 flex items-center justify-center">
      <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-moon/45 bg-card">
        <span className="absolute inset-1.5 animate-spin-slow rounded-full border border-dashed border-moon/35" />
        <SunBurst size={56} spin className="text-bronze" />
      </span>
    </div>
  );
}

/**
 * A certificate as an archive plate: the original certificate (whole, on a
 * mount), its issuer, title, date and a line about it. The plate opens the
 * full certificate in a window (see CertificateDialog); "Verify" goes to the
 * issuer's verification page when there is one.
 */
export default function CertificateCard({
  certificate,
  heading: H = "h3",
  index = 0,
}: {
  certificate: Certificate;
  heading?: "h2" | "h3";
  /** Position in its list: cards arrive one after another. */
  index?: number;
}) {
  const { title, issuer, partner, course, description, date, dateLabel = "Issued", image, href } = certificate;
  const [open, setOpen] = useState(false);

  return (
    <FadeIn as="li" delay={index * 0.12} className="h-full">
      <article className="group relative flex h-full flex-col rounded-[18px] border border-moon/25 bg-card/90 p-3 shadow-[0_24px_50px_-42px_var(--shadow-deep)] transition-[border-color,translate,box-shadow] duration-500 ease-out-expo hover:-translate-y-1 hover:border-moon/70 hover:shadow-[0_34px_70px_-40px_var(--shadow-deep)]">
        <DrawFrame radius={18} delay={0.2 + index * 0.15} opacity={0.5} />
        <Corners inset="6px" />
        {image ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`View the ${title} certificate`}
            className="certificate-mount relative block aspect-[4/3] w-full overflow-hidden rounded-[10px] border border-moon/25"
          >
            <Image
              src={image}
              alt=""
              fill
              sizes="(min-width: 1024px) 560px, (min-width: 640px) 50vw, 100vw"
              className="object-contain p-3 drop-shadow-[0_10px_18px_rgba(48,36,18,0.22)] transition-transform duration-[1.2s] ease-out-expo group-hover:scale-[1.025] sm:p-4"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-moon/40 bg-card/90 px-3 py-1 text-[0.7rem] font-semibold tracking-[0.04em] text-accent opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              <Sparkle size={8} /> View
            </span>
          </button>
        ) : (
          <div className="relative aspect-[4/3] overflow-hidden rounded-[10px] border border-moon/20 bg-paper-2">
            <Seal />
          </div>
        )}
        <div className="flex flex-1 flex-col px-2 pb-2 pt-5">
          <p className="eyebrow flex items-baseline justify-between gap-3">
            <span>{issuer}</span>
            <span aria-hidden="true" className="shrink-0 text-[0.58rem] text-faint">
              Arch. {roman(index + 1)}
            </span>
          </p>
          {partner && <p className="label mt-1">with {partner}</p>}
          <H className="display mt-2 text-[1.55rem] leading-[1.12]">{title}</H>
          {course && course !== title && <p className="mt-1.5 text-[0.95rem] font-medium italic text-accent">{course}</p>}
          {description && <p className="mt-3 text-[0.9rem] leading-relaxed text-mute">{description}</p>}
          {/* Pinned to the plate's foot, so neighbouring plates line up */}
          <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-moon/25 pt-3">
            <span className="label inline-flex items-center gap-1.5">
              <Sparkle size={9} className="text-moon" /> {dateLabel} {date}
            </span>
            <span className="flex items-center gap-4">
              {image && (
                <button type="button" onClick={() => setOpen(true)} className="link-gold text-sm font-semibold text-accent">
                  View certificate
                </button>
              )}
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline hover:underline-offset-4">
                  Verify
                  <ArrowUpRight size={13} className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  <span className="sr-only"> {title} (opens in a new tab)</span>
                </a>
              )}
            </span>
          </div>
          </div>
        </div>
      </article>
      {open && <CertificateDialog certificate={certificate} onClose={() => setOpen(false)} />}
    </FadeIn>
  );
}

/** Lays out a list of certificates: two across while there are only a few, three once there are more. */
export function CertificateGrid({ certificates, heading }: { certificates: Certificate[]; heading?: "h2" | "h3" }) {
  return (
    <ul className={cn("grid gap-6 sm:grid-cols-2", certificates.length > 2 && "lg:grid-cols-3")}>
      {certificates.map((c, i) => (
        <CertificateCard key={`${c.title}-${c.issuer}`} certificate={c} heading={heading} index={i} />
      ))}
    </ul>
  );
}

/** Shown until the first certificate is added: three empty, numbered plates. */
export function CertificateArchiveEmpty({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-[22px] border border-moon/10 bg-card/40 px-5 py-10 sm:px-10 sm:py-14", className)}>
      <DrawFrame radius={22} opacity={0.45} />
      <Corners inset="10px" />
      {/* Empty plates arrive one by one; each marker lights as it lands */}
      <ul aria-hidden="true" className="grid gap-4 opacity-80 sm:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <FadeIn
            as="li"
            key={n}
            delay={0.35 + n * 0.18}
            y={14}
            className={cn("relative flex aspect-[16/10] items-center justify-center rounded-xl border border-dashed border-moon/30", n > 1 && "hidden sm:flex")}
          >
            <span className="display text-4xl italic text-moon/40">{roman(n)}</span>
            <Sparkle size={9} className="animate-twinkle absolute right-3 top-3 text-cream/60" style={{ animationDelay: `${-n * 1.3}s` }} />
          </FadeIn>
        ))}
      </ul>
      <div className="mt-10 flex flex-col items-center text-center">
        <SunBurst size={52} spin className="text-bronze" />
        <p className="display mt-3 text-3xl italic">{certificatesCopy.emptyTitle}</p>
        <p className="mt-2 max-w-sm text-mute">{certificatesCopy.emptyBody}</p>
      </div>
    </div>
  );
}
