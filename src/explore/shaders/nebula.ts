// Nebula clouds: instanced camera-facing sprites sampling one small generated
// cloud texture, each slowly turning. Additive, so overlaps read as glow.
// Sprites fade as the camera gets close, so flying through a cloud never
// fills the screen with a flat sheet.

export const nebulaVertex = /* glsl */ `
uniform float uTime;
uniform float uFadeFar;

attribute vec3 aOffset;
attribute float aScale;
attribute float aRot;
attribute float aSpin;
attribute vec3 aColor;
attribute float aAlpha;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float r = aRot + uTime * aSpin;
  float c = cos(r);
  float s = sin(r);
  vUv = mat2(c, -s, s, c) * (uv - 0.5) + 0.5;

  vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
  float worldScale = length(modelMatrix[0].xyz);
  float size = aScale * worldScale;
  mv.xy += position.xy * size;
  float dist = -mv.z;

  float alpha = aAlpha * smoothstep(size * 0.12, size * 0.55, dist);
  #ifdef FADE
    alpha *= 1.0 - smoothstep(uFadeFar * 0.6, uFadeFar, dist);
  #endif

  vColor = aColor;
  vAlpha = alpha;
  gl_Position = projectionMatrix * mv;
}
`;

export const nebulaFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
  float a = texture2D(uMap, vUv).r * vAlpha * uIntensity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
