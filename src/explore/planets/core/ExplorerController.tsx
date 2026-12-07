"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { selectWalking, useWorld } from "@/explore/store/world";
import { bounds, cameraRig, explorer, floorAt, getColliders, heightAt, walkInput, within } from "@/explore/planets/core/runtime";

// Tuned to feel immediate rather than floaty: quick to start and stop,
// a short snappy jump, firm gravity.
export const WALK_SPEED = 4.4;
export const RUN_SPEED = 8.6;
const GROUND_RESPONSE = 14; // how fast velocity reaches what the stick asks (1/s)
const AIR_RESPONSE = 3.5;
const TURN_RESPONSE = 14;
const GRAVITY = 26;
const JUMP_SPEED = 8.6;
/** Pressing jump just before landing still jumps (seconds). */
const JUMP_BUFFER = 0.14;
/** Walking off a ledge, jump still works this long after (seconds). */
const COYOTE = 0.1;
/** The explorer's own radius, for walls and posts… */
export const EXPLORER_RADIUS = 0.42;
/** …wider with the cape spread as wings. */
const WING_RADIUS = 0.72;
/** How tall the explorer is, to the top of the hair: what it can walk (or fly up) under. */
const TALL = 1.5;

/**
 * Flying on the cape: in the air, jump beats the wings (up, for a little of
 * the cape's light); held, it keeps rising while the light lasts; let go and
 * it glides, sinking gently, momentum carrying on and the stick turning it
 * round in smooth arcs; Shift dives, faster and steeper. The light fills
 * again on the ground. Over deep water or the void an updraft holds you up
 * and carries you back to land; at the edge of the place the wind turns you
 * back; and there's a ceiling.
 */
export const FLIGHT = {
  flap: 6.4,
  flapCost: 0.1,
  climb: 4.8,
  climbCost: 0.16,
  glide: 8.2,
  glideSink: 1.4,
  dive: 13.5,
  diveSink: 5.2,
  /** Radians a second the glide can turn. */
  turn: 2.4,
  /** The cape's light comes back this fast on the ground (a second). */
  recharge: 0.7,
  /** Holding jump this long after leaving the ground takes to the air. */
  holdToFly: 0.26,
  /** The wind at the edge starts turning you back this far in. */
  edge: 14,
};

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The underside of anything solid above (x, z) that the explorer's head would rise into from `y`. */
function ceilingAt(x: number, z: number, y: number, r: number) {
  let top = Infinity;
  for (const c of getColliders()) {
    if (c.y0 === undefined || c.y0 < y + TALL - 0.05) continue;
    if (within(c, x, z, r * 0.6)) top = Math.min(top, c.y0);
  }
  return top;
}

