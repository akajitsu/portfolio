// Readiness: node readiness.mjs <baseUrl> <outDir> [only]
// Links and network health on the portfolio's pages, a keyboard-only tour of
// the universe, a responsive sweep, accessibility (axe) and metadata.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { flying, launch, universe } from "./browser.mjs";

const require = createRequire(import.meta.url);
/** axe-core isn't a dependency of the site: use it if it's installed, or point AXE_PATH at a copy. */
const AXE = (() => {
  if (process.env.AXE_PATH && existsSync(process.env.AXE_PATH)) return process.env.AXE_PATH;
  try {
    return require.resolve("axe-core/axe.min.js");
  } catch {
    return null;
  }
})();
const [base, outDir, only] = process.argv.slice(2);
const want = (n) => !only || only.split(",").includes(String(n));
const browser = await launch();
let failures = 0;
const notes = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE\.Clock|glBlitFramebuffer/;
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const overlaps = (a, b) => a && b && a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/** path: a page of the portfolio ("/", "/about", …) or the universe ("explore?…"). */
async function open(path, { viewport = { width: 1280, height: 800 }, mobile = false, reducedMotion = "no-preference" } = {}) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion });
  const page = await context.newPage();
  const logs = [];
  const bad = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) => {
    const f = r.failure()?.errorText ?? "";
    if (!/ERR_ABORTED/.test(f)) bad.push(`failed ${r.url()} (${f})`);
  });
  const url = path.startsWith("explore") ? universe(base, path.replace(/^explore\??/, "")) : `${base}${path}`;
  await page.goto(url, { waitUntil: "load", timeout: 120000 });
  return { page, logs, bad, context };
}

async function axe(page, label, { exclude = [] } = {}) {
  await page.addScriptTag({ path: AXE });
  const r = await page.evaluate(async (exclude) => {
    const res = await window.axe.run(
      { exclude: exclude.map((s) => [s]) },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }, resultTypes: ["violations"] },
    );
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")}${n.failureSummary ? " :: " + n.failureSummary.split("\n").slice(1, 2).join(" ").trim() : ""}`), count: v.nodes.length }));
  }, exclude);
  const serious = r.filter((v) => v.impact === "serious" || v.impact === "critical");
  check(`a11y: ${label} — no serious or critical issues`, serious.length === 0, serious.length ? serious.map((v) => `${v.id} (${v.impact}, ${v.count}): ${v.nodes.join(" | ")}`).join(" ;; ") : `${r.length} minor`);
  for (const v of r.filter((v) => !(v.impact === "serious" || v.impact === "critical"))) notes.push(`a11y ${label}: ${v.id} (${v.impact}, ${v.count}) ${v.help} — ${v.nodes.join(" | ")}`);
  return r;
}

