"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useColliders } from "@/explore/planets/core/Surface";
import { BRIDGE, CIRCUIT, SITES } from "@/explore/planets/game/layout";
import { GANTRY, GATE, RUNOFF, ovalAt } from "@/explore/planets/game/racing/physics";
import { courtPaint, marbleTiles, woodPlanks } from "@/explore/planets/game/surfaces";
import { NOISE_GLSL } from "@/explore/planets/core/ground";

// The built places of the Game Planet, always there (the games add their
// moving pieces on top when played). Simple shapes, shared materials, with
// painted surfaces: marble floors, wooden planks, court paint.

const mats = () => ({
  stone: new THREE.MeshStandardMaterial({ color: "#efe2c8", roughness: 0.75 }),
  floor: new THREE.MeshStandardMaterial({ map: marbleTiles(10), roughness: 0.38 }),
  gold: new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.35, metalness: 0.6, emissive: "#c39a4e", emissiveIntensity: 0.2 }),
  wood: new THREE.MeshStandardMaterial({ map: woodPlanks(8), roughness: 0.55 }),
  dark: new THREE.MeshStandardMaterial({ color: "#2a2f4a", roughness: 0.7 }),
  court: new THREE.MeshStandardMaterial({ map: courtPaint("#c98a64", 3), roughness: 0.8 }),
  courtGreen: new THREE.MeshStandardMaterial({ map: courtPaint("#5c9a6c", 7), roughness: 0.8 }),
  line: new THREE.MeshBasicMaterial({ color: "#f6efdd" }),
  red: new THREE.MeshStandardMaterial({ color: "#c8505a", roughness: 0.6 }),
  net: new THREE.MeshStandardMaterial({ color: "#f6efdd", roughness: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
});

/** One set of materials (and their painted textures) shared by every place, freed when the last goes. */
let shared: { m: ReturnType<typeof mats>; users: number } | null = null;
function useMats() {
  const m = useMemo(() => (shared ??= { m: mats(), users: 0 }).m, []);
  useEffect(() => {
    if (!shared || shared.m !== m) shared = { m, users: 0 };
    const s = shared;
    s.users += 1;
    return () => {
      s.users -= 1;
      if (s.users > 0) return;
      for (const v of Object.values(s.m)) {
        (v as THREE.MeshStandardMaterial).map?.dispose();
        v.dispose();
      }
      if (shared === s) shared = null;
    };
  }, [m]);
  return m;
}

