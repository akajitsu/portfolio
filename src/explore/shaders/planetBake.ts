// ─── Planet surface baking ───────────────────────────────────────────────────
// Each world's surface is painted once, on the GPU, into equirectangular
// textures: a full-screen quad where every pixel is a point on the sphere
// (longitude × latitude) and the colour comes from 3D noise sampled there —
// so there are no seams and no pinching at the poles, and it takes
// milliseconds instead of seconds of JavaScript.
//
// Two passes per world:
//   uPass 0 → albedo (rgb)
//   uPass 1 → data: r = height, g = glow (city lights, crystal, light-lines),
//             b = cloud cover, a = ocean (1 = water: shiny)

export const bakeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// 3D simplex noise: Ian McEwan / Stefan Gustavson (Ashima Arts), MIT licence.
const SIMPLEX = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

export const bakeFragment = /* glsl */ `
uniform int uPass;
uniform int uSurface;      // 0 terran · 1 creative · 2 crystal · 3 constellation · 4 gas · 5 moon
uniform vec3 uSeed;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
uniform vec3 uPal4;
uniform float uSea;
uniform float uRelief;
uniform float uCraters;
uniform float uClouds;
uniform float uHasGlow;
varying vec2 vUv;

${SIMPLEX}

float fbm(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 7; i++) {
    if (i >= octaves) break;
    s += a * snoise(p);
    n += a;
    p = p * 2.03 + vec3(1.7, 9.2, 4.1);
    a *= 0.5;
  }
  return s / n; // about -1…1
}

float ridged(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    float r = 1.0 - abs(snoise(p));
    s += a * r * r;
    n += a;
    p = p * 2.1 + vec3(3.1, 1.3, 7.7);
    a *= 0.5;
  }
  return s / n; // 0…1, sharp crests
}

vec3 hash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}

// Cellular noise: distance to the nearest and second-nearest feature point,
// and the nearest point's random id. Used for craters and crystal facets.
// Searches only the 2×2×2 cells around the point (feature points kept to
// the middle half of their cell, so the nearest is always among them):
// 8 lookups instead of 27 — far quicker to compile and to run.
vec3 cells(vec3 p) {
  vec3 i = floor(p - 0.5);
  vec3 f = p - i;
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int z = 0; z <= 1; z++)
  for (int y = 0; y <= 1; y++)
  for (int x = 0; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 h = hash3(i + g);
    vec3 r = g + 0.25 + h * 0.5 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h.x; }
    else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}

vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  if (t < 1.0) return mix(uPal0, uPal1, t);
  if (t < 2.0) return mix(uPal1, uPal2, t - 1.0);
  if (t < 3.0) return mix(uPal2, uPal3, t - 2.0);
  return mix(uPal3, uPal4, t - 3.0);
}

// Bowl-shaped craters with raised rims, from cellular noise.
float craterField(vec3 p, float scale, out float rim) {
  vec3 c = cells(p * scale);
  float r = 0.32 + c.z * 0.3;
  float d = c.x / r;
  float bowl = (1.0 - smoothstep(0.0, 1.0, d)) * step(0.45, c.z);
  rim = smoothstep(0.75, 1.0, d) * (1.0 - smoothstep(1.0, 1.25, d)) * step(0.45, c.z);
  return bowl;
}

void main() {
  // The same mapping as three.js SphereGeometry: u around (phi), v up (theta from the top).
  float phi = vUv.x * 6.28318530718;
  float theta = (1.0 - vUv.y) * 3.14159265359;
  vec3 n = vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
  vec3 p = n + uSeed;
  float polar = abs(n.y);

  vec3 albedo;
  float height = 0.0;
  float glow = 0.0;
  float cloud = 0.0;
  float ocean = 0.0;

  // Clouds: drifting bands with billows, thinner toward the poles.
  float cBase = fbm(vec3(p.x * 2.2, p.y * 5.5, p.z * 2.2) + fbm(p * 3.0, 3) * 0.6, 5);
  float cDetail = fbm(p * 9.0, 3);
  cloud = smoothstep(0.7 - uClouds * 0.32, 0.92 - uClouds * 0.2, cBase * 0.5 + 0.5 + cDetail * 0.1) * (0.75 + 0.25 * (1.0 - polar));

  if (uSurface == 4) {
    // Gas giant: latitude bands, stirred by turbulence, with one great storm.
    float turb = fbm(vec3(p.x * 3.0, p.y * 9.0, p.z * 3.0), 5);
    float band = sin((n.y * 9.0 + turb * 0.9) * 3.14159) * 0.5 + 0.5;
    float fine = sin((n.y * 31.0 + turb * 2.4) * 3.14159) * 0.5 + 0.5;
    float t = band * 0.7 + fine * 0.2 + turb * 0.15;
    vec3 spot = normalize(vec3(0.6, -0.32, 0.74));
    float storm = 1.0 - smoothstep(0.0, 0.22, distance(n, spot));
    t = mix(t, 0.95, storm * 0.8);
    albedo = ramp(t);
    height = 0.5;
    cloud = 0.0;
  } else if (uSurface == 3 || uSurface == 5) {
    // Rocky: rolling highlands, craters, and (constellation) lines of light.
    float h = fbm(p * 1.8, 6) * 0.5 + 0.5;
    float rim1;
    float rim2;
    float bowl1 = craterField(p, 3.0, rim1) * uCraters;
    float bowl2 = craterField(p + 3.7, 7.0, rim2) * uCraters;
    height = clamp(h * 0.7 + 0.15 - bowl1 * 0.25 - bowl2 * 0.12 + (rim1 * 0.12 + rim2 * 0.06) * uCraters, 0.0, 1.0);
    albedo = ramp(height * 0.9 + fbm(p * 12.0, 3) * 0.06);
    albedo *= 1.0 - bowl1 * 0.25;
    if (uHasGlow > 0.5) {
      // A web of fine golden lines with brighter "stars" where they meet.
      vec3 c = cells(p * 3.4);
      float edge = 1.0 - smoothstep(0.0, 0.045, c.y - c.x);
      float node = 1.0 - smoothstep(0.0, 0.09, c.x);
      glow = edge * 0.55 * step(0.35, fract(c.z * 7.0)) + node * step(0.6, c.z);
      // Polar caps of pale frost.
      albedo = mix(albedo, uPal4, smoothstep(0.78, 0.9, polar + h * 0.08) * 0.8);
    }
    cloud = 0.0;
  } else {
    // Continents: domain-warped noise, ridged mountains, latitude ice.
    vec3 warp = vec3(fbm(p * 1.3, 4), fbm(p * 1.3 + 5.2, 4), fbm(p * 1.3 + 9.1, 4));
    float continent = fbm(p * 1.25 + warp * 0.55, 6) * 0.5 + 0.5;
    float mountains = ridged(p * 3.2 + warp, 5);
    float land = smoothstep(uSea, uSea + 0.08, continent);
    height = clamp(continent + land * mountains * uRelief * 0.35, 0.0, 1.0);
    ocean = 1.0 - land;
    float t = uSea > 0.0 ? (height - uSea) / max(1.0 - uSea, 0.01) : height;
    // Water: deep to shallow toward the coasts.
    vec3 water = mix(uPal0, uPal1, smoothstep(uSea - 0.18, uSea, continent));
    // Land: lowland → highland → peaks.
    vec3 ground = mix(uPal2, uPal3, smoothstep(0.2, 0.62, t + fbm(p * 7.0, 3) * 0.1));
    ground = mix(ground, uPal4, smoothstep(0.66, 0.85, t + mountains * 0.12));
    albedo = mix(water, ground, land);

    if (uSurface == 2) {
      // Crystal: faceted plains with glowing crystal fields along the facet seams.
      vec3 c = cells(p * 5.0);
      float facet = c.z * 0.18;
      albedo = mix(albedo, albedo * (0.85 + facet * 2.0), land);
      float seam = 1.0 - smoothstep(0.0, 0.06, c.y - c.x);
      float field = smoothstep(0.1, 0.6, fbm(p * 2.2 + 11.0, 4));
      glow = seam * field * land + (1.0 - smoothstep(0.0, 0.12, c.x)) * step(0.82, c.z) * 0.8;
      height += seam * field * 0.04 * land;
    } else if (uSurface == 1) {
      // Creative: luminous golden veins wandering through the highlands.
      float vein = 1.0 - smoothstep(0.0, 0.05, abs(fbm(p * 2.6 + warp * 0.8, 5)));
      glow = vein * land * smoothstep(0.1, 0.5, t) * 0.9;
    } else {
      // Terran: city lights clustered along the coasts and plains.
      float coast = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.12, 0.35, t));
      float towns = smoothstep(0.55, 0.8, fbm(p * 22.0, 3) * 0.5 + 0.5 + coast * 0.25);
      float sprawl = smoothstep(0.3, 0.9, fbm(p * 5.0 + 2.0, 4) * 0.5 + 0.5);
      glow = towns * sprawl * land * (1.0 - smoothstep(0.6, 0.8, polar));
    }
    // Polar ice.
    float ice = smoothstep(0.8, 0.92, polar + fbm(p * 4.0, 3) * 0.06);
    albedo = mix(albedo, uPal4, ice * (uSurface == 2 ? 0.4 : 0.85));
    ocean *= 1.0 - ice;
  }

  if (uPass == 0) gl_FragColor = vec4(albedo, 1.0);
  else gl_FragColor = vec4(height, clamp(glow, 0.0, 1.0), cloud, ocean);
}
`;
