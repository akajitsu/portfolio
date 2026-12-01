import { seededRandom } from "@/explore/lib/utils";

/**
 * Seeded 2D value noise that tiles horizontally (period in lattice cells), so
 * textures wrapped around a sphere have no seam. Used once at load time to
 * generate planet and cloud textures — never per frame.
 */
export function createNoise(seed: number) {
  const SIZE = 256;
  const rand = seededRandom(seed);
  const lattice = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();

  const wrap = (v: number, period: number) => (((v % period) + period) % period) & (SIZE - 1);
  const value = (ix: number, iy: number, period: number) => lattice[(iy & (SIZE - 1)) * SIZE + wrap(ix, period)];
  const fade = (t: number) => t * t * (3 - 2 * t);

  function noise(x: number, y: number, period = SIZE) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const a = value(ix, iy, period);
    const b = value(ix + 1, iy, period);
    const c = value(ix, iy + 1, period);
    const d = value(ix + 1, iy + 1, period);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  /** Fractal noise in 0…1. `period` is the horizontal tiling at octave 0. */
  function fbm(x: number, y: number, octaves = 5, period = SIZE) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * freq, y * freq, period * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  return { noise, fbm };
}
