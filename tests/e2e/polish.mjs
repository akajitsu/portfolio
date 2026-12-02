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
const audioState = (page) => page.evaluate(() => ({ state: window.__astra.audio.state, enabled: window.__astra.audio.isEnabled, log: [...window.__astra.audio.log], saved: localStorage.getItem("astra:sound") }));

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

// ── 1. Sound: off by default, on only when asked, every event heard, off for real ──
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  // The full arrival (no ?focus): its whoosh must not play while sound is off.
  const { page, logs } = await open(context, "debug&quality=low", { wait: false });
  await page.getByRole("button", { name: /^Skip/ }).click({ timeout: 120000 });
  await flying(page, 60000);
  await page.mouse.click(900, 300); // an ordinary click somewhere
  let a = await audioState(page);
  check("sound is off by default — no audio is even created", a.state === "none" && !a.enabled, `context ${a.state}, enabled ${a.enabled}`);

  // On, from the speaker in the status bar.
  await page.getByRole("button", { name: /Sound settings/ }).click();
  await page.waitForTimeout(400);
  const sw = page.getByRole("switch", { name: "Sound" });
  check("the sound panel has a real switch (off)", (await sw.getAttribute("aria-checked")) === "false", `aria-checked=${await sw.getAttribute("aria-checked")}`);
  await sw.click();
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("turning it on starts the sound engine", a.state === "running" && a.enabled, `context ${a.state}, enabled ${a.enabled}`);
  check("the setting is remembered", JSON.parse(a.saved ?? "{}").on === true, `saved ${a.saved}`);
  await page.keyboard.press("Escape"); // closes the sound panel
  await page.waitForTimeout(300);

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

  // Off again, from the same switch.
  await page.getByRole("button", { name: /Sound settings/ }).click();
  await page.waitForTimeout(400);
  check("the switch shows it's on", (await sw.getAttribute("aria-checked")) === "true", "aria-checked=true");
  await page.screenshot({ path: `${outDir}/1-sound-panel.png`, timeout: 120000 });
  await sw.click();
  await page.waitForTimeout(2200);
  a = await audioState(page);
  const disabledSliders = await page.evaluate(() => [...document.querySelectorAll('input[type="range"]')].every((i) => i.disabled));
  check("turning it off really stops it (context suspended)", a.state === "suspended" && !a.enabled, `context ${a.state}`);
  check("volume sliders disable while off", disabledSliders, String(disabledSliders));
  check("no console errors", logs.length === 0, logs.join(" | ") || "clean");

  // ── 2. Remembered "on": the next visit's arrival still waits for a click ──
  await sw.click(); // back on, saved
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "load" });
  await until(page, () => !!window.__astra && window.__astra.store().sound.on === true);
  await until(page, () => window.__astra.store().phase !== "loading", undefined, 120000); // the arrival (and its whoosh) has begun
  await page.waitForTimeout(1500);
  a = await audioState(page);
  check("after a reload, saved 'on' does not autoplay", a.state === "none", `context ${a.state} before any click`);
  await page.mouse.click(640, 380);
  await page.waitForTimeout(800);
  a = await audioState(page);
  check("…and starts at the first click", a.state === "running" && a.enabled, `context ${a.state}`);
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
