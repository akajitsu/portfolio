import { RAY_STAR_GLSL } from "./rayStar";

// A single camera-facing star or glow, sized in world units. The quad is
// turned toward the camera in the vertex shader, so there's no per-frame JS.
// Used for big landmark stars (no point-size cap) and for soft glows.

export const billboardVertex = /* glsl */ `
uniform float uSize;
varying vec2 vP;

void main() {
  vP = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float worldScale = length(modelMatrix[0].xyz);
  mv.xy += position.xy * uSize * worldScale;
  gl_Position = projectionMatrix * mv;
}
`;

export const billboardFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uRays;
uniform float uRot;
uniform float uRotSpeed;
uniform float uCore;
uniform float uHalo;
uniform float uFalloff;
uniform float uRayAmount;
uniform float uIntensity;
uniform float uPulse;
uniform float uPhase;
uniform float uTime;

varying vec2 vP;

${RAY_STAR_GLSL}

void main() {
  float rot = uRot + uTime * uRotSpeed;
  float c = cos(rot);
  float s = sin(rot);
  vec2 p = mat2(c, -s, s, c) * vP;
  float px = max(fwidth(vP.x), fwidth(vP.y));

  vec3 g = rayStar(p, px, uRays, max(uCore, 0.0001), uFalloff);
  float pulse = 1.0 + uPulse * sin(uTime * 1.1 + uPhase);
  float intensity = (g.x * 1.7 * step(0.0005, uCore) + g.y * uHalo + g.z * uRayAmount) * uIntensity * pulse;
  if (intensity < 0.002) discard;

  float lum = dot(uColor, vec3(0.3333));
  vec3 col = mix(uColor, vec3(lum * 1.2, lum * 1.16, lum * 1.08), g.x * 0.55) * intensity;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
