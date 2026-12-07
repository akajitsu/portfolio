"use client";

import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import * as THREE from "three";
import ExplorerModel, { type Palette } from "@/explore/planets/core/ExplorerModel";
import { explorer, explorerHand, walkInput, type Explorer } from "@/explore/planets/core/runtime";
import { SITES } from "@/explore/planets/game/layout";
import { useGameCamera, useGameSession } from "@/explore/planets/game/kit";
import { aimFor, contact, inReach, intercept, shoot, shotKind, type ShotKind } from "@/explore/planets/game/badminton/ai";
import { COURT_Y, HALF_WIDTH, flight, isIn, stepShuttle, type Vec } from "@/explore/planets/game/badminton/physics";
import { LEVELS, askSwing, leaveBadminton, rallyStarted, scorePoint, swing, toServe, useBadminton, type Side } from "@/explore/planets/game/badminton/state";

const SITE = SITES.badminton;

/** The rival: a traveller in sunset red and amber, silver-haired (the explorer's cape is the night sky). */
const RIVAL: Palette = {
  cape: ["#7a2226", "#b8402e", "#ec8a45"],
  hem: "#f2c873",
  hair: "#dfe6f2",
  hairGlow: "#28344a",
  mantle: "#9c2d2a",
  mantleGlow: "#3a0c0c",
  tunic: "#f6efe4",
  legs: "#3a2a36",
  rim: "#ffd9a8",
  lining: "#d9774a",
  stars: "#ffe7b0",
  boots: "#4a3428",
};

const MOVE = 5.0;
const SPRINT = 6.4;
/** A swing lasts this long (s): the shuttle has to be in reach during it. */
const SWING_TIME = 0.3;
/** Each half's ready spot, in the middle, a step behind the short line. */
const BASE = 3.6;
/** Facing the net: you look toward +x, the rival toward −x. */
const FACE_YOU = -Math.PI / 2;
const FACE_RIVAL = Math.PI / 2;
const POINT_PAUSE = 1.5;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const other = (s: Side): Side => (s === "you" ? "rival" : "you");

/**
 * Badminton against the rival: run your half, swing as the shuttle comes in
 * reach. The shuttle flies with real drag (./physics); where your shot goes
 * depends on the kind (a hit or a drop; overhead, a hit is a smash), which
 * way you're leaning (A / D) and how cleanly you met it.
 */
