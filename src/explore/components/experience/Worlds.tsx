"use client";

import { Detailed } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import StarPoints, { type StarData } from "@/explore/components/experience/primitives/StarPoints";
import { regionById } from "@/explore/data/regions";
import { approachRadius, outerGiant, technologyMoons, worldCenter, worlds, type World, type WorldLook } from "@/explore/data/worlds";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { worldRuntime } from "@/explore/lib/orbit";
import { bakePlanet, prepareBaking, surfacePoint, type Baked, type BakeInput } from "@/explore/lib/planetBake";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { ship } from "@/explore/lib/ship";
import { probeWebGL } from "@/explore/lib/webgl";
import { worldTime } from "@/explore/lib/time";
import { cloudFragment, cloudVertex, haloFragment, haloVertex, planetFragment, planetVertex } from "@/explore/shaders/planet";
import { ringFragment, ringVertex } from "@/explore/shaders/surfaces";
import { useWorld } from "@/explore/store/world";
import type { RegionId, Vec3 } from "@/explore/types/world";

/**
 * Worlds are drawn (at their simplest level of detail) out to this distance:
 * silhouettes in the haze. Beyond it the fog has swallowed them anyway.
 */
const DRAW_RANGE = 460;

const sunOf = (region: RegionId) => {
  const r = regionById[region];
  return { position: new THREE.Vector3(r.center[0] + r.light.offset[0], r.light.offset[1], r.center[1] + r.light.offset[2]), color: new THREE.Color(r.light.color) };
};

const MOON_PALETTE = ["#3a3d4a", "#55596a", "#7a7d8c", "#a3a5b1", "#d6d6dc"] as const;

/** One world surface material (shared by its levels of detail); textures and sun are bound by bindSurface. */
function surfaceMaterial(look: Pick<WorldLook, "atmosphere" | "glow" | "surface"> & { sea?: number }, displace: number) {
  return new THREE.ShaderMaterial({
    vertexShader: planetVertex,
    fragmentShader: planetFragment,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: null },
        uData: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uSunPos: { value: new THREE.Vector3() },
        uSunColor: { value: new THREE.Color() },
        uAmbient: { value: new THREE.Color("#121a38") },
        uFillDir: { value: new THREE.Vector3(40, 55, 80).normalize() },
        uFillColor: { value: new THREE.Color("#f6dcae").multiplyScalar(0.32) },
        uGlowColor: { value: new THREE.Color(look.glow ?? "#000000") },
        uGlowDay: { value: look.surface === "terran" ? 0 : look.surface === "constellation" ? 0.55 : 0.35 },
        uBump: { value: look.surface === "gas" ? 0 : 3.2 },
        uAtmo: { value: new THREE.Color(look.atmosphere).multiplyScalar(0.9) },
        uSpecular: { value: 0.9 },
        uFocus: { value: 0 },
        uDisplace: { value: displace },
        uSea: { value: look.sea ?? 0 },
      },
    ]),
    fog: true,
  });
}

function bindSurface(m: THREE.ShaderMaterial, baked: Baked, sun: ReturnType<typeof sunOf>) {
  m.uniforms.uColor.value = baked.color;
  m.uniforms.uData.value = baked.data;
  m.uniforms.uTexel.value.copy(baked.texel);
  m.uniforms.uSunPos.value.copy(sun.position);
  m.uniforms.uSunColor.value.copy(sun.color).multiplyScalar(1.5);
}

/** Worlds are baked once the camera comes this close — just before they're first drawn. */
const BAKE_RANGE = DRAW_RANGE + 80;

/** True once the bake shader has compiled (in the background): until then nothing is baked. */
function useBakingReady() {
  const gl = useThree((s) => s.gl);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void prepareBaking(gl).then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [gl]);
  return ready;
}

/** Without graphics acceleration every pixel is painted by the processor: bake surfaces at half size. */
const bakeScale = () => (probeWebGL().software ? 0.5 : 1);

/**
 * This world's baked surface at the current graphics preset (re-baked if the
 * preset changes). Lazy: nothing is baked until the camera comes within
 * BAKE_RANGE of `center`, so only the worlds near the start cost anything
 * while the universe loads; the rest are baked on the way to them (a few
 * milliseconds on a graphics card). Null until then.
 */
