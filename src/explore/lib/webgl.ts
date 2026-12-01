// ─── WebGL check ─────────────────────────────────────────────────────────────
// Asked once per visit, before the 3D world loads: can this browser draw it
// at all, and is it drawing in software (no graphics acceleration — usually a
// disabled GPU, a virtual machine or a very old device)? Software rendering
// starts on the low preset.

export type WebGLSupport = { supported: boolean; software: boolean };

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i;

let cached: WebGLSupport | undefined;

/** Free a probe context right away (browsers cap how many can exist). */
function release(gl: WebGLRenderingContext | WebGL2RenderingContext | null) {
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
}

export function probeWebGL(): WebGLSupport {
  if (cached) return cached;
  if (typeof document === "undefined") return { supported: true, software: false };
  try {
    const canvas = document.createElement("canvas");
    // With this flag the browser refuses a context it would have to emulate in software.
    const fast = (canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true })) as WebGLRenderingContext | null;
    if (fast) {
      const info = fast.getExtension("WEBGL_debug_renderer_info");
      const renderer = info ? String(fast.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
      release(fast);
      cached = { supported: true, software: SOFTWARE.test(renderer) };
      return cached;
    }
    const slow = (document.createElement("canvas").getContext("webgl2") ??
      document.createElement("canvas").getContext("webgl")) as WebGLRenderingContext | null;
    release(slow);
    cached = { supported: !!slow, software: !!slow };
  } catch {
    cached = { supported: false, software: false };
  }
  return cached;
}