export default function BadmintonScene() {
  useGameSession({ puppet: true });
  const gl = useThree((s) => s.gl);

  const me = useRef({ x: -BASE, z: 0, vx: 0, vz: 0, swingT: -1, kind: "hit" as "hit" | "drop" }).current;
  const rival = useMemo<Explorer & { tx: number; tz: number; planAt: number; leave: boolean; busy: number }>(
    () => ({ x: SITE.x + BASE, y: SITE.y + COURT_Y, z: SITE.z, vx: 0, vy: 0, vz: 0, heading: FACE_RIVAL, grounded: true, speed: 0, airTime: 0, landed: 0, reach: 0, fade: 0, puppet: true, floor: SITE.y + COURT_Y, flying: false, energy: 1, flaps: 0, tx: BASE, tz: 0, planAt: -1, leave: false, busy: 0 }),
    [],
  );
  /** The shuttle (court coordinates), who hit it last and how, and the rally's bookkeeping. */
  const sh = useRef({ p: { x: -BASE, y: 1, z: 0 } as Vec, v: { x: 0, y: 0, z: 0 } as Vec, live: false, netted: false, last: "you" as Side, kind: "serve" as ShotKind }).current;
  const run = useRef({ phase: "", time: 0, wait: 0, marker: null as { x: number; z: number } | null, rand: Math.random }).current;

  useEffect(() => {
    const debug = new URLSearchParams(window.location.search).has("debug");
    const w = window as unknown as { __badminton?: unknown };
    if (debug)
      w.__badminton = {
        state: useBadminton.getState,
        set: useBadminton.setState,
        shuttle: () => ({ ...sh.p, vx: sh.v.x, vy: sh.v.y, vz: sh.v.z, live: sh.live, last: sh.last, kind: sh.kind }),
        me: () => ({ x: me.x, z: me.z, swingT: me.swingT }),
        rival: () => ({ x: rival.x - SITE.x, z: rival.z - SITE.z }),
        place: (x: number, z: number) => Object.assign(me, { x, z, vx: 0, vz: 0 }),
        marker: () => run.marker,
        point: (to: Side, why = "Point") => scorePoint(to, why),
      };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.repeat || (t && (t.tagName === "INPUT" || t.tagName === "BUTTON"))) return;
      if (e.code === "Space") {
        e.preventDefault();
        askSwing("hit");
      } else if (e.code === "KeyF") askSwing("drop");
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      leaveBadminton();
      if (debug) delete w.__badminton;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Click to hit, right-click to drop (no menu while playing).
  useEffect(() => {
    const el = gl.domElement;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 2) askSwing("drop");
      else if (e.pointerType !== "mouse" || e.button === 0) askSwing("hit");
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("contextmenu", menu);
    };
  }, [gl]);

  const shuttleMesh = useRef<THREE.Group>(null);
  const markerMesh = useRef<THREE.Mesh>(null);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const dir = useMemo(() => new THREE.Vector3(), []);

  /**
   * Serve positions: from the right service court when the server's score is
   * even, the left when odd; the receiver in the court diagonally across —
   * their own right or left too. Your right is +z; the rival faces you, so
   * its right is −z.
   */
  const placeForServe = (server: Side, score: number) => {
    const z = score % 2 === 0 ? 1.3 : -1.3;
    me.x = server === "you" ? -3.0 : -3.3;
    me.z = z;
    me.vx = me.vz = 0;
    rival.x = SITE.x + (server === "rival" ? 3.0 : 3.3);
    rival.z = SITE.z - z;
    rival.leave = false;
    rival.vx = rival.vz = 0;
    rival.tx = rival.x - SITE.x;
    rival.tz = rival.z - SITE.z;
    sh.live = false;
    sh.netted = false;
    run.marker = null;
  };

  /** A hit from `who` at the shuttle: a shot of `kind`, aimed `across`, scattered by `miss`. */
  const hitShuttle = (who: Side, kind: ShotKind, across: number, miss: number) => {
    const side = who === "you" ? -1 : 1;
    const target = aimFor(kind, side, across, miss, run.rand);
    const v = shoot(sh.p, kind, target);
    sh.v = v;
    sh.live = true;
    sh.netted = false;
    sh.last = who;
    sh.kind = kind;
    const f = flight(sh.p, sh.v);
    run.marker = who === "rival" && !f.net ? { x: f.landing.x, z: f.landing.z } : null;
    if (who === "you") {
      // The rival reads it, after a moment — and lets it fall if it's going out (when it judges that right).
      const lv = LEVELS[useBadminton.getState().level];
      rival.planAt = run.time + lv.delay;
      rival.leave = !f.net && !isIn(f.landing.x, f.landing.z) && run.rand() < lv.judge;
    } else {
      rival.tx = BASE;
      rival.tz = clamp(-(me.z) * 0.2, -1, 1);
    }
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    run.time += dt;
    const st = useBadminton.getState();
    const lv = LEVELS[st.level];
    const entered = st.phase !== run.phase;
    run.phase = st.phase;

    // ─── Your racket ───
    if (swing.asked) {
      if (me.swingT < 0) {
        me.swingT = 0;
        me.kind = swing.asked;
        explorer.reach = 1;
      }
      swing.asked = null;
    }
    if (me.swingT >= 0) {
      me.swingT += dt;
      if (me.swingT > SWING_TIME) me.swingT = -1;
    }

    // ─── The serve ───
    if (st.phase === "serve") {
      if (entered) {
        placeForServe(st.server, st.server === "you" ? st.you : st.rival);
        run.wait = 0;
      }
      const server = st.server === "you" ? { x: me.x, z: me.z, f: 1 } : { x: rival.x - SITE.x, z: rival.z - SITE.z, f: -1 };
      // The shuttle in the server's hand, cork down.
      sh.p = { x: server.x + server.f * 0.4, y: COURT_Y + 0.75, z: server.z + server.f * 0.18 };
      sh.v = { x: 0, y: -1, z: 0 };
      run.wait += dt;
      const receiverZ = st.server === "you" ? rival.z - SITE.z : me.z;
      const go = st.server === "you" ? me.swingT >= 0 && run.wait > 0.3 : run.wait > 1.2;
      if (go) {
        const side = st.server === "you" ? -1 : 1;
        // Diagonally across, deep in the service court.
        const target = { x: -side * (4.4 + run.rand() * 1.0), z: clamp(receiverZ + (run.rand() - 0.5) * 0.6, -HALF_WIDTH + 0.3, HALF_WIDTH - 0.3) };
        sh.v = shoot(sh.p, "serve", target);
        sh.live = true;
        sh.netted = false;
        sh.last = st.server;
        sh.kind = "serve";
        const f = flight(sh.p, sh.v);
        run.marker = st.server === "rival" ? { x: f.landing.x, z: f.landing.z } : null;
        if (st.server === "you") rival.planAt = run.time + lv.delay;
        else rival.reach = 1;
        me.swingT = -1;
        rallyStarted();
      }
    }

    // ─── The rally ───
    if (st.phase === "rally") {
      // You: your half, as fast as your legs go.
      let f = walkInput.forward;
      let r = walkInput.right;
      const len = Math.hypot(f, r);
      if (len > 1) {
        f /= len;
        r /= len;
      }
      const top = walkInput.sprint ? SPRINT : MOVE;
      const k = 1 - Math.exp(-14 * dt);
      me.vx += (f * top - me.vx) * k;
      me.vz += (r * top - me.vz) * k;
      me.x = clamp(me.x + me.vx * dt, -7.4, -0.35);
      me.z = clamp(me.z + me.vz * dt, -3.6, 3.6);

      // The rival: to where it'll meet the shuttle, or back to the middle.
      if (rival.planAt >= 0 && run.time >= rival.planAt && sh.last === "you") {
        const plan = intercept(sh.p, sh.v, { x: rival.x - SITE.x, z: rival.z - SITE.z }, 1, lv.speed, 0);
        rival.tx = clamp(plan.x + 0.15, 0.4, 7.4);
        rival.tz = clamp(plan.z, -3.6, 3.6);
        rival.planAt = -1;
      }
      const rx = rival.x - SITE.x;
      const rz = rival.z - SITE.z;
      const ddx = rival.tx - rx;
      const ddz = rival.tz - rz;
      const dd = Math.hypot(ddx, ddz);
      // (Not while following through from its own hit.)
      rival.busy -= dt;
      const want = dd > 0.05 && rival.busy <= 0 ? Math.min(lv.speed, dd * 6) : 0;
      rival.vx += ((dd > 0 ? (ddx / dd) * want : 0) - rival.vx) * k;
      rival.vz += ((dd > 0 ? (ddz / dd) * want : 0) - rival.vz) * k;
      rival.x = SITE.x + clamp(rx + rival.vx * dt, 0.35, 7.4);
      rival.z = SITE.z + clamp(rz + rival.vz * dt, -3.6, 3.6);

      // The shuttle flies.
      if (sh.live) {
        const hit = stepShuttle(sh.p, sh.v, dt);
        if (hit === "net") sh.netted = true;
        if (hit === "floor") {
          sh.live = false;
          const hitter = sh.last;
          const yours = hitter === "you";
          let to: Side;
          let why: string;
          if (sh.netted) {
            to = other(hitter);
            why = yours ? "Into the net" : "Into the net — your point";
          } else if (!isIn(sh.p.x, sh.p.z)) {
            to = other(hitter);
            why = yours ? "Out" : "Out — your point";
          } else if ((sh.p.x < 0) === yours) {
            to = other(hitter); // landed on the hitter's own half
            why = yours ? "Short" : "Short — your point";
          } else {
            to = hitter;
            why = yours ? (sh.kind === "smash" ? "Smash!" : "Winner!") : sh.kind === "smash" ? "Their smash" : "Their point";
          }
          scorePoint(to, why);
          run.marker = null;
        }
      }

      // Your hit: a swing with the shuttle in reach on your half.
      if (sh.live && me.swingT >= 0 && sh.last !== "you" && inReach(sh.p, me.x, me.z, -1)) {
        const kind = shotKind(me.kind, sh.p);
        const q = contact(sh.p, me.x, me.z);
        // Lean into the shot to aim it; otherwise, away from the rival.
        const lean = walkInput.right > 0.3 ? 1 : walkInput.right < -0.3 ? -1 : 0;
        const across = lean || -Math.sign((rival.z - SITE.z) || run.rand() - 0.5) * (0.6 + run.rand() * 0.4);
        hitShuttle("you", kind, across, (1 - q) * 1.7 + (kind === "smash" ? 0.15 : 0.05));
        me.swingT = -1;
        explorer.reach = 1;
      }

      // The rival's hit, as the shuttle comes in reach on its half.
      if (sh.live && sh.last !== "rival" && !rival.leave && inReach(sh.p, rx, rz, 1)) {
        const h = sh.p.y - COURT_Y;
        // Against a smash, it can only defend: a lift, and less surely.
        const defending = sh.kind === "smash";
        const kind: ShotKind = defending ? "lift" : h > 1.75 && rx < 5.4 && run.rand() < lv.smash ? "smash" : run.rand() < lv.drop ? "drop" : h < 0.85 ? "lift" : "clear";
        // Mostly away from you, sometimes straight at the line you're on.
        const away = Math.sign(me.z || run.rand() - 0.5);
        const across = run.rand() < 0.7 ? away * (0.5 + run.rand() * 0.5) : (run.rand() - 0.5) * 1.6;
        const flub = run.rand() < lv.flub * (defending ? 2.5 : 1);
        hitShuttle("rival", kind, across, flub ? 2.6 : lv.error * (0.35 + run.rand() * 0.9) * (defending ? 1.5 : 1));
        rival.reach = 1;
        rival.busy = lv.recover;
      }
    }

    // ─── Between points ───
    if (st.phase === "point") {
      if (entered) run.wait = 0;
      run.wait += dt;
      // The shuttle lies where it fell; everyone drifts back.
      me.vx *= Math.exp(-6 * dt);
      me.vz *= Math.exp(-6 * dt);
      if (run.wait > POINT_PAUSE) toServe();
    }
    if (st.phase === "over") {
      me.vx *= Math.exp(-6 * dt);
      me.vz *= Math.exp(-6 * dt);
    }

    // ─── The players ───
    explorer.x = SITE.x + me.x;
    explorer.z = SITE.z + me.z;
    explorer.y = SITE.y + COURT_Y;
    explorer.floor = SITE.y + COURT_Y;
    explorer.heading = FACE_YOU + clamp(me.vz * 0.06, -0.3, 0.3);
    explorer.speed = Math.hypot(me.vx, me.vz);
    rival.speed = Math.hypot(rival.vx, rival.vz);
    rival.heading = FACE_RIVAL + clamp(rival.vz * 0.06, -0.3, 0.3);
    rival.reach *= Math.exp(-3 * dt);
    rival.landed *= Math.exp(-7 * dt);

    // ─── Draw the shuttle (cork first) and where it'll land ───
    const g = shuttleMesh.current;
    if (g) {
      g.position.set(sh.p.x, sh.p.y, sh.p.z);
      dir.set(sh.v.x, sh.v.y, sh.v.z);
      if (dir.lengthSq() > 1e-6) g.quaternion.setFromUnitVectors(up, dir.normalize());
    }
    const m = markerMesh.current;
    if (m) {
      m.visible = !!run.marker && sh.live;
      if (run.marker) m.position.set(run.marker.x, COURT_Y + 0.012, run.marker.z);
      m.scale.setScalar(0.85 + Math.sin(run.time * 8) * 0.08);
    }
  });

  // The camera: behind your baseline and up, looking across the net (further back on a tall screen).
  useGameCamera((shot, { aspect }) => {
    const narrow = aspect < 1 ? 1 : 0;
    shot.pos.set(SITE.x + Math.max(-11, -10.4 + (me.x + 4) * 0.3 - narrow * 2.2), SITE.y + COURT_Y + 4.2 + narrow * 2.4, SITE.z + me.z * 0.35);
    shot.look.set(SITE.x + 1.6, SITE.y + COURT_Y + 0.9, SITE.z + me.z * 0.15);
  }, 3.5);

  const hand = explorerHand.current;
  return (
    <>
      <ExplorerModel who={rival} palette={RIVAL} hand={<Racket />} companion={false} />
      {hand && createPortal(<Racket />, hand)}
      <group position={[SITE.x, SITE.y, SITE.z]}>
        <Shuttle ref={shuttleMesh} />
        <LandingMark ref={markerMesh} />
      </group>
    </>
  );
}

