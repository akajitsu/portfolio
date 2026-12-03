// Sound, shooting stars, asteroids, reduced motion and the experience
// constellation's lines: node polish.mjs <baseUrl> <outDir>
import { flying, launch, universe } from "./browser.mjs";

const [base, outDir] = process.argv.slice(2);
const browser = await launch();
let failures = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};
const IGNORE = /GPU stall|THREE.Clock|glBlitFramebuffer/;
const until = (page, fn, arg, timeout = 240000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const audioState = (page) => page.evaluate(() => ({ state: window.__astra.audio.state, enabled: window.__astra.audio.isEnabled, log: [...window.__astra.audio.log], waiting: window.__astra.audio.waitingForGesture, saved: localStorage.getItem("astra:sound:v2") }));

async function open(context, query, { wait = true } = {}) {
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(universe(base, query), { waitUntil: "load" });
  if (wait) await flying(page, 180000);
  else await until(page, () => !!window.__astra);
  return { page, logs };
}

// ── 1. Sound: on from the start; opened directly, the browser holds it until
//       the first click; every event heard; off for real ──
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  // The full arrival (no ?focus), opened directly: no click on this page yet.
  const { page, logs } = await open(context, "debug&quality=low", { wait: false });
  await until(page, () => !!window.__astra && window.__astra.store().phase === "intro", undefined, 120000);
  let a = await audioState(page);
  const store = await page.evaluate(() => window.__astra.store().sound.on);
  check("sound is on by default", store && a.enabled, `setting on: ${store}, engine enabled: ${a.enabled}`);
  check("opened directly, it waits for the browser's go-ahead (no refused audio)", a.state === "none" && a.waiting, `context ${a.state}, waiting ${a.waiting}`);
  const play = page.getByRole("button", { name: "Play sound" });
  check("the arrival offers to play it", (await play.count()) === 1, `${await play.count()} "Play sound" button`);
  await page.getByRole("button", { name: /^Skip/ }).click({ timeout: 120000 });
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("…and starts at the first click (here, Skip)", a.state === "running" && !a.waiting, `context ${a.state}`);
  await flying(page, 60000);

  // The speaker in the status bar: its switch shows it's on.
  await page.getByRole("button", { name: /Sound settings/ }).click();
  await page.waitForTimeout(400);
  const sw = page.getByRole("switch", { name: "Sound" });
  check("the sound panel has a real switch (on)", (await sw.getAttribute("aria-checked")) === "true", `aria-checked=${await sw.getAttribute("aria-checked")}`);
  // Focus is still on the speaker button that opened it: Escape closes the panel, nothing more.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ panel: !!document.querySelector('[role="group"][aria-label="Sound"]'), paused: window.__astra.store().paused }));
  check("Escape closes the sound panel (and doesn't pause)", !after.panel && !after.paused, `panel open ${after.panel}, paused ${after.paused}`);

  // Every event: a discovery (flying up to the Welcome Star), the map, opening
  // and closing a section, a trip and an arrival.
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().nearDestination === "welcome", undefined, 60000);
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(900);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Origin System/ }).first().click();
  await dialog.getByRole("button", { name: "Open About me" }).click();
  await until(page, () => window.__astra.store().panel?.destination === "welcome", undefined, 20000);
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await until(page, () => !window.__astra.store().panel, undefined, 10000);
  await page.keyboard.press("KeyM");
  await until(page, () => window.__astra.store().mapOpen);
  await page.waitForTimeout(900);
  await dialog.getByRole("button", { name: /Project Nebula/ }).first().click();
  await dialog.getByRole("button", { name: "Travel here" }).click();
  await until(page, () => !!window.__astra.store().travel, undefined, 20000);
  await until(page, () => !window.__astra.store().travel && window.__astra.store().discovered.includes("projects"));
  await page.waitForTimeout(600);
  a = await audioState(page);
  const want = ["discover", "travel", "arrive", "open", "close", "map", "click"];
  check("each event has its sound", want.every((w) => a.log.includes(w)), `heard: ${[...new Set(a.log)].join(", ")}`);

  // The engine hum follows the ship (gain rises when flying forward).
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  await page.keyboard.up("KeyW");
  check("engine keeps running while sound is on", (await audioState(page)).state === "running", "running");

  // Off, from the same switch.
  await page.getByRole("button", { name: /Sound settings/ }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/1-sound-panel.png`, timeout: 120000 });
  await sw.click();
  await page.waitForTimeout(2200);
  a = await audioState(page);
  const disabledSliders = await page.evaluate(() => [...document.querySelectorAll('input[type="range"]')].every((i) => i.disabled));
  check("turning it off really stops it (context suspended)", a.state === "suspended" && !a.enabled, `context ${a.state}`);
  check("volume sliders disable while off", disabledSliders, String(disabledSliders));
  check("the choice is remembered", JSON.parse(a.saved ?? "{}").on === false, `saved ${a.saved}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");

  // ── 2. Remembered "off" stays off; back on, a reload waits for the first click ──
  await page.reload({ waitUntil: "load" });
  await until(page, () => !!window.__astra && window.__astra.store().phase !== "loading", undefined, 120000);
  await page.mouse.click(640, 380);
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("turned off last time: still off, even after a click", a.state === "none" && !a.enabled && (await page.getByRole("button", { name: "Turn sound on" }).count()) === 1, `context ${a.state}, enabled ${a.enabled}`);
  await page.getByRole("button", { name: "Turn sound on" }).click();
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("the arrival's speaker turns it back on", a.state === "running" && a.enabled, `context ${a.state}`);
  await page.reload({ waitUntil: "load" });
  await until(page, () => !!window.__astra && window.__astra.store().phase !== "loading", undefined, 120000);
  await page.waitForTimeout(1500);
  a = await audioState(page);
  check("after a reload (no click yet), the browser's rule holds it back", a.state === "none" && a.waiting, `context ${a.state} before any click`);
  await page.keyboard.press("KeyW");
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("…and a key press starts it", a.state === "running" && a.enabled, `context ${a.state}`);
  await context.close();
}

