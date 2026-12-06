"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { NOISE_GLSL } from "@/explore/planets/core/ground";
import { SURFACE_ORIGIN, addCollider } from "@/explore/planets/core/runtime";
import { BRIDGES, BRIDGE_HALF, PADS, bridgeY, onBridge, type Pad } from "@/explore/planets/steam/layout";
import { BED, LANTERN_SIDE, MOUTH, bridgeLanterns, bridgePoint, span } from "@/explore/planets/steam/scenery";

// ─── The archive's stonework ─────────────────────────────────────────────────
// The platforms and bridges of the Steam Planet, in worked stone: each
// platform's floor tiled in rings round an inlaid compass star, a garden bed
// round its rim (paved through where a bridge comes in), a coping of kerb
// stones, a gold trim, and coursed blocks down its side to the rock it
// stands on — strata of pale stone, mossy under the rim, hazing toward a
// point in the cloud below. The bridges are flagged in running bond between
// balustrades. Everything is painted in its shader from where it is (no
// image textures), so it holds up close and far.

const FASCIA = 0.7; // how deep a platform's carved side is, under its floor
const DECK = 0.45; // a bridge's thickness
const TUCK = 0.3; // how far a bridge's deck runs in under a platform's rim

type Bridge = (typeof BRIDGES)[number];

/** A bridge's floor height this far along it. */
const deckY = (br: Bridge, s: number) => bridgeY(br, s, Math.hypot(br[1].x - br[0].x, br[1].z - br[0].z));

/** Where along a bridge its deck is drawn: tucked a little under each rim, and the heights there. */
function deckRows(br: Bridge) {
  const { s0, s1 } = span(br);
  return [s0 - TUCK, s0, s1, s1 + TUCK].map((s) => ({ s, y: deckY(br, s) }));
}

/** A strip of quads: rows of [left, right] points, with uv per point and one normal for all. */
function strip(rows: [THREE.Vector3, THREE.Vector3][], uvs: [number, number][][], normal: THREE.Vector3) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  rows.forEach(([l, r], i) => {
    pos.push(l.x, l.y, l.z, r.x, r.y, r.z);
    nor.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z);
    uv.push(...uvs[i][0], ...uvs[i][1]);
    if (i > 0) {
      const o = (i - 1) * 2;
      index.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Joins geometries that share position, normal and uv (and colour, if all have it); indexed, if all are. */
function join(parts: THREE.BufferGeometry[]) {
  const indexed = parts.every((p) => p.index);
  const flat = parts.map((p) => (p.index && !indexed ? p.toNonIndexed() : p));
  const keep = new Set(["position", "normal", "uv", ...(flat.every((p) => p.attributes.color) ? ["color"] : [])]);
  for (const p of flat) for (const name of Object.keys(p.attributes)) if (!keep.has(name)) p.deleteAttribute(name);
  const g = mergeGeometries(flat, false)!;
  for (const p of new Set([...parts, ...flat])) p.dispose();
  return g;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const P = (br: Bridge, s: number, v: number, y: number) => {
  const p = bridgePoint(br, s, v);
  return v3(p.x, y, p.z);
};

/** The walking surfaces: each platform's floor, and each bridge's deck (just under the floor where they overlap). */
function floorGeometry() {
  const parts: THREE.BufferGeometry[] = PADS.map((p) => new THREE.CircleGeometry(p.r, 160).rotateX(-Math.PI / 2).translate(p.x, p.y, p.z));
  for (const br of BRIDGES) {
    const rows = deckRows(br);
    parts.push(
      strip(
        rows.map(({ s, y }) => [P(br, s, BRIDGE_HALF, y - 0.006), P(br, s, -BRIDGE_HALF, y - 0.006)]),
        rows.map(({ s }) => [
          [s, BRIDGE_HALF],
          [s, -BRIDGE_HALF],
        ]),
        v3(0, 1, 0),
      ),
    );
  }
  return join(parts);
}

/** The carved sides: each platform's rim (uv: metres round, metres down) and each bridge's sides and underside. */
function sideGeometry() {
  const parts: THREE.BufferGeometry[] = PADS.map((p) => {
    const g = new THREE.CylinderGeometry(p.r + 0.02, p.r - 0.03, FASCIA, 160, 1, true).translate(p.x, p.y - FASCIA / 2 - 0.004, p.z);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * p.r, (1 - uv.getY(i)) * FASCIA);
    return g;
  });
  for (const br of BRIDGES) {
    const rows = deckRows(br);
    const dx = (br[1].x - br[0].x) / Math.hypot(br[1].x - br[0].x, br[1].z - br[0].z);
    const dz = (br[1].z - br[0].z) / Math.hypot(br[1].x - br[0].x, br[1].z - br[0].z);
    for (const side of [1, -1]) {
      const v = side * BRIDGE_HALF;
      parts.push(
        strip(
          // (Wound to face outward: bottom first on the left side, top first on the right.)
          rows.map(({ s, y }) => (side > 0 ? [P(br, s, v, y - DECK), P(br, s, v, y - 0.006)] : [P(br, s, v, y - 0.006), P(br, s, v, y - DECK)])),
          rows.map(({ s }) => (side > 0 ? [[s, DECK], [s, 0]] : [[s, 0], [s, DECK]])),
          v3(-dz * side, 0, dx * side),
        ),
      );
    }
    parts.push(
      strip(
        rows.map(({ s, y }) => [P(br, s, -BRIDGE_HALF, y - DECK), P(br, s, BRIDGE_HALF, y - DECK)]),
        rows.map(({ s }) => [
          [s, 1.2],
          [s, 1.2 + BRIDGE_HALF * 2],
        ]),
        v3(0, -1, 0),
      ),
    );
  }
  return join(parts);
}

/** A thin gold band round each platform's rim, top and foot of its carved side. */
function trimGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of PADS) {
    parts.push(new THREE.TorusGeometry(p.r + 0.025, 0.045, 6, 180).rotateX(Math.PI / 2).translate(p.x, p.y - 0.02, p.z));
    parts.push(new THREE.TorusGeometry(p.r - 0.025, 0.035, 6, 180).rotateX(Math.PI / 2).translate(p.x, p.y - FASCIA, p.z));
  }
  return join(parts);
}

