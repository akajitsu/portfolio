"use client";
import Image from "next/image";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useRef, type CSSProperties } from "react";
import { SPARKLE_G, crescentPath, polar } from "@/components/celestial/Ornaments";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Composition box: 520 × 680. The portrait sits at (CX, CY).
const CX = 260;
const CY = 330;
const PORTRAIT_R = 104;
/** The two thin gold circles around the portrait. */
const RING_INNER = 114;
const RING_OUTER = 125;
/** The crescent beneath the portrait: slim, horns up. */
const MOON_Y = 568;
const MOON = crescentPath(0, 0, 44, 13, 40, 0);

/** The orbital arch: a thin arc over the top, centred where the motto's arc is. */
const ARCH = (() => {
  const [x1, y1] = polar(260, 260, 220, -100);
  const [x2, y2] = polar(260, 260, 220, 100);
  return `M${x1} ${y1}A220 220 0 1 1 ${x2} ${y2}`;
})();

/** A few four-point stars, placed with care (two of them drift, very gently). */
const STARS: { x: number; y: number; s: number; float?: { dur: number; delay: number } }[] = [
  { x: CX, y: 84, s: 15, float: { dur: 11, delay: 0 } }, // under the arch's crown
  { x: 150, y: 214, s: 10, float: { dur: 13, delay: -5 } },
  { x: 394, y: 262, s: 8 },
  { x: 364, y: 486, s: 7 },
];

/** Place a w×h box (composition units) centred on (x, y) in the 520×680 composition. */
const at = (x: number, y: number, w: number, h = w): CSSProperties => ({
  left: `${((x - w / 2) / 520) * 100}%`,
  top: `${((y - h / 2) / 680) * 100}%`,
  width: `${(w / 520) * 100}%`,
  height: `${(h / 680) * 100}%`,
});

/** A fine horizontal rule that fades away from `from` toward `to`. */
function Rule({ id, y, from, to }: { id: string; y: number; from: number; to: number }) {
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={from} y1={y} x2={to} y2={y}>
          <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`M${from} ${y}H${to}`} stroke={`url(#${id})`} strokeWidth="0.8" />
    </>
  );
}

type Props = { src?: string; alt: string; name: string; objectPosition?: string; motto?: string; className?: string };

/**
 * The hero centrepiece: a celestial observatory emblem. The portrait sits
 * within two thin gold circles and a faint, slowly breathing glow, under one
 * large orbital arch with the motto along its crown and a small star beneath
 * it; fine rules reach out from the portrait's sides, and a crescent rests
 * below on its own rules. A handful of four-point stars, two drifting very
 * gently. Everything else is negative space. Leans gently toward the pointer.
 */
