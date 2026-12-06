"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import { explorer, walkInput } from "@/explore/planets/core/runtime";
import { SITES } from "@/explore/planets/game/layout";
import { useGameCamera, useGameSession, useHeldKeys } from "@/explore/planets/game/kit";
import { AREA, BALL_R, COURT_Y, RIM, createCourt, idealShot, isThree, meterSpeed, releasePoint, sweetSpot } from "@/explore/planets/game/basketball/physics";
import { buzzer, callForBall, hoop, leaveHoops, release, shotResult, startCharge, swingMeter, useHoops } from "@/explore/planets/game/basketball/state";

const SITE = SITES.basketball;
/** Where you start: the free-throw line. */
const START = { x: 0, z: -2.3 };
const WALK = 4.2;
const RUN = 6.8;
/** A hop as you shoot: how long (s) and how high. */
const HOP = { time: 0.55, height: 0.32 };
/** The rebounder sends the ball back this long after a shot comes down (s). */
const PASS_AFTER = 1.3;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Basketball: walk the court, shoot at the hoop. The ball is a rigid body
 * (cannon-es) that bounces off the rim, the backboard, the floor and you;
 * the shot meter sets how hard you shoot it, its sweet spot is where the
 * ball drops in from where you stand.
 */
export default function BasketballScene() {
  useGameSession({ puppet: true });
  const gl = useThree((s) => s.gl);
  const keys = useHeldKeys(["Space"]);
  const court = useMemo(createCourt, []);

  /** The shooter, in the court's coordinates. */
  const me = useRef({ x: START.x, z: START.z, vx: 0, vz: 0, heading: 0, hop: -1, dribble: 0 }).current;
  /** The ball between shots: whether the last shot was a three, the rebounder's countdown. */
  const run = useRef({ three: false, nextPass: 0, swish: 0, seconds: 0 }).current;

  useEffect(() => {
    court.movePlayer(me.x, me.z, 0);
    const debug = new URLSearchParams(window.location.search).has("debug");
    const w = window as unknown as { __hoops?: unknown };
    if (debug)
      w.__hoops = {
        state: useHoops.getState,
        set: useHoops.setState,
        hoop,
        ball: () => ({ x: court.ball.position.x, y: court.ball.position.y, z: court.ball.position.z, live: court.run.live }),
        me: () => ({ ...me }),
        place: (x: number, z: number) => Object.assign(me, { x, z, vx: 0, vz: 0 }),
      };
    // E asks for the ball back.
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyE" && !e.repeat) callForBall();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      leaveHoops();
      if (debug) delete w.__hoops;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hold the mouse / finger on the court to charge, let go to shoot.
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

  const space = useRef(false);
  const ballMesh = useRef<THREE.Mesh>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const net = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    let st = useHoops.getState();

    // ─── Shooting controls ───
    if (keys.has("Space") && !space.current) {
      space.current = true;
      startCharge();
    }
    if (!keys.has("Space") && space.current) {
      space.current = false;
      release();
    }
    swingMeter();

    // ─── Moving: toward the hoop is forward, side to side circles it ───
    const tx = RIM.x - me.x;
    const tz = RIM.z - me.z;
    const toRim = Math.hypot(tx, tz) || 1;
    const fx = tx / toRim;
    const fz = tz / toRim;
    let f = walkInput.forward;
    let r = walkInput.right;
    const len = Math.hypot(f, r);
    if (len > 1) {
      f /= len;
      r /= len;
    }
    // Set your feet to shoot: hardly moving while the meter swings.
    const top = (walkInput.sprint ? RUN : WALK) * (hoop.charging ? 0.25 : 1);
    const k = 1 - Math.exp(-12 * dt);
    me.vx += ((fx * f - fz * r) * top - me.vx) * k;
    me.vz += ((fz * f + fx * r) * top - me.vz) * k;
    me.x = Math.max(-AREA.x, Math.min(AREA.x, me.x + me.vx * dt));
    me.z = Math.max(AREA.z0, Math.min(AREA.z1, me.z + me.vz * dt));
    const dr = Math.hypot(me.x - RIM.x, me.z - RIM.z);
    if (dr < AREA.nearRim) {
      // Not right under the hoop.
      const ux = dr > 1e-3 ? (me.x - RIM.x) / dr : 0;
      const uz = dr > 1e-3 ? (me.z - RIM.z) / dr : 1;
      me.x = RIM.x + ux * AREA.nearRim;
      me.z = Math.max(AREA.z0, RIM.z + uz * AREA.nearRim);
    }
    const speed = Math.hypot(me.vx, me.vz);

    // ─── The shot ───
    if (hoop.throwAt !== null) {
      const from = releasePoint(me.x, me.z);
      court.shoot(from, meterSpeed(hoop.throwAt, idealShot(from)));
      // Some of your own movement goes with the ball (shooting on the run is harder).
      court.ball.velocity.x += me.vx * 0.5;
      court.ball.velocity.z += me.vz * 0.5;
      run.three = isThree(me.x, me.z);
      hoop.throwAt = null;
      me.hop = 0;
      explorer.reach = 1;
    }
    // (Letting go above changed the state: read it again.)
    st = useHoops.getState();

    // ─── The world ───
    court.movePlayer(me.x, me.z, dt);
    const event = court.step(dt);
    if (event) {
      shotResult({ made: event.kind === "make", rim: event.rim, board: event.board, three: run.three });
      run.nextPass = PASS_AFTER;
      if (event.kind === "make") run.swish = 1;
      st = useHoops.getState();
    }

    // ─── The clock ───
    if (st.phase === "play") {
      hoop.clock = Math.max(0, hoop.clock - dt);
      const secs = Math.ceil(hoop.clock);
      if (secs !== st.seconds) useHoops.setState({ seconds: secs });
      if (hoop.clock <= 0) buzzer(court.run.live);
      st = useHoops.getState();
    }

    // ─── The ball when it isn't in the air on a shot: catch it, or have it passed back ───
    const b = court.ball.position;
    const chestX = me.x + fx * 0.32;
    const chestZ = me.z + fz * 0.32;
    if (!st.holding && !court.run.live) {
      const near = Math.hypot(b.x - me.x, b.z - me.z) < 0.75 && b.y < COURT_Y + 1.9;
      const inHands = Math.hypot(b.x - chestX, b.y - (COURT_Y + 1.0), b.z - chestZ) < 0.6;
      if (near || inHands) {
        useHoops.setState({ holding: true });
        hoop.wantBall = false;
        st = useHoops.getState();
      } else if (st.phase !== "over") {
        run.nextPass -= dt;
        if (hoop.wantBall) run.nextPass = Math.min(run.nextPass, 0);
        if (run.nextPass <= 0) {
          court.pass({ x: b.x, y: b.y, z: b.z }, { x: chestX, y: COURT_Y + 1.0, z: chestZ }, 0.8);
          hoop.wantBall = false;
          run.nextPass = 1.9; // again, if it doesn't reach you
        }
      }
    }
    if (st.holding) {
      // In your hands: up over your head while you aim, bounced at your side as you move.
      if (hoop.charging) court.hold(me.x + fx * 0.12, COURT_Y + 1.5 + hoop.power * 0.12, me.z + fz * 0.12);
      else if (speed > 0.6) {
        me.dribble += dt * (2.2 + speed * 0.25);
        const side = 0.3;
        const y = COURT_Y + BALL_R + 0.62 * Math.abs(Math.cos(me.dribble * Math.PI));
        court.hold(me.x + fx * 0.25 - fz * side, y, me.z + fz * 0.25 + fx * side);
      } else court.hold(chestX, COURT_Y + 0.95, chestZ);
    }

    // ─── The shooter (the explorer, as a puppet) ───
    let lift = 0;
    if (me.hop >= 0) {
      me.hop += dt;
      const t = me.hop / HOP.time;
      if (t >= 1) {
        me.hop = -1;
        explorer.landed = 0.35;
        explorer.grounded = true;
        explorer.airTime = 0;
      } else {
        lift = 4 * HOP.height * t * (1 - t);
        explorer.grounded = false;
        explorer.airTime = me.hop;
      }
    }
    // Facing the hoop with the ball (or just after shooting); where you go without it.
    const want = st.holding || me.hop >= 0 || speed < 0.5 ? Math.atan2(-fx, -fz) : Math.atan2(-me.vx, -me.vz);
    me.heading = wrap(me.heading + wrap(want - me.heading) * (1 - Math.exp(-12 * dt)));
    explorer.x = SITE.x + me.x;
    explorer.z = SITE.z + me.z;
    explorer.y = SITE.y + COURT_Y + lift;
    explorer.floor = SITE.y + COURT_Y;
    explorer.heading = me.heading;
    explorer.speed = speed;
    explorer.vx = me.vx;
    explorer.vz = me.vz;

    // ─── What the meter shows from here ───
    const ideal = idealShot(releasePoint(me.x, me.z));
    const sweet = sweetSpot(ideal);
    hoop.sweetLo = sweet.lo;
    hoop.sweetHi = sweet.hi;
    hoop.three = isThree(me.x, me.z);

    // ─── Draw ───
    if (ballMesh.current) {
      ballMesh.current.position.set(b.x, b.y, b.z);
      const q = court.ball.quaternion;
      ballMesh.current.quaternion.set(q.x, q.y, q.z, q.w);
    }
    if (shadow.current) {
      const h = Math.max(0, b.y - COURT_Y - BALL_R);
      shadow.current.position.set(b.x, COURT_Y + 0.012, b.z);
      shadow.current.scale.setScalar(1 + h * 0.35);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = 0.5 / (1 + h * 0.8);
    }
    if (net.current) {
      // The net kicks as a ball drops through, and settles.
      run.swish *= Math.exp(-3.5 * dt);
      const s = run.swish;
      net.current.scale.set(1 - s * 0.12, 1 + s * 0.28, 1 - s * 0.12);
      net.current.rotation.y = Math.sin(performance.now() * 0.02) * s * 0.15;
    }
  });

  // The camera: behind you and over your right shoulder, on the line from the hoop, the rim in view.
  useGameCamera((shot, { aspect }) => {
    const dx = me.x - RIM.x;
    const dz = me.z - RIM.z;
    const d = Math.hypot(dx, dz) || 1;
    const narrow = aspect < 1 ? 1 : 0;
    const back = 4.4 + narrow * 2.4;
    const side = 0.75 * (1 - narrow * 0.6);
    // Your right, facing the hoop: (dz, −dx) / d.
    shot.pos.set(SITE.x + me.x + (dx / d) * back + (dz / d) * side, SITE.y + COURT_Y + 2.4 + narrow * 1.1, SITE.z + me.z + (dz / d) * back - (dx / d) * side);
    shot.look.set(SITE.x + me.x - dx * 0.55, SITE.y + COURT_Y + 1.6 + (RIM.y - COURT_Y - 1.6) * 0.6, SITE.z + me.z - dz * 0.55);
  }, 4);

  return (
    <group position={[SITE.x, SITE.y, SITE.z]}>
      <Ball ref={ballMesh} />
      <BallShadow ref={shadow} />
      <Net ref={net} />
    </group>
  );
}

