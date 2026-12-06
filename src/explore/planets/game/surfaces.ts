import * as THREE from "three";

// ─── Surfaces for the Game Planet's places ───────────────────────────────────
// Painted once onto canvases: marble tiles, wooden planks, court paint with
// its grain and wear. Each returns a colour texture (sRGB) to use as a map.

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function texture(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** Fine speckle over everything drawn so far (grain, grit). */
function grain(x: CanvasRenderingContext2D, w: number, h: number, amount: number, rand: () => number) {
  const img = x.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  x.putImageData(img, 0, 0);
}

/** Polished marble tiles, cream and warm grey on the diagonal, with faint veins and thin joints. */
export function marbleTiles(tiles = 10) {
  const S = 1024;
  const [c, x] = canvas(S, S);
  const rand = seeded(5);
  const cell = S / tiles;
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < tiles; j++) {
      const dark = (i + j) % 2 === 1;
      const base = dark ? [178, 160, 138] : [238, 226, 204];
      const v = (rand() - 0.5) * 14;
      x.fillStyle = `rgb(${base[0] + v}, ${base[1] + v}, ${base[2] + v})`;
      x.fillRect(i * cell, j * cell, cell, cell);
      // Veins: a few soft wandering lines.
      x.save();
      x.beginPath();
      x.rect(i * cell, j * cell, cell, cell);
      x.clip();
      for (let k = 0; k < 3; k++) {
        x.strokeStyle = dark ? "rgba(90, 70, 56, 0.18)" : "rgba(150, 128, 110, 0.16)";
        x.lineWidth = 1 + rand() * 1.5;
        x.beginPath();
        let px = i * cell + rand() * cell;
        let py = j * cell;
        x.moveTo(px, py);
        for (let s = 0; s < 6; s++) {
          px += (rand() - 0.5) * cell * 0.5;
          py += cell / 5;
          x.lineTo(px, py);
        }
        x.stroke();
      }
      x.restore();
    }
  }
  x.strokeStyle = "rgba(96, 76, 60, 0.55)";
  x.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    x.beginPath();
    x.moveTo(i * cell, 0);
    x.lineTo(i * cell, S);
    x.moveTo(0, i * cell);
    x.lineTo(S, i * cell);
    x.stroke();
  }
  grain(x, S, S, 10, rand);
  return texture(c);
}

/** Wooden planks running along u: each its own shade, with grain, knots and the gaps between. */
export function woodPlanks(planks = 8, color = [185, 138, 90]) {
  const W = 1024;
  const H = 256;
  const [c, x] = canvas(W, H);
  const rand = seeded(11);
  const ph = H / planks;
  for (let p = 0; p < planks; p++) {
    const v = (rand() - 0.5) * 34;
    x.fillStyle = `rgb(${color[0] + v}, ${color[1] + v * 0.8}, ${color[2] + v * 0.6})`;
    x.fillRect(0, p * ph, W, ph);
    // Grain: long wavy darker lines.
    for (let g = 0; g < 9; g++) {
      x.strokeStyle = `rgba(70, 40, 20, ${0.08 + rand() * 0.1})`;
      x.lineWidth = 0.6 + rand() * 1.2;
      x.beginPath();
      const y0 = p * ph + rand() * ph;
      x.moveTo(0, y0);
      for (let s = 1; s <= 16; s++) x.lineTo((W * s) / 16, y0 + Math.sin(s * 0.9 + rand() * 2) * ph * 0.08);
      x.stroke();
    }
    // A knot or two.
    for (let k = 0; k < (rand() < 0.5 ? 1 : 2); k++) {
      const kx = rand() * W;
      const ky = p * ph + ph * (0.3 + rand() * 0.4);
      const r = 3 + rand() * 4;
      const g = x.createRadialGradient(kx, ky, 0, kx, ky, r * 2.2);
      g.addColorStop(0, "rgba(60, 32, 14, 0.7)");
      g.addColorStop(1, "rgba(60, 32, 14, 0)");
      x.fillStyle = g;
      x.beginPath();
      x.ellipse(kx, ky, r * 3, r * 1.6, 0, 0, Math.PI * 2);
      x.fill();
    }
    // Plank ends, staggered.
    const ends = 2 + Math.floor(rand() * 2);
    for (let e = 0; e < ends; e++) {
      const ex = ((e + rand() * 0.6 + (p % 2) * 0.5) / ends) * W;
      x.fillStyle = "rgba(50, 28, 14, 0.55)";
      x.fillRect(ex, p * ph, 2, ph);
    }
    x.fillStyle = "rgba(40, 22, 10, 0.6)";
    x.fillRect(0, p * ph, W, 2);
  }
  grain(x, W, H, 12, rand);
  return texture(c);
}

/** Painted court: the colour, slightly mottled and worn lighter where play happens most, with grit. */
export function courtPaint(color: string, seed = 3) {
  const S = 512;
  const [c, x] = canvas(S, S);
  const rand = seeded(seed);
  x.fillStyle = color;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    const px = rand() * S;
    const py = rand() * S;
    const r = 30 + rand() * 90;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const light = rand() < 0.5;
    g.addColorStop(0, light ? "rgba(255, 240, 220, 0.07)" : "rgba(40, 20, 10, 0.07)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
  }
  // Worn in the middle, where feet go.
  const wear = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.45);
  wear.addColorStop(0, "rgba(255, 236, 210, 0.1)");
  wear.addColorStop(1, "rgba(255, 236, 210, 0)");
  x.fillStyle = wear;
  x.fillRect(0, 0, S, S);
  grain(x, S, S, 16, rand);
  return texture(c);
}

/** Veined marble with no joints (plinths, pedestals): soft cream-white, clouded, with grey-violet veins wandering across. */
export function marbleSlab(base: [number, number, number] = [238, 234, 228], vein = [118, 108, 140]) {
  const S = 512;
  const [c, x] = canvas(S, S);
  const rand = seeded(23);
  x.fillStyle = `rgb(${base.join(", ")})`;
  x.fillRect(0, 0, S, S);
  // Clouding: soft lighter and greyer patches.
  for (let i = 0; i < 60; i++) {
    const px = rand() * S;
    const py = rand() * S;
    const r = 30 + rand() * 120;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rand() < 0.5 ? "rgba(255, 252, 246, 0.16)" : `rgba(${vein.join(", ")}, 0.07)`);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
  }
  // Veins: long wandering lines, each with a fainter companion beside it.
  for (let k = 0; k < 9; k++) {
    let px = rand() * S;
    let py = rand() * S;
    let a = rand() * Math.PI * 2;
    const width = 0.6 + rand() * 2.2;
    const alpha = 0.12 + rand() * 0.22;
    const pts: [number, number][] = [[px, py]];
    for (let s = 0; s < 40; s++) {
      a += (rand() - 0.5) * 0.7;
      px += Math.cos(a) * 14;
      py += Math.sin(a) * 14;
      pts.push([px, py]);
    }
    for (const [off, w, al] of [
      [0, width, alpha],
      [3 + rand() * 4, width * 0.4, alpha * 0.5],
    ]) {
      x.strokeStyle = `rgba(${vein.join(", ")}, ${al})`;
      x.lineWidth = w;
      x.beginPath();
      pts.forEach(([vx, vy], i) => (i ? x.lineTo(vx + off, vy + off * 0.5) : x.moveTo(vx + off, vy + off * 0.5)));
      x.stroke();
    }
  }
  grain(x, S, S, 8, rand);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
