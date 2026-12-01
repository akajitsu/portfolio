// ─── Worlds ──────────────────────────────────────────────────────────────────
// Drawn from the baked surface textures (shaders/planetBake.ts), lit by their
// own system's star rather than the scene lights:
//   • mountains raise the silhouette (displacement) and catch the light (bump)
//   • oceans glint toward the star; land stays matte
//   • on the night side, city lights / crystal fields / lines of light glow
//   • a thin atmosphere brightens the rim, warmest on the day side
// Fog is applied a little more lightly than to everything else, so distant
// worlds loom out of the haze as silhouettes.

export const planetVertex = /* glsl */ `
uniform sampler2D uData;
uniform float uDisplace;
uniform float uSea;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vTangentW;
varying vec3 vBitangentW;
#include <fog_pars_vertex>

void main() {
  vUv = uv;
  float h = textureLod(uData, uv, 0.0).r;
  // Only land rises: seas stay smooth.
  vec3 pos = position + normal * max(h - uSea, 0.0) * uDisplace;
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  vec3 n = normalize(normal);
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
  vNormalW = normalize(mat3(modelMatrix) * n);
  vTangentW = normalize(mat3(modelMatrix) * t);
  vBitangentW = normalize(cross(vNormalW, vTangentW));
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const planetFragment = /* glsl */ `
uniform sampler2D uColor;
uniform sampler2D uData;
uniform vec2 uTexel;
uniform vec3 uSunPos;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFillDir;      // the universe's warm key light (world space): a soft second light
uniform vec3 uFillColor;
uniform vec3 uGlowColor;
uniform float uGlowDay;     // how much the glow shows in daylight (0 = night only)
uniform float uBump;
uniform vec3 uAtmo;
uniform float uSpecular;
uniform float uFocus;       // 0…1: the world is being orbited — a little brighter
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vTangentW;
varying vec3 vBitangentW;
#include <fog_pars_fragment>

void main() {
  vec4 data = texture2D(uData, vUv);
  vec3 albedo = texture2D(uColor, vUv).rgb;

  // Bump from the height field (east and north slopes).
  float hE = texture2D(uData, vUv + vec2(uTexel.x, 0.0)).r - texture2D(uData, vUv - vec2(uTexel.x, 0.0)).r;
  float hN = texture2D(uData, vUv + vec2(0.0, uTexel.y)).r - texture2D(uData, vUv - vec2(0.0, uTexel.y)).r;
  float land = 1.0 - data.a;
  vec3 n = normalize(vNormalW - (vTangentW * hE + vBitangentW * hN) * uBump * land);

  vec3 L = normalize(uSunPos - vWorldPos);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(n, L);
  float day = smoothstep(-0.12, 0.3, ndl);
  // The terminator warms slightly, as light grazes through the air.
  vec3 sun = uSunColor * max(ndl, 0.0) + uSunColor * vec3(1.0, 0.55, 0.35) * 0.18 * smoothstep(-0.1, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.3, ndl));
  vec3 col = albedo * (uAmbient + sun + uFillColor * max(dot(n, uFillDir), 0.0));

  // Ocean glint.
  vec3 R = reflect(-L, n);
  col += uSunColor * pow(max(dot(R, V), 0.0), 140.0) * data.a * uSpecular * day;

  // Glowing features: city lights at night; crystals and light-lines always a little.
  float glowMix = mix(1.0 - day, 1.0, uGlowDay);
  col += uGlowColor * data.g * glowMix * 1.6;

  // Atmosphere along the rim, strongest on the lit side.
  float fres = pow(clamp(1.0 - dot(normalize(vNormalW), V), 0.0, 1.0), 2.6);
  col += uAtmo * fres * (0.25 + 0.9 * smoothstep(-0.35, 0.5, dot(normalize(vNormalW), L)));
  col *= 1.0 + uFocus * 0.12;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.55);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
}
`;

// Cloud shell: the cloud channel of the baked data, drifting on its own, lit
// by the star (bright by day, faint by night).
export const cloudVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const cloudFragment = /* glsl */ `
uniform sampler2D uData;
uniform vec3 uSunPos;
uniform vec3 uSunColor;
uniform vec3 uCloudColor;
uniform float uDrift;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
#include <fog_pars_fragment>
void main() {
  float c = texture2D(uData, vec2(vUv.x + uDrift, vUv.y)).b;
  if (c < 0.02) discard;
  vec3 L = normalize(uSunPos - vWorldPos);
  float day = smoothstep(-0.2, 0.35, dot(normalize(vNormalW), L));
  // Clouds stay nearly white in any starlight (just a hint of its colour).
  vec3 col = uCloudColor * (0.05 + mix(vec3(1.0), uSunColor, 0.35) * day);
  gl_FragColor = vec4(col, c * uOpacity * (0.35 + 0.65 * day));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// Outer glow: a slightly larger shell, back faces only, fading outward —
// the haze you see beyond the planet's edge, brighter toward the star.
export const haloVertex = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const haloFragment = /* glsl */ `
uniform vec3 uAtmo;
uniform vec3 uSunPos;
uniform float uIntensity;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  float edge = max(dot(normalize(vNormalW), -V), 0.0);
  float a = pow(edge, 3.2);
  vec3 L = normalize(uSunPos - vWorldPos);
  float lit = 0.3 + 0.7 * smoothstep(-0.4, 0.6, dot(normalize(vNormalW), L));
  gl_FragColor = vec4(uAtmo * a * lit * uIntensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
