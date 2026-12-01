"use client";

import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

/**
 * Glow and finish. The composer stays on at every quality level because the
 * scene must be blended in linear (HDR) space: rendered straight to the
 * screen, each additive glow layer is converted to sRGB before blending and
 * overlapping clouds over-brighten into harsh, saturated colour. Only bloom —
 * the expensive part — is switched off on low quality.
 *
 * Bloom only catches pixels brighter than 1.0, so only the gold that's
 * deliberately pushed past white (star cores, rings, emissive trims) glows —
 * no extra "selective" render passes needed.
 *
 * The composer suspends the renderer's own tone mapping while mounted, so
 * tone mapping runs here (Neutral keeps the gold's hue instead of shifting it
 * orange). Vignette merges into the same pass, so it's nearly free.
 */
export default function PostEffects({ bloom, multisampling }: { bloom: boolean; multisampling: number }) {
  return (
    <EffectComposer multisampling={multisampling} enableNormalPass={false}>
      {bloom ? <Bloom mipmapBlur intensity={0.85} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.72} /> : <></>}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.28} darkness={0.62} />
    </EffectComposer>
  );
}