// ─── The pieces ──────────────────────────────────────────────────────────────

/** A racket, held at the hand: the handle in the fist, the head beyond (along the arm, −y). */
function Racket() {
  const a = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.strokeStyle = "rgba(250, 244, 230, 0.9)";
    g.lineWidth = 1;
    for (let i = 4; i < 64; i += 6) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 64);
      g.moveTo(0, i);
      g.lineTo(64, i);
      g.stroke();
    }
    const strings = new THREE.CanvasTexture(c);
    return {
      grip: new THREE.CylinderGeometry(0.016, 0.014, 0.13, 8),
      shaft: new THREE.CylinderGeometry(0.006, 0.006, 0.17, 6),
      frame: new THREE.TorusGeometry(0.085, 0.009, 6, 28),
      face: new THREE.CircleGeometry(0.083, 24),
      gripMat: new THREE.MeshStandardMaterial({ color: "#f2e6d0", roughness: 0.8 }),
      frameMat: new THREE.MeshStandardMaterial({ color: "#e2b866", roughness: 0.35, metalness: 0.5 }),
      faceMat: new THREE.MeshBasicMaterial({ map: strings, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
      strings,
    };
  }, []);
  useEffect(
    () => () => {
      for (const v of Object.values(a)) v.dispose();
    },
    [a],
  );
  return (
    // Tilted forward and out from the wrist: at rest it points ahead to the right (in sight from behind), raised with the arm it goes overhead.
    <group rotation={[1.0, 0, 0.55]} raycast={() => null}>
      <mesh geometry={a.grip} material={a.gripMat} position={[0, -0.03, 0]} />
      <mesh geometry={a.shaft} material={a.frameMat} position={[0, -0.17, 0]} />
      <group position={[0, -0.34, 0]} scale={[0.85, 1.12, 1]}>
        <mesh geometry={a.frame} material={a.frameMat} />
        <mesh geometry={a.face} material={a.faceMat} />
      </group>
    </group>
  );
}

