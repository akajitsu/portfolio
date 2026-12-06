"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { walkInput } from "@/explore/planets/core/runtime";
import { TRAVELLER } from "@/explore/planets/core/ExplorerModel";
import { CIRCUIT, SITES } from "@/explore/planets/game/layout";
import { useGameCamera, useGameSession, useHeldKeys } from "@/explore/planets/game/kit";
import { CAR, GANTRY, GATE, RUNOFF, WIDTH, along, drive, forwardSpeed, gridCar, rescue, type Car, type Controls } from "@/explore/planets/game/racing/physics";
import { COUNTDOWN, lapDone, leaveRacing, pads, race, rescueCar, startRace, tickCountdown, useRacing, warn } from "@/explore/planets/game/racing/state";

/** The tarmac's height (the circuit's own coordinates sit on it). */
const Y = SITES.racing.y + 0.03;
/** The car's physics runs in fixed steps, whatever the frame rate. */
const STEP = 1 / 120;
const TAU = Math.PI * 2;
/** How fast the camera follows (and the lead that cancels its lag at speed). */
const CAMERA_RATE = 6;
const WHEEL_R = 0.34;
/** Skid marks kept on the tarmac (the oldest go first). */
const MARKS = 360;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Racing: three laps of the circuit against the clock, in a little open
 * roadster with the traveller at the wheel. Drive round as you like first;
 * Start puts you on the grid for the lights. The car (./physics) has real
 * momentum and only so much grip: brake for the bends, or slide wide.
 */
