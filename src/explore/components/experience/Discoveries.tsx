"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import BillboardStar from "@/explore/components/experience/primitives/BillboardStar";
import StarPoints, { type StarData } from "@/explore/components/experience/primitives/StarPoints";
import { discoveries, discoveryById, FIND_RADIUS } from "@/explore/data/discoveries";
import { useCollider } from "@/explore/hooks/useCollider";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { PALETTE } from "@/explore/lib/constants";
import { ship } from "@/explore/lib/ship";
import { worldTime } from "@/explore/lib/time";
import { useWorld } from "@/explore/store/world";
import type { Discovery } from "@/explore/types/world";

// ─── Optional discoveries in the scene ───────────────────────────────────────
// Each one is drawn only when the camera is near it, and found by flying
// close (horizontally — the ship flies on one plane). See src/data/discoveries.ts.

/** Live positions of things that move (the comet); everything else stays put. */
const live = new Map<string, THREE.Vector3>(discoveries.map((d) => [d.id, new THREE.Vector3(...d.position)]));

/** Draws its children only while the camera is within `range`. */
function Near({ id, range, children }: { id: string; range: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const p = live.get(id)!;
    const visible = Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < range;
    if (ref.current && ref.current.visible !== visible) ref.current.visible = visible;
  });
  return <group ref={ref}>{children}</group>;
}

/** A hidden golden star: faint until you're close, then it flares and is gone once found. */
function HiddenStar({ discovery }: { discovery: Discovery }) {
  const glow = useRef<THREE.Mesh>(null);
  const flare = useRef({ t: -1 });
  useFrame((_, delta) => {
    const mat = glow.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat || !glow.current) return;
    const found = useWorld.getState().found.includes(discovery.id);
    if (found && flare.current.t < 0) flare.current.t = 0;
    if (flare.current.t >= 0) {
      flare.current.t = Math.min(1.4, flare.current.t + Math.min(delta, 0.1));
      const k = flare.current.t / 1.4;
      mat.uniforms.uSize.value = 2.6 * (1 + k * 5);
      mat.uniforms.uIntensity.value = 2.4 * (1 - k) * (1 - k);
      glow.current.visible = k < 1;
      return;
    }
    // Barely there from afar; a clear golden spark up close.
    const d = Math.hypot(ship.x - discovery.position[0], ship.z - discovery.position[2]);
    mat.uniforms.uIntensity.value = 0.35 + 1.3 * (1 - THREE.MathUtils.smoothstep(d, 8, 60));
  });
  return (
    <BillboardStar
      ref={glow}
      position={discovery.position}
      size={2.6}
      color={PALETTE.warmYellow}
      rays={8}
      core={0.14}
      halo={0.5}
      rayAmount={1.3}
      intensity={0.4}
      pulse={0.35}
      phase={discovery.position[0]}
      rotationSpeed={0.15}
    />
  );
}

/** The wandering comet: a bright head and a tail streaming away from its motion. */
function Comet({ discovery }: { discovery: Discovery }) {
  const group = useRef<THREE.Group>(null);
  const tail = useRef<(THREE.Mesh | null)[]>([]);
  const [cx, cy, cz] = discovery.position;
  const at = (t: number, out: THREE.Vector3) => out.set(cx + Math.cos(t * 0.05) * 60, cy + Math.sin(t * 0.11) * 1.5, cz + Math.sin(t * 0.05) * 38);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const t = worldTime.value;
    const p = live.get(discovery.id)!;
    at(t, p);
    group.current?.position.copy(p);
    // Tail: where the head was a moment ago, fanning out.
    tail.current.forEach((m, i) => {
      if (!m) return;
      at(t - (i + 1) * 0.55, tmp);
      m.position.copy(tmp).sub(p);
    });
  });
  return (
    <group ref={group}>
      <BillboardStar size={5} color="#d9f2ff" core={0.12} halo={0.7} falloff={6} intensity={1.8} pulse={0.1} />
      {Array.from({ length: 7 }, (_, i) => (
        <BillboardStar
          key={i}
          ref={(m) => {
            tail.current[i] = m;
          }}
          size={4.4 - i * 0.35}
          color={i < 3 ? "#bfe6ff" : PALETTE.lavender}
          halo={0.6}
          falloff={5}
          intensity={0.55 - i * 0.06}
        />
      ))}
    </group>
  );
}

