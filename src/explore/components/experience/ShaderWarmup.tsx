"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { probeWebGL } from "@/explore/lib/webgl";
import { useWorld } from "@/explore/store/world";

/**
 * A tiny off-screen target to compile against. The scene is really drawn into
 * the post-processing composer's buffer, and shaders compiled for a render
 * target differ from those compiled for the screen (linear colour, no tone
 * mapping) — but not by which target, so a private 1×1 one gives the same
 * shaders. (Using the composer's own buffer isn't safe: it's rebuilt when the
 * graphics preset changes, and binding the old, disposed one would quietly
 * re-create its textures.)
 */
const targets = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();
function offscreenTarget(gl: THREE.WebGLRenderer) {
  let t = targets.get(gl);
  if (!t) {
    t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    targets.set(gl, t);
  }
  return t;
}

/**
 * Give up waiting after this long: a slow device still gets in (it just
 * compiles later). Without graphics acceleration, compiling takes many
 * seconds and the universe would sit frozen just after appearing — better
 * to keep the loading screen up a little longer there.
 */
const WARMUP_TIMEOUT_MS = 6000;
const SOFTWARE_WARMUP_TIMEOUT_MS = 30000;

/**
 * Compiles every shader in the scene now, rather than the first time each
 * object is drawn. three.js otherwise compiles lazily: a landmark coming into
 * view for the first time, or a constellation lighting up on discovery,
 * would stall that frame while its shader compiles (a visible hitch on
 * phones). This covers every object that's visible at the time (three.js
 * skips hidden ones; anything hidden that shares a shader with a visible
 * object is covered by it), and uses the browser's parallel shader
 * compilation where available.
 *
 * Shaders are compiled for an off-screen target (see offscreenTarget), as
 * the scene is drawn off-screen first, into the post-processing composer.
 */
export function warmUpShaders(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  // Lines (three-stdlib's LineMaterial) add a define inside onBeforeCompile,
  // after three has already worked out the shader's cache key — so the first
  // compile is filed under a key without it, and the first real draw (define
  // now present) would compile a second copy. Settle the define up front, the
  // same way the material does, so the warm-up compiles the copy that's used.
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as (THREE.ShaderMaterial & { isLineMaterial?: boolean }) | undefined;
    if (!m?.isLineMaterial) return;
    if (m.transparent) m.defines.USE_LINE_COLOR_ALPHA = "1";
    else delete m.defines.USE_LINE_COLOR_ALPHA;
  });
  const previous = gl.getRenderTarget();
  let pending: Promise<unknown>;
  try {
    gl.setRenderTarget(offscreenTarget(gl));
    if (gl.extensions.has("KHR_parallel_shader_compile")) {
      // Compiles in the background; resolves when every shader is ready.
      pending = gl.compileAsync(scene, camera);
    } else {
      // No background compiling in this browser (three would warn and stall
      // at each shader's first use instead): compile now and finish each
      // program straight away, while the loading screen still covers it.
      gl.compile(scene, camera);
      for (const program of gl.info.programs ?? []) program.getUniforms();
      pending = Promise.resolve();
    }
  } catch {
    pending = Promise.resolve();
  } finally {
    gl.setRenderTarget(previous);
  }
  const limit = probeWebGL().software ? SOFTWARE_WARMUP_TIMEOUT_MS : WARMUP_TIMEOUT_MS;
  return Promise.race([pending.then(() => undefined, () => undefined), new Promise<void>((r) => setTimeout(r, limit))]);
}

/**
 * Waits until the graphics card has actually finished the work queued so far
 * (compiling, baking planet surfaces, first draws). WebGL calls return at
 * once; the work runs later. A one-pixel read can only answer once it's all
 * done — so doing it behind the loading screen keeps that wait out of the
 * first moments of the universe. Milliseconds on a graphics card; seconds
 * without one.
 */
const syncTargets = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();
export function finishGpuWork(gl: THREE.WebGLRenderer) {
  try {
    // A plain 8-bit pixel: readable everywhere, unlike the half-float targets.
    let target = syncTargets.get(gl);
    if (!target) syncTargets.set(gl, (target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })));
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.clear();
    gl.readRenderTargetPixels(target, 0, 0, 1, 1, new Uint8Array(4));
    gl.setRenderTarget(previous);
  } catch {
    // Nothing to wait for if the read isn't possible.
  }
}

/**
 * Warms up again whenever the scene's makeup changes: a new graphics preset
 * (new star layers, bloom on or off) or reduced motion toggled (shooting
 * stars come and go). The first warm-up happens before the universe is
 * revealed (see ReadySignal in CelestialWorld).
 */
export default function ShaderWarmup() {
  const quality = useWorld((s) => s.quality);
  const reducedMotion = useWorld((s) => s.reducedMotion);
  const get = useThree((s) => s.get);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // After this change has reached the scene (and the composer has rebuilt).
    const id = requestAnimationFrame(() => {
      const { gl, scene, camera } = get();
      void warmUpShaders(gl, scene, camera);
    });
    return () => cancelAnimationFrame(id);
  }, [quality, reducedMotion, get]);

  return null;
}