// ── 2b. From the portfolio: sound at once; back to the portfolio: silence ──
// Black-box, like a visitor: no debug hook (the Explore link has no ?debug),
// just every audio context the page makes, recorded as it's made.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  await context.addInitScript(() => {
    const Native = window.AudioContext;
    window.__contexts = [];
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args);
        window.__contexts.push(this);
      }
    };
  });
  const page = await context.newPage();
  const logs = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
  const playing = () => page.evaluate(() => window.__contexts.some((c) => c.state === "running"));
  const states = () => page.evaluate(() => window.__contexts.map((c) => c.state).join(", ") || "none");
  const into = async () => {
    await page.getByRole("link", { name: /Explore the universe/ }).first().click({ timeout: 60000 });
    await page.waitForURL((u) => new URL(u).pathname === "/explore", { timeout: 60000 });
    await page.waitForTimeout(2500);
  };
  const isHome = (u) => new URL(u).pathname === "/";

  await page.goto(`${base}/`, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  check("the portfolio itself makes no sound", (await states()) === "none", await states());
  await into();
  check("in through the portfolio's Explore link, sound plays at once (no extra click)", await playing(), await states());
  await page.getByRole("link", { name: /back to (the )?portfolio/i }).first().click();
  await page.waitForURL(isHome, { timeout: 60000 });
  await page.waitForTimeout(1000);
  check("back to the portfolio: the sound stops", !(await playing()), await states());
  await page.waitForTimeout(4000);
  check("…and stays stopped", !(await playing()), await states());
  await into();
  check("in again: it plays again", await playing(), await states());
  await page.goBack();
  await page.waitForURL(isHome, { timeout: 60000 });
  await page.waitForTimeout(1000);
  check("the browser's Back button stops it too", !(await playing()), await states());
  check("one audio context for it all (none left behind)", (await page.evaluate(() => window.__contexts.length)) === 1, `${await page.evaluate(() => window.__contexts.length)} made`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 3. Shooting stars and asteroids ──
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const { page, logs } = await open(context, "?debug&quality=low&focus=welcome");
  await page.waitForTimeout(2500);
  // Launch several in a row; each must start on screen (that's the point of them).
  const onScreen = [];
  for (let n = 0; n < 6; n++) {
    await page.evaluate(() => window.__astra.launchMeteor());
    onScreen.push(
      await page.evaluate(() => {
        let r = null;
        window.__astra.scene().traverse((o) => {
          const u = o.material?.uniforms;
          if (!(o.isPoints && u?.uParams)) return;
          // The newest meteor: the one with the latest start time.
          const i = u.uParams.value.reduce((best, v, k, arr) => (v.x > arr[best].x ? k : best), 0);
          const head = u.uStart.value[i].clone();
          o.localToWorld(head);
          const [x, y, z] = window.__astra.project(head.x, head.y, head.z);
          r = x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight && z < 1;
        });
        return r;
      }),
    );
  }
  check("shooting stars start where you can see them", onScreen.every(Boolean), `on screen: ${onScreen.map((v) => (v ? "yes" : "no")).join(", ")}`);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${outDir}/2-meteor.png`, timeout: 120000 });

  const rocks = await page.evaluate(() => {
    const r = { drifting: 0, belts: 0, moons: 0, inBand: 0, layers: [] };
    window.__astra.scene().traverse((o) => {
      if (!o.isInstancedMesh || !/^(asteroids|belt-|technology-moons)/.test(o.name)) return;
      o.updateWorldMatrix(true, false);
      const mat = o.matrixWorld.clone();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, mat);
        mat.premultiply(o.matrixWorld);
        if (Math.abs(mat.elements[13] - 1.5) < 2.5) r.inBand++;
        mat.copy(o.matrixWorld);
      }
      if (o.name === "asteroids") r.drifting = o.count;
      else if (o.name === "technology-moons") r.moons = o.count;
      else r.belts += o.count;
      r.layers.push(`${o.name}:${o.count}`);
    });
    return r;
  });
  check("asteroids drift around the systems (low preset: 30)", rocks.drifting === 30, JSON.stringify(rocks.layers));
  check("asteroid belts (low preset: 90 in the densest)", rocks.belts >= 90, `${rocks.belts} belt rocks`);
  check("no rock or moon in the ship's flight band", rocks.inBand === 0, `in band: ${rocks.inBand}`);
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 4. Reduced motion: no shooting stars at all ──
{
  const context = await browser.newContext({ viewport: { width: 1000, height: 640 }, reducedMotion: "reduce" });
  const { page, logs } = await open(context, "?debug&quality=low&focus=welcome");
  await page.waitForTimeout(2500);
  const has = await page.evaluate(() => {
    let found = false;
    window.__astra.scene().traverse((o) => {
      if (o.material?.uniforms?.uParams) found = true;
    });
    return found;
  });
  check("reduced motion: no shooting stars", !has, has ? "present" : "absent");
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

// ── 5. The experience constellation draws its lines in on discovery ──
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const { page, logs } = await open(context, "?debug&quality=low&focus=experience");
  const litLines = () =>
    page.evaluate(() => {
      const out = [];
      window.__astra.scene().traverse((o) => {
        if (o.isLine2 && Math.abs(o.material.linewidth - 2.1) < 1e-6) out.push({ v: o.visible, off: +o.material.dashOffset.toFixed(2) });
      });
      return out;
    });
  const before = await litLines();
  check("lines are dark before discovery", before.length === 3 && before.every((l) => !l.v), JSON.stringify(before));
  await page.keyboard.down("KeyW");
  await until(page, () => window.__astra.store().discovered.includes("experience"));
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(6000);
  const after = await litLines();
  check("…and drawn in, star by star, after", after.every((l) => l.v && l.off === 0), JSON.stringify(after));
  await page.screenshot({ path: `${outDir}/3-experience-lit.png`, timeout: 120000 });
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
