import * as THREE from "three";
import { FOG_COLOR } from "@/explore/lib/constants";

// ─── Ambience ────────────────────────────────────────────────────────────────
// The colour of the fog, the background and the sky's horizon — they must
// always match, or the horizon shows a seam. Each star system tints it a
// little (src/data/regions.ts → ambience); <RegionAmbience /> eases this one
// shared colour toward the system the camera is in, and the sky dome reads
// the same object as its uniform, so one write per frame updates them all.

export const ambience = {
  color: new THREE.Color(FOG_COLOR),
};