/** Someone else's explorer, tumbling slowly: a body, a dish, two solar wings and a blinking light. */
function Probe({ discovery }: { discovery: Discovery }) {
  const anchor = useRef<THREE.Group>(null);
  useCollider(anchor, 2.6);
  const body = useRef<THREE.Group>(null);
  const blink = useRef<THREE.MeshBasicMaterial>(null);
  const mats = useDisposable(
    () => ({
      hull: new THREE.MeshStandardMaterial({ color: "#8d93a8", metalness: 0.7, roughness: 0.45 }),
      foil: new THREE.MeshStandardMaterial({ color: "#c89b4a", metalness: 1, roughness: 0.35, emissive: "#3a2810", emissiveIntensity: 0.4 }),
      panel: new THREE.MeshStandardMaterial({ color: "#1d2b5c", metalness: 0.5, roughness: 0.3, emissive: "#0c1840", emissiveIntensity: 0.6 }),
    }),
    [],
  );
  const red = useMemo(() => new THREE.Color("#ff5a5a").multiplyScalar(3), []);
  useFrame(() => {
    const t = worldTime.value;
    if (body.current) body.current.rotation.set(t * 0.07, t * 0.11, Math.sin(t * 0.05) * 0.6);
    if (blink.current) blink.current.color.copy(red).multiplyScalar(Math.sin(t * 2.4) > 0.7 ? 1 : 0.08);
  });
  return (
    <group ref={anchor} position={discovery.position}>
      <group ref={body} scale={1.4}>
        <mesh material={mats.foil}>
          <boxGeometry args={[1.2, 1.2, 1.6]} />
        </mesh>
        <mesh material={mats.hull} position={[0, 0, -1.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[1.1, 0.6, 24, 1, true]} />
        </mesh>
        <mesh material={mats.hull} position={[0, 0, -1.7]}>
          <cylinderGeometry args={[0.04, 0.04, 1.2, 6]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} material={mats.panel} position={[s * 2.1, 0, 0]}>
            <boxGeometry args={[2.6, 0.05, 1.1]} />
          </mesh>
        ))}
        <mesh position={[0, 0.7, 0.6]}>
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshBasicMaterial ref={blink} color={red} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** A small frozen moon with a thin icy ring. */
function RogueMoon({ discovery }: { discovery: Discovery }) {
  const anchor = useRef<THREE.Group>(null);
  useCollider(anchor, 4.3);
  const moon = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (moon.current) moon.current.rotation.y = worldTime.value * 0.04;
  });
  return (
    <group ref={anchor} position={discovery.position}>
      <mesh ref={moon}>
        <icosahedronGeometry args={[4, 4]} />
        <meshStandardMaterial color="#b9c6dc" roughness={0.85} metalness={0.05} flatShading />
      </mesh>
      <mesh rotation={[-Math.PI / 2 + 0.35, 0, 0.2]}>
        <ringGeometry args={[5.4, 7.6, 96, 1]} />
        <meshBasicMaterial color="#cfe0ff" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <BillboardStar size={22} color="#9fb6e6" halo={0.25} falloff={5} intensity={0.25} />
    </group>
  );
}

const LANTERNS = 12;
const LANTERN_RING = 10;

