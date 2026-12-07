"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import { explorer, explorerHand, heightAt, type Explorer } from "@/explore/planets/core/runtime";
import { RUN_SPEED, WALK_SPEED } from "@/explore/planets/core/ExplorerController";

// ─── The explorer ────────────────────────────────────────────────────────────
// An original character for this universe: a small traveller with a big soft
// head, honey hair swept in locks with a curl on top, a painted face, an ivory
// tunic embroidered at the hem, a belt, boots — and a cape of night sky: one
// cloth, deep blue strewn with twinkling stars and a gold-threaded
// constellation, hemmed in gold with a scalloped edge, lined in dusk blue.
// The cape hangs from the shoulders under a star-clasped collar; it streams
// back when running, spreads in the air and sways as you turn, and in flight
// opens into wings — the traveller leans into the wind, arms out, the cloth
// spread wide between them, beating on each wingbeat and rippling in the
// glide. It is kept clear of the body, arms and legs every frame, so it never
// passes through them. Warm light catches every edge (a rim light, like walking into the
// sun). Simple shapes, animated by code — no imported models.

/** The cape's cloth: columns across, rows down. */
const CAPE_COLS = 18;
const CAPE_ROWS = 14;
/** Where the cape hangs from (under the collar), how long it is, and how far round the back it reaches. */
const CAPE_TOP = 0.87;
const CAPE_LEN = 0.66;
const CAPE_R_TOP = 0.168;
const CAPE_FLARE = 0.15;
const CAPE_SPAN = 1.02;
/** Flying: how far the cape spreads either side (its wingtips), and where the body pivots as it leans into the wind (the chest). */
const WING_SPAN = 0.8;
const PIVOT = 0.68;
/** A wingbeat: up, then a hard stroke down (seconds). */
const BEAT = 0.55;

/** A traveller's colours. `cape` runs top → middle → hem. */
export type Palette = {
  cape: [string, string, string];
  hem: string;
  hair: string;
  hairGlow: string;
  mantle: string;
  mantleGlow: string;
  tunic: string;
  legs: string;
  rim: string;
  /** The cape's lining (inside), its stars, and the boots. */
  lining?: string;
  stars?: string;
  boots?: string;
};

/** The explorer's own: a cape of night sky (deep blue, stars, gold thread), honey hair. */
export const TRAVELLER: Palette = {
  cape: ["#0d1640", "#1b2f7a", "#2f56b8"],
  hem: "#f2c873",
  hair: "#e0a866",
  hairGlow: "#5a3410",
  mantle: "#18265e",
  mantleGlow: "#060c2a",
  tunic: "#f3e6cf",
  legs: "#25264a",
  rim: "#ffc98a",
  lining: "#3c5fb4",
  stars: "#fff4d6",
  boots: "#6a4630",
};

// ─── Textures (drawn once per traveller) ─────────────────────────────────────

/** A small seeded random, so every traveller's sky is the same each visit. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** The cape's outline: straight across the top, sides, and a hem of soft scallops. */
function capeOutline(ctx: CanvasRenderingContext2D, W: number, H: number, inset = 0) {
  const scallops = 5;
  const hemTop = H * 0.86;
  ctx.beginPath();
  ctx.moveTo(inset, 0);
  ctx.lineTo(W - inset, 0);
  ctx.lineTo(W - inset, hemTop - inset);
  for (let i = scallops - 1; i >= 0; i--) {
    const x0 = (W * (i + 1)) / scallops;
    const x1 = (W * i) / scallops;
    const mid = (x0 + x1) / 2;
    ctx.quadraticCurveTo(x0 - (x0 - mid) * 0.15, H - 4 - inset, mid, H - 6 - inset);
    ctx.quadraticCurveTo(x1 + (mid - x1) * 0.15, H - 4 - inset, i === 0 ? x1 + inset : x1, hemTop - inset);
  }
  ctx.closePath();
}

