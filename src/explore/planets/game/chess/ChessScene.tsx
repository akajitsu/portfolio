"use client";

import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { explorer } from "@/explore/planets/core/runtime";
import { SITES } from "@/explore/planets/game/layout";
import { fitDistance, useGameCamera, useGameSession } from "@/explore/planets/game/kit";
import { currentFen, fileOf, hideCursor, loadPosition, pause, rankOf, resume, selectSquare, squareAt, useChess, type ChessPiece } from "@/explore/planets/game/chess/state";
import { useWorld } from "@/explore/store/world";
import type { Square } from "chess.js";

// The board stands on the pavilion's table; you play from the side facing
// the plaza (+z), the stars from the far side.
const SITE = SITES.chess;
const TABLE_TOP = 0.9;
/** One square, in world units. */
const S = 0.46;
const HALF = S * 4;
const BOARD_Y = 0.045;

/** A square's centre on the board (board-local). */
const squarePos = (sq: Square, out = new THREE.Vector3()) => out.set((fileOf(sq) - 3.5) * S, BOARD_Y, (4.5 - rankOf(sq)) * S);
/** A captured piece's place in the trays either side of the table. */
const trayPos = (p: ChessPiece, out = new THREE.Vector3()) => {
  const side = p.color === "b" ? 1 : -1; // what you take goes on your right
  const col = p.tray % 2;
  const row = Math.floor(p.tray / 2);
  return out.set(side * (2.62 + col * 0.3), 0.04, -1.5 + row * 0.42);
};

/**
 * The Chess Pavilion's game: a board on the table, its pieces, the squares
 * a picked-up piece can reach, the last move, a king in check — and the
 * opponent, a small star that hovers over the far side and thinks.
 */
export default function ChessScene() {
  useGameSession({ puppet: true });

  // Stand at the table's corner, watching the board.
  useEffect(() => {
    const x = SITE.x + 3.5;
    const z = SITE.z + 1.9;
    explorer.x = x;
    explorer.z = z;
    explorer.y = SITE.y;
    explorer.heading = Math.atan2(-(SITE.x - x), -(SITE.z - z));
    explorer.speed = 0;
    explorer.grounded = true;
    resume();
    // With ?debug, automated checks can read and set the position.
    const debug = new URLSearchParams(window.location.search).has("debug");
    const w = window as unknown as { __chess?: unknown };
    if (debug) w.__chess = { fen: currentFen, load: loadPosition, state: useChess.getState };
    return () => {
      pause();
      if (debug) delete w.__chess;
    };
  }, []);

  // Looking down the board from your side; further back on narrow screens.
  useGameCamera((shot, { aspect }) => {
    const steep = aspect < 1 ? 1.1 : 1.0; // elevation, radians
    const d = Math.min(8.2, fitDistance(HALF * 2 + 0.9, HALF * 2 * Math.sin(steep) + 1.4, aspect) * 1.18);
    shot.look.set(SITE.x, SITE.y + TABLE_TOP, SITE.z + 0.1);
    shot.pos.set(SITE.x, SITE.y + TABLE_TOP + Math.sin(steep) * d, SITE.z + Math.cos(steep) * d);
  }, 4);

  return (
    <group position={[SITE.x, SITE.y + TABLE_TOP, SITE.z]}>
      <Board />
      <Marks />
      <Pieces />
      <Trays />
      <Opponent />
    </group>
  );
}

// ─── The board ───────────────────────────────────────────────────────────────