/** The nearest walkable ground from (x, z): searched in widening rings. */
function nearestLand(x: number, z: number) {
  for (let r = 2; r <= 40; r += 2) {
    let best: { x: number; z: number; y: number } | null = null;
    let bestY = -Infinity;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const h = heightAt(px, pz);
      if (h >= bounds.deep && Math.hypot(px, pz) < bounds.radius - 2 && h > bestY) {
        bestY = h;
        best = { x: px, z: pz, y: h };
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Moves the explorer: camera-relative walking (W is always "away from the
 * camera"), sprinting, jumping with a little forgiveness either side of the
 * ground, gravity, following the ground's height over hills and steps, and
 * sliding along walls and round posts instead of sticking to them — and
 * flying on the cape (see FLIGHT), landing on the ground or on top of
 * things, never into a cliff, a platform's side or anything solid.
 */
export default function ExplorerController() {
  const jumpTimer = useRef(0);
  const groundTimer = useRef(0);
  /** Carried back to land by the updraft (after sinking to it over deep water or the void). */
  const rescue = useRef<{ x: number; z: number; y: number; t: number } | null>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const walking = selectWalking(useWorld.getState());
    const e = explorer;
    // A mini-game is moving the explorer: only let the landing / reach settle.
    if (e.puppet) {
      e.flying = false;
      rescue.current = null;
      e.landed *= Math.exp(-7 * dt);
      e.reach *= Math.exp(-3 * dt);
      return;
    }

    // What the walker wants, relative to where the camera looks.
    let f = walking ? walkInput.forward : 0;
    let r = walking ? walkInput.right : 0;
    const len = Math.hypot(f, r);
    if (len > 1) {
      f /= len;
      r /= len;
    }
    const yaw = cameraRig.yaw;
    // forward = (−sin yaw, −cos yaw), right = (cos yaw, −sin yaw)
    const wx = -Math.sin(yaw) * f + Math.cos(yaw) * r;
    const wz = -Math.cos(yaw) * f - Math.sin(yaw) * r;
    const amount = Math.min(1, Math.hypot(wx, wz));
    const sprint = walking && walkInput.sprint;
    const lift = walking && walkInput.lift;

    // Jump: on the ground (or just after leaving it) a jump; in the air a wingbeat.
    if (walking && walkInput.jump) {
      const nearGround = !e.flying && e.vy <= 0 && e.y - floorAt(e.x, e.z, e.y) < 0.45;
      if (e.grounded || groundTimer.current > 0 || nearGround) jumpTimer.current = JUMP_BUFFER;
      else if (!rescue.current) {
        e.flying = true;
        if (e.energy >= FLIGHT.flapCost * 0.5) {
          e.vy = Math.max(e.vy, 0) * 0.35 + FLIGHT.flap;
          e.energy = Math.max(0, e.energy - FLIGHT.flapCost);
          e.flaps += 1;
        }
      }
    }
    walkInput.jump = false;
    jumpTimer.current = Math.max(0, jumpTimer.current - dt);
    groundTimer.current = e.grounded ? COYOTE : Math.max(0, groundTimer.current - dt);
    if (jumpTimer.current > 0 && groundTimer.current > 0) {
      e.vy = JUMP_SPEED;
      e.grounded = false;
      jumpTimer.current = 0;
      groundTimer.current = 0;
    }
    // Still holding jump a moment after leaving the ground: up into the air on the cape.
    if (!e.grounded && !e.flying && lift && e.airTime > FLIGHT.holdToFly) {
      e.flying = true;
      e.flaps += 1;
    }

    if (e.flying) {
      // Gliding: momentum carries on, the stick turns it (so fast at most), Shift dives.
      const top = sprint ? FLIGHT.dive : FLIGHT.glide;
      let sp = Math.hypot(e.vx, e.vz);
      let dir = sp > 0.3 ? Math.atan2(e.vx, e.vz) : Math.atan2(-Math.sin(e.heading), -Math.cos(e.heading));
      let want = top * 0.55;
      if (rescue.current) {
        // The updraft: back toward land.
        const rx = rescue.current.x - e.x;
        const rz = rescue.current.z - e.z;
        dir += clamp(wrap(Math.atan2(rx, rz) - dir), -3 * dt, 3 * dt);
        want = Math.min(6, Math.hypot(rx, rz) * 1.5 + 1);
      } else if (amount > 0.05) {
        dir += clamp(wrap(Math.atan2(wx, wz) - dir), -FLIGHT.turn * dt, FLIGHT.turn * dt);
        want = top * Math.max(0.55, amount);
      }
      sp += (want - sp) * ease(1.4, dt);
      e.vx = Math.sin(dir) * sp;
      e.vz = Math.cos(dir) * sp;
      // The wind at the edge of the place swings you back round.
      const d = Math.hypot(e.x, e.z);
      const inner = bounds.radius - FLIGHT.edge;
      if (d > inner && d > 1e-3) {
        const k = Math.min(1, (d - inner) / FLIGHT.edge);
        e.vx -= (e.x / d) * k * 16 * dt;
        e.vz -= (e.z / d) * k * 16 * dt;
      }
      if (sp > 0.3) e.heading = wrap(e.heading + wrap(Math.atan2(-e.vx, -e.vz) - e.heading) * ease(6, dt));
    } else {
      const top = sprint ? RUN_SPEED : WALK_SPEED;
      const k = ease(e.grounded ? GROUND_RESPONSE : AIR_RESPONSE, dt);
      e.vx += (wx * top - e.vx) * k;
      e.vz += (wz * top - e.vz) * k;
      // Face where it's going.
      if (amount > 0.05) {
        const want = Math.atan2(-wx, -wz);
        e.heading = wrap(e.heading + wrap(want - e.heading) * ease(TURN_RESPONSE, dt));
      }
    }

    // Move across, then out of anything solid (wider with the wings out).
    const px = e.x;
    const pz = e.z;
    const py = e.y;
    const radius = e.flying ? WING_RADIUS : EXPLORER_RADIUS;
    e.x += e.vx * dt;
    e.z += e.vz * dt;
    collide(e, radius);
    const d = Math.hypot(e.x, e.z);
    if (d > bounds.radius) {
      e.x *= bounds.radius / d;
      e.z *= bounds.radius / d;
    }
    // On foot (or jumping), not into deep water or off into the void: slide along the edge instead.
    // On the wing, over it is fine.
    const slide = (bad: (x: number, z: number) => boolean) => {
      if (!bad(e.x, e.z)) return;
      if (!bad(e.x, pz)) e.z = pz;
      else if (!bad(px, e.z)) e.x = px;
      else {
        e.x = px;
        e.z = pz;
      }
    };
    if (!e.flying) slide((x, z) => heightAt(x, z) < bounds.deep);
    // In the air, never into ground (or something solid) higher than a step: a cliff, a platform's side from below.
    if (!e.grounded) slide((x, z) => floorAt(x, z, py) > py + 0.35);

    // Up and down: gravity or the wings, landing (on the ground or on top of things), and staying on the ground down slopes and steps.
    const deep = heightAt(e.x, e.z) < bounds.deep;
    // Back over land: the updraft lets go, and it's an ordinary glide down.
    if (rescue.current && !deep) rescue.current = null;
    const top = floorAt(e.x, e.z, py);
    let ground = top;
    if (deep && e.flying) ground = Math.max(ground, bounds.cushion);
    if (e.grounded) {
      // Still on the ground unless it drops away by more than a step.
      if (e.y - ground > 0.55) e.grounded = false;
      else {
        e.y = ground;
        e.vy = 0;
      }
    }
    if (!e.grounded) {
      if (e.flying) {
        if (rescue.current) {
          // Up the side of the land, and over onto it.
          e.vy += (clamp((rescue.current.y + 1.6 - e.y) * 1.6, -1.2, 4.5) - e.vy) * ease(3, dt);
        } else if (lift && e.energy > 0) {
          // Rising (less so near the ceiling), spending the cape's light.
          const roof = clamp((bounds.ceiling - e.y) / 4, 0, 1);
          e.vy += (FLIGHT.climb * roof - e.vy) * ease(3.2, dt);
          e.energy = Math.max(0, e.energy - FLIGHT.climbCost * dt);
        } else {
          const sink = -(sprint ? FLIGHT.diveSink : FLIGHT.glideSink);
          // (A wingbeat's lift fades smoothly into the glide.)
          e.vy += (sink - e.vy) * ease(e.vy > sink ? 1.5 : 4, dt);
        }
      } else e.vy -= GRAVITY * dt;
      e.y += e.vy * dt;
      if (e.y > bounds.ceiling) {
        e.y = bounds.ceiling;
        e.vy = Math.min(0, e.vy);
      }
      // Not up through the underside of anything.
      const roof = ceilingAt(e.x, e.z, py, radius);
      if (e.y + TALL > roof) {
        e.y = roof - TALL;
        e.vy = Math.min(0, e.vy);
      }
      e.airTime += dt;
      if (e.y <= ground) {
        if (deep && e.flying) {
          // Down to the updraft over deep water or the clouds: it holds you up, and carries you back to land.
          e.y = ground;
          e.vy = Math.max(0, e.vy);
          if (!rescue.current || e.airTime - rescue.current.t > 0.5) {
            const land = nearestLand(e.x, e.z);
            rescue.current = land ? { ...land, t: e.airTime } : null;
          }
        } else {
          e.landed = Math.min(1, Math.max(0.25, -e.vy / (e.flying ? 8 : 14)));
          e.y = ground;
          e.vy = 0;
          e.grounded = true;
          e.airTime = 0;
          e.flying = false;
          rescue.current = null;
        }
      }
    } else e.airTime = 0;

    // The cape's light fills again on the ground.
    if (e.grounded) e.energy = Math.min(1, e.energy + FLIGHT.recharge * dt);
    // On top of something (for the shadow); on the ground, null.
    e.floor = top > heightAt(e.x, e.z) + 0.05 ? top : null;
    e.speed = Math.hypot(e.vx, e.vz);
    e.landed *= Math.exp(-7 * dt);
    e.reach *= Math.exp(-3 * dt);
  });

  return null;
}

/** Pushes the explorer out of posts and walls (rotated boxes too), so it slides along them. */
function collide(e: typeof explorer, R = EXPLORER_RADIUS) {
  for (const c of getColliders()) {
    if (c.y1 !== undefined && e.y >= c.y1 - 0.05) continue; // standing above it
    if (c.y0 !== undefined && e.y + TALL <= c.y0) continue; // passing below it
    if (c.kind === "ring") {
      // A hoop: out to whichever side of it is nearer.
      const dx = e.x - c.x;
      const dz = e.z - c.z;
      const d = Math.hypot(dx, dz);
      const off = d - c.r;
      const min = c.w + R;
      if (Math.abs(off) >= min) continue;
      const side = off >= 0 ? 1 : -1;
      const nx = d > 1e-6 ? dx / d : 1;
      const nz = d > 1e-6 ? dz / d : 0;
      const to = Math.max(0, c.r + side * min);
      e.x = c.x + nx * to;
      e.z = c.z + nz * to;
      const into = (e.vx * nx + e.vz * nz) * side;
      if (into < 0) {
        e.vx -= into * nx * side;
        e.vz -= into * nz * side;
      }
    } else if (c.kind === "circle") {
      const dx = e.x - c.x;
      const dz = e.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + R;
      if (d < min && d > 1e-6) {
        e.x = c.x + (dx / d) * min;
        e.z = c.z + (dz / d) * min;
        // Lose the speed going into it, keep the speed along it.
        const nx = dx / d;
        const nz = dz / d;
        const into = e.vx * nx + e.vz * nz;
        if (into < 0) {
          e.vx -= into * nx;
          e.vz -= into * nz;
        }
      }
    } else {
      const rot = c.rot ?? 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      // Into the box's own frame.
      const px = e.x - c.x;
      const pz = e.z - c.z;
      const lx = px * cos - pz * sin;
      const lz = px * sin + pz * cos;
      const qx = Math.max(-c.w, Math.min(c.w, lx));
      const qz = Math.max(-c.d, Math.min(c.d, lz));
      let dx = lx - qx;
      let dz = lz - qz;
      let d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-6) {
        // Inside: out through the nearest side.
        const ox = c.w - Math.abs(lx);
        const oz = c.d - Math.abs(lz);
        if (ox < oz) {
          dx = Math.sign(lx) || 1;
          dz = 0;
        } else {
          dx = 0;
          dz = Math.sign(lz) || 1;
        }
        d = 0;
      } else {
        dx /= d;
        dz /= d;
      }
      const push = R - d;
      const nlx = qx + dx * (d + push);
      const nlz = qz + dz * (d + push);
      // Back to the world.
      e.x = c.x + nlx * cos + nlz * sin;
      e.z = c.z - nlx * sin + nlz * cos;
      const nx = dx * cos + dz * sin;
      const nz = -dx * sin + dz * cos;
      const into = e.vx * nx + e.vz * nz;
      if (into < 0) {
        e.vx -= into * nx;
        e.vz -= into * nz;
      }
    }
  }
}
