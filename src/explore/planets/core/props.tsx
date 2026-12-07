"use client";

import type { ThreeElements } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { addCollider, heightAt, type Collider } from "@/explore/planets/core/runtime";

/** The page's own font (Montserrat), for text drawn onto textures. */
export const pageFont = () => (typeof document === "undefined" ? "sans-serif" : getComputedStyle(document.body).fontFamily || "sans-serif");

/**
 * Text on a plate in the world (signs, plaques): drawn once onto a texture.
 * Lines are separated by "\n"; the first is the title.
 */
export function TextPlate({
  text,
  width = 2.4,
  height = 0.9,
  color = "#f6efdd",
  accent = "#f6d48a",
  background = "rgba(10, 16, 38, 0.82)",
  border = "rgba(226, 184, 102, 0.75)",
  glow = false,
  ...props
}: { text: string; width?: number; height?: number; color?: string; accent?: string; background?: string; border?: string; glow?: boolean } & ThreeElements["group"]) {
  const material = useMemo(() => {
    const scale = 256;
    const c = document.createElement("canvas");
    c.width = Math.round(width * scale);
    c.height = Math.round(height * scale);
    const ctx = c.getContext("2d")!;
    const r = 28;
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(4, 4, c.width - 8, c.height - 8, r);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 5;
    ctx.stroke();
    const [title, ...rest] = text.split("\n");
    const font = pageFont();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = rest.length;
    const titleSize = Math.min(c.height * (lines ? 0.34 : 0.48), (c.width * 1.6) / Math.max(title.length, 6));
    ctx.fillStyle = color;
    ctx.font = `800 ${titleSize}px ${font}`;
    ctx.fillText(title, c.width / 2, lines ? c.height * 0.38 : c.height / 2);
    ctx.fillStyle = accent;
    ctx.font = `600 ${titleSize * 0.42}px ${font}`;
    rest.forEach((l, i) => ctx.fillText(l.toUpperCase(), c.width / 2, c.height * (0.68 + i * 0.16)));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return glow
      ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, emissive: new THREE.Color("#ffffff"), emissiveMap: tex, emissiveIntensity: 0.35 });
  }, [text, width, height, color, accent, background, border, glow]);
  const geometry = useMemo(() => new THREE.PlaneGeometry(width, height), [width, height]);
  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
      geometry.dispose();
    },
    [material, geometry],
  );
  return (
    <group {...props}>
      <mesh geometry={geometry} material={material} />
      <mesh geometry={geometry} material={material} rotation={[0, Math.PI, 0]} />
    </group>
  );
}

/** Joins geometries (all indexed, or all not) into one, keeping position, normal and uv. */
function joinGeometries(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let n = 0;
  for (const p of flat) n += p.attributes.position.count;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  let o = 0;
  for (const p of flat) {
    position.set(p.attributes.position.array as Float32Array, o * 3);
    normal.set(p.attributes.normal.array as Float32Array, o * 3);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  for (const p of parts) p.dispose();
  for (const p of flat) p.dispose();
  return g;
}

/**
 * Lanterns along paths: a squared wooden post with a cap, an iron bracket
 * and a hanging lantern (iron frame, little roof, a warm glow inside),
 * turned to hang over the path. Three draw calls for all of them.
 */
export function Lanterns({ points, color = "#ffcf7a" }: { points: [number, number, number?][]; color?: string }) {
  const posts = useRef<THREE.InstancedMesh>(null);
  const irons = useRef<THREE.InstancedMesh>(null);
  const glows = useRef<THREE.InstancedMesh>(null);
  const assets = useMemo(() => {
    const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);
    const post = joinGeometries([
      at(new THREE.BoxGeometry(0.14, 2.3, 0.14), 0, 1.15, 0),
      at(new THREE.BoxGeometry(0.24, 0.16, 0.24), 0, 0.08, 0),
      at(new THREE.BoxGeometry(0.2, 0.08, 0.2), 0, 2.34, 0),
    ]);
    // The bracket reaches out along +x; the lantern hangs from its end.
    const iron = joinGeometries([
      at(new THREE.BoxGeometry(0.56, 0.05, 0.05), 0.26, 2.2, 0),
      at(new THREE.BoxGeometry(0.04, 0.18, 0.04), 0.5, 2.1, 0),
      at(new THREE.BoxGeometry(0.28, 0.035, 0.28), 0.5, 1.6, 0),
      at(new THREE.ConeGeometry(0.22, 0.16, 4).rotateY(Math.PI / 4), 0.5, 2.0, 0),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => at(new THREE.BoxGeometry(0.025, 0.34, 0.025), 0.5 + sx * 0.12, 1.79, sz * 0.12))),
    ]);
    const glow = at(new THREE.BoxGeometry(0.19, 0.3, 0.19), 0.5, 1.78, 0);
    return {
      post,
      iron,
      glow,
      wood: new THREE.MeshStandardMaterial({ color: "#6b4a33", roughness: 0.85 }),
      metal: new THREE.MeshStandardMaterial({ color: "#2e2a2c", roughness: 0.45, metalness: 0.6 }),
      light: new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.25), toneMapped: false }),
    };
  }, [color]);
  useEffect(
    () => () => {
      for (const v of Object.values(assets)) v.dispose();
    },
    [assets],
  );
  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    points.forEach(([x, z, facing = 0], i) => {
      m.compose(p.set(x, heightAt(x, z), z), q.setFromAxisAngle(up, facing), one);
      posts.current?.setMatrixAt(i, m);
      irons.current?.setMatrixAt(i, m);
      glows.current?.setMatrixAt(i, m);
    });
    for (const r of [posts, irons, glows]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [points]);
  // Solid: the post, and the lantern hanging over the path (high enough to walk under, not to fly through).
  useEffect(() => {
    const off = points.flatMap(([x, z, facing = 0]) => {
      const g = heightAt(x, z);
      return [
        addCollider({ kind: "circle", x, z, r: 0.16, y1: g + 2.4 }),
        addCollider({ kind: "box", x: x + 0.25 * Math.cos(facing), z: z - 0.25 * Math.sin(facing), w: 0.42, d: 0.17, rot: facing, y0: g + 1.58, y1: g + 2.42 }),
      ];
    });
    return () => off.forEach((f) => f());
  }, [points]);
  return (
    <>
      <instancedMesh ref={posts} args={[assets.post, assets.wood, points.length]} frustumCulled={false} />
      <instancedMesh ref={irons} args={[assets.iron, assets.metal, points.length]} frustumCulled={false} />
      <instancedMesh ref={glows} args={[assets.glow, assets.light, points.length]} frustumCulled={false} />
    </>
  );
}