/**
 * The rock a platform stands on (in planet coordinates): its top flat under
 * the rim, rounded and craggy below, tapering to a point; banded in strata,
 * mossy just under the rim, hazier and bluer toward the tip.
 */
function rockGeometry(p: Pad, phase: number) {
  // Shared vertices (so it shades smooth, not in facets).
  const ico = new THREE.IcosahedronGeometry(1, 5);
  ico.deleteAttribute("normal");
  ico.deleteAttribute("uv");
  const g = mergeVertices(ico, 1e-4);
  ico.dispose();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const light = new THREE.Color("#e9dfcf");
  const mid = new THREE.Color("#b3afc9");
  const dark = new THREE.Color("#7c7ba6");
  const tip = new THREE.Color("#6d76ad");
  const moss = new THREE.Color("#76905a");
  const soil = new THREE.Color("#5b4a3e");
  const c = new THREE.Color();
  const depth = p.r * 0.82;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const w = 1 + Math.sin(x * 4.1 + z * 2.3 + phase) * 0.05 + Math.cos(z * 5.2 - y * 3.1 + phase) * 0.04 + Math.sin(y * 9 + x * 3) * 0.015;
    if (y > 0) y *= 0.03;
    else y *= 1.05 + Math.sin(x * 3.3 + z * 1.7 + phase) * 0.22 + Math.cos(z * 2.1 - phase) * 0.1;
    const taper = y < 0 ? 1 - Math.min(0.55, -y * 0.45) : 1;
    pos.setXYZ(i, p.x + x * w * taper * p.r * 0.99, p.y - FASCIA + y * depth, p.z + z * w * taper * p.r * 0.99);
    // Strata: bands of lighter and darker stone, wavering.
    const band = Math.sin(y * 11 + Math.sin(x * 2.5 + phase) * 1.1 + Math.cos(z * 3.1) * 0.6) * 0.5 + 0.5;
    const fine = Math.sin(y * 37 + x * 5) * 0.5 + 0.5;
    c.copy(mid).lerp(light, band * 0.75).lerp(dark, (1 - band) * 0.35 + fine * 0.08);
    // Bluer, hazier toward the tip.
    c.lerp(tip, THREE.MathUtils.smoothstep(-y, 0.35, 1.25) * 0.7);
    // Soil and moss just under the rim.
    c.lerp(moss, (1 - THREE.MathUtils.smoothstep(-y, 0.02, 0.16)) * 0.65);
    c.lerp(soil, (1 - THREE.MathUtils.smoothstep(-y, 0.0, 0.05)) * 0.6);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// GLSL for the pads and the bridges, as constants (the layout never changes).
const vec4s = (name: string, items: number[][]) => `const vec4 ${name}[${items.length}] = vec4[${items.length}](${items.map((v) => `vec4(${v.map((n) => n.toFixed(3)).join(", ")})`).join(", ")});`;
const LAYOUT_GLSL = /* glsl */ `
  const int PADN = ${PADS.length};
  ${vec4s("PADS_", PADS.map((p) => [p.x, p.z, p.r, p.y]))}
  const int BRN = ${BRIDGES.length};
  ${vec4s("BRS", BRIDGES.map(([a, b]) => [a.x, a.z, b.x, b.z]))}
  const float HALF = ${BRIDGE_HALF.toFixed(3)};
  const float BED_IN = ${BED.inner.toFixed(3)};
  const float BED_OUT = ${BED.outer.toFixed(3)};
  const float MOUTH = ${MOUTH.toFixed(3)};
`;

const FLOOR_GLSL = /* glsl */ `
  varying vec3 vPlanet;
  uniform vec3 uCamP;
  uniform vec3 uStoneA, uStoneB, uWarm, uMortar, uKerb, uSlate, uStarA, uStarB, uBrass, uFloor, uLawn, uLichen, uInlayCol;
  float gInlay = 0.0;
  ${NOISE_GLSL}
  ${LAYOUT_GLSL}

  // A stone's face: its own shade, a fine grain, lichen in broad patches, darker toward its worn edges.
  vec3 stoneFace(float h, vec2 p, float edge) {
    vec3 c = mix(uStoneA, uStoneB, h);
    c *= 0.87 + 0.17 * gNoise(p * 6.0) + 0.06 * gNoise(p * 21.0);
    c = mix(c, c * uLichen, smoothstep(0.56, 0.8, gFbm(p * 0.33)) * 0.5);
    return c * mix(0.7, 1.0, smoothstep(0.01, 0.11, edge));
  }
  vec3 joint(vec3 stone, float edge) {
    return mix(uMortar * (0.85 + 0.3 * gNoise(vPlanet.xz * 9.0)), stone, smoothstep(0.014, 0.034, edge));
  }

  // The compass star inlaid at a platform's middle: eight points (the four main ones longer), each
  // split light and dark, outlined in brass, on dark slate, in a brass ring.
  vec3 medallion(vec2 q, float rr, float M) {
    float u = (atan(q.y, q.x) / 6.2831853) * 8.0;
    float f = fract(u);
    float t = abs(f - 0.5) * 2.0;
    float longer = mod(floor(u + 0.5), 2.0) < 0.5 ? 1.0 : 0.66;
    float rb = M * 0.92 * (0.3 + 0.7 * pow(t, 1.7) * longer);
    vec3 slate = uSlate * (0.85 + 0.2 * gNoise(q * 5.0) + 0.08 * gNoise(q * 19.0));
    vec3 star = (f < 0.5 ? uStarA : uStarB) * (0.92 + 0.1 * gNoise(q * 8.0));
    vec3 c = rr < rb ? star : slate;
    // Brass: the star's outline, its centre lines, and the rings round it.
    float outline = abs(rr - rb) * mix(1.0, 0.45, t);
    float centre = min(f, 1.0 - f) * 0.785 * rr;
    float line = min(outline, rr < rb ? centre : 1.0);
    line = min(line, abs(rr - M * 0.97));
    c = mix(uBrass * (0.9 + 0.15 * gNoise(q * 12.0)), c, smoothstep(0.018, 0.034, line));
    // The rim of the medallion: a band of brass.
    return mix(c, uBrass * 0.9, smoothstep(M - 0.005, M + 0.005, rr));
  }

  // The floor round the medallion: rings of tiles, every fourth ring in warmer stone.
  vec3 ringTiles(vec2 q, float rr, float from) {
    float ringW = 0.85;
    float d = rr - from;
    float ring = floor(d / ringW);
    float fr = fract(d / ringW);
    float circ = 6.2831853 * (from + (ring + 0.5) * ringW);
    float n = max(8.0, floor(circ / 1.05));
    float a = (atan(q.y, q.x) / 6.2831853 + 0.5) * n + ring * 0.37;
    float fa = fract(a);
    float edge = min(min(fr, 1.0 - fr) * ringW, min(fa, 1.0 - fa) * circ / n);
    float h = gHash(vec2(ring * 1.7, mod(floor(a), n)));
    vec3 s = stoneFace(h, q * 1.3 + ring, edge);
    s = mix(s, s * uWarm, step(2.5, mod(ring, 4.0)));
    return joint(s, edge);
  }

  // How far q is from the line of a bridge meeting this platform (in the way in; far, if none).
  float mouthDist(vec2 q, vec2 centre) {
    float m = 1e5;
    for (int i = 0; i < BRN; i++) {
      vec4 b = BRS[i];
      vec2 dir = vec2(0.0);
      if (length(b.xy - centre) < 0.01) dir = normalize(b.zw - b.xy);
      else if (length(b.zw - centre) < 0.01) dir = normalize(b.xy - b.zw);
      else continue;
      if (dot(q, dir) > 0.0) m = min(m, abs(dot(q, vec2(-dir.y, dir.x))));
    }
    return m;
  }

  vec3 padFloor(vec2 p, vec4 pad) {
    vec2 q = p - pad.xy;
    float rr = length(q);
    float R = pad.z;
    float M = min(2.4, R * 0.19);
    if (rr < M + 0.005) return medallion(q, rr, M);
    float fromRim = R - rr;
    float mouth = mouthDist(q, pad.xy);
    // The coping: kerb stones round the very edge, worn at the lip.
    if (fromRim < BED_OUT) {
      float run = atan(q.y, q.x) * R / 1.15;
      float fj = fract(run);
      float edge = min(min(fj, 1.0 - fj) * 1.15, min(fromRim, BED_OUT - fromRim));
      float h = gHash(vec2(floor(run), R));
      vec3 k = uKerb * (0.86 + 0.18 * gNoise(q * 6.0) + 0.06 * gNoise(q * 23.0)) * mix(0.9, 1.06, h);
      k *= mix(0.72, 1.0, smoothstep(0.0, 0.06, fromRim));
      return joint(k * mix(0.75, 1.0, smoothstep(0.01, 0.09, edge)), edge);
    }
    // A thin inlaid line of Steam blue, all the way round inside the bed.
    float inlayAt = BED_IN + 0.34;
    float il = abs(fromRim - inlayAt);
    if (il < 0.05) {
      gInlay = 1.0 - smoothstep(0.03, 0.05, il);
      return mix(uInlayCol, uBrass, smoothstep(0.022, 0.034, il));
    }
    // The garden bed (grass grows in it), edged in stone; paved where a bridge comes in.
    bool inBed = fromRim < BED_IN && mouth > MOUTH;
    if (inBed) {
      float edge = min(BED_IN - fromRim, mouth - MOUTH);
      if (edge < 0.14) {
        vec3 k = uKerb * (0.82 + 0.16 * gNoise(q * 9.0));
        return joint(k, min(edge, 0.14 - edge) + 0.02);
      }
      float far = smoothstep(11.0, 18.0, length(p - uCamP.xz));
      float big = gFbm(p * 0.25);
      float grain = gNoise(p * vec2(19.0, 23.0)) * 0.6 + gNoise(p * 7.0 + 3.1) * 0.4;
      vec3 soil = uFloor * (0.75 + 0.4 * big) * (0.8 + 0.3 * grain);
      vec3 lawn = uLawn * (0.8 + 0.35 * big) * (0.86 + 0.24 * grain);
      return mix(soil, lawn, far);
    }
    return ringTiles(q, rr, M);
  }

  // A bridge's deck: flagstones in running bond between long kerb stones at its edges.
  vec3 deck(vec2 p) {
    float best = 1e5;
    float S = 0.0;
    float V = 0.0;
    for (int i = 0; i < BRN; i++) {
      vec2 a = BRS[i].xy;
      vec2 ab = BRS[i].zw - a;
      float len = length(ab);
      vec2 d = ab / len;
      float s = dot(p - a, d);
      float v = dot(p - a, vec2(-d.y, d.x));
      float dist = abs(v) + max(0.0, max(-s, s - len)) * 4.0;
      if (dist < best) { best = dist; S = s; V = v; }
    }
    float av = abs(V);
    float kerbIn = HALF - 0.34;
    if (av > kerbIn) {
      float run = S / 1.35 + (V > 0.0 ? 0.41 : 0.0);
      float fj = fract(run);
      float edge = min(min(fj, 1.0 - fj) * 1.35, min(av - kerbIn, HALF - av));
      vec3 k = uKerb * (0.86 + 0.18 * gNoise(p * 6.0)) * mix(0.9, 1.06, gHash(vec2(floor(run), V > 0.0 ? 1.0 : 2.0)));
      return joint(k * mix(0.75, 1.0, smoothstep(0.01, 0.08, edge)), edge);
    }
    float row = floor(S / 0.62);
    float fs = fract(S / 0.62);
    float x = (V + 4.0) / 0.78 + mod(row, 2.0) * 0.5 + gHash(vec2(row, 3.1)) * 0.25;
    float fx = fract(x);
    float edge = min(min(fs, 1.0 - fs) * 0.62, min(fx, 1.0 - fx) * 0.78);
    edge = min(edge, kerbIn - av);
    return joint(stoneFace(gHash(vec2(row, floor(x))), p, edge), edge);
  }

  vec3 archiveFloor(vec3 P) {
    vec2 p = P.xz;
    for (int i = 0; i < PADN; i++) {
      vec4 pad = PADS_[i];
      if (length(p - pad.xy) < pad.z + 0.02 && abs(P.y - pad.w) < 0.05) return padFloor(p, pad);
    }
    return deck(p);
  }
`;

const SIDE_GLSL = /* glsl */ `
  varying vec2 vBlock;
  varying vec3 vPlanet;
  uniform vec3 uStoneA, uStoneB, uMortar, uCap;
  ${NOISE_GLSL}
  // Coursed blocks under a moulded cap; streaked darker where rain has run down.
  vec3 carved(vec2 b) {
    float d = b.y;
    if (d < 0.11) {
      vec3 c = uCap * (0.9 + 0.1 * gNoise(b * vec2(3.0, 40.0)));
      return c * mix(1.0, 0.62, smoothstep(0.075, 0.11, d)) * mix(0.85, 1.0, smoothstep(0.0, 0.02, d));
    }
    float course = floor((d - 0.11) / 0.3);
    float fy = fract((d - 0.11) / 0.3);
    float bx = b.x / 1.15 + course * 0.5 + gHash(vec2(course, 7.0)) * 0.2;
    float fx = fract(bx);
    float edge = min(min(fy, 1.0 - fy) * 0.3, min(fx, 1.0 - fx) * 1.15);
    vec3 c = mix(uStoneA, uStoneB, gHash(vec2(floor(bx), course))) * (0.84 + 0.2 * gNoise(b * vec2(4.0, 6.0)) + 0.06 * gNoise(b * 25.0));
    c *= mix(0.72, 1.0, smoothstep(0.01, 0.07, edge));
    c = mix(uMortar, c, smoothstep(0.01, 0.026, edge));
    // Streaks down from the cap.
    c *= 1.0 - 0.22 * smoothstep(0.55, 0.85, gNoise(vec2(b.x * 3.1, d * 0.8))) * (1.0 - smoothstep(0.2, 0.7, d));
    return c;
  }
`;

const ROCK_GLSL = /* glsl */ `
  varying vec3 vPlanet;
  ${NOISE_GLSL}
  // Grain and cracks over the strata, from where it is (two planes blended, so no direction stretches).
  float rockGrain(vec3 p, vec3 n) {
    vec3 w = abs(n);
    w /= (w.x + w.y + w.z);
    float a = gNoise(p.zy * vec2(1.6, 4.0)) * 0.6 + gNoise(p.zy * 9.0) * 0.4;
    float b = gNoise(p.xy * vec2(1.6, 4.0)) * 0.6 + gNoise(p.xy * 9.0) * 0.4;
    float c = gNoise(p.xz * 2.0) * 0.6 + gNoise(p.xz * 9.0) * 0.4;
    float g = a * w.x + b * w.z + c * w.y;
    float crack = smoothstep(0.03, 0.0, abs(gNoise(p.xz * 0.7 + p.y * 0.9) - 0.5)) * 0.35;
    return (0.82 + 0.3 * g) * (1.0 - crack);
  }
`;

/** Stone materials for the archive (one program each), and their uniforms. */
function useArchiveMaterials() {
  const set = useMemo(() => {
    const col = (hex: string) => new THREE.Color(hex);
    const floorU = {
      uCamP: { value: new THREE.Vector3() },
      uStoneA: { value: col("#e2ddd4") },
      uStoneB: { value: col("#c3c8d6") },
      uWarm: { value: new THREE.Vector3(1.04, 0.96, 0.84) },
      uMortar: { value: col("#6c7186") },
      uKerb: { value: col("#d6cfc0") },
      uSlate: { value: col("#3c4866") },
      uStarA: { value: col("#efe3c6") },
      uStarB: { value: col("#c2a571") },
      uBrass: { value: col("#c49b55") },
      uFloor: { value: col("#304a24") },
      uLawn: { value: col("#678f43") },
      uLichen: { value: new THREE.Vector3(0.86, 0.95, 0.8) },
      uInlayCol: { value: col("#3f88c0") },
      uInlay: { value: col("#66c0f4").multiplyScalar(0.55) },
    };
    const floor = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
    floor.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, floorU);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPlanet;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlanet = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nuniform vec3 uInlay;\n${FLOOR_GLSL}`)
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = archiveFloor(vPlanet);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uInlay * gInlay;");
    };
    floor.customProgramCacheKey = () => "steam-archive-floor";

    const sideU = { uStoneA: { value: col("#d9d4cb") }, uStoneB: { value: col("#b9bccb") }, uMortar: { value: col("#666a7e") }, uCap: { value: col("#e6e0d4") } };
    const side = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    side.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, sideU);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vBlock;\nvarying vec3 vPlanet;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBlock = uv;\nvPlanet = position;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${SIDE_GLSL}`).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = carved(vBlock);");
    };
    side.customProgramCacheKey = () => "steam-archive-side";

    // Lit a little from within, so the side away from the sun stays soft lavender, not navy.
    const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, emissive: "#40456f", emissiveIntensity: 0.32 });
    rock.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPlanet;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlanet = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${ROCK_GLSL}`)
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\ndiffuseColor.rgb *= rockGrain(vPlanet, normalize(cross(dFdx(vPlanet), dFdy(vPlanet))));");
    };
    rock.customProgramCacheKey = () => "steam-archive-rock";

    const gold = new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.35, metalness: 0.6, emissive: "#c39a4e", emissiveIntensity: 0.22 });
    const stone = new THREE.MeshStandardMaterial({ color: "#e4ded3", roughness: 0.8, metalness: 0 });
    return { floor, side, rock, gold, stone, floorU };
  }, []);
  useEffect(
    () => () => {
      for (const m of [set.floor, set.side, set.rock, set.gold, set.stone]) m.dispose();
    },
    [set],
  );
  return set;
}

/** The platforms and bridges in worked stone, on their rocks; balustrades, lanterns' places and the bridges' rails (solid). */
export function Archive() {
  const mats = useArchiveMaterials();
  const geo = useMemo(
    () => ({
      floor: floorGeometry(),
      side: sideGeometry(),
      trim: trimGeometry(),
      rock: join(PADS.map((p, i) => rockGeometry(p, i * 1.9))),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const g of Object.values(geo)) g.dispose();
    },
    [geo],
  );
  useFrame(({ camera }) => mats.floorU.uCamP.value.copy(camera.position).sub(SURFACE_ORIGIN));
  return (
    <group>
      <mesh geometry={geo.floor} material={mats.floor} />
      <mesh geometry={geo.side} material={mats.side} />
      <mesh geometry={geo.trim} material={mats.gold} />
      <mesh geometry={geo.rock} material={mats.rock} />
      <Balustrades stone={mats.stone} />
    </group>
  );
}

/**
 * Both sides of every bridge: a plinth rail, turned balusters, a handrail,
 * and square newel posts at the ends and every few metres (where the
 * lanterns stand, too). The rails are solid: no stepping off a bridge.
 */
function Balustrades({ stone }: { stone: THREE.Material }) {
  const balusters = useRef<THREE.InstancedMesh>(null);
  const newels = useRef<THREE.InstancedMesh>(null);
  const built = useMemo(() => {
    // A turned baluster: a vase on a square-ish foot, 0.6 tall.
    const profile = [
      [0.0, 0],
      [0.07, 0],
      [0.07, 0.05],
      [0.05, 0.07],
      [0.045, 0.12],
      [0.075, 0.24],
      [0.06, 0.36],
      [0.035, 0.46],
      [0.05, 0.52],
      [0.065, 0.56],
      [0.065, 0.6],
      [0.0, 0.6],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const baluster = new THREE.LatheGeometry(profile, 8);
    const newel = join([
      new THREE.BoxGeometry(0.3, 0.92, 0.3).translate(0, 0.46, 0),
      new THREE.BoxGeometry(0.38, 0.07, 0.38).translate(0, 0.955, 0),
      new THREE.BoxGeometry(0.36, 0.08, 0.36).translate(0, 0.04, 0),
      new THREE.SphereGeometry(0.11, 12, 8).translate(0, 1.07, 0),
    ]);
    const lanterns = bridgeLanterns();
    const rails: THREE.BufferGeometry[] = [];
    const balusterAt: THREE.Matrix4[] = [];
    const newelAt: THREE.Matrix4[] = [];
    const colliders: Parameters<typeof addCollider>[0][] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (const br of BRIDGES) {
      const { s0, s1, y0, y1 } = span(br);
      const yaw = Math.atan2(br[1].x - br[0].x, br[1].z - br[0].z);
      const pitch = Math.atan2(y1 - y0, s1 - s0);
      const run = Math.hypot(s1 - s0, y1 - y0);
      for (const side of [-1, 1]) {
        const v = side * LANTERN_SIDE;
        // Newels at the ends, and every ~4 m between.
        const posts: number[] = [s0 + 0.18, s1 - 0.18];
        const n = Math.max(0, Math.round((s1 - s0) / 4) - 1);
        for (let i = 1; i <= n; i++) posts.push(s0 + ((s1 - s0) * i) / (n + 1));
        // (The lanterns stand in the balustrade too: no balusters where they are.)
        const lampS = lanterns
          .map(([x, z]) => onBridge(br, x, z))
          .filter((o) => o.s > s0 - 0.1 && o.s < s1 + 0.1 && Math.abs(o.v - v) < 0.05)
          .map((o) => o.s);
        for (const s of posts) {
          const p = bridgePoint(br, s, v);
          newelAt.push(m.compose(new THREE.Vector3(p.x, deckY(br, s), p.z), q.setFromAxisAngle(up, yaw), one).clone());
        }
        const clear = [...posts.map((s) => [s, 0.26] as const), ...lampS.map((s) => [s, 0.16] as const)];
        for (let s = s0 + 0.45; s < s1 - 0.3; s += 0.36) {
          if (clear.some(([c, r]) => Math.abs(s - c) < r)) continue;
          const p = bridgePoint(br, s, v);
          balusterAt.push(m.compose(new THREE.Vector3(p.x, deckY(br, s) + 0.1, p.z), q.setFromAxisAngle(up, yaw), one).clone());
        }
        // The plinth rail and the handrail: straight along the slope.
        const mid = bridgePoint(br, (s0 + s1) / 2, v);
        const midY = (y0 + y1) / 2;
        const euler = new THREE.Euler(-pitch, yaw, 0, "YXZ");
        for (const [h, w, t] of [
          [0.05, 0.2, 0.1],
          [0.74, 0.2, 0.09],
        ] as const) {
          const g = new THREE.BoxGeometry(w, t, run).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(euler)).translate(mid.x, midY + h, mid.z);
          rails.push(g);
        }
        colliders.push({ kind: "box", x: mid.x, z: mid.z, w: 0.12, d: (s1 - s0) / 2 + 0.2, rot: yaw, y1: Math.max(y0, y1) + 0.95 });
      }
    }
    return { baluster, newel, rail: join(rails), balusterAt, newelAt, colliders };
  }, []);
  useEffect(
    () => () => {
      built.baluster.dispose();
      built.newel.dispose();
      built.rail.dispose();
    },
    [built],
  );
  useEffect(() => {
    built.balusterAt.forEach((mx, i) => balusters.current?.setMatrixAt(i, mx));
    built.newelAt.forEach((mx, i) => newels.current?.setMatrixAt(i, mx));
    for (const r of [balusters, newels]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
    const off = built.colliders.map(addCollider);
    return () => off.forEach((f) => f());
  }, [built]);
  return (
    <>
      <instancedMesh ref={balusters} args={[built.baluster, stone, built.balusterAt.length]} frustumCulled={false} />
      <instancedMesh ref={newels} args={[built.newel, stone, built.newelAt.length]} frustumCulled={false} />
      <mesh geometry={built.rail} material={stone} />
    </>
  );
}
