// Glowing particles (engine exhaust, discovery sparks). Each particle stores
// where and when it was emitted plus its velocity; the shader works out its
// current position, size and colour from its age. So the CPU only writes a
// few values when a particle is born — nothing per particle per frame.
//
// With uDrag > 0 particles decelerate (sparks that burst out and hang);
// with uDrag = 0 they travel in a straight line (exhaust).

export const particlesVertex = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform float uScale;
uniform float uDrag;
uniform float uRise;

attribute vec3 aVelocity;
attribute float aBirth;
attribute float aLife;
attribute float aSize;

varying float vT;
varying float vAlpha;

void main() {
  float age = uTime - aBirth;
  float t = age / max(aLife, 1e-4);
  vT = t;
  if (aLife <= 0.0 || t < 0.0 || t > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the clip volume
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }
  float travel = uDrag > 0.001 ? (1.0 - exp(-uDrag * age)) / uDrag : age;
  vec3 pos = position + aVelocity * travel + vec3(0.0, uRise * age * age, 0.0);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float size = aSize * (1.0 - 0.45 * t);
  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.01) * uPixelRatio, 0.0, 96.0);
  vAlpha = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.08, t);
  gl_Position = projectionMatrix * mv;
}
`;

export const particlesFragment = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uWarm;
uniform vec3 uCool;

varying float vT;
varying float vAlpha;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 4.0) * vAlpha;
  vec3 col = mix(uHot, uWarm, smoothstep(0.0, 0.3, vT));
  col = mix(col, uCool, smoothstep(0.35, 1.0, vT));
  gl_FragColor = vec4(col * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
