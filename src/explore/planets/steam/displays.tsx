"use client";

import { useFrame, type ThreeElements } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { gameCategories } from "@/data/games";
import { TextPlate } from "@/explore/planets/core/props";
import { addCollider, type Collider } from "@/explore/planets/core/runtime";
import { marbleSlab, woodPlanks } from "@/explore/planets/game/surfaces";
import { useSteamKept } from "@/explore/planets/steam/data";
import { HALLS, LANDING, OBSERVATORY, type HallId } from "@/explore/planets/steam/layout";
import { useWorld } from "@/explore/store/world";
import type { SteamAchievements, SteamBadges, SteamFriends, SteamLibrary, SteamProfile, SteamRecent, SteamScreenshots } from "@/lib/steam/types";

// ─── What each Steam hall shows in the world ─────────────────────────────────
// Built from the same real data as the halls' panels: the favourites' art in
// frames (and my screenshots beside them), the games on the archive's
// shelves, the achievement trophy with its progress ring and the rarest
// achievements circling it, a constellation of friends, the recent games
// turning on a carousel, and the profile in the Observatory's ring with its
// badges in orbit. Where Steam hasn't shared something, the hall stands
// empty — nothing is invented.

const STEAM_BLUE = "#66c0f4";

/** A picture from a URL (Steam's image servers allow it; the favourites' art is the site's own), or null until it's in. */
function useImage(url: string | null, mipmaps = true) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    let loaded: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      url,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        t.generateMipmaps = mipmaps;
        if (!mipmaps) t.minFilter = THREE.LinearFilter;
        if (!live) return t.dispose();
        loaded = t;
        setTex(t);
      },
      undefined,
      () => {
        // Not there (an old game without art): the frame just stays plain.
      },
    );
    return () => {
      live = false;
      loaded?.dispose();
      setTex(null);
    };
  }, [url]);
  return tex;
}

/** A hall's place, turned so its front (+z) faces the way in (toward the Observatory). */
export function hallFrame(id: HallId) {
  const h = HALLS[id];
  return { position: [h.x, h.y, h.z] as [number, number, number], facing: Math.atan2(OBSERVATORY.x - h.x, OBSERVATORY.z - h.z) };
}

function Hall({ id, children }: { id: HallId; children: ReactNode }) {
  const f = hallFrame(id);
  return (
    <group position={f.position} rotation={[0, f.facing, 0]}>
      {children}
    </group>
  );
}

/** The Observatory's place, turned to face the landing. */
function observatoryFrame() {
  return { position: [OBSERVATORY.x, OBSERVATORY.y, OBSERVATORY.z] as [number, number, number], facing: Math.atan2(LANDING.x - OBSERVATORY.x, LANDING.z - OBSERVATORY.z) };
}

/**
 * Makes a display's parts solid (not to be walked or flown through), given
 * in its own frame (x across, z toward the way in, y up from its floor), for
 * as long as they're shown.
 */
function useSolids(frame: { position: [number, number, number]; facing: number }, parts: Collider[]) {
  const key = JSON.stringify(parts);
  const [fx, fy, fz] = frame.position;
  const f = frame.facing;
  useEffect(() => {
    const c = Math.cos(f);
    const s = Math.sin(f);
    const off = (JSON.parse(key) as Collider[]).map((p) => {
      const at = { x: fx + p.x * c + p.z * s, z: fz - p.x * s + p.z * c, y0: p.y0 === undefined ? undefined : fy + p.y0, y1: p.y1 === undefined ? undefined : fy + p.y1 };
      return addCollider(p.kind === "box" ? { ...p, ...at, rot: (p.rot ?? 0) + f } : { ...p, ...at });
    });
    return () => off.forEach((g) => g());
  }, [key, fx, fy, fz, f]);
}

/** A thin upright board (a picture, a sign) w wide, from y0 to y1, at (x, z) in a display's frame, turned by rot. */
const board = (x: number, z: number, w: number, y0: number | undefined, y1: number, rot = 0): Collider => ({ kind: "box", x, z, w: w / 2, d: 0.08, rot, y0, y1 });

const useReduced = () => useWorld((s) => s.reducedMotion);

