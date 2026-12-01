/** Tiny className joiner — avoids pulling in a dependency for this. */
export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/**
 * Seeded pseudo-random generator (mulberry32). The universe is generated from
 * fixed seeds so every visitor sees the same sky, and it never "reshuffles"
 * between reloads or quality changes.
 */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random point uniformly distributed on a unit sphere. */
export function randomOnSphere(rand: () => number): [number, number, number] {
  const u = rand() * 2 - 1;
  const theta = rand() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return [s * Math.cos(theta), u, s * Math.sin(theta)];
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** True for non-empty, absolute http(s)/mailto links. */
export const isUsableLink = (href?: string): href is string => !!href && /^(https?:|mailto:)/.test(href);
