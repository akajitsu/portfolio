"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import { explorer, heightAt } from "@/explore/planets/core/runtime";
import { SITES } from "@/explore/planets/game/layout";
import { useGameCamera, useGameSession, useHeldKeys } from "@/explore/planets/game/kit";
import { ANGLE_MAX, BALL_R, BALL_START, HEAD_PIN, LANE_HALF, LANE_Y, PIN_COM, SPOTS, createLane } from "@/explore/planets/game/bowling/physics";
import { aim, leaveBowling, nudge, release, scoreBall, startCharge, swingMeter, turn, useBowling } from "@/explore/planets/game/bowling/state";

// The lane on Bowling Island runs toward −x: you bowl from its east end
// (+x) at the pins on the deck at its west end (see ./physics).
const SITE = SITES.bowling;

/**
 * Bowling: real rigid-body physics (cannon-es) for the ball and ten pins on
 * the lane, gutters and deck. Point to aim, hold to swing the power meter,
 * release to bowl; the pins fall as they fall.
 */
export default function BowlingScene() {
  useGameSession({ puppet: true });
  const gl = useThree((s) => s.gl);
  const keys = useHeldKeys(["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "KeyQ", "KeyE", "Space"]);

  // ─── The physical world (./physics) ──────────────────────────────────────
  const sim = useMemo(createLane, []);
  const rack = sim.rack;

  const run = useRef({ rolls: null as number[] | null, settle: 0 }).current;

  useEffect(() => {
    rack(useBowling.getState().standing);
    // Stand at the line, the ball in hand.
    explorer.heading = Math.PI / 2;
    explorer.speed = 0;
    // With ?debug, automated checks can read the game and the physics.
    const debug = new URLSearchParams(window.location.search).has("debug");
    const w = window as unknown as { __bowling?: unknown };
    if (debug) w.__bowling = { state: useBowling.getState, set: useBowling.setState, aim, pins: () => sim.pins.map((b, i) => ({ in: sim.inWorld[i], y: b.position.y })), ball: () => ({ ...sim.ball.position }) };
    return () => {
      leaveBowling();
      if (debug) delete w.__bowling;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hold the mouse / finger to charge, let go to bowl.
  useEffect(() => {
    const el = gl.domElement;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      startCharge();
    };
    const up = () => release();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [gl]);

  // Space: hold to charge, release to bowl.
  const space = useRef(false);

  const ballMesh = useRef<THREE.Mesh>(null);
  const pinGroups = useRef<(THREE.Group | null)[]>([]);
  const guide = useRef<THREE.InstancedMesh>(null);
  const m4 = useMemo(() => new THREE.Matrix4(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const st = useBowling.getState();

    // A new game (Restart) or a new ball: rack the pins again.
    if (run.rolls !== st.rolls) {
      if (run.rolls !== null && st.phase === "aim") rack(st.standing);
      run.rolls = st.rolls;
    }

    // Controls while aiming.
    if (st.phase === "aim") {
      const side = (keys.has("ArrowRight") || keys.has("KeyD") ? -1 : 0) + (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0);
      if (side) nudge(side * dt * 0.9);
      const tilt = (keys.has("KeyQ") ? 1 : 0) - (keys.has("KeyE") ? 1 : 0);
      if (tilt) turn(tilt * dt * 0.08);
      if (keys.has("Space") && !space.current) {
        space.current = true;
        startCharge();
      }
    }
    if (!keys.has("Space") && space.current) {
      space.current = false;
      release();
    }
    swingMeter();

    const { ball } = sim;
    if (st.phase === "aim") {
      // While aiming, the lane always matches the card: exactly the standing pins, on their spots.
      if (!sim.racked(st.standing)) rack(st.standing);
      sim.hold(aim.offset);
      // The bowler stands behind the ball.
      explorer.x = SITE.x + BALL_START + 0.9;
      explorer.z = SITE.z + aim.offset - 0.5;
      explorer.y = heightAt(explorer.x, explorer.z);
    }

    // Bowl.
    if (aim.throwAt !== null) {
      sim.bowl(aim.offset, aim.angle, aim.throwAt, aim.spin);
      run.settle = 0;
      aim.throwAt = null;
      explorer.reach = 1;
      explorer.landed = 0.35;
    }

    if (st.phase === "rolling" || st.phase === "settling") {
      const done = sim.step(dt);
      if (st.phase === "rolling") {
        if (done) useBowling.setState({ phase: "settling" });
      } else {
        run.settle += dt;
        if (run.settle > 1.9) {
          scoreBall(sim.standing(), sim.run.gutter);
          const next = useBowling.getState();
          run.rolls = next.rolls;
          if (next.phase === "aim") rack(next.standing);
        }
      }
    }

    // Draw what the physics says.
    if (ballMesh.current) {
      ballMesh.current.position.set(ball.position.x, ball.position.y, ball.position.z);
      ballMesh.current.quaternion.set(ball.quaternion.x, ball.quaternion.y, ball.quaternion.z, ball.quaternion.w);
    }
    sim.pins.forEach((b, i) => {
      const g = pinGroups.current[i];
      if (!g) return;
      g.visible = sim.inWorld[i];
      g.position.set(b.position.x, b.position.y, b.position.z);
      g.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    });

    // The aiming line: dots down the lane, bending with the hook.
    const gd = guide.current;
    if (gd) {
      gd.visible = st.phase === "aim";
      if (gd.visible) {
        let x = BALL_START - 0.4;
        let z = aim.offset;
        let vz = Math.sin(aim.angle);
        const vx = -Math.cos(aim.angle);
        for (let i = 0; i < GUIDE_DOTS; i++) {
          m4.makeTranslation(x, LANE_Y + 0.006, z);
          gd.setMatrixAt(i, m4);
          x += vx * 0.55;
          z += vz * 0.55;
          if (x < 2) vz += aim.spin * 0.012;
        }
        gd.instanceMatrix.needsUpdate = true;
      }
    }
  });

  // The camera: behind the ball while aiming, along with it as it rolls, then at the pins.
  useGameCamera((shot, { aspect }) => {
    const st = useBowling.getState();
    const narrow = aspect < 1 ? 1 : 0;
    const b = sim.ball.position;
    if (st.phase === "aim" || st.phase === "over") {
      // Over the bowler's left shoulder.
      shot.pos.set(BALL_START + 2.9 + narrow * 1.4, LANE_Y + 1.7 + narrow * 0.8, aim.offset * 0.6 + 0.55);
      shot.look.set(HEAD_PIN - 0.6, LANE_Y - 0.15, aim.offset * 0.2);
    } else if (st.phase === "rolling") {
      shot.pos.set(Math.max(b.x + 2.5, -4.6) + narrow, LANE_Y + 1.0 + narrow * 0.6, b.z * 0.5);
      shot.look.set(HEAD_PIN - 0.8, LANE_Y + 0.15, b.z * 0.2);
    } else {
      shot.pos.set(-5.4 + narrow, LANE_Y + 1.45 + narrow * 0.6, 0);
      shot.look.set(HEAD_PIN - 0.7, LANE_Y + 0.1, 0);
    }
    shot.pos.x += SITE.x;
    shot.pos.y += SITE.y;
    shot.pos.z += SITE.z;
    shot.look.x += SITE.x;
    shot.look.y += SITE.y;
    shot.look.z += SITE.z;
  }, 3.2);

  // Point at the lane to aim.
  const aimAt = (e: ThreeEvent<PointerEvent>) => {
    if (useBowling.getState().phase !== "aim") return;
    const p = e.point;
    const dx = p.x - (SITE.x + BALL_START);
    const dz = p.z - (SITE.z + aim.offset);
    if (dx > -1.5) return; // too close to the ball to read a direction
    aim.angle = Math.max(-ANGLE_MAX, Math.min(ANGLE_MAX, Math.atan2(dz, -dx)));
  };

  return (
    <group position={[SITE.x, SITE.y, SITE.z]}>
      <Ball ref={ballMesh} />
      {SPOTS.map((_, i) => (
        <Pin key={i} ref={(g) => void (pinGroups.current[i] = g)} />
      ))}
      <GuideDots ref={guide} />
      <LaneDressing />
      {/* Where the pointer is on the lane sets the aim */}
      <mesh position={[-2, LANE_Y + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerMove={aimAt} onPointerDown={aimAt} visible={false}>
        <planeGeometry args={[18, 6]} />
      </mesh>
    </group>
  );
}

const GUIDE_DOTS = 12;

// ─── The pieces ──────────────────────────────────────────────────────────────

function useBallAssets() {
  return useMemo(() => {
    // Midnight blue with a scatter of gold stars.
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 256, 128);
    grad.addColorStop(0, "#1d2766");
    grad.addColorStop(0.5, "#33408f");
    grad.addColorStop(1, "#1a1f55");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = i % 5 === 0 ? "#ffe3a0" : "rgba(255, 236, 190, 0.7)";
      g.beginPath();
      g.arc(Math.random() * 256, 12 + Math.random() * 104, i % 5 === 0 ? 2.2 : 1, 0, Math.PI * 2);
      g.fill();
    }
    // Finger holes, so the roll reads.
    g.fillStyle = "#0b0e2a";
    for (const [x, y, r] of [
      [128, 40, 7],
      [118, 58, 6],
      [138, 58, 6],
    ] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    return { geo: new THREE.SphereGeometry(BALL_R, 32, 20), mat: new THREE.MeshStandardMaterial({ map, roughness: 0.18, metalness: 0.25, emissive: "#141a4a", emissiveIntensity: 0.35 }), map };
  }, []);
}

const Ball = ({ ref }: { ref: Ref<THREE.Mesh> }) => {
  const a = useBallAssets();
  useEffect(
    () => () => {
      a.geo.dispose();
      a.mat.dispose();
      a.map.dispose();
    },
    [a],
  );
  return <mesh ref={ref} geometry={a.geo} material={a.mat} />;
};

let pinKit: { body: THREE.LatheGeometry; band: THREE.TorusGeometry; white: THREE.MeshStandardMaterial; red: THREE.MeshStandardMaterial; users: number } | null = null;
function usePinKit() {
  const kit = useMemo(() => {
    if (!pinKit) {
      // The classic pin, base to crown (radius, height).
      const profile: [number, number][] = [
        [0, 0],
        [0.04, 0],
        [0.055, 0.04],
        [0.082, 0.14],
        [0.09, 0.2],
        [0.083, 0.27],
        [0.06, 0.34],
        [0.037, 0.4],
        [0.034, 0.44],
        [0.042, 0.5],
        [0.043, 0.535],
        [0.032, 0.575],
        [0, 0.6],
      ];
      pinKit = {
        body: new THREE.LatheGeometry(
          profile.map(([r, y]) => new THREE.Vector2(r, y)),
          20,
        ),
        band: new THREE.TorusGeometry(0.036, 0.006, 6, 20),
        white: new THREE.MeshStandardMaterial({ color: "#fbf7ee", roughness: 0.25, emissive: "#4a4030", emissiveIntensity: 0.12 }),
        red: new THREE.MeshStandardMaterial({ color: "#c8343a", roughness: 0.35 }),
        users: 0,
      };
    }
    pinKit.users++;
    return pinKit;
  }, []);
  useEffect(
    () => () => {
      kit.users--;
      if (kit.users === 0 && pinKit === kit) {
        kit.body.dispose();
        kit.band.dispose();
        kit.white.dispose();
        kit.red.dispose();
        pinKit = null;
      }
    },
    [kit],
  );
  return kit;
}

const Pin = ({ ref }: { ref: (g: THREE.Group | null) => void }) => {
  const k = usePinKit();
  return (
    <group ref={ref}>
      {/* The body's origin is its weight, PIN_COM above the base */}
      <group position={[0, -PIN_COM, 0]}>
        <mesh geometry={k.body} material={k.white} />
        <mesh geometry={k.band} material={k.red} position={[0, 0.405, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={k.band} material={k.red} position={[0, 0.43, 0]} rotation={[Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
};

const GuideDots = ({ ref }: { ref: Ref<THREE.InstancedMesh> }) => {
  const a = useMemo(() => ({ geo: new THREE.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2), mat: new THREE.MeshBasicMaterial({ color: "#ffe08a", transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }) }), []);
  useEffect(
    () => () => {
      a.geo.dispose();
      a.mat.dispose();
    },
    [a],
  );
  return <instancedMesh ref={ref} args={[a.geo, a.mat, GUIDE_DOTS]} frustumCulled={false} raycast={() => null} />;
};

/** The foul line and the arrows on the lane (bowlers aim by them). */
function LaneDressing() {
  const a = useMemo(() => {
    const arrow = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.09), new THREE.Vector2(0.05, -0.06), new THREE.Vector2(-0.05, -0.06)])).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
    return { arrow, line: new THREE.PlaneGeometry(0.04, LANE_HALF * 2).rotateX(-Math.PI / 2), mat: new THREE.MeshBasicMaterial({ color: "#5a2f1e" }), dot: new THREE.MeshBasicMaterial({ color: "#c8343a" }) };
  }, []);
  useEffect(
    () => () => {
      a.arrow.dispose();
      a.line.dispose();
      a.mat.dispose();
      a.dot.dispose();
    },
    [a],
  );
  return (
    <group position={[0, LANE_Y + 0.003, 0]}>
      <mesh geometry={a.line} material={a.dot} position={[BALL_START - 0.45, 0, 0]} raycast={() => null} />
      {[-3, -2, -1, 0, 1, 2, 3].map((i) => (
        <mesh key={i} geometry={a.arrow} material={a.mat} position={[1.6 - Math.abs(i) * 0.22, 0, i * 0.22]} raycast={() => null} />
      ))}
    </group>
  );
}
