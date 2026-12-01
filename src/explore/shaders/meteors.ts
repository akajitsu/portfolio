// Shooting stars. Each meteor is a short run of glowing points: the head
// bright, the tail fading. All motion is computed here from a handful of
// per-meteor uniforms (where, which way, when), so launching one costs a few
// uniform writes and drawing all of them is one draw call.

export const meteorsVertex = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uStart[METEORS];
uniform vec3 uDir[METEORS];
// x: start time, y: duration, z: travel distance, w: trail length
uniform vec4 uParams[METEORS];

attribute float aMeteor;
attribute float aT; // 0 at the head … 1 at the tail end

varying float vAlpha;
varying float vT;

void main() {
  int i = int(aMeteor + 0.5);
  vec4 p = uParams[i];
  float k = (uTime - p.x) / p.y;
  if (k < 0.0 || k > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }
  // Fast start, gentle finish; the tail grows in, then shortens as it burns out.
  float travel = p.z * (1.0 - pow(1.0 - k, 1.7));
  float trail = p.w * smoothstep(0.0, 0.22, k) * (1.0 - 0.55 * smoothstep(0.6, 1.0, k));
  vec3 head = uStart[i] + uDir[i] * travel;
  vec3 pos = head - uDir[i] * trail * aT;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_PointSize = mix(5.0, 1.3, aT) * uPixelRatio;
  vAlpha = pow(1.0 - aT, 1.7) * smoothstep(0.0, 0.07, k) * (1.0 - smoothstep(0.78, 1.0, k));
  vT = aT;
  gl_Position = projectionMatrix * mv;
}
`;

export const meteorsFragment = /* glsl */ `
uniform vec3 uHead;
uniform vec3 uTail;

varying float vAlpha;
varying float vT;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 3.0) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(uHead, uTail, vT) * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