// ── 1. Every link and resource on the portfolio's pages ──
if (want(1)) {
  const pages = ["/", "/about", "/projects", "/socials", "/Certificates"];
  // Each project's own page too.
  {
    const { page, context } = await open("/projects");
    for (const href of await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/projects/"]')].map((a) => a.getAttribute("href").split("#")[0]))])) pages.push(href);
    await context.close();
  }
  const external = new Map();
  const mail = new Set();
  const resumes = new Set();
  for (const path of pages) {
    const { page, logs, bad, context } = await open(path);
    const links = await page.evaluate(() =>
      [...document.querySelectorAll("a[href]")].map((a) => ({ href: a.href, raw: a.getAttribute("href"), text: (a.innerText || a.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 50), target: a.target, rel: a.rel, download: a.hasAttribute("download") })),
    );
    const internal = links.filter((l) => l.href.startsWith(base));
    const other = links.filter((l) => !/^https?:|^mailto:/.test(l.href));
    const internalBad = [];
    for (const l of internal) {
      const [url, hash] = l.href.split("#");
      const res = await context.request.get(url);
      if (res.status() !== 200) internalBad.push(`${res.status()} ${l.raw}`);
      else if (hash && !new RegExp(`id="${hash}"`).test(await res.text())) internalBad.push(`missing #${hash} on ${url.replace(base, "") || "/"}`);
    }
    check(`${path}: internal links work (${internal.length})`, internalBad.length === 0, internalBad.join(", ") || [...new Set(internal.map((l) => l.raw))].join(" "));
    for (const l of links.filter((l) => /^https?:/.test(l.href) && !l.href.startsWith(base))) external.set(l.href, l);
    for (const l of links.filter((l) => l.href.startsWith("mailto:"))) mail.add(l.href);
    for (const l of links.filter((l) => /\.pdf($|\?)/.test(l.href))) resumes.add(JSON.stringify({ href: l.href, download: l.download, target: l.target }));
    check(`${path}: no other link schemes or empty links`, other.length === 0, other.map((l) => l.raw).join(", ") || "none");
    // Images: all load and have alt text (or are marked decorative).
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = "eager";
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)))));
    });
    const imgs = await page.evaluate(() => [...document.images].map((i) => ({ src: i.currentSrc || i.src, ok: i.naturalWidth > 0, alt: i.getAttribute("alt") })));
    check(`${path}: every image loads and has alt (${imgs.length})`, imgs.every((i) => i.ok && i.alt !== null), imgs.filter((i) => !i.ok || i.alt === null).map((i) => i.src).join(", ") || "all");
    check(`${path}: no failed requests, no console errors`, bad.length === 0 && logs.length === 0, [...bad, ...logs].join(" | ") || "clean");
    await context.close();
  }
  // External: open in a new tab, safely; and answer.
  const unsafe = [...external.values()].filter((l) => l.target !== "_blank" || !/noopener|noreferrer/.test(l.rel));
  check(`external links open in a new tab with rel=noopener (${external.size})`, unsafe.length === 0, unsafe.map((l) => l.href).join(", ") || "all");
  const results = [];
  for (const href of external.keys()) {
    let status = "error";
    try {
      const res = await fetch(href, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (link check)" }, signal: AbortSignal.timeout(20000) });
      status = res.status;
      await res.body?.cancel();
    } catch (e) {
      status = e.name === "TimeoutError" ? "timeout" : e.message;
    }
    results.push({ href, status });
  }
  // Social sites, and docs behind a bot check (MangaDex's API docs answer a script with
  // 403 but a browser with a verification page), refuse automated requests: reported, not failed.
  const social = /facebook|instagram|tiktok|linkedin|twitter|x\.com|discord|mangadex\.org/;
  const broken = results.filter((r) => r.status !== 200 && !social.test(r.href));
  check("project and code links all answer 200", broken.length === 0, results.filter((r) => !social.test(r.href)).map((r) => `${r.status} ${r.href}`).join(" · ") || "none");
  for (const r of results.filter((r) => social.test(r.href))) notes.push(`social link ${r.href} → ${r.status} (automated check only; open it by hand)`);
  check(`email link (${mail.size})`, mail.size > 0 && [...mail].every((h) => /^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(h)), `${mail.size} address(es)`);
  const pdfs = [...resumes].map((j) => JSON.parse(j));
  if (pdfs.length) {
    const { context } = await open("/");
    const res = await context.request.get(pdfs[0].href);
    check("résumé: the PDF is there", res.status() === 200 && /pdf/.test(res.headers()["content-type"]), `${res.status()} ${res.headers()["content-type"]}; ${pdfs.length} link(s)`);
    await context.close();
  } else notes.push("no résumé PDF link on the portfolio's pages");
}

