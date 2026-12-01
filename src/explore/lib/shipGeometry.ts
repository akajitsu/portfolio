import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// ─── The ship, built in code ─────────────────────────────────────────────────
// A faceted wedge hull with a raised spine, a two-pane visor, twin engine
// pods on V-angled wings (two nozzles each), and a rear module — after the
// illustrated design the ship is based on. Nose toward −z, up +y.
//
// Every part that shares the cel-shaded material is baked into ONE geometry
// with vertex colours (one draw call), alongside matching geometries for the
// ink outline, the panel lines, the glass and the nozzles.

export const HULL_COLORS = {
  top: "#f2fbfa",
  slope: "#d9f1ef",
  side: "#bde3e5",
  belly: "#7e9fab",
  rear: "#2c3742",
  teal: "#4a7480",
  intake: "#35535e",
  accent: "#ff4d6d",
  wingTop: "#e6f6f4",
};

type V3 = [number, number, number];
type Station = { z: number; w: number; b: number; s: number; r: number; c: number };

// Cross-sections of the hull from the nose back: half-width, bottom,
// shoulder (top of the side wall) and ridge heights, and where the upper
// slope creases (a fraction of the half-width: wide at the front, where the
// visor panes sit, narrower behind).
const STATIONS: Station[] = [
  { z: -1.55, w: 0.05, b: -0.03, s: 0.0, r: 0.03, c: 0.6 },
  { z: -1.05, w: 0.3, b: -0.12, s: 0.05, r: 0.2, c: 0.78 },
  { z: -0.45, w: 0.48, b: -0.16, s: 0.11, r: 0.34, c: 0.66 },
  { z: 0.3, w: 0.6, b: -0.17, s: 0.15, r: 0.41, c: 0.42 },
  { z: 1.02, w: 0.62, b: -0.15, s: 0.14, r: 0.35, c: 0.42 },
];

/** Bottom-left, bottom-right, right shoulder, right slope crease, ridge, left slope crease, left shoulder. */
const profile = (st: Station): [number, number][] => {
  const mid = st.s + (st.r - st.s) * 0.62;
  return [
    [-st.w, st.b],
    [st.w, st.b],
    [st.w, st.s],
    [st.w * st.c, mid],
    [0, st.r],
    [-st.w * st.c, mid],
    [-st.w, st.s],
  ];
};

/** The hull's cross-section at any z (linear between stations). */
function stationAt(z: number): Station {
  for (let i = 0; i < STATIONS.length - 1; i++) {
    const a = STATIONS[i];
    const b = STATIONS[i + 1];
    if (z <= b.z) {
      const t = Math.max(0, (z - a.z) / (b.z - a.z));
      const l = (k: keyof Station) => a[k] + (b[k] - a[k]) * t;
      return { z, w: l("w"), b: l("b"), s: l("s"), r: l("r"), c: l("c") };
    }
  }
  return { ...STATIONS[STATIONS.length - 1], z };
}

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vn = new THREE.Vector3();
const vm = new THREE.Vector3();

/** Flips any triangle facing inward, judged from a centre point that may depend on the triangle. */
function orientOutward(g: THREE.BufferGeometry, centre: (centroid: THREE.Vector3) => THREE.Vector3) {
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 3) {
    va.fromBufferAttribute(p, i);
    vb.fromBufferAttribute(p, i + 1);
    vc.fromBufferAttribute(p, i + 2);
    vn.subVectors(vb, va).cross(vm.subVectors(vc, va));
    const centroid = va.clone().add(vb).add(vc).divideScalar(3);
    if (vn.dot(centroid.clone().sub(centre(centroid))) < 0) {
      p.setXYZ(i + 1, vc.x, vc.y, vc.z);
      p.setXYZ(i + 2, vb.x, vb.y, vb.z);
    }
  }
}