function useBake(input: BakeInput, center: THREE.Vector3) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const quality = useWorld((s) => s.quality);
  const width = QUALITY_PRESETS[quality].planetTexture * bakeScale();
  const compiled = useBakingReady();
  const [wanted, setWanted] = useState(() => camera.position.distanceTo(center) < BAKE_RANGE);
  useFrame(({ camera }) => {
    if (!wanted && camera.position.distanceTo(center) < BAKE_RANGE) setWanted(true);
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const baked = useMemo(() => (wanted && compiled ? bakePlanet(gl, input, width) : null), [wanted, compiled, gl, width, input.seed, input.surface]);
  useEffect(() => () => baked?.dispose(), [baked]);
  return baked;
}

/**
 * Every moon shares one baked surface (per renderer and size), counted by its
 * users and disposed with the last of them — so a change of graphics preset
 * never leaves an old one behind.
 */
const moonBakes = new WeakMap<THREE.WebGLRenderer, Map<number, { baked: Baked; users: number }>>();
function useMoonBake() {
  const gl = useThree((s) => s.gl);
  const quality = useWorld((s) => s.quality);
  const width = (QUALITY_PRESETS[quality].planetTexture / 2) * bakeScale();
  const baked = useMemo(() => {
    let byWidth = moonBakes.get(gl);
    if (!byWidth) moonBakes.set(gl, (byWidth = new Map()));
    let entry = byWidth.get(width);
    if (!entry) byWidth.set(width, (entry = { baked: bakePlanet(gl, { surface: "moon", palette: MOON_PALETTE, craters: 1, seed: 901 }, width), users: 0 }));
    entry.users++;
    return entry.baked;
  }, [gl, width]);
  useEffect(
    () => () => {
      const byWidth = moonBakes.get(gl);
      const entry = byWidth?.get(width);
      if (entry && --entry.users <= 0) {
        entry.baked.dispose();
        byWidth!.delete(width);
      }
    },
    [gl, width, baked],
  );
  return baked;
}

/** Sphere levels of detail: dense up close (for the mountains), a few hundred triangles far away. */
function useSpheres() {
  const quality = useWorld((s) => s.quality);
  const seg = QUALITY_PRESETS[quality].planetSegments;
  return useDisposable(
    () => [new THREE.SphereGeometry(1, seg, Math.round(seg / 2)), new THREE.SphereGeometry(1, 40, 20), new THREE.SphereGeometry(1, 18, 9)],
    [seg],
  );
}

/** Draws its children only while the camera is within range of `center` (and they're `ready`). */
function InRange({ center, range, ready = true, children }: { center: THREE.Vector3; range: number; ready?: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const visible = ready && camera.position.distanceTo(center) < range;
    if (ref.current && ref.current.visible !== visible) ref.current.visible = visible;
  });
  return <group ref={ref}>{children}</group>;
}

/** Moons on tilted orbits, lit by the same star. */
function Moons({ radius, count, sun, seed }: { radius: number; count: number; sun: ReturnType<typeof sunOf>; seed: number }) {
  const baked = useMoonBake();
  const material = useDisposable(() => surfaceMaterial({ atmosphere: "#000000", surface: "constellation" }, 0), []);
  useLayoutEffect(() => {
    bindSurface(material, baked, sun);
    material.uniforms.uBump.value = 2;
    material.uniforms.uSpecular.value = 0;
  }, [material, baked, sun]);
  const moons = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ size: radius * (0.14 + 0.06 * ((seed + i * 3) % 3)), orbit: radius * (2.1 + i * 0.6), tilt: 0.25 + i * 0.35, speed: 0.09 - i * 0.025, phase: seed + i * 2.2 })),
    [count, radius, seed],
  );
  const refs = useRef<(THREE.Group | null)[]>([]);
  const geometry = useDisposable(() => new THREE.SphereGeometry(1, 28, 14), []);
  useFrame(() => {
    const t = worldTime.value;
    moons.forEach((m, i) => {
      const g = refs.current[i];
      if (g) g.rotation.y = m.phase + t * m.speed;
    });
  });
  return (
    <>
      {moons.map((m, i) => (
        <group key={i} rotation={[m.tilt, 0, 0]}>
          <group
            ref={(g) => {
              refs.current[i] = g;
            }}
          >
            <mesh geometry={geometry} material={material} position={[m.orbit, 0, 0]} scale={m.size} />
          </group>
        </group>
      ))}
    </>
  );
}