function Board() {
  const assets = useMemo(() => {
    // The squares, the frame and its letters and numbers, painted once.
    const size = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d")!;
    const frame = 64;
    const cell = (size - frame * 2) / 8;
    g.fillStyle = "#2a2036";
    g.fillRect(0, 0, size, size);
    g.strokeStyle = "#e2b866";
    g.lineWidth = 4;
    g.strokeRect(frame - 10, frame - 10, size - (frame - 10) * 2, size - (frame - 10) * 2);
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        g.fillStyle = (r + f) % 2 === 0 ? "#efe2c4" : "#56619a";
        g.fillRect(frame + f * cell, frame + r * cell, cell, cell);
      }
    }
    g.fillStyle = "#e2b866";
    g.font = `600 ${frame * 0.5}px ui-sans-serif, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let i = 0; i < 8; i++) {
      g.fillText("abcdefgh"[i], frame + (i + 0.5) * cell, size - frame / 2);
      g.fillText(String(8 - i), frame / 2, frame + (i + 0.5) * cell);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const W = HALF * 2 + (HALF * 2 * frame * 2) / (size - frame * 2);
    return {
      W,
      top: new THREE.PlaneGeometry(W, W),
      topMat: new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55 }),
      base: new THREE.BoxGeometry(W + 0.06, 0.08, W + 0.06),
      baseMat: new THREE.MeshStandardMaterial({ color: "#2a2036", roughness: 0.6 }),
      texture,
    };
  }, []);
  useEffect(
    () => () => {
      assets.top.dispose();
      assets.topMat.dispose();
      assets.base.dispose();
      assets.baseMat.dispose();
      assets.texture.dispose();
    },
    [assets],
  );

  const hover = useRef<THREE.Mesh>(null);
  const toSquare = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const local = e.eventObject.worldToLocal(e.point.clone());
    // The plane is turned flat: its local y runs toward −z on the board.
    const f = Math.floor(local.x / S + 4);
    const r = Math.floor(4 + local.y / S) + 1;
    return f >= 0 && f < 8 && r >= 1 && r <= 8 ? squareAt(f, r) : null;
  };

  return (
    <group>
      <mesh geometry={assets.base} material={assets.baseMat} position={[0, 0, 0]} />
      <mesh
        geometry={assets.top}
        material={assets.topMat}
        position={[0, BOARD_Y - 0.004, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          hideCursor();
          const sq = toSquare(e);
          if (sq) selectSquare(sq);
        }}
        onPointerMove={(e) => {
          const sq = toSquare(e);
          if (!hover.current) return;
          hover.current.visible = !!sq;
          if (sq) squarePos(sq, hover.current.position).setY(BOARD_Y + 0.002);
        }}
        onPointerOut={() => hover.current && (hover.current.visible = false)}
      />
      <mesh ref={hover} visible={false} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[S, S]} />
        <meshBasicMaterial color="#fff4d6" transparent opacity={0.18} depthWrite={false} />
      </mesh>
    </group>
  );
}

// ─── What the board shows: selection, reach, the last move, check ───────────

function Marks() {
  const selected = useChess((s) => s.selected);
  const targets = useChess((s) => s.targets);
  const last = useChess((s) => s.last);
  const check = useChess((s) => s.check);
  const cursor = useChess((s) => s.cursor);
  const cursorShown = useChess((s) => s.cursorShown);
  const assets = useMemo(
    () => ({
      square: new THREE.PlaneGeometry(S, S),
      dot: new THREE.CircleGeometry(S * 0.16, 24),
      ring: new THREE.RingGeometry(S * 0.36, S * 0.46, 32),
      frame: new THREE.RingGeometry(S * 0.62, S * 0.7, 4, 1, Math.PI / 4),
      selected: new THREE.MeshBasicMaterial({ color: "#f3c66b", transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
      reach: new THREE.MeshBasicMaterial({ color: "#2f9a7c", transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
      take: new THREE.MeshBasicMaterial({ color: "#e0655c", transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      last: new THREE.MeshBasicMaterial({ color: "#f6d48a", transparent: true, opacity: 0.32, depthWrite: false }),
      check: new THREE.MeshBasicMaterial({ color: "#ff4a3d", transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }),
      cursor: new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(assets)) v.dispose();
    },
    [assets],
  );
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  const at = (sq: Square, lift: number): [number, number, number] => {
    const p = squarePos(sq);
    return [p.x, BOARD_Y + lift, p.z];
  };
  return (
    <group>
      {last && (
        <>
          <mesh geometry={assets.square} material={assets.last} position={at(last.from, 0.001)} rotation={flat} raycast={() => null} />
          <mesh geometry={assets.square} material={assets.last} position={at(last.to, 0.001)} rotation={flat} raycast={() => null} />
        </>
      )}
      {check && <mesh geometry={assets.square} material={assets.check} position={at(check, 0.002)} rotation={flat} raycast={() => null} />}
      {selected && <mesh geometry={assets.square} material={assets.selected} position={at(selected, 0.003)} rotation={flat} raycast={() => null} />}
      {targets.map((t) => (
        <mesh key={t.to} geometry={t.capture ? assets.ring : assets.dot} material={t.capture ? assets.take : assets.reach} position={at(t.to, 0.004)} rotation={flat} raycast={() => null} />
      ))}
      {cursorShown && <mesh geometry={assets.frame} material={assets.cursor} position={at(cursor, 0.005)} rotation={flat} raycast={() => null} />}
    </group>
  );
}

// ─── The pieces ──────────────────────────────────────────────────────────────

/** Turned profiles (radius, height) for each piece: simple, readable shapes. */
function lathe(points: [number, number][], segments = 28) {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
}

/**
 * The knight's horse head: a side profile, extruded and bevelled, turned to
 * face three-quarters toward the other side (so you see its profile, not the
 * back of its head).
 */
function knightHead() {
  // (forward, up), from the back of the neck round the ear, nose and jaw.
  // prettier-ignore
  const outline: [number, number][] = [
    [-0.1, 0.16], [-0.115, 0.27], [-0.09, 0.39], [-0.05, 0.47], [-0.03, 0.56], [-0.005, 0.5], [0.04, 0.48],
    [0.1, 0.42], [0.15, 0.35], [0.155, 0.3], [0.12, 0.28], [0.06, 0.31], [0.03, 0.27], [0.05, 0.2], [0.1, 0.16],
  ];
  const shape = new THREE.Shape(outline.map(([u, v]) => new THREE.Vector2(u, v)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 2, curveSegments: 4 });
  geo.translate(0, 0, -0.045);
  // Shape +x is "forward": face −z (the other side), then a quarter-turn toward −x.
  geo.rotateY(Math.PI / 2 + Math.PI / 4);
  geo.computeVertexNormals();
  return geo;
}

function usePieceKit() {
  const kit = useMemo(() => {
    const base: [number, number][] = [
      [0, 0],
      [0.16, 0],
      [0.165, 0.035],
      [0.13, 0.06],
    ];
    const geos: Record<string, THREE.BufferGeometry[]> = {
      p: [lathe([...base, [0.08, 0.1], [0.06, 0.2], [0.1, 0.22], [0.05, 0.24]]), new THREE.SphereGeometry(0.075, 20, 14).translate(0, 0.29, 0)],
      r: [lathe([...base, [0.1, 0.1], [0.095, 0.32], [0.13, 0.34], [0.13, 0.42], [0.09, 0.42], [0.09, 0.39], [0, 0.39]])],
      n: [lathe([...base, [0.1, 0.1], [0.085, 0.16], [0.12, 0.18], [0, 0.18]]), knightHead()],
      b: [lathe([...base, [0.08, 0.1], [0.06, 0.3], [0.11, 0.32], [0.05, 0.34], [0.09, 0.4], [0.07, 0.47], [0.02, 0.5], [0, 0.5]]), new THREE.SphereGeometry(0.03, 12, 8).translate(0, 0.53, 0)],
      q: [lathe([...base, [0.09, 0.1], [0.065, 0.38], [0.12, 0.42], [0.08, 0.44], [0.13, 0.54], [0.06, 0.55], [0, 0.55]])],
      k: [lathe([...base, [0.095, 0.1], [0.07, 0.42], [0.13, 0.46], [0.085, 0.48], [0.12, 0.58], [0, 0.6]])],
    };
    const crown = {
      q: new THREE.SphereGeometry(0.045, 16, 10).translate(0, 0.59, 0),
      k: [new THREE.BoxGeometry(0.035, 0.14, 0.035).translate(0, 0.66, 0), new THREE.BoxGeometry(0.1, 0.035, 0.035).translate(0, 0.67, 0)],
    };
    return {
      geos,
      crown,
      light: new THREE.MeshStandardMaterial({ color: "#f6eedd", roughness: 0.32, emissive: "#4a3a22", emissiveIntensity: 0.18 }),
      dark: new THREE.MeshStandardMaterial({ color: "#252a5c", roughness: 0.28, metalness: 0.25, emissive: "#121848", emissiveIntensity: 0.35 }),
      gold: new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.3, metalness: 0.7, emissive: "#6a4a12", emissiveIntensity: 0.35 }),
      shadow: new THREE.CircleGeometry(0.17, 20),
      shadowMat: new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.22, depthWrite: false }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const list of Object.values(kit.geos)) for (const g of list) g.dispose();
      kit.crown.q.dispose();
      for (const g of kit.crown.k) g.dispose();
      kit.light.dispose();
      kit.dark.dispose();
      kit.gold.dispose();
      kit.shadow.dispose();
      kit.shadowMat.dispose();
    },
    [kit],
  );
  return kit;
}

function Pieces() {
  const pieces = useChess((s) => s.pieces);
  const kit = usePieceKit();
  return (
    <group>
      {pieces.map((p) => (
        <Piece key={p.id} piece={p} kit={kit} />
      ))}
    </group>
  );
}

function Piece({ piece, kit }: { piece: ChessPiece; kit: ReturnType<typeof usePieceKit> }) {
  const ref = useRef<THREE.Group>(null);
  const anim = useRef({ from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, key: "", placed: false }).current;
  const reduce = useWorld((s) => s.reducedMotion);

  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const key = piece.square ?? `tray${piece.tray}`;
    if (key !== anim.key) {
      anim.key = key;
      if (piece.square) squarePos(piece.square, anim.to);
      else trayPos(piece, anim.to);
      if (!anim.placed || reduce) {
        g.position.copy(anim.to);
        anim.t = 1;
        anim.placed = true;
      } else {
        anim.from.copy(g.position);
        anim.t = 0;
      }
    }
    if (anim.t < 1) {
      anim.t = Math.min(1, anim.t + Math.min(delta, 1 / 30) / 0.42);
      const e = anim.t < 0.5 ? 2 * anim.t * anim.t : 1 - Math.pow(-2 * anim.t + 2, 2) / 2;
      g.position.lerpVectors(anim.from, anim.to, e);
      // Knights hop; everything else lifts just clear of the board.
      const span = anim.from.distanceTo(anim.to);
      g.position.y += Math.sin(anim.t * Math.PI) * (piece.type === "n" ? 0.35 : Math.min(0.18, 0.05 + span * 0.06));
    }
    const scale = piece.square ? 1 : 0.7;
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x || 1, scale, 1 - Math.exp(-8 * Math.min(delta, 1 / 30))));
  });

  const mat = piece.color === "w" ? kit.light : kit.dark;
  return (
    <group
      ref={ref}
      // Knights face the other side of the board.
      rotation={[0, piece.color === "w" ? 0 : Math.PI, 0]}
      onClick={(e) => {
        e.stopPropagation();
        hideCursor();
        if (piece.square) selectSquare(piece.square);
      }}
    >
      {kit.geos[piece.type].map((g, i) => (
        <mesh key={i} geometry={g} material={mat} />
      ))}
      {piece.type === "q" && <mesh geometry={kit.crown.q} material={kit.gold} />}
      {piece.type === "k" && kit.crown.k.map((g, i) => <mesh key={i} geometry={g} material={kit.gold} />)}
      <mesh geometry={kit.shadow} material={kit.shadowMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} raycast={() => null} />
    </group>
  );
}

/** Low gold-rimmed trays beside the table for what's been taken. */
function Trays() {
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 2.77, 0, 0.05]}>
          <mesh position={[0, -0.02, 0]}>
            <boxGeometry args={[0.72, 0.06, 3.7]} />
            <meshStandardMaterial color="#3a2c3e" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.47, 0]}>
            <cylinderGeometry args={[0.06, 0.1, 0.86, 8]} />
            <meshStandardMaterial color="#e2b866" roughness={0.35} metalness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ─── The opponent ────────────────────────────────────────────────────────────

/** A small star over the far side: it turns slowly, and quickly while it thinks. */
function Opponent() {
  const ref = useRef<THREE.Group>(null);
  const core = useRef<THREE.MeshStandardMaterial>(null);
  const state = useRef({ spin: 0, t: 0 }).current;
  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const thinking = useChess.getState().thinking;
    state.t += dt;
    state.spin += dt * (thinking ? 4 : 0.6);
    if (!ref.current) return;
    ref.current.rotation.y = state.spin;
    ref.current.position.y = 1.35 + Math.sin(state.t * 1.4) * 0.06;
    if (core.current) core.current.emissiveIntensity = THREE.MathUtils.lerp(core.current.emissiveIntensity, thinking ? 2.4 + Math.sin(state.t * 9) * 0.6 : 1.3, 1 - Math.exp(-6 * dt));
  });
  return (
    <group ref={ref} position={[0, 1.35, -HALF - 0.9]}>
      <mesh>
        <octahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial ref={core} color="#fff1c8" emissive="#ffcf6a" emissiveIntensity={1.3} toneMapped={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.36, 0.012, 6, 48]} />
        <meshBasicMaterial color="#e2b866" toneMapped={false} />
      </mesh>
    </group>
  );
}
