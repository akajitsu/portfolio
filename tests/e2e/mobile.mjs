// Phones and tablets, the pause menu and settings, adaptive quality, and the
// fallbacks when the 3D view can't run: node mobile.mjs <baseUrl> <outDir> [only]
import { chromium } from "playwright";
import { launch, universe } from "./browser.mjs";

const [base, outDir, only] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE\.Clock|glBlitFramebuffer/;
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const want = (n) => !only || only.split(",").includes(String(n));

async function open(query, { viewport = { width: 1280, height: 760 }, mobile = false, reducedMotion = "no-preference", b = browser } = {}) {
  const context = await b.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion });
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 220)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(universe(base, query), { waitUntil: "load" });
  return { page, logs, context };
}
const ready = (page) => until(page, () => !!window.__astra && window.__astra.frameCount() > 4);
const st = (page) =>
  page.evaluate(() => {
    const a = window.__astra;
    const s = a.store();
    return {
      phase: s.phase, panel: s.panel, paused: s.paused, mapOpen: s.mapOpen, travel: s.travel, target: s.target,
      quality: s.quality, mode: s.qualityMode, reduced: s.reducedMotion, pref: s.motionPreference, slow: s.slowDevice,
      x: a.ship.x, z: a.ship.z, speed: a.ship.speed, boosting: a.ship.boosting,
      input: { ...a.pilotInput }, touchIn: { ...a.touchInput }, frameloop: a.frameloop(),
    };
  });
/** The way back to the portfolio's pages (top left, always there). */
const homeLink = (page) => page.getByRole("link", { name: /back to (the )?portfolio/i }).first();
const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const overlaps = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
async function touch(cdp, type, points) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id })) });
}
const hasMeteors = (page) =>
  page.evaluate(() => {
    let found = false;
    window.__astra.scene().traverse((o) => {
      if (o.material?.uniforms?.uParams) found = true;
    });
    return found;
  });