export default function RacingScene() {
  useGameSession({ puppet: true, hide: true });
  const keys = useHeldKeys(["Space"]);
  const car = useRef<Car>(gridCar()).current;
  /** What the scene keeps between frames: the step accumulator, laps credited, the wrong-way timer, the body's lean. */
  const sim = useRef({ acc: 0, credited: 0, wrongFor: 0, warnedAt: -10, time: 0, roll: 0, pitch: 0, lastLong: 0, spin: 0, rev: 0, shake: 0, markGap: 0, mark: 0 }).current;
  const controls = useRef<Controls>({ throttle: 0, brake: 0, steer: 0, handbrake: false }).current;

  const body = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const frontL = useRef<THREE.Group>(null);
  const frontR = useRef<THREE.Group>(null);
  const wheels = useRef<(THREE.Mesh | null)[]>([]);
  const cape = useRef<THREE.Mesh>(null);
  const head = useRef<THREE.Group>(null);
  const marks = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const A = useMemo(() => carAssets(), []);
  useEffect(
    () => () => {
      for (const v of Object.values(A)) v.dispose();
    },
    [A],
  );

  useEffect(() => {
    race.toGrid = true;
    const debug = new URLSearchParams(window.location.search).has("debug");
    const w = window as unknown as { __racing?: unknown };
    if (debug)
      w.__racing = {
        state: useRacing.getState,
        set: useRacing.setState,
        race,
        car: () => ({ ...car, speed: forwardSpeed(car) }),
        place: (patch: Partial<Car>) => Object.assign(car, patch),
        controls,
      };
    // R puts the car back on the track.
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyR" && !e.repeat && !e.ctrlKey && !e.metaKey) rescueCar();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      leaveRacing();
      if (debug) delete w.__racing;
    };
  }, [car, controls]);

  // Hide the skid marks until they're laid.
  useEffect(() => {
    const m = marks.current;
    if (!m) return;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MARKS; i++) m.setMatrixAt(i, zero);
    m.instanceMatrix.needsUpdate = true;
  }, []);

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), up: new THREE.Vector3(0, 1, 0) }), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 20);
    sim.time += dt;
    if (race.toGrid) {
      Object.assign(car, gridCar());
      race.toGrid = false;
      sim.acc = 0;
      sim.credited = 0;
      sim.wrongFor = 0;
    }
    if (race.rescue) {
      rescue(car);
      race.rescue = false;
    }
    let st = useRacing.getState();
    if (st.phase === "countdown") {
      tickCountdown(dt);
      st = useRacing.getState();
    }
    const phase = st.phase;

    // What's asked: W/↑ or the stick forward or Gas to go, S/↓ or back or Brake to stop (and reverse), A/D to steer.
    const ask = walkInput.forward;
    const gas = Math.max(0, ask, pads.gas ? 1 : 0);
    const stop = Math.max(0, -ask, pads.brake ? 1 : 0);
    controls.steer = clamp(walkInput.right, -1, 1);
    controls.handbrake = keys.has("Space") || pads.drift;
    // Held on the line through the lights (rev it all you like).
    const held = phase === "countdown";
    sim.rev += ((held && gas ? 1 : 0) - sim.rev) * (1 - Math.exp(-6 * dt));
    if (held) {
      controls.throttle = 0;
      controls.brake = 0;
      controls.handbrake = false;
    } else if (phase === "finished" && !gas && !stop) {
      // Over the line: it rolls to a stop.
      controls.throttle = 0;
      controls.brake = forwardSpeed(car) > 0.5 ? 0.35 : 0;
    } else {
      controls.throttle = gas;
      controls.brake = stop;
    }

    // The car, in fixed steps; the clock and the laps with it.
    sim.acc += dt;
    let hit = 0;
    let offTrack = false;
    while (sim.acc >= STEP) {
      sim.acc -= STEP;
      if (held) continue;
      const before = car.progress;
      const r = drive(car, controls, STEP);
      hit = Math.max(hit, r.hit);
      offTrack ||= r.offTrack;
      if (phase !== "racing" || useRacing.getState().phase !== "racing") continue;
      race.clock += STEP;
      // A lap is the line crossed going forward for the first time at each count (backing over it and back again doesn't count twice).
      const n = Math.floor(car.progress / TAU);
      if (n >= 1 && n > sim.credited) {
        sim.credited = n;
        const frac = clamp((n * TAU - before) / Math.max(1e-6, car.progress - before), 0, 1);
        lapDone(race.clock - STEP + frac * STEP);
      }
    }
    const vLong = forwardSpeed(car);
    race.speed = vLong;

    // The wrong way round: say so (now and then).
    if (phase === "racing") {
      const d = along(car.t);
      const going = car.vx * d.x + car.vz * d.z;
      sim.wrongFor = going < -3 ? sim.wrongFor + dt : 0;
      if (sim.wrongFor > 0.8 && sim.time - sim.warnedAt > 4) {
        sim.warnedAt = sim.time;
        warn("Wrong way");
      }
    }

    // ── The model: where the car is, the body's lean, the wheels.
    const g = root.current;
    if (g) {
      g.position.set(car.x, 0, car.z);
      g.rotation.y = car.heading;
    }
    const fx = -Math.sin(car.heading);
    const fz = -Math.cos(car.heading);
    const vLat = car.vx * Math.cos(car.heading) - car.vz * Math.sin(car.heading);
    const aLong = (vLong - sim.lastLong) / Math.max(dt, 1e-3);
    const yawRate = (vLong * Math.tan(car.steer)) / CAR.wheelbase;
    sim.lastLong = vLong;
    // The body leans out of the bends, squats as it pulls away and dives under the brakes; a knock shakes it.
    const k = 1 - Math.exp(-8 * dt);
    sim.roll += (clamp(yawRate * vLong * 0.006, -0.07, 0.07) - sim.roll) * k;
    sim.pitch += (clamp(aLong * 0.004, -0.05, 0.05) - sim.pitch) * k;
    sim.shake = Math.max(sim.shake * Math.exp(-6 * dt), Math.min(1, hit / 8));
    if (body.current) {
      body.current.rotation.z = sim.roll;
      body.current.rotation.x = sim.pitch;
      body.current.position.y = 0.02 * sim.rev * Math.sin(sim.time * 60) + 0.035 * sim.shake * Math.sin(sim.time * 47);
    }
    if (frontL.current) frontL.current.rotation.y = -car.steer;
    if (frontR.current) frontR.current.rotation.y = -car.steer;
    sim.spin -= (vLong * dt) / WHEEL_R;
    for (const w of wheels.current) if (w) w.rotation.x = sim.spin;
    if (head.current) head.current.rotation.z = clamp(sim.roll * 3, -0.25, 0.25);
    if (cape.current) {
      // The cape streams behind in the wind (flutters faster with speed).
      const v = Math.abs(vLong);
      cape.current.rotation.x = -0.25 - Math.min(1.1, v * 0.06) + Math.sin(sim.time * (6 + v * 0.6)) * 0.08 * Math.min(1, v / 6);
    }
    // Brake lights: on while braking (or held on the line).
    const braking = controls.brake > 0 && vLong > 0.3;
    A.brakeMat.emissiveIntensity += ((braking || phase === "countdown" ? 2.4 : 0.35) - A.brakeMat.emissiveIntensity) * (1 - Math.exp(-20 * dt));

    // ── Skid marks: from the rear wheels while sliding, or locked up under hard braking.
    const sliding = Math.abs(vLat) > 2.2 || (controls.handbrake && Math.abs(vLong) > 5) || (braking && vLong > 12 && controls.brake > 0.8);
    const m = marks.current;
    if (m && sliding && !offTrack) {
      sim.markGap -= Math.hypot(car.vx, car.vz) * dt;
      if (sim.markGap <= 0) {
        sim.markGap = 0.3;
        tmp.q.setFromAxisAngle(tmp.up, Math.atan2(car.vx, car.vz));
        for (const side of [-1, 1]) {
          const rx = Math.cos(car.heading) * side * 0.78;
          const rz = -Math.sin(car.heading) * side * 0.78;
          tmp.p.set(car.x + rx - fx * 0.92, 0.03, car.z + rz - fz * 0.92);
          tmp.m.compose(tmp.p, tmp.q, tmp.s);
          m.setMatrixAt(sim.mark, tmp.m);
          sim.mark = (sim.mark + 1) % MARKS;
        }
        m.instanceMatrix.needsUpdate = true;
      }
    } else sim.markGap = 0;

    // ── The start lights: one more red each second, green at Go (and after).
    const lit = phase === "countdown" ? COUNTDOWN - Math.ceil(race.countdown) + 1 : 0;
    const green = phase === "racing" ? race.clock < 2 : phase === "finished";
    lamps.current.forEach((mat, i) => {
      if (!mat) return;
      mat.color.set(green ? "#7dff9a" : i < lit ? "#ff4a3a" : "#2a2f4a");
    });
  });

  // The chase camera: behind the car, turning after it (and a little toward where it slides).
  const cam = useRef({ yaw: 0, started: false, narrow: 0 }).current;
  useGameCamera((shot, { dt, aspect }) => {
    if (!cam.started) {
      cam.started = true;
      cam.yaw = car.heading;
    }
    const v = Math.hypot(car.vx, car.vz);
    let target = car.heading;
    if (v > 4 && forwardSpeed(car) > 0) target += wrap(Math.atan2(-car.vx, -car.vz) - car.heading) * 0.4;
    cam.yaw += wrap(target - cam.yaw) * (1 - Math.exp(-3.5 * dt));
    cam.narrow += ((aspect < 1 ? 1 : 0) - cam.narrow) * (1 - Math.exp(-4 * dt));
    const back = 6.4 + cam.narrow * 2.6 + Math.min(1.6, v * 0.05);
    const up = 2.5 + cam.narrow * 0.9;
    const fx = -Math.sin(cam.yaw);
    const fz = -Math.cos(cam.yaw);
    // Lead by the speed over the rate, so following at speed doesn't drop the camera back.
    const lx = car.vx / CAMERA_RATE;
    const lz = car.vz / CAMERA_RATE;
    shot.pos.set(CIRCUIT.x + car.x - fx * back + lx, Y + up, CIRCUIT.z + car.z - fz * back + lz);
    shot.look.set(CIRCUIT.x + car.x + fx * 5 + lx, Y + 0.9, CIRCUIT.z + car.z + fz * 5 + lz);
  }, CAMERA_RATE);

  return (
    <group position={[CIRCUIT.x, Y, CIRCUIT.z]}>
      <group ref={root}>
        {/* The shadow under the car */}
        <mesh geometry={A.shadow} material={A.shadowMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]} renderOrder={1} />
        {/* The wheels: the front pair steers, all four roll */}
        {[
          [-0.78, 0.92, 0],
          [0.78, 0.92, 1],
          [-0.78, -0.95, 2],
          [0.78, -0.95, 3],
        ].map(([x, z, i]) =>
          i >= 2 ? (
            <group key={i} ref={i === 2 ? frontL : frontR} position={[x, WHEEL_R, z]}>
              <Wheel A={A} reff={(el) => void (wheels.current[i] = el)} side={Math.sign(x)} />
            </group>
          ) : (
            <group key={i} position={[x, WHEEL_R, z]}>
              <Wheel A={A} reff={(el) => void (wheels.current[i] = el)} side={Math.sign(x)} />
            </group>
          ),
        )}
        <group ref={body}>
          <mesh geometry={A.shell} material={A.paint} />
          <mesh geometry={A.star} material={A.gold} position={[0, 0.725, -0.9]} rotation={[-Math.PI / 2 - 0.08, 0, 0]} />
          {/* The cockpit's dark well, the wheel, the rear wing */}
          <mesh geometry={A.well} material={A.dark} position={[0, 0.65, 0.0]} />
          <mesh geometry={A.steering} material={A.dark} position={[0, 0.78, -0.32]} rotation={[0.9, 0, 0]} />
          <mesh geometry={A.wingPost} material={A.dark} position={[-0.42, 0.78, 1.32]} />
          <mesh geometry={A.wingPost} material={A.dark} position={[0.42, 0.78, 1.32]} />
          <mesh geometry={A.wing} material={A.cream} position={[0, 0.94, 1.36]} rotation={[0.12, 0, 0]} />
          {/* Lights: brake lights behind, lamps in front */}
          <mesh geometry={A.lamp} material={A.brakeMat} position={[-0.36, 0.5, 1.6]} />
          <mesh geometry={A.lamp} material={A.brakeMat} position={[0.36, 0.5, 1.6]} />
          <mesh geometry={A.lamp} material={A.headMat} position={[-0.34, 0.42, -1.6]} />
          <mesh geometry={A.lamp} material={A.headMat} position={[0.34, 0.42, -1.6]} />
          {/* The traveller at the wheel: mantle, head, honey hair, the red cape streaming behind */}
          <group position={[0, 0.62, 0.12]}>
            <mesh geometry={A.torso} material={A.mantle} position={[0, 0.2, 0]} />
            <group ref={head} position={[0, 0.56, 0]}>
              <mesh geometry={A.head} material={A.skin} />
              <mesh geometry={A.hairCap} material={A.hair} position={[0, 0.03, 0.02]} />
              <mesh geometry={A.curl} material={A.hair} position={[0, 0.2, 0.04]} rotation={[0.4, 0, 0]} />
            </group>
            <mesh ref={cape} geometry={A.cape} material={A.capeMat} position={[0, 0.36, 0.16]} rotation={[-0.4, 0, 0]} />
          </group>
        </group>
      </group>

      {/* The skid marks */}
      <instancedMesh ref={marks} args={[A.mark, A.markMat, MARKS]} frustumCulled={false} renderOrder={1} />

      {/* The start lights on the gantry, coming on left to right as you face them (from the south side) */}
      {[0.6, 0, -0.6].map((z, i) => (
        <mesh key={z} geometry={A.light} position={[GANTRY.x + 0.215, GANTRY.height - 0.55, CIRCUIT.b + z]} rotation={[0, Math.PI / 2, 0]}>
          <meshBasicMaterial ref={(el) => void (lamps.current[i] = el)} color="#2a2f4a" toneMapped={false} />
        </mesh>
      ))}

      {/* The gate across the way in, shut while you drive */}
      <mesh geometry={A.gate} material={A.gateMat} position={[(GATE.x0 + GATE.x1) / 2, 0.3, CIRCUIT.b + WIDTH / 2 + RUNOFF + 0.15]} />
    </group>
  );
}