/** Four-pointed sparkle. */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** The cape: outside (night sky), its glow (the stars, the gold thread), and the lining. */
function capeTextures(P: Palette) {
  const W = 512;
  const H = 512;
  const make = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return [c, c.getContext("2d")!] as const;
  };
  const [outC, o] = make();
  const [glowC, g] = make();
  const [linC, l] = make();
  const rand = seeded(7);
  const stars = P.stars ?? "#fff4d6";

  // ── Outside: a deep sky, brighter toward the hem, with soft drifting nebulae.
  o.save();
  capeOutline(o, W, H);
  o.clip();
  const sky = o.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, P.cape[0]);
  sky.addColorStop(0.55, P.cape[1]);
  sky.addColorStop(1, P.cape[2]);
  o.fillStyle = sky;
  o.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    const x = rand() * W;
    const y = H * (0.25 + rand() * 0.6);
    const r = 60 + rand() * 120;
    const neb = o.createRadialGradient(x, y, 0, x, y, r);
    const hue = i % 3 === 0 ? "150, 110, 230" : i % 3 === 1 ? "90, 170, 255" : "120, 90, 200";
    neb.addColorStop(0, `rgba(${hue}, 0.22)`);
    neb.addColorStop(1, `rgba(${hue}, 0)`);
    o.fillStyle = neb;
    o.fillRect(0, 0, W, H);
  }
  // A darker fold every so often, so the cloth reads as cloth.
  for (let i = 1; i < 6; i++) {
    const x = (W * i) / 6 + (rand() - 0.5) * 20;
    const fold = o.createLinearGradient(x - 26, 0, x + 26, 0);
    fold.addColorStop(0, "rgba(5, 8, 30, 0)");
    fold.addColorStop(0.5, "rgba(5, 8, 30, 0.22)");
    fold.addColorStop(1, "rgba(5, 8, 30, 0)");
    o.fillStyle = fold;
    o.fillRect(x - 26, H * 0.15, 52, H);
  }
  o.restore();

  // Glow map: black, with the stars and thread lit.
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);

  // ── Stars: dust, small stars, a few sparkles (drawn on the cloth and in the glow).
  const inside = (x: number, y: number) => y < H * 0.84 && x > 10 && x < W - 10;
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = rand() * H * 0.86;
    if (!inside(x, y)) continue;
    const big = rand();
    const r = big > 0.97 ? 2.4 : big > 0.85 ? 1.5 : 0.8;
    const a = 0.45 + rand() * 0.55;
    for (const ctx of [o, g]) {
      ctx.fillStyle = ctx === o ? `rgba(255, 246, 220, ${a})` : `rgba(255, 240, 210, ${a * (r > 1 ? 1 : 0.6)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const sparkles: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) sparkles.push([30 + rand() * (W - 60), 30 + rand() * (H * 0.78), 5 + rand() * 7]);
  for (const ctx of [o, g]) {
    ctx.fillStyle = stars;
    for (const [x, y, r] of sparkles) sparkle(ctx, x, y, r);
  }
  // A constellation across the back, threaded in gold.
  const cons: [number, number][] = [
    [150, 120],
    [205, 96],
    [262, 132],
    [318, 110],
    [366, 168],
    [300, 214],
    [236, 232],
  ];
  const links: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 2],
  ];
  for (const ctx of [o, g]) {
    ctx.strokeStyle = ctx === o ? "rgba(242, 200, 115, 0.85)" : "rgba(255, 200, 120, 0.55)";
    ctx.lineWidth = 2;
    for (const [p, q] of links) {
      ctx.beginPath();
      ctx.moveTo(cons[p][0], cons[p][1]);
      ctx.lineTo(cons[q][0], cons[q][1]);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff8e2";
    cons.forEach(([x, y], i) => sparkle(ctx, x, y, i === 2 ? 11 : 7));
  }

  // ── The gold hem: a broad band, a fine inner thread, tiny stars along it.
  for (const ctx of [o, g]) {
    ctx.save();
    ctx.strokeStyle = ctx === o ? P.hem : "#7a5a22";
    ctx.lineWidth = 9;
    capeOutline(ctx, W, H, 4);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ctx === o ? "rgba(255, 226, 160, 0.9)" : "#4a3814";
    capeOutline(ctx, W, H, 16);
    ctx.stroke();
    ctx.restore();
  }

  // ── The lining: dusk blue, faint dust, the same hem.
  l.save();
  capeOutline(l, W, H);
  l.clip();
  const lin = l.createLinearGradient(0, 0, 0, H);
  lin.addColorStop(0, new THREE.Color(P.lining ?? P.cape[1]).multiplyScalar(0.7).getStyle());
  lin.addColorStop(1, P.lining ?? P.cape[2]);
  l.fillStyle = lin;
  l.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) {
    l.fillStyle = `rgba(230, 240, 255, ${0.15 + rand() * 0.25})`;
    l.beginPath();
    l.arc(rand() * W, rand() * H, 0.9, 0, Math.PI * 2);
    l.fill();
  }
  l.restore();
  l.strokeStyle = P.hem;
  l.lineWidth = 9;
  capeOutline(l, W, H, 4);
  l.stroke();

  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { outside: tex(outC), glow: tex(glowC), lining: tex(linC) };
}

/** The face, painted: eyes with highlights and lashes, soft brows, blush, a small smile. */
function faceTexture(P: Palette) {
  const W = 256;
  const H = 192;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  const brow = new THREE.Color(P.hair).multiplyScalar(0.62).getStyle();
  for (const s of [-1, 1]) {
    const ex = W / 2 + s * 42;
    const ey = 86;
    // Blush.
    const blush = x.createRadialGradient(ex + s * 18, ey + 34, 0, ex + s * 18, ey + 34, 22);
    blush.addColorStop(0, "rgba(255, 128, 128, 0.42)");
    blush.addColorStop(1, "rgba(255, 128, 128, 0)");
    x.fillStyle = blush;
    x.fillRect(0, 0, W, H);
    // The eye: deep brown, lighter below.
    const iris = x.createLinearGradient(0, ey - 19, 0, ey + 19);
    iris.addColorStop(0, "#1c1220");
    iris.addColorStop(0.6, "#2e1d2c");
    iris.addColorStop(1, "#6a4a5c");
    x.fillStyle = iris;
    x.beginPath();
    x.ellipse(ex, ey, 12.5, 18, 0, 0, Math.PI * 2);
    x.fill();
    // Highlights.
    x.fillStyle = "rgba(255, 255, 255, 0.95)";
    x.beginPath();
    x.arc(ex - s * 4, ey - 7, 4.6, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.arc(ex + s * 4, ey + 7, 2, 0, Math.PI * 2);
    x.fill();
    // Lash line, with a flick at the outer corner.
    x.strokeStyle = "#1a1018";
    x.lineCap = "round";
    x.lineWidth = 3.2;
    x.beginPath();
    x.ellipse(ex, ey + 2, 15, 20, 0, Math.PI * 1.12, Math.PI * 1.88);
    x.stroke();
    x.lineWidth = 2.4;
    x.beginPath();
    x.moveTo(ex + s * 13, ey - 10);
    x.lineTo(ex + s * 19, ey - 15);
    x.stroke();
    // Brow.
    x.strokeStyle = brow;
    x.lineWidth = 3.4;
    x.beginPath();
    x.moveTo(ex - s * 11, ey - 38);
    x.quadraticCurveTo(ex + s * 2, ey - 45, ex + s * 14, ey - 39);
    x.stroke();
  }
  // A small smile.
  x.strokeStyle = "#8a3a40";
  x.lineWidth = 2.6;
  x.beginPath();
  x.moveTo(W / 2 - 9, 140);
  x.quadraticCurveTo(W / 2, 148, W / 2 + 9, 140);
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Hair: strands running down, a sheen across. */
function hairTexture(P: Palette) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const x = c.getContext("2d")!;
  const base = new THREE.Color(P.hair);
  x.fillStyle = base.getStyle();
  x.fillRect(0, 0, 256, 256);
  const rand = seeded(31);
  for (let i = 0; i < 140; i++) {
    const px = rand() * 256;
    const shade = rand() > 0.5 ? base.clone().multiplyScalar(0.78 + rand() * 0.1) : base.clone().lerp(new THREE.Color("#fff0c8"), 0.25 + rand() * 0.2);
    x.strokeStyle = shade.getStyle();
    x.globalAlpha = 0.5;
    x.lineWidth = 1 + rand() * 2.5;
    x.beginPath();
    x.moveTo(px, 0);
    x.bezierCurveTo(px + (rand() - 0.5) * 12, 90, px + (rand() - 0.5) * 12, 170, px + (rand() - 0.5) * 10, 256);
    x.stroke();
  }
  x.globalAlpha = 1;
  const sheen = x.createLinearGradient(0, 0, 0, 256);
  sheen.addColorStop(0.25, "rgba(255, 245, 215, 0)");
  sheen.addColorStop(0.38, "rgba(255, 245, 215, 0.35)");
  sheen.addColorStop(0.5, "rgba(255, 245, 215, 0)");
  x.fillStyle = sheen;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The tunic: ivory folds, an embroidered band at the hem (gold diamonds and a thread above and below). */
function tunicTexture(P: Palette) {
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  x.fillStyle = P.tunic;
  x.fillRect(0, 0, W, H);
  // Soft vertical folds.
  for (let i = 0; i < 16; i++) {
    const fx = (W * i) / 16;
    const fold = x.createLinearGradient(fx, 0, fx + W / 16, 0);
    fold.addColorStop(0, "rgba(120, 90, 60, 0)");
    fold.addColorStop(0.5, "rgba(120, 90, 60, 0.08)");
    fold.addColorStop(1, "rgba(120, 90, 60, 0)");
    x.fillStyle = fold;
    x.fillRect(fx, 0, W / 16, H);
  }
  // The band (v runs bottom → top of the lathe; the canvas is drawn top-down, so the hem is at the bottom).
  const band = H - 46;
  x.fillStyle = new THREE.Color(P.mantle).getStyle();
  x.fillRect(0, band, W, 30);
  x.fillStyle = P.hem;
  x.fillRect(0, band - 3, W, 3);
  x.fillRect(0, band + 30, W, 3);
  for (let i = 0; i < 24; i++) {
    const cx = (W * (i + 0.5)) / 24;
    const cy = band + 15;
    x.beginPath();
    x.moveTo(cx, cy - 9);
    x.lineTo(cx + 7, cy);
    x.lineTo(cx, cy + 9);
    x.lineTo(cx - 7, cy);
    x.closePath();
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A soft round shadow / glow sprite. */
function radialTexture(inner: string, outer: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Warm light on the edges facing away from the camera's view — the walking-into-the-sun glow. */
function withRim<T extends THREE.MeshStandardMaterial>(mat: T, color: string, strength: number, power = 2.6, key = "explorer-rim") {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(color).multiplyScalar(strength) };
    shader.uniforms.uRimPower = { value: power };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor;\nuniform float uRimPower;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n{ float rimF = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), uRimPower); totalEmissiveRadiance += uRimColor * rimF; }",
      );
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** The cape's outside: rim light, and its stars twinkling (each star on its own beat). */
function capeOutsideMaterial(map: THREE.Texture, glow: THREE.Texture, rim: string, time: { value: number }) {
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    emissiveMap: glow,
    emissive: new THREE.Color("#ffe6b8"),
    emissiveIntensity: 1.1,
    roughness: 0.78,
    sheen: 1,
    sheenColor: new THREE.Color("#7f9cff"),
    sheenRoughness: 0.45,
    alphaTest: 0.5,
    side: THREE.FrontSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(rim).multiplyScalar(0.55) };
    shader.uniforms.uTime = time;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor;\nuniform float uTime;")
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec2 cell = floor(vEmissiveMapUv * 64.0);
          float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          totalEmissiveRadiance *= 0.55 + 0.6 * (0.5 + 0.5 * sin(uTime * (1.5 + seed * 2.5) + seed * 6.2831));
          float rimF = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
          totalEmissiveRadiance += uRimColor * rimF;
        }`,
      );
  };
  mat.customProgramCacheKey = () => "explorer-cape";
  return mat;
}