/** Fine ring bands, like the edges of stacked pages (the projects' ring shader). */
function WorldRing({ radius, ring }: { radius: number; ring: NonNullable<WorldLook["ring"]> }) {
  const inner = radius * ring.inner;
  const outer = radius * ring.outer;
  const material = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        uniforms: {
          uInner: { value: inner },
          uOuter: { value: outer },
          uColorA: { value: new THREE.Color(ring.colors[0]) },
          uColorB: { value: new THREE.Color(ring.colors[1]) },
          uOpacity: { value: 0.7 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [inner, outer, ring],
  );
  const geometry = useDisposable(() => new THREE.RingGeometry(inner, outer, 160, 1), [inner, outer]);
  return <mesh geometry={geometry} material={material} rotation={[-Math.PI / 2 + ring.tilt, 0.12, 0]} />;
}

/**
 * The Knowledge World's tools: one tiny moon per technology, in a slow
 * procession above the world (kept above the flight plane, so the ship never
 * passes through them).
 */
function TechnologyMoons({ radius }: { radius: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const count = technologyMoons.length;
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    const tints = [PALETTE.warmYellow, "#c3cdf0", PALETTE.lavender, PALETTE.champagne, "#9ad8ff"];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = radius * (1.75 + (i % 2) * 0.12);
      const s = radius * (0.045 + (i % 3) * 0.012);
      mat.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(i * 1.7) * radius * 0.12, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      m.setMatrixAt(i, mat);
      m.setColorAt(i, c.set(tints[i % tints.length]));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [count, radius]);
  useFrame(() => {
    if (group.current) group.current.rotation.y = worldTime.value * 0.05;
  });
  return (
    <group position={[0, radius * 0.95, 0]} rotation={[0.12, 0, 0.06]}>
      <group ref={group}>
        <instancedMesh name="technology-moons" ref={mesh} args={[undefined, undefined, count]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial emissive="#5a6aa8" emissiveIntensity={0.7} roughness={0.35} metalness={0.2} flatShading />
        </instancedMesh>
      </group>
    </group>
  );
}

/** Occasional meteors streaking past the world toward its atmosphere. */
function Meteors({ radius, seed }: { radius: number; seed: number }) {
  const reducedMotion = useWorld((s) => s.reducedMotion);
  const COUNT = 2;
  const geometry = useDisposable(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
    const colors = new Float32Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) colors.set([2.2, 2.0, 1.7, 0, 0, 0], i * 6);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, []);
  const state = useRef(Array.from({ length: COUNT }, (_, i) => ({ t: -1 - i * 2.5 - seed, from: new THREE.Vector3(), dir: new THREE.Vector3() }))).current;
  const rand = useRef(seed * 9301 + 49297);
  const next = () => (rand.current = (rand.current * 9301 + 49297) % 233280) / 233280;
  useFrame((_, delta) => {
    const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
    const dt = Math.min(delta, 0.1);
    state.forEach((m, i) => {
      m.t += dt;
      if (m.t > 0.9) {
        // Wait a few seconds, then start a new streak just outside the atmosphere.
        m.t = -(2.5 + next() * 5);
        const a = next() * Math.PI * 2;
        const y = (next() - 0.5) * radius;
        m.from.set(Math.cos(a) * radius * 2.4, y + radius * 0.6, Math.sin(a) * radius * 2.4);
        m.dir.set(-Math.cos(a) * 0.6 + (next() - 0.5), -0.5, -Math.sin(a) * 0.6 + (next() - 0.5)).normalize();
      }
      const visible = m.t >= 0 && !reducedMotion;
      const k = Math.max(m.t, 0) / 0.9;
      const head = m.from.clone().addScaledVector(m.dir, k * radius * 1.4);
      const tail = head.clone().addScaledVector(m.dir, -radius * 0.35 * Math.sin(Math.PI * Math.min(k * 1.2, 1)));
      if (!visible) head.copy(tail);
      pos.setXYZ(i * 2, head.x, head.y, head.z);
      pos.setXYZ(i * 2 + 1, tail.x, tail.y, tail.z);
    });
    pos.needsUpdate = true;
  });
  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </lineSegments>
  );
}

