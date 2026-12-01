// ─── Hyperspace ──────────────────────────────────────────────────────────────
// The arrival: stars that stretch into streaks of light as the ship
// accelerates, inside a dark tunnel that hides the universe until the ship
// drops out of it. Both are placed directly in camera space (projection only,
// no model-view), so they ride with the real camera — the same camera the
// ship is flown with — and cost no per-frame JavaScript.

// Streaks: one quad per star on a cylinder around the direction of travel.
// Each star slides toward the camera as the journey advances (uTravel); its
// tail stretches with speed. At rest they're tiny points: a quiet starfield.
export const streakVertex = /* glsl */ `
uniform float uTravel;    // distance travelled so far (world units)
uniform float uStretch;   // streak length now
uniform float uDepth;     // length of the tunnel of stars
attribute vec3 aStar;     // radius, angle, starting depth
attribute vec3 aColor;
attribute float aWidth;
varying vec3 vColor;
varying vec2 vUv;
varying float vFade;

void main() {
  float r = aStar.x;
  float a = aStar.y;
  // Depth ahead of the camera, wrapping round so the stars never run out.
  float d = uDepth - mod(aStar.z + uTravel, uDepth) + 1.5;
  vec2 radial = vec2(cos(a), sin(a));
  vec2 side = vec2(-radial.y, radial.x);
  // position.x: across (−1…1); position.y: 0 at the head, 1 at the tail.
  float depth = d + position.y * uStretch;
  vec3 p = vec3(radial * r + side * position.x * aWidth, -depth);
  vUv = vec2(position.x, position.y);
  vColor = aColor;
  // Fade in from the far end, and out well before passing the camera (up
  // close a star would fill the lens).
  vFade = smoothstep(uDepth, uDepth * 0.7, d) * smoothstep(6.0, 18.0, d);
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;

export const streakFragment = /* glsl */ `
uniform float uIntensity;
varying vec3 vColor;
varying vec2 vUv;
varying float vFade;

void main() {
  float across = clamp(1.0 - abs(vUv.x), 0.0, 1.0);
  float along = clamp(1.0 - vUv.y, 0.0, 1.0);
  float a = across * across * pow(along, 1.4) * vFade * uIntensity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Veil: a sphere around the camera, seen from inside. Dark navy at the
// edges, opening to a pale glow at the vanishing point ahead — the tunnel.
// Depth-tested at its radius, so the ship in front of the camera stays in
// front of it while everything further away is hidden (uOpacity 1) and then
// revealed as it thins away.
export const veilVertex = /* glsl */ `
uniform float uRadius;
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * vec4(position * uRadius, 1.0);
}
`;

export const veilFragment = /* glsl */ `
uniform float uOpacity;
uniform float uGlow;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uCore;
uniform vec3 uRim;
varying vec3 vDir;

void main() {
  float ahead = clamp(-normalize(vDir).z, 0.0, 1.0);
  vec3 col = mix(uDeep, uMid, pow(ahead, 3.0));
  // The far end of the tunnel: a small pale blue-white light in a soft gold haze.
  col += uCore * pow(ahead, 900.0) * uGlow * 1.4;
  col += uCore * pow(ahead, 120.0) * uGlow * 0.22;
  col += uRim * pow(ahead, 28.0) * uGlow * 0.12;
  gl_FragColor = vec4(col, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
