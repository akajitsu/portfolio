/**
 * ASTRA's star glyph, after the engraved stars of antique star atlases:
 * a bright core, a soft halo, and N tapering rays that alternate long/short.
 *
 *   p        point in −1…1 space (already rotated)
 *   px       size of one screen pixel in p units (keeps rays ≥ 1px wide)
 *   rays     ray count; use an even number (0 = a plain round star)
 *   coreSize radius of the core in p units
 *   falloff  halo falloff; larger = tighter halo
 *
 * Returns vec3(core, halo, rays), each 0…1, so callers weight them freely.
 */
export const RAY_STAR_GLSL = /* glsl */ `
vec3 rayStar(vec2 p, float px, float rays, float coreSize, float falloff) {
  float r = length(p);
  float core = 1.0 - smoothstep(coreSize * 0.35, coreSize + px, r);
  float halo = exp(-r * r * falloff) * (1.0 - smoothstep(0.75, 1.0, r));
  float ray = 0.0;
  if (rays > 0.5) {
    float seg = 6.28318530718 / rays;
    float a = atan(p.y, p.x);
    float k = floor(a / seg + 0.5);
    float da = a - k * seg;
    float d = abs(r * sin(da));
    float len = mod(k, 2.0) < 0.5 ? 0.98 : 0.56;
    float t = clamp(r / len, 0.0, 1.0);
    float halfW = max(0.03 * (1.0 - t), px * 0.5);
    ray = (1.0 - smoothstep(halfW, halfW + px, d)) * pow(1.0 - t, 1.5);
  }
  return vec3(core, halo, ray);
}
`;
