// Small surface shaders: planet atmospheres, the planetary ring, and the
// star-chart floor that the universe floats above.

// ─── Atmosphere: a soft fresnel rim around a planet ─────────────────────────
export const atmosphereVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

export const atmosphereFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uPower;
uniform float uIntensity;

varying vec3 vNormal;
varying vec3 vView;

void main() {
  float f = 1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0);
  float a = pow(f, uPower) * uIntensity;
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ─── Planetary ring: fine concentric bands, like the edges of stacked pages ──
export const ringVertex = /* glsl */ `
varying float vR;

void main() {
  vR = length(position.xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ringFragment = /* glsl */ `
uniform float uInner;
uniform float uOuter;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uOpacity;

varying float vR;

void main() {
  float t = clamp((vR - uInner) / (uOuter - uInner), 0.0, 1.0);
  float fine = 0.5 + 0.5 * sin(t * 140.0);
  float broad = 0.5 + 0.5 * sin(t * 23.0 + 1.7);
  float gap = smoothstep(0.58, 0.6, t) * (1.0 - smoothstep(0.66, 0.68, t));
  float edge = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.9, 1.0, t));
  float a = (0.25 + 0.45 * broad + 0.3 * fine) * edge * (1.0 - gap * 0.85) * uOpacity;
  vec3 col = mix(uColorA, uColorB, broad * 0.7 + t * 0.3);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ─── The edge of the universe ────────────────────────────────────────────────
// A faint graduated rim far beneath the ship, with degree ticks, marking the
// edge of the explorable area (where the ship is turned back).
export const chartVertex = /* glsl */ `
varying vec3 vWorld;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const chartFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uOpacity;

varying vec3 vWorld;

float band(float d, float halfWidth, float aa) {
  return 1.0 - smoothstep(halfWidth, halfWidth + aa, abs(d));
}

void main() {
  vec2 q = vWorld.xz - uCenter;
  float r = length(q);
  float ang = atan(q.y, q.x);
  float aaR = fwidth(r) * 1.2;

  // Distance to the nearest 15° graduation (for the long ticks).
  float longStep = 6.28318530718 / 24.0;
  float da = (fract(ang / longStep + 0.5) - 0.5) * longStep;
  float dLong = abs(da) * r;

  // Graduated rim: two circles with ticks every 2.5°, long ticks every 15°.
  float rimOuter = band(r - uRadius, 0.06, aaR);
  float rimInner = band(r - (uRadius - 2.6), 0.04, aaR);
  float tickStep = 6.28318530718 / 144.0;
  float dt = (fract(ang / tickStep + 0.5) - 0.5) * tickStep * r;
  float shortTick = band(dt, 0.04, fwidth(dt) * 1.2) * step(uRadius - 0.9, r) * step(r, uRadius);
  float longTick = band(dLong, 0.05, fwidth(dLong) * 1.2) * step(uRadius - 2.6, r) * step(r, uRadius);
  float rim = max(max(rimOuter, rimInner * 0.7), max(shortTick * 0.8, longTick));

  float camFade = 1.0 - smoothstep(55.0, 175.0, distance(cameraPosition, vWorld));
  float outside = 1.0 - smoothstep(uRadius + 0.3, uRadius + 1.2, r);

  float a = rim * 1.6 * uOpacity * camFade * outside;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
