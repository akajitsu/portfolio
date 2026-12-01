// The sky sphere: a deep blue-black zenith over a midnight-navy horizon, with
// a soft dusty-blue band along the ecliptic and a faint warm thread at its
// centre. No noise texture — it's all smooth functions, so it's cheap at any
// resolution. A touch of dithering hides gradient banding.

export const skyVertex = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uNadir;
uniform vec3 uBand;
uniform vec3 uBandCore;
uniform vec3 uBandNormal;

varying vec3 vDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  vec3 col = mix(uHorizon, uZenith, smoothstep(0.02, 0.75, h));
  col = mix(col, uNadir, smoothstep(0.0, -0.45, h));

  // The ecliptic band, broken up by slow interference so it isn't uniform.
  float b = dot(d, uBandNormal);
  float wob = 0.55 + 0.45 * sin(d.x * 6.0 + d.z * 4.0) * sin(d.y * 8.0 - d.x * 3.0 + 1.3);
  float above = smoothstep(-0.25, 0.1, h);
  col += uBand * exp(-b * b * 14.0) * wob * above;
  col += uBandCore * exp(-b * b * 90.0) * (0.6 + 0.4 * wob) * above;

  col += (hash(gl_FragCoord.xy) - 0.5) * 0.004;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