/**
 * Evenly spaced points along a straight path (for lanterns), offset to
 * alternate sides, each turned to face the path (its bracket reaching over it).
 */
export function alongPath(from: [number, number], to: [number, number], every = 7, side = 2.2): [number, number, number][] {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  const nx = -dz / len;
  const nz = dx / len;
  const out: [number, number, number][] = [];
  for (let d = every; d < len - every * 0.5; d += every) {
    const s = (Math.floor(d / every) % 2 ? 1 : -1) * side;
    // Local +x (the bracket) turned toward the path: (cos f, -sin f) = −(n · s).
    const facing = Math.atan2(nz * Math.sign(s), -nx * Math.sign(s));
    out.push([from[0] + (dx * d) / len + nx * s, from[1] + (dz * d) / len + nz * s, facing]);
  }
  return out;
}

/** A gateway arch with a glowing name: marks the way into each place. */
export function Arch({ x, z, facing, name, subtitle, color = "#e2b866" }: { x: number; z: number; facing: number; name: string; subtitle?: string; color?: string }) {
  const y = heightAt(x, z);
  const assets = useMemo(() => {
    // A squared stone pillar on a plinth, with a capital; a fluted shaft between.
    const pillar = joinGeometries([
      new THREE.BoxGeometry(0.72, 0.36, 0.72).translate(0, -1.92, 0),
      new THREE.BoxGeometry(0.6, 0.14, 0.6).translate(0, -1.68, 0),
      new THREE.CylinderGeometry(0.24, 0.27, 3.5, 16).translate(0, 0.1, 0),
      new THREE.BoxGeometry(0.6, 0.16, 0.6).translate(0, 1.9, 0),
      new THREE.BoxGeometry(0.7, 0.14, 0.7).translate(0, 2.04, 0),
    ]);
    const top = new THREE.TorusGeometry(2.1, 0.14, 12, 48, Math.PI);
    return { pillar, top, stone: new THREE.MeshStandardMaterial({ color: "#efe2c8", roughness: 0.7 }), gold: new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.6, emissive: color, emissiveIntensity: 0.25 }) };
  }, [color]);
  useEffect(
    () => () => {
      for (const v of Object.values(assets)) v.dispose();
    },
    [assets],
  );
  // Solid: the pillars, and the arch over the way through (with its name board).
  useEffect(() => {
    const c = Math.cos(facing);
    const s = Math.sin(facing);
    // A point across the arch (local x), in the world.
    const at = (lx: number) => ({ x: x + lx * c, z: z - lx * s });
    const parts: Collider[] = [
      { kind: "circle", ...at(-2.1), r: 0.42, y1: y + 4.22 },
      { kind: "circle", ...at(2.1), r: 0.42, y1: y + 4.22 },
      { kind: "box", ...at(0), w: 0.95, d: 0.2, rot: facing, y0: y + 4.06, y1: y + 6.45 },
      { kind: "box", ...at(-1.62), w: 0.68, d: 0.2, rot: facing, y0: y + 4.06, y1: y + 5.7 },
      { kind: "box", ...at(1.62), w: 0.68, d: 0.2, rot: facing, y0: y + 4.06, y1: y + 5.7 },
    ];
    const off = parts.map(addCollider);
    return () => off.forEach((f) => f());
  }, [x, y, z, facing]);
  return (
    <group position={[x, y, z]} rotation={[0, facing, 0]}>
      <mesh geometry={assets.pillar} material={assets.stone} position={[-2.1, 2.1, 0]} />
      <mesh geometry={assets.pillar} material={assets.stone} position={[2.1, 2.1, 0]} />
      <mesh geometry={assets.top} material={assets.gold} position={[0, 4.2, 0]} />
      <TextPlate text={subtitle ? `${name}\n${subtitle}` : name} width={3.4} height={subtitle ? 1.1 : 0.8} position={[0, 4.9, 0]} glow />
    </group>
  );
}
