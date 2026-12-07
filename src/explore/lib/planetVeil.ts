// The clouds you fly through, landing on a planet or leaving it, and the
// cinema frame round the cutscene (the letterbox, the planet's name, Skip).
// PlanetTransition (in space) and the surface Cutscene set it each frame;
// PlanetVeil (HTML) shows it. Written straight to the elements, so React
// never re-renders per frame; the puffs streaming past are animated by
// PlanetVeil itself while the clouds are up.

export type CloudTint = { light: string; mid: string; shade: string };

type VeilEls = {
  root: HTMLDivElement | null;
  wash: HTMLDivElement | null;
  puffs: HTMLDivElement[];
  top: HTMLDivElement | null;
  bottom: HTMLDivElement | null;
  caption: HTMLDivElement | null;
  name: HTMLParagraphElement | null;
  tagline: HTMLParagraphElement | null;
  skip: HTMLButtonElement | null;
};

const els: VeilEls = { root: null, wash: null, puffs: [], top: null, bottom: null, caption: null, name: null, tagline: null, skip: null };
const state = { value: 0, cinema: 0, caption: 0, speed: 1, plain: false, tint: { light: "#fff3e6", mid: "#f3c7a6", shade: "#d38a7e" } as CloudTint };
const listeners = new Set<() => void>();

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** "#rrggbb" at this opacity. */
function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function paintTint() {
  const { light, mid, shade } = state.tint;
  if (els.wash) els.wash.style.background = `radial-gradient(ellipse at 50% 45%, ${light} 0%, ${mid} 58%, ${shade} 100%)`;
  // A puff: a soft heart (not much brighter than the cloud round it) thinning out like a bell curve,
  // gone before the element's edge (no rim to see); its heart a little off-centre, varying.
  const at = ["50% 50%", "42% 56%", "58% 45%"];
  els.puffs.forEach((p, i) => {
    p.style.background = `radial-gradient(closest-side at ${at[i % 3]}, ${rgba(light, 0.74)} 0%, ${rgba(light, 0.62)} 22%, ${rgba(mid, 0.46)} 42%, ${rgba(mid, 0.28)} 60%, ${rgba(shade, 0.11)} 76%, ${rgba(shade, 0.03)} 90%, ${rgba(shade, 0)} 100%)`;
  });
}

function paint() {
  const { root, wash, top, bottom, caption, skip } = els;
  const v = state.value;
  const showing = v > 0.002 || state.cinema > 0.002;
  if (root) {
    root.style.visibility = showing ? "visible" : "hidden";
    // Mostly covered: clicks wait until the view is back.
    root.style.pointerEvents = v > 0.4 ? "auto" : "none";
  }
  // The wash: plain (reduced motion) it simply fades; otherwise it thickens behind the puffs.
  if (wash) wash.style.opacity = String(state.plain ? v : smooth(0.25, 1, v));
  const c = state.cinema;
  if (top) top.style.transform = `translateY(${(-100 * (1 - c)).toFixed(2)}%)`;
  if (bottom) bottom.style.transform = `translateY(${(100 * (1 - c)).toFixed(2)}%)`;
  if (caption) {
    caption.style.opacity = String(state.caption);
    caption.style.transform = `translateY(${((1 - state.caption) * 10).toFixed(2)}px)`;
  }
  if (skip) {
    const on = c > 0.6;
    skip.style.opacity = String(smooth(0.6, 1, c));
    skip.style.pointerEvents = on ? "auto" : "none";
    skip.tabIndex = on ? 0 : -1;
  }
}

export const planetVeil = {
  /** How thick the clouds are: 0 clear, 1 nothing but cloud. */
  get value() {
    return state.value;
  },
  get cinemaValue() {
    return state.cinema;
  },
  /** How fast the puffs stream past (1 = cruising; more in a dive). */
  get speed() {
    return state.speed;
  },
  get plain() {
    return state.plain;
  },
  attach(next: Partial<VeilEls>) {
    Object.assign(els, next);
    paintTint();
    paint();
  },
  detach() {
    els.root = els.wash = els.top = els.bottom = els.caption = els.name = els.tagline = els.skip = null;
    els.puffs = [];
  },
  set(v: number) {
    const was = state.value;
    state.value = v;
    paint();
    if (was <= 0.002 && v > 0.002) listeners.forEach((f) => f());
  },
  /** The letterbox and Skip (0 off, 1 on). */
  cinema(v: number) {
    const was = state.cinema;
    state.cinema = v;
    paint();
    if (was <= 0.002 && v > 0.002) listeners.forEach((f) => f());
  },
  /** The planet's name, over the scene (0 hidden, 1 shown). */
  caption(v: number) {
    state.caption = v;
    paint();
  },
  stream(speed: number) {
    state.speed = speed;
  },
  /** Reduced motion: the clouds just fade, no puffs streaming past. */
  setPlain(plain: boolean) {
    state.plain = plain;
    paint();
  },
  title(name: string, tagline: string) {
    if (els.name) els.name.textContent = name;
    if (els.tagline) els.tagline.textContent = tagline;
  },
  tint(t: CloudTint) {
    state.tint = t;
    paintTint();
  },
  /** Called when the clouds or the letterbox start to show (PlanetVeil starts animating). */
  onShow(f: () => void) {
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  },
};