/** One cloth: a grid hanging from the shoulders, round the back. */
function capeGeometry() {
  const cols = CAPE_COLS + 1;
  const rows = CAPE_ROWS + 1;
  const count = cols * rows;
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const across = new Float32Array(count); // −1 (left) … 1 (right)
  const down = new Float32Array(count); // 0 at the shoulders, 1 at the hem
  const index: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const n = j * cols + i;
      across[n] = (i / CAPE_COLS) * 2 - 1;
      down[n] = j / CAPE_ROWS;
      uv[n * 2] = i / CAPE_COLS;
      uv[n * 2 + 1] = 1 - j / CAPE_ROWS;
    }
  }
  for (let j = 0; j < CAPE_ROWS; j++) {
    for (let i = 0; i < CAPE_COLS; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Wound so the front face looks outward (away from the body).
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0.2), 1.2);
  return { geo, across, down };
}

/** The tunic's outline (radius, height), from the hem up to the neck. */
const TUNIC: [number, number][] = [
  [0.001, 0.37],
  [0.215, 0.37],
  [0.228, 0.4],
  [0.222, 0.45],
  [0.2, 0.52],
  [0.178, 0.6],
  [0.165, 0.68],
  [0.16, 0.76],
  [0.152, 0.83],
  [0.11, 0.89],
  [0.06, 0.92],
  [0.001, 0.92],
];

