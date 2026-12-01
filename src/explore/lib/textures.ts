import * as THREE from "three";
import { createNoise } from "@/explore/lib/noise";
import { clamp, seededRandom } from "@/explore/lib/utils";

// ─── Procedural textures ─────────────────────────────────────────────────────
// Generated once on the client when the world loads (no image downloads).
// Callers own the returned textures and must dispose them on unmount.

type RGB = [number, number, number];

const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Sample a 4-stop palette at t ∈ 0…1. */
function samplePalette(stops: RGB[], t: number): RGB {
  const x = clamp(t, 0, 0.9999) * (stops.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Banded gas-giant surface (equirectangular), with warped, swirling bands. */
export function createBandedPlanetTexture(palette: readonly string[], seed: number, width = 512, height = 256) {
  const { canvas, ctx } = makeCanvas(width, height);
  const img = ctx.createImageData(width, height);
  const stops = palette.map(hexToRgb);
  const { fbm } = createNoise(seed);
  const period = 8;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const pole = Math.sin(v * Math.PI);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const warp = fbm(u * period, v * 5, 4, period);
      const detail = fbm(u * period * 4, v * 22, 3, period * 4);
      const bands = 0.5 + 0.5 * Math.sin((v * 11 + warp * 1.6) * Math.PI);
      const t = clamp(bands * 0.72 + detail * 0.38 - 0.08 + (1 - pole) * -0.2, 0, 1);
      const [r, g, b] = samplePalette(stops, t);
      const shade = 0.82 + 0.18 * pole;
      const i = (y * width + x) * 4;
      img.data[i] = r * shade;
      img.data[i + 1] = g * shade;
      img.data[i + 2] = b * shade;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(canvas);
}

/** Soft marbled surface with drifting swirls (domain-warped noise). */
export function createMarblePlanetTexture(palette: readonly string[], seed: number, width = 512, height = 256) {
  const { canvas, ctx } = makeCanvas(width, height);
  const img = ctx.createImageData(width, height);
  const stops = palette.map(hexToRgb);
  const { fbm } = createNoise(seed);
  const period = 6;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const wx = fbm(u * period, v * 3, 4, period);
      const wy = fbm(u * period + 5.2, v * 3 + 1.3, 4, period);
      const n = fbm(u * period + wx * 2.2, v * 3 + wy * 2.2, 5, period);
      const t = clamp((n - 0.28) * 1.9, 0, 1);
      const [r, g, b] = samplePalette(stops, t);
      const i = (y * width + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(canvas);
}

/**
 * An antique celestial globe: a navy sphere engraved with a gold graticule,
 * a dashed ecliptic, and scattered star dots joined into small figures.
 * Returns a colour map plus a matching emissive map so the gold lines glow.
 */
export function createCelestialGlobeTextures(seed: number, width = 1024, height = 512) {
  const base = makeCanvas(width, height);
  const glow = makeCanvas(width, height);
  const rand = seededRandom(seed);

  // Base: deep navy with a gentle vertical gradient.
  const grad = base.ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#0b1430");
  grad.addColorStop(0.5, "#14214a");
  grad.addColorStop(1, "#0b1430");
  base.ctx.fillStyle = grad;
  base.ctx.fillRect(0, 0, width, height);
  glow.ctx.fillStyle = "#000";
  glow.ctx.fillRect(0, 0, width, height);

  const draw = (fn: (ctx: CanvasRenderingContext2D, isGlow: boolean) => void) => {
    fn(base.ctx, false);
    fn(glow.ctx, true);
  };

  // Graticule: meridians every 30°, parallels every 30°.
  draw((ctx, isGlow) => {
    ctx.strokeStyle = isGlow ? "rgba(226,184,102,0.55)" : "rgba(214,176,104,0.55)";
    ctx.lineWidth = 1.4;
    for (let m = 0; m < 12; m++) {
      const x = (m / 12) * width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let p = 1; p < 6; p++) {
      const y = (p / 6) * height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  });

  // Ecliptic: a dashed sine across the globe, tilted 23.4°.
  draw((ctx, isGlow) => {
    ctx.strokeStyle = isGlow ? "rgba(246,212,138,0.9)" : "rgba(240,206,140,0.9)";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    for (let x = 0; x <= width; x += 4) {
      const y = height / 2 - Math.sin((x / width) * Math.PI * 2) * (23.4 / 180) * height;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // Stars, some joined into small figures.
  const stars: [number, number, number][] = [];
  for (let i = 0; i < 240; i++) {
    const y = height * (0.08 + rand() * 0.84);
    stars.push([rand() * width, y, Math.pow(rand(), 3) * 2.6 + 0.6]);
  }
  draw((ctx, isGlow) => {
    ctx.strokeStyle = isGlow ? "rgba(243,227,189,0.35)" : "rgba(243,227,189,0.3)";
    ctx.lineWidth = 1;
    const r2 = seededRandom(seed + 7);
    for (let f = 0; f < 18; f++) {
      let [x, y] = stars[Math.floor(r2() * stars.length)];
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 2 + Math.floor(r2() * 3);
      for (let s = 0; s < steps; s++) {
        x += (r2() - 0.5) * 90;
        y += (r2() - 0.5) * 60;
        ctx.lineTo(x, y);
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
    for (const [x, y, s] of stars) {
      ctx.fillStyle = isGlow ? `rgba(255,236,190,${0.4 + s * 0.2})` : `rgba(246,226,176,${0.55 + s * 0.15})`;
      ctx.beginPath();
      ctx.arc(x, y, s, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return { map: toTexture(base.canvas), emissiveMap: toTexture(glow.canvas) };
}

/**
 * A soft, irregular cloud puff (alpha in the red channel) for nebula sprites.
 * Falls to zero at the edges so rotated sprites never show a square border.
 */
export function createCloudTexture(seed: number, size = 128) {
  const data = new Uint8Array(size * size * 4);
  const { fbm } = createNoise(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5;
      const v = y / size - 0.5;
      const r = Math.sqrt(u * u + v * v) * 2;
      const falloff = clamp(1 - r, 0, 1);
      const n = fbm(x / 22, y / 22, 5);
      const val = clamp(Math.pow(falloff, 1.6) * (n * 1.5 - 0.2), 0, 1);
      const i = (y * size + x) * 4;
      const byte = Math.round(val * 255);
      data[i] = byte;
      data[i + 1] = byte;
      data[i + 2] = byte;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
