import Link from "next/link";
import { EightStar } from "@/components/celestial/Ornaments";
import { profile } from "@/explore/data/profile";

/**
 * The way back to the portfolio's own pages, from anywhere in the universe:
 * a small gold star (the portfolio's own mark) with an understated name
 * beside it. One click — no need to fly anywhere first. (On a phone it
 * steps aside while a mini-game's bar has the top of the screen.)
 */
export default function ReturnHome() {
  return (
    <Link
      href="/"
      data-label-avoid
      className="group fixed left-4 top-4 z-30 flex items-center max-sm:in-data-game:hidden gap-2.5 rounded-full py-1.5 pl-1.5 pr-3 text-champagne/85 transition-colors hover:text-cream sm:left-6 sm:top-6 touch-ui:left-[calc(0.75rem+env(safe-area-inset-left))] touch-ui:top-[calc(0.75rem+env(safe-area-inset-top))]"
    >
      <span className="grid h-9 w-9 place-items-center rounded-full border border-gold/40 bg-midnight/50 backdrop-blur-sm transition-colors group-hover:border-gold">
        <EightStar size={16} className="text-gold transition-transform duration-700 group-hover:rotate-45" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[0.62rem] font-semibold uppercase tracking-[0.24em]">{profile.name}</span>
        <span className="text-[0.55rem] font-medium uppercase tracking-[0.2em] text-cream/50 max-sm:sr-only">Back to portfolio</span>
      </span>
      <span className="sr-only sm:hidden">— back to the portfolio</span>
    </Link>
  );
}
