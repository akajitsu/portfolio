"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameCategories, type GameEntry } from "@/explore/data/games";
import { worldById, worldCenter } from "@/explore/data/worlds";
import { useDisposable } from "@/explore/hooks/useDisposable";
import { gallery, sceneHover } from "@/explore/lib/cursor";
import { addInteractable, type Interactable } from "@/explore/lib/interactables";
import { ship } from "@/explore/lib/ship";
import { worldTime } from "@/explore/lib/time";
import { useWorld } from "@/explore/store/world";

// ─── Games I love, in the universe ───────────────────────────────────────────
// The games from the portfolio's own list (src/data/games.ts) float around
// the Creative World as small framed cards of their artwork — one tilted ring
// per category, slowly turning. The cursor names a card; near the world, a
// click opens it in the About panel (its full place in "Games I love").

const WORLD_ID = "creative";
const WORLD = worldById[WORLD_ID];
const CENTER = new THREE.Vector3(...worldCenter(WORLD));
/** One ring per category, outside the world's own ring (which reaches 2.2 radii). */
const RINGS = [
  { radius: 27, tilt: new THREE.Euler(0.32, 0.4, 0.12), speed: 0.016 },
  { radius: 31.5, tilt: new THREE.Euler(-0.24, 1.3, -0.16), speed: -0.012 },
  { radius: 36, tilt: new THREE.Euler(0.46, 2.4, 0.06), speed: 0.009 },
];
/** The cards keep the artwork's shape (460 × 215). */
const CARD_W = 3.4;
const CARD_H = (CARD_W * 215) / 460;
/** Within this distance of the world (or orbiting it), a click on a card opens it. */
const NEAR = 60;
/** The atlas: every card's artwork, framed, in one texture (one draw call for them all). Kept small: a quick upload. */
const CELL_W = 256;
const CELL_H = 120;
const COLS = 6;
const ATLAS_W = CELL_W * COLS;
const ATLAS_H = CELL_H * 4;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const vertexShader = /* glsl */ `
attribute vec4 aCell;   // where the card's artwork sits in the atlas: u, v, width, height
attribute vec2 aState;  // x: how visible, y: hovered
varying vec2 vUv;
varying vec2 vState;
void main() {
  vUv = aCell.xy + uv * aCell.zw;
  vState = aState;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec2 vState;
// The atlas is uploaded as plain bytes (a quicker upload than an sRGB texture), so decode it here.
vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
void main() {
  vec4 c = texture2D(uAtlas, vUv);
  c.rgb = srgbToLinear(c.rgb);
  float a = c.a * vState.x;
  if (a < 0.02) discard;
  gl_FragColor = vec4(c.rgb * (0.8 + 0.35 * vState.y), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

type Card = { game: GameEntry; ring: number; angle: number; cell: number };

/**
 * Paints every card (artwork in a gold frame; a name plate where there's no
 * artwork) into one image. Kept off the frame budget: each artwork is decoded
 * and scaled by the browser off the main thread (createImageBitmap), painted
 * into an off-screen canvas, and handed over as a finished bitmap — which the
 * graphics card takes without reading a page canvas back.
 */
async function paintAtlas(cards: Card[], font: string): Promise<ImageBitmap | HTMLCanvasElement | null> {
  const w = CELL_W - 8;
  const h = CELL_H - 8;
  const art = await Promise.all(
    cards.map(async ({ game }) => {
      if (!game.art) return null;
      try {
        const blob = await (await fetch(game.art)).blob();
        return await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
      } catch {
        return null;
      }
    }),
  );
  const offscreen = typeof OffscreenCanvas !== "undefined";
  const canvas = offscreen ? new OffscreenCanvas(ATLAS_W, ATLAS_H) : Object.assign(document.createElement("canvas"), { width: ATLAS_W, height: ATLAS_H });
  const g = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!g) return null;
  cards.forEach(({ game }, i) => {
    const x = (i % COLS) * CELL_W + 4;
    const y = Math.floor(i / COLS) * CELL_H + 4;
    const shape = () => {
      g.beginPath();
      g.roundRect(x, y, w, h, 11);
    };
    g.save();
    shape();
    g.clip();
    const img = art[i];
    if (img) {
      g.drawImage(img, x, y, w, h);
      img.close();
    } else {
      g.fillStyle = "#121a3a";
      g.fillRect(x, y, w, h);
      g.fillStyle = "#f6efdd";
      g.font = `600 18px ${font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(game.name.toUpperCase(), x + w / 2, y + h / 2);
    }
    g.restore();
    shape();
    g.lineWidth = 3;
    g.strokeStyle = "rgba(226, 184, 102, 0.9)";
    g.stroke();
  });
  return offscreen ? (canvas as OffscreenCanvas).transferToImageBitmap() : (canvas as HTMLCanvasElement);
}