/** Golden markers on the surface, one per landmark (they turn with the world). */
function LandmarkMarkers({ world }: { world: World }) {
  const data = useMemo<StarData>(() => {
    const n = world.landmarks.length;
    const d: StarData = {
      positions: new Float32Array(n * 3),
      colors: new Float32Array(n * 3),
      sizes: new Float32Array(n),
      rays: new Float32Array(n),
      phases: new Float32Array(n),
      rotations: new Float32Array(n),
    };
    const c = new THREE.Color(PALETTE.warmYellow).multiplyScalar(2.2);
    world.landmarks.forEach((l, i) => {
      const p = surfacePoint(l.lat, l.lon).multiplyScalar(1.04);
      d.positions.set([p.x, p.y, p.z], i * 3);
      d.colors.set([c.r, c.g, c.b], i * 3);
      d.sizes[i] = 0.9;
      d.rays[i] = 4;
      d.phases[i] = i * 1.3;
      d.rotations[i] = 0.4;
    });
    return d;
  }, [world]);
  return <StarPoints data={data} attenuate twinkle={0.9} />;
}

type BodyProps = {
  id: string;
  region: RegionId;
  center: Vec3;
  radius: number;
  look: Omit<WorldLook, "moons" | "clouds" | "sea" | "relief" | "craters"> & Partial<Pick<WorldLook, "clouds" | "sea" | "relief" | "craters" | "moons" | "cloudColor">>;
  seed: number;
  /** Solid to the ship (worlds on the flight plane). */
  solid?: boolean;
  children?: React.ReactNode;
};

/**
 * A detailed world: baked surface with mountains, seas, glowing features and
 * craters; drifting clouds; an outer glow; rings and moons; three levels of
 * detail by distance; meteors now and then.
 */
function WorldBody({ id, region, center, radius, look, seed, solid = true, children }: BodyProps) {
  const anchor = useRef<THREE.Group>(null);
  const surface = useRef<THREE.Group>(null);
  const centre = useMemo(() => new THREE.Vector3(...center), [center]);
  const sun = useMemo(() => sunOf(region), [region]);
  const spheres = useSpheres();

  const baked = useBake(
    {
      surface: look.surface,
      palette: look.palette,
      sea: look.sea,
      relief: look.relief,
      craters: look.craters,
      clouds: look.clouds,
      glow: !!look.glow,
      seed,
    },
    centre,
  );
  // In unit-sphere space (the surface group is scaled by the radius): peaks rise a few percent.
  const displace = look.surface === "gas" ? 0 : 0.045 * (look.relief ?? 0.5);
  const surfaceMat = useDisposable(() => surfaceMaterial({ atmosphere: look.atmosphere, glow: look.glow, surface: look.surface, sea: look.sea }, displace), []);
  const cloudMat = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVertex,
        fragmentShader: cloudFragment,
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            uData: { value: null },
            uSunPos: { value: new THREE.Vector3() },
            uSunColor: { value: new THREE.Color() },
            uCloudColor: { value: new THREE.Color(look.cloudColor ?? "#ffffff") },
            uDrift: { value: 0 },
            uOpacity: { value: 0.92 },
          },
        ]),
        transparent: true,
        depthWrite: false,
        fog: true,
      }),
    [],
  );
  const haloMat = useDisposable(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
        uniforms: { uAtmo: { value: new THREE.Color(look.atmosphere) }, uSunPos: { value: new THREE.Vector3() }, uIntensity: { value: 1.1 } },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useLayoutEffect(() => {
    if (!baked) return;
    bindSurface(surfaceMat, baked, sun);
    cloudMat.uniforms.uData.value = baked.data;
    cloudMat.uniforms.uSunPos.value.copy(sun.position);
    cloudMat.uniforms.uSunColor.value.copy(sun.color);
    haloMat.uniforms.uSunPos.value.copy(sun.position);
  }, [surfaceMat, cloudMat, haloMat, baked, sun]);

  // Register for the camera and the orbit panel.
  useLayoutEffect(() => {
    worldRuntime[id] = { center: centre, radius, surface: surface.current, sun: sun.position };
    return () => {
      delete worldRuntime[id];
    };
  }, [id, centre, radius, sun]);

  const spin = useRef(seed);
  const focus = useRef(0);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1) * (useWorld.getState().reducedMotion ? 0.08 : 1);
    const orbiting = useWorld.getState().orbit === id;
    // Turning slows right down while being orbited, so landmarks hold still.
    spin.current += dt * look.spin * (orbiting ? 0.15 : 1);
    if (surface.current) surface.current.rotation.y = spin.current;
    cloudMat.uniforms.uDrift.value = spin.current * 0.12 + worldTime.value * 0.004;
    focus.current += ((orbiting ? 1 : 0) - focus.current) * (1 - Math.exp(-3 * dt));
    surfaceMat.uniforms.uFocus.value = focus.current;
  });

  const hasClouds = (look.clouds ?? 0) > 0;

  return (
    <InRange center={centre} range={DRAW_RANGE} ready={!!baked}>
      <group ref={anchor} position={center}>
        {solid && <Solid anchor={anchor} radius={radius * 1.04 + 0.4} />}
        <group rotation={[0, 0, look.axialTilt]}>
          <group ref={surface} scale={radius}>
            <Detailed distances={[0, radius * 7, radius * 20]}>
              <mesh geometry={spheres[0]} material={surfaceMat} />
              <mesh geometry={spheres[1]} material={surfaceMat} />
              <mesh geometry={spheres[2]} material={surfaceMat} />
            </Detailed>
            {children}
          </group>
          {hasClouds && <mesh geometry={spheres[1]} material={cloudMat} scale={radius * 1.022} />}
          {look.ring && <WorldRing radius={radius} ring={look.ring} />}
        </group>
        <mesh geometry={spheres[1]} material={haloMat} scale={radius * 1.14} />
        {baked && look.moons && look.moons.count > 0 && <Moons radius={radius} count={look.moons.count} sun={sun} seed={seed} />}
        {look.surface !== "gas" && <Meteors radius={radius} seed={seed} />}
      </group>
    </InRange>
  );
}

