"use client";

import { useMemo } from "react";
import StarPoints from "@/explore/components/experience/primitives/StarPoints";
import { QUALITY_PRESETS } from "@/explore/lib/quality";
import { DUST_BOX, generateDust, generateFieldStars } from "@/explore/lib/starfield";
import { useWorld } from "@/explore/store/world";

/**
 * The stars you fly among: golden ray-stars hanging around each star system
 * and along the lanes between them, and a fine drifting dust. Both live in
 * world space, so they slide past as the camera moves while the sky stays
 * fixed — that difference is the parallax. The dust repeats around the
 * camera, so open space between the systems never feels still.
 */
export default function StarField() {
  const quality = useWorld((s) => s.quality);
  const preset = QUALITY_PRESETS[quality];

  const field = useMemo(() => generateFieldStars(preset.fieldStars, 7), [preset.fieldStars]);
  const dust = useMemo(() => generateDust(preset.dust, 3), [preset.dust]);

  return (
    <>
      <StarPoints data={field} attenuate fade={[170, 330]} twinkle={0.7} />
      <StarPoints data={dust} attenuate fade={[22, DUST_BOX / 2 - 4]} drift twinkle={0.5} wrap={DUST_BOX} />
    </>
  );
}