/** How far the body reaches out at a height (the tunic, the collar above it), for keeping the cape clear. */
function bodyRadius(y: number) {
  if (y >= 0.79) return 0.15; // under the collar (which hides the cape's top edge)
  for (let i = 1; i < TUNIC.length - 2; i++) {
    const [r0, y0] = TUNIC[i];
    const [r1, y1] = TUNIC[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return y < 0.37 ? 0.12 : 0.16;
}

const v3 = new THREE.Vector3();
const e3 = new THREE.Euler();

/**
 * A traveller: by default the explorer (moved by the controller, or by a
 * mini-game), or anyone else given their own state (`who`) and colours — a
 * game's opponent, say. `hand` is held in the right hand (a racket);
 * `companion` is the small light at the shoulder (the explorer's own).
 */
export default function ExplorerModel({ who = explorer, palette = TRAVELLER, hand, companion = true }: { who?: Explorer; palette?: Palette; hand?: ReactNode; companion?: boolean } = {}) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const orb = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const handSlot = useRef<THREE.Group>(null);
  const anim = useRef({ phase: 0, t: 0, air: 0, lift: 0, spread: 0, heading: 0, turn: 0, sway: 0, started: false, fly: 0, pitch: 0, bank: 0, flaps: 0, beat: 9, stroke: 0 });

  // The explorer's right hand, for a game to put something in (a racket).
  useEffect(() => {
    if (who !== explorer) return;
    explorerHand.current = handSlot.current;
    return () => {
      if (explorerHand.current === handSlot.current) explorerHand.current = null;
    };
  }, [who]);

  const assets = useMemo(() => {
    const P = palette;
    const RIM = P.rim;
    const time = { value: 0 };
    const capeTex = capeTextures(P);
    const face = faceTexture(P);
    const hairMap = hairTexture(P);
    const tunicMap = tunicTexture(P);
    const tunic = withRim(new THREE.MeshStandardMaterial({ map: tunicMap, roughness: 0.85, emissive: "#3a2a1c", emissiveIntensity: 0.22 }), RIM, 0.7);
    const cloth = withRim(new THREE.MeshStandardMaterial({ color: P.tunic, roughness: 0.85, emissive: "#3a2a1c", emissiveIntensity: 0.22 }), RIM, 0.7);
    const skin = withRim(new THREE.MeshStandardMaterial({ color: "#f6dcc2", roughness: 0.62, emissive: "#5a3a2a", emissiveIntensity: 0.2 }), RIM, 0.6);
    const faceMat = withRim(
      new THREE.MeshStandardMaterial({ map: face, transparent: true, depthWrite: false, roughness: 0.62, emissive: "#5a3a2a", emissiveIntensity: 0.2, polygonOffset: true, polygonOffsetFactor: -2 }),
      RIM,
      0.6,
    );
    const hair = withRim(new THREE.MeshStandardMaterial({ map: hairMap, roughness: 0.55, emissive: P.hairGlow, emissiveIntensity: 0.28 }), RIM, 0.9);
    // The bob is a single shell: both faces drawn (you see its inside past the cheeks).
    const hairSides = withRim(new THREE.MeshStandardMaterial({ map: hairMap, roughness: 0.55, emissive: P.hairGlow, emissiveIntensity: 0.28, side: THREE.DoubleSide }), RIM, 0.9);
    const legs = withRim(new THREE.MeshStandardMaterial({ color: P.legs, roughness: 0.7 }), RIM, 0.45);
    const boots = withRim(new THREE.MeshStandardMaterial({ color: P.boots ?? "#6a4630", roughness: 0.6 }), RIM, 0.5);
    const mantle = withRim(new THREE.MeshPhysicalMaterial({ color: P.mantle, roughness: 0.75, sheen: 1, sheenColor: new THREE.Color(P.lining ?? P.cape[2]), emissive: P.mantleGlow, emissiveIntensity: 0.35 }), RIM, 0.75);
    const gold = withRim(new THREE.MeshStandardMaterial({ color: P.hem, roughness: 0.32, metalness: 0.75, emissive: new THREE.Color(P.hem).multiplyScalar(0.25) }), RIM, 0.5);
    const leather = withRim(new THREE.MeshStandardMaterial({ color: new THREE.Color(P.boots ?? "#6a4630").multiplyScalar(0.8), roughness: 0.55 }), RIM, 0.4);
    const capeOut = capeOutsideMaterial(capeTex.outside, capeTex.glow, RIM, time);
    const capeIn = withRim(new THREE.MeshStandardMaterial({ map: capeTex.lining, roughness: 0.8, alphaTest: 0.5, side: THREE.BackSide, emissive: new THREE.Color(P.lining ?? P.cape[2]).multiplyScalar(0.12) }), RIM, 0.5);
    const starMat = new THREE.MeshBasicMaterial({ color: "#ffe9b0", toneMapped: false });
    const halo = new THREE.SpriteMaterial({ map: radialTexture("rgba(255,214,140,0.95)", "rgba(255,190,110,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const shadowMat = new THREE.MeshBasicMaterial({ map: radialTexture("rgba(30,18,10,0.5)", "rgba(30,18,10,0)"), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

    const lathe = (pts: [number, number][], seg = 32) =>
      new THREE.LatheGeometry(
        pts.map(([r, y]) => new THREE.Vector2(r, y)),
        seg,
      );
    // A lock of hair: a soft teardrop, round at the root, tapering to a point.
    // (Lathe outlines run bottom → top, so the faces look outward.)
    const lock = lathe(
      [
        [0.001, -0.22],
        [0.012, -0.2],
        [0.028, -0.16],
        [0.04, -0.11],
        [0.045, -0.06],
        [0.032, -0.02],
        [0.001, 0],
      ],
      14,
    ); // root at the top (y 0), round near it, tapering to a point below
    // The bob: round the back and sides of the head, open at the face, the ends turning under.
    const bob = new THREE.LatheGeometry(
      (
        [
          [0.2, -0.165],
          [0.236, -0.168],
          [0.258, -0.13],
          [0.266, -0.06],
          [0.262, 0.0],
          [0.252, 0.06],
        ] as [number, number][]
      ).map(([r, y]) => new THREE.Vector2(r, y)),
      36,
      Math.PI + 0.78,
      Math.PI * 2 - 1.56,
    );
    // The tunic's texture runs by height (not by outline point), so its embroidered band sits at the hem.
    const tunicGeo = lathe(TUNIC, 40);
    {
      const pos = tunicGeo.attributes.position;
      const uv = tunicGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - 0.37) / 0.55);
    }
    // The face: a patch of sphere just over the front of the head, painted.
    const faceGeo = new THREE.SphereGeometry(0.2312, 40, 20, Math.PI * 1.5 - Math.PI / 3, (Math.PI * 2) / 3, Math.PI * 0.36, Math.PI * 0.38);
    return {
      time,
      tunic,
      cloth,
      skin,
      faceMat,
      hair,
      hairSides,
      legs,
      boots,
      mantle,
      gold,
      leather,
      capeOut,
      capeIn,
      starMat,
      halo,
      shadowMat,
      textures: [capeTex.outside, capeTex.glow, capeTex.lining, face, hairMap, tunicMap],
      tunicGeo,
      bob,
      shorts: new THREE.CylinderGeometry(0.15, 0.165, 0.12, 24),
      belt: new THREE.TorusGeometry(0.176, 0.022, 10, 40),
      buckle: new THREE.OctahedronGeometry(0.032, 0),
      // The collar over the shoulders, and its gold edge.
      mantleGeo: lathe([
        [0.001, 0.785],
        [0.215, 0.785],
        [0.232, 0.795],
        [0.225, 0.82],
        [0.185, 0.885],
        [0.13, 0.935],
        [0.07, 0.965],
        [0.001, 0.97],
      ]),
      mantleTrim: new THREE.TorusGeometry(0.229, 0.012, 8, 48),
      clasp: new THREE.OctahedronGeometry(0.038, 0),
      leg: new THREE.CapsuleGeometry(0.045, 0.24, 6, 14),
      bootShaft: new THREE.CylinderGeometry(0.056, 0.05, 0.13, 16),
      bootCuff: new THREE.TorusGeometry(0.057, 0.014, 8, 20),
      foot: new THREE.SphereGeometry(0.062, 16, 12),
      sole: new THREE.CylinderGeometry(0.06, 0.062, 0.022, 16),
      sleeve: new THREE.CapsuleGeometry(0.046, 0.17, 6, 14),
      cuff: new THREE.TorusGeometry(0.046, 0.012, 8, 20),
      hand: new THREE.SphereGeometry(0.042, 16, 12),
      headGeo: new THREE.SphereGeometry(0.23, 40, 28),
      faceGeo,
      // Hair: a cap over the top and back, locks, the curl on top.
      hairCap: new THREE.SphereGeometry(0.246, 40, 22, 0, Math.PI * 2, 0, Math.PI * 0.58),
      lock,
      curl: new THREE.TorusGeometry(0.068, 0.026, 12, 28, Math.PI * 1.4),
      star: new THREE.OctahedronGeometry(0.03, 0),
      cape: capeGeometry(),
      orbCore: new THREE.SphereGeometry(0.045, 16, 12),
      ground: new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2),
    };
    // One look per traveller, fixed for its life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      for (const v of Object.values(assets)) if (v && typeof (v as { dispose?: () => void }).dispose === "function") (v as { dispose: () => void }).dispose();
      for (const t of assets.textures) t.dispose();
      assets.cape.geo.dispose();
      assets.halo.map?.dispose();
      assets.shadowMat.map?.dispose();
    },
    [assets],
  );

  // The hair's locks: [position on the head, rotation, scale]. The face looks toward −z.
  const locks = useMemo(() => {
    const out: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = [];
    // The fringe: five locks sweeping across the forehead, the middle ones longest.
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) / 2; // −1 … 1
      const ang = t * 0.95;
      out.push({
        p: [Math.sin(ang) * 0.2, 0.17 - Math.abs(t) * 0.025, -Math.cos(ang) * 0.2],
        r: [0.34 + (1 - Math.abs(t)) * 0.12, -ang * 0.9, t * 0.55 + 0.25],
        s: [1.45, 0.62 + (1 - Math.abs(t)) * 0.14, 0.5],
      });
    }
    // Side locks, framing the face.
    for (const s of [-1, 1]) {
      out.push({ p: [s * 0.19, 0.07, -0.13], r: [0.12, s * 0.6, s * 0.1], s: [1.25, 1.0, 0.55] });
    }
    return out;
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const a = anim.current;
    a.t += dt;
    const e = who;
    const g = root.current;
    if (!g || !body.current) return;
    assets.time.value = a.t;

    g.position.set(e.x, e.y, e.z);
    g.rotation.y = e.heading;
    const vanish = 1 - e.fade;
    g.visible = vanish > 0.01;
    g.scale.setScalar(Math.max(0.001, vanish));

    const run = Math.min(1, e.speed / RUN_SPEED);
    const move = Math.min(1, e.speed / WALK_SPEED);
    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    a.air += ((e.grounded ? 0 : 1) - a.air) * k(10);
    a.phase += e.speed * dt * 2.6;
    const swing = Math.sin(a.phase) * (0.4 + run * 0.4) * move * (1 - a.air);

    // How fast they're turning (for the cape's sway): wrapped, smoothed.
    if (!a.started) {
      a.heading = e.heading;
      a.started = true;
    }
    let dh = e.heading - a.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.heading = e.heading;
    a.turn += (dh / Math.max(dt, 1e-3) - a.turn) * k(6);
    a.sway += (THREE.MathUtils.clamp(-a.turn * 0.12, -0.6, 0.6) - a.sway) * k(4);

    // Flying: lean into the wind (more in a dive, less climbing), bank into turns, beat the wings.
    a.fly += ((e.flying ? 1 : 0) - a.fly) * k(e.flying ? 4 : 3.2);
    const fly = a.fly;
    if (e.flaps !== a.flaps) {
      a.flaps = e.flaps;
      a.beat = 0;
    }
    a.beat += dt;
    const dive = THREE.MathUtils.clamp((e.speed - 8.6) / 5, 0, 1);
    const climb = THREE.MathUtils.clamp(e.vy / 4.8, 0, 1);
    a.pitch += (-(1.02 + dive * 0.3 - climb * 0.42) * fly - a.pitch) * k(5);
    a.bank += (THREE.MathUtils.clamp(a.turn * 0.24, -0.65, 0.65) * fly - a.bank) * k(4);
    // The wings' stroke: +1 raised, −1 swept down. A wingbeat; steady beats while rising; a slow sway in the glide.
    let stroke = Math.sin(a.t * 2.1) * 0.08;
    if (a.beat < BEAT) {
      const q = a.beat / BEAT;
      stroke += Math.sin(q * Math.PI * 2) * (q < 0.5 ? 0.9 : 1.15);
    } else stroke += Math.sin(a.t * 12.5) * 0.6 * climb;
    a.stroke += (stroke * fly - a.stroke) * k(18);

    // Legs: stride while walking, tuck in the air, trail behind in flight.
    if (legL.current && legR.current) {
      legL.current.rotation.x = swing - a.air * (1 - fly) * 0.5 - fly * (0.3 + Math.sin(a.t * 3.1) * 0.05);
      legR.current.rotation.x = -swing + a.air * (1 - fly) * 0.2 - fly * (0.12 + Math.sin(a.t * 3.1 + 1.3) * 0.05);
    }
    // Arms: swing against the legs; out a little in the air; spread wide as the wings' leading edge in flight,
    // beating with them; the right one reaches to interact. (A turn about z lifts the left arm (−x) out with a
    // negative angle, the right with a positive; a turn about y sweeps them back, which in flight is up.)
    if (armL.current && armR.current) {
      const out = 0.2 + a.air * (1 - fly) * 0.8 + fly * 1.32;
      const sweep = fly * (0.12 + a.stroke * 0.55);
      armL.current.rotation.set(-swing * 0.8 * (1 - fly), sweep, -out);
      // Reaching: forward and a little up (the face looks toward −z, so a positive turn about x).
      armR.current.rotation.set(swing * 0.8 * (1 - fly) + e.reach * 2.1, -sweep, out);
    }
    // Body: a bob in step, a lean into speed, breathing at rest, a squash on landing — in flight, leaning into
    // the wind about the chest and banking about the way it's going.
    const bob = Math.abs(Math.sin(a.phase)) * 0.045 * move * (1 - a.air);
    const breathe = Math.sin(a.t * 2.2) * 0.012 * (1 - move);
    body.current.rotation.order = "ZXY";
    body.current.rotation.set((-run * 0.16 + a.air * 0.1) * (1 - fly) + a.pitch, 0, a.bank);
    v3.set(0, PIVOT, 0).applyEuler(body.current.rotation);
    body.current.position.set(-v3.x, PIVOT - v3.y + bob, -v3.z);
    const squash = e.landed * 0.15;
    body.current.scale.set(1 + squash * 0.6, 1 - squash + breathe, 1 + squash * 0.6);
    if (head.current) {
      // In flight the head lifts to look where it's going.
      head.current.rotation.x = (run * 0.12 - a.air * 0.12) * (1 - fly) - a.pitch * 0.72 + Math.sin(a.t * 1.3) * 0.02 * (1 - move);
      head.current.rotation.z = Math.sin(a.phase * 0.5) * 0.04 * move - a.bank * 0.3;
    }

    // ── The cape: hangs round the back, streams back with speed, spreads in the air, sways on turns ──
    a.lift += (run * 0.9 + move * 0.25 - a.lift) * k(5);
    a.spread += (a.air * (1 - fly) - a.spread) * k(a.air > a.spread ? 6 : 3);
    const { geo, across, down } = assets.cape;
    const arr = (geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    // What the cape mustn't pass through: the hands and elbows, the knees and feet (body space).
    const limbs: [number, number, number, number][] = [];
    const limb = (grp: THREE.Group | null, ox: number, oy: number, ly: number, r: number) => {
      if (!grp) return;
      e3.copy(grp.rotation);
      v3.set(0, ly, 0).applyEuler(e3);
      limbs.push([ox + v3.x, oy + v3.y, v3.z, r]);
    };
    limb(armL.current, -0.17, 0.8, -0.14, 0.07);
    limb(armL.current, -0.17, 0.8, -0.27, 0.07);
    limb(armR.current, 0.17, 0.8, -0.14, 0.07);
    limb(armR.current, 0.17, 0.8, -0.27, 0.07);
    limb(legL.current, -0.075, 0.42, -0.2, 0.075);
    limb(legL.current, -0.075, 0.42, -0.36, 0.08);
    limb(legR.current, 0.075, 0.42, -0.2, 0.075);
    limb(legR.current, 0.075, 0.42, -0.36, 0.08);
    // The elbows and hands spread wide in flight: the cloth must clear them all along.
    limb(armL.current, -0.17, 0.8, -0.2, 0.07);
    limb(armR.current, 0.17, 0.8, -0.2, 0.07);
    const back = (a.lift * 0.95 + a.spread * 0.55) * (1 - fly); // how far the lower cape swings back (radians at the hem)
    const flutterAmp = 0.03 + a.lift * 0.07 + a.spread * 0.05;
    const flutterRate = 3 + a.lift * 6;
    for (let n = 0; n < across.length; n++) {
      const u = across[n];
      const v = down[n];
      // Rest: a cone section round the back, wider toward the hem.
      const theta = u * (CAPE_SPAN + v * 0.42 + a.spread * 0.5 * v) + a.sway * v * v;
      const r = CAPE_R_TOP + CAPE_FLARE * Math.pow(v, 0.85) + a.spread * 0.1 * v;
      let x = Math.sin(theta) * r;
      let z = Math.cos(theta) * r;
      // Swing back from the shoulders (more toward the hem), with a ripple running down.
      const bend = back * Math.pow(v, 1.25) + Math.sin(a.t * flutterRate - v * 5.2 + u * 2.4) * flutterAmp * v;
      const len = v * CAPE_LEN;
      let y = CAPE_TOP - Math.cos(bend) * len;
      z += Math.sin(bend) * len * (0.55 + 0.45 * Math.cos(theta));
      // A gentle billow across, so the cloth isn't a flat shell.
      z += Math.sin(u * Math.PI * 2.5 + a.t * 0.8) * 0.008 * v;
      if (fly > 0.001) {
        // The wing: the top still at the collar, the sides opening out wide (toward the hands, then the
        // wingtips), the cloth trailing back down the body (behind it, in flight) and filled by the air
        // from below (its back, now facing up, billows out), beating with the arms and rippling at the hem.
        const open = 1 - (1 - v) * (1 - v);
        const ws = Math.abs(u);
        const wx = u * (CAPE_R_TOP * 0.95 + (WING_SPAN - CAPE_R_TOP) * open);
        const wy = CAPE_TOP - v * CAPE_LEN * 0.92 + ws * ws * open * 0.1;
        let wz = CAPE_R_TOP + 0.04 + 0.13 * v * (1 - u * u) + 0.05 * open * ws;
        wz += a.stroke * 0.32 * Math.pow(ws, 1.4) * (0.4 + 0.6 * open);
        wz += Math.sin(a.t * (7 + dive * 6) - v * 6 + u * 1.7) * (0.012 + dive * 0.02) * v;
        x += (wx - x) * fly;
        y += (wy - y) * fly;
        z += (wz - z) * fly;
      }
      // Keep clear of the body…
      const rad = Math.hypot(x, z);
      const want = bodyRadius(y) + 0.022;
      if (rad < want && rad > 1e-5) {
        x *= want / rad;
        z *= want / rad;
      }
      // …and of the arms and legs.
      for (const [cx, cy, cz, cr] of limbs) {
        const dx = x - cx;
        const dy = y - cy;
        const dz = z - cz;
        const d = Math.hypot(dx, dy, dz);
        if (d < cr && d > 1e-5) {
          const push = cr / d;
          x = cx + dx * push;
          y = cy + dy * push;
          z = cz + dz * push;
        }
      }
      arr[n * 3] = x;
      arr[n * 3 + 1] = y;
      arr[n * 3 + 2] = z;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();

    // The companion light bobs at the shoulder (in flight, above the wing).
    if (orb.current) {
      orb.current.position.set(0.36 + Math.sin(a.t * 0.9) * 0.05 - fly * 0.1, 1.25 + Math.sin(a.t * 1.7) * 0.07 + fly * 0.12, 0.12 + Math.cos(a.t * 0.9) * 0.05 + fly * 0.2);
    }

    // The shadow stays on the ground, smaller and fainter the higher the jump.
    if (shadow.current) {
      const ground = e.floor ?? heightAt(e.x, e.z);
      const h = e.y - ground;
      shadow.current.position.set(e.x, ground + 0.02, e.z);
      shadow.current.scale.setScalar(Math.max(0.35, 1 - h * 0.18) * vanish);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0.15, 1 - h * 0.25) * vanish;
    }
  });

  const A = assets;
  const leg = (x: number, grp: RefObject<THREE.Group | null>) => (
    <group ref={grp} position={[x, 0.42, 0]}>
      <mesh geometry={A.leg} material={A.legs} position={[0, -0.16, 0]} />
      <mesh geometry={A.bootShaft} material={A.boots} position={[0, -0.32, 0]} />
      <mesh geometry={A.bootCuff} material={A.leather} position={[0, -0.255, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={A.foot} material={A.boots} position={[0, -0.385, -0.035]} scale={[0.92, 0.62, 1.42]} />
      <mesh geometry={A.sole} material={A.leather} position={[0, -0.415, -0.035]} scale={[0.95, 1, 1.42]} />
    </group>
  );
  const arm = (x: number, grp: RefObject<THREE.Group | null>, children?: ReactNode) => (
    <group ref={grp} position={[x, 0.8, 0]}>
      <mesh geometry={A.sleeve} material={A.cloth} position={[0, -0.12, 0]} />
      <mesh geometry={A.cuff} material={A.gold} position={[0, -0.225, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={A.hand} material={A.skin} position={[0, -0.27, 0]} />
      {children}
    </group>
  );
  return (
    <>
      <group ref={root}>
        <group ref={body}>
          {/* Legs and boots (the face, and so the toes, look toward −z) */}
          {leg(-0.075, legL)}
          {leg(0.075, legR)}
          {/* Shorts, the embroidered tunic, the belt and its star buckle, the collar and its clasp */}
          <mesh geometry={A.shorts} material={A.cloth} position={[0, 0.41, 0]} />
          <mesh geometry={A.tunicGeo} material={A.tunic} />
          <mesh geometry={A.belt} material={A.leather} position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <mesh geometry={A.buckle} material={A.gold} position={[0, 0.6, -0.188]} scale={[1, 1, 0.5]} />
          <mesh geometry={A.mantleGeo} material={A.mantle} />
          <mesh geometry={A.mantleTrim} material={A.gold} position={[0, 0.79, 0]} rotation={[Math.PI / 2, 0, 0]} />
          <mesh geometry={A.clasp} material={A.gold} position={[0, 0.86, -0.203]} scale={[1, 1, 0.55]} />
          {/* Arms */}
          {arm(-0.17, armL)}
          {arm(
            0.17,
            armR,
            <group ref={handSlot} position={[0, -0.27, 0]}>
              {hand}
            </group>,
          )}
          {/* Head: the painted face, hair (cap, locks, the curl on top) and a star pinned in it */}
          <group ref={head} position={[0, 1.1, 0]}>
            <mesh geometry={A.headGeo} material={A.skin} scale={[1, 0.97, 1]} />
            <mesh geometry={A.faceGeo} material={A.faceMat} scale={[1, 0.97, 1]} renderOrder={1} />
            <mesh geometry={A.hairCap} material={A.hair} rotation={[0.46, 0, 0]} />
            {locks.map((l, i) => (
              <mesh key={i} geometry={A.lock} material={A.hair} position={l.p} rotation={l.r} scale={l.s} />
            ))}
            <mesh geometry={A.bob} material={A.hairSides} />
            <mesh geometry={A.curl} material={A.hair} position={[0.02, 0.275, 0.02]} rotation={[0, Math.PI / 4, 0.5]} />
            <mesh geometry={A.star} material={A.starMat} position={[0.2, 0.11, -0.1]} rotation={[0, 0, 0.4]} />
          </group>
          {/* The cape: its outside and its lining (one cloth, two faces) */}
          <mesh geometry={A.cape.geo} material={A.capeOut} frustumCulled={false} />
          <mesh geometry={A.cape.geo} material={A.capeIn} frustumCulled={false} />
        </group>
        {/* The companion light */}
        {companion && (
          <group ref={orb}>
            <mesh geometry={A.orbCore} material={A.starMat} />
            <sprite material={A.halo} scale={0.5} />
          </group>
        )}
      </group>
      <mesh ref={shadow} geometry={A.ground} material={A.shadowMat} renderOrder={-1} />
    </>
  );
}