/** Offers the orbit of the nearest world when the ship comes close (not on autopilot). */
function ApproachTracker() {
  useFrame(() => {
    const s = useWorld.getState();
    let near: string | null = null;
    if (s.phase === "exploring" && !s.travel && !s.surface) {
      let best = Infinity;
      for (const w of worlds) {
        const c = worldRuntime[w.id]?.center;
        if (!c) continue;
        const d = Math.hypot(ship.x - c.x, ship.z - c.z);
        if (d < approachRadius(w) && d < best) {
          best = d;
          near = w.id;
        }
      }
    }
    if (s.orbit) near = s.orbit;
    s.setNearWorld(near);
  });
  return null;
}

/**
 * The four explorable worlds (one per system), the giant over the Outer
 * Reach, and the tracker that offers a world's orbit when you fly close.
 */
export default function Worlds() {
  const giantCenter = useMemo<Vec3>(() => {
    const r = regionById[outerGiant.region];
    return [r.center[0] + outerGiant.offset[0], outerGiant.offset[1], r.center[1] + outerGiant.offset[2]];
  }, []);
  return (
    <>
      {worlds.map((w, i) => (
        <WorldBody key={w.id} id={w.id} region={w.region} center={worldCenter(w)} radius={w.radius} look={w.look} seed={11 + i * 17}>
          <LandmarkMarkers world={w} />
        </WorldBody>
      ))}
      {/* Technology moons circle the Knowledge World (outside its spinning surface). */}
      <group position={worldCenter(worlds.find((w) => w.id === "knowledge")!)}>
        <TechnologyMoons radius={worlds.find((w) => w.id === "knowledge")!.radius} />
      </group>
      <WorldBody id="giant" region={outerGiant.region} center={giantCenter} radius={outerGiant.radius} look={{ ...outerGiant.look, moons: { count: 2, color: "#ffffff" } }} seed={5} solid={false} />
      <ApproachTracker />
    </>
  );
}

/** Makes a world on the flight plane solid to the ship. */
function Solid({ anchor, radius }: { anchor: React.RefObject<THREE.Group | null>; radius: number }) {
  useCollider(anchor, radius);
  return null;
}