/** Twelve lanterns hung in a circle, standing on its edge so the ship can fly through. */
function LanternRing({ discovery }: { discovery: Discovery }) {
  const ring = useRef<THREE.Group>(null);
  const bodies = useRef<THREE.InstancedMesh>(null);
  const glows = useMemo<StarData>(() => {
    const c = new THREE.Color();
    const d: StarData = {
      positions: new Float32Array(LANTERNS * 3),
      colors: new Float32Array(LANTERNS * 3),
      sizes: new Float32Array(LANTERNS),
      rays: new Float32Array(LANTERNS),
      phases: new Float32Array(LANTERNS),
      rotations: new Float32Array(LANTERNS),
    };
    for (let i = 0; i < LANTERNS; i++) {
      const a = (i / LANTERNS) * Math.PI * 2;
      d.positions.set([Math.cos(a) * LANTERN_RING, Math.sin(a) * LANTERN_RING, 0], i * 3);
      c.set(i % 2 ? PALETTE.warmYellow : "#ffb36b").multiplyScalar(2.2);
      d.colors.set([c.r, c.g, c.b], i * 3);
      d.sizes[i] = 1.6;
      d.rays[i] = 4;
      d.phases[i] = i * 0.7;
      d.rotations[i] = a;
    }
    return d;
  }, []);
  useLayoutEffect(() => {
    const m = bodies.current;
    if (!m) return;
    const mat = new THREE.Matrix4();
    for (let i = 0; i < LANTERNS; i++) {
      const a = (i / LANTERNS) * Math.PI * 2;
      mat.makeTranslation(Math.cos(a) * LANTERN_RING, Math.sin(a) * LANTERN_RING + 0.55, 0);
      m.setMatrixAt(i, mat);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, []);
  useFrame(() => {
    if (ring.current) ring.current.rotation.z = worldTime.value * 0.03;
  });
  return (
    <group position={discovery.position} rotation={[0, 0.3, 0]}>
      <group ref={ring} position={[0, LANTERN_RING - 1.5, 0]}>
        <instancedMesh ref={bodies} args={[undefined, undefined, LANTERNS]}>
          <cylinderGeometry args={[0.18, 0.32, 0.5, 6]} />
          <meshStandardMaterial color="#6b4c22" metalness={0.8} roughness={0.4} emissive="#4a2c0c" emissiveIntensity={0.5} />
        </instancedMesh>
        <StarPoints data={glows} attenuate twinkle={0.9} />
      </group>
    </group>
  );
}

/** A great armillary sphere, floating high: three gold rings turning about a glowing core. Fly beneath it. */
function Observatory({ discovery }: { discovery: Discovery }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const gold = useDisposable(
    () => new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.28, emissive: PALETTE.antiqueGold, emissiveIntensity: 0.55 }),
    [],
  );
  useFrame(() => {
    const t = worldTime.value;
    rings.current.forEach((r, i) => {
      if (r) r.rotation.set(i * 1.1 + t * 0.05 * (i + 1), t * 0.07 * (i % 2 ? -1 : 1), i * 0.6);
    });
  });
  return (
    <group position={discovery.position}>
      <group position={[0, 12, 0]}>
        {[9, 7.6, 6.2].map((r, i) => (
          <mesh
            key={r}
            ref={(m) => {
              rings.current[i] = m;
            }}
            material={gold}
          >
            <torusGeometry args={[r, 0.14, 10, 160]} />
          </mesh>
        ))}
        <BillboardStar size={8} color={PALETTE.warmYellow} rays={8} core={0.12} halo={0.6} intensity={1.6} pulse={0.1} />
      </group>
    </group>
  );
}

const RENDER: Record<string, (props: { discovery: Discovery }) => ReactNode> = {
  "rare-comet": Comet,
  "rare-probe": Probe,
  "rare-moon": RogueMoon,
  "landmark-lanterns": LanternRing,
  "landmark-observatory": Observatory,
};

/**
 * Every optional discovery, and the tracker that finds them: flying close
 * while exploring (not on autopilot) marks one found.
 */
export default function Discoveries() {
  useFrame(() => {
    const s = useWorld.getState();
    if (s.phase !== "exploring" || s.travel) return;
    for (const d of discoveries) {
      if (s.found.includes(d.id)) continue;
      const p = live.get(d.id)!;
      if (Math.hypot(ship.x - p.x, ship.z - p.z) < FIND_RADIUS[d.kind]) s.find(d.id);
    }
  });

  return (
    <>
      {discoveries.map((d) => {
        if (d.kind === "star") {
          return (
            <Near key={d.id} id={d.id} range={110}>
              <HiddenStar discovery={d} />
            </Near>
          );
        }
        const Render = RENDER[d.id];
        return Render ? (
          <Near key={d.id} id={d.id} range={260}>
            <Render discovery={discoveryById[d.id]} />
          </Near>
        ) : null;
      })}
    </>
  );
}

/** Where a discovery is right now (the comet moves). */
export const discoveryPosition = (id: string) => live.get(id);