/** Shared shapes and materials for the displays. */
function useParts() {
  const parts = useMemo(
    () => ({
      art: new THREE.PlaneGeometry(2.3, 1.075),
      frame: new THREE.BoxGeometry(2.42, 1.2, 0.06),
      post: new THREE.CylinderGeometry(0.05, 0.07, 1.5, 8),
      gold: new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.35, metalness: 0.6, emissive: "#c39a4e", emissiveIntensity: 0.25 }),
      stone: new THREE.MeshStandardMaterial({ color: "#e6eef6", roughness: 0.75 }),
      // Polished veined marble for the plinths; dark walnut for the shelves.
      marble: new THREE.MeshStandardMaterial({ map: marbleSlab(), roughness: 0.32 }),
      wood: new THREE.MeshStandardMaterial({ map: woodPlanks(6, [128, 84, 52]), roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: "#1b2838", roughness: 0.6 }),
      glow: new THREE.MeshBasicMaterial({ color: STEAM_BLUE, toneMapped: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(parts)) {
        if (v instanceof THREE.MeshStandardMaterial) v.map?.dispose();
        v.dispose();
      }
    },
    [parts],
  );
  return parts;
}
type Parts = ReturnType<typeof useParts>;

/**
 * A picture on a plane: the art once it's in, a dark panel till then. With
 * `twoSided`, the back shows the art too, the right way round (not mirrored).
 */
function Picture({ url, geometry, twoSided = false, cutout = false, ...props }: { url: string | null; geometry: THREE.BufferGeometry; twoSided?: boolean; cutout?: boolean } & Omit<ThreeElements["mesh"], "geometry">) {
  const tex = useImage(url);
  const side = twoSided ? THREE.FrontSide : THREE.DoubleSide;
  // A cutout (a badge, a frame) shows only its picture: nothing at all till it's in.
  if (cutout && !tex) return null;
  const look = tex ? <meshBasicMaterial map={tex} toneMapped={false} side={side} transparent={cutout} alphaTest={cutout ? 0.04 : 0} depthWrite={!cutout} /> : <meshStandardMaterial color="#1b2838" roughness={0.6} side={side} />;
  return (
    <mesh geometry={geometry} {...props}>
      {look}
      {twoSided && (
        <mesh geometry={geometry} rotation={[0, Math.PI, 0]}>
          {look}
        </mesh>
      )}
    </mesh>
  );
}

/** Everything the halls show. */
export default function HallDisplays() {
  const parts = useParts();
  return (
    <>
      <ObservatoryProfile />
      <FavouritesGallery parts={parts} />
      <LibraryShelves parts={parts} />
      <AchievementTrophy parts={parts} />
      <FriendsConstellation />
      <RecentCarousel parts={parts} />
    </>
  );
}

// ── The Observatory: the profile in the ring ─────────────────────────────────

function ObservatoryProfile() {
  const me = useSteamKept<SteamProfile>("profile");
  const badges = useSteamKept<SteamBadges>("badges");
  const reduce = useReduced();
  const orbit = useRef<THREE.Group>(null);
  const shapes = useMemo(
    () => ({
      disc: new THREE.CircleGeometry(1.35, 48),
      rim: new THREE.RingGeometry(1.35, 1.48, 48),
      // Steam's avatar frames are drawn 1.2× the avatar (square).
      frame: new THREE.PlaneGeometry(2.7 * 1.22, 2.7 * 1.22),
      badge: new THREE.PlaneGeometry(0.62, 0.62),
      mount: new THREE.CylinderGeometry(0.36, 0.36, 0.05, 28).rotateX(Math.PI / 2),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(shapes)) v.dispose();
    },
    [shapes],
  );
  useFrame((_, delta) => {
    if (orbit.current && !reduce) orbit.current.rotation.y += Math.min(delta, 0.1) * 0.22;
  });
  const facing = observatoryFrame().facing;
  const shown = badges?.badges.length ?? 0;
  // The avatar, the badges' orbit, the name board.
  useSolids(
    observatoryFrame(),
    me
      ? [
          board(0, 0, 3.0, 3.5, 6.5),
          board(0, 0, 3.4, 2.45, 3.45),
          ...(shown ? [{ kind: "ring" as const, x: 0, z: 0, r: 2.75, w: 0.36, y0: 4.32, y1: 5.68 }] : []),
        ]
      : [],
  );
  if (!me) return null;
  const status = me.playing ? `Playing ${me.playing.name}` : me.status === "offline" ? "Offline" : "Online";
  const list = badges?.badges.slice(0, 12) ?? [];
  return (
    <group position={[OBSERVATORY.x, OBSERVATORY.y, OBSERVATORY.z]} rotation={[0, facing, 0]}>
      <group position={[0, 5, 0]}>
        <Picture url={me.avatar || null} geometry={shapes.disc} />
        {me.avatarFrame ? (
          <Picture url={me.avatarFrame} geometry={shapes.frame} cutout position={[0, 0, 0.02]} />
        ) : (
          <mesh geometry={shapes.rim}>
            <meshBasicMaterial color={STEAM_BLUE} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
        )}
        {/* The badges, each on a gold mount, orbiting the avatar (always turned to face out). */}
        <group ref={orbit}>
          {list.map((b, i) => {
            const a = (i / list.length) * Math.PI * 2;
            return (
              <group key={b.id} position={[Math.sin(a) * 2.75, Math.sin(a * 2 + i) * 0.35, Math.cos(a) * 2.75]} rotation={[0, a, 0]}>
                <mesh geometry={shapes.mount}>
                  <meshStandardMaterial color="#e2b866" roughness={0.35} metalness={0.6} emissive="#c39a4e" emissiveIntensity={0.25} />
                </mesh>
                <Picture url={b.icon} geometry={shapes.badge} cutout twoSided position={[0, 0, 0.04]} />
              </group>
            );
          })}
        </group>
      </group>
      <TextPlate text={`${me.name}\n${me.level !== null ? `Level ${me.level} · ` : ""}${status}`} width={3.4} height={1.0} position={[0, 2.95, 0]} accent="#9fd4f7" border="rgba(102, 192, 244, 0.8)" />
    </group>
  );
}