// ── 1. Phone, portrait: touch controls fly the ship ──
if (want(1)) {
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome", { viewport: { width: 390, height: 844 }, mobile: true });
  const cdp = await context.newCDPSession(page);
  await ready(page);
  await page.waitForTimeout(1500);
  const touchAttr = await page.evaluate(() => document.documentElement.hasAttribute("data-touch"));
  const joystick = page.getByTestId("joystick");
  const boost = page.getByTestId("boost");
  await joystick.waitFor({ timeout: 60000 });
  const keysHint = await page.getByText("Fly", { exact: true }).first().isVisible();
  check("phone: touch layout and controls appear", touchAttr && (await joystick.isVisible()) && (await boost.isVisible()), `data-touch ${touchAttr}, joystick + boost visible`);
  const kbdHintVisible = await page.locator("kbd", { hasText: /^W$/ }).first().isVisible().catch(() => false);
  check("…keyboard hints hidden", !kbdHintVisible, `W key hint visible: ${kbdHintVisible} (stick label shown: ${keysHint})`);

  // Layout: nothing overlaps.
  const boxes = {
    home: await homeLink(page).boundingBox(),
    hud: await page.getByRole("button", { name: "Pause and settings" }).locator("..").boundingBox(),
    joystick: await joystick.boundingBox(),
    boost: await boost.boundingBox(),
  };
  const names = Object.keys(boxes);
  const clashes = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (overlaps(boxes[names[i]], boxes[names[j]])) clashes.push(`${names[i]}×${names[j]}`);
  check("phone: the way home, the HUD and the controls don't overlap", clashes.length === 0, clashes.join(", ") || `HUD at top ${Math.round(boxes.hud.y)}px, right ${Math.round(390 - boxes.hud.x - boxes.hud.width)}px`);
  const small = [];
  for (const name of ["Map", "Pause and settings"]) {
    const b = await page.getByRole("button", { name, exact: true }).boundingBox();
    if (!b || b.width < 44 || b.height < 44) small.push(`${name} ${b?.width}×${b?.height}`);
  }
  check("phone: HUD buttons are at least 44 px", small.length === 0, small.join(", ") || "Map and Pause 44×44");

  // Stick straight up = full throttle, no turn.
  const j = center(boxes.joystick);
  await touch(cdp, "touchStart", [{ ...j, id: 1 }]);
  await touch(cdp, "touchMove", [{ x: j.x, y: j.y - 80, id: 1 }]);
  let s = await st(page);
  check("stick up: full throttle", s.input.throttle > 0.95 && Math.abs(s.input.turn) < 0.01, `throttle ${s.input.throttle.toFixed(2)}, turn ${s.input.turn.toFixed(2)}`);
  const z0 = s.z;
  await until(page, (z) => window.__astra.ship.z < z - 3, z0, 60000);
  s = await st(page);
  check("…and the ship flies forward", s.speed > 2, `speed ${s.speed.toFixed(1)}, moved ${(z0 - s.z).toFixed(1)}`);
  await page.screenshot({ path: `${outDir}/1-phone-flying.png`, timeout: 120000 });

  // Steer and boost at once (two fingers).
  const bst = center(boxes.boost);
  await touch(cdp, "touchMove", [{ x: j.x + 80, y: j.y - 80, id: 1 }]);
  await touch(cdp, "touchStart", [{ x: j.x + 80, y: j.y - 80, id: 1 }, { ...bst, id: 2 }]);
  await until(page, () => window.__astra.ship.boosting, undefined, 60000);
  const boostSeen = await page.evaluate(() => ({ boosting: window.__astra.ship.boosting }));
  s = await st(page);
  check("two fingers: steer right + boost together", s.input.boost && s.input.turn < -0.5 && s.input.throttle > 0.5 && boostSeen.boosting, `turn ${s.input.turn.toFixed(2)}, throttle ${s.input.throttle.toFixed(2)}, input.boost ${s.input.boost}, boosting ${boostSeen.boosting}→${s.boosting}`);
  // (CDP releases the touch points listed in a touchEnd: lift only the boost finger.)
  await touch(cdp, "touchEnd", [{ ...bst, id: 2 }]);
  s = await st(page);
  check("lifting the boost finger stops boosting, the stick keeps steering", !s.input.boost && s.input.turn < -0.5, `boost ${s.input.boost}, turn ${s.input.turn.toFixed(2)}`);

  // A half push = half throttle. (A fresh touch: CDP forgets other touches after a touchEnd.)
  await touch(cdp, "touchEnd", []);
  await touch(cdp, "touchStart", [{ ...j, id: 5 }]);
  await touch(cdp, "touchMove", [{ x: j.x, y: j.y - 27, id: 5 }]);
  s = await st(page);
  check("half push: partial throttle", s.input.throttle > 0.35 && s.input.throttle < 0.65, `throttle ${s.input.throttle.toFixed(2)}`);
  await touch(cdp, "touchEnd", []);
  s = await st(page);
  check("letting go releases everything", s.input.throttle === 0 && s.input.turn === 0 && !s.input.boost, JSON.stringify(s.input));
  await until(page, () => Math.abs(window.__astra.ship.speed) < 0.5, undefined, 60000);

  // Pinch on the universe: spread apart = camera closer.
  const dist = () => page.evaluate(() => { const c = window.__astra.camera(); const sh = window.__astra.ship; return Math.hypot(c.x - sh.x, c.z - sh.z); });
  const d0 = await dist();
  await touch(cdp, "touchStart", [{ x: 160, y: 380, id: 3 }, { x: 230, y: 380, id: 4 }]);
  for (let k = 1; k <= 6; k++) await touch(cdp, "touchMove", [{ x: 160 - k * 15, y: 380, id: 3 }, { x: 230 + k * 15, y: 380, id: 4 }]);
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(4000);
  const d1 = await dist();
  check("pinch out on the universe brings the camera closer", d1 < d0 * 0.85, `camera distance ${d0.toFixed(1)} → ${d1.toFixed(1)}`);
  const zoomed = await page.evaluate(() => window.visualViewport.scale);
  check("…and the page itself doesn't zoom", zoomed === 1, `visual viewport scale ${zoomed}`);

  // Fly to the Welcome Star until something is in reach; the prompt sits above Boost.
  await page.evaluate(() => {
    const a = window.__astra;
    a.ship.x = 0;
    a.ship.z = 46 + 8;
    a.ship.heading = 0;
  });
  await until(page, () => !!window.__astra.store().target, undefined, 60000);
  await page.waitForTimeout(1200);
  const pb = await page.locator("button", { hasText: "Tap" }).boundingBox();
  const bb = await boost.boundingBox();
  const jb = await joystick.boundingBox();
  check(
    "the interaction prompt sits above Boost, clear of the stick",
    pb && bb && pb.y + pb.height <= bb.y + 1 && pb.x + pb.width > bb.x && !overlaps(pb, jb) && pb.x + pb.width <= 390,
    pb ? `prompt ${Math.round(pb.x)},${Math.round(pb.y)} ${Math.round(pb.width)}×${Math.round(pb.height)}; boost top ${Math.round(bb.y)}` : "no prompt",
  );
  await page.screenshot({ path: `${outDir}/2-phone-prompt.png`, timeout: 120000 });
  await page.locator("button", { hasText: "Tap" }).tap();
  await until(page, () => !!window.__astra.store().panel, undefined, 60000);
  await page.waitForTimeout(800);
  s = await st(page);
  const ctlGone = (await page.getByTestId("touch-controls").count()) === 0;
  check("tapping it opens the panel; touch controls step aside", !!s.panel && ctlGone && s.input.throttle === 0, `panel ${s.panel?.destination}, controls gone ${ctlGone}`);
  await page.getByRole("button", { name: /Close panel/ }).tap();
  await until(page, () => !window.__astra.store().panel, undefined, 60000);

  // Pause from the HUD button.
  await page.getByRole("button", { name: "Pause and settings" }).tap();
  await until(page, () => window.__astra.store().paused, undefined, 60000);
  await page.waitForTimeout(900);
  s = await st(page);
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const touchHelp = await dialog.getByText("Stick", { exact: true }).isVisible();
  check("pause button opens the menu; the universe freezes", (await dialog.isVisible()) && s.frameloop === "demand", `frameloop ${s.frameloop}`);
  check("…with touch controls explained", touchHelp, `"Stick" row visible: ${touchHelp}`);
  const db = await dialog.boundingBox();
  check("…and the menu fits the phone screen", db.x >= 0 && db.y >= 0 && db.x + db.width <= 390 && db.y + db.height <= 844, `${Math.round(db.width)}×${Math.round(db.height)} at ${Math.round(db.x)},${Math.round(db.y)}`);
  await page.screenshot({ path: `${outDir}/3-phone-pause.png`, timeout: 120000 });
  await dialog.getByText("Medium", { exact: true }).tap();
  await until(page, () => window.__astra.store().quality === "medium", undefined, 30000);
  s = await st(page);
  const saved = await page.evaluate(() => localStorage.getItem("astra:settings"));
  check("graphics: choosing Medium applies it and remembers it", s.mode === "medium" && JSON.parse(saved).graphics === "medium", `mode ${s.mode}, saved ${saved}`);
  await dialog.getByRole("button", { name: "Resume", exact: true }).tap();
  await until(page, () => !window.__astra.store().paused, undefined, 30000);
  s = await st(page);
  check("resume: the universe moves again", s.frameloop === "always", `frameloop ${s.frameloop}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 2. Phone, landscape; tablet: the arrival fits, then the controls do ──
if (want(2)) {
  for (const vp of [{ width: 844, height: 390, name: "landscape phone" }, { width: 820, height: 1180, name: "tablet" }]) {
    const { page, logs, context } = await open("debug&quality=low", { viewport: { width: vp.width, height: vp.height }, mobile: true });
    const skip = page.getByRole("button", { name: /^Skip/ });
    await skip.waitFor({ timeout: 120000 });
    await page.waitForTimeout(1200); // it fades in
    const sb = await skip.boundingBox();
    const hb = await homeLink(page).boundingBox();
    check(
      `${vp.name}: the arrival's Skip is on screen, clear of the way home`,
      sb && sb.x >= 0 && sb.y >= 0 && sb.x + sb.width <= vp.width && sb.y + sb.height <= vp.height && !overlaps(sb, hb),
      sb ? `skip ${Math.round(sb.x)},${Math.round(sb.y)} ${Math.round(sb.width)}×${Math.round(sb.height)}` : "no skip",
    );
    await page.screenshot({ path: `${outDir}/4-${vp.width}-arrival.png`, timeout: 120000 });
    await skip.tap();
    await until(page, () => window.__astra.store().phase === "exploring", undefined, 60000);
    await page.getByTestId("joystick").waitFor({ timeout: 60000 });
    await page.waitForTimeout(1500);
    const boxes = {
      home: await homeLink(page).boundingBox(),
      hud: await page.getByRole("button", { name: "Pause and settings" }).locator("..").boundingBox(),
      joystick: await page.getByTestId("joystick").boundingBox(),
      boost: await page.getByTestId("boost").boundingBox(),
    };
    const names = Object.keys(boxes);
    const clashes = [];
    for (let i = 0; i < names.length; i++) for (let k = i + 1; k < names.length; k++) if (overlaps(boxes[names[i]], boxes[names[k]])) clashes.push(`${names[i]}×${names[k]}`);
    const inside = names.every((n) => boxes[n] && boxes[n].x >= 0 && boxes[n].y >= 0 && boxes[n].x + boxes[n].width <= vp.width && boxes[n].y + boxes[n].height <= vp.height);
    check(`${vp.name}: controls and HUD on screen, nothing overlaps`, clashes.length === 0 && inside, clashes.join(", ") || "clear");
    await page.screenshot({ path: `${outDir}/5-${vp.width}-exploring.png`, timeout: 120000 });
    check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
    await context.close();
  }
}