/** Flat-shaded copy with one colour per triangle, chosen from its normal and centroid. */
function paint(geometry: THREE.BufferGeometry, pick: (n: THREE.Vector3, c: THREE.Vector3) => string) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  g.deleteAttribute("uv");
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const n = g.getAttribute("normal") as THREE.BufferAttribute;
  const colors = new Float32Array(p.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    vn.fromBufferAttribute(n, i);
    va.fromBufferAttribute(p, i);
    vb.fromBufferAttribute(p, i + 1);
    vc.fromBufferAttribute(p, i + 2);
    vm.copy(va).add(vb).add(vc).divideScalar(3);
    col.set(pick(vn, vm));
    for (let k = 0; k < 3; k++) colors.set([col.r, col.g, col.b], (i + k) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Smooth-normal copy (for the outline: pushed out along these, the hull doesn't split at its edges). */
function smooth(geometry: THREE.BufferGeometry) {
  const g = geometry.clone();
  for (const name of Object.keys(g.attributes)) if (name !== "position") g.deleteAttribute(name);
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

function triangles(list: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(list, 3));
  return g;
}

/** The wedge hull, lofted through the stations, capped at both ends. */
function hullGeometry() {
  const pos: number[] = [];
  const tri = (a: V3, b: V3, c: V3) => pos.push(...a, ...b, ...c);
  const rings = STATIONS.map((st) => profile(st).map(([x, y]) => [x, y, st.z] as V3));
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i];
    const B = rings[i + 1];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length;
      tri(A[k], A[k2], B[k2]);
      tri(A[k], B[k2], B[k]);
    }
  }
  for (const ring of [rings[0], rings[rings.length - 1]]) for (let k = 1; k < ring.length - 1; k++) tri(ring[0], ring[k], ring[k + 1]);
  const g = triangles(pos);
  orientOutward(g, (c) => new THREE.Vector3(0, 0.08, THREE.MathUtils.clamp(c.z, -1.4, 0.9)));
  return { geometry: g, rings };
}

/** One engine pod's transform: on the rear corners, rolled into the wings' V. */
function podMatrix(side: 1 | -1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(side * 0.8, 0.12, 0.6),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * 0.2)),
    new THREE.Vector3(1, 1, 1),
  );
}

const POD = { w: 0.5, h: 0.42, d: 1.25 };

/** A swept, geometric wing in the pod's frame (root along the pod's outer side). */
function wingGeometry(side: 1 | -1) {
  const s = new THREE.Shape();
  const pts: [number, number][] = [
    [0.22, -0.35],
    [1.0, 0.25],
    [1.06, 0.62],
    [0.22, 0.62],
  ];
  pts.forEach(([x, z], i) => (i === 0 ? s.moveTo(x * side, z) : s.lineTo(x * side, z)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelSegments: 1 })
    .rotateX(Math.PI / 2) // shape y → +z; thickness downward
    .translate(0, -0.04, 0);
}

export type ShipGeometry = {
  body: THREE.BufferGeometry;
  outline: THREE.BufferGeometry;
  lines: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  nozzles: THREE.BufferGeometry;
  navs: THREE.BufferGeometry;
  /** Where each pod's exhaust leaves (model space), left then right. */
  exhaust: THREE.Vector3[];
  /** Local z of the nozzles (for the engine light on the hull). */
  engineZ: number;
  /** Size of one nozzle quad. */
  nozzleSize: [number, number];
};

