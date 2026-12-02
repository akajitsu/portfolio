// Performance, on this machine's real GPU: node performance.mjs <baseUrl> <outDir> [only]
// Loading, frame rate per preset, dropped frames, auto graphics, a memory soak,
// the picture itself, the arrival's smoothness, and going between the
// portfolio's pages and the universe.
import { chromium } from "playwright";
import { universe } from "./browser.mjs";

const [base, outDir, only] = process.argv.slice(2);
const want = (n) => !only || only.split(",").includes(String(n));
const GPU = [...(process.platform === "win32" ? ["--use-angle=d3d11"] : []), "--enable-gpu", "--ignore-gpu-blocklist"];
const UNCAPPED = [...GPU, "--disable-gpu-vsync", "--disable-frame-rate-limit"];
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const info = (name, detail) => console.log(`INFO  ${name} — ${detail}`);
const until = (page, fn, arg, timeout = 120000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });
const IGNORE = /GPU stall|THREE\.Clock/;

async function session(b, path, { viewport = { width: 1920, height: 1080 }, dpr = 1, mobile = false, cpu = 1, network = null } = {}) {
  const context = await b.newContext({ viewport, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const logs = [];
  const infoLines = [];
  page.on("console", (m) => {
    if (m.text().startsWith("[astra] frame:")) infoLines.push(m.text());
    else if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => logs.push(e.message));
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  const bytes = { total: 0, byType: {} };
  const types = new Map();
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (network) await cdp.send("Network.emulateNetworkConditions", network);
  cdp.on("Network.responseReceived", (e) => types.set(e.requestId, e.type));
  cdp.on("Network.loadingFinished", (e) => {
    const t = types.get(e.requestId) ?? "Other";
    bytes.total += e.encodedDataLength;
    bytes.byType[t] = (bytes.byType[t] ?? 0) + e.encodedDataLength;
  });
  await page.addInitScript(() => {
    const t = (window.__perf = { lcp: 0, world: 0, intro: 0 });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) t.lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    const tick = () => {
      const a = window.__astra;
      if (a && !t.world && a.frameCount() > 3) t.world = performance.now();
      if (a && !t.intro && a.store().phase !== "loading") t.intro = performance.now();
      if (!t.intro) setTimeout(tick, 25);
    };
    tick();
  });
  await page.goto(universe(base, path), { waitUntil: "load", timeout: 180000 });
  return { page, cdp, context, logs, infoLines, bytes };
}

/** rAF frame times for `ms` while flying in a circle (W + D held). */
async function flyAndMeasure(page, ms) {
  await page.keyboard.down("KeyW");
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(800);
  const frames = await page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const out = [];
        let last = performance.now();
        const end = last + ms;
        const step = (now) => {
          out.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(step);
          else resolve(out);
        };
        requestAnimationFrame(step);
      }),
    ms,
  );
  await page.keyboard.up("KeyD");
  await page.keyboard.up("KeyW");
  const s = [...frames].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: frames.length, fps: 1000 / q(0.5), p95: q(0.95), over33: frames.filter((f) => f > 33.4).length / frames.length, over20: frames.filter((f) => f > 20).length / frames.length };
}

const fmtKB = (b) => `${(b / 1024).toFixed(0)} KB`;

