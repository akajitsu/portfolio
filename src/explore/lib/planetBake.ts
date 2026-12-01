import * as THREE from "three";
import { bakeFragment, bakeVertex } from "@/explore/shaders/planetBake";
import type { WorldSurface } from "@/explore/data/worlds";

// ─── Baking planet surfaces on the GPU ───────────────────────────────────────
// See shaders/planetBake.ts. A world's surface is rendered once into two
// textures (albedo; height/glow/clouds/ocean) at a size set by the graphics
// preset, with mipmaps so it stays crisp up close and calm far away.

const SURFACE: Record<WorldSurface | "moon", number> = { terran: 0, creative: 1, crystal: 2, constellation: 3, gas: 4, moon: 5 };

export type BakeInput = {
  surface: WorldSurface | "moon";
  palette: readonly [string, string, string, string, string];
  sea?: number;
  relief?: number;
  craters?: number;
  clouds?: number;
  glow?: boolean;
  seed: number;
};

export type Baked = {
  color: THREE.Texture;
  data: THREE.Texture;
  /** One texel in uv units (for the bump slopes). */
  texel: THREE.Vector2;
  dispose: () => void;
};

type Rig = { scene: THREE.Scene; camera: THREE.Camera; material: THREE.ShaderMaterial };
const rigs = new WeakMap<THREE.WebGLRenderer, Rig>();

function rigFor(gl: THREE.WebGLRenderer): Rig {
  let rig = rigs.get(gl);
  if (rig) return rig;
  const material = new THREE.ShaderMaterial({
    vertexShader: bakeVertex,
    fragmentShader: bakeFragment,
    uniforms: {
      uPass: { value: 0 },
      uSurface: { value: 0 },
      uSeed: { value: new THREE.Vector3() },
      uPal0: { value: new THREE.Color() },
      uPal1: { value: new THREE.Color() },
      uPal2: { value: new THREE.Color() },
      uPal3: { value: new THREE.Color() },
      uPal4: { value: new THREE.Color() },
      uSea: { value: 0 },
      uRelief: { value: 0 },
      uCraters: { value: 0 },
      uClouds: { value: 0 },
      uHasGlow: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  rig = { scene, camera: new THREE.Camera(), material };
  rigs.set(gl, rig);
  return rig;
}

/**
 * Compiles the bake shader without blocking: in the background where the
 * browser can (KHR_parallel_shader_compile), so the loading screen stays
 * smooth; otherwise right away. Bakes wait for this (see Worlds). Compiled
 * against an off-screen target, as the bakes render into one (shader
 * variants differ for the screen).
 */
const prepared = new WeakMap<THREE.WebGLRenderer, Promise<void>>();
export function prepareBaking(gl: THREE.WebGLRenderer): Promise<void> {
  let p = prepared.get(gl);
  if (p) return p;
  const rig = rigFor(gl);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const previous = gl.getRenderTarget();
  try {
    gl.setRenderTarget(target);
    if (gl.extensions.has("KHR_parallel_shader_compile")) {
      p = gl.compileAsync(rig.scene, rig.camera).then(
        () => undefined,
        () => undefined,
      );
    } else {
      gl.compile(rig.scene, rig.camera);
      p = Promise.resolve();
    }
  } catch {
    p = Promise.resolve();
  } finally {
    gl.setRenderTarget(previous);
  }
  p = p.finally(() => target.dispose());
  prepared.set(gl, p);
  return p;
}

const seedVector = (seed: number) => new THREE.Vector3(((seed * 12.9898) % 97) + 3.1, ((seed * 78.233) % 89) + 7.7, ((seed * 37.719) % 83) + 1.3);

/** Paints one world's surface into a pair of textures, `width` × `width / 2`. */
export function bakePlanet(gl: THREE.WebGLRenderer, input: BakeInput, width: number): Baked {
  const height = Math.max(8, width / 2);
  const common = {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  } as const;
  // Albedo in sRGB (8 bits are plenty for colour); data in half floats, so
  // heights are smooth enough for lighting without terracing.
  const color = new THREE.WebGLRenderTarget(width, height, { ...common, colorSpace: THREE.SRGBColorSpace });
  const data = new THREE.WebGLRenderTarget(width, height, { ...common, type: THREE.HalfFloatType });
  color.texture.anisotropy = 4;

  const rig = rigFor(gl);
  const u = rig.material.uniforms;
  u.uSurface.value = SURFACE[input.surface];
  u.uSeed.value.copy(seedVector(input.seed));
  input.palette.forEach((hex, i) => u[`uPal${i}`].value.set(hex));
  u.uSea.value = input.sea ?? 0;
  u.uRelief.value = input.relief ?? 0;
  u.uCraters.value = input.craters ?? 0;
  u.uClouds.value = input.clouds ?? 0;
  u.uHasGlow.value = input.glow ? 1 : 0;

  const previous = gl.getRenderTarget();
  const autoClear = gl.autoClear;
  gl.autoClear = true;
  for (const [pass, target] of [
    [0, color],
    [1, data],
  ] as const) {
    u.uPass.value = pass;
    gl.setRenderTarget(target);
    gl.render(rig.scene, rig.camera);
  }
  gl.setRenderTarget(previous);
  gl.autoClear = autoClear;

  return {
    color: color.texture,
    data: data.texture,
    texel: new THREE.Vector2(1 / width, 1 / height),
    dispose: () => {
      color.dispose();
      data.dispose();
    },
  };
}

/**
 * A point on a world's surface (unit sphere), from latitude and longitude in
 * degrees — the same mapping the baked textures use (three.js SphereGeometry).
 */
export function surfacePoint(lat: number, lon: number, out = new THREE.Vector3()) {
  const phi = ((lon + 180) / 360) * Math.PI * 2;
  const theta = (1 - (lat + 90) / 180) * Math.PI;
  return out.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}