export default function GameGallery() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const gl = useThree((s) => s.gl);
  const phase = useWorld((s) => s.phase);
  const hovered = useRef(-1);
  const appear = useRef(0);
  const ready = useRef(false);

  const cards = useMemo<Card[]>(() => {
    let cell = 0;
    return gameCategories.flatMap((category, ring) =>
      category.games.map((game, k) => ({ game, ring, angle: (k / category.games.length) * Math.PI * 2 + ring * 0.7, cell: cell++ })),
    );
  }, []);
  const n = cards.length;
  const levels = useMemo(() => ({ hover: new Float32Array(n), visible: new Array<boolean>(n).fill(false) }), [n]);

  const geometry = useDisposable(() => {
    const g = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const cell = new Float32Array(n * 4);
    cards.forEach((c, i) => {
      const cx = (c.cell % COLS) * CELL_W;
      const cy = Math.floor(c.cell / COLS) * CELL_H;
      // The atlas goes in unflipped (bitmaps can't be flipped on upload): its top
      // row is v = 0, so the card's bottom edge reads the cell's bottom row.
      cell.set([cx / ATLAS_W, (cy + CELL_H) / ATLAS_H, CELL_W / ATLAS_W, -CELL_H / ATLAS_H], i * 4);
    });
    g.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 4));
    const state = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    state.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aState", state);
    return g;
  }, [cards, n]);

  // Until the artwork is painted, a clear texture: the same shader throughout (compiled with the rest).
  const blank = useDisposable(() => {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const material = useDisposable(
    () => new THREE.ShaderMaterial({ uniforms: { uAtlas: { value: blank } }, vertexShader, fragmentShader, transparent: true, fog: false }),
    [blank],
  );

  // Paint the artwork once the visitor is in and the arrival has settled — at
  // an idle moment, so it never lands on a busy frame.
  useEffect(() => {
    if (phase !== "exploring" || ready.current) return;
    let live = true;
    let idle = 0;
    const paint = () => {
      const font = getComputedStyle(document.body).fontFamily || "sans-serif";
      void paintAtlas(cards, font).then((image) => {
        if (!live || !image) return;
        const texture = new THREE.Texture(image);
        texture.flipY = false; // see the cell coordinates above
        texture.colorSpace = THREE.NoColorSpace; // decoded in the shader
        texture.anisotropy = 4;
        texture.needsUpdate = true;
        // Sent to the graphics card now, in this quiet moment, rather than mid-frame on first use.
        gl.initTexture(texture);
        material.uniforms.uAtlas.value = texture;
        ready.current = true;
      });
    };
    const wait = window.setTimeout(() => {
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(paint, { timeout: 2500 });
      else paint();
    }, 1500);
    return () => {
      live = false;
      window.clearTimeout(wait);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [phase, cards, material, gl]);
  useEffect(
    () => () => {
      const t = material.uniforms.uAtlas.value as THREE.Texture;
      if (t !== blank) t.dispose();
    },
    [material, blank],
  );

  // Each card can be framed by the camera when its place in the About panel opens.
  const entries = useMemo<Interactable[]>(
    () => [
      // The whole collection ("Open Games I love"): the world with its rings around it.
      { destination: "welcome", item: "games", label: "Games I love", x: CENTER.x, y: CENTER.y, z: CENTER.z, radius: 0, frameRadius: 40 },
      ...cards.map((c) => ({ destination: "welcome" as const, item: `games:${c.game.slug}`, label: c.game.name, x: 0, y: 0, z: 0, radius: 0, frameRadius: 4.5 })),
    ],
    [cards],
  );
  useEffect(() => {
    const off = entries.map((e) => addInteractable(e));
    return () => off.forEach((f) => f());
  }, [entries]);

  const tmp = useMemo(() => new THREE.Vector3(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ camera }, delta) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(delta, 0.1);
    const s = useWorld.getState();
    gallery.near = Math.hypot(ship.x - CENTER.x, ship.z - CENTER.z) < NEAR || s.orbit === WORLD_ID;
    if (ready.current) appear.current = Math.min(1, appear.current + dt / 1.2);
    // Asleep with its star system (far away): nothing to hover either.
    let shown = s.phase === "exploring";
    for (let o: THREE.Object3D | null = m; o && shown; o = o.parent) shown = o.visible;
    const t = s.reducedMotion ? 0 : worldTime.value;
    const state = geometry.getAttribute("aState") as THREE.InstancedBufferAttribute;
    cards.forEach((card, i) => {
      const ring = RINGS[card.ring];
      const a = card.angle + t * ring.speed;
      tmp
        .set(Math.cos(a) * ring.radius, Math.sin(t * 0.5 + i * 1.7) * 0.5, Math.sin(a) * ring.radius)
        .applyEuler(ring.tilt)
        .add(CENTER);
      const d = tmp.distanceTo(camera.position);
      // Faint from across the system (the opening view stays calm), full once
      // you're close, and out of the way when it drifts between the camera and
      // the ship (which flies about 13 units ahead of it).
      const fade = (1 - 0.8 * smoothstep(45, 120, d)) * smoothstep(6, 14, d) * appear.current;
      levels.hover[i] += ((hovered.current === i ? 1 : 0) - levels.hover[i]) * (1 - Math.exp(-10 * dt));
      levels.visible[i] = shown && fade > 0.25;
      state.setXY(i, fade, levels.hover[i]);
      dummy.position.copy(tmp);
      dummy.quaternion.copy(camera.quaternion); // always facing the viewer
      dummy.scale.setScalar(1 + 0.12 * levels.hover[i]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      const e = entries[i + 1];
      e.x = tmp.x;
      e.y = tmp.y;
      e.z = tmp.z;
    });
    m.instanceMatrix.needsUpdate = true;
    state.needsUpdate = true;
  });

  const leave = () => {
    hovered.current = -1;
    if (sceneHover.current?.kind === "game") sceneHover.current = null;
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const i = e.instanceId;
    if (i === undefined || !levels.visible[i]) return leave();
    e.stopPropagation();
    hovered.current = i;
    const { slug, name, genre } = cards[i].game;
    sceneHover.current = { kind: "game", slug, name, genre };
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const i = e.instanceId;
    const s = useWorld.getState();
    if (i === undefined || !levels.visible[i] || s.phase !== "exploring" || s.panel !== null || !gallery.near) return;
    e.stopPropagation();
    s.openPanel({ destination: "welcome", item: `games:${cards[i].game.slug}` });
  };
  useEffect(() => leave, []);

  // The cards move, so their bounds are set once, wide enough for every ring (for pointer tests).
  const bounds = useMemo(() => new THREE.Sphere(CENTER.clone(), RINGS[RINGS.length - 1].radius + CARD_W + 2), []);

  return (
    <instancedMesh
      ref={(m) => {
        mesh.current = m;
        if (m) m.boundingSphere = bounds;
      }}
      args={[geometry, material, n]}
      frustumCulled={false}
      onPointerMove={onMove}
      onPointerOut={leave}
      onClick={onClick}
    />
  );
}
