import SiteChrome from "@/components/layout/SiteChrome";

/**
 * The portfolio's own pages (/, /about, /projects, /Certificates, /socials).
 * A route group: the folder name in brackets doesn't appear in any URL.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteChrome>{children}</SiteChrome>;
}