export default function HeroCelestial({ src, alt, name, objectPosition = "50% 30%", motto, className }: Props) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 70, damping: 18, mass: 0.6 });
  const py = useSpring(rawY, { stiffness: 70, damping: 18, mass: 0.6 });
  const backX = useTransform(px, (v) => v * -14);
  const backY = useTransform(py, (v) => v * -14);
  const frontX = useTransform(px, (v) => v * 10);
  const frontY = useTransform(py, (v) => v * 10);

  function onMove(e: React.PointerEvent) {
    if (reduce || e.pointerType === "touch" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    rawX.set((e.clientX - r.left) / r.width - 0.5);
    rawY.set((e.clientY - r.top) / r.height - 0.5);
  }
  function onLeave() {
    rawX.set(0);
    rawY.set(0);
  }

  return (
    <div ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className={cn("relative mx-auto aspect-[520/680] w-full", className)}>
      {/* Back plane: leans away from the pointer. What moves forever here (the
          glow, two stars) is its own small layer animated on the GPU; the
          drawing itself is painted once. */}
      <motion.div aria-hidden="true" style={{ x: backX, y: backY }} className="pointer-events-none absolute inset-0">
        {/* A faint golden glow around the frame, breathing slowly. One
            animation per element (the wrapper fades in, the glow breathes):
            two opacity animations on one element would keep Chrome from
            running them on the GPU. */}
        <div className="absolute" style={{ ...at(CX, CY, 330), animation: "fade-in 1.6s ease 0.6s both" }}>
          <div
            className="h-full w-full rounded-full"
            style={{
              background: "radial-gradient(closest-side, transparent 64%, color-mix(in oklab, var(--foil-a) 18%, transparent) 74%, transparent 92%)",
              animation: "halo-breathe 8s ease-in-out 2.2s infinite",
            }}
          />
        </div>

        <svg viewBox="0 0 520 680" focusable="false" className="absolute inset-0 h-full w-full overflow-visible text-moon">
          <defs>
            <path id="hero-motto-arc" d={`M${polar(260, 260, 238, -64).join(" ")}A238 238 0 0 1 ${polar(260, 260, 238, 64).join(" ")}`} />
            {/* The arch fades out as it comes down beside the portrait, rather than stopping */}
            <linearGradient id="hero-arch-fade" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="300">
              <stop offset="0.55" stopColor="currentColor" stopOpacity="0.85" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* The orbital arch */}
          <path d={ARCH} fill="none" stroke="url(#hero-arch-fade)" strokeWidth="1" strokeLinecap="round" style={{ animation: "fade-in 2s ease 0.5s both" }} />

          {/* Motto, along the arch's crown (unchanged) */}
          {motto && (
            <text
              className="fill-cream"
              style={{ fontFamily: "var(--font-caps)", fontSize: 15, letterSpacing: "0.42em", animation: "fade-in 1.8s ease 1.2s both" }}
            >
              <textPath href="#hero-motto-arc" startOffset="50%" textAnchor="middle">
                {motto.toUpperCase()}
              </textPath>
            </text>
          )}

          {/* Two thin concentric circles around the portrait, and fine rules from its sides */}
          <g fill="none" stroke="currentColor" style={{ animation: "fade-in 1.6s ease 0.7s both" }}>
            <circle cx={CX} cy={CY} r={RING_INNER} strokeWidth="1" opacity="0.9" />
            <circle cx={CX} cy={CY} r={RING_OUTER} strokeWidth="0.6" opacity="0.6" />
          </g>
          <g style={{ animation: "fade-in 1.6s ease 1s both" }}>
            <Rule id="hero-rule-l" y={CY} from={CX - RING_OUTER - 8} to={52} />
            <Rule id="hero-rule-r" y={CY} from={CX + RING_OUTER + 8} to={468} />
          </g>

          {/* The crescent's rules */}
          <g style={{ animation: "fade-in 1.6s ease 1.1s both" }}>
            <Rule id="hero-moon-l" y={MOON_Y} from={CX - 34} to={128} />
            <Rule id="hero-moon-r" y={MOON_Y} from={CX + 34} to={392} />
          </g>
        </svg>

        {/* The crescent, centred beneath the portrait */}
        <div className="absolute text-cream" style={{ ...at(CX, MOON_Y, 46), animation: "rise-in 1.4s cubic-bezier(.22,1,.36,1) 0.8s both" }}>
          <svg viewBox="-50 -50 100 100" className="block h-full w-full overflow-visible">
            <path d={MOON} fill="currentColor" />
          </svg>
        </div>

        {/* A few four-point stars; two drift very gently */}
        {STARS.map((st, i) => (
          <div key={i} className="absolute text-cream" style={{ ...at(st.x, st.y, st.s), animation: `fade-in 1.2s ease ${1.3 + i * 0.15}s both` }}>
            <div
              className="h-full w-full"
              style={st.float ? { animation: `float-y ${st.float.dur}s ease-in-out ${st.float.delay}s infinite` } : undefined}
            >
              <svg viewBox="-50 -50 100 100" className="block h-full w-full overflow-visible" fill="currentColor">
                <path d={SPARKLE_G} />
              </svg>
            </div>
          </div>
        ))}
      </motion.div>

      {/* The portrait */}
      <motion.div
        style={{
          x: frontX,
          y: frontY,
          left: `${((CX - PORTRAIT_R) / 520) * 100}%`,
          top: `${((CY - PORTRAIT_R) / 680) * 100}%`,
          width: `${((PORTRAIT_R * 2) / 520) * 100}%`,
        }}
        className="absolute aspect-square"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.4, ease, delay: 0.35 }}
          className="group relative h-full w-full overflow-hidden rounded-full shadow-[0_0_0_1px_var(--color-moon),0_30px_60px_-25px_var(--shadow-deep)]"
        >
          {src ? (
            <Image
              src={src}
              alt={alt}
              fill
              priority
              sizes="(min-width: 1024px) 200px, 40vw"
              className="object-cover transition-transform duration-[1.4s] ease-out-expo group-hover:scale-[1.06]"
              style={{ objectPosition }}
            />
          ) : (
            <div role="img" aria-label={alt} className="flex h-full w-full items-center justify-center bg-paper-2">
              <span className="display text-6xl text-moon">{name.trim().charAt(0).toUpperCase()}</span>
            </div>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
}