export function buildShipGeometry(): ShipGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const outlines: THREE.BufferGeometry[] = [];
  const lines: number[] = [];
  const seg = (a: V3, b: V3) => lines.push(...a, ...b);
  const add = (painted: THREE.BufferGeometry, raw: THREE.BufferGeometry, m?: THREE.Matrix4) => {
    if (m) {
      painted.applyMatrix4(m);
      raw = raw.clone().applyMatrix4(m);
    }
    parts.push(painted);
    outlines.push(smooth(raw));
  };
  const edges = (g: THREE.BufferGeometry, m?: THREE.Matrix4, angle = 28) => {
    const e = new THREE.EdgesGeometry(g, angle);
    if (m) e.applyMatrix4(m);
    const p = e.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) lines.push(p.getX(i), p.getY(i), p.getZ(i));
    e.dispose();
  };

  // ── Hull ──
  const { geometry: hull, rings } = hullGeometry();
  const hullPainted = paint(hull.clone(), (n, c) => {
    if (n.z > 0.75) return HULL_COLORS.rear;
    if (n.y < -0.45) return HULL_COLORS.belly;
    if (n.y > 0.4) return Math.abs(c.x) < 0.17 ? HULL_COLORS.top : HULL_COLORS.slope;
    return HULL_COLORS.side;
  });
  add(hullPainted, hull);
  edges(hull);
  // Ribbed side walls, as in the drawing.
  for (let z = -0.92; z <= 0.96; z += 0.125) {
    const st = stationAt(z);
    for (const side of [1, -1]) seg([side * (st.w + 0.004), st.b + 0.03, z], [side * (st.w + 0.004), st.s - 0.025, z]);
  }
  // Panel seams across the top.
  for (const z of [-0.62, 0.02, 0.64]) {
    const pr = profile(stationAt(z)).slice(2);
    for (let k = 0; k < pr.length - 1; k++) seg([pr[k][0], pr[k][1] + 0.005, z], [pr[k + 1][0], pr[k + 1][1] + 0.005, z]);
  }
  // A spine seam down the ridge.
  seg([0, stationAt(-0.4).r + 0.005, -0.4], [0, stationAt(0.95).r + 0.005, 0.95]);

  // ── Visor: two panes on the front slopes either side of the spine ──
  const glass: number[] = [];
  const glassUv: number[] = [];
  const bil = (a: V3, b: V3, c: V3, d: V3, u: number, v: number): V3 => {
    // a–b front edge (u across), d–c back edge; v along the hull.
    const f = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    const k = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u, d[2] + (c[2] - d[2]) * u];
    return [f[0] + (k[0] - f[0]) * v, f[1] + (k[1] - f[1]) * v, f[2] + (k[2] - f[2]) * v];
  };
  for (const [edge, ridge] of [
    [3, 4],
    [5, 4],
  ]) {
    // Facet between stations 1 and 2, from the spine (u = 0) to the crease (u = 1).
    const a = rings[1][ridge];
    const b = rings[1][edge];
    const c = rings[2][edge];
    const d = rings[2][ridge];
    const q = (u: number, v: number) => {
      const p = bil(a, b, c, d, u, v);
      return [p[0], p[1] + 0.008, p[2]] as V3;
    };
    const [u0, u1, v0, v1] = [0.1, 0.92, 0.1, 0.9];
    const corners = [q(u0, v0), q(u1, v0), q(u1, v1), q(u0, v1)];
    const uvs = [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ];
    for (const [i, j, k] of [
      [0, 1, 2],
      [0, 2, 3],
    ]) {
      glass.push(...corners[i], ...corners[j], ...corners[k]);
      glassUv.push(...uvs[i], ...uvs[j], ...uvs[k]);
    }
    // Window frames as ink lines.
    for (let i = 0; i < 4; i++) seg(corners[i], corners[(i + 1) % 4]);
  }
  const glassGeo = triangles(glass);
  glassGeo.setAttribute("uv", new THREE.Float32BufferAttribute(glassUv, 2));
  orientOutward(glassGeo, (c) => new THREE.Vector3(0, -0.2, c.z));
  glassGeo.computeVertexNormals();

  // ── Engine pods, wings, accents ──
  const nozzlePositions: number[] = [];
  const nozzleUv: number[] = [];
  const navPositions: THREE.BufferGeometry[] = [];
  const exhaust: THREE.Vector3[] = [];
  const nozzleSize: [number, number] = [0.38, 0.16];
  for (const side of [-1, 1] as const) {
    const m = podMatrix(side);
    const pod = new RoundedBoxGeometry(POD.w, POD.h, POD.d, 2, 0.1);
    const podPainted = paint(pod.clone(), (n) => {
      if (n.z > 0.7) return HULL_COLORS.rear;
      if (n.z < -0.7) return HULL_COLORS.intake;
      if (n.y > 0.5) return HULL_COLORS.top;
      if (n.y < -0.5) return HULL_COLORS.belly;
      return HULL_COLORS.side;
    });
    add(podPainted, pod, m);
    edges(pod, m, 35);
    // Panel seams around the pod.
    for (const z of [-0.2, 0.3]) {
      const hw = POD.w / 2 + 0.004;
      const hh = POD.h / 2 + 0.004;
      const ring: V3[] = [
        [-hw, -hh + 0.08, z],
        [-hw, hh - 0.08, z],
        [-hw + 0.08, hh, z],
        [hw - 0.08, hh, z],
        [hw, hh - 0.08, z],
        [hw, -hh + 0.08, z],
      ];
      for (let i = 0; i < ring.length - 1; i++) {
        const a = new THREE.Vector3(...ring[i]).applyMatrix4(m);
        const b = new THREE.Vector3(...ring[i + 1]).applyMatrix4(m);
        seg(a.toArray() as V3, b.toArray() as V3);
      }
    }

    const wing = wingGeometry(side);
    const wingPainted = paint(wing.clone(), (n) => (n.y > 0.5 ? HULL_COLORS.wingTop : n.y < -0.5 ? HULL_COLORS.belly : HULL_COLORS.teal));
    add(wingPainted, wing, m);
    edges(wing, m, 30);
    // Panel lines parallel to the leading edge.
    for (const o of [0.16, 0.32]) {
      const a = new THREE.Vector3(side * (0.22 + 0.78 * 0.12), -0.024, -0.35 + 0.6 * 0.12 + o).applyMatrix4(m);
      const b = new THREE.Vector3(side * (0.22 + 0.78 * 0.88), -0.024, -0.35 + 0.6 * 0.88 + o).applyMatrix4(m);
      seg(a.toArray() as V3, b.toArray() as V3);
    }

    // A red accent strip along the pod's inner top edge.
    const accent = new THREE.BoxGeometry(0.05, 0.03, 0.3).translate(-side * 0.15, POD.h / 2 + 0.005, -0.3);
    add(
      paint(accent.clone(), () => HULL_COLORS.accent),
      accent,
      m,
    );

    // Two nozzles, one above the other, on the pod's rear face.
    for (const y of [0.095, -0.095]) {
      const plane = new THREE.PlaneGeometry(nozzleSize[0], nozzleSize[1]).translate(0, y, POD.d / 2 + 0.006).applyMatrix4(m);
      const p = plane.getAttribute("position") as THREE.BufferAttribute;
      const uv = plane.getAttribute("uv") as THREE.BufferAttribute;
      const idx = plane.index!;
      for (let i = 0; i < idx.count; i++) {
        const v = idx.getX(i);
        nozzlePositions.push(p.getX(v), p.getY(v), p.getZ(v));
        nozzleUv.push(uv.getX(v), uv.getY(v));
      }
      plane.dispose();
    }
    exhaust.push(new THREE.Vector3(0, 0, POD.d / 2 + 0.12).applyMatrix4(m));

    // Wingtip light.
    navPositions.push(new THREE.SphereGeometry(0.035, 8, 6).translate(side * 1.02, -0.06, 0.5).applyMatrix4(m));
  }

  // ── Rear module between the pods, with a dorsal vent ──
  const rearBox = new RoundedBoxGeometry(0.42, 0.24, 0.32, 1, 0.04).translate(0, 0.02, 1.1);
  add(
    paint(rearBox.clone(), (n) => (n.z > 0.7 ? HULL_COLORS.rear : n.y > 0.5 ? HULL_COLORS.slope : HULL_COLORS.teal)),
    rearBox,
  );
  edges(rearBox, undefined, 35);
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2;
    const a1 = ((i + 1) / 24) * Math.PI * 2;
    seg([Math.cos(a0) * 0.07, 0.02 + Math.sin(a0) * 0.07, 1.265], [Math.cos(a1) * 0.07, 0.02 + Math.sin(a1) * 0.07, 1.265]);
  }
  const ventY = stationAt(0.75).r;
  const vent = new THREE.BoxGeometry(0.26, 0.05, 0.34).translate(0, ventY, 0.74);
  add(
    paint(vent.clone(), (n) => (n.y > 0.5 ? HULL_COLORS.intake : HULL_COLORS.rear)),
    vent,
  );
  for (const z of [0.64, 0.71, 0.78, 0.85]) seg([-0.1, ventY + 0.03, z], [0.1, ventY + 0.03, z]);

  const body = mergeGeometries(parts, false)!;
  const outline = mergeGeometries(outlines, false)!;
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
  const nozzles = new THREE.BufferGeometry();
  nozzles.setAttribute("position", new THREE.Float32BufferAttribute(nozzlePositions, 3));
  nozzles.setAttribute("uv", new THREE.Float32BufferAttribute(nozzleUv, 2));
  const navs = mergeGeometries(navPositions, false)!;

  for (const g of [...parts, ...outlines, ...navPositions]) if (g !== body && g !== outline && g !== navs) g.dispose();
  hull.dispose();

  return { body, outline, lines: lineGeo, glass: glassGeo, nozzles, navs, exhaust, engineZ: 0.6 + POD.d / 2, nozzleSize };
}
