"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { selectWalking, useWorld } from "@/explore/store/world";
import { bounds, cameraRig, explorer, getColliders, heightAt, walkInput } from "@/explore/planets/core/runtime";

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
/** The explorer's own radius, for walls and posts. */
export const EXPLORER_RADIUS = 0.42;

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Moves the explorer: camera-relative walking (W is always "away from the
 * camera"), sprinting, jumping with a little forgiveness either side of the
 * ground, gravity, following the ground's height over hills and steps, and
 * sliding along walls and round posts instead of sticking to them.
 */
export default function ExplorerController() {
  const jumpTimer = useRef(0);
  const groundTimer = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 1 / 30);
    const walking = selectWalking(useWorld.getState());
    const e = explorer;
    // A mini-game is moving the explorer: only let the landing / reach settle.
    if (e.puppet) {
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
    const top = walking && walkInput.sprint ? RUN_SPEED : WALK_SPEED;
    const k = ease(e.grounded ? GROUND_RESPONSE : AIR_RESPONSE, dt);
    e.vx += (wx * top - e.vx) * k;
    e.vz += (wz * top - e.vz) * k;

    // Face where it's going.
    if (amount > 0.05) {
      const want = Math.atan2(-wx, -wz);
      e.heading = wrap(e.heading + wrap(want - e.heading) * ease(TURN_RESPONSE, dt));
    }

    // Jump (buffered a moment, and allowed just after stepping off an edge).
    if (walking && walkInput.jump) jumpTimer.current = JUMP_BUFFER;
    walkInput.jump = false;
    jumpTimer.current = Math.max(0, jumpTimer.current - dt);
    groundTimer.current = e.grounded ? COYOTE : Math.max(0, groundTimer.current - dt);
    if (jumpTimer.current > 0 && groundTimer.current > 0) {
      e.vy = JUMP_SPEED;
      e.grounded = false;
      jumpTimer.current = 0;
      groundTimer.current = 0;
    }

    // Move across the ground, then out of anything solid.
    const px = e.x;
    const pz = e.z;
    e.x += e.vx * dt;
    e.z += e.vz * dt;
    collide(e);
    const d = Math.hypot(e.x, e.z);
    if (d > bounds.radius) {
      e.x *= bounds.radius / d;
      e.z *= bounds.radius / d;
    }
    // Not into deep water: slide along the shore instead.
    if (heightAt(e.x, e.z) < bounds.deep) {
      if (heightAt(e.x, pz) >= bounds.deep) e.z = pz;
      else if (heightAt(px, e.z) >= bounds.deep) e.x = px;
      else {
        e.x = px;
        e.z = pz;
      }
    }

    // Up and down: gravity, landing, and staying on the ground down slopes and steps.
    const ground = heightAt(e.x, e.z);
    if (e.grounded) {
      // Still on the ground unless it drops away by more than a step.
      if (e.y - ground > 0.55) e.grounded = false;
      else {
        e.y = ground;
        e.vy = 0;
      }
    }
    if (!e.grounded) {
      e.vy -= GRAVITY * dt;
      e.y += e.vy * dt;
      e.airTime += dt;
      if (e.y <= ground) {
        e.landed = Math.min(1, Math.max(0.25, -e.vy / 14));
        e.y = ground;
        e.vy = 0;
        e.grounded = true;
        e.airTime = 0;
      }
    } else e.airTime = 0;

    e.speed = Math.hypot(e.vx, e.vz);
    e.landed *= Math.exp(-7 * dt);
    e.reach *= Math.exp(-3 * dt);
  });

  return null;
}

/** Pushes the explorer out of posts and walls (rotated boxes too), so it slides along them. */
function collide(e: typeof explorer) {
  const R = EXPLORER_RADIUS;
  for (const c of getColliders()) {
    if (c.y1 !== undefined && e.y >= c.y1 - 0.05) continue; // standing above it
    if (c.y0 !== undefined && e.y + 1.6 <= c.y0) continue; // passing below it
    if (c.kind === "circle") {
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