// ── The favourites, framed ───────────────────────────────────────────────────

const FAVOURITE_FRAMES = 5;

function FavouritesGallery({ parts }: { parts: Parts }) {
  const shots = useSteamKept<SteamScreenshots>("screenshots");
  const shot = useMemo(() => ({ pic: new THREE.PlaneGeometry(1.92, 1.08), frame: new THREE.BoxGeometry(2.04, 1.2, 0.05) }), []);
  useEffect(
    () => () => {
      shot.pic.dispose();
      shot.frame.dispose();
    },
    [shot],
  );
  const arts = useMemo(
    () =>
      gameCategories
        .flatMap((c) => c.games)
        .filter((g) => g.art)
        .slice(0, FAVOURITE_FRAMES),
    [],
  );
  // Each frame on its post, and each screenshot on its.
  const shotCount = Math.min(6, shots?.shots.length ?? 0);
  useSolids(hallFrame("favorites"), [
    ...arts.map((_, i) => {
      const a = (i - (arts.length - 1) / 2) * 0.44;
      return board(Math.sin(a) * 6.2, -Math.cos(a) * 6.2, 2.42, undefined, 2.66, -a);
    }),
    ...Array.from({ length: shotCount }, (_, i) => {
      const a = (i % 2 ? 1 : -1) * (1.42 + Math.floor(i / 2) * 0.38);
      return board(Math.sin(a) * 6.6, -Math.cos(a) * 6.6, 2.04, undefined, 2.56, -a);
    }),
  ]);
  return (
    <Hall id="favorites">
      {arts.map((g, i) => {
        // On an arc across the far side, each turned to the hall's middle, a hand's width apart.
        const R = 6.2;
        const a = (i - (arts.length - 1) / 2) * 0.44;
        return (
          <group key={g.name} position={[Math.sin(a) * R, 0, -Math.cos(a) * R]} rotation={[0, -a, 0]}>
            <mesh geometry={parts.post} material={parts.gold} position={[0, 0.75, -0.02]} />
            <mesh geometry={parts.frame} material={parts.gold} position={[0, 2.05, -0.04]} />
            <Picture url={g.art ?? null} geometry={parts.art} position={[0, 2.05, 0]} />
          </group>
        );
      })}
      {/* My screenshots, framed along the hall's sides (three a side), each turned to its middle. */}
      {(shots?.shots ?? []).slice(0, 6).map((x, i) => {
        const side = i % 2 ? 1 : -1;
        const a = side * (1.42 + Math.floor(i / 2) * 0.38);
        const R = 6.6;
        return (
          <group key={x.id} position={[Math.sin(a) * R, 0, -Math.cos(a) * R]} rotation={[0, -a, 0]}>
            <mesh geometry={parts.post} material={parts.gold} position={[0, 0.75, -0.02]} />
            <mesh geometry={shot.frame} material={parts.gold} position={[0, 1.95, -0.035]} />
            <Picture url={x.image} geometry={shot.pic} position={[0, 1.95, 0]} />
          </group>
        );
      })}
    </Hall>
  );
}