// ── 1. Loading ──
if (want(1)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  // A freshly started test browser can take seconds over its very first request (on
  // Windows, before the request even reaches the server), which a visitor's running
  // browser never does. Warm the browser itself with a request elsewhere; each visit
  // below is still a first visit (its own context, cache off).
  {
    const warm = await b.newContext();
    await (await warm.newPage()).goto(`${base}/robots-warmup-404`, { waitUntil: "load" }).catch(() => {});
    await warm.close();
  }
  for (const profile of [
    { name: "desktop, fast connection", viewport: { width: 1920, height: 1080 }, dpr: 1 },
    // Lighthouse's mobile profile: slow 4G (150 ms, 1.6 Mbps) and a 4× slower CPU.
    { name: "mid-range phone, slow 4G", viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 4, network: { offline: false, latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 } },
  ]) {
    const { page, context, logs, bytes } = await session(b, "?debug", profile);
    await until(page, () => window.__perf.intro > 0, undefined, 180000);
    const t = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
      return { ttfb: nav.responseStart, fcp, lcp: window.__perf.lcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, world: window.__perf.world, intro: window.__perf.intro };
    });
    const by = Object.entries(bytes.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmtKB(v)}`).join(", ");
    info(
      `loading (${profile.name})`,
      `first paint ${(t.fcp / 1000).toFixed(2)} s · largest paint ${(t.lcp / 1000).toFixed(2)} s · page interactive (DOMContentLoaded) ${(t.dcl / 1000).toFixed(2)} s · 3D world drawing ${(t.world / 1000).toFixed(2)} s · arrival begins ${(t.intro / 1000).toFixed(2)} s · transferred ${fmtKB(bytes.total)} (${by})`,
    );
    if (profile.cpu) {
      check("phone: something on screen within 3 s (FCP)", t.fcp < 3000, `${(t.fcp / 1000).toFixed(2)} s`);
      check("phone: the universe is up within 10 s", t.intro < 10000, `${(t.intro / 1000).toFixed(2)} s`);
    } else {
      check("desktop: first paint under 1 s", t.fcp < 1000, `${(t.fcp / 1000).toFixed(2)} s`);
      check("desktop: the arrival begins within 3 s", t.intro < 3000, `${(t.intro / 1000).toFixed(2)} s`);
    }
    check(`total download under 2 MB (${profile.name})`, bytes.total < 2 * 1024 * 1024, fmtKB(bytes.total));
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
  await b.close();
}

// ── 2. Frame rate per preset (desktop, real GPU, no frame cap: how much headroom) ──
if (want(2)) {
  const b = await chromium.launch({ headless: true, args: UNCAPPED });
  for (const vp of [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }]) {
    for (const q of ["low", "medium", "high"]) {
      const { page, context, logs, infoLines } = await session(b, `?debug&quality=${q}&focus=welcome`, { viewport: vp });
      await until(page, () => window.__astra?.frameCount() > 30);
      const r = await flyAndMeasure(page, 6000);
      info(`${vp.width}×${vp.height} ${q}, uncapped`, `${r.fps.toFixed(0)} fps median, slowest 5% ${r.p95.toFixed(1)} ms · ${infoLines[0]?.replace("[astra] frame: ", "") ?? ""}`);
      if (q === "high" && vp.width === 1920) check("desktop high at 1080p: well above 60 fps", r.fps > 90, `${r.fps.toFixed(0)} fps`);
      if (logs.length) check("no console errors", false, logs.join(" | "));
      await context.close();
    }
  }
  await b.close();
}

// ── 3. At 60 Hz, as people see it: dropped frames ──
if (want(3)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  const cases = [
    { name: "desktop 1920×1080, high", path: "?debug&quality=high&focus=welcome", opts: { viewport: { width: 1920, height: 1080 } } },
    { name: "phone 390×844 @3x, medium, 4× slower CPU", path: "?debug&quality=medium&focus=welcome", opts: { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 4 } },
    { name: "phone 390×844 @3x, low, 4× slower CPU", path: "?debug&quality=low&focus=welcome", opts: { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 4 } },
    { name: "phone 390×844 @3x, medium, 6× slower CPU", path: "?debug&quality=medium&focus=welcome", opts: { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 6 } },
  ];
  for (const c of cases) {
    const { page, context, logs } = await session(b, c.path, c.opts);
    await until(page, () => window.__astra?.frameCount() > 30);
    await page.waitForTimeout(1500);
    const r = await flyAndMeasure(page, 8000);
    info(c.name, `${r.fps.toFixed(0)} fps median · slowest 5% ${r.p95.toFixed(1)} ms · frames over 20 ms: ${(r.over20 * 100).toFixed(1)}% · over 33 ms: ${(r.over33 * 100).toFixed(1)}%`);
    if (c.name.startsWith("desktop")) check("desktop high holds 60 fps (under 2% slow frames)", r.fps > 57 && r.over20 < 0.02, `${r.fps.toFixed(0)} fps, ${(r.over20 * 100).toFixed(1)}% slow`);
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
  await b.close();
}

// ── 4. Auto graphics on real hardware ──
if (want(4)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  for (const c of [
    { name: "desktop 1920×1080", opts: { viewport: { width: 1920, height: 1080 } }, expect: "high" },
    { name: "phone @3x, 6× slower CPU", opts: { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 6 } },
  ]) {
    const { page, context, logs } = await session(b, "?debug&focus=welcome", c.opts);
    await until(page, () => window.__astra?.frameCount() > 30);
    const start = await page.evaluate(() => window.__astra.store().quality);
    const seen = [start];
    await page.keyboard.down("KeyW");
    await page.keyboard.down("KeyD");
    const t0 = Date.now();
    while (Date.now() - t0 < 40000) {
      const q = await page.evaluate(() => window.__astra.store().quality);
      if (q !== seen[seen.length - 1]) seen.push(q);
      await page.waitForTimeout(1000);
    }
    await page.keyboard.up("KeyW");
    await page.keyboard.up("KeyD");
    const g = await page.evaluate(() => window.__astra.governor());
    const slow = await page.evaluate(() => window.__astra.store().slowDevice);
    info(`auto graphics, ${c.name}`, `started ${start}; over 40 s: ${seen.join(" → ")}; measured ${g?.fps?.toFixed(0)} fps; slow-device note: ${slow}`);
    if (c.expect) check(`auto on ${c.name} stays on ${c.expect}`, seen.length === 1 && start === c.expect, seen.join(" → "));
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
  await b.close();
}

// ── 5. Soak: everything, many times — memory must not climb ──
if (want(5)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  const { page, cdp, context, logs } = await session(b, "?debug&quality=high&focus=welcome", { viewport: { width: 1280, height: 720 } });
  await until(page, () => window.__astra?.frameCount() > 30);
  await cdp.send("Performance.enable");
  const measure = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    await page.waitForTimeout(300);
    await cdp.send("HeapProfiler.collectGarbage");
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const gpu = await page.evaluate(() => window.__astra.memory());
    return { heapMB: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners, ...gpu };
  };
  const round = async () => {
    for (const id of ["welcome", "projects", "experience", "knowledge", "contact"]) {
      await page.evaluate((id) => window.__astra.store().openPanel({ destination: id }), id);
      await page.waitForTimeout(700);
      await page.evaluate(() => window.__astra.store().closePanel());
      await page.waitForTimeout(400);
    }
    await page.evaluate(() => window.__astra.store().setMapOpen(true));
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__astra.store().setMapOpen(false));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__astra.store().setPaused(true));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__astra.store().setPaused(false));
    for (const q of ["low", "medium", "high"]) {
      await page.evaluate((q) => window.__astra.store().setQualityMode(q), q);
      await page.waitForTimeout(700);
    }
    await page.evaluate(() => window.__astra.store().goTo("contact"));
    await until(page, () => !window.__astra.store().travel, undefined, 60000);
    // Fast travel, and a world's orbit (its surface is baked on the way in).
    await page.evaluate(() => window.__astra.store().goTo("projects", undefined, { jump: true }));
    await until(page, () => !window.__astra.store().travel, undefined, 60000);
    await page.evaluate(() => window.__astra.store().setOrbit("project"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__astra.store().setOrbit(null));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__astra.store().goTo("welcome"));
    await until(page, () => !window.__astra.store().travel, undefined, 60000);
    await page.waitForTimeout(500);
  };
  await round(); // warm-up: everything has been created once
  const first = await measure();
  for (let i = 0; i < 6; i++) await round();
  const last = await measure();
  const f = (m) => `heap ${m.heapMB.toFixed(1)} MB, ${m.nodes} DOM nodes, ${m.listeners} listeners, GPU ${m.geometries} geometries / ${m.textures} textures / ${m.programs} programs`;
  info("soak: after warm-up", f(first));
  info("soak: after 6 more rounds", f(last));
  check("soak: no GPU resource growth", last.geometries <= first.geometries && last.textures <= first.textures && last.programs <= first.programs, `${first.geometries}/${first.textures}/${first.programs} → ${last.geometries}/${last.textures}/${last.programs}`);
  // Heap snapshots showed the slow growth is V8's compiled code (functions tiering up as they get hot), not app objects.
  check("soak: JS heap steady (under 2 MB growth over 6 rounds)", last.heapMB - first.heapMB < 2, `${first.heapMB.toFixed(1)} → ${last.heapMB.toFixed(1)} MB`);
  check("soak: DOM nodes and listeners steady", last.nodes <= first.nodes * 1.05 && last.listeners <= first.listeners * 1.05, `${first.nodes} → ${last.nodes} nodes, ${first.listeners} → ${last.listeners} listeners`);
  check("soak: no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
  await b.close();
}

// ── 6. The picture itself, on the real GPU: never a black screen ──
// The functional suites draw in software at the low preset, without bloom.
// On a real GPU, one shader producing NaN is spread over the whole frame by
// bloom's blur — this catches it. A black frame compresses to a tiny JPEG.
if (want(6)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  for (const q of ["low", "medium", "high"]) {
    const { page, context, logs } = await session(b, `?debug&quality=${q}&focus=welcome`, { viewport: { width: 1280, height: 720 } });
    await until(page, () => window.__astra?.frameCount() > 30);
    await page.waitForTimeout(800);
    const shot = await page.screenshot({ type: "jpeg", quality: 60, clip: { x: 260, y: 300, width: 760, height: 320 } });
    await page.screenshot({ path: `${outDir}/picture-${q}.png` });
    check(`${q}: the universe is drawn (not a black screen)`, shot.length > 9000, `${(shot.length / 1024).toFixed(1)} KB of picture`);
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
  await b.close();
}

// ── 7. The arrival, as a first-time visitor sees it: smooth, no freezes ──
if (want(7)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  const worst = [];
  for (let visit = 1; visit <= 3; visit++) {
    // A fresh context each time: nothing cached, shaders compiled from scratch.
    const { page, context, logs } = await session(b, "?debug", { viewport: { width: 1920, height: 1080 } });
    await until(page, () => window.__perf.intro > 0, undefined, 180000);
    const frames = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const out = [];
          let last = performance.now();
          const step = (now) => {
            out.push(now - last);
            last = now;
            const s = window.__astra.store();
            if (s.phase === "exploring" && window.__astra.frameCount() > 0 && out.length > 30 && (window.__done = (window.__done ?? 0) + 1) > 90) resolve(out);
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    const s = [...frames].sort((a, b) => a - b);
    const max = s[s.length - 1];
    const over50 = frames.filter((f) => f > 50).length;
    worst.push(max);
    info(`arrival, visit ${visit}`, `${frames.length} frames · median ${s[Math.floor(s.length / 2)].toFixed(1)} ms · longest ${max.toFixed(0)} ms · frames over 50 ms: ${over50}`);
    if (logs.length) check("no console errors", false, logs.join(" | "));
    await context.close();
  }
  check("the arrival never freezes (no frame over 250 ms)", worst.every((m) => m < 250), worst.map((m) => `${m.toFixed(0)} ms`).join(", "));
  await b.close();
}

// ── 8. Between the portfolio and the universe, many times: quick, and nothing left behind ──
if (want(8)) {
  const b = await chromium.launch({ headless: true, args: GPU });
  const context = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => logs.push(e.message));
  await cdp.send("Performance.enable");
  const measure = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    await page.waitForTimeout(300);
    await cdp.send("HeapProfiler.collectGarbage");
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    return { heapMB: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners, canvases: await page.evaluate(() => document.querySelectorAll("canvas").length) };
  };
  await page.goto(`${base}/`, { waitUntil: "load" });
  const toUniverse = []; // (an endless animation used to keep each old page alive: see PauseOffscreen)
  const toPortfolio = [];
  const trip = async () => {
    // In: the portfolio's own link to the universe (the header's), a client-side navigation.
    let t0 = Date.now();
    await page.locator('header a[href="/explore"]').first().click();
    await page.waitForFunction(() => !!document.querySelector(".astra-root canvas"), null, { timeout: 120000 });
    toUniverse.push(Date.now() - t0);
    await page.waitForTimeout(2500); // into the arrival
    // Out: the way home, top left.
    t0 = Date.now();
    await page.getByRole("link", { name: /back to (the )?portfolio/i }).first().click();
    await page.waitForFunction(() => location.pathname === "/" && !!document.querySelector("#work"), null, { timeout: 60000 });
    toPortfolio.push(Date.now() - t0);
    await page.waitForTimeout(1200);
  };
  // Warm-up: everything loaded and compiled (the heap settles after a few trips: compiled code, the router's page cache).
  for (let i = 0; i < 4; i++) await trip();
  const first = await measure();
  for (let i = 0; i < 6; i++) await trip();
  const last = await measure();
  const f = (m) => `heap ${m.heapMB.toFixed(1)} MB, ${m.nodes} DOM nodes, ${m.listeners} listeners, ${m.canvases} canvases`;
  info("portfolio ⇄ universe: after warm-up", f(first));
  info("portfolio ⇄ universe: after 6 more round trips", f(last));
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  info("portfolio ⇄ universe: timings", `into the universe (3D drawing) median ${med(toUniverse)} ms · back to the portfolio median ${med(toPortfolio)} ms`);
  check("back on the portfolio, the 3D view is gone (no canvas left running)", last.canvases === 0, `${last.canvases} canvases`);
  check("round trips: JS heap steady (under 3 MB growth over 6)", last.heapMB - first.heapMB < 3, `${first.heapMB.toFixed(1)} → ${last.heapMB.toFixed(1)} MB`);
  check("round trips: DOM nodes and listeners steady", last.nodes <= first.nodes * 1.1 && last.listeners <= first.listeners * 1.1, `${first.nodes} → ${last.nodes} nodes, ${first.listeners} → ${last.listeners} listeners`);
  check("back to the portfolio is quick (under 1.5 s)", med(toPortfolio) < 1500, `${med(toPortfolio)} ms`);
  check("round trips: no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
  await b.close();
}

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