/** The circuit's asphalt (and its kerbs and barriers), with a fine grit and darker patches. */
function trackMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vTrack;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrack = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vTrack;\n${NOISE_GLSL}`)
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb *= 0.88 + 0.16 * gNoise(vTrack * 9.0) + 0.08 * gNoise(vTrack * 41.0) - 0.07 * smoothstep(0.55, 0.85, gNoise(vTrack * 0.6));",
      );
  };
  mat.customProgramCacheKey = () => "track-grit";
  return mat;
}

/** Chess Pavilion: a round floor, eight pillars, a light dome, and the board's table. */
export function ChessPavilion() {
  const m = useMats();
  const s = SITES.chess;
  const geo = useMemo(
    () => ({
      floor: new THREE.CylinderGeometry(7.5, 7.8, 0.4, 32),
      pillar: new THREE.CylinderGeometry(0.22, 0.26, 4.4, 10),
      dome: new THREE.SphereGeometry(7.6, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.32),
      ring: new THREE.TorusGeometry(7.4, 0.12, 8, 48),
      table: new THREE.BoxGeometry(4.4, 0.9, 4.4),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(geo)) v.dispose();
    },
    [geo],
  );
  const pillars = useMemo(() => Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2 + 0.39) * 7, Math.sin((i / 8) * Math.PI * 2 + 0.39) * 7] as [number, number]), []);
  // The dome in layers (to these heights), each as wide as the cap at its foot.
  const dome = [6.9, 7.6, 8.5, 9.3, 9.95].map((y1, i, all) => [Math.sqrt(7.6 ** 2 - ((i ? all[i - 1] : 6.3) - 2.3) ** 2) + 0.05, y1] as [number, number]);
  useColliders([
    ...pillars.map(([x, z]) => ({ kind: "circle" as const, x: s.x + x, z: s.z + z, r: 0.3, y1: s.y + 4.45 })),
    { kind: "box", x: s.x, z: s.z, w: 2.25, d: 2.25, y1: s.y + 1.1 },
    // The gold ring round the pillars' tops.
    { kind: "ring", x: s.x, z: s.z, r: 7.25, w: 0.4, y0: s.y + 4.25, y1: s.y + 4.55 },
    // The dome (a cap of a sphere, 7.6 round at y 2.3): under it a ceiling, over it steps up to the top.
    ...dome.map(([r, y1]) => ({ kind: "circle" as const, x: s.x, z: s.z, r, y0: s.y + 6.3, y1: s.y + y1 })),
  ]);
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh geometry={geo.floor} material={m.floor} position={[0, -0.15, 0]} />
      {pillars.map(([x, z], i) => (
        <mesh key={i} geometry={geo.pillar} material={m.stone} position={[x, 2.2, z]} />
      ))}
      <mesh geometry={geo.ring} material={m.gold} position={[0, 4.4, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={geo.dome} material={m.stone} position={[0, 2.3, 0]} />
      <mesh geometry={geo.table} material={m.wood} position={[0, 0.45, 0]} />
    </group>
  );
}

/** Bowling Island: the lane (along −x), its gutters and pin deck, and the bridge across the moat. */
export function BowlingLane() {
  const m = useMats();
  const s = SITES.bowling;
  const geo = useMemo(
    () => ({
      lane: new THREE.BoxGeometry(14, 0.2, 1.7),
      gutter: new THREE.BoxGeometry(14, 0.16, 0.32),
      deck: new THREE.BoxGeometry(2.4, 0.2, 2.6),
      back: new THREE.BoxGeometry(0.4, 1.4, 3.2),
      bridge: new THREE.BoxGeometry(BRIDGE.x1 - BRIDGE.x0, 0.3, BRIDGE.half * 2),
      rail: new THREE.BoxGeometry(BRIDGE.x1 - BRIDGE.x0, 0.1, 0.1),
      post: new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(geo)) v.dispose();
    },
    [geo],
  );
  // The lane is raised a little: walk beside it, not along it.
  useColliders([
    { kind: "box", x: s.x - 1, z: s.z, w: 7.6, d: 1.4, y1: s.y + 0.4 },
    { kind: "box", x: BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) / 2, z: BRIDGE.z + BRIDGE.half + 0.1, w: (BRIDGE.x1 - BRIDGE.x0) / 2, d: 0.08, y1: BRIDGE.y + 0.82 },
    { kind: "box", x: BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) / 2, z: BRIDGE.z - BRIDGE.half - 0.1, w: (BRIDGE.x1 - BRIDGE.x0) / 2, d: 0.08, y1: BRIDGE.y + 0.82 },
    { kind: "box", x: s.x - 9, z: s.z, w: 1.2, d: 1.3, y1: s.y + 0.2 },
    { kind: "box", x: s.x - 10.4, z: s.z, w: 0.2, d: 1.6, y1: s.y + 1.4 },
  ]);
  const bx = (BRIDGE.x0 + BRIDGE.x1) / 2;
  return (
    <>
      <group position={[s.x, s.y, s.z]}>
        <mesh geometry={geo.lane} material={m.wood} position={[-1, 0.1, 0]} />
        <mesh geometry={geo.gutter} material={m.dark} position={[-1, 0.08, 1.02]} />
        <mesh geometry={geo.gutter} material={m.dark} position={[-1, 0.08, -1.02]} />
        <mesh geometry={geo.deck} material={m.floor} position={[-9, 0.1, 0]} />
        <mesh geometry={geo.back} material={m.dark} position={[-10.4, 0.7, 0]} />
      </group>
      <group position={[bx, BRIDGE.y - 0.15, BRIDGE.z]}>
        <mesh geometry={geo.bridge} material={m.wood} />
        <mesh geometry={geo.rail} material={m.gold} position={[0, 0.9, BRIDGE.half]} />
        <mesh geometry={geo.rail} material={m.gold} position={[0, 0.9, -BRIDGE.half]} />
        {[-2, 0, 2].map((dx) => (
          <group key={dx}>
            <mesh geometry={geo.post} material={m.wood} position={[dx * 1.6, 0.45, BRIDGE.half]} />
            <mesh geometry={geo.post} material={m.wood} position={[dx * 1.6, 0.45, -BRIDGE.half]} />
          </group>
        ))}
      </group>
    </>
  );
}

/** Basketball Court: a half court with its lines, and one hoop on the north side. */
export function BasketballCourt() {
  const m = useMats();
  const s = SITES.basketball;
  const geo = useMemo(
    () => ({
      court: new THREE.BoxGeometry(15, 0.16, 14),
      pole: new THREE.CylinderGeometry(0.12, 0.14, 3.6, 10),
      board: new THREE.BoxGeometry(1.8, 1.05, 0.06),
      rim: new THREE.TorusGeometry(0.23, 0.02, 8, 24),
      key: new THREE.RingGeometry(1.7, 1.78, 32, 1, 0, Math.PI),
      lineH: new THREE.PlaneGeometry(15, 0.08),
      lineV: new THREE.PlaneGeometry(0.08, 14),
      arc: new THREE.RingGeometry(6.6, 6.68, 48, 1, Math.PI, Math.PI),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(geo)) v.dispose();
    },
    [geo],
  );
  useColliders([
    { kind: "circle", x: s.x, z: s.z - 7.4, r: 0.25, y1: s.y + 3.6 },
    { kind: "box", x: s.x, z: s.z - 7.05, w: 0.92, d: 0.08, y0: s.y + 2.8, y1: s.y + 3.9 },
    { kind: "ring", x: s.x, z: s.z - 6.75, r: 0.23, w: 0.06, y0: s.y + 3.0, y1: s.y + 3.1 },
  ]);
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh geometry={geo.court} material={m.court} position={[0, 0.08, 0]} />
      <mesh geometry={geo.lineH} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.17, -6.95]} />
      <mesh geometry={geo.lineH} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.17, 6.95]} />
      <mesh geometry={geo.lineV} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[-7.45, 0.17, 0]} />
      <mesh geometry={geo.lineV} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[7.45, 0.17, 0]} />
      <mesh geometry={geo.arc} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.17, -6.4]} />
      <mesh geometry={geo.pole} material={m.dark} position={[0, 1.8, -7.4]} />
      <mesh geometry={geo.board} material={m.stone} position={[0, 3.35, -7.05]} />
      <mesh geometry={geo.rim} material={m.red} rotation={[Math.PI / 2, 0, 0]} position={[0, 3.05, -6.75]} />
    </group>
  );
}

/** Badminton Arena: a green court with its lines and the net across the middle (along z). */
export function BadmintonCourt() {
  const m = useMats();
  const s = SITES.badminton;
  const geo = useMemo(
    () => ({
      court: new THREE.BoxGeometry(14.4, 0.16, 7.2),
      net: new THREE.PlaneGeometry(6.6, 0.76),
      tape: new THREE.BoxGeometry(0.04, 0.05, 6.6),
      post: new THREE.CylinderGeometry(0.05, 0.05, 1.55, 8),
      lineL: new THREE.PlaneGeometry(13.4, 0.06),
      lineS: new THREE.PlaneGeometry(0.06, 6.1),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(geo)) v.dispose();
    },
    [geo],
  );
  useColliders([
    { kind: "circle", x: s.x, z: s.z - 3.3, r: 0.12, y1: s.y + 1.58 },
    { kind: "circle", x: s.x, z: s.z + 3.3, r: 0.12, y1: s.y + 1.58 },
    { kind: "box", x: s.x, z: s.z, w: 0.05, d: 3.3, y0: s.y + 0.78, y1: s.y + 1.58 },
  ]);
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh geometry={geo.court} material={m.courtGreen} position={[0, 0.08, 0]} />
      <mesh geometry={geo.lineL} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.17, 3.05]} />
      <mesh geometry={geo.lineL} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.17, -3.05]} />
      <mesh geometry={geo.lineS} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[6.7, 0.17, 0]} />
      <mesh geometry={geo.lineS} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[-6.7, 0.17, 0]} />
      <mesh geometry={geo.lineS} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[1.98, 0.17, 0]} />
      <mesh geometry={geo.lineS} material={m.line} rotation={[-Math.PI / 2, 0, 0]} position={[-1.98, 0.17, 0]} />
      <mesh geometry={geo.net} material={m.net} rotation={[0, Math.PI / 2, 0]} position={[0, 1.17, 0]} />
      <mesh geometry={geo.tape} material={m.line} position={[0, 1.55, 0]} />
      <mesh geometry={geo.post} material={m.dark} position={[0, 0.78, -3.3]} />
      <mesh geometry={geo.post} material={m.dark} position={[0, 0.78, 3.3]} />
    </group>
  );
}

/** A chequered canvas texture (cols × rows squares). */
function chequer(cols: number, rows: number) {
  const canvas = document.createElement("canvas");
  canvas.width = cols * 4;
  canvas.height = rows * 4;
  const ctx = canvas.getContext("2d")!;
  for (let x = 0; x < cols; x++)
    for (let y = 0; y < rows; y++) {
      ctx.fillStyle = (x + y) % 2 ? "#111" : "#f6efdd";
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Bands along the circuit's oval, all in one geometry: each between two
 * offsets from the centre line (+ is outward), flat at y0 or a low wall up
 * to y1, in one colour or alternating blocks (`block` metres long).
 */
function circuitBands() {
  const pos: number[] = [];
  const col: number[] = [];
  const TAU = Math.PI * 2;
  const tri = (a: number[], b: number[], c: number[], colour: THREE.Color) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) col.push(colour.r, colour.g, colour.b);
  };
  // Counter-clockwise seen from the front, so the face's front looks the right way.
  const quad = (p0: number[], p1: number[], p2: number[], p3: number[], colour: THREE.Color) => {
    tri(p0, p2, p1, colour);
    tri(p0, p3, p2, colour);
  };
  return {
    add({ from, to, y0 = 0, y1 = y0, block = 0, colours, keep, seg = 360 }: { from: number; to: number; y0?: number; y1?: number; block?: number; colours: THREE.Color[]; keep?: (x: number, z: number, t: number) => boolean; seg?: number }) {
      let s = 0;
      for (let i = 0; i < seg; i++) {
        const t0 = (i / seg) * TAU;
        const t1 = ((i + 1) / seg) * TAU;
        const a = ovalAt(t0);
        const b = ovalAt(t1);
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const mid = s + len / 2;
        s += len;
        if (keep && !keep((a.x + b.x) / 2, (a.z + b.z) / 2, (t0 + t1) / 2)) continue;
        const colour = block > 0 ? colours[Math.floor(mid / block) % colours.length] : colours[0];
        const P = (p: typeof a, o: number, y: number) => [p.x + p.nx * o, y, p.z + p.nz * o];
        quad(P(a, from, y1), P(a, to, y1), P(b, to, y1), P(b, from, y1), colour);
        if (y1 > y0) {
          quad(P(a, from, y0), P(a, from, y1), P(b, from, y1), P(b, from, y0), colour);
          quad(P(a, to, y1), P(a, to, y0), P(b, to, y0), P(b, to, y1), colour);
        }
      }
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
  };
}

/**
 * Racing Circuit: an oval of asphalt with white edge lines, red-and-cream
 * kerbs through the bends, low block barriers either side (the outer one
 * open where the path comes in; the race closes it), the chequered line and
 * a start gantry just past it.
 */
export function RacingTrack() {
  const m = useMats();
  const c = CIRCUIT;
  const geo = useMemo(() => {
    const w = c.width / 2;
    const wall = w + RUNOFF;
    const C = (hex: string) => new THREE.Color(hex);
    const bands = circuitBands();
    bands.add({ from: -w, to: w, colours: [C("#3a3a44")] });
    bands.add({ from: w - 0.3, to: w - 0.16, y1: 0.012, colours: [C("#e9e2d2")] });
    bands.add({ from: -w + 0.16, to: -w + 0.3, y1: 0.012, colours: [C("#e9e2d2")] });
    const bend = (_x: number, _z: number, t: number) => Math.abs(Math.cos(t)) > 0.5;
    bands.add({ from: w - 0.5, to: w + 0.25, y1: 0.024, block: 1, colours: [C("#c9472f"), C("#f6efdd")], keep: bend });
    bands.add({ from: -w - 0.25, to: -w + 0.5, y1: 0.024, block: 1, colours: [C("#c9472f"), C("#f6efdd")], keep: bend });
    const blocks = [C("#c8505a"), C("#efe2c8")];
    bands.add({ from: wall, to: wall + 0.3, y1: 0.5, block: 2, colours: blocks, keep: (x, z) => !(z > 0 && x > GATE.x0 && x < GATE.x1) });
    bands.add({ from: -wall - 0.3, to: -wall, y1: 0.5, block: 2, colours: blocks });
    const ground = bands.done();
    const line = chequer(16, 4);
    const banner = chequer(32, 4);
    const span = GANTRY.half * 2;
    return {
      ground,
      groundMat: trackMaterial(),
      start: new THREE.PlaneGeometry(c.width, 1.2),
      startMat: new THREE.MeshBasicMaterial({ map: line }),
      line,
      post: new THREE.CylinderGeometry(0.16, 0.2, GANTRY.height, 10),
      beam: new THREE.BoxGeometry(0.4, 0.6, span + 0.4),
      banner: new THREE.PlaneGeometry(7.2, 0.5),
      bannerMat: new THREE.MeshBasicMaterial({ map: banner, side: THREE.DoubleSide }),
      bannerTex: banner,
      housing: new THREE.BoxGeometry(0.3, 0.5, 1.9),
      lamp: new THREE.CircleGeometry(0.17, 16),
      stub: new THREE.CylinderGeometry(0.16, 0.18, 0.7, 10),
    };
  }, [c]);
  useEffect(
    () => () => {
      for (const v of Object.values(geo)) v.dispose();
    },
    [geo],
  );
  const gz = c.b;
  useColliders([
    { kind: "circle", x: c.x + GANTRY.x, z: c.z + gz + GANTRY.half, r: 0.25, y1: SITES.racing.y + GANTRY.height + 0.33 },
    { kind: "circle", x: c.x + GANTRY.x, z: c.z + gz - GANTRY.half, r: 0.25, y1: SITES.racing.y + GANTRY.height + 0.33 },
    { kind: "box", x: c.x + GANTRY.x, z: c.z + gz, w: 0.24, d: GANTRY.half + 0.2, y0: SITES.racing.y + GANTRY.height - 0.82, y1: SITES.racing.y + GANTRY.height + 0.33 },
    { kind: "circle", x: c.x + GATE.x0, z: c.z + gz + c.width / 2 + RUNOFF + 0.15, r: 0.2, y1: SITES.racing.y + 0.7 },
    { kind: "circle", x: c.x + GATE.x1, z: c.z + gz + c.width / 2 + RUNOFF + 0.15, r: 0.2, y1: SITES.racing.y + 0.7 },
  ]);
  return (
    <group position={[c.x, SITES.racing.y + 0.03, c.z]}>
      <mesh geometry={geo.ground} material={geo.groundMat} />
      {/* The start line, on the south straight */}
      <mesh geometry={geo.start} material={geo.startMat} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.02, gz]} />
      {/* The ends of the outer barrier, either side of the way in */}
      <mesh geometry={geo.stub} material={m.stone} position={[GATE.x0, 0.35, gz + c.width / 2 + RUNOFF + 0.15]} />
      <mesh geometry={geo.stub} material={m.stone} position={[GATE.x1, 0.35, gz + c.width / 2 + RUNOFF + 0.15]} />
      {/* The gantry: two posts, the beam, a chequered banner each side and the start lights */}
      <group position={[GANTRY.x, 0, gz]}>
        <mesh geometry={geo.post} material={m.stone} position={[0, GANTRY.height / 2, GANTRY.half]} />
        <mesh geometry={geo.post} material={m.stone} position={[0, GANTRY.height / 2, -GANTRY.half]} />
        <mesh geometry={geo.beam} material={m.stone} position={[0, GANTRY.height, 0]} />
        <mesh geometry={geo.banner} material={geo.bannerMat} rotation={[0, Math.PI / 2, 0]} position={[0.205, GANTRY.height, 0]} />
        <mesh geometry={geo.banner} material={geo.bannerMat} rotation={[0, -Math.PI / 2, 0]} position={[-0.205, GANTRY.height, 0]} />
        <mesh geometry={geo.housing} material={m.dark} position={[0.05, GANTRY.height - 0.55, 0]} />
        {[-0.6, 0, 0.6].map((z) => (
          <mesh key={z} geometry={geo.lamp} material={m.dark} rotation={[0, Math.PI / 2, 0]} position={[0.205, GANTRY.height - 0.55, z]} />
        ))}
      </group>
    </group>
  );
}