// ── The library's shelves ────────────────────────────────────────────────────

const SHELF = { cols: 3, rows: 3, cases: 2 };

function LibraryShelves({ parts }: { parts: Parts }) {
  const lib = useSteamKept<SteamLibrary>("library");
  const shapes = useMemo(
    () => ({
      side: new THREE.BoxGeometry(0.12, 3.3, 0.7),
      board: new THREE.BoxGeometry(3.4, 0.08, 0.7),
      back: new THREE.BoxGeometry(3.4, 3.3, 0.06),
      cover: new THREE.PlaneGeometry(0.98, 0.46),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(shapes)) v.dispose();
    },
    [shapes],
  );
  const games = lib ? lib.games.slice(0, SHELF.cols * SHELF.rows * SHELF.cases) : [];
  // The bookcases.
  useSolids(
    hallFrame("library"),
    Array.from({ length: SHELF.cases }, (_, c): Collider => {
      const a = (c - 0.5) * 0.85;
      return { kind: "box", x: Math.sin(a) * 6, z: -Math.cos(a) * 6, w: 1.78, d: 0.38, rot: -a, y1: 3.32 };
    }),
  );
  return (
    <Hall id="library">
      {Array.from({ length: SHELF.cases }, (_, c) => {
        const a = (c - 0.5) * 0.85;
        const R = 6;
        return (
          <group key={c} position={[Math.sin(a) * R, 0, -Math.cos(a) * R]} rotation={[0, -a, 0]}>
            <mesh geometry={shapes.back} material={parts.dark} position={[0, 1.65, -0.32]} />
            <mesh geometry={shapes.side} material={parts.wood} position={[-1.7, 1.65, 0]} />
            <mesh geometry={shapes.side} material={parts.wood} position={[1.7, 1.65, 0]} />
            {[0, 1, 2, 3].map((r) => (
              <mesh key={r} geometry={shapes.board} material={parts.wood} position={[0, 0.1 + r * 1.06, 0]} />
            ))}
            {games.slice(c * SHELF.cols * SHELF.rows, (c + 1) * SHELF.cols * SHELF.rows).map((g, i) => {
              const col = i % SHELF.cols;
              const row = SHELF.rows - 1 - Math.floor(i / SHELF.cols);
              return <Picture key={g.appid} url={g.header} geometry={shapes.cover} position={[(col - 1) * 1.08, 0.42 + row * 1.06, 0.2]} />;
            })}
          </group>
        );
      })}
    </Hall>
  );
}

// ── The achievement trophy ───────────────────────────────────────────────────

