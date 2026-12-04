"use client";

import Image from "next/image";
import { useEffect, useId, useRef } from "react";
import type { Certificate } from "@/types";
import { cn } from "@/lib/utils";

/**
 * The full certificate, in a modal window: the original image at its own
 * proportions (never cropped), what it is and when, and the ways to check it —
 * the verification page where there is one, and the original image file
 * (QR code included) to inspect at full size.
 *
 * Shared by the portfolio ("site") and the 3D universe ("astra"), which only
 * dress it differently. A native <dialog> opened with showModal(): focus
 * stays inside, the page behind is inert, Escape or the close button (or a
 * click outside) closes it, and focus returns to what opened it. Escape is
 * kept from reaching the page, so in the universe it doesn't also close the
 * panel underneath. The large image only loads once the window is opened.
 */
export default function CertificateDialog({ certificate, onClose, variant = "site" }: { certificate: Certificate; onClose: () => void; variant?: "site" | "astra" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { title, issuer, partner, course, path, credential, credentialId, recipient, date, dateLabel = "Issued", image, imageSize, href, skills } = certificate;
  const astra = variant === "astra";

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    // No dialog.close() here: unmounting removes it (and its modal state)
    // anyway, and a close() would fire `close` → onClose after a remount.
    return () => {
      root.style.overflow = overflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const details: [string, string][] = [
    [dateLabel, date],
    ["Issued by", partner ? `${issuer}, with ${partner}` : issuer],
    ...(course && course !== title ? ([["Course", course]] as [string, string][]) : []),
    ...(path ? ([["Learning path", path]] as [string, string][]) : []),
    ...(credential ? ([["Credential", credential]] as [string, string][]) : []),
    ...(recipient ? ([["Awarded to", recipient]] as [string, string][]) : []),
    ...(credentialId ? ([["Certificate ID", credentialId]] as [string, string][]) : []),
  ];

  const ui = astra
    ? {
        panel: "astra-glass rounded-3xl text-cream",
        eyebrow: "astra-eyebrow",
        title: "font-display text-2xl font-extrabold tracking-tight text-cream sm:text-[1.75rem]",
        well: "border-gold/15 bg-midnight/60",
        term: "text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-cream/50",
        value: "text-sm text-cream/85",
        skill: "text-cream/70",
        action: "astra-button",
        quiet: "astra-button astra-button--quiet",
        close: "border-cream/20 bg-midnight/60 text-cream/75 hover:border-gold/60 hover:text-cream",
        backdrop: "backdrop:bg-[rgba(4,6,18,0.78)]",
      }
    : {
        panel: "rounded-[22px] border border-moon/30 bg-card text-ink shadow-[0_40px_120px_-40px_var(--shadow-deep)]",
        eyebrow: "eyebrow",
        title: "display text-2xl leading-tight sm:text-[1.9rem]",
        well: "border-moon/20 bg-paper-2",
        term: "eyebrow text-[0.6rem] text-mute",
        value: "text-sm text-ink",
        skill: "text-mute",
        action:
          "inline-flex items-center gap-2 rounded-full bg-[var(--btn-bg)] px-5 py-2.5 text-sm font-semibold text-[var(--btn-fg)] transition-colors hover:bg-[var(--btn-hover)]",
        quiet: "inline-flex items-center gap-2 rounded-full border border-moon/40 px-5 py-2.5 text-sm font-semibold text-accent transition-colors hover:border-moon",
        close: "border-moon/35 bg-card text-mute hover:border-moon hover:text-accent",
        backdrop: "backdrop:bg-[color-mix(in_oklab,var(--color-night)_70%,transparent)]",
      };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
      // A click on the dimmed surround (the dialog itself, not its window) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className={cn("m-0 h-dvh max-h-none w-full max-w-none items-center justify-center bg-transparent p-3 open:flex sm:p-6", ui.backdrop)}
    >
      {/* Stacked and scrolling as one on narrow screens; side by side on wide ones,
          where only the details column scrolls. */}
      <div className={cn("relative flex max-h-full w-full max-w-6xl flex-col overflow-y-auto lg:flex-row lg:overflow-hidden", ui.panel)}>
        <div className={cn("flex shrink-0 items-center justify-center border-b p-3 sm:p-5 lg:min-h-0 lg:flex-1 lg:shrink lg:border-b-0 lg:border-r", ui.well)}>
          {image && (
            <Image
              src={image}
              alt={`${title} certificate from ${issuer}${recipient ? `, awarded to ${recipient}` : ""}`}
              width={imageSize?.width ?? 1600}
              height={imageSize?.height ?? 1200}
              sizes="(min-width: 1024px) 760px, 100vw"
              className="h-auto max-h-[62dvh] w-auto max-w-full rounded-md object-contain shadow-[0_18px_50px_-30px_rgba(0,0,0,0.6)] lg:max-h-[82dvh]"
            />
          )}
        </div>
        <div className="flex w-full shrink-0 flex-col p-5 sm:p-7 lg:w-[22rem] lg:overflow-y-auto">
          <p className={cn(ui.eyebrow, "pr-12")}>{issuer}</p>
          <h2 id={titleId} className={cn("mt-2 pr-10", ui.title)}>
            {title}
          </h2>
          <dl className="mt-5 space-y-3">
            {details.map(([k, v]) => (
              <div key={k}>
                <dt className={ui.term}>{k}</dt>
                <dd className={cn("mt-0.5 [overflow-wrap:anywhere]", ui.value)}>{v}</dd>
              </div>
            ))}
          </dl>
          {skills && skills.length > 0 && (
            <div className="mt-5">
              <p className={ui.term}>What it covers</p>
              <ul className={cn("mt-2 list-disc space-y-1 pl-4 text-[0.8rem] leading-snug", ui.skill)}>
                {skills.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-3 pt-1">
            {href && (
              <a href={href} target="_blank" rel="noopener noreferrer" className={ui.action}>
                Verify certificate
                <span aria-hidden="true">↗</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
            {image && (
              <a href={image} target="_blank" rel="noopener noreferrer" className={href ? ui.quiet : ui.action}>
                Open original
                <span aria-hidden="true">↗</span>
                <span className="sr-only">(the full-size image, in a new tab)</span>
              </a>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close certificate"
          className={cn("fixed right-5 top-5 z-10 grid h-10 w-10 place-items-center rounded-full border shadow-[0_6px_18px_-8px_rgba(0,0,0,0.5)] transition-colors sm:right-8 sm:top-8 lg:absolute lg:right-3 lg:top-3", ui.close)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </dialog>
  );
}