// ── 3. Desktop: Escape pauses; settings work and are remembered; no leaks ──
if (want(3)) {
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome");
  await ready(page);
  await page.waitForTimeout(1500);
  const noTouch = await page.evaluate(() => !document.documentElement.hasAttribute("data-touch"));
  const noStick = (await page.getByTestId("joystick").count()) === 0;
  check("desktop: no touch controls", noTouch && noStick, `data-touch absent ${noTouch}, joystick absent ${noStick}`);

  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused, undefined, 30000);
  await page.waitForTimeout(800);
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  let s = await st(page);
  check("Escape pauses: the settings menu opens, focus on Resume", (await dialog.isVisible()) && /Resume/.test(focused ?? ""), `focused "${focused}", frameloop ${s.frameloop}`);
  await page.screenshot({ path: `${outDir}/6-desktop-pause.png`, timeout: 120000 });

  // Holding W while paused doesn't fly.
  const before = { x: s.x, z: s.z };
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  s = await st(page);
  check("…the ship holds still while paused", Math.hypot(s.x - before.x, s.z - before.z) < 0.01 && s.input.throttle === 0, `moved ${Math.hypot(s.x - before.x, s.z - before.z).toFixed(3)}`);
  await page.keyboard.up("KeyW");

  // Tab stays inside the dialog.
  let escaped = false;
  for (let k = 0; k < 25; k++) {
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) escaped = true;
  }
  check("Tab stays inside the menu", !escaped, escaped ? "focus left the dialog" : "25 tabs, all inside");

  // Graphics by keyboard: focus the radio group, arrow through it.
  await page.getByRole("radio", { name: "Low" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await until(page, () => window.__astra.store().quality === "high", undefined, 30000);
  s = await st(page);
  check("graphics radios work with the arrow keys", s.mode === "high", `mode ${s.mode}`);

  // Resource check: Low → High → Low returns to the same GPU memory.
  await page.locator("label", { hasText: /^Low$/ }).click();
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().paused);
  await page.waitForTimeout(3000);
  const m0 = await page.evaluate(() => window.__astra.memory());
  const calls = [];
  for (const q of ["high", "low", "medium", "low"]) {
    await page.evaluate((q) => window.__astra.store().setQualityMode(q), q);
    await page.waitForTimeout(3500);
    calls.push(`${q}: ${JSON.stringify(await page.evaluate(() => window.__astra.memory()))}`);
  }
  const m1 = await page.evaluate(() => window.__astra.memory());
  // A leak shows as growth. (three counts a geometry once it's drawn, so a rebuilt one that's out of view can read lower.)
  check("switching presets leaks nothing (no growth in geometries, textures, programs)", m1.geometries <= m0.geometries && m1.textures <= m0.textures && m1.programs <= m0.programs, `low before ${JSON.stringify(m0)} → after ${JSON.stringify(m1)}`);
  console.log("      " + calls.join("\n      "));

  // Motion override.
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused);
  await page.waitForTimeout(600);
  const hadMeteors = await hasMeteors(page);
  await dialog.getByRole("switch", { name: "Reduce motion" }).click();
  await page.waitForTimeout(500);
  s = await st(page);
  const attr = await page.evaluate(() => document.documentElement.dataset.motion);
  check("Reduce motion switch: on, everywhere", s.reduced && s.pref === "reduce" && attr === "reduce", `reduced ${s.reduced}, pref ${s.pref}, html data-motion=${attr}`);
  check("…shooting stars stop", hadMeteors && !(await hasMeteors(page)), `before ${hadMeteors}, after ${await hasMeteors(page)}`);
  await dialog.getByRole("switch", { name: "Reduce motion" }).click();
  await page.waitForTimeout(500);
  s = await st(page);
  const attr2 = await page.evaluate(() => document.documentElement.dataset.motion ?? "(none)");
  check("…and off again: back to following the device", !s.reduced && s.pref === "system" && attr2 === "(none)", `pref ${s.pref}, data-motion ${attr2}`);

  // Sound lives here too (on from the start): off, then on again.
  const soundSwitch = dialog.getByRole("switch", { name: "Sound" });
  const wasOn = (await soundSwitch.getAttribute("aria-checked")) === "true";
  await soundSwitch.click();
  await page.waitForTimeout(1800);
  const offState = await page.evaluate(() => window.__astra.audio.state);
  await soundSwitch.click();
  await page.waitForTimeout(600);
  const onState = await page.evaluate(() => window.__astra.audio.state);
  check("sound switch in the pause menu works (on from the start, off, on)", wasOn && offState !== "running" && onState === "running", `${wasOn ? "on" : "off"} → ${offState} → ${onState}`);

  // Remembered on the next visit (no ?quality, so the saved choice applies).
  await dialog.locator("label", { hasText: /^Medium$/ }).click();
  await page.goto(universe(base, "debug&focus=welcome"), { waitUntil: "load" });
  await ready(page);
  s = await st(page);
  check("graphics choice is remembered next visit", s.mode === "medium" && s.quality === "medium", `mode ${s.mode}, quality ${s.quality}`);

  // M from the pause menu opens the map instead.
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused);
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  s = await st(page);
  check("M while paused: the map replaces the menu", s.mapOpen && !s.paused, `map ${s.mapOpen}, paused ${s.paused}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 4. Auto quality: steps down on a slow device, then points to the portfolio ──
if (want(4)) {
  // A slow device, for real: software drawing (SwiftShader) is far below 45 fps.
  const slow = await chromium.launch({ headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const { page, logs, context } = await open("?debug&focus=welcome", { viewport: { width: 560, height: 360 }, b: slow });
  await ready(page);
  let s = await st(page);
  check("fresh visit: graphics on Auto; software rendering starts on Low", s.mode === "auto" && s.quality === "low", `mode ${s.mode}, quality ${s.quality}`);
  // Start it high to watch it step down (SwiftShader is far below 45 fps).
  await page.evaluate(() => window.__astra.store().setQuality("high"));
  const t0 = Date.now();
  const seen = ["high"];
  while (Date.now() - t0 < 120000) {
    const q = await page.evaluate(() => window.__astra.store().quality);
    if (q !== seen[seen.length - 1]) seen.push(q);
    if (q === "low") break;
    await page.waitForTimeout(500);
  }
  const g = await page.evaluate(() => { const g = window.__astra.governor(); return g && { fps: g.fps.toFixed(1), failures: g.failures }; });
  check("auto steps down one level at a time", seen.join(" → ") === "high → medium → low", `${seen.join(" → ")} in ${((Date.now() - t0) / 1000).toFixed(0)} s (measured ${g?.fps} fps)`);
  await until(page, () => window.__astra.store().slowDevice, undefined, 120000);
  const notice = page.getByRole("status").filter({ hasText: "working hard" });
  await notice.waitFor({ timeout: 30000 });
  check("still too slow on Low: a gentle pointer to the portfolio", (await notice.getByRole("link", { name: "The portfolio" }).getAttribute("href")) === "/", "notice shown, links to /");
  await page.screenshot({ path: `${outDir}/7-slow-notice.png`, timeout: 120000 });
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await page.waitForTimeout(600);
  check("…which can be dismissed", (await page.getByText("working hard").count()) === 0, "gone");
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused);
  await page.waitForTimeout(700);
  const detail = await page.getByRole("dialog", { name: "Settings" }).getByText(/Now:/).textContent();
  check("the pause menu says what Auto chose", /Now: Low/.test(detail) && /portfolio/.test(detail), detail.trim().slice(0, 140));
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
  await slow.close();
}

// ── 5. Graphics reset (WebGL context lost): offer a restart, keep the journey ──
if (want(5)) {
  const { page, logs, context } = await open("?debug&quality=low&focus=projects");
  await ready(page);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__astra.store().discover("projects"));
  const before = await st(page);
  await page.evaluate(() => window.__astra.loseContext());
  const alert = page.getByRole("alert").filter({ hasText: "The view went dark" });
  await alert.waitFor({ timeout: 30000 });
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  const sectionLinks = await alert.getByRole("link").count();
  check("context lost: a calm message with Restart and the portfolio's sections", /Restart/.test(focused ?? "") && sectionLinks >= 6, `focused "${focused}", ${sectionLinks} links`);
  await page.screenshot({ path: `${outDir}/8-context-lost.png`, timeout: 120000 });
  await alert.getByRole("button", { name: "Restart the universe" }).click();
  await ready(page);
  await page.waitForTimeout(1500);
  const after = await st(page);
  const disc = await page.evaluate(() => window.__astra.store().discovered);
  check("restart: the universe is back, ship where it was", after.phase === "exploring" && Math.hypot(after.x - before.x, after.z - before.z) < 1 && disc.includes("projects"), `ship moved ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(2)}, discovered ${disc.join(",")}`);
  await page.keyboard.down("KeyW");
  await until(page, (z) => window.__astra.ship.z < z - 2, after.z, 60000);
  await page.keyboard.up("KeyW");
  check("…and flies", true, "W moves the ship");
  const real = logs.filter((l) => !/context lost|CONTEXT_LOST|WebGL context/i.test(l));
  check("no console errors (besides the context loss itself)", real.length === 0, real.join(" | ") || `clean (${logs.length} expected context-loss lines)`);
  await context.close();
}

// ── 6. The 3D view fails to load: the page survives with a way forward ──
if (want(6)) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Block only the script chunk that holds the 3D world.
  let blocked = 0;
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    try {
      const res = await route.fetch();
      const body = await res.text();
      if (body.includes("webglcontextlost")) {
        blocked++;
        return await route.abort();
      }
      return await route.fulfill({ response: res, body });
    } catch {
      // The page closed mid-request.
    }
  });
  await page.goto(universe(base, "quality=low"), { waitUntil: "load" });
  const alert = page.getByRole("alert").filter({ hasText: "couldn't start" });
  await alert.waitFor({ timeout: 60000 }).catch(() => {});
  const shown = await alert.isVisible().catch(() => false);
  check("3D chunk fails to load: 'couldn't start' with Restart + the portfolio", blocked > 0 && shown, `blocked ${blocked} chunk(s), message shown ${shown}, page errors: ${errors.length}`);
  await page.screenshot({ path: `${outDir}/9-failed.png`, timeout: 120000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await context.close();
}

// ── 7. No WebGL at all ──
if (want(7)) {
  const noGL = await chromium.launch({ headless: true, args: ["--disable-webgl", "--disable-3d-apis"] });
  const { page, logs, context } = await open("", { b: noGL, viewport: { width: 1000, height: 700 } });
  await page.getByText("The universe needs WebGL").waitFor({ timeout: 30000 });
  const links = await page.getByRole("navigation", { name: "Sections of the portfolio" }).getByRole("link").allTextContents();
  check("no WebGL: the fallback, with every section one link away", links.join(",") === "About,Projects,Skills,Experience,Contact", links.join(", "));
  await page.screenshot({ path: `${outDir}/10-no-webgl.png`, timeout: 120000 });
  await page.getByRole("link", { name: "Projects" }).click();
  await page.waitForURL(/\/#work$/, { timeout: 30000 });
  await page.waitForTimeout(1200);
  const heading = await page.getByRole("heading", { name: "My Projects", level: 2 }).isVisible();
  check("…the link lands on that section of the portfolio", heading, page.url());
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
  await noGL.close();
}

// ── 8. Device asks for reduced motion; the visitor can override it ──
if (want(8)) {
  const { page, logs, context } = await open("?debug&quality=low&focus=welcome", { reducedMotion: "reduce" });
  await ready(page);
  await page.waitForTimeout(1000);
  let s = await st(page);
  check("device setting respected by default", s.reduced && s.pref === "system" && !(await hasMeteors(page)), `reduced ${s.reduced}, pref ${s.pref}`);
  await page.keyboard.press("Escape");
  await until(page, () => window.__astra.store().paused);
  await page.waitForTimeout(600);
  const sw = page.getByRole("dialog", { name: "Settings" }).getByRole("switch", { name: "Reduce motion" });
  const follow = await page.getByText("Following your device's setting.", { exact: false }).isVisible();
  check("menu shows it's following the device", (await sw.getAttribute("aria-checked")) === "true" && follow, `checked ${await sw.getAttribute("aria-checked")}`);
  await sw.click();
  await page.waitForTimeout(500);
  s = await st(page);
  const attr = await page.evaluate(() => document.documentElement.dataset.motion);
  const meteors = await hasMeteors(page);
  check("…turned off: full motion, despite the device setting", !s.reduced && s.pref === "full" && attr === "full" && meteors, `pref ${s.pref}, data-motion ${attr}, shooting stars ${meteors}`);
  await page.reload({ waitUntil: "load" });
  await ready(page);
  await page.waitForTimeout(800);
  s = await st(page);
  check("…and remembered", s.pref === "full" && !s.reduced, `pref ${s.pref}, reduced ${s.reduced}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 9. Desktop widths: the keyboard hint and the status bar never collide ──
if (want(9)) {
  for (const width of [1024, 1100, 1280, 1600]) {
    const { page, logs, context } = await open("?debug&quality=low&focus=welcome", { viewport: { width, height: 720 } });
    await ready(page);
    await page.getByRole("button", { name: "Pause and settings" }).waitFor({ timeout: 60000 });
    await page.waitForTimeout(2500);
    const hud = await page.getByRole("button", { name: "Pause and settings" }).locator("..").boundingBox();
    const hint = await page.locator("kbd", { hasText: /^W$/ }).first().locator("../..").boundingBox();
    const ok = hint && hud && !overlaps(hint, hud) && hud.x + hud.width <= width;
    check(`${width}px: hint and status bar clear`, ok, hint ? `hint ends ${Math.round(hint.x + hint.width)} (${Math.round(hint.height)} px tall), status bar starts ${Math.round(hud.x)}` : "no hint");
    if (width === 1024) await page.screenshot({ path: `${outDir}/11-desktop-1024.png`, timeout: 120000 });
    check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
    await context.close();
  }
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