function AchievementTrophy({ parts }: { parts: Parts }) {
  const ach = useSteamKept<SteamAchievements>("achievements");
  const reduce = useReduced();
  const spin = useRef<THREE.Group>(null);
  const shapes = useMemo(() => {
    // The cup: a lathe of its profile.
    const pts = [
      [0, 0],
      [0.55, 0],
      [0.55, 0.08],
      [0.18, 0.16],
      [0.12, 0.6],
      [0.2, 0.75],
      [0.62, 1.0],
      [0.7, 1.55],
      [0.64, 1.58],
      [0.56, 1.1],
      [0.18, 0.85],
      [0, 0.82],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return {
      cup: new THREE.LatheGeometry(pts, 32),
      plinth: new THREE.CylinderGeometry(1.1, 1.3, 0.9, 32),
      track: new THREE.TorusGeometry(2.4, 0.04, 8, 96),
      medal: new THREE.CylinderGeometry(0.22, 0.22, 0.04, 20),
      plate: new THREE.BoxGeometry(0.72, 0.72, 0.06),
      icon: new THREE.PlaneGeometry(0.6, 0.6),
    };
  }, []);
  const fraction = ach && ach.total ? ach.unlocked / ach.total : 0;
  const progress = useMemo(() => new THREE.TorusGeometry(2.4, 0.09, 10, 96, Math.max(0.0001, fraction * Math.PI * 2)), [fraction]);
  useEffect(
    () => () => {
      for (const v of Object.values(shapes)) v.dispose();
    },
    [shapes],
  );
  useEffect(() => () => progress.dispose(), [progress]);
  useFrame((_, delta) => {
    if (spin.current && !reduce) spin.current.rotation.y += Math.min(delta, 0.1) * 0.35;
  });
  const rarest = ach?.rarest ?? [];
  const medals = rarest.length ? 0 : ach ? Math.min(12, ach.recent.length) : 0;
  // The plinth and the cup, the medals (or icons) going round them, the board in front.
  useSolids(hallFrame("achievements"), [
    { kind: "circle", x: 0, z: -1.5, r: 1.3, y1: 0.9 },
    { kind: "circle", x: 0, z: -1.5, r: 0.9, y1: 2.9 },
    ...(rarest.length || medals ? [{ kind: "ring" as const, x: 0, z: -1.5, r: 3.1, w: 0.2, y0: rarest.length ? 1.34 : 1.53, y1: rarest.length ? 2.66 : 2.47 }] : []),
    ...(ach ? [board(0, 0.2, 2.8, undefined, 1.23)] : []),
  ]);
  return (
    <Hall id="achievements">
      <mesh geometry={shapes.plinth} material={parts.marble} position={[0, 0.45, -1.5]} />
      <mesh geometry={shapes.cup} material={parts.gold} position={[0, 0.9, -1.5]} scale={1.25} />
      <group position={[0, 2.6, -1.5]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh geometry={shapes.track}>
          <meshBasicMaterial color="#c7d5e0" transparent opacity={0.25} toneMapped={false} />
        </mesh>
        {ach && (
          <mesh geometry={progress} rotation={[0, 0, Math.PI / 2]}>
            <meshBasicMaterial color="#f6d48a" toneMapped={false} />
          </mesh>
        )}
      </group>
      {/* A medal for each of the latest unlocks, circling the cup */}
      {medals > 0 && (
        <group ref={spin} position={[0, 2.0, -1.5]}>
          {Array.from({ length: medals }, (_, i) => {
            const a = (i / medals) * Math.PI * 2;
            return <mesh key={i} geometry={shapes.medal} material={parts.gold} position={[Math.cos(a) * 3.1, Math.sin(i * 1.7) * 0.25, Math.sin(a) * 3.1]} rotation={[Math.PI / 2, 0, -a]} />;
          })}
        </group>
      )}
      {/* The rarest achievements (as the profile's showcase picks them), their own icons circling the cup. */}
      {rarest.length > 0 && (
        <group ref={spin} position={[0, 2.0, -1.5]}>
          {rarest.map((r, i) => {
            const a = (i / rarest.length) * Math.PI * 2;
            return (
              <group key={`${r.appid}-${i}`} position={[Math.sin(a) * 3.1, Math.sin(i * 1.7) * 0.3, Math.cos(a) * 3.1]} rotation={[0, a, 0]}>
                <mesh geometry={shapes.plate} material={parts.gold} />
                <Picture url={r.icon} geometry={shapes.icon} twoSided position={[0, 0, 0.035]} />
              </group>
            );
          })}
        </group>
      )}
      {ach && (
        <TextPlate
          text={ach.overall ? `${ach.overall.unlocked.toLocaleString("en-GB")} achievements\n${ach.overall.rare !== null ? `${ach.overall.rare} rare · ` : ""}${ach.overall.games ?? ach.games.length} games` : `${ach.unlocked} of ${ach.total}\nachievements unlocked`}
          width={2.8}
          height={0.95}
          position={[0, 0.75, 0.2]}
        />
      )}
    </Hall>
  );
}

// ── The friends, as a constellation ──────────────────────────────────────────

function FriendsConstellation() {
  const friends = useSteamKept<SteamFriends>("friends");
  const reduce = useReduced();
  const dome = useRef<THREE.Group>(null);
  const built = useMemo(() => {
    if (!friends || !friends.friends.length) return null;
    const list = friends.friends.slice(0, 160);
    const n = list.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const pts: THREE.Vector3[] = [];
    list.forEach((f, i) => {
      // A sky over the far side of the hall (±75° round, 8°–58° up), spread
      // evenly: the height steps with each friend, the bearing by the golden ratio.
      const t = (i + 0.5) / n;
      const el = THREE.MathUtils.degToRad(8 + t * 50);
      const az = (((i * 0.618034) % 1) - 0.5) * THREE.MathUtils.degToRad(150);
      const p = new THREE.Vector3(Math.sin(az) * Math.cos(el) * 6.5, 1.6 + Math.sin(el) * 6.5, -Math.cos(az) * Math.cos(el) * 6.5);
      pts.push(p);
      pos.set([p.x, p.y, p.z], i * 3);
      c.set(f.playing ? "#a3cf06" : f.status !== "offline" ? STEAM_BLUE : "#f2c46a");
      col.set([c.r, c.g, c.b], i * 3);
    });
    // Each star joined to its nearest neighbour: the constellation's lines.
    const line: number[] = [];
    pts.forEach((p, i) => {
      let best = -1;
      let bestD = Infinity;
      pts.forEach((q, j) => {
        const d = j !== i ? p.distanceToSquared(q) : Infinity;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      if (best >= 0) line.push(p.x, p.y, p.z, pts[best].x, pts[best].y, pts[best].z);
    });
    const stars = new THREE.BufferGeometry();
    stars.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    stars.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
    // A soft round star.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const sprite = new THREE.CanvasTexture(canvas);
    return { stars, lines, sprite, count: friends.count };
  }, [friends]);
  useEffect(
    () => () => {
      built?.stars.dispose();
      built?.lines.dispose();
      built?.sprite.dispose();
    },
    [built],
  );
  // The board under the stars.
  useSolids(hallFrame("friends"), built ? [board(0, -1.5, 2.4, 0.75, 1.65)] : []);
  useFrame(({ clock }) => {
    // A slow sway, so the sky feels alive (it stays in front of the way in).
    if (dome.current) dome.current.rotation.y = reduce ? 0 : Math.sin(clock.elapsedTime * 0.12) * 0.12;
  });
  return (
    <Hall id="friends">
      {built && (
        <>
          <group ref={dome}>
            <points geometry={built.stars}>
              <pointsMaterial vertexColors size={0.8} map={built.sprite} transparent depthWrite={false} toneMapped={false} sizeAttenuation />
            </points>
            <lineSegments geometry={built.lines}>
              <lineBasicMaterial color="#f6dca0" transparent opacity={0.6} toneMapped={false} />
            </lineSegments>
          </group>
          <TextPlate text={`${built.count} friends\non Steam`} width={2.4} height={0.9} position={[0, 1.2, -1.5]} accent="#9fd4f7" border="rgba(102, 192, 244, 0.8)" />
        </>
      )}
    </Hall>
  );
}

// ── The recent games, on a carousel ──────────────────────────────────────────

function RecentCarousel({ parts }: { parts: Parts }) {
  const recent = useSteamKept<SteamRecent>("recent");
  const reduce = useReduced();
  const wheel = useRef<THREE.Group>(null);
  const plinth = useMemo(() => new THREE.CylinderGeometry(1.0, 1.2, 0.5, 32), []);
  const ring = useMemo(() => new THREE.TorusGeometry(3.4, 0.035, 8, 96), []);
  useEffect(
    () => () => {
      plinth.dispose();
      ring.dispose();
    },
    [plinth, ring],
  );
  useFrame((_, delta) => {
    if (wheel.current && !reduce) wheel.current.rotation.y += Math.min(delta, 0.1) * 0.18;
  });
  const games = recent ? recent.games.slice(0, 6) : [];
  // The plinth, the wheel of pictures over it (high enough to walk under), or the note when there's nothing.
  useSolids(hallFrame("recent"), [
    { kind: "circle", x: 0, z: -1, r: 1.2, y1: 0.5 },
    ...(games.length ? [{ kind: "ring" as const, x: 0, z: -1, r: 3.5, w: 0.15, y0: 1.56, y1: 3.06 }] : []),
    ...(recent && games.length === 0 ? [board(0, -1, 2.6, 0.95, 1.85)] : []),
  ]);
  return (
    <Hall id="recent">
      <mesh geometry={plinth} material={parts.marble} position={[0, 0.25, -1]} />
      <mesh geometry={ring} material={parts.glow} position={[0, 0.55, -1]} rotation={[Math.PI / 2, 0, 0]} />
      <group ref={wheel} position={[0, 2.3, -1]}>
        {games.map((g, i) => {
          const a = (i / games.length) * Math.PI * 2;
          return <Picture key={g.appid} url={g.header} geometry={parts.art} twoSided position={[Math.sin(a) * 3.4, Math.sin(i * 2.1) * 0.2, Math.cos(a) * 3.4]} rotation={[0, a, 0]} />;
        })}
      </group>
      {recent && games.length === 0 && <TextPlate text={"Nothing played\nin the last two weeks"} width={2.6} height={0.9} position={[0, 1.4, -1]} />}
    </Hall>
  );
}
