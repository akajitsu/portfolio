import { RAY_STAR_GLSL } from "./rayStar";

// Instanced star sprites (THREE.Points). One draw call per layer; twinkle,
// drift and distance fade all run on the GPU, so the CPU does nothing per frame.
//
// Defines:
//   ATTENUATE  aSize is in world units (shrinks with distance); otherwise pixels
//   FADE       fade out between uFadeNear and uFadeFar (and very close to camera)
//   DRIFT      slow wandering motion (dust)
//   WRAP       positions repeat in a box of uWrapSize around uWrapCenter (the
//              camera), so a small layer fills endless space (dust)

export const starPointsVertex = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform float uScale;
uniform float uMaxSize;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uTwinkle;
uniform vec3 uWrapCenter;
uniform float uWrapSize;

attribute float aSize;
attribute vec3 aColor;
attribute float aRays;
attribute float aPhase;
attribute float aRot;

varying vec3 vColor;
varying float vRays;
varying float vRot;
varying float vPx;
varying float vAlpha;

void main() {
  vec3 pos = position;
  #ifdef WRAP
    pos = uWrapCenter + mod(pos - uWrapCenter + 0.5 * uWrapSize, uWrapSize) - 0.5 * uWrapSize;
  #endif
  #ifdef DRIFT
    pos += vec3(
      sin(uTime * 0.11 + aPhase),
      sin(uTime * 0.07 + aPhase * 1.7) * 0.6,
      cos(uTime * 0.09 + aPhase * 1.3)
    ) * 0.9;
  #endif

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float dist = -mv.z;

  float speed = 0.5 + fract(aPhase * 7.31) * 1.7;
  float tw = 1.0 + uTwinkle * 0.42 * sin(uTime * speed + aPhase);

  #ifdef ATTENUATE
    float size = aSize * uScale / max(dist, 0.001);
  #else
    float size = aSize;
  #endif
  size *= uPixelRatio * (0.93 + 0.07 * tw);

  float alpha = tw;
  // Sub-pixel stars shimmer as they move; hold them at a minimum size and dim instead.
  float minPx = 1.6 * uPixelRatio;
  if (size < minPx) {
    alpha *= size / minPx;
    size = minPx;
  }
  size = min(size, uMaxSize);

  #ifdef FADE
    alpha *= 1.0 - smoothstep(uFadeNear, uFadeFar, dist);
    alpha *= smoothstep(0.8, 3.0, dist);
  #endif

  vColor = aColor;
  vRays = aRays;
  vRot = aRot;
  vPx = size;
  vAlpha = alpha;

  gl_PointSize = size;
  gl_Position = projectionMatrix * mv;
}
`;

export const starPointsFragment = /* glsl */ `
varying vec3 vColor;
varying float vRays;
varying float vRot;
varying float vPx;
varying float vAlpha;

${RAY_STAR_GLSL}

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vRot);
  float s = sin(vRot);
  p = mat2(c, -s, s, c) * p;

  float px = 2.0 / vPx;
  // Rays only read once a star is big enough on screen to show them.
  float rayVis = smoothstep(7.0, 20.0, vPx);
  vec3 g = rayStar(p, px, vRays, 0.15, 9.0);

  float intensity = (g.x * 1.6 + g.y * 0.5 + g.z * 1.15 * rayVis) * vAlpha;
  if (intensity < 0.002) discard;

  float lum = dot(vColor, vec3(0.3333));
  vec3 col = mix(vColor, vec3(lum * 1.2, lum * 1.16, lum * 1.08), g.x * 0.5) * intensity;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