// ─── The pieces ──────────────────────────────────────────────────────────────

function useBallAssets() {
  return useMemo(() => {
    // Orange leather, pebbled, with the black seams.
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#d8682c";
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = i % 2 ? "rgba(120, 40, 10, 0.18)" : "rgba(255, 190, 130, 0.14)";
      g.fillRect(Math.random() * 256, Math.random() * 128, 1.5, 1.5);
    }
    g.strokeStyle = "#1e130e";
    g.lineWidth = 3;
    g.beginPath();
    for (const x of [0, 128, 256]) {
      g.moveTo(x, 0);
      g.lineTo(x, 128);
    }
    g.moveTo(0, 64);
    g.lineTo(256, 64);
    g.stroke();
    for (const x of [64, 192]) {
      g.beginPath();
      g.ellipse(x, 64, 30, 56, 0, 0, Math.PI * 2);
      g.stroke();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return { geo: new THREE.SphereGeometry(BALL_R, 28, 18), mat: new THREE.MeshStandardMaterial({ map, roughness: 0.68, emissive: "#3a1606", emissiveIntensity: 0.25 }), map };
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

/** A soft dark spot under the ball, so you can judge where it is. */
const BallShadow = ({ ref }: { ref: Ref<THREE.Mesh> }) => {
  const a = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(20, 12, 30, 1)");
    grad.addColorStop(1, "rgba(20, 12, 30, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    return { geo: new THREE.CircleGeometry(BALL_R * 1.3, 20).rotateX(-Math.PI / 2), mat: new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.5 }), map };
  }, []);
  useEffect(
    () => () => {
      a.geo.dispose();
      a.mat.dispose();
      a.map.dispose();
    },
    [a],
  );
  return <mesh ref={ref} geometry={a.geo} material={a.mat} raycast={() => null} />;
};

/** The net: diamond mesh from the rim, narrowing as it hangs. */
const Net = ({ ref }: { ref: Ref<THREE.Group> }) => {
  const a = useMemo(() => {
    const strands = 12;
    const rings = [
      { r: RIM.r - 0.005, y: 0 },
      { r: RIM.r * 0.84, y: -0.14 },
      { r: RIM.r * 0.72, y: -0.28 },
      { r: RIM.r * 0.64, y: -0.42 },
    ];
    const pts: number[] = [];
    const at = (k: number, i: number) => {
      const ring = rings[k];
      const a = ((i + (k % 2) * 0.5) / strands) * Math.PI * 2;
      return [Math.cos(a) * ring.r, ring.y, Math.sin(a) * ring.r];
    };
    for (let k = 0; k + 1 < rings.length; k++)
      for (let i = 0; i < strands; i++) {
        // Each knot to the two below it: diamonds.
        const p = at(k, i);
        const below = k % 2 ? [i, i + 1] : [i - 1, i];
        for (const j of below) pts.push(...p, ...at(k + 1, j));
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return { geo, mat: new THREE.LineBasicMaterial({ color: "#fbf4e6", transparent: true, opacity: 0.85 }) };
  }, []);
  useEffect(
    () => () => {
      a.geo.dispose();
      a.mat.dispose();
    },
    [a],
  );
  return (
    <group ref={ref} position={[RIM.x, RIM.y, RIM.z]}>
      <lineSegments geometry={a.geo} material={a.mat} raycast={() => null} />
    </group>
  );
};