/** The shuttlecock: a cork and its skirt of feathers (a little larger than life, to follow it). Its +y is the cork. */
const Shuttle = ({ ref }: { ref: Ref<THREE.Group> }) => {
  const a = useMemo(
    () => ({
      cork: new THREE.SphereGeometry(0.04, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      base: new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14),
      skirt: new THREE.CylinderGeometry(0.075, 0.034, 0.13, 16, 1, true),
      corkMat: new THREE.MeshStandardMaterial({ color: "#fff8ec", roughness: 0.6, emissive: "#5a4a30", emissiveIntensity: 0.2 }),
      skirtMat: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, transparent: true, opacity: 0.92, side: THREE.DoubleSide, emissive: "#6a5a40", emissiveIntensity: 0.25 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(a)) v.dispose();
    },
    [a],
  );
  return (
    <group ref={ref} raycast={() => null}>
      <mesh geometry={a.cork} material={a.corkMat} position={[0, 0.01, 0]} />
      <mesh geometry={a.base} material={a.corkMat} />
      <mesh geometry={a.skirt} material={a.skirtMat} position={[0, -0.075, 0]} />
    </group>
  );
};

/** Where the rival's shot will come down: a soft gold ring on your half. */
const LandingMark = ({ ref }: { ref: Ref<THREE.Mesh> }) => {
  const a = useMemo(() => ({ geo: new THREE.RingGeometry(0.22, 0.3, 32).rotateX(-Math.PI / 2), mat: new THREE.MeshBasicMaterial({ color: "#ffe08a", transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }) }), []);
  useEffect(
    () => () => {
      a.geo.dispose();
      a.mat.dispose();
    },
    [a],
  );
  return <mesh ref={ref} geometry={a.geo} material={a.mat} visible={false} raycast={() => null} />;
};
