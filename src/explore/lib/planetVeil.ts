// The warm light that closes in while landing on (or leaving) a planet.
// PlanetTransition sets it each frame; PlanetVeil (HTML) shows it. Written
// straight to the element, so React never re-renders per frame.

type VeilEls = { root: HTMLDivElement | null; name: HTMLParagraphElement | null; tagline: HTMLParagraphElement | null };

const els: VeilEls = { root: null, name: null, tagline: null };
let value = 0;

export const planetVeil = {
  get value() {
    return value;
  },
  attach(next: VeilEls) {
    Object.assign(els, next);
    this.set(value);
  },
  detach() {
    els.root = els.name = els.tagline = null;
  },
  set(v: number) {
    value = v;
    const root = els.root;
    if (!root) return;
    root.style.opacity = String(v);
    root.style.visibility = v > 0.002 ? "visible" : "hidden";
    // Mostly covered: clicks wait until the view is back.
    root.style.pointerEvents = v > 0.4 ? "auto" : "none";
  },
  title(name: string, tagline: string) {
    if (els.name) els.name.textContent = name;
    if (els.tagline) els.tagline.textContent = tagline;
  },
};