// ── 2. Keyboard only, in the universe: every section through the map ──
if (want(2)) {
  const { page, logs, bad, context } = await open("explore?debug&quality=low", { reducedMotion: "reduce" });
  const active = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return { tag: el?.tagName, text: (el?.getAttribute("aria-label") || el?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80), inDialog: !!el?.closest('[role="dialog"]') };
    });
  await page.keyboard.press("Tab");
  let a = await active();
  check("first Tab: the skip link to the portfolio's pages", /Skip to the portfolio/i.test(a.text), `${a.tag} "${a.text}"`);
  await flying(page, 180000);
  await page.waitForTimeout(1500);

  const seen = [];
  async function tabTo(re, max = 60) {
    seen.length = 0;
    for (let i = 0; i < max; i++) {
      await page.keyboard.press("Tab");
      const x = await active();
      seen.push(x.text.slice(0, 24));
      if (re.test(x.text)) return true;
    }
    return false;
  }
  const sections = [
    ["About me", "welcome", "Origin System"],
    ["Projects", "projects", "Project Nebula"],
    ["Skills", "knowledge", "Knowledge System"],
    ["Experience", "experience", "Constellation Frontier"],
    ["Contact", "contact", "Outer Reach"],
  ];
  for (const [label, id, system] of sections) {
    const fail = (why) => check(`keyboard: ${label} through the map`, false, `${why}; visited ${[...new Set(seen)].join(" | ")}`);
    // The Map button in the status bar (Enter), then the system, then travel there.
    if (!(await tabTo(/^Map/))) {
      fail("Map button not reached by Tab");
      continue;
    }
    await page.keyboard.press("Enter");
    await until(page, () => window.__astra.store().mapOpen, undefined, 20000);
    await page.waitForTimeout(700);
    const here = await page.evaluate((id) => window.__astra.store().nearDestination === id, id);
    if (!here) {
      if (!(await tabTo(new RegExp(system), 30))) {
        fail(`${system} not reached in the map`);
        continue;
      }
      await page.keyboard.press("Enter");
      if (!(await tabTo(/^Travel here$/, 30))) {
        fail("Travel here not reached");
        continue;
      }
      await page.keyboard.press("Enter");
      // Reduced motion: the trip is instant.
      await until(page, (id) => !window.__astra.store().travel && window.__astra.store().nearDestination === id, id, 60000);
      await page.waitForTimeout(600);
      if (!(await tabTo(/^Map/))) {
        fail("Map button not reached after the trip");
        continue;
      }
      await page.keyboard.press("Enter");
      await until(page, () => window.__astra.store().mapOpen, undefined, 20000);
      await page.waitForTimeout(700);
    }
    if (!(await tabTo(new RegExp(`^Open ${label}$`), 30))) {
      fail(`"Open ${label}" not offered`);
      continue;
    }
    await page.keyboard.press("Enter");
    await until(page, (id) => window.__astra.store().panel?.destination === id, id, 60000);
    await page.waitForTimeout(900);
    const opened = await active();
    // Walk the panel with Tab: everything focusable has a name; focus stays inside.
    const stops = [];
    let left = false;
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const info = await active();
      if (!info.inDialog) left = true;
      if (stops.length && stops[0] === info.text) break;
      stops.push(info.text);
    }
    const unnamed = stops.filter((s) => !s);
    await page.keyboard.press("Escape");
    await until(page, () => !window.__astra.store().panel, undefined, 30000);
    await page.waitForTimeout(500);
    const back = await active();
    check(
      `keyboard: ${label} — reached through the map, opens, reads, closes`,
      opened.inDialog && !left && unnamed.length === 0 && /^Map/.test(back.text),
      `focus on open: "${opened.text.slice(0, 30)}"; ${stops.length} stops, all named, stayed inside: ${!left}; focus back on "${back.text}"`,
    );
  }
  // M opens the map with focus inside; Escape closes it.
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(600);
  a = await active();
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().mapOpen);
  check("keyboard: M opens the map with focus inside; Esc closes", a.inDialog, `focus was on "${a.text}"`);
  // The pause menu from its button, closed with Escape: focus comes back to that button.
  if (await tabTo(/^Pause and settings/)) {
    await page.keyboard.press("Enter");
    await until(page, () => window.__astra.store().paused, undefined, 20000);
    await page.waitForTimeout(700);
    const inMenu = await active();
    await page.keyboard.press("Escape");
    await until(page, () => !window.__astra.store().paused, undefined, 20000);
    await page.waitForTimeout(500);
    const after = await active();
    check("keyboard: the pause menu opens with focus inside, and closes back to its button", inMenu.inDialog && /^Pause and settings/.test(after.text), `in menu "${inMenu.text.slice(0, 30)}"; back on "${after.text}"`);
  } else check("keyboard: the pause menu opens with focus inside, and closes back to its button", false, `Pause button not reached; visited ${[...new Set(seen)].join(" | ")}`);
  // The way back to the portfolio is reachable too.
  check("keyboard: the way back to the portfolio is reachable", await tabTo(/back to (the )?portfolio/i), `"${(await active()).text}"`);
  check("keyboard tour: no failed requests", bad.length === 0, bad.join(" | ") || "none");
  check("keyboard tour: no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 3. Responsive sweep: exploring and a panel at many sizes ──
if (want(3)) {
  const sizes = [
    { width: 320, height: 568, mobile: true, name: "small phone 320" },
    { width: 360, height: 740, mobile: true, name: "phone 360" },
    { width: 390, height: 844, mobile: true, name: "phone 390" },
    { width: 430, height: 932, mobile: true, name: "phone 430" },
    { width: 667, height: 375, mobile: true, name: "phone landscape 667" },
    { width: 768, height: 1024, mobile: true, name: "tablet portrait" },
    { width: 1024, height: 768, mobile: true, name: "tablet landscape" },
    { width: 1280, height: 800, mobile: false, name: "laptop 1280" },
    { width: 1440, height: 900, mobile: false, name: "laptop 1440" },
    { width: 1920, height: 1080, mobile: false, name: "desktop 1920" },
    { width: 2560, height: 1440, mobile: false, name: "desktop 2560" },
  ];
  for (const v of sizes) {
    const { page, logs, bad, context } = await open("explore?debug&quality=low", { viewport: { width: v.width, height: v.height }, mobile: v.mobile, reducedMotion: "reduce" });
    const problems = [];
    await flying(page, 180000);
    await page.getByRole("button", { name: "Pause and settings" }).waitFor({ timeout: 60000 });
    await page.waitForTimeout(2000);
    const overflowX = async () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const boxes = {
      home: await page.getByRole("link", { name: /back to (the )?portfolio/i }).first().boundingBox(),
      hud: await page.getByRole("button", { name: "Pause and settings" }).locator("..").boundingBox(),
    };
    if (v.mobile) {
      boxes.joystick = await page.getByTestId("joystick").boundingBox();
      boxes.boost = await page.getByTestId("boost").boundingBox();
    } else {
      const hint = page.locator("kbd", { hasText: /^W$/ }).first();
      if (await hint.isVisible()) boxes.hint = await hint.locator("../..").boundingBox();
    }
    const names = Object.keys(boxes);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (overlaps(boxes[names[i]], boxes[names[j]])) problems.push(`exploring: ${names[i]} overlaps ${names[j]}`);
    for (const [n, b] of Object.entries(boxes)) if (!b || b.x < 0 || b.y < 0 || b.x + b.width > v.width + 0.5 || b.y + b.height > v.height + 0.5) problems.push(`exploring: ${n} ${b ? "off screen" : "missing"}`);
    if (await overflowX()) problems.push("exploring: page scrolls sideways");
    if (v.width === 320 || v.width === 667 || v.width === 1920) await page.screenshot({ path: `${outDir}/sweep-${v.width}-exploring.png`, timeout: 120000 });
    // A panel (Projects: the widest content).
    await page.evaluate(() => window.__astra.store().openPanel({ destination: "projects" }));
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    const d = await dialog.boundingBox();
    const close = await dialog.getByRole("button", { name: /Close panel/ }).boundingBox();
    if (!d || d.x < 0 || d.y < 0 || d.x + d.width > v.width + 0.5 || d.y + d.height > v.height + 0.5) problems.push("panel off screen");
    if (!close || close.y < 0 || close.x + close.width > v.width) problems.push("panel close button off screen");
    const inner = await dialog.evaluate((el) => [...el.querySelectorAll("*")].filter((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflowX === "visible" && c.clientWidth > 0).length);
    if (await overflowX()) problems.push("panel: page scrolls sideways");
    if (v.width === 320 || v.width === 667) await page.screenshot({ path: `${outDir}/sweep-${v.width}-panel.png`, timeout: 120000 });
    check(`${v.name} (${v.width}×${v.height}): exploring and a panel fit`, problems.length === 0, problems.join("; ") || `clear${inner ? ` (${inner} inner elements wider than their box)` : ""}`);
    if (bad.length || logs.length) check(`${v.name}: no errors`, false, [...bad, ...logs].join(" | "));
    await context.close();
  }
  // The portfolio's home page at the extremes.
  for (const width of [320, 1920]) {
    const { page, logs, context } = await open("/", { viewport: { width, height: 800 }, mobile: width < 500 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    check(`portfolio home at ${width}px: no sideways scrolling`, !over, over ? `scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)}` : "fits");
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
}

// ── 4. Accessibility audit of each state of the universe, and the portfolio's home ──
if (want(4) && !AXE) notes.push("accessibility audit skipped: axe-core isn't installed (set AXE_PATH to an axe.min.js to run it)");
if (want(4) && AXE) {
  const { page, logs, context } = await open("explore?debug&quality=low", { reducedMotion: "reduce" });
  await flying(page, 180000);
  await page.waitForTimeout(1500);
  // The canvas is decorative imagery; text over it can't be measured for contrast by axe.
  await axe(page, "exploring (status bar, way home, hint)", { exclude: ["canvas"] });
  for (const id of ["welcome", "projects", "experience", "knowledge", "contact"]) {
    await page.evaluate((id) => window.__astra.store().openPanel({ destination: id }), id);
    await page.getByRole("dialog").waitFor({ timeout: 30000 });
    await page.waitForTimeout(900);
    await axe(page, `${id} panel`, { exclude: ["canvas"] });
    await page.evaluate(() => window.__astra.store().closePanel());
    await page.waitForTimeout(500);
  }
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(900);
  await axe(page, "universe map", { exclude: ["canvas"] });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused);
  await page.waitForTimeout(900);
  await axe(page, "pause menu", { exclude: ["canvas"] });
  check("audit session: no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();

  const home = await open("/");
  await home.page.waitForTimeout(1500);
  await axe(home.page, "portfolio home");
  await home.context.close();

  const nf = await open("/this-page-does-not-exist");
  await axe(nf.page, "404 page");
  check("404 page: a real 404 status", (await nf.context.request.get(`${base}/this-page-does-not-exist`)).status() === 404, "404");
  await nf.page.screenshot({ path: `${outDir}/404.png`, timeout: 120000 });
  await nf.context.close();
}

// ── 5. Metadata: what search engines and link previews see ──
if (want(5)) {
  const { page, context } = await open("/");
  for (const path of ["/", "/explore"]) {
    await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
    const m = await page.evaluate(() => {
      const meta = (sel) => document.querySelector(sel)?.getAttribute("content") ?? null;
      return {
        lang: document.documentElement.lang,
        title: document.title,
        description: meta('meta[name="description"]'),
        ogTitle: meta('meta[property="og:title"]'),
        ogImage: meta('meta[property="og:image"]'),
        twitter: meta('meta[name="twitter:card"]'),
        viewport: meta('meta[name="viewport"]'),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
        icons: [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map((l) => l.getAttribute("href")),
      };
    });
    const ok = m.lang === "en" && m.title && m.description?.length > 50 && m.ogTitle && m.ogImage && m.twitter === "summary_large_image" && m.viewport && m.icons.length >= 1;
    check(`metadata on ${path}`, ok, `title "${m.title}"; description ${m.description?.length} chars; og:image ${!!m.ogImage}; twitter ${m.twitter}; icons ${m.icons.length}${m.canonical ? `; canonical ${m.canonical}` : ""}`);
    if (path === "/") {
      const img = await context.request.get(m.ogImage.replace(/^https?:\/\/[^/]+/, base));
      const body = await img.body();
      check("share image: a PNG under 500 KB", img.status() === 200 && /png/.test(img.headers()["content-type"]) && body.length < 500 * 1024, `${img.status()} ${img.headers()["content-type"]}, ${(body.length / 1024).toFixed(0)} KB`);
    }
  }
  await context.close();
}

await browser.close();
if (notes.length) console.log("\nNOTES\n  " + notes.join("\n  "));
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