function Wheel({ A, reff, side }: { A: ReturnType<typeof carAssets>; reff: (el: THREE.Mesh | null) => void; side: number }) {
  return (
    // Turned on its side (the axle across the car), then spun about the axle.
    <mesh ref={reff} geometry={A.tyre} material={A.rubber} rotation={[0, 0, Math.PI / 2]}>
      <mesh geometry={A.hub} material={A.cream} position={[0, -side * 0.03, 0]} />
    </mesh>
  );
}

/** The roadster's shapes and materials (made once per game). */
function carAssets() {
  // The body: a side profile (nose low at the front, −z; the cockpit open in the middle; a raised tail), extruded across.
  const p = new THREE.Shape();
  p.moveTo(-1.5, 0.24);
  p.lineTo(1.45, 0.24);
  p.quadraticCurveTo(1.55, 0.26, 1.55, 0.42);
  p.lineTo(1.5, 0.62);
  p.quadraticCurveTo(1.1, 0.7, 0.55, 0.68);
  p.lineTo(0.42, 0.56);
  p.lineTo(-0.45, 0.56);
  p.lineTo(-0.6, 0.64);
  p.quadraticCurveTo(-1.25, 0.6, -1.55, 0.42);
  p.quadraticCurveTo(-1.6, 0.26, -1.5, 0.24);
  const shell = new THREE.ExtrudeGeometry(p, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.08, bevelSegments: 3, curveSegments: 10 });
  // The profile's x runs along the car (its −x, the nose, to −z), the extrusion across it, centred.
  shell.rotateY(-Math.PI / 2);
  shell.translate(0.5, 0, 0);
  shell.computeVertexNormals();

  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.07 : 0.17;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  star.closePath();

  const capeGeo = new THREE.PlaneGeometry(0.5, 0.62, 1, 4);
  capeGeo.translate(0, -0.31, 0);
  // A little flare at the hem.
  const cp = capeGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setX(i, cp.getX(i) * (1 + -cp.getY(i) * 0.7));
  capeGeo.computeVertexNormals();

  // A soft round shadow.
  const sc = document.createElement("canvas");
  sc.width = sc.height = 64;
  const ctx = sc.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, "rgba(20,14,30,0.55)");
  grad.addColorStop(1, "rgba(20,14,30,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(sc);

  const gateCanvas = document.createElement("canvas");
  gateCanvas.width = 64;
  gateCanvas.height = 8;
  const gctx = gateCanvas.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    gctx.fillStyle = i % 2 ? "#efe2c8" : "#c8505a";
    gctx.fillRect(i * 8, 0, 8, 8);
  }
  const gateTex = new THREE.CanvasTexture(gateCanvas);
  gateTex.colorSpace = THREE.SRGBColorSpace;

  const markGeo = new THREE.PlaneGeometry(0.2, 0.36);
  markGeo.rotateX(-Math.PI / 2);

  return {
    shell,
    star: new THREE.ShapeGeometry(star),
    well: new THREE.BoxGeometry(0.8, 0.06, 0.8),
    steering: new THREE.TorusGeometry(0.13, 0.025, 6, 16),
    wingPost: new THREE.BoxGeometry(0.06, 0.3, 0.12),
    wing: new THREE.BoxGeometry(1.5, 0.05, 0.36),
    lamp: new THREE.BoxGeometry(0.26, 0.09, 0.05),
    tyre: new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.28, 18),
    hub: new THREE.CylinderGeometry(0.17, 0.17, 0.27, 12),
    torso: new THREE.ConeGeometry(0.3, 0.5, 14),
    head: new THREE.SphereGeometry(0.2, 18, 14),
    hairCap: new THREE.SphereGeometry(0.215, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    curl: new THREE.TorusGeometry(0.05, 0.02, 6, 12, Math.PI * 1.5),
    cape: capeGeo,
    shadow: new THREE.PlaneGeometry(2.3, 3.7),
    mark: markGeo,
    light: new THREE.CircleGeometry(0.17, 16),
    gate: new THREE.BoxGeometry(GATE.x1 - GATE.x0 - 0.3, 0.12, 0.12),

    paint: new THREE.MeshStandardMaterial({ color: TRAVELLER.cape[1], roughness: 0.32, metalness: 0.2, emissive: "#3a0c0c", emissiveIntensity: 0.25 }),
    cream: new THREE.MeshStandardMaterial({ color: TRAVELLER.tunic, roughness: 0.5 }),
    gold: new THREE.MeshStandardMaterial({ color: "#f2c873", roughness: 0.3, metalness: 0.6, emissive: "#c39a4e", emissiveIntensity: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: "#2a2433", roughness: 0.7 }),
    rubber: new THREE.MeshStandardMaterial({ color: "#26222c", roughness: 0.95 }),
    brakeMat: new THREE.MeshStandardMaterial({ color: "#5a1010", emissive: "#ff3a2a", emissiveIntensity: 0.35 }),
    headMat: new THREE.MeshStandardMaterial({ color: "#fff4d8", emissive: "#ffe6b0", emissiveIntensity: 0.9 }),
    mantle: new THREE.MeshStandardMaterial({ color: TRAVELLER.mantle, roughness: 0.6, emissive: TRAVELLER.mantleGlow, emissiveIntensity: 0.3 }),
    skin: new THREE.MeshStandardMaterial({ color: "#f6dcc2", roughness: 0.7, emissive: "#5a3a2a", emissiveIntensity: 0.22 }),
    hair: new THREE.MeshStandardMaterial({ color: TRAVELLER.hair, roughness: 0.55, emissive: TRAVELLER.hairGlow, emissiveIntensity: 0.3 }),
    capeMat: new THREE.MeshStandardMaterial({ color: TRAVELLER.cape[1], roughness: 0.7, side: THREE.DoubleSide, emissive: "#3a0c0c", emissiveIntensity: 0.3 }),
    shadowMat: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    shadowTex,
    markMat: new THREE.MeshBasicMaterial({ color: "#14121a", transparent: true, opacity: 0.38, depthWrite: false }),
    gateMat: new THREE.MeshStandardMaterial({ map: gateTex, roughness: 0.6 }),
    gateTex,
  };
}
