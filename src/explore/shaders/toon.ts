// ─── Illustrated (cel-shaded) ship ───────────────────────────────────────────
// The ship is drawn like an ink-and-marker illustration: flat colour bands
// instead of smooth shading, a cool rim light, dark ink outlines (an inverted
// hull, see outline*), and the engines' magenta light spilling onto the hull
// near the rear. Colours come from the geometry (vertex colours), so the
// whole body is one draw call.

export const celVertex = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vColor;
varying vec3 vViewDir;
varying vec3 vLocal;
#include <fog_pars_vertex>

void main() {
  vColor = color;
  vLocal = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const celFragment = /* glsl */ `
uniform vec3 uLightDir;    // key light, view space
uniform vec3 uFillDir;     // cool fill, view space
uniform vec3 uRimColor;
uniform vec3 uEngineColor;
uniform float uEngine;     // engine light on the hull, 0…~2
uniform float uEngineZ;    // local z of the nozzles

varying vec3 vNormalV;
varying vec3 vColor;
varying vec3 vViewDir;
varying vec3 vLocal;
#include <fog_pars_fragment>

void main() {
  vec3 n = normalize(vNormalV);
  float key = dot(n, uLightDir);
  // Three flat bands, like marker layers: lit, mid tone, shadow.
  float band = key > 0.5 ? 1.0 : key > -0.05 ? 0.8 : 0.58;
  vec3 col = vColor * band;
  // Shadows lean cool (teal), as in the illustration.
  col = mix(col, col * vec3(0.66, 0.84, 0.98), step(key, -0.05) * 0.7);
  // A soft secondary band from the fill side keeps dark faces readable.
  col += vColor * 0.08 * step(0.3, dot(n, uFillDir));
  // Rim light: a thin bright edge against the night.
  float rim = 1.0 - max(dot(n, normalize(vViewDir)), 0.0);
  col += uRimColor * smoothstep(0.62, 0.8, rim) * 0.32;
  // Magenta engine light spilling forward over the rear of the hull.
  float spill = smoothstep(uEngineZ - 1.3, uEngineZ, vLocal.z);
  col += uEngineColor * spill * spill * uEngine * 0.38;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// Inverted-hull ink outline: back faces pushed out along smooth normals. The
// push grows a little with distance so the line stays visible far away.
export const outlineVertex = /* glsl */ `
uniform float uThickness;
#include <fog_pars_vertex>

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  float dist = -mvPosition.z;
  mvPosition.xyz += n * uThickness * (1.0 + dist * 0.045);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const outlineFragment = /* glsl */ `
uniform vec3 uColor;
#include <fog_pars_fragment>

void main() {
  gl_FragColor = vec4(uColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// Cockpit glass: deep blue panes with a lighter lower edge and the diagonal
// highlight streak an illustrator would paint on.
export const glassVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
#include <fog_pars_vertex>

void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const glassFragment = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uLight;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
#include <fog_pars_fragment>

void main() {
  vec3 col = mix(uDeep, uLight, smoothstep(0.2, 1.0, vUv.y) * 0.55);
  float streak = 1.0 - smoothstep(0.0, 0.07, abs(vUv.x * 0.9 + vUv.y * 0.55 - 0.62));
  float streak2 = 1.0 - smoothstep(0.0, 0.03, abs(vUv.x * 0.9 + vUv.y * 0.55 - 0.82));
  float fres = pow(clamp(1.0 - dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0), 2.0);
  col += vec3(0.75, 0.85, 1.0) * (streak * 0.55 + streak2 * 0.35) + uLight * fres * 0.4;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// Engine nozzles: a rounded-rectangle opening drawn on a small quad — a steel
// frame, a red rim, and a magenta glow brightening to white-hot at the
// centre. uIntensity follows the throttle; above 1 it blooms.
export const nozzleVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const nozzleFragment = /* glsl */ `
uniform float uIntensity;
uniform vec3 uHot;
uniform vec3 uGlow;
uniform vec3 uRim;
uniform vec3 uFrame;
uniform vec2 uAspect;   // quad width, height (for a true rounded rectangle)
varying vec2 vUv;

float roundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 p = (vUv - 0.5) * uAspect;
  // ("half" is a reserved word in GLSL ES.)
  vec2 hb = uAspect * 0.5;
  float r = min(hb.x, hb.y) * 0.75;
  float d = roundedBox(p, hb, r);
  if (d > 0.0) discard;
  float inner = roundedBox(p, hb - 0.045, r * 0.8);
  vec3 col;
  if (inner > 0.0) {
    col = uFrame;                                  // the steel frame
  } else {
    float depth = clamp(-inner / (min(hb.x, hb.y) - 0.045), 0.0, 1.0);
    col = mix(uRim, uGlow, smoothstep(0.0, 0.25, depth));
    col = mix(col, uHot, smoothstep(0.35, 0.95, depth));
    col *= uIntensity;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
