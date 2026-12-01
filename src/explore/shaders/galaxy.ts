// Distant spiral galaxies painted on the sky: each is a camera-facing quad
// (all of them in one draw call) shaded as a logarithmic spiral with a soft
// core, squashed by its tilt. Additive and fog-free; they sit far behind
// everything with the rest of the sky.

export const galaxyVertex = /* glsl */ `
attribute vec3 aCenter;
attribute float aSize;
attribute float aRot;
attribute float aTilt;
attribute float aArms;
attribute vec3 aColorA;
attribute vec3 aColorB;

varying vec2 vP;
varying float vArms;
varying vec3 vColorA;
varying vec3 vColorB;

void main() {
  vP = position.xy * 2.0;
  vArms = aArms;
  vColorA = aColorA;
  vColorB = aColorB;
  float c = cos(aRot);
  float s = sin(aRot);
  vec2 q = mat2(c, -s, s, c) * (position.xy * vec2(1.0, aTilt));
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  mv.xy += q * aSize;
  gl_Position = projectionMatrix * mv;
}
`;

export const galaxyFragment = /* glsl */ `
varying vec2 vP;
varying float vArms;
varying vec3 vColorA;
varying vec3 vColorB;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float theta = atan(vP.y, vP.x + 1e-6);
  // Arms: brightness along a logarithmic spiral, with a little grain.
  float spiral = cos(vArms * (theta - log(r + 0.04) * 2.6));
  float arms = pow(clamp(0.5 + 0.5 * spiral, 0.0, 1.0), 3.0) * exp(-r * 3.2) * smoothstep(0.02, 0.18, r);
  float grain = 0.75 + 0.5 * hash(floor(vP * 60.0));
  float core = exp(-r * r * 38.0);
  float halo = exp(-r * 4.5) * 0.25;
  vec3 col = vColorA * (arms * grain * 1.1 + halo) + vColorB * core * 1.6;
  float edge = 1.0 - smoothstep(0.75, 1.0, r);
  gl_FragColor = vec4(col * edge, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
